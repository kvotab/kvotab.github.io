/* ==========================================================================
   RTM.HTML, THE PAGE: THE SOLVER'S SETTINGS

   The solver's settings: as the worker is given them with every run
   (solverPayload), and the controls of the settings column they are read from
   and written to, with the rows each method leaves out.

   The method and the two tolerances can stand in the model text, METHOD, RTOL
   and ATOL, and go with it then to whoever opens it. What is chosen in the
   panel goes before the text, and what neither says is the page's own
   (solverNow). An empty box says which of the two it stands for; and a line
   under the heading names everything that is set there, for what was set for
   an earlier model is otherwise easily forgotten.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // rtm-ui-core.js
    $, state, SOLVER_UNSET, SOLVER_DEFAULTS, listOf, saveState, infoRefresh, textUnit, typedNumber,
  } = ui;

  /* ---------------------------------------------------------------------
     The method and the tolerances: the panel's, the text's or the page's own
     --------------------------------------------------------------------- */
  const given = (v) => String(v ?? '').trim() !== '';

  /**
   * The method and the tolerances as they are now: { method, bdf, rtol, atol,
   * from }, `from` saying of each where it is from: 'panel', 'text' or '',
   * the page's own. A text that asks for the BDF formulas has them whatever
   * the switch is on, as long as the method is the text's.
   */
  function solverNow(s = state.solver) {
    const text = RtmModel.solverOf(state.text);
    const from = {};
    const out = {};
    for (const key of ['method', 'rtol', 'atol']) {
      from[key] = given(s[key]) ? 'panel' : text[key] !== undefined ? 'text' : '';
      out[key] = from[key] === 'panel' ? s[key] : from[key] === 'text' ? text[key] : SOLVER_DEFAULTS[key];
    }
    return { ...out, bdf: !!s.bdf || (from.method === 'text' && !!text.bdf), from };
  }

  /** The same with nothing set in the panel. */
  const solverUnset = () => solverNow(SOLVER_UNSET);

  /** The time the panel gives a run, in the model's unit, a unit of its own after the number or not: 1890 days. Null where it gives none, NaN where it cannot be read. */
  function tendGiven() {
    if (!given(state.solver.tend)) return null;
    try {
      const t = RtmModel.readTime(state.solver.tend, textUnit().name, 'The simulated time');
      return t > 0 ? t : NaN;
    } catch (e) { return NaN; }
  }

  /** Whose an empty box, or the menu's first entry, is. */
  const standsFor = (from) => (from === 'text' ? 'as the text says' : 'the page’s own');

  /* ---------------------------------------------------------------------
     The solver's settings as the worker is given them
     --------------------------------------------------------------------- */
  function solverPayload() {
    const now = solverNow();
    const s = { ...state.solver, ...now };
    const num = (v, what, test) => {
      const x = typedNumber(v);
      if (!test(x)) throw new Error(what);
      return x;
    };
    const maxOrder = Math.round(num(s.maxOrder, 'The maximum order must be 1 to 5', (x) => x >= 1 && x <= 5));
    const out = {
      method: s.method,
      bdf: s.bdf,
      // Where the method and the tolerances are from, for the record of the run.
      from: now.from,
      // Under either of these every step fails, or the first of them, and the solver's words say nothing of why.
      rtol: num(s.rtol, 'The relative tolerance must be 1e-13 or more, and below 1: the arithmetic has some 16 figures, and a smaller error cannot be told',
        (x) => x >= 1e-13 && x < 1),
      atol: num(s.atol, 'The absolute tolerance must be above 0: a species that stands at 0 has nothing else to be judged by',
        (x) => x > 0),
      matrix: s.matrix,
      norm: s.norm,
      maxOrder,
      // Pinned below the maximum, as facsimile.html does: a floor above the
      // ceiling is a fixed order at the ceiling.
      minOrder: Math.min(maxOrder, Math.round(num(s.minOrder, 'The minimum order must be 1 to 5',
        (x) => x >= 1 && x <= 5))),
      hmax: num(s.hmax || 0, `The maximum step must be a non-negative number of ${textUnit().plural}`, (x) => x >= 0),
      h0: num(s.h0 || 0, `The first step must be a non-negative number of ${textUnit().plural}`, (x) => x >= 0),
      normControl: !!s.normControl,
      jacobianMode: s.jacobianMode === 'numeric' ? 'numeric' : 'analytic',
      kappa: num(s.kappa, 'The Newton tolerance must be a number between 0 and 1', (x) => x > 0 && x < 1),
      maxJacAge: Math.round(num(s.maxJacAge, 'A Jacobian must be reused for at least one step', (x) => x >= 1)),
      belowTolRun: Math.round(num(s.belowTolRun, 'Steps at the floor must be a count of zero or more', (x) => x >= 0)),
      stagnationTol: num(s.stagnationTol, 'The stall tolerance must be a number from 0 to 1', (x) => x >= 0 && x <= 1),
      maxSteps: num(s.maxSteps, 'The step budget must be at least 100', (x) => x >= 100),
      // The engine keeps at least 1000 whatever it is told, so that is the floor
      // said here rather than a smaller number it would quietly raise.
      maxPoints: num(s.maxPoints, 'Points kept must be at least 1000', (x) => x >= 1000),
      nonNegative: s.nonNegative,
      autoAtol: s.autoAtol,
      smoothEst: s.smoothEst !== false,
    };
    const tend = tendGiven();
    if (tend !== null) {
      if (!(tend > 0)) {
        throw new Error(textUnit().clock ? `The simulated time must be a positive number of ${textUnit().plural}, on the model's clock`
          : `The simulated time must be a positive number of ${textUnit().plural}, or one with its unit: 1890 days`);
      }
      out.tend = tend;
    }
    return out;
  }

  /**
   * What to call the method now chosen, by the panel or the text, in prose:
   * the menu's text without where it came from, and with the BDF formulas the
   * method that runs -- NDF as BDF, QNDF as QBDF.
   */
  const methodLabel = () => methodName(solverNow());

  /** The same of the method a run was given, whatever the menu is on now. */
  function methodName(solver) {
    const option = Array.prototype.find.call($('rtmMethod').options, (o) => o.value === solver.method);
    const name = option ? option.textContent.replace(/\s*[↓(].*$/, '').trim() : solver.method;
    return solver.bdf && FacsimileSolverPanel.readsBdf(solver.method) ? name.replace(/NDF$/, 'BDF') : name;
  }

  /* ---------------------------------------------------------------------
     Reading the controls
     --------------------------------------------------------------------- */
  const ADVANCED_KEY = 'sec-solver-advanced';
  function showAdvanced(open) {
    $('rtmAdvanced').hidden = !open;
    $('rtmMore').textContent = open ? 'Hide advanced settings' : 'Advanced settings';
    $('rtmMore').setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  function readSolverControls() {
    const s = state.solver;
    s.method = $('rtmMethod').value;
    s.bdf = $('rtmBdf').checked;
    s.tend = $('rtmTend').value.trim();
    s.rtol = $('rtmRtol').value.trim();
    s.atol = $('rtmAtol').value.trim();
    s.matrix = $('rtmMatrix').value;
    s.norm = $('rtmNorm').value;
    s.normControl = $('rtmNormControl').checked;
    s.maxOrder = parseInt($('rtmMaxOrder').value, 10) || 5;
    s.minOrder = parseInt($('rtmMinOrder').value, 10) || 1;
    s.hmax = $('rtmHmax').value.trim();
    s.h0 = $('rtmH0').value.trim();
    s.jacobianMode = $('rtmJacobian').value;
    s.kappa = $('rtmKappa').value.trim();
    s.maxJacAge = $('rtmJacAge').value.trim();
    s.belowTolRun = $('rtmBelowTol').value.trim();
    s.stagnationTol = $('rtmStagnation').value.trim();
    s.maxSteps = $('rtmMaxSteps').value.trim();
    s.maxPoints = $('rtmMaxPoints').value.trim();
    s.nonNegative = $('rtmNonNeg').checked;
    s.autoAtol = $('rtmAutoAtol').checked;
    s.smoothEst = $('rtmSmoothEst').checked;
  }

  function writeSolverControls() {
    const s = state.solver;
    const menu = $('rtmMethod');
    // BDF and QBDF were entries of their own, and are now the BDF formulas
    // switch on the NDF and on QNDF: a visit that had one chosen gets that
    // method with the switch on, which is the same run.
    if (s.method === 'bdf') { s.method = 'ndf'; s.bdf = true; }
    if (s.method === 'julia_qbdf') { s.method = 'julia_qndf'; s.bdf = true; }
    if (!Array.prototype.some.call(menu.options, (o) => o.value === s.method)) s.method = '';
    menu.value = s.method;
    $('rtmBdf').checked = !!s.bdf;
    $('rtmTend').value = s.tend;
    $('rtmRtol').value = s.rtol;
    $('rtmAtol').value = s.atol;
    $('rtmMatrix').value = s.matrix;
    $('rtmNorm').value = s.norm;
    $('rtmNormControl').checked = !!s.normControl;
    $('rtmMaxOrder').value = String(s.maxOrder ?? 5);
    $('rtmMinOrder').value = String(s.minOrder ?? 1);
    $('rtmHmax').value = s.hmax ?? '0';
    $('rtmH0').value = s.h0 ?? '0';
    $('rtmJacobian').value = s.jacobianMode === 'numeric' ? 'numeric' : 'analytic';
    $('rtmKappa').value = s.kappa ?? '1e-3';
    $('rtmJacAge').value = s.maxJacAge ?? '20';
    $('rtmBelowTol').value = s.belowTolRun ?? '5';
    $('rtmStagnation').value = s.stagnationTol ?? '0.5';
    $('rtmMaxSteps').value = s.maxSteps;
    $('rtmMaxPoints').value = s.maxPoints;
    $('rtmNonNeg').checked = !!s.nonNegative;
    $('rtmAutoAtol').checked = !!s.autoAtol;
    $('rtmSmoothEst').checked = s.smoothEst !== false;
  }

  /**
   * Shows only the settings the chosen method reads, and names the rest, as
   * facsimile.html does and by the same code (facsimile-solver-panel.js): a
   * knob that does nothing is worse than a missing one, because nothing tells
   * the reader which it is. The two settings that are properties of
   * facsimile's model language, per-species tolerances and reading negatives
   * as zero, have no row here and so are never shown. Called again whenever
   * the text is compiled: what an empty box stands for may have changed.
   */
  function updateSolverOptions() {
    const now = solverNow();
    const lines = FacsimileSolverPanel.show($('sec-solver'), now.method, methodName(now));
    const note = $('rtmSolverNote');
    note.hidden = !lines.length;
    note.textContent = lines.join(' ');
    // What the empty ones come to: the text's where it gives them, whatever is chosen in the panel meanwhile.
    const unset = solverUnset();
    $('rtmMethod').options[0].textContent = `${methodName(unset)} (${standsFor(unset.from.method)})`;
    for (const [id, key] of [['rtmRtol', 'rtol'], ['rtmAtol', 'atol']]) {
      $(id).placeholder = `${String(unset[key]).replace(/e([-+])0?(\d)$/, 'e$1$2')}, ${standsFor(unset.from[key])}`;
    }
    renderOther(unset);
  }

  /* ---------------------------------------------------------------------
     What is set in the panel
     --------------------------------------------------------------------- */
  // The settings a run is given, by the name each has in the settings column.
  const SETTING_NAMES = {
    matrix: 'Iteration matrix', norm: 'Error norm', maxOrder: 'Maximum order', minOrder: 'Minimum order', hmax: 'Maximum step', h0: 'First step',
    normControl: 'Norm control', jacobianMode: 'Jacobian', kappa: 'Newton tolerance', maxJacAge: 'Jacobian reused for', belowTolRun: 'Steps at the floor',
    maxSteps: 'Step budget', stagnationTol: 'Stall tolerance', maxPoints: 'Points kept', autoAtol: 'Absolute tolerance follows the solution',
    smoothEst: 'Smooth the error estimate', nonNegative: 'Keep every species non-negative',
  };
  const settingWords = (v) => (v === true ? 'on' : v === false ? 'off' : String(v));
  /** Whether two values of a setting are one: 1e-3 and 0.001 are, and an empty box is a nought. */
  const sameSetting = (a, b) => a === b || (typeof a !== 'boolean' && typeof b !== 'boolean'
    && (given(a) ? typedNumber(a) : 0) === (given(b) ? typedNumber(b) : 0));

  /** The settings of a run, or of the panel, that are not the page's own: [[name, value]]; the method, the tolerances and the time aside. */
  function otherSettings(solver) {
    return Object.entries(SETTING_NAMES).filter(([key]) => solver[key] !== undefined && !sameSetting(solver[key], SOLVER_DEFAULTS[key]))
      .map(([key, name]) => [name, settingWords(solver[key])]);
  }

  // What the panel was set to before "Put them back" was pressed, until something else is set.
  let putBack = null;

  /** Under the section's heading: which settings the reader has here that change anything, and the way back; nothing where there are none. */
  function renderOther(unset) {
    const s = state.solver;
    const said = [];
    if (given(s.method) && s.method !== unset.method) said.push(methodName(s));
    else if (s.bdf && !unset.bdf && FacsimileSolverPanel.readsBdf(unset.method)) said.push('BDF formulas');
    if (given(s.tend)) said.push(`simulated time ${s.tend}`);
    if (given(s.rtol) && !sameSetting(s.rtol, unset.rtol)) said.push(`relative tolerance ${s.rtol}`);
    if (given(s.atol) && !sameSetting(s.atol, unset.atol)) said.push(`absolute tolerance ${s.atol}`);
    said.push(...otherSettings(s).map(([name, v]) => `${name[0].toLowerCase() + name.slice(1)} ${v}`.replace(/^jacobian/, 'Jacobian')));
    $('rtmSolverOther').hidden = !said.length && !putBack;
    $('rtmSolverOtherText').textContent = said.length ? `Set here: ${listOf(said)}.` : putBack ? 'Put back.' : '';
    $('rtmSolverOwn').textContent = !said.length ? 'Bring yours again' : said.length === 1 ? 'Put it back' : 'Put them back';
  }

  /** Every setting of the section as it is where nobody has set it, or, right after that, again as the reader had it. */
  function toggleOwn() {
    const was = { ...state.solver };
    Object.assign(state.solver, putBack || SOLVER_UNSET);
    putBack = putBack ? null : was;
    solverSet();
  }

  /** The settings changed by the page: in their boxes, kept, and said wherever something is said of them. */
  function solverSet() {
    writeSolverControls();
    updateSolverOptions();
    saveState();
    infoRefresh();
    ui.renderFacts();
    ui.sortProblems();
  }

  /** The simulated time belongs to the model it was given for: another one runs to its own TEND. */
  function forgetTend() {
    putBack = null;
    if (!given(state.solver.tend)) return;
    state.solver.tend = '';
    $('rtmTend').value = '';
  }

  /* ---------------------------------------------------------------------
     Actions
     --------------------------------------------------------------------- */
  registerActions({
    'rtm:solverChanged': () => { putBack = null; readSolverControls(); updateSolverOptions(); saveState(); infoRefresh(); ui.renderFacts(); ui.sortProblems(); },
    'rtm:solverOwn': () => toggleOwn(),
    'rtm:more': () => {
      const open = !state.sections[ADVANCED_KEY];
      state.sections[ADVANCED_KEY] = open;
      showAdvanced(open);
      saveState();
    },
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    solverNow, tendGiven, solverPayload, methodLabel, methodName, otherSettings, ADVANCED_KEY, showAdvanced, readSolverControls, writeSolverControls, updateSolverOptions,
    solverSet, forgetTend,
  });
}(RtmUI));
