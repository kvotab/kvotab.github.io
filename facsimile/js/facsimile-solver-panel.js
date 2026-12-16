/* ==========================================================================
   THE SOLVER'S SETTINGS IN A PAGE: WHICH OF THEM A METHOD READS

   facsimile.html and rtm.html run the same solvers and have the same panel of
   settings for them. A method does not read every setting, and a knob that
   does nothing is worse than a missing one, because nothing tells the reader
   which it is: so only the settings the chosen method reads are shown, and
   those that are hidden are named underneath rather than simply vanishing.

   Which settings a method reads is declared beside the code that hands them
   over, the only place the answer stays honest: FacsimileODE.options for the
   solver core's own methods (facsimile-solver.js), FacsimileOdeJulia.options
   for the ported ones (facsimile-ode-julia.js). This reads those, for the
   panel and for whatever else in a page says which method reads what.

   The markup: each setting's row carries data-solver-opt="<its key>".

   One global, FacsimileSolverPanel.
   ========================================================================== */
(function (root) {
  'use strict';

  /** Whether `method` is one of the ports from DifferentialEquations.jl (facsimile-ode-julia.js). */
  const isPort = (method) => typeof FacsimileOdeJulia !== 'undefined' && FacsimileOdeJulia.is(method);

  /** Which of the pages' solver settings `method` reads. */
  function optionsFor(method) {
    return (isPort(method) ? FacsimileOdeJulia.options(method) : FacsimileODE.options(method)) || [];
  }

  /** Settings `method` reads, but not as the NDF does, with what it does instead. */
  function notesFor(method) {
    return (isPort(method) ? FacsimileOdeJulia.notes(method) : FacsimileODE.notes(method)) || {};
  }

  /** Whether `method` has the BDF formulas switch: the NDF, Auto through it, and QNDF. */
  const readsBdf = (method) => optionsFor(method).includes('bdf');

  /** What the reader should see a setting called, when told it is not used. */
  const OPTION_NAMES = Object.freeze({
    bdf: 'the BDF switch',
    rtol: 'the relative tolerance',
    atol: 'the absolute tolerance',
    atolSpecies: 'per-species absolute tolerances',
    norm: 'the error norm',
    normControl: 'norm control',
    maxOrder: 'the maximum order',
    minOrder: 'the minimum order',
    hmax: 'the maximum step',
    h0: 'the first step',
    matrix: 'the choice of iteration matrix',
    jacobian: 'the choice of Jacobian',
    kappa: 'the Newton tolerance',
    maxJacAge: 'how long a Jacobian is reused',
    belowTolRun: 'accepting failing steps at the floor',
    maxSteps: 'the step budget',
    stagnationTol: 'the stall tolerance',
    autoAtol: 'letting the absolute tolerance follow the solution',
    smoothEst: 'smoothing the error estimate',
    clamp: 'reading negatives as zero',
    nonNegative: 'keeping species non-negative',
  });

  /** "a", "a and b", "a, b and c" -- or "a, b or c" with 'or'. The pages' other sentences use it too. */
  const listOf = (xs, conjunction = 'and') => (xs.length < 2
    ? xs.join('')
    : `${xs.slice(0, -1).join(', ')} ${conjunction} ${xs[xs.length - 1]}`);

  /**
   * What to call the method chosen in `menu`, in prose: the menu's own text,
   * without the parenthetical that says where it came from. The option values
   * are short ids ('ndf', 'julia_fbdf') and reading one back to the reader
   * mid-run is not what they chose from. With the BDF formulas switch `bdfBox`
   * on it is the method that runs: NDF as BDF, QNDF as QBDF. `unchosen` is
   * what to say of a menu with nothing chosen: its value, unless given.
   */
  function methodLabel(menu, bdfBox, unchosen = menu.value) {
    const chosen = menu.selectedOptions[0];
    const name = chosen ? chosen.textContent.replace(/\s*[↓(].*$/, '').trim() : unchosen;
    return bdfBox.checked && readsBdf(menu.value) ? name.replace(/NDF$/, 'BDF') : name;
  }

  /**
   * Shows, of the rows under `within`, only those of the settings `method`
   * reads, and returns what there is to say of the rest, a sentence each: the
   * settings not shown, by name, and each setting that is read but not in the
   * way the same control means for the NDF -- saying so is the point: the
   * alternative is one tick box that quietly means two different things.
   * `label` is the method as those sentences call it.
   */
  function show(within, method, label) {
    const reads = new Set(optionsFor(method));
    const partial = notesFor(method);
    const dropped = [];
    within.querySelectorAll('[data-solver-opt]').forEach((el) => {
      const key = el.dataset.solverOpt;
      const off = !reads.has(key);
      el.hidden = off;
      if (off && OPTION_NAMES[key]) dropped.push(OPTION_NAMES[key]);
    });
    const lines = [];
    if (dropped.length) {
      lines.push(`${label} does not read ${listOf(dropped)}, so ${dropped.length === 1 ? 'it is' : 'they are'} not shown.`);
    }
    for (const key of Object.keys(partial)) {
      if (reads.has(key) && OPTION_NAMES[key]) lines.push(`${label} honours ${OPTION_NAMES[key]} ${partial[key]}.`);
    }
    return lines;
  }

  root.FacsimileSolverPanel = Object.freeze({ optionsFor, notesFor, readsBdf, isPort, listOf, OPTION_NAMES, methodLabel, show });
}(typeof self !== 'undefined' ? self : this));
