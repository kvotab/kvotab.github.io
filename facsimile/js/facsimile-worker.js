/* ==========================================================================
   FACSIMILE.HTML: THE SOLVER WORKER

   Compiles a model text and integrates it off the page's thread, reporting
   progress as it goes. Messages in:

     { type: 'capabilities', id }
     { type: 'compile', id, text, clampNegative }
     { type: 'run',     id, text, clampNegative, solver: {...} }
     { type: 'verify',  id, text, clampNegative }
     { type: 'account', id, text, clampNegative, t, states, events, most }

   and out: { type: 'capabilities' | 'compiled' | 'progress' | 'result' | 'verified' | 'accounted' | 'error', id, ... }.

   The page terminates the worker to abort a run, so there is no cancel message.

   This file is the handler alone. facsimile-worker-entry.js is what the
   Worker actually starts: it brings in the engine and this, and wires the two
   to onmessage. The split is so that a page with no Worker at all can call
   this directly.
   ========================================================================== */
/* global FacsimileModel, FacsimileODE, FacsimileOdeJulia, FacsimileResults */
(function () {
  'use strict';

  function summary(model) {
    return {
      species: model.species,
      nspecies: model.nspecies,
      nreactions: model.reactions.length,
      nnz: model.nnz,
      density: model.density,
      equations: model.equations,
      outputs: model.outputs,
      observeNames: model.observeNames,
      rates: model.rates,
      rateNames: model.rateNames,
      algebraic: model.algebraic,
      algebraicNames: model.algebraicNames,
      nalgebraic: model.nalgebraic,
      outputTimes: model.outputTimes,
      outputTimeUnit: model.outputTimeUnit,
      events: model.events,
      warnings: model.warnings,
      settings: model.settings,
      tableNames: model.tableNames,
      reactions: model.reactions,
      pattern: { n: model.pattern.n, nnz: model.pattern.nnz, colPtr: model.pattern.colPtr, rowIdx: model.pattern.rowIdx },
      sources: model.sources,
      colours: FacsimileODE.colourColumns(model.pattern).length,
      constants: model.constantValues(),
      // Every constant's own comment, which is where its unit and description
      // come from. `constants` is name -> value and loses that.
      Pmeta: model.Pmeta,
    };
  }

  function errorMessage(e) {
    return { message: e && e.message ? e.message : String(e), line: e && e.line ? e.line : 0, code: e && e.code ? e.code : null, t: e && e.t !== undefined ? e.t : null };
  }

  /**
   * Which solvers this worker can actually run.
   *
   * Asked for as soon as the worker starts, and compared with the menu. A Worker
   * does not inherit the page's cache-busting, so a browser holding an older
   * copy of the entry module runs a worker that has never heard of solvers the
   * page is happily offering -- which fails at the worst moment, in the middle
   * of a run, with a message about a solver name. Asked up front it is a greyed
   * menu entry and a line saying to reload.
   */
  function facsimileSolvers() {
    // The NDF runs the plain BDFs with its BDF formulas switch, and QNDF runs
    // QBDF the same way, so neither is an entry of its own. Rosenbrock 2-3 and
    // Dormand-Prince 4-5 are the solver core's, beside the NDF.
    const out = ['ndf', 'ros23', 'dp45'];
    if (typeof FacsimileOdeJulia !== 'undefined') out.push(...Object.keys(FacsimileOdeJulia.METHODS));
    return out;
  }

  /** The length of a run in years: the model's own TEND, or the study's 500 where it has none. */
  function yearsOf(model) {
    const line = model.settings.find((x) => x.name === 'TEND');
    return line && Number(line.value) > 0 ? Number(line.value) : 500;
  }

  /**
   * Handles one request; `post(message, transfer)` delivers the replies. In a
   * Worker this is wired to onmessage; a page without Workers (file://) calls it
   * directly and gets the replies synchronously.
   */
  function handleFacsimileMessage(msg, post) {
    const id = msg.id;
    // Answered before anything else, because it is the one request that does not
    // carry a model: every other kind starts by compiling msg.text, and asking
    // that question of an undefined text answers with a compiler error instead.
    if (msg.type === 'capabilities') {
      post({ type: 'capabilities', id, solvers: facsimileSolvers() });
      return;
    }
    let model;
    try {
      model = FacsimileModel.compile(msg.text, { clampNegative: msg.clampNegative !== false, reactionRates: msg.type === 'account' });
    } catch (e) {
      post({ type: 'error', id, stage: 'compile', error: errorMessage(e) });
      return;
    }
    if (msg.type === 'compile') {
      post({ type: 'compiled', id, model: summary(model) });
      return;
    }
    if (msg.type === 'verify') {
      try {
        const y0 = model.initialState(0);
        const checks = [];
        checks.push({ label: 'initial state, t = 0', ...model.verifyJacobian(0, y0) });
        // A state with every species present, at a few times, to exercise the
        // whole pattern (a species that is zero contributes nothing to a test).
        // Folded, not spread into Math.max: a spread is an argument per species.
        const ymax = y0.reduce((a, v) => Math.max(a, v), -Infinity);
        for (const [label, t, scale] of [['all species at 1e-6 of the largest, t = 1 h', 3600, 1e-6], ['all species at 1e-12 of the largest, t = 1 year', 3.156e7, 1e-12], ['all species at 1e-9 of the largest, t = 100 years', 3.156e9, 1e-9]]) {
          const y1 = Float64Array.from(y0, (v, i) => (v > 0 ? v : ymax * scale * (1 + (i % 7))));
          checks.push({ label, ...model.verifyJacobian(t, y1) });
        }
        post({ type: 'verified', id, checks: checks.map((c) => ({ label: c.label, checked: c.checked, discrepancies: c.discrepancies.slice(0, 12), ndiscrepancies: c.discrepancies.length, outsidePattern: c.outsidePattern })), nnz: model.nnz, colours: FacsimileODE.colourColumns(model.pattern).length });
      } catch (e) {
        post({ type: 'error', id, stage: 'verify', error: errorMessage(e) });
      }
      return;
    }
    if (msg.type === 'account') {
      // What each reaction has turned over in a run already made: its points
      // come with the question, since the run may have been another worker's.
      try {
        const acc = FacsimileResults.account(model, msg.t, msg.states, FacsimileResults.constantsOf(model), msg.events, msg.most);
        post({ type: 'accounted', id, ...acc }, [acc.t.buffer, acc.points.buffer, acc.amounts.buffer, acc.off.buffer]);
      } catch (e) {
        post({ type: 'error', id, stage: 'account', error: errorMessage(e) });
      }
      return;
    }
    if (msg.type === 'run') {
      const s = msg.solver || {};
      const tend = yearsOf(model) * 365.25 * 86400;
      const method = s.method || 'ndf';
      // Every solver here is ordinary JavaScript and needs nothing fetched, so
      // the run starts at once.
      const solver = typeof FacsimileOdeJulia !== 'undefined' && FacsimileOdeJulia.is(method)
        ? FacsimileOdeJulia.solver(method) : method;
      let lastReport = 0;
      const started = Date.now();
      // The constants as the case sets them. An event may change some during
      // the run, and what is worked out of the run afterwards needs them as
      // they stood at each of its points: see facsimile-results.js.
      const start = FacsimileResults.constantsOf(model);
      const observed = (run) => FacsimileResults.observe(model, run.t, run.y, start, run.events);
      // A run's grid of the model's own output times, observed; null where it has none.
      const observedGrid = (run) => (run.grid && run.grid.t.length
        ? FacsimileResults.observe(model, run.grid.t, run.grid.y, start, run.events) : null);
      try {
        const res = FacsimileODE.runModel(model, {
          solver,
          tend,
          rtol: s.rtol, atol: s.atol, atolSpecies: s.atolSpecies,
          nonNegative: !!s.nonNegative,
          matrix: s.matrix || 'auto',
          jacobianMode: s.jacobianMode || 'analytic',
          norm: s.norm || 'max',
          normControl: !!s.normControl,
          // Every κ zero: the NDF as the plain BDFs, QNDF as QBDF.
          bdf: !!s.bdf,
          maxOrder: s.maxOrder || 5,
          minOrder: s.minOrder || 1,
          kappa: s.kappa,
          maxJacAge: s.maxJacAge,
          belowTolRun: s.belowTolRun,
          // Off unless the page says: see stagnationTol in facsimile-solver.js.
          stagnationTol: s.stagnationTol || 0,
          autoAtol: !!s.autoAtol,
          smoothEst: s.smoothEst !== false,
          hmax: s.hmaxSeconds > 0 ? s.hmaxSeconds : undefined,
          h0: s.h0Seconds > 0 ? s.h0Seconds : undefined,
          maxSteps: s.maxSteps || 2e6,
          // What the one-step methods' messages say a switch the model does not
          // declare should be, in this page's words.
          hints: { switches: 'declare the switch as an event in <EVENTS>, so that the run is restarted there' },
          onProgress: (t, nsteps, npoints) => {
            const now = Date.now();
            if (now - lastReport < 120) return;
            lastReport = now;
            // Plain elapsed time over the time asked for. A log clock was tried
            // and is worse than useless here: a run that has reached thirteen
            // years of five hundred shows as nine tenths done, which is the
            // opposite of what the reader needs to know.
            post({
              type: 'progress', id, t, tend, nsteps, npoints,
              frac: Math.min(1, Math.max(0, t / tend)), seconds: (now - started) / 1000,
            });
          },
          maxPoints: s.maxPoints,
          // The rows at the model's <TIMES> are read off the curve the solver
          // itself draws through its steps. Slopes worked out from the
          // equations are noise for a radical made and used up at great and
          // nearly equal rates, and a cubic drawn with them put such a one
          // many powers of ten out between two steps that were right.
          ownRows: true,
        });
        // Observables at every stored point, computed here so the page only draws.
        const main = observed(res);
        const grid = observedGrid(res);
        const payload = {
          type: 'result', id,
          ...main, nspecies: model.nspecies, observeNames: model.observeNames, species: model.species,
          grid, gridWanted: res.grid ? res.grid.wanted : 0,
          events: res.events, stats: res.stats, constants: model.constantValues(),
          seconds: (Date.now() - started) / 1000,
        };
        const transfer = [main.t.buffer, main.states.buffer, main.observed.buffer];
        if (grid) transfer.push(grid.t.buffer, grid.states.buffer, grid.observed.buffer);
        post(payload, transfer);
      } catch (e) {
        const out = { type: 'error', id, stage: 'run', error: errorMessage(e), trace: e.trace || null };
        if (e.partial && e.partial.t && e.partial.t.length > 1) {
          // Hand the page what was integrated before the failure.
          const grid = observedGrid(e.partial);
          out.partial = {
            ...observed(e.partial),
            nspecies: model.nspecies, observeNames: model.observeNames, species: model.species,
            grid, events: e.partial.events, constants: model.constantValues(),
          };
        }
        post(out);
      }
    }
  }

  /*
    Reached two ways, and it does not care which: the Worker entry point
    (facsimile-worker-entry.js) imports this and wires it to onmessage, and a
    page with no Worker calls it directly. Hence a global rather than an export.
  */
  globalThis.handleFacsimileMessage = handleFacsimileMessage;
}());
