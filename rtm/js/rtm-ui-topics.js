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
    $, listOf, someOf, state, SOLVER_DEFAULTS, worksInline, timesOf, textUnit, fmtTime,
    // rtm-ui-solver.js
    solverNow, tendGiven, methodLabel,
    // rtm-ui-pq.js
    pq, pqFileSaid, pqDatabase,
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
    // The first entry is one of the others, the one nobody has chosen.
    const ids = menu.map((o) => o.value).filter(Boolean);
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
  const runTend = () => tendGiven() || (state.compiled ? state.compiled.settings.TEND : null);
  /** A time of the text's, in its unit. */
  const textTime = (t) => timesOf(state.compiled, () => fmtTime(t));

  // A chart saved as a page, and the report that it can be in, the same on every chart's (i).
  const SAVE_PAGES = ['**HTML**: the chart as a page of its own, with the model text under it. It opens in any browser, without the internet.',
    '**Report…**: the model, its charts with their numbers, how it was solved and the text as one document, to print, to save as a PDF or to send.'];
  /** A chart as a picture, the same on every chart's (i): what it is like, its size as it is chosen, and where that is done. */
  const savePictures = () => {
    const { width, type, dpi } = state.figure;
    return `**SVG**, **PNG**: the chart as a figure for a report, on white whatever the page looks like, ${width} cm wide, its type ${type} points, a PNG at ${dpi} dots per inch. **Copy the picture** puts it on the clipboard. **Figure…** shows it as it will be, and sets its size, its type and its title.`;
  };
  /** What can be done to a run's chart by hand, in the (i) of its tab; `names`, where there are curves to take out. */
  const byHand = (names = true) => ({ heading: 'The chart', text:
    `Drag over a part of it to see that part alone. **Whole chart**, on it meanwhile, or a double click gives all of it back.${names
      ? ' Click a name under it to take that curve out, or to bring it back. Double-click the name to see that curve alone.' : ''} It stays so when the model is run again.` });
  /** A tab's Export menu in its (i): what each of its formats saves; after, where the menu waits for a chart. */
  const exportSection = (list, after) => ({
    heading: 'Export',
    text: after ? 'The menu at the right end of the bar, once there is a chart.' : 'The menu at the right end of the bar.',
    list,
  });

  /** What distances are in, what the thin lines of a chart along the column are, and what a round column's axis is: the same on every such chart's (i). */
  const alongSection = { heading: 'Along the column', list: [
    'Distances are in metres. A column shorter than 0.1 m has them in millimetres or micrometres. A file you save has them in metres all the same.',
    '**A thin line** stands where the material changes from one layer to the next, and the note gives the places.',
    'A cylinder or a sphere is drawn by its **radius**, from its axis or its middle outwards. A table of `<DATA>` headed `radius` is on that axis; one headed `distance` is counted from the inner face.',
  ] };

  const TOPICS = {
    'sec:model': () => {
      const m = state.compiled;
      const warned = m ? m.warnings.length : 0;
      return {
        kicker: 'Section', title: 'Model',
        lead: 'What the text on the Model tab says of itself, and what the page has made of it. Nothing is set here: change the text, and this follows a moment later.',
        facts: [
          ['To look at', m ? (warned ? `${warned}, listed under the text on the Model tab` : 'nothing')
            : (state.compileError ? 'the text cannot be read; the line under the buttons says why' : 'the text has not been read yet')],
        ],
        sections: [{
          heading: 'Its own words',
          text: 'The comment that the text begins with. Its first line, written with `##`, is the title. **More** opens a long one. Nothing stands here for a text that begins with no comment.',
        }, {
          heading: 'What is solved',
          list: [
            'One stirred water, or a column: its length, its cells and its layers, and for how long it runs. A cylinder or a sphere goes by its radii.',
            'What moves, and how fast: by diffusion, with the flowing water, into the rock beside a fracture. The Peclet number says which of the two counts most: far above 1 the flow, far below 1 the diffusion.',
            'What happens at the two ends.',
            'The relations that hold at every moment, and what they conserve; whether the start is put on them first; and how the activity coefficients are worked out.',
            'How many equations that makes, one for each species in each cell. The more there are, the longer a run takes.',
          ],
        }, {
          heading: 'Its equations…',
          text: 'Opens a window with the equations that the solver is given, written as in a textbook: how fast each reaction goes, what is held in balance, what becomes of each species, how it all moves and what is so at the two ends. A press on the number of a line goes to it in the text. **Copy as LaTeX** puts them on the clipboard for a paper.',
        }, {
          heading: 'Examples and your models…',
          text: 'Opens a window with the examples, a picture of each, and the models that you keep in this browser.',
        }],
        more: more('<SETTINGS>', 'help-settings'),
      };
    },

    'sec:tune': () => {
      const ms = state.runMs;
      return {
        kicker: 'Section', title: 'Try a number',
        lead: 'What if this number were another? Move it on the slider, and the charts show what becomes of the run, with the run as it was dashed beside it.',
        facts: [
          ['A run of this model', typeof ms !== 'number' ? 'not timed yet: it has not been run' : ms < 950 ? `${Math.max(1, Math.round(ms))} ms, drawing and all` : `${(ms / 1000).toFixed(1)} s, drawing and all`],
          ['The charts follow', typeof ms === 'number' && ms < ui.TUNE_QUICK ? 'the slider as it moves' : 'when the slider is let go'],
        ],
        sections: [{
          list: [
            'The list has every number that the text writes out. One written as a calculation, `kb = kf/4`, is not in it: it follows the numbers it is made of.',
            'The slider goes from a tenth of the number to ten times it, a log K three up and three down, a temperature from 0 to 100 °C. The box takes any number.',
            'Let go, and the number is on its line in the text, as if you had typed it there.',
            '**Another number** puts a second slider under the first. **Put it back** writes the number as it was.',
            '**beside it**, under Run, chooses what is drawn beside the run.',
          ],
        }],
        more: more('Try a number', 'help-tune'),
      };
    },

    'sec:solver': () => ({
      kicker: 'Section', title: 'Solver',
      lead: 'How the equations are integrated: which method, for how long and how accurately. The same settings, by the same names and in the same order, as on the canister radiolysis page, which runs the same solvers.',
      facts: [
        ['Method', `${methodLabel()}${{ text: ', by METHOD in the text', panel: ', chosen here' }[solverNow().from.method] || ', the page’s own'}`],
        ['Runs on', worksInline() ? 'this page, which it holds until the run ends' : 'a background worker'],
        ['Kept', 'in this browser, between visits'],
      ],
      sections: [
        { text: 'A model can say itself how it wants to be solved: `METHOD`, `RTOL` and `ATOL` in the text go with it to whoever opens it. A box left empty here stands for that line, or for the page’s own where there is none, and says which. What you choose here goes before the text.' },
        { text: 'What you choose stays from model to model and from visit to visit, but for **Simulated time**, which is emptied when another model is opened. While anything is set here, a line under the heading says what, with a button that puts it back.' },
        { text: 'Only the settings the chosen method reads are shown. The note at the foot of Advanced settings names the ones it passes over, and says where a method reads one differently from the NDF.' },
        { text: 'The defaults are this page’s own, set for its reaction networks: among them a tighter relative tolerance than the canister radiolysis page’s, and a stalled Newton correction taken (the stall tolerance).' },
        { text: 'A change applies to the next run. A run already going keeps what it was given, and so does the HDF5 file written from it.' },
      ],
      more: more('Choosing a solver', 'help-solver'),
    }),

    'set:method': () => {
      const { method: cur, from } = solverNow();
      return {
        kicker: 'Solver', title: 'Method',
        lead: 'What solves the equations. Leave it at NDF. Another is worth a try when a run does not get through, or for a second opinion.',
        sections: [{
          choices: [
            ['NDF', 'The page\'s own, and the first choice: made for models where some things are over at once and others take years. With **BDF formulas**, under Advanced settings, it is steadier and takes more steps.', cur === 'ndf'],
            ['Auto', 'Begins with a method for problems that are not stiff, and hands over to the NDF when it finds that this one is.', cur === 'auto'],
            ['Rosenbrock 2-3', 'Steady where something changes at once. Several times as many steps as the NDF.', cur === 'ros23'],
            ['Dormand–Prince 4-5', 'Only for a model that is not stiff. On a stiff one it says so and stops.', cur === 'dp45'],
            ['DefaultODEAlgorithm', 'What Julia\'s DifferentialEquations.jl does when nobody chooses. To compare with Julia. Slow for a large column.', cur === 'julia_auto'],
            ['FBDF', 'The first to try when the NDF does not get through, and for a very large column.', cur === 'julia_fbdf'],
            ['FBDF by GMRES', 'The same without a matrix to keep. Usually slower here.', cur === 'julia_fbdf_krylov'],
            ['QNDF', 'The formulas of the NDF, written by others: the most direct check of it. With **BDF formulas** it is QBDF.', cur === 'julia_qndf'],
            ['KenCarp4', 'Fourth order. Cheap when the tolerances are not very small.', cur === 'julia_kencarp4'],
            ['RadauIIA5', 'The most exact step for step: the one to believe when two others disagree. Slow above a few thousand equations.', cur === 'julia_radau5'],
            ['Rodas5P', 'Solves nothing by repeated guesses, so nothing can fail to settle. For a run that will not get past something.', cur === 'julia_rodas5p'],
            ['Rosenbrock23', 'Rosenbrock 2-3, with Julia\'s own choice of steps.', cur === 'julia_rosenbrock23'],
            ['TRBDF2', 'Second order, quick at rough tolerances. Where something changes quickly it can be far out and not say so.', cur === 'julia_trbdf2'],
            ['Tsit5', 'For a model that is not stiff. On a stiff one it takes a very long time.', cur === 'julia_tsit5'],
            ['Vern7', 'The same, for tolerances below about 1e-6.', cur === 'julia_vern7'],
          ],
        }, {
          heading: 'In the text',
          text: `\`METHOD = ros23\` among the settings of a model asks for a method, and is then what the first entry of the menu stands for. One chosen here goes before it.${from.method === 'text' ? ' This text has such a line.' : ''}`,
        }, {
          heading: 'Which are Julia\'s',
          text: 'Those marked Julia port are written after DifferentialEquations.jl and run here in the page. Nothing is fetched. They do not read **Stall tolerance**, and `EQUILIBRATE = always` needs the NDF.',
        }],
        more: more('Choosing a solver', 'help-solver'),
      };
    },

    'set:tend': () => {
      const u = textUnit();
      const m = state.compiled;
      const tend = m ? m.settings.TEND : null;
      const said = tend == null ? null
        : `${tend} ${u.symbol}${textTime(tend).endsWith(` ${u.symbol}`) ? '' : ` (${textTime(tend)})`}`;
      return {
        kicker: 'Solver', title: 'Simulated time',
        lead: u.clock ? `How long to run, on the model’s clock, which counts ${u.clock}: a number of ${u.plural}. Blank runs to the TEND the model text gives.`
          : `How long to run, in the model’s own time unit, ${u.plural}, or with a unit of its own after the number — \`1890 days\`, \`5 a\` — put into the model’s. Blank runs to the TEND the model text gives.`,
        facts: [['TEND', said], ['Unless the text gives one', `1 ${u.symbol}`], ['Allowed', 'a number above 0, or blank']],
        sections: [
          { text: 'A number alone is in the model’s unit, which `TIME_UNIT` in the text names. That line converts nothing: it says which unit every rate constant, diffusivity and velocity is already written in.' },
          { text: 'The time belongs to the model it was given for: when another one is opened, the box is empty again.' },
          { text: 'The Times box on Against distance does take a unit, `500 a` or `30 d`, and converts it into the model’s.' },
        ],
        more: more('The time unit', 'help-time-unit'),
      };
    },

    'set:rtol': () => ({
      kicker: 'Solver', title: 'Relative tolerance',
      lead: 'The error a step may make, as a fraction of each quantity’s own size: 1e-6 is about six significant digits. Tighter is slower and more accurate.',
      facts: [['Default', SOLVER_DEFAULTS.rtol], ['Allowed', '1e-13 or more, and below 1'], ['Read by', readers('rtol')], ['In the text', '`RTOL`, which this box goes before']],
      sections: [
        { text: 'It holds for every species in every cell alike. Near zero, where a fraction of the value is no error at all, the absolute tolerance takes over.' },
        { heading: 'Keep in mind', text: 'The way to tell whether an answer has converged is to run it again at a tenth of this: what moves was not settled. The stall tolerance is a share of this one.' },
      ],
    }),

    'set:atol': () => ({
      kicker: 'Solver', title: 'Absolute tolerance',
      lead: 'The error allowed on a quantity near zero, in the units the model’s concentrations are written in. Below it a species is not controlled, so set it below the smallest amount that matters.',
      facts: [['Default', SOLVER_DEFAULTS.atol], ['Allowed', 'above 0'], ['Read by', readers('atol')], ['In the text', '`ATOL`, which this box goes before']],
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
      const u = textUnit();
      const tend = runTend();
      return {
        kicker: 'Solver', title: 'Maximum step',
        lead: `The longest step the solver may take, in ${u.plural}. Set it where the model changes faster than its solution shows, and the solver steps over the change.`,
        facts: [
          ['Default', SOLVER_DEFAULTS.hmax],
          ['0, where the model gives MAX_STEP', 'that, in its time unit'],
          ['0, for NDF and the two one-step methods', tend ? `a tenth of the run, ${textTime(tend / 10)}` : 'a tenth of the run'],
          ['0, for the Julia ports', 'no limit but the run itself'],
          ['0, for Auto', 'no limit while it is explicit, a tenth of what is left on the NDF'],
          ['Allowed', '0 or more'],
          ['Read by', readers('hmax')],
        ],
        sections: [{ text: `A limit costs steps wherever the solution is smooth, and every step counts against the step budget: a maximum of a millionth of the run needs a million steps, where the default budget is ${Number(SOLVER_DEFAULTS.maxSteps).toLocaleString('en')}.` }],
      };
    },

    'set:h0': () => {
      const u = textUnit();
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
        lead: 'How many of the solver’s steps are kept for the charts and the files. Past this they are thinned as the run goes, so that a long run still fits; the solution itself is not affected.',
        facts: [
          ['Default', SOLVER_DEFAULTS.maxPoints],
          ['Least', '1000'],
          ['This model', m ? `${m.speciesStates || m.states} numbers a point, ${mb(8 * (m.speciesStates || m.states) * pts)} at ${pts}` : null],
        ],
        sections: [
          { text: 'When the store is full, every other step is dropped and from then on every second one is kept, and so on. A long run ends with between half and all of this many, dense where the solver crept and sparse where it flew.' },
          { heading: 'Between the steps', text: 'A quiet run takes few steps, and the charts draw a straight line from one point to the next. So where two steps lie far apart the page reads the run between them too, off the solver’s own curve and at equilibrium there: some 200 points spread evenly over the run, and more at its beginning. They are kept besides these. **About this run** says how many there are.' },
          { heading: 'Keep in mind', text: 'A time asked for on Against distance is drawn at the nearest point kept. More of them bring those closer, at the cost of memory.' },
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

    'run:check': () => ({
      kicker: 'Runs', title: 'Check the run',
      lead: 'How far the run on show can be relied on: it is solved again a hundred times more carefully, and the two are set against each other at every step kept.',
      sections: [
        { heading: 'What it says', list: [
          '**holds**: no species, in any cell, moved by as much as 0.1 % of its highest.',
          '**nearly holds**: none moved by 1 %. **does not hold**: one did; which, where and when is said, and **Run with the careful setting** runs the model so.',
          'It is said under **every species in numbers** on Against time, where the table gains a column of how far each species moved.',
        ] },
        { heading: 'Stop', text: 'Ends a run and draws what it has come to so far. A line over the charts says where it ends, and can bring back the run before it.' },
        { heading: 'The page itself', text: 'Whether the page works as it should in this browser is another question. **Check this page…**, at the top of the Help, solves problems whose answer is known.' },
        { heading: 'Said without asking', list: [
          'Of every run: a species that was used when it had run out, what the lines of the model all leave as it is and that changed all the same, and why a run came no further. A line over the charts says it, with the line of the text it is about.',
          '**About this run**, under Run: which text, which settings, how it ended and what was checked. The same goes with every file saved of the run.',
        ] },
      ],
      help: { id: 'help-charts', label: 'Reading the charts' },
    }),
    'run:beside': () => ({
      kicker: 'Runs', title: 'Keep this run',
      lead: 'Keep a run, change something and run again: the two are drawn together, and the page says what was done differently.',
      sections: [
        { heading: 'Under Run', list: [
          '**Keep this run**: the run on show is kept, with the text it was made with. Four are kept at the most; the oldest goes when a fifth is kept.',
          '**beside it**: which of them is drawn beside the run on show, or nothing. It may be a run of another model.',
          '**Kept runs…**: all of them in a window. Give each a name, see what differs between them and what came of it, put the text of one back, or forget it.',
        ] },
        { heading: 'On the charts', list: [
          '**Against time** and **Against distance**: the kept run\'s curves, dashed in the same colours.',
          '**Gradient**: its map under this one\'s, with the same colours for the same amounts.',
          '**Composition**: its waters, in the diagrams where a water is a point, a line or a shape.',
          'The line over the chart says what was different in the kept run, and what of it cannot be drawn.',
        ] },
        { text: 'Kept runs stay in this browser, and are there the next time you open the page. **Save as a file…**, in their window, has them on another computer too.' },
      ],
      more: more('Runs side by side', 'help-beside'),
    }),

    'pane:time': () => {
      const m = state.compiled;
      const still = m && m.transport ? m.species.filter((_, i) => !m.mobile[i]) : [];
      return {
        kicker: 'Tab', title: 'Against time',
        lead: 'What is ticked in the list, at one place, as the time goes.',
        facts: still.length ? [['Do not move', someOf(still)]] : [],
        sections: [
          { heading: 'Over the chart', list: [
            '**Cell**: the place, by its distance from the left end, or by its radius in a cylinder or a sphere. Below the cells is what goes through each end, which at an outlet is the release.',
            '**Cells**: several places at once, `4, 9, 14, end`, six at the most. The farther along, the stronger the colour.',
            '**Layer**: with a rock matrix, the fracture, or a layer of the rock behind the cell.',
            '**Time in**: the unit that the whole page shows times in. Or pore volumes: how many times the water in the column has been renewed.',
            '**Units**: what every chart shows concentrations in. What cannot be told in that unit is left off, and the note says so.',
            '**log time**, **log concentration**: for what goes over many powers of ten. The axis begins where **from** says, and at a place the page finds when that is empty. What is 0 has no place on such an axis. A file has every value all the same.',
            '**breakthrough numbers**: when each curve is half-way, how much later that is than the water, and how much of each thing has come in, gone out and is still there.',
            '**every species in numbers**: where each begins and ends, its highest, and when it settles. Press one to draw it. **Check the run**, below it, solves the run again, a hundred times more carefully, and compares the two.',
            '**clear**: takes away every tick.',
          ] },
          { heading: 'The list', list: [
            'Tick what you want to see. After a model\'s first run the page has ticked what `<DATA>` has measured over time, or else what changes most.',
            'Under the species is what can be worked out from them: pH, totals, saturation indices, gases, your own `<OUTPUT>`, what each reaction does. What is no amount is read on the axis to the right.',
            'Drag its lower right corner to make the list taller. Double-click the corner, and it has its own height again.',
          ] },
          byHand(),
          exportSection([
            '**CSV**, **Excel**: a row for each time, of what is ticked, or of every species when nothing is. The workbook has the model text and the tables under the chart too.',
            savePictures(),
            ...SAVE_PAGES,
            '**HDF5**: the whole run as a file.',
            '**View in Data Browser**: the same, opened in a new tab.',
          ]),
        ],
        more: more('Reading the charts', 'help-charts'),
      };
    },

    'pane:profile': () => ({
      kicker: 'Tab', title: 'Against distance',
      lead: 'One thing along the column, a curve for each of several times. A single stirred water has no distance, so this needs a column.',
      sections: [
        { heading: 'Over the chart', list: [
          '**Show**: what to draw, whatever is ticked on Against time. Until you choose, it is something that is not the same all along the column. First stands **those ticked against time, at one time**, side by side, each in its own colour. pH and the like are then read on the axis to the right.',
          '**Across**: with a rock matrix, along the fracture, or into the rock behind one cell. **Layer** or **At cell** says which.',
          '**Times**: `0, 1 h, 30 d, 2 PV`, or `0,5 h; 1 h`. A number alone is in the unit under **Time in**, and PV is pore volumes. Left empty, there are eight, spread over the run. The nearest time that the run has is drawn, and the legend says which.',
          '**Time in** and **Units**: the same choices as on the other charts.',
          '**log concentration**: for what goes over many powers of ten. **from** is where the axis begins, and the page finds a place when it is empty. A file has every value all the same.',
          '**The slider** under the bar takes the run a step at a time, and **play** goes through it, while the axes stand still. **back to Times** draws the chosen times again.',
        ] },
        { heading: alongSection.heading, list: alongSection.list },
        byHand(),
        exportSection(['**CSV**, **Excel**: the curves that are drawn, a row for each distance.', savePictures(), ...SAVE_PAGES]),
      ],
      more: more('Reading the charts', 'help-charts'),
    }),

    'pane:gradient': () => {
      const cur = $('rtmGradScale').value;
      return {
        kicker: 'Tab', title: 'Gradient',
        lead: 'The whole run in one picture: time to the right, distance upwards, and one thing as colour. A front is the border between two colours. The steeper it rises, the faster it goes. It needs a column.',
        sections: [
          { heading: 'Over the chart', list: [
            '**Show**, and with a rock matrix **Layer**: what the colours are of. Until you choose, it is something that is not the same all along the column.',
            '**The redox zones**, first under Show in a model with an electron: which pair of valence states holds the pe at each place and time. The note says how much of the picture each has.',
            '**As**: a map; contours, with their values on them; or a surface, which you turn by dragging it.',
            '**Time in** and **Units**: the same choices as on the other charts.',
            '**log time**, **log concentration**: for what goes over many powers of ten. **from** is where the axis, or the colours, begin. What is 0 or less is left blank, and the note says how much that was.',
            '**smooth**: evens out the bands, which are the cells. It looks better, and shows more than the run knows.',
          ] },
          { heading: 'Colours', choices: [
            ['yellow to red', 'Light for low, dark red for high.', cur === 'YlOrRd'],
            ['viridis', 'Dark purple to yellow. In order when printed in grey too.', cur === 'Viridis'],
            ['cividis', 'Dark blue to yellow. Reads the same to most who are colour-blind.', cur === 'Cividis'],
            ['grey', 'Black for low, white for high.', cur === 'Greys'],
          ] },
          { heading: alongSection.heading, list: alongSection.list },
          byHand(false),
          exportSection(['**CSV**, **Excel**: the numbers behind the colours, a row for each cell and a column for each time.', savePictures(), ...SAVE_PAGES]),
        ],
        more: more('Everything in one picture', 'help-charts-map'),
      };
    },

    'pane:composition': () => {
      const view = $('rtmCompView').value;
      return {
        kicker: 'Tab', title: 'Composition',
        lead: 'The water as a whole: where an element is, whether the run has kept account of it, and what type of water it is.',
        sections: [
          { heading: 'Show', choices: [
            ['where an element is', 'How it is divided between its species, as shares or as amounts, in the water or in the whole cell.', view === 'where'],
            ['the water, as PHREEQC lists it', 'One cell at one time, every number of it, set out as PHREEQC prints a solution. **beside PHREEQC** gives the same water to PHREEQC and sets its numbers next to the model\'s.', view === 'listing'],
            ['a budget over the run', 'What the column holds of an element, what has come in and gone out, and what the reactions have made of it. The best check that a run makes sense: the two lines should lie on each other. **By** divides it by where it is held, by reaction, or by where it goes.', view === 'budget'],
            ['where the minerals\' fronts are', 'How far into the column each mineral has dissolved, or where it has formed, and how fast its front moves beside the water.', view === 'fronts'],
            ['a Piper diagram', 'The shares of the positive ions in the triangle to the left, of the negative ones to the right, both in the diamond.', view === 'piper'],
            ['a Durov diagram', 'The same two triangles beside a square and on top of it, with the pH and all that is dissolved.', view === 'durov'],
            ['a Schoeller diagram', 'Each water a line through its six major ions. Diluted, it keeps its shape.', view === 'schoeller'],
            ['Stiff diagrams', 'Each water a shape. Waters of one kind have the same.', view === 'stiff'],
            ['a USSL diagram', 'Whether it will do for irrigation: conductance across, sodium up. The model needs `<CONDUCTANCE>`.', view === 'ussl'],
            ['a Wilcox diagram', 'The same question, by the sum of the positive ions and the share of sodium.', view === 'wilcox'],
            ['principal components (PCA)', 'What sets the waters apart, on two axes. **Of** says which numbers to go by.', view === 'pca'],
          ] },
          { heading: 'Which waters', list: [
            '**Along**: one cell through the run, or the whole column at one time.',
            'The slider takes the column a step in time at a time, and **play** goes through the run. The axes stand still meanwhile.',
            '**Times**: the waters of a Schoeller or a Stiff diagram, six spread over the run unless you say.',
            'Waters in `<DATA>` are drawn too, where its columns have the model\'s names: `tot(Ca)` or `Ca+2`, `alk(CO3)` or `HCO3-`.',
          ] },
          byHand(),
          exportSection([
            '**CSV**, **Excel**: the numbers that are drawn.',
            '**Text**: the water in PHREEQC\'s own columns.',
            savePictures(),
            ...SAVE_PAGES,
          ]),
        ],
        more: more('What the water is made of', 'help-composition'),
      };
    },

    'pane:diagram': () => {
      const two = !!(state.dgResult && state.dgResult.reply.y);
      return {
        kicker: 'Tab', title: 'Diagrams',
        lead: 'What the same water would be at another pH, or pe, or with more of something in it: speciated at each point of a range by the relations of <EQUILIBRIUM>. No time goes by, and no reaction with a rate takes part.',
        sections: [
          { heading: 'What is worked out', list: [
            '**The water of cell**, **as it starts** or **ends the run**: the water that is held. What you do not vary keeps its total.',
            '**Vary**: pH; pe, or Eh in volts; **log activity of** a species; **log activity over H+ of** an ion, as diagrams of silicates have it; **log total of** an element.',
            '**and**: a second thing, which makes a map; **the pH held at** a number; or **the water at saturation with** a phase or several, which tells how much dissolves. A number after a phase is another saturation index than 0: `CO2(g) -3.5`.',
            'Points that do not come to rest are left empty, and are counted.',
          ] },
          { heading: 'Show', list: two ? [
            '**the species that holds most of an element**: over pH and pe or Eh, a Pourbaix diagram.',
            '**the species or the phase that holds most of an element**: the same with the solids, as in textbooks.',
            '**the phase furthest over saturation, or at it**: a mineral stability diagram.',
            '**the phases of an element, the most stable per mole of it**: for silicates, with the element that stays in the solid.',
            '**the redox couples, as lines**: where the water holds as much of one valence state as of the other.',
            '**a species or a quantity, as contours**.',
            'A field narrower than the distance between two points can be missed.',
          ] : [
            '**the species of an element**, as shares of it or as log concentrations.',
            '**the saturation indices** of every phase and mineral. Above 0 it can form.',
            '**what dissolves: the total at saturation**, where the water is held at saturation with something.',
            '**the redox couples, as a ladder**, along pe or Eh with the pH held: which gives way first.',
            '**a species or a quantity**: whatever the model can work out.',
          ] },
          exportSection(['**CSV**, **Excel**: a row for each point, or for each couple of a ladder. The workbook of a map has its boundaries too.', savePictures(), ...SAVE_PAGES], true),
        ],
        more: more('Diagrams of the model\'s own chemistry', 'help-diagrams'),
      };
    },

    'pane:sweep': () => ({
      kicker: 'Tab', title: 'Sweeps',
      lead: 'The model run once for each of several values of a number, or of two, and the answers drawn together.',
      sections: [
        { heading: 'What is run', list: [
          '**Vary**: any number that the text writes out. A parameter given for several layers can be varied a layer at a time, or all of it at once. **and** takes a second number, and runs every pair.',
          '**over**: a list, `0.5, 1, 2` or `0,5; 1; 2`, or a range, `1e-6 to 1e-4 in 5`. With `log` after it there is the same factor between the values. 400 runs at the most.',
          '**each constant in turn**, **each log K in turn**, first under Vary: every one of them 1 % up and 1 % down, one at a time, to see which the answer depends on. No values are given then.',
          '**keeping cell**: the place that is followed through every run. Of the rest of the column, the end of each run is kept.',
          'Several runs go at the same time, on as many of the computer\'s processor cores as are free. **Stop** keeps those that are finished. A run that fails says why, and the others go on.',
        ] },
        { heading: 'Show', list: [
          '**against what was varied**: a point for each run. With two numbers, a curve for each value of the second, or a map of both.',
          '**against time**, **along the column at the end**: every run\'s own curve, darker to lighter as the number grows.',
          '**each constant, by how much it moves it**: a bar for each, the change in per cent for 1 % more of the constant. Blue raises the answer, orange lowers it. For a pH or a saturation index it is the change itself.',
          '**through the run, the eight that move it most**: the same against time, since a constant may decide the beginning and not the end.',
        ] },
        exportSection(['**CSV**, **Excel**: what is drawn, a row for each value or point.', savePictures(), ...SAVE_PAGES], true),
      ],
      more: more('Sweeps over runs', 'help-sweeps'),
    }),

    'pane:fit': () => ({
      kicker: 'Tab', title: 'Fit',
      lead: 'Moves up to four numbers of the model until the run comes as near as it can to what <DATA> has measured.',
      sections: [
        { heading: 'What is fitted', list: [
          '**Fit** … **from**: a number of the model, and where to start. It begins at what the text has. A guess within a factor of ten or so usually does.',
          '**to**: the columns of `<DATA>` to come near. All of them are ticked at first.',
          'A column `sd(Ca+2)` beside `Ca+2` says how sure each value is, and each then counts by that. Either everything that is fitted has one, or nothing has.',
          'A table against pH, pe or Eh, or against how much there is of an element, `sys(Zn)`, needs no run over time: each of its waters is worked out at rest. It may have a water of its own, `pH  Zn_sorbed  Zn+2 = 1e-4`. **against** chooses which tables the chart shows.',
        ] },
        { heading: 'What it says', text: 'How far off the measurements typically lie, now and before the fit, and what to know before the numbers are used. **The fits of this visit** has the last six side by side.' },
        { heading: 'Show', list: [
          '**the run and what was measured**: the shaded band is where the curve lies with about 95 % likelihood.',
          '**the residuals**: what is left between the run and each measurement. They should lie to both sides at random.',
          '**the misfit as it fell**: step by step of the fit.',
          '**the run against what was measured, one to one**: needs no fit. The table under it says how far off the run is, column by column.',
        ] },
        { heading: 'Then', text: '**Put the fitted values in the model** writes them into the text, to six figures.' },
        exportSection(['**CSV**, **Excel**: each point measured, the run there, what is left between them, and the band. The workbook has the band along the whole of every curve.', savePictures(), ...SAVE_PAGES], true),
      ],
      more: more('Fitting to what was measured', 'help-fit'),
    }),

    'pane:uncertainty': () => ({
      kicker: 'Tab', title: 'Uncertainty',
      lead: 'The model run many times, each time with its uncertain numbers drawn at random. The answer is then a band and not a line.',
      sections: [
        { heading: 'What is drawn', list: [
          '**Draw** … **from a**: up to eight numbers of the model, each with how it varies: about a mean, by a factor either way (lognormal), or anywhere between two limits.',
          '**From the fit**: the numbers of the last fit, as uncertain as it found them, and with the correlations between them.',
          '**Runs**: a hundred do for a band. The sensitivity indices want a few hundred, and at least twenty.',
          '**drawn by**: a Latin hypercube or Sobol says as much with fewer runs than simple random does. The same **seed** gives the same draws again.',
          '**keeping cell**: the place that is followed through every run.',
          'Several runs go at the same time, and **Stop** keeps those that are finished.',
        ] },
        { heading: 'Show', list: [
          '**bands against time**, **bands along the column at the end**: where half of the runs lie, and nine out of ten, with the median. The model as it is written is dashed.',
          '**the spread of one value**: how often each came out.',
          '**what matters, by rank correlation**: near 1 the answer goes up with the number, near −1 down, near 0 it does not follow it.',
          '**what matters, by sensitivity indices**: for answers that do not simply go up or down. A number whose bars are no longer than those of the dummy makes no difference that these runs can tell.',
        ] },
        exportSection(['**CSV**, **Excel**: the bands, or the numbers and the value of each run, or the indices with their intervals.', savePictures(), ...SAVE_PAGES], true),
      ],
      more: more('Uncertainty', 'help-uncertainty'),
    }),

    'model:find': () => ({
      kicker: 'Model text', title: 'Find and replace',
      lead: 'What is typed in the bar is looked for in the model text at once. Every match is marked in the text, and the bar says how many there are and which the search stands at: that one is marked more strongly and selected in the text.',
      facts: [
        ['Marked and stepped through', `the first ${RtmEdit.FIND_MOST.toLocaleString('en')} matches; all are counted`],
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
      lead: 'The model as text. It is read again a moment after you stop writing. What is wrong in it, and what to look at, is listed under the box, each with its line.',
      facts: [
        ['Examples', `${EXAMPLES.length} in ${new Set(EXAMPLES.map((e) => e.group)).size} groups`],
        ['Open… or a drop reads', `up to ${DROP_MAX_FILES} files, ${RtmFiles.sizeSaid(DROP_MAX_BYTES)}`],
        ['The text is kept', 'in this browser, between visits'],
      ],
      sections: [
        { heading: 'Over the text', list: [
          '**Example**, **Browse…**: the examples, with a picture of each, your own models, and the last texts that something took the place of.',
          '**Open…**, or files dropped on the page: a model text; skbrtm\'s database files with the script that runs them; a `.zip` of either. An input or a database of PHREEQC\'s goes where it is used, and the model text is left as it is. A file from **Save everything…** says first what is in it.',
          '**From PHREEQC…**: a water that PHREEQC speciates, as the start of a model.',
          '**Reset to the built-in model**: the one that the page had at the first visit.',
          '**Find**, or Ctrl+F: look for something, and replace it.',
          '**Copy link**: an address that opens the page with this model.',
          '**Save…**: the text as a file.',
          '**Save everything…**: the text, the settings, the runs, your models and the rest as one file, or what you tick of it. **Open…** takes it back, here or on another computer.',
        ] },
        { heading: 'In the text', list: [
          'Put the cursor on a word, a number or a name, and the line under the text is about it: what it means, other numbers to try, where it is used.',
          'A list at the cursor offers the words that what you are writing may become, and the names of your own. The arrow down goes to one and Enter puts it in; Tab takes the first. Ctrl+Space shows all that may stand there. **offer words**, over the text, turns it off.',
          'F2 changes a name everywhere. Ctrl+/ takes a line out for a while, or puts it back. F8 goes to the next thing to look at.',
          'Ctrl+Enter runs the model and Ctrl+S saves it. On a Mac it is the Command key.',
        ] },
        { heading: 'Nothing is lost', text: 'When an example or a file takes the place of what you have written, **Bring it back** in the line under the toolbar swaps the two. **Earlier versions…** has the text as it was an hour ago, or yesterday.' },
      ],
      more: more('The model text', 'help-model-text'),
    }),

    'pq:water': () => ({
      kicker: 'Model tab', title: 'A water from PHREEQC',
      lead: 'PHREEQC works out what species a water holds, from its analysis. The page writes them as a model, with the relations between them and the constants that go with them.',
      facts: [
        ['PHREEQC', 'version 3 of the U.S. Geological Survey, which runs here in the browser: the water goes nowhere'],
        ['Database', pqDatabase() ? pqDatabase().name : 'phreeqc.dat, which comes with the page'],
        ['Kept', 'the water and these settings, in this browser between visits'],
      ],
      sections: [
        { heading: 'The input', list: [
          'Ordinary input for PHREEQC: a `SOLUTION`, and whatever is to be done to it first, such as `EQUILIBRIUM_PHASES` or a `MIX`. The last water that PHREEQC works out is the one that is written.',
          '**Open…** reads a file, and so does dropping one on the page. **An example water** puts one in. **Use the model text as the input** takes what has been pasted on the Model tab. **Bring back the input before** undoes any of these.',
          'What PHREEQC would read otherwise than you mean it is listed under the box as you type, each with a button that mends it.',
        ] },
        { heading: 'Write the model', list: [
          'The water takes the place of the model text, which is put aside and can be brought back.',
          'Concentrations are in mol/kgw. Rate constants that you add have to be so too.',
          'Names that a model cannot have are changed, `(UO2)2(OH)2+2` into `UO2_2(OH)2+2`. The top of the text lists them.',
          'The report says how near the page\'s own working out of the water comes to PHREEQC\'s, and what of the input was not taken along.',
          'The button says **Stop** while PHREEQC works. An input with a long `TRANSPORT` may take hours.',
        ] },
      ],
      more: more('A water from PHREEQC', 'help-phreeqc-water'),
    }),

    'pq:database': () => ({
      kicker: 'PHREEQC', title: 'Database',
      lead: 'Where PHREEQC takes its species, their reactions and constants, the activity model and the phases from.',
      facts: [
        ['In use', pqDatabase() ? pqDatabase().name : 'phreeqc.dat, which comes with the page'],
        ['Opened this visit', pq.opened.size ? someOf([...pq.opened.keys()], 6) : 'none'],
        ['Kept in this browser', pq.kept.length ? pq.kept.map((d) => `${d.name} (${pqFileSaid(d)})`).join('; ') : 'none'],
      ],
      sections: [
        { text: '**phreeqc.dat** is the database that comes with PHREEQC 3.8.6, unchanged.' },
        { text: '**Open a database…** reads another, such as `llnl.dat`, `wateq4f.dat`, `minteq.v4.dat` or a project’s own, and PHREEQC reads it at once and says whether it can; one dropped on the page, or opened with **Open…** on the Model tab, is read likewise.' },
        { heading: 'Keep it in this browser', text: 'A database you have opened is there until the page is closed. With this ticked, under the list, the file is kept in this browser, on your computer, and it is in the list the next time you open the page; the one used last is in use again. **Forget it** takes it away. It is not sent anywhere, and no other browser or computer has it.' },
        { heading: 'Which file it is', text: 'Two files of one name can hold different constants. So the size, the date and a checksum of the file are shown, and the name and the checksum go with every input that is written and with the record of every batch. The checksum is the first twelve digits of the file’s SHA-256: `shasum -a 256 thermo.dat` gives it on a Mac or Linux, `Get-FileHash thermo.dat` in Windows’ PowerShell.' },
        { heading: 'Keep the file too', text: 'A browser may throw away what a page has kept: when you clear its data, when the disk is full, and in Safari when you have not opened the page for a week or so. **Save everything…**, on the Model tab, puts the databases you keep here in its file too.' },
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
      lead: 'PHREEQC\'s constants hold between activities. This is how the model that is written goes from concentrations to those.',
      facts: [['Default', 'following the ionic strength']],
      sections: [{ choices: [
        ['following the ionic strength', 'The model works the coefficients out as the run goes, by the database\'s own formulas, as PHREEQC would. Each relation has the database\'s log K, and a comment says what it comes to in this water.', pq.act === 'follow'],
        ['fixed at this water', 'They are put into the constants once and for all. Exact for this water, and quicker. A run that changes the ionic strength moves away from it, and the PHREEQC tab says how far.', pq.act === 'fixed'],
      ] }],
      more: more('How the constants are written', 'help-phreeqc-water-activity'),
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
      lead: 'For an input with a `TRANSPORT`: PHREEQC runs its column too, and what is in its cells is written into the model as if it had been measured. The run is then drawn against it.',
      facts: [['Now', pq.besideT ? 'ticked: Write the model runs PHREEQC\'s column as well' : 'not ticked']],
      sections: [
        { heading: 'What is written', list: [
          'The pH, the total of each element and each mineral, under `<DATA>`, along the column at up to twelve of the times that the input prints. Where it prints one cell, over time in that.',
          'What is the same in every cell is left out.',
          'PHREEQC runs the input to the end of the last `TRANSPORT` that the model has. What comes after it is in neither.',
        ] },
        { heading: 'Then', list: [
          '**Run**, and look at Against distance or Against time: PHREEQC\'s cells are the points.',
          'On the Fit tab **the run against what was measured, one to one** says how near each of them is.',
          'It takes PHREEQC as long as the input does: some 20 s for 160 cells and 192 shifts.',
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
      more: more('Along PHREEQC\'s path', 'help-phreeqc-path'),
    }),

    'pane:phreeqc': () => ({
      kicker: 'Tab', title: 'PHREEQC',
      lead: 'The waters of the run, given to PHREEQC: a second opinion on the pH, and on which minerals the water would form if it could.',
      facts: [
        ['Database', pqDatabase() ? pqDatabase().name : 'phreeqc.dat'],
        ['Waters', pq.view ? `${pq.view.report.waters.toLocaleString('en')} in the last look` : 'none looked at yet'],
      ],
      sections: [
        { heading: 'What to look at', list: [
          '**Phases**: names from the database, `Calcite, CO2(g)`. Left empty, every phase that comes within 3 of saturation somewhere in the run.',
          '**Cells**: `0, 5, 10-19`. Left empty, all of them.',
          '**Times per cell**: at most so many of the stored times, spread over the run. 0 takes them all.',
          '**fill in from the water**: for a model that leaves out what takes no part, such as the salt. The water in the panel on the Model tab then gives what the model has none of, and the temperature.',
        ] },
        { heading: 'What comes back', list: [
          'The pH, and below it how each phase stands to the water: at 0 the water holds all it can of it, above 0 the phase may form, below 0 it dissolves. **Show** draws them over time in one cell, or along the column at one time.',
          'Under the chart: each phase at its highest, and what the model has of it; how far the activity coefficients have moved; how near an exchanger, a surface, a gas or the electron comes to PHREEQC\'s; and whether the waters are neutral.',
          'What was left out, and why: radicals, water itself, whatever the database does not know.',
        ] },
        { heading: 'While it works', text: 'The button says **Stop**. What was shown before stays if you press it.' },
        exportSection(['**CSV**: a row for each water that was looked at, with its pH, ionic strength, charge and every saturation index.', savePictures(), ...SAVE_PAGES], true),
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
        exportSection(['**CSV**: every number of every model.', savePictures(), ...SAVE_PAGES], true),
      ],
      more: more('Inverse models through PHREEQC', 'help-phreeqc-inverse'),
    }),

    'pq:batch': () => ({
      kicker: 'PHREEQC', title: 'A batch over a table of waters',
      lead: 'One PHREEQC input, run once for every water of a table.',
      facts: [['Table', pq.batchTable ? `${pq.batchTable.name}, ${pq.batchTable.rows.length.toLocaleString('en')} row${pq.batchTable.rows.length === 1 ? '' : 's'}` : 'none opened yet'],
        ['Last batch', pq.batchResult ? batchFact(pq.batchResult) : 'none run yet']],
      sections: [
        { heading: 'What you give', list: [
          '**Open a table…**: CSV or an Excel workbook, a water in each row, the names of the columns in the first. One dropped on the tab is opened too. **Sheet** chooses among a workbook\'s sheets.',
          '**Rows**: all, or a list such as `1-100, 205`, to try a few first.',
          '**Waters**: each in turn, or drawn at random, as many as **Realisations** says.',
          '**Solids**: each in turn as `{solid}` in the input, and the lowest kept: `Calcite, Gypsum`. Or a list for each element: `Ba: Barite, Witherite; Sr: Celestite, Strontianite`.',
          '**Uncertain**: values drawn at random, each a `{name}` in the input: `dU normal 0 0.5`, `dU uniform -1 1` or `dU triangular -1 0 0.5`, with semicolons between. **Draws** is how many times each water is run. The same **Seed** draws the same values again.',
          'The input: `{Ca}` is the row\'s value in the column named Ca, and what `SELECTED_OUTPUT` or `USER_PUNCH` gives is what comes back. What there is to look at in it is listed under the box. When another input has taken the place of yours, **Bring back the input before** has it, with its settings, until the page is closed.',
        ] },
        { heading: 'What you get', list: [
          'The rows. Press a heading to put them in order by it, and a water\'s name to see all that PHREEQC says of it. A dash means that the water has nothing to make the mineral of.',
          '**Spread of**, or with solids **Lowest in**: the column that the charts are of. **against**: what it is drawn against in the second. **Named by**: the column that says which water is which.',
          '**Keep this batch** and **Open a reference…** put another result, in grey, beside the one you run next.',
          '**Stop** keeps every row that is done.',
        ] },
        { heading: 'What is kept', text: 'The table and what came of it stay in this browser, and nowhere else. When the page is loaded again **Bring it back** has them as they were, and **Forget it** takes them away. More than 64 MB is not kept, which is said under the table. Of a workbook the sheet that was run is kept, not its others.' },
        exportSection(['**Report**: everything as one page that opens in any browser.',
          '**CSV**, **Excel**: every row, by name, with what the input asked of the table and what PHREEQC gave.',
          '**MATLAB (CSOL)**, with solids for each element: the lowest totals as SKB\'s safety assessments keep them.',
          '**SVG**, **PNG**, **HTML**: each chart. **Figure…** sets its size and type for a report.']),
      ],
      more: more('A batch over a table of waters', 'help-phreeqc-batch'),
    }),

    'pq:mix': () => {
      const X = self.RtmMix;
      const ref = X && pq.mix.refs.trim() ? X.readReference(...mixReferenceTable(pq.mix.refs)) : null;
      const b = pq.batchRebuilt;
      return {
        kicker: 'Batch', title: 'The waters rebuilt from reference waters',
        lead: 'For a table that has only a few numbers for each water. If each is a mixture of some reference waters, where everything has been measured, what is missing can be worked out.',
        facts: [['Reference waters', ref ? (ref.error ? ref.error : ref.waters.map((w) => w.name).join(', ')) : 'none given yet'],
          ['Fitted on', pq.mix.fit || 'what both tables have, unless said'],
          ['Then', `${pq.mix.phases || 'nothing'}${pq.mix.temp ? ` at ${pq.mix.temp} °C` : ''}`],
          ['The batch on', b ? (pq.batchTable === b.rebuilt ? 'the rebuilt waters' : 'the table as opened') : 'the table as opened']],
        sections: [
          { heading: 'What to give', list: [
            '**The reference waters**: two to eight, a row each, with the names of the columns in the first row: `name`, `pH`, `pe`, `temp` in °C, and then what is in them in mol/kgw, named as in a `SOLUTION`: `Ca`, `S(6)`, `C(4)`. Written in the box, or opened from a CSV file or a workbook.',
            '**Fit the shares on**: what to go by, each with its weight if that is not 1: `Cl, Na, Ca, SO4, HCO3 0.3`. Chloride says the most, since nothing but mixing moves it, and carbonate the least.',
            '**Then bring each mixture to**: minerals that the mixture is put at rest with, `Calcite, Quartz -0.2`, and **at** which temperature.',
          ] },
          { heading: 'What comes out', list: [
            'For each row the shares that come nearest it, none below zero and all of them together 1, mixed in PHREEQC. A row with nothing to go by is left as it is.',
            'A table with your own columns and all that the mixtures hold. The batch runs on it. **Use the table as opened** goes back, and **Save the rebuilt waters…** writes it to a file.',
            'The report says how well each water is a mixture of them.',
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
        { heading: 'What the menu sets up',
          text: 'The database, which is phreeqc.dat with the Simple Functions\' own species, solids and constants put in; the input; the solids of each element; and with the constants drawn, what to draw. Then press the run button.',
          list: [
            '**Version B**: each water is first at rest with goethite and magnetite, as SR-Site and the PSAR had it. **Version A**: the Eh, in mV, and the iron are the table\'s own.',
            '**The constants drawn**: each constant at random about its value, each time in a water at random. **as they are**: each water once.',
            '**The pH as a concentration**, **The water kept as it is**: ticked, the two are taken as the Simple Functions take them, and each element\'s median is within 0.06 log units of what SimpleFunctions.html gives. Without the ticks PHREEQC takes the pH as an activity, and a solid that dissolves changes the water.',
            '**Their reference waters**: the twelve of TR-10-61 as the table.',
          ] },
        { heading: 'The table', text: 'The one that is open, with its columns named as the Simple Functions read them: pH, Eh (mV), [HCO3-] (m), [Ca]tot (m) and so on, in mol/kgw. With none open, their reference waters are taken. **Rows** is set to those that have every value the version needs.' },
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
