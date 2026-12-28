/* ==========================================================================
   FACSIMILE.HTML: THE PAGE

   Settings column, tabs, charts, table, editor. The numerical work is done by
   facsimile-worker.js in a Web Worker; when a Worker cannot be created (the
   page opened from file://) the same handler runs inline.

   What the other parts of the page need of this one is in window.FacsimileUI
   (at the end): facsimile-ui-panel.js has the row of tabs, the menus and the
   panel's edge, -compare.js the Compare tab, -reactions.js the Reactions tab,
   -edit.js what is around the model text, -help.js the Help. They are loaded
   after this file and before the page starts, which it does once all are in.
   ========================================================================== */
/* global Plotly, JSZip, XlsxWriter, registerActions, reportFailure, notifyUser, kvotEscapeHtml, kvotCsvCell,
          kvotFormatBytes, FACSIMILE_DEFAULT_MODEL, FACSIMILE_PRESETS, FacsimileModel, FacsimileODE, FacsimileOdeJulia,
          FacsimileHDF5, FacsimileRuns, FacsimileSolverPanel, KvotLinePainter, RbHandoff, KvotInfo, handleFacsimileMessage */
(function () {
  'use strict';

  const STORAGE_KEY = 'kvot-facsimile-v1';
  // Bump this whenever the entry's own contents change, as well as the stamps
  // on what it imports. A worker does not inherit the page's cache-busting, so
  // an entry whose imports changed while its own URL did not is served from
  // cache with the old import list, and the symptom is a solver that the page
  // offers and the worker has never heard of.
  const WORKER_URL = 'facsimile/js/facsimile-worker-entry.js?v=20261228b';
  const YEAR_S = 365.25 * 86400;

  const $ = (id) => document.getElementById(id);
  const esc = (v) => kvotEscapeHtml(v);
  // What a run's HDF5 file and this page both say of it: the unit a comment
  // gives, and which LU factorised the iteration matrix.
  const { unitFromComment, luKind, luName } = FacsimileHDF5;
  /** A tolerance as it is spoken of: 1e-5, where a number of its own accord is 0.00001. */
  const fmtTol = (v) => Number(v).toExponential();
  const presetOf = (id) => FACSIMILE_PRESETS.find((p) => p.id === id);

  /* ---------------------------------------------------------------------
     State
     --------------------------------------------------------------------- */
  /** The solver's settings on a first visit, and after Reset: the tolerance is that of 13g, whose settings the built-in text has. */
  const SOLVER_DEFAULTS = Object.freeze({
    method: 'ndf', bdf: false, rtol: fmtTol(presetOf('13g').solver.rtol), atol: '1e-30', atolSpecies: '', norm: 'max',
    maxOrder: 5, minOrder: 1, hmaxYears: '0', h0Years: '0', normControl: false,
    matrix: 'auto', jacobianMode: 'analytic',
    kappa: '1e-3', maxJacAge: '20', maxSteps: '2000000', belowTolRun: '5',
    // The stall test off, and the engine's own store size.
    stagnationTol: '0', maxPoints: '20000',
    autoAtol: false, smoothEst: true, clamp: true, nonNegative: true,
  });

  const state = {
    text: FACSIMILE_DEFAULT_MODEL,
    presetId: '13g',
    solver: { ...SOLVER_DEFAULTS },
    syntax: true,            // colour the model text in the editor
    compiled: null,          // summary from the worker
    compileError: null,
    compiledText: null,      // the text those two are of: the one in the editor may have moved on since
    result: null,            // last run payload (or partial)
    ran: null,               // the model, settings and text that result came from
    running: false,
    verify: null,
    basedOn: '13g',          // the scenario last chosen or typed, which a changed case is named after
    source: '',              // what a model opened from a file is called: the file's name
    caseName: '',            // what the text in the editor is called, once it has compiled
    sideWidth: null,         // px, when the reader has dragged the panel
    sections: {},            // which of the panel's sections are open
    // How the results are looked at, kept between visits as the settings are.
    view: {
      tab: 'charts', x: 'TIMH', xMin: '1e-4', logY: true, yMin: '',
      series: [], customLog: true, cols: 'outputs', rows: '200', lines: true,
      side: false,           // in a narrow window: whether the whole panel is shown, or the scenario and the buttons
    },
    kept: {},                // what each of the page's other parts keeps, by its own name
    findOpen: false,         // whether Find's bar is over the model text (facsimile-ui-edit.js)
  };

  /**
   * What the page's other parts are told of: a run ended; the text compiled,
   * or a run begun or ended, or the solver changed, any of which can put the
   * results and the page out of step or in it again (stale); the theme
   * changed, the state about to be stored, the text about to be replaced by
   * another ({ solver }: whether the solver's settings go with it); and of the
   * editor: its copy painted, the line at fault marked or not, the cursor
   * moved. Each a list of functions.
   */
  const on = { result: [], stale: [], theme: [], save: [], replace: [], forget: [], painted: [], marked: [], caret: [] };
  const tell = (what, ...args) => on[what].forEach((fn) => {
    try { fn(...args); } catch (e) { reportFailure(`facsimile ${what}`, e); }
  });

  /* ---------------------------------------------------------------------
     Nothing drawn anew under a press

     A click is what the browser makes of a press and a release on one and the
     same element. Where a button is drawn anew in between there is no click:
     the reader has pressed it, and nothing happens. In Safari it is enough
     that the button's word is written again, be it the same word. And it is
     often the press that has it drawn, for it leaves the field that was typed
     in, whose `change` is told while the pointer is still down.

     So what has buttons in it and can be drawn at such a moment -- as a
     compile comes back, a run ends, or a field is left -- asks underPress
     first, and waits for its turn. What pushes the buttons down the page, a
     line that comes and goes over them, waits for the same reason.
     --------------------------------------------------------------------- */
  let pressed = null;          // what the pointer, or the space bar, is down on
  let pressTimer = 0;
  const putOff = new Set();    // what is to be drawn once it is up

  /** Whether something in `box` is being pressed: `draw` is then called when that is over, and is not to go on now. */
  function underPress(box, draw) {
    const wait = !!pressed && box.contains(pressed);
    if (wait) putOff.add(draw); else putOff.delete(draw);
    return wait;
  }
  function endPress(ms) {
    clearTimeout(pressTimer);
    pressTimer = setTimeout(() => {
      pressed = null;
      const draws = [...putOff];
      putOff.clear();
      draws.forEach((draw) => draw());
    }, ms);
  }
  function startPress(el) {
    clearTimeout(pressTimer);
    pressed = el;
  }
  const PRESS = {
    // A select opens its list at once: there is no click to wait for, and the list may keep the release to itself.
    pointerdown: (ev) => { if (ev.isPrimary && !ev.button && !ev.target.closest('select')) startPress(ev.target); },
    keydown: (ev) => { if (ev.key === ' ' && ev.target.matches('button, input[type="checkbox"]')) startPress(ev.target); },
    // The click comes with the release, but a finger's a moment after it.
    pointerup: (ev) => endPress(ev.pointerType === 'mouse' ? 0 : 400),
    keyup: () => { if (pressed) endPress(0); },
    pointercancel: () => endPress(0),
    // What the click itself has drawn is drawn at once.
    click: () => { pressed = null; endPress(0); },
    // A release the page was not told of, such as one over the browser's own menu.
    pointermove: (ev) => { if (pressed && !ev.buttons) endPress(0); },
  };
  for (const [type, does] of Object.entries(PRESS)) window.addEventListener(type, does, { capture: true, passive: true });

  /** A cheap, stable fingerprint of a text. Not a checksum: only equality. */
  function stampOf(text) {
    const str = String(text);
    let h = 5381;
    for (let i = 0; i < str.length; i++) h = ((h * 33) ^ str.charCodeAt(i)) >>> 0;
    return `${str.length.toString(36)}-${h.toString(36)}`;
  }

  /** The section a line of model text opens, by name, as the compiler reads it; null for any other line. */
  function sectionName(raw) {
    const sec = FacsimileModel.sectionOf(raw);
    return sec && sec.name;
  }

  /** The <SETTINGS> lines of a text, in order: name -> { value as written, comment }, the two parted as the compiler parts them. */
  function settingLines(text) {
    const out = new Map();
    let inSettings = false;
    for (const raw of String(text).split('\n')) {
      const section = sectionName(raw);
      if (section) { inSettings = section === 'SETTINGS'; continue; }
      if (!inSettings) continue;
      const { code, comment } = FacsimileModel.stripComment(raw);
      const m = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(code);
      if (m) out.set(m[1], { value: m[2], comment });
    }
    return out;
  }

  /**
   * The text with its whole <SETTINGS> section taken out.
   *
   * What is left is the model proper: the species, the reactions, the
   * equations. The panel only ever writes settings, so two texts whose
   * remainders are equal differ only in ways the panel put there -- which is
   * what makes it safe to rebuild one from the other.
   */
  function modelBody(text) {
    const kept = [];
    let inSettings = false;
    for (const raw of String(text).split('\n')) {
      const section = sectionName(raw);
      if (section) inSettings = section === 'SETTINGS';
      if (!inSettings) kept.push(raw);
    }
    return kept.join('\n');
  }

  /**
   * Bring a stored text forward to the built-in model it was based on.
   *
   * The page restores what was in the editor last time, drafts included, which
   * is right until the built-in model itself changes underneath it. Then the
   * stored copy wins for ever and nothing the reader does to the browser --
   * hard reload, cleared cache -- touches it, because it is in localStorage
   * and not the cache. A scenario that wants a setting the old text has no
   * line for then cannot be applied, which is how this is usually noticed.
   *
   * So: settings carried over onto the new text when nothing else was edited,
   * and the reader's own edits kept, with a word about it, when they were.
   */
  function migrateStoredText() {
    if (state.storedStamp === stampOf(FACSIMILE_DEFAULT_MODEL)) return;
    if (state.text === FACSIMILE_DEFAULT_MODEL) return;
    // Whether the model itself was edited. Recorded at save time against the
    // built-in model of that session, because it cannot be worked out here: a
    // stored body that differs from today's built-in one differs either
    // because the reader changed it or because the built-in did, and the two
    // look identical afterwards. A state stored before this was recorded
    // (`null`) is asked the question anyway, which errs towards keeping the
    // reader's text -- the answer that throws nothing away.
    const edited = state.storedEdited === null
      ? modelBody(state.text) !== modelBody(FACSIMILE_DEFAULT_MODEL)
      : state.storedEdited;
    if (edited) {
      state.textNote = 'Note: the built-in model has been updated since the text in the editor was '
        + 'saved, and that text is what you are looking at -- it is kept in this browser and a '
        + 'reload does not touch it. Reset, under Model file in the panel, takes the new one and '
        + 'puts this text aside.';
      return;
    }
    let next = FACSIMILE_DEFAULT_MODEL;
    for (const [name, { value }] of settingLines(state.text)) {
      const t = textWithSetting(next, name, value);
      if (t !== null) next = t;
    }
    // Reached only when the built-in model changed and the text differed from
    // it, so there is always something to say.
    state.text = next;
    state.textNote = 'The built-in model has been updated; your settings were carried over to it.';
  }

  /**
   * Bring a stored tolerance forward, as the text is: a case kept at the one
   * its scenario came with goes on at the one the scenario comes with now, and
   * is said to. A tolerance the reader typed is theirs, and so is that of a
   * model they have edited.
   *
   * What the scenario came with is kept with the state (`ownRtol`). A state
   * from before that was kept says nothing of it, and of the scenarios it can
   * be of only those that come with 1e-8 now have changed: from 1e-5.
   */
  function migrateStoredTol() {
    if (bodyEdited(state.text)) return;
    const from = state.storedOwnTol ? presetOf(state.basedOn)
      : (caseOf(settingsNow(), state.text).near || {}).preset;
    if (!from) return;
    const now = fmtTol(from.solver.rtol);
    const was = state.storedOwnTol || (now === '1e-8' ? '1e-5' : now);
    if (was === now || Number(state.solver.rtol) !== Number(was)) return;
    state.solver.rtol = now;
    const note = `${from.id} now comes with a relative tolerance of ${now}, and the ${was} kept in this browser has been changed to it.`;
    state.textNote = state.textNote ? `${state.textNote} ${note}` : note;
  }

  /**
   * What a text is to a run: the settings by their values, 1 and 1.0 the
   * same, and the rest of it as it is written. Two texts with the same key
   * give the same run.
   */
  function runKey(text) {
    const settings = [...settingLines(text)].map(([name, { value }]) => [name, value !== '' && Number.isFinite(Number(value)) ? Number(value) : value]);
    return `${JSON.stringify(settings)}\n${modelBody(text)}`;
  }

  let builtInBody = null;
  /** Whether a text's model is another than the built-in one: its settings are not asked about. */
  function bodyEdited(text) {
    if (builtInBody === null) builtInBody = modelBody(FACSIMILE_DEFAULT_MODEL);
    return text !== FACSIMILE_DEFAULT_MODEL && modelBody(text) !== builtInBody;
  }

  function saveState() {
    readView();
    tell('save');
    const from = presetOf(state.basedOn);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        text: state.text, presetId: state.presetId, solver: state.solver,
        sideWidth: state.sideWidth, sections: state.sections, syntax: state.syntax,
        basedOn: state.basedOn, source: state.source, view: state.view, kept: state.kept,
        // Which built-in model this text was written against. Without it a
        // stored text shadows the built-in one for ever: the page restores it
        // on every visit, so a hard reload with an empty cache changes
        // nothing, and a model that has since gained a setting cannot be
        // given one -- "the model text has no line for H2OPAIR".
        modelStamp: stampOf(FACSIMILE_DEFAULT_MODEL),
        // And whether the reader had edited the model itself, judged against
        // the built-in model of THAT session. Asking the question later, of a
        // built-in model that has since moved on, cannot tell an edit from an
        // update -- which is the whole difficulty.
        textEdited: bodyEdited(state.text),
        // And the tolerance the scenario comes with, for the day it comes
        // with another: see migrateStoredTol.
        ownRtol: from ? fmtTol(from.solver.rtol) : undefined,
      }));
    } catch (e) { /* storage unavailable: nothing to do */ }
  }
  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const s = JSON.parse(raw);
      if (typeof s.text === 'string' && s.text.trim()) state.text = s.text;
      // Settings used to be kept beside the text rather than in it. A session
      // stored by that version has the reader's edits only in `overrides`, so
      // they are written into the text here instead of being dropped.
      if (s.overrides && typeof s.overrides === 'object') {
        for (const [name, value] of Object.entries(s.overrides)) {
          const next = textWithSetting(state.text, name, value);
          if (next !== null) state.text = next;
        }
      }
      state.storedStamp = typeof s.modelStamp === 'string' ? s.modelStamp : null;
      state.storedEdited = typeof s.textEdited === 'boolean' ? s.textEdited : null;
      state.storedOwnTol = typeof s.ownRtol === 'string' ? s.ownRtol : null;
      if (typeof s.presetId === 'string') state.presetId = s.presetId;
      if (s.solver && typeof s.solver === 'object') Object.assign(state.solver, s.solver);
      if (Number.isFinite(s.sideWidth)) state.sideWidth = s.sideWidth;
      if (s.sections && typeof s.sections === 'object') state.sections = s.sections;
      if (typeof s.syntax === 'boolean') state.syntax = s.syntax;
      if (typeof s.basedOn === 'string') state.basedOn = s.basedOn;
      if (typeof s.source === 'string') state.source = s.source;
      if (s.view && typeof s.view === 'object') {
        for (const [k, v] of Object.entries(s.view)) if (typeof v === typeof state.view[k]) state.view[k] = v;
        if (!Array.isArray(state.view.series)) state.view.series = [];
      }
      if (s.kept && typeof s.kept === 'object') state.kept = s.kept;
    } catch (e) { /* a corrupt entry: start fresh */ }
  }

  /** The controls of the Charts and the Table tab as `state.view` has them. */
  function writeView() {
    const v = state.view;
    const choose = (id, value) => { const el = $(id); if ([...el.options].some((o) => o.value === value)) el.value = value; };
    choose('facXAxis', v.x);
    choose('facTableCols', v.cols);
    choose('facTableRows', v.rows);
    $('facXMin').value = v.xMin;
    $('facYMin').value = v.yMin;
    $('facLogY').checked = v.logY;
    $('facCustomLog').checked = v.customLog;
    pickedSeries = v.series.filter((nm) => typeof nm === 'string');
  }
  /** ... and `state.view` as the controls now are. Which tab is open is noted as it is opened. */
  function readView() {
    if (!booted) return;
    Object.assign(state.view, {
      x: $('facXAxis').value, xMin: $('facXMin').value, logY: $('facLogY').checked, yMin: $('facYMin').value,
      series: selectedSeries(), customLog: $('facCustomLog').checked,
      cols: $('facTableCols').value, rows: $('facTableRows').value,
    });
  }

  /* ---------------------------------------------------------------------
     Worker (or inline fallback)
     --------------------------------------------------------------------- */
  let booted = false;             // set once the controls hold what was stored
  let worker = null;
  let workerBroken = false;
  let workerKind = 'none';        // 'worker' | 'inline'
  let workerSolvers = null;       // what the worker says it can run, once asked
  const INLINE_NOTE = 'No background worker is available here, so a run holds the page '
    + 'while it lasts. Short runs are fine; the Julia ports are not offered.';
  let nextId = 1;
  const pending = new Map();   // id -> { resolve, reject, onProgress }

  /**
   * Get the work off the main thread if there is anywhere to put it.
   *
   * Running on the page itself is a last resort and a bad one: no repaint, so
   * the progress bar never moves, and no event loop, so Stop cannot be
   * clicked. A run of a second is a stutter; a Julia-port run on this model
   * can take minutes, and minutes on the main thread is a frozen tab.
   */
  function ensureWorker() {
    if (worker || workerBroken) return;
    if (typeof Worker === 'undefined') { workerBroken = true; workerKind = 'inline'; return; }
    try {
      worker = new Worker(WORKER_URL);
      workerKind = 'worker';
      worker.onmessage = (ev) => dispatch(ev.data);
      worker.onerror = (ev) => {
        // Said here, and in the status line: the page goes on without it.
        ev.preventDefault();
        reportFailure('facsimile worker', ev.message || ev);
        try { worker.terminate(); } catch (e) { /* ignore */ }
        worker = null;
        workerBroken = true;
        workerKind = 'inline';
        for (const [id, p] of pending) {
          pending.delete(id);
          p.reject(new Error('The background worker failed; the page will run inline instead'));
        }
        setStatus(INLINE_NOTE, 'error');
      };
      askCapabilities();
    } catch (e) {
      workerBroken = true;
      worker = null;
      workerKind = 'inline';
    }
  }

  /** Ask the worker what it can run, and remember the answer. */
  function askCapabilities() {
    workerSolvers = null;
    request({ type: 'capabilities' })
      .then((reply) => { workerSolvers = reply.solvers || null; })
      .catch(() => { workerSolvers = null; });
  }

  function dispatch(msg) {
    const p = pending.get(msg.id);
    if (!p) return;
    if (msg.type === 'progress') { if (p.onProgress) p.onProgress(msg); return; }
    pending.delete(msg.id);
    if (msg.type === 'error') { const err = new Error(msg.error.message); Object.assign(err, msg.error, { stage: msg.stage, trace: msg.trace, partial: msg.partial }); p.reject(err); }
    else p.resolve(msg);
  }

  function request(msg, onProgress) {
    ensureWorker();
    msg.id = nextId++;
    return new Promise((resolve, reject) => {
      pending.set(msg.id, { resolve, reject, onProgress });
      if (worker) worker.postMessage(msg);
      else {
        // Inline: the handler replies synchronously through dispatch.
        setTimeout(() => {
          try { handleFacsimileMessage(msg, (m) => dispatch(m)); } catch (e) { pending.delete(msg.id); reject(e); }
        }, 0);
      }
    });
  }

  /**
   * Ends whatever the worker is doing, by ending the worker.
   *
   * Everything waiting on it is rejected as stopped rather than as failed:
   * some of those are compiles queued behind the run, and a compile that never
   * got its turn has nothing to say about the model.
   */
  function restartWorker() {
    if (worker) { try { worker.terminate(); } catch (e) { /* ignore */ } }
    worker = null;
    for (const [id, p] of pending) {
      pending.delete(id);
      p.reject(Object.assign(new Error('stopped'), { stopped: true }));
    }
  }

  /* ---------------------------------------------------------------------
     The settings, which live in the model text

     There is one copy of a setting and it is the line in the text. The panel
     on the left is a view of those lines: editing a field rewrites its line,
     and editing the line shows up in the field at the next compile. An earlier
     version kept the panel's values in a map beside the text, which meant the
     text said one thing and the run did another -- a setting typed over in the
     panel never reached the file you saved, and one typed into the text was
     silently ignored by the run.
     --------------------------------------------------------------------- */

  /**
   * The model text with one setting's value replaced.
   *
   * The line is found by name inside <SETTINGS> rather than by the line number
   * the compiler reported, so it still works when the text has been edited
   * since and the compile is a moment behind. Everything else on the line --
   * the name, the padding, the comment -- is left exactly as it was, the
   * comment in its column for as long as the value leaves a blank before it:
   * a setting changed and changed back is the text there was. A comment is
   * what the compiler takes for one: from a '#', a ';' or '!!' on.
   *
   * @returns {string|null} the new text, or null when there is no such line
   */
  function textWithSetting(text, name, value) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(String(name))) return null;
    const lines = String(text).split('\n');
    const line = new RegExp(`^(\\s*${name}\\s*=\\s*)([^#;]*?)(\\s*(?:(?:#|;|!!).*)?)$`);
    let inSettings = false;
    for (let i = 0; i < lines.length; i++) {
      const section = sectionName(lines[i]);
      if (section) { inSettings = section === 'SETTINGS'; continue; }
      if (!inSettings) continue;
      const m = line.exec(lines[i]);
      if (!m) continue;
      const current = m[2].trim();
      let next = String(value).trim();
      // Already that. Said as a number as well as a string, so that applying a
      // scenario whose 3.0E-3 the text spells 0.003 leaves the line alone
      // rather than reformatting every setting it touches.
      if (current === next) return String(text);
      const a = Number(current);
      const b = Number(next);
      if (Number.isFinite(a) && Number.isFinite(b) && a === b) return String(text);
      const gap = /^\s+(?=\S)/.exec(m[3]);
      if (gap) {
        const column = m[2].length + gap[0].length;
        next = next.length < column ? next.padEnd(column) : `${next} `;
        lines[i] = m[1] + next + m[3].slice(gap[0].length);
      } else lines[i] = m[1] + next + m[3];
      return lines.join('\n');
    }
    return null;
  }

  /** Every setting of a preset, written into the text. */
  function textWithPreset(text, preset) {
    let out = text;
    const missing = [];
    for (const [name, value] of Object.entries(preset.settings || {})) {
      const next = textWithSetting(out, name, value);
      if (next === null) missing.push(name); else out = next;
    }
    return { text: out, missing };
  }

  /**
   * Puts new text in front of the reader without moving them.
   *
   * Assigning to a textarea's value sends the caret to the start and scrolls
   * to the top, which is a long way to be thrown when all that happened is
   * that a number changed in a panel on the other side of the page.
   */
  function setModelText(text) {
    const ta = $('facModelText');
    const { selectionStart, selectionEnd, scrollTop } = ta;
    state.text = text;
    ta.value = text;
    try { ta.setSelectionRange(selectionStart, selectionEnd); } catch (e) { /* not focused */ }
    ta.scrollTop = scrollTop;
    renderHighlight();
  }

  /**
   * What a case is called, by its settings and its text: the scenario it is,
   * the one it is nearest to with what is different, or the file a model of
   * one's own came from.
   *
   * Asked after every compile, so the scenario list answers for what the text
   * currently says however the text got that way -- typed into the panel,
   * typed into the model, or loaded from a file.
   */
  function caseOf(settings, text) {
    const near = FacsimileRuns.nearest(settings, FACSIMILE_PRESETS, state.basedOn);
    return {
      id: near && !near.changes.length ? near.preset.id : '',
      near,
      name: FacsimileRuns.caseName(near, { edited: bodyEdited(text), source: state.source }),
    };
  }

  /**
   * What the text in the editor is called as it stands. What the last compile
   * said of it is of the text as it was then; for one changed since, or one
   * that does not compile, the settings are taken as they are written.
   */
  function nameNow() {
    if (state.compiledText === state.text && !state.compileError) return state.caseName;
    return caseOf(settingsNow(), state.text).name;
  }
  function settingsNow() {
    if (state.compiledText === state.text && !state.compileError) return state.compiled.settings;
    return [...settingLines(state.text)].map(([name, { value }]) => ({ name, value, expr: value }));
  }

  function presetOptions() {
    const sel = $('facPreset');
    sel.innerHTML = '<option value="">— custom —</option>' + FACSIMILE_PRESETS.map((p) => `<option value="${esc(p.id)}">${esc(p.id)}</option>`).join('');
    sel.value = state.presetId || '';
    const p = FACSIMILE_PRESETS.find((x) => x.id === state.presetId);
    $('facPresetDesc').textContent = p ? p.label
      : state.caseName ? `${state.caseName}. Settings as typed below.` : 'Settings as typed below.';
    // Where the case is defined. Only the presets have one: settings typed by
    // hand are nobody's case, and claiming a citation for them would be wrong.
    const ref = $('facPresetRef');
    ref.textContent = p && p.reference ? p.reference : '';
    ref.hidden = !ref.textContent;
  }

  /*
    THE CASE SETTINGS: a row to each line of <SETTINGS>, a view of those lines.

    The rows stay for as long as the settings are the same ones, and only what
    the text says is written into their fields. A row made anew is a field
    taken from under the reader's hands: with a value typed, Tab, and the next
    one begun, the compile of the first left the second at its old value with
    the new letters after it, 27.830 for 30. For the same reason nothing is
    written into a field that is being typed in, and where the settings are
    others than before the new rows wait until it has been left.

    What a field shows is what its line says now, which the last compile need
    not have seen; what the value works out to is the compile's to say, and is
    on the field as data-value, which is what the tests wait on. Each row ends
    in an (i) whose topic is made from the line (caseTopic).
  */
  let rowsDrawn = '';          // the settings the rows are of
  function renderSettings() {
    const box = $('facSettings');
    const m = state.compiled;
    if (!m) { box.innerHTML = '<p class="fac-muted">The model text does not compile; see the Model tab.</p>'; return; }
    const at = document.activeElement;
    const typing = at.tagName === 'INPUT' && box.contains(at) && at.value !== at.defaultValue;
    const rows = JSON.stringify([m.settings.map((s) => [s.name, s.comment, !!s.isTable]), m.tableNames]);
    if (rows !== rowsDrawn) {
      // Once it has been left, and the keyboard is where it was going.
      if (typing) { at.addEventListener('blur', () => setTimeout(renderSettings), { once: true }); return; }
      if (underPress(box, renderSettings)) return;
      makeRows(box, m);
      rowsDrawn = rows;
    }
    const lines = settingLines(state.text);
    for (const s of m.settings) {
      const field = box.querySelector(`[data-setting="${CSS.escape(s.name)}"]`);
      const says = lines.has(s.name) ? lines.get(s.name).value : s.expr;
      if (field.value !== says && !(typing && field === at)) field.value = says;
      field.defaultValue = says;
      field.dataset.value = String(s.value);
    }
    refreshInfo();
  }
  function makeRows(box, m) {
    const html = m.settings.map((s) => {
      const id = `facSet-${s.name}`;
      const control = s.isTable
        ? `<select id="${esc(id)}" data-setting="${esc(s.name)}" data-on-change="fac:settingChanged">${m.tableNames.map((t) => `<option value="${esc(t)}">${esc(t)}</option>`).join('')}</select>`
        : `<input type="text" id="${esc(id)}" data-setting="${esc(s.name)}" spellcheck="false" data-on-change="fac:settingChanged">`;
      return `<div class="fac-row"><label for="${esc(id)}">${esc(s.comment || s.name)}<span class="fac-name">${esc(s.name)}</span></label>${control}`
        + `<span class="kvot-info-slot" data-info-key="${esc(`case:${s.name}`)}"></span></div>`;
    }).join('');
    // The keyboard stays on what it is on: a field, or the (i) beside it.
    const at = document.activeElement;
    const which = box.contains(at) && ['data-setting', 'data-info'].find((a) => at.hasAttribute(a));
    const was = which && `[${which}="${CSS.escape(at.getAttribute(which))}"]`;
    box.innerHTML = html || '<p class="fac-muted">The model has no &lt;SETTINGS&gt; section.</p>';
    // The topics are registered again, with one for each setting there is now, and the new slots filled.
    setupInfo();
    const again = was && box.querySelector(was);
    if (again) again.focus();
  }

  function readSolverControls() {
    const s = state.solver;
    s.method = $('facMethod').value;
    s.bdf = $('facBdf').checked;
    s.rtol = $('facRtol').value.trim();
    s.atol = $('facAtol').value.trim();
    s.atolSpecies = $('facAtolSpecies').value;
    s.norm = $('facNorm').value;
    s.normControl = $('facNormControl').checked;
    s.maxOrder = parseInt($('facMaxOrder').value, 10) || 5;
    s.minOrder = parseInt($('facMinOrder').value, 10) || 1;
    s.hmaxYears = $('facHmax').value.trim();
    s.h0Years = $('facH0').value.trim();
    s.matrix = $('facMatrix').value;
    s.jacobianMode = $('facJacobian').value;
    s.kappa = $('facKappa').value.trim();
    s.maxJacAge = $('facJacAge').value.trim();
    s.maxSteps = $('facMaxSteps').value.trim();
    s.belowTolRun = $('facBelowTol').value.trim();
    s.stagnationTol = $('facStagnation').value.trim();
    s.maxPoints = $('facMaxPoints').value.trim();
    s.autoAtol = $('facAutoAtol').checked;
    s.smoothEst = $('facSmoothEst').checked;
    s.clamp = $('facClamp').checked;
    s.nonNegative = $('facNonNeg').checked;
  }
  /*
    Which of the solver settings a method reads, the rows of the rest hidden
    and named, and what a method is called in prose: facsimile-solver-panel.js,
    which rtm.html's panel shares.
  */
  const { optionsFor, readsBdf, isPort, listOf } = FacsimileSolverPanel;

  /**
   * Show only the settings the chosen method actually reads, and name the
   * ones that are hidden underneath, rather than letting them simply vanish.
   */
  function updateSolverOptions() {
    const lines = FacsimileSolverPanel.show(document, $('facMethod').value, methodLabel());
    // A complaint about what is in the per-species box goes first: it is the
    // one thing here that stops a run, so it should not be read last.
    const complaint = checkAtolSpecies();
    if (complaint) lines.unshift(complaint);
    const note = $('facSolverNote');
    if (!lines.length) { note.hidden = true; note.textContent = ''; return; }
    note.hidden = false;
    note.textContent = lines.join(' ');
  }

  /** What to call the chosen method in prose: NDF as BDF, QNDF as QBDF, with the BDF formulas switch on. */
  function methodLabel() {
    return FacsimileSolverPanel.methodLabel($('facMethod'), $('facBdf'));
  }

  function writeSolverControls() {
    const s = state.solver;
    // A visit from before ode23s and SciPy's were taken off the menu has one
    // of them stored, and one from before the built-in solver was named for
    // its formulas has 'ode15s'. Assigning a value no option carries leaves
    // the select blank and the run then asks for a solver that is not there,
    // so anything unknown is put back on the NDF here -- and in state, or the
    // next save would store it again.
    const menu = $('facMethod');
    if (s.method === 'ode15s') s.method = 'ndf';
    // BDF and QBDF were entries of their own, and are now the BDF formulas
    // switch on the NDF and on QNDF: a visit that had one chosen gets that
    // method with the switch on, which is the same run.
    if (s.method === 'bdf') { s.method = 'ndf'; s.bdf = true; }
    if (s.method === 'julia_qbdf') { s.method = 'julia_qndf'; s.bdf = true; }
    if (!Array.prototype.some.call(menu.options, (o) => o.value === s.method)) s.method = 'ndf';
    menu.value = s.method;
    $('facBdf').checked = !!s.bdf;
    $('facRtol').value = s.rtol;
    $('facAtol').value = s.atol;
    $('facAtolSpecies').value = s.atolSpecies;
    $('facNorm').value = s.norm;
    $('facNormControl').checked = !!s.normControl;
    $('facMaxOrder').value = String(s.maxOrder);
    $('facMinOrder').value = String(s.minOrder);
    $('facHmax').value = s.hmaxYears;
    $('facH0').value = s.h0Years;
    $('facMatrix').value = s.matrix;
    $('facJacobian').value = s.jacobianMode;
    $('facKappa').value = s.kappa;
    $('facJacAge').value = s.maxJacAge;
    $('facMaxSteps').value = s.maxSteps;
    $('facBelowTol').value = s.belowTolRun;
    $('facStagnation').value = s.stagnationTol;
    $('facMaxPoints').value = s.maxPoints;
    $('facAutoAtol').checked = !!s.autoAtol;
    $('facSmoothEst').checked = s.smoothEst !== false;
    $('facClamp').checked = !!s.clamp;
    $('facNonNeg').checked = !!s.nonNegative;
    updateSolverOptions();
    refreshInfo();
  }

  function setStatus(text, tone) {
    const el = $('facStatus');
    el.textContent = text;
    el.className = 'fac-status' + (tone === 'error' ? ' error' : tone === 'ok' ? ' ok' : '');
  }
  /**
   * The bar, as the share of the simulated time already solved.
   *
   * Never narrower than a sliver while a run is going on. The fill carries the
   * moving stripes that say the run is alive, and a run that is a thousandth
   * of one per cent through -- which is where a solver that is struggling
   * spends its time, and exactly when the reader most wants to know something
   * is still happening -- rounds to a width of zero and has nothing to animate.
   * An empty bar beside a running solver reads as a hung page.
   */
  const PROGRESS_MIN = 1.5;

  /**
   * The progress bar: how far, and whether anything is happening.
   *
   * `null` puts it away. Any other value shows it, moving the stripes -- the
   * fill alone is not enough, because a stiff case spends its first seconds
   * at a fraction that rounds to zero.
   */
  function setProgress(frac) {
    const bar = $('facProgress');
    if (frac == null) { bar.hidden = true; bar.classList.remove('working'); return; }
    bar.hidden = false;
    bar.classList.add('working');
    const pct = Math.max(PROGRESS_MIN, Math.min(100, 100 * frac));
    bar.firstElementChild.style.width = `${pct.toFixed(1)}%`;
  }

  /*
    The browser's own tab, while something runs: its title says how far it has
    come, so that runs can be left for another tab and still be followed. Where
    they end out of sight it says how they ended, until the page is looked at
    again. `what` is 'run', or 'compare' for the Compare tab's; with both at
    work it is the one with more left to do.
  */
  const PAGE_TITLE = document.title;
  const atWork = new Map();
  function titleProgress(what, frac, how = '') {
    if (frac == null) atWork.delete(what); else atWork.set(what, frac);
    const says = atWork.size ? `${Math.floor(100 * Math.min(...atWork.values()))} %` : document.hidden ? how : '';
    document.title = says ? `${says} · ${PAGE_TITLE}` : PAGE_TITLE;
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !atWork.size) document.title = PAGE_TITLE; });

  /* ---------------------------------------------------------------------
     The panel itself: which of it is open. How wide it is, is
     facsimile-ui-panel.js's.
     --------------------------------------------------------------------- */

  /**
   * Charts do not notice that their container changed width; they notice the
   * window changing. So whatever changes their width says so here: the drag of
   * the panel's edge, the full window, a tab coming back that was hidden when
   * the width changed. Every chart of the page, whichever file draws it.
   */
  function resizeCharts() {
    if (typeof Plotly === 'undefined') return;
    for (const el of document.querySelectorAll('.fac-pane .plot.js-plotly-plot')) {
      if (el.hidden) continue;
      // A chart on a tab that is not the one on screen has no width to be
      // measured against; it is measured when that tab comes back.
      if (!(el.getBoundingClientRect().width > 0)) continue;
      try { Plotly.Plots.resize(el); } catch (e) { /* not laid out yet */ }
    }
  }

  /**
   * The sections of the panel, open or closed as they were left.
   *
   * Wired here rather than through the site's action dispatcher because
   * `toggle` is one of the events that does not bubble, so a delegated
   * listener on the document never sees it.
   */
  /**
   * The advanced half of the Solver panel, folded away by default.
   *
   * Method, rtol and atol are what a reader changes; the other fifteen are
   * there for when one of them is not enough, and arriving as a wall of them
   * makes the panel look harder than it is. Remembered between visits in the
   * same map as the <details> sections, under a key no section can take.
   *
   * The container is what carries `hidden`, not the rows: updateSolverOptions
   * owns each row's `hidden` -- it is how a setting the chosen method does not
   * read is taken away -- so sharing the attribute would have the two
   * overwrite each other on every redraw.
   */
  const ADVANCED_KEY = 'sec-solver-advanced';

  function showSolverAdvanced(open) {
    const box = $('facSolverAdvanced');
    const btn = $('facSolverMore');
    if (!box || !btn) return;
    box.hidden = !open;
    btn.textContent = open ? 'Hide advanced settings' : 'Advanced settings';
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  function initSolverAdvanced() {
    showSolverAdvanced(!!state.sections[ADVANCED_KEY]);
  }

  function toggleSolverAdvanced() {
    const open = !state.sections[ADVANCED_KEY];
    state.sections[ADVANCED_KEY] = open;
    showSolverAdvanced(open);
    saveState();
  }

  function initSections() {
    document.querySelectorAll('details.fac-sec').forEach((sec) => {
      if (Object.prototype.hasOwnProperty.call(state.sections, sec.id)) sec.open = !!state.sections[sec.id];
      sec.addEventListener('toggle', () => {
        state.sections[sec.id] = sec.open;
        saveState();
      });
    });
  }

  /* ---------------------------------------------------------------------
     Compile
     --------------------------------------------------------------------- */
  let compileTimer = null;
  let compileWanted = false;
  /**
   * Compiles once the typing stops.
   *
   * While a run is going the worker is busy with it -- it has one thread, and
   * a message sent now would sit in its queue until the run ended, or be
   * thrown away with it when the reader pressed Stop. So the wish is held and
   * granted when the run is over, and so is one that comes due after a run
   * has begun.
   */
  function scheduleCompile(delay = 400) {
    if (state.running) { compileWanted = true; return; }
    clearTimeout(compileTimer);
    compileTimer = setTimeout(() => {
      if (state.running) { compileWanted = true; return; }
      compile().catch((e) => reportFailure('compile', e));
    }, delay);
  }

  /** So many of a thing: 1 reaction, 264 reactions. */
  const counted = (n, thing) => `${n} ${thing}${n === 1 ? '' : 's'}`;

  /** Whether a tab's pane is the one on screen. */
  const paneVisible = (name) => !$(`pane-${name}`).hidden;

  /**
   * Compiles the model text.
   *
   * `reveal` is what separates a compile the reader asked for -- Apply, Run,
   * Check Jacobian, opening a file -- from the one that follows their typing.
   * Only the first may move the caret to the line at fault. See `markLine`.
   */
  async function compile({ reveal = false } = {}) {
    // This is the text as it stands, so one still waiting on its timer has nothing left to do.
    clearTimeout(compileTimer);
    saveState();
    // Read before the attempt, and reported whichever way it goes: a text kept
    // from an older built-in model often does not compile against the new one,
    // and that is precisely when the reader needs to hear that the text is a
    // stored one rather than being left with "X is not defined".
    const note = state.textNote ? ` ${state.textNote}` : '';
    state.textNote = null;
    // What comes back is of this text, whatever has been typed by then.
    const { text } = state;
    try {
      const reply = await request({ type: 'compile', text, clampNegative: state.solver.clamp });
      state.compiled = reply.model;
      state.compileError = null;
      state.compiledText = text;
      // The scenario the text now describes, whoever changed it.
      const named = caseOf(reply.model.settings, text);
      state.presetId = named.id;
      state.caseName = named.name;
      if (named.id) state.basedOn = named.id;
      presetOptions();
      renderSettings();
      renderModelInfo();
      // Whether the model asks for output times is a property of the text,
      // so the row control answers for the text as it now stands rather than
      // waiting for the next run to redraw the table.
      syncRowsControls();
      // The Jacobian canvas and the generated code are worth a few hundred
      // kilobytes of work each; while the reader is typing in the editor both
      // panes are hidden, and switching to one redraws it anyway.
      if (paneVisible('jacobian')) drawJacobian();
      if (paneVisible('code')) showCode();
      renderStale();
      if (!state.running) setStatus(`Model compiled: ${reply.model.nspecies} species, ${counted(reply.model.nreactions, 'reaction')}, Jacobian with ${reply.model.nnz} non-zeros (${(100 * reply.model.density).toFixed(1)} % of the matrix). Ready to run.${note}`, 'ok');
      return true;
    } catch (e) {
      // Stopped on the way, not refused: the model text is whatever it was.
      if (e.stopped) return false;
      state.compileError = e;
      state.compiledText = text;
      renderSettings();
      renderModelInfo();
      renderStale();
      if (!state.running) {
        if (editingErrorLine()) setStatus(`Line ${e.line} is not finished yet.`, 'info');
        else setStatus(`The model text does not compile: ${e.message}${note}`, 'error');
      }
      if (reveal && e.line) markLine(e.line);
      return false;
    }
  }

  /** The 1-based line the caret sits on. */
  function caretLine(ta) {
    return ta.value.slice(0, ta.selectionStart).split('\n').length;
  }

  /**
   * Whether the caret is on the line the compiler is objecting to -- that is,
   * whether the reader is in the middle of writing the line it is about.
   * A half-typed line is not a mistake, and is not reported as one.
   */
  function editingErrorLine() {
    const e = state.compileError;
    const ta = $('facModelText');
    return !!(e && e.line && document.activeElement === ta && caretLine(ta) === e.line);
  }

  function renderModelInfo() {
    const el = $('facModelInfo');
    if (underPress(el, renderModelInfo)) return;
    const ta = $('facModelText');
    const e = state.compileError;
    if (e) {
      const editing = editingErrorLine();
      // The red border, like the wording, waits until the line is left alone.
      ta.classList.toggle('error', !editing);
      tell('marked');
      el.innerHTML = editing
        ? `<span class="fac-muted">Line ${e.line} is not finished yet — ${esc(e.message.replace(/^Line \d+: /, ''))}</span>`
        : `<span class="err">${esc(e.message)}</span>`
          + (e.line ? ` <button type="button" class="fac-btn secondary small" data-on-click="fac:gotoError">go to line ${e.line}</button>` : '');
      return;
    }
    ta.classList.remove('error');
    tell('marked');
    const m = state.compiled;
    if (!m) { el.textContent = ''; return; }
    const warn = m.warnings.length ? `<br>Notes: ${esc(m.warnings.join('; '))}` : '';
    const has = [`${m.nspecies} species`, counted(m.nreactions, 'reaction'), counted(m.equations.length, 'equation'),
      counted(m.outputs.length, 'output'), counted(m.events.length, 'event')];
    const named = (m.rateNames || []).length, times = (m.outputTimes || []).length;
    if (named) has.push(counted(named, 'named reaction rate'));
    if (m.nalgebraic) has.push(counted(m.nalgebraic, 'algebraic variable'));
    if (times) has.push(counted(times, 'output time'));
    el.innerHTML = `${has.join(', ')}. Jacobian: ${m.nnz} structurally non-zero ${m.nnz === 1 ? 'entry' : 'entries'} of ${m.nspecies * m.nspecies} (${
      (100 * m.density).toFixed(1)} %), ${counted(m.colours, 'column group')}.${warn}`;
  }

  /* ---------------------------------------------------------------------
     Syntax colouring for the model editor

     A textarea cannot colour its own text, so the coloured copy is a <pre>
     underneath it and the textarea's own text is made transparent over it.
     That keeps native editing whole -- undo, spell-check off, selection,
     the caret, middle-click paste -- which a contenteditable div would not,
     and it is why the two boxes must agree on every metric that decides
     where a character lands: font, size, line height, padding, border and
     tab size are set together in facsimile.css.
     --------------------------------------------------------------------- */

  /** Words that mean something in a particular section. */
  const HL_KEYWORDS = {
    REACTIONS: new Set(['kf', 'kb', 'keq', 'rf', 'rb', 'rate']),
    EVENTS: new Set(['up', 'down', 'both', 'stop']),
    TIMES: new Set(['log', 'lin']),
  };
  const HL_TOKEN = /(\s+)|((?:\d+\.?\d*|\.\d+)(?:[eEdD][+-]?\d+)?)|([A-Za-z_][A-Za-z0-9_]*)|([=%:@])|([\s\S])/g;
  const hlSpan = (cls, text) => `<span class="hl-${cls}">${esc(text)}</span>`;

  /** One line of the model text as HTML, given the section it is in. */
  function highlightLine(raw, section) {
    if (!raw) return '';
    const trimmed = raw.trim();
    if (trimmed.startsWith('*')) return hlSpan('com', raw);          // FACSIMILE comment line
    if (/^\s*<[^<>]*>\s*$/.test(raw)) return hlSpan('sec', raw);
    // The comment is whatever follows the first of #, !! and ; -- the same
    // three the compiler strips, so what is greyed out is what is ignored.
    let cut = -1;
    for (const mark of ['#', '!!', ';']) {
      const at = raw.indexOf(mark);
      if (at >= 0 && (cut < 0 || at < cut)) cut = at;
    }
    const code = cut < 0 ? raw : raw.slice(0, cut);
    const comment = cut < 0 ? '' : raw.slice(cut);
    const keywords = HL_KEYWORDS[section] || null;
    const fns = FacsimileModel.FUNCTIONS;
    let html = '';
    HL_TOKEN.lastIndex = 0;
    let m;
    while ((m = HL_TOKEN.exec(code)) !== null) {
      if (m[1] !== undefined) { html += esc(m[1]); continue; }
      if (m[2] !== undefined) { html += hlSpan('num', m[2]); continue; }
      if (m[3] !== undefined) {
        const word = m[3];
        const lower = word.toLowerCase();
        const rest = code.slice(HL_TOKEN.lastIndex);
        if (/^\s*\(/.test(rest) && fns[lower]) html += hlSpan('fn', word);
        else if (keywords && keywords.has(lower)) html += hlSpan('key', word);
        else html += esc(word);
        continue;
      }
      if (m[4] !== undefined) { html += hlSpan('op', m[4]); continue; }
      html += esc(m[5]);
    }
    return html + (comment ? hlSpan('com', comment) : '');
  }

  /*
    THE COLOURED COPY, REPAINTED A LINE AT A TIME: only the lines that are not
    as they were are coloured again, by kvot-line-painter.js, which rtm.html's
    editor shares. What a line's section is (lineSections) and how a line is
    coloured (highlightLine) are this page's own.

    With the colouring off the box shows its own text and there is no copy --
    except while Find's bar is open, whose marks need something to lie on: the
    copy is then drawn as the text is, uncoloured. A line drawn plain is told
    from the same line coloured by what stands for its section.
  */
  const PLAIN = '(as it is)';
  const copyDrawn = () => !!state.syntax || state.findOpen;

  /** Each line's section, resolved from the top down. */
  function lineSections(lines) {
    const secs = new Array(lines.length);
    let section = '';
    for (let i = 0; i < lines.length; i += 1) {
      section = sectionName(lines[i]) || section;
      secs[i] = section;
    }
    return secs;
  }

  const painter = KvotLinePainter.create({
    sectionsOf: (lines) => (state.syntax ? lineSections(lines) : new Array(lines.length).fill(PLAIN)),
    markup: (line, section) => (section === PLAIN ? esc(line) : highlightLine(line, section)),
  });

  /** Repaints the coloured copy and keeps it under the same part of the text. */
  function renderHighlight() {
    const pre = $('facHighlight');
    const ta = $('facModelText');
    if (!pre || !ta) return;
    const code = pre.firstElementChild;
    if (copyDrawn()) {
      painter.paint(code, ta.value);
      pre.scrollTop = ta.scrollTop;
      pre.scrollLeft = ta.scrollLeft;
    } else painter.clear(code);
    tell('painted');
  }

  /** Turns the colouring on or off, as the state has it. */
  function applySyntaxMode() {
    const box = $('facCodeBox');
    const check = $('facSyntax');
    if (check) check.checked = !!state.syntax;
    if (box) box.classList.toggle('hl', copyDrawn());
    renderHighlight();
  }

  /**
   * Puts the caret at the start of a line and scrolls it into view.
   *
   * A caret, deliberately, and never a selection: this is a textarea, and a
   * selected line is replaced wholesale by the next character typed. The first
   * version of this page selected the line at fault after every automatic
   * compile, so writing a new line at the end of the file selected what had
   * just been typed and the next keystroke wiped it. Nothing calls this now
   * except an action the reader took.
   */
  function markLine(line) {
    const ta = $('facModelText');
    const lines = ta.value.split('\n');
    let pos = 0;
    for (let i = 0; i < line - 1 && i < lines.length; i++) pos += lines[i].length + 1;
    try {
      ta.focus();
      ta.setSelectionRange(pos, pos);
      // Scroll the line into view: approximate by line height.
      const lh = parseFloat(getComputedStyle(ta).lineHeight) || 17;
      ta.scrollTop = Math.max(0, (line - 6) * lh);
    } catch (e) { /* selection unsupported */ }
  }

  /* ---------------------------------------------------------------------
     Run
     --------------------------------------------------------------------- */
  function solverPayload() {
    readSolverControls();
    const s = state.solver;
    const rtol = Number(s.rtol), atol = Number(s.atol);
    if (!(rtol > 0 && rtol < 1)) throw new Error('The relative tolerance must be a number between 0 and 1');
    if (!(atol >= 0)) throw new Error('The absolute tolerance must be a non-negative number');
    // Parsed here and sent as names, not as an array of 63 numbers: the worker
    // recompiles before it runs and resolves them against that compilation, so
    // a species list edited since the last compile cannot silently shift which
    // species a tolerance lands on.
    const { values: atolSpecies, complaint } = readAtolSpecies(s.atolSpecies);
    if (complaint) throw new Error(complaint);
    const hmaxYears = Number(s.hmaxYears || 0);
    if (!(hmaxYears >= 0)) throw new Error('The maximum step must be a non-negative number of years');
    const h0Years = Number(s.h0Years || 0);
    if (!(h0Years >= 0)) throw new Error('The first step must be a non-negative number of years');
    const tendSetting = state.compiled && state.compiled.settings.find((x) => x.name === 'TEND');
    const tendYears = tendSetting ? Number(tendSetting.value) : 500;
    if (!(tendYears > 0)) throw new Error('TEND (the simulated time in years) must be positive');
    const kappa = Number(s.kappa);
    if (!(kappa > 0 && kappa < 1)) throw new Error('The Newton tolerance must be a number between 0 and 1');
    const maxJacAge = Math.round(Number(s.maxJacAge));
    if (!(maxJacAge >= 1)) throw new Error('A Jacobian must be reused for at least one step');
    const maxSteps = Math.round(Number(s.maxSteps));
    if (!(maxSteps >= 100)) throw new Error('The step budget must be at least 100');
    const belowTolRun = Math.round(Number(s.belowTolRun));
    if (!(belowTolRun >= 0)) {
      throw new Error('Accepting failing steps must be a count of zero or more');
    }
    const stagnationTol = Number(s.stagnationTol);
    if (!(stagnationTol >= 0 && stagnationTol <= 1)) throw new Error('The stall tolerance must be a number from 0 to 1');
    const maxPoints = Math.round(Number(s.maxPoints));
    if (!(maxPoints >= 1000)) throw new Error('Points kept must be at least 1000');
    const minOrder = Math.min(s.minOrder, s.maxOrder);
    return {
      method: s.method, bdf: !!s.bdf, rtol, atol, atolSpecies, norm: s.norm, normControl: !!s.normControl,
      maxOrder: s.maxOrder, minOrder,
      hmaxSeconds: hmaxYears > 0 ? hmaxYears * YEAR_S : 0, h0Seconds: h0Years > 0 ? h0Years * YEAR_S : 0,
      matrix: s.matrix, jacobianMode: s.jacobianMode,
      kappa, maxJacAge, maxSteps, belowTolRun, stagnationTol, maxPoints,
      autoAtol: s.autoAtol, smoothEst: s.smoothEst, nonNegative: s.nonNegative, tendYears,
    };
  }

  /**
   * The per-species box's text read: the tolerances by species, and the first
   * thing wrong with it, in a sentence without its full stop ('' when nothing
   * is). Only the first: a list of them, rewritten on every keystroke, is
   * noise -- and fixing the first usually fixes the rest.
   */
  function readAtolSpecies(text) {
    const { values, errors } = FacsimileODE.parseSpeciesTolerances(text);
    if (errors.length) return { values, complaint: `Per-species absolute tolerance, ${errors[0]}` };
    const unknown = unknownSpecies(values);
    return {
      values,
      complaint: unknown.length
        ? `Per-species absolute tolerance: this model has no species called ${unknown.map((u) => `"${u}"`).join(', ')}`
        : '',
    };
  }

  /**
   * Read the per-species box, redden it if it cannot be used, and say why.
   *
   * @returns {string} the complaint, or '' when the box is usable
   */
  function checkAtolSpecies() {
    const box = $('facAtolSpecies');
    const { complaint } = readAtolSpecies(box.value);
    box.classList.toggle('bad', !!complaint);
    return complaint && `${complaint}.`;
  }

  /**
   * Which of `overrides`' names are not species of the model last compiled.
   *
   * Advisory only -- the run recompiles and checks again, which is the check
   * that counts. This one is so that a typo is caught while it is being typed
   * rather than after a click.
   */
  function unknownSpecies(overrides) {
    const known = state.compiled && state.compiled.species;
    if (!known) return [];
    const set = new Set(known.map((x) => String(x).toUpperCase()));
    return Object.keys(overrides).filter((name) => !set.has(name.toUpperCase()));
  }

  /**
   * Whether this solver can be run here, and if not, why not.
   *
   * Every method but the NDF and Auto needs a worker: on this model they can
   * run for minutes, and minutes on the main thread is a frozen tab with a
   * Stop button nobody can click. The NDF is quick enough to run inline when
   * there is no worker, and so is Auto, whose stiff part is the NDF's.
   */
  function methodRefusal(method) {
    // A model with algebraic variables is a differential-algebraic system.
    // Only the NDF takes a mass matrix, and Auto hands such a model to it; the
    // others would integrate the constraint residuals as if they were rates
    // of change, which is a wrong answer rather than a slow one. Said before
    // the run rather than thrown part-way through it.
    const m = state.compiled;
    if (m && m.nalgebraic && method !== 'ndf' && method !== 'auto') {
      return `This model has ${m.nalgebraic} algebraic variable${m.nalgebraic === 1 ? '' : 's'} `
        + `(${(m.algebraicNames || []).join(', ')}), which makes it a differential-algebraic `
        + `system. ${methodLabel()} takes no mass matrix. Use NDF, with its BDF `
        + 'formulas or without, or Auto, which hands such a model to the NDF.';
    }
    ensureWorker();
    // Where the run would happen first, because that explains the refusal
    // usefully; the stale-copy message is the fallback for a worker that is
    // missing something for a reason the placement does not account for.
    const quick = method === 'ndf' || FacsimileOdeJulia.quick(method);
    if (!quick && workerKind !== 'worker') {
      return `${methodLabel()} can run for minutes on this model, and `
        + `there is nowhere to run it but the page itself. ${INLINE_NOTE} Use NDF or Auto.`;
    }
    if (worker && workerSolvers && !workerSolvers.includes(method)) {
      return `The background worker does not have ${method}. That usually means the browser `
        + 'is holding an older copy of it; reload the page, with a hard reload if that does '
        + 'not do it.';
    }
    return null;
  }

  /**
   * What a run is of: the text as it is when Run is pressed, compiled, and the
   * solver's settings; null where it cannot be run, and the status line says
   * why. It is kept beside the result, since the text can be edited while the
   * run is going, or replaced by opening a file, and what is recorded about
   * the run -- the model the HDF5 file carries -- has to be what produced it.
   *
   * The compile comes first. How long the run is, and which species there are,
   * is the compiled text's to say, and a setting typed just before Run was
   * pressed is in the text and in no compile yet. It also calls off a compile
   * still waiting on its timer, which would queue behind the run in the
   * worker, its "Model compiled" replacing the run's "Done".
   */
  async function caseToRun() {
    const { text } = state;
    if (!(await compile({ reveal: true }))) return null;
    let solver;
    try { solver = solverPayload(); } catch (e) { setStatus(e.message, 'error'); return null; }
    const refusal = methodRefusal(solver.method);
    if (refusal) { setStatus(refusal, 'error'); return null; }
    return { model: state.compiled, solver, clamp: state.solver.clamp, text, scenario: state.presetId || 'custom', name: state.caseName };
  }

  /** Between a press on Run and the run itself, while the text is compiled: another press then is not another run. */
  let starting = false;

  async function run() {
    if (state.running || starting) return;
    starting = true;
    // Said at once: until the compile is back the line would still have the last run's end on it.
    setStatus('Compiling the model text…');
    const ran = await caseToRun().finally(() => { starting = false; });
    if (!ran) return;
    const { solver, text } = ran;
    state.running = true;
    renderStale();
    $('facRun').disabled = true;
    // The worker is about to be busy for as long as this takes; a Jacobian
    // check sent now would only queue behind it.
    $('facVerify').disabled = true;
    $('facStop').disabled = false;
    $('facStats').textContent = 'Running…';
    setProgress(0);
    titleProgress('run', 0);
    let how = 'Done';
    setStatus(`Running ${methodLabel()}…`);
    const started = Date.now();
    try {
      const reply = await request(
        { type: 'run', text, clampNegative: ran.clamp, solver },
        (p) => {
          setProgress(p.frac);
          titleProgress('run', p.frac);
          // What it has solved, of what was asked, and what that has cost so
          // far. A reader watching 13 of 500 years go by in a minute knows
          // what to do about it; a bar on its own does not tell them.
          const years = p.t / YEAR_S;
          setStatus(`Running ${methodLabel()}: ${years < 1 ? fmtTime(p.t) : `${years < 999.5 ? years.toPrecision(3) : Math.round(years)} years`}`
            + ` of ${solver.tendYears}, ${p.nsteps.toLocaleString()} steps, ${p.seconds.toFixed(0)} s`);
        },
      );
      state.result = reply;
      // What this result came out of, kept beside it. The text and the settings
      // can be edited straight afterwards, and a file describing the run has to
      // describe the run that happened rather than the page as it now stands.
      state.ran = ran;
      const st = reply.stats;
      setStatus(st.stoppedBy
        ? `Done in ${reply.seconds.toFixed(2)} s: the event “${st.stoppedBy.expr}” stopped the run at ${fmtTime(st.stoppedBy.t)}.`
        : `Done in ${reply.seconds.toFixed(2)} s.`, 'ok');
      $('facStats').innerHTML = statsHtml(st, reply.events);
      afterResult();
    } catch (e) {
      how = e.message === 'stopped' ? 'Stopped' : 'Failed';
      if (e.message === 'stopped') {
        setStatus('Stopped.', 'info');
        // The footer was set to "Running…" when the run began, and nothing
        // else writes it on this path: left alone it says a run is going on
        // long after it stopped, which is how the last one read.
        $('facStats').innerHTML = `<b>${esc(solver.method)}</b>: stopped before it finished.`;
      } else {
        setStatus(`${e.stage === 'compile' ? 'The model text does not compile: ' : 'The run failed: '}${e.message}`, 'error');
        const trace = e.trace && e.trace.length
          ? '<br>Last accepted steps before the failure (t in s, step h in s, order k, error/rtol):<br>'
            + e.trace.map((st) => `t=${st.t.toExponential(6)} h=${st.h.toExponential(2)} k=${st.k ?? '-'} err=${(st.err / solver.rtol).toExponential(1)}`).join('<br>')
          : '';
        if (e.partial) {
          state.result = { ...e.partial, stats: null, partialFailure: e.message, seconds: (Date.now() - started) / 1000 };
          state.ran = ran;
          afterResult();
          const reached = e.partial.t && e.partial.n ? e.partial.t[e.partial.n - 1] : null;
          $('facStats').innerHTML = `<b>${esc(solver.method)}</b>: the run did not finish. `
            + `${(e.partial.n || 0).toLocaleString()} points kept`
            + (reached == null ? '' : `, up to t = ${fmtTime(reached)} of ${fmtTime(solver.tendYears * YEAR_S)}`)
            + `.<br>${esc(e.message)}${trace}`;
          notifyUser('The run failed part-way; the charts and the table show what was integrated before the failure.');
        } else {
          $('facStats').innerHTML = `<b>${esc(solver.method)}</b>: the run did not finish, and there is nothing to show.`
            + `<br>${esc(e.message)}${trace}`;
        }
      }
    } finally {
      setIdle(how);
      if (compileWanted) { compileWanted = false; scheduleCompile(50); }
    }
  }

  /** The buttons and the bar as they are while nothing runs; `how` the run ended. */
  function setIdle(how) {
    state.running = false;
    $('facRun').disabled = false;
    $('facVerify').disabled = false;
    $('facStop').disabled = true;
    setProgress(null);
    titleProgress('run', null, how);
    renderStale();
  }

  /** The tabs that show what a run gave, where the line below says so when it is no longer the page's case. */
  const RESULT_TABS = ['charts', 'table', 'reactions'];
  function placeStale() {
    // The line pushes what is under it down.
    if (underPress(document.querySelector('.fac-main'), placeStale)) return;
    const says = staleText();
    $('facStaleText').textContent = says;
    $('facStale').hidden = !says || !RESULT_TABS.includes(state.view.tab);
  }

  /**
   * What the results on show are of, when the page has moved on since the run:
   * a scenario chosen, a setting typed or the solver changed leaves the charts
   * and the table as they were, under a panel that says something else.
   */
  function staleText() {
    const { ran } = state;
    if (!state.result || !ran || state.running) return '';
    if (ran.text !== state.text && runKey(ran.text) !== runKey(state.text)) {
      return state.compiled && !state.compileError && state.caseName !== ran.name
        ? `These results are of ${ran.name}. The settings are now ${state.caseName}.`
        : `These results are of ${ran.name}, before the model text was last changed.`;
    }
    let same = false;
    try { same = ran.clamp === state.solver.clamp && JSON.stringify(solverPayload()) === JSON.stringify(ran.solver); } catch (e) { /* a setting that cannot be run */ }
    return same ? '' : `These results are of ${ran.name}, before the solver’s settings were last changed.`;
  }

  function renderStale() {
    placeStale();
    // The start box names what Run would solve, for as long as there is nothing to show.
    $('facStart').hidden = !!state.result;
    $('facChartGrid').hidden = !state.result;
    $('facStartCase').textContent = state.compileError || !state.compiled ? 'the model' : state.caseName;
    document.querySelectorAll('[data-runs]').forEach((b) => { b.disabled = state.running; });
    tell('stale');
  }

  function statsHtml(st, events) {
    const evs = (events || []).map((ev) => `event at t = ${fmtTime(ev.t)}: ${
      ev.stop ? `<b>the run stopped here</b>${ev.changed.length ? ` (${esc(ev.changed.join(', '))})` : ''}`
        : esc(ev.changed.join(', '))}`).join('<br>');
    // Said when it happened, because the table and the file then hold fewer
    // rows than the solver took steps, and that should not be a surprise.
    const kept = st.stride > 1
      ? ` <b>${st.points.toLocaleString()} points kept</b>, one in ${st.stride}`
      : ` ${st.points ? st.points.toLocaleString() : ''} points`;
    const methods = methodSteps(st);
    // An explicit method, and FBDF by GMRES, factorise nothing.
    const lu = luKind(st);
    const matrix = !lu
      ? '.<br>Iteration matrix I − hJ: <b>none formed</b>'
      : `.<br>Iteration matrix I − hJ: <b>${luName(st)}</b>`
        + (lu === 'refactor'
          ? ` (${st.fill} entries against ${st.n * st.n} dense, ${st.ordering} order; the pivots were chosen again ${st.repivots} time${st.repivots === 1 ? '' : 's'}${st.fallbacks ? `, and ${st.fallbacks} factorisation${st.fallbacks === 1 ? '' : 's'} went to the dense LU` : ''})`
          : st.fill != null ? ` (the sparse factor has ${st.fill} entries against ${st.n * st.n} dense${st.ordering ? `, ${st.ordering} ordering` : ''})` : '');
    return `<b>${st.solver}</b>: ${st.nsteps.toLocaleString()} steps (${st.nfailed.toLocaleString()} rejected),`
      + `${kept}, ${st.nfevals.toLocaleString()} evaluations of f, ${st.npds} Jacobians, ${st.ndecomps} LU factorisations, ${st.nsolves.toLocaleString()} solves`
      + (st.nbelowtol ? `, <b>${st.nbelowtol} step${st.nbelowtol === 1 ? '' : 's'} accepted below tolerance</b>` : '')
      + (st.restarts ? `, <b>rebuilt ${st.restarts} time${st.restarts === 1 ? '' : 's'}</b> where the step size stalled` : '')
      + (st.negative ? `, ${st.negative} projections onto zero` : '')
      + (methods ? `.<br>Methods: ${esc(methods)}` : '')
      + matrix
      + `; Jacobian ${st.nnz} non-zeros of ${st.n}×${st.n}.`
      + (st.consistentStart && st.consistentStart.moved > 1e-12
        ? `<br>Algebraic start: the constraints were solved in ${st.consistentStart.iterations} iteration${
          st.consistentStart.iterations === 1 ? '' : 's'}, moving the algebraic variables by up to ${
          (100 * st.consistentStart.moved).toPrecision(3)} %.` : '')
      + (state.result && state.result.grid && state.result.grid.n
        ? `<br>Output grid: ${state.result.grid.n.toLocaleString()} of the ${
          (state.result.gridWanted || state.result.grid.n).toLocaleString()} times the model asks for.` : '')
      + (evs ? `<br>${evs}` : '');
  }

  /**
   * The switching solvers' account of a run, in words: which of their
   * methods took how many of the steps, and how often they changed between
   * them -- "Tsit5 4 steps, NDF 4986; 1 switch". Kompartment's run log says it
   * the same way. Null for every other method.
   */
  function methodSteps(st) {
    if (!st || !st.stepsBy) return null;
    const parts = Object.entries(st.stepsBy).map(([name, k], i) => `${name} ${k.toLocaleString()}${i === 0 ? ` step${k === 1 ? '' : 's'}` : ''}`);
    const sw = st.switches || 0;
    return `${parts.join(', ')}; ${sw} switch${sw === 1 ? '' : 'es'}`;
  }

  function stop() {
    if (!state.running) return;
    restartWorker();
    setIdle('Stopped');
    setStatus('Stopped.', 'info');
  }

  function fmtTime(tSeconds) {
    if (tSeconds < 120) return `${figures(tSeconds, 3)} s`;
    if (tSeconds < 7200) return `${figures(tSeconds / 60, 3)} min`;
    if (tSeconds < 30 * 86400) return `${figures(tSeconds / 3600, 4)} h`;
    const years = figures(tSeconds / YEAR_S, 4);
    return `${years} year${years === '1' ? '' : 's'}`;
  }
  /** A number to so many figures, without the noughts at its end: 500 and not 500.0. */
  const figures = (v, n) => String(Number(v.toPrecision(n)));

  /* ---------------------------------------------------------------------
     Results: accessors
     --------------------------------------------------------------------- */
  /*
    A series is an output or an equation by its own name, and a species as
    `[state] NAME`: the tag keeps the state apart in the one list of names.
  */
  const STATE_TAG = '[state] ';
  const stateSeries = (sp) => STATE_TAG + sp;
  /** What a series is called in the list: a species without its tag. */
  const seriesShortName = (name) => (name.startsWith(STATE_TAG) ? name.slice(STATE_TAG.length) : name);

  /**
   * One named series of a run, from the solver's own steps or from the output
   * grid.
   *
   * The names -- which observable is in which column -- belong to the run and
   * are the same for both; only the rows differ, so `src` carries the numbers
   * and `r` carries the headings.
   */
  function columnOf(r, name, src) {
    if (!r) return null;
    const d = src || r;
    const k = r.observeNames.indexOf(name);
    if (k >= 0) {
      const out = new Float64Array(d.n);
      const w = r.observeNames.length;
      for (let i = 0; i < d.n; i++) out[i] = d.observed[i * w + k];
      return out;
    }
    const sp = r.species.indexOf(seriesShortName(name));
    if (sp >= 0) {
      const out = new Float64Array(d.n);
      const w = r.nspecies;
      for (let i = 0; i < d.n; i++) out[i] = d.states[i * w + sp];
      return out;
    }
    // The clock, for a model that does not report it itself. The canister
    // model defines TIMH and TIMY as outputs and those are used; a model of
    // one's own need not, and without this the time axis has no column and
    // every chart comes out empty.
    if (name === 'TIMH') return Float64Array.from(d.t, (v) => v / 3600);
    if (name === 'TIMY') return Float64Array.from(d.t, (v) => v / YEAR_S);
    return null;
  }
  /** One named series of the last run. */
  const column = (name, src) => columnOf(state.result, name, src);

  /**
   * The model behind what is on show: the last run's, which the text in the
   * editor may have moved on from, and before a run the one compiled.
   */
  const shownModel = () => (state.result && state.ran ? state.ran.model : state.compiled);

  /** Whether the reader has asked for the model's own output times. */
  function wantsGrid() {
    const r = state.result;
    return !!(r && r.grid && r.grid.n && $('facTableRows').value === 'times');
  }
  /** The rows the table and the exports are working from. */
  function tableSource() {
    const r = state.result;
    if (!r) return null;
    return wantsGrid() ? r.grid : r;
  }

  /**
   * The unit of one series, or '' when the model does not say.
   *
   * Species are the state itself and are always in the model's own unit.
   * Everything else is an output or an equation, whose unit is whatever its
   * comment in the model text put in brackets -- the same rule the HDF5 export
   * uses for its `unit` attributes, so the two cannot drift apart.
   */
  function seriesUnit(name, model = shownModel()) {
    if (name.startsWith(STATE_TAG)) {
      // An algebraic variable is whatever its constraint makes it, so its
      // unit comes off that line's comment rather than being assumed.
      const bare = seriesShortName(name);
      const alg = ((model && model.algebraic) || []).find((a) => a.name === bare);
      return alg ? unitFromComment(alg.comment) : 'mol/cm³';
    }
    if (!model) return '';
    const entry = (model.outputs || []).find((o) => o.name === name)
      || (model.equations || []).find((e) => e.name === name)
      || (model.rates || []).find((x) => x.name === name);
    return entry ? unitFromComment(entry.comment) : { TIMH: 'h', TIMY: 'years' }[name] || '';
  }

  /** `NAME (unit)`, or just the name when there is no unit to give; a species by its name, its unit telling it from an output called the same. */
  function seriesLabel(name) {
    const unit = seriesUnit(name), bare = seriesShortName(name);
    return unit ? `${bare} (${unit})` : bare;
  }

  /**
   * What the canister model's outputs are in words, for the charts and the
   * lists that have room for a word: the name, the unit, and what to multiply
   * the output by to have it in that unit. A model that has no such output
   * has no such word either.
   */
  const WORDS = {
    TMP: ['temperature', '°C'], PRESSP: ['pressure', 'atm'], DOSRP: ['dose rate', 'Gy/h'],
    H2ORH: ['relative humidity', '%', 100],
    H2OTOTAL: ['all water', 'g'], H2OMASSL: ['liquid water', 'g'], H2OMASSG: ['water vapour', 'g'], H2OADDED: ['water from failed rods', 'g'],
    O2MOL: ['O₂', 'mol'], H2MOL: ['H₂', 'mol'], N2MOL: ['N₂', 'mol'], NH3MOL: ['NH₃', 'mol'],
    HNO3MOL: ['HNO₃', 'mol'], HNO2MOL: ['HNO₂', 'mol'], H2O2MOL: ['H₂O₂', 'mol'], H2OMOL: ['water vapour', 'mol'],
    dDUMO2: ['O₂ used by corrosion', 'mol cm⁻³ s⁻¹'], dDUMH2: ['H₂ made by corrosion', 'mol cm⁻³ s⁻¹'],
  };
  /** Whether a model is the canister's or one made from it: it reports the water and the pressure by the canister's names. */
  const isCanister = (model) => !!model && ['TMP', 'PRESSP', 'H2OTOTAL', 'H2ORH'].every((n) => model.observeNames.includes(n));

  /** A series in words: { name, label, unit, factor }. */
  function quantity(name, model = shownModel()) {
    const w = isCanister(model) ? WORDS[name] : null;
    if (w) return { name, label: w[0], unit: w[1], factor: w[2] || 1 };
    return { name, label: seriesShortName(name), unit: seriesUnit(name, model), factor: 1 };
  }

  /** The series a model is best told by, the few of them that a table or a set of charts has room for. */
  function mainSeries(model) {
    if (!model) return [];
    if (isCanister(model)) {
      return ['TMP', 'PRESSP', 'H2ORH', 'H2OTOTAL', 'O2MOL', 'H2MOL', 'N2MOL', 'HNO3MOL', 'HNO2MOL', 'NH3MOL', 'H2O2MOL']
        .filter((n) => model.observeNames.includes(n));
    }
    const outputs = model.outputs.map((o) => o.name).filter((n) => n !== 'TIMH' && n !== 'TIMY');
    return (outputs.length ? outputs : [...model.rateNames, ...model.species.map(stateSeries)]).slice(0, 12);
  }

  /* ---------------------------------------------------------------------
     Charts
     --------------------------------------------------------------------- */
  function themeColors() {
    const cs = getComputedStyle(document.documentElement);
    return {
      text: cs.getPropertyValue('--text-primary').trim() || '#333',
      grid: cs.getPropertyValue('--border-color').trim() || '#ddd',
      muted: cs.getPropertyValue('--text-muted').trim() || '#888',
      surface: cs.getPropertyValue('--bg-surface').trim() || '#fff',
    };
  }
  /*
    The lines' colours, in the order they are given out: eight that are told
    apart by a reader who is colour blind too, beside one another in this
    order, on the page's light and dark grounds (each its own steps). The
    first eight lines of a chart are solid and the next eight dashed, so that
    a colour used again is not a line used again.
  */
  const COLOURS = {
    light: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'],
    dark: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'],
  };
  const DASHES = ['solid', 'dash', 'dot', 'dashdot', 'longdash'];
  const isDark = () => {
    const t = document.documentElement.getAttribute('data-theme');
    return t ? t === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
  };
  /** The k-th line's looks: { color, dash }. */
  const lineLook = (k) => {
    const list = COLOURS[isDark() ? 'dark' : 'light'];
    return { color: list[k % list.length], dash: DASHES[Math.floor(k / list.length) % DASHES.length] };
  };

  function baseLayout(title) {
    const c = themeColors();
    return {
      title: title ? { text: title, font: { size: 12 } } : undefined,
      // Measured each time it is drawn. Said, because Plotly otherwise keeps
      // the width it had: of a chart drawn on a tab out of sight, 700 pixels,
      // which lay over the chart beside it and gave the tab a scroll bar until
      // resizeCharts came round to it, a fifth of a second after it was shown.
      autosize: true,
      margin: { l: 60, r: 60, t: 10, b: 45 },
      paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)',
      font: { color: c.text, size: 11 },
      colorway: COLOURS[isDark() ? 'dark' : 'light'],
      // In two columns under the chart, which a legend as long as the water's
      // otherwise took half the chart's height for, one name to a line. At the
      // bottom of the box, and underLegend gives it the room.
      legend: { orientation: 'h', yref: 'container', y: 0, yanchor: 'bottom', x: 0, font: { size: 10 }, entrywidthmode: 'fraction', entrywidth: 0.49, tracegroupgap: 0 },
      xaxis: { gridcolor: c.grid, zeroline: false, linecolor: c.grid },
      yaxis: { gridcolor: c.grid, zeroline: false, linecolor: c.grid },
      hovermode: 'x unified',
      // Said explicitly, because Plotly's default is a near-white box whatever
      // the page is: in dark mode that put this layout's light `font.color` on
      // a light background and the readings could not be read at all.
      hoverlabel: {
        bgcolor: c.surface,
        bordercolor: c.grid,
        font: { color: c.text, size: 11 },
      },
    };
  }
  /**
   * Room under a chart for its axis's title and, below that, a legend of so
   * many names: two to a line, or one where the chart is as narrow as on a
   * phone, which would cut the second short, and the names are few enough to
   * leave the chart its height.
   */
  function underLegend(layout, names, plot) {
    const across = plot.clientWidth > 0 && plot.clientWidth < 420 && names <= 6 ? 1 : 2;
    if (across === 1) layout.legend.entrywidth = 0.98;
    layout.margin.b = 46 + 19 * Math.ceil(names / across);
  }
  /** Plotly's own buttons, less two that do nothing here; the camera's file is named after the run and the chart. */
  const plotConfig = (what) => ({
    responsive: true, displaylogo: false, modeBarButtonsToRemove: ['select2d', 'lasso2d'],
    toImageButtonOptions: { format: 'png', scale: 2, filename: `${fileStem()}_${what}` },
  });

  /** The time axis as it is chosen: on the Charts tab, or by another tab's own two controls. */
  function xChoice(axis = 'facXAxis', from = 'facXMin') {
    const v = $(axis).value;
    const years = v.startsWith('TIMY');
    const log = !v.endsWith('-lin');
    const typed = parseFloat($(from).value);
    return {
      name: years ? 'TIMY' : 'TIMH',
      log,
      title: years ? 'time (years)' : 'time (h)',
      min: log && Number.isFinite(typed) && typed > 0 ? typed : 0,
    };
  }
  function xy(xcol, ycol, log, min) {
    // A name the current result does not carry gives an empty trace, which the
    // caller drops. Reading a missing column would throw here instead, and a
    // throw inside a redraw leaves every chart in the call half-drawn.
    if (!xcol || !ycol) return { x: [], y: [] };
    // For a log axis the t = 0 point cannot be drawn.
    const lo = log && min > 0 ? min : 0;
    const xs = [], ys = [];
    for (let i = 0; i < xcol.length; i++) {
      if (log && !(xcol[i] > 0)) continue;
      // Dropped rather than merely hidden behind the axis range: Plotly scales
      // y over every point a trace carries, visible or not, so leaving the
      // first microseconds in would keep deciding the height of the chart.
      if (xcol[i] < lo) continue;
      xs.push(xcol[i]); ys.push(ycol[i]);
    }
    return { x: xs, y: ys };
  }
  /**
   * The lower-end box only means anything on a log axis, so it is only shown
   * on one, and the unit beside it names the axis rather than the box. Called
   * for its own sake and not from xChoice, because drawCharts gives up early
   * when there is nothing to draw and the toolbar still has to be right.
   */
  function syncXControls() {
    const v = $('facXAxis').value;
    $('facXMinWrap').hidden = v.endsWith('-lin');
    $('facXMinUnit').textContent = v.startsWith('TIMY') ? 'years' : 'h';
    $('facYMinWrap').hidden = !$('facLogY').checked && !$('facCustomLog').checked;
  }
  /** Title, scale and -- on a log axis with a lower end asked for -- range. */
  function applyX(layout, x, xcol) {
    layout.xaxis.title = { text: x.title };
    if (!x.log) return;
    layout.xaxis.type = 'log';
    layout.xaxis.exponentformat = 'power';
    layout.xaxis.tickfont = POWERS;
    if (!(x.min > 0) || !xcol || !xcol.length) return;
    let hi = 0;
    for (let i = 0; i < xcol.length; i++) if (xcol[i] > hi) hi = xcol[i];
    if (hi > x.min) layout.xaxis.range = [Math.log10(x.min), Math.log10(hi)];
  }
  /**
   * The run's events on a time axis: a dotted line at each, and over the plot,
   * where no curve runs through it, what it changed -- to the right of the
   * line, or to its left where the axis is near its end and the words would
   * run out of the chart.
   */
  function markEvents(layout, { name, log = false }) {
    const r = state.result;
    if (!r || !r.events || !r.events.length) return;
    const { muted } = themeColors();
    const unit = name === 'TIMY' ? YEAR_S : 3600;
    // Plotly has a line at the value whatever the axis, and an annotation on a logarithmic one at its logarithm.
    const place = (t) => (log ? Math.log10(t / unit) : t / unit);
    const [a, b] = layout.xaxis.range || [place(log ? r.t.find((t) => t > 0) : 0), place(r.t[r.n - 1])];
    const events = r.events.filter((ev) => !log || ev.t > 0);
    layout.shapes = events.map(({ t }) => ({
      type: 'line', x0: t / unit, x1: t / unit, y0: 0, y1: 1, yref: 'paper', line: { color: muted, width: 1, dash: 'dot' },
    }));
    layout.annotations = events.filter((ev) => ev.changed.length).map((ev) => ({
      x: place(ev.t), y: 1, yref: 'paper', text: ev.changed.join(', '), showarrow: false, font: { size: 9, color: muted },
      xanchor: (place(ev.t) - a) / (b - a) > 0.7 ? 'right' : 'left', yanchor: 'bottom',
    }));
    if (layout.annotations.length) layout.margin.t = 20;
  }
  /**
   * A column times a constant, or null if there is no column.
   *
   * Null-safe because the callers pass `column(name)` straight in, and a name
   * the model does not carry gives null: every other step of drawing a chart
   * already tolerates that, and this one used to throw inside the redraw and
   * leave the charts half-drawn. A model of one's own is unlikely to have
   * PRESSP in it.
   */
  function scaled(col, f) { return col ? Float64Array.from(col, (v) => v * f) : null; }

  /** The labels of a logarithmic axis: Plotly draws a power of ten a quarter larger than it is asked to. */
  const POWERS = { size: 9 };
  /** The powers of ten a logarithmic axis of amounts spans below its highest value, where nothing is typed. */
  const DECADES = 24;

  /**
   * The lower end of a logarithmic axis of amounts.
   *
   * The state is integrated down to 1e-30 mol/cm³ and a species on its way in
   * or out passes through less than that, so an axis left to the data went
   * down to 1e-65 mol and drew everything that matters in its top quarter.
   * One molecule is 1.7e-24 mol. Where nothing is typed the axis stops 24
   * powers of ten under the highest value drawn, or as many as the caller has
   * use for, and where a value is typed, there.
   */
  function logFloor(axis, traces, typed = parseFloat($('facYMin').value), decades = DECADES) {
    axis.type = 'log';
    axis.exponentformat = 'power';
    axis.tickfont = POWERS;
    let hi = 0, lo = Infinity;
    for (const t of traces) for (const v of t.y) if (v > 0) { if (v > hi) hi = v; if (v < lo) lo = v; }
    if (!(hi > 0)) return;
    const asked = typed > 0 && typed < hi;
    const floor = asked ? typed : hi * 10 ** -decades;
    if (!asked && lo >= floor) return;
    const a = Math.log10(floor), b = Math.log10(hi);
    axis.range = [a, b + 0.04 * (b - a)];
  }

  function drawCharts() {
    syncXControls();
    const r = state.result;
    if (!r || typeof Plotly === 'undefined') return;
    const x = xChoice();
    const X = column(x.name);
    const logY = $('facLogY').checked;
    const note = $('facChartNote');
    note.textContent = r.partialFailure ? `Partial result: ${r.partialFailure}` : `${r.n.toLocaleString()} points.`;
    /** A chart's add(name, column, axis, factor): a line against the chosen x, none for a column the run lacks. */
    const adder = (traces) => (name, col, axis, factor = 1) => {
      if (col) traces.push({ name, ...xy(X, factor === 1 ? col : scaled(col, factor), x.log, x.min), mode: 'lines', line: { width: 2 }, yaxis: axis });
    };

    // 1. temperature, pressure x100, dose rate against years (linear)
    {
      const Xy = column('TIMY');
      const traces = [
        { name: 'temperature (°C)', ...xy(Xy, column('TMP'), false), mode: 'lines' },
        { name: 'pressure × 100 (atm)', ...xy(Xy, scaled(column('PRESSP'), 100), false), mode: 'lines' },
        { name: 'dose rate (Gy/h)', ...xy(Xy, column('DOSRP'), false), mode: 'lines' },
      ].filter((t) => t.y.length);
      // Said rather than left blank: these three charts are the canister
      // model's, and a model that reports none of their quantities is not
      // broken, it is simply a different model. The fourth chart is where it
      // draws itself.
      $('chart1Empty').hidden = traces.length > 0;
      const layout = baseLayout();
      layout.xaxis.title = { text: 'time (years)' };
      markEvents(layout, { name: 'TIMY' });
      underLegend(layout, traces.length, $('chart1'));
      Plotly.react('chart1', traces, layout, plotConfig('temperature'));
    }
    // 2. water, RH, oxygen, corrosion rates
    {
      const traces = [];
      const add = adder(traces);
      add('all water (g)', column('H2OTOTAL'), 'y');
      add('liquid water (g)', column('H2OMASSL'), 'y');
      // Drawn once any has come out. Not Math.max(...added): a run keeps as
      // many points as asked, and past some 125,000 that overflows the stack.
      const added = column('H2OADDED');
      if (added && added.some((g) => g > 0)) add('released from rods (g)', added, 'y');
      add('relative humidity (%)', column('H2ORH'), 'y', 100);
      add('O₂ (mol)', column('O2MOL'), 'y2');
      add('O₂ used by corrosion', column('dDUMO2'), 'y2');
      add('H₂ made by corrosion', column('dDUMH2'), 'y2');
      const layout = baseLayout();
      applyX(layout, x, X);
      layout.yaxis.title = { text: 'water (g), RH (%)' };
      layout.yaxis2 = { title: { text: 'O₂ (mol), corrosion (mol cm⁻³ s⁻¹)' }, overlaying: 'y', side: 'right', gridcolor: 'rgba(0,0,0,0)' };
      const drawn = traces.filter((t) => t.y.length);
      if (logY) logFloor(layout.yaxis2, drawn.filter((t) => t.yaxis === 'y2'));
      markEvents(layout, x);
      $('chart2Empty').hidden = drawn.length > 0;
      underLegend(layout, drawn.length, $('chart2'));
      Plotly.react('chart2', drawn, layout, plotConfig('water'));
    }
    // 3. species amounts
    {
      const traces = [];
      const add = adder(traces);
      add('HNO₃', column('HNO3MOL'), 'y');
      add('HNO₂', column('HNO2MOL'), 'y');
      add('NH₃', column('NH3MOL'), 'y');
      add('N₂', column('N2MOL'), 'y');
      add('H₂O₂', column('H2O2MOL'), 'y');
      add('H₂', column('H2MOL'), 'y');
      add('O₂', column('O2MOL'), 'y');
      add('water vapour, right', column('H2OMOL'), 'y2');
      add('liquid water, right', column('H2OMASSL'), 'y2', 1 / 18);
      add('all water, right', column('H2OTOTAL'), 'y2', 1 / 18);
      const layout = baseLayout();
      applyX(layout, x, X);
      layout.yaxis.title = { text: 'amount (mol)' };
      layout.yaxis2 = { title: { text: 'water (mol)' }, overlaying: 'y', side: 'right', gridcolor: 'rgba(0,0,0,0)' };
      const drawn3 = traces.filter((t) => t.y.length);
      drawn3.forEach((t, k) => { t.line = { ...lineLook(k), width: 2 }; });
      if (logY) logFloor(layout.yaxis, drawn3.filter((t) => t.yaxis === 'y'));
      markEvents(layout, x);
      $('chart3Empty').hidden = drawn3.length > 0;
      underLegend(layout, drawn3.length, $('chart3'));
      Plotly.react('chart3', drawn3, layout, plotConfig('amounts'));
    }
    drawFigures();
    drawCustom();
  }

  /* ---------------------------------------------------------------------
     The run in figures
     --------------------------------------------------------------------- */
  /** A figure to four digits, as a reader takes it in; the table and the files have the rest. */
  function fmtFig(v) {
    if (!Number.isFinite(v)) return '–';
    if (v === 0) return '0';
    const a = Math.abs(v);
    return a >= 1e-3 && a < 1e5 ? String(Number(v.toPrecision(4))) : v.toExponential(2);
  }

  /**
   * Each of the main quantities at the start, at its highest and at the end:
   * what the charts are most often read for, and cannot be read off them to
   * more than a figure or so on an axis of twenty powers of ten.
   */
  function drawFigures() {
    const r = state.result;
    const model = shownModel();
    const rows = mainSeries(model).map((name) => {
      const f = FacsimileRuns.figuresOf(r.t, column(name));
      return f && { ...quantity(name, model), f };
    }).filter(Boolean);
    const show = (q, v) => fmtFig(v * q.factor);
    $('facFigures').innerHTML = `<thead><tr><th></th><th>at the start</th><th>highest</th><th>when</th><th>at the end</th></tr></thead><tbody>${
      rows.map((q) => {
        // Highest at one end says so rather than giving that end's time again.
        const when = q.f.tmax === r.t[0] ? 'at the start' : q.f.max === q.f.end ? 'at the end' : fmtTime(q.f.tmax);
        return `<tr data-name="${esc(q.name)}"><th>${esc(q.label)}${q.unit ? ` <span class="fac-unit">${esc(q.unit)}</span>` : ''}</th><td>${
          show(q, q.f.start)}</td><td>${show(q, q.f.max)}</td><td class="when">${when}</td><td>${show(q, q.f.end)}</td></tr>`;
      }).join('')}</tbody>`;
    const last = r.t[r.n - 1];
    $('facFiguresNote').textContent = `${state.ran.name}, from closure to ${fmtTime(last)}, at a relative tolerance of ${fmtTol(state.ran.solver.rtol)}.`;
  }

  // What is picked, by name. Kept here as well as in the ticks, because a
  // name can be picked that the list does not have: the list is the model's,
  // and what was picked for one is there again when that one is back.
  let pickedSeries = [];
  /** The picked series that the model on show has, in the order they were picked. */
  function selectedSeries() {
    return pickedSeries.slice();
  }
  const shownSeries = () => { const all = new Set(seriesGroups().flatMap(([, list]) => list)); return pickedSeries.filter((nm) => all.has(nm)); };
  function pickSeries(name, picked) {
    pickedSeries = pickedSeries.filter((nm) => nm !== name);
    if (picked) pickedSeries.push(name);
    drawCustom();
  }
  /**
   * What the page keeps by a name that the model text does not have: a series
   * picked here, what Compare and Reactions were set to. It is another text's,
   * and is forgotten with it.
   */
  function forgetNames() {
    const words = new Set(state.text.split(/[^A-Za-z0-9_]+/));
    const inText = (name) => words.has(seriesShortName(name));
    if (!pickedSeries.every(inText)) {
      pickedSeries = pickedSeries.filter(inText);
      renderSeriesList();
      drawCustom();
    }
    tell('forget', inText);
    saveState();
  }
  /**
   * The fourth chart is the only one that is emptied and rebuilt while the
   * page is in use, so it keeps its "nothing ticked yet" message in a separate
   * element rather than inside the plot itself.
   *
   * Writing that message into the plot div is what the first version did, and
   * it cost the chart from the second tick onwards: emptying the div removes
   * the SVG, Plotly still holds its own record of the graph, and the next
   * `react` then patches an SVG that is no longer in the document. It reports
   * the new traces in `gd.data` and draws none of them, so the chart goes
   * blank and stays blank however many series are ticked afterwards. Plotly is
   * told to let go of the div instead, which is what `purge` is for.
   */
  function drawCustom() {
    if (typeof Plotly === 'undefined') return;
    const plot = $('chart4');
    const empty = $('chart4Empty');
    const r = state.result;
    const names = shownSeries();
    // Before the early return below, not after it: clearing the last series
    // takes that path, and the chips have to go with it.
    syncSeriesMarks();
    renderSeriesChips();
    if (!r || !names.length) {
      Plotly.purge(plot);
      plot.hidden = true;
      empty.hidden = false;
      return;
    }
    empty.hidden = true;
    plot.hidden = false;
    const x = xChoice();
    const X = column(x.name);
    const traces = names.map((nm, k) => ({ name: seriesLabel(nm), ...xy(X, column(nm), x.log, x.min), mode: 'lines', line: { ...lineLook(k), width: 2 }, showlegend: true }))
      .filter((t) => t.y.length);
    const layout = baseLayout();
    applyX(layout, x, X);
    layout.yaxis.exponentformat = 'power';
    if ($('facCustomLog').checked) logFloor(layout.yaxis, traces);
    // One unit between them is the axis's title.
    const units = new Set(names.map((nm) => seriesUnit(nm)));
    if (units.size === 1 && [...units][0]) layout.yaxis.title = { text: [...units][0] };
    markEvents(layout, x);
    underLegend(layout, traces.length, plot);
    Plotly.react(plot, traces, layout, plotConfig('selection'));
  }
  /**
   * The series by kind: the outputs the model was written to report, the
   * equations behind them, the reactions' named rates, and the state itself,
   * its species apart from its algebraic variables.
   *
   * A hundred and thirty names in one wrapping list is a wall: they all read
   * alike, and nothing says which is which. They are different kinds of thing
   * and the list says so.
   */
  function seriesGroups() {
    const r = state.result || (state.compiled
      && { observeNames: state.compiled.observeNames, species: state.compiled.species });
    if (!r) return [];
    const model = shownModel();
    const isEquation = new Set(((model && model.equations) || [])
      .filter((e) => !e.substitution).map((e) => e.name));
    const isRate = new Set((model && model.rateNames) || []);
    // An algebraic variable is a state variable, but it is not a species and
    // is not integrated: what the solver does with it is solve for it.
    const isAlgebraic = new Set((model && model.algebraicNames) || []);
    const observed = r.observeNames || [];
    const state0 = r.species || [];
    return [
      ['Outputs', observed.filter((n) => !isEquation.has(n) && !isRate.has(n))],
      ['Equations', observed.filter((n) => isEquation.has(n))],
      ['Reaction rates', observed.filter((n) => isRate.has(n))],
      ['Species', state0.filter((sp) => !isAlgebraic.has(sp)).map(stateSeries)],
      ['Algebraic', state0.filter((sp) => isAlgebraic.has(sp)).map(stateSeries)],
    ].filter(([, list]) => list.length);
  }

  function renderSeriesList() {
    const box = $('facSeries');
    if (underPress(box, renderSeriesList)) return;
    const current = new Set(pickedSeries);
    const filter = ($('facSeriesFilter').value || '').trim().toLowerCase();
    // Matched against what is shown, not the internal value: the `[state] `
    // tag is not on screen any more, so filtering by it would hide and show
    // names for a reason the reader cannot see.
    const hidden = (nm) => filter && !`${seriesShortName(nm)} ${seriesUnit(nm)}`
      .toLowerCase().includes(filter);
    box.innerHTML = seriesGroups().map(([title, names]) => {
      const items = names.map((nm) => {
        const unit = seriesUnit(nm);
        const label = seriesShortName(nm);
        // Ticking a series concerns the fourth chart alone; redrawing the other
        // three as well is a few hundred thousand points of wasted work per tick.
        return `<label class="fac-item${current.has(nm) ? ' on' : ''}"${hidden(nm) ? ' hidden' : ''} title="${
          esc(label + (unit ? ` (${unit})` : ''))}"><input type="checkbox" value="${esc(nm)}"${
          current.has(nm) ? ' checked' : ''} data-on-change="fac:pickSeries"><span class="fac-nm">${
          esc(label)}</span>${unit ? `<span class="fac-unit">${esc(unit)}</span>` : ''}</label>`;
      }).join('');
      const shown = names.filter((nm) => !hidden(nm)).length;
      return `<section class="fac-group"${shown ? '' : ' hidden'}><h4>${esc(title)}<span class="fac-count">${
        shown === names.length ? names.length : `${shown} of ${names.length}`}</span></h4><div class="fac-grid">${items}</div></section>`;
    }).join('');
    renderSeriesChips();
  }

  /**
   * What is ticked, above the list and one click from being un-ticked.
   *
   * The list is a scrolling box of a hundred and thirty; without this the only
   * way to see what a chart is drawing is to scroll it and look for ticks.
   */
  function renderSeriesChips() {
    const box = $('facSeriesChips');
    if (underPress(box, renderSeriesChips)) return;
    const picked = shownSeries();
    box.hidden = !picked.length;
    box.innerHTML = picked.map((nm) => {
      const unit = seriesUnit(nm);
      return `<button type="button" class="fac-chip" data-series="${esc(nm)}" data-on-click="fac:unpickSeries" title="Remove ${
        esc(seriesShortName(nm))} from the chart">${esc(seriesShortName(nm))}${
        unit ? `<span class="fac-unit">${esc(unit)}</span>` : ''}<span class="fac-chip-x" aria-hidden="true">\u00d7</span></button>`;
    }).join('');
  }

  /** Keeps the pills' selected look in step with their checkboxes. */
  function syncSeriesMarks() {
    document.querySelectorAll('#facSeries .fac-item').forEach((el) => {
      const input = el.querySelector('input');
      el.classList.toggle('on', !!(input && input.checked));
    });
  }

  /* ---------------------------------------------------------------------
     Table and exports
     --------------------------------------------------------------------- */
  /**
   * The table's columns: the time first, whatever is asked for.
   *
   * The outputs come before the equations behind them. They are the other way
   * round in the run -- an output is worked out from the equations -- and a
   * table in that order opened on forty Gibbs energies and rate constants,
   * with the time and the water out of sight to the right of them.
   */
  function tableColumns() {
    const r = state.result;
    const mode = $('facTableCols').value;
    const model = shownModel();
    const clocks = ['TIMH', 'TIMY'].filter((nm) => nm === 'TIMH' || r.observeNames.includes(nm));
    const behind = new Set([...model.equations.filter((e) => !e.substitution).map((e) => e.name), ...model.rateNames]);
    const outputs = r.observeNames.filter((nm) => !behind.has(nm));
    const species = r.species.map(stateSeries);
    const list = {
      main: () => mainSeries(model),
      ticked: () => shownSeries(),
      outputs: () => [...outputs, ...r.observeNames.filter((nm) => behind.has(nm))],
      species: () => species,
      all: () => [...outputs, ...r.observeNames.filter((nm) => behind.has(nm)), ...species],
    }[mode]();
    return [...clocks, ...list.filter((nm) => !clocks.includes(nm))];
  }
  /**
   * The columns as the files have them. The outputs, the species and
   * everything are in the order the run has them in, which is the order these
   * files have always had: a script that reads a column by its place goes on
   * reading that column.
   */
  function fileColumns() {
    const r = state.result;
    const mode = $('facTableCols').value;
    if (mode === 'outputs') return r.observeNames;
    if (mode === 'species') return ['TIMH', ...r.species.map(stateSeries)];
    if (mode === 'all') return [...r.observeNames, ...r.species.map(stateSeries)];
    return tableColumns();
  }
  function rowIndices(mode, src) {
    const r = src || state.result;
    if (mode === 'times') return Array.from({ length: r.n }, (_, i) => i);
    if (mode === 'all' || r.n <= Number(mode)) return Array.from({ length: r.n }, (_, i) => i);
    const want = Number(mode);
    const t = r.t;
    // From a third of a second, or a millionth of a shorter run: a solver's
    // first steps are of a femtosecond, and two rows in three were spent
    // before anything had happened.
    const from = Math.min(0.36, t[r.n - 1] / 1e6);
    let first = 1;
    while (first < r.n - 1 && !(t[first] >= from)) first++;
    const idx = new Set([0]);
    if (first < r.n) {
      const a = Math.log10(t[first]), b = Math.log10(t[r.n - 1]);
      let j = first;
      for (let k = 0; k < want; k++) {
        const target = Math.pow(10, a + (b - a) * k / (want - 1));
        while (j < r.n - 1 && t[j] < target) j++;
        idx.add(j);
      }
    }
    idx.add(r.n - 1);
    return [...idx].sort((p, q) => p - q);
  }
  function renderTable() {
    const r = state.result;
    const table = $('facTable');
    if (!r) { table.innerHTML = ''; $('facTableNote').textContent = 'Run the model to fill the table.'; return; }
    const src = tableSource();
    const cols = tableColumns();
    const rows = rowIndices($('facTableRows').value, src);
    const data = cols.map((c) => column(c, src));
    // The unit under the name: "2.3e-9" is a mass fraction in one column and
    // an amount in the next.
    let html = '<thead><tr>' + cols.map((c) => `<th data-name="${esc(c)}">${esc(seriesShortName(c))}<span class="fac-unit">${esc(seriesUnit(c)) || '&nbsp;'}</span></th>`).join('') + '</tr></thead><tbody>';
    for (const i of rows) {
      html += '<tr>' + data.map((col) => `<td>${fmtNum(col[i])}</td>`).join('') + '</tr>';
    }
    table.innerHTML = html + '</tbody>';
    $('facTableNote').textContent = (wantsGrid()
      ? `${rows.length} of the ${r.gridWanted || src.n} times the model asks for, interpolated between solver steps.`
      : `${rows.length} of ${src.n} rows shown.`)
      + ($('facTableCols').value === 'ticked' && !shownSeries().length ? ' Nothing is ticked under Your own selection on the Charts tab yet.' : '');
    syncRowsControls();
  }
  /** A cell of the table: six figures. */
  function fmtNum(v) {
    if (!Number.isFinite(v)) return String(v);
    if (v === 0) return '0';
    const a = Math.abs(v);
    return a >= 1e-3 && a < 1e6 ? figures(v, 6) : v.toExponential(4);
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  /**
   * A result file is named after the run it holds, which the panel may have
   * moved on from: a case run and another chosen used to write the first
   * one's numbers under the second one's name.
   */
  const fileStem = () => `canister_${FacsimileRuns.fileStem(state.ran ? state.ran.name : state.caseName || 'custom')}`;
  /** ... and a model file after the model in the editor. */
  const modelStem = () => `canister_${FacsimileRuns.fileStem(nameNow())}`;

  function downloadCsv() {
    const r = state.result;
    if (!r) { notifyUser('Run the model first.'); return; }
    const src = tableSource();
    const cols = fileColumns();
    const data = cols.map((c) => column(c, src));
    const lines = [['TIMS', ...cols].map(kvotCsvCell).join(',')];
    for (let i = 0; i < src.n; i++) lines.push([src.t[i], ...data.map((col) => col[i])].map((v) => kvotCsvCell(String(v))).join(','));
    downloadBlob(new Blob([lines.join('\n')], { type: 'text/csv' }), `${fileStem()}.csv`);
  }

  /** The rows on show, for pasting into a spreadsheet: the headings with their units, a tab between columns. */
  async function copyTable() {
    if (!state.result) { notifyUser('Run the model first.'); return; }
    const src = tableSource();
    const cols = tableColumns();
    const data = cols.map((c) => column(c, src));
    const lines = [cols.map((c) => { const u = seriesUnit(c); return u ? `${seriesShortName(c)} (${u})` : seriesShortName(c); }).join('\t')];
    const rows = rowIndices($('facTableRows').value, src);
    for (const i of rows) lines.push(data.map((col) => col[i]).join('\t'));
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setStatus(`Copied ${rows.length.toLocaleString()} rows of ${cols.length} columns.`, 'ok');
    } catch (e) {
      setStatus('The browser did not let the page copy. Export, CSV writes the same columns to a file.', 'error');
    }
  }

  /**
   * The row control and the menu's CSV say what will be written.
   *
   * The CSV and Excel files hold every solver step unless the model has a
   * <TIMES> section and the reader has asked for it, and an entry that says
   * "every step" while writing a hundred interpolated rows would be lying.
   */
  function syncRowsControls() {
    const r = state.result;
    const opt = $('facTableRows').querySelector('option[value="times"]');
    const times = (state.compiled && state.compiled.outputTimes && state.compiled.outputTimes.length) || 0;
    if (opt) {
      opt.hidden = !times;
      opt.disabled = !(r && r.grid && r.grid.n);
      opt.textContent = times ? `at the model's output times (${times})` : 'at the model\u2019s output times';
      if (opt.hidden && $('facTableRows').value === 'times') $('facTableRows').value = '200';
    }
    const what = wantsGrid() ? 'the output times' : 'every solver step';
    $('facCsvBtn').dataset.hint = `these columns, ${what}`;
    $('facXlsxBtn').dataset.hint = `everything, ${what}`;
  }

  async function downloadXlsx() {
    const r = state.result;
    if (!r) { notifyUser('Run the model first.'); return; }
    if (typeof XlsxWriter === 'undefined' || typeof JSZip === 'undefined') { notifyUser('The Excel writer did not load; use CSV instead.'); return; }
    try {
      const xlsx = new XlsxWriter(`${fileStem()}.xlsx`);
      // The case and the solver as they were run, as the HDF5 file has them:
      // the panel and the text may have been changed since.
      const { model, solver: s, scenario } = state.ran;
      const preset = FACSIMILE_PRESETS.find((x) => x.id === scenario);
      const settings = model.settings.map((x) => [x.name, x.isTable ? x.value : Number(x.value), x.comment || '']);
      settings.push(['METHOD', s.method, 'Solver'],
        ...(readsBdf(s.method) ? [['BDF', s.bdf ? 'TRUE' : 'FALSE', 'BDF formulas: every κ of the NDF zero']] : []),
        ['RTOL', s.rtol, 'Relative tolerance'], ['ATOL', s.atol, 'Absolute tolerance (mol/cm3)'],
        ['ATOLSPECIES', Object.entries(s.atolSpecies).map(([k, v]) => `${k}=${v}`).join('; '), 'Per-species absolute tolerance'],
        ['NORM', s.norm, 'Error norm'],
        ['SCENARIO', scenario === 'custom' ? state.ran.name : scenario, 'Scenario'],
        ['REFERENCE', (preset && preset.reference) || '', 'Where the case is defined'],
        ['DATE', new Date().toISOString(), 'Time of simulation'], ['SIMULATIONTIME', r.seconds ?? '', 'Seconds'],
        ['ROWS', wantsGrid() ? 'output times' : 'solver steps', 'What the DATA and STATES sheets hold']);
      if (r.stats) settings.push(['STEPS', r.stats.nsteps, 'Accepted steps'], ['MATRIX', luKind(r.stats) || 'none', 'Iteration matrix']);
      xlsx.writeData(settings, 'SETTINGS', { header: ['SETTING', 'VALUE', 'DESCRIPTION'] });
      const src = tableSource();
      // A sheet's rows: the time, then each column, at every row of src.
      const rowsOf = (cols) => Array.from({ length: src.n }, (_, i) => [src.t[i], ...cols.map((col) => col[i])]);
      xlsx.writeData(rowsOf(r.observeNames.map((c) => column(c, src))), 'DATA', { header: ['TIMS', ...r.observeNames] });
      xlsx.writeData(rowsOf(r.species.map((sp) => column(stateSeries(sp), src))), 'STATES', { header: ['TIME', ...r.species] });
      // save() only builds the file; handing it over is the page's to do.
      downloadBlob(await xlsx.save(), `${fileStem()}.xlsx`);
    } catch (e) {
      reportFailure('downloadXlsx', e, { userMessage: 'The Excel file could not be written' });
    }
  }

  /* ---------------------------------------------------------------------
     Handing a run to the Data Browser
     --------------------------------------------------------------------- */

  /** The run as HDF5 bytes, described by the model that produced it. */
  function buildHdf5() {
    const ran = state.ran;
    const preset = FACSIMILE_PRESETS.find((x) => x.id === ran.scenario);
    return FacsimileHDF5.resultFile(state.result, ran.model, {
      scenario: ran.scenario === 'custom' ? ran.name : ran.scenario, reference: preset ? preset.reference : '',
      solver: ran.solver, text: ran.text,
    });
  }

  /**
   * Opens the Data Browser and hands it this run, without a file ever reaching
   * the disk (rb-handoff-send.js). The tab is opened first, in the click, and
   * the file built after: a pop-up is only allowed out of a user gesture.
   */
  async function viewInHdf5Browser() {
    if (!state.result) { notifyUser('Run the model first: there is nothing to send yet.'); return; }
    const tab = RbHandoff.open();
    if (!tab) {
      notifyUser('The browser blocked the new tab. Allow pop-ups for this page, or use '
        + '“Export, HDF5” on the Table tab and open the file in the Data Browser yourself.');
      return;
    }
    const name = `${fileStem()}.h5`;
    try {
      setStatus(`Writing ${name}…`);
      await new Promise((r) => setTimeout(r, 0));     // let that reach the screen
      const bytes = buildHdf5();
      setStatus(`Sending ${name} (${(bytes.length / 1048576).toFixed(1)} MB) to the Data Browser…`);
      await tab.send(name, bytes);
      setStatus(`${name} is open in the Data Browser.`, 'ok');
    } catch (e) {
      setStatus(`The handoff failed: ${e.message}. “Export, HDF5” on the Table tab `
        + 'writes the same file.', 'error');
    } finally {
      tab.cancel();
    }
  }

  /** The same file, as a download. */
  function downloadHdf5() {
    if (!state.result) { notifyUser('Run the model first.'); return; }
    try {
      const bytes = buildHdf5();
      downloadBlob(new Blob([bytes], { type: 'application/x-hdf5' }), `${fileStem()}.h5`);
    } catch (e) {
      reportFailure('downloadHdf5', e, { userMessage: 'The HDF5 file could not be written' });
    }
  }

  /* ---------------------------------------------------------------------
     Jacobian tab
     --------------------------------------------------------------------- */
  function drawJacobian() {
    const canvas = $('facJacCanvas');
    const m = state.compiled;
    const info = $('facJacInfo');
    if (!m) { info.textContent = ''; return; }
    const n = m.pattern.n;
    const size = 504;
    const cell = Math.max(1, Math.floor(size / n));
    canvas.width = cell * n; canvas.height = cell * n;
    const ctx = canvas.getContext('2d');
    const c = themeColors();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const { colPtr, rowIdx } = m.pattern;
    for (let j = 0; j < n; j++) {
      for (let k = colPtr[j]; k < colPtr[j + 1]; k++) {
        const i = rowIdx[k];
        ctx.fillStyle = i === j ? '#bb6c5d' : c.text;
        ctx.fillRect(j * cell, i * cell, cell, cell);
      }
    }
    canvas.onmousemove = (ev) => {
      const rect = canvas.getBoundingClientRect();
      const j = Math.floor((ev.clientX - rect.left) / rect.width * n);
      const i = Math.floor((ev.clientY - rect.top) / rect.height * n);
      if (i < 0 || j < 0 || i >= n || j >= n) return;
      let present = false;
      for (let k = colPtr[j]; k < colPtr[j + 1]; k++) if (rowIdx[k] === i) present = true;
      $('facJacHover').textContent = `row ${m.species[i]} (d[${m.species[i]}]/dt), column ${m.species[j]}: ${present ? 'structurally non-zero' : 'zero'}`;
    };
    const st = state.result && state.result.stats;
    let html = `<p><b>${n} × ${n}</b> matrix, <b>${m.nnz}</b> structurally non-zero entries (${(100 * m.density).toFixed(1)} %). Rows are the species' equations, columns the species differentiated with respect to; the diagonal is drawn in the accent colour.</p>`
      + `<p>A finite-difference Jacobian through this pattern needs <b>${m.colours}</b> evaluations of the model (one per group of columns that share no row) instead of ${n}. The analytic one needs none: its values come from the derivative code, see the <em>Code</em> tab.</p>`;
    const lu = st && luKind(st);
    if (lu === 'refactor') {
      html += `<p>Last run: the iteration matrix I − hJ was factorised as a <b>sparse LU that keeps its pivots</b>. Its factor holds ${st.fill} entries against ${n * n} for the dense matrix (${(100 * st.fill / (n * n)).toFixed(0)} %, ${st.ordering} order). Each factorisation repeats the same eliminations and checks every pivot; the pivots were chosen again ${st.repivots} time${st.repivots === 1 ? '' : 's'} where one failed the check${st.fallbacks ? `, and ${st.fallbacks} factorisation${st.fallbacks === 1 ? '' : 's'} went to the dense LU` : ''}.</p>`;
    } else if (lu) html += `<p>Last run: the iteration matrix I − hJ was factorised <b>${st.sparse ? 'sparsely' : 'densely'}</b>. ${st.fill != null ? `A sparse LU factor of it holds ${st.fill} entries against ${n * n} for the dense matrix (${(100 * st.fill / (n * n)).toFixed(0)} %, ${st.ordering} ordering), which is why ${st.sparse ? 'the sparse path was kept' : 'the dense factorisation was cheaper'}.` : ''}</p>`;
    else if (st) html += '<p>Last run: no iteration matrix I − hJ was factorised.</p>';
    if (state.verify) html += verifyHtml(state.verify);
    else html += '<p class="fac-muted">Press <em>Check Jacobian</em> to compare the analytic entries with finite differences.</p>';
    info.innerHTML = html;
  }

  function verifyHtml(v) {
    let html = '<h4>Check against finite differences</h4>';
    for (const c of v.checks) {
      html += `<p><b>${esc(c.label)}</b>: ${c.checked} resolvable entries compared, <b>${c.ndiscrepancies}</b> differ by more than 0.1 %`;
      if (c.outsidePattern) html += `; a numerical entry outside the pattern at (${esc(c.outsidePattern.row)}, ${esc(c.outsidePattern.col)}) = ${c.outsidePattern.numeric.toExponential(2)}`;
      html += '.';
      if (c.discrepancies.length) {
        html += '<br>' + c.discrepancies.map((d) => `d[${esc(d.row)}]/d${esc(d.col)}: analytic ${d.analytic.toExponential(4)}, numeric ${d.numeric.toExponential(4)}`).join('<br>');
      }
      html += '</p>';
    }
    html += '<p class="fac-muted">An entry counts as resolvable when its effect on the rate over the perturbation exceeds 10⁻⁹ of the rate; below that a finite difference is round-off. With a negative concentration the clamped value and the kept derivative disagree by design.</p>';
    return html;
  }

  async function verify() {
    if (!(await compile({ reveal: true }))) return;
    setStatus('Checking the Jacobian…');
    try {
      const reply = await request({ type: 'verify', text: state.text, clampNegative: state.solver.clamp });
      state.verify = reply;
      drawJacobian();
      showTab('jacobian');
      const bad = reply.checks.reduce((s, c) => s + c.ndiscrepancies, 0);
      setStatus(bad ? `Jacobian check: ${bad} entries differ from finite differences; see the Jacobian tab.` : 'Jacobian check: every resolvable entry agrees with finite differences.', bad ? 'error' : 'ok');
    } catch (e) {
      setStatus(`The check failed: ${e.message}`, 'error');
    }
  }

  /* ---------------------------------------------------------------------
     The full window
     --------------------------------------------------------------------- */
  /* The page without the site's header and footer (facsimile.css
     :root.fac-full), by the button at the right end of the tab bar; kept for
     the next visit, which the page's head puts in it before the first paint.
     The key is apart from STORAGE_KEY's state so that the head can read it. */
  const FULL_KEY = 'kvot.facsimile.full';

  function setFull(on) {
    document.documentElement.classList.toggle('fac-full', !!on);
    try { localStorage.setItem(FULL_KEY, on ? '1' : '0'); } catch (e) { /* storage unavailable: for this visit only */ }
    fullState();
    // Only the height changes, but a pane that gains or loses its scroll bar
    // with it changes width too.
    resizeCharts();
  }

  function fullState() {
    const on = document.documentElement.classList.contains('fac-full');
    const b = $('facFull');
    b.setAttribute('aria-pressed', String(on));
    b.title = on ? 'Show the site’s header and footer again' : 'Full window: the page without the site’s header and footer';
  }

  /* ---------------------------------------------------------------------
     Code tab, tabs, files
     --------------------------------------------------------------------- */
  function showCode() {
    const m = state.compiled;
    const which = $('facCodeSelect').value;
    $('facCode').textContent = m && m.sources[which] ? m.sources[which] : '';
  }
  /**
   * What each tab does when it is shown. The page's other parts add theirs:
   * a tab's own drawing is the file's that has the tab.
   */
  const TABS = {
    charts() { drawCharts(); resizeCharts(); },
    table: () => renderTable(),
    jacobian: () => drawJacobian(),
    code: () => showCode(),
  };

  /** Told of every tab shown, with its button: the row brings it into sight (facsimile-ui-panel.js). */
  let tabShown = () => {};

  function showTab(name) {
    state.view.tab = name;
    document.querySelectorAll('.fac-tabs button').forEach((b) => {
      const open = b.dataset.tab === name;
      b.classList.toggle('active', open);
      // One stop in the order the Tab key goes: the open tab, the arrow keys
      // going from it to the others.
      b.setAttribute('aria-selected', String(open));
      b.tabIndex = open ? 0 : -1;
      if (open) tabShown(b);
    });
    document.querySelectorAll('.fac-pane').forEach((p) => { p.hidden = p.id !== `pane-${name}`; });
    placeStale();
    if (TABS[name]) TABS[name]();
  }
  function afterResult() {
    renderSeriesList();
    renderStale();
    drawCharts();
    renderTable();
    drawJacobian();
    tell('result');
  }

  function applyModelText() {
    state.text = $('facModelText').value;
    compile({ reveal: true });
  }

  /*
    A model file is a few tens of kilobytes of text; the canister model is
    under 50 kB. Past this it is something else with the right ending -- a
    solver log, an output listing -- and reading it would hold the page while
    the editor coloured every line.
  */
  const MODEL_FILE_LIMIT = 16 * 1024 * 1024;

  /**
   * Reads a model file into the editor and compiles it: what Open… does, and
   * what dropping a file on the page does.
   */
  function openModelFile(file) {
    if (file.size > MODEL_FILE_LIMIT) {
      notifyUser(`${file.name} was not opened: it is ${kvotFormatBytes(file.size)}, and a model file `
        + `can be at most ${kvotFormatBytes(MODEL_FILE_LIMIT)}.`);
      return;
    }
    file.text().then((text) => {
      tell('replace', { solver: false });
      state.source = file.name.replace(/\.[^.]*$/, '');
      setModelText(text);
      // Held while a run has the worker, as an edit typed into the text is:
      // sent now, the compile would wait behind the run, and be thrown away
      // with it if Stop were pressed.
      if (state.running) scheduleCompile();
      else compile({ reveal: true });
      showTab('model');
    }).catch((e) => reportFailure('loadFile', e, { userMessage: 'The file could not be read' }));
  }

  /** A model that comes with the page, opened as a file is. */
  function openExample(name) {
    fetch(`facsimile/data/${name}`).then((r) => {
      if (!r.ok) throw new Error(`the site answered ${r.status}`);
      return r.text();
    }).then((text) => openModelFile(new File([text], name))).catch((e) => reportFailure('openExample', e, { userMessage: 'The example could not be read' }));
  }

  function loadFile() {
    const input = $('facFileInput');
    input.onchange = () => {
      const file = input.files && input.files[0];
      if (!file) return;
      openModelFile(file);
      input.value = '';
    };
    input.click();
  }

  /** Whether what was dropped is results, and is taken as such; the Compare tab says. */
  let takesResults = () => false;

  /** The endings Open… offers, read off the file input so the two agree. */
  function modelFileEndings() {
    return $('facFileInput').accept.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  }

  /**
   * Opens what was dropped, if it is one model file.
   *
   * Stricter than Open…, whose dialog is a choice the reader made. A drop can
   * be a slip -- the wrong file picked up off the desktop, or several -- and
   * what it replaces is the text in the editor, which may be the only copy.
   */
  function openDropped(files) {
    // Results from somewhere else are the Compare tab's to read.
    if (takesResults(files)) return;
    if (files.length > 1) {
      notifyUser(`Drop one model file at a time: that was ${files.length} files.`);
      return;
    }
    const file = files[0];
    const endings = modelFileEndings();
    if (!endings.some((end) => file.name.toLowerCase().endsWith(end))) {
      notifyUser(`${file.name} was not opened: a model is a ${listOf(endings, 'or')} file, and results to compare with are a `
        + '.prn, .csv or .tsv file or an Excel workbook. Rename it if it is one of these.');
      return;
    }
    openModelFile(file);
  }

  /**
   * A file dropped anywhere on the page opens as a model, not just one dropped
   * on the editor: the browser's own answer to a file dropped where nothing
   * takes it is to leave the page and show the file.
   *
   * Only a drag that carries files is the page's business. Text dragged within
   * the editor, or into it from elsewhere, is left to the browser.
   */
  function initDrop() {
    const overlay = $('facDrop');
    let depth = 0;
    const carriesFiles = (ev) => !!ev.dataTransfer && Array.from(ev.dataTransfer.types || []).includes('Files');
    const show = (on) => { overlay.hidden = !on; };
    document.addEventListener('dragenter', (ev) => {
      if (!carriesFiles(ev)) return;
      ev.preventDefault();
      depth += 1;
      show(true);
    });
    // Shown again on every dragover, not only on entering: the count can be
    // reset under a drag that is still going on, and dragover keeps coming for
    // as long as one is.
    document.addEventListener('dragover', (ev) => {
      if (!carriesFiles(ev)) return;
      ev.preventDefault();
      ev.dataTransfer.dropEffect = 'copy';
      show(true);
    });
    // Each element the pointer crosses sends an enter and then a leave, so the
    // count is back at zero only when the drag has left the page.
    document.addEventListener('dragleave', (ev) => {
      if (!carriesFiles(ev)) return;
      depth = Math.max(0, depth - 1);
      if (!depth) show(false);
    });
    document.addEventListener('drop', (ev) => {
      if (!carriesFiles(ev)) return;
      ev.preventDefault();
      depth = 0;
      show(false);
      if (ev.dataTransfer.files.length) openDropped(ev.dataTransfer.files);
    });
    // The count goes wrong when an element the pointer entered is taken out
    // from under it -- a run finishing mid-drag redraws the charts and the
    // footer -- because the leave that would have balanced it never comes. A
    // page is sent no mouse events while a drag is over it, so the first one
    // afterwards means the drag is done.
    document.addEventListener('mousemove', () => {
      if (depth || !overlay.hidden) { depth = 0; show(false); }
    });
  }
  function saveFile() {
    const text = $('facModelText').value;
    downloadBlob(new Blob([text], { type: 'text/plain' }), `${modelStem()}.fac`);
  }
  function resetModel() {
    // The built-in text carries the 13g settings, so there is nothing to apply
    // on top of it; the compile below works out that that is the scenario.
    tell('replace', { solver: true });
    state.source = '';
    setModelText(FACSIMILE_DEFAULT_MODEL);
    state.solver = { ...SOLVER_DEFAULTS };
    writeSolverControls();
    compile();
  }

  /* ---------------------------------------------------------------------
     The (i): what each setting, heading and toolbar is

     A small (i) at the right-hand edge opens a panel over the right-hand side
     of the window with what the thing is, what its choices do and where the
     Help says more (resources/js/kvot-info.js does the panel). It replaces
     the hover tooltips these controls had, which cannot be read while a field
     is being edited, hold a sentence or two, and do not work on touch or from
     the keyboard.

     A topic that marks the choice in force, or shows a value, is a function:
     it is called each time its panel opens, and again by KvotInfo.refresh()
     when a setting changes under an open panel. Which methods read a solver
     setting is worked out from the declarations updateSolverOptions uses
     (optionsFor: FacsimileODE.options, FacsimileOdeJulia.options), so the panel and its (i)s
     cannot disagree about it. The case settings are the model's own, so
     their topics are made from the compiled lines (caseTopic) and registered
     with their rows (setupInfo, by makeRows).
     --------------------------------------------------------------------- */
  const more = (label, id) => ({ label, id });

  /** The methods on the menu that read `key`, by the menu's own names. */
  function readers(key) {
    const menu = Array.from($('facMethod').options);
    const names = menu
      .filter((o) => optionsFor(o.value).includes(key))
      .map((o) => o.textContent.replace(/\s*\(.*$/, '').trim());
    if (!names.length) return 'none';
    return names.length === menu.length ? 'every method' : listOf(names);
  }

  /** What each method on the menu is, and what it costs on this model. */
  const METHOD_NOTES = {
    ndf: 'This page’s own: the numerical differentiation formulas of Shampine and Reichelt, of orders 1 to 5. The one to use: a 500-year case takes a second or two. With BDF formulas ticked it runs the plain backward differentiation formulas. With Auto, the only method that takes a model with algebraic variables.',
    auto: 'Starts on an explicit method (Tsit5, or Vern7 below a relative tolerance of 1e-5) at a tenth of the tolerances, watches every step for stiffness as DifferentialEquations.jl’s default does, and hands the rest of the run to the NDF once it finds it. This model is stiff from the first second: a few explicit steps at most, then the NDF’s cost. A model that never turns stiff stays explicit throughout, and one with algebraic variables is the NDF’s from the start.',
    ros23: 'The Rosenbrock (2,3) pair of Shampine and Reichelt, Kompartment’s: one Jacobian and one factorisation a step, no Newton iteration, second order. Steady through a discontinuity, and here of no use: it stops in the sixth second of 13g, and at a relative tolerance of 1e-5 it runs out of its two million steps about 140 years in.',
    dp45: 'The explicit Dormand–Prince (4,5) pair, Kompartment’s: no Jacobian and no matrix. For a model that is not stiff; this one is, and it stops in its first nanosecond.',
    julia_auto: 'DifferentialEquations.jl’s DefaultODEAlgorithm as it is: Tsit5 or Vern7 until the run turns stiff, then Rosenbrock23 up to 50 states (Rodas5P below a relative tolerance of 1e-6), FBDF up to 500 and FBDF by GMRES above, and back when the stiffness passes. For comparing with Julia; on this model it is FBDF’s cost.',
    julia_fbdf_krylov: 'FBDF with its Newton iterations solved by GMRES instead of a factorised matrix: products J·v by differencing the model, nothing formed or stored. What DifferentialEquations.jl’s default takes above 500 states. On a model this stiff GMRES needs many iterations a step, and where the Jacobian is known, as here, the factorising FBDF is the faster.',
    julia_rosenbrock23: 'The method of Rosenbrock 2-3 above, as DifferentialEquations.jl runs it: its step control, error norm and starting step. What its default takes when a small model turns stiff at an ordinary tolerance.',
    julia_tsit5: 'Tsitouras’s explicit pair of order 5(4), SciML’s first choice for a non-stiff problem and where Auto starts. No Jacobian at all; on a stiff model its step is held to the edge of its stability, and on this one it runs out of steps in its first nanosecond.',
    julia_vern7: 'Verner’s explicit pair of order 7(6), for tight tolerances on a non-stiff problem: where Auto starts below a relative tolerance of 1e-5. Stiff models defeat it as they do Tsit5.',
    julia_fbdf: 'A multistep formula of variable order that reuses one matrix factorisation across many steps, SciML’s recommendation for large stiff systems. On this model about twice the NDF’s steps, and six seconds.',
    julia_qndf: 'The same numerical differentiation formulas as the NDF, written by other people: the most direct check there is on it. With BDF formulas ticked it runs as QBDF. The cheapest port on this model: under twice the NDF’s steps, and four seconds.',
    julia_kencarp4: 'A diagonally implicit Runge–Kutta method of order 4, cheap at moderate and loose tolerances and not at a tight one: over thirty times the steps of the NDF on this model, and four and a half minutes.',
    julia_radau5: 'Fully implicit, order 5 in three stages, and the least troubled by stiffness: the one to believe when two others disagree. It does not get through this model: it uses up two million steps in the first hundred years.',
    julia_rodas5p: 'A Rosenbrock method: one linear solve per stage and no Newton iteration, so nothing that can fail to converge. It does not get through this model: it uses up two million steps in the first thirteen years.',
    julia_trbdf2: 'Second order, L-stable and diagonally implicit: fast at loose tolerances. About thirteen times the steps of the NDF on this model, and a minute.',
  };

  const TOPICS = {
    'sec:scenario': () => {
      const p = FACSIMILE_PRESETS.find((x) => x.id === state.presetId);
      const inReport = FACSIMILE_PRESETS.filter((x) => /^SKB TR-22-15, Table 3-1/.test(x.reference || '')).length;
      return {
        kicker: 'Section', title: 'Scenario',
        lead: 'The cases of SKB’s study of the gas in an intact canister. Choosing one writes its settings into the `<SETTINGS>` lines of the model text, a line at a time, so a model you have edited keeps every change but its settings.',
        facts: [['Scenarios', String(FACSIMILE_PRESETS.length)], ['From TR-22-15, Table 3-1', String(inReport)], ['Now', p ? p.id : 'custom']],
        sections: [
          { heading: 'Choosing one', list: [
            'writes each of its settings into its line, keeping the comment',
            'sets the relative tolerance to the one the scenario comes with: 1e-3 to 1e-5, and 1e-8 for 10a, 13f, 13g and 13g-fac',
            'puts `H2OPAIR` back to 0, the water model the published cases were run with',
            'leaves the method and the other solver settings as they were',
          ] },
          { heading: 'custom', text: 'The list follows the text: after every compile it shows the scenario whose settings the text holds, or custom when it holds none of them. A case with a few settings changed is called after the scenario it is nearest to and what is different: 13g, DOSERI 57.' },
          { heading: 'Several at once', text: 'The Compare tab runs any of them side by side.' },
          { heading: 'Where each is defined', text: 'The line under the description: the case and the results section of TR-22-15, or, for a variant the report does not have, the note or the FACSIMILE file it comes from. It goes with the run into the HDF5 file and the Excel file.' },
          { heading: 'Keep in mind', text: 'A setting is written only where the text has a line for it. One with no line is named and left out, and the case then reads as custom.' },
        ],
        more: more('What this page does', 'help-about'),
      };
    },
    'sec:file': {
      kicker: 'Section', title: 'Model file',
      lead: 'The model is a text, shown and edited on the Model tab. This section reads one in, writes it out, or goes back to the built-in one.',
      facts: [['Largest file', '16 MB']],
      sections: [
        { list: [
          '**Open…** reads a model file into the editor and compiles it. Dropping a file anywhere on the page does the same, one file at a time, ending in `.fac`, `.txt` or `.in`. Results dropped on the page, a `.prn`, a `.csv` or an Excel file, go to the Compare tab.',
          '**Save as .fac** writes the text in the editor, named after the case: `canister_13g.fac`, or `canister_13g_DOSERI_57.fac` with a setting changed.',
          '**Reset** puts back the built-in model text, which carries the settings of 13g, and every solver setting at its default.',
          '**Bring back** lists the last five texts that Open and Reset replaced, where they were more than a scenario as it comes. The text there now is put aside in turn. **Forget** takes them all out of this browser, with what the tabs were set to for them.',
        ] },
        { heading: 'Kept between visits', text: 'The text, the settings, the solver settings and which sections are folded are kept in this browser’s storage, not its cache, so a reload does not reset them; Reset does. A text of your own that Reset replaced is on the Bring back list until it is forgotten there. When the built-in model has changed since, a text you had not edited is moved onto the new one with your settings carried over, and one you had edited is kept, with a word in the status line. A tolerance that came with its scenario is changed to the one the scenario comes with now in the same way; one you typed is left. Nothing leaves your machine.' },
      ],
      more: more('Files', 'help-files'),
    },
    'sec:case': () => {
      const m = state.compiled;
      const p = FACSIMILE_PRESETS.find((x) => x.id === state.presetId);
      return {
        kicker: 'Section', title: 'Case settings',
        lead: 'The `<SETTINGS>` lines of the model text, a row each. A setting has one copy, and it is the line: typing in a field rewrites its line, comment and all, and editing the line shows in the field at the next compile. So the file you save is the case you ran.',
        facts: [['Settings', m ? String(m.settings.length) : ''], ['Scenario', p ? p.id : 'custom']],
        sections: [
          { heading: 'A value is', list: [
            'a number',
            'an expression of earlier settings and the constants, such as `PCAR = 1 - PCAIR`',
            'for a profile, the name of a `<TABLE>`, which is then offered as a list',
          ] },
          { heading: 'The label', text: 'The comment on the line. A unit in brackets in it is the unit the HDF5 file records for the setting.' },
          { heading: 'Keep in mind', text: 'Typing over a setting makes the case custom, and choosing a scenario writes its settings over yours. The page reads `TEND` as the length of the run, and runs a model with no `TEND` line for 500 years.' },
        ],
        more: more('The model file', 'help-model-file'),
      };
    },
    'sec:solver': {
      kicker: 'Section', title: 'Solver',
      lead: 'Which integrator solves the model, and how closely. Method and the two tolerances are what a reader changes; the rest is under Advanced settings, for when those are not enough.',
      sections: [
        { text: 'Only the settings the chosen method reads are shown, and a line under them names the ones it does not. They are kept in this browser between visits; Reset, in the Model file section, puts them back to their defaults.' },
        { heading: 'Two choices that are not settings', list: [
          'The NDF solves its Newton corrections in variables scaled by `max(|y|, atol/rtol)`. The concentrations span forty orders of magnitude, and unscaled, the pivoting is decided by the largest coefficients and the corrections for the trace species come out wrong.',
          'It takes at least two Newton iterations a step. At the humidity switch a Jacobian formed a step earlier can damp the first correction by a factor 1e6 while the residual is still far from zero.',
        ] },
      ],
      more: more('Solver settings', 'help-solver'),
    },
    'set:method': () => {
      const v = $('facMethod').value;
      return {
        kicker: 'Solver', title: 'Method',
        lead: 'The integrator: the same methods Kompartment offers, under their own names. The first four are the solver core this page shares with Kompartment and rtm.html; the Julia ports are methods of DifferentialEquations.jl, ported to JavaScript. Nothing is downloaded, and they all run in the page.',
        facts: [['Default', 'NDF'], ['Stiff, with the Jacobian', 'all but four'], ['Explicit', 'Dormand–Prince, Tsit5 and Vern7'], ['Switching', 'Auto and DefaultODEAlgorithm']],
        sections: [
          { choices: Array.from($('facMethod').options).map((o) => [o.textContent.trim(), METHOD_NOTES[o.value] || '', o.value === v]) },
          { heading: 'Keep in mind', list: [
            'Every method but the NDF and Auto needs a background worker. Where none can start, as in a copy of the page opened from a file, they are refused rather than run on the page, where a run of minutes is a frozen tab.',
            'A model with an `<ALGEBRAIC>` section runs on the NDF, or on Auto, which hands it to the NDF. The others take no mass matrix and would integrate the constraint residuals as if they were rates of change.',
            'The costs are for the 500-year case 13g at the tolerances it comes with, 1e-8 and 1e-30, where every method that finishes ends on the same water. At other tolerances the order of the methods is another.',
          ] },
        ],
        more: more('The Julia ports', 'help-julia'),
      };
    },
    'set:rtol': {
      kicker: 'Solver', title: 'Relative tolerance',
      lead: 'The error a step may make, as a fraction of each quantity’s own size: 1e-5 is about five significant digits. Tighter is slower and more accurate.',
      facts: [['Default', SOLVER_DEFAULTS.rtol], ['Allowed', 'above 0, below 1'], ['The scenarios', '1e-3 to 1e-8']],
      sections: [
        { heading: 'How it is used', text: 'The error of each species is compared with `rtol·max(|y|, atol/rtol)`: a species above `atol/rtol` is judged against itself, one below it against the absolute tolerance.' },
        { heading: 'Choosing a scenario', text: 'sets it to the one the scenario comes with: the tolerance the Python port’s tests ran the case at, from 1e-3 to 1e-5, and 1e-8 for 10a, 13f, 13g and 13g-fac.' },
        { heading: 'Why those four are tighter', text: 'Their humidity comes to rest at the 60 % under which nothing corrodes, and the water left after 500 years is then settled only from 1e-8 down. On 13g it scatters between 38 and 76 g at tolerances from 1e-4 to 1e-7, not even monotonically, and is 65.94 g from 1e-8 on.' },
        { heading: 'Keep in mind', text: 'A case of your own that comes to rest at its limit needs 1e-8 as well. Where a number matters, run the case at several tolerances on the Compare tab, which says from which one on each figure stays put.' },
      ],
      more: more('How settled a figure is', 'help-settled'),
    },
    'set:atol': {
      kicker: 'Solver', title: 'Absolute tolerance',
      lead: 'The error allowed on a small concentration, in mol/cm³: a species below `atol/rtol` may be out by this much, so set it below the smallest concentration that matters.',
      facts: [['Default', '1e-30 mol/cm³'], ['Allowed', '0 or more']],
      sections: [
        { text: 'The Python port used 1e-100 and below: purely relative control down to nothing, which is why it took minutes. 1e-30 leaves the species below it unresolved, which is where the physics stops mattering.' },
        { heading: 'Keep in mind', text: 'What a looser one does depends on the method. On 13g at 1e-20 QNDF and FBDF take a quarter of their steps or less and end on the same water, while the NDF takes four to six times its own, and KenCarp4 and TRBDF2 stop before a hundred years. For a few species on their own, use the per-species tolerance under Advanced settings.' },
      ],
      more: more('Solver settings: tolerances', 'help-tolerances'),
    },
    'set:bdf': () => ({
      kicker: 'Solver', title: 'BDF formulas',
      lead: 'Runs the plain backward differentiation formulas: the NDF with every κ set to zero. On QNDF it gives QBDF.',
      facts: [['Default', 'off'], ['κ of the NDF', '−0.185, −1/9, −0.0823, −0.0415 and 0 at orders 1 to 5'], ['Read by', readers('bdf')]],
      sections: [
        { text: 'κ is how far each numerical differentiation formula departs from the backward differentiation formula of the same order. The BDF are a little more stable and a little less accurate per step: on this model about 15 % more steps for the same answer, and 20 to 40 % more at a relative tolerance of 1e-8.' },
        { heading: 'When to tick it', text: 'To see what the κ terms buy on a problem, or to match a result someone else worked out with BDF.' },
        { heading: 'Keep in mind', text: 'At 1e-8 a run can stall where the humidity has dipped under the limit of the corrosion and is coming back to it, its steps cut again and again: 13g-fac can use up its two million steps some 96 years in. The NDF gets through.' },
        { heading: 'Not the Newton tolerance', text: 'The κ of the Newton tolerance, further down, is another number: how closely a Julia port solves each stage.' },
      ],
      more: more('Solver settings: method', 'help-method'),
    }),
    'set:atolSpecies': () => ({
      kicker: 'Solver', title: 'Per-species absolute tolerance',
      lead: 'An absolute tolerance of their own for the species named, one `SPECIES VALUE` a line. Every species not listed keeps the absolute tolerance above.',
      facts: [['Default', 'none'], ['Read by', readers('atolSpecies')]],
      sections: [
        { heading: 'Writing it', list: [
          '`H2O 1e-12`, `OH = 1e-22` or `OH: 1e-22`; several on a line, with commas or semicolons between them',
          '`#` or `!` starts a comment',
          'names are matched against the compiled model, in any case',
          'a line that is not a name and a number, a negative value or a name the model does not have is named under the panel, and Run refuses it',
        ] },
        { heading: 'Two things to know first', list: [
          'It does nothing for a species that is never small. The weight is `max(|y|, atol/rtol)`, so at rtol 1e-8 and atol 1e-30 anything above 1e-22 is judged against itself, and its own atol never enters.',
          'Relaxing the fast trace species, the obvious use, gains nothing on this model and can backfire. Taking the ions `E`, `HP`, `O2M`, `H3OP` and `NOP` from 1e-30 to 1e-20 leaves 13g at as many steps at rtol 1e-8, and takes more than fifty times as many at 1e-5. A tolerance above a species’ own size hides it from the error test, and the step controller then asks for steps the Newton iteration cannot solve.',
        ] },
      ],
      more: more('Solver settings: per-species absolute tolerance', 'help-atol-species'),
    }),
    'set:norm': () => {
      const n = state.compiled ? state.compiled.nspecies : 0;
      const v = $('facNorm').value;
      return {
        kicker: 'Solver', title: 'Error norm',
        lead: 'How the errors of the species, each divided by its own tolerance, are made into the one number a step is accepted or rejected on.',
        facts: [['Default', 'max'], ['Read by', readers('norm')]],
        sections: [
          { choices: [
            ['max', 'The largest of them: the worst-resolved species decides the step. What the numerical differentiation formulas were published with.', v === 'max'],
            ['rms', 'Their root mean square, as CVODE and SUNDIALS take it: longer steps and a looser answer.', v === 'rms'],
          ] },
          { heading: 'How far apart', text: n
            ? `With one of this model’s ${n} species out by exactly one unit of tolerance and the rest exact, max reads 1 and rejects the step, while rms reads 1/√${n} = ${(1 / Math.sqrt(n)).toFixed(3)} and accepts it.`
            : 'With one of n species out by exactly one unit of tolerance and the rest exact, max reads 1 and rejects the step, while rms reads 1/√n and accepts it.' },
          { heading: 'Keep in mind', text: 'The trace species here sit forty orders of magnitude below the main ones, and it is they the choice is about. On 13g rms takes a quarter off the NDF’s steps, about half off QNDF’s and FBDF’s and two thirds off KenCarp4’s, and they end on the same water: worth trying before a method is given up on. RadauIIA5 does not read it: it measures its error against Hairer’s own transformed tolerances, in a norm of its own.' },
        ],
        more: more('Solver settings: error norm', 'help-norm'),
      };
    },
    'set:maxOrder': () => ({
      kicker: 'Solver', title: 'Maximum order',
      lead: 'The highest order the variable-order formulas may reach, from 1 to 5. Lower is steadier through a discontinuity and slower on a smooth stretch.',
      facts: [['Default', '5'], ['Read by', readers('maxOrder')]],
      sections: [{ text: 'Only the multistep formulas have an order to cap. The one-step methods -- the Rosenbrocks, Dormand–Prince, Tsit5, Vern7, KenCarp4, TRBDF2 and RadauIIA5 (fixed at order 5 in three stages) -- do not show it. Auto hands it to the NDF once the run has turned stiff, and DefaultODEAlgorithm to FBDF.' }],
      more: more('Which settings apply', 'help-apply'),
    }),
    'set:minOrder': () => ({
      kicker: 'Solver', title: 'Minimum order',
      lead: 'The lowest order the variable-order formulas may drop to. Set it to the maximum to hold the order fixed; a minimum above the maximum is read as the maximum.',
      facts: [['Default', '1'], ['Read by', readers('minOrder')]],
      sections: [{ text: 'The NDF has no minimum and does not show it: it starts at order 1 and chooses its order from its own error estimates.' }],
      more: more('Which settings apply', 'help-apply'),
    }),
    'set:hmax': {
      kicker: 'Solver', title: 'Maximum step',
      lead: 'The longest step the solver may take, in years.',
      facts: [['Default', '0'], ['0, for the NDF and the two one-step methods', 'a tenth of the time it is integrating: the run, or what is left of it after an event'], ['0, for the Julia ports', 'no limit'], ['0, for Auto', 'no limit while it is explicit, a tenth of what is left on the NDF']],
      sections: [
        { heading: 'When to set it', text: 'Where the model changes faster than its output can show and the solver steps over the change, and to catch an event whose trigger moves faster than the solution. A crossing is found from the sign of the trigger at the two ends of a step: an excursion that goes out and comes back inside one step is not seen at all, and one that is seen can be placed on an interpolant too coarse for it. On sin(t) against 0.9 the second crossing comes out at 3.01 where it belongs at 2.02. A cap makes the solver look more often.' },
        { heading: 'Keep in mind', text: 'A small cap makes a long run long: 1e-4 years over 500 years is five million steps.' },
      ],
      more: more('Events at a list of values', 'help-events'),
    },
    'set:matrix': () => {
      const v = $('facMatrix').value;
      return {
        kicker: 'Solver', title: 'Iteration matrix',
        lead: 'How I − hJ, the matrix every implicit step solves with, is factorised. The choice changes what a step costs, not the answer beyond round-off.',
        facts: [['Default', 'auto'], ['Read by', readers('matrix')]],
        sections: [
          { choices: [
            ['auto', 'Measures the fill of one sparse factorisation, then tries the sparse LU that keeps its pivots and takes it wherever it costs no more than the sparse or the dense LU would. Right almost always.', v === 'auto'],
            ['sparse LU, pivots kept', 'Chooses its pivots from the values once, among entries at least a tenth of the largest in their column and in an order that keeps the factor small. It then repeats the same eliminations on every later matrix, checking that each pivot is still at least a hundredth of the largest entry below it. A pivot that fails is chosen again from there on, and a matrix it cannot factor goes to the dense or the sparse LU.', v === 'refactor'],
            ['sparse LU', 'Gilbert–Peierls with partial pivoting, the pivots chosen afresh for every matrix, in the natural or the reverse Cuthill–McKee column order, whichever filled in less on a trial.', v === 'sparse'],
            ['dense LU', 'The whole n × n matrix, with partial pivoting: the cheaper one once a sparse factor fills in past about a third of it.', v === 'dense'],
          ] },
          { heading: 'On this model', text: 'The kept-pivot LU needs about 6,000 multiply-adds per factorisation against 85,000 for the dense LU, which makes a step about 30 % cheaper; measured against a run at rtol 1e-9, its errors are the same. The steps themselves are not: here a change at the level of round-off, from either LU, moves the run by several hundred steps either way.' },
          { heading: 'The Julia ports', text: 'They have no kept-pivot LU, and take that choice as their sparse LU. The Last run section says which LU a run used and how full its factor was.' },
        ],
        more: more('Solver settings: iteration matrix', 'help-matrix'),
      };
    },
    'set:jacobian': () => {
      const v = $('facJacobian').value;
      const m = state.compiled;
      return {
        kicker: 'Solver', title: 'Jacobian',
        lead: 'Where df/dy, the matrix every implicit step needs, comes from.',
        facts: [['Default', 'analytic, sparse'], ['Read by', readers('jacobian')]],
        sections: [
          { choices: [
            ['analytic, sparse', 'Derived from the equations when the text is compiled: every expression is emitted with its derivative with respect to each species it depends on, so a switch such as `ramp` contributes its true slope. Exact.', v === 'analytic'],
            ['finite differences', `Differenced, slower and less exact: the check to run when the analytic one is in doubt. The NDF differences through the analytic pattern, one evaluation of the model per group of columns that share no row${m ? ` (${m.colours} for the ${m.nspecies} species here)` : ''}. The Julia ports are then handed no pattern, and difference every column.`, v === 'numeric'],
          ] },
          { text: 'Check Jacobian, at the foot of the panel, compares the two at a few states without a run, and the Jacobian tab shows the result.' },
        ],
        more: more('The Jacobian', 'help-jacobian'),
      };
    },
    'set:kappa': () => ({
      kicker: 'Solver', title: 'Newton tolerance',
      lead: 'How closely each stage’s Newton iteration must converge, as a share of one unit of the error tolerance: the κ of DifferentialEquations.jl.',
      facts: [['Default', '1e-3'], ['DifferentialEquations.jl', '1e-2'], ['Allowed', 'above 0, below 1'], ['Read by', readers('kappa')]],
      sections: [
        { text: 'It is not a cosmetic knob. A loose tolerance leaves a stage half-solved, which corrupts the error estimate read off the stages, and the step-size controller then acts on a corrupted number: at 1e-2 that is enough in an ESDIRK’s stages. 1e-3 was measured to be both more accurate and cheaper on the standard stiff test problems.' },
        { heading: 'Not the κ of the NDF', text: 'The NDF does not read it: its Newton iteration stops once the error left is under 0.3 of rtol. The κ that the BDF formulas switch sets to zero is another thing again, the formulas’ departure from the BDF.' },
      ],
      more: more('Which settings apply: the Newton tolerance', 'help-kappa'),
    }),
    'set:maxJacAge': () => ({
      kicker: 'Solver', title: 'Jacobian reuse',
      lead: 'How many steps a Jacobian may be reused before it is formed again, however well the Newton iteration is converging; 1 forms it every step.',
      facts: [['Default', '20 steps'], ['At least', '1'], ['Read by', readers('maxJacAge')]],
      sections: [{ text: 'Reusing it is most of what makes a stiff solver cheap on a large model; reusing it too long costs Newton iterations instead. The NDF decides for itself when to form a new one. Rodas5P forms one every step: a Rosenbrock method’s Jacobian is part of the method, and a stale one changes its order, not only its speed.' }],
      more: more('Which settings apply', 'help-apply'),
    }),
    'set:belowTolRun': () => ({
      kicker: 'Solver', title: 'Steps at the floor',
      lead: 'What to do when a step at the smallest size the clock can represent fails anyway: a shorter step does not exist. 0 stops the run there and hands back what it had, which is the published rule. Above 0, that many such steps in a row are accepted, and the Last run section says in bold how many were.',
      facts: [['Default', '5'], ['The published rule', '0'], ['Read by', readers('belowTolRun')]],
      sections: [
        { text: '**This is a departure from the published method, not part of it.** Reaching the same point, a variable-order multistep code raises a tolerance-not-met error and returns, as every solver in DifferentialEquations.jl does.' },
        { heading: 'For and against', text: 'The error test is not always asking a sensible question: after a restart from an interpolated state, a species with a lifetime of femtoseconds is off its steady state by more than the tolerance, and no step size mends that; the implicit step itself does. Against it, a step known to be inaccurate is accepted. At 0 three of the built-in scenarios stop early; across all 39 the escape is used three times in total.' },
        { heading: 'For the NDF', text: 'The count covers steps whose Newton iteration will not converge at the floor as well as those that fail the error test.' },
      ],
      more: more('Solver settings: accept failing steps at the floor', 'help-floor'),
    }),
    'set:h0': () => ({
      kicker: 'Solver', title: 'First step',
      lead: 'The first step to try, in years: at the start of the run, and again after every event, where the run is restarted. 0 lets the solver choose it from the derivative there, which is almost always better than a guess.',
      facts: [['Default', '0: chosen by the solver'], ['Read by', readers('h0')]],
      sections: [
        { heading: 'When to set it', text: 'When the step the solver chooses to start with is far from what the start needs: a rate that is zero at the first instant and jumps a moment later, say. A first step that is too long is rejected and cut like any other, so a poor guess costs steps rather than accuracy.' },
        { heading: 'Keep in mind', text: 'The same first step is tried after every event, which suits some restarts better than others. Auto hands it to its explicit start; once the run has turned stiff the NDF chooses its own.' },
      ],
    }),
    'set:normControl': () => ({
      kicker: 'Solver', title: 'Norm control',
      lead: 'Judges the error of a step against the size of the whole solution rather than each species against its own: the 2-norm of the error over the larger of the 2-norms of the state before and after the step. MATLAB calls it NormControl.',
      facts: [['Default', 'off'], ['Read by', readers('normControl')]],
      sections: [
        { text: 'With it on, the error norm above does not arise, and of the absolute tolerances only the first is read: the per-species ones do not enter.' },
        { heading: 'Keep in mind', text: 'Far looser on a model whose species differ by orders of magnitude, which this one’s do by forty: every trace species is judged against water and nitrogen, and goes uncontrolled. It is off, and is there to match a result worked out that way.' },
      ],
    }),
    'set:maxSteps': () => ({
      kicker: 'Solver', title: 'Step budget',
      lead: 'How many steps the solver may take before it gives up, says so, and hands back what it had integrated.',
      facts: [['Default', '2,000,000'], ['At least', '100'], ['Read by', readers('maxSteps')]],
      sections: [{ text: 'A run that reaches it has usually met something the model did not mean, rather than needing a larger budget. The count starts again after each event, where the run restarts.' }],
    }),
    'set:stagnationTol': () => ({
      kicker: 'Solver', title: 'Stall tolerance',
      lead: 'How large a Newton correction may be and still be taken once it has stopped shrinking, as a share of one unit of the tolerance, with a fresh Jacobian. 0 never takes one, and is this page’s default.',
      facts: [['Default', '0: never'], ['rtm.html', '0.5'], ['Allowed', '0 to 1'], ['Read by', readers('stagnationTol')]],
      sections: [
        { heading: 'When to raise it', text: 'Only for a model whose rates cancel so heavily that the correction cannot shrink any further: rate constants of 1e16 against concentrations of 1e-9, as rtm.html’s networks have. There the NDF otherwise rejects the step and cuts it, again and again, and a shorter step does not reduce round-off.' },
        { heading: 'Keep in mind', text: 'On a model that does not need it, it costs accuracy. On this one it made the 500-year water agree less well with SKB’s FACSIMILE result at every tolerance tried, which is why it is off here.' },
      ],
    }),
    'set:maxPoints': {
      kicker: 'Solver', title: 'Points kept',
      lead: 'How many points of the solution are kept for the charts, the table and the files. Past it the stored points are thinned as the run goes, to every second one and then every fourth, so that a long run still fits in memory. The solution itself is not affected.',
      facts: [['Default', '20,000'], ['At least', '1,000'], ['Read by', 'every method']],
      sections: [{ text: 'The two ends of the run and the state at each event are always kept, and the Last run section says when thinning happened: one in N beside the count of points. The model’s own output times are interpolated from every accepted step, not from the kept ones.' }],
      more: more('How much of a run is kept', 'help-kept'),
    },
    'set:autoAtol': () => ({
      kicker: 'Solver', title: 'Absolute tolerance follows the solution',
      lead: 'After every accepted step each species’ absolute tolerance is raised to rtol·|y| if that is larger, and never lowered again: each is judged against the largest it has ever been, rather than a floor fixed before the run.',
      facts: [['Default', 'off'], ['Read by', readers('autoAtol')]],
      sections: [
        { heading: 'For', text: 'A radical that rose to 1e-5 and has decayed to 1e-40 is otherwise still held to 1e-30, thirty-five orders below anything it ever was, and the step size pays for it.' },
        { heading: 'Against', text: 'It only ever loosens, so a species that peaked and fell is no longer controlled in its tail.' },
        { heading: 'On this model', text: 'It depends on the method and on the case. On 13g QNDF takes three fifths of its steps and FBDF seven tenths, with the same answer, and the NDF four fifths, with water that can be 0.1 % off. With the NDF every scenario takes fewer steps but 10a, which takes three to four times as many. The Newton iteration keeps the tolerance the run started with, and what a species has reached is remembered across events.' },
      ],
      more: more('Solver settings: the absolute tolerance follows the solution', 'help-auto-atol'),
    }),
    'set:smoothEst': () => ({
      kicker: 'Solver', title: 'Smooth the error estimate',
      lead: 'Filters the error estimate through I − hJ, as Shampine proposed, so that a stiff component cannot inflate it and force a needlessly small step.',
      facts: [['Default', 'on'], ['Read by', readers('smoothEst')]],
      sections: [{ text: 'Only those three filter their estimate this way. The others do not read the setting, and it is not shown for them.' }],
    }),
    'set:clamp': () => ({
      kicker: 'Solver', title: 'Read negative concentrations as zero',
      lead: 'Every concentration in the rate laws is read as max(0, c), so a small negative excursion cannot drive a rate the wrong way. The solution itself may still dip below zero, unless the next setting stops it.',
      facts: [['Default', 'on'], ['Read by', readers('clamp')]],
      sections: [{ text: 'Not a solver setting at all: it changes the generated rate laws, so it is built into the derivative and the Jacobian every solver is handed, and applies to them all alike. Changing it compiles the model again. The Python port reads negatives as zero too.' }],
      more: more('Which settings apply: reading negatives as zero', 'help-clamp'),
    }),
    'set:nonNegative': () => {
      const port = isPort($('facMethod').value);
      return {
        kicker: 'Solver', title: 'Keep every species non-negative',
        lead: 'Keeps every species at or above zero. It is three things at once, and the two families do different amounts of it.',
        facts: [['Default', 'on'], ['Read by', readers('nonNegative')]],
        sections: [
          { choices: [
            ['NDF and Rosenbrock 2-3', 'All three: the derivative of a species at or below zero may not take it lower, a step that leaves a species negative by more than the tolerance is rejected, and what is left below zero is projected back. The Last run section counts the projections.', ['ndf', 'ros23'].includes($('facMethod').value)],
            ['Dormand–Prince 4-5', 'The last two: an explicit method’s stages would straddle the kink a held derivative makes.', $('facMethod').value === 'dp45'],
            ['Auto', 'All three once the run is on the NDF; while it is explicit, the projection only.', $('facMethod').value === 'auto'],
            ['Julia ports', 'The projection only: each accepted step is put back onto zero.', port && $('facMethod').value !== 'auto'],
          ] },
          { heading: 'Why it is on', text: 'With it every scenario of the study integrates in a second or two. A trace species that has drifted a little below zero is where the Newton iteration of a stiff solver comes to grief, because the derivative of the clamped rate law is zero on that side. The Python port ran without it and paid in tolerance and time.' },
          { heading: 'Keep in mind', text: 'An algebraic variable is never projected: its value is whatever satisfies its constraint.' },
        ],
        more: more('Solver settings: non-negative', 'help-nonneg'),
      };
    },
    'sec:run': {
      kicker: 'Section', title: 'Last run',
      lead: 'What the last run cost and how it was solved, from the solver’s own counts.',
      sections: [
        { list: [
          '**steps**: the accepted steps; **rejected**: attempts that failed, the error test or the Newton iteration, and were tried again',
          '**points**: the points of the solution kept, and **one in N** when the store was thinned (Points kept)',
          '**evaluations of f**, **Jacobians**, **LU factorisations** and **solves**: the work',
          '**accepted below tolerance**, in bold: steps at the floor taken although they failed (Steps at the floor)',
          '**projections onto zero**: species a step left negative and put back',
          '**Iteration matrix**: which LU the run used, the entries of its factor against the dense n², its ordering, and for the kept-pivot LU how often the pivots were chosen again',
          '**Algebraic start**, for a model with algebraic variables: how far the constraints moved their starting values',
          '**Output grid**: how many of the model’s output times the run reached',
          'the events: when each fired and what it changed, or that it stopped the run',
        ] },
        { text: 'A run that fails says how far it got, with its last accepted steps (the time t, the step h, the order k and the error over rtol), and the charts and the table show what was integrated before the failure.' },
      ],
      more: more('How much of a run is kept', 'help-kept'),
    },
    'pane:charts': {
      kicker: 'Tab', title: 'Charts',
      lead: 'The last run drawn four ways, and in figures. The first three charts are the canister model’s: temperature, pressure and dose rate; water, relative humidity, oxygen and the two corrosion rates; and the amounts of the main species. The fourth draws whatever you tick.',
      sections: [
        { heading: 'The bars', list: [
          '**Time axis**: hours or years, log or linear, for every chart but the first, which is always in years on a linear axis',
          '**time from**: the left-hand end of a log time axis, in its unit. The points before it are dropped rather than hidden, so the height of a chart is decided by what is shown; empty starts at the first point of the run. Not offered on a linear axis.',
          '**log amounts**: a log scale for the oxygen and corrosion axis of the second chart and for the amounts of the third',
          '**down to**: the lower end of a log axis of amounts, in mol; empty is 24 powers of ten under the highest value',
          '**View in Data Browser**: writes the run as an HDF5 file and opens it in the Data Browser in a second tab. The file is handed across in memory: nothing is written to disk or uploaded.',
        ] },
        { heading: 'In figures', text: 'The main quantities at the start, at their highest and at the end, and when they were highest. **How settled are these?** goes to the Compare tab, set up to run the case at several tolerances.' },
        { heading: 'Keep in mind', text: 'An event is drawn as a dotted line, labelled with what it changed. A model that reports none of the first three charts’ quantities gets a note there instead; the fourth chart works for any model.' },
      ],
      more: more('Charts and figures', 'help-charts'),
    },
    'pane:series': {
      kicker: 'Charts', title: 'Your own selection',
      lead: 'Any quantity of the last run, ticked in the list below, drawn against the time axis chosen above.',
      sections: [
        { heading: 'The list', list: [
          '**Outputs**: the `<OUTPUTS>` lines',
          '**Equations**: the `<EQUATIONS>` lines, the rate constants, the Gibbs energies and the corrosion switches among them',
          '**Reaction rates**: the reactions given a name with `rate =`',
          '**Species**: the state itself, in mol/cm³',
          '**Algebraic**: the variables of an `<ALGEBRAIC>` section, where there is one',
        ] },
        { text: 'Each name shows its unit, read off the comment on its line. What is ticked is repeated above the list, and each chip there removes its own series; **clear** unticks them all, **log y** switches the y axis, and the box filters the names and units shown.' },
        { heading: 'Keep in mind', text: 'The list offers what the last run produced, so a quantity added to the model text appears once it has been run.' },
      ],
    },
    'pane:table': () => {
      const times = (state.compiled && state.compiled.outputTimes && state.compiled.outputTimes.length) || 0;
      return {
        kicker: 'Tab', title: 'Table',
        lead: 'The last run as numbers, and the files to take it away in.',
        sections: [{ list: [
          '**Columns**: the main quantities, those ticked on Charts, the outputs (the Excel file’s DATA sheet), the species in mol/cm³ (its STATES sheet), or everything',
          `**Rows**: about 200 or 1000 rows spread evenly in log time, every step kept, or the model’s own output times${times ? `, ${times} here` : ', where it has a `<TIMES>` section'}. The values there are read off the curve the solver itself draws between its steps; Rosenbrock 2-3 draws a cubic held between the two steps on either side.`,
        ] },
        { heading: 'Export', list: [
          '**CSV**: the chosen columns at every kept step, or at the output times when those are chosen; the menu says which',
          '**Excel**: SETTINGS, DATA and STATES sheets in the layout of the Python port, at the same rows',
          '**Copy for a spreadsheet**: the rows on show, with their headings and units',
          '**HDF5**: the run, the case and the model text, for h5py or anything else that reads HDF5; **View in Data Browser** opens the same in a second tab',
        ] },
        { text: 'A file is named after the case that was run, whatever the panel says since.' }],
        more: more('Files', 'help-files'),
      };
    },
    'pane:model': {
      kicker: 'Tab', title: 'Model',
      lead: 'The model text itself: settings, constants, species, tables, equations, reactions, events, output times and outputs, in the sections the Help describes.',
      sections: [
        { list: [
          '**Section** goes to one of the text’s sections, and says which one the cursor is in.',
          '**Find** looks for a word, and replaces it one place at a time or everywhere.',
          '**Apply changes** compiles the text. It is also compiled a moment after you stop typing, and before every run.',
          '**colour the syntax** paints comments, section headings, numbers, function names and the words that mean something where they stand: `kf` and `rate` in a reaction, `down` and `stop` in an event, `log` and `lin` in a time list. Turn it off for a very large model. Remembered between visits, as **line numbers** is.',
        ] },
        { text: 'The text is checked as you type. A line you are still writing is reported quietly under the box and never selected; left alone, it becomes an error with a button that takes the caret to it. The line under the box counts what the model compiles to.' },
        { heading: 'With the keyboard', text: 'Ctrl+Enter runs the model, Ctrl+S saves the text, Ctrl+F opens Find and Ctrl+/ comments lines out or gives them back; on a Mac with ⌘.' },
        { heading: 'Keep in mind', text: 'The Case settings are this text’s `<SETTINGS>` lines: a field typed in rewrites its line, and a line edited here shows in the field. The text is kept in this browser between visits.' },
      ],
      more: more('The model file', 'help-model-file'),
    },
    'pane:jacobian': () => {
      const m = state.compiled;
      return {
        kicker: 'Tab', title: 'Jacobian',
        lead: 'The pattern of df/dy the model compiles to. Rows are the species’ equations and columns the species they are differentiated with respect to; the diagonal is drawn in the accent colour, and pointing at a cell names it.',
        facts: m ? [['Size', `${m.nspecies} × ${m.nspecies}`], ['Structurally non-zero', `${m.nnz} (${(100 * m.density).toFixed(1)} %)`], ['Column groups', String(m.colours)]] : [],
        sections: [
          { text: 'Which entries can be non-zero is known before a number is computed, so the matrix is stored and factorised as a sparse one, and a finite-difference Jacobian through this pattern needs one evaluation of the model per group of columns that share no row, not one per species.' },
          { heading: 'Check Jacobian', text: 'The button at the foot of the panel compares the analytic entries with finite differences at the initial state and at three states with every species present, and lists the entries that differ by more than 0.1 %. An entry counts when its effect on the rate over the perturbation is more than 1e-9 of the rate; below that a finite difference is round-off.' },
          { text: 'After a run, the text beside the pattern says how the iteration matrix I − hJ was factorised and how full its factor was.' },
        ],
        more: more('The Jacobian', 'help-jacobian'),
      };
    },
    'pane:code': () => {
      const v = $('facCodeSelect').value;
      return {
        kicker: 'Tab', title: 'Code',
        lead: 'The JavaScript the model text is compiled to: the functions every solver calls.',
        sections: [
          { choices: [
            ['rhs', 'dy/dt, the rate of change of every species', v === 'rhs'],
            ['jac', 'the values of the sparse Jacobian, in compressed-column order over its pattern', v === 'jac'],
            ['observe', 'the equations and the outputs, for the table and the charts', v === 'observe'],
            ['events', 'the event triggers, whose crossings of zero the solver looks for', v === 'events'],
            ['init', 'the `<INITIAL>` section, evaluated once at t = 0', v === 'init'],
          ] },
          { text: 'A temporary is shared between a value and its derivatives. A long function is cut into parts, run one after another, because a browser will not optimise a function past about 60 KB of bytecode: whole, this model’s Jacobian ran about thirty times slower.' },
        ],
      };
    },
  };

  /*
    The case settings. Their rows are the model's own <SETTINGS> lines, so
    each topic is made from the line as compiled: its value, what that works
    out to, the built-in model's value and what the scenarios set it to. The
    built-in canister model's settings also get a sentence on what they do,
    read off the lines that use them -- but only while the line is still the
    built-in one, judged by its comment, so a setting of the same name in a
    model of one's own is not described as the canister's.
  */
  const CASE_NOTES = {
    DOSERI: 'The dose rate in the gas at closure. It decays as `exp(−LAMBDA·t)`, with `LAMBDA` = 7.33e-10 s⁻¹, a half-life of about 30 years, and drives every radiolysis reaction. The G-values need it in 100 eV cm⁻³ s⁻¹, which it is converted to with the density of the gas at closure.',
    STEELAREA: 'The area of steel that corrodes, in m². With the free gas volume it turns a corrosion rate in mm/y into moles of iron per cm³ of gas per second, so both corrosion rates scale with it.',
    VOLUME: 'The free gas volume of the canister, in m³. The water at closure, the corrosion and the release from failed rods are spread over it, and the amounts in mol and g that the charts show are the concentrations times it.',
    PRESSI: 'The pressure of the dry gas at closure, in atm, water vapour not included. With the temperature at t = 0 it gives the concentration of dry gas that the air and argon fractions share out. 1 atm is taken as 1.01e5 Pa, as in the FACSIMILE model.',
    PCAIR: 'The share of the dry gas that is air, taken as 20 % O₂ and 80 % N₂; the rest is argon, `PCAR`.',
    PCAR: 'The share of the dry gas that is argon. As `1 - PCAIR`, which is how the built-in model writes it, argon makes up the rest. At 0, as in 13g-fac, only the air is there, so with `PCAIR` at 0.03 the dry gas is 3 % of `PRESSI`.',
    H2OLQDI: 'All the water in the canister at closure, in grams, vapour and liquid together. What the gas cannot hold at the starting temperature is liquid; how that is modelled is `H2OPAIR`.',
    H2OPAIR: 'How liquid water is modelled.',
    H2OFINAL: 'How much water the failed rods release in all, in grams. An event stops the release when that much has been added, by setting `H2OINPUTR` to 0; with no release it has nothing to do.',
    H2OINPUTR: 'The rate at which failed rods release water into the gas, in g/day, until `H2OFINAL` grams have come out. 0 is no release.',
    TPROF: 'The canister temperature against time: the name of a `<TABLE>` of years and °C, interpolated linearly and clamped at its ends. The rate constants are evaluated at it as it changes, and so is the saturation vapour pressure of the water.',
    CORR_ON: 'Whether the steel insert corrodes.',
    RHLIM: 'The relative humidity, as a fraction (0.6 is 60 %), above which the steel corrodes at `AERCORRAT` and `ANCORRAT`; below it the rates are `AERCORRATRH` and `ANCORRATRH`. 0 is no limit: the full rates at any humidity.',
    AERCORRAT: 'The corrosion rate of the steel while oxygen remains, in mm/y, above the humidity limit: 4Fe + 2H₂O + 3O₂ = 4FeOOH, consuming oxygen and water.',
    ANCORRAT: 'The corrosion rate once the oxygen is gone, in mm/y, above the humidity limit: 3Fe + 4H₂O = Fe₃O₄ + 4H₂, consuming water and making hydrogen.',
    AERCORRATRH: 'The oxic corrosion rate below the humidity limit `RHLIM`, in mm/y, in place of `AERCORRAT`. 0 is no corrosion below the limit, and with `RHLIM` at 0 it is never used.',
    ANCORRATRH: 'The anoxic corrosion rate below the humidity limit `RHLIM`, in mm/y, in place of `ANCORRAT`. 0 is no corrosion below the limit, and with `RHLIM` at 0 it is never used.',
    RAMP_ORDER: 'The concentration, in mol/cm³, over which the oxic corrosion turns off as the oxygen runs out and the anoxic one takes over, and over which all corrosion stops as the water runs out. Each switch is about 1 well above it, about 0.37 at it and e⁻¹⁰⁰ at zero; smaller is sharper.',
    TEND: 'The length of the run, in years from closure (t = 0). The progress bar and the status line measure against it.',
  };

  /** The canister model's tables, for the choice of temperature profile. */
  const TABLE_NOTES = {
    TEMP_PWR: 'PWR fuel, from 110 °C at closure.',
    TEMP_BWR: 'BWR fuel, from 85 °C at closure.',
    TEMP_PWRLOW: 'PWR fuel with a lower starting temperature, from 70 °C.',
    VPH2O: 'The saturation vapour pressure of water against temperature: on the list because every table is, and not a profile in time.',
  };

  let builtInLines = null;
  /** The built-in model's <SETTINGS> lines: name -> { value, comment }. */
  function builtInSettings() {
    if (!builtInLines) builtInLines = settingLines(FACSIMILE_DEFAULT_MODEL);
    return builtInLines;
  }

  /** What a setting is called: its comment, without the unit or what follows a colon. */
  const settingTitle = (s) => String(s.comment || '').replace(/\s*\(.*$/, '').replace(/:.*$/, '').trim() || s.name;

  /** Which scenarios give a setting which value, as lines of a list. */
  function scenarioValues(name) {
    const groups = new Map();
    for (const p of FACSIMILE_PRESETS) {
      if (!Object.prototype.hasOwnProperty.call(p.settings, name)) continue;
      const v = String(p.settings[name]);
      if (!groups.has(v)) groups.set(v, []);
      groups.get(v).push(p.id);
    }
    // Named where there are few, counted where there are many. Said as
    // "scenario 12" rather than "in 12", which would read as a count.
    const total = FACSIMILE_PRESETS.length;
    return [...groups].sort((a, b) => b[1].length - a[1].length).map(([v, ids]) => {
      if (ids.length === total) return `\`${v}\` in every one`;
      if (ids.length > 8) return `\`${v}\` in ${ids.length} of the ${total}`;
      return `\`${v}\` in scenario${ids.length === 1 ? '' : 's'} ${listOf(ids)}`;
    });
  }

  /** The topic of one case setting, made from its line when the panel opens. */
  function caseTopic(name) {
    return () => {
      const m = state.compiled;
      const s = m && m.settings.find((x) => x.name === name);
      if (!s) return { kicker: 'Case settings', title: name, lead: 'The model text has no line for this setting any more.' };
      const built = builtInSettings().get(name);
      const canister = !!(built && CASE_NOTES[name] && built.comment === String(s.comment || '').trim());
      const unit = s.isTable ? '' : unitFromComment(s.comment);
      const worksOut = !s.isTable && String(s.expr).trim() !== String(s.value) && Number(s.expr) !== Number(s.value);
      const v = s.isTable ? s.value : Number(s.value);
      const sections = [];
      const lead = canister ? CASE_NOTES[name] : 'A line of the `<SETTINGS>` section of the model text. Typing in the field rewrites the line; editing the line changes the field at the next compile.';
      let link = null;
      if (canister && name === 'H2OPAIR') {
        sections.push({ choices: [
          ['0', 'One species `H2O` holds all the water, and the part above the saturation concentration `H2OEQ` is liquid (the `@H2O = min(H2O, H2OEQ)` line), so the gas is saturated while any liquid is left. What every scenario sets.', v === 0],
          ['1', 'FACSIMILE’s own: a separate liquid species `H2OLIQ` and its fast pair, condensation first order in the vapour and evaporation zeroth order at `1E6·H2OEQ`, switched off once the liquid is gone. One species and two reactions more.', v === 1],
        ] }, { heading: 'Keep in mind', text: 'The two agree when the answer has converged, 65.94 g of water after 500 years of 13g at rtol 1e-8, but not before it: at rtol 1e-5 they are several grams apart.' });
        link = more('Differences from the FACSIMILE original', 'help-h2opair');
      } else if (canister && name === 'CORR_ON') {
        sections.push({ choices: [
          ['1', 'The steel corrodes: with oxygen while oxygen and water remain, consuming both, and without once the oxygen is gone, consuming water and making hydrogen.', v === 1],
          ['0', 'No corrosion, as in the zero-corrosion variants.', v === 0],
        ] });
      } else if (canister && name === 'TPROF') {
        // The profiles first; the vapour-pressure table is on the list only
        // because every table is.
        const tables = (m.tableNames || []).slice().sort((a, b) => (a === 'VPH2O') - (b === 'VPH2O'));
        sections.push({ heading: 'The tables', choices: tables.map((t) => [t, TABLE_NOTES[t] || 'A table of the model.', s.value === t]) });
        link = more('The model file', 'help-model-file');
      } else if (canister && name === 'RHLIM') {
        sections.push({ heading: 'Keep in mind', text: 'The switch turns over within about 1e-7 of the humidity. It is what makes this model hard to integrate, and why the scenarios that come to rest at it, 10a, 13f, 13g and 13g-fac, come with a relative tolerance of 1e-8: at a looser one, small differences early decide which side of it a run comes down on.' });
        link = more('Why 13g comes with 1e-8', 'help-converged');
      }
      const values = scenarioValues(name);
      if (values.length) sections.push({ heading: 'In the scenarios', list: values });
      return {
        kicker: 'Case settings', title: settingTitle(s), lead,
        facts: [
          ['Line', `${name} = ${s.expr}`],
          ['Unit', unit],
          ['Works out to', worksOut ? String(s.value) : ''],
          ['Built-in model (13g)', built ? built.value : ''],
        ],
        sections,
        more: link,
      };
    };
  }

  /** The topics of the page's other parts, by key. */
  const moreTopics = {};

  /**
   * Registers every topic, the fixed ones and one for each case setting of
   * the model now compiled, and fills the slots. Called at boot and with
   * every new set of rows: the case settings come and go with the model text,
   * and the shared module takes its topics in one go.
   */
  function setupInfo() {
    const topics = Object.assign({}, TOPICS, moreTopics);
    for (const s of (state.compiled && state.compiled.settings) || []) topics[`case:${s.name}`] = caseTopic(s.name);
    KvotInfo.setup({ topics, onMore: () => showTab('help') });
    // A setting's panel left open after its line went away has nothing to show.
    const open = KvotInfo.current();
    if (open && !topics[open]) KvotInfo.close();
    else refreshInfo();
  }

  /** Redraws an open panel whose topic reads the controls. */
  function refreshInfo() {
    const panel = document.querySelector('.info-panel');
    if (panel && underPress(panel, refreshInfo)) return;
    KvotInfo.refresh();
  }

  /* ---------------------------------------------------------------------
     Actions
     --------------------------------------------------------------------- */
  registerActions({
    'fac:choosePreset': (ev, el) => {
      const p = FACSIMILE_PRESETS.find((x) => x.id === el.value);
      if (!p) { presetOptions(); return; }
      // Into the text, a line at a time: a model that has been edited keeps
      // every change but its settings.
      const { text, missing } = textWithPreset(state.text, p);
      setModelText(text);
      state.solver.rtol = fmtTol(p.solver.rtol);
      $('facRtol').value = state.solver.rtol;
      if (missing.length) {
        notifyUser(`The model text has no line for ${missing.join(', ')} in its `
          + '<SETTINGS> section, so that part of the scenario was not applied.');
      }
      compile();
    },
    'fac:settingChanged': (ev, el) => {
      const name = el.dataset.setting;
      const next = textWithSetting(state.text, name, el.value);
      if (next === null) {
        notifyUser(`There is no ${name} line in the <SETTINGS> section to change.`);
        return;
      }
      setModelText(next);
      scheduleCompile(150);
    },
    'fac:solverMore': () => toggleSolverAdvanced(),
    'fac:solverChanged': () => {
      readSolverControls();
      updateSolverOptions();
      refreshInfo();
      saveState();
      renderStale();
      if (!state.running) scheduleCompile(150);
    },
    'fac:run': () => { run(); },
    'fac:stop': () => { stop(); },
    'fac:verify': () => { verify(); },
    'fac:loadFile': () => loadFile(),
    'fac:openExample': (ev, el) => openExample(el.dataset.file),
    'fac:saveFile': () => saveFile(),
    'fac:resetModel': () => resetModel(),
    'fac:tab': (ev, el) => { showTab(el.dataset.tab); saveState(); },
    'fac:full': () => setFull(!document.documentElement.classList.contains('fac-full')),
    'fac:redraw': () => { drawCharts(); saveState(); },
    'fac:redrawCustom': () => { syncXControls(); drawCustom(); saveState(); },
    'fac:filterSeries': () => renderSeriesList(),
    'fac:pickSeries': (ev, el) => { pickSeries(el.value, el.checked); saveState(); },
    'fac:clearSeries': () => {
      document.querySelectorAll('#facSeries input:checked').forEach((el) => { el.checked = false; });
      pickedSeries = [];
      drawCustom();
      saveState();
    },
    'fac:unpickSeries': (ev, el) => {
      const input = document.querySelector(`#facSeries input[value="${CSS.escape(el.dataset.series)}"]`);
      if (input) input.checked = false;
      pickSeries(el.dataset.series, false);
      saveState();
    },
    'fac:renderTable': () => { renderTable(); saveState(); },
    'fac:copyTable': () => { copyTable(); },
    'fac:downloadCsv': () => downloadCsv(),
    'fac:downloadXlsx': () => { downloadXlsx(); },
    'fac:toHdf5': () => { viewInHdf5Browser(); },
    'fac:downloadHdf5': () => downloadHdf5(),
    'fac:applyModel': () => applyModelText(),
    'fac:modelEdited': () => {
      state.text = $('facModelText').value;
      // Synchronously, not on the compile's timer: the textarea's own text is
      // transparent while the colouring is on, so the coloured copy is what
      // the reader is watching themselves type.
      renderHighlight();
      scheduleCompile(800);
    },
    'fac:syntaxToggle': (ev, el) => { state.syntax = !!el.checked; applySyntaxMode(); saveState(); },
    // Moving the caret changes nothing about the text, but it does change
    // whether the line the compiler objected to is the one being written.
    'fac:modelCaret': () => { if (state.compileError) renderModelInfo(); tell('caret'); },
    'fac:gotoError': () => { if (state.compileError && state.compileError.line) markLine(state.compileError.line); },
    'fac:showCode': () => { showCode(); refreshInfo(); },
  });

  document.documentElement.addEventListener('kvot-theme-change', () => { if (state.result) drawCharts(); drawJacobian(); tell('theme'); });
  window.addEventListener('beforeunload', saveState);

  /* ---------------------------------------------------------------------
     What the page's other parts are given, and the start
     --------------------------------------------------------------------- */
  window.FacsimileUI = {
    $, esc, state, on, underPress, TABS, YEAR_S, WORKER_URL, SOLVER_DEFAULTS,
    saveState, forgetNames, setStatus, titleProgress, showTab, compile, run, request, scheduleCompile, setModelText, renderStale,
    settingLines, sectionName, textWithSetting, textWithPreset, caseOf, nameNow, settingsNow, bodyEdited, runKey,
    solverPayload, methodLabel, methodRefusal,
    columnOf, stateSeries, seriesShortName, seriesUnit, quantity, mainSeries, isCanister, shownModel, seriesGroups,
    themeColors, isDark, baseLayout, underLegend, plotConfig, lineLook, resizeCharts, xChoice, xy, applyX, logFloor,
    fmtFig, fmtTime, fmtTol, figures,
    downloadBlob, fileStem, openModelFile, saveFile, writeSolverControls, refreshInfo, markLine, renderHighlight, applySyntaxMode,
    more, builtInSettings, settingTitle,
    /** Topics for the (i)s of another part's controls. */
    addTopics: (topics) => { Object.assign(moreTopics, topics); },
    /** The one thing each of these does is another part's to say. */
    onTabShown: (fn) => { tabShown = fn; },
    onDropped: (fn) => { takesResults = fn; },
  };

  /**
   * The start, once every part of the page is in: the others are loaded after
   * this file and register themselves with it, and the document is not done
   * until the last of them has run.
   */
  function boot() {
    loadState();
    migrateStoredText();
    migrateStoredTol();
    $('facModelText').value = state.text;
    // Where the text is shown from; the browser leaves the cursor at its end.
    $('facModelText').setSelectionRange(0, 0);
    // scroll does not bubble, so it cannot be delegated like the rest.
    $('facModelText').addEventListener('scroll', () => {
      const pre = $('facHighlight');
      if (pre && copyDrawn()) { pre.scrollTop = $('facModelText').scrollTop; pre.scrollLeft = $('facModelText').scrollLeft; }
    }, { passive: true });
    writeView();
    applySyntaxMode();
    writeSolverControls();
    booted = true;
    presetOptions();
    fullState();
    initSections();
    initSolverAdvanced();
    // The (i)s of the fixed rows now, and of the case settings once the model
    // has compiled and renderSettings has made their rows.
    setupInfo();
    initDrop();
    starts.forEach((fn) => fn());
    showTab(document.getElementById(`pane-${state.view.tab}`) ? state.view.tab : 'charts');
    compile().then(() => renderSeriesList());
  }
  const starts = [];
  /** Run at the start, after what was stored is back and before the first tab is shown. */
  window.FacsimileUI.atStart = (fn) => { starts.push(fn); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
