/* ==========================================================================
   RTM.HTML, THE PAGE: WHAT THE (i) PANELS SAY

   The text of each (i) beside a setting, a section heading and a tab's toolbar,
   written from the page's state as it is when the panel is opened.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // rtm-ui-core.js
    $, listOf, someOf, state, SOLVER_DEFAULTS, worksInline, timeUnit, fmtTime,
    // rtm-ui-solver.js
    methodLabel,
    // rtm-ui-pq.js
    pq, pqDatabase,
    // rtm-ui-text.js
    EXAMPLES, DROP_MAX_FILES, DROP_MAX_BYTES,
    // rtm-ui-batch.js
    batchFact, mixReferenceTable, SF_DB_NAME, sfChoices,
  } = ui;

  /* ---------------------------------------------------------------------
     The (i) beside each setting, section heading and tab toolbar

     What each setting's hover text used to say, and more: what it is, what
     its choices do, the default and the limits as this file and the solvers
     have them, and which methods read it. kvot-info.js draws the (i) into the
     slots of rtm.html and opens the panel. A topic that is a function is
     called each time its panel opens, or is refreshed, so it can mark the
     current choice and read the model as compiled; infoRefresh() is called
     wherever those change. Inline markup is `code` and **bold**, nothing else.
     --------------------------------------------------------------------- */
  const more = (label, id) => ({ label, id });
  const mb = (bytes) => `${(bytes / 1048576).toFixed(bytes < 10 * 1048576 ? 1 : 0)} MB`;

  /**
   * Which of the methods on the menu read the setting `key`: from the same
   * lists updateSolverOptions hides the rows by, so the two cannot disagree.
   */
  function readers(key) {
    const menu = Array.from($('rtmMethod').options);
    const ids = menu.map((o) => o.value);
    const reads = (id) => FacsimileSolverPanel.optionsFor(id).includes(key);
    // The menu's own names, without where each came from.
    const name = (id) => menu.find((o) => o.value === id).textContent.replace(/\s*\(.*$/, '').trim();
    const yes = ids.filter(reads).map(name);
    const no = ids.filter((id) => !reads(id)).map(name);
    if (!no.length) return 'every method';
    if (!yes.length) return 'none of the methods';
    return no.length <= 2 && yes.length > no.length ? `every method but ${listOf(no)}` : listOf(yes);
  }

  /** How long a run would go: the panel's time, or the TEND of the text. */
  function runTend() {
    const typed = String(state.solver.tend ?? '').trim();
    if (typed && Number(typed) > 0) return Number(typed);
    return state.compiled ? state.compiled.settings.TEND : null;
  }

  // A chart saved as a page, the same on every chart's (i).
  const SAVE_HTML = '**HTML**: the chart as a page of its own, as live as it is here — zoom, pan, hover — with the note above it and the model text under it, plotly.js in the file, so that it opens in any browser without the internet.';
  /** What can be done to a run's chart by hand, in the (i) of its tab; `names`, where there are curves to take out. */
  const byHand = (names = true) => ({ heading: 'The chart', text: [
    `Drag over a part of the chart, and it shows that part alone. **Whole chart**, on it meanwhile, gives the whole of it back, and so does a double click on it.${names
      ? ' A click on a name under it takes that curve out, and another brings it back; a double click on the name leaves that curve alone.' : ''}`,
    'What you have done to the chart stays as it is drawn again — after another run, with a number on its slider, once another tab has been looked at — until an axis comes to show something else or another model is opened.',
  ] });
  /** A tab's Export menu in its (i): what each of its formats saves; after, where the menu waits for a chart. */
  const exportSection = (list, after) => ({
    heading: 'Export',
    text: after ? 'The menu at the right end of the bar over the chart, once there is a chart: a format each.'
      : 'The menu at the right end of the bar: a format each.',
    list,
  });

  const TOPICS = {
    'sec:model': () => {
      const m = state.compiled;
      const warned = m ? m.warnings.length : 0;
      return {
        kicker: 'Section', title: 'Model',
        lead: 'What the model is, in its own words, and what the page solves, read from the text on the Model tab. Nothing here is set in the panel: change the text, and this follows.',
        facts: [
          ['Compiles', '0.4 s after the last keystroke, or on Apply'],
          ['Warnings', m ? (warned ? `${warned}, listed under the text on the Model tab` : 'none')
            : (state.compileError ? 'the text does not compile; the status line says why' : 'not compiled yet')],
        ],
        sections: [{
          heading: 'Examples and your models…',
          text: 'Opens a window with the examples, each with a picture of what it draws, and the models you keep in this browser. A press on an example opens it, runs it and goes to the tab it is read on; one of your own is opened as a file is.',
        }, {
          heading: 'Its own words',
          list: [
            'The comment the text begins with, before anything else in it: its lines run together into paragraphs, a line of only `#` between them, and a line indented further than the rest — a table of reactions, a formula — keeps its line. A rule of `=` or `-` alone is left out. Nothing is shown where the text begins with no comment.',
            'Its first line with words, written `##` — as MATLAB’s `%%` starts a cell — is its title, in bold: `## Zinc on ferrihydrite`.',
            'A long one, more than 300 characters, is folded after its first paragraph — after the first sentences of a first paragraph that is long itself — and **More** opens the rest, **Less** folds it again.',
          ],
        }, {
          heading: 'What is solved, a sentence at a time',
          list: [
            'A batch, one well-mixed water, or a column: how many cells, over what length and how laid out (`CELLS`, `LENGTH`, `GRID` with its `GRID_RATIO` or `GRID_POWER`, a first cell pinned by `SURFACE_LAYER`); and for how long it runs, `TEND` in the model’s time unit.',
            'How many species, and how many reactions with a rate law: `<SPECIES>` and `<REACTIONS>`.',
            'With a rock matrix: how many layers behind each cell, `matched` or `reference`, to `MATRIX_DEPTH`; the first layer, why it is that thick and how fast the rest grow; the `MATRIX_POROSITY`, the wall area per m³ of flowing water, and the species that have a `De=` and so enter the rock.',
            'What moves: diffusion (Nernst-Planck diffusion under `DIFFUSION = nernst-planck`, down the activities under `DIFFUSION_GRADIENT = activity`), advection at the `VELOCITY` with the travel time it makes (limited advection under `ADVECTION_SCHEME = limited`) and the Peclet number; or nothing.',
            'The two ends, `LEFT` and `RIGHT`, with `cauchy` and `outflow` read as the `robin` and `free` they mean, and how many cells stand for the column past a `semi-infinite` end.',
            'The relations of `<EQUILIBRIUM>` and the totals they conserve; whether `EQUILIBRATE` puts the starting water on them, and holds them exactly at every step; whether they hold between activities, by which `ACTIVITY` and at what temperature, or between concentrations; exchangers, surfaces, the electron, a gas phase and solid solutions.',
            'The temperature, where it goes with the cell or the time, and the log K that follow it.',
            'Parameters and tables by name; the tables a rate law reads at the clock, and how many corners of theirs the run is started again at; a species held in some cells only.',
            '`A mass matrix is in force`: a species has an `R=`, or a rock matrix gives it a capacity.',
            'How many equations — the species times the cells, the rock layers counted — and the non-zeros of their Jacobian.',
          ],
        }],
        more: more('<SETTINGS>', 'help-settings'),
      };
    },

    'sec:tune': () => {
      const ms = state.runMs;
      return {
        kicker: 'Section', title: 'Try a number',
        lead: 'What if this number were another? Take one of the model’s numbers, move it on the slider, and the charts show what becomes of the run, with the run as it was dashed beside it.',
        facts: [
          ['A run of this model', typeof ms !== 'number' ? 'not timed yet: it has not been run' : ms < 950 ? `${Math.max(1, Math.round(ms))} ms, drawing and all` : `${(ms / 1000).toFixed(1)} s, drawing and all`],
          ['The charts follow', typeof ms === 'number' && ms < ui.TUNE_QUICK ? 'the slider as it moves' : 'when the slider is let go'],
        ],
        sections: [{
          heading: 'Which numbers',
          list: [
            'A **parameter**; a **reaction’s constant**, such as `k` or `kf`; a **relation’s log K**; how much of a **species** there is at the start, or in the water flowing in; and the **settings** that are numbers, how long the run is and the temperature among them.',
            'Each as the text gives it, written as a number. A constant written as arithmetic, `kb = kf/4`, is not in the list: it follows the numbers it is made of.',
            '**Another number** takes a second one, so that two can be weighed against each other. A number taken away again with × stays as it was left.',
          ],
        }, {
          heading: 'The slider and the box',
          list: [
            'The slider goes from a tenth of the number to ten times it, by equal factors: a rate or a concentration is seldom known better than to so many times. How many cells there are goes from a quarter to four times, a log K three each way, a temperature from 0 to 100 °C.',
            'The box takes any number, with a decimal point or a decimal comma. One beyond the slider’s ends gives a slider about that number.',
          ],
        }, {
          heading: 'What is changed',
          list: [
            'Nothing, while the slider is held: the runs that follow it are made on trial. A model whose run takes longer than ' + `${(ui.TUNE_QUICK / 1000).toFixed(1)} s` + ' is run when the slider is let go.',
            'Let go, or typed, the number is in the model text, on its own line, as if it had been typed there. **Put it back** writes it as it was written, and so does undoing it in the text.',
            'The run as it was goes from the charts when every number is back. **beside it**, under Run, chooses what is drawn beside the run, or nothing.',
          ],
        }],
        more: more('Try a number', 'help-tune'),
      };
    },

    'sec:solver': () => ({
      kicker: 'Section', title: 'Solver',
      lead: 'How the equations are integrated: which method, for how long and how accurately. The same settings, by the same names and in the same order, as on the canister radiolysis page, which runs the same solvers.',
      facts: [
        ['Method', methodLabel()],
        ['Runs on', worksInline() ? 'this page, which it holds until the run ends' : 'a background worker'],
        ['Kept', 'in this browser, between visits'],
      ],
      sections: [
        { text: 'Only the settings the chosen method reads are shown. The note at the foot of Advanced settings names the ones it passes over, and says where a method reads one differently from the NDF.' },
        { text: 'The defaults are this page’s own, set for its reaction networks: among them a tighter relative tolerance than the canister radiolysis page’s, and a stalled Newton correction taken (the stall tolerance).' },
        { text: 'A change applies to the next run. A run already going keeps what it was given, and so does the HDF5 file written from it.' },
      ],
      more: more('Choosing a solver', 'help-solver'),
    }),

    'set:method': () => {
      const cur = $('rtmMethod').value;
      return {
        kicker: 'Solver', title: 'Method',
        lead: 'Which integrator solves the model: the same methods Kompartment and the canister radiolysis page offer. NDF is the page’s own and the right first choice; Auto chooses for itself as the run goes. The Julia ports are ported from DifferentialEquations.jl and run here in the page, on the same analytic Jacobian; nothing is downloaded.',
        sections: [{
          choices: [
            ['NDF', 'The numerical differentiation formulas of Shampine and Reichelt, as in MATLAB’s ode15s: variable order 1 to 5, on the sparse Jacobian. With **BDF formulas** under Advanced settings it runs as the plain BDF.', cur === 'ndf'],
            ['Auto', 'An explicit start (Tsit5, or Vern7 below a relative tolerance of 1e-5) at a tenth of the tolerances, watched every step for stiffness as DifferentialEquations.jl’s default watches it; once it is found, the NDF takes the rest of the run. A model that never turns stiff stays explicit, and costs less than on the NDF; one that does costs about what the NDF does.', cur === 'auto'],
            ['Rosenbrock 2-3', 'Kompartment’s Rosenbrock (2,3): one Jacobian and one factorisation a step, no Newton iteration, second order, and steady through a discontinuity. Several times the NDF’s steps on the examples here.', cur === 'ros23'],
            ['Dormand–Prince 4-5', 'Kompartment’s explicit (4,5) pair: no Jacobian, no matrix. Cheap on a smooth model that is not stiff; on a stiff one it says so and stops.', cur === 'dp45'],
            ['DefaultODEAlgorithm', 'DifferentialEquations.jl’s default as it is: Tsit5 or Vern7 until the run turns stiff, then Rosenbrock23 up to 50 equations (Rodas5P below a relative tolerance of 1e-6), FBDF up to 500 and FBDF by GMRES above, and back again. For comparing with Julia: on a large column it is many times Auto’s time.', cur === 'julia_auto'],
            ['FBDF', 'Fixed-leading-coefficient BDF, variable order. It reuses one factorisation over many steps, which on a system of hundreds of equations is most of the cost: the one to try on a large column, and first when NDF will not get through.', cur === 'julia_fbdf'],
            ['FBDF by GMRES', 'FBDF with its Newton iterations solved by GMRES instead of a factorised matrix: products J·v by differencing the model, nothing formed. What DifferentialEquations.jl’s default takes above 500 equations; where the Jacobian is known, as here, the factorising FBDF is usually the faster.', cur === 'julia_fbdf_krylov'],
            ['QNDF', 'The same formulas as NDF, with the same κ, written by other people: the most direct check of the built-in solver. With **BDF formulas** it is QBDF.', cur === 'julia_qndf'],
            ['KenCarp4', 'A fourth-order diagonally implicit Runge–Kutta method (ESDIRK), L-stable. A middle course, cheap at moderate tolerances.', cur === 'julia_kencarp4'],
            ['RadauIIA5', 'Fully implicit, fifth order, L-stable: the most accurate per step and the least troubled by stiffness, the one to believe when two others disagree. It factorises its complex half densely, which is slow past a few thousand equations.', cur === 'julia_radau5'],
            ['Rodas5P', 'A Rosenbrock method, fifth order, with no Newton iteration at all, so nothing to fail to converge. The one to try when a run will not get past something.', cur === 'julia_rodas5p'],
            ['Rosenbrock23', 'The method of Rosenbrock 2-3, as DifferentialEquations.jl runs it: its step control, error norm and starting step.', cur === 'julia_rosenbrock23'],
            ['TRBDF2', 'Second order, L-stable, fast at loose tolerances on smooth problems. On sharp transients at a tight tolerance it can be far out and still report success.', cur === 'julia_trbdf2'],
            ['Tsit5', 'Tsitouras’s explicit pair of order 5(4), SciML’s first choice for a non-stiff problem and where Auto starts. No Jacobian; on a stiff model its step is held to the edge of its stability, and it grinds.', cur === 'julia_tsit5'],
            ['Vern7', 'Verner’s explicit pair of order 7(6), for tight tolerances on a non-stiff problem: fewer steps than Tsit5 below a relative tolerance of about 1e-6.', cur === 'julia_vern7'],
          ],
        }, {
          heading: 'Keep in mind',
          text: 'The Julia ports keep a species non-negative by projecting each step back and nothing more, and do not read the stall tolerance. An explicit method -- Dormand–Prince, Tsit5, Vern7 -- on a stiff model is a run of many steps that ends in a message; Auto finds that out for itself. The canister radiolysis page’s Help describes them at more length.',
        }],
        more: more('Choosing a solver', 'help-solver'),
      };
    },

    'set:tend': () => {
      const u = timeUnit();
      const m = state.compiled;
      const tend = m ? m.settings.TEND : null;
      const said = tend == null ? null
        : `${tend} ${u.symbol}${fmtTime(tend).endsWith(` ${u.symbol}`) ? '' : ` (${fmtTime(tend)})`}`;
      return {
        kicker: 'Solver', title: 'Simulated time',
        lead: u.clock ? `How long to run, on the model’s clock, which counts ${u.clock}: a number of ${u.plural}. Blank runs to the TEND the model text gives.`
          : `How long to run, in the model’s own time unit, ${u.plural}, or with a unit of its own after the number — \`1890 days\`, \`5 a\` — put into the model’s. Blank runs to the TEND the model text gives.`,
        facts: [['TEND', said], ['Unless the text gives one', `1 ${u.symbol}`], ['Allowed', 'a number above 0, or blank']],
        sections: [
          { text: 'A plain number: the box takes no unit, because the model has one. `TIME_UNIT` in the text converts nothing; it says which unit every rate constant, diffusivity and velocity is already written in, so 10 here is ten of those.' },
          { text: 'The Times box on Against distance does take a unit, `500 a` or `30 d`, and converts it into the model’s.' },
        ],
        more: more('The time unit', 'help-time-unit'),
      };
    },

    'set:rtol': () => ({
      kicker: 'Solver', title: 'Relative tolerance',
      lead: 'The error a step may make, as a fraction of each quantity’s own size: 1e-6 is about six significant digits. Tighter is slower and more accurate.',
      facts: [['Default', SOLVER_DEFAULTS.rtol], ['Allowed', 'above 0 and below 1'], ['Read by', readers('rtol')]],
      sections: [
        { text: 'It holds for every species in every cell alike. Near zero, where a fraction of the value is no error at all, the absolute tolerance takes over.' },
        { heading: 'Keep in mind', text: 'The way to tell whether an answer has converged is to run it again at a tenth of this: what moves was not settled. The stall tolerance is a share of this one.' },
      ],
    }),

    'set:atol': () => ({
      kicker: 'Solver', title: 'Absolute tolerance',
      lead: 'The error allowed on a quantity near zero, in the units the model’s concentrations are written in. Below it a species is not controlled, so set it below the smallest amount that matters.',
      facts: [['Default', SOLVER_DEFAULTS.atol], ['Allowed', '0 or more'], ['Read by', readers('atol')]],
      sections: [
        { text: 'Each species in each cell may be out by about the larger of this and rtol times its value. One number serves every species: the canister radiolysis page’s tolerances per species are not here.' },
        { heading: 'Keep in mind', text: 'A species that matters at 1e-12 is carried along, but not resolved, under an atol of 1e-10: its error is never looked at. **Absolute tolerance follows the solution** raises this as the run goes.' },
      ],
    }),

    'set:bdf': () => ({
      kicker: 'Solver', title: 'BDF formulas',
      lead: 'Runs the plain backward differentiation formulas: the NDF with every κ set to zero. On QNDF it gives QBDF.',
      facts: [['Default', SOLVER_DEFAULTS.bdf ? 'on' : 'off'], ['κ, orders 1 to 5', '−0.185, −1/9, −0.0823, −0.0415, 0'], ['Read by', readers('bdf')]],
      sections: [
        { text: 'κ adds a multiple of the predictor’s miss to each formula, which buys a smaller error constant for a slight loss of stability; at order 5 it is zero already. The BDFs therefore usually take a few more steps for the same answer. Switch it on to see what those terms are worth on a model, or to match a result someone else worked out with BDF.' },
        { heading: 'Keep in mind', text: 'This κ is a coefficient of the formulas. The Newton tolerance, which DifferentialEquations.jl also calls κ, is another thing.' },
      ],
      more: more('Choosing a solver', 'help-solver'),
    }),

    'set:norm': () => {
      const cur = $('rtmNorm').value;
      const n = state.compiled ? state.compiled.states : 0;
      return {
        kicker: 'Solver', title: 'Error norm',
        lead: 'How the errors of all the components are combined into the one number a step is accepted or refused on.',
        facts: [['Default', SOLVER_DEFAULTS.norm], ['Read by', readers('norm')]],
        sections: [{
          choices: [
            ['max', 'The worst-resolved species in the worst cell decides. The stricter of the two.', cur === 'max'],
            ['rms', n > 1
              ? `The root mean square over every species in every cell, as in CVODE. Here that is ${n} numbers, so one component badly out counts 1/${Math.round(Math.sqrt(n))} as much as it would under max.`
              : 'The root mean square over every species in every cell, as in CVODE. On a long column one component badly out counts for little.', cur === 'rms'],
          ],
        }],
      };
    },

    'set:maxOrder': () => ({
      kicker: 'Solver', title: 'Maximum order',
      lead: 'The highest order the variable-order formulas may reach. Lower is steadier through a discontinuity and slower on a smooth stretch.',
      facts: [['Default', String(SOLVER_DEFAULTS.maxOrder)], ['Allowed', '1 to 5'], ['Read by', readers('maxOrder')]],
      sections: [{ text: 'Orders 1 and 2 are A-stable. From 3 to 5 the formulas are stable only in a wedge about the negative real axis, narrower as the order rises, so a model whose Jacobian has stiff eigenvalues far off that axis, a fast oscillation that is damped, is safer with a maximum of 2.' }],
    }),

    'set:minOrder': () => ({
      kicker: 'Solver', title: 'Minimum order',
      lead: 'The lowest order the variable-order Julia ports may drop to. Pinned to the maximum, it holds the order fixed.',
      facts: [['Default', String(SOLVER_DEFAULTS.minOrder)], ['Allowed', '1 to 5; above the maximum it is the maximum'], ['Read by', readers('minOrder')]],
      sections: [{ text: 'A fixed order is for comparing with a code that uses one, or for seeing what the changes of order are doing. The NDF has no floor to set: it starts at order 1 and chooses its own.' }],
    }),

    'set:hmax': () => {
      const u = timeUnit();
      const tend = runTend();
      return {
        kicker: 'Solver', title: 'Maximum step',
        lead: `The longest step the solver may take, in ${u.plural}. Set it where the model changes faster than its solution shows, and the solver steps over the change.`,
        facts: [
          ['Default', SOLVER_DEFAULTS.hmax],
          ['0, where the model gives MAX_STEP', 'that, in its time unit'],
          ['0, for NDF and the two one-step methods', tend ? `a tenth of the run, ${fmtTime(tend / 10)}` : 'a tenth of the run'],
          ['0, for the Julia ports', 'no limit but the run itself'],
          ['0, for Auto', 'no limit while it is explicit, a tenth of what is left on the NDF'],
          ['Allowed', '0 or more'],
          ['Read by', readers('hmax')],
        ],
        sections: [{ text: `A limit costs steps wherever the solution is smooth, and every step counts against the step budget: a maximum of a millionth of the run needs a million steps, where the default budget is ${Number(SOLVER_DEFAULTS.maxSteps).toLocaleString('en')}.` }],
      };
    },

    'set:h0': () => {
      const u = timeUnit();
      return {
        kicker: 'Solver', title: 'First step',
        lead: `The first step to try, in ${u.plural}. 0 lets the solver choose it from the derivative at the start, which is almost always better than a guess.`,
        facts: [['Default', SOLVER_DEFAULTS.h0], ['Allowed', '0 or more'], ['Read by', readers('h0')]],
        sections: [
          { text: 'For a start the derivative there does not describe: a rate that is zero at the first instant and jumps a moment later, or a front about to reach a boundary. A first step that is too long is rejected and cut like any other, so a poor guess costs steps rather than accuracy.' },
          { heading: 'Keep in mind', text: 'Auto hands it to its explicit start; once the run has turned stiff, the NDF chooses its own.' },
        ],
      };
    },

    'set:normControl': () => ({
      kicker: 'Solver', title: 'Norm control',
      lead: 'Judges the error of a step against the size of the whole solution rather than each species in each cell against its own: the 2-norm of the error over the larger of the 2-norms of the state before and after the step. MATLAB calls it NormControl.',
      facts: [['Default', SOLVER_DEFAULTS.normControl ? 'on' : 'off'], ['Read by', readers('normControl')]],
      sections: [
        { text: 'With it on, the error norm above does not arise. Far looser on a model whose species differ by orders of magnitude, which a reaction network usually does: every trace species is judged against the largest one, and goes uncontrolled. It is off, and is there to match a result worked out that way.' },
      ],
    }),

    'set:matrix': () => {
      const cur = $('rtmMatrix').value;
      const n = state.compiled ? state.compiled.states : 0;
      return {
        kicker: 'Solver', title: 'Iteration matrix',
        lead: 'How I − hJ, the matrix every implicit step solves with, is factorised. It decides the speed, not the answer.',
        facts: [
          ['Default', SOLVER_DEFAULTS.matrix],
          ['Dense LU', 'refused past 256 MB, about 5,800 equations'],
          ['This model', n ? `${n} equations; dense, ${mb(8 * n * n)}` : null],
          ['Read by', readers('matrix')],
        ],
        sections: [{
          choices: [
            ['auto', 'One trial factorisation decides: the LU that keeps its pivots where it costs no more, the dense LU where the sparse factor fills more than 35 % of the matrix, and the searching sparse LU otherwise. Right almost always. The Julia ports make their own choice.', cur === 'auto'],
            ['sparse LU, pivots kept', 'Keeps its pivots from one factorisation to the next and re-checks them, which saves the search on a matrix whose pattern never changes; one it cannot do goes to the LU auto would otherwise use. The Julia ports have no such LU and use their sparse one.', cur === 'refactor'],
            ['sparse LU', 'Chooses its pivots afresh at every factorisation (Gilbert–Peierls).', cur === 'sparse'],
            ['dense LU', 'Every entry, zero or not: n² numbers. Quick for a small batch, slow for a long column.', cur === 'dense'],
          ],
        }],
        more: more('The Jacobian', 'help-jacobian'),
      };
    },

    'set:jacobian': () => {
      const cur = $('rtmJacobian').value;
      return {
        kicker: 'Solver', title: 'Jacobian',
        lead: 'Where df/dy comes from.',
        facts: [['Default', 'analytic, sparse'], ['Read by', readers('jacobian')]],
        sections: [{
          choices: [
            ['analytic, sparse', 'Worked out when the model compiles: the rate laws differentiated symbolically, and the transport, which is linear, entered exactly. Nothing is differenced, so there is no step size to choose.', cur === 'analytic'],
            ['finite differences', 'Differenced from the equations. The NDF differences through the analytic pattern, a group of columns per evaluation; the Julia ports are then given no pattern, and difference one column per evaluation into a dense matrix. Slower and less exact either way.', cur === 'numeric'],
          ],
        }, { text: 'Differencing is the check to run when the analytic Jacobian is in doubt. **Check Jacobian**, under Run, compares the two without a run.' }],
        more: more('The Jacobian', 'help-jacobian'),
      };
    },

    'set:kappa': () => ({
      kicker: 'Solver', title: 'Newton tolerance',
      lead: 'How closely each stage’s Newton iteration must converge, as a share of one unit of the tolerance. DifferentialEquations.jl calls it κ.',
      facts: [['Default', SOLVER_DEFAULTS.kappa], ['Allowed', 'above 0 and below 1'], ['Read by', readers('kappa')]],
      sections: [
        { text: 'Loose leaves a stage half-solved, and the error estimate is read off those stages, so the step-size controller acts on a corrupted number. 1e-3 was measured, not chosen: at DifferentialEquations.jl’s own 1e-2, TRBDF2 and KenCarp4 went wrong on standard stiff test problems, and at 1e-3 they were right and several times cheaper.' },
        { heading: 'Keep in mind', text: 'Not the κ of **BDF formulas**, which is a coefficient of the NDF’s formulas. The NDF has a Newton test of its own and does not read this; nor does Rodas5P, which has no Newton iteration.' },
      ],
    }),

    'set:maxJacAge': () => ({
      kicker: 'Solver', title: 'Jacobian reuse',
      lead: 'How many steps a Jacobian may be reused before it is formed again; 1 forms it at every step.',
      facts: [['Default', SOLVER_DEFAULTS.maxJacAge], ['Allowed', '1 or more'], ['Read by', readers('maxJacAge')]],
      sections: [
        { text: 'Reusing it is most of what makes a stiff solver cheap on a large model, and a Newton iteration that slows down asks for a fresh one anyway. This is a plain age limit on top, as CVODE has, because a Newton that converges at its first iteration never questions its Jacobian: TRBDF2 once kept a Jacobian hundreds of steps old and walked off to 1e9 in quantities that belong between 0 and 1.' },
        { text: 'Rodas5P forms the Jacobian at every step by definition, and the NDF decides for itself, so neither reads this.' },
      ],
    }),

    'set:belowTolRun': () => ({
      kicker: 'Solver', title: 'Steps at the floor',
      lead: 'How many failing steps may be accepted in a row at the smallest step the clock can represent, where no shorter step exists. 0 stops the run there and hands back what it has.',
      facts: [['Default', SOLVER_DEFAULTS.belowTolRun], ['Allowed', 'a whole number, 0 or more'], ['Read by', readers('belowTolRun')]],
      sections: [
        { text: 'At the floor a failing step can only be accepted as it stands or the run given up. The NDF counts both kinds of failure here, an error test and a Newton iteration that will not converge; the Julia ports count the error test.' },
        { heading: 'Keep in mind', text: '0 is what the published methods do: accepting a step known to be inaccurate should be asked for.' },
      ],
    }),

    'set:maxSteps': () => ({
      kicker: 'Solver', title: 'Step budget',
      lead: 'How many steps the solver may take before it gives up and says so, handing back what it had.',
      facts: [['Default', Number(SOLVER_DEFAULTS.maxSteps).toLocaleString('en')], ['Allowed', '100 or more'], ['Read by', readers('maxSteps')]],
      sections: [{ text: 'A run that reaches it has usually met something the model did not mean, rather than needing a larger budget. What it did integrate is drawn, which is usually where the trouble can be seen.' }],
    }),

    'set:stagnationTol': () => ({
      kicker: 'Solver', title: 'Stall tolerance',
      lead: 'How large a Newton correction may be, as a share of one tolerance, and still be taken once it has stopped shrinking and the Jacobian is fresh. 0 never takes one.',
      facts: [['Default', SOLVER_DEFAULTS.stagnationTol], ['Allowed', '0 to 1'], ['Read by', readers('stagnationTol')]],
      sections: [
        { text: 'Reaction networks with rate constants to 1e16 against concentrations of 1e-9 cancel over sixteen digits, and their residual cannot be worked out to better than about a part in 1e7. The correction stops shrinking there, which an ordinary convergence test reads as divergence: the step is cut, which does nothing, and a run can take millions of steps to cover a few seconds. At 0.5 such a model runs in a few thousand.' },
        { heading: 'Keep in mind', text: 'On a model that does not need it, it costs accuracy: a correction is taken that more iterations would have improved. The canister radiolysis page leaves it at 0.' },
      ],
      more: more('Choosing a solver', 'help-solver'),
    }),

    'set:maxPoints': () => {
      const m = state.compiled;
      const pts = Math.max(1000, Number(state.solver.maxPoints) || Number(SOLVER_DEFAULTS.maxPoints));
      return {
        kicker: 'Solver', title: 'Points kept',
        lead: 'How many points of the solution are kept for the charts and the files. Past this the stored points are thinned as the run goes, so a long run still fits; the solution itself is not affected.',
        facts: [
          ['Default', SOLVER_DEFAULTS.maxPoints],
          ['Least', '1000'],
          ['This model', m ? `${m.speciesStates || m.states} numbers a point, ${mb(8 * (m.speciesStates || m.states) * pts)} at ${pts}` : null],
        ],
        sections: [
          { text: 'When the store is full, every other point is dropped and from then on every second step is kept, and so on. A long run ends with between half and all of this many, dense where the solver crept and sparse where it flew.' },
          { heading: 'Keep in mind', text: 'A time asked for on Against distance is drawn at the nearest stored point, not interpolated. More points bring those closer, at the cost of memory.' },
        ],
        more: more('Reading the charts', 'help-charts'),
      };
    },

    'set:autoAtol': () => ({
      kicker: 'Solver', title: 'Absolute tolerance follows the solution',
      lead: 'Lets each component’s absolute tolerance rise to rtol times the largest it has been, so that it is judged against its own history rather than a floor fixed before the run.',
      facts: [['Default', SOLVER_DEFAULTS.autoAtol ? 'on' : 'off'], ['Read by', readers('autoAtol')]],
      sections: [
        { text: 'Much cheaper on a decay chain, or anything else that spans many decades. Each species in each cell has its own, and it only ever rises: a quantity that peaked and decayed is no longer controlled in its tail.' },
        { text: 'The Newton iteration keeps the absolute tolerance it started with: how well a step’s equations were solved is not judged against history.' },
      ],
    }),

    'set:smoothEst': () => ({
      kicker: 'Solver', title: 'Smooth the error estimate',
      lead: 'Filters the error estimate through I − hJ, as Shampine proposed, so that a stiff component cannot inflate it and force a needlessly small step.',
      facts: [['Default', SOLVER_DEFAULTS.smoothEst ? 'on' : 'off'], ['Read by', readers('smoothEst')]],
      sections: [{ text: 'The multistep methods, NDF, FBDF and QNDF, estimate their error from the backward differences instead.' }],
    }),

    'set:nonNegative': () => ({
      kicker: 'Solver', title: 'Keep every species non-negative',
      lead: 'Holds every species in every cell at or above zero.',
      facts: [['Default', SOLVER_DEFAULTS.nonNegative ? 'on' : 'off'], ['Read by', readers('nonNegative')]],
      sections: [
        { list: [
          'The NDF and Rosenbrock 2-3 damp the derivative, so that a species at zero cannot be pushed further down; count a violation in the error test; and project an accepted step back to zero.',
          'Dormand–Prince does the last two: an explicit method’s stages would straddle the kink a damped derivative makes.',
          'The Julia ports do the last of the three only, and Auto does that while it is explicit and all three on the NDF.',
        ] },
        { heading: 'Keep in mind', text: 'Switch it off to see whether the model itself drives a species below zero. A negative value then points at the model, a reaction that consumes a species its rate law does not read for one, rather than at the solver.' },
      ],
    }),

    'run:beside': () => ({
      kicker: 'Runs', title: 'Keep this run',
      lead: 'A run kept to draw beside the next: change the model or its settings, run again, and the two are on the same charts.',
      sections: [
        { heading: 'Keeping', list: [
          '**Keep this run**: the run on show, kept with the text it was made with, its species, cells and time unit its own. Four are kept at most, the oldest let go.',
          '**beside it**: which kept run is drawn beside the one on show, or nothing. A kept run outlives its model: another example, or a file opened since, is drawn beside it as well.',
        ] },
        { heading: 'Drawn beside', list: [
          '**Against time**: each line ticked, of the kept run at the same cell and layer, dashed in the same colour, its times in this run\'s unit.',
          '**Against distance**: each profile, of the kept run at its stored time nearest, dashed in the same colour along its own cells.',
          '**Gradient**: the kept run\'s map under this run\'s, on one colour scale.',
          '**Composition**: its waters beside these on the Piper, Durov, Schoeller, Stiff, Wilcox and USSL diagrams and the principal components; not where an element is, whose bands stack.',
          'Only what the kept run has: the chart\'s note says where it has not the species or quantity, the cell or the rock.',
        ] },
      ],
      more: more('Two runs side by side', 'help-beside'),
    }),

    'pane:time': () => {
      const m = state.compiled;
      const still = m && m.transport ? m.species.filter((_, i) => !m.mobile[i]) : [];
      return {
        kicker: 'Tab', title: 'Against time',
        lead: 'What is ticked in the list, at one cell, at every stored point of the run: species, and what the run comes to besides them — pH, totals, saturation indices and the rest.',
        sections: [
          { heading: 'The toolbar', list: [
            '**Cell**: which cell of the column, with its centre in metres from the left-hand face; or, after the cells, the **flux through the left end** or **the right end**: what crosses it per m² of the water’s cross-section, positive to the right, which at an outlet is the release. A batch is one cell and has no picker.',
            '**Cells**: what is ticked at several cells at once, breakthrough curves down the column — a list of cell numbers such as `4, 9, 14, end`, `end` the last; six at most. Each keeps its colour, in steps of lightness down the column, faintest at the cell nearest the inlet; the legend and the CSV give each cell’s distance. Empty, the one cell **Cell** chooses.',
            '**Layer**: with a rock matrix, the fracture or a layer of rock behind the cell, by the depth of its centre.',
            '**Time in**: the model’s own unit; another of seconds, minutes, hours, days and years, the model’s times scaled; or — where the water flows — pore volumes: the time over the time the water takes to cross the column, `TRAVEL_TIME`, or `LENGTH` over the pore water’s speed |`VELOCITY`|/`POROSITY`. One choice for Against time, Against distance and Gradient; the model and its run are not changed, only the times shown. A time unit chosen is the one the other tabs, and every time written out, show too; rates stay per the model’s own unit, and pore volumes are for these three charts alone. Opening skbrtm’s files with their script chooses the unit its `t_span` names. A run kept beside is drawn in its own pore volumes, so that two runs at different speeds line up; what `<DATA>` measured is put on the axis by its time.',
            '**breakthrough numbers**, in a column: two tables under the chart. Of each curve drawn, where it starts, the farthest it gets from there and when, and when it is first half-way from the one to the other, read off every stored point; where the water flows, that time in pore volumes and the retardation it implies — those pore volumes over the share of the column the water has crossed to get there, 1 for what moves with the water. It is a front’s median, not its mean, and a front that spreads much moves it a little: set a species against a tracer of the same run. Of each species and each element’s total ticked, what has come out of the column, from its budget as the Composition tab keeps it: what was there at the start, what came in at the left, what went out at the right, what is there at the end, what reactions made or took, and the share gone out of what was there and came in. A run kept beside has its own rows; Excel has both tables on sheets of their own.',
            '**every species in numbers**: a table under the chart of each species at the cell shown: where it starts and ends, its highest and when, and when it settles — from when it stays within 1 % of where it ends, for a tenth of the run at least — or that it is still changing at the end. A species held fixed says what was put in, or taken out, over the run to keep it there: what the reactions took of it, less what they made. Under the table, the pressure each dissolved gas — CO2, O2, H2, N2, CH4, NH3 — would need to stay in the water at its highest, by phreeqc.dat, one needing more than 1 atm in bold. A click on a species draws it, or takes it off the chart; **Copy the table** puts it on the clipboard. **Check the run**, under it, solves the run again a hundred times more carefully, both tolerances a hundred times tighter, and sets the two against each other at every stored point: a column says how far each species moved at the cell, as a share of the most it reaches there, and a line under the table says that the run holds, no species having moved by 0.1 % of its highest, that it nearly holds, none by 1 %, or that it does not; and where it does not quite hold, which species moved most, when and where, and what it is in each run, with **Run with the careful setting**, which puts the tighter tolerances in the panel and runs again. A species smaller than the absolute tolerance over the relative is judged against that size, not on digits the run was not asked for. On until turned off.',
            '**log time**, **log concentration**: logarithmic axes. A log axis cannot show zero, so t = 0, and values at or below zero, are left off.',
            '**from**, after log time: where a log time axis starts, a plain number in the unit **Time in** shows, or in pore volumes where they are chosen; changing **Time in** turns it into the other. Empty, the axis starts a little before the first of what is drawn begins to change: a stiff run’s first steps are femtoseconds long, and from the first of them it would open on a dozen empty decades. A time that the run has nothing after is passed over, and the note says so. A linear axis starts at 0 whatever it says.',
            '**from**, after log concentration: where a log concentration axis starts, a plain number such as `1e-10`; empty, it reaches the least drawn. A redox run’s species can span 150 decades, and a floor keeps the ones that matter readable. A curve below it drops out of view, and the note names any that lie wholly below; the CSV and Excel files have every value still. pH, pe and the like on the right are drawn as they are.',
            '**Units**: the unit the concentrations are shown in, one choice for every chart and the water’s listing. Under an `ACTIVITY`, mol/kgw, mmol, µmol or nmol per kgw, or mg or µg per kgw by the formula mass — a species by its name, a nuclide by its mass number, a mineral by its relation, an element’s total by its atomic weight; without one, the same per L or per kgw where the model names its unit, `CONC_UNIT = mol/L`, and else the model’s own unit times 10³, 10⁶ or 10⁹. pH, pe and the like stay as they are; what has no such unit — a pressure, a species whose name is no formula in mg — is left off, and the note says which. The measured points, the run kept beside, the **from** of the log axis, the axis title and the CSV and Excel files are in it too.',
            '**clear**: unticks everything.',
          ] },
          byHand(),
          exportSection([
            '**CSV**: what is ticked, or every species when nothing is, at the cell and layer shown, at each of the Cells, or through the end shown, a row per stored point; in pore volumes a column of them first, then the time.',
            '**Excel**: the same as a workbook, with the model text on a sheet of its own, and every species in numbers and the breakthrough numbers where they are shown. **SVG** and **PNG**: the chart as a figure, at the size it is drawn.',
            SAVE_HTML,
            '**HDF5**: the whole run as an HDF5 file, as a download.',
            '**View in Data Browser**: the same file, opened in the Data Browser in a new tab without touching the disk. The browser has to let the page open a tab.',
          ]),
          { heading: 'The list', text: [
            'Drag its bottom right-hand corner to make it as tall as you like; the page keeps the height, for the next visit too. A double click on the corner gives it back its own.',
            'Where nothing is ticked when a run is done, the page ticks the species that change most at the cell shown, five at the most, and the note over the chart says so. What you tick or clear yourself stays as you leave it until another model is opened.',
            'A ticked entry is filled in the accent colour. The species come first, then what the model can be read as besides them, in groups that open and shut: the water (pH, pe, Eh, ionic strength, a(H2O), charge balance), the totals of each element in the water and, in a model with the electron where it is in two valence states or more, in each, tot(Fe(2)) as PHREEQC’s TOT("Fe(2)"), saturation indices, gases, what is on an exchanger or a surface, the text’s `<OUTPUT>`, what each reaction does (shut until opened where there are more than six lines), and under an `ACTIVITY` the log activities, shut until opened. They are worked out from the stored concentrations with the model’s own activity model, the first time they are asked for.',
            'What each reaction does: for each `<REACTIONS>` line its **rate** — the forward rate less the backward one, from the very code the solver runs, times what the cell holds of the species for a rate on the inventory and times the porosity in the rock, so that it is what the reaction moves in the cell’s water in a unit of time — on the right with pH and the like; and its **extent**, what it has done since the start, the rate summed over the stored points, as close as they are to each other. A rate drawn on Gradient shows where a reaction runs and when; an extent at the end of the run along the column, how much it did where. A held equilibrium has no rate of its own and is not among them; Diagrams, Sweeps and Uncertainty, which read a quantity point by point, offer the rates and not the extents.',
            'An amount goes on the left-hand axis with the species, log or not; pH, pe, Eh, a saturation index, a log activity or a share on the right, as it is. What `<DATA>` measured of something ticked is drawn as points beside it, at the cell its table names.',
            'In a column a species diffuses when it has a `D`, and with `ADVECTION` and a `VELOCITY` the flow carries every species that is not `fixed`, whatever its `D`.',
            still.length ? `In this model these do not move: ${someOf(still)}.` : '',
          ].filter(Boolean) },
        ],
        more: more('Taking the run away with you', 'help-export'),
      };
    },

    'pane:profile': () => ({
      kicker: 'Tab', title: 'Against distance',
      lead: 'One species, or one quantity, across the column at several times, a curve for each; or those ticked on Against time, together at one time. It needs a run in transport mode: a batch has no distance.',
      sections: [
        { heading: 'The toolbar', list: [
          '**Show**: its own choice, apart from the ticks on Against time: a species, or a quantity of the water — pH, a total, a saturation index, a share of an exchanger, an `<OUTPUT>`. What `<DATA>` measured of it along the column is drawn as points; across the rock behind a cell, its tables in `depth` behind that cell.',
          '**Those ticked against time, at one time**, first in Show: each species and quantity ticked on Against time, a curve each in its colour there, at one time — a plume’s zones side by side. pH, pe, a saturation index and the like go on an axis of their own on the right, as they are.',
          '**Across**: with a rock matrix, along the fracture at one layer, or into the rock behind one cell, with the fracture at depth 0.',
          '**Layer**, or **At cell** into the rock: which layer the curve runs along, or which cell the rock is behind.',
          '**Times**: a list such as `0, 1 h, 30 d, 500 y`, in s, min, h, d, a or y (both years of 365.25 days), or PV, pore volumes, where the water flows; a bare number is in the unit **Time in** shows, or in pore volumes where they are chosen. Empty draws eight, spread evenly over the stored points, the last at the end of the run. With those ticked against time, the first time alone, and empty the end of the run.',
          '**Time in**: as on Against time, one choice for the three charts: the model’s own unit, another time unit, or pore volumes. The legend, the slider and the note name each time in it; a run kept beside is drawn at the stored point nearest the same pore volume of its own. Changing it turns the bare numbers of Times into the other, so that the same curves are drawn.',
          '**log concentration**: a logarithmic axis, for an amount; pH, a saturation index or a share is drawn as it is.',
          '**from**: where the log concentration axis starts, a plain number such as `1e-10`; empty, it reaches the least drawn. What lies below drops out of view, and the note names any curve wholly below it; the CSV and Excel files have every value still.',
          '**Units**: as on Against time, one choice for every chart. A species or quantity with no such unit is drawn as the model has it, and the note says so; with those ticked against time it is left off.',
          '**The slider** under the bar: one time at a time, a stored point a step. The chart draws what Show has at that time — one curve, or those ticked against time — on axes that span the whole run, so that a front moves across a still frame. What `<DATA>` measured is faint, and as itself at the stored time nearest its own.',
          '**play**: moves the slider on from where it is, or from the start, at the **Pace** chosen: the whole run in 5, 10 or 30 s, evenly in time, or a stored point a frame, slower where the solver stored more; **pause** stops it. **back to Times** draws the Times again, and so does typing them.',
        ] },
        byHand(),
        exportSection(['**CSV**, **Excel**: the curves drawn, a row per distance. **SVG**, **PNG**: the chart as a figure.', SAVE_HTML]),
        { heading: 'Which times are drawn', text: 'Each time asked for is drawn at the nearest stored point; nothing is interpolated. The legend names the time drawn, and the note says which moved by more than 1 %, which could not be read and which lie past the end of the run. Where every one of them does, times spread over the run are drawn, as with none.' },
      ],
      more: more('Reading the charts', 'help-charts'),
    }),

    'pane:gradient': () => {
      const cur = $('rtmGradScale').value;
      return {
        kicker: 'Tab', title: 'Gradient',
        lead: 'The whole run in one picture: time along x, distance from the left-hand face up y, and one species or quantity as colour, a band per cell and a column per stored point. It needs a run in transport mode.',
        sections: [
          { heading: 'The toolbar', list: [
            '**Show**, and **Layer** with a rock matrix: what is drawn — a species, or a quantity such as pH or a saturation index — along the fracture or along one layer of rock.',
            '**The redox zones**, first in Show in a model with the electron: each cell at each time coloured by the couple that holds its pe, the one with the most poising capacity there, n·Tox·Tred/(Tox + Tred) of what the cell holds in its two states, O₂ and H₂ against the water itself; oxic first and down the ladder, in the Colours chosen at equal steps of lightness. Hover for the couple and the pe; the note gives each zone\'s share. A map only.',
            '**As**: a map, contours of it with their values on them, or a surface in three dimensions, the value up, which the mouse turns.',
            '**Time in**: as on Against time, the model’s own unit, another time unit, or pore volumes where the water flows; a run kept beside in its own.',
            '**log time** and **from**: as on Against time; the note says how many points are left off.',
            '**log concentration**: colours by log₁₀ c. Values at or below zero are left blank rather than put at the bottom of the scale, and the note counts them.',
            '**from**, after log concentration: where the colour scale starts, a plain number such as `1e-10`; empty, the least value there is. What lies below it takes its colour, or on a surface lies below the box; the CSV and Excel files have every value still.',
            '**Units**: as on Against time, one choice for every chart. A species or quantity with no such unit is drawn as the model has it, and the note says so.',
            '**smooth**: interpolates between the cells. It looks better and claims a resolution the run has not got, which is why it is off.',
          ] },
          byHand(false),
          exportSection(['**CSV**, **Excel**: the numbers drawn, a row per cell and a column per time. **SVG**, **PNG**: the picture.', SAVE_HTML]),
          { heading: 'Colours', choices: [
            ['yellow to red', 'Light for low, dark red for high.', cur === 'YlOrRd'],
            ['viridis', 'Dark purple to yellow, even in lightness, and in order when printed in grey.', cur === 'Viridis'],
            ['cividis', 'Dark blue to yellow, made to read the same to most colour-blind readers.', cur === 'Cividis'],
            ['grey', 'Black for low, white for high.', cur === 'Greys'],
          ] },
        ],
        more: more('Reading the charts', 'help-charts'),
      };
    },

    'pane:composition': () => {
      const view = $('rtmCompView').value;
      return {
        kicker: 'Tab', title: 'Composition',
        lead: 'What the water is made of, from the stored concentrations and what each species is made of: where an element is, one water listed as PHREEQC prints it, the water\'s major ions as the Piper, Durov, Schoeller and Stiff diagrams draw them, and its class for irrigation.',
        sections: [
          { heading: 'Show', choices: [
            ['where an element is', 'Each species with any of the element, as its share of all of it, stacked to 100 %, or as its amount: in the water, or in the whole cell, on an exchanger or a surface, in a mineral and a gas too. A species that never comes to 1 % is drawn with the others like it, as one band.', view === 'where'],
            ['the water, as PHREEQC lists it', 'One water — a **Cell**, **At** a stored time, the end of the run unless given — set out as PHREEQC prints a solution, from the model\'s own speciation: its composition; its description, pH, pe, Eh, temperature, ionic strength, the water\'s activity and the percent error; the distribution of species, each element in each of its valence states, every species with its molality, activity and log gamma; the saturation indices with log IAP and log K; the minerals; an exchanger\'s or a surface\'s species and their shares; a gas\'s pressure. **beside PHREEQC**: the same water given to PHREEQC, through the database the PHREEQC tab has chosen, as that tab gives it a run\'s — its element totals, the pH walked onto its [H+], its pe — and PHREEQC\'s molality and log gamma beside each species, its SI beside each phase, its pH, ionic strength, activity of water and percent error beside the water\'s; what PHREEQC finds that the model has not, apart; the note how far apart the two are at most, and what PHREEQC was not given. **Units**, other than the model\'s own: a column in that unit after PHREEQC\'s own, in the composition, each element by its atomic weight, and in the distribution, each species by its formula mass.', view === 'listing'],
            ['a budget over the run', 'Of an element, or of one species (**Of**): what the column holds of it at each stored time — in the water, on an exchanger or a surface, in each mineral, in the rock — stacked, with what has gone out at the right-hand end on top; dashed, what was there at the start with what has come in at the left; the gap between them, what the reactions made of it, dotted on its own. Per m² of the water\'s cross-section in a column, per kg of water in a batch. What no reaction makes or takes closes to the solver\'s tolerance and the summing of the ends\' fluxes over the stored points, and the note says how far; a nuclide\'s decay, or a source among the reactions, shows as what the reactions made. A species held fixed stays where it is because what the reactions take of it is put back, and what they make of it taken away: what holding put in, dash-dotted, beside what the reactions made, the reactions\' lines counting what they did to it as to any other. **every element**, first in **Of**: each element\'s balance side by side — start, in, out, end, made by reactions, put in by holding — and how far it is off, a bar each on a log axis; below 1e-4 it closes, above a reaction makes or takes it. **By** each reaction, where the model has `<REACTIONS>`: what each line makes of it and takes, a rate worked out as the solver\'s derivative works it out, a line and one written apart that undoes it as one reaction; stacked over the whole column or at a cell (**Over**), made above nought and taken below, the eight reactions that move most named; under the chart what each made and took over the run, and over the whole column what each relation moved, its extent read off the balance of a species of its own, the summing\'s error left, and what holding put in. **By** where it goes, of an element: a flow diagram over the run of its species and the ends of its account — put in by holding, came in or went out, made or lost by reactions, drawn from what was there or built up — each band what went from one to the other, net, a reaction and its reverse netted as one; hovering on a band names the reactions that carried it; a table of every flow under it.', view === 'budget'],
            ['where the minerals\' fronts are', 'In a column, each mineral\'s fronts from the inlet through the run: of one the column holds at the start, the length of column cleared of it — each cell its width times the share of its first amount gone, a sharp front\'s place inside its cell; of one that forms, the first and the last cell holding any. A table of each front at the end and its speed over the second half of the run, fitted at even times, against the water\'s own speed, and when each mineral was gone or first formed. A dissolution front moves at v S/(S + M), S the water\'s at saturation and M the mineral\'s.', view === 'fronts'],
            ['a Piper diagram', 'The cations\' shares in the triangle on the left, the anions\' on the right, and the two together in the diamond: a path through the run at one cell, coloured by time, or along the column at one time, coloured by distance.', view === 'piper'],
            ['a Durov diagram', 'The cations\' shares in a triangle on the left of a square, the anions\' in one on top, and the water in the square where the two meet: HCO₃ + SO₄/2 across, Ca + Mg/2 up, Na–Cl at the foot on the left, Ca–HCO₃ at the head on the right. Under the square its pH, to the right its total dissolved solids in mg/kgw, from each species\' formula, where the model has them.', view === 'durov'],
            ['a Schoeller diagram', 'Each water a line through its six major ions, in equivalents on a log axis: the same shape is the same water diluted.', view === 'schoeller'],
            ['Stiff diagrams', 'Each water a polygon, cations to the left of zero and anions to the right, on one scale so that their sizes compare.', view === 'stiff'],
            ['a USSL diagram', 'The U.S. Salinity Laboratory\'s classes of irrigation water: the specific conductance across, C1 to C4 split at 250, 750 and 2,250 µS/cm, and the sodium adsorption ratio up, S1 to S4 split by lines that fall as the conductance rises. Needs SC, which a model has with <CONDUCTANCE>, and SAR.', view === 'ussl'],
            ['a Wilcox diagram', 'Wilcox\'s (1948) classes of irrigation water: the cations\' total in meq/kgw across, about a hundredth of the conductance in µS/cm, and the percent sodium up; lines at 7.5, 20 and 30 and three curves split it from excellent to good to unsuitable. The curves are traced from his figure. Needs mol/kgw, which ACTIVITY gives, and sodium.', view === 'wilcox'],
            ['principal components (PCA)', 'Gibbs Studio\'s principal component analysis: each water a row of the variables **Of** names, or its pH and each element dissolved, each standardised; the components the eigenvectors of their correlation matrix. The waters at their scores on the first two, coloured by time or distance, and each variable an arrow to its correlation with them.', view === 'pca'],
          ] },
          { heading: 'The major ions', list: [
            'Ca and Mg are twice their dissolved totals, **Na + K** the two together, Cl its total, **SO₄** twice the sulfur in sulfate — a species with four O to each S, so not HS⁻ — and **HCO₃ + CO₃** the carbonate\'s alkalinity, HCO₃⁻ one and CO₃⁻² two. A total is everything dissolved: CaHCO₃⁺ counts in Ca and in the carbonate.',
            'In meq/kgw under an ACTIVITY, whose concentrations are mol/kgw; otherwise the concentrations times the charge.',
            'Measured waters come from <DATA>, by the names the model gives them: tot(Ca) or Ca+2, alk(CO3) or HCO3- and CO3-2. One the table has no column for counts as none.',
            'A USSL diagram reads SC and SAR, or the SAR from tot(Na), tot(Ca) and tot(Mg). Its classes are for the conductance at 25 °C; the model\'s, as PHREEQC\'s, is at the water\'s own temperature.',
            'A Wilcox diagram\'s percent sodium is Na over Ca, Mg, Na and K, all in milliequivalents, Na alone on top as Wilcox has it; its curves are traced from his figure, to 0.4 % in percent sodium.',
          ] },
          { heading: 'The toolbar', list: [
            '**Along**, in a column: the run at one **Cell**, or the column at one time, **At**.',
            '**The slider** under the bar, along the column, for where an element is and the diagrams: the column at one stored time at a time, and **play** to move it on through the run at the **Pace** chosen, as on Against distance. The axes hold still: the triangles and the diamond of themselves, the rest drawn to what every stored point of every cell comes to — the Schoeller’s and the Stiff’s scales, the Durov’s pH and dissolved solids, the USSL’s conductance and SAR, the Wilcox’s cations, an element’s amounts and which of its species are bands of their own; principal components are the whole run’s, each time’s waters put on them. **back to At** draws At’s time again, and so does typing At.',
            '**Times**: the waters a Schoeller or Stiff diagram draws, six spread over the run unless given; a Piper, a USSL or a Wilcox diagram, and principal components, draw every stored point.',
            '**Of**: the variables of a principal component analysis, as the time chart names them — `pH, tot(Ca), Na+, SI(Calcite)`. **logs of amounts**: an amount as its log, where every water has some of it. A variable the same in every water is left out.',
          ] },
          byHand(),
          exportSection([
            '**CSV**, **Excel**: the numbers drawn — each band, or each water\'s ions, shares and type, or its scores; for principal components Excel adds the loadings and the variance each component carries. **SVG**, **PNG**: the picture.',
            '**Text**, for the water as PHREEQC lists it: every block in PHREEQC\'s columns, to set beside its output; its CSV is the distribution of species, its Excel workbook every block on a sheet of its own.',
            SAVE_HTML,
          ]),
        ],
        more: more('Reading the charts', 'help-composition'),
      };
    },

    'pane:diagram': () => {
      const two = !!(state.dgResult && state.dgResult.reply.y);
      return {
        kicker: 'Tab', title: 'Diagrams',
        lead: 'The model\'s own chemistry, as PhreePlot draws PHREEQC\'s: the water of one cell held at each point of a range — a pH, a pe or an Eh, a species\' activity, a cation\'s over the hydrogen ion\'s or an element\'s total, or two of them — and speciated there by the relations of <EQUILIBRIUM>.',
        sections: [
          { heading: 'What is worked out', list: [
            '**The water of cell**, **as it starts** or **ends the run**: the water held. Its totals stay as they are, but for what is varied; there is no charge balance, as in PHREEQC\'s SOLUTION.',
            '**Vary**: **pH**, the activity of H+; **pe**, the electron\'s; **Eh (V)**, that pe in volts at the water\'s temperature; **log activity of** a species dissolved; **log activity over H+ of** a cation, log a(K+)/a(H+) or log a(Ca+2)/a(H+)², the cation held at the activity that gives it over the H+ there, the pH of the other axis or the water\'s; **log total of** an element in the cell, mol/kgw. **and** a second one makes a grid; **and the pH held at** a number holds the water at that pH at every point, as PHREEQC\'s SOLUTION holds the pH it is given.',
            '**and the water at saturation with**: one thing varied, and at each point the water held at saturation with each phase named — every phase of the model where none is — each a water of its own: the phase\'s first element, H and O aside — gibbsite\'s aluminium, calcite\'s calcium, CO2(g)\'s carbon — set to the total at which its saturation index is 0, or the number after its name: `CO2(g) -3.5`. As PHREEQC\'s SOLUTION sets an element by a phase, `Al 1 Gibbsite 0`. A point whose total would be outside 1e-30 to 100 mol/kgw is left blank.',
            'A mineral there stays at saturation while there is any of it. A point that settles neither from the point before it nor from the water is tried again from the point after it; one that still does not is left blank, and the status line counts them.',
            '**Work it out**: in the background; a grid of 101 × 41 takes a second or less.',
          ] },
          { heading: 'Show', list: two ? [
            '**the species that holds most of an element**, in the water or the whole cell: over pH and pe or Eh, a Pourbaix diagram, with the water\'s own limits, O₂ above and H₂ below at 1 atm and 25 °C: in volts 1.229 − 0.0592 pH and −0.0592 pH.',
            '**the species or the phase that holds most of an element**: where a phase made of the element is at saturation or over, the most stable of them per mole of it — its saturation index over its count of the element — holds it, a solid\'s field; elsewhere the species dissolved holding most of it. Over pH and pe or Eh, a Pourbaix diagram with its solids — hematite and siderite beside Fe+2 and Fe+3 — at the water\'s own total of the element dissolved, as textbooks draw one at 10⁻⁶ mol/kgw. Its boundaries are found as the others\' are: between two phases where their indices per mole are equal, between a phase and a species where the phase comes to saturation.',
            '**the phase furthest over saturation, or at it**: a mineral stability diagram.',
            '**the phases of an element, the most stable per mole of it**: each phase\'s saturation index over its count of the element — aluminium in a silicate — the largest the phase the rest would turn into, the element kept in the solids, whatever of it is dissolved: over log a(H4SiO4) and log a(K+)/a(H+), Garrels and Christ\'s diagram of K-feldspar, muscovite, kaolinite and gibbsite. A phase without the element that comes to saturation on the map, quartz say, is dotted across it where it does.',
            '**the redox couples, as lines**, over pH and pe or Eh: each couple of the redox ladder traced across the map, where the water holds as much of its element in either state — the textbooks\' diagram of a water\'s couples — a colour to each element and a dash to each couple, between where water gives way, the water itself marked. A couple that does not turn over on the map is said in the note.',
            '**a species or a quantity, as contours**: its log where it is an amount.',
            'A map\'s **boundaries** are found between the grid\'s points, the water speciated again there, to 1e-10; where three fields meet, the point is solved for. A field narrower than the grid can be missed.',
          ] : [
            '**the redox couples, as a ladder**, along pe or Eh with the pH held: each relation of <EQUILIBRIUM> with the electron in it between two valence states of an element — SO4-2 + 9 H+ + 8 e- <=> HS- + 4 H2O — placed where it turns over, the pe at which this water holds as much of the element in the oxidised state as in the reduced one, in the water or the whole cell, found to 1e-10. Where water gives way, O₂ and H₂ at 1 atm and 25 °C, dashed; the water\'s own pe dotted. The note says which couples turn over outside the range.',
            '**what dissolves: the total at saturation**, after a saturation: each phase\'s element dissolved at saturation with it, as its log — a solubility diagram; with one phase, each species of the element beside it, what it holds of it, 2 for Al2(OH)2+4, so that they add up to the total. The views below are then of the water at saturation with the phase chosen in **at saturation with**.',
            '**the species of an element** as shares of it, or as log concentrations.',
            '**the saturation indices** of every phase and mineral.',
            '**a species or a quantity**: pH, a total, an <OUTPUT>, …',
          ] },
          exportSection(['**CSV**, **Excel**: a row per point, what is drawn there, or per couple of a ladder, its pe and its Eh; a map\'s Excel workbook has its boundaries on a sheet of their own. **SVG**, **PNG**: the picture.', SAVE_HTML], true),
        ],
        more: more('Diagrams of the model\'s own chemistry', 'help-diagrams'),
      };
    },

    'pane:sweep': () => ({
      kicker: 'Tab', title: 'Sweeps',
      lead: 'The model run again for each value of what is varied, as Gibbs Studio\'s parametric runs: the text with that number put in, run with the panel\'s solver settings, and the runs drawn together.',
      sections: [
        { heading: 'What is run', list: [
          '**Vary**: a setting with a number — VELOCITY, TEMPERATURE, TEND, … — a parameter of <PARAMETERS>, a species\' concentration at the start on its line, what flows in at the left, its left=, a relation\'s or a phase\'s logK, or a number a reaction\'s line names. **and** a second one runs every pair.',
          '**over**: a list, 0.5, 1, 2, or a range, 1e-6 to 1e-4 in 5, with log after it to space them in the logarithm. A new choice starts from half, the value and twice it, a log K from a unit either side. 400 runs at most.',
          '**each constant in turn**, first in **Vary** where the model has any: every number a reaction\'s line names and every parameter given one value throughout, each raised 1 % and lowered 1 %, one at a time, with the model as written — twice as many runs as constants, and one. Lines alike with other values, a parameter with a value for each cell, an expression or nought are left out, and the note says which. **each log K in turn**: every relation\'s and phase\'s log K moved by log₁₀ 1.01 either way, its K 1 % more and 1 % less; and both together.',
          '**keeping cell**: the cell whose every species and quantity is kept along each run; along the column, each run\'s end is kept whole.',
          'A run that fails says why on the status line, and the rest go on. Stop stops them all.',
        ] },
        { heading: 'Show', list: [
          '**against what was varied**: a species or a quantity at the cell, its value at the end, its largest or its smallest, a point per run; over two, a curve for each value of the second, contours or a surface.',
          '**against time, a curve per run**, at the cell; **along the column at the end, a curve per run**. The curves go from dark to light as the value grows.',
          '**each constant, by how much it moves it**, after each in turn: a bar for each of the 25 that move it most, the per cent a species or an amount changes for 1 % more of the constant — the change in its logarithm over the change in the constant\'s, between the run 1 % up and the run 1 % down; for pH, an SI and the like, how much it changes. Blue raises it, orange lowers it. A log K on the same scale: the per cent it changes for 1 % more of K. At the end, its largest or its smallest, at the cell.',
          '**through the run, the eight that move it most**, after each in turn: every run read at the same 200 times by the solver itself, a hundred spread evenly and a hundred in the logarithm, and at each the per cent it changes for 1 % more of each, a curve for each of the eight that move it most anywhere in the run. A reaction\'s rate or extent is kept at the end only.',
        ] },
        exportSection(['**CSV**, **Excel**: what is drawn, a row per value or per point. **SVG**, **PNG**: the picture.', SAVE_HTML], true),
      ],
      more: more('Sweeps over runs', 'help-sweeps'),
    }),

    'pane:fit': () => ({
      kicker: 'Tab', title: 'Fit',
      lead: 'The model fitted to what <DATA> measured, as PhreePlot and Gibbs Studio fit PHREEQC: the numbers named moved until the run is as near to the measurements as it can be, by least squares.',
      sections: [
        { heading: 'What is fitted', list: [
          '**Fit** … **from**: up to four numbers and where each starts — a setting, a parameter, a species\' start or what flows in, a relation\'s or a phase\'s log K, a number a reaction\'s line names (k, kf, or a constant of a rate law). A new choice starts from the value the text gives it.',
          '**to**: the columns of <DATA> fitted to, every one unless unticked.',
          'A table against pH, pe or Eh — a sorption edge, the share of a metal on a surface at each pH — needs no run: its water is held at each value it measured and speciated there, as on the Diagrams tab, and the fit draws it against that value.',
          'A column sd(Ca+2) beside Ca+2 in <DATA> gives each value its standard deviation: the fit is then weighted, each residual over its own deviation, the misfit χ² on the points less the numbers fitted, the standard errors the deviations\' own. Every value fitted needs one, or none does.',
          'A table against pH may have a water of its own — `pH  Zn_sorbed  Zn+2 = 1e-4` — the model with those species started there: edges at several loadings or ionic strengths fitted together, which pins down what one edge leaves loose, a weak site\'s constant beside a strong one\'s. Each is drawn as a curve of its own, named by its water.',
          'A table against sys(Zn) — `sys(Zn)  Zn_sorbed  pH = 6.5` — is a sorption isotherm: the water with that much zinc in the cell, dissolved, sorbed and as minerals, as PHREEQC\'s SYS("Zn") counts it, at the pH its line holds it at, or where the water has it. Fitted beside the edges, it ties a site\'s constant to how many sites there are. **against** chooses which tables the chart draws, where the fit has tables against more than one thing; an isotherm on a log axis.',
          'A number above zero is fitted in its logarithm, so it stays above zero; a log K and the temperature as they are. Give each a start above zero where it is fitted in its logarithm.',
        ] },
        { heading: 'How', list: [
          'Levenberg and Marquardt\'s least squares, each derivative from a run with one number moved a little, with the panel\'s solver settings. The run is read at exactly the times measured.',
          'An amount\'s residual is log₁₀ of the run over what was measured, so a factor of two counts the same at any size; pH, SI and the like count as their difference.',
          'The standard errors and correlations are the Jacobian\'s at the end, the residuals giving the scatter; about 95 % is 1.96 standard errors either way, as a factor for a number fitted in its logarithm.',
          'The band shaded about each curve is about 95 % for the curve: 1.96 of its standard deviation either way, from the fitted numbers\' standard errors and correlations — the delta method, the curve worked out again with each number moved a step either side. An amount\'s goes as a factor either way, as the fit compares amounts. It is narrow where the measurements pin the curve down, wider between them and past them. The CSV gives it at each point measured, Excel at every point of every curve, on a sheet of its own.',
        ] },
        { heading: 'Then', list: [
          '**Show** the run at the fitted numbers with the measurements, the residuals, or the misfit as it fell.',
          '**the run against what was measured, one to one**, last in Show, with a fit or without one: each value measured set against the run’s at the same place and time — the run on show read between its stored points and its cells, linearly — on equal axes with the line of one to one, amounts on log axes with twice and half dashed, pH, SI and the like on their own. Under it, for each column: its points, the bias (the mean residual, for an amount shown as the factor the run is of what was measured), the spread (their root mean square), the sum of squares, the Nash–Sutcliffe efficiency of the values themselves (1 the same, 0 no better than their mean) and the worst point; then all the columns together, as the Fit sums them. After a fit the fitted run is there as diamonds, at the times measured; a run kept beside, hollow.',
          '**Put the fitted values in the model**: each written into the text where it came from, to six figures.',
        ] },
        exportSection(['**CSV**, **Excel**: each point measured, the run there and its residual. **SVG**, **PNG**: the picture.', SAVE_HTML], true),
      ],
      more: more('Fitting to what was measured', 'help-fit'),
    }),

    'pane:uncertainty': () => ({
      kicker: 'Tab', title: 'Uncertainty',
      lead: 'The model run for draws of what is uncertain, as Gibbs Studio\'s Monte Carlo: each number given a distribution, drawn, run, and the runs drawn as bands.',
      sections: [
        { heading: 'What is drawn', list: [
          '**Draw** … **from a**: up to eight numbers — anything Sweeps can vary — each with a distribution: normal (mean, SD), lognormal (median, and the factor one standard deviation takes it × or ÷ by), uniform or log-uniform (from, to), triangular (from, most likely, to). A new one starts about the value the text gives it.',
          '**From the fit**: the last fit\'s numbers, each about its fitted value by its standard error — lognormal for one fitted in its logarithm — and **with the fit\'s correlations** drawn together, through a Gaussian copula.',
          '**Runs**, **drawn by** Latin hypercube, Sobol or simple random, and **seed**: distributions.html\'s own sampling, each number from a stream of its own, the same draws from the same seed.',
          '**keeping cell**: the cell whose every species and quantity each run keeps; along the column, each run\'s end is kept whole. The model as it is written runs too, for reference.',
        ] },
        { heading: 'Show', list: [
          '**bands against time** at the cell, or **along the column at the end**: 5 to 95 % and 25 to 75 % of the runs at each time or cell, their median, the model as written dashed, and what <DATA> measured there.',
          '**the spread of one value** — at the end, its largest or its smallest — as a histogram, with its 5 %, median and 95 %.',
          '**what matters, by rank correlation**: Spearman\'s rank correlation of each number drawn with that value, from −1 to 1.',
          '**what matters, by sensitivity indices**: from the same runs, nothing run again, each number\'s first-order Sobol\' index (EASI), the share of the value\'s variance it explains alone; Borgonovo\'s δ, how far knowing it moves the value\'s whole distribution, read off the value\'s normal scores so that runs that end alike do not throw it; and PAWN\'s median Kolmogorov–Smirnov distance — each with a 95 % interval from 100 bootstrap resamples. A dummy drawn and never used shows how large chance alone makes them: a number whose bars are no longer than the dummy\'s makes no difference the runs can tell. Twenty runs at the least; a few hundred narrow the intervals.',
        ] },
        exportSection(['**CSV**, **Excel**: the percentiles at each time or cell, or each run\'s numbers and value; the indices with their intervals, Excel adding the runs. **SVG**, **PNG**: the picture.', SAVE_HTML], true),
      ],
      more: more('Uncertainty', 'help-uncertainty'),
    }),

    'model:find': () => ({
      kicker: 'Model text', title: 'Find and replace',
      lead: 'What is typed in the bar is looked for in the model text at once. Every match is marked in the text, and the bar says how many there are and which the search stands at: that one is marked more strongly and selected in the text.',
      facts: [
        ['Marked and stepped through', `the first ${RtmEdit.FIND_MOST.toLocaleString()} matches; all are counted`],
        ['Capitals', state.findCase ? 'count: match case is ticked' : 'make no difference'],
        ['A match inside a longer word', state.findWord ? 'is left out: whole words is ticked' : 'is found'],
      ],
      sections: [
        { heading: 'Going through the matches', list: [
          'Enter, or the down arrow of the bar, goes to the next match; Shift+Enter, or the up arrow, to the one before. Either goes round the ends of the text.',
          'F3 and Shift+F3 do the same with the keyboard in the text.',
          'The search starts at the cursor. While more is typed it goes to the first match from where it began.',
        ] },
        { heading: 'The two choices', list: [
          '**match case**: capitals count, so that `k` does not find `K`.',
          '**whole words**: a match counts only where it is not part of a longer word. `O2` is then found in `O2 + H2O` and in `O2-`, and not in `H2O2`.',
        ] },
        { heading: 'Replacing', list: [
          '**Replace** puts what stands in **Replace with** in place of the match the search stands at, and goes to the next. Enter in **Replace with** does the same.',
          '**Replace all** replaces every match at once, and the bar says how many.',
          'An empty **Replace with** takes the matches out.',
          'Ctrl+Z with the keyboard in the text takes either back, a **Replace all** in one step; Ctrl+Shift+Z or Ctrl+Y makes it again.',
          'Undo does not reach what was typed before a **Replace all**.',
        ] },
        { heading: 'Closing', text: 'Esc, or the cross, closes the bar. The keyboard is then in the text, at the match.' },
      ],
      more: more('Find and replace', 'help-find'),
    }),

    'model:rename': () => ({
      kicker: 'Model text', title: 'A name changed everywhere',
      lead: 'The name the cursor is on — a species, a parameter or a table — is changed at every place the line under the text counts: where it is listed, and in every equation, rate law, expression and table that names it. A longer name that only contains it is left alone, and so are comments.',
      sections: [
        { heading: 'The new name', list: [
          'It must be one the page reads as a name. A species starts with a letter and has its charge last, as in `Ca+2` or `Cl-`; a parameter or a table is letters, digits and `_`.',
          'A name the text already has is refused: the two would become one.',
          'Enter renames, Esc gives it up.',
          'It is one change to the text: Ctrl+Z with the keyboard in the text takes it back in one step, and Ctrl+Shift+Z or Ctrl+Y makes it again. Undo does not reach what was typed before it.',
        ] },
        { heading: 'A species’ name says two things', list: [
          'Its **charge** is the sign and the number it ends in: `Ca+2` has two positive charges, `X` none.',
          'Its **elements** are the capitals and the numbers in it: `H2O2` is two hydrogens and two oxygens.',
          'The warnings that a reaction’s charges or elements do not balance are worked out from the two, so another name can bring one or take one away.',
          'A total such as `tot(Cl)` adds up the species whose names have the element; a text that asks for the total of an element no name has does not compile.',
          'The pH is read off the species called `H+`. Under another name the page has no pH to draw.',
        ] },
        { heading: 'What follows the name', text: 'The species ticked on Against time, and the one chosen on Against distance, on Gradient and for a budget on Composition. What the Diagrams, Sweeps, Fit and Uncertainty tabs were set up with under the old name is chosen there again.' },
      ],
      more: more('A name changed everywhere', 'help-rename'),
    }),

    'help:search': () => ({
      kicker: 'Help', title: 'Searching the Help',
      lead: 'What is typed is looked for in every paragraph, list item, table row, listing and heading of the Help. The places that have it are listed where the sections were: the sections named after the words first, then the rest in the order they are read.',
      facts: [
        ['Listed', `the first ${RtmHelpFind.MOST} places; all are counted`],
        ['Looked for', 'two letters or more'],
      ],
      sections: [
        { heading: 'What is found', list: [
          'Part of a word finds the word: `precip` finds precipitate and precipitation.',
          'Capitals and accents make no difference.',
          'Several words must all be in one place, in any order.',
          'Words between double quotes are looked for as they stand: `"held fixed"`.',
        ] },
        { heading: 'Going to a place', list: [
          'A press on a place goes to it, with the words marked where they stand.',
          'Enter goes to the next place and Shift+Enter to the one before.',
          'Esc empties the box and gives the sections back.',
          '`/` puts the keyboard in the box, typed while the Help is shown and the keyboard is in no field.',
        ] },
      ],
      more: more('Finding something in this Help', 'help-reading'),
    }),

    'pane:model': () => ({
      kicker: 'Tab', title: 'Model',
      lead: 'The model the page solves, as text. It compiles 0.4 s after the last keystroke; the status line says what it compiled to or where it went wrong, and any warnings are listed under the text. A line a warning or an error names is a link to it: a click goes to that line and selects it. The line under the text is about the word the cursor is on: what it means, or, of a name, where it is used, each line a link. Once the text has changed, a line under it says how much since it was opened, and Show lists each change, what it was and what it is, with the line of skbrtm’s file it came from for a set of those.',
      facts: [
        ['Examples', `${EXAMPLES.length} in ${new Set(EXAMPLES.map((e) => e.group)).size} groups`],
        ['Open… or a drop reads', `up to ${DROP_MAX_FILES} files, ${DROP_MAX_BYTES / 1048576} MB`],
        ['The text is kept', 'in this browser, between visits'],
      ],
      sections: [
        { heading: 'The toolbar', list: [
          '**Example**: loads one of the examples, and a line under the picker says what the model is and where it comes from. Under **Your earlier texts** it lists the last five texts put aside, by title and when, and under **Your models** the ones you keep. **Browse…** has both too, to keep, rename or be rid of.',
          '**Browse…**: a window with the examples, a picture and a sentence of each, and beside them **Your models**, those you give the page to keep in this browser under names of your own. **Add files…** there, or several model texts dropped on the page at once, puts them all among those.',
          '**Open…**: a model text (`.rtm`, `.txt`), or skbrtm’s database files and the Python script that runs them (`.in`, `.py`), read as one model — or a `.zip` of either, read as its folder would be. Dropping files, their folder or a `.zip` anywhere on the page does the same.',
          '**From PHREEQC…**: opens a panel where PHREEQC speciates a water and the water, as PHREEQC leaves it, becomes the text. Its own (i) says how.',
          '**Reset to the built-in model**: water radiolysis and uranium dissolution at a spent-fuel surface, 127 reactions over 36 species. It too replaces the text without asking.',
          '**Find**: a bar over the text that looks for what is typed in it, marks every match and replaces them; its own (i) says how. Ctrl+F with the keyboard in the text opens it too.',
          '**Copy link**: an address of the page, on the clipboard, that opens it on this text: by name for an example as it comes, and carrying the text itself for any other.',
          '**colour the syntax**, in the row under the bar: paints comments, section headings, numbers, functions and the words that mean something where they stand. Turn it off for a very large model. The choice is kept.',
          '**line numbers**, beside it: a number beside each line, as the warnings and errors name them; the lines the warnings under the text name are marked in amber, the line an error names in red. The choice is kept.',
          '**Save…**: the text, where you choose: the system’s save dialog opens, offering the name the text was saved under last, or of the file it came from, or of its title. Where the browser has no such dialog (Safari, Firefox), it is downloaded.',
          '**Apply**: compiles the text now.',
        ] },
        { heading: 'In the text', list: [
          'The cursor on a word of the model language — a section, a setting, `D`, `logK`, a function — and the line under the text says what it means, with **Help** for the rest. A setting that takes one of a few words has the others there too: a press puts one in.',
          'The cursor on a number, or on what it is given to: **try other numbers…** opens Try a number on it, beside the charts.',
          'The cursor on a name, and the line says where it is used; **rename…** there, or F2, changes the name at every one of those places.',
          'Ctrl+/ comments out the lines selected, or gives them back.',
          'Ctrl+Enter runs the model and Ctrl+S saves the text, wherever the keyboard is. On a Mac the Command key does what Ctrl does.',
        ] },
        { heading: 'Nothing lost', text: 'Whatever replaces the text — an example, Reset, a file, a water from PHREEQC, the fitted values put in — first puts it aside, if it is one you changed or opened: **Bring it back**, in the line under the toolbar, swaps the two back, and the Example picker keeps the last five between visits, until you **Forget** them: under **Your models**, by **Browse…**. An example or the built-in model as it comes, or one of your models as it is kept, is not put aside, as it can be had again. A reload does not bring the built-in model back: the text stays in this browser until something replaces it.' },
      ],
      more: more('The model text', 'help-model-text'),
    }),

    'pq:water': () => ({
      kicker: 'Model tab', title: 'A water from PHREEQC',
      lead: 'PHREEQC speciates a water, from its analysis or after whatever else the input does to it, and the water as PHREEQC leaves it becomes the model text: its species, and its equilibria with constants that hold at this water.',
      facts: [
        ['PHREEQC', 'the U.S. Geological Survey’s, version 3, compiled to run in the browser: the water goes nowhere'],
        ['Database', pqDatabase() ? pqDatabase().name : 'phreeqc.dat, which comes with the page'],
        ['Kept', 'the water and these settings, in this browser between visits'],
      ],
      sections: [
        { heading: 'What is written', list: [
          'Every aqueous species above the floor, at PHREEQC’s molality, in `<SPECIES>`.',
          'Every complexation and acid–base reaction among them, as the database writes it, in `<EQUILIBRIUM>`: held exactly through the run (`EQUILIBRATE = always`), as fast pairs with a `kf`, or at the start only, as **The equilibria during the run** says.',
          'Between activities that follow the ionic strength, with the database’s own log K (`ACTIVITY`), or with each `logK` **conditional**, the activity coefficients at this water folded in, as **Activity coefficients** says.',
          'The redox couples, as **Hold the valence states at one pe** says: each species the database writes with electrons tied to the electron, `e-`, by that reaction, so that every couple is at one pe as in PHREEQC; or none of them, each valence state keeping its own total.',
          'A name rtm.html cannot write, such as `(UO2)2(OH)2+2`, is renamed (`UO2_2(OH)2+2`), and the text lists each one at the top.',
        ] },
        { heading: 'The input', text: 'Ordinary PHREEQC input: a `SOLUTION`, and anything PHREEQC should do to it first, such as `EQUILIBRIUM_PHASES`, `REACTION` or `MIX`. The water of its last calculation is the one written. **Open…** reads a PHREEQC input file; **An example water** puts in a granitic groundwater made of round numbers.' },
        { heading: 'Keep in mind', text: 'The model text is replaced, as an example replaces it. Concentrations are molalities, so rate constants you add must use the same unit. The constants belong to this water’s ionic strength; the PHREEQC tab says how far a run moves from it.' },
      ],
      more: more('A water from PHREEQC', 'help-phreeqc-water'),
    }),

    'pq:database': () => ({
      kicker: 'PHREEQC', title: 'Database',
      lead: 'Where PHREEQC takes its species, their reactions and constants, the activity model and the phases from.',
      facts: [
        ['In use', pqDatabase() ? `${pqDatabase().name}, opened this visit` : 'phreeqc.dat, which comes with the page'],
        ['Opened this visit', pq.opened.size ? someOf([...pq.opened.keys()], 6) : 'none'],
      ],
      sections: [
        { text: '**phreeqc.dat** is the database that comes with PHREEQC 3.8.6, unchanged.' },
        { text: '**Open a database…** reads another, such as `llnl.dat`, `wateq4f.dat`, `minteq.v4.dat` or a project’s own, and PHREEQC reads it at once and says whether it can. It is used for this visit only: a database is never stored in the browser, and one opened last time is named until it is opened again.' },
        { text: 'The choice is shared by the panel on the Model tab, the PHREEQC tab and the Batch tab: one database for all of them.' },
      ],
      more: more('PHREEQC in the page', 'help-phreeqc'),
    }),

    'pq:floor': () => ({
      kicker: 'PHREEQC', title: 'Leave out species below',
      lead: 'Species PHREEQC finds at less than this many mol/kgw are left out of the model. That keeps a few thousand vanishing complexes from a large database out of the text.',
      facts: [['Default', '1e-20 mol/kgw'], ['Now', $('rtmPqFloor').value || '(empty)']],
      sections: [
        { text: 'A species below the floor is still kept when a relation that is kept needs it, so that every relation written is whole. The report says how many those were, and the largest species left out.' },
        { text: '0 keeps every species PHREEQC lists.' },
      ],
      more: more('A water from PHREEQC', 'help-phreeqc-water'),
    }),

    'pq:activity': () => ({
      kicker: 'PHREEQC', title: 'Activity coefficients',
      lead: 'PHREEQC holds its relations between activities. This says how the model written from the water holds them.',
      facts: [['Default', 'following the ionic strength']],
      sections: [{ choices: [
        ['following the ionic strength', 'The relations hold between activities, as PHREEQC’s do, and each species’ activity coefficient follows the ionic strength of its cell as the run goes on: `ACTIVITY = debye-huckel` at the water’s `TEMPERATURE`, by the database’s `-gamma` (`a=` and `b=`) where it gives one and Davies for any other ion; with a SIT database `ACTIVITY = sit`, the database’s interaction coefficients between the species written in `<SIT>`; with a Pitzer database `ACTIVITY = pitzer`, its parameters between them in `<PITZER>`, each with its terms in the temperature; with an LLNL database (`llnl.dat`) `ACTIVITY = llnl`, each species’ `-llnl_gamma` as `a=` and the database’s tables in `<LLNL>`. Each relation is written with its water and the database’s own log K, as it goes with temperature, and the comment on it gives the conditional log K at this water.', pq.act === 'follow'],
        ['fixed at this water', 'Each log K is conditional: the activity coefficients at this water, and the activity of water, are folded into it, and the relations hold between concentrations. Exact at this water; a run that moves the ionic strength moves away from it, and the PHREEQC tab says how far. The database’s temperature terms stay with it, and the coefficients folded in are this water’s at any temperature.', pq.act === 'fixed'],
      ] }, { heading: 'Keep in mind', text: 'Following costs a little: one ionic strength a cell each time the rates are worked out, and a fuller Jacobian within a cell. Under SIT each coefficient reads the species it is paired with as well, so more again, and under Pitzer every solute of its cell, so a cell is speciated whole. An isotope database’s forms of water, `iso.dat`’s HDO, D2O and H2[18O], are water to PHREEQC (`-activity_water`): following, each is written with `activity_water`, its coefficient the water’s activity times 0.018 as PHREEQC’s is, under Debye–Hückel and LLNL’s model; under SIT and Pitzer such a water is refused, and fixed at this water it starts on PHREEQC’s under any model.' }],
      more: more('A water from PHREEQC', 'help-phreeqc-water'),
    }),

    'pq:minerals': () => ({
      kicker: 'PHREEQC', title: 'Keep the phases at saturation',
      lead: 'Each phase of the input’s EQUILIBRIUM_PHASES becomes a mineral of the model, at the amount PHREEQC left of it, and is held at its saturation index while there is any of it.',
      facts: [['Default', 'off'], ['Needs', 'the equilibria held exactly']],
      sections: [
        { text: 'Off, the phases only prepare the water: calcite and a CO2 pressure put it where it is, and the run starts from that water with no calcite and no gas. On, they stay: calcite dissolves as acid comes in and precipitates where the water is supersaturated, and a gas holds its partial pressure, as EQUILIBRIUM_PHASES do in PHREEQC.' },
        { text: 'Each is written as `mineral` on its species line, at its amount per kilogram of water, with its reaction from the database’s PHASES and its log K at the water’s temperature, plus its saturation index. The run stops where one dissolves away or precipitates, and says so.' },
        { heading: 'Not carried', text: 'A phase that dissolves with electrons, such as pyrite, unless the valence states are held at one pe; and one whose line says more, such as dissolve_only. The report says which.' },
      ],
      more: more('A water from PHREEQC', 'help-phreeqc-water'),
    }),

    'pq:redox': () => ({
      kicker: 'PHREEQC', title: 'Hold the valence states at one pe',
      lead: 'Each species the database writes with electrons is tied to the electron, `e-`, by that reaction, so that every couple in the water is in equilibrium at one pe, as PHREEQC has them.',
      facts: [['Default', 'on'], ['Needs', 'the equilibria held exactly']],
      sections: [
        { text: 'On, the text gets `e- electron` and a relation such as `Fe+2 <=> Fe+3 + e-` for each species of another valence state, with the database’s own log K. The electron is no amount: the run works out its activity, 10^-pe, in every cell from the electrons the couples hold between them, so an oxidant that arrives, or a reductant that runs out, moves every couple together. A phase that dissolves with electrons, such as pyrite, can then be kept at saturation.' },
        { text: 'A water PHREEQC was given as an analysis keeps the valence states it was given, whatever its pe says: sulfate given, it has no sulfide however reducing it is. PHREEQC’s next step, any reaction, puts every couple on one pe and forms the valence states the water was given none of, and the text is that next step; the report says how far it moved the pe. With **Leave out species below** at 0, every species PHREEQC lists is written, even those it finds none of, such as oxygen in a reducing water: then there is a species for oxygen coming in to arrive as.' },
        { text: 'Off, no relation with electrons is written: each valence state keeps its own total, and electrons move only through the reactions you write, as in a radiolysis model where `e-` is the hydrated electron.' },
      ],
      more: more('Redox: the electron', 'help-redox'),
    }),

    'pq:hold': () => ({
      kicker: 'PHREEQC', title: 'The equilibria during the run',
      lead: 'Every relation written puts the start on equilibrium. This says what keeps it there while the run goes on.',
      facts: pq.eq === 'pairs'
        ? [['Relaxing at', `${$('rtmPqRelax').value || '(empty)'} per second`], ['Default', 'held exactly']]
        : [['Default', 'held exactly']],
      sections: [{ choices: [
        ['held exactly', 'Each relation is an algebraic equation in every cell, all through the run (`EQUILIBRATE = always`). What the relations conserve is integrated, and the species are worked out from it at every step, so the relations hold to rounding wherever the run is read. Only the NDF solves that; Auto hands the model to it.', pq.eq === 'exact'],
        ['held as fast reversible pairs', 'Each relation is a pair of reactions, the backward constant `kb = kf/K`, which pull it back to equilibrium at the rate given. One forward constant for every relation would not do: a water relation and a carbonate relation need constants about thirteen orders apart to move at the same speed. So each gets the **kf** that makes it relax back at that rate, at this water: near equilibrium a relation relaxes at kf times the product of its reactants times the sum of ν²/c over its species, and that is solved for kf. The kf are per second: change `TIME_UNIT` in the text and they have to change with it.', pq.eq === 'pairs'],
        ['on equilibrium at the start only', 'The relations put the start on equilibrium (`EQUILIBRATE = 1`) and nothing more: during the run only the reactions you write move the species.', pq.eq === 'start'],
      ] }, { heading: 'Keep in mind', text: 'A fast pair lags its relation wherever the water changes faster than it relaxes, as it does where a new water comes in; one held exactly does not lag. Faster relaxation closes the gap and costs the solver steps.' }],
      more: more('A water from PHREEQC', 'help-phreeqc-water'),
    }),

    'pq:diffusion': () => ({
      kicker: 'PHREEQC', title: 'Diffusion',
      lead: 'Whether the species written get a diffusion coefficient, `D=` on their lines, for a model that becomes a column.',
      sections: [{ choices: [
        ['none', 'No `D`: the model is a batch, or you add the coefficients in the text.', pq.diff === 'none'],
        ['one coefficient for every species', 'The value given, in m²/s, on every line.', pq.diff === 'one'],
        ['each species its own', 'The tracer diffusion coefficient the database gives each species (`-dw`); a species without one gets none.', pq.diff === 'dw'],
      ] }, { heading: 'Keep in mind', text: 'With each species its own coefficient the text also says `DIFFUSION = nernst-planck`: the ions are coupled so that no current flows, and the water stays neutral as they spread. With one coefficient for every species there is nothing to couple. A column from an input\'s `TRANSPORT` takes its coefficients from there: its `-diffusion_coefficient`, or under `-multi_D` each species\' `-dw` times the porosity to the n, coupled, and down the activities.' }],
      more: more('A water from PHREEQC', 'help-phreeqc-water'),
    }),

    'pq:besideT': () => ({
      kicker: 'PHREEQC', title: 'PHREEQC\'s own column, to set beside the run',
      lead: 'For an input with a `TRANSPORT` block: PHREEQC runs that column too, in the page, and its cells go into the model as what was measured, so that the run is drawn and measured against PHREEQC\'s own.',
      facts: [['Now', pq.besideT ? 'ticked: Write the model runs PHREEQC\'s column as well' : 'not ticked']],
      sections: [
        { heading: 'What goes in', list: [
          'Each cell\'s **pH**, its **element totals** — `tot(Ca)`, or the species where the element has one only; with the redox carried, its valence states\' totals, `tot(S(6))` — and its **minerals**, under `<DATA>` at the end of the text, a table in distance for each time. A total PHREEQC\'s cells hold at one value is left out.',
          'The shifts the input punches (`-punch_frequency`), up to **12** of them evenly through, the first and the last always; up to 100 cells a table. Where the input punches one cell only, its water in a table in time, as an effluent is drawn.',
          'A cell of PHREEQC\'s after shift k is read as the model\'s cell of the same number half a time step later, at its centre — the two schemes meet there as the cells are refined. With no flow, at k times the time step. The run goes on half a time step past the last shift (`TEND` moved), so that PHREEQC\'s last cells are read too.',
          'With **KINETICS** in the input, the water of a table in distance is set at the cell\'s downstream face at the shift instead, the run read there between its cells: PHREEQC has carried it as many cells as it has reacted time steps, half a time step longer than the cell\'s own water, and what a rate makes on the way is measured against as much of it. Its minerals, which stay in the cell, in tables of their own at the centre.',
          'Stagnant cells of one layer, where punched, under `layer = 1`.',
          'PHREEQC runs the input to the **END** of the TRANSPORT\'s own part: what the input does after it, which the model does not carry — a pulse of another water, the first water back after it — is not in the tables either.',
        ] },
        { heading: 'Then', list: [
          '**Run**: the points are drawn beside the run, Against distance and Against time; Against distance a table at a time shown under Times in that line\'s colour, the others faint.',
          '**Fit, Show: the run against what was measured, one to one**: each column\'s bias, spread and **Nash–Sutcliffe efficiency**, which is 1 where the two are the same. A mineral whose amount hardly changes — calcite in excess — has a small one however close: its values do not vary.',
          'It takes PHREEQC as long as the input takes it: about 20 s for 160 cells over 192 shifts.',
        ] },
      ],
      more: more('Against PHREEQC\'s own transport', 'help-phreeqc-transport'),
    }),

    'pq:besideP': () => ({
      kicker: 'PHREEQC', title: 'PHREEQC\'s own steps along the path, to set beside the run',
      lead: 'For an input whose last calculation adds a `REACTION` in steps, or heats or cools the water along a `REACTION_TEMPERATURE`: PHREEQC runs that path too, in the page, and its steps go into the model as what was measured, so that the run is drawn and measured against PHREEQC\'s own.',
      facts: [['Now', pq.besideP ? 'ticked: Write the model runs PHREEQC\'s path as well' : 'not ticked']],
      sections: [
        { heading: 'What goes in', list: [
          'Each step\'s **pH**, its **element totals** — `tot(Ca)`, or the species where the element has one only; with the redox carried, its valence states\' totals, `tot(S(6))` — its **minerals**, the **gases** of a gas phase and the **members** of a solid solution, under `<DATA>` at the end of the text, a table in time.',
          'Each step at the clock the run has when it has added as much: the run adds the reactants at a mole, a millimole or a micromole of reaction to each 1 on its clock, as the input writes its steps, so the clock counts what has gone in, and the charts say so (`CLOCK`). Along a temperature, the run heats or cools the water a degree to each 1 on its clock from the first step\'s, so the clock counts the degrees.',
          'The totals as PHREEQC has them, per kilogram of its water, which a reaction may change a little; the minerals, gases and members per kilogram of the water the path starts with. A total PHREEQC\'s steps hold at one value is left out. Up to 200 steps, evenly through.',
        ] },
        { heading: 'Then', list: [
          '**Run**: the points are drawn beside the run, Against time.',
          '**Fit, Show: the run against what was measured, one to one**: each column\'s bias, spread and **Nash–Sutcliffe efficiency**, which is 1 where the two are the same.',
        ] },
      ],
      more: more('A path', 'help-phreeqc-path'),
    }),

    'pane:phreeqc': () => ({
      kicker: 'Tab', title: 'PHREEQC',
      lead: 'The run, seen through PHREEQC: every stored water is given to PHREEQC, which speciates it with its own constants, activity model and ion pairs.',
      facts: [
        ['Database', pqDatabase() ? pqDatabase().name : 'phreeqc.dat'],
        ['Waters', pq.view ? `${pq.view.report.waters.toLocaleString()} in the last look` : 'none looked at yet'],
      ],
      sections: [
        { heading: 'What PHREEQC is given', list: [
          'Each species of the run that the database has, under the same name or the renamed one, counted into the element totals PHREEQC takes: `HCO3-` into C(4), `H2` twice into H(0), `(UO2)2(OH)2+2` twice into U(6).',
          'The pH, walked until PHREEQC’s molality of H+ is the run’s [H+].',
          'A mineral, an exchanger or a surface of the model, the species on them, and a gas, are not part of the water: a mineral is listed with the phases, an exchanger or a surface is looked at whole, and a gas against the pressure the water holds it at.',
          'Left out, and listed: water; rtm.html’s `e-`, which is the hydrated electron and not PHREEQC’s; radicals and anything else the database lacks.',
          'The temperature the model was written at, read from the top of its text; 25 °C for a model that does not say.',
          '**fill in from the water** (off unless ticked): the water in the panel on the Model tab gives the temperature, and any element the model does not carry at all, such as a background electrolyte, held at its totals. A model written from a water carries all of them already; this is for one that leaves its counter-ions out. A water PHREEQC will not take is said, and left out.',
        ] },
        { heading: 'What comes back', list: [
          'The pH as an activity, and the saturation index of every phase that comes within 3 of saturation, or of the **Phases** named, drawn against time for one cell or, under **Show**, against distance at one of the times looked at. The CSV holds every cell and the ionic strength, the charge balance and the activity of water as well.',
          'Which phases are supersaturated anywhere, and where and when.',
          'How far the activity coefficients of the model’s own equilibria moved along the run, in log K. That is how far constants made for the start have gone wrong; a model with `ACTIVITY` follows them, and then it says how close its own stay to PHREEQC’s.',
          'Each mineral of the model: the saturation index PHREEQC finds where the model has some of it, and where it has none.',
          'An exchanger or a surface of the model: how close what the run has on it is to what PHREEQC loads onto one of the same sites from the same water. The electron: how close the run’s valence states are to PHREEQC’s at the run’s pe. A gas phase: how close each gas’s partial pressure in the run, its fugacity for a real gas, is to the pressure PHREEQC finds the water holds it at.',
          'A water that is far from neutral, which usually means the model leaves out a counter-ion.',
        ] },
        { heading: 'Settings', text: '**Times per cell**: at most this many stored times, spread over the run (0 reads them all). **Cells**: a list such as `0, 5, 10-19`, or empty for all.' },
        exportSection(['**CSV**: every water looked at, a row each: its time, cell and layer, its ionic strength, pH, −log m(H+), charge balance and a(H2O), and the saturation index of each phase.', SAVE_HTML], true),
      ],
      more: more('A run through PHREEQC', 'help-phreeqc-run'),
    }),

    'pq:inverse': () => ({
      kicker: 'PHREEQC', title: 'Inverse models',
      lead: 'PHREEQC\'s INVERSE_MODELING between two waters of the run: which phases, dissolving or forming, make the one of the other, every element of the waters balanced to the uncertainty given.',
      facts: [['Found', pq.invResult ? `${pq.invResult.models.length} model${pq.invResult.models.length === 1 ? '' : 's'} the last time` : 'none looked for yet']],
      sections: [
        { heading: 'The waters', list: [
          '**from**, **to**: the water flowing in at the left, or a cell of the column, **at** **start**, **end** or a time such as `2 d` — the stored point nearest it.',
          'Each is given to PHREEQC as a look through PHREEQC gives it: its element totals, its pe and temperature, the pH walked until PHREEQC’s H+ is the run’s.',
        ] },
        { heading: 'The models', list: [
          '**with**: the database’s phases that may dissolve or form, as `Calcite, Gypsum, CO2(g)`; one followed by `dissolve` or `precipitate` goes that way only. Empty: the model’s own minerals and gases.',
          '**uncertainty**: how far each total may move, a fraction of it: 0.05 is 5 %. Every element of the waters is balanced, but H and O. The water a mineral brings, gypsum\'s, is not counted: each water of a run is a kilogram of water.',
          '**ranges**: how far each transfer can go in any model the uncertainty allows. **minimal models only**: none whose work a smaller set of the phases does.',
        ] },
        { heading: 'What comes back', list: [
          'Each model’s mole transfers as bars, dissolving above zero, the ranges as whiskers; and a table of each, with the adjustments PHREEQC made and its three measures of misfit. To four figures, as PHREEQC prints them.',
        ] },
        exportSection(['**CSV**: every number of every model.', SAVE_HTML], true),
      ],
      more: more('Inverse models through PHREEQC', 'help-phreeqc-inverse'),
    }),

    'pq:batch': () => ({
      kicker: 'PHREEQC', title: 'A batch over a table of waters',
      lead: 'One PHREEQC input run for every row of a table: each {name} in it the row\'s value in the column of that name, the selected output kept row by row.',
      facts: [['Table', pq.batchTable ? `${pq.batchTable.name}, ${pq.batchTable.rows.length.toLocaleString()} row${pq.batchTable.rows.length === 1 ? '' : 's'}` : 'none opened yet'],
        ['Last batch', pq.batchResult ? batchFact(pq.batchResult) : 'none run yet']],
      sections: [
        { heading: 'The table', list: [
          '**Open a table…**: CSV, or an Excel workbook, a water a row and the columns\' names in the first row with anything in it; **Sheet** chooses among a workbook\'s sheets. Read for this visit, never stored or sent anywhere.',
          '**Rows**: all, or a list such as `1-100, 205` of the table\'s rows, to try a few before the rest.',
          '**Waters**: **each in turn**, every row asked for; or **drawn at random**, as the Simple Functions draw them -- see Realisations.',
          '**Solids**: none, or a list such as `Calcite, Gypsum`: each row then runs once for each, in turn, `{solid}` in the input the solid -- see Several solids.',
        ] },
        { heading: 'The input', list: [
          'PHREEQC input as PHREEQC takes it, with the database chosen -- one choice with the PHREEQC tab and the panel: a `SOLUTION`, and whatever PHREEQC should do with it -- `EQUILIBRIUM_PHASES`, `REACTION`, `PHASES` and `NAMED_EXPRESSIONS` of its own.',
          '`{name}`: the row\'s value in the column of that name, as the table has it, `{pH}` or `{[Ca]tot (m)}`. A name the table has no column for is said before anything runs; one after a `#`, in a comment, is not asked for.',
          '`SELECTED_OUTPUT`: what to keep of each row\'s run, its `-totals`, `-pH` and the like, or a `USER_PUNCH`; the last row it gives is kept. A table opened with the box empty starts it: a `SOLUTION` with `pH` where the table has it, every other column below, commented, to take or leave.',
          '**Open an input…**, **Save the input…**: the input as a file, its settings above it as comments -- `# Solids: Calcite, Gypsum`, `# Draws: 100` -- so that it is PHREEQC input still. Opened, they fill their fields, any it does not give left empty; the table and the database it was saved with are said where they are not the ones open.',
        ] },
        { heading: 'What comes back', list: [
          'Every row runs on a clean slate (`DELETE -all` first), so nothing one row saved is there for the next; a row PHREEQC refuses keeps the first line of what it said, and the rest go on.',
          'The first 100 rows as a table; **Stop** ends it once the parts running are done, keeping every part done.',
          'The parts run on as many copies of PHREEQC at once as the computer has cores to spare, at most eight, the status saying how many; what comes back is the same however many, only sooner.',
        ] },
        { heading: 'Several solids', list: [
          'With solids listed, `{solid}` in the input is each in turn, as `{solid} 0 10` under `EQUILIBRIUM_PHASES`: each row runs once for each solid; a column of the table named solid is then not used.',
          '**Lowest in**: for each row, the run with the lowest value in that column of the selected output, and the solid that gave it -- the least that stays dissolved with whichever solid holds it lowest. Unless another is chosen, the first total of an element.',
          'Above the rows, each solid: in how many rows it was the lowest, how many of its runs PHREEQC refused, and what it said first. A row with a solid refused names it, for the lowest is then of the others.',
          'Several elements at once: a list for each, `Ba: Barite, Witherite; Sr: Celestite, Strontianite`. Each element\'s lowest is kept in its total, `Ba(mol/kgw)`, among its own solids only -- another\'s leave it where it was -- so the input\'s `-totals` must give each. The table has every element\'s lowest and the solid that gave it; **Spread of** chooses whose spread is drawn.',
        ] },
        { heading: 'Uncertain values', list: [
          '**Uncertain**: none, or values to draw at random, each a name, how it varies and its numbers, apart by semicolons: `dU normal 0 0.5` (a mean and a standard deviation), `dU uniform -1 1` (the least and the most), `dU triangular -1 0 0.5` (the least, the likeliest and the most).',
          'Each is a `{name}` in the input, where the value drawn goes: in a `log_k`, or a named expression\'s `log_k` that `-add_logk` adds. A name the input has not, or that the table has as a column, is said before anything runs.',
          '**Draws**: with the waters each in turn, how many times each row runs, 10 unless said, each time with values drawn afresh; with solids, every solid of a draw has the same values. **Seed**: 1 unless said; the same seed draws the same values again, a row\'s the same whichever other rows run.',
          'Each draw keeps the values it drew, in the table and in what Export saves; the spread is over every row\'s every draw.',
        ] },
        { heading: 'Realisations', list: [
          'With **Waters** drawn at random, the batch runs **Realisations**, as many as the rows asked for unless said: each takes a water at random from those rows, with replacement, and draws its values afresh -- as the Simple Functions drew them for SR-Site and the PSAR.',
          'Each by a Latin hypercube over the realisations, as @Risk drew them: the shares 0 to 1 cut into as many strata as realisations, every stratum taken once, in an order of its own for the water and for each value, a point at random in it. With as many realisations as rows, every water is taken once.',
          '**Seed** draws the same waters and values again; a realisation\'s are the same whichever others run. The table has the realisation, the row it took and its values; the spread is over the realisations.',
        ] },
        { heading: 'Every element at a glance', list: [
          'With solids listed for two elements or more, above the spread: each element\'s lowest of every row, draw or realisation in one box plot, on a log axis -- the box from the 25th to the 75th percentile, the median in it, the whiskers from the 5th to the 95th, the smallest and the largest marked -- the batch kept grey beside.',
          'Under it a table of the same numbers, the solids that held each element lowest and in what share, and the share above a line: **share above**, 0.01 mol/kgw unless said, the Simple Functions\' line for an element its solubility does not limit, drawn across the plot.',
          'A box or a row clicked draws that element\'s spread below. Export has the plot as SVG, PNG or a page under Every element; the workbook has the table on a sheet of its own; MATLAB (CSOL) every element\'s lowest of every unit, as SR-Site\'s and the PSAR\'s files.',
        ] },
        { heading: 'The spread over the waters', list: [
          'A chart of the column chosen -- **Lowest in**, or **Spread of** without solids -- a step for each water, or each draw of a water: for each value, the share at or below it. On a log axis where the values are all above nought and span a factor of ten or more.',
          'The median and the 95th percentile marked; beside the chart, the number of waters, the smallest, the 5th percentile, the median, the 95th percentile and the largest. A percentile lies between the two nearest values, as Excel\'s PERCENTILE.INC and NumPy\'s percentile put it.',
          'A row PHREEQC refused, or whose run gives no number there, is left out, and counted.',
          '**Show**: the share at or below each value, the share above it (an exceedance curve), or a histogram of the values\' logarithms, a tenth of a decade a bar -- with solids, a bar a solid, stacked.',
          '**fitted, normal and skew-normal**: the two distributions of the logarithms that fit the values best, by maximum likelihood as SimpleFunctions.html fits them, dashed and dotted over the chart; under the numbers, the normal\'s mean and standard deviation, the skew-normal\'s ξ, ω and α, and the better of the two by Akaike\'s criterion.',
        ] },
        { heading: 'Beside a reference', list: [
          '**Open a reference…**: a file of values set beside the batch as a batch kept is, grey -- MATLAB (a struct array as SR-Site\'s and the PSAR\'s CSOL, a struct of vectors, or vectors), CSV or Excel (a column each, named as an element or as a column of the batch, as a batch saved as CSV has them), or HDF5 (a dataset an element). For the visit, in place of a batch kept; **Forget it** lets it go.',
          'With a batch kept or a reference beside, the two-sample Kolmogorov–Smirnov distance D between them and its p-value: under the spread\'s numbers, and for each element in Every element. Two samples of one distribution, 7,000 a side, give D below about 0.02.',
        ] },
        { heading: 'What carries the spread', list: [
          'Under the spread, for its column: Spearman\'s rank correlation of each value drawn, and of each column of the table that varies -- a property of the water -- with it over the rows, draws or realisations, the largest in size as bars, **the** 10, 15, 30 or all; a value drawn in one colour, a column of the table in another. Within ±2/√n, dotted, is what chance alone gives.',
          'With the realisations of one water -- **Rows** that row, **Waters** drawn at random -- the values drawn alone: what carries the spread for that water.',
          'Export has the bars under What carries the spread; the workbook every input\'s ρ with every element, on a sheet of its own.',
        ] },
        { heading: 'A map', list: [
          'Where the table has columns of places, each water at its place -- **Map over** two of the table\'s columns, those named X and Y unless others are chosen, — for none -- coloured by its result on one hue, light to dark (dark to light on the dark page), the key beside it, logarithmic where the values span a factor of ten or more.',
          'With draws, each water\'s colour is the median of its draws, and a click looks at the draw nearest it. Two columns named as places keep the same scale both ways. Export has it as SVG, PNG or a page, under The map.',
        ] },
        { heading: 'A batch kept beside', list: [
          '**Keep this batch**: kept for the visit, and the next batch you run drawn beside it -- the kept spread\'s curve grey behind the new one, its numbers in a column of their own, its points faint behind in the chart against a column -- where it has a result in the same column.',
          'The line under the bar says what is kept; **Forget it** lets it go. The workbook has the kept batch\'s table, input and spread too.',
        ] },
        { heading: 'One water in full', list: [
          'A row of the table, or a point of either chart, clicked: that water is run again -- the input as the batch filled it, the same draw, with solids the solid that gave the lowest -- and PHREEQC\'s whole output for it shown: its species with their molalities and activities, its saturation indices, what each phase did.',
          'Where every run of it was refused, the first, and what PHREEQC said with the input as filled. **Save as text…** keeps it; **Close** puts it away. Only with the database the batch ran with.',
        ] },
        { heading: 'Against a column', list: [
          'Under the spread, the same result against something else, a point for each water or draw: **against** a column of the table with numbers in it, a value drawn, or another of PHREEQC\'s columns, of the run kept.',
          'With solids, a colour for each solid, in the order they are listed, the legend naming them. Each axis is logarithmic where its values are all above nought and span a factor of ten or more.',
          'Unless another is chosen, a value drawn, else the table\'s pH, else its first column. A point with no number for either is left out, and the note under the chart counts them.',
        ] },
        exportSection(['**Report**: the batch as one page that opens in any browser -- what was run (the table, rows, database, PHREEQC\'s version, solids, values drawn, the input in full, the batch kept), the spread\'s numbers, the solids and the rows, and the charts, live.',
          '**CSV**: every row, with the table\'s values the input asked for, what PHREEQC gave, and what it said where it refused; with solids, each row\'s lowest and the solid that gave it.',
          '**CSV, every run**: with solids, each row with each solid.',
          '**Excel**: the same, a sheet each, the spread\'s numbers on one, and the input on a sheet of its own.',
          '**MATLAB (CSOL)**, with solids listed for each element: the file SR-Site and the PSAR kept their solubility limits in -- a struct array CSOL(1×N), a row, draw or realisation each, one field per element, its lowest in mol/kgw; NaN where it has no number, the status line counting them. **as SR-Site\'s**: the elements those files gave no limit too, Ac, C, Ca, Cd, Cl, Cs, Eu, H, I, Mo and Rn, at 1e17. SimpleFunctions.html\'s Compare tab reads it.',
          '**SVG**, **PNG**: the spread\'s chart as it is drawn; **HTML**: the chart, live, as a page of its own, the input under it.',
          'The chart against a column and the map, each the same, under headings of their own.']),
      ],
      more: more('A batch over a table of waters', 'help-phreeqc-batch'),
    }),

    'pq:mix': () => {
      const X = self.RtmMix;
      const ref = X && pq.mix.refs.trim() ? X.readReference(...mixReferenceTable(pq.mix.refs)) : null;
      const b = pq.batchRebuilt;
      return {
        kicker: 'Batch', title: 'The waters rebuilt from reference waters',
        lead: 'Each water of the batch\'s table taken as a mixture of a few reference waters, each with all it has: its shares fitted to what both tables have, the reference waters mixed in those shares in PHREEQC, each mixture brought to the phases asked for -- and the batch then runs on whole waters.',
        facts: [['Reference waters', ref ? (ref.error ? ref.error : ref.waters.map((w) => w.name).join(', ')) : 'none given yet'],
          ['Fitted on', pq.mix.fit || 'what both tables have, unless said'],
          ['Then', `${pq.mix.phases || 'nothing'}${pq.mix.temp ? ` at ${pq.mix.temp} °C` : ''}`],
          ['The batch on', b ? (pq.batchTable === b.rebuilt ? 'the rebuilt waters' : 'the table as opened') : 'the table as opened']],
        sections: [
          { heading: 'The reference waters', list: [
            'A row each, the names in the first: its **name**, **pH**, **pe** and **temp** (°C, 25 unless given), then what it has in mol/kgw, each column named as PHREEQC names it in a SOLUTION -- Ca, Cl, S(6), S(-2), C(4), Fe(2) -- or as the Simple Functions\' columns are, [Ca]tot (m). Written in the box, CSV or tab between, or opened from a CSV file or an Excel workbook\'s first sheet. Two at least, eight at most.',
            'They go into PHREEQC as written, each a SOLUTION of its own: a constituent the database names otherwise -- C(+4) in some, C(4) in others -- is refused there, and the report says so.',
          ] },
          { heading: 'The shares', list: [
            'For each row, a share of each reference water, none below nought, all summing to one: the mixture nearest the row on what the shares are fitted on, in the weighted relative misfit -- every subset of the reference waters tried free, the best of those whose shares are all at least nought, which is the least-squares mixture exactly.',
            '**Fit the shares on** says what with: Cl, Na, Ca, SO4 and HCO3 at a third of the weight unless said, of those both tables have; a table\'s column is found by what it is of, [SO4-2]tot (m) for SO4. Carbonate is weighted less: reactions move it, and a table may give the free HCO3- where the reference waters give the total.',
            'A row with nothing of any of them has no shares, and is left as it is.',
          ] },
          { heading: 'The mixture', list: [
            'In PHREEQC, with the batch\'s database: the reference waters, their MIX in the row\'s shares, then, at the temperature given, each phase brought to saturation (or to the SI given after its name) with 10 mol of it there to dissolve or form -- Calcite unless said. The batch\'s lanes run it, as many PHREEQCs at once as the batch uses.',
          ] },
          { heading: 'What comes out', list: [
            'A table, which the batch then runs on: the table\'s own columns that are no constituent (a place, a name), then the Simple Functions\' -- pH, Eh (mV), I (m), [HCO3-] (m), [SO4-2]tot (m), [Cl]tot (m), [Ca]tot (m), [Mg]tot (m), [Na]tot (m), [K]tot (m), [Fe]tot (m), [Si]tot (m), of those the reference waters have -- then every other element\'s total and each valence state\'s, the pe, the shares, the misfit and each phase\'s saturation index.',
            'The Simple Functions\' menu takes it as it is: Version A reads each water\'s own Eh and iron. **Use the table as opened** puts the batch back on the table, **Use the rebuilt waters** on the rebuilt one again; **Save the rebuilt waters…** keeps them as CSV.',
            'The report says how well each water is a mixture of them, the shares, how near the rebuilt water is to the table\'s own on what was fitted and the pH, and its Eh.',
          ] },
        ],
        more: more('The waters rebuilt from reference waters', 'help-phreeqc-mix'),
      };
    },

    'pq:mixFit': () => ({
      kicker: 'Batch', title: 'Fit the shares on',
      lead: 'What each row\'s shares of the reference waters are fitted to: constituents both tables have, each with its weight, 1 unless given.',
      facts: [['Now', pq.mix.fit || 'unless said, what both tables have']],
      sections: [
        { heading: 'Written as', list: [
          '"Cl, Na, Ca, SO4, HCO3 0.3": a constituent and its weight, commas between. A constituent is named as PHREEQC names it (Cl, S(6), C(4)) or as SO4 for sulphate and HCO3 for carbonate.',
          'Each is found in the reference waters by its name, and in the batch\'s table by what a column is of: Cl in [Cl]tot (m), SO4 in [SO4-2]tot (m).',
          'Unless said: Cl, Br, Na, K, Ca, Mg, SO4 and HCO3 at 0.3, of those both tables have.',
        ] },
        { heading: 'What to fit on', list: [
          'What mixing alone moves -- chloride, bromide -- fixes the shares best; sodium, calcium and sulphate, which exchange, calcite and sulphate reduction move a little, next; carbonate least.',
          'With fewer constituents than reference waters less one, the shares are not fixed by them: one way among many is taken.',
        ] },
      ],
      more: more('The waters rebuilt from reference waters', 'help-phreeqc-mix'),
    }),

    'pq:mixPhases': () => ({
      kicker: 'Batch', title: 'Then bring each mixture to',
      lead: 'The phases each mixture is brought to after mixing, at the temperature given: a mixture of waters each at saturation need not be.',
      facts: [['Now', `${pq.mix.phases || 'nothing'}${pq.mix.temp ? ` at ${pq.mix.temp} °C` : ''}`]],
      sections: [
        { heading: 'Written as', list: [
          '"Calcite, Quartz -0.2": a phase as the database names it, and the saturation index to bring it to, 0 unless given. Each has 10 mol there, to dissolve or form; nothing for the mixture as it is.',
          '**at**: the temperature the mixture is brought to them at, °C; nothing for its own, the reference waters\' mixed.',
        ] },
      ],
      more: more('The waters rebuilt from reference waters', 'help-phreeqc-mix'),
    }),

    'pq:batchSf': () => ({
      kicker: 'Batch', title: 'The Simple Functions on PHREEQC',
      lead: 'SKB\'s Simple Functions -- the solubility limits of 20 elements that SimpleFunctions.html calculates -- run through PHREEQC from that page\'s own data: the menu sets the whole batch up, and Run runs it.',
      facts: [['Database', `${SF_DB_NAME}${pq.opened.has(SF_DB_NAME) ? ', opened' : ', made when first asked for'}`],
        ['Data', 'SR-Site: 158 species and 48 solids of 20 elements'],
        ['Ticked', listOf([sfChoices().pHm && 'the pH as a concentration', sfChoices().kept && 'the water kept as it is'].filter(Boolean))
          || 'neither: PHREEQC\'s own ways']],
      sections: [
        { heading: 'What the menu sets up', list: [
          '**The database**: phreeqc.dat with the Simple Functions\' species and solids put in, every constant theirs to the last digit; chosen for the batch, the PHREEQC tab and the panel alike, and made again on the next visit.',
          '**The input**, Version B or A, below. **Solids**: each element\'s candidates, its lowest kept, as the Simple Functions keep it.',
          '**Uncertain**, with the constants drawn: every constant of the 20 elements drawn normal about its value, its ± two standard deviations, as the Simple Functions draw them; **Waters** drawn at random, a realisation a water unless **Realisations** says otherwise, the water and the constants by Latin hypercube, as SR-Site and the PSAR drew them. The major ions keep phreeqc.dat\'s constants, undrawn.',
          '**The table**: the one open, where it has the columns, named as the Simple Functions read them -- pH, Eh (mV), [HCO3-] (m), [Ca]tot (m) and the like; with none open, their reference waters, which **Their reference waters** opens too. **Rows** then asks for those with every value the version needs.',
        ] },
        { heading: 'Version B and Version A', list: [
          '**Version B**: each water first conditioned with goethite and magnetite at its own pH, its free HCO3- held at the table\'s; then each solid in turn with them, the pH held. Conditioning dissolves iron, the more the lower the pH: below pH 7 tenths of a mole, the ionic strength 1 or more, which the Simple Functions do not count.',
          '**Version A**: each water at its own pH and Eh, with the table\'s iron; then each solid in turn, the pH and the Eh held.',
        ] },
        { heading: 'As the Simple Functions take it', list: [
          'No methane and no sulfide; calcite and siderite never form; the free HCO3- the table gives held, not the total. Mg and K go in as themselves where the table has them; the Simple Functions add Mg to Ca.',
          'Each solid offered as 0.02 mol to a kilogram of water, twice the Simple Functions\' line between a solubility limit and none (0.01 mol/kgw): a solid that dissolves completely gives its element 0.02 mol/kgw for each atom of it in its formula, above the line, so that Every element\'s share above 0.01 is the share not solubility limited.',
        ] },
        { heading: 'As the Simple Functions do, where ticked', list: [
          '**The pH as a concentration**: [H+] = 10^-pH, as the Simple Functions read the pH; PHREEQC reads it as a pH meter does, as the activity of H+, a tenth of a unit apart in a saline water. Nickel, whose solid dissolves with [H+] squared, comes out some 0.2 log units lower ticked.',
          '**The water kept as it is**: no solid dissolves; a trace of the solid (1e-12 mol) goes into the water, and its limit is the total that would saturate the water with it, from its saturation index. Unticked, a dissolving solid brings its own sulphate or carbonate into the water: strontium 0.1 to 0.5 log units lower.',
          'With both, every element\'s median within 0.06 log units of SimpleFunctions.html on the reference waters; left in Version B, the conditioning\'s iron and acid at a low pH. A tick writes the batch\'s input again at once while it is as the menu set it up.',
        ] },
        { heading: 'Where PHREEQC differs', list: [
          'Its activity model and its own species of the major ions, and every mass balance: a dissolving solid changes the water it dissolves in. On the reference waters the two agree within 0.3 log units in 156 of 159 results, apart from the three most saline, for which neither activity model is made.',
          'The pH is held with hydrochloric acid, added or taken out. A run whose pH could not be held gives no totals, so that it is never the lowest; PHREEQC refuses some solids that dissolve away, as elemental selenium, and in Version B the cement pore water, at pH 12.5 with no acid in it to take out.',
        ] },
        { heading: 'For the transport calculations', list: [
          '**Export, MATLAB (CSOL)**: the realisations as SR-Site and the PSAR kept them, a struct array CSOL(1×N) with each element\'s lowest in mol/kgw; **as SR-Site\'s** adds the elements they gave no limit, at 1e17. SimpleFunctions.html\'s Compare tab reads the file, element by element against its own run, with the Kolmogorov–Smirnov distance.',
        ] },
      ],
      more: more('The Simple Functions on PHREEQC', 'help-phreeqc-sf'),
    }),

    'pane:jacobian': {
      kicker: 'Tab', title: 'Jacobian',
      lead: 'The sparsity pattern of the matrix the solver factorises, and what Check Jacobian found.',
      facts: [['Picture', '200 to 620 pixels square'], ['Listed', 'up to 10 disagreements for each state checked']],
      sections: [
        { heading: 'The pattern', text: 'Every entry the rate laws and the transport put in the Jacobian: the chemistry of each cell in the accent colour, and in the text colour the couplings between cells, the thin diagonals beside the blocks. The state is ordered cell by cell, so the matrix is banded. The caption says how much of one cell’s block is filled.' },
        { heading: 'Check Jacobian', text: 'The button under Run compares the analytic Jacobian with a central difference, at the starting state and again with every species that starts at zero set to between 1e-9 and 5e-9, so that rate laws which vanish at the start are tested too. An entry far below the largest in its column cannot be measured by a difference at all; those are counted apart rather than called wrong.' },
      ],
      more: more('The Jacobian', 'help-jacobian'),
    },
  };

  // What the files after this one use of it.
  Object.assign(ui, {
    TOPICS,
  });
}(RtmUI));
