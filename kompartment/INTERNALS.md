# How it works

The machinery behind the guide: where each piece lives, what was measured
rather than assumed, and why each thing is arranged as it is.

Kompartment covers the part of compartment modelling that determines the
numbers — a domain model with index lists, an equation language, a code
generator and a set of solvers — plus a graphical editor to build models with
and an importer for the project files these assessments are usually written in.

**Nothing here is needed to use the tool.** [GUIDE.md](GUIDE.md) is that. This
is for the person who has to change it.

## Where things live

`src/` splits three ways and nothing crosses the lines the wrong way round:
`domain/` is pure — no DOM, no solver — `ui/` touches the DOM and never the
numerics, and `sim/` and `ode/` do the numerics and never the DOM. The tests
exercise `domain/` and `sim/` directly, which is why they can be plain Node.

| File | What it is |
|---|---|
| `src/parser/parser.js` | Tokenizer and recursive-descent parser for the equation language |
| `src/parser/functions.js` | The ~70 built-in functions, their arities and their arithmetic |
| `src/parser/function-help.js` | A signature and a one-line summary for each, for the completion list |
| `src/parser/compile.js` | An AST to a JavaScript expression string |
| `src/parser/../domain/complete.js`, `src/ui/complete.js` | The word under the caret, replaced by a choice |
| `src/sim/builder.js` | The state-vector layout, the block ordering and the generated derivative |
| `src/sim/jacobian.js` | The analytic df/dy, differentiated from the same ASTs |
| `src/sim/runner.js` | Drives a solve and back-fills the algebraic outputs |
| `src/sim/history.js` | The buffers a delay, a min/max, a running mean and a snapshot need |
| `src/sim/partition.js` | Cutting a model into parts that cannot see each other |
| `src/sim/split.js` | Whether to solve those parts on several cores, and putting the parts back together |
| `src/sim/localsens.js` | dy/dp for a chosen parameter, by forward sensitivities |
| `src/sim/probabilistic.js` | Latin hypercube sampling and the statistics over realisations |
| `src/sim/spread.js` | The percentiles and the mean a sample is summarised by, here and from a stored run |
| `src/ode/solvers/ndf.js` | The NDF/BDF formulas (Shampine & Reichelt 1997; Hairer & Wanner 1996, ch. V). One of the eight shared-core files: see *One solver core for three pages* |
| `src/ode/variable-order.js` | The adapter that gives those formulas this project's solver shape |
| `src/ode/solvers/rosenbrock23.js` | The modified Rosenbrock (2,3) pair (Shampine & Reichelt 1997, §4) (shared core) |
| `src/ode/solvers/dormand-prince.js` | The explicit (4,5) pair (Dormand & Prince 1980) (shared core) |
| `src/ode/core/onestep.js` | The driver the two one-step pairs share: step control, events, output, the constraint (shared core) |
| `src/ode/one-step.js` | The two one-step pairs in this tool's words: the hints their messages carry |
| `src/ode/julia/`, `src/ode/julia-solvers.js` | Six stiff methods from SciML's DifferentialEquations.jl, vendored whole, and the adapter. See *The DifferentialEquations.jl solvers* |
| `src/ode/scipy.js` | `scipy.integrate.solve_ivp` through Pyodide, as an independent check on the rest |
| `src/ode/core/events.js` | Locating the instant an event function crosses zero (shared core) |
| `src/ode/core/linalg.js` | Dense LU with partial pivoting (shared core) |
| `src/ode/core/sparse.js` | CSC, Gilbert-Peierls left-looking LU, reverse Cuthill-McKee, colouring, differencing, and the choice of iteration matrix (shared core) |
| `src/ode/core/refactor.js` | The sparse LU that keeps its pivots (shared core) |
| `src/ode/core/blocks.js` | The iteration matrix's block upper triangular form, and the kept-pivot LU a block at a time (shared core) |
| `src/ode/solvers.js` | The catalogue: names, blurbs, and which settings each method reads |
| `src/domain/project.js` | The block types and the normalised project |
| `src/domain/edit.js` | Every editing operation, as pure functions over the project |
| `src/domain/ends.js` | Which blocks a flux may run between, for everything that joins two of them. See *What a flux may run between* |
| `src/domain/keys.js` | Migration: old key spellings and old solver ids, so a saved file still opens |
| `src/domain/indexlists.js` | Index lists, sub-sets, mappings and index resolution |
| `src/domain/systems.js` | Sub-systems and qualified names |
| `src/domain/groups.js` | Groups: a sorting of one sub-system's blocks that changes no id. See *Groups* |
| `src/domain/nested.js` | The blocks filed under their sub-systems and names: an arrangement of the JSON tab's text, made from the file's lists and read back into them. See *The JSON tab's blocks by sub-system* |
| `src/domain/inputs.js` | Every number a model is given, as rows: which have one, what a filter leaves, and what typing and pasting write. See *The numbers in one table* |
| `src/domain/modelshape.js` | Whether a file has the form of a model, before anything is made of it, and the keys in it that nothing reads. See *A file that is no model* |
| `src/domain/outputs.js` | Which of a run's outputs are shown before anybody has picked one: what a chart opens on, and what an analysis is answered for first |
| `src/domain/sweep.js`, `src/ui/sweepdialog.js` | A sweep: an input's values in a row, how the runs at them lie along an axis and in a table, and its two windows. See *A parameter sweep* |
| `src/domain/shows.js` | What a model has in it that somebody may be looking for an example of: decay, scenarios, waste packages and so on, read off the model |
| `src/domain/nuclides.js`, `src/domain/decaydb.js` | Half-lives, decay chains and chain collapsing |
| `src/domain/icrp107.js` | The ICRP 107 radionuclide tables, extracted from kvotab.se/rdc.html |
| `src/domain/lookup.js` | A value that changes with time, and the five ways of reading between points |
| `src/domain/reduce.js` | The two blocks that reduce many values to one |
| `src/domain/recorders.js` | The five blocks that depend on what has already happened |
| `src/domain/transport.js` | A chain of N cells written as one block |
| `src/domain/farfield.js`, `src/sim/farfield.js` | The dual-porosity far-field pathway (SKB TR-19-06 App. B; TR-90-01 ch. 3) |
| `src/domain/availability.js` | Solubility limits and Langmuir sorption |
| `src/domain/apps.js`, `src/domain/appinputs.js` | An app on the model: its data, grid and edits, and what its controls set and its results read. See *Apps on a model* |
| `src/domain/scenes.js`, `src/domain/scenegeom.js`, `src/domain/scenevalues.js` | A scene of the model: forms placed in space, what a view shows of them, and what each shows of a run. See *Scenes* |
| `src/ui/scenepaint.js`, `src/ui/sceneview.js`, `src/ui/sceneeditor.js` | A scene painted, on a canvas or as SVG; with a run on it, as the app's Scene part; and drawn, in the App designer. See *Scenes* |
| `src/sim/sceneflows.js`, `src/ui/scenearrows.js` | What the run carries between a scene's shapes, and the arrows drawn of it. See *Scenes* |
| `src/domain/wastepackage.js` | Packages that fail, a waste form that degrades, an instant release |
| `src/domain/disruption.js` | Timed and Poisson events with consequences |
| `src/domain/derived.js` | Quantities worked out from a finished curve, and reporting periods |
| `src/domain/peaks.js`, `src/ui/peaksdialog.js` | The list of those quantities as an editor needs it -- names, edits, what each comes to on curves at hand -- and its window. See *Derived parameters* |
| `src/domain/references.js`, `src/ui/refsdialog.js` | Limits and measured data, what a run says of them, and their window. See *What the results are set against* |
| `src/domain/switchtimes.js` | The times a model declares it changes at, and what they come to in a run |
| `src/domain/corners.js` | The times the equations switch at, found in them, and which of those nobody has declared. See *Switch times* |
| `src/domain/mentions.js` | What names a block, a series or an index outside the blocks and the app, followed through a rename. See *What a rename reaches* |
| `src/domain/queries.js`, `src/ui/querydialog.js` | Searching the model's parameters |
| `src/domain/qa.js` | Reviews: what an approval covers and when it lapses, worked out from the dependency graph, and what a lock puts back. See *A review and its lock* |
| `src/domain/correlate.js` | Correlated sampling, by Iman and Conover's permutation |
| `src/domain/gsa.js`, `src/domain/salib.js`, `src/domain/fft.js`, `src/ui/gsadialog.js` | Global sensitivity analysis, ported from GlobalSensitivity.jl and SALib, and the FFT its spectral methods read |
| `src/domain/categories.js` | Classifying and screening realisations |
| `src/domain/distribution.js` | A distribution summary with a DKW band |
| `src/domain/fit.js` | The parameter shapes fitted to a sample, by likelihood and by moments, and ranked |
| `src/domain/massbalance.js` | The mass-balance audit, done with budget states the solver integrates |
| `src/domain/versions.js` | Two models in, the differences out |
| `src/domain/suggest.js` | The names a mistyped one was probably meant to be, and the fix put into the one equation |
| `src/domain/precision.js` | How well a calibration's values are known: standard errors, ranges and correlations from the residuals' derivatives; Student's t |
| `src/sim/checkrun.js`, `src/ui/checkdialog.js` | Check the run: the run on show solved again with its tolerances a hundred times tighter, in a worker of its own, and set against itself |
| `src/sim/enginecheck.js` | Check the run of a run an engine holds, made there: the `check-run` job sent, followed and fetched |
| `src/domain/verification.js`, `src/sim/verify.js` | Models whose answers are known without the tool: each problem with its closed form, and what solves them and sets what comes out against it. See *Verifying the installation* |
| `src/domain/verificationreport.js`, `src/ui/verifydialog.js` | What came of them: in words, kept in the browser, and as a record for the writers of a report; and the window |
| `src/sim/flows.js`, `src/ui/flowsdialog.js` | Where it goes: one nuclide's account over a run -- each route's rate by the derivative's own arithmetic, added up by the trapezium rule, and read a level up by sub-system (`groupAccount`) -- and its flow diagram, stacked chart and table. Also what each block holds and each line carries at every output time (`heldAndCarried`) |
| `src/ui/holdings.js`, `src/ui/holdingsbar.js` | A run on the diagram and the grid: how a view reads those series -- its scale, the tint and the weight a value is drawn in -- and the strip the time, the nuclide and the scale are chosen from. See *A run on the diagram and the grid* |
| `src/domain/runlog.js` | What a run was, written into its results archive |
| `src/domain/pdf.js`, `src/domain/sample.js` | The distributions and the sampler |
| `src/domain/unitcheck.js` | The unit algebra, the literal conversion and the clash messages |
| `src/domain/symbol.js` | Sub- and superscripts in a block's display name |
| `src/domain/formula.js`, `src/domain/mathtext.js`, `src/domain/mathmodel.js` | An equation set as mathematics: what stands over what; written as MathML, LaTeX and Word's own; and what a model's names and indices are drawn as, with a compartment's rate of change. See *Equations set as mathematics* |
| `src/domain/report.js`, `src/domain/reportcontents.js` | A model written out as a report: a numbered list of headings, equations, tables and figures. See *A report of a model* |
| `src/io/reporthtml.js`, `src/io/reportdocx.js`, `src/io/reporttex.js`, `src/io/reportparts.js` | That list as a web page, a Word document and LaTeX, and what the three share |
| `src/domain/layout.js` | Laying an imported diagram out, since a file's positions are not read |
| `src/ui/app.js` | The shell: tabs, toolbar, settings, notices |
| `src/ui/scenarios.js` | Which scenarios run beside the selected one, and how their lines share a chart |
| `src/ui/aside.js` | The models put aside when New, an example, a file or a restored draft replaced them; the last five kept in IndexedDB |
| `src/ui/autosave.js` | A draft for every open window, kept a moment after each change and offered back when the window that wrote it is gone. See *A draft for every window* |
| `src/ui/filehandles.js` | The file Save writes back to: handles from the browser's own dialogs and from a drop, and whether somebody else has written to the file |
| `src/ui/faults.js`, `src/ui/faultstrip.js` | A mistake in the tool itself: which reports of the browser's are one, what is said of it, and its report. See *A mistake in the tool* |
| `src/ui/aboutdialog.js`, `src/ui/thismachine.js` | About Kompartment: the build, whose work is in it, how it is cited; and what the browser and the machine are called |
| `src/ui/browserstore.js`, `src/ui/browserdb.js` | What the browser keeps for the tool: `localStorage` and `sessionStorage`, and IndexedDB, each reached in one place that never throws; `test/lint.js` refuses the first two names anywhere else |
| `src/ui/recent.js` | The files opened and saved lately, by the browser's handles to them. See *The start window* |
| `src/ui/startdialog.js`, `src/ui/modelpicture.js` | The start window, and a model as a small picture |
| `src/ui/firststeps.js` | The first model step by step: which step is next, and the line that says it |
| `src/ui/analyses.js` | The analyses in one list, with what each has to wait for, for the three places that offer them. See *One list of the analyses* |
| `src/ui/commands.js`, `src/ui/commandbox.js` | Everything that can be done or gone to, by name: the names and the matching, and the box they are typed in. See *Everything by name* |
| `src/ui/pick.js`, `src/ui/oneof.js` | A long list to search and tick in; and one of a list, a drop-down or a button that opens the other. See *Where the keyboard is in a window* |
| `src/ui/infopanel.js` | The (i) beside a setting and the panel it opens: what a setting is, on demand |
| `src/ui/siminfo.js` | What each simulation setting is, for that panel |
| `src/ui/panelinfo.js`, `src/ui/blockinfo.js`, `src/ui/dialoginfo.js` | The same for the left panel's parts and the Index lists and JSON tabs, each kind of block's settings window, and every dialog |
| `src/ui/graph.js` | The diagram, in SVG |
| `src/ui/nodelabels.js` | A block's two lines on the diagram and a tile's name on the Matrix, fitted to the room they have. See *What a block says in the room it has* |
| `src/ui/canvasbar.js` | The bar over the top of the diagram: the canvas menu's most-used parts, a click away. See *The bar over the diagram* |
| `src/ui/canvasmap.js` | The map in the corner of the diagram, while some of it is out of view. See *A big sub-system on the Build tab* |
| `src/ui/matrix.js` | The transfer grid. See *A big sub-system on the Matrix tab* |
| `src/ui/chart.js`, `src/ui/svgcanvas.js` | The chart on a canvas, and the same paint routine writing SVG |
| `src/ui/chartplan.js` | What the Chart draws from what is picked: each block's lines, its panels and its total |
| `src/ui/chartstack.js` | Panels: a chart each over one time axis, and one picture of all of them |
| `src/ui/linestyles.js` | The colour and pattern of a line that stands for a known index — the Data Browser's table — and the lightness moved to stand off the chart |
| `src/ui/tableviews.js`, `src/ui/readnum.js` | The Table's peaks and pivot, their rows in a column's order; and numbers typed and pasted with a point or a comma: one, a list, a table's pair, ranges |
| `src/ui/prefix.js` | A prefix for an axis's unit — kBq, µSv/year, kyear — by the Data Browser's rule |
| `src/ui/tree.js`, `src/ui/icons.js` | The block tree, and the glyph beside each name |
| `src/ui/inspector.js` | A block's settings, as the window of them shows them |
| `src/ui/equationbox.js` | The box an equation is typed in: one line at rest, the whole equation while it is typed in. See *The box an equation is typed in* |
| `src/ui/mathview.js` | Equations on the page as MathML, wrapped and fitted to their panel, copied, and read back under the box they are typed in. See *Equations set as mathematics* |
| `src/ui/indexlists.js` | Index lists, contaminants and decay data, in one panel |
| `src/ui/inputstable.js` | The Inputs tab: the table of `src/domain/inputs.js` drawn, its keys and its clipboard. See *The numbers in one table* |
| `src/ui/jsoneditor.js` | The JSON tab's box: the coloured copy of the lines in view under the textarea, the check as you type (`jsonErrorAt` says where text stops being JSON, in words and the same in every browser), and whether Apply is offered |
| `src/ui/endpoints.js` | Which blocks a probabilistic run keeps |
| `src/ui/savedialog.js`, `src/ui/dualtree.js` | Everything that can be written, in one dialog, and the two trees its lists are chosen in |
| `src/ui/reportfile.js` | A report's pictures, drawn on white off the screen, and its file |
| `src/ui/cores.js` | How many cores a sampled run is shared over, when the reader says |
| `src/ui/help.js`, `src/ui/markdown.js`, `src/ui/helpfigures.js` | This documentation, read inside the application |
| `src/ui/helpsearch.js` | Words looked for in both documents: the places of a document, the rules of a match, a place cut to the words found. See *Finding a word in the Help* |
| `css/app.css`, `css/theme-kvotab.css` | Every colour, as tokens, and a second palette for embedding |
| `src/ui/sitechrome.js` | Framed in the site's page: the full-window button, and in the full window the kvot mark and the site's light/dark switch, in the editor's bar and the running app's |
| `src/ui/undo.js` | Undo and redo, from snapshots |
| `src/ui/histview.js`, `src/ui/scatterview.js` | The Chart tab's other two pictures of a sample. See *The sample's two pictures* |
| `src/ui/plotview.js`, `src/ui/plotaxes.js` | What those two are drawn in -- canvases painted again as their size changes, read by pointing, saved as one picture -- and their axes, grid and limits |
| `src/ui/picture.js` | The diagram as a picture that carries its own styles, and how any picture is handed over: a file, or the clipboard. See *A picture on the clipboard* |
| `src/ui/compact.js`, `src/ui/touch.js` | The layout of a small window, and what a finger has in place of a right button and a wheel. See *A small window, and a finger* |
| `src/ui/canvasparts.js` | What every small picture on a canvas starts with: the canvas sized and cleared, the stylesheet's colours read for it, and the time axis the sensitivity windows share, which is the Chart's: by decades or even (`timeScale`, `letterTimes`) |
| `src/ui/clipboard.js` | The block clipboard, shared between tabs of one browser |
| `src/ui/parts.js` | `el` and `svg`, the two builders every element is made with, and the section that folds, which the left panel and a block's settings are made of |
| `src/ui/presses.js` | A press, and a Tab, landed though what it was on was drawn again under it; and where the keyboard goes from a button that goes away with its own press. See *A press after typing* |
| `src/ui/keyboard.js` | What has the keyboard, found again when it has been drawn again, and brought into sight; a box read before the model is run or saved; and whether somebody is typing or dragging. See *Where the keyboard is on the page* |
| `src/ui/notices.js` | Which notices stay on show when another comes, and for how long. See *Notices* |
| `src/ui/ask.js` | What the page asks before it goes on: a name, a few lines, yes or no. See *What the page asks* |
| `src/ui/carry.js` | Carrying something with the pointer: the one gesture behind a tile moved along the transfer grid's diagonal and a chip moved in its index list |
| `src/io/eco.js` | The importer for `.eco` projects and `.eas` assessments |
| `src/io/ecoexport.js` | The exporter to `.eco` projects (and `python/kompartment/io/ecoexport.py`, which writes the same bytes) |
| `src/io/ecoequation.js` | Equations in Ecolego's spelling, for the exporter (and `python/kompartment/io/ecoequation.py`, the same text) |
| `src/sim/pathlayout.js` | A far-field path's matrix layers as a run lays them out, for the exporter |
| `src/ui/ecoreport.js` | What an export holds and leaves out, in the Save dialog and on the Build tab |
| `src/io/zip.js`, `src/io/gzip.js`, `src/io/inflate.js` | Reading and writing the archives those come in |
| `src/io/hdf5.js` | An HDF5 writer, in the shape the assessment tools read |
| `src/io/resultfile.js`, `src/io/dataset.js` | Results files, and a project archive with its run beside it |
| `src/worker/sim-worker.js`, `src/worker/prob-pool.js` | The solve, off the UI thread, and a pool over the cores |
| `src/worker/runseries.js` | A run's series as the worker reads them for the page: some of them, or groups of them added up |
| `python/` | The Python package: a model file read into objects, edited by the same rules as `src/domain/edit.js`, and written back; and run: `kompartment/engine/` ports `src/sim/` (project, builder, runner, probabilistic, sensitivity, calibration) and `src/ode/` (NDF, Rosenbrock 2-3, Dormand-Prince, the Julia-derived solvers), `kompartment/stats/` the samplers and sensitivity methods, `kompartment/io/` the file formats. Equations compile to numpy with the derivative assembled in the builder's order, so the derivative is this tool's to the last bit (a far-field path's aside, whose coefficients go through exp and sqrt). Its tests run this tool's own code beside it through Node (`python/tests/node/*.mjs`) and compare. See `python/README.md` |

## Behaviours measured, not guessed

Four things determine what a model *means*, and getting any of them wrong
produces a plausible model that is not the one in the file. Each was settled by
reading a corpus of real project files rather than by assumption. The large
assessment models measured against below are referred to as models A to G and
L, with their sizes given where they matter.

1. **Operator precedence is the C family's, and `^` is left-associative.**
   An equation in one of these files is rewritten so that `a^b` becomes a call
   to a power function and the rest is evaluated as an ordinary C-family
   expression. The rewrite takes one operand per side scanning left to right,
   so `2^3^2` is `(2^3)^2` = 64, and `2^-1` is legal because a signed exponent
   is explicitly allowed.

2. **Transfer flux is `donor × rate`, conditionally.**
   A plain transfer prepends the donor compartment and a multiply; a transfer
   marked otherwise *is* the flux, absolutely. Both are supported, through
   `multiply_by_donor`.

3. **Decay and ingrowth, in either unit.**
   The decay term is

       -lambda·C + sum over parents ( ingrowthLambda · C_parent · ratio )

   and it is written only for parents that are themselves enabled in the run.
   A daughter whose parent is not part of the simulation gets no ingrowth term,
   which is reproduced here.

   What `ingrowthLambda` is depends on the **decay unit**:

   | decay unit | ingrowth coefficient | what it is the equation for |
   |---|---|---|
   | `Bq` (the default) | the **daughter's** lambda | activity: `A_D' = lambda_D · (ratio · A_P − A_D)` |
   | `mol` | the **parent's** lambda | amounts: the classical Bateman equation for numbers of nuclei |

   Both are here, behind `decay_unit` on the model, defaulting to `Bq`. That
   setting is the *only* thing the decay term reads the unit for; nothing else
   scales anything by it. The two coefficients differ by
   `T½(parent) / T½(daughter)` — a factor of 18,200 for U-238 into U-234 — so
   the setting has to agree with what the numbers in the model mean, which is
   why changing it relabels the compartments that carried the other unit.

   **Where a file keeps it: nowhere, as a model-level property.** The unit is
   written onto *every nuclide* instead, and read back off any one of them. So
   an `.eco` file carries the choice as each nuclide's own unit, and that is
   what the importer reads. Every nuclide in every corpus file here says `Bq`.

   `bq2mole` and `mole2bq` are the conversion between the two and are exposed
   to equations under those names. They are exact inverses here. That is worth
   saying because the obvious implementation is not: dividing a half-life in
   years by the seconds in a year, where it must be multiplied, leaves the two
   out by that factor squared — about 1e15. Neither name is reachable from an
   equation in any corpus file, so there is no behaviour in the field to match,
   and the honest inverse is what this implements. Both have tangent rules —
   `bq2mole(a, T)` is bilinear and `mole2bq(n, T)` linear in `n` and `1/T` —
   written through the functions themselves, so a rate that reads a
   compartment through one keeps the analytic Jacobian and can never use a
   different Avogadro's number or year from the value it differentiates.

4. **`lambda = ln(2) / halfLife`, with the half-life converted into the
   simulation's time unit**, not into seconds.

## Verification

`test/run.js` — over 2,000 tests. The numerical ones check against closed-form
solutions or published benchmarks, never against a previous run of this code:

- exponential decay against `exp(-lambda t)`
- a three-member chain against the **Bateman equations** (worst relative error
  4e-7 through the full parser → codegen → decay model → solver stack)
- the **Robertson problem** against its published reference values, with mass
  conserved to 1e-9
- harmonic-oscillator energy conservation
- two-compartment transfer against `A0(1-exp(-kt))`
- mass conservation around a closed transfer loop
- the dense-output interpolant checked on a grid far finer than the step size

And, since code can be wrong in the same way its own tests are, every bundled
model is also run through **SciPy** — a second implementation sharing no code
with this one, reached through Pyodide. See
[Solvers](GUIDE.md#a-second-opinion-the-scipy-solvers): the two agree to 1e-5
or better on every bundled model at its own tolerances, and to 2.5e-9 on the
Robertson problem. That comparison is run by hand rather than in
`test/run.js`, because it needs a browser and a 22 MB download; the suite
instead asserts that the SciPy solvers are dispatchable and that they refuse,
with a reason, when their runtime is absent.

`test/lint.js` holds the source to the rules of the house, listed at its top. One
of them is that every file can be read: `app.js` and the workers are started by a
page and imported by no test, so a name declared twice in one of them would be an
empty page and nothing else. Another is that a function of another file's is
imported where it is called: that is a mistake at one press, and nowhere before it.
A third is that the page's own words are typeset: `4 blocks`, and a dash, where a
program says `4 block(s)` and has two hyphens.

Bugs caught this way and fixed, none of which showed up by hand:

- models with exactly one nuclide silently got no decay term at all (the guard
  tested array width instead of the per-nuclide flag)
- custom half-lives were dropped crossing into the Worker (`toJSON()` did not
  serialise the overrides)
- disabling an index invalidated every entry keyed by it, so switching one off
  broke the model instead of shrinking it
- an absent upper saturation round-tripped through JSON as `null` and landed in
  a `Float64Array` as `0`, clamping the compartment to nothing (the band has
  since been removed altogether -- see below)
- `ndf` threw rather than integrating any model with a discrete event and
  fewer states than the BDF order -- the scratch array that rebuilds the
  interpolation data at an event holds `k+1-m` columns of `neq` rows and was
  allocated by `neq`, so with `k` at 5 and `neq` at 2 the later columns were
  undefined. Found by running every bundled example under every solver rather
  than under the one it declares
- generated flux variables collided when transfers were not loop-wrapped
- creating a radionuclide index list retroactively indexed *every* block,
  because Project infers a missing `index_lists` as "the material list" for
  backwards compatibility with the `nuclides: [...]` shorthand. The editor
  showed a block as un-indexed while the engine treated it as per-nuclide, and
  results carried a dimension the user never asked for. Dimensions are now
  written down explicitly whenever the index-list model changes, and on load,
  so the two cannot disagree

- the pop-up menu closed itself on `scroll` and `wheel` in the capture phase,
  which is right for the page scrolling underneath and wrong for the menu's
  own panel: once the canvas menu grew long enough to need a scrollbar, the
  wheel dismissed it and dragging the scrollbar dismissed it before the drag
  could move. Both listeners now ignore events from inside the menu -- and the
  menu was grouped so that it does not scroll in the first place
- `_influences` built a `Set` and then called `.map` on it, which does not
  exist, so the influence layer threw and drew nothing whenever it was switched
  on
- the same layer read only *equations*, so an index operation and an aggregate
  -- which name the blocks they reduce instead of writing an equation about
  them -- got no arrow at all. Who reads whom is now `edit.influences`, a fact
  about the model rather than about the view, which is testable without a
  browser and is where the third kind of reader stopped being forgettable
- and it still left out the blocks that read the model through settings of
  their own: a waste package's inventory, failure settings and degradation
  rate, an event's time, rate and action shares -- and the blocks its actions
  name -- and a transfer's availability limit. `referencesTo` counted all of
  them for the delete gate and the Used-by lists; `influences` now does too.
  *Show ▸ Influences* is `none`, `all` or `selected` (`influenceMode`, which
  reads the old `true` and `false` as all and none): with `selected` every
  influence is drawn, and `_applySelection` marks with `is-chosen` those
  touching any block picked, so a click changes which are seen without a
  redraw; the canvas class `shows-chosen-influences` hides the rest
- the per-index value grid addressed its block by local name, so editing one
  cell of a block inside a sub-system reported "no block named ..."
- the explicit dark theme never defined `--node-fill-parameter`, so a parameter
  node kept its light fill on a dark canvas (the media-query dark block had it
  twice instead)
- `isConstant` followed the *written* name when propagating clock dependence,
  so a rate that read a time-dependent quantity by its local name inside a
  sub-system was reported as constant — and a constant Jacobian is one the
  solver stops refreshing

The index-list work is covered by tests checking a 2-D model against
closed-form solutions cell by cell, a decay chain replicated across three
landscape objects, sub-set and mapped lists routing values correctly, and
partial sums over named dimensions.

**Differential testing.** Where an answer has to match another implementation
of the same published method rather than merely look reasonable, it is checked
against one:

| Module | Checked against | Result |
|---|---|---|
| `src/ode/solvers/ndf.js` | the six ported stiff solvers, and SciPy's BDF and Radau | agree to tolerance on the bundled models |
| `src/ode/core/sparse.js` | the dense LU in `linalg.js` | agrees to round-off |
| `src/domain/lookup.js` | an independent table reader | 68 520 comparisons, 0 mismatches |
| `src/domain/reduce.js` | an independent quantile routine | 52 035 comparisons, 0 mismatches |

The lookup comparison is worth spelling out, because a table reader is commonly
*stateful*: it walks a cursor from wherever the last call left it, so the answer
can depend on the order the questions are asked in. This tool looks the point up
by bisection instead, which cannot. Both were run over every interpolation rule,
cyclic and not, on tables with duplicate x values and single points, at points
inside, on and beyond the ends — 68 520 fresh-instance comparisons and 36 000
sequential ones, with no difference. One deliberate divergence: for a table with
a single point a cursor-based reader returns its uninitialised cache, which is
zero; this tool returns the point's value.

## Index lists

Every block is indexed over an arbitrary number of index lists.
`src/domain/indexlists.js` implements the three kinds (root, sub-set, mapped);
the builder lays the state vector out over every index combination, resolves
references between blocks of different dimension, and applies decay along
whichever list is flagged as the material dimension.

The part that took care is `IndexSpace.projection`: when a block indexed by
`[Radionuclides, Object]` mentions one indexed by `[Radionuclides]`, the nuclide component
has to be carried across and the object component dropped; when it mentions one
indexed by a *sub-set* of `Object`, the carry goes through a lookup table. The
code generator turns those into offset arithmetic, with the tables passed in as
`Int32Array`s. Where a dimension genuinely cannot be resolved the build fails
with a message naming the list and both ways out, rather than guessing.

**Two lists are related through whatever root they share**, not only when one
is defined directly against the other. Each list gets a translation to and from
its root once, and `relate` is then the same two lookups whatever the lists
are. That is what makes an element list mapped onto the materials readable from
a block indexed by a *sub-set* of those materials -- the shape every biosphere
model in the corpus has, and the largest single blocker in the corpus until it was done. Index-name resolution composes the same two steps by hand, one
`if` at a time.

**The element dimension is derived rather than required.** Ecolego keeps an
element list beside the materials because chemistry belongs to the element
and not to the isotope; this tool builds one from the catalogue and leaves it
out of the saved file, so the two cannot drift apart. A model that declares its
own -- an imported one, or one that keeps organic and inorganic carbon apart --
keeps it, and nothing is derived beside it.

**Every material has an element, not only the ones that decay.** A mapping has
to cover the list it groups: read from a block indexed by the materials, a
parameter indexed by the elements has no cell to be read at a material no
element stands for, and the build refuses the model rather than guessing --
*"'Elements' does not cover every index of 'Materials'"*. Ecolego never meets
this, because it only ever adds a material through the Contaminants view and
its index lists are read-only shadows; here the catalogue
takes typed indices, so the gesture needs an answer of its own. The element of
a name that is a nuclide's is its symbol, so stable C-12 joins C-14 under `C` --
one element, and one sorption coefficient right for both. A name that is not a
nuclide's is its own element, because there is nothing else it could belong to.

A *stored* element list -- which is what every imported model has -- follows
nothing by itself, so the editor keeps it in step: adding a material adds its
element and the pair, and removing the last material of an element removes the
element, which is the dance `materialRenamed` does around
`allElements.remove(oldElementIndex)`. Only the element list. A model's own
grouping of its materials -- `Species`, in 32 of the corpus files -- is a
classification this cannot guess at, so a new material is left out of it and
the build says so if anything reads it, naming the list and the missing index.

### One dimension twice

`clashingDimensions` refused a list beside a *grouping* of it and allowed a
list beside a *sub-set* of it, on the stated belief that real models index a
block by a list and a sub-set. That belief was wrong: a scan of every block in
the 87 readable projects finds no block indexed by a list and any ancestor of
it, sub-set or grouping. The rule a project file states is the plain one: no
block may carry two index lists that come from the same root -- two sub-sets
of the contaminant catalogue, say -- and none may be indexed by both the
compartments and the transfers. This tool now applies both, in the editor and
when a file is read, and Ecolego's rule for which lists a block is offered is
followed too: a
compartment or a transfer is not offered the two lists made of the model's
blocks at all, where the panel used to show them greyed.

### Lists derived from the two block dimensions

model C holds one flow per *advective* transfer -- `Q`, indexed by
`AdvectiveTransfers`, a sub-set of `Transfers` -- and every advective
transfer's rate reads `Q` with no index. The builder refused it: a transfer
answered implicitly for `Transfers` itself and for nothing derived from it. Index-name resolution walks the available indices -- the current
transfer's own, the current compartment's, the source and target -- and for
each dimension asks whether the list being searched contains that index, then

```
for each dimension of the block being searched:
    mapped list   -> follow the mapping to the index it names
    sub-set       -> look the index up by name
    root list     -> the index itself
```

so a sub-set is searched by name and a mapped list by the element that maps
onto the block. `derivedIndex` in `src/sim/builder.js` does the same through
`IndexSpace.relate`, for the implicit index and for a written `_source_` or
`_target_` alike; a block the list does not reach is refused, naming the list.
The model builds and runs after this (and after the transport work above,
which it also needs: seventeen of its sub-systems are transports).

### The two material dimensions

Ecolego has three material lists, not one: it makes all three together, marks
each with the role it plays, and keeps them from one flat list of materials:

| list | what it holds | how |
|---|---|---|
| `Contaminants` | every material the model knows | one index per a contaminant |
| `Radionuclides` | the ones that have a half-life | a **sub-set** of it, one index per a radionuclide |
| `Elements` | the element of each | a **mapping** onto it, one index per element |

Ecolego keeps them in step as a material is added: every material goes into
the catalogue, and one that is a nuclide goes into the sub-set and brings its
element with it. All 87 readable projects here carry all three.

This tool had **one** list doing both jobs, flagged `for_contaminants`, and that
turned out to be a difference that costs a user real work. In an imported model
`Radionuclides` carried the flag *and* its `sub_set_of: Contaminants`, so the Index
lists panel took the sub-set branch -- "taken from Contaminants, so they are picked
rather than typed" -- and returned before the add field and the ICRP 107 button.
The only way to add a radionuclide was to type the name into `Contaminants`, come
back, tick it in `Radionuclides`, and type a half-life by hand.

So the role is split in two: `for_contaminants` marks the catalogue -- which is
what the word says -- and `for_nuclides` the sub-set. What each is for:

- - **The catalogue** takes typed indices of its own, and those are materials
  that do not decay. It is not a theoretical case: the corpus carries stable
  carbon beside C-14 (`Carbon_12`, in kgC), `C-12`, `water`, and a
  Lotka-Volterra model whose two materials are `Rabbit` and `Fox`. Blocks are
  indexed by it heavily -- 3,565 transfers, 1,482 compartments, 1,786
  expressions, 491 parameters across the corpus. - **The radionuclides** own
  their indices: this is where a name is typed, where the ICRP 107 browser
  adds, and where the half-lives and the decay chains are edited. Adding one
  adds the material to the catalogue as well; removing one removes the
  material, which is what deleting it in Ecolego's Materials view does. A
  material that should stay in the model without decaying is added to the
  catalogue instead. - **A compartment may be indexed by either**, and one on
  the catalogue decays the materials that decay and carries the rest
  unchanged. That needed no engine change: the decay table is already built
  per list over that list's own indices, and `lambda` reads a name it has
  never heard of as not decaying. It is also what the generated code does --
  it looks each index up in the contaminant catalogue and decays the ones that
  are nuclides, rather than consulting the `Radionuclides` list.

That last point matters for two real files. one far-field model
writes `Radionuclides` **empty** while its material model holds ten nuclides
with half-lives, and Ecolego runs it and decays them. So membership of the
sub-set drives the editor -- where you add, what the half-life table lists --
and never the engine, and the importer repopulates an empty list from the
material model, which is what Ecolego does when a material is added.

**A sub-set of the radionuclides becomes a sub-set of the catalogue.** Making
`Radionuclides` a sub-set makes a model's own selection of nuclides a sub-set of
a sub-set, which neither this tool nor Ecolego has -- the index-list panel greys
"create sub-set" out on a list that is already one. It is re-pointed rather than
refused: the catalogue holds every name the radionuclide list holds, so the
selection is the same selection and everything indexed by it is untouched.

A file written before the split says so in one of three shapes, and
`splitMaterialRoles` reads all three (`src/domain/indexlists.js`): the flag on
`Radionuclides` with `Contaminants` above it, the flag on `Contaminants` with the
sub-set unnamed, or the flag on a lone list with no catalogue at all -- where
one is made holding the same materials. Every block keeps the dimension it was
indexed by, the catalogue starts out holding exactly what the radionuclide list
holds, and the corpus is identical file for file.

### The order of a list

A stored list keeps its indices in the order they were made -- a new one at the
end, an imported one in its file's order -- and the Index lists tab puts them in
another (`moveIndex` in `src/domain/edit.js`). The order decides two things. It
is the order a block's values lie in along the list, since `IndexSpace` numbers
a list's enabled indices in their order and lays a block out row-major over its
dimensions in theirs; and it is the order the indices are listed in everywhere
-- the chips, a block's values per index, the series of a run. Nothing the model
computes reads it: a value set for an index, a sub-set's members and a
grouping's pairs all name it, and decay finds a parent by its name. So a model
run in two orders has the same results under the same names, to within its
tolerance: on a decay chain ndf agreed to 7e-15 of the peak and rosenbrock23 to
9e-15, and dp45 to 2.7e-9, its steps being chosen on the states in their order.

**The materials move together.** `Contaminants` and `Radionuclides` are one
list of materials looked at two ways (*The two material dimensions*, above), as
a rename and a switch already treat them, so a material moved in either goes to
the same place in the other (`followOrder`): just before the first index after
it, in the list it was moved in, that the other also holds, or else just after
the last one before it. What only one of them holds -- a material that does not
decay, in the catalogue -- stays where it is, and the `nuclides` shorthand
follows. Any other sub-set keeps an order of its own, its blocks being laid out
along it: moving Mire in `Object` leaves `Wetland` as it was, and the other way
round.

**On the tab** a chip is dragged to another place among the others, or Alt with
an arrow key moves the one that has the focus a place at a time (left or up
earlier, right or down later); each move is a step of undo, *Move Mire in
Object*. The drag is pointer events of its own, the gesture the transfer grid's diagonal
has (`carry` in `src/ui/carry.js`), not the browser's drag and drop,
which draws a picture of its own and says nothing of where between two chips a
drop lands. The chips wrap into rows, so where one lands is worked out from the
boxes on screen (`chipDropAt` in `src/ui/indexlists.js`): the row the pointer
is in, the gap between two rows split down its middle, and in the row just
before the first chip whose middle is right of the pointer. A press that moves
less than 4 px is still a click, which switches the index off or on, and the
click after a drag's release is swallowed; a finger is left to the browser,
which scrolls the pane under it, and moves an index from the chip's menu
(`indexItems`), where a place is again a place among the chips shown and the
two ends are the whole list's. That menu says the chip's own gestures in words
and has the two that are of the whole list: `setIndexEnabled` for every other
index, or for every one that is off, as one step of undo. Within 36 px of the pane's top or bottom the
pane scrolls, up to 18 px a frame -- only towards an edge the pointer has moved
towards since the press, so a chip picked up near one does not set the pane off
by itself. Escape puts the chip back, and a drawing of the panel under the drag,
by an edit made some other way, lets it go.

**A filter hides chips, and they keep their places** (`chipMove`). A chip moves
among the ones shown; one dropped after the last shown goes straight after that
one rather than to the end of the list, and one dropped beside itself stays,
rather than jumping a hidden one. The filter's text is kept while the same list
is drawn again, which a move does, and emptied when another list is opened; the
keyboard goes back to the chip that was moved or switched (`refocus`,
`changedAt`), since the one it was on went with the panel it was drawn in.

**A run made before a move is a run of the model as it was.** The page's test
of whether to solve, `integrationFingerprint`, holds every list's indices in
their order, so a move is solved and never worked out over the states (*Not
solving again*). The worker and the engines check what the model built into,
and that check could not tell: `layoutSignature` names each block of states by
kind, name, offset and width, and a list put in another order, or a block given
its dimensions the other way round, lays out the same blocks at the same
offsets and widths -- with the values inside each in another order. Worked out
over a held run, such a model would have shown each index another's values. The
check is now `stateSignature` (`src/io/dataset.js`): the layout's signature
without its counts of slots, then each block's dimensions in order, then the
enabled indices of each list those use, in theirs. For `examples/landscape.json`
(one line in fact):

```
v1|n=28|s=compartment:Regolith@0+12,compartment:Water@12+12,compartment:Downstream@24+4|m=
|d=Radionuclides*Object,Radionuclides*Object,Radionuclides
|o=Radionuclides:I-129,Tc-99,Ra-226,Pb-210;Object:Lake,Mire,Forest
```

It is never written to a file. An archive keeps the layout's signature with its
counts, as every file written so far has it, and checks it against the model in
the same file, which built the run in its own order -- so a saved run opens as
it did. The page does not ask an engine to work a moved list out over a run it
holds, but an engine's check is its own: the Python, Julia and C++ engines each
make it (`state_signature`), refuse a turned list and swapped dimensions as *the
states moved*, and go on holding the run, over which the model as it was is
still worked out. The Python signature is the application's to the character
on all 23 examples (`python/tests/test_exports.py`), the Julia and C++ ones on
the landscape above (`julia/test/io/dataset.jl`, `cpp/tests/test_service.cpp`);
each engine's test of the job, and the worker's in `test/run.js`, fails with the
layout's signature put back.

**In the packages.** The Python package's `Model.move_index(list, index,
before=None)` (and `IndexList.move_index`) and the Julia package's
`move_index!` are `moveIndex`, with the same refusals and the same rule for the
materials, and say whether the order changed. The Python one is checked against
the application's editor (`python/tests/test_app_parity.py`, through
`python/tests/node/app.mjs`), the Julia one against the Python one by replaying
its operations (`julia/tools/edit_fixtures.py`: 15,860 of them when it was
written, 181 of them moves). The C++ engine edits no model, so for it there is
only the check above.

### Units per material

Ecolego holds a unit per material (a contaminant’s unit) and a compartment
reads it off the material at the index rather than carrying one of its own:
with its unit auto-managed, a compartment's unit at an index is that index's
material's. 1,588 blocks in the corpus have auto-management on.

A radionuclide's unit is **not** stored. The contaminant catalogue keeps one decay unit
for the whole model and holds every nuclide's own equal to it, so it follows
`decay_unit` and cannot drift from the decay term it labels -- an inventory of a
radionuclide is an activity or an amount and there is no third thing it could
be. Only a material that is not a radionuclide carries one, and the importer
reads a unit off those materials alone, never off a nuclide. That rule also
disposes of the oldest file here, which writes a *half-life* unit in that
field -- `d` on a Cs-134 whose inventory is Bq.

Units are labels in this tool, never arithmetic, so per-material units are a
labelling rule and nothing more:

- a block that states a unit means it at every index -- that is Ecolego's unit
  auto-management switched off, and a concentration in `Bq/m3` must not be
  relabelled `kgC` at one column;
- an inventory that states none takes each index from its material: a state, and
  what hands the values of one on (`holdsInventory` in `src/sim/runner.js`) -- an
  operation over it other than a product, a recorder that watches it, an
  expression that is its name and no more;
- any other block that states none is left unlabelled. A parameter, a table and
  an equation that works something out may be anything, and a fraction or a
  travel time that reads `Bq` in the legend and in the CSV is a statement that
  nobody has made;
- a compartment with no unit is filled in from its material dimension only when
  that dimension has one unit to give. On the radionuclides it always does; on
  a catalogue holding both kinds it does not, and the block is left unlabelled
  so the per-index units can speak.

Measured across the corpus: three projects change a label, and both changes are
corrections. one lake model has one compartment the file left
blank which now reads `kgC` instead of `Bq` -- it is a carbon model --  and
one small test model has four that now read as nothing rather than claiming `Bq`, since
its three materials carry no unit at all.

`IndexOperation` and `Aggregate` reduce a dimension *inside* the model, and
both are here — see `src/domain/reduce.js`. Neither needed new machinery in
the code generator: an index operation is a call to the language's own `sum`
over the target's indices, and an aggregate is the same call over several
blocks, which is literally what an aggregate assembles before handing
the tokens to the ordinary equation compiler. They therefore get the analytic
Jacobian, the dependency ordering and the per-index values without a line of
new codegen — a `max` over four objects differentiates to the derivative of
whichever object is currently largest.

What an aggregate is over may be written as a list or, as an .eco file has it, as one text,
`A + B`. A run reads either, and so does opening a model, which writes the list
(`joinedTargets`): the editor, a rename and the search for what reads a block all go by
the list, and would find nobody in the text.

The one thing built directly rather than through the parser is the reference
node: a reduction pins the dimension *by the list's name* rather than by an
index name, because a target indexed by a list and a copy of it carries the
same index names twice and asking by name would pin the wrong one.

Not carried over from the index machinery:

- an intersection list as a list of its own, and mappings spanning more
  than two lists. A transfer written over one is still read: where the
  intersection is a list the model already names -- which every one in the
  corpus is, a sub-set against its own root -- the transfer takes that list.
  See *What the real files contain*.
- Scenarios as separate runs. A scenario list is read and marked, and left out
  of a reduction's dimension count as the reference does, but this tool solves every
  scenario at once as an ordinary dimension.

### The lists a block has from other blocks

A flux is over what its two ends share, a transport over what it is connected to, an
operation over the transport it belongs to. `givenDims` (`src/domain/edit.js`) says
what a block is given that way and by which blocks, and is null where the lists are
the block's own to choose: one that stands by itself, a flux whose ends do not
correspond, a transport connected to nothing.

**One rule says what a block keeps of its own** (`followingDims`), whoever asks: the
settling after an edit, the settling of a model as it is opened, and a box under
*Indexed by* before it is pressed (`dimensionsWith`, `whyNotIndexed`). It is over each
list it is given, or over a part of that list in its place. Beside those a flux may
have the scenarios, one of which is live at a time, and a list that it is added up
over where it says so (`sum_extra_indices`). What else it has follows from nothing any
more, and goes. The scenarios are the list that says it is them -- or, where that is
itself defined from another, the one it comes from (`scenarioRoot`) -- and every list
that comes from it, by sub-set or by grouping (`scenarioLists`, both in
`src/domain/indexlists.js`). A run, an edit, the page's choice of scenario and what is
worked out before a run all go by those two. To a run they are one dimension, so a flux
kept to a few of the scenarios is over the scenarios, and neither end has to have them.

**Whose word a list is can only be told before the edit.** A flux on `Wetland` between
two ends on `Wetland` has it from them; between two on `Object` somebody has chosen
it. With the ends changed the two look the same. So what the blocks that hang on this
one are given is taken first (`givenBefore`, `connectionsGiven`, `beforeMoving`), and a list
that was among it goes as the ends do.

**A part that somebody has chosen stays, whatever becomes of it.** Whether one list is a
part of another is told by its indices, and those can be edited: a sub-set is given an
index its list has not, or loses the last it has. A flux kept to it would then be taken
for one whose list follows from nothing, and be given the whole list in its place: it
would act on all it was kept from, and nothing would say so. Where the ends have not
moved, `followingDims` is therefore told that the lists stand as they were stated
(`stated`), and the build says what is wrong with the one that no longer is a part.
And what a list is made from can be chosen anew: with the part, or the list its ends
are over, made a list of its own, nothing is left to say that the one is a part of
the other. That edit is refused, with the flux and the two lists by name
(`refuseWidened`).

**A value goes with its index and not with the list it was written under**
(`fitEntries`). A list and its sub-sets are a **family** (`listKin`,
`src/domain/indexlists.js`), and an index is the same thing in all of them, so where
one gives way to another the values go over to that one. Only those of an index it has
not got go, and those of a list that is gone altogether. They are counted
(`takeValuesGone`): which blocks lose something follows from how they hang together, and
no single edit knows, so `modelChanged` asks once the model is settled and says it in
one notice.

`within` goes by the indices as well as by `sub_set_of`. The radionuclides are a
sub-set themselves, of the materials, and so is a model's own selection of them: by the
name alone neither is a part of the other, and a flux for the mobile ones would be
widened to all.

**A model that is opened has to be the model the engines run.** They run the file as it
stands. The application settles it first, and so do the Python and Julia packages, so
what the settling takes away it takes away of a file that nobody has edited, and nothing
is refused or said by any engine. The rule may take away nothing that a run reads.

`test/givendims.js` holds all of this, with files run before and after they are opened.
The two packages settle and edit by the same rules (`python/kompartment/model.py`,
`julia/src/model/normalise.jl` and `edit.jl`), in the same words where one refuses. That is
checked on models and edits drawn at random (`drawn_over_lists` in
`python/tests/helpers.py`): `test_app_parity.py` makes each edit in the application and in
the Python package and compares the model, or the refusal, after every one, and the
Julia edit fixtures replay the Python package's. `KOMPARTMENT_LISTS_FUZZ` is over how many
models, 24 unless it is given.

### What an index may have of its own

An entry of a block is what one index has instead of the block's own value.
Three tables say which keys it may have, each beside the code that asks:

| Table | What it says |
|---|---|
| `VALUE_KEYS`, `src/domain/project.js` | what a run reads of an entry; each engine has the same table |
| `ENTRY_KEY` and `ENTRY_EXTRA`, `src/domain/edit.js` | the columns of *Values per index*, the block's own value first; the (i) panel, the report and the count of what is set go by them too |
| `entry` in `BLOCKS`, `src/domain/modelshape.js` | what a file may have there without a warning |

**A key that the second has not got does its harm in silence.** A kind of block
without an `ENTRY_KEY` has a grid all the same, and what is typed in it is kept
under the word `undefined`, which no run reads and nothing complains of; and
what a file has set for an index is run by and shown to nobody. So
`test/perindex.js` holds the three together for every kind, with the few keys
that are given elsewhere named one by one in the test. For the blocks that
remember it also sets each key at one index and runs the model: what comes out
has to change there, and nowhere else.

**A blank box is the block's own.** That leaves no room for a value that is
itself nothing, and *no trigger* is one: an index may be the only one that
nothing resets. The lists of triggers and of directions therefore have a first
choice that is the block's own, and an index's own choices carry a `=` in the
list (`=Passed`, and `=` alone for *never*), which is taken off before anything
is written.

**What no run reads has no box.** `entryKeys` is what a kind may have at an index,
and `entryKeysOf` what a run reads of it in this very block, which is less for four:
the last compartment of a transport starts as the first one does, an operation over a
transport and its counter are worked out from the chain, and a release is what the
path it leaves has let go. The grid, the picker of indices and the count of what is
set go by the second. `startsAs` is the compartment whose `initial` a compartment
starts with, for the Information view, the mathematics and what an app's box may be
tied to.

**The grid has columns of a least width** (`--least` in `css/app.css`), so that a
narrow window makes it scroll sideways and not its boxes too small to read. Each row
is a grid of its own with the same template: a cell with nothing to show keeps its
place, or every box after it stands under the heading before its own. The names stay
at the left edge, over the boxes that go in under them, and the list is a stacking
context of its own, so that what is over its rows is not over an equation box that is
open above it. The one row under the picker is not scrolled, since its equation box
opens over what lies below the list, and has every column in the width there is.

**A box with a line for each thing in it** -- the points of a table, the blocks of an
aggregate, the values of a distribution -- is as high as the lines it opens with and
one more, between the fewest and the most its form has room for (`rowsFor` in
`src/ui/lookup-editor.js`). It says so by `rows`, which a `min-height` in the
stylesheet would overrule: there is none for every `textarea`, and one that needs a
height of its own has it from its class.

**What is wrong at an index is refused as it is on the block.** `DIRECTIONS`
are the ways a trigger may fire, and an unknown word for one is an error at an
index as well. Read as `both`, which is what no sign comes to, it would fire
where the file says nothing of the kind.

**A kind of block is called by a name** (`kindName` and, with its article,
`aKind`, in `src/domain/blocks.js`), wherever one is spoken of in a sentence.
The keys are words for a file: `min_max`, `waste_package`, `block_reduction`.
`KIND_LABEL` has the same names in the plural, for headings.

## Importing .eco projects

`src/io/eco.js` reads an Ecolego project. Three dependency-free supports: a ZIP
reader (`zip.js`), a raw-DEFLATE decompressor (`inflate.js`, for platforms
without `DecompressionStream('deflate-raw')` — Node before 20.12, older Safari),
and a small XML parser (`xml.js`, because Node has no DOMParser).

Two container formats are accepted: a ZIP with `model.xml` at its root
(Ecolego 6), and a bare XML file, usually UTF-16BE with a BOM.

### An empty list of times

The list of discrete output times holds a custom time series, and in every one
of the eleven assessment models of one series it holds an empty one, its values
written as `[]`.

Read as `[]` -> `''` -> `split` -> `['']` -> `Number('')` -> **0**, and
`Number.isFinite(0)` is true, so each of those models arrived with a second
output series holding the single time zero -- before the start of a run that
begins at 2000. Harmless, since the solver never reaches it, and invisible:
the times it contributes are clipped away and the count beside the series said
nothing.

What found it was the saved-times warning added for exactly this shape of
silence -- *Series 2 (1 times) is entirely outside the run (2000 to 1.02e5), so
it saves nothing* -- appearing on all eleven models at once, which is not what
eleven independently-written assessments look like. The fix is to drop empty
tokens before they are read as numbers rather than after.

### Endpoints

A project's simulation settings list the blocks Ecolego keeps results for, and
the run writes a result series for those and for nothing else. This
tool keeps every series a run produces -- they are worked out from the states
on request, so holding them costs nothing until they are asked for -- so the
list decides nothing about a deterministic run. It is still the modeller's own
answer to "which of these three thousand blocks did I want?", which is exactly
what a probabilistic run should keep, so it is read into `simulation.endpoints`
and the endpoint picker opens on it.

Two things about the file are worth knowing. **The ids repeat**: Ecolego lists
an endpoint once per index, so model B lists 746 of them for 102 blocks. A
repeat is not a fault and is not counted as one. And
**an id is a qualified name** here (`NearField.waste_domain_length`), which is
what it is matched by first; `blockNameById` answers for the blocks this tool
had to rename, and it is consulted second because it is older than the model --
it was built before groups were flattened, so a block that moved out of a group
is under a name the map no longer knows.

### What the file says about itself

A project's properties carry the author and the comment as named properties,
not as elements of their own. Read as an element of its own, which is what this
did, the comment was never found and every imported model arrived with an empty
description. `propertyText` — which the importer already used for the awkward
properties elsewhere — is where it actually is.

The name a project declares is `model` in **every** file in the corpus —
Ecolego's default — so the file's own name is used instead when there is one;
the declared name is kept when it is anything else, and when there is no file
behind the XML. This was visible before it was understood: an exported HDF5
file called a whole safety assessment `model`.

`.version`, a properties file at the archive root, is the only thing in a
project that says which version of Ecolego wrote it.

All of it goes into the model's description, together with a count of what came
across, what the model is indexed by and what a run of it does
(`describeModel`). The counts are taken at the end of the import rather than
while reading, so they are of the model as it ended up — after blocks are
renamed, groups flattened, sub-system interfaces connected and unreachable
targets dropped — rather than of the file as it was spelled.

### Measured against 199 real project files

The importer was **validated against the `.eco` files on this machine**, not
only against synthetic fixtures. Current state:

| | count |
|---|---|
| `.eco` files found | 200 |
| Ecolego 6 format — imported without error | **71** |
| of those, validated and code-generated | **35** |
| Ecolego 4/5 format — refused with an explanation | 106 |
| other containers — not recognised | 23 |

Why the 36 that import but do not yet build:

| | count | |
|---|---|---|
| unresolved name | 18 | a block type this tool skips, read by an equation |
| index projection | 6 | index-list relations this tool cannot resolve |
| missing function | 5 | user-defined functions and PDFs — the functions are supported now; see below |
| other | 7 | one each; see the list in the run log |

**Models with no compartments now run.** They were 15 of the failures and are
the commonest shape in the corpus after the transport models: they read a
release computed elsewhere and work out a dose, so there is nothing to
integrate. The algebraic blocks are evaluated over the output grid instead --
the same generated function, called on a grid rather than by a solver. Ten of
the fifteen build and run; the rest stop on a skipped block type like everything
else. A model with neither compartments nor equations runs as well: refusing
one meant that emptying a model, or starting one from nothing, reported a fault
in the file, and an empty chart with a note in it beats an error message.

**Sub-systems used to be the biggest blocker, and are supported.** 26 files failed
on a qualified name; none do. 66 of the 71 importable models use sub-systems —
1325 of them across the corpus, nested up to five deep — so this was not an
optional feature but the shape real models are written in.

**Lookup tables were the next biggest, and are supported.** They took the count
that builds from 7 to 21. 3382 tables come across, in 28 files, carrying 238 469
points; 148 of them are argument-keyed. None is skipped.

**Two-dimensional index references work too**, and no file now fails to
parse: `M[_Ra-226][Pb-210]`, `Ecosystem_area_objects[11][Lake]`. That was 7
files, which turn out to be three distinct models copied about; each has now
moved on to its own next gap — an element/nuclide relation, an index
aggregation, and user-defined functions — so the build count did not move. The
gain is real but not yet visible in that column, which is worth saying plainly
rather than quoting the parse count as progress. (The third of those, the
functions, is supported now — see "User-defined functions".)

**Index operations and aggregates are supported too.** 185 index operations and
11 aggregates come across, in 18 distinct models. None of those models builds
yet — every one is held up by something else, mostly the element dimension
below — so the count in the table above did not move. What can be checked
without a working build is the semantics, and that is checked: **all 185 index
operations and all 11 aggregates (76 targets) satisfy Ecolego's own dimension
rule**, which is what the index-operation rule and the aggregate rule
enforce. Twelve reductions of block types this tool does not have are skipped
and listed in the import report rather than left dangling.

Two smaller fixes found while testing the lookup feature account for part of
the same jump, and are worth naming because both were silent:

- **A block with no index lists was being made per-nuclide.** An `.eco` file
  states every block's dimension, and an empty one means *scalar*. The importer
  dropped the empty list, and `Project`'s "one value per nuclide unless told
  otherwise" default then took over — which gave every scalar parameter a
  nuclide dimension and made each equation that read one from a non-nuclide
  block unresolvable.
- **A reference inside a sub-system was classified by its written name.**
  `makeLocator` resolved `Water` to `NearField.Water` correctly and then asked
  `stateByName.has('Water')`, which is false, so a compartment reference was
  treated as algebraic and read out of the wrong array. The generated code was
  wrong rather than broken: it compiled and ran.

### What the real files contain

Several things the format's own documentation does not settle, each read off the
corpus and covered by a test:

- **Index ids are scoped to their list, not global.** Two lists may each hold an index with id `H`. The file format resolves an entry's ids against the
  *block's own* index lists, positionally; a global id map silently attaches
  entries to the wrong dimension.
- **A transfer and a transfer coefficient have opposite donor defaults.** The
  file format makes a plain transfer an absolute flux and the legacy transfer
  coefficient a rate times its donor. Defaulting every transfer to
  multiply-by-donor silently multiplies fluxes by their donor compartment.
- **`source` and `sink` are components, not connections.** Transfers attach to
  them; they are Ecolego's model boundary, which this tool writes as a null
  endpoint. Treating them as unsupported blocks left transfers dangling.
- **Names are not unique.** Two blocks in different sub-systems may share a
  name, so name mapping has to be keyed by block id.
- **Hyphens are escaped** as `&#45;` inside attribute values, so a block type
  with a hyphen in its name arrives with an entity in its place — the XML
  parser must decode entities in attributes.
- **A transfer's dimension is not a choice.** It is the intersection of its two
  ends' index lists, kept in step as either end changes, and no file format in
  this family offers a picker for it. What makes the rule total is the check on
  adding a transfer,
  which refuses the connection outright unless the two ends correspond position
  for position: the same list, or one a sub-set of the other with a shared
  root. Positions are matched by **root**, not by order, and the scenario
  dimension is left out of the whole computation, as the desktop tool leaves
  it out.

  So a flux here takes what its ends share, and takes it again whenever either
  end changes — the same arrangement the derived units already have, one pass
  after each edit rather than a listener per transfer. Measured against the
  corpus first: of **8,879 imported transfers, 8,875 already had exactly that
  dimension**, and the other four are scenario-only fluxes that the files
  themselves write as scalar, which is what excluding scenarios produces.

  **What this tool keeps that Ecolego has not.** Two of `landscape.json`'s three
  transfers are shapes the desktop tool would refuse: one runs from
  `[Radionuclides, Object]` into `[Radionuclides]`, summing over the objects,
  and one is narrowed onto `Wetland`, a sub-set of what its ends share, so a
  loss applies only to the wetland objects. Both are worth having. So the
  derived dimension is what a flux gets and what it follows, and a *narrowing*
  the model states — the same dimensions, some of them taken to a sub-set — is
  left alone. Dropping a dimension is not a narrowing but a reduction, and
  neither is an empty one: reading `[]` as "a narrowing of everything" left
  every scalar flux scalar whatever happened at its ends. The rule in full is
  under *The lists a block has from other blocks*.

  The two are not kept on the same terms, and the difference took a second
  pass to get right. A narrowing is unambiguous: every cell of the flux still
  names one cell at each end. Ends of *different* dimension are not, and the
  first version of this tool let them through in silence. The desktop tool
  refuses a transfer whose two ends do not agree on their scenario dimension
  count, and its dimension rule then assumes as much. A flux that carries a
  dimension one end has not got reaches
  that end's one cell from every index of it: the engine emits one loop over
  the flux's own index space, and the end's offset does not move as the extra
  dimension is walked, so `out[target] += f` accumulates. A total delivered
  into a target, or a donor drawn down once per index. Mass is conserved; what
  is lost is that the model ever said so, and a number that is a total reads
  exactly like a number that is not.

  So the shape is still allowed — a discharge from every landscape object into
  one downstream compartment is a real model, and writing it as twenty
  transfers is not better — but only where the flux says `sum_extra_indices`,
  and the default is Ecolego's refusal. `summedDims` in `src/domain/indexlists.js`
  is the rule, `Project.validate` is the gate a file passes, and the settings
  dialog offers the tick exactly where there is something to add up. The cost
  of the change is measurable and was measured before it was made: **0 of
  48,016 fluxes across 134 real models on this machine** have the shape, which
  is what a corpus written by a program that refuses the shape should look
  like. The one model here that did was `examples/landscape.json`, which now
  carries the flag and a comment saying why.
- **A dimension with no index list named is a dimension, not the lack of
  one.** Ecolego has a fourth kind of index list this tool does not: an
  intersection list, which a transfer between two compartments with different
  sets of indices uses to hold only the indices present in both. It has no
  name and no id, so the file writes it as nothing at all. Read as written,
  that transfer is a scalar between two compartments of 49 indices, and the
  build refuses it — *"'A' is
  indexed by 'Contaminants', which 'flow' is not indexed by and cannot reach"*.
  94 transfers in three projects here are that shape. Since the intersection is
  by index **name**, a sub-set *is* the intersection of itself and its root,
  and all 94 are exactly that pair — `Contaminants` against `Radionuclides`,
  either way round — so the transfer takes the sub-set. Two lists that merely
  overlap have an intersection no list of the model names; there is nowhere to
  put that, so it is reported rather than guessed at.
- **Stable isotopes** appear in material lists with an infinite half-life.
- **An index name is raw text, not an identifier.** index parsing
  reads to the closing bracket and no further, which is the only way
  `A[F.18:00_51_FORSMARK]` and `A[B.04:00_205_BARSEBÄCK]` can be read at all.
  Tokenizing the contents also left `Cs` inside `A[Cs-137]` looking like a
  block reference to anything walking the token stream, so renaming a block
  called `Cs` corrupted the nuclide name.
- **A reduction's dimension count excludes the scenario list.** Ecolego counts
  a block's dimensions without it, so a block indexed by `Scenarios × A × B`
  and reduced to `A` is reduced over `B`. Eight blocks in the corpus are shaped
  that way, and reading them without the exclusion reduces the scenarios. The
  file marks which list is the scenario list.
- **A model keeps two nuclide lists, and indexes compartments by either.**
  `Contaminants` is the catalogue and `Radionuclides` the sub-set of it that
  decays; different models use different ones, and one uses both. Decay is
  therefore computed per list, over that list's own indices — treating one as
  *the* material dimension left every compartment indexed by the other with no
  decay term at all, which is a wrong answer that looks like a right one.
- **`nuclides:` must not add a list beside one the file already states.** The
  shorthand synthesised a second `Radionuclides` list, no block was indexed by it,
  and it was the one `materialList()` returned — so every imported model ran
  without decay. Two bugs, one symptom, both silent.
- **Index brackets are matched by name, not by position.** Index-name resolution gives each of the target's dimensions
  whichever written index its own list contains. 200 of the 506 two-bracket
  references in the corpus are written in an order a positional reading would
  get wrong.
- **A lookup table's points are one array per entry**, written by
  the array syntax — `[0.0, 10.0, ...]` — in two parallel elements, one for
  the points and one for the values. The two are walked to the shorter of
  them, so a truncated file loses the tail rather than the table.
- **A transfer saved by Ecolego 5 keeps its rate where an expression keeps
  its equation.** Ecolego decides what an entry carries from the block it
  belongs to, never from the label on the entry, so for Ecolego that equation
  is the transfer's rate, and `readEntries` reads it as one. 61,074 transfer
  entries in 85 of the files here are written that way, the whole near field
  of one base-case model among them; taken at their label, every one of those
  rates is 0, and the model builds, runs and releases nothing.

Where a file's own writer and its reader disagree, the reader wins: block type
names and their defaults are taken as the file spells them.

### Sub-systems

Ecolego organises a model into sub-systems, which nest, and **scopes names
inside them**: two compartments called `Water` in different sub-systems are
different compartments, and an equation inside one of them that writes `Water`
means its own.

This tool keeps a block's own `name` and adds a `system` — the dotted path of
the sub-system holding it. Its **qualified name** (`NearField.Water`) is the
one string the rest of the application addresses it by, so a model with no
sub-systems is spelled exactly as it always was, and nothing outside
`src/domain/systems.js` had to learn about the hierarchy.

Four rules, all taken from the source material rather than invented:

1. **An id is `namespace + "." + name`.** The id rule builds it against the nearest *namespace* sub-system.
2. **A group sub-system is not a namespace.** A plain grouping declares no namespace, so the id rule skips it, so its blocks belong to the
   sub-system around it, which is what the ids in the file already say. It
   comes across as one of this tool's groups, which change no id either: see
   *Groups*.
3. **How a reference resolves is the mirror of how it is written.**
   The desktop tool writes a target's *local name* when it shares the writer's namespace or sits at the root, and its
   *full id* otherwise. So a bare name is mine, or failing that the model's; a
   dotted name is a path from the root. An intermediate ancestor is deliberately
   **not** searched — Ecolego never writes such a reference, and an outward walk
   would resolve names it never meant, possibly to the wrong block.

4. **A connection belongs to its donor's sub-system.** `Sub.C1 -> C2` is a
   transfer *out of* `Sub`, and it lives in `Sub` — so its rate equation is
   written and resolved from inside `Sub`. Counted over the real files here:
   of the 1,333 transfers whose two ends are in different sub-systems, 1,333
   sit with the donor and **none** at the top level; all 358 outflows sit with
   their donor too, and every one of the 4,648 transfers in the corpus keeps
   the rule. A connection with no donor — a source, or an inflow from outside —
   has only its receiver to follow.

   This is an invariant and not just a default for new connections, so a
   compartment, a far-field path or a set of waste packages that moves takes
   its outgoing transfers and its source terms with it, and re-attaching a transfer's donor end moves the transfer.

The format has one genuine ambiguity, which Ecolego shares: with a `Volume`
inside `A` and another at the root, both are written `Volume`. The nearer one
wins, which is the only reading under which a sub-system's own block is its own.
Connection endpoints avoid the ambiguity by being ids: a name that already names
a compartment is that compartment, and only otherwise is it read relatively --
without which a connection inside a sub-system could never reach a top-level
compartment whose name the sub-system also uses.

### Output times

A project's simulation settings say how Ecolego reports results, and this tool
used to ignore all of it and default to 250 logarithmic points. It is read now:

- The output option chooses between Ecolego's three output modes — the
  solver's accepted steps (*Produce no additional output*, Ecolego's default),
  those plus the specified times (*Produce additional output*), or the
  specified times alone (*Produce specified output only*). Older files write
  the mode's place in the list, 0, 1 or 2, rather than its words; both are
  read. Batch mode overrides the option, because the output mode tests it
  first.
- The list of time series and the discrete times hold the series: geometric,
  linear, linear by increment and custom. The first two map straight onto
  this tool's own; an incrementing one says how far apart its points are rather
  than how many there are, and is converted, with a warning when the step does
  not divide the span evenly. The date-based variant is not read.

- - A series' own first and last time may be the “not set” sentinel,
  `-792842341234.234` — the one magic double a project file writes wherever a
  number was left alone, and which appears somewhere in 86 of the 87 projects
  here (mostly as a step size, which this tool does not read). All three
  generators open by replacing it with the simulation's own start and end, so
  it is read as absent, which is what this tool's series mean by an empty
  *from* or *to*. Read as a number instead it is a time 800 billion years
  before the run, and the series that says it produces nothing at all: 28 of
  the 145 series here have it as a start and 23 as an end.

Across the 87 readable projects here: 43 ask for specified times, 44 for the
solver's own steps, four carry five series each, and one carries a list of
discrete times. None of that used to come across.

### Sub-system inputs and outputs

Ecolego routes a value across a sub-system boundary through three blocks: a
model output lists blocks inside its sub-system that may be read from outside,
a model input lists blocks inside its own that may be fed from outside, and a
connector between them carries pairs naming one of each by GUID. They exist so that a
sub-system can be lifted out as a black box, put in a library, and dropped into
another project with its wiring left loose, ready to be connected.

There is nothing to build on there — this application has no such library — but
*not* carrying the wiring is not neutral, and this is the trap. What a
connection means is written into the generated code: the fed block's
whole calculation is replaced by a reference to the block feeding it. An
unconnected input is a **placeholder**, and every one in the corpus reads `0.0`
or a constant. Read without the connections, a model does not fail — it runs,
and reports zero. one comparison model had **117 of its 324
series identically zero** that way: a whole biosphere object receiving nothing
from the near field.

So the three blocks are read for their wiring and then thrown away, and the
wiring is written straight into the blocks at each end:

    fed block's equation  :=  feeding block          (one source)
                              sum(a, b, ...)         (several)

Where several outputs feed one input they are combined with the operation the
input names — a model input’s operation is `ADD`/`MAX`/`MIN`/`MEAN`/`PRODUCT` and
this tool's own functions happen to be spelled the same way. A file that names
no operation for a multi-source input adds them, which is the format's default.

Three details the corpus forced:

- **Either end can be a transfer.** 25 of the 41 sources and 11 of the targets
  are, and what is read and written is the transfer's rate as its own equation
  gives it, not that rate times what its donor holds. (It makes no difference
  to any real file: every transfer involved is an absolute flux, so rate and
  flux are the same number.)
- **A fed parameter becomes an expression.** It no longer holds a number of its
  own, and a parameter here is a number. one base-case model's two fed blocks are
  parameters carrying 52 per-nuclide values each.
- **The fed block's per-index values go.** The generated code reads none of
  them — the connection replaces the calculation at every index — so leaving
  them would override the connection at exactly the indices the model wrote
  down.

An input connected to nothing is left exactly as the file has it: it is a
socket, and an empty socket says nothing about the block behind it. Three of
the 13 projects that carry an interface are in that state, with 11 interface
objects between them; the other 10 carry 41 connections.

### General variables

A general variable stands in for one of a list of blocks. The modeller lists
the blocks it may stand for and chooses one -- per index, if need be -- and the
file records the choice as the general variable's equation: the chosen block's
name and nothing else. Ecolego generates its code as it does an expression's
and schedules it as an expression whose evaluation it manages itself, so what
a general variable works out is exactly the block it names. Nor has it a unit
of its own: Ecolego shows the chosen block's, and keeps a copy of it in the
file.

So `src/io/eco.js` makes each one an expression whose equation is that name.
`settleGeneralVariables` then gives it the chosen block's unit, once every
block is in -- after the renames and the sub-system wiring, so the block is
found by the name the model ended up with, the way a run finds it; the copy in
the file stands only where the chosen block has no unit. The list itself is a
choice this tool has no block for. The blocks on it are in the model in their
own right, so nothing numerical is lost, and the import report names, for each
general variable, the block it reads and the ones it was chosen over: choosing
another is writing its name into the equation. A general variable with nothing
chosen, which Ecolego will not run, reads 0 and is named. The oldest files
spell the block differently and give the choice and the list by identifier
rather than by name; those are read too.

68 of the files here carry 208 general variables between them, each choosing
an expression or a parameter for every index at once, out of a list of one to
eight. In one base-case model three of them carry the well water and the
direct contamination of crops and pasture into the dose calculations; left out,
every equation that reads one names nothing, and the model cannot be built.
Imported and run here, that model matches Ecolego's own run of the same file to
the tolerance of Ecolego's run: the three general variables to within 2.1e-5
of their peaks, the total dose to within 1.1e-6 of its peak.

### An assessment's stored runs

An `.eas` carries the runs Ecolego made of the model, and `src/io/ecoruns.js`
reads them beside the model rather than into it: they are another program's
answer, kept to be compared with, and are not saved with the model.

`simulation.xml` describes each run -- single or probabilistic, its name and
date, its time unit and absolute tolerance, and every output it saved with the
index lists and the unit of each -- and each run's numbers are in a file of
their own under `simulation/results/`, named by the run's identifier. Ecolego 5
kept one run, in `results.dta`, under an entry name written with backslashes.
A result file is a 1024-byte header holding two big-endian 32-bit integers --
how many simulations, how many output times -- and then one block per output:
a 64-byte header, which is the output's 128-bit identifier as two 64-bit halves,
the low one first, and the byte count as a 64-bit integer, followed by that
many bytes of big-endian doubles, simulation by simulation, time by time, cell
by cell. An output that cannot change over a run is stored once per simulation
rather than once per time, and the output times are themselves an output,
called `time`. Nothing is decoded until a run is shown, and then only that
run's file.

**A result file can run past a gigabyte** -- a run of a large model saves far
more numbers than any model holds -- and it is never held whole. `unzip` is
told which entries are result files (`isResultFile`): one may expand to 64
times what it takes in the archive (`LARGE_RATIO`), never less than the 256 MB
any other entry may and never more than 2 GiB (`MAX_LARGE_INFLATED`), and
outside the archive's budget, since numbers compress a few times over and a
file built to exhaust memory a thousand. The claim is checked when the entry is
read, not when the archive is opened, so a bad one costs its run and not the
model. Nothing keeps it: `take` inflates it afresh, and `stream` hands over the
platform inflater's chunks as they come, off the page's thread.

A run's `prepare` reads its file from that stream (`readResultStream`): the
blocks `loadRun` will use -- the times, and the outputs of blocks this model
has -- are gathered from the chunks they arrive in and decoded when their last
byte is in, and the rest are stepped over; nothing the file says is allocated
before its bytes have come. The page awaits it before a run is shown: opening
the file (the progress bar's *Reading the run Ecolego stored*), picking a run
beside, opening one, and applying new percentiles to a probabilistic one.
`load` then makes the series, letting go of each decoded block as soon as its
series are made, so the run is never held twice over; unprepared, it reads
the whole file with the bundled inflater and decodes it the same way
(`decodeResultFile`). The two give the same series to the last bit.

Two conventions differ between the versions, both measured on one silo
assessment saved by each:

- **Which index runs fastest.** Ecolego 6 writes a block's cells with the first
  of its index lists fastest, Ecolego 5 with the last. Read the other way, 203
  of the model's 255 inventory cells landed under the wrong source. A run says
  which version wrote it by carrying an identifier of its own, which only
  Ecolego 6 gives it.
- **What a transfer is.** Ecolego 5 stores a transfer's rate, which is what a
  transfer's series is here; Ecolego 6 stores the flow of one that multiplies
  by its donor, the rate times the donor's amount -- 33 of 33 such transfers in
  the one file, 35 of 35 in the other. The flow is divided by the donor's
  stored series at the same index. Where the donor holds less than the run's
  absolute tolerance, or less than a trillionth of its own peak, the quotient
  is the solver's rounding -- a backfill of 8e-10 Bq under a tolerance of 1 Bq
  made a rate of 1e4 out of one of 1e-5, and one of 5e-125 Bq a rate of 6e121 --
  and the point is left out as NaN. A transfer whose donor was not saved
  cannot be divided, and is counted with what was left out.

Series are labelled as this tool labels its own, through the importer's map
from the file's identifiers to the names the blocks were given, so renamed
blocks match. An output of a block type this tool does not import, of a
sub-system, or of another model's block is counted, not kept. The units are
the file's, with two exceptions: a transfer is given this model's unit for it,
which says the same quantity another way (`year^-1` in the file, `1/year`
here), and the run's time unit goes through the importer's own map of
spellings (`y`, `Years`, `a`), since a stored run is drawn only while the model
runs in the unit it was made in. How many of a run's outputs name a block of
the model is counted from its description alone, without reading its numbers,
and the run shown first is one with any -- an assessment can keep archived
runs of another model -- then the current one, then the newest.

Read against this tool's runs of the same model, the silo assessment saved by
Ecolego 5 agrees at every one of 496 blocks to within 1.4e-4 of the block's
peak, and the one saved by Ecolego 6 at 90 % of them to within 3e-5. Its one
outlier is a concentration in a compartment holding less than the absolute
tolerance, where neither solver controls its error.

**A probabilistic run is the same file with a simulation per realisation** --
`PROBABILISTIC` in Ecolego 6's description, `Probabilistic` in Ecolego 5's --
and every convention above holds within each realisation; checked on
assessments saved by both versions, where a realisation of a parameter sweep at
the nominal values is bit for bit the single run of the same model, and where
every sampled cell lies inside its own distribution's bounds only when the
version's index order is followed. The count is the header's: the description
says it nowhere (`simulation-info-n` is 0 even for a Latin hypercube run of a
thousand). Ecolego 6 writes the output times into every realisation's row of
`time`, Ecolego 5 only into the first, so the first row is read. What Ecolego
saves beside the series is every parameter, as a value that cannot change over
the run -- one per realisation, so the draws themselves -- and no statistic and
no single run.

It comes in as a sample here is drawn (`loadRun`, given the percentiles):
every series read realisation by realisation into one realisation-major array,
a transfer's flow divided by its donor within each realisation before anything
else -- the median of a quotient is not the quotient of the medians -- and then
each series summarised by `quantiles` and `meanOf` from `src/sim/spread.js`,
the functions a sample here is summarised by, at the model's percentiles. A
value that cannot change over the run is summarised over its one number per
realisation and marked `flat`, as a varied parameter of a sample here is. The
summary is cached against the percentiles, so **Bands…** reads the file again
rather than keeping every realisation in memory beside the bands. A single run
is shown before a probabilistic one, since a run here is one.

Checked against the statistics Ecolego exported of the same runs -- the mean,
median, 5th and 95th percentiles of a total dose over 101 times, from runs of a
thousand realisations saved by each version: **the mean agrees to the last
digit at every time**, which says every realisation was read whole and in
order. The percentiles do not, by design: Ecolego's are the average of the two
realisations either side of `q·n` (numpy's `hazen` reproduces all three
exactly), where this tool's are the one realisation at `round(q·(n−1))`. The
two are a realisation apart -- 0.9 % at the median, up to 18 % at the 5th
percentile early on, where the dose spans many decades and neighbouring
realisations are far apart -- which is less than either percentile is known to
from a thousand draws. One definition is applied to both runs, so a band beside
a band compares like with like.

### Discrete transfers

A transfer in Ecolego may be given a discrete event, which makes it a
*discrete transfer*: it is left out of the derivative altogether, and each time
the event fires it moves, in one jump, its equation times the donor (or the
equation itself, where it does not multiply by the donor). Every transfer set
off by one firing takes its share of the state as it was before any of them
moved. Ecolego's discrete events are its triggers, so each such transfer comes
across as an *Event* set off by the trigger its event names, with a move of
the share from the donor to the receiver (an outflow to the boundary has no
receiver here and moves out). Left out, with the reason in the import report:
a transfer that moves an amount rather than a share of its donor, one whose
share or event differs between its indices, an indexed event named as a whole,
and ends not indexed as the transfer is. And said where the two semantics part:
here the events of one crossing act in turn, so a transfer that takes from a
compartment another one set off by the same event has just moved out of comes
with a warning naming both.

Exported, an Event set off by a trigger whose actions are all moves goes back
as discrete transfers -- one per move, numbered when there are several -- with
the trigger as the event; one whose moves take from where another of its own
moves has been is left out and said, since Ecolego would take every share
from the state before. Checked in Ecolego itself: the export fixture's
discrete transfers run there to within 2e-9 of a run here.

A block's comment comes across with its line breaks. Ecolego 6 keeps it as a
named property of the block and Ecolego 5 as an element of its own; both are
read, the property first, and the export writes the property, which Ecolego
reads with the line breaks it had (it reads the other too, joining its lines).

### What Ecolego 4 and 5 wrote otherwise

Four things an older file writes otherwise than Ecolego 6, each read the way
Ecolego's own reader (6.5) reads it:

- **The parameters, in a model of their own.** Ecolego 4 wrote a model's
  parameters in a parameter model of their own, after the block model.
  Ecolego reads that model as it reads the block model, and a parameter as a
  parameter wherever it stands, so the importer reads both models in the
  file's order. On this machine two files, both Ecolego 4, hold 981
  parameters that way.
- **A lookup table's time points, once, ahead of its entries.** Ecolego keeps
  the last time points it has read in a block and pairs each entry's values
  with them, forgetting them only at the end of the block. So an entry with
  no times of its own takes the last ones read before it in the block: the
  table's own, or an earlier entry's. Ecolego 6 writes the times into every
  entry; 23 files here, most of them Ecolego 5, write them once, for 1,425
  tables.
- **An index known by its name.** Ecolego never reads an index's id: an
  index's id is its name, an entry's key is looked up by name, and a mapping
  pair by that id. Ecolego 4 wrote no id, so an index without one is taken
  to have its name as its id. Three files here have 1,250 such indices; in
  none of the 344 files does an index's id differ from its name.
- **A distribution's numbers in order.** Ecolego 4 and 5 wrote
  `Logn4(1.2,2.4,0.39,9.2)` where Ecolego 6 writes
  `logn(gm=1.2,gsd=2.4,trmin=0.39,trmax=9.2)`. Ecolego reads a file older
  than 6, or one that does not say its version, in order, and a newer one by
  name: the family's numbers first, then the truncation's lower and upper
  bound, and no more. The name must be one Ecolego knows the family by, case
  and all -- `Logn4`, `lognormal4`, `unif`, `uniform`, `logtriang` and so on
  -- and `pg` takes its values, split at spaces and semicolons, then `true`
  or `false`, then a whole number. The importer reads a text in order when
  its name is one of these and each number stands where a number goes, and
  any other text by name. So the text decides, not the version, and on the
  344 files here it reads in order just the texts Ecolego does: 41,978 in 82
  files, every one of them Ecolego 4 or 5.

The first three were checked on one Ecolego 4 assessment, where they all
apply: its import is the import of the same model rewritten as Ecolego 6
writes it, block for block. The fourth was checked text by text: Ecolego's
reader and the importer read each of the 4,203 different distribution texts
in the files older than 6 here the same, numbers and all, but for the
families below and the three texts with an empty place. `ECOLEGO4_XML` in
`test/eco-fixture.js` is a made-up model in this layout, its distributions in
order, and `ecolego6Spelling` writes it Ecolego 6's way for the tests to
compare.

One difference from Ecolego, on purpose: an empty place, as in
`Logn4(0.9,,0.03,27.0)`, is a number not given, as in Ecolego 6's
`logn(gm=0.9,gsd,trmin=0.03,trmax=27.0)`. Ecolego's reader skips it and moves
the numbers after it one place left, which gave the three such texts here a
GSD below one and the upper bound for the lower; Ecolego 5 had marked all
three invalid.

Not read: `exp` (837 texts here) and `logn2` (14), families this tool has no
kind for, and `Logt`, `Tri` and `Unif` (30), names Ecolego does not know
either. Such a parameter comes in without its distribution, and the report
says so.

### Not mapped

The other ~20 block types, and presentation state other than a block's, a
sub-system's or a group's colour. Scenarios and
the probabilistic settings are read (see *Scenarios* below, and the Guide);
sub-systems are read too, transports included -- see
"Transport sub-systems" -- and the *external* flavour is read as an ordinary
one, with a warning. Skipped blocks are listed in the import
report rather than dropped silently; `influence` connections are noted
separately, since they carry no mass and declare only an evaluation order this
tool derives from the equations themselves.

Two wrinkles worth knowing:

- Ecolego block names may contain spaces and punctuation; this tool's
  identifiers may not. Such blocks are renamed and every equation is rewritten
  textually. That rewrite cannot be token-based, precisely because the original
  names do not tokenise — so check the rewritten equations.
- Ecolego can obfuscate a project on save (the archive writer
  encrypts entries with PBE). Encrypted archives are detected and refused.


## Exporting .eco projects

`src/io/ecoexport.js` (and `python/kompartment/io/ecoexport.py`, byte for
byte) writes the other direction, laid out as the importer above reads a
project; the Guide's *Exporting to Ecolego* says what maps to what. This
section is about the part the importer could not say: **what Ecolego itself
accepts**. Until 2026-09-27 every export had only been read back by this
tool's own importer, which is forgiving, and none of them opened in Ecolego.

### Checked in Ecolego itself

Ecolego 6.5.85's own reader, validator and simulator run headless under Java
8 from its jars, driven by a few small classes kept outside this repository
(Ecolego is not ours to ship). What they do:

- **Open** an `.eco` in a scratch workspace of their own, with Ecolego's
  defaults installed, and read its validation messages (severity, text, key)
  and whether the project can run. **Never** in Ecolego's default workspace:
  setting the workspace home deletes the workspace folder the user's
  preferences name. Java's preferences are kept in memory, so those are not
  read or written at all.
- **Run** it through that workspace (the simulation server finds the project
  through the workspace), on the dense linear solver (the native KLU and
  UMFPACK do not load on macOS), in scenario mode when the model has
  scenarios, and read every saved series. Ecolego's arrays are
  column-major -- the first index fastest -- and a transfer's output is its
  flux, rate times donor, where this tool's series is the rate. A model with
  nothing time-dependent has no time axis, and a sub-system's output has no
  data.
- **Compare**: export, run in both, and compare every saved series at the
  times both have, each against its own peak.

Every bundled example and every model of `test/eco-export-fixture.js` opens
without an error and gives the numbers a run here gives: a few parts in a
million of each series' peak at the models' own tolerances, and closer as the
tolerance tightens -- `NO_EQUIVALENT`, on radau5 at rtol 1e-6, differs by 9e-5
against Ecolego's own RADAU5 and by 7.5e-9 with both at 1e-10. Every equation
the translator writes again gives the same number to the last bit, apart from
the inverse hyperbolic functions. Three real assessment models of several
hundred compartments export, open with no error and are ready to run; their
thousand-odd warnings are Ecolego's unit check on the models' own units.

### What Ecolego needs that the importer did not

| What | Ecolego | The export |
|---|---|---|
| the solver | named by one of its 14 keys; a key it does not know leaves the project with no solver, and opening it then fails with a bare input/output error that says nothing of why | writes Ecolego's keys; the importer reads them (it never had: every real file opened on the default solver without a word) |
| the dy/dt term | an empty one is an empty equation, refused | only where there is a term |
| the scenario list | a built-in list is found by its **name** alone, `Scenarios`, and filled from the project's scenarios; a list called anything else is ordinary, and an unindexed reference to it cannot be resolved | goes out as `Scenarios`, its own name kept in a property of the list, with a scenario per index and Ecolego's scenario mode on |
| the endpoints | a run saves only the blocks listed; none listed, nothing at all | a model with no list goes out with every block a run has results for; read back, a list of every block is no list |
| initial values | worked out before the run: parameters, tables read at a value, and expressions *set* to be evaluated before the run -- the automatic mode, the default, does not count; not the time, not an aggregate or an index operation | every expression an initial value reads, transitively, goes out set to be evaluated before the run; one that cannot is named in the report |
| the year | 31,556,952 s, 365.2425 days; a half-life in seconds is turned into the run's unit with it | half-lives in seconds of Ecolego's year for a model run in years, of this tool's in days or shorter (`ecoSecondsPerYear`), both ways |
| a cyclic table read at a value | read at the time, never at the argument | written unrepeated, every call wrapping its value onto the range with Ecolego's own `rem` -- Java's `%`, which is what `../domain/lookup.js` does |
| a group | what a block, a sub-system or a group is in is found by its id as the file is read, so it has to come first; a group's id is its sub-system's path and its own name, as a block's is, and one id cannot be held twice | each group written before what is in it -- a sub-system in a group after the group; one named like a block or a sub-system beside it under a name of its own, said in the report |
| where a connection is | wherever the block it leaves is, in that block's group, whatever the file says | written there, and said in the report when that is not the group it is filed in; the source written for a transfer from outside goes in that transfer's group |

And the equation language, which is the importer's with less in it
(`src/io/ecoequation.js`, whose header has the reasons): a unit on a number
empties the equation; a test is only ever the condition of an `if()` --
`(a > b) * 3` validates and its generated Java does not compile; `?:` and `!=`
do not parse; a sign straight after an operator is written into the Java as
`--`; five spellings are unknown, and `min`, `max`, `sum`, `prod`, `mean` and
the logical functions take two arguments at least. `asinh`, `acosh` and `atanh`
are listed and validate, and the Java calls `Math.asinh`, which Java 8 does not
have. `mod(a, 0)` is `a` here and NaN there, and **`mod` and `rem` are not the
same function**: Ecolego's is the exact remainder, Java's `%`, and this tool's
is `a - b·floor(a/b)` (`fix` for `rem`) -- half of 200,000 random pairs differ
in the last bit, and `mod(1, 0.1)` is 0 here and 0.0999… there, a whole period
at the instant a saw-tooth jumps. So both go out as that arithmetic, which
Java does to the bit. The one mismatch left is cosmetic: Ecolego has no way to
put a unit on a number, so a written-out `mole2bq` draws a unit warning there
(the constants carry none); Ecolego has the conversion in its own code but
not in its equation language.

`ecoequation.js` and `python/kompartment/io/ecoequation.py` are compared on 141
chosen and 4,000 random equations (`test_eco_export.py`): the same text, the
same flags, the same unsupported calls and the same references.

### Multiplying by the donor is one setting of a transfer

Ecolego keeps *multiply with donor* on each row of a transfer's table. Here
`VALUE_KEYS` listed it per entry from the first commit, the importer kept the
rows' values, the Python API let an index set it -- and nothing read it: the
builder, the Jacobian's pattern and its analytic terms, the unit
(`derivedUnit`: a coefficient is `1/time`, a flux `amount/time`), an
availability and the constant-matrix test on a release all read the block's.
A model that set it at one index ran as if it had not. So it is one setting of
the whole transfer, and an entry that says otherwise is refused (`_block` in
`../domain/project.js`, with the message saying what to do: two transfers).
The importer makes a transfer whose rows disagree into two between the same
ends, the second holding the rows that say otherwise and the first a zero rate
there, which move what the file's one moves to the bit (a zero flux added is
no change); the second goes where the first goes, switched off and kept as an
endpoint with it. The export writes each row as the model says, so a model
that mixes them opens in Ecolego as it means, and warns. None of the 148
project files here that could be read mixes them -- 69,126 of their 69,160
transfers leave it to the kind of connection, and the other 34 state it once
-- so the split has only ever been needed for this tool's own exports.

`null` or `0` for the flag was a flux to the builder, which asked whether it
was truthy, and a coefficient to everything else; the Project now makes it
`false` or `true`, off only for `false`, as every other reader already did.


## Scenarios

An Ecolego index list may be marked as the scenario list. It is not an axis of
the model: it is a set of alternative futures, and Ecolego runs one simulation
per scenario.

**Three ways a file says which list that is, and this tool used to read one.**
Of the 87 readable projects here, 26 carry a scenario list. One small vault
model writes the marker in capitals and an older file in mixed case, and
compared as written that one lost its scenario dimension *and* its element
dimension -- the marker was there, spelled the other way. (The material
dimension survived only because it has two fallbacks behind the marker: the
sub-set shape, then the widest candidate.) The oldest files here, one carbon-14
model among them, mark no list at all, and then the name is the only thing
left -- `Scenarios` and `Elements` are what Ecolego calls its own. So the
marker is read case-insensitively, and a list of that name claims the role
when nothing else does.
A file that says which list it means is believed: a list *called* `Scenarios`
beside one *marked* as the scenarios is an ordinary axis. With all three, every
one of the 26 is read. Every scenario list that was previously missed is empty,
so no model's state vector changes -- the corpus is identical file for file.

This tool runs **one at a time**, chosen in the panel, which is exactly what one of those runs does. Put plainly: with a
scenario selected, a scenario-dependent block is treated *as if it were not
scenario-dependent*, with that scenario's index inserted automatically. So the
implementation is two operations on the index space and nothing else:

- `withoutScenarios(dims)` — what the simulation sees. This is
  the scenario rule: the dimension count the generated code is actually
  written with, so the scenario never reaches the state
  vector, the widths, the strides or the result labels.
- `pinScenario(dims, tuple)` — the tuple a stored value is read at, which is
  wrapping a value for a scenario.

The dimension stays a dimension for *editing*: a parameter still holds a value
per scenario and the entry grid still shows one row each. Only the simulation
drops it.

A scenario is called by the text of its name (`scenarioCalled`,
`src/domain/indexlists.js`, and its twins in the ports). A file may have a
number there, the year 2075, and what is picked in the page's box, named on a
command line or asked of an engine is text: compared as the two stand, '2075'
is none of the model's scenarios, and the first one runs in its place without a
word.

A block reaches the dimension through the scenario list itself, through a
**sub-set** of it, or through a list **mapped** onto it. `setObject` walks a
block's lists for one whose root is the all-scenarios list, and takes the index
by name for a sub-set or through the mapping for a mapped list; this tool's
root/`up`/`down` tables already answer both, so `scenarioIndexIn` is four lines.
When the active scenario is not in a sub-set, there is no index for it and the
block falls back to its default — which is what a null index
amounts to.

This is what the two remaining "cannot be reached from" failures in the corpus
were: a block *not* indexed by `Scenarios` reading one that is. There is now a
scenario to read it at. Builds went **43 to 46** of the 241 files on this
machine, and two models that use scenarios in earnest now run —
one comparison model with ten of them and one running-water model
with two, whose two scenarios give visibly different answers (`q_s` 7.5 against
7.6, and everything downstream with it).

**Several at once, since.** The page runs the scenarios ticked beside the
selected one (`src/ui/scenarios.js` holds the rules, `app.js` the running) as
runs of their own: the model with another scenario selected, each posted to a
page-level simulation worker of its own. Not children of the selected
scenario's worker -- a worker's children cannot be reached by the page, their
progress would wait on the parent's synchronous solve, and a browser that will
not nest workers would lose the feature. As page workers they report straight
back, are stopped by terminating them, and each keeps its own `last`: a
scenario's results live where they were computed, exactly as the selected one's
do, and a chart asks each scenario's worker for its columns (`r.worker` on the
result set routes `sendColumnAsk`). The same messages the selected one is sent
-- `run`, `re-evaluate`, `columns` -- so a scenario whose integrating part has
not changed is only re-evaluated, with its own integration key.

Three rules keep them honest. A scenario's lines are drawn only beside results
of the same model revision (`shownScenarioRuns`), so a run in flight never mixes
two models on one chart. They are not drawn through a probabilistic sample,
whose line is a median; the table and the exports, which are of the runs, still
carry them. And the whole of what Run started is one run to the interface:
`running` stays set until the last scenario is in (`primaryBusy` is the
selected scenario's share), Stop terminates them all, and how many go at once
follows the Cores setting, `runsAtOnce` of it. What remains deliberately absent
is per-scenario *settings* -- every scenario runs with the model's.

## Disabled blocks

The enabled flag is written on every block in a project file, and a disabled
block is drawn greyed. What it
*means* is that the block is kept and takes no part in the run, and a model with a broken block in
it runs as long as nothing that is enabled reads the broken one.

Reading every block as enabled is wrong in practice. Nine of the 87 real projects
switch something off -- 139 blocks between them, and four whole sub-systems --
and model L switches off 29 blocks and two connectors,
among them an expression reading a block that is not in the file at all. Read
as enabled, that one expression failed the build of 3,845 blocks. Read as
Ecolego reads it, the model builds, and so does one landscape-object model, whose
`Screening` sub-system is off as a whole: over the corpus the build failures
went from 37 to 31 and the models that run from 44 to 46, with nothing moving
the other way. (model L itself builds and then wants more than the two
gigabytes Node gives a run by default -- 16,244 states and 201,004 algebraic
values at 498 output times is 800 MB of results before anything else -- which
is a size question, not a switch question.)

How it is carried: `enabled: false` on the raw block, and the absence of the key
is on. `Project` drops disabled blocks from every collection it builds and keeps
their names in `project.disabled`, so the builder can say *`X` is disabled* for a
reference to one rather than *unknown name*. `edit.allEquationProblems` skips a
disabled block's own equations and `equationChecker` reports a reference to one
from an enabled block, so the problem strip and the box being typed into agree
with the build. A disabled connector or sub-system interface in an `.eco` file
routes nothing, which is the other half of what model L needed.

What a connection does when its compartment is off is Ecolego's rule, read off
the source rather than chosen:

```
a transfer is enabled  <=>  its own flag and its sub-system's are on
                            AND it has no source, or the source is enabled
```

The inherited half is the block's own flag and its sub-system's, and only the
*source* is added. So a transfer out of a disabled compartment is off with it,
and a transfer into one stays on: its flux leaves the donor, and with no
compartment class written for the receiving end, leaves the model. The tool
does exactly that (`Project._followDisabledEnds`, aiming the transfer at the
boundary), and says so in the Information view. Model C has
a disabled compartment with an enabled transfer out of it; refusing that
combination -- the first thing this tool did -- would have refused a real
model. An influence or a connector requires both ends, which is
why a disabled connector routes nothing.

**A sub-system has a switch of its own**, and honouring one on import by
switching off every block inside it instead would be equivalent for the run and
weaker for editing -- the blocks could not be brought back as they were. Four
real projects use one, all to keep a screening version of a landscape beside the
live one. A sub-system is a path its blocks wear and has nowhere to carry a flag,
so the switch is a list of paths beside
`transports`, `disabled_systems`, because a sub-system is a path its blocks
wear and has nowhere else to carry a flag. What it means is the
implicitly-enabled rule -- a block's own flag *and* its sub-system's -- read
off the raw model by `isEffectivelyEnabled` and at the file gate by `Project`,
which sets every block inside aside with the reason *it is in 'NF', which is
disabled*. The blocks keep their own switches, as Ecolego's do, so the
sub-system comes back as it was; a copy of a disabled sub-system is disabled;
the flag follows a rename, a move and a delete as `transports` does; and a
stale path in a file is refused rather than switching nothing off.

## Transport sub-systems

A transport sub-system is how a model discretises transport through a
homogeneous material without drawing every slice: two compartments, Begin and
End, the transfers between them, a number N, an element counter, and any
number of transport operations. The first four are made with the sub-system,
under the names a project file gives them -- `Begin`, `End`, `N`, `i` -- and this tool's
**New transport here** does the same.

The run-time semantics are in the generated transport code, which generates
one class for the whole chain. N states are laid out side by side per index
tuple, and two static ints say which pair of neighbours is being worked on
while the derivative is assembled:

```
a chain of one:   dydt = the single-compartment equation
otherwise:        Begin = 0, End = 1     -> the Begin equation
                  for i in 1 .. last-1:
                      Begin = i-1, End = i    -> the internal equation
                  Begin = last-1, End = last  -> the End equation
```

Two static indices say which pair of neighbours is being assembled while the
loop runs, which is what lets one equation stand for every slice.

A reference to Begin reads the state at the current Begin position and one to
End the state at the current End position, so the transfer equations drawn
between the two read whichever pair is current; the counter answers the Begin
position plus one; and every element starts from **Begin's** initial
condition -- End's is never read. With N = 1
(the single-compartment equation) there is one state, every
transfer drawn into or out of either end applies to it, and
The connections between them are dropped, End's value is the last cell, and
the generated code produces the sum, the mean, the element at a
fraction of the length (the fraction times N, rounded down, or the last element
for exactly 1) and the weighted sum over a stretch, and stops the run for a
position outside 0..1.

**How this tool does it.** The same chain, unrolled before the model is built
rather than looped over inside it. `src/sim/transport.js` rewrites every
transport into ordinary blocks: N compartments, the first keeping Begin's name
and the last End's, the ones between named `Begin_2 … Begin_{N-1}` and marked
`hidden`; N-1 copies of every transfer drawn between the two, one per pair of
neighbours, with Begin, End and the counter substituted (`Begin_2`, `Begin_3`,
`2`); and the same copies of any expression inside the transport that reads
the pair -- which is left uncached inside a transport for exactly this reason. Begin, End and the
counter are substituted token by token and by resolved name, the way every
other rewrite in this tool is done. The builder, the solvers, the Jacobian and
the results then see a model with nothing unusual in it, and the hidden mark
is all that keeps the middle of the chain out of the lists of results -- as
Ecolego's anonymous states are.

The counter has a value only inside its own chain, so a reference to it from
anywhere else is refused rather than read as the 1 it is left at. Which
counter a name means is settled where the block that writes it sits, as for
every other reference: every chain's counter is called `i` -- all 1,019 of
them in the Ecolego files here -- so a bare `i` in one chain is that chain's
own counter, never the one of a neighbouring chain being unrolled.

A chain of one has no pair, so a transfer drawn between its ends is no
transfer; it is kept as an expression holding its rate, for anything that
reads it by name. An expression has no ends, so a rate written with
`_source_` or `_target_` cannot be kept that way, and a chain of one with such
a transfer is refused. One silo model in the files here stops there.

An operation read by name becomes an expression over the elements
(`Begin + Begin_2 + End`, divided by N for a mean). One that is called --
`Op(x)`, `Op(a, b)` -- is not a block at all after the rewrite: every call of
it, anywhere in the model, becomes `transport_point(Begin, Begin_2, End, x)`
or `transport_sum`/`transport_mean(…, a, b)`, three functions added to the
expression language for the purpose and transcribed line for line from
the transport operation, integer truncation and the refusal of a
position outside 0..1 included. They have no derivative rule, so a model that
calls one gets a differenced Jacobian and says so.

### A tangent only for what can move

Two rules in the tangent generator will not differentiate what they are given
rather than guess at it: `interpolationUseEndValues` and
`interpolationExtrapolation` refuse a table whose own *points* move with the
state, since the value is then a function of the table as well as of the point
read in it. They decide that by asking whether an argument has a tangent at
all -- and every reference to an algebraic block answered yes, because the
generated tangent of a slot is the symbolic `dX[i]` whether or not anything
ever writes something non-zero into it.

A table read at the clock is exactly that case. `interpolationUseEndValues(
time, threshold_start, WF_out_marine, threshold_isolation, q*area, ...)` --
one landscape object's flow of water out, and a shape half the real models use
-- has a time series among its values, whose `dX` the generator itself writes
as `0` two hundred lines earlier. The refusal fired anyway, and a 2,757-state
model declined its analytic Jacobian over one equation: a dense
finite-difference matrix at 2,757 evaluations of f to form, and a dense
factorisation of 2,757 x 2,757 to use, thirty-two times in one run.

The pattern pass already knows better. `SX` holds the state columns every
algebraic slot depends on, it is computed before the tangent function is
generated, and an empty set there means the slot cannot move with the state at
all. So the tangent resolver now answers `null` -- no tangent -- for a
reference to a block whose every slot has an empty set, and a live tangent
otherwise. The refusals stay exactly as sharp for a table whose points really
do follow a compartment; what goes is the false positive.

Nothing is taken on trust that was not already: the pattern decides which
entries the matrix has, so a dependency it misses is an entry that was being
dropped before this change too.

Measured on one 2,757-state landscape model, 2,757 states, the model
that prompted it:

| | before | after |
|---|---|---|
| analytic Jacobian | declined | 12,484 non-zeros of 7,601,049, 16 colours |
| evaluations of f | 2,956 | 199 |
| factorisation | dense | sparse |
| run | 261 s | 1.6 s |

The two runs agree exactly -- every one of the 2,757 compartment series, at
every one of the 356 output times, to the last bit. The model is nearly linear,
so Newton converges to the same root whichever matrix is iterated with.

Across the 114 files in the `.eco`/`.eas` corpus here that import and build,
seven models gain an analytic Jacobian and none lose one:

| model | states | now |
|---|---|---|
| two transport models | 1,675 | 5,423 non-zeros, 8 colours |
| three files of one landscape model | 2,757 | 12,484 non-zeros, 16 colours |
| model C | 8,427 | 30,316 non-zeros, 15 colours |
| model D | 10,229 | 40,763 non-zeros, 46 colours |

The last two were not refusals of the staircase at all: they were over the
statement ceiling on the tangent function, 60,000 at the time. A tangent for
every quantity that cannot move is a great deal of code that multiplies by
zero, and dropping it brought the two largest models in the corpus back under
the limit.

The block that declines a model is now named in the reason as well, which is
what turned a message about a function into a model that runs.

A declined model keeps its pattern. The values are refused, not the structure:
the pattern and its colouring are worked out before the tangent code is
generated, `buildJacobian` returns them with the refusal
(`b.differencingPattern`), and the runner hands them over with an `evaluate`
that answers null -- the numeric-Jacobian path -- so the solvers difference
the matrix through the pattern rather than densely. Before, a declined model of
nine thousand states needed a dense matrix of 0.7 GB, and the solver refused it.

### The tangent function's temporaries, and a worker's stack

A generated tangent function hoists its common subexpressions, and those used
to be `const` locals. V8 gives every local in a function a register in the
interpreter frame, so a large enough function cannot be *called*: it compiles,
`new Function` returns it happily, and the RangeError arrives on the first
call, from inside the solver.

How large "large enough" is depends on how much stack there is when the call
is made -- and **a worker has far less than the page**. Measured in this
browser, with the call two hundred frames down:

| locals | page | worker |
|---|---|---|
| 60,000 | callable | callable |
| 62,000 | callable | **RangeError** |
| 100,000 | callable | RangeError |

Runs happen in the worker. So the ceiling was a worker's stack, and every
number measured in Node or on the page was measuring the wrong thing.
model C -- 8,427 states, 67,578 statements -- compiled its tangent
function, failed the smoke test in the worker, fell back to a dense
finite-difference Jacobian, and sat on "Building the model…" for as long as
anyone was willing to wait.

The fix is not a number. The temporaries are slots in an array now (`T[12] =`
rather than `const v12 =`), carried on the runtime context that every
generated function already takes, allocated once with the system. The frame
holds a handful of registers whatever the model's size. Measured in a worker:

| | compile | one call |
|---|---|---|
| 68,000 locals | fine | **RangeError** |
| 68,000 slots | 36 ms | 2.3 ms |
| 300,000 slots | 176 ms | 10 ms |

So the limit is about work rather than frames now, and sits at 250,000
statements. The same model builds and runs in the browser in twenty seconds,
to numbers identical to the old path's. Two more corpus models gain an
analytic Jacobian, bringing it to 81 of the 120 that build; of the rest, 21 are
held by the 300,000-line ceiling rather than by this one, which is where to
look next.

### A long sum's brackets, and Safari's worker

The value emitter (`emit` in `src/parser/compile.js`) used to put every
operator in brackets of its own, so a sum written in an equation came out
nested as deep as it was long: `max(0, a) + max(0, b) + ...` four hundred terms
long was `(((max(0, a) + max(0, b)) + ...) + ...)` four hundred brackets deep.
An engine compiles nested brackets a stack frame or more a level, and a worker
has far less stack than the page -- Safari's least of all. Measured, called
from the top of a worker:

| the most additions in one sum | Safari 27.2 worker | V8, Node worker |
|---|---|---|
| a bracket per operator | 305 | 8,224 |
| one bracket, `(a + b + c ...)` | 1,677 | past 20,000 |

Past the limit the function still builds, and the first call of it throws
`RangeError: Maximum call stack size exceeded.` (JavaScriptCore's words, with
the full stop V8's lack). An assessment model with such sums ran in Safari
and failed when a chart asked for one of its results: the sums were read by
no derivative, only by the pass that works results out, and the split run had
not called that pass in the worker that holds the run -- the parts solve in
workers of their own -- until the chart asked. The strip filed it under "from
the last run".

A run of `+` and `-`, or of `*` and `/`, is now written as JavaScript reads it,
left to right in one pair of brackets (`RUNS`, `emitRun`). It is the same
expression to the engine -- the same operations in the same order, and every
example's series identical to the last bit -- with the depth of whatever its
operands are rather than its length. `emit` walks the run in a loop, so its
length costs the emitter no stack either; the tangent emitter, which hoists
every operation into a slot of its own, already wrote nothing deeper than one
operation a line. A sum of more than about 1,600 terms is still past a Safari
worker; statements of a few dozen terms, the partial sum kept in the result's
own slot, would lift that if a model ever needs it.

The Python package's writer (`CodeWriter.expression` in `engine/codegen.py`)
writes a run the same way. It had a pair of brackets for every operator as
well, and there the limit was not the stack but the reader: Python takes no
more than 200 brackets inside one another (`SyntaxError: too many nested
parentheses`), so a model with a sum of more than 200 terms did not build on
the Python path, compiled or not, while the C++ engine, which writes no code,
ran it -- an assessment model's inventory of the barriers of a vault, a sum of
390 compartments. Written as a run, Python 3.12 compiles a sum of 5,000 terms
and not one of 10,000; before that, somewhere between 900 and 1,500 terms, the
builder's own walks down the tree of the equation reach Python's recursion
limit, which is where to look if a model ever needs such a sum.

One bracket was enough for Python and not for numba, which compiles the same
source: it works out an expression over arrays by walking down it, a few
frames an operator, and that sum of 390 arrays in one expression was past
Python's recursion limit inside numba (`RecursionError`; one of 303 arrays was
not, and a sum of 400 numbers, which is no expression over arrays, compiled).
A run asked to compile failed, and one left to choose (`compiled='auto'`) ran
in Python and said so. So a run of more than 64 operands (`RUN_MOST`) is
written as several statements (`CodeWriter.assignment`, which
`write_statements` calls for every statement): 64 operands each, the value so
far in a local name of its own and read as the first operand of the next, all
of them before the statement that reads the run, and what is left of the run,
64 operands at most, where it was. The names are new each time (`_r3_0`,
`_r3_1`), since the first may be a number and the next an array and numba
gives a name one type; and the value is not kept in the target, as suggested
above for JavaScript, so that nothing has to be known about whether an operand
reads it. It is the same operations in the same order: the compiled run of
such a model is the Python path's to the bit, as every other is.

The run may be the whole statement or an operand of anything in it -- `2 * (a
+ b + ...)`, the argument of a function, a branch of a conditional over many
elements, which is `np.where` and works both branches out anyway: numba walks
down the whole expression, so a sum that is one bracket inside a product was
as far past it as the sum by itself, and at first only the statement that was
a run was split. A `sum()`, a `prod()` and the sum of a `mean()` are such
runs. So are a `min()` and a `max()`, written as a call in a call with an
argument each, which brought the first limit back: more than 200 arguments
were more brackets than Python reads, on the Python path too. They are written
64 arguments a statement in the same way.

One place took more: a branch of a conditional worked out for one element,
`a if test else b`. Python works out the branch it takes and no other, and a
statement before it would work the run out either way (and raise what it
raises), so those statements were at first left out there, which a sum of
numbers did not need and a `min()` or `max()` of more than 200 arguments did:
still "too many nested parentheses". Such a conditional is now written as a
statement itself when a branch has statements: `if test:` with those of the
one branch and its value given to a name (`_r5`), `else:` with the other's and
its value given to the same name, and the name where the conditional was. One
branch is worked out, as before, and a conditional inside a branch is an `if`
inside the `if`. A conditional with no long run in either branch is the
expression it always was -- every one in the examples.

How many operands a statement takes does not change the time numba needs: 12 s
for a sum of 400 arrays with 16, 32, 64 or 127 of them a statement. What does
is how much of it there is in one model, and more than in proportion: 12 s
with one expression of 400 arrays, 51 s with two and 103 s with three, each of
them 12 s by itself. No example has a run that long, and the source written
for each of them is what it was.

### The statement ceiling, re-measured

The 60,000 was a safe distance rather than a measurement, and it cost a real
model its Jacobian by 13%. model C — 8,427 states — generates
67,578 tangent statements; its near-twin model C generates
56,335 and was fine. What the difference buys, on that model:

| | differenced | analytic |
|---|---|---|
| one Jacobian | 8,427 evaluations of f, ~85 s | 143 ms |
| one factorisation | dense 8,427², ~126 s | sparse, 30,316 non-zeros |
| the run (546 Jacobians, 288 factorisations) | ~a day | 120 s |

Measured rather than extrapolated at the ends: a 600-year slice of that model
takes 12.3 s with the analytic Jacobian and had not finished after 21 minutes
without it.

So the limit is now measured, at the depth that matters. Whether a generated
function can be *entered* depends on how much stack is left when it is:

|  locals | callable |
|---|---|
|  92,000 | a thousand frames down |
|  95,000–102,000 | two hundred frames down, not a thousand |
| 105,000 | not two hundred frames down |
| 110,000 | not at all |

The solver enters the tangent function a couple of dozen frames deep, so the
ceiling is 90,000: above the deepest model in the corpus, below the most
conservative measured row. And `smokeTest` now calls the compiled function
from two hundred frames down rather than from the top level, since another
engine's stack is not this one's and the number is only a first filter.

Six more files gain an analytic Jacobian at the new ceiling, four distinct
models and the largest in the corpus among them: model C (8,427
states), model D (10,229) and model E (in two versions)
(10,865, 43,147 non-zeros, 46 colours). 79 of the 120 models that build now
have one; of the rest, 23 are still over the ceiling and 17 have no
compartments to differentiate at all.

**Where that stands now.** The count above was taken before the tangent stopped
emitting one body per index tuple (*One body per equation, not per index*,
below). Swept again over the 302 `.eco` and `.eas` files on this machine:

| | then | now |
|---|---|---|
| built a system | 120 | 133 |
| analytic Jacobian | 81 | **112** |
| over the tangent ceiling | 23 | **3** |
| nothing to differentiate | 17 | 17 |

Three files and two distinct models: one landscape model (9,462
states) and another (8,662, present twice). One model
declines for an unrelated and correct reason -- one small file has a
non-finite Jacobian entry at its starting state, which is `refuseNonFinite`
doing its job. The largest models in the corpus all have one now, up to
model F at 55,728 states.

**Why those two resist.** The landscape model has 56,649 unrolled bodies
holding 1,446 distinct equations, and looping the dimensions its equations do
not vary along only reaches 38,819 of them: its worst blocks vary along *every*
dimension. one release-rate block is 741 values and twelve
distinct equations, **702 of them the literal `0.0`**.

Grouping by equation alone does not finish the job, and it is worth being
precise about why: where the tuples sharing an equation do not form a regular
sub-lattice, the same text still resolves to a different offset at each of
them, so the loop would need a table of offsets per reference, shipped as data
beside the code. **But 19% of those bodies hold no references at all.** A
constant needs no offset resolution however scattered its tuples are, so that
share can be grouped by equation with nothing more than a list of slots to
write -- which is the cheap next step, and a materially smaller job than the
general case.

### One body per equation, not per index

The ceiling above is about how much code is generated, and most of what was
generated did not need to be. A block whose indices all share one equation was
emitted as a loop (`entry.uniform`); a block whose equations differ was
**unrolled**, one copy of the generated code per index tuple. That is where a
large model's code came from:

| model L | entries | values |
|---|---|---|
| emitted as loops | 2,908 | 118,880 |
| unrolled, one body per tuple | **30** | **82,124** |

Thirty blocks, 41% of the model's algebraic values, and much more than 41% of
its lines. Its tangent came to 587,780 lines and 374,915 hoisted slots against
ceilings of 300,000 and 250,000, so a 16,244-state model was refused an
analytic Jacobian and differenced a **dense** matrix instead -- the pattern is
built by the same generator, so losing the tangent loses the sparsity with it.

Those thirty are not arbitrary. `Biosphere_models.Biosphere.C_do_soil_objects`
holds 686 values and fourteen distinct equations -- one per landscape object,
each naming `Object_01`, `Object_02` and so on -- repeated for all 49
radionuclides. The equation varies along one dimension and is identical along
the other. Across the thirty: 82,124 values, **321 distinct equations**.

So `emitByEquation` finds the dimensions an equation does *not* vary along,
loops those, and unrolls only the rest. `C_do_soil_objects` becomes fourteen
bodies each looping 49 nuclides instead of 686 bodies.

What makes this cheap is that the offset machinery already does the work.
`space.projection` reports each component of a reference as either fixed or
carried from a source dimension, and the locator multiplies whatever it is
handed by a stride -- so a *pinned* dimension is a loop variable whose name
happens to be a number, and `MAPS[k][3]` and `3 * 49` are as valid as
`MAPS[k][n0]` and `n0 * 49`. Nothing in `makeLocator`, `stateOffsetExpr` or
`farfInletExpr` changed. The loop variables are indexed **by position in the
entry's own dimensions**, which is what `projection` reports and what the
locator indexes with; keying them by name instead was the one real mistake
while writing this, and it compiled.

| model L | before | after | ceiling |
|---|---|---|---|
| tangent lines | 587,780 | **170,462** | 300,000 |
| hoisted slots | 374,915 | **111,777** | 250,000 |

It now has an analytic Jacobian: 77,812 non-zeros of 263,867,536, 54 colours,
formed in 54 tangent sweeps where the dense difference would have taken 16,244
columns. Five hundred years of it solve in 4m34 over 1,851 steps.

Across the assessment models of one series, which all had an analytic Jacobian already,
the same change is worth between nothing and a great deal -- it depends
entirely on whether a block's equations vary along one of its dimensions or
along all of them:

| unrolled bodies | before | after |
|---|---|---|
| model A | 1,341 | 1,341 |
| model E | 5,944 | 2,324 |
| model F | 13,770 | 5,488 |
| model C | 35,201 | **2,228** |

model A gains nothing: its five non-uniform blocks vary along every dimension they
have, so there is nothing to loop and it is unrolled exactly as before. model C's
generated code is a sixteenth of the size. What that buys, for a model that
already had its Jacobian, is build time -- model C builds in 15.3 s where it took
18.8 s.

**The numbers do not move.** Both emitters were run against each other over
every bundled example and three of the assessment models -- model A (90,290
series), model B (98,826) and model C (155,322) -- comparing every value at every
output time: the worst relative difference is zero, and the Jacobian
availability and colour count are identical. Building is slightly faster
(model C 18.8 s to 15.3 s), since there is less code to generate and compile.

One safeguard: looping a dimension resolves references through
`space.projection`, which is more particular than reading them off a known
tuple. If it cannot express one as a stride, the block is wound back and
unrolled exactly as before. Nothing in the corpus takes that path -- every
uniform block already goes through `projection` -- but the generated program
is the model, and a fallback is cheaper than a surprise.

**N.** The cell count is fixed before the run
when it is a literal or a reference to a non-probabilistic, non-scenario
parameter, and otherwise evaluates it as the run starts, which lets a Monte
Carlo realisation have
its own N. This tool has no probabilistic runs, and lays the state vector out
before anything is evaluated, so N is settled before the build by a small
evaluator (`constantValue` in `src/domain/transport.js`) over numbers,
functions, parameters and expressions made of those -- read at the active
scenario where the scenario list is involved -- and refused otherwise, with a
message that says what N may use. Truncated towards zero as an integer cast
is; below one refused.

**Where this tool decides by rule what the generated code decides by order.**
Two places. A transfer drawn from outside into Begin, or out of End, reads
Begin and End as the first and last elements here; in the generated code
Begin's external transfers are assembled while the statics say (0, 1) and
End's while they say (last, last), so a rate out of End that mentions Begin
would read End itself. And an expression inside the transport that reads the
pair is, seen from outside, what it comes to for the first pair with the
counter at 1 -- which is the state the statics are left in after the loop, so
the two agree there. The counter itself is not readable from outside at all:
it is an ordinary entry block rather than an expression, and it answers a
question -- which pair is being assembled -- that has no answer outside the
chain. A read of it from outside used to come to that same 1; the equation
checker, the problem strip and the build now refuse it, the completion does
not offer it beyond the transport, and the left panel does not list it among
the expressions. A transfer drawn between Begin and End becomes the transfer
joining the first pair, under its own name; the copies for the other pairs are
hidden and carry an `alias` that `implicitIndices` in the builder reads, so
that for the `Transfers` list and the lists derived from it every copy *is*
the drawn transfer -- index resolution holds the drawn transfer's index for
every pair -- and `_source_`/`_target_` in its rate are Begin and End
throughout, as they are in Ecolego. A slice in the middle of
the chain answers for the `Compartments` list as Begin, whose initial
condition it took; and the hidden slices and copies are left out of the two
derived lists, which in Ecolego hold Begin and End and nothing between.
Neither reading is something a model can sensibly rely on, and both are
documented in the README.

There is a faster path, chosen when the counter is unused and the decay is
simplified) generates the same arithmetic with local variables and a running
`above` term; the numbers are the same, so this tool follows the classic
writer and has no second path.

**Editing.** The sub-system is a path in `transports`; the parts carry
`transport: 'begin' | 'end' | 'number' | 'counter' | 'operation'` on the
compartment or expression they are, since in Ecolego Begin is a compartment
and N an expression, and everything that treats a compartment as a
compartment goes on doing so. The rule for what may be moved where refuses to move a part out or a sub-system in:

```
a Begin, an End, an N or a counter      -> may not be moved out
a sub-system into a transport            -> may not be moved in
```

The editor refuses the same moves, and an operation's as well -- a sum over
*this* chain means nothing beside another -- and refuses to delete Begin, End
or N on their own, since deleting one leaves a transport with no chain. **A
transport is not dissolved either.** Dissolving one would make its parts
ordinary blocks -- a compartment with a misleading name, an expression that says
1, and an operation that comes to nothing -- a model that builds and means
something other than it did, with no line saying so. A transport is deleted
whole or kept whole, which is the reading Ecolego's own rule for moving its
parts already implies.

In Ecolego a transport is a block that is a sub-system, and this tool draws it
as one: its own icon and colour in the tree and on the
diagram, its own menu, and a connect handle. A line dropped on the node feeds
its Begin and a line dragged from its handle leaves from its End
(`transportEndpoint`, which `addTransfer`, `addSource` and `setConnectionEnd`
all ask); Ecolego has no such gesture, since it draws the sub-system as a box
you open and connect inside. Where this tool goes further is the chain's dimensions. Setting Begin's dimensions gives End and the operations Begin's
lists and stops there:

```
setting Begin's index lists also sets End's,
and every operation's in the same sub-system -- and stops there
```

-- and the modeller keeps Begin in step with what feeds it by hand. Here a
transport takes its dimensions from what it is connected to, as a transfer
does from its two ends (`transportDims`, run by `syncTransferDimensions` before
the fluxes): paired by root across every outside end, narrowed to a sub-set
where one end is one, and dropped where an end has no dimension of that root
-- which is where the chain's rule parts from `sharedDims`, since a chain is
not a flux and the fluxes to it say what they sum over. A chain between a
compartment per nuclide and object and one per nuclide is a chain per nuclide,
and the inflow is then the flux that sums, refused until it says so. One end
connected takes that end whole; none keeps what it was given; a narrowing
Begin states is kept, on the rule a flux's is. The equation checker accepts a
call to an operation with an argument, as it accepts a call to a lookup table
with one, and refuses a bare reference to it with the call to write instead.

**Verified** against closed forms and against chains drawn by hand, not
against a file: none of the 87 real projects here has a transport. A chain of
four with rate k, started in its first element, matches the Erlang
distribution `(kt)^(j-1) e^{-kt} / (j-1)!` element by element to 1e-9; a
column of three with the counter in its rate, a flow back up, an inflow, an
outflow and a pair-reading expression matches the same column drawn as three
compartments and five transfers to 1e-9 at every end, and so do the point and
stretch operations on it and a chain with decay and ingrowth per element; N =
1 matches one compartment. The three chain functions are checked against the
arithmetic on a fixed vector, partial cells and reversed ends included.
The `.eco` reader is checked on a hand-written `type="transport"` sub-system
with all five block types, which imports, builds and conserves mass.

## Groups

A group sorts the blocks of one sub-system and changes no id
(`src/domain/groups.js`). The model says so in three places:

- `groups`, a list of declarations `{name, system?, group?}` -- the group's
  name, its sub-system (absent at the top level) and the group of the same
  sub-system it sits in -- with what the diagram and the grid keep about it
  beside them: `x`, `y`, `w`, `h`, `collapsed`, `matrix`, `color`;
- `group` on a block: the name of a group of the block's own sub-system;
- `group` in a sub-system's layout entry, for one that sits in a group of the
  sub-system around it. A sub-system has no object of its own -- `systems` is a
  list of paths -- and its layout entry is the one place that already follows
  it through every rename, move and prune, here and in the Python and Julia
  packages.

A group is known by an id, `group:` and its qualified name, which no block or
sub-system can have; a name is unique among the groups of its sub-system only.
Everything reads leniently (`groupIndex`): a member naming a group its
sub-system does not have is in none, a parent that is not there leaves a group
at the top of its sub-system, and a loop of parents is cut where it closes, so a
hand-edited file draws as something and nothing here can refuse a model.

**No number moves.** `group` is in `NOT_NUMERIC` (`fingerprint.js`) and in
`NOT_REVIEWED` (`qa.js`, and in the Python and Julia packages, so a review stamp
does not change), and it is never among the changes listed since a run
(`changes.js`). A grouping edit is a layout edit; the ones the transfer grid
draws differently say so (`grid` in `modelChanged`'s options), so the grid is
drawn again without a run.

**Edits.** `setGroup` checks, then moves: what a group holds is on its
sub-system's canvas, and nothing goes into itself. A compartment takes along the
connections out of it that were filed with it. A block that leaves its
sub-system leaves its group (`moveBlock`); a sub-system that moves leaves the
group of the one it left (`moveSystem`); a renamed or moved sub-system takes its
groups with it (`relocateSystem`); and one that is dissolved brings its groups
out into the one around it, numbered past those there, while what was in none
lands in the group it sat in (`deleteSystem`). `deleteGroup` deletes what the
group holds as one selection (`deleteSelection`), so a sub-system in it goes with
everything inside, the shapes drawn there included.

The Python and Julia packages make every one of these edits, `add_group`,
`set_group` and the rest (`python/kompartment/model.py`,
`julia/src/model/edit.jl`). `test_app_parity.py` compares the Python package's
with this tool's, the model's file after each, and the Julia edit fixtures
replay the Python package's in Julia (the cases `groups` and `group_edits`, and
group edits among the random ones). Where the application forgets a kept area
given something other than a number, the packages refuse it.

**The diagram** draws an open group as an area round its placed member nodes,
`GROUP_PAD` to the sides and below and `GROUP_HEAD` above for its name, inner
areas first so that an outer one holds them; a block nothing has placed is left
out of it rather than stretching it. A folded group is one node, where it was
put or else at the corner its area would have (`_foldedAt`), and `_visibleEnd`
sends a line into anything it hides to that node, as it does for a sub-system.
The button that folds a group, on its band, and the one that opens it out, on
its folded node, are one button (`_foldButton`) drawn at one place from the
corner, `FOLD_AT`; folding keeps the area's corner as the node's place, so the
two are in one place on the canvas and a press there undoes the one before it.
The second press of a double-click lands on the button the first one drew, so a
press on the same group's button within `REFOLD_MS` of the last is let pass,
and the double-click does not open a folded group out when it is on the button. A drop goes into the innermost area under the
pointer, judged against the areas as drawn when the drag began, so the area a
block is dragged out of does not follow it. The automatic layout lays a canvas
with groups out a group at a time (`layoutGrouped`): each group's contents as a
diagram of their own, inner groups first, then the group as one box of that
size and the pads in the diagram around it.

**The grid** (`matrixPlan`) gives a group's members one run of slots, as a
sub-system's, folded unless its id is in `open` -- the one set of what is open,
sub-system paths and group ids alike -- its frame marked `group` and drawn
dashed; a slot's `home` is the run it moves along, its sub-system and its group.
A group starts folded, as a sub-system does: a sub-system of some five hundred
blocks in ninety groups, opened with every group open, would be six hundred
rows, and no overview of anything. `toggleOnMatrix` is what a click on a tile
does: folding (`foldOnMatrix`) takes out of `open` the thing and everything
whose `matrixContainers` hold it, and opening (`openOnMatrix`) puts in the
thing and its containers, the way to it. `representative` puts a flux on the
outermost closed container on the way down, sub-system or group
(`containersOf`). A group holding nothing the grid draws is left off it.

**Ecolego** has groups too, and they are no namespace there either: a block in
one has the id of the sub-system around it. All four importers keep them, with
the blocks, transfers and sub-systems in them. The export writes each as
Ecolego's group, before what is in it and under a name of its own where its id
would be a block's beside it (see *What Ecolego needs that the importer did
not*). Ecolego keeps a connection wherever the block it leaves is, group and
all, so a transfer is written beside its donor. Checked in Ecolego itself:
what each block is in, as Ecolego reads it, is what the model says for the
fixture `GROUPS`, whose runs there agree with this tool's, and a real model of
seven groups, imported and exported again, has every block it kept in the
group it was in.

## A sub-system's and a group's colour

A block keeps its colour on itself (`color`). A sub-system has no object of its
own, so its colour is `color` in its layout entry, beside its place, its size
and its group -- `"layout": {"Near": {"x": 120, "y": 140, "color": "#aa3300"}}`.
That entry already follows a sub-system through a rename, a move, a copy and a
prune, here and in the Python and Julia packages, which carry it whole and so
read and write the colour without knowing it is there. A group has a
declaration of its own, and its colour is `color` there, beside its area and
whether it is folded. `systemColor` and `setSystemColor`, `groupColor` and
`setGroupColor` (`src/domain/edit.js`) read and set them; null or `''` takes one
away, and a sub-system's entry left empty goes. Two places that rebuild a
sub-system's entry keep the colour: `clearDiagramLayout`, before an
auto-layout, forgets where things were and not how they look (as it keeps
`group` and the grid's place, and a group's declaration but for its area), and
`pasteBlocks` carries a copied sub-system's entry whether or not it had been
placed.

**What draws it.** `_nodes` puts a sub-system's colour on its node's `block`,
where a block's own is, and `_foldGroups` a folded group's on its node, so
`_renderNode` fills the body and the folder's tab from it and inks the name with
`inkFor`; the map (`canvasmap.js`) paints its mark, and a picture takes the fill
with the rest. An open group's area takes its colour as `--group-own`: the
outline, the band and the button on it. The transfer grid paints the tile of
either (`paint` in `matrix.js`), and a painted tile inks its name, its count and
its caret from the fill. Open on the grid, either is framed in its colour --
its strips carry it (`matrixEdges`, given each frame's own from `matrixTints`'
`colours`), and so does its tile's edge while it is open -- carried a quarter
of the way to the text's colour (`color-mix` in oklab into `--matrix-frame` and
`--matrix-group-frame`, the variables the theme's frame is drawn in, so a
hovered or selected tile still draws its own edge), since the plain colour of
a pale group all but vanishes on a pale page. A frame with no colour of its
own keeps the theme's, which says that it has none. And either lays a tint of
its colour over the square it frames, its header to its last member both ways,
and its band there is a stronger tint of the same colour (`matrixTints`; where
they are drawn is in *A big sub-system on the Matrix tab*). A square inside two
coloured frames takes the innermost one's colour alone, since two tints laid
one over the other mix into a third colour that is neither's -- a pale group
inside a blue sub-system would read as grey. So the tint of a frame with a
coloured frame inside it is its square less the inner one's, as strips
(`pieces`): the rows of the whole width above and below each inner square, and
the rows beside it. The band of an open frame with no colour of its own takes
the colour of the coloured frame round it (`bands`), where the accent mixed
with that tint would be neither. An edit of either is `layoutOnly` -- no
number moves, neither `layout` nor `groups` is among the changes listed since a
run, and nothing is stale -- with `grid`, so a grid on screen is drawn again;
block and line colours set in a settings window say `grid` too, for the same
reason.

**Where it is set.** Neither has a settings window -- a double-click opens a
sub-system, and opens a folded group out -- so the menu of each has **Colour**
(`_colourItem` in `src/ui/graph.js`, over `_colourTarget`, which reads and sets
the one or the other): the theme's, the colours in use (`colorsInUse`: every
`#rgb` or `#rrggbb` a block, a sub-system or a group wears, spelled `#rrggbb` by
`hexColor`, the most worn first, each with what wears it, a group by its id;
twelve listed and the rest counted), and **Other colour…**. The picker belongs
to a colour input, so the diagram keeps one out of sight (`_pickColour`), puts
it where the menu item was -- the menu tells an item its box as it is picked,
`onPick({at})` -- and opens it with `showPicker`, or a click where that is
refused. The input stays in the page between uses, because a picker that is a
panel staying open sends a `change` for each colour chosen; every `input` is
applied a few times a second (`throttled`, `src/ui/parts.js`) and the sweep is
one step to undo (`coalesce`). The menu paints its swatches through a style
property, never a style string, since these colours come out of a model file.
**Copy format** and **Paste format** take either's colour too: its format
(`formatOf`) is `{kind: 'node', color, shape: null}`, the shape being the folder
or the outline every one is drawn as, and `applyFormat` puts a colour, and
nothing else, on one.

**In an Ecolego project.** Ecolego keeps a sub-system's colour, and a group's,
as it keeps a block's, and every importer reads it the way it reads a block's
(`blockColour` in `src/io/eco.js`, with its ports in the Python, Julia and C++
packages): a sub-system's into its layout entry, after the group it sits in, and
a group's into its declaration. A colour Ecolego gives one of its own accord is
none: grey for a plain sub-system, a yellowish grey for a transport, pale blue
for an external one, a lighter grey for a group -- and the two greys the other
way round, since Ecolego turns a group into a sub-system and back keeping the
colour (120 sub-systems in six of the projects read here are in the group's
grey, every time beside ones in the plain grey, and five groups are in the
plain grey). Of the 373 project files read here, 78 have sub-systems in colours
picked for them, 4,815 in all, 1,439 of them transports in a dark grey of their
author's, and one has its four groups each in a colour of its own; the
application and the Python package read every one of the 373 the same. The export writes either
where Ecolego reads it (`writeHierarchy` in `src/io/ecoexport.js`, and the
Python package's, byte for byte); one given other than as `#rrggbb` or `#rgb` is
counted in the report's line about the diagram. Checked in Ecolego itself: each
colour of the export fixture `SYSTEM_COLOURS` is the one Ecolego reads, the
project opens with no error and can run, and its runs agree with this tool's.

Tested in `test/run.js` (a sub-system's entry through rename, move,
auto-layout, copy and delete, a group's declaration through rename,
auto-layout and copy; the formats both ways; `colorsInUse`; both menus; the
import of `SYSTEM_COLOUR_XML` and the export of `SYSTEM_COLOURS`, read back; the
tints on the grid, every square of several grids worked out from the frames
round it, and the colour of every square along every frame's edges), by the
Python package's import and export parity tests, the Julia and C++ importer
fixtures, and resources/tests/site/test-chrome-kompartment-system-colour.py,
which also reads the tint off the screen -- inside an open group, on its band,
on a tile in it and outside it -- and the colours its frame, an open
sub-system's and their tiles' edges are drawn in.

## Deleting a large sub-system

`referencesTo` answers "what still reads this block" by tokenising every
equation in the model, which is the only honest way to do it: whether a bare
`Water` means this sub-system's or the top level's depends on what exists. That
is fine for one name and quadratic for a selection. `deleteBlocks` asked it
once per block going, so deleting `Biosphere_models` out of model L —
2,147 blocks of 3,789 — tokenised the whole model 2,147 times and took **29
seconds**.

None of that work depends on which name is being asked about, so it is done
once. `referencesToAny` walks the model a single time, tokenises each equation
once, resolves each identifier once and files the answer under whichever of the
wanted names it landed on. The same delete now takes **0.5 s**, and the
remainder is the splice itself rather than the search.

Checked rather than assumed: for every one of the 3,789 blocks in that model
the batched walk returns exactly what the one-at-a-time walk returned, in the
same order — 12,376 references, none different — and the same on a second
project.

## What an initial condition may read

A project file puts no restriction on it: an initial condition is compiled by
the ordinary equation compiler, the same one every other equation goes
through. This tool accepted parameters and numbers and nothing else, which is
narrower than the model: an initial inventory is very often *derived* — a
concentration times a volume, an inventory per square metre times an area —
and writing that as one expression and reading it in the compartment is the
natural way to say it.

The limit that is actually there is that the initial state is worked out before
any compartment has a value, so an initial condition can only read what does
not depend on the state. That is now the rule, and it is computed rather than
assumed. `timeInvariantAlgebraic` walks the algebraic blocks — already in
dependency order, so one forward pass settles it — and admits an expression, an
index operation or an aggregate when everything it reads is invariant too and
it does not read the clock. A compartment, a lookup table, a far-field release
and the four blocks that remember are never invariant, and neither is anything
built on them.

Two details worth keeping:

- **`time` is a call, not an identifier.** It parses as `{type: 'call', name:
  'time', args: []}` and `referenceNodes` does not report it, so the check
  for it is a separate walk — and one over plain values rather than by node
  type, since `time` can appear anywhere an expression can, an index included.
  A walk that knew the shapes would have to be right about all of them; missing
  one would call something invariant that is not, which is a wrong initial
  inventory and no error at all. `start_time` and `end_time` are constants of
  the run and are left alone.
- **The state is kept out one step back.** `invariant` only ever holds
  algebraic blocks, so a compartment can never be in it — but the states have
  to be in the resolver all the same, or a bare `Pool` would resolve to nothing
  and be read as "a parameter, which is a number".
- **What a name means is asked first, and whether it may be read afterwards.**
  `isBlock` finds it among all the blocks, and only then is it held against the
  parameters and `invariant`. Looked for among those alone, `Water` in `NF` is the
  top level's parameter where `NF` has a `Water` that moves: another block than the
  rest of `NF` reads, and no word of it.

Only the blocks an initial condition actually reads are evaluated, and they are
emitted ahead of it in the order the algebraic pass settled. A model whose
initial conditions read only parameters generates exactly the code it generated
before.

Measured on the corpus: one vault model moves from BUILDFAIL to running. Its
`Waste_forms.uniform_dissoultion` starts at `Total_Inventory * Leaching_Fraction`,
and `Leaching_Fraction` is an expression.

## The explicit dy/dt term

a compartment entry carries one more equation than the initial condition: a
term added to the differential equation that is not defined through transfers
or radionuclide decay.

It is the dy/dt column of Ecolego's compartment grid, the differential
equation of an entry in the project file, and this tool's `dydt` --
block-level default and per-entry override, like everything else a
compartment entry holds. Three
things decide how it is read: **Where it goes.** The standard assembly builds
the compartment's equation by putting the term's tokens first and appending
the fluxes after it -- `+ transfer` for each inflow, `- transfer` for each
outflow, each multiplied by the donor where `multiplyByDonor` says so -- and
the class and that is combined with the decay term. So the term is additive
and unconditional: `dC/dt = dydt + in - out - λC`. The tool compiles it as one
more algebraic slot per compartment that has one -- `C#dydt`, hidden, of the
compartment's own dimensions, exactly as a source's rate is compiled -- and
the derivative assembly adds `X[slot]` into the compartment's row. A term set
for one index alone reads as `0` at the others, because `valueAt` falls back
to a block-level value that is not there.

**What it may read.** Nothing is forbidden: the compartment rule runs the
ordinary the equation rule over it and no more, and unlike the initial
condition it is evaluated with the state, so it may read compartments, the
clock and everything built on them -- including its own compartment, which is
the point of `Ecosystem*a - Ecosystem*b*Ecosystem[Fox]`. This tool's equation
checker refuses a block that names itself everywhere else (`E = E + 1` is a
one-step cycle); `SELF_READING_FIELDS` in edit.js exempts this one field, and
the builder's own cycle test is unaffected because the reference resolves to a
state, not to the slot.

**Its unit.** Ecolego's unit rule special-cases it: the term has the unit of a
transfer, the compartment's unit over the time unit, not the compartment's
own. `UNIT_TARGET` gained a fourth rule,
`rate`, which is the block's own unit over the simulation's time unit, and the
start-value panel labels the term the same way.

**In a transport.** The faster path has three fetchers:
the internal equation builds every slice's row from
`getDifferentialEquation(begin, indices)`, the external-end equation builds
End's row from End's own, and with one slice
the single-compartment equation generates from Begin alone.
The unrolling does the same: Begin's term is copied to each slice, rewritten
for the pair as the internal transfers are (`Begin` in it is the slice, `End`
the next), End keeps its own, and with N = 1 End's is not read.

The Jacobian generator treats the slot as it treats a source: its dependency
set lands in the compartment's row, its tangent in the same row, and a term
that follows the state or the clock makes the matrix non-constant.

Measured: 242 real `.eco` files on this machine carry 3 non-empty dy/dt terms
in 2 of them -- the two halves of a predator-prey pair in one indexed
compartment, and one carbon balance
(`Burial_C*area_RegoUp-RegoPeat_SOC*minRate_RegoPeat`). Every other entry in
those files has the term empty or absent. It is read rather
than dropped with a warning, which is what makes the Lotka-Volterra file run.

## User-defined functions

Ecolego has two of these, and they are not the same thing.

**The one in the file format** is metadata -- a name, a source type, a file
name -- pointing at a source file in the archive: a class with one method,
compiled from that source when a run starts and called from every call site.
That cannot come across -- the browser has no way to run it, and a tool that
ran code out of a project file would be a security hole rather than a feature.
It is read for its *signature*: the block arrives with its name and its
parameters, an empty body, and a line in the import report. Every such
function in the 291 files here is empty, so nothing in the corpus exercises it.

**The one real models use** is an expression with arguments: it names values
its equation may use beside everything it can already see. It compiles to a
method over the block's index dimensions and its arguments, and a call passes
the caller's indices along with the arguments. One small test model has

```
ADV(position, kd) = interpolationUseEndValues(
    DegradedFcn, position, Q1, position + z_barrier/N, Q2) * kd
```

called from four transfer rates as `ADV(index[_source_]/N, Kd)`.

This tool has one block type for both, `functions`, and the importer reads an
argumented expression into it. Four decisions:

- **A call is inlined** where it is written, rather than emitted as a JS
  function. That is what keeps the rest of this tool unchanged: the dependency
  order, the index machinery, the unit check and the analytic Jacobian all see
  ordinary arithmetic, because by the time they look, that is what it is. A
  tangent rule for a call would otherwise have been real work.
- **The body reads the model**, since Ecolego's is an expression and its body
  does: `TR_adv` reads `C_adv`, `vel_wind_height_ref_ter` and `area_obj_ter`.
  A version that could not would make every caller pass those in.
- **A name in the body is resolved where the body was written.** The inliner
  stamps every non-parameter reference with the function's own sub-system, and
  every call that is not a function's with that of whoever wrote it, so `Water` in
  a body written at the top level does not become `NF.Water` when it is called from
  inside `NF`. This is the one place in this tool where an AST node carries scope,
  and **whoever looks a name up has to read it**: `node.scope ?? a.system`. Not the
  locator alone. The order of the blocks, the bare self-reference, what stands
  still over the run, what an initial condition reads, the unit a literal is
  converted to, the table a call is of, and whether the Jacobian follows the clock
  each ask it for themselves, and one that asks in the caller's sub-system gives a
  number that is wrong without a word: a block worked out before the one it reads
  is nought, or what the evaluation before left, and one taken for a constant is
  held at its first value.
- **A name is one block's, whichever kind it is.** `isBlock` has the functions
  too, and `userFunctions` is told of the others (`named`), so that a call and a
  reference find the same block that every edit of the model finds
  (`resolveReference` over all names, in `src/domain/edit.js`). What is found and
  cannot be used so is said: a function that is read, a value that is called.
- **Literals are converted after the inlining**, by `scaleLiterals` on the tree as
  it will be compiled, since `1000[mm]` in a body stands beside its argument there
  and nowhere else. It writes in the nodes, so every place an argument or a body goes
  to has its own copy of such a number (`ownNumbers`).
- **A parameter may shadow a block** -- `ADV(position, kd)` is exactly that,
  in a model full of Kd values -- so every walk over equations asks
  `functionLocals` and leaves the parameters alone. Without it, renaming `kd`
  would rewrite the parameter and the diagram would draw an influence nobody
  wrote.

**What it is not.** A function is not indexed: Ecolego declares a dimension on
these expressions (`RegoLow_eq` says Radionuclides) but the generated method
takes the *caller's* indices, so the declaration says only what the values it
reads are per. Inlining gives the same answer and there is nothing to declare.
A file may declare one all the same, or say nothing, which on another block means
the list of materials: `effectiveDims` gives a function none whatever is stored,
as the build does, and `makeDimensionsExplicit` takes the lists out of the model as
it is opened. (An approval of one that was stored with a list is renewed with it:
see *A review and its lock*.)
Nor is it disable-able: it has no value to leave out of a run.

Measured: four models in the corpus carry argumented expressions -- `ADV`,
`TR_adv` and `TR_turb`, `RegoLow_eq` -- and all four failed to build before
this, stopping at `Unknown function` with no way forward. They now build and
run. The count of files that import and build goes from 114 to 120 of 291.

## Blocks that remember

Five block types are not functions of the state vector. Everything else in this
tool is recomputed from `(t, y)` whenever it is wanted — which is what lets the
runner solve first and fill in the algebraic blocks afterwards — and none of
these can be:

| Block | What it is |
|---|---|
| min/max | the extreme its target has taken |
| running mean | the mean of its target over the recorded time |
| snapshot | its target when a trigger last fired |
| delay | its target as it was a given time ago |
| trigger | the instant one expression crosses another |

Each keeps a history as the solver accepts steps and reads it back afterwards
(`src/sim/history.js`), which is the usual arrangement: each block stores
what it keeps as the solver accepts a step, and reads the hold-below rule over
what it stored whenever it is asked about a time at or before the last step. So the two-phase runner needed no change of shape,
only somewhere to put the memory.

Four things had to be got right, and each is a decision the format makes
explicitly rather than something to invent:

- **A min/max stores its own value, not its target.** Ecolego records the
  block's own value — the extreme so far — so the history reads back as the
  block's own past. A delay is the exception, and stores what it is
  watching, because its target's past is the whole point of it.
- **A running mean is a state.** `dS/dt = target`, seeded at zero, and the
  block's value is `S` over the time it covers. Its integral goes in the state
  vector after the compartments, does not decay however it is indexed, and is
  not clamped non-negative — the mean of something negative is negative.
- **Events are terminal.** Every one of them stops the solver at the
  crossing, the event's actions run, and the integration starts again. This tool does the same by running the solve in
  segments: each stops at the first crossing it locates and the next begins
  from the event. Restarting is not a cost worth avoiding — an event is a
  discontinuity, and a solver carrying its step size and difference table
  through one would be extrapolating a model that has changed.
- **`first - second`, with a direction.** The generated code assembles
  the event function from the two expressions, and the event's direction —
  left, right or both — becomes -1, +1 or 0. So an event on `0 - V` going
  right fires when the volume falls to nothing, which is what model L
  model's "lake disappearing" event says.

**Event location** is the bracketing search in `src/ode/core/events.js`. All three
solvers share it: a safeguarded regula falsi over the solver's own dense
output, returning the first crossing, which is all a terminal event needs. One
guard matters -- a component exactly on zero where a segment starts is the
event that stopped the previous segment, not a new crossing. Without it an
event sitting on zero at the instant a segment restarts fires again, and
again, for ever. And one rule: the search stops anywhere from the crossing to
its tolerance past it, so an output time inside what is left of the bracket,
where the event has happened by then, is taken as the crossing. A crossing
exactly at an output time -- `max(20 - time, 0)` reaching zero at a row at 20
-- then lands on that time and is its one row, rather than landing on it or a
few ulps after it as the run's last bits fall, with the event's own row
beside it. The ported methods' search (`src/ode/julia/core/integrator.js`)
does the same with the times it saves, and so do the Python, Julia and C++
engines.

Two deliberate departures, both places where following the format exactly would
be wrong here:

- **A stopped running mean stops dividing by a growing time.** The usual
  `t = totalTime + time - lastTime` keeps growing after the recording stops and
  relies on `!Model._solving` to read the history instead once the run is over.
  This tool has no equivalent of that flag at the point the value is computed --
  the algebraic pass runs the same code during and after the solve -- so the
  elapsed time is frozen while stopped instead. During a solve the two agree to
  within a step; afterwards the usual one reports a mean stopped at year 8 and
  read at year 9 as half as large again.
- **A delay's history is seeded at the start time.** The usual code clears it in
  `init` and adds nothing until the first accepted step, and a recorder read
  on an empty recorder reads `values[0]` of an untouched array — zero. The
  commented-out code beside it shows the intent was to seed it with the target's
  initial condition, which is what this does.

**The seeds are worked out until they settle.** A seed is its target at the
start, worked out by one pass of the algebra -- and a target may read another
block that remembers, whose history that pass has not given it yet. The model
that showed it divides a dose by a delayed volume: in a single pass the delay
read 0, the dose was 0/0, and each peak dose was seeded with NaN, which `max`
then kept for the whole run while the dose itself was a number. So
`primeRecorders` primes, works the algebra out again and primes once more until
no seed moves: two passes for a model without such a chain (the second only
confirming the first, so nothing a run gives changes), one more for each link
of one. The Python and Julia engines do the same (`prime_recorders`,
`prime_recorders!`); `test/run.js` checks a peak read through a delay, and
fails with one pass. Each pass that moves a seed lays the far-field paths on
cells out again: see *The matched layers*.

**All five differentiate exactly**, so a model using them keeps its analytic
Jacobian rather than falling back to differences: a min/max is `max(so far,
target)`, whose derivative is the target's wherever one exists; a running mean's
is its integral's over the same elapsed time; a snapshot and a delay report the
past, which no present state can move; a trigger is an ordinary difference of
two expressions. What does change is that the Jacobian is no
longer treated as constant whenever a model has one -- a mean divides by a time
that grows -- so the iteration matrix is refreshed rather than factorised once.

**Verified** against closed forms rather than against a previous run: over
`0..10` the mean of `time` is 5, the largest `time*(10-time)` is 25, `time`
delayed by 2 is `t - 2`, and an event on `time = 5` puts the snapshot at
exactly 5 — checked on all three solvers, together with resets and
start/stop events (a mean recorded from year 5 to year 8 is 6.5), the
`useInputBelow` and a recorder read readers on their own, event
location on a known root, and the analytic Jacobian of a running mean against
finite differences.

In the corpus the two models of the L series carry all five — 14 min/max blocks, 14
discrete events, 4 running means, 4 snapshots and a delay — and import whole.
They also carried the model input and model output blocks that were the
last thing stopping them; those are connected directly now (see *Sub-system
inputs and outputs*), and all three model L files build: 16,244 states, no
problems, 27 unit warnings. The analytic Jacobian declines on them — more than
300,000 lines of tangent code — so they run on finite differences.

## Laying the diagram out

Ecolego keeps node positions in `views.xml`, which this tool does not read —
the layout is one of the things the importer leaves behind. So an
imported model arrives with no geometry at all, and what its diagram looks like
is entirely the automatic layout's doing. That makes it worth more than a
heuristic.

Two graphs decide where a block goes, and deliberately not the same one:

- **Transfers** rank the compartments into columns, left to right: a layered
  (Sugiyama) layout in `src/domain/layout.js` — break cycles by depth-first
  search, rank by longest path, order inside each column by the weighted-median
  heuristic with a transposition pass, then place the rows by pulling each node
  towards the middle of what it joins.
- **Influences** — `edit.influences`, the same fact about the model that draws
  the dotted arrows — hang everything else underneath, each block under
  whatever reads it. A rate parameter lands under the *middle of the transfer*
  it drives, because that is where the diagram draws the end of its arrow, and
  most parameters in a real model feed a rate rather than a block.

Keeping the two apart is what makes the result stable: expressions, parameters,
lookup tables and reductions can each be hidden, and hiding them must not move
the compartments.

Every kind the diagram draws is placed: compartments, far-field paths and waste
packages in the flow, since each holds an inventory and has lines in and out;
expressions, parameters, tables, reductions, the blocks that remember, triggers,
events and functions hung beneath it, each by what it reads and what reads it.
A canvas with groups on it is laid out a group at a time, so what a group holds
stays together: see *Groups*.

Three things the textbook version leaves out and a real model needs:

- **Models come apart.** Each connected flow is laid out on its own and the
  pieces packed into rows, so a model whose top level is a dozen unconnected
  sub-systems reads as a grid rather than one tall column.
- **Blocks that want the same place stack, rather than spreading.** Forty
  parameters feeding one transfer, laid along a row, would be ten thousand units
  across with each one further from its reader than the last; they queue in
  lanes underneath it instead. Blocks whose wanted positions collide form a
  group, and a group gets the run of space up to where the next group starts —
  so evenly spread blocks still land exactly where they want, and a hundred
  blocks wanting one place share the width between them.
- **A budget for placeholder nodes.** Splitting an edge that skips a column into
  a chain through invisible nodes is what stops the ordering from routing a line
  through a box. But the root of a landscape model is 150 sub-systems joined by
  hundreds of transfers, and splitting every long edge made thousands of them:
  the layout took 28 seconds and stood 72,000 units tall. Past the budget the
  long edges are left whole, which costs a diagram that size nothing — it is
  read by drilling into a sub-system anyway. Counting crossings by Barth, Jünger
  and Mutzel's accumulator tree, and deciding a transposition from the two
  nodes' own edges rather than by recounting the column, brought the same model
  to 280 ms.

**Measured over 78 imported models**, against the layout this replaced — a
longest-path rank, each rank centred, and everything that is not a compartment
in a row at the bottom by kind:

| | before | after | median per model |
|---|---|---|---|
| crossings, as the diagram is drawn by default | 10,225 | 3,119 | **0.09×** |
| line length, the same view | 3.4M | 2.6M | 0.80× |
| line length, every block and influence shown | 6,655M | 159M | **0.23×** |
| boxes overlapping another box | 59 | **0** | — |
| width ÷ height, median (the pane is 1.78) | 26.75 | 1.02 | — |

Two of the 78 get worse in the default view, by four crossings each; 75 of 78
shorten their lines. With every influence shown the total crossings rise 8%
while the median falls to 0.82× — the sum is carried by three landscape models
of several thousand blocks, where a dependency graph that dense crosses itself
whatever you do. Transfers that end up pointing right to left are unchanged
either way (2373 against 2415), which is the cycle-breaking choosing a
direction rather than either layout being better at it.

Two measurement traps, both of which made the first numbers a lie and are now
handled in the harness:

- **Parallel connections are drawn as one bundled path**, so counting each
  transfer as its own line counts lines nobody sees. One pair of sub-systems in
  model L is joined by forty transfers.
- **Collinear lines never "cross".** The old layout put every sub-system node in
  a single row, so 543 connections between them scored a perfect zero while
  being completely unreadable.

### Lining a selection up by hand

Align and distribute are here because an imported model arrives with no geometry, so every
diagram in this tool is either the automatic layout's or arranged by hand, and
arranging by hand without it means nudging boxes until they are nearly level.

The geometry is in `layout.js` beside the automatic layout, for the same reason
the rest of that module is: boxes in, positions out, no project object, so it
can be tested on its own. `edit.js` has the two that know what a project is —
`alignBlocks` and `alignShapes`.

Three decisions worth writing down:

- **The lines are drawn through the selection**, not through a page. PowerPoint
  offers both; there is no page here, since the canvas is unbounded.
- **Distributing equalises the gaps, not the centres.** The two agree when the
  boxes are one size, which is the ordinary case, and part company as soon as a
  compartment has been widened — and then it is the space between boxes that the
  eye reads as even. The span is preserved exactly: what is divided is what is
  left of it once the boxes themselves are taken out, which can be negative, and
  boxes that cannot fit are spread to overlap evenly rather than refusing to
  move.
- **Only what the diagram draws.** A selection can hold more than the canvas
  shows — a connection, which is a line between two boxes rather than a box; a
  block picked in the tree that lives in another sub-system; one of a kind the
  view is hiding. The diagram narrows the selection to its own nodes before
  asking, and `alignBlocks` refuses anything that is not drawn as a node rather
  than inventing a box at the origin for it.

A shape is *moved* to its new box rather than placed there, because a line or
an arrow is drawn corner to corner: its width and height carry its direction
and either may be negative, and setting `x` directly would have turned an arrow
round. Nothing moved means nothing recorded — the diagram says so instead, so
an Align on an already-level row does not leave an undo step that changes
nothing.

## Mass-balance audit

A compartment model can lose mass in a dozen quiet ways, and a curve that looks
plausible says nothing about whether it did. The audit
(`simulation.mass_balance: true`, off by default) answers it with *budget
states*: `src/sim/builder.js` appends, after the far-field
paths, one state per family per kind of movement — `in`, `out`, `decay`,
`ingrowth`, `explicit`, `between`, in that order, a family being a position in
the material list plus one for compartments not indexed by nuclide — and at
every emission site adds the same term it adds to the compartment to the
matching budget: a transfer with no `to` (or into a far-field pathway) to `out`,
one with no `from` to `in`, a source to `in`, the decay loss to `decay`, each
ingrowth term to `ingrowth`, an explicit dy/dt slot to `explicit`, and a
transfer whose endpoints are in different families (a per-nuclide compartment
draining into one that is not indexed) to `between` on both sides. A loop over
a sub-set of the material list reaches its family through a table (`BMAP<j>`)
spliced in after `out.fill(0)` once every emission has said which lists it
needs. Budgets start at zero, are hidden, answer to no name, and get the
fallback tolerance.

The closure is checked in `src/domain/massbalance.js` (`audit`), which is pure:
for each family and each output time, `Σ inventory(t) − Σ inventory(0)` against
`in − out − decay + ingrowth + explicit + between`, the residual judged against
the largest amount the family ever held or moved. Because every solver here is
linear in the state, the numerical solution of the sum *is* the sum of the
numerical solutions — exactly, for the solvers without a Newton iteration
(2×10⁻¹⁶ relative under dp45, 3×10⁻¹⁴ under ros23, whose Rosenbrock stages
are linear solves), and to the tolerance the Newton iteration stops at for
ndf (10⁻⁷ at rtol 10⁻⁶; 10⁻¹¹ when the tolerances happen to land well) — unless something outside the equations moved mass: the
non-negative projection, above all, which is precisely what the audit is for,
and which shows as a residual of order one (0.98 relative on a compartment
drained by an absolute flux while held at zero — the mass the projection
created). `closed` is therefore judged against `20 × rtol`, not round-off. It is not a conservation law and is not presented as one:
in becquerels the total is not conserved, and the check is of the bookkeeping,
not of physics.

Two prices, both on purpose and said in the switch's (i): the vector grows by
`6 × (nuclides + 1)` states, and the budgets take part in the step-size
control, so the trajectory is the plain run's to within the tolerance rather
than to the bit (1.3 × 10⁻⁸ relative on the test model under dp45). An audit
run is a check, not a way to run.

It used to have a third: `buildJacobian` declined, since the budget rows were
not in the pattern. On a model of 9,392 states that was no price but a refusal.
With no pattern, the solver needed the iteration matrix dense (0.7 GB) and
would not start. It keeps the Jacobian now, and how much of the budgets it
carries depends on the solver (`DIAGONAL_BUDGET_IDS` in
`src/sim/jacobian.js`; `jacobian.budgetRows` says which).

- **`'diagonal'`**: ndf, dp45 and the SciPy methods. Nothing reads a budget,
  so a budget's column is empty and the rest of the matrix is exact without its
  row. A Newton iteration with the row left at the diagonal still converges to
  the same solution, because the budgets are set from the state each iteration
  and settle one behind it. The diagonal has to be the exact zero it is,
  though, including when the matrix is differenced (on request, or at a point
  where the generated one is not finite). A budget column shares no row with
  anything, so the colouring would put it in any group. Differenced there, its
  diagonal reads the fluxes of the states beside it, and a Newton iteration
  with that on the diagonal settles slowly or not at all. So `budgetsApart`
  takes the budgets into one group of their own, which differences to exactly
  zero, and `evaluate` skips it.
- **`'exact'`**: everything else. A Rosenbrock puts J into the formula, so a
  missing row is a lower-order budget. The ported methods colour the pattern
  themselves when they difference, and their colouring cannot be told to keep
  the budgets apart. `patternSource` and `jvpSourceFor` then emit the budget
  rows (`budgetRowsOfTransfer`, and the in/explicit/waste/event/decay/ingrowth
  sites), each row reaching every state of its family, so the colouring widens
  to about the largest family.

`checkJacobian` skips `'diagonal'` budget rows, where differences see entries the
pattern leaves out on purpose.

Turning the audit on also exposed a bug in the ported package's
`reverseCuthillMcKee` (`src/ode/julia/core/linalg.js`, the same bytes as
`resources/js/ode/julia/`). It started each component at the least degree from
the scan position and moved on by one whether or not the component reached
that position, so two isolated vertices after a connected block were enough for
it to return zeros in place of the vertices it had walked past. The sparse LU
through that order reported the matrix singular, and every ported method
stalled at t = 0. It now orders what the loop left. Where the loop left nothing,
which is every case it got right, the order is bit-identical (4,000 random
patterns: 3,065 unchanged, 935 formerly broken). `mass_balance` is in the fingerprint's solve settings, since a run
without it is not a run with it.

A family is judged against the largest amount it held or moved, and one that
never exceeds the largest absolute tolerance among its states is not judged at
all (`unresolved`, reported as such). It used to be idle only at exactly zero,
and round-off from the rest of the model -- 1e-28, leaked into an empty
family's budget under a differenced Jacobian -- was then a residual as large
as the family: kencarp4 reported an audit that did not close on a model that
did. The result travels as `payload.massBalance`
from `Results.massBalance()`, is a status-line item (`mass balance: closes
(9e-11)` / `open by 3.2e-4`, with every family in the tooltip) and is written
into the run log, so it goes into a results archive with the rest.

## Version report

What changed between two models is a question a reviewer asks constantly and a
diff of two JSON files answers badly: the order of the keys, the tidying an
open does, and the layout coordinates all show up as differences that are not
changes. So `src/domain/versions.js` compares the models rather than the text: `compareModels(before, after)`
and `reportLines(diff, labels)`, with the two models being the one open and
either the file as opened — one JSON string kept by `setModel`, taken *after*
the tidying opening does (`migrateKeys`, `materialiseShorthand`,
`syncDerivedUnits`, `autoLayout`) so that the tidying is not a difference — or
another file read through `readModelFile` and given the same tidying.

Blocks are matched by qualified name within each of `COLLECTIONS`, and fields by
key, with the layout keys (`x y w h shape colour collapsed label`) left out and
`comment` kept in. Inside a field the comparison goes as far in as the
difference does (`valueChanges`): a distribution by the names of its numbers, an
event's actions by their places, a table by the x of its points, index lists and
nuclides by the names of their members. Each place that differs is a row of its
own, `pdf.params.gm` or `points[x = 10].value`. Values per index go by the index
they stand at, however the file writes that (`entriesByPlace`), and not by where
they stand in it.

**What cannot be told apart is told as a difference.** The report is read above
all where it says that there is none, and has to be true there. So a key this
code has never heard of is compared whole, and only what is known to mean the
same is left out: where a thing is drawn, when the file was saved, the order of
the values per index and of a table's points, a number written as text, a switch
that is on where nothing is said of it, an empty comment. The order of an index
list is a difference, since a run's outputs come in it (`orderChange`).

A block removed under one name and added under another whose body (everything but
name, sub-system, group, review and layout) says the same is reported as a
rename, or as a move where the name is the same and the sub-system another — a
deliberate reading: two blocks that merely look alike will be paired too, and the
report says "(renamed)" so the reader can disagree.

The text puts a `+ - ↔ ~` in front of each line. An equation is printed whole. A
list or an object is cut to 72 characters, and both sides of a row from a little
before the first place where they differ (`shownBeside`), or two cuts that look
the same would stand beside one another; a table that differs at more than
twelve points is one row. The structured result keeps everything whole.

## Unit checking

Ecolego's unit check works an equation out in units and compares it with the
unit the block declares. The rules here are read off Ecolego's own, not
invented:

* `*` and `/` combine the units; `+` and `-` require them to agree, **except
  that a dimensionless side is absorbed** — which is why `1 - k*t` is not
  reported, and why the sum then takes the unit of the side that has one.
* `^` needs a constant exponent. Ecolego raises the unit to a fraction n/d,
  as the n-th power and then the d-th root; this tool refuses a power it
  cannot name rather than reporting the model wrong for something it cannot
  follow.
* A comparison is dimensionless whatever it compares — though the two sides
  still have to be comparable.
* `min`, `max` and `if` require their arguments to agree, with the same
  absorption; `sqrt` halves the exponents; `time` is the simulation's time unit.
* Two targets are not the block's own unit: a compartment's **derivative** is
  checked against `<compartment>/<time>` — in this tool that is the transfer,
  whose unit is derived already — and a **delay time** against the time unit.

Three differences, all deliberate. Ecolego makes it opt-in per block (off by
default) with a severity preference; here it is
always on, because the checker is silent unless it is sure — no unit, an
unknown in the equation, or a power it cannot follow all produce no verdict
rather than a guess. It never converts between units, since nothing in this
tool applies a conversion factor. And it is never an error: units reach the
chart, the table and the CSV and nothing else, so a mismatch cannot make a run
wrong, only mislabelled.

The unit reader takes what the files actually contain — of 138 distinct
spellings across 12,205 blocks it reads all but one (`m^(1/3)*s`), including
`year^-1`, `m year^-1` and `m year-1`, `kg/(m^2*year)`, `Sv/year per Bq/m3`,
`m2` for `m^2`, `Sv/y` for `Sv/year`, and `[-]` for none. The result is 178
warnings, 1.5% of blocks.

**Unit literals and prefixes.** A number
may carry its unit in the equation — `0.01[m]` — which the parser turns into
`{type: 'num', value, unit}`; the compiler, the tangent generator and the
function evaluator read `value` and ignore `unit`, so the run is bit-identical
to the bare number. `equationUnit` reads `parseUnit(unit)` for the literal in
place of the dimensionless one, which is the whole feature: a length in an
equation stops being absorbed. The syntax reuses the index brackets, which the
tokenizer already hands over as one raw string, so `1e3[Bq/m3]` needs no new
token.

`Dim` gained a `scale`. An SI prefix (T G M k d c m u/µ n p; hecto, deca, peta
and exa left out since `h`, `da` and `Pa` are other units) on one of twelve base
symbols is read as that base at the prefix's factor, and `times`, `over` and
`pow` carry the factor along, so `cm3` is {m: 3} at 10⁻⁶. `equals` compares the
scale too — `kBq` ≠ `Bq`, as before — and `sameKind` / `factor` are the looser
question the warning uses to say "the same quantity, 1000 times smaller". No
conversion happens anywhere, which keeps the header's promise; the reader is
handed the factor instead. Two choices worth recording: the kilogram is the
canonical mass (`g` is {kg: 1} at 10⁻³) so that the unit every file writes
prints as itself, and the packed length form `m3`/`cm3` is recognised through
the same prefix reader rather than a list of length spellings. The base list is
deliberately short so that `mol`, `min`, `Gy`, `Pa`, `ha`, `Ma`, `kgC` stay
whole; the corpus sweep found no symbol that the split misreads.

**A literal is converted against its sibling** (`scaleLiterals` in
`unitcheck.js`): `p1 + 1000[mm]` compiles as `p1 + 1`. The rewrite runs
wherever the checker demands agreement -- `+`, `-`, the comparisons, and the
arguments of `min`/`max`/`if` -- and nowhere else, because nowhere else names
a unit to convert to.

**Why the sibling and not a canonical unit.** Scaling `5[cm]` to metres because
centimetres are not SI is the obvious rule and is *unsound*: in a model whose
lengths are in cm it evaluates as 0.05 where 5 was meant, and the checker
compares 0.01 m against 0.01 m, agrees, and reports nothing -- a silent factor
of 100 that the one mechanism meant to catch it cannot see. Scaling to whatever
the literal is written against is right whatever the model's units are, and is
the whole of the rule. Two *blocks* are never converted: a number typed into a
block is in that block's unit, and restating it is the modeller's to do.

**One rule, two readers.** `scaleLiterals` rewrites the AST in place -- the
literal's value is multiplied by `here.factor(want)` and the node gains a `dim`
that `equationUnit` honours in place of its written unit -- and both the
checker (`unitProblems`, before `equationUnit`) and the run (`parseEquation` in
`builder.js`, which every equation and initial condition goes through, so the
tangent generator compiles the converted tree too) call it. The checker is
therefore silent about exactly the equations the run converted, which is the
property that keeps the two from drifting; a test runs one model both ways and
checks the numbers and the silence together. It walks bottom-up, so an inner
sum settles its unit before an outer one reads it, and it asks `equationUnit`
for a sibling's dimension rather than writing the dimension walk out a second
time. `hasUnitLiteral` short-circuits the whole pass, so a model with no
literals -- every model in the corpus -- pays one AST walk per equation and
nothing else (an 11 ms build stays an 11 ms build).

Two cases stay reported, both where no single unit is in reach: a literal
buried in a product (`p1 + (2 * 1000[mm])`), and one written against a block
with no unit -- the second so that typing a unit on that block later cannot
quietly change what the equation computes. `clashNote` hands over the factor
for the first; `unconverted` carries the second.

## The far-field block

`FARFCOMP` is not a block type any of these file formats has. It is SKB's own
dual-porosity far-field model, and here it is a block in the model rather than
a script beside it.

**The formulation** is Appendix B of *SKB TR-19-06* (SE-SFL) for the
derivation, and Chapter 3 of *TR-90-01* for the form in travel time and Peclet
number. Where each part of it lives:

| | |
|---|---|
| the layer grid | `pathGrid`: `matchedGrid` (new paths) or `layerDepths` (the reference layers, bit for bit), both over `zeroin`, in `src/domain/farfield.js` |
| the flow-wetted surface | `wettedSurface` and its tangent: F/T<sub>w</sub>, a<sub>w</sub>, or 2/δ, as the block's `surface` says |
| the fracture and matrix rates | `coefficients(s, grid)` |
| the outlet on the grid | `effectiveStructure`: `o_b` 4 (the rock goes on) is `o_b` 2 at the far end of `extraCells` = `autoExtraCells(n_f, pe)` cells, `downstream` |
| the transport matrix | `cellStructure` + `cellValues` |
| the release out of the path | `releaseCells` + `releaseWeights` |
| decay and ingrowth inside a cell | `buildDecayModel`, the model's own, in both unit conventions |
| the inlet | a flux delivered to the block lands in cell 0 |
| the derivative and its Jacobian | `FarfPath` in `src/sim/farfield.js` |

**What it may be indexed by** is whatever a compartment may be, including
nothing and including lists that are not the radionuclides: the nuclide
dimension, when it has one, is the chain the cells decay along, and every other
dimension is that many paths side by side. A member of the catalogue marked
stable has λ = 0; a path on a list of chemical species decays along nothing.
`addFarfield` indexes a new path by the radionuclides when the model has them
and by nothing otherwise.

**The two numerics a path chooses** -- the outlet and the matrix layers -- are
this tool's own for new paths (`FARF_DEFAULTS`: `o_b` 4, `n_b` empty, `grid`
'matched', `n_m` 12) and the reference implementation's for any path saved
before they were choices: `migrateFarfieldDefaults` in `src/domain/keys.js`
(and `kompartment/keys.py`) writes `FARF_LEGACY` -- `o_b` 1, `n_b` 0, `grid`
'reference', `surface` 'f', `n_m` 20 -- into a block that does not say, so it
runs exactly as it did. A new path had 20 matrix layers until 2026-10-03, so a
file that leaves `n_m` out means 20 whenever it was written. `compareModels` reads both sides that way, so a file against
the model it was opened into reports no change. `method` is 'discretized' or
absent: the cells are one way of working a path out, `usesCells` is what the
builder asks, and every other setting is the method's input. The other way is
'semi-analytical' (`isSemiAnalytic`): see *Worked out semi-analytically* below.

**The matched layers** are a geometric series to exactly the depth, the
nodes spaced by the geometric mean of the layers they join and the first at
d<sub>0</sub>/(1 + √q) from the wall, which removes the constant shortfall of
nodes at layer centres (5.8% of the admittance at the reference's ratio of e).
The first layer is `autoFirstLayer`: the shallowest `penetrationScale` of every
nuclide on the path -- the depth diffusion reaches at the frequency where the
path's transfer function has fallen to e<sup>-25</sup>, or at the nuclide's own
decay constant if that is faster -- over 10. Square roots, the four operations
and repeated multiplication only, so the Python engine lays out the same
doubles. `FarfPath` lays them out per combination of the other dimensions at
its first refresh after `restart()`, which `run()` calls through
`system.restartPaths()` before anything is evaluated, and holds them for the
run; so their tangent is zero, and the Jacobian stays exact. The first thing a
run of a model with recorders evaluates is the first pass of `primeRecorders`,
which reads every history before its seed is in it, at 0, and the layers were
laid out there and held: a travel time that is the least of a positive value
read 0, and a run held the layers of a travel time of 50 where it starts at 75,
while a split handed its parts those of 75 (`wholeLayers`, which lays them out
after the priming). So `primeRecorders` restarts the paths on cells at each
pass that moves a seed, before the pass works the model out, and a run holds
the layers of the settings its seeds give at its first instant -- those a
split hands its parts. Where no setting reads a history the layers are the same
again, and so is the run: every bundled example, and the far-field example with
a semi-analytical path beside its path on cells, ran to the same bits in the
same steps; the far-field example with its travel time the least of a positive
value, the most of a negative one, or a snapshot, now holds the layers a split
hands its parts. The Python, Julia and C++ engines do the same
(`prime_recorders`, `prime_recorders!`), and each has a test of those three
against `whole_layers`.

**Which settings may differ per nuclide** is the four that are chemistry:
`Kd,f`, `Kd,m`, `De,m` and the matrix porosity -- the last because the porosity
a species can reach depends on the size of the species. The rest describe the
path and hold one value: the
water does not travel at one speed for caesium and another for iodine. They are
separate algebraic slots for that reason, one apiece rather than one per
nuclide, so the model cannot express the difference by accident.

**Where the release goes is a transfer**, drawn from the block to a
compartment, whose rate is the path's own name -- which *is* the release -- and
which multiplies by no donor, because the mass has already left the path. That
makes it an ordinary block: it appears on the diagram, in the transfer grid,
in the block tree and on the chart, and the engine needed no new case for it
(`stateByName` holds no paths, so the flux is added to the target and
subtracted from nothing). The editor holds its rate where it is and shows it
rather than offering it.

The one Jacobian nicety it needs is in `isConstant`: a release reads the state
and *still* has a constant derivative, since it is a fixed weighted sum of the
path's cells. Proved narrowly, by shape -- the rate has to be a bare reference
to the path -- because the wrong answer there is a solver reusing a stale
matrix.

**The state layout** is nuclide-innermost:

```
base + other*(cells*nuclides) + cell*nuclides + m
```

so the decay chain — which couples nuclides inside one cell and nothing else —
is a stride-1 walk, and the transport, which couples cells within one nuclide,
strides by the nuclide count. Cell `k*(N_M+1)` is fracture cell k and the N_M
behind it are its matrix layers, so an inventory can be read cell by cell.

**Why it is a runtime object rather than generated code**, which is how every
other block in this tool works: a 20 × 20 path has 420 cells per nuclide and
about 1,250 non-zero rates, so a ten-nuclide model would emit 12,500 lines for
one block and the same again for the Jacobian's pattern and its tangent. The
structure is identical for every nuclide and every index of the block, so it is
built once as index arrays and walked in a flat loop. The generated derivative
holds one line per path: `FARF[0].apply(y, out, X, DEC[0])`.

**Time-dependent settings come for free.** Every setting is an ordinary
equation in an algebraic slot, so it can follow the clock, a lookup table or a
compartment, and the rates are recomputed when — and only when — their inputs
move. Nothing is precomputed on a time grid and interpolated between. That
also means df/dy has to carry the *rates'* own tangents when a setting depends
on the state, which is `coefficientsTangent` and, because the reference layer
thicknesses come out of two root-finds, `layerDepthsTangent` by the implicit
function theorem. The matched layers are held for the run, so only the rates
over them move.

### Two places where care is needed

Both are cases where the obvious reading of the published formulation gives a
wrong answer. Everything else is its arithmetic, and the tests hold published
numbers to prove it.

**The release with extra outflow cells.** With `n_b > 0` the flux out of the
last fracture cell is written in some presentations as
`(adv_f − d_f)·I[N_F] − d_f·I[N_F+1]`. The flux the matrix itself implies is
advection forward plus dispersion both ways, so the sign on the dispersive
self-term has to be positive: `(adv_f + d_f)·I[N_F] − d_f·I[N_F+1]`. Measured —
a unit release through five cells at Pe 8, integrated to a steady state with
the inventory upstream of the face gone to zero — the first form comes to 0.750
and this one to 1.000, and the deficit is exactly `2·d_f/adv_f`. Every other
case (no extra cells, any outflow condition) conserves mass to 1e-6.

**The ratio of the layer thicknesses.** The geometric ratio between successive
matrix layers is found by a root search, and bracketing that search in `[1, 100]`
is not enough: a ratio above 100 is ordinary when there are few layers — two
layers starting at a millimetre reach 10 m at a ratio of 9,999. Bracketed at
100 and asked for that, a search returns a grid whose layers add up to 0.101 m
— a rock matrix a hundred times shallower than the one it was given, with no
complaint. Here the upper bound is found rather than assumed, by doubling until
the series overshoots. Two guards go with it: a first layer thicker than
`PENDEP/N_M` cannot add up to the depth at all, and one matrix layer has no
layer to diffuse into. Both are refused with a message rather than integrated.

### How it was verified

Against an independent implementation of the same formulation, and against the
properties the model has to have.

- **The transport matrix, entry for entry.** Ten cases as (row, column, value)
  triplets — one nuclide and three, both decay conventions, all four outflow
  conditions, extra cells, a 20-layer path of 252 states — against the same
  matrix assembled here from `cellStructure`, `cellValues` and this tool's own
  decay model. Worst disagreement **7e-16**, which is summation order. They are
  in `test/farfield-fixture.js` and checked on every run.
- **Complete release curves.** Five cases at a relative tolerance of 1e-9, with
  a constant unit input into every nuclide, read at 41 times over five or six
  decades: a single nuclide, a sorbing one on the automatic layer grid, a
  three-member chain, and outflow conditions 0 and 3. This tool agrees to
  **1.4e-8**, which is two solvers agreeing rather than two models differing.
- **Mass balance.** A stable nuclide and a unit input: everything that goes in
  is either still in the path or in the compartment its release was handed to,
  for every outflow condition, to 1e-6.
- **The analytic Jacobian against central differences**, on a deliberately
  well-scaled path — every rate of order one, because a realistic path spans
  nine orders of magnitude and a difference cannot see a term worth 1e-18 of
  what it is differencing. Each of the ten settings in turn made to follow a
  compartment, plus the two that move through a root-find, plus a chain: every
  entry within the noise floor of the difference itself.

### Worked out semi-analytically

`method: 'semi-analytical'` solves the same path exactly in the Laplace domain
and convolves, rather than integrating cells. Two modules and one runtime
object:

| | |
|---|---|
| the solution | `src/domain/farfield-laplace.js` (and `python/kompartment/engine/farfield_laplace.py`): the transfer matrix T(s) = H(G) over the block's decay network, its inversion on parabolas that nearby times share (see *Shared parabolas* below), and each unit response tabulated as quintic Hermite pieces to 2e-8 |
| the runtime | `LaplaceFarfPath` in `src/sim/farfield-laplace.js` (and `engine/farfield_semi.py`), with `FarfPath`'s interface |
| the builder | `farfLayout` gives the block one state per nuclide per combination (`cellCount` 1), what it holds; the release slot `needs` every rate delivering into the path; `laplaceLines` compiles what flows in (value, tangent and columns) into `setInflow` |
| the hooks | `primeRecorders`, `storeStep` (every accepted step and output time) and `startSegment` (every segment the runner starts: after a switch time or a jump) record the inflow; `restartPaths` makes the responses be worked out again from the settings at a run's first instant |

**Shared parabolas.** The nodes of one parabola give the response at any time
near its own from the same values of T, only e^(st) changing, so nearby times
share one (`makeCells`, `invertShared`). Each axis's times fall into cells on a
lattice in ln t taken from its real-axis table alone — at most two tilted
standard deviations and a factor 2 either side of a cell's middle time — so a
time's value does not depend on which times were asked for before it. A cell
is built when a time first falls in it, from its middle time's vertex:
flattened for its earliest time, its step following its latest time and the
faster phase of its two ends, and halved until the single parabola's tests
hold at five times across it. Each time is then summed from the nodes with an
error estimate of its own; one that does not pass, or whose cell failed, gets
a parabola of its own as before, and de Hoog's method after that. An
inventory's two axes have cells of their own; `responseAt` inverts every time
on its own parabola, with de Hoog's method after it as for a sample. The
far-field example's release responses take a seventh
of the time they did and its inventories a third, with no sample left to a
parabola of its own, and agree with one parabola per time to 1e-13 of each
peak (to 1e-11 in harder made-up cases); far out in a long tail, below 1e-10 of
the peak, some times need their own. `shared: false` in `unitResponse` turns
the cells off, for comparisons, and `shared` in a response counts how its
samples were taken: cells built and failed, samples served, left to their own
parabola, gone on to de Hoog's method and negligible — counts the parity tests
compare between the two engines.

**The same numbers whichever Python runs it.** The Python engine writes a
product of two complex numbers out in its parts, as the code here does, never
as `a * b`. That one is CPython's own compiled C, and a CPython built with
clang 14 or later for ARM rounds a product and the sum it goes into once
instead of twice. One such product, in tanh(x₀√z)√z, had a path come out up to
1.5e-13 of its largest value apart under anaconda's Python and python.org's, and
the Julia engine, which is held to the Python one's numbers to the bit, agree
with the one and not with the other. `Arithmetic` in
`python/tests/test_farfield_laplace.py` runs the whole module on complex numbers
that refuse to be multiplied with each other.

**Sharp fronts, spikes and weak singularities.** Four rules in the inversion
keep the hard cases right:

- *Plug flow's exponent.* T and A⁻¹T have their delay e^(−T<sub>w</sub>
  R<sub>min</sub> s) taken out, R<sub>min</sub> the block's smallest R<sub>f</sub>.
  Each member's exponent is formed shifted, R<sub>f</sub>λ + (R<sub>f</sub> −
  R<sub>min</sub>)s + a<sub>w</sub>D<sub>e</sub>τ, not as g − R<sub>min</sub>s
  (`gFracture`), which kept the rounding of R<sub>min</sub>s where the saddles
  lie right after the delay: T 1e-7 off at s = 1e8, spikes good to 1e-8. The
  shift is one scalar for the whole block, whatever each member's
  R<sub>f</sub>, so the divided differences of H over G's shifted diagonal
  give H(G) without the delay; a member held back more keeps
  (R<sub>f</sub> − R<sub>min</sub>)s as a delay of its own.
- *Every member's phase, under plug flow too.* The step follows the fastest
  phase along the path of every member's own transform (`pathFrequency`). In
  a chain with a thin matrix these turn thousands of times faster than the
  answer, and two sums too coarse for them once agreed on values 1e-4 off.
- *Sinh nodes next to a weak singularity.* Where the strip of analyticity is
  narrower than a tenth of the integrand's Gaussian — a pole of tanh just left
  of the saddle, whose residue hardly shows — the nodes are Y = c sinh(u),
  trapezoidal in u, when that reaches the Gaussian's end in fewer nodes
  (`nodeScale`), for a single time and for a cell. The strip in u is π/4, and
  such sums are never taken on the strip's bound after one halving. A front
  at P<sub>e</sub> 10⁵ into a 1 m matrix once exhausted every parabola's
  budget after its peak, 17 % off; it now takes a few hundred evaluations.
- *The rising edge.* The real-axis table goes on until the saddle-point
  exponent w = sD + ψ is e^−120 below its top, rather than stopping where ψ
  falls below −900: that ended the same front's response 1e-5 below its peak.

Those cases' tests compare with closed forms (ψ of plug flow at s up to 1e8,
also for a daughter held back more than its parent; the classical solution for
a spike 1e-4 a after the delay; a Bromwich integral for a matrix that fills at
once) and with the subordination integral at 40 digits for the front: each
time's own parabola and the cells to 1e-12 of the peak, the table to 1e-9
between its samples, and the mass balance to 1e-9 of T(0), at P<sub>e</sub> 10⁶
as well.

**The balance.** d(held)/dt = in − out − Λ·held, `apply` doing the last two,
so what went in, what came out and what decayed add up to what is held
whatever the solver does. `out` is the release slot: the recorded history
convolved with the responses, plus the step being taken -- from the last record
to the time asked about, the cubic through the last records and the current
inflow, integrated exactly. The current inflow's weight is the release's
derivative along it, which is `releaseTangent`; it is zero while the step is
shorter than the time anything takes to come through. That weight changes from
step to step, so `isConstant` is false for any model with such a path.

**The history** is kept per source as blocks of six moments that merge while
they are narrow beside every response spacing they will still meet (`RHO`),
so it stays about as long as the response's own grid: 2,200 blocks over three
slots after 10⁵ steps. Two records at one instant are a step in the inflow; a
jump of what is held between them is an amount delivered at once. The Python
engine keeps a source's blocks in arrays that grow by doubling. With numba, a
path's sources are rows of one set of arrays (`_Sources` in
`engine/farfield_semi.py`: last records, blocks, impulses, and the responses
end to end), and an instant is recorded, every history summed and the step
worked out for all of them in a compiled call each (`_nb_push_all`,
`_nb_histories`, `_nb_parts`): twins of the Python and numpy path to the bit,
numpy's pairwise sum ported and every power taken from the C library's pow as
Python takes it, since a power whose exponent numba knows at compile time can
become multiplications. A path with point masses sums its histories a source at
a time, the point masses reaching back into the records added between them as
the Python path adds them. The records
also travel in `MEM` (as `farfield_inflow` holders), so a run saved with its
data and read back sweeps the convolution forward again.

**Under plug flow** a response starts at its delay, and what arrives before
its first tabulated time is a point mass there (`m0`, de Hoog's inversion of
T/s): `addEarlyMass` in the domain module, `convolve` releases it as
m0·in(t − t<sub>0</sub>), and the runtime reads that inflow from the records
(`_recordedInflow`, the same causal cubic the history holds) or, when the lag
falls inside the step being taken, from the step's own cubic (`pointParts`,
whose current-inflow weight joins the Jacobian's).

**Every release response is held to its mass balance** (`massBalance`): its
integral, m0 included, against what leaves the path by its last time -- T(0)
when the Chernoff bound says the rest is below 1e-10 of it, and otherwise de
Hoog's integral to that time -- relative to T(0), at 1e-5. A miss is worked out
again from a thousandth of the first time on a grid twice as fine; one that
misses even so is `balanced: false`, collected by `balanceWarnings`, put in the
run's `stats.farfield`, and said in the run log and as a warning on the block
(the problems strip, the diagram's marks and the settings window). Never a
quiet shortfall.

**Refused at build time, by name**, in `buildSystem` once the invariant slots
are known: a setting whose slot is not class 0 (the clock or the state), what
`preparePath` cannot solve (a daughter with De = 0 linked to a diffusing
member; more than `MAX_BLOCK` = 16 nuclides linked from one source to one
target), and a loop through the release with no state in it (`orderAlgebraic`'s
cycle, reworded). `whyNotSplit` and `uncarried` refuse split runs and dy/dp,
and `integrationFingerprint` is null, since each would reuse or split a run
whose release is a history. The Python engine's compiled path takes such a
path, calling its release back in Python.

### Written out for Ecolego

An Ecolego project has no far-field block, so `src/io/ecoexport.js` writes a
path as what it is on the grid: a sub-system of compartments, one per cell,
and a transfer for every rate between two of them (`planPath`).

**The transfers are read off the path's own matrix** (`pathNetwork`).
`cellValues` and `releaseWeights` are linear in the rates they are handed, so
each rate set to one and the rest to zero gives that rate's share of every
entry: an entry off the diagonal is a flux from its column's cell to its row's
at that combination of rates, and what a column loses beyond what the others
gain leaves the path, to a sink. Nothing about the outlets is written out by
hand, so every outflow condition and every count of extra cells comes out as
the matrix a run assembles -- the test assembles both from random rates and
compares them entry by entry. The coefficients are whole numbers (`adv +
disp`, `adv - 2 * disp`, `3 * disp`), and a few are negative: the
extrapolated outlets read the cells upstream of the last one.

**The rates are expressions; the layers are numbers.** The path's settings
become expressions in the sub-system, and the rates expressions of those
(`adv`, `disp`, `k_fm`, `k_mf`, `k_1_2`, …), as `coefficients` writes them --
so a sampled Kd or De moves them in Ecolego as here. Their equations are
*respelled* on the way in (`respell`): a bare name means the writer's own
sub-system or the model's, never an ancestor in between, so a reference to a
block beside the path becomes its full path once the equation is one level
further in. The local names avoid every identifier the settings read, so
nothing they read is shadowed. The layers' thicknesses come out of a
root-find, which no expression can do, so `pathLayouts` (`src/sim/pathlayout.js`)
builds the model **as it goes out** -- after everything else left out has
fallen, since a model full of blocks with no equivalent may not build as it
is -- evaluates it once at the start, and reads each path's layers the way a
run lays them out. The matched layers are `FarfPath`'s own, to the last bit.
The reference layers are `referenceLayers`: `layerDepths` with every power of
the ratio a running product, because V8's `**` is the one thing the Python
package cannot reproduce (it agrees with C's `pow` on 83 % of integer powers
and with fdlibm's on 87 %) and the two must write the same file; they differ
from a run's by a unit or two in the last place.

**What reads the path still reads it.** Its release is an expression under
the path's own name, reading `release` in the sub-system; its inventory is the
aggregate `held`, over the cells up to the release point. A transfer into the
path arrives in `F1`. The transfer that carried its release comes in from a
source at the same rate -- a release takes nothing from the path -- and what
leaves the far end of the cells goes to the sub-system's `Outflow` sink. With
the semi-infinite outlet the two differ: the release is the flux across the
plane at the release point, and the extra cells beyond it go on holding what
crossed it, which a total over the sub-system counts twice. A semi-analytical
path is written as its equivalent on cells (`cellEquivalent`: its own counts
and layers, the semi-infinite outlet).

**How it was checked.** The example and `FARFIELD_PATHS` in
`test/eco-export-fixture.js` (a path per object in a sub-system, matched
layers per travel time, a value per nuclide; a second at the top, by its
aperture, on reference layers from a first layer of its own) are exported,
read back by both importers and run: the re-imported model gives the path's
numbers to within the tolerance it was solved to -- 5e-8 at `rtol` 1e-8 on
the example, 7e-12 on a 3 × 2 path at fixed output times -- and the Python
package writes the same bytes.

## Waste packages

A waste package block holds an inventory inside barriers -- containers that
fail over time, a waste form that degrades once they have -- and releases what
escapes. Written out by hand it is several compartments, a transfer per
release path and a hazard function typed into each of them, all of which have
to be kept in step; as one block it is a handful of settings.
`src/domain/wastepackage.js` is the block, and the builder gives it:

* **two hidden states per index** -- `Canisters intact` and `Canisters
  exposed` -- registered after the far-field pathways, with `role`, an `unit` of
  their own (the inventory unit; the block's is its release's) and `block`
  pointing at the package block, so `absoluteTolerance`, the non-negative
  mask, the decay loop and the mass-balance members all take them with a
  one-line widening of `kind === 'compartment'`;
* **a slot per setting**, named `Canisters#irf` etc., the inventory and IRF per
  index and the rest single-valued (`over = []`), exactly as a path's settings
  are; a setting the way of failing does not read gets no slot, so an empty
  Weibull scale on packages failing at a constant rate is not an equation to
  compile;
* **a hazard slot** (`#hazard`) emitted from `hazardCode(kind, …)` over
  `ctx.t` and the setting slots, and **the release slot** under the block's own
  name, `h·P·irf + d·M`, both with `needs` so `orderAlgebraic` puts them after
  what they read -- the same hook a recorder uses;
* **the derivative**: `out[P] -= fail; out[M] += fail − rel` with `fail = h·P`
  and `rel` read back off the release slot, which is exactly `fail(1 − irf) −
  d·M` and keeps the two in step by construction; the release itself is
  delivered by the transfer drawn out of the block (`rate` the block's name,
  `multiply_by_donor: false`, as for a path), or by nothing, in which case the
  audit counts it as `out`;
* **a jump** for *all at one time*: generated code, with `stateOffsetExpr` /
  `farfInletExpr` finding the target's cell, closed over `X`, and exposed as
  `system.jumps = [{name, slot, apply}]`. The runner reads the time off the
  slot (`system.slotValue`) after the build -- not baked, because a
  probabilistic run moves the parameter behind it -- refuses one whose
  `slotClass` is not "once for the run" (`fail_at: time() + 1`), adds it to
  the breaks and applies it in `solveAcrossBreaks` to a copy of the state
  between segments, so the row *at* the corner is the state before the change
  as the segment semantics already say. The other failure times go into
  `switchTimes` from the block, resolved as declared switch times are;
* **its analytic Jacobian**, in `src/sim/jacobian.js` beside the far-field
  hooks: the hazard slot's columns are its failure settings' (empty for
  constants) and its tangent zero -- a failure setting that follows the state
  is *refused*, since the hazard's derivative in each closed form is not a
  thing to approximate; the release slot's columns are the two inventories
  plus the hazard's, the IRF's and the degradation rate's (the last two per
  index, like the release), and its tangent is
  `h(v_P·irf + P·dirf) + d·v_M + dd·M` with the setting tangents present only
  when the pattern says they move; the two rows are `PAT(P,P)`, `PAT(M,P)`,
  the hazard's columns on both and the release's on M, with jvp
  `dout[P] -= h v_P; dout[M] += h v_P − dX[release]`. The matrix is not
  constant over the run whenever the hazard reads the clock, which
  `isConstant` learns from the slot's own code. `solveAcrossBreaks` also
  gained the statistics it used to drop between segments -- `solver`, `held`,
  `npds` -- which is why a model with a switch time said "solver undefined".

Against closed forms (`test/run.js`): with no decay, an exponential failure
from t₀ gives `P = P₀e^{−λτ}` and `M = λ(1−irf)P₀(e^{−λτ} − e^{−dτ})/(d − λ)`,
matched to 10⁻⁸ and 10⁻⁷ under dp45; the Weibull's fraction failed matched to
10⁻⁷; the jump conserves mass to 10⁻⁹ and lands the IRF in the target; the
audit closes to round-off in every mode, including a read-only release
counted as `out`. The bundled example (4,500 canisters, Weibull, four
nuclides, a million years) is 50 states and 75 ms.

Two choices worth recording. The uniform window's hazard `1/(t_to − t)` is
capped at a thousandth of the window (`WINDOW_TAIL`) so the solver does not
chase it to infinity; the last packages go within a few thousandths more,
which is the same answer at any resolution a model has. And solubility stays
out of the block: it is on a transfer, as an availability, which is where the
molar sharing lives, and a second copy inside the package block would be a
second place for the same physics. `packages` is a count for the reader, and
for a realisation that fails them one by one under an event.

## Events

The disruptive-event scenarios of a safety assessment -- an earthquake that
fails a share of the canisters, a glaciation that flushes a compartment -- are
written in prose as something that happens at a time or at random and then has
consequences. The `events` block (`src/domain/disruption.js`) is that: a timing,
and two kinds of action -- fail a share of a waste block's packages, move a
share of a compartment. Its own value is a *state*: the count of occurrences.

It is distinct from a **trigger**, which watches two quantities cross and fires:
a trigger detects and moves no mass, an event acts.

**Two readings, and the switch between them.** The builder emits, per event,
a `#lambda` slot holding the expected-value rate -- the rate inside its window,
multiplied by `ctx.dis[k]`, a per-event runtime switch that is 1 by default --
and uses it as a hazard: `+ lambda·share` inside the waste block's hazard slot
for a fail action (the waste slot's `needs` gains the event's slots, so the
order holds), a first-order term `lambda·share·y[A]` between the two
compartments for a move, and `d(count)/dt = lambda`. A probabilistic
realisation that samples calls `system.setDisruption(k, {sampled: true,
times})`, which sets `ctx.dis[k] = 0` and hands the runner the occurrence
times as jumps; the same generated jump code (`failLines`, shared with the
waste block's own *all at one time*) fails the share, moves the share and adds
one to the count. So a deterministic run is the expected-value model and a
realisation is a sample path, with no term counted twice and nothing in the
model file saying which is which.

**The draw** is `sampleOccurrences(rate, from, until, streamFor(seed,
`${name}#occurrences#${i}`))`: exponential gaps, capped at 10,000, from a
stream keyed by the seed, the block and the realisation -- independent across
events and realisations, reproducible for a replay (`runRealization` goes
through the same `applyPoint`, which draws after the parameters are set, so a
rate that is itself a sampled parameter is drawn at that realisation's value).
A rate or window slot that is not "once for the run" cannot be a homogeneous
process and keeps the expected-value form. A tornado draws nothing. `designFor`
no longer refuses a model with no distributed parameter when an event samples:
the dice are the events, and `hasDistributions` offers the button for them.

One consequence for the probabilistic matrix: a run's own time axis carries
its corners as output points, and a sampled event puts corners where each
realisation's dice fell, so realisations no longer share an axis. They used
to be copied row for row onto the first run's -- which silently misaligned
every realisation with a different number of corners -- and are now read at
the requested output times, which every run's axis contains exactly; the
result's `t` is that grid.

**Corners and the Jacobian.** A timed event's time and a window's ends go into
`switchTimes` from the block, the sampled times through the jump list, and
`solveAcrossBreaks` applies every jump due at a corner to a copy of the state
between segments, counting them into `stats.jumps` for the log. In
`src/sim/jacobian.js` the `#lambda` slot's columns are its rate and window
slots' (empty for constants) with tangent zero -- a rate that follows the
state is refused, as a moving failure setting is -- the hazard slot's columns
and value gain the events' terms, the count's row takes the lambda's columns,
and a move's two rows are `PAT(·, A)` plus the lambda's and share's columns
with jvp `lambda·(share·v_A + dshare·A)`. `isConstant` treats a windowed rate
as clock-dependent and a rate over the whole run as constant, and adds the
lambda and share slots to the rate blocks it inspects.

**Set off by a trigger** (`timing: 'trigger'`, 2026-10-11). The event names a
trigger, and acts each time it fires: a crossing found by the solver, at a time
nobody knows before the run. The builder resolves the name to trigger slots
(`firedBy`) -- a trigger indexed and named whole fires the event at any of its
indices, one named at an index only there, and a block that is not a trigger is
refused -- and emits no `#lambda`: the event has no rate and no window, and
adds no corner. `events.fire(which, t, y)`, the call that tells the recorders
their trigger fired, also applies every event the crossing sets off -- each
once, however many of its trigger's indices fired together -- in model order,
to a copy of the state, and returns it with the number of jumps;
`solveWithEvents` keeps the row at the crossing as the state before (the corner
convention), starts the next segment from the state after, and adds the jumps
to `stats.jumps`. Each action acts on what the one before it left, and events
at one instant act in turn -- so two moves out of one compartment at one
crossing are not the same as two moves taken from the state before either (see
*Discrete transfers* under the import). The count is still a state, one more at
each firing. Local sensitivity refuses such a model: the jump falls at a time
the state decides, and the derivative of a jump's time is not carried. The
Python engine and the Julia port do the same (`System.jumps_at_crossing`,
`jumps_at_crossing`).

Against closed forms (`test/run.js`): a fail share of 0.1 at 10⁻³ a year over
2,000 years leaves `e^{−0.2}` of the inventory intact and a count of 2.000, to
10⁻⁷; a timed event's jump moves exactly half and fails exactly a fifth and
conserves mass to 10⁻⁹; six sampled realisations give integer counts with the
intact inventory exactly `0.9^count`, and realisation 2 replays to the same
count. The Jacobian agrees with differences and is constant for an unwindowed
rate.

## The solver's own settings

Two tables in `src/ode/solvers.js`: `SOLVER_OPTION_INFO` is what a setting *is*
(label, shape, what it does) and `SOLVER_OPTIONS` is which solvers read it. The
interface builds its rows from the second, so a setting appears exactly where
it does something -- and the ones left out are *named* underneath, which is the
half that matters: a knob that silently does nothing is worse than a missing
one, because nothing on screen says which it is. The pattern, and that
sentence, come from `facsimile.html`, which does the same for the same reason.

Each is normalised in `Project` whatever the solver, so changing the solver
never silently changes what a setting means, and out of range is *refused*
rather than clamped -- a step budget of -1 or an order of 9 is a mistake, and a
run that quietly used something else would be a number nobody could account
for. All of them are in the fingerprint, since each changes how the run is
stepped.

**Two of them need care to reach the solver at all.** `max_step` and
`initial_step` have been settings of the model, editable in the file, and in
the fingerprint's solve-settings list -- so setting one forced a re-solve and
then produced an identical run. Only `scipy.js` ever read `opts.hmax`, and
nothing set it. They are wired now, and `ndf` also forwards the step budget
`ndf.js` has always had.

## The DifferentialEquations.jl solvers

`src/ode/julia/` is a package of solvers ported from SciML's
DifferentialEquations.jl -- FBDF, QNDF, Rodas5P, RadauIIA5, KenCarp4, TRBDF2,
and since 2026-10-03 its default algorithm with Tsit5, Vern7, Rosenbrock23 and
FBDF by GMRES (below) -- written for the browser, with no dependencies, and
vendored here whole. It is
not this project's code and is not written in this project's voice; its own
README, which travelled with it, says how it was written and how it is checked
(observed order of convergence at fixed steps, then the Hairer and Wanner stiff
set against `scipy.integrate` Radau at rtol 1e-12).

`src/ode/julia-solvers.js` is the adapter, and it exists because five things do
not line up:

* **the Jacobian.** This tool hands over an *evaluator* that fills a values
  array against a CSC pattern; the package wants a callback that fills its own
  matrix. Same pattern shape, so sparse is a `set` and dense is a scatter.
* **the output.** This tool asks for a row per point of `tspan`; the package
  calls that `saveat`.
* **the recorders.** The blocks that remember are handed every accepted step
  (`onAccepted`) and every requested time (`onOutput`), as with this tool's own
  solvers. The second was not passed on at first, so with these six a step
  across an output interval hid the extreme at that time from a min/max.
* **events.** Both are "a vector of functions whose sign change stops the run",
  with a direction for each, and every one of this tool's is terminal.
* **failure.** This tool throws a `SolverError`; the package returns a retcode.
  A run stopped at an event is not a failure.

Three changes were made to the vendored package, all recorded at the end of its
own README and all worth taking back upstream. Two are adaptations: a `jac` may
answer `false` to decline a point (this tool's analytic matrix refuses one where
an entry would be non-finite and differences for it), and the differencing
machinery is therefore built even when a `jac` was given. The third is a bug
fix: **a root at the instant the solve began is not a crossing**. A caller that
stops at a terminal event and restarts from it hands back the state at the root,
where `g` is zero to rounding; on the unlucky side of that rounding the first
step crosses it again, the event fires twice, and a duplicate row lands in the
output. KenCarp4 did exactly that on `examples/recorders.json` where the other
five landed on the lucky side.

Eight faults were then fixed in the package on 2026-09-25, each listed at the
end of its README with the check that failed before it: with two or more event
functions none was ever located (the per-function direction array was compared
with 0 as a whole); FBDF's and QNDF's rows between steps came from a Hermite
whose far-end slope stayed zero, off by about h·f -- they now read their own
polynomials; rows inside a step an event cut short were read at the wrong
place; there was no hook for the saved rows; QNDF rolled its differences
forward before the error test and from the unclamped state; RadauIIA5 took its
starting guess from a failed attempt and, after a Newton that diverged, fell to
the floor for good, while a step that failed at the floor was retried until the
step budget ran out; RadauIIA5 kept a complex factorisation from a Jacobian
renewed for age; and a NaN error estimate was accepted while the maximum norms
skipped NaNs.

Four more the same day, all about what happens at a restart. FBDF could not go
on from packages that all fail late in a run: its first step predicted no
change, so its error estimate was h·f and no step the clock could represent
passed (the waste packages of a made-up model failing at t = 5000 were refused
at 1.5e-11), and its history's times were the clock's rounded readings, 3 %
out on the shortest steps there -- it now predicts by an Euler step and keeps
its history as the steps themselves. FBDF moved a component at rest by
rounding, its Lagrange weights reaching thousands once the step had grown, and
an event on such a component fired at every upward pass; the sums are now
differences from the newest point, which are zero for a constant. The state
handed back at an event was read at the middle of the root's bracket, a hair
short of the crossing now and then, and a run restarted there could meet the
same crossing again a few ulps in, past the guard above -- it is now the
bracket's far end, where the function has crossed, as `events.js` reports it.
And RadauIIA5 carried its starting guess below zero from a component clamped
there, where rates that read max(0, y) are flat; it now keeps the guess at or
above zero where non-negativity was asked for.

Three more on 2026-10-11, found by a trigger on a lake's volume, a table
falling to zero and staying there. The root search stopped at the first probe
that read exactly zero, so a function that reaches zero and stays was located
wherever that probe landed, up to a step late; it now goes on to the first
point where the function has reached zero. A function that rested on zero and
then moved off was never seen to cross, where `events.js`, the one-step methods
and the Julia port all count it; it now crosses where it moves, except in the
first step of a segment, where the zero is the event that stopped the last one.
And a crossing at an output time the step ended on -- a corner the runner broke
the solve at -- left two rows at that time, the one read off the step and the
event's own; the event's takes the other's place, so every time is saved once.
All fifteen solvers now put such a crossing at the same time, to rounding.

One trap in the adapter: the package merges what it is
handed over its own defaults, so passing a key with the value `undefined`
*replaces* the default rather than leaving it. `dtmax: undefined` made every
step size a NaN and the run never left `t0` -- with all six methods reporting
"more than 10,000,000 steps at t = 0", which reads like the solvers being
broken rather than the adapter. The adapter now sets only the keys it was given.

Measured against `ndf` on the bundled models (steps, and the worst relative
error against the same solver at rtol 1e-11):

```
biosphere.json     ndf 442 / 6.2e-5    rodas5p 151 / 1.6e-7    radau5 211 / 1.0e-6
                   fbdf   637 / 1.3e-5    qndf    775 / 1.2e-6    kencarp4 180 / 6.6e-5
```

Rodas5P is both the most accurate and the cheapest of them there, which is not
a general claim -- it is one model -- but it is why the catalogue points at it
first among the six.

### The default algorithm, and the methods it brought (2026-10-03)

The user asked for OrdinaryDiffEqDefault -- DifferentialEquations.jl's
`DefaultODEAlgorithm`, what `solve(prob)` runs -- and the methods it needs that
were not here: Tsit5 and Vern7 (explicit), Rosenbrock23, and FBDF with GMRES
as its linear solver. All four, the composite algorithm (OrdinaryDiffEqCore's
`CompositeAlgorithm`, `AutoSwitch` and their caches and controllers) and
OrdinaryDiffEq's starting step are in the package now; its README has the
design, the deviations and how it was checked, which in short is: against
Julia itself (OrdinaryDiffEq 7.8.1, installed for the purpose), with exact
Jacobians on both sides, fifteen of twenty-two runs take the same steps -- the
same accepted and rejected counts and the same method for every step, van der
Pol's seven switches and HIRES's fifteen-segment pattern included -- and the
other seven, every one with FBDF on its stiff side, are explained. The cause is
mostly a fault in Julia, recorded in the package README: inside the composite,
OrdinaryDiffEq's BDF controller reads an error estimate from its own cache
that is only ever written to the composite's, so its FBDF steps are never
rejected (one accepted 62 tolerance units out). The port rejects them, and
two of its choices follow from that: FBDF's first step after a switch is
predicted by an Euler step (OrdinaryDiffEq's no-change prediction, rejected
again and again, took diffusion on 600 points at reltol 1e-6 to 26 516 steps
and 3147 switches, against Julia's 87 and one), and no stiffness verdict is
counted on a rejected FBDF attempt. Where FBDF's step is set by accuracy the
switch can still go back and forth -- 231 times on diffusion on 200 points at
1e-6, five times plain FBDF's time, where Julia makes 31.

Five ids in the catalogue: `auto` (the default algorithm -- `auto_julia` since
later the same day, when `auto` became the faster switch of the next section),
`fbdf_krylov`, `rosenbrock23`, `tsit5`, `vern7`. The adapter needs three things
beyond the other ported methods:

- **the account.** The composite reports the steps each of its methods took
  and its switches (`stepsBy`, `switches`); the adapter passes them on,
  `addMethodSteps` in `src/ode/solvers.js` sums them over the solves of a run
  (events, switch times, parts -- the runner and `split.js`), and the run log and
  the status line print them (`describeMethodSteps`).
- **the carry.** A run here is restarted at every event and switch time, and a
  fresh composite starts on its explicit method -- where DifferentialEquations.jl
  carries its choice across a callback. The runner hands every solver of a run
  one `carry` object; `auto_julia` writes there whether it ended on a stiff
  method and starts the next solve on it (`stiffalgfirst`).
- **the budget rows.** `tsit5` and `vern7` form no matrix, so the mass-balance
  audit's rows may stay at the diagonal for them (`DIAGONAL_BUDGET_IDS`);
  `auto_julia` is not among them, since its stiff methods read J whole.

Measured on the bundled models and three large local ones, it is the cheapest
choice on small models that are not very stiff (four-compartment: 140 steps
against ndf's 310, all Tsit5), and the most accurate at a relative tolerance
below 1e-6 (decay-chain at 1e-8: Vern7 then Rodas5P, 447 steps, 0.3 tolerance
units from a reference against ndf's 2052 steps and 197 units). Two of
DifferentialEquations.jl's rules cost here, and are kept because they are its
rules: at exactly 1e-6, this tool's usual tolerance, a small stiff model gets
the second-order Rosenbrock23 (biosphere: 740 tolerance units against ndf's 53);
and above 500 states the stiff method is the matrix-free FBDF, since Julia's
default cannot assume a Jacobian -- many times ndf's time on every large model
measured (farfield.json, 1581 states: 31 s against 0.8 s, in fbdf's steps,
about twenty model evaluations per linear solve). And its explicit stiffness
estimate, `max |Δk/Δg|` over the last two stages, overshoots on a compartment
model: where amounts move into empty compartments f changes while the state is
still exactly zero, so the estimate is infinite, and the finite ratios near the
front reach 6e7 on a chain whose fastest rate is 1e4. Such a model is judged
stiff within eleven steps and may then go back and forth (waste-packages: 123
switches) -- as DifferentialEquations.jl does on the same kind of model.

### `auto` hands its stiff part to ndf (2026-10-03, later)

Shown those costs, the user asked for `auto` to be as fast as possible. Three
ways to make it so were measured, on the bundled models and the hundred-odd on
the development machine, a few states to fifty thousand:

- **the factorising FBDF above 500 states**, the obvious repair, was worse
  still: on farfield.json 78 s and 17 699 switches between Vern7 and FBDF.
  Once FBDF forms J, ‖J‖∞ times a step that accuracy sets says "not stiff",
  and Vern7 finds it stiff again eleven steps later; the GMRES FBDF never
  forms J, which is all that kept it to 27 switches there.
- **DifferentialEquations.jl's choices below 500 states** are slower than ndf
  wherever a run turns stiff: its Rosenbrock and FBDF switch back and forth
  (waste-packages.json: 123 switches), and Rosenbrock23 is second order.
- **ndf for the rest of the run**, from where the explicit method turns
  stiff, was the fastest at every size: about ndf's own time on a stiff model,
  from twenty states to fifty thousand, and less on one that stays explicit.
  The runs it made slower were of two kinds: a model that never turns stiff
  and asks for a row at a thousand times, whose rows cost more off the
  explicit interpolant than ndf's whole run, and one whose explicit start lands
  on dozens of table corners (below). What it gives up is the switch back,
  which on a compartment model -- linear, so stiff once it is stiff -- was
  never worth anything.

So `auto` is DefaultODEAlgorithm with every stiff method handed off (the
package's `handOff` option: where the run would turn to one it stops, retcode
`HandedOff`, with `sol.handOff` the state there) and `variableOrder` from that
point over the remaining requested times (`ndfPart` in
`src/ode/julia-solvers.js`). One account comes back: the rows at the requested
times once each, nsteps as attempts, `stepsBy` with `NDF` (or `BDF`) beside the
explicit method, one switch. `carry.ndf` sends the rest of the run's solves
straight to ndf, and `auto` joins `DIAGONAL_BUDGET_IDS`, since its only matrix
is ndf's. DifferentialEquations.jl's own is `auto_julia`.

**What the explicit start needed.** Its error test is on the end of each step;
the rows between are read off an interpolant nothing tests. At a loose
tolerance, a local landscape model's rate turned at a year a table did not
mark (an onset written as an expression) and at one a table did, and Tsit5
crossed both in single long steps: right at both ends, a factor of two out at
the requested times between -- Julia's Tsit5 and Vern7 alone did the same,
ndf did not. Two changes mend it, neither of them DifferentialEquations.jl's:

- the explicit methods run at a tenth of the model's tolerances
  (`EXPLICIT_TOLERANCE`), which also moves the choice of Vern7 to a relative
  tolerance below 1e-5. On lookup-driver.json the worst error at the requested
  times goes from 56 tolerance units to 0.001, on four-compartment.json from
  1.9 to 0.02, in about as many steps;
- their steps land on the corners of the tables read at the clock (the
  builder's `tableCorners`: a linear table's points, a nearest-point table's
  midpoints, a cyclic one's every period, merged where they differ by
  rounding), handed to the package as `tstops`. Landing on every requested
  time instead also mends it, and costs a run with a thousand rows a thousand
  steps -- many times ndf's time where the model never turns stiff.

A run whose tables turn more than a hundred times (`MAX_CORNERS`) is ndf's from
the start: some models carry a corner for every year of a series, and landing
on each made them several times slower than ndf. Against references at
rtol 1e-10, worst error in tolerance units, `auto` against `ndf`: biosphere 53
and 53, decay-chain 14 and 193, landscape 86 and 107, recorders 0.46 and 147,
waste-packages 66 and 72, farfield 178 and 178. Tests: "the tables read at the
clock say where they turn", "the switching solver lands its explicit steps on
the corners", "a run the switching solver hands to ndf has a row at every time
asked, once", and the package's test-switching group 8.

## Importing blocks from another model

Several of the features below have no counterpart in the `.eco` format, so a
model that uses one cannot be written back out as one. That is the only thing
they have in common.

The mechanics of carrying blocks between two models are `copySelection` and
`pasteBlocks`: the clipboard is not cleared by loading a
model, so a block can be copied in one and pasted in the next. What that route
cannot do is the part that makes cross-model work hard, which is the
*dimensions*. A copy carries no index lists of its own, so pasting a per-nuclide
block into a model with no nuclide list drops the dimension and every value
under it, and pasting one whose list has nuclides the receiving model has never
heard of drops those values. Both are right for a clipboard, which has to do
something sensible in one step and cannot ask.

So `src/domain/import.js` is the asking half: `surveyImport` works out
everything that would have to be decided -- which lists are missing, which
indices are, what leaving them out costs, which names collide -- without
touching either model, and `applyImport` carries the answers out and then hands
the ordinary paste the job it is already good at. The dialog is one row per thing
that has to be matched, with the target choosable on each.

Several things are worth recording about how it works.

*Every name is exchanged at once.* A dimension that is going to become one of the
receiving model's gets its name there in a copy of what was chosen (`asCalledHere`
in `src/domain/import.js`): in every block's `index_lists`, every entry's key, and
every list defined from it. The names are exchanged together, as one substitution
and not one rename after the other, since a file's `A` may be this model's `B` while
its `B` is this model's `A`. The receiving model is put back as it was where anything
is refused on the way, so an import is made whole or not at all.

*The defaults are conservative about the receiving model, not about the blocks
arriving.* A dimension the receiving model does not have is added; one it does
have is used as it stands. Widening an existing list is not a change to the
blocks arriving -- it is a change to every block already indexed by it and to
the size of the state vector -- so it is offered, counted (*11 values will be
dropped*) and never taken silently. None of that holds of a list that no block
of the receiving model is over, nor over another that holds the same indices
(`idle` in the survey), as in a new model: such a one is given the whole of the
one that comes, since the values that come are all there is to hang on it.

*What a list needs is asked of three.* The values that come are keyed by its
indices, the equations that come name some of them in brackets (`writtenIn`:
without `Lake`, one that reads `K[Lake]` reads nothing), and the lists defined
from it stand for some of them. The last is why what one choice costs hangs on
the others, and why `costOf` is given them all. A sub-set may hold no index that
the list it is a sub-set of has not, or the model does not load; so one that is
added beside a list of the receiving model's comes with those of its indices
that are there (`indicesHere`), what that loses is counted on its own row, and
the row of the list it is defined from offers to be given the rest. The window
and `applyImport` ask the same functions, or the one would say what the other
does not do.

*The materials and the scenarios are known by what they are.* A model has one
list of each, whatever it is called, so the file's is offered this model's when
the names differ, and one that is added has the role only where nothing here has
it. *A connection by itself is no copy*: where what the blocks need is brought
along, the two it joins are among that. *Units are said and never converted*
(`unitsApart`): a rate per year is another rate in a model that counts in days,
and which of the two is meant is not in the file. And the stamps of the file's
approvals are renewed as they are when it is opened, before anything is compared
or copied, so that an approval and the lock that goes by it come along where
they hold.

*The dialog answers the question by doing it.* Whether the result would build
is asked once the clicking stops, by carrying the import out on a copy of the
receiving model and running `buildSystem` on that -- not by a rule written to
predict the answer, which would be a second implementation of the builder's
dimension algebra and would be the wrong one. It costs about 85 ms for 94
blocks out of `one small vault model` into the biosphere example; past a second it
stops asking. This is what makes the hard case honest, and the hard case is the
real one: an assessment model's index lists are partly made of its own blocks --
`AdvectiveTransfers` is a sub-set of the transfer dimension, `Parts` a mapping
onto the compartment one -- and those cannot mean the same thing in a model
with different blocks. Such a list arrives holding only the blocks that arrived
with it, under the names they arrived under; one left holding nothing is not
added at all; and the coverage that cannot be repaired automatically is named
on the row before the import rather than found in a build error after it.

*Two rules the paste has to keep* are about the derived block dimensions, and
both are silent when broken. An index of `Compartments` **is** a compartment's
qualified name, and a name is exactly what a paste changes -- so a
per-compartment value has to be re-keyed, or it means a different compartment in
the receiving model. And the check that drops values keyed by unknown indices
has to run against the model as it will be *after* the paste, or a value keyed
by a compartment arriving in the same paste is dropped for naming something the
model does not have yet. Both live in the paste, so the in-model clone gets
them too.

*And one about names.* What a bare name in an equation means is settled by the
names there are, in the sub-system it is written in and at the top level, and a
copy may arrive where the names are others: a second model with a sub-system
called the same, or its own model after an edit. So `copySelection` writes down
the blocks that the copy reads and has not with it (`reads`), and `pasteBlocks`
reads the copy's text by those and its own and spells it by the names there are
where it lands. What cannot be spelled there is left as it is written, and told
(`shadowed`) by the text that is left: a block of the top level hidden there by
one of its name, and one that did not come and whose name is somebody else's
here. A copy that carries no `reads`, from another version of the tool, is read
by the names of the model it is put into.

## A clipboard two tabs share

`state.clipboard` in `app.js` is the clipboard: what `copySelection` took,
waiting for `pasteBlocks`. It lives in one page, which carries blocks from one
model to the next *in that tab* -- load another model and paste -- and is no
help when the two models are open side by side, which is how anybody compares
them.

So `src/ui/clipboard.js` writes the same payload to `localStorage` as well. Two
tabs of this application are two pages of one origin, and that is the one thing
they both see.

- **The in-page copy is still the real one.** This is a second place the same
  object is written, not a replacement, so a paste in the tab that copied works
  with storage switched off. Everything about the sharing degrades to nothing.
- **Whichever copy is newer wins**, which is what a clipboard means. Each record
  carries when it was taken; `clipboardNow` compares that against this tab's
  own, and a tie goes to this tab -- that copy is certainly intact, where the
  shared one is a round-trip through JSON and could have been written by a
  different version of this application.
- **`clipboardInfo` reads the same thing**, so a copy taken next door enables
  Paste and the item's tooltip names the model it came from. A paste that
  silently produced another window's blocks would be the wrong kind of surprise.
- **The `storage` event fires in every tab but the one that wrote**, which is
  exactly "somebody else copied" and needs no filtering. It is what turns a
  greyed-out Paste live without a reload.
- **It can decline.** The quota is a few megabytes over the whole origin and the
  copy a page makes of its draft as it goes shares it, so `MOST` is 1 MB and a copy past it is kept in
  the tab that took it and not shared -- said in the message, because a copy
  that is silently not shared shows up later as a paste that produced the wrong
  blocks. A refusal also clears what was shared before, so a stale copy is never
  offered as though it were this one.
- **Anything unreadable is nothing.** A half-written value, a record from an
  older version, a key another script wrote: `get` checks the shape it needs and
  returns null otherwise, because a clipboard that throws on paste is worse than
  an empty one.

## What a rename reaches

A block's name is written in four kinds of place, and each is followed where it
is held: an equation by `retargetReferences` and `retargetAll` in
`src/domain/edit.js`, a value's index by `retargetBlockIndexes`, an app's parts
and a scene's shapes by `src/domain/apps.js` (*Renames follow*, under *Apps on a
model*), and the lists of names by `src/domain/mentions.js`: the endpoints, the
switch times, what a sample varies and what it draws together, the inputs of the last sweep, the categories,
what a derived output, a limit and measured data are of, and the saved views of
the chart.

**A reference is read by the names there were and written by the names there
will be.** Which block a bare name means hangs on what other blocks there are:
the one of the equation's own sub-system, or else the top level's. So an edit
that gives blocks new names, or new places, can change the meaning of equations
that name none of them, and the model goes on building with another number in it.
`namesThrough` holds the names on either side of the edit; a reference is found
by the one and spelled by the other, from where its block will stand
(`writtenFrom`). A block of the top level that is hidden by a nearer one of its
name cannot be spelled at all, there being no absolute path to the top level,
and then the whole edit is refused before anything is written, with the name of
the reader (`refuseMisread`). Several blocks move as one edit for the same
reason (`moveBlocks`): every name is settled first and every reference written
once, so that one that reads another of the set finds it, whichever was named
first. A name that somebody types is held to the same rule (`readPast`), and one
the tool chooses is numbered past it (`uniqueName`, `pasteNames`). A block picked
from a list is picked by its full name and written by `referenceTo`, which
refuses one that cannot be read from there; the lists leave such blocks out
(`readFrom`).

What an event acts on and the two ends of a connection are written as full names
and are no references: `retargetActions` puts those in place, and an event's own
`from`, which is an equation, must not be taken for one of them.

**The last were not followed until 2026-12-23, and a name lost from one of
them says nothing.** An equation with a name nobody has is an error. A switch
time that names nothing is a source that is stepped over -- a lake that came to
50 Bq came to 0 -- and a sampled input that names nothing is held at its value,
so a spread of 145 came out as none at all. So the tests in `test/mentions.js`
end with the numbers of a run and not with the text of a file.

They are written three ways, and a rename keeps each: a block's name
(`Near.Dose`), a series as the chart labels it (`Near.Dose [I-129, Clay]`) and a
sampled input as the plan spells it (`Near.Kd[I-129][Clay]`). An index's name
may hold a comma or a bracket, so what stands between the brackets is read
against the block's own lists, the longest name first, and is never cut at the
commas. A derived output's own name is nobody's block, though it may begin with
one (`Dose peak`), and is left alone -- unless it is the name it was given
(`autoNamed` in `derived.js`: what `peakName` makes of what it is, with or without
a number), when it takes the new one and what names *it* follows (`callDerived`).
A limit without a name has nothing to follow: `referenceName` makes one of what it
is of each time it is asked.

**An index has every list that shares it.** `sharingIndices` gives a list, what
it is a sub-set of, and that one's other sub-sets, and `renameIndex` and
`removeIndex` go through them all: an index renamed in one of them only is a
model that will not load, since a sub-set may hold nothing its list does not.

**A page keeps names beside the model, too.** The lines on the chart are picked
by the labels of the last run, and the next run has the new ones; an answer of
*Ask the model…* is pinned to the tree as a list of blocks; an optimisation that
has been set up names its targets and its variables; and a warning of the last
run names its block. `followBeside` hands a rename all of them as if they were
written in the model, each in a map from what it was called to what it is called
now. That of the chart's lines is read by `renderResults` when the next run
lands, and a label is dropped from it once a run has the new name, or no longer
has the old one, so that a run that was on its way when the block was renamed, or
a rename taken back, finds the line all the same. What is kept of a model this
way goes with it: the next one has not those blocks, or has others of the same
names.

The Python and Julia packages make the same walks
(`python/kompartment/mentions.py`, `julia/src/model/edit_base.jl`), held to
this one's JSON by `test_app_parity.py` and by the cases it writes for Julia.

## Undo and redo

`src/ui/undo.js` is written as *snapshots*
rather than as the usual stack of inverse commands. An edit here is one of
about a hundred functions in `edit.js` writing straight into the model, and an
inverse for each would be a hundred chances to write one that is subtly wrong,
plus a hundred and first whenever an edit is added. A snapshot cannot miss
anything, because nothing has to be enumerated: the model is a plain JSON
object -- the JSON tab shows it and Save writes it -- so a snapshot is
`JSON.stringify` and restoring one is `JSON.parse`. Every edit in the
application already funnels through `modelChanged`, so that is the only place
that had to learn about it.

What makes that affordable on the real files is that the stack holds
*differences*: the characters between the longest common prefix and the longest
common suffix of two consecutive snapshots, stored backwards -- newest state in
full, each older step as the patch that reaches it from the step after it. On
one landscape model, 8 MB of JSON, a block move changes 18 characters and
thirty of them cost 31 characters between them. The scan compares 64 KB at a
time with `===`, which is one memcmp inside the engine, before falling back to
a character loop inside the single chunk that differs: 1 ms on those 8 MB,
against 28 for the character loop alone. Taking a step costs the stringify --
19 ms on that model, 0.05 ms on an ordinary one -- next to the 265 ms it
already spends rebuilding its `Project` and re-scanning its equations after
every edit.

The one thing that is not automatic is the *name* of a step. A full diff would
say exactly what changed but would cost a parse of the older snapshot on every
edit -- 21 ms on that model, to write a label nobody may read. So a cheap
summary is taken alongside each snapshot by walking the blocks rather than the
text (404 of them on the biggest file in the corpus), and the label comes from
comparing two summaries: a block that appeared is an *Add*, one that vanished a
*Delete*, one whose name changed a *Rename*, one whose sub-system changed a
*Move*. Where nothing structural changed, the step is named after whatever the
editor was pointed at -- *Edit Buffer*.

What is on show is made of the model too, so a step has to look at more than the
blocks. The chart's scales, prefixes, named axes and views, the limits and the
measurements on it are compared before and after it and drawn anew where they
differ; and what a sample is summed up by -- its percentiles, its mean, the
categories -- is asked of the worker again (`summedBy`, `sumUpAgain`), as the
windows that set those ask it. The locks are those of the model stepped to: held
against the ones before the step, the next edit of anything would put a value
back that had just been taken back.

After a step what it brought back is selected (`broughtBack`): what is in the
model now and was not before it. A sub-system stands for all that is in it, and a
compartment for the transfers that went with it. The canvas shown is the one that
is on, unless the edit was made inside a sub-system that came back.

Two fields are not the model's but the file's: `created` and `saved`, which
Save stamps into a copy of the model as it writes it and into the model itself
once it is written (`stampSaved`, `adoptStamps`). A step carries them across
(`keepStamps`), since putting the model back as it was does not put back the
time it was saved; they are never recorded as an edit, the fingerprint does
not read them, and the version report leaves them out.

## What a flux may run between

`src/domain/ends.js` is the one place that says which blocks a transfer or a
source term can join, and everything that joins two blocks asks it: `Project`
as it reads a file, the edits (`addTransfer`, `addSource`, `setConnectionEnd`,
`setRelease`), the squares of the transfer grid (`apartWhy`), a line let go on
the diagram (`_legalEnds`), the diagram's menus (`_endItems`) and the lists in
the panel. The engines in Python, Julia and C++ have it too, in the same words.

Three kinds hold an inventory (`HOLDING`): compartments, far-field pathways and
sets of waste packages. Two rules keep some pairs of them apart (`noFluxWhy`),
and both go by the kinds alone, outside the model being `null`:

- nothing flows into waste packages. What is in them was there at the start, and
  a flux into them has no inventory to land in;
- a release, out of a pathway or out of packages, is not delivered straight into
  a pathway. A compartment between the two is where the mass can be read.

A third is of one block rather than of a pair: a release is one quantity, so it
is drawn out of its block once (`releaseTaken`), and a second line would deliver
the whole of it again.

`endChoices(project, end, other)` answers all three for every block at once,
which is what a menu, a list or the marks under a dragged line need: the kinds
the model has, each with why nothing of it can be there or with its blocks, and
each block with what keeps that one away. It reads the transfers once, however
many blocks there are. A menu writes a kind that can never be there as its
heading and the reason, not as a row for every block of it; a block that cannot
is there, greyed, with where its release goes already.

A pathway or a set of packages has **Release to** in its menu, not **Transfer
to**: it is a choice of one place, as the panel's *Release* is, so a pick when a
line is drawn already moves that line (`_moveEnd`).

test/ends.js holds every way of joining two blocks to the rule, for each pair of
them in either direction.

## The compartment and transfer dimensions

A value per compartment is otherwise written as one parameter per compartment,
or as a column somebody keeps in step by hand. `Compartments` and `Transfers`
are index lists derived from the model itself -- one index per block, named
by its qualified name -- and the block being evaluated supplies the index, so a
per-transfer rate coefficient written in a transfer's own rate needs no index
at all. `[_source_]` and `[_target_]` reach a transfer's two ends, which is the
one case the block itself cannot settle. See `deriveBlockLists` in
`src/domain/indexlists.js` and `implicitIndices` in `src/sim/builder.js`.

## Shapes on the canvas

A list of annotation shapes -- a group box, an arrow, a tree, a well -- kept in
`project.shapes`, drawn behind the blocks, and read by nothing in the engine.
`src/ui/figures.js` is the dictionary.

## A recommended unit

Where a block has no unit and its equation settles one, the editor offers it as
a button. Units are labels here and nothing converts one into another, so the
best the editor can do is say what the equation works out to and let the
modeller decide. The check behind it is the same `equationUnit` the warnings
use, which is why taking the offer always silences them.

## What an equation comes to at the start

Under every equation box in the settings dialog, and on a row of its own in the
Information view, the value that equation takes at `start_time`. Showing the
equation *text* and nothing else is the easy thing to do, and it leaves the
reader to work out in their head what `inv0 * exp(-lambda * t_delay)` actually
is at the moment the run begins.

The number itself is free: `initialState`, `primeRecorders`, one
`evaluateAlgebraic` at `start_time`, which is the first thing a run does anyway.
Three decisions carry it:

- **It is read back through `Results`.** `describeEntry` was lifted out of
  `Results.outputs` so that the dialog and the table label and unit a value the
  same way. What the line says for a block is the first row of the Table tab for
  that block, down to the unit -- checked over every bundled example and over
  the 44 imported projects that run, 116,070 series in all, none of which
  differs.
- **The build is the expensive half, so it is measured rather than guessed.**
  One evaluation is a tenth of a millisecond; building the model to do it is 21
  ms on the median imported project in Node, and in Chrome 2.4 s on a landscape
  model of 4,278 blocks. Size is no guide -- ERICA's 30 blocks over a thousand
  nuclides each take 330 ms, more than the 1,141-block mire model's 100 -- so
  the first attempt is timed and a model that costs more than 400 ms stops being
  asked, which is what `importblocks.js` does with its own build check
  (`CHECK_BUDGET`). Nothing is worked out at all until something asks: a model
  nobody inspects costs nothing, and the module that does the work is not even
  loaded until something does.
- **The line fills itself in rather than being re-rendered.** The settings
  dialog is rebuilt on every committed edit; a rebuild 400 ms *after* one, when
  the answer arrives, would take the focus out of the box being typed into. So
  each line is marked with the block and field it is for -- and, for a cell in
  the per-index grid, the index too -- and the values are written into the
  marked nodes in place. The Information view is the one exception: what rows
  there are to write into depends on the answer, so that card alone is built
  again, which is safe because nothing in it can be typed into.

Nothing is refused for being strange. Half the corpus divides by something that
starts at zero somewhere, and a line reading `not a number at all 3 indices`, or
`0 Bq to 5 Bq over 61 indices — 1 infinite`, is the feature working rather than
failing. Only a model that will not build has no answer, and that is already the
problem strip's business.

## A value that is not a number

A run that met a NaN or an infinity said when and nothing else, in words that
depended on the solver: *the state or its derivative became non-finite at t=0*,
*the iteration matrix is singular*, *component 1*. On an assessment of eleven
thousand states, the block, the index and the reason are the whole of the
answer, and everything needed to give them is at hand when the run fails.
`src/sim/nonfinite.js` gives them, and the Python and Julia engines say the same
sentences (`engine/nonfinite.py`, `src/engine/nonfinite.jl`); the three suites
hold the same strings.

- **Where it is looked for.** At the state the solver last held: the NDF hands
  its own back with its error (`lastY`, kept through `variableOrder`'s
  rewording), and for every other solver the runner keeps the last accepted step
  -- one copy of the state per step, spared the NDF. Then at the instant the
  solver failed with that state, which catches what the clock alone changes, a
  table reaching zero. A failure with neither, at the instant a stretch of the
  run began -- the start, a corner, the solve after a trigger (`began` in the
  runner) -- is looked at there: that is where a model dividing nothing by
  nothing fails, on every solver. The Python engine's compiled loop keeps no
  state of its own, so there only that last case is explained.
- **Followed by value, not by name.** From the slots the derivative's assembly
  reads -- transfers, inflows, dy/dt terms -- that are not numbers, each element
  is followed down its equation: the operand that is not a number, the branch a
  conditional took, into the slot a reference reads if that is where it came
  from, until an operation that made one out of numbers -- `0/0`, `log(-x)`, an
  overflow -- or a state or parameter that is one. A block that is not a number
  at one index is followed only where it is read at that one. The first root in
  the algebra's own order is the one the message names; the others are counted.
- **Worked out by the code the derivative runs.** `equationAt(k, off)` in the
  builder resolves an element's equation with the same locator the emitter uses,
  at the element's tuple, and compiles a part on demand with the same `emit`:
  what it says went wrong is what did. The engines evaluate their own resolved
  trees with their own arithmetic.
- **A step past.** A compartment a hair below zero under a square root is fine
  at the last state held and not a number in the step the solver could not
  take. When a failure is about a value that is not a number and the state held
  shows none, explicit steps from it are tried, four times longer each time from
  the shortest the clock tells apart, and the first that shows one is the place;
  the message says so. Only then: a tolerance failure is not taken for one.
- **The block becomes the error's.** `blockName` (`block_name` in the engines'
  service lines) is what the problem strip links to and the diagram marks, and
  hints about stiffness or the floor are dropped -- no solver setting is the
  answer to `0/0`.
- **Said before a run as well.** `startWarnings` follows every value that is not
  a number at the start the same way, from the values the editor works out
  anyway (`valuesAtStart`'s `warnings`, beside the far-field layers' warning).
  Those the run reads stop it at its first step and are a warning each, marked
  on the block -- unless the derivative there is a number in spite of them, as
  with a rate that is not used yet: then the warning says that the run starts.
  The time of a jump stops it whatever the derivative is, since the runner asks
  for it before the first step (`jumpsOf`). A setting that a block takes without
  an end, a Peclet number or a time that never comes (`ENDLESS`), is not followed
  where it is infinite, before a run or after one has failed, and what makes it
  so is not said to be a result's. Those only results read are harmless and
  common -- 54 of 220 imported projects that build have them, up to 30 each,
  concentrations of objects not there yet -- so the strip gathers them into one
  row, unmarked, and each block's settings carry its own sentence. A start
  warning a failed run has explained is not said twice.

Two things found with it. The one-step methods worked out their first step from
y' at the start, and a NaN there made a NaN step that `Math.max` kept: dp45 went
round its retry loop for ever on a model dividing zero by zero (the Python port
escaped only because its `max` drops a NaN). And the seeds of the blocks that
remember were worked out in one pass -- see *Blocks that remember*.

## The variable-order solver

`src/ode/solvers/ndf.js` implements the numerical differentiation formulas of orders
1–5 -- the standard variable-order choice for a stiff problem, and the default
here -- with the backward differentiation formulas as the special case of
every κ set to zero. `src/ode/variable-order.js` is adaptation around it: the
derivative convention, the progress report, the abort, and the translation of
the integrator's named failures into advice a modeller can act on. The
integrator and its linear algebra are the same code facsimile.html and
rtm.html run; see *One solver core for three pages*.

The method is written from its published descriptions -- Shampine and
Reichelt's paper for the κ values and the error estimate, Hairer and Wanner's
chapter V for the backward-difference formulation and the order and step-size
strategy -- and the file is arranged as four parts a reader can take one at a
time:

- **The difference table**: the columns ∇ʲy, the predictor read off them, the
  corrector's history term Σ γⱼ∇ʲy, and one linear map that re-expresses the
  table on another grid. That map serves three purposes -- a change of step
  size, an event inside the step (the table has to end at the event), and,
  read at a single point, the interpolant that output and event location use.
  It is derived from the Newton backward-difference basis and written so that
  the entries that are analytically zero are exactly zero.
- **The weighting**: every size is measured per state against
  max(|y|, |y_new|, abstol/rtol) and compared with rtol, or over the whole
  vector under norm control. With a floating absolute tolerance there are two
  weightings: the error test follows the floor as it moves, the Newton test
  keeps the floor the run began with.
- **The Jacobian**: the four shapes it may be handed over in -- a constant
  matrix, a function, dense rows filled in place, or the pattern's values in
  CSC with an optional column colouring -- and a differencer for when it is
  not handed over, or declines a point. Differencing through the pattern costs
  one evaluation of the model per colour and stores the pattern's entries
  rather than the square; without a pattern it is one evaluation per column.
- **The iteration matrix** I − (h/l_k)·J, held and factorised densely through
  `linalg.js` or in CSC through `sparse.js` and `refactor.js`, whichever one
  real factorisation of each ordering says is cheapest. *Iteration matrix*
  under Advanced settings overrides the choice: `refactor` is the sparse LU
  that keeps its pivots, `sparse` the Gilbert-Peierls LU that chooses them
  every time, `dense` the dense LU. Past a quarter of a gigabyte the dense
  form is not offered at all and the solver says why.

**The corrector** is a simplified Newton iteration on the correction to the
predictor, at most four iterations, with the contraction rate measured between
corrections and remembered across steps at the same matrix, so that a step is
usually taken on one iteration. On a linear model -- the analytic Jacobian
constant, or moving with the clock alone (`stateFree`, from `isConstant` in
`src/sim/jacobian.js`) -- the rate measured when a correction comes down to
round-off is kept, and where the matrix is constant it is floored at 1e-6
rather than ode15s's 0.02 and kept across a new matrix too, so such a model
takes one iteration a step where ode15s takes two. Not while the zero floor
holds a state, in the matrix or at an iterate: the system is then linear only
in pieces, a rate under 0.02 is not believed, and none is recorded. The
Python and Julia packages and the C++ engine take the same rule. A correction that has stopped shrinking ends
the attempt: the matrix is re-formed if the Jacobian is from an earlier point,
else the step is cut to a quarter. `stagnation_tol` lets a correction that has
stopped shrinking be taken on its size alone, at a Jacobian for the current
point, for the models whose right-hand side cancels so heavily that the
residual cannot be evaluated any finer.

**Step and order** are chosen only after k+1 steps at constant step and order,
from the error estimates at orders k−1, k and k+1, with a safety factor that
leans towards staying at the current order and a growth of at most ten in one
change. A rejected step is cut from its own estimate and may drop an order; a
second rejection halves.

**The constraint** -- *cannot go negative* -- is integrated as the projected
system. Where a constrained state is on zero and its equations push it below,
its derivative is held at zero and its row of the iteration matrix becomes a
row of the identity, so the state stays exactly on the bound while the rest of
the model integrates against it. Which rows are held is read once per step,
from the derivative at the point the step starts from; a matrix that followed
every flicker of a state hovering on zero was re-formed for ever and never
took a step. Inside a step the mask changes only when a held state is found to
have been released -- the equations at the point the iteration settled on no
longer push it below -- and then the step is taken again with the row
restored. A state within its absolute tolerance of zero that the step pushes
past it, or that the Newton iteration keeps flipping across the kink with, is
put onto the bound and held there: the move is smaller than the error test
could tell, and no shorter step mends either symptom. The dip `y' = 2t − 4`
from `y(0) = 1` comes out as zero until `t = 2` and `(t − 2)²` after it, to
the tolerance. The file counts every projection and, per state, the steps it
was held through where the derivative held back would have moved it by more
than its tolerance -- which is what the footer's *held at zero* is made of.

**A Jacobian that declines a point** -- an entry that is not finite there --
is differenced for that one evaluation and asked again next time.

**A run that cannot advance says so.** The published method leans on a step
floor and a person at a prompt; here there is a step budget, and a stall guard
that needs two signals before it gives up -- no ground covered over two
thousand accepted steps *and* a step size that has stopped growing -- because
a violent initial transient legitimately crawls and then recovers. A step that
cannot be cut any further is taken as it is and counted (`nbelowtol`, in the
run log); twenty in a row is a run that will never meet its tolerances, and is
refused.

Why it is the default: the corpus survey found the variable-order NDF is the
solver real `.eco` files ask for more than any other, so imports run the
method they were built around. It is also dramatically cheaper -- on
`landscape.json`, about a quarter of `ros23`'s steps for answers agreeing to
seven significant figures. It is the default for new models and for anything
imported without a recognised solver (`DEFAULT_SOLVER` in
`src/ode/solvers.js`).

## Checking the Jacobian

`src/sim/jaccheck.js` compares the generated `df/dy` against finite differences
of the generated `dydt`, and `src/ui/jacobianview.js` draws the pattern beside
the result. It exists because of the shape of the bug it looks for: a wrong
Jacobian does not raise an error. The solver takes more steps, or converges to
something slightly different, and a run that looks fine is not evidence.

**Three faults, and they are not equally bad.**

1. **A value out.** The pattern is right and an entry disagrees. The solver's
   Newton iteration converges more slowly, or to a different point.
2. **An entry missing from the pattern.** Worse, and it is the failure a
   sparsity pattern makes possible where a dense Jacobian cannot: an entry the
   pattern does not declare is *never evaluated*, so it is silently absent from
   the iteration matrix and no tolerance recovers it.
3. **A colouring that is not a colouring.** Worst. Two columns of one group
   sharing a row means their seeds collide and every value read back through
   the colouring is a sum. It is checked structurally rather than numerically,
   because the values are read column by column here and would look right.

The verdict reports them in that order.

**Resolvability is the whole of the difficulty.** A difference quotient
subtracts two nearly equal numbers. An entry whose effect on row `i` over the
perturbation is below the rounding of `f[i]` cannot be judged by one, and there
are a great many of those: on `biosphere.json` the unresolvable entries
outnumber the judged ones several times over. Counting them separately is what
keeps the report honest — treating them as disagreements would bury the real
ones, and treating them as agreement would be a claim the arithmetic does not
support.

**Several states, because an empty compartment tests nothing.** The model's own
initial state first, then three states with every compartment filled at 1e-3,
1e-6 and 1e-9 of the largest, across the run. A model that starts with one
nuclide in one box would otherwise report a clean bill on a matrix it had
barely touched.

**A disagreement is differenced again before it is reported** (`riddersColumn`).
The group pass differences once, forward, at a step relative to the state — and
at an empty compartment relative to the largest state in the model, which is
where one difference goes wrong on an exact entry: a Langmuir availability
`(A + a)/(A + b)` at `A = 0` turns over at `b`, and a step of 1e4 against
`b = 1e-2` reads the flux's derivative a hundred times too large. Each column
with a disagreement (24 per state, worst first; 6 past 8,000 states) is
differenced again at ten steps shrinking by 1.4 and extrapolated to nought
through a Neville tableau — `h`, `h^2`, ... taken away for a one-sided quotient
at zero, `h^2`, `h^4`, ... for a central one elsewhere — stopping where the
diagonal moves by more than twice the best error (Numerical Recipes' `dfridr`).
Ten steps cover a factor of twenty, so the tableau is started again at 1e-2,
1e-4 and 1e-6 of the check's step, and the estimate with the smallest error is
kept; a start whose estimates all meet the generated entries ends the search.
An entry within 0.1% of its estimate is dropped from the disagreements and
counted in `refined`; one that is not keeps its place with the estimate as
`numeric`, the tableau's error as `error` and the single difference as `first`.
Planted errors are still reported: the tableau reaches the derivative, not the
generated entry.

**Two passes, because only one of them can use the colouring.** The values are
swept group by group: a group's columns share no row, so one perturbation of
all of them moves each row by the one entry of that group which owns it, and
one evaluation of the derivative yields every entry of every column in the
group. Entries the pattern does *not* declare cannot be found that way — the
group pass reads each row through the pattern, so a missing entry is
attributed to whichever column does own that row — and finding one means
differencing a single column and scanning every row of the result. That pass
costs an evaluation per column and is therefore sampled. Measured on
model F (55,728 states, 220,998 entries, 60 colour groups): 94.5 s
before, 11.9 s after, still judging 251,720 entries. The whole matrix is never
formed — `evaluate` cost four seconds a state and was read by nothing.

**Drawing and checking are separate messages**, because the picture is the
half somebody opening the view wants immediately and it costs nothing beyond
the build. Both run in the worker, which keeps the built system against the
page's edit counter — building one is eight seconds on that assessment, and a
run of the same model has already paid for it. The page throws both away on
any edit: the matrix is generated from the equations, so a stale *agrees* is
worse than no answer.

**What the picture is for.** One cell per (row, column), the diagonal in the
accent colour, drawn on a canvas because a 1,266-state model is 1.6 million
cells and that many elements never finish laying out. Above one cell per pixel
each pixel is drawn if anything in its block is non-zero, which over-states the
density — the safe direction for a picture of where the structure is. The shape
is worth the screen space: a decay chain is a band, a landscape model is a
block per object, a transport is a tridiagonal stripe, and a row that is
unexpectedly dense is usually a modelling mistake you can see before you can
describe.

**Not done.** The values are not drawn, only the structure — a magnitude
colouring would show the stiff corner of the matrix at a glance. The check
compares against differences of `dydt` rather than against a second,
independently written Jacobian, so a fault shared between the derivative and
its tangent would pass; that is what the SciPy solvers are for. And the states
it checks at are chosen rather than asked for: checking at the state a run
actually reached at a particular time would be a better question on a model
whose stiffness arrives late.

## What a run keeps

The obvious answer to "what does a run keep" is *everything*: every endpoint,
evaluated, at every output time. This tool used to do exactly that in memory —
`finish()` walked the stored rows, evaluated the whole algebraic
vector at each and kept a copy -- a dense table of every value at every output
time. On model L that is 201,004 algebraic values over
498 times, 800 MB before the states or a single chart, and more than Node
hands a run by default.

Now a run keeps its states and nothing else. `Results.seriesMany` works any set
of series out from `(t, y)` on request, one algebraic evaluation per row with
every requested value read from it -- a tenth of a millisecond a row, so a
chart of twelve lines is one pass, not twelve, and a request that reads only
compartments and parameters evaluates nothing. It is exact because every
algebraic value is a function of the clock and the state except what the
remembering blocks hold, and their histories are kept against the time they were
recorded at: `extreme(t, ...)` asked about a row long after the run answers as
of that row.

The worker follows suit. `done` carries the list of outputs and none of their
series; the page asks for the columns it is drawing (`columns`, batched per
render), the worker answers in one pass, and the page caches what it has been
given. An export of every output asks for every column at once, which is the
one request that costs what the old design always cost.

**Asking together is not a nicety.** One evaluation covers the whole algebraic
vector however many values are read out of it, so the cost of a request is the
number of *passes*, not the number of series. On the landscape model, whose
algebraic vector is 200,000 values over 356 rows, one algebraic series asked
for on its own takes 988 ms and all 49,125 of them asked for together take
1,224 ms. The worker batched from the start; `ensureColumns` did not, for a run
on the main thread -- which is what the SciPy solvers are -- so exporting that
model from one of them was an afternoon's work for the page rather than a
second. It batches now.

**The times it is kept at are worked out in one place**, `outputGrid` in
`src/domain/project.js`, from the settings and the list of series. It asks
nothing of the blocks, so it has an answer for a model that will not run: the
window *Saved time points* shows by it what a model that keeps no list saves, and
`listSavedTimes` makes those times the first of a list, in the same edit as the
first change to them, as `setSpacing` does where the list is chosen in the panel. A
rule of the window's own would promise times that no run
saves, a run's shorthand beginning where it does and not at a round number.

## Saving what a run kept

Ecolego's `.eas` is its `.eco` with the run inside it: `model.xml`, `views.xml`
and `simulation.xml` at the root, and a `simulation/` folder of `.dta` files
holding every endpoint's series: everything, evaluated.

This tool's answer follows from the section above. A run *is* `(t, y)`, so that
is what the file holds -- `src/io/dataset.js`, written into the same ZIP that a
compressed save produces, with the model at the root where it always was and the
run beside it under `results/`. On model G that is 50,490 states over a few hundred
output times, about 80 MB of doubles before deflate, against the 2.8 GB its
HDF5 export runs to. And what opens is a `Results`, not a table of one: the
chart asks for its columns through the same `columns` message, and a series
nobody has looked at yet is worked out the moment somebody does.

**The model at the root is not a convenience; it is the compatibility story.**
`readModelFile` already looked into a ZIP for a `.json`, so a results archive
opened by a build of this tool that predates the format opens the model and
ignores `results/`. Nothing had to be versioned to make that true, and the
`format` field in `meta.json` is there for the other direction -- a file from a
newer build says so and leaves the model openable.

**The writer keeps to the reader's allowance.** `unzip` refuses an archive
whose deflated entries would expand past `MAX_ARCHIVE_INFLATED` (256 MB) in
total, and a run of a large model is more than that, so Save used to write
archives Open refused. `zip` now stores any entry that would take the deflated
total past the same constant -- stored data is outside the reader's budget,
being already in the file -- so what it writes is always what it reads.

**Two things had to be carried that the reuse path refuses.** `integrationFingerprint`
returns null for any model with a remembering block, and its comment records
why: a system built fresh has empty histories, and on `examples/recorders.json`
it reported the peak dose as 6.35 where the run recorded 0.00057. Across an
edit, carrying histories over would mean proving the new memory layout matches
the old one. In one archive there is nothing to prove -- the model that built
the layout is the model in the file -- so the histories travel (`results/mem.f64`,
every `Recorder`'s `(t, v)` pairs end to end, with the four scalars a running
mean needs beside them in the meta) and are put back onto the freshly built
system's `memory` before the `Results` is made. Verified the only way that
means anything: every one of the fourteen outputs of that model, compared
element by element between the run and the file, `Object.is`-equal. The peak
comes back as 5.732e-4, the year it fell below the limit as 214.41, the value a
century ago as 4.672e-11 -- against a dose at the last row of 6.353e-13, which is
what a fresh system would have called the peak.

**The signature is the whole safety argument, so it is written down.**
`layoutSignature(system)` is one string naming every state entry and every
recorder slot by kind, name, base and width, after the counts of states,
algebraic slots and parameters. It is saved into `meta.json` and compared
against the system built from the model *in the same file*; a mismatch drops
the results with the reason and opens the model alone. `stateSignature` -- the
re-evaluate path's check -- starts from this function without the counts of
algebraic slots and parameters (`{ counts: false }`): an edit worked out over the
states may add an expression or a parameter, one slot more of either, and the
states are still the states. Counted, they would refuse an expression added as
*the states moved* and solve the model again, though nothing it adds reaches a
compartment. To that it adds what names, offsets and widths do not say, the
order of the values inside each block (*The order of a list*). The engines'
`re-evaluate` asks the same of a run they hold.

What the signature cannot catch is the one case the page refuses instead: a rate
changed since the run moves no layout, so a saved pair of "model as edited" and
"results of the model before the edit" would pass every check and be a lie.
`saveFile('data')` refuses while `state.dirty`, which is the same test the dot
on Run draws from, so the refusal is in words the reader has already seen.

**And the sample, where there is one** (`results/sample/`, `sampleEntries` and
`readSample`). A probabilistic run's realisations live in the worker that ran
them, as `lastProb.result`, and the page asks for them apart from the run
(`sample-entries`), since the run beside them may have been solved on the page.
What is written is exactly what the worker holds -- the kept series in the
precision they were held in, the draws, which realisations ran, and the outputs,
plan and statistics as JSON -- and a varied parameter is not written as a
series, being its draws with NaN where a realisation failed, which is how
`sampleResult` puts it back. Opening sends it with the run in the same
`open-dataset` message, handed over rather than copied (`readSample` reads into
arrays of its own for that), and the worker holds it through `holdSample`, the
function a finished run is held by: the categories applied, the bands worked out,
and `probabilistic-done` under the run's id with `opened` set. So everything
asked of a sample afterwards is asked of the same structure; the test runs a
sample through the worker, writes it, reads it back and asks the same questions
-- the bands, the matrix an export writes, a distribution, What drove it -- and
gets the same answers bit for bit. A sample is written only of the model at its
own values and only up to `MOST_SAMPLE_BYTES`, a gigabyte: the archive is put
together in one piece, so a sample is held twice while it is saved. The ZIP
writer refuses past 4 GB and past 65,535 entries rather than writing an end
record whose 32-bit and 16-bit fields have wrapped.

**Auto-run now starts off**, which is the other half of the same thought. It is
the switch that makes a keystroke start a solve, and on an imported assessment
that is half a minute of a page gone away every time a digit is typed -- paid
by everyone who opens one, to save a click for the people editing a small
model. With the run savable, the cost of *not* re-solving on every edit is a
click on Run; the cost of doing so was never recoverable.

## Runs beside

The Chart and the Table can set a second run beside the one on screen:
`state.stored` in `src/ui/app.js`, one list with one run shown at a time. Three
kinds come into it -- an assessment's stored runs (see *An assessment's stored
runs*), a run kept from the screen (`keepRun`), and a run saved with its model
and opened from a file (`openRunBeside`) -- and everything that draws them is
shared. `storedBeside` matches the outputs of the run on screen to the run
beside's by label and reads the run beside onto this run's times along a
straight line (`ontoAxis`, NaN outside its span), and the chart and the table
ask it for a column through `column`, as they ask the run on screen.

**A run beside can be probabilistic**, from all three: an assessment's
probabilistic run (summarised by the reader, above), a run kept while a sample
of it stands (`keepRun` takes the bands the page already holds -- `besideSample`
of `state.prob` -- and no realisation), and a file saved with its sample (its
worker restores the sample with `keep: false`, sends the bands and holds
nothing). Each puts the same shape on the view as `prob` -- the bands by series
on the sample's own grid, like `state.prob` -- so one path draws them. Before a
run here the view is what is drawn, and `renderChart` takes its `prob` where
there is no sample of the run here: its lines through its bands, less the
model's own run where it has none (`own: false`, an assessment's). Beside a run
here `besideLine` gives the line -- the median, or the mean where the chart's
lines are means -- and its outermost band as two edges (`edge: true`), which
`TimeChart` strokes thin in the line's pattern rather than filling: a second fill
in the series' colour over this run's own band would be one spread on top of
another with nothing to tell them apart. The Table takes the same line.

**A kept run is written out and opened again, not handed over.** The page's
worker holds the run on screen, and the simplest way to keep it would be to
give that worker to the kept run and start a fresh one for the next. That
throws away the one thing the page's worker has that a fresh one has not: the
states that let an edit which moves none of them be worked out again rather
than solved. So Keep asks the page's worker for the run as Save → Model with
results does (`requestDataset`), reads the parts back as opening that file
would (`readDataset`), and opens them in a worker of its own with the message
that restores a saved run (`open-dataset`), checked against the model as it
was by the same layout signature. A run with no worker behind it -- one solved
on the page -- is kept as it stands, since the next run makes new results
rather than writing over these.

**A run an engine holds is kept on the engine.** Written out, it would come
over whole -- on an assessment seconds of fetching, and a copy of every state in
the page's worker, in the page and in the worker beside. So Keep first asks the
page's worker (`keep-on-engine`), which asks the engine's server to keep the
run beside the page's next ones (`/engine/runs/<id>/keep`, `keepBeside`) and
hands the page the id it is kept under and all the run's archive held but its
states (`engineData`, kept by `restoreOnEngine`). A worker of its own then holds
it as the page's worker holds one (`open-engine-run`): without its states, its
series asked of the engine (`startBesideOnEngine`). serve.py keeps it under an
id of its own, `<page>#kept` in slot `kept` (`keep_beside`), which no later run
of the page replaces; asked of, the id is the engine's for the run (`of`), and
the engine lets go of a run only once no id it is held under is left
(`let_go`), so the run on show replaced by the next, or let go of once it is
brought over (`materialize`), stays for the run kept from it. A run kept lives while its page is heard from:
the page says it is there every ten minutes while it keeps one
(`KEPT_ALIVE_EVERY`, through `sayAlive`), and the sweep takes the later of the
two (`KEPT_RUN_FOR`). A run kept let go of on the page is let go of on the
engine (`forgetBeside`, `forgetEngineRun`), and so is every one with its page
(`let_go_of_client`, `<page>#`); one the engine no longer holds -- restarted --
is said as such when it is next asked for a series, and taken out of the list.
A server or an engine from before this keeps nothing (`notAskedThere`, as for
the readings), and the run is written out as before.

**Handed over, not copied.** What crosses to the new worker is the run's
buffers, in the message's transfer list (`datasetBuffers` in
`src/io/dataset.js`): a browser copies a message whole before it sends it, and
the states of an assessment's run -- 315,085 states at 428 times, 1.08 GB -- are
more than it will copy, refused as out of memory (`DataCloneError`), thrown by
`postMessage` itself. A view into a larger buffer, an archive's entry read in
place, is given a buffer of its own first, so that nothing else crosses with
it. A post that fails all the same is caught: the run is let go of and said
(`failBeside`), rather than left in the list with nothing in it and a scene
set against it saying none is kept. The page's own `open-dataset`, for a model
opened with its run, hands its buffers over the same way, and says a run it
cannot send.

A kept or opened run then behaves as a scenario run beside the selected one
does. `done` gives the list of its outputs and none of their values; a column
is asked of its own worker when it is drawn, since `resultsLive` names the run
and `requestColumn` posts to `r.worker`; and a column on its way is the NaN
placeholder, which the chart must not take for a series that is zero
throughout -- `pendingCols` carries the run beside's placeholders too, read
onto other times or not. Each holds its model and its states in memory -- or,
kept on an engine, the engine holds its states -- so at most six are held
(`MOST_HELD`). They outlive the model they were made of, so a
run of one model can be set beside a run of the next, while an assessment's
stored runs go with the file that brought them (`dropModelsBesideRuns`).

What can be kept is the run on screen while it is current (`keepRefusal`): not
after an edit, when the pairing of this model and those states is the lie
*Saving what a run kept* describes, which the layout signature cannot catch;
not a replayed realisation; and not a run at an app's controls.

## Picking in the tree, and a block drawn as one thing

An imported assessment's run has 331,364 series. As a list of chips that is
not a way to find the two blocks the assessment is about, and a block over 54
nuclides is 54 lines, more than lines told apart by their place can be. Three
choices shape how the series are picked and drawn.

**`state.selected` is the one truth.** It is a flat list of output
indices, in the order they were picked. The tree's boxes, *Find lines…*, a saved
view and the endpoints all write it, and everything that draws or writes what is
picked — the scenarios beside, the run beside, the sample's bands, the exports,
the Table — reads it. Blocks are what the list is *grouped into* when it is drawn,
not a second list that could disagree with it. The cap on it is
`MOST_CHARTED` (2,000), a bound on what a pick costs to fetch rather than on
what can be told apart.

**What is drawn is a plan.** `planChart` (./src/ui/chartplan.js) groups the
picked series by block and decides, without reading a number:

- which list a block's lines run over: the material's, where it has one and more
  than one index of it is picked, otherwise the list with most picked
  (`describeBlock`);
- for each other list, a panel per index (up to `PANEL_EACH_UP_TO`, 6), the sum,
  or one index — the reader's choice where there is one, `state.chartOpts.split`;
- the panels: one per block and cut and unit, or under *Same chart* one per cut,
  whatever the units — one chart is one axis, which names them all, and a block
  is totalled only over lines of one unit;
- a total per block with two or more lines;
- the look of each line: a known index's own colour and pattern (`namedStyle`),
  or the palette at the index's place in its list (`indexOrder`, worked out once
  per run), so a nuclide is the same line on every chart. A series picked on its
  own — a block with no index, or one index of a block — is a *loose* line and
  takes its place on the shared chart, as lines picked one by one always have.

The page then fetches the columns a line needs and adds them (`addedUp` in
`renderChart`). A sum whose part is still on its way from the worker is the
shared pending placeholder itself, which is how every other reader recognises
"waiting". Under a sample a sum adds the drawn line of each part — mean to mean,
median to median — and carries no band, since percentiles do not add.

**A line says what it is with a `style`.** `lineLook` in ./src/ui/chart.js
resolves `{ kind: 'named' | 'palette' | 'total' }` at paint time, and the
legend, the readout, the end labels, the tree's boxes and the chips all paint
their swatches from it (`paintSwatch`), so they cannot disagree. A series with
no style is placed by its position — `MAX_SERIES` (32) bounds those — while
styled ones go up to `MOST_LINES` (400) per panel. A `set` on a series
still overrides the pattern, which is how the mean, a scenario and the run
beside keep their meaning on a nuclide's colour. The named table is copied from
the Data Browser (`NAMED_LINE_STYLES` in resources/js/rb-chart-axes.js) and a
test compares the two where that file is in reach. `forSurface` moves a colour's
OKLab lightness by bisection until it stands off the chart's surface by 1.7:1
on a light ground (the browser's own floor for its pathway colours) or 3:1 on a
dark one; 32 of 123 colours move on the light theme, 26 on the dark. Because the
look depends on the ground, a change of theme draws the chart again rather than
repainting it.

**Panels are charts.** `ChartStack` (./src/ui/chartstack.js) holds a
`TimeChart` per panel and keeps a panel's chart while its key stays, so a re-run
keeps each panel's zoom. A gesture in one panel reaches the others through
`onWindow` → `setXWindow`, which moves their time window and leaves their values
alone; `setXWindow` does not report back, so two panels cannot answer each other
in a loop, and `zoomBy` from the menu zooms every panel with the hand-off
quieted, since each would otherwise move the others' time axis a second time.
The canvases are positioned absolutely inside their panels: drawn at the size a
panel had a moment ago, a canvas in the flow would push out a scrollbar, the
panel would shrink under it, and the scrollbar would stay. A picture of the stack paints every
panel's `_paint` under a translation into one surface, and the page's legend
under them.

**The axes' window is a home, not a zoom.** `TimeChart.fixed` holds the ends the
reader set; `_home` is the data's extent with those ends put in, and is where a
double-click goes back to. A zoom may fix one axis and leave the other (`NaN` fields), which is what a
window from another panel is.

**What the chart opens on** is the first `ENDPOINT_BLOCKS` (3) blocks of the
endpoint list (`outputsFirst` in `src/domain/outputs.js`): an assessment's list can
name hundreds over fifty nuclides. A
selection carried to the next run (`renderResults`) keeps the order it was
picked in, since that is the order of the panels.

**Prefixes** are lettering. `TimeChart.xExp`/`yExp` are powers of ten that the
tick labels and the readout are shifted by (`shiftDecimal`, which moves decimal
digits rather than multiplying), and the titles carry `unitWithPrefix`'s unit;
everything the chart computes — its window, a zoom, the axes set by hand —
stays in the model's numbers, so nothing else needs to know of them. The rule for which
units take a letter is the Data Browser's, ported to ./src/ui/prefix.js and
compared with it by a test. They are `view.chart_time_prefix` and
`view.chart_value_prefix`, written only while set, and presets and views carry
`x_prefix`/`y_prefix` (null for "says nothing").

**The tree.** `pickHooks` hands `renderBlockTree` the run's series by block —
`seriesByBlock`, a `WeakMap` per run, since an assessment's run is a third of a
million outputs and the tree asks about one block at a time — and the ways to
tick. Index rows are nested a list at a time and keyed under their block's key;
the Endpoints section's rows are the same blocks under `e:` keys, so keyboard
focus and the open state never confuse the two. A box holds series numbered in
the run the tree was drawn for, so the tree is drawn again whenever another run
is shown (`treeRun`), and a hook that finds a different run on screen draws it
again rather than ticking a series of the wrong one: a run here numbers its
series differently from an assessment's stored run. A swatch is known only once the
chart has drawn, which is after the tree, so rows that are one series carry
`data-out` and `refreshPickTicks` paints them afterwards — the chips' too. The
star edits only the clicked name in `simulation.endpoints`, so whatever else an
imported file's list holds, parameters included, stays as the file had it.
The star beside Collapse (`view.endpoints`, page state like `group`) narrows
`blockTree` to `pick.starred` as a pinned answer narrows it, but is not a
search: nothing is forced open, so Collapse still works. Its folds are kept
apart from the whole tree's (`foldsFor`: `open` is always the folds on screen,
`away` the other's), and each time it is turned on it opens onto every
endpoint (`openOnto`) where there are at most 200; a model just opened resets
both (`resetFolds`).

**A long list of endpoints.** The list at the top of the tree beside a chart
was written for the forty endpoints an assessment's chart is about, and drew
every one; but a model saved with its results on the Save dialog's own choice
named every block with series an endpoint (`runSave`, `archive`) -- 12,314 on
the largest assessment -- until every block chosen came to be saved as no list
(`endpointsChosen`, below), and an imported assessment can name as many. Drawn
whole, that list was 12,328 rows and 118,843 elements, 350 MB of the page's
heap for the document, drawn again at every tick in the tree (a tick draws the
rail again: `pickChanged`), each endpoint found by a search of every block
(`findBlock`), which was 1.2 s of every drawing. Now it draws its first 200
(`ENDPOINT_ROWS` in src/ui/tree.js) and a row saying how many more there are
and that the star beside Collapse shows them all, by sub-system; the star opens
the tree onto the endpoints only where there are at most as many, and past
that leaves the sub-systems they are in folded, to be opened one at a time;
and each endpoint is found through one index made for the drawing
(`blockIndex`). charting.js draws 250 endpoints and then 200, both ways, and
pins the index. Measured on that assessment with every block an endpoint, run
on the C++ engine, the Chart tab after it, by the page from before this and
then by this one, twice each: 6,682 nodes in the document where there were
172,093, the tree 215 rows where it was 12,328, the heap for the document 17
MB where it was 350 to 365; a tick in the tree, to two frames after it, 91 to
115 ms where it took 2.85 to 3.00 s, and the Chart tab shown again 84 to 102
ms where it took 2.77 to 2.93 s.

**Saved views and presets** are `view.chart_views` and `view.chart_presets`,
read through `chartViews` and `chartPresets` in ./src/domain/edit.js, which
check every field of what a file says. They are written only when there are
any, and a `view` left empty by deleting the last is removed, so a model that
never had one saves without them. They are not in `DEFAULT_VIEW`; the Python
package keeps view keys it does not know, so a model edited there keeps them.

**The Table.** Each kind of table sets `tableSheet`: every row and every column
of what it drew, and how many cells that is. *Copy* and *Export table to CSV…*
both ask for it through `wholeTable`, which has whatever the table is of work out
the columns it has not (`ensureColumns`), draws again and takes the rows, so the
two hold what is on the screen whichever table that is. A table may be of several
runs, this one, the scenarios' and one beside it, each with a worker of its own,
and what it shows may be changed while their columns come; so it is drawn until a
drawing has met nothing that is still on its way (`tableHere`), and not once more
when the first answer is in. `drawTable` lets go of the sheet
before it draws: a table still waiting for its realisations has none, and is
said to have none, where the rows of the table before it would be copied without
a word. More than five million cells (`MOST_CELLS`) are not put together as one
text. `tableIs` has the words for what is on the screen, for the menu and the
notice — empty for the run itself with a row per output time, which is the one
case written another way: `downloadCSV`, the file *Save… → Results* writes, with
`time` at its head and names without units, as scripts read it. HDF5 and the
Data Browser hold series over time, and theirs are this model's own run's.
A pivot cell adds its series' columns before taking the number, since the peak
of a sum is what a reader of the cell means. What a cell added up is said under
the table, the blocks among it (`together` from `pivotCells`), and a cell whose
series are in two units has no number (`mixed`): becquerels and becquerels a year
have no sum. Times are read by `readNumberList`:
semicolons, spaces or a comma and a space separate, and one comma between two
digits is a decimal point, as the axes' boxes read it (`readNumber`).

**Tests.** run.js: the named table against the browser's, `forSurface`'s
contrast on both themes, the plan's defaults and shapes, the totals and the
loose lines, `largestLines`, the axes' home and partial windows, `visibleSeries`,
the number readers, the peaks and pivot rules, the views' and presets' readers,
and the wiring of the tree's hooks.

## Writing HDF5

The assessment tools around these models read HDF5 and nothing else. So this
tool has to write it, and the question was how.

**Not by linking the library.** The browser build of libhdf5 is h5wasm: 4.7 MB
of WebAssembly from a CDN. This tool has no build step, no dependencies and no
network — `index.html` and the files beside it are the whole of it — and a
feature that only works online, in a program whose point is that it is a folder
you can copy, is a feature that will not be there when it is wanted. So
`src/io/hdf5.js` writes the bytes. It is a writer only, and a narrow one:
groups, one-dimensional arrays of doubles, floats, ints and strings, and
attributes on both. That is what a result file is.

**Which flavour.** There are two ways to store a group and this writes the
newer: version 2 object headers with the links as messages in the header
itself. The older way — a symbol table, a local heap and a version 1 B-tree,
which is what `h5py` writes by default — means building and balancing a B-tree
for every group in the file, and the number of entries one node may hold is a
constant in the superblock, so a group of 53 radionuclides is a tree rather
than a list. Compact groups need no tree at all: a link is a message, and a
group of six hundred children is six hundred messages. The price is that every
version 2 structure ends in a Jenkins lookup3 checksum, which is forty lines
(`H5_checksum_lookup3` from `H5checksum.c`, byte for byte); the saving is the
whole of the tree code. libhdf5 has written version 2 headers since 1.8 and
reads them everywhere.

Strings are variable-length, in a global heap, because that is what Ecolego
writes — `h5py` reports its `unit` attributes and its `/IndexLists/*` datasets
as `dtype=object` — and because a fixed-width string reads back padded. The
writer pools them: `TRUE` is in the file once however many datasets say it,
where libhdf5 inserts each one again. Booleans are the string `TRUE` or
`FALSE`, which is what Ecolego's own files hold (an enumerated type there) and
what every reader of them tests for; an enumeration would be two more datatype
classes for one bit.

**What is written once.** A series whose value cannot change over the run is
one value in the file and says `time_dependent = FALSE`. In a file of
realisations it is one value per realisation, a column of *n*. Which series
these are is decided from the model by `timeDependentOf` in
`src/sim/runner.js`, never from the numbers:

- a slot of `P`, which is a parameter or a point of a lookup table;
- an algebraic slot the builder works out once for the run (`slotClass` 0),
  except the kinds whose value is a history: the recorders, triggers and
  events;
- a derived value that is one number for the run (`isSeries` false in
  `src/domain/derived.js`).

A state is always time-dependent, even one that stays at zero. Judged by its
numbers, a dose that has not arrived yet would be written as one zero, and
drop out of its nuclides' chart. The descriptor carries `timeDependent: false`.
`prob-matrix` with `compact` returns such a series as one row of realisations,
so a file of a thousand varied parameters is not first built at every time.

**How it was checked.** Every structure was decoded out of a file libhdf5 had
written before it was written here, which is how the awkward details were
settled rather than guessed — that a variable-length string's parent type is an
eight-bit unsigned integer rather than a one-byte string, that the reference
count on a heap object is zero, that `Link Info` and `Attribute Info` with both
addresses undefined is how a header says "they are in here". The checksum was
verified against the superblock of an `h5py` file before anything used it. Then
the other way round: files this writes are opened with `h5py`, `h5ls` and
`h5dump`, and with the browser's h5wasm, which draws them. The suite has no
libhdf5, so `test/hdf5-read.js` reads them back — verifying both checksums and
refusing anything outside the subset the writer produces.

**What is not written**: chunking, compression, references, enumerations,
compound types and external links. A file of realisations has one
two-dimensional dataset per series, times by realisations. `/time` carries a
`probabilistic` attribute saying `FALSE`, because the browser reads that to
decide whether the time axis is a matrix with one row per iteration. Every
realisation here is reported on the one output grid, so it never is.

## Lists of values in a data file

A list of values (`pg`) is the sample itself, and JSON is a poor place for a
sample: a number costs 20 bytes written compactly and 34 indented, against 8 as
a double, and the parse makes an object of every list. An assessment model
can carry thousands of lists; at a thousand realisations that is hundreds of
megabytes of text, past `MAX_INFLATED` (`src/io/inflate.js`), which
refuses a `.json.gz` that expands past 256 MB, and past what a page should
hold as a string at all.

**The format.** The model names one data file, `data_file: {path, sha256}`,
and a list kept there has a link where its values would be:
`values: {h5, row?, start?, count?}`. Everything that varies is in the link, so
no engine reads an attribute: `row` for a dataset of two dimensions, `start`
and `count` a part of the row. A link is only ever the `values` of a `pg` spec,
and the specs are found where a distribution can be -- a block's `pdf` and its
entries', the points of a lookup table, the block's own and its entries' --
by walking the blocks, never the numbers (`listsOf`, `src/domain/datalinks.js`,
and its twins). The walk's order is the model's collections', which is what
"first" means in a message and what the writer's rows follow.

**Read as the model is loaded, into the list it stands for.** Every engine
resolves the links into a plain list of numbers before anything else sees the
model -- `resolve` in `python/kompartment/io/datalinks.py`, run by
`Model._engine_dict`; `resolve_data_links!` in Julia's `project(m)`;
`datalinks::resolve` in the C++ command line, from the model file's folder --
so the samplers, the plan and the recorded draws are the ones a model with its
lists written out has, and every engine's run of the two is the same to the
bit (each engine's tests compare them; the C++ engine's result files of a
large assessment model, run both ways, were identical value for value apart
from the stamped time). A NaN is a gap, as `null` is in a list written out: `valueSet`
takes anything not finite for one.

**Unread is refused.** A link nobody read leaves a spec whose values are an
object: `complete` calls it incomplete, the sampler gives NaN, and the
parameter would sit at its deterministic value in every realisation of a run
that looked like any other. So `Project` refuses a model that still holds one,
in all four engines.

**The page keeps the links and holds the file.** `state.raw` keeps its links,
so the undo stack's snapshots, the drafts and the models put aside in
IndexedDB, the JSON tab, the fingerprints and the change list all stay the size
of the model rather than of its samples: as numbers, a thousand realisations of
a few thousand lists would be a JSON.stringify of hundreds of megabytes on
every edit. The file is held once, in `state.dataFile` -- `{name, named,
sha256, file, bytes, io}`, `file` the datasets `readDataFile` read
(`src/io/datalinks.js`), `named` the name the model gives the file it was
chosen for -- and whatever computes takes `engineRaw()`: a copy of the model with the lists
read in (`resolveFrom`), kept until the revision or the file changes. Every
place that builds a `Project`, plans a sample or hands a model to a worker
takes it (a test pins the jobs and that none builds from `state.raw`); a
missed one would be refused by `Project`, never run on empty lists. Without the
file, `engineRaw` throws "not open here", which the scan's build check files as
a problem, so Run waits and the strip says which file.

Where the file comes from: `dataFileForOpen` when a model is opened -- dropped
beside it (the drop takes a model and an HDF5 file together), an entry of the
same archive (`dataEntryOf`), the file the page already holds where it is the
one the model names (`dataFileFits`), or asked for (`askForDataFile`, which may
also open the model without it) -- and `attachDataFile` afterwards, from the
*Import…* survey's row for it or from **Choose…** in the Model section.
`readModelDataFile` checks every link against the file (`checkFrom`, which
copies nothing) before the page holds it (`heldDataFile`). `setModel` keeps
the held file for a model that names it and lets it go otherwise. "Names it" is
`namesFile`: the SHA-256 where the model gives one; else the name, the file's
own or `named` -- a model with no SHA-256 knows its file by name alone, and a
file chosen for it under another name (a copy, an archive's one HDF5 entry) is
its file all the same: compared by its own name alone, a file the dialog took
would be called "not open here" by every run.

**Seen, given another, and written in: the Model section.** `dataFileRow`
draws the Model section's *Data file* line for a model with links -- the name,
the number of lists, held or not -- and `dataFileBadge` the section heading's
badge, so a folded section says it too (amber, `is-missing`, while the file is
not held). **Choose…** (`chooseModelDataFile`) reads the chosen file without a
SHA-256 check: the file the model names (by SHA-256, or any file where the
model gives none) is held as *Use it* holds it (`holdModelDataFile`); another
file is checked against every link with the model's `data_file` replaced
(`checkFrom` on a shallow copy), asked about (`askToTakeListsFrom`), and then
named -- `{path: its name, sha256}` -- by an ordinary edit, which changes the
numbers and so the revision. The file held before is kept aside
(`state.dataFileAside`), and a step of undo or redo that brings back a model
naming it takes it up again (`timeTravel`); opening a model lets it go.
**Write them into the model**
(`writeListsIntoModel`) resolves a copy, counts its numbers by walking
`listsOf` on both (the walk is the same on a copy, so the nth list of one is the
nth of the other), asks with the project file's size before and after
(`askToWriteListsIn`, which warns past `MAX_INFLATED`), then puts the copy's
lists into the live specs and deletes `data_file` as a `layoutOnly` edit: the
numbers are the same, so the results stay current and nothing runs. The held
file is kept, so that undo -- which brings the links back -- finds it.

**Taken from the file in the distribution editor.** `setDataFileAccess`
(`src/ui/pdfeditor.js`) is how the editor reaches the file the page holds:
`current()` (`linkableDataFile`) gives the file a list can be taken from --
the model's own while it keeps lists in one, and no other, since a model has one
data file; else the file the page holds, if any -- or the name of the one to
ask for; `choose()` (`chooseLinkFile`) asks, holding the model's own as *Use
it* would, or reading any HDF5 file for a model that keeps no list in one;
`adopt(file)` (`adoptLinkFile`) makes the file the model's data file. A file is
offered as its `listSources` (`src/domain/datalinks.js`): its datasets of
numbers in one or two dimensions, with the names of a matrix's rows where a
dataset of text called `rows` stands beside it, as the Python writer puts one
-- whose names are `listsOf`'s `where`, so `sourceOf` finds the row of the list
being edited and the editor picks it to begin with (the inspector passes
`where`). The editor keeps the list `keptIn` `model` or `file`; from the file,
`pick` is the link (`linkTo`: `row` for a matrix, `start` and `count` only
where they take less than the whole), read through the file as it is picked,
and the link the list was opened with goes back unchanged while it is the one
picked (`sameLink`). Done calls `adopt` before `onSave` where the model does
not name the file yet, in the same tick, so `data_file` and the link are one
edit and one undo. An empty box *In the model* never takes the place of a link.
`describePDF` says a link is kept in the data file rather than calling it
empty. `modelFileFor` writes the
data file into a `.zip`, the model's `data_file.path` renamed to the entry, and
the Python and Julia packages read it out of such an archive (`Cache.carry`,
`carried_data_file`); the `.eco` export, *Save → Data* and the checks of *Apply* (`checkableRaw`,
which stands a one-value list in for each list's link when the file is not
here, and the points' own curve for a table's) read or stand in for the lists;
a link (*Share*) is refused.

**The SHA-256 is of the whole file**, checked before the file is parsed: a data
file written over, or another run's with the same layout, has the same paths
and other numbers, which nothing else would catch. The C++ engine has its own
(`src/util/sha256.cpp`); Python, Julia and the browser have theirs.

**Writing** is the Python package's (`Model.save(path, data=...)`): every list
of finite numbers, a group per block, `values` the block's lists as rows
(padded with NaN, and linked with `count`, where lengths differ) and `rows`
whose list each row is -- a dataset rather than an attribute, since an
attribute is one message of at most 64 KB. A list with a gap or a word stays in
the JSON. The model in memory is not changed; saved without `data`, a model
opened with links keeps them, `data_file` named again from the new folder. A
link is made by hand through the package's `make_pdf` -- and so
`set_distribution`, `set_point_distribution` and `value_list` -- which keeps
a mapping given as a list's `values` as the link, its whole numbers as ints
(a NumPy integer would not go into JSON), and `pdf_problems` refuses one that
no engine could read: a key outside `h5`, `row`, `start` and `count`, no
dataset, a row, start or count that is not a whole number of at least 0 (a
count of at least 1). Its keys are kept in that order, whatever order they were
given in, so the same link saves the same way. The Julia package's `make_pdf`
does the same in the same words, which its edit fixtures replay against the
Python package's; the application's distribution editor makes links from the
datasets it lists, and the C++ engine, which edits nothing, reads them all as
the others do.

**The readers.** The page's reader (`src/io/hdf5read.js`) and the Python
package's walk the whole file; the C++ engine's (`src/io/hdf5read.cpp`) and
the Julia package's (`src/io/hdf5read.jl`) are ports of them that go down the
path asked for, and say the same things. Three places in the format are easy to
read wrong, and all four read them alike: a version 2 filter pipeline (HDF5
1.8's) writes a known filter's flags and value count two bytes sooner than
version 1 does; a version 4 chunked layout (HDF5 1.10's, h5py's
`libver='latest'`) keeps its chunks in another index and lays its message out
otherwise, so it is refused by name, per dataset, rather than read as version
3 -- whose address would be other bytes, and whose dataset could read as
zeros; and a group that keeps its links in a fractal heap is said, rather than
read as empty. The fixtures are `test/fixtures/data-links.h5` (h5py's default
dialect), `data-links-latest.h5` and `data-links-v108.h5`, read by all four
with the same answers and words.

**What a link does not change: the run's memory.** A point of a lookup table
that carries a list is a sampled input of its own (`lookupPointOutputs`), with
a column in the design and an input series in the run's results. For release
curves of tens of thousands of points over a thousand realisations that is
gigabytes in every engine, whatever the file; a table read whole per
realisation is the way past it.

## A table read whole per realisation

`realisations` beside a table's points -- `{values: rows | link, pos}`, on the
block or on an entry -- gives the table one curve per realisation, a value for
each point. It is beside the points it varies or nowhere: `holderReader`
(`src/domain/project.js`) finds which entry, or the block, holds each, and a
table whose curves and points are held apart is refused.

**Slots, not inputs.** The builder (`src/sim/builder.js`, and
`realisation_tables` in the Python, Julia and C++ builders) gives every point
of such a table a slot in `P`, as a point with a spread has, marks it
`realisation: true`, and lists the table in `realisationTables`: `{name, where,
index, off, slots, rows, pos, own}`, the rows checked by `realisationRows` (one
finite number for each point, no spread on the points, `pos` a whole number),
`own` the points' values. The slots are not in the plan. `applyPoint`
(`src/sim/probabilistic.js`) writes row `(pos + i) mod R` into them for
realisation `i` of a sample -- round again past the last, as a list read in
order is -- before `evaluateInvariant` rebuilds the tables from `P`
(`refreshTables`); a tornado's points and a sensitivity design's are not
realisations, and get `own`, as does a table a partial run does not name
(`varied` names a table by its `where`, `g` or `g [I-129]`; the design's copy
marks the rest `held`). `lookupPointOutputs` skips the points, so the run
keeps no series and no input of them: a thousand curves of fifty thousand
points cost the curves and nothing per point. `stats.tables`, `[{name, rows,
pos}]` after `groups` and only where there are such tables, says what a sample
read, and the run log puts it in words. A model whose only uncertainty is its
tables runs (`designFor` lets an empty plan through for them); a tornado or a
design over it is refused, having nothing to swing.

**In a data file** the curves are a matrix, and the link says which dimension
the realisations are -- `{h5, realisation: "row" | "column", start?, count?}`
-- since a square one cannot say it itself (`rowsOfLink`, `shapeOfLink`).
`listsOf` yields a table's curves after its holder's points with `table: true`,
so the walk's order, and with it which link a message names first, is the same
in all four engines. The Python writer gives each table's curves a matrix of
their own, R × P by row, `/<collection>/<block>/realisations/_` for the block's
and `…/[<index>]` for an entry's.

## Solver naming

`src/ode/solvers.js` is the catalogue: for each solver an **id** and a **label**.

The id (`ndf`) names the method. It is what the project file
stores, what `Results.stats.solver` reports and what error messages quote, so
it must not drift — it is the term to search for when checking a run against
desktop output.

The label (`stiff, NDF`) is what the interface shows, because at the
moment of choosing, what matters is whether the problem is stiff, not which
formulas are underneath. The full blurb is the option's tooltip.

The catalogue imports none of the integrators, so the interface can list and
name them, and `domain/project.js` can name a default, without dragging the
builder, the parser and three integrators onto the main thread — runs happen in
a Worker.

**The plain BDFs are a switch on the NDF, not a second solver.** Kappa is
precisely the difference between the two families of formulas — zeroing it
turns the NDFs into the plain BDFs — and it is the same integrator either way.
So the list has one entry, `ndf`, and the NDF has a setting, `simulation.bdf`
(*BDF formulas*, off), as QNDF has the same one for QBDF. They used to be two
entries, `ndf` and `bdf`, on the argument that offering both says what those
terms are worth; the switch says the same with one list entry fewer, in all
three pages alike. Running with and without it still shows what the terms buy,
and an answer worked out against plain BDF is still reproduced exactly. A file
that names the solver `bdf` (or its older name, `ode15s_bdf`) opens as `ndf`
with the switch on, in `domain/keys.js`, and runs the same code bit for bit.
The statistics report the formulas that ran, so a run log never says `ndf`
for a BDF run, nor `qndf` for a QBDF one.

## What the file gate enforces

A model can arrive as a file. A file does not come through the editor, so every
rule the editor enforces has to hold again at the gate — `Project`, and the
importers that feed it — because nothing downstream re-checks it.

**Names are tidied before anything else sees them.** An empty name becomes the
block's id; a reserved word (`min`, `if`) is numbered past; a name with an
operator in it (`A-B`) is rewritten to `A_B` in every equation and flagged in
the import report, since those same characters also spell `A - B`. `names.js`
is the one place `NAME_RE` and `RESERVED` live, and every rename in the editor
goes through the same gate, so the two cannot drift apart.

**`__proto__` and its two relatives are refused outright** as a block, nuclide,
index or list name, and every map keyed by a string out of a file is
prototype-free — so a time unit written as `constructor` is an unrecognised
unit rather than `Object`. A block named `__proto__` otherwise merges its
diagram coordinates into `Object.prototype`, and `layoutOf(project)` is the one
way a position is written for the same reason.

**A name never reaches generated source unescaped.** The derivative is compiled
with `new Function`, so a block name carried into a `//` comment is a way for a
newline in a file to end the comment and have the rest compiled and run. Index
names are validated for the same reason: with auto-run on, opening a file is
the whole of it.

**Index lists are checked for what the builder assumes**: no duplicate indices,
no empty dimension, no list named twice.

**An archive is read lazily, under one budget.** Every entry inflated eagerly
put the size bound on each entry rather than on the archive, and an `.eas`
assessment carries a `simulation/` folder of results the importer never reads —
so a damaged result file could fail the import of the model beside it. Entries
are inflated when asked for, under a single budget for the whole archive, and
every offset a ZIP64 record supplies is checked against the file before it is
believed. An assessment's result files are the exception, read as they arrive
and never kept (see *An assessment's stored runs*). A file past 200 MB asks
before it is read.

## The content policy

`index.html` carries a Content-Security-Policy in its head, with
`frame-ancestors` and `nosniff` as headers from `serve.py`, because a `<meta>`
tag cannot carry the first.

It needs `'unsafe-eval'`: the derivative is `new Function`, in the Worker and on
the `?mainthread` fallback alike. That is why a policy looks pointless at first
— model text does not reach the generated source, so there is nothing for it to
catch there. But a policy also decides where the page may *send* things, and the
result-browser handoff posts an entire result file to an address a query
parameter would otherwise choose freely.

Having one took the last two inline `<script>` blocks out of `index.html` —
they are `src/ui/start.js` and `src/ui/boot-problem.js` — which also removed
the last `innerHTML` in the project.

## Three choices in the parser

**`a^-b` is accepted, and `^` stays left-associative.** `2^-3^2` is `(2^-3)^2`.
A single signed operand after `^` is allowed because `year^-1` is how a unit is
written and refusing it would help nobody; anything longer has to be bracketed.

**NaN is false.** The inline `&&` and `if` used to treat it as true where the
function table's `and` and `if` treated it as false. Both read `!== 0` now, as
the equation rewriter does, so a condition over a value that is not a number
takes the same branch wherever it is written.

**`factorial` is capped at 170**, past which the double is infinite anyway.

## One stream per sampled parameter

Realisations used to be drawn from one stream split across the sampling plan in
order, so adding a distribution to one parameter shifted every parameter after
it: adding an unrelated input moved `k` from 0.18703, 0.16908, 0.12687 to
0.05209, 0.14484, 0.18309 — same seed, same distribution.

Each parameter's stream is now seeded from the run's seed and the parameter's
*indexed* name. That is what makes a re-run after a review comparable at all,
and **partial sampling** follows from it and only from it: hold some inputs at
their values and everything that still varies takes exactly the numbers it took
in the full run, so the difference between the two bands is the input.

## Availability

A solubility limit or a Langmuir isotherm makes the flux
`rate × availability × amount`, which is non-linear in the inventory. All four
schemes are here, individual and shared, with the unavailable form of each;
`src/domain/availability.js` holds them.

The trap is the Jacobian. Emitting the availability into the derivative and
leaving the Jacobian generator alone gives a right flux and a matrix that is
still the linear one: above a solubility limit Newton is told the flux moves
with the inventory when it no longer does, and `examples/biosphere.json` runs
to a million steps and stops at the moment the inventory crosses the limit,
whatever the limit is.

The analytic Jacobian used to be **declined** for such a transfer, which is
safe and made availabilities unusable on large models: a 16,720-state
repository model with one solubility limit would have needed its matrix
differenced densely, 2.1 GB of it. Now the availability is folded into the
transfer's own algebraic slot, so the transfer's value is rate × availability:

- **its operands have slots of their own.** The limit, or the two Langmuir
  coefficients, are `<transfer>#limit` (`#top`, `#bottom`), hidden, of the
  transfer's dimensions, parsed and ordered like any equation and answering
  `_source_`, `_target_` and a per-transfer value as the rate does. The
  transfer's slot `needs` them.
- **the product is one pass after the rate.** Whichever way the rate was
  written out — one scalar line, a loop, per-entry bodies — `emitAvailability`
  then loops the transfer's dimensions and multiplies each slot by the
  scheme's expression (`expressionOf`) in the donor's amount. The slot now
  reads `y`, so the classification puts it with the slots worked out on every
  call, and the derivative assembly is `donor × value` for every transfer.
- **the amount is a list of terms.** `availabilityTerms` gives the offsets it
  sums, each with its molar weight and, for a group, its condition: shared
  over a *grouping* of the donor's list (`Elements`), the group is read at run
  time from the grouping's table, `MAPS[g][peer] === k`, against each
  member's group worked out at build time. The value (`y`), its tangent (`v`)
  and the pattern's columns are all written from that one list.
- **the tangent is the scheme's own** (`tangentOf`): zero before a limit's
  corner, `(dL·a − L·da)/a²` past it, the quotient rule for Langmuir, the sign
  turned over for what is held back — differentiated as the code is written,
  branch by branch. `d(r·A) = dr·A + r·dA` is emitted after the rate's own
  tangent. Along a parameter the amount's tangent is null.

`test/run.js` compares the matrix with central differences on both sides of
every scheme's limit, individual and shared, and with a grouped limit whose
groups must not couple.

## Switch times

A source that is on for five years out of a thousand, undeclared, is stepped
clean over by every solver here: the run reports that nothing was released.
Declared, the same model is right to four figures. `src/domain/switchtimes.js`
says what the declared list comes to -- numbers, and the names of parameters and
expressions that come to one before the run -- with the times waste packages and
disruptive events bring by themselves, and `run` restarts the solver at each.

**By the run's own values.** `switchTimes(project, set)` asks `set(name)` for a
parameter before it reads the block: `valuesOf` in `runner.js` is what the run
has in the parameter's slot, which a realisation, a tornado's point or a
calibration has moved from the model's. Read off the block alone, every
realisation restarted at the model's own year and stepped over the year it drew,
and a sample of a source with an uncertain opening held nothing in any of them,
declared or not. A run of the model's own values reads the same numbers either
way, to the bit. The Python, Julia and C++ engines do the same (`held`), and each
suite has the source.

**Found, and not declared.** `src/domain/corners.js` reads the equations for
comparisons of the clock with a time known before the run, and for the two ends
of a `rampUp` and a `rampDown`. Both sides have to be straight lines in the time
once every name is its number (`line`), which is what makes `time - t0 > 50` and
`2 * time < 900` corners and `mod(time, 100) > 50` none. What it finds is offered
under the box and goes into the list when somebody says so: the list is in the
file and every engine reads it there, where a corner only the page knew of would
be landed on by one of them and stepped over by the rest. A block that holds a
value for each index is no single time to the list, whatever its values, so its
corners are offered as numbers and the strip says why its name is refused.

## Pulses in a table

A solver looks at the model at the ends of its steps and at its stages inside
them, and nowhere else. A table read at the clock that rises and falls back
between two of those places is never seen: a twenty-year pulse at year 10,000
of a million-year run arrives as nothing, a spike on a steady release as the
steady release alone. `src/sim/landing.js` makes each turn of such a table -- a
point higher than both its neighbours, or lower -- a place a step may not cover
whole when the turn matters, and the step ends on it instead.

- **When a turn matters**: when the area it adds to the straight line between
  its neighbours, over the run's `rtol`, is more than the table holds over the
  step (the area under |y|). At an `rtol` of 1e-3 a wiggle of a part in ten
  million on a steady release never moves a step; a spike on the same release
  does.
- **Where the step ends**: inside the stretch the step would have to cover to
  miss the turn, by the table's rule -- between the neighbours for `linear` and
  `extrapolate` (on the point), after the point for `below`, before it for
  `above`, between the midpoints for `nearest` (on the point) -- so never on a
  jump.
- **What it costs**: the turns are in order and judged 32 at a time against the
  largest of each block, so a long step over a long quiet table is a few
  binary searches. A model whose tables never turn gets no rule at all, and a
  run that meets a pulse takes the steps the pulse needs.
- **Left out**: tables read at an argument, which the solver sees through the
  state, and cyclic ones, where a step on every turn of every period would cost
  more than most runs can spend.

`ndf`, `ros23`, `dp45` and the DifferentialEquations.jl ports ask at the start
of every step and shorten it to land; a step the error test rejects is tried
again shorter, from the same place. The rule is plain IEEE arithmetic on the
table's own numbers, so the Python package's `landing.py` lands every step where
the application does, and its compiled loops where its Python ones do. SciPy's
methods are not told: they step as SciPy steps.

## A coarser clock for the clock-only algebra

`min_change_time` works the algebra that depends on nothing but the clock out
on a coarser clock and interpolates between — linearly, because holding it flat
would make a ramping rate lag by half an interval. Two to three times faster on
a clock-heavy model, for a part in a million.

## Derived parameters

`src/domain/derived.js` works a quantity out from the finished curve —
a peak, a mean, a time of arrival — rather than accumulating it during the
integration. That is the whole point of doing it this way: post-processing
costs the solve nothing, where a min/max block accumulates as the solver steps
and stops the trajectory ever being re-used.

`src/ui/peaksdialog.js` is where they are asked for. What each comes to is read
off the curves on screen by `readPeaks`, the arithmetic a run uses on the curves
it has, so a number is there before the run that will carry it. A window over a
run on another engine asks for the columns it lacks and is drawn again when they
land. `derivedProblems` says which cannot be read, and why, for the strip and for
the row: a run leaves those out and goes on, where it used to leave them out and
say nothing.

## What the results are set against

A limit and measured data (`references` in the file) are on the raw model and
nowhere else: `Project` does not read them, no fingerprint has them, and
`changes.js` files them under looks. So a limit typed in is an edit with
`layoutOnly`, which leaves every result as current as it was, and the chart is
drawn again by whoever made the edit.

**Drawn by the chart, in its own pass.** `panelRefs` in `chartplan.js` says which
are on a panel: a limit where its block is drawn, or where a line is its one
series, and data where the line of its series is. `TimeChart.refs` carries them,
with a default on the prototype, since tests and the app's part make a chart
without `setData`. They go through the same painter as the lines, so they are in a
saved SVG and PDF. `SvgCanvas` has paths and text and no `fillRect`, so the ground
behind a name is a path.

**The axis goes out to them, and not at any price** (`_reach`). They are taken the
nearest first, for as long as the lines keep `LEAST_SHARE` of the height. A dose a
millionth of its limit would otherwise be a line along the foot of its own chart.
What is left outside is an arrow at the edge. `_extent` remembers its answer by
data, references and scales, since a stack asks each panel several times.

**Read as everything else is read.** `compared` takes the model at a measured time
by `valueAt`, between two saved times where it falls there, and `unsavedTimes`
says which those are; the window offers to have them saved (`saveAtTimesToo` in
`edit.js`). A logarithmic grid then becomes a list of series and one of times, and
its first has `from` written out, since a list's logarithmic series starts at 1
where the grid's own starts a millionth of the way in.

**Over a limit in how many realisations** is `sampleStatistic` with `which:
'ever'`: a realisation counts once, however long it is over. The share at each
time (`which: 'over'`) is another number and always the smaller one.

`fitOf` has the logarithms of model over measured from `fdlibm.js`, as everything
that reaches a page or a file has. `test/references.js` holds the rules, and
`resources/tests/site/test-chrome-kompartment-references.py` the window, the chart
and the two pictures.

## A search reads each target at its own time

A target says when it is read. `readingOf` takes the nearest reported time, and a
search ran on the model's grid, so a target between two of its times was read at
one of them without a word. A model that saves the solver's own steps was worse:
the window offered that run's steps, the search ran on the grid the model would
have had without them, and with a lake emptying at 0.05 a year a target at 59.57
years was read at 25.1. So `calibrate` hands `run` the times its targets name
(`alsoAt`), and `withTimes` in `timeseries.js` puts them among the grid's own,
which stay as they are to the last bit: a search whose targets are all on the grid
is the search it was, step for step. Its last time is not moved either, since
`end` reads it.

`readingOf` is unchanged and finds its time there. The Python, Julia and C++
engines have the same (`also_at`, `with_times`), held to this one by the fixtures
of a search with times no grid has.

## Parameter QA

A block's approval status is *computed* from the model each time it is asked —
the block's own stamp, and whether everything it reads is itself approved —
rather than recorded and invalidated by hand. So no edit path can forget to
invalidate anything, and the panel can say *which* upstream change lapsed an
approval. The dependency walk it needs is the one the delete guard and the
re-solve fingerprint already use.

Locking is enforced at the single funnel every edit passes through, rather than
in the fifty functions that can change a block.

## A probabilistic run over the cores

Realisations are independent, so running them one after another on a single
Worker leaves every other core idle. There is a pool: the Worker that receives a
probabilistic run starts one Worker per core, less one for the page, and hands
each a range of realisations. It is its own child — `sim-worker.js` answers
`prob-slice` as well as `probabilistic` — so there is one build of the
simulator's code and no second file to keep in step.

**The constraint that shaped it: the answer may not depend on the machine.** An
assessment is checked against desktop output and re-run years later; "the same
seed gave a different 95th percentile on a different laptop" is not a defect
anyone should have to chase. Two things follow.

*The design is drawn whole, by everyone.* Latin hypercube sampling is a
statement about the entire column of realisations — the i-th realisation takes
the i-th entry of each parameter's own shuffled stratification — so a slice
cannot draw its own. Each Worker runs `rng(seed)` over all `n` realisations and
integrates only its range. It costs `plan.length × n` random numbers per Worker,
which is nothing, and it is what makes the result identical.

*A realisation's values are the design's, not the system's.* A draw that is no
number -- a gap in a list, a word or a `true` in one, a distribution with no
value there -- leaves a varied input at the last value drawn before it that was,
or at the model's own (`valueSet`; Python's `value_set`, Julia's
`_pb_effective`). That used to be done by not setting the slot, which made a
realisation depend on what ran before it in the same Worker: a slice starting on
a gap, and a replay of it, ran the model's own value where the whole run held the
one before (a final dose 1.25e-10 against 1.35e-10 on biosphere.json with a
gapped list). Read off the design, it is the same run wherever it runs, and it is
what is recorded: the samples hold the value each realisation ran with, where the
page's `Float64Array` used to hold 0 for a gap, 1 for a `true` and NaN for a word
-- and Python copied it, and Julia held NaN for all three.

*Slices are placed, not appended.* The fourth Worker often answers first, and a
matrix assembled in arrival order is a run whose realisations are shuffled.
Every statistic over it would accept that without complaint — a quantile does
not care what order it reads — so the bands would be right and the sensitivity,
which pairs the i-th sample with the i-th output, quietly wrong. `stitch` writes
by realisation number.

There is a test that runs `examples/biosphere.json` serially and then in 2, 3, 5
and 24 slices and compares every cell of every matrix and every drawn sample.

**When it declines.** Every Worker builds the model for itself — a built system
is compiled functions and typed arrays and cannot cross a `postMessage` — so
fanning out costs `w` builds instead of one, plus about 60 ms per Worker to
start and compile the module graph (measured in Chrome on a warm cache: 55 ms
each, 406 ms for nine started together). `workersFor` does that arithmetic
against the build and solve times the last deterministic run measured, and
returns 1 where it does not pay: a model that takes a minute to build and five
milliseconds to solve is slower on eight cores than on one. It also returns 1
where the browser will not nest Workers, which it finds out by trying.

**A number the reader chose** (*Cores* in the Probabilistic and Tornado
dialogs, `src/ui/cores.js`) goes to the worker as `cores` and to `workersFor`
as `exact`: used as it stands, bounded by the cores the machine reports
(`hardwareConcurrency`, which is also where the dialog's list ends; `MOST_WORKERS`
where the browser does not say) and the number of realisations, and not
second-guessed by the build arithmetic. It is kept in
`localStorage` (`kompartment.cores`), not in the model: it changes no number. The
coordinator posts `{type: 'pool', workers, asked, why}` once it has sized the
pool and before anything is built, and the footer shows the count beside the
bar for the rest of the run, with `why` in its tooltip.

**Memory, as well as the cores.** Every worker of a pool runs in the page's
process and holds a whole realisation while it solves one -- a realisation is
solved whole, never in parts: the states at every output time, and the factors
of the model's Jacobian the stiff solver keeps. `realisationBytes` puts that at
`BYTES_PER_STATE_TIME` (24: the states, the last realisation's while it is let
go of, and room for the factors) times states times output times, and
`WORKER_BYTES` besides; `memoryRoom` divides `POOL_BYTES` (8 GB), or half the
machine where the browser says what it has, by it; and `workersFor` takes the
smaller of that and what the cores and the work allow -- the reader's own
number too, since a pool past it loses the realisations it has no memory for.
The states and the times come from the model as written (`stateCount`, and
the grid of `Project`), or from the build a design makes anyway; the pool's
`why` is `memory` where it decided, and the footer's note says what a worker
holds. On an assessment of 315,085 states at 428 times a worker is 3.4 GB, and
a sample runs on two. Measured on that model with five workers at once: about
ten gigabytes in, Chrome refused to grow the sparse LU's factors (`_growU`,
`_growL` in `src/ode/core/sparse.js`, which double and copy), and two
realisations of ten were lost.

**Or a realisation at a time, in its parts.** Where `poolSize` says `memory`
-- the pool held below what the cores and the work allow -- `splitDesignFor`
(src/worker/sim-worker.js) asks whether the run is better solved a realisation
at a time, each in the model's independent parts at once
(src/sim/splitdesign.js). It builds the whole model in the coordinator, or
takes the build a tornado or a sensitivity design made to count its points,
and plans a split as a run of the model is planned: `planSplit` in `on` mode
first, which says whether the model falls apart and into how many bins, so that
a model that does not, or into no more bins than the pool has workers, is let
go before its text is written; then the text the part workers are sent,
`partWorkerCap`'s cap on them, the model's record of solves (`msg.splitTimes`,
which the page now sends with every run of many, else this worker's
`splitMemory`) and `planSplit` in the model's own mode. It is taken where that
plan is `use` with more bins than the pool has workers: *never* never splits a
sample, *always* splits it wherever the memory holds the pool back, and *auto*
where a run of the model would be split, by the same measured gain or the same
prediction. Nothing more is asked of it, because the pool's few workers are
slower than their count: they share the tab's memory and its room for compiled
code, and two at once on the 315,085-state assessment took about 300 s a
realisation each, against about 70 s for a run of it in parts.

`runSplitDesign` sets the run out with `sampleFrame` (src/sim/probabilistic.js)
on the coordinator's build -- `runProbabilistic` is that frame and a loop of
whole solves, `runSplitRealisations` the same frame and a loop of split ones --
and starts a worker for each bin (`partWorker`). A worker's first `part-solve`
carries the model's text and its bin's materials: it builds its part
(`openPart`: `partModel`, `buildPart`, and `namedInputs` and `stateKeys` once)
and keeps it in `heldPart`, and every realisation after carries only what it
sets. For each realisation the coordinator applies the design point to the
whole model (`apply`) and sends every part its inputs by name (`inputsOf`): a
sampled input by `slotName`, a table read whole per realisation by its
`where`, with the realisation's number, the seed, and whether it draws events.
A part sets those it has (`setInputs`, then `evaluateInvariant`) -- its slots
are elsewhere than the whole model's, and some it has not got -- and draws its
events with `drawDisruptions` from the seed and the number, as the whole model
does. The draws themselves are made once, by the whole model: Iman-Conover's
correlation is a permutation of whole columns, which a part cannot make alone.
A far-field path's layers are laid out from the whole model after each
`apply` (`wholeLayers`), since they follow what the realisation draws. The
parts are awaited together (`Promise.allSettled`, so that no worker is handed
the next realisation behind the one it is solving), their states filed into
one run of the whole model (`assembleParts`) and taken as a realisation solved
whole is (`take`), its series worked out from the whole model's system with
the realisation's parameters in it.

A part that fails fails its realisation, counted as one solved whole is
(`fail`); the first `FIRST_TRIES` failing with none solved, or the last of the
run, throw, and so do parts that come back on different times, upon which
`runDesign` posts the pool again and solves the run on it, as a split run that
does not add up is solved whole. A Stop ends the parts through `pool`
(`closePool`), which answers their jobs with STOPPED, and the run comes back
as null. How far along: the realisations in, and the one solving by its
parts' share of the output times passed, averaged (`gridShare`, the reading
`partOf` makes of a whole solve). The coordinator posts `pool` twice -- the
pool's own first, before the build, then `{why: 'split', workers, pool}` --
and the result's statistics carry `parts`, which the notice at the end reads
(`coresText`, src/ui/cores.js). Where the pool is one worker after all, the
coordinator's build is handed to `runProbabilistic` rather than made again;
otherwise it is let go of. Measured on the 315,085-state assessment, ten
realisations in Chrome 159 on a ten-core Mac with other work on it: 581 s from
the press to the last in parts on four cores (576 s by the run's own clock),
against 1,656 s on the pool of two (1,387 s by its own: each worker's build of
the model is before its clock starts), the same hour. The tab peaked at
10.5 GB in parts against 9.2 GB on the pool: while the parts solve it holds
their builds and the coordinator's, about 8.5 GB, and for a moment each
realisation's states twice over, the parts' and the whole model's rows they
are filed into -- as a split run of the model does.

The test `a sample solved a realisation at a time in its parts is the sample
solved whole` (test/run.js) solves, in parts on one thread through `openPart`,
the biosphere example (fifteen inputs, four parts), the waste packages with a
sampled earthquake rate, a model with a table read whole per realisation, and
the far-field example with I-129 beside its chain, against `runProbabilistic`:
the draws to the bit and every series within the tolerance; on the first
realisation's layers throughout, the far field is three thousand times further
out. And failures, a Stop, how far along, and the wiring.
resources/tests/site/test-chrome-kompartment-split-sample.py drives the page's
own worker in Chrome: told the biosphere is large, it is split over four
cores, its bands within a ten-thousandth of the run solved whole, a Stop is
answered and the next run is split again.

**A slice's first realisation is no different.** What a slice keeps, and how
large that is, is worked out before anything is solved: what a realisation
reports is a fact about the model (`outputsOf`), not about a solution, so a
sample too large for the tab is refused in a moment, not after a first
realisation of minutes. A failure of the first is counted as any realisation's
is, and the next tried, up to `FIRST_TRIES` (3): past that it is the model that
will not solve, not a draw. Once its series
are taken, the first run is let go of rather than held through the slice -- on
an assessment it is a gigabyte a worker. A realisation's failure keeps what it
said (`stats.trouble`), and the page says how many failed and why, the browser
having no memory for them where that is what they said (`failedText`,
`whyFailed`): in the notice at the end, and on a Scene part coloured by the
spread, which is of the realisations that ran.

**How far along.** A slice reports, with each realisation's count, how far the
one it is solving has got -- its output times passed, as the page's bar reads a
run (`part`, from `run`'s `onProgress`) -- and the coordinator sends the sum
with the count in `progress`. So the bar moves, and the time left is reckoned,
while realisations of minutes solve: from the share done since the first
report, not since the press of Run (`timeLeft` in `src/ui/app.js`). A count of
realisations alone reads five workers finishing their first together as a pace
of seconds a realisation.

**Stopping.** Terminating the coordinator would leave its children holding a
core and a matrix each with nothing able to talk to them. A `cancel` message
*does* reach the coordinator during a pool run — it is awaiting messages, not
solving, which is the one time a message gets through — so it kills the pool,
answers `cancelled` and goes on holding what it held: see [What is held, and what
is broken off](#what-is-held-and-what-is-broken-off). A slice that fails fails the
run, and `runDesign` lets the others go on its way out (`closePool`): left alone they
would integrate their realisations for nobody, each with a core and its share
of the tab's memory, until the page was closed.

**Not done.** The pool is sized per run and torn down after it; a long session
pays the start-up each time. Ecolego's own setting for the number of processors
is not read from the file; *Cores* sets the number by hand, and `?workers=` caps it.
A sample solved in parts times nothing into the model's record: a part built
once and solved many times is not the run the record times, and nor does a
replayed realisation, whose inputs are one realisation's.

**A replayed realisation is split as a run is.** `realisationOf`
(src/sim/probabilistic.js) sets the realisation into a build of the model,
and the worker weighs a split of it as of a run of the model -- one decision
for both, `runSplitPlan`, by the model's **Split into parts**, the cores, the
memory and what the model's solves have taken here (the page sends its
timings with a replay too). Split, `runReplaySplit` sends each part the
model with its materials and the realisation's inputs by name, with the seed
and its number for its events (`part-solve`, as a part of a sample solved in
parts is), and the whole model's far-field layers for those inputs; the
parts are filed into one run of the whole model, and a split that does not
add up is solved whole instead. Whole or split, the bar moves as it goes,
and the run's statistics say how it was solved (`stats.split`), for the
status line and the log. Not compared with a whole solve first, as a run of
a model only ever split is. The bar counts the output times the run's clock
has passed, and a replay and dy/dp count them against the model's own times
from the first (`countAgainst`), as a run does: counted on from where the
run before them stopped, their bar stood at 99% from the first report
(resources/tests/site/test-chrome-kompartment-run-bar.py, on the far-field
example, whose run reports its clock to near its end). On an engine a
replay is split as a run there is (`run_whole_or_split`, by the same plan
and what runs of the model measured there, nothing of its own kept): handed
the realisation's build of the whole model, which lays the far-field paths
out for its draws, and a way to set each part's build as that one was -- its
inputs by name and its events drawn from the seed and its number
(`set_inputs` in C++, `_pb_set_inputs!` in Julia, `set_inputs` in Python,
whose parts are processes and are given the inputs as data, `inputs_of`).
Its progress and Stop are a run's (`run_realisation` in each engine takes
the run's progress callback). Each engine's tests replay the four cases the
browser's does, split and whole, to the tolerance.

## What is held, and what is broken off

The page has the bands and the columns it has fetched. Everything else it shows of a
run or a sample -- a line not drawn before, the realisations at one time, what
drove them, the points of a tornado, a file -- is a question to the worker that
holds it, or through that worker to an engine. So the page is told when something
is held no more, and when a question has no answer, which are two things.

**Stop asks first** (`endWork` in `src/ui/app.js`). A worker that solves a run whole
hears nothing until it is done, and is ended when 250 ms have passed without a word
(`STOP_GRACE`). One that is waiting -- for a pool, for the parts of a split run, for an
engine, for the Python runtime -- answers `cancelled` at once and, when every message
under way has come to its end (`under`), `settled` with the ids of the run and the
sample it holds. The page lets go of whichever of its own is neither, and is out of
its run then and not before. A worker that heard and is not at rest in two seconds
(`STOP_SETTLE`) is ended as well. What the run itself had still to say, done as Stop was
pressed, is dropped by its id (`state.runId`). The page's own view of things changes
as late: a **Run once** with a picture of the sample up goes back to the curves when the
run is taken in and not when it is asked for (`curvesOwed`).

**Held no more.** Such a run or sample is marked with why (`detached`: `STOPPED`,
`LEFT`, `ENGINE_GONE`, `REPLACED`, `FAILED` where it made way for a run that then
failed, `CLOSED` where another model has been opened), and `whyGone` has the sentence
for each, which a picture, a window, a save and a notice then all give. The first
reason stands. `letGoOf` marks a run and tells
whatever waited for a series of it; `letSampleGo` does it for the sample; `workerGone`
does both when their worker has ended, and tells every window and view that waited
for anything. What has been drawn stays. Something new is not asked for: it is said to
be gone where it would have stood, by `noSample` in the chart's or the table's place, with
the button that makes another sample, or in the foot of a window.

**A question without an answer.** The run is held and something about it could not be
had: an engine that does not answer, a fault. The worker says `question-failed`, with
the type of the question, its id and its key, and not `error`, which is a run's, takes the
page out of the run that is going and is dropped once another has been made.
`questionFailed` hands the reason to whatever asked: the picture or the table, which
gives it with **Try again**; a window, whose foot says it and whose lists go back to
what is drawn (`questions` in `src/ui/sensdialog.js`); the promise a file waits on. The key
tells questions of one kind apart, so that two realisations asked for together can be
answered in either order. A reply about the sample carries the sample's id and one
about the model a counter of its own (`PROB_REPLIES`, `OWN_ID_REPLIES`), and neither is
dropped for a run made in the meantime.

**An answer says what it is of**, and is taken only for that. The sample's id is half of
it: the categories sort its realisations anew while questions are on their way, so the
key of a picture or a table begins with which of them are kept by now (`keptNow`), and
what was read over the ones before is let go. The scatter and the Table have a slot
each for the realisations at one time (`state.points`, `state.tablePoints`): with one
between them each took the other's answer for the wrong one and asked again, for ever.
A picture's answer comes with how many realisations it was counted over (`of`), and a
window whose question was asked of a sample that another has replaced hears so
(`sampleGone`). While a run goes no such window is opened (`sampleToAsk`), as a worker in
the middle of a solve hears nothing until that is over, and the run may put the sample
away.

**What the Chart and the Table show follows what was asked for.** A run that somebody
asks for with a sample up is owed to both (`oweThisRun`: `curvesOwed`, `rowsOwed`), and is
what they show when it lands; one that a sample needs only to have something to be drawn
over (`under`) changes neither.

**A search has a worker of its own** (`askSearch`), as a check of the run and a
verification have. It is one long call too, so Stop is the end of its worker, which
must then not be the one that holds the run on show. What it had found is in the last
`optimise-progress` and is what the window shows (`stopped` in
`src/ui/optdialog.js`). Where an engine does the work the worker is asked first, for
the server to hear of it, and ended after `LAST_WORD` at the latest (`endWorker`). How far
it has got is written into one line of the window: drawn anew at every report, the
window took the Stop button away between a press and its release.

**The Jacobian's view** asks in the same way and shows which of four it is in: the
matrix, that it is being built, that it could not be and why, or that it waits for the
run that is going (`renderJacobian`). An answer is taken only if it is to the last
question and of the model as it is (`answersJacobian`).

`test/interrupted.js` holds the worker's side, the windows' questions and the requests
of the server; resources/tests/site/test-chrome-kompartment-stopping.py what the page
makes of them, with presses as long as a person's, a stand-in for `Worker` that can be
deaf, fail a question or hold an answer back, and a serve.py that is stopped and
started again.

## Global sensitivity, from GlobalSensitivity.jl

`src/domain/gsa.js` is a port of GlobalSensitivity.jl 2.12.8's methods: the
designed ones (Morris, Sobol, eFAST, RBD-FAST, fractional factorial, DGSM,
Shapley) and the ones that read a sample (EASI, δ, RSA, mutual information).
Its regression method is not ported: it fits without an intercept and ranks by
`sortperm`, and `src/domain/sensitivity.js` already does SRC, PCC and their
rank forms properly.

**How it was checked.** `scripts/gen-gsa-ref.jl` runs GlobalSensitivity.jl on
fixed designs and data -- Ishigami, linear and product test functions, so
nothing in it is anybody's data -- and writes what it gets, with every random
draw the methods make of their own replayed from the same RNG (eFAST's phases,
RBD-FAST's permutations, δ's bootstrap indices, the MI shuffles), to
`test/fixtures/gsa-reference.json`, arrays as base64 of their Float64 bytes.
The test rebuilds each design here, requires the outputs over it to be Julia's
to 1e-12, and each estimator to agree to 1e-9 (1e-7 for the intervals, whose
normal quantile is computed differently). The worst difference on the day it
was written was 8e-13. Designs that Julia draws from its own generator (Morris's
walks, Shapley's samples) are compared through their recorded points; the
methods are also held to known answers -- Ishigami's closed-form indices,
exact effects on linear functions, Shapley effects of a correlated Gaussian
model -- because a design here is drawn from the tool's streams, not Julia's.
To regenerate: a Julia environment with GlobalSensitivity 2.12.8, StableRNGs,
JSON3, Distributions and Copulas, then `julia --project=… scripts/gen-gsa-ref.jl`.

**Probability space.** Every design is in the unit hypercube; `gsaDesignFor` in
`src/sim/probabilistic.js` maps a point through each input's
`valueAtProbability`, as a Latin hypercube sample is mapped. A correlation
group is one factor, its members sharing the column; a partial run's held
inputs are not factors; a `pg` list read in order is read by probability; no
disruptive event draws dice (a design point is its factors' and nothing
else's). The correlations reach Shapley only, as a Gaussian copula of the
normal scores with ρ = 2 sin(πρₛ/6), shrunk towards independence by the least
that makes the pairs a valid matrix.

**The deliberate differences** are listed at the top of `gsa.js`: seeded
streams instead of Julia's RNG and Sobol sequences; Morris's levels at the
middles of the probability slices and no candidate trajectories (all spreads
are equal in probability space); eFAST's points per curve raised to where the
harmonics fit (Julia indexes past its spectrum for, e.g., 65 or 1001); DGSM by
finite differences in probability, whose step along a list of values is a whole
number of them, the fewest that the step asked for does not pass (`overList`; the
shortest list of a correlation group counts): a list goes from one value to the
next at once, and a step a tenth of the way between two finds the whole of that a
tenth of the times, which squared is ten times too steep; a one-input factorial; RSA's dummy spread
over all dummies; and δ's density of a tied class at the whole output's
bandwidth. Two things GlobalSensitivity.jl does not guard against are handled
by the caller rather than the port: *What drove it* reads δ on the output's
normal scores and mutual information on ranks, which leaves both unchanged and
keeps their estimators working on an output spanning thirty decades (on the
values, δ was 449,816). And its fractional factorial writes the levels into an
integer matrix, so a level of 0.2 is an `InexactError` there; the reference
case uses integer levels.

**Where it runs.** The worker's `gsa` message is `runDesign` with a design: the
coordinator builds the model once, as for a tornado, to learn the plan, sizes
the pool from the design's run count, and keeps the design for the analysis;
each slice draws the same design from the same seed. `gsa-table` reads the
runs for another output or reading. The page asks with `wantLabel` so the
answer arrives for the line on the chart, or for what a chart would open on where
there is none (`openedOn`, for a tornado and a sweep as well).

## A parameter sweep

`src/domain/sweep.js` says what a sweep is before anything is run -- which
values, of what, in which order -- and after it how the runs lie along an axis
and in a table. `src/ui/sweepdialog.js` is its two windows. The runs are a design
as a tornado's are: `sweepDesignFor` in `src/sim/probabilistic.js` lays the points
out, the pool that runs any design runs them (`runDesign`), and `sweepAnswer` in
the worker reads them. Such a design is no sample (`isSample`), so no event rolls
its dice and a table read whole per realisation is held at the model's own curve.

**Run 0 is the model itself**, and what every other run is set against. Where the
model's value lies between two of the row it is a point of the line and a row of
the table, and where it is one of them it is not put beside it (`layOut`).

**Any parameter can be swept**, with a distribution or without, so the plan is
the sweep's own and not `samplingPlan`'s. What there is comes from `variablesOf`,
which the optimiser asks as well, and `sweepInputs` puts *every index at once*
before the values of a parameter with several: a factor on each, since they have
no one value to be moved to.

**A value is written where a run reads it.** A run is of one scenario, and a
parameter's name leaves the scenario out (`slotLabel`), so a value given back
under that name has to have it put in again: `parameterNamed` in
`src/domain/edit.js` finds the parameter and the index a name stands for, with
`pinScenario`, and `takeValues` writes through it -- all of the values, or none
where one of the parameters is locked. The optimiser's **Update the parameters**
goes the same way.

**Which output the answer opens on.** The one `openedOn` names, if the input moves
it by a hundredth of its largest or more, or else another that it does
(`opensOn`): an endpoint, then what stands last in the list, and a flow only where
nothing else moves. How far an output goes is of its whole curves (`curvesApart`)
and not of a number read off them, since what a curve has sunk to below the
tolerances is anything at all.

**Level, and as good as level.** The solver chooses its steps for all of the
state together, so two runs that differ in an input an output has nothing to do
with still agree on it only as far as the tolerance. Over the examples such runs
were up to ten times the relative tolerance apart, which at a new model's 10⁻³ is
one part in a hundred (`unsureOf`), and drawn on an axis of its own that is a range
of mountains. A line that is one number to five figures (`LEVEL`) is said to be the
same at every value; one within `unsureOf` is drawn level, and said to move no more
than the solver's own steps can account for.

**The runs stay in the worker**, as a sample's do (`lastSweep`), and another
output or reading is a question to it, `sweep-table`. `questions` in
`src/ui/sensdialog.js` asks one at a time and, of several asked meanwhile, only the
last -- for the tornado, the sensitivity, *What drove it* and the distribution
too. No list is switched off while an answer is on its way: one that was, as its
choice was made, took the keyboard's place with it. Where the worker that had the
runs has ended, the answer is `gone`, and the window keeps what it has and says so
(`letGo`).

**What is drawn is planned first and painted last** (`planResponse`, `planCurves`):
a chart that is given its data before it stands on the page has no size to draw it
in. The curves over time are of one hue, from faint to strong as the value rises, beginning
where a line can be told from the surface in the theme at hand (`shades`). The
lines of a list's indices are looked up instead, by what each index has on the
Chart (`identityStyle`).

**No engine is asked.** None of the three has such a design, so the page sends
`engine: null` and the browser's own pool makes the runs, whichever engine is
chosen beside Run.

**What is kept with the model** is `simulation.sweep`: of each input its row as it
was typed, not the values it comes to. `setupFrom` begins the next one with it,
or with a parameter that is selected.

`test/sweep.js` holds the arithmetic, the runs against the model run with each
value written into it, and the worker's answers;
`resources/tests/site/test-chrome-kompartment-sweep.py` the windows.

## An empty dimension

A block indexed by a list with nothing enabled in it has **width zero**: no
slots, no values, nothing in the state vector. The first review made that a
`ValidationError` at the file gate, because the code generator walked an empty
array and threw `Cannot read properties of undefined` from inside itself,
naming nothing anybody could act on. Refusing it by name was better than
crashing.

It was still wrong, and the assessment models said so. model B has
five empty lists, four blocks carrying them -- `NearField.WPVolumeWaste`,
`NearField.WPVolumeMould` (parameters) and `NearField.PartsVolume`,
`NearField.WasteVolume` (expressions) -- and **not one of them is read by
anything**. They are waste types this calculation case does not have. Ecolego
runs that model; this tool refused it outright, over four blocks that hold
nothing and that nothing reads.

The fix is one line, in the one place per-index code is generated:

```js
function emitLoop(lines, space, dims, baseIndent, body) {
	if (!dims.length) { body([], '0', baseIndent); return; }
	if (dims.some((d) => space.size(d) === 0)) return;
	...
```

A loop over an empty dimension runs no iterations, so there is no code for it
to be. Generating the body anyway was the actual bug: a block of width zero has
no equations parsed for it either, so `a.asts[0]` was undefined.

What makes leaving it to the run safe is that **reaching into a block that
holds nothing is still refused**, by the rule that already governs reaching an
index you do not carry:

```
t: 'B' is indexed by 'L', which 't' is not indexed by and cannot reach.
```

A transfer into such a block, and an equation reading one, both stop there.
Only a flux wholly inside the empty dimension is silent, and that is a loop of
no iterations at both ends. `modelWarnings` says it in amber, on the block
rather than on the list, because a block that quietly holds nothing looks
exactly like one that is working.

## Differencing a Jacobian that has a pattern

A differenced Jacobian costs one evaluation of the model per column and, held
densely, `neq` squared numbers. At a few hundred states that is unremarkable.
At 16,244 it is fatal: three matrices of 264 million numbers each, and 16,244
evaluations of a 201,004-slot model, per Jacobian -- which is what model L
asked for the moment it first needed a differenced matrix, ten thousand years
into a hundred-thousand-year run, and the process died there every time,
inside a call that does not return.

The model already carries what is needed to avoid all of it. The analytic
Jacobian brings a **pattern**, so only `nnz` numbers are worth storing, and a
**colouring** of the columns -- groups within which no two columns share a
row -- so a whole group can be perturbed at once and separated afterwards by
which rows each column owns. The differencer in `ndf.js` uses both: for model
L that is 77,812 numbers and 54 evaluations in place of 792 million and
16,244. Checked against the dense routine on every bundled example that has an
analytic Jacobian, the two agree on every pattern entry.

Two guards sit beside it. A dense iteration matrix costs `8 · neq²` -- 2.1 GB
at 16,244 states -- so past a 256 MB budget it is not offered at all and the
solver says why instead of allocating until the tab dies. And a *singular
trial* factorisation does not condemn the sparse path for the whole run: the
trial is `I − 1e-3·J` at one instant, and a matrix that is singular there may
factorise perfectly well at every step the solver actually takes.

## The whole model, once per block

Unticking a checkbox in the Simulation panel took **321 ms** on a
600-compartment model, and the interface visibly rebuilt itself. The checkbox
was not the cause. Every edit cost that; a tick simply feels different from a
number field, because a tick should be instant.

A CPU profile of the click named it in one line:

```
  356 ms   45%  (idle)
  178 ms   23%  deriveBlockLists   indexlists.js:1001
   86 ms   11%  (program)
```

and the call path said why:

```
deriveBlockLists <- materialList <- materialDimensionName <- unitProblems
                 <- allUnitProblems <- modelWarnings <- rescanProblems
                 <- republish <- modelChanged
```

`allUnitProblems` calls `unitProblems` once per block. `unitProblems` asked for
the model's material dimension, which walks every index list -- and two of
those are *derived*, built fresh from every compartment and every transfer in
the model. So each of 1,350 blocks rebuilt a 1,200-entry list, and the whole
thing ran twice per edit: once for the warnings, once for the rail's info card.

**This is the second time.** The note on the parameter beside it says so:

> `known` is the set of every block's name, which the model-wide scan builds
> once and hands in: built here per block, it was the whole model walked once
> per block, and a second of every keystroke on a large one.

The same shape, through a different property. The fix is the same shape too --
`allUnitProblems` works the material dimension out once and hands it down.

| | scan of 300 blocks | of 1,200 |
|---|---|---|
| before | 18.0 ms | 100.5 ms |
| after | 4.0 ms | 13.8 ms |

and in the interface, on the 600-compartment model:

| | before | after |
|---|---|---|
| untick *Cannot go negative* | 321 ms | 120 ms |
| change *Rel. tolerance* | 261 ms | 110 ms |
| change a compartment's value | 190 ms | 96 ms |

**The test counts rather than times.** A ratio between two model sizes cannot
tell the two versions apart -- 3.5x against 5.6x over the same span, with too
much linear cost mixed in -- and a stopwatch measures the machine. But each
`indexLists()` reads `project.index_lists` exactly once, so a proxy over that
one key counts the rebuilds: **2 whatever the model's size** after the fix,
`2n + 2` before it, which on 400 compartments is 802 against 2. Nothing about
that depends on how fast anything runs.

**What was left was not the diagram.** Timed on the *Build* tab -- the earlier
figures were taken on the JSON tab, where the rail was not rendered at the
time, which hid the larger half -- an edit cost 206 ms, and a profile
attributed it:

```
  106 ms  renderRail        (of which 66 ms in draw, tree.js:78)
   80 ms  rescanProblems    (29 ms of it also in draw)
   24 ms  setProject        -- the diagram, the thing that looked expensive
```

The diagram was never the problem. The tree of every block in the model was,
and it was being built **twice for one edit**: `rescanProblems` ended with
`renderRail()`, and `republish` then called `renderEditorViews`, which calls it
again. Two changes, in that order:

- `rescanProblems({ rail: false })` from the edit path, since the render two
  lines below does it. The other two callers -- the JSON tab's Apply and
  opening a file -- scan *after* they render, because a model can arrive with
  something already wrong in it, and they keep the refresh. 206 ms to 125.
- `SOLVE_ONLY_SETTINGS`: `solver`, `rtol`, `abstol`, `non_negative`. An edit to
  one of those cannot move a block, a name, a value, a unit or a dimension, so
  the diagram, the matrix and the tree are already right and are not built
  again. The rail still is, because its info card shows the span and the
  solver. 125 ms to **31**.

| on a model of 1,350 blocks | before | after |
|---|---|---|
| untick *Cannot go negative* | 206 ms | **31 ms** |
| change *Rel. tolerance* | 217 ms | 25 ms |
| change a compartment's value | 207 ms | 115 ms |

The last row is the control: a value edit really can change what is drawn, so
it takes the whole path and gains only what the double render gave back.

**The list is deliberately four names long.** `time_unit` is a simulation
setting that re-derives every flux unit in the model; `scenario` changes which
value each indexed block reads; the span moves the saved-times warnings. Those
are edits to what is shown, whatever panel they are typed into. The test pins
both halves -- the four that are in, and five that must stay out.

What makes the skip safe rather than merely fast is that a simulation problem
is never about a block: `simulationProblems` returns `{key, message}` and
`marksByName` only marks what has a `where`. (Its row in the strip is a link all
the same: `goto: 'setting'` with the key, which `goToSetting` finds in the panel.) So a solver setting cannot change
a mark that the skipped views are the ones showing, and the test checks that
against the domain rather than asserting it.

Checked in a browser as well as timed: after a solver setting the tree still
holds its 240 rows and the diagram its 120 nodes, and after adding a
compartment both follow it -- 241 and 121, with the new block found in the
tree.


## A block that reads itself

`Head[top] * 2` at `mid` in the equations of `Head` itself is allowed, and the order
of the blocks says nothing of it: `orderAlgebraic` leaves a block out of its own
dependencies, and refuses it only where it reads itself by its bare name. What is
left is the order of its own values. The loops go through the lists as they stand,
and a value that is read before it is written is what the evaluation before left in
`X`: a number that hangs on how often the solver has called, or nought in the pass
that runs once.

`ownTurn` settles it when the layout is complete. The reads of each value are found
by the locator that the code will be written with. Where each is of a value earlier
in the block, there is nothing to do and the code is the same loops; the lists the
equation does not vary along are looped innermost there (`emitGroups`), which moves
no value before one it reads, since the equation at the index that is read is the
same one. Otherwise `a.turn` is an order with each value after those it reads, and
`emitByEquation` writes them one by one in it, for the values, for the Jacobian and
for `df/dp`, which share it. A ring is refused, by value: `Head[a] -> Head[b] ->
Head[a]`.

A condition is not looked into. `if(time > 5, Head[b], 3)` at `a` and `if(time > 5,
4, Head[a])` at `b` have no order that holds for a whole run, and are refused like
two blocks that read each other so.

`test/scopes.js` holds this and what a name means, on models made by chance: each
value, each derivative and each entry of the Jacobian against one worked out from the
equations by a reading of its own.

## Three passes, not one

The generated derivative used to be one straight line: work out every algebraic
block in dependency order, then assemble `out` from them. It is called two or
three times per step -- once for the predictor, once per Newton iteration --
and on the assessment models of one series almost none of what it recomputed had moved.

Counting what each block actually reaches, through its own emitted code and
then transitively through `readsAlg`:

| model | algebraic slots | constant | clock only | state |
|---|---|---|---|---|
| model A | 65,751 | 17,864 (27%) | 47,671 (73%) | **216** |
| model C | 128,479 | 5,359 (4%) | 122,904 (96%) | **216** |
| model L | 201,004 | 13,354 (7%) | 10,261 (5%) | 177,389 (88%) |

Two hundred and sixteen slots of sixty-five thousand depend on the state. The
rest is a function of time, and a stiff solver asks for the derivative
*repeatedly at one instant*: every Newton iteration of a step sits at the same
`t` with a different vector, and so does every colour of a differenced
Jacobian. All of it was being worked out again each time.

So the pass is emitted three times over instead of once:

- **once**, at the end of the build, for what reads neither the clock nor the
  state -- a transfer rate that is a parameter, an expression over parameters;
- **once per instant**, for what reads the clock (`ctx`, which covers `ctx.t`
  and `F.time.fn(ctx)` alike) or a lookup (`TAB[`, read at the clock), and
  nothing else;
- **every call**, for what reads the state (`y[`), a history (`MEM[`) or a
  far-field pathway (`FARF`) -- or anything that does.

The order matters and is free: a clock-only block can only read constant or
clock-only blocks, since reading a state-dependent one would make it
state-dependent, so running the three in that order keeps every block after the
ones it reads.

Measured, same machine, same process, the split switched off and on:

| model | steps | rejected | before | after | |
|---|---|---|---|---|---|
| model A | 838 | 43 | 28.0 s | 21.5 s | **1.30x** |
| model B | 1,375 | 167 | 52.3 s | 45.6 s | 1.15x |
| model C | 1,502 | 209 | 104.3 s | 87.8 s | 1.19x |
| model D | 1,466 | 148 | 160.6 s | 145.1 s | 1.11x |

**Every one takes the same steps and rejects the same steps**, and model A's
checksum over 8,131,752 state values is identical to the digit with the split
on and off. It is the same arithmetic in a different order of evaluation, not
an approximation.

**The first version of this was worth nothing, and the reason is worth
recording.** Sampling said 92% of model A's slots never move -- evaluated at three
times across the span and two perturbed states, they did not. But that is
"did not move at the five points tried", not "cannot move": a handful of
time-dependent switches (`switch_permafrost_pd`, `switch_transport`,
`Geosphere.travel_time`) are constant over much of the span and genuinely
time-dependent. The provable share is 27%, hoisting it measured 0.99x, and only
splitting the *moving* remainder by what it moves with found the 73%.

**A hazard that had to be found by asking what else writes `X`.** The tangent
shares it. `jvpSourceFor` works out each algebraic value and its derivative
together and writes the value into the same slot the derivative reads, so a
Jacobian evaluated at one instant leaves *its* numbers in the clock-only slots
while the cache goes on believing they hold the instant it filled them for.
Nothing about that is visible -- no error, no NaN, a wrong rate. With the
invalidation removed, `lookup-driver.json` gives -1,715,614 where it should
give -4,066,414. `jacobian.evaluate` is wrapped to invalidate, and a test fails
without it.

Three tests hold the whole thing up, because every part of it is the kind of
mistake that returns a plausible number rather than an error: that the constant
slots do not move under any clock or state, that the clock-only slots do not
move when only the state changes, and that a Jacobian at one instant does not
poison the derivative at another.

**What is left, and it is the larger half.** The Jacobian is the expensive call
-- 157.94 ms against 9.87 ms for a derivative, on model A -- and its tangent
recomputes the same algebra with the same structure, which is why model C gains
2.2x per derivative call and only 1.19x over a run. The same three-way split
applies to `jvpSourceFor`, and it has since been done: see *Less work per
call*.


## Solving a large model in sections

There is a second answer to a model too large to integrate in one piece, and it
is worth writing down what it is, because it is the obvious thing to reach for
next and it is not the right thing to build here.

**Batch solving.** Preparing a scenario cuts the states into
batches -- independently, or merging compartments, contaminants or decay
chains -- and the solve then runs the solver once per batch rather than once
for the model:

```
for each batch:
    map the batch's states onto the model's
    set up the solver
    solve
    mark the batch complete
```

There are two cuts, and a switch chooses between them. The independent one
walks the dependency graph in both directions and merges anything mutually
dependent, giving batches that cannot see each other at all. The other walks
backwards and sorts the batches: a batch may read one solved before it, never
one after. That second arrangement
is the downstream-only case, and the reading back is a recorder read, which
is a linear interpolation with a moving cursor:

```
between the two stored points either side of the time asked for,
take the straight line:   v0 + (t - t0)/(t1 - t0) * (v1 - v0)
```

Every batch therefore has its own solver times, which is why batch mode forces
the output grid -- the run switches to the specified times whenever it is on,
and the validator says so out loud: in batch mode the
output option has to be *produce specified output only*. The documentation
names the rest of the price too -- batch simulation can cost accuracy.

**And what it costs.** The setting next to it, *Minimum time between stored
data points*, exists because of the interpolation:

> This setting is only used when one batch depends upon the data of a previous
> batch. In this case, data for all (by the solver) accepted time points is
> stored during the simulation until no longer required. For very stiff
> problems the memory footprint can become very large.

That is the same failure this tool had just spent a day removing, arriving by a
different road: a stiff model in downstream mode holds every accepted step of
every batch anything still needs.

**Whether it would help here.** Two things have to be true. The system has to
come apart, and the pieces have to want different step sizes -- if every piece
is as stiff as the whole, solving them one at a time is the same work in more
calls, plus the interpolation error.

The first is true, comfortably. Taking the analytic Jacobian's own pattern and
running Tarjan over it:

| model | states | independent parts (largest) | SCCs (largest) |
|---|---|---|---|
| model L | 16,244 | 68 (89.7%) | 3,990 (0.7%) |
| model A | 22,842 | 32 (18.5%) | 108 (1.8%) |
| model B | 23,436 | 32 (18.5%) | 486 (1.8%) |
| model C | 31,212 | 32 (18.5%) | 108 (1.3%) |
| model G | 50,490 | 2,624 (16.9%) | 4,482 (0.9%) |
| model F | 55,728 | 32 (18.5%) | 108 (1.1%) |

No strongly connected component is more than 2% of any model. In block
triangular form these are thousands of small blocks in a long chain, which is
exactly the shape the technique wants -- in its *downstream* form, which is the
one the corpus uses. The fully independent split is weaker: model L's largest
disconnected part is 89.7% of it, so cutting that model into pieces that cannot
see each other leaves one piece that is almost the whole model.

The second looked false, and the first measurement of it was the wrong
measurement. Scoring each state by the Jacobian's own diagonal -- `1/|J_jj|` is
its time constant -- says stiffness is spread right through these models: 77%
of model L's states and 100% of model C's sit in a component holding a state
faster than ten years against a hundred-thousand-year span. But a stiff solver
is built to swallow stiffness. What decides this is not which states are stiff,
it is **which states set the step size**, and the NDF solver picks it from an infinity
norm over states, so at every step exactly one state chose it. Instrumenting
that norm on model B:

- **262 states of 23,436 -- 1.1% -- ever set the step.** Half the steps were set
  by 26 of them.
- 424 of the 486 blocks never set it once, and they hold 72% of the model.

Those 17,000 states are being carried at a step chosen for somebody else. To
put a number on it, each block's share of the same error norm says what step
*it* would have needed, through the solver's own growth formula, and covering the run at that step costs it `1/ratio` of a step
each time:

| model | states | coupled | in SCC blocks | in independent parts |
|---|---|---|---|---|
| model A | 22,842 | 19.4M state-steps | 7.4M — **2.6×** | 10.1M — **1.9×** |
| model D | 33,048 | 51.2M | 12.3M — **4.2×** | 23.7M — **2.2×** |
| model B | 23,436 | 33.7M | 5.6M — **6.0×** | 9.8M — **3.4×** |
| model C | 31,212 | 49.6M | 6.0M — **8.3×** | 17.4M — **2.8×** |

Two to eight times less arithmetic, on a cost model where a step costs what its
states cost -- charging neither the restart per block, which favours the whole,
nor the superlinear factorisation, which favours the split. And it is an
extrapolation rather than a simulation: each block's error is read off the
*coupled* trajectory, and a block solved alone would wander somewhere slightly
different.

The last two columns are the two modes, and the gap between them is what the
interpolation buys. The independent split is exact -- the parts cannot see each
other, so there is nothing to interpolate -- and it still carries a third to
three quarters of the win.

**Reading the coupling.** A stored trace is read by drawing a straight line
between two stored points, and that is the weakest part of the arrangement
rather than a necessary cost of splitting. The solver chose the gap between
those points to keep a *fifth-order* local error near the tolerance, so the
gap is long wherever the solution is smooth, and a chord across it answers to
`h^2 y''` and to nothing the tolerance controls. Measured against the difference-table
interpolant the NDF solver already uses for its own output and for locating
events:

| model | worst chord error | values off by more than `rtol` |
|---|---|---|
| model A | 2.1% | 10.4% |
| model B | 2.2% | 6.4% |
| model C | 2.0% | 6.4% |

One value in ten to one in sixteen is wrong by more than the tolerance the run
is working to, and the worst is twenty times it -- in all three models within a
hundred years of a start that runs to 102,000, which is where the transient is
and where blocks would be handing each other their fastest-moving values. So
the coupling must be read through the solver's continuous extension, not off
stored points. Every solver here already has one and already hands it around:
the difference-table interpolant in `ndf.js`, the free interpolant in
`dormand-prince.js` and the quadratic in `rosenbrock23.js`, all three passed
to `locateCrossing` as `denseAt`.

That also retires the constraint the whole technique is usually sold with. A
stored trace can only be read where it was stored, which is why Ecolego forces
the specified-times output option and asks the user to pin the output times; an
interpolant can be evaluated anywhere, so a downstream block queries its inputs
at whatever times its own stepping lands on and nobody has to pin anything.
What it costs instead is memory: a chord keeps one vector per step, the
interpolant needs `ynew`, `h`, `k` and `dif[0..k-1]` -- six at order five. The
answer to that is not to store the trajectory at all but to pull the upstream
solve forward on demand, which the per-step `onAccepted` hook already makes
possible.

**What the corpus asks for.** All eleven assessments of one series and both
L-series models ship with batch mode on, and every one of them takes the
second cut rather than the independent one; only model L merges decay chains.
So the models do use this --
in its downstream-with-interpolation form, on the machine Ecolego runs on,
against a native UMFPACK solver.

**And then the cost model turned out to be measuring the wrong half.**

Everything above charges a step by the states it carries. That is wrong here,
and timing one step says so:

| | states | algebraic slots | `dydt` | Jacobian | sparse LU |
|---|---|---|---|---|---|
| model A, whole | 22,842 | 65,751 | **9.87 ms** | 157.94 ms | 3.86 ms |
| its largest part | 4,230 | 26,767 | 2.80 ms | 41.98 ms | 1.22 ms |
| its smallest part | 423 | 18,793 | 1.06 ms | 10.40 ms | 0.04 ms |

The factorisation is not the expensive thing -- the derivative is, by 2.6 to
one -- and the derivative barely shrinks with the part. The smallest part holds
**1.9% of the states and costs 10.7% of a full derivative call**, because every
part contains all 423 compartments and needs all 881 transfer rates; only the
nuclide dimension narrows. Built all 32 ways, the states divide perfectly and
the algebra does not:

```
states:          22,842 over the parts against 22,842 whole   (1.00x)
algebraic slots: 620,868 over the parts against 65,751 whole  (9.44x)
```

Against 848 coupled steps and 12,177 summed over the parts, splitting model A as
it stands would run it **between 1.2x and 2.7x slower**, not 1.9x faster. The
state-steps were real; they were not what a step costs.

**What is actually worth doing is underneath both of them.** The algebra is
51% of a derivative call on model A and 59% on model C -- and most of it never
changes. Evaluating it at three times across the span and at two perturbed
states, and counting the slots that never moved:

| model | states | algebraic slots | never move |
|---|---|---|---|
| model A | 22,842 | 65,751 | **60,606 (92%)** |
| model C | 31,212 | 128,479 | 74,885 (58%) |
| model L | 16,244 | 201,004 | 133,563 (66%) |

Sixty thousand numbers worked out afresh on every one of two or three calls a
step, for eight hundred steps, each time giving what they gave before. That
observation went somewhere -- see *Three passes, not one*, which is built -- but
it did not rescue this. Most of that algebra turned out to be clock-dependent
rather than constant, and a part solved on its own steps at its own instants
recomputes its share at every one of them. The 9.44x duplication is a duplication
of work that has to happen somewhere; splitting the model multiplies the number
of instants it happens at.

**So this is not built, and on these models it should not be.** The partition
itself is -- `src/sim/partition.js`, which declines a model whose couplings it
cannot see rather than splitting one it should not. A part also builds as a
project in its own right with no new code generator: switch off the materials
that are not its, and `buildSystem` returns a system whose derivative matches
the whole model's on that part's states to **zero** relative difference, checked
on all 4,230 states of model A's ten-nuclide chain. Both are kept because they were
measured to be right and because the question will be asked again. What is
missing is a model where the sums come out the other way -- one whose cost sits
in the factorisation rather than the derivative, which is what the state-step
saving is a saving of.

## Solving the parts at once

The section above measured splitting as a way to do *less arithmetic*, and it
does not: a part's derivative costs far more than its share of the states,
because the algebra is not per material. That was the question for one core.
On several, what a run costs is the time until its **slowest** part is in, and
the parts' extra arithmetic is spent on cores that were idle. Model A's
largest part is 18.5% of its states and 28% of a derivative call: with a core
per part the run waits on about a quarter of the whole model's work per step,
plus a build per part. So the split is built after all -- `src/sim/split.js`,
decided per run by a setting, `simulation.split` (auto, always, never).

**The coordinator builds the whole model**, as it must: the parts are read off
its Jacobian, and its system is what every series is worked out from after the
solve. `splitJobs` turns the partition into *jobs*, sets of materials, because
a part is built by switching every other material off: parts that share a
material are merged, and a part with no material at all rides with the smallest
job, since switching materials off does not remove it -- it is in every job's
build and is taken from one. The jobs are packed onto the cores, and **each
core's share is one job**: its materials together, built once (`binJobs`).
Jobs that cannot reach each other can as well be solved together as apart,
and a build is what a part costs whatever its size -- a part of 1,032 of the
largest assessment's 55,728 states generated 7.6 million characters of code
against the whole model's 7.7 million -- so a worker that built each of its
jobs in turn spent most of its time building: 32 builds for 9 workers there
(no longer so: see *Parts solved apart* below).
Each share goes to a worker as the model's text and a list of materials; the
worker switches the others off (`partModel`), builds, solves on the output
grid, and sends its states back named (`stateKeys`: block, index, and for a far
field the cell), and is closed as soon as it has. `assembleParts` files every
state from the share that owns it into the whole model's vector, and the result is a
`Results` of the whole model's own system -- nothing downstream knows it was
split. The check above, that a part's derivative is the whole model's on its
states to zero difference, is now a test, on every job of the bundled
four-nuclide model.

**A block's entries are filed once a build.** What a block holds at an index
tuple is the most specific entry's value -- the entry naming the most lists,
the first of those naming as many -- or the block's own. The builder asks it at
every tuple of every block, and each answer used to look at every entry of the
block: time quadratic in the entries of a block that has one for each of its
indices, which a large model's blocks often do. On the largest assessment that
was two thirds of a part's build. The builder, the runner and the local
sensitivities now make a reader for each block and key (`valueReader` and
`holderReader` in `src/domain/project.js`). At its first ask it files the
entries holding the key by the lists they name, in nested maps from index name
to the first entry naming it, so a tuple costs a lookup for each set of lists
named. The rule is the same: `test/run.js` compares the readers with the pass
over every entry on 1,500 made-up blocks, with numbers, NaN, missing lists and
lists named like an object's own properties among them, and catches five of
six deliberate faults; the sixth only tries the sets in another order, which
gives the same answers more slowly. The
assessment's builds, whole and in its 32 parts, gave the same generated code,
parameter vector, start state and layout as before. A part took 0.67 s to
build where it took 2.7, and the whole model 2.2 s where it took 4.3.

**Parts solved apart, once a whole solve is timed.** A bin takes at least the
steps its stiffest part needs, and often more, and every part in it takes all
of them. While a part's build cost what the whole model's did that was the
price of building once; filed entries brought a part's build to under a
second. So once a whole solve of a model has been timed here, an **auto**
split solves each part apart (`apart`, `planSplit` in `src/sim/split.js`): the
workers take the parts one after another, the largest first, as soon as each
is free (`solveInTurn` in `src/worker/sim-worker.js`), up to `PARTS_A_WORKER`
(16) a worker, past which the parts are packed by their states as before, and
on as many as six workers (`MOST_APART_WORKERS`) where shares stop at four. Not
before a whole solve is timed, since the whole is estimated from the split's
own times until then (`wholeSolveMs`) and parts apart take fewer steps than it
does; not under **always**, which keeps a share per core; and not for a sample
solved in parts, whose workers keep their bin built from one realisation to the
next (`apart: false` in `splitDesignFor`). A realisation replayed is solved
apart as a run is. The C++ engine decides alike (`plan_split`), and the Julia
and Python engines where the builds are expected to pay for themselves (*Each
part apart on the Julia engine*, below).

The progress of parts taken in turn has no single clock: a part not yet
started is at the start, and the slowest part's clock would hold the page's
bar there until the last part began, so a split solved apart says how far it
has got by the fraction of the work done, each part weighed by its states, and
no clock (`postSplitProgress`). The engines say it alike (`run_split`): the
fraction so weighed, and NaN for the clock, which goes to the page as `null` --
C++'s and Julia's writers of JSON make it that, and Python's service says it
so. C++ and Python gave the slowest part's clock until they were compared with
this. On four made-up models of 16 to 32 parts, each part's reports timed alone
and the threads' taking of the parts reckoned from them, the page's bar then
stood still for 70 to 98 % of the run on four threads and on ten, where it now
stands still for 10 to 22 % at the longest; counting the output times each part
has passed, in place of its share of the span, is no better on the whole. The
account a run brings back says that its parts were solved apart (`apart`), from
which the page words the tooltip of *split* in the status line (`splitDetail`).
The pace a split keeps for a whole solve tried beside it (`behindSplit`) is
still the slowest part's clock, which is finite once every part has started.

Measured in Chrome on the assessment's model of 332,575 states, its 32
parts on four cores, the page's own worker, the two ways alternated over two
rounds while other programs kept four to five of the machine's ten cores busy:
the split took 38.1 and 37.1 s solved apart, where its bins took 58.0 and
55.3 s, and the run 41.7 and 40.8 s against 61.2 and 58.5. Taking the parts as
workers come free also balances the work better than packing it by states
does. On four workers the split was held by its total work: some 150 s of
building and solving over four is about the 37 s it took, where the largest
part, the uranium chain, took 26 s alone. So the ceiling for parts apart was
measured again, on a copy with the ceiling at eight, two rounds, the order
turned round, other programs on two to three cores:

| workers | split | the parts' solves, summed | the chain's solve |
|---|---|---|---|
| 4 | 33.6 and 34.1 s | 110 and 111 s | 23.9 s |
| 6 | 26.4 and 28.9 s | 119 and 128 s | 24.6 and 26.9 s |
| 8 | 29.8 and 30.6 s | 142 and 152 s | 27.8 and 28.3 s |

Each worker more slows every part a little, the memory system being shared;
on six the split is mostly the chain, and on eight the slowing outweighs the
worker gained. With the ceiling at six, the page's own code took the split in
26.2 and 25.8 s on the cores it takes by default, where held to four it took
32.7 and 32.4 s (the run 29.9 and 29.3 s against 36.1 and 35.8; other programs
on one to two and a half cores). Measured on one machine, with eight cores of
the fast kind: on one with fewer, a worker past them lands on a slow core, and
may take the chain.

Solved apart, a part's small states are held to the tolerances at the steps
that part alone needs. On the same assessment, with rtol and abstol both 1e-3,
every series that rises above 10 agreed with a whole solve within about 1 %,
as in bins; but a compartment that holds at most 0.23 Bq and empties within a few
years came out 30 % of that off at one output time, where a bin had it within
0.03 % of a part solved alone at rtol 1e-6, and a whole solve within 0.08 %. A
weight of max(|y|, abstol/rtol) = 1 allows it about 1e-3 a step: alone, its part
took steps of 0.4 to 1.2 years through the emptying, which its exact solution
finishes in about nine, and the error added up. The C++ engine, which solves a
timed model's parts apart too, gives the same number to the digit. The Guide
says what *within the tolerance* means for a split.

`resources/tests/site/test-chrome-kompartment-split-apart.py` runs the page's
own worker on the biosphere example's four parts on two cores with a record of
a timed whole solve: the run says it was split apart and lists its parts, its
progress carries no clock and never falls back, every series is the whole
solve's within a ten-thousandth of its peak, **always** keeps a share per core,
and a realisation replayed apart is the realisation solved whole. `test/run.js`
holds when the planner solves apart and when not.

**The parts filed a row at a time.** Timed thread by thread in Chrome on the
assessment's model, its 32 parts apart on six workers, a split run spent 1.5 s
after its last part was back, all of it on the coordinator: 0.8 s filing the
parts' states into the whole run, then listing the run's outputs (0.35 s) and
packing them for the page (0.16 s). `assembleParts` filed a part at a time,
each part into every one of the run's 429 rows, so its 32 parts went over the
run's 1.1 GB 32 times. It now works out where each part's states go first and
fills the run a row at a time, every part into the row while it is in the
cache. Alternated with the old code over three rounds, other programs on two to
two and a half cores, a run took 0.5 s less beyond its parts (3.0 s against 3.4
to 3.7), and its outputs, its account and 3,000 of its series came out the same
to the bit, split in bins and apart. Filing each part as it came back, while the
others were still being solved, and listing the outputs meanwhile, saved more,
1.6 s, but held the whole run from the first part back, while the part workers
still held 1.3 to 2.3 GB of their own: the coordinator held about 0.7 GB more
through the split, and the tab's peak went from 2.9 to 3.7 GB in a run of each,
so it was left. `test/run.js` checks every state against its own part's, to the
bit, and the run's account against the parts' order.

**The outputs listed while the parts solve.** Profiled again in Chrome on the
assessment, a split run spent 1.15 s after its last part was back (medians of
six runs): the merge 0.46 s, listing the run's outputs 0.39
(`results.outputs()`, 689,229 of them), packing them for the page 0.16
(`packPayload`), and 0.14 for the rest of the payload, its post and the page's
unpacking. Neither the list nor its packing reads the run's states -- a
constant's value is the system's (`constantOf`) -- and the worker splitting the
run only waits on its parts meanwhile, so it now lists and packs them while the
parts solve (`listMeanwhile` in `src/worker/sim-worker.js`): `outputsOf` a block
at a time (`outputBlocks` in `src/sim/runner.js`), each output as the payload
lists it (`payloadOutput`), and packed as `packOutputs` packs it (`outputPacker`
in `src/sim/byblock.js`), giving way every 10 ms (`LIST_SLICE_MS`) so that a
part back meanwhile is sent its next job without waiting, and no longer once the
last part is back. The run takes both ready (`donePayload`'s `byBlock`), and so
does a realisation replayed in its parts; a list that cannot be packed goes
whole, and a list that fails, or a split that fails, leaves the run to list them
after, as before. The assessment's list and its packing, and every bundled
example's, are the same byte for byte made so as made after. Alternated with the
code before over six rounds in Chrome, each side in a tab of its own, other
programs on about one core, a first run took 20.18 to 20.52 s where it took
20.56 to 21.15 (0.45 s less, the median of the pairs, which ranged from 0.04 to
0.91), and a run again 19.08 to 19.65 where it took 19.75 to 19.98 (0.49 s less;
0.10 to 0.75), every run the same to the bit. Measured thread by thread, the
worker's heap held 0.78 GB at most in a run again, where it held 0.72, the new
list beside the run before's, and nothing else changed. Filing each part into
the run as it came back was tried again, now with each part's states given back
as soon as it was filed (see *The parts filed a row at a time*): it took about
0.4 s more off a run, but made the run's rows at the first part back, while the
part workers held the most, and the tab's peak rose by 0.4 to 0.5 GB on the
assessment: 3.83 to 3.85 GB on a first run where it was 3.31 to 3.38, and 5.20
to 5.50 on a run again where it was 4.75 to 5.13. So the merge is still made
once the last part is back. `test/run.js` runs the worker's own `listMeanwhile`
on the examples -- the lists the run would make after, to the byte, giving way
between blocks until the last part is back and not after, nothing where it is
given up, a list that cannot be packed going whole and one that fails left to
the run -- and holds that a run and a replay take the list ready, and give it up
where their split fails. Of 12 deliberate faults the tests catch 11; the one
missed takes a derived value's unit from the last output of the name it reads
rather than the first, which are the same output: no two outputs share a label.

**The run before given back at the merge.** The page keeps one worker for its
runs, and a run of the assessment's model again held the run before (`last`, 1.4
GB with its outputs) through the new run's parts (1.1 GB) and the rows its merge
allocates (1.1 GB): 4.0 GB in that worker at the merge, where a first run
reaches 2.6. A Chrome tab holds about 15.5 GB of such buffers across all its
workers -- three workers took 5 GB each, and a fourth found room for 0.5 before
"Array buffer allocation failed" -- and garbage not yet collected counts, of
which a split's parts leave much. In a long test session, with other
experimental code run in the same tab, the merge did fail so three times, and
the model was solved whole instead, in 215 to 224 s where it takes 24; in a
fresh browser it did not in 17 runs again, so the room left depends on what the
tab has been through. Letting go of the run before is not enough, since an array
let go of is freed only when a collection comes round: the worker still reached
4.0 GB. So it now gives the run before back at the merge (`letLastGo` in
`src/worker/sim-worker.js`), its states' buffers detached (`giveBack`,
`transfer(0)`, which frees a buffer at once), and gives back the parts' own
states as soon as they are filed. Until the merge the run before stays, and the
page can ask for its series while the parts are solved, when the worker has
nothing else to do; a run solved whole lets it go before its solve, through
which the worker could not answer anyway; a replayed realisation does the same;
a run an engine holds keeps its states there. Asked for after, the run before is
answered with nothing, as a replaced run always was -- and where the new run
then fails, which leaves the old one on the page, its series can no longer be
had: run it again. Measured on that model, the worker at a second run's merge
held 2.73 GB where it held 4.04, and 1.45 GB after a run where it held 2.6, the
states and times as before. `test/run.js` holds where the worker lets go and
gives back.

**Parts started while the whole model is built.** The split run's timeline put
1.8 s before the first part was sent: the coordinator built the whole model
(1.47 s) to read the split off its Jacobian, and only then started the part
workers, which built their own parts -- the chain's in another 1.4 s -- before
they solved anything. The page keeps one worker for its runs, so that worker
remembers how the last run it split was divided (`lastDivision`), and a run of
the same model -- by its name, its materials and which are on, its solve
settings, its split setting and the cores it is given (`divisionKey`) -- starts
its parts on that division as soon as the model is read (`partsAhead` in
`src/worker/sim-worker.js`), so that they build while the coordinator builds: on
all its workers but one (`AHEAD_HELD_BACK`), whose place the coordinator's build
takes, so that no more models are built at once than before; that one starts
once the run goes on with the others, and takes the next job left (`holdBack`
and `more()` in `solveInTurn`). Chrome starts a worker's own workers only while
that worker waits, not during a build, which is one long synchronous call, so
the run waits until each part says it is running (`part-started`): a fifth of a
second or so, and never more than a second (`AHEAD_START_MS`). The parts are
sent the model's text and their materials as before, but not the far-field
layers, which are the whole model's: a part waits for them once built
(`part-layers`), and they are sent as soon as the coordinator's build lays them
out, before it plans (now from inside the build: *Their layers from inside the
build*, below). The parts are kept where the plan starts the same jobs,
each with the same materials, on as many workers, sent the same text
(`sameDivision`), and the layers the split lays out are those sent
(`sameLayers`); the jobs not yet started then go with their layers, and the
run's account and its log say so, and how many workers started early
(`stats.split.ahead`). Where not, or where a whole solve comes first to compare,
they are let go and the run goes on as it would have. Either way its states are
those it would have had, to the bit. A division is used once, and kept only from
a split that worked; the first run of a model in a worker, and the first after a
Stop, which replaces the worker, started nothing early, until the browser kept
the division too (below). A Stop during the build
reaches the early parts only when the page ends this worker, which ends them: in
Chrome, a worker ended in the middle of a long loop took its own worker with it
1.9 s later, and an idle one at once. On the assessment in Chrome, split on six
workers by the page's own code, in six rounds alternated, each in a fresh tab, a
run again took 19.67 to 20.21 s where it took 20.55 to 21.49 (0.84 s less, the
median of the pairs, which ranged from 0.56 to 1.55), a first run as long as
before, and Chrome's own CPU the same, 150 to 155 s a run; every run's outputs,
account, times, balance and 3,000 of its series were the same to the bit, in the
same 37,204 steps. With every worker started early, the pairs had come to 0.58
to 1.34 s less. Run sixteen times in one page it did not fail, and Chrome's
memory at the start of a run held at 5.8 to 6.9 GB. A tab that loaded the page
again and again, running the model twice each time, ran out of memory at the
twelfth run, with this code and the code before it alike: Chrome keeps each page
left behind, with its worker and the run it holds, for the Back button (its
back/forward cache), so its memory at the start of a run climbed from 1.2 to 12
GB; with that cache off, the same sixteen runs held at 4.7 to 6.5 GB. A first
version also built the model without its Jacobian, more than half of a build, to
send the layers sooner. It was no quicker, and it did not last: run again and
again in a fresh tab, the fifth run took 122 s and the sixth did not finish,
where the code before it ran eight in a row at 20.7 to 21.2 s and this one eight
at 19.6 to 20.0. Building twice while six parts build seems to fill the room for
machine code that the page and its workers share (*And so does the room for
machine code*), so the coordinator builds once.
`resources/tests/site/test-chrome-kompartment-split-apart.py` runs a model again
in the same worker: its parts started ahead and the same series to the bit; the
model divided otherwise -- a decay pair added, which nothing read before the
build shows -- lets them go and is the same to the bit as in a fresh worker; the
far-field example, three parts on two cores, has one part started before the
layers are known, which waits for them, and two after; and a run its plan does
not split lets them go, with no worker of theirs left, and leaves no division to
the next. `test/run.js` holds that the layers laid out before the plan are those
the split lays out after it, and where the worker starts, waits on, keeps and
lets go of the parts; and it runs `solveInTurn` itself on workers of its own:
one held back and started when asked, on the next job left, never all held back,
none for no jobs, and none started once the split has failed or been given up.
Of 26 deliberate faults the tests catch 25; the one missed, workers let go
without being closed, does no harm, since `solveInTurn` closes a worker as soon
as its job is given up.

**Their layers from inside the build, and a division the browser keeps.**
Profiled again after the parts were started ahead, a run again's early parts
waited for the far-field layers, sent once the coordinator's build was over,
though they are worked out from the model at its start, which the build has
well before df/dy is made: on the assessment's trial in Node, at 0.79 s of a
1.9 s build. `buildSystem` now takes `beforeJacobian(model)`, handed the model
as soon as it can be worked out -- its far-field layout and index space, its
paths, its initial state and its algebra -- before df/dy is made, and the worker
sends the layers from it (`sendLayers` in the run handler), or else once the
build is over, as before; the time that takes is not the build's (`layersMs`).
Its recorders are not primed there: where a path's settings read one, the
layers handed over are not those the split lays out after the plan, and
`sameLayers` lets the parts go, as it lets any other layers go. Whatever working
the model out leaves is put back -- `X`, the clock and its caches -- and the
paths on cells, which lay out their layers and keep their rates at the first
value asked of them, and which nothing has asked before, are restarted as a run
restarts them (`restartPaths`): the build's own probe of df/dy lays them out
again from its own values, but a build without df/dy would have kept layers
laid out from unprimed recorders for whatever reads the system before a run, as
a split's results are made from it. A path worked out semi-analytically keeps
only what it works out at an instant from the history it holds, which nothing
there changes, and works it out again once the history moves. The system built
so is the same: its df/dy, the values it gives before a run and the run itself,
to the bit, on every example, on the trial, and on the far-field example with a
semi-analytical path beside its path on cells, with its travel time read off a
snapshot, and with one that follows the clock, with df/dy and without. The paths'
restart shows only where the system is first asked at another instant, nothing
primed, and the path's settings follow the clock: every run and every split
primes its recorders first, and the first pass of that lays the layers out from
recorders that read as they read before priming, as they did in the hook. `X`
and the context's time put back show nowhere -- every reader works out again what
it reads -- and are put back all the same.

The worker's `lastDivision` goes with the worker, so a model's first run in a
page opened again, or after a Stop, started nothing early. The browser now keeps
the division of each model's last split that worked beside its split times
(`keepDivision` in `src/ui/splittimes.js`, under `kompartment.divisions`, at
most `MOST_RECORDS`, the least recently run let go first), under the short name
of its `divisionKey`, and in numbers only: each job's materials by their place
among the model's (`materialNames`: its nuclides, then the indices of its lists
of materials, each name once), each job's states, and the workers
(`divisionToKeep`); the assessment's, 32 parts of 53 materials on six workers,
comes to 411 bytes. Every run says what to keep
(`division` in its payload): the division of a split that worked, else null,
which lets go of the one kept, as the worker lets go of its own. The page keeps
it whether it was in sight or not, since it is no timing (`keepTimed`), and
sends them all with every run (`splitKnowledge`). `partsAhead` takes the
worker's own where it is this model's, else the one kept (`keptDivision`),
refused where it cannot be this model's: a job with no materials, a number past
them, a material in two jobs, workers fewer than one or more than the jobs.
Kept or not, a division only says where the parts start: `sameDivision` and
`sameLayers` decide, as before, whether the run goes on with them, so a run's
states are those it would have had either way. The run's account and its log
say which it was (`kept`). Timed on the assessment in Chrome, split on six
workers by the page's own code, against the code before and against the kept
division alone, its layers sent once the build is over, in six rounds rotated,
each first run in a tab of its own, other programs on about one core: a first
run took 18.88 to 19.37 s where it took 20.15 to 20.50 (1.20 s less, the median
of the rounds, which ranged from 0.82 to 1.56), 0.81 s of it from the division
kept (0.72 to 0.99) and 0.40 from the layers sent from inside the build (0.02 to
0.59); a run again took 18.86 to 19.17 s where it took 19.04 to 19.70 (0.21 s
less; 0.04 to 0.69), and 0.36 s less than with its layers sent after the build
(0.21 to 0.63). Every run's outputs, account, times, balance and 3,000 of its
series were the same to the bit, Chrome's own CPU came to 151 to 155 s a run on
all three, and the tab's peak was the same. The layers sent early set the parts
already built solving beside the whole model's df/dy, where they waited before,
and the coordinator's own time outside the parts grew by about a quarter of a
second: with cores to spare that is more than paid back. With other programs on
about two cores, alternated with the code before over four rounds, the
differences were lost in the noise -- a run again from 1.39 s less to 1.39 s
more, a first run from 0.56 s less to 0.90 more -- as the runs of the code
before were among themselves. `test/run.js` builds the far-field example
and those three with the model handed over and without, with df/dy and without:
the same df/dy, the same values and derivative before a run, from the start or
asked first at the last row, and the same run, to the bit; it
runs the worker's own numbering, keeping and reading back of a division on the
example's plan, and fifteen kinds of what must be refused; and the browser's
list. The Chrome split-apart test hands a fresh worker the division a run left:
its parts start on it and it is the same to the bit; another model's, or one
that makes no sense, is not taken; the model divided otherwise under the same
name lets them go and leaves its own; and the far-field example, its layers
sent from inside the build, is the same to the bit. Of 23 deliberate faults the
tests catch 22. The one missed numbers the materials with the lists before the
nuclides, which on the far-field example is the same numbering; a division kept
under an older numbering would read back as another division, which
`sameDivision` lets go. Three of those caught -- `X` or the context's time not
put back, and the semi-analytical paths restarted too -- only the tests' reading
of the code sees, since none changes a value: a semi-analytical path prepares
itself again when asked.

**Runs let go as the page is left.** Chrome keeps a page left for another in its
tab, to go back to (its back/forward cache), frozen with its workers and
everything they hold, and the pages of a site in one tab share one process. Run
in the page itself on the assessment, in a fresh Chrome, the page's own heap
held 0.24 GB after a run and grew by 0.17 GB with each page left behind it,
which shares it, and each page left kept its worker's 0.41 GB of heap and 1.15
GB of buffers, and the 0.05 and 0.05 GB of the worker that works out the values
at the start. Opened again from another page of the site each time and run once
-- a reader going between the site's tools, not using Back -- Chrome held 5.1,
6.9 and 7.4 GB once each page was left, and the tab crashed during the fourth
run. So `letRunsGo` in `src/ui/app.js`, on `pagehide` with `persisted`, ends
every worker that holds a run: the page's own, with a run still going stopped as
Stop stops it but at once (`cancelSimulation`'s `leaving`) -- a hidden page runs
no timers, and the worker would wait out Stop's moment frozen with all it holds
-- the scenarios' beside it, the runs' kept or opened beside, and the careful
run of a check (`stopCheck`). A worker whose own workers are solving, a
sample's, took a second or two to end, the page already away. Their results stay
on screen, `detached` with why (`LEFT`), so that a series not drawn before, a
save or a keep is refused with the reason and what brings it back
(`sayDetached`, whose line for a run beside, said after the run on show's, says
both); what waited on their series is told at once (`letGoOf`), and so are a
save the page's worker was writing out and a search it was making; the engines
are told to let go of the page's runs (`forgetEngineClient`), as when the page
closes, since the page no longer holds a worker to ask them about those runs;
and on `pageshow` the page says what went. The page itself stays in the cache,
with its model and everything drawn, its undo history included, which a draft
does not have. The worker of the values at the start is kept: it holds the
model built and no run, and ended, the lines it fills under a large model's
boxes would go blank, its cost being over their budget. A run or a sample still
going is stopped, where before it went on once the page came back. Measured so,
Chrome held 4.0, 4.4, 6.7, 7.1, 6.6, 6.5, 7.4 and 7.2 GB once each of eight
pages was left, the page's heap held at 0.77 GB from the fourth on, three pages
left behind being as many as Chrome kept, and no run failed.
`resources/tests/site/test-chrome-kompartment-page-left.py` leaves the page and
goes back by Back, after a run with a scenario beside it and the run kept, and
during a sample of the far-field example, and reads the workers off Chrome's own
list of its targets: DevTools lets go of a page's workers as it goes into the
cache and does not take them up again. The code before this fails 10 of its 33
checks, and of 12 deliberate faults the test catches 10. `test/run.js`, which
holds Stop's `leaving` and the engines told, catches the two it misses: a run
going stopped after Stop's moment, and stopped as Stop stops it. Left during a
sample, those show only now and then, since a sample's worker answers Stop's
cancel at once, and a page that hears the answer before it is frozen ends the
worker either way.

**Two things the real models taught it.** An equation may pin a material by
name -- a coefficient read at carbon-14 for every nuclide, `k[C-14]` -- and a
job with carbon-14 switched off does not build. The pin is safe to honour -- what it reads cannot
depend on a state, or the two jobs would be one part -- so `buildPart` switches
the pinned material back on in that job's build and tries again; its states are
integrated there for nothing and not kept. And switching off the only isotope
of an element dropped the element from the derived list, so an entry keyed by
it named an index the list did not have and the model refused to load -- which
switching that isotope off in the Index lists tab did too, before any of this.
`deriveElements` now keeps such an element, switched off, and its entries lie
dormant like any other switched-off index's.

**A far-field path's layers are the whole model's.** Matched layers are laid
out from every nuclide on the path at once -- the shallowest penetration, the
fastest decay -- and a job holds only its own materials, so a job left to lay
them out itself solved another path: an I-129 tracer beside the far-field
example's U-238 chain got a first layer of 12 mm where the whole model's is
3.6 mm, and its release came back 3.4e-4 of the peak off the whole solve. The
coordinator therefore lays the layers out from the build it planned on, at the
start, as a run would (`wholeLayers`), and hands them to every job with its
materials; a job's run holds them (`run(…, { layers })` → `system.pinLayers` →
`FarfPath.pinLayers`, which `restart` keeps), so every job solves the whole
model's path, and the split agrees with the whole solve to 8e-9 of the peak.
Combinations of a path's other dimensions are matched by their index names
(`layerKey`), not by position. Any run not handed layers lets go of those a
reused system was given. The Python package does the same (`whole_layers`,
`pin_layers`), and a compiled part takes the held layers into its work array as
it takes any laid out.

**Refused, whatever the setting**, where the partition cannot be trusted (a
delay, a snapshot or an event, as above), where the output is the solver's own
steps (every part's differ), for the SciPy solvers, for one core, and where
nested workers are not available. **Refused after the fact** -- solved whole
instead, and the log says why -- when the parts come back on different times
(a part whose blocks carry a switch time the others do not) or a state is not
carried by any part. A disruptive event's jumps are not in the Jacobian, and
need not be: a jump moves a share of a state into the same index of another
block, or a package failure into the block the release is already transferred
to, so it joins nothing the derivative does not.

**Memory decides how many workers, as well as the cores.** Every worker of a
page is a thread of its process, and in Chromium every JavaScript heap in one
process shares one reservation of about 4 GB, whatever the machine has:
measured with workers that only hold memory, eight of 450 MB were fine in
Chrome 153 and Edge 154, ten crashed, and five of 800 MB crashed at about
3.6 GB between them. Past it the engine takes the whole renderer down, so the
fallback to a whole solve never gets to run. On the largest imported
assessment each part's worker held 195 to 309 MB of heap (two bytes per
character of model text, about 35 per character of generated code) and, in its
compilers, about 0.8 GB more of the machine's memory: a PC reporting 20 threads
started 19 workers and lost the tab 16 s in, and nine needed 10 GB. Brave never
split that model at all, because it reports four cores. `partWorkerCap` works
out how many fit -- the heap's 3 GB less three workers' worth for the page and
the coordinator, half of `navigator.deviceMemory` for the rest, and no more than
four -- from the model's text and the whole build's code, once a split is on
the cards, and `planSplit` plans on no more (`memoryCap`) and says so. A part's
worker drops the text once parsed and the parse once built, and the
coordinator drops its copy once every worker has one.

**And so does the room for machine code.** Every worker turns the code it
runs into machine code of its own, and a browser has only so much room for
that in one process, shared by the page and all its workers, with nothing to
say when it is full. What happens instead is that the workers stop getting
on. Measured on an Apple M1 Max on an assessment model of 315,085 states,
whose build generated 5.4 million characters for the passes a solve runs,
over 300 years -- 15.5 s whole in Chrome 158 and 15.6 s in Safari 27.2:

| part workers | Chrome | Safari |
|---|---|---|
| 2 | 12.8 s | 87 s |
| 3 | 18.3 s | 60 s |
| 4 | 34 to 46 s | 76 s |

A trace of the four in Chrome showed each worker running some seven hundred
full collections in forty seconds -- V8's reason for each, "background
allocation failure", a compiler thread that found no room; each freed nothing
(127 MB before, 127 MB after) and cost about 33 ms, twenty-odd seconds of
every worker's forty -- beside two hundred seconds of optimising compilation
between them. Safari's workers got a tenth of the work done in the time. V8
held 55 MB of machine code per worker for that model. Node, whose workers
each have room of their own, ran the same four parts side by side in 6.8 s
each, against 4.2 to 5.3 s one at a time.

The cure is at the other end: the generated code is now compiled from a
fraction of its length (*Folding the generated code*), 0.3 million characters
and 6 MB of machine code a worker for that model, and its four workers take
7.0 s in Chrome. Over 3,000 years they take 30 s against 116 s whole, and in
Safari 29 s against 95 s. Over 300 years Safari's four are no quicker than its
whole solve (about 11 s each): most times one or two of the four parts take
two to three times as long as the others there, at full speed on their cores
-- which a plain loop in four workers does not show, so it is the engine
getting four copies of the same code going at once and not the machine -- and
over a long run it washes out. What a model of this kind gains is therefore
measured rather than assumed: see **Auto** below.

For a model whose code does not fold, `partWorkerCap` counts: the workers'
compiled code together may come to `CODE_AREA_CHARS`, 6 million characters
(`compiledChars`, the passes a solve runs as they were compiled). From the
table, 2 × 5.4 million was too much for Safari and 3 × 5.4 million for Chrome;
4 × 2.3 million -- the same model with its tangent left unfolded -- ran as it
should in Chrome, and 2 × 2.3 million in Safari.

**And past four workers, they slow each other down.** The parts' sparse solves
are bound by the machine's memory system rather than its cores, and every
worker carries its own copy of the generated code. On a ten-core Apple M1 Max,
one part of a made-up model of 16 independent chains (28,800 states, 0.16
million characters of code) took 1.2× as long when four Node processes solved
it at once and 1.7× when eight did, and a large imported assessment's part,
with thirty times the code, took several times as long on eight -- in separate
processes as in the workers of one Chrome tab, so it is the machine and not
the browser. That
assessment's split ran slower on eight workers in Chrome than its whole solve,
and quickest on four; nothing measured gained more than a tenth from eight over
four (the made-up model's split, 1.6 s against 1.8 s). So `MOST_PART_WORKERS`
is four. The memory seldom holds the count lower on a desktop now: Chrome 154
reports `navigator.deviceMemory` as 32 on a 64 GB Mac, where older versions
capped it at 8.

**Auto** predicts with the measured shape of the cost: a share pays `0.12 +
0.88 × its share of the states` of a whole derivative call -- the shared work
once, since it is one build -- and half of a whole build (`PART_BUILD`), shares
are packed onto the cores largest first, and each worker costs a start.
What it assumes -- that the largest part needs every step the whole model takes
-- is the pessimistic end: a part answers to its own states, and on the
assessments it has been measured on it needed markedly fewer, so splits ran
well ahead of the prediction. The thresholds reflect that: from 2,000 states and
a 1.6× promise before a model has been timed, 1.2× and a 1.5 s solve after.
The parts agree with a whole solve to within the tolerance, not to the last
digit, so the setting is in the integration fingerprint.

**Once a model has been split, what was timed decides -- both ways of solving
it, each for real.** It used to be the split's wall time against a whole
solve worked out from the split's own bins (`wholeSolveMs`), and an estimate
made from the thing it is judging cannot find the thing out: the model above,
its four workers starved of room for their code, split in 990 s in a browser
and was put at "2.3× a whole solve" -- of a model Node solves whole in 286 s --
and so it was split again, and the next time. Now a model is remembered by
what each way was timed to take (`timesAfter`, `knownFrom` in
`src/sim/split.js`), under a short name of its state layout and of the
simulation settings a solve's cost follows (`solveSettingsKey`: 300 years say
little about 100,000). With a whole solve and a split both timed, `planSplit`
is handed the gain that was measured. With the whole alone it predicts. With
the split alone, the next run starts whole (`compareDue`) and finds out.

How long that whole solve is let run is the question of renting or buying.
One that finishes has cost its own time; one given up has cost that and then
a build and the split besides. Giving it up when it has cost exactly what
starting over in parts costs can never be worse than twice the better choice,
and guesses nothing. The one refinement is not to stop a solve that is nearly
there: where the split, from the point the whole has reached, had under a
sixth of that cost left (its *pace*, kept with its time: when its slowest
part was where), the whole is let finish (`behindSplit`). On the model above
in Chrome, over 300 years the whole finished, 14.3 s against the split's 7.2,
and the next run was split "measured at 2.0×"; over 3,000 years it was given
up after 39 s and the split run in its place, once, and the next was split
again. In Safari over 300 years both took 11.3 s, and the model is solved
whole there from then on.

What it does not do is work out from the pace how long the whole will take.
That was tried first. A stiff solve's pace is no guide: that model's whole
solve stands still for 3.6 s before its first report and was put at 162 s when
it takes 14, and over 3,000 years its time against the split's, between the
same two points of the span, ran from twice to thirty times within the one
run. So a solve given up is remembered by a modest figure -- its time so far,
scaled by how much of the split's time lay beyond the point it reached -- and
the plan says "put at", not "measured at".

The page keeps the records between visits (`src/ui/splittimes.js`, in the
browser's storage under `kompartment.split`, sixty of them) and sends them
with every run; the worker answers with what the run timed. A run during
which the page was out of sight at any point is not kept, and nothing is
compared in one that starts so: a browser holds a background tab back --
Chrome put one's threads at the lowest priority, 160 to 208 s for a split
that then took 34 to 46 s in front; Safari's hidden page took 700 s over 81
-- and neither way of solving is then itself. `wholeSolveMs` is still what a pool of
realisations is sized by where no whole solve has been timed.

**The Python engine packs and builds bins as the application does**
(`python/kompartment/engine/split.py`), one per core, since its processes have
no shared heap to run out of, and no more than half of the machine's memory has
room for (`_room_for`, below). It once built each job on its own: on a made-up
model of twelve independent chains, 10,080 states, one job built in 0.18 of
the whole's time and half of them in 0.46, and a job's run was the same
whichever others shared its process. But on an assessment whose equations and
transports come along into every part, a part costs nearly a whole build
whatever it holds, and a model of a few dozen parts spent most of its run
building them. It keeps a cost model of its own, and still weighs a split
against a whole solve estimated from the split's bins, where the application
now times both (above): its parts are processes with room of their own, and
have not been seen to get in each other's way as a browser's workers do. The
whole model's solve is estimated two ways (`whole_solve_ms`, as
`wholeSolveMs`), the slowest bin stretched by its share of the states, and
from every bin's cost per step and the most steps any bin took, and the smaller
is taken -- a bin of nuclides that decay into each other costs more per state
than one of nuclides that do not, and stretched, it overstates the whole. What
every bin repeats of a step is taken to be a tenth of the whole's on the Python
path and 0.03 compiled (`SHARED_COMPILED`): at a tenth, a compiled model's whole
came to half of what it takes, and a split three times as fast was remembered as
one that did not pay. And since its series are worked out on the whole model's
system, which no part solved, a compiled split compiles the whole model in a process
of its own beside the parts, where the application's JavaScript needs nothing
compiled.
Once a run of the model has been timed, auto solves each part apart, as the
application and the C++ engine do (`plan_split`, `split_work`): as many
processes as there are bins, one a core, take the parts one after another,
the largest first, up to sixteen a process (`PARTS_A_WORKER`); not before,
since until then the whole is estimated from the bins, and parts alone take
fewer steps than it does. And only where the builds that takes are expected to
cost less than the steps it saves, by the Julia engine's rule and its number
(`PART_SAVES`, `_apart_pays`): made-up models of 28 and 32 parts of an
assessment's kind took 1.3 to 1.5 times as long with their parts apart as in ten
bins, models of parts alike about as long, and one whose parts are each stiff at a
time of its own a tenth less. Its plans are the application's in everything but
the weighing, whether the parts are solved apart and on how many processes
included, and what it says where the memory has room for fewer; `PlanParity`
compares them so, the builds left unweighed, and holds the weighing to the
engine's own formula. It is in the Python engine's tests
(`python/tests/test_engine_split.py`), not in `test/run.js`, so a change to
`planSplit` wants them run as well: when the application began to solve its
parts apart nothing ran them, and they failed until the rule was ported here.

**A run from the page in its parts, on the Python engine: the processes are
kept.** The service solves a page's **Run** by `run_whole_or_split`, as it solves
a replay and *Check the run*, and as the package's own `run` does. In processes
started for the run that gained little: ten of them took 1.7 to 1.9 s to start
and to load the engine and its compiled code (`START_MS`), beside a whole solve
of 1 to 4 s of the models that Python is used for. So the service keeps them from
run to run (`Crew`, `keep_crew`), until two minutes have passed without one
(`CREW_IDLE_S`), and lets them go before a sample, whose realisations at once the
page reckons from the machine's memory without them (`let_crew_rest`). Kept, a
split of four made-up models of 11,520 to 30,000 states took 0.3 to 1.3 s where
the whole solves took 1.2 to 6.7 and a split in fresh processes 2.1 to 3.8. Their
start is then not weighed: `split-memory.json` holds what a whole solve took, a
split, and the start its processes added, each apart (`_as_known`), so that a
script that starts its own decides by all three and the page by two. A run through
the service of the one of 16,188 states took 7.1 to 7.3 s the first time, where it
took 8.0 to 8.3 whole, and 4.9 to 5.6 after that: 3.4 s of each are the build and
the writing, which no split shortens. The one of 30,000, whose whole run took 3.4,
took 3.5 to 3.9 the first time and 1.7 to 1.9 after that. Four things stood in the
way:

- *Sizes and numbers were written into the generated code*, `X[57:1652]` and
  `0.3`, and numba compiles a text: every part of a model was code of its own, 5
  to 10 s of compiling each, and so was the model again with a number changed in an
  equation. The code reads them from two tables now, `AT` and `NUM` (`_Tables` in
  `compiled/model.py`), an entry for each place that names one, so that which of
  them are equal does not show in it. A model and its parts share one module, or
  two or three: a single material's equations are written for numbers where
  several's are for arrays, and a sum of many terms is grouped by their widths. The
  solves are as fast, to a per cent or two, and the same to the bit.
- *The processes started one after another.* A spawned process is given its
  arguments through a pipe that holds 64 KB, and `Process.start` waits until it is
  up and has read the rest: with a model of 700 KB as an argument the tenth began
  when the first had solved its part. The model goes in a file (`handed_over`).
- *Each compiled what all of them needed.* After an update the solvers' loops
  themselves are compiled anew, and ten processes each compiled them, for 244 s.
  One does it now and the others wait and load it (`_take_turn`, a lock on a file a
  function in the cache): 118 s, as one process alone.
- *A stop was not heard* by a process that built or compiled its part, and the
  engine waited for it: 9 to 13 s, past the two seconds the server gives it
  (`GRACE`), so that the engine was ended with every run it held, and its
  processes stayed. A process that waits for its next part waits on a pipe it holds
  the other end of, and is not told that nobody is left. Now each looks for its
  parent and for a stop ten times a second beside its work (`leave_with`), and ends
  itself half a second after a stop it has not acted on (`STOP_GRACE_S`); five runs
  stopped while they built and compiled were given up in 0.55 to 1.02 s, the run
  held beside them kept. A solver that asks at every step whether it is to stop
  asks the event itself at most every 50 ms (`seldom`): a look takes a lock that all
  the processes share, and a sample of 4,000 realisations of a small model in eight
  processes took 7.6 s with it and 2.6 without. An interrupt from the keyboard goes
  to every process of the terminal and is the caller's to act on: the processes
  start with it held back, and it does not break into starting them or letting them
  go (`_undisturbed`) -- Python before 3.13 takes a thread for ended when joining it
  is interrupted, and of 120 runs interrupted at any moment two never ended.

*What is measured* is each part's processor time where that is less than the
clock's, with compiling and loading apart (`Stretch`, in `compiled/__init__.py`): a
machine with other work to do is not a slower model, and what is compiled is paid
for once.

*The memory.* Ten processes with the engine itself came to 5.4 GB at their peak on
a made-up assessment of 333,700 states at 200 times, where it solved whole took
1.8; and to 8.2 GB, where it took 1.0, on one of 78,810 states with 298,412 values
entered, whose text of 27 MB each reads for itself. So a process is reckoned at 220
MB and 20 bytes for each character of the text, the states at 2,500 bytes and 24 for
each output time between them all, each a little over what was measured, and no more
are started than half of the machine's memory has room for -- eight on 16 GB, of a
model with the states of the first and the text of the second. A model built holds
on to itself in circles, and a process that waits makes nothing that would set off a
collection: each collects once it has been idle for a second (`_tidy`), which takes
the last of those from 0.72 GB to 0.35. The run that memory bounds has a crew of
just so many, since any of a larger one might take a part.

**Each part apart on the Julia engine, where it pays.** Its planner went on
packing the parts of a timed model by their states until its tests were run
against the Python package's plans of one (`julia/tools/split_fixtures.py`).
With that package's constants (`SplitConstants()`) a plan here is its plan word
for word, and a run in its parts apart its run to the bit, parity on. It weighs
one thing that the application and the C++ engine leave out, and the Python engine
has taken over: what the builds cost, which is
much here beside a solve, since a model's code is generated and compiled and the
threads share one memory and one garbage collector. Measured on made-up models
of 14,400 to 30,000 states in 16 to 32 parts, a part's build took a sixth to a
third of the whole model's by itself, 1.1 to 1.5 times as long beside three
others and 1.5 to 2.3 beside seven; and apart, a thread builds one for each part
it takes, where in bins it builds one. On four threads and on eight, the split
took 0.55 and 0.84 of the time of one in bins where the parts are of many sizes
and each is stiff at a time of its own, as long where they are all alike (1.03
and 1.06), and longer where they are of many sizes and rates (1.23 and 1.21).
So the builds a thread makes beyond a bin's one are set against a quarter of
the largest bin's solve, taken to be what its parts save (`part_saves`,
`_apart_pays`), and the bins stand where the builds are more. That chose the
quicker, or as quick, in seven of the eight cases measured; in the eighth it
kept the bins of 24 parts alike, each stiff at its own time, on four threads,
which took a third less time apart.
Parts taken in turn have no clock between them, and the service says `null` for
one, as the page expects of a split solved apart.

## A global switch over the floor

Every compartment carries *cannot go negative*, and until now that was the
only say anybody had over it: three thousand blocks, three thousand flags. A
project file carries a switch above them, read before any compartment is
looked at:

```
if the model-level saturation setting is off:
    no compartment gets a floor at all
```

Null, and the solver is handed nothing: no state is held however each one is
set. That is `simulation.non_negative` here, and `runner.js` reads it in the
same place and to the same effect.

**Two deliberate differences.** A file calls it *Enable saturation* and
defaults it to false, because there it gates a whole upper-and-lower band that
clips the value to either bound. This tool carries only the floor of that (see
*No saturation band, only a floor* under *Known limitations*), so the switch is
named for the thing it switches, and it defaults to **on**, which is what every
model here already did. Defaulting it
off would silently unclamp every existing model.

**What it is not is a bulk edit.** The per-compartment flags are left exactly
as they are and simply not consulted while the switch is off, so turning it
back on restores what the model said rather than whatever was last edited. A
test checks that on the model rather than on the result, since a rewrite is
precisely what would not show up in a number.

**It changes how one corpus model runs, and that is the point.** Reading
Ecolego's *Enable saturation* on import, eleven of the twelve real assessments
have it on and model L has it off -- so Ecolego runs model L with
no floor at all, while this tool clamped it. That clamp is not a detail: it is
what `ndf.js` bypasses the analytic Jacobian for, and the reason that model
spent a day out of memory (see *Differencing a Jacobian that has a pattern*).
Running it as its author saved it was always the right behaviour; it took
reading the setting to notice. The import says so out loud, because turning a
constraint off for a whole model is not something to do quietly.


## A spread on something that is not a parameter

**A distribution belongs to a parameter**, and not by accident. A probabilistic
run varies inputs, reports which of them drove the spread, ranks them in a
tornado and differentiates against them, and every one of those wants the same
thing: a named quantity with one value per realisation. `layout.parameters` is
that list, and `distributedSlots`, the sensitivity measures and `dy/dp` all read
it.

But most of a model's numbers are not parameters. A waste package's
characteristic life, an event's rate, a far-field path's travel time, a
compartment's initial inventory — each is an *equation* on its own block, and an
equation has nowhere to keep a distribution and no slot for the sampler to write
into.

So `src/domain/uncertainty.js` makes one. Asking for a spread on a setting
creates a parameter holding the value the setting had, points the setting at it
by name, and hands the parameter back for the distribution to go on:

```
makeUncertain(project, block, 'fail_scale')
    fail_scale: "20000"      ->   fail_scale: "Canisters_fail_scale"
                                  parameters += { name, value: "20000", index_lists: [] }
```

Nothing downstream changes, because afterwards there is nothing to handle: it is
a parameter like any other, and it reaches the probabilistic dialog, *what drove
the spread*, the tornado and `dy/dp` with no new case anywhere. It also makes
the model say what it means — a canister life that varies *is* a parameter of
the assessment, and giving it a name is what lets a tornado bar carry a label.

Four things the module settles:

- **The parameter carries no index list.** `addParameter` gives a new parameter
  the model's default dimensions, which in a nuclide-indexed model is the
  radionuclide list — and a canister life is one number however many nuclides
  are in the packages. So `index_lists` is set empty. The control is therefore
  offered on a setting that holds one value, and on a per-nuclide setting only
  when the model has no nuclide dimension at all.
- **A reference is found, not wrapped.** `parameterBehind` resolves a bare name
  the way an equation would — through `resolveReference`, so a name inside a
  sub-system means the nearer block of that name — and returns it only if it is
  a parameter. That is what makes the control reversible: opening it again edits
  the distribution that is there rather than making a second parameter.
- **An expression is refused.** A setting has to be a plain number, a blank, or
  a reference to one parameter. `2 * canister_life` would have to be thrown away
  to be replaced, so the caller is told why instead.
- **Clearing leaves the model as it found it.** The distribution goes; the
  parameter goes only if this setting is the one thing that reads it, checked
  through `referencesTo`. A parameter somebody wired up themselves is theirs.

**The mode selectors are excluded by name.** `UNCERTAIN_EXCLUDES` holds
`failure` and `timing`: a Weibull failure and a Poisson process are already
distributions, over the packages and over the occurrences within one run. They
are choices rather than numbers, and a second distribution over one would be a
different quantity. Naming them in one place is what keeps the panels agreeing
about it.

The interface half is `uncertain: true` on `equationField` in
`src/ui/inspector.js`, which puts the box and a **±** button in one cell and
writes the distribution and the parameter's name under it. The parameter is made
only when a distribution is saved, so opening the editor and pressing Escape
leaves the model untouched.

## Reading a distribution

Every parameter entry in Ecolego may carry the distribution its value was
drawn from, and this tool used to count them and throw them away:

```
'TIA' has a probability distribution; this tool is deterministic and uses
its constant value.
```

Thirty-one to forty-seven of those per assessment model, and the information was in
the file all along. They are read, kept per index, shown, edited against a
chart and written back as Ecolego spells them. A deterministic run uses the
value beside the distribution, and a probabilistic one draws from it: see
*Sampling a model*.

**The file says it twice, and only one of them is enough.** A parameter's
distribution is written as an expression,
`logt(min=7.0E-12,max=5.0E-11,mode=1.0E-11)`, and its kind is named again
beside it, `logt`. The expression names the *family* and the kind names the
*class*, and three parameterisations of the log-normal share one spelling:

| kind | expression | what the numbers are |
|---|---|---|
| `Logn4` | `logn(gm=, gsd=)` | geometric mean and geometric SD |
| `logn` | `logn(mean=, sd=)` | arithmetic mean and SD |
| `logn5` | `logn(p1=, x1=, p2=, x2=)` | two quantiles to fit through, their shares in percent |

Read off the expression alone a `Logn4` is taken for a `logn` and drawn with
the wrong shape, so the kind named beside it decides and the argument names
are the fallback for a file that has none. Over the corpus the two agree in all 17,746
distributions -- but they agree because the kind is right, not because the
expression is sufficient.

**The shares of a `logn5` are in percent in a project file, and probabilities in
a model.** `logn(p1=5,x1=0.1,p2=95,x2=10)` has 5% of it below 0.1. Taken for
probabilities, 5 and 95 have no place on the normal curve, so nothing is drawn
and the parameter keeps its value in every realisation, with no error anywhere:
42 distributions in three projects here were such. So the importer divides them
by a hundred (`fromPercent`) and the exporter multiplies (`toPercent`), and
`PERCENT_IN_FILES` is the one list of what is in percent. Everywhere else
`shareUnit` decides: a share of more than 1 can be no probability, so where either
is, both are percent. That is what is typed for "5% below this", and what is in
every model saved from such a file as it stood.

**A truncation is a range, whichever way round its two ends are written.** Files
have `unif(min=0,max=4,trmin=4,trmax=0)`, and what reads them draws between the
two; `cutEnds` puts them in order wherever a cut is read. Cuts that leave nothing
of the curve are none (`empty` from `probabilityCuts`), and `nothingLeft` says so
in the editor and in the list of problems. A curve is read no nearer to its ends than
a probability of `NEAREST`, which on a normal one is some seven deviations out, so of
a cut further out than that the draws are one number: `tooFarOut` says so in the same
places, where a tenth of them would be.

**Every density matches what a file means by it.** `Logt` is the one worth spelling out, since
"log-triangular" could mean two things and this is which:

```
a < x <= c :   (1/x) * 2*(ln x - ln a) / ((ln c - ln a)(ln b - ln a))
c < x <= b :   (1/x) * 2*(ln b - ln x) / ((ln b - ln c)(ln b - ln a))
```

-- a triangle in `ln x` carried back by the `1/x`. `Logn4` is the geometric
parameterisation written out, `Logu` is `1/(x*(ln b - ln a))`, and `Triang`
guards its degenerate ends rather than dividing by zero at them, which is why
a mode outside the range draws a ramp cut at the maximum instead of nothing.
The tests check each at a point against these formulas rather than against a
textbook that might differ, and check that every curve encloses one unit of
probability -- the property that catches a density written with the wrong
constant.

`dtriang` and `logdt` are not a file format's but skbrnt's (`samp_util.Dtriang`
and `Logdt`, the second being the first in `ln x`), which is where SKB's SFK
data sets take them from. They are spelled as skbrnt spells them,
`dtriang(min=, max=, mode=)` with skbrnt's `a`, `b` and `m`:

```
a < x <= c :   (x - a) / (c - a)^2
c < x <= b :   (b - x) / (b - c)^2
```

-- two right triangles, each holding half the probability however wide it is,
and `logdt` is the same in `ln x` carried back by the `1/x`. So the mode is
always the median, the quantile splits at 1/2, and the density steps at the
mode unless the mode is the middle of the range (the geometric middle for
`logdt`). A mode at an end is allowed, as in skbrnt, and puts half of every
sample on that end; `pdfProblems` says so, since a release fraction whose best
estimate is its maximum is written exactly that way. The tests pin the CDF, the
quantile and the truncated draws of both to skbrnt's own numbers.

**A distribution may be declared and not filled in.** `logn(gm,gsd)` -- the
argument names with no values -- appears 11 times in the corpus, and 994 more
carry a truncation and no shape. Ecolego writes those when the kind has been
chosen and the numbers have not. They are not errors, they are not discarded,
`complete()` is false for them, and `formatPDF` writes them back exactly as
they came. Nor are they reported as problems while one is being edited: a
distribution passes through every half-finished state on the way to a finished
one, and a field that complains at each of them cannot be typed into.

**A parameter nothing can be drawn for keeps its value, and that is said.** The
plan of a run (`distributedSlots`) leaves out what is not filled in or has no
kind this reads, and a draw that is no number is held at the value before it
(`valueSet`), so a wrong distribution costs the spread it was there for and
nothing else shows it. `undrawable` in `sample.js` is the one answer to whether a
number comes out, and why not; `distributionFaults` in `edit.js` asks it over the
model, at the indices a run reads. The list of problems has what is wrong
(`distributionWarnings`), and the probabilistic window counts what is not filled
in as well: three projects here have hundreds of those, which are nobody's
mistake.

Some have a value for a part of the draws and none for the rest: a list with gaps in
it, and a double-triangular with a word for one of its ends, whose two sides are drawn
each by itself. Those are drawn as far as they go, so they are not held, and
`drawnInPart` says of them what the rest of the realisations get. It and `undrawable`
read a curve at the same three places (`PLACES`): low down, in the middle and high up.

**Checked against all of it.** 17,746 distributions across 25 archives: every
one parses, every one returns from `formatPDF` byte-identical to what the file
held, and every drawable curve integrates to 1. On model B that is
29 on parameters and 615 per index, in five kinds, surviving a save and a
re-read.

**A list is not a curve.** `pg` -- values sampled somewhere else, and 14,306 of
the 17,746 -- is drawn as a histogram and handed out rather than drawn from: one
value per realisation, in order from `pos`, or a place at random where `inorder`
is false.

**Asked for a probability, a list answers by size.** A tornado wants an input's 5th
and 95th percentiles, a design of a sensitivity analysis its points in the unit
cube, a sweep the two ends it begins with, and a sample in which an input goes
together with another the value at a rank. The place of a value in the list says
nothing of any of these. So for them a list stands for the distribution of its own
values (`asDistribution` in `src/domain/sample.js`): put in order, and read as the
least of them that a share `u` of them does not pass. Drawn on its own it keeps its
places, and one read in order (`readInOrder`) can go together with nothing, since
its values come from where they stand. A gap in it is no value of it. It is cut by
no truncation, being values and no curve; the editor offers none and says of one in
a file that it is not used.

**One reader takes a distribution out of a model.** `specOf` reads the text a
project file has, the object a model has, and one written by hand with its numbers
as text or a blank where a number is not given, so that the editor, the sampler,
the report and the list of problems speak of the same curve. What is no number is NaN
to it, which JSON has no way to write: a model that is opened keeps the text that was
there (`openedSpec`), and so does the window it is put right in (`writtenSpec`).


## Sampling a model

With the distributions read, running over them is mostly arithmetic and one
structural decision.

**Build once, integrate many times.** The expensive half of a run is the build
-- a minute on model G -- and none of it depends on a parameter's
*value*: the layout, the generated derivative, the sparsity pattern and its
colouring are all structure. So `runProbabilistic` builds once and each
realisation rewrites `P`, which the generated code holds and reads live. Two
things are not live and are redone per realisation:

- `system.evaluateInvariant()`. The algebra that reads neither the clock nor
  the state is worked out at build time *from the parameters* and left in `X`
  -- see *Three passes, not one*. Rewriting `P` without re-running it leaves
  the previous realisation's transfer rates in place, which is a wrong answer
  that looks entirely plausible. `run()` grew a `system` option for this, and
  that option is the only way the two files meet.
- `system.initialState()`, since an initial inventory may be an equation over
  parameters.

**A slot per index, which is a trap worth naming.** `distributedSlots` walks the
layout rather than the block list, so a parameter indexed by four nuclides
becomes four slots and each is drawn independently. That is right for a leach
rate and wrong for the bulk density of the soil -- and in this tool every
parameter in a model with a nuclide list is per nuclide *unless it says
otherwise*, which is the rule a file's contaminant catalogue follows too.

The consequence only shows up once you sample. `examples/biosphere.json` leaches
its soil at `soilLeach / (1 + Kd*rho/porosity)`, the textbook retardation
factor, in which `Kd` is per nuclide and `rho` and `porosity` are properties of
one soil. Left implicit, a realisation drew `rho` four times and handed the four
nuclides four different soils inside the same formula -- physically impossible,
and it dilutes every correlation the sensitivity then reports. Marking the seven
genuinely scalar parameters `per_nuclide: false` took the model from 40
parameter slots to 19 and the sample from 36 draws to 15, with the deterministic
checksum unchanged to the last digit, since all four slots had held the same
number anyway. The test asserts the widths, because nothing else would notice.

**What a sample was drawn by goes with it.** Which inputs vary (`simulation.partial`)
and which go together are settings that the model remembers and the next sample sets
anew, and they are no change to the model: nothing it computes is another for them,
so a sample of before stays on show. A realisation of it is run again, though, by
drawing the whole sample once more and taking the one asked for. So a sample keeps
its own of both (`drawnBy`, in the file of a run saved with it as `drawn`), with its
count, its seed and its way of sampling, and at an app's controls the values they
stood at (`preview`), and `replayRealisation` puts them into the model it sends
(`asDrawn`, `sampleModel`). A tornado keeps the same, for its runs are made again
from its window. What is shown afterwards is called by what it is (`runName`:
*realisation 7*) wherever a run that is the model's own is called that, and nothing
may take its states for the model's.

**One run id, two meanings.** The page keeps a single `state.runId`, bumped by
every run it starts, and the worker's replies were matched against it with one
comparison at the top of `onmessage`. That is right for everything a run
reports -- progress, results, an error from an abandoned run is noise -- and
wrong for exactly one message.

A `columns` reply is not part of the run in flight. Series are left in the
worker until something asks for them, and they are asked for under the id of
the run *that produced the results on screen*. A probabilistic run takes the
next id, so from that moment the two ids differ, and the reply was dropped on
arrival:

```
to worker:    columns  id 1  (36 indices)
from worker:  columns  id 1  (36 indices)     <- answered
page:         1 !== 2, dropped
```

The indices stay in `r.asked`, which is what stops a column being requested
twice, so nothing asked again either. `downloadHDF5` printed *Working out 59
series…* and then waited on a promise that could no longer be resolved. From
the outside: the export did nothing, for ever, in silence. The same held for
CSV, and for any export after a `dy/dp` run, which takes an id the same way.

`messageIsCurrent` names the rule instead of repeating the comparison, and
`acceptColumns` does the matching that is actually right -- against the results
the columns belong to. The second half of the fix is that a batch dropped
before it is sent now unmarks its indices, so this class of failure cannot
strand a column permanently by any other route.

**What an export leaves out, and the one that does not.** The ordinary export
writes `state.results`, the deterministic run, while the chart draws the median
of the realisations over it -- the file and the picture disagree, and nothing
said so, which is the quiet version of the same disappointment. So that notice
now ends *"These are the deterministic values, not the realisations."*, and
beside it there is now an export that writes the sample itself.

## Writing the sample

**The format is Ecolego's, and it is not a set of quantiles.** The tempting
shape -- `q05`, `q50`, `q95` datasets beside each series -- would have been
this tool inventing a convention. The result browser at kvotab.se already reads
probabilistic files, and what it reads is the runs: a series becomes a matrix of
one row per output time and one column per realisation, marked
`probabilistic=TRUE`, with `n_iter` at the root. It derives the mean and the
confidence band from that itself, and can overlay a single iteration -- none of
which is possible from stored quantiles. So the file holds the sample and
nothing derived from it.

Three details, each of which would produce a file that opens and is wrong.

**The matrix is transposed on the way out.** A run holds its values one
realisation at a time, `values[i * times + j]`, which is the order they are
produced in and the order every statistic reads them in. The file stores the
same numbers one *time* at a time with the realisations varying fastest,
`flat[j * iterations + i]` -- `getRealizationStride` in the browser's
`rb-series.js` is explicit that "realizations are the fastest-varying index".
Written the other way round the file still opens and still draws, with every
realisation a slice across time and every time a slice across realisations, and
no amount of looking at the chart would reveal it. Hence `timeMajor`, which is a
named function in `probabilistic.js` rather than a loop in the worker, and has a
test that reads it back both ways.

**`/time` stays one-dimensional and `probabilistic=FALSE` even here.** That
attribute on `/time` answers a different question -- whether each realisation
had its *own* time grid, which is what an adaptive-output run produces and what
`getProbabilisticTimeMatrix` unpacks. Every realisation in this tool is reported
on the one output grid, so one row of times serves all of them. Two attributes,
two questions, answered separately.

**The matrix is float32.** It is `iterations` times the size of the series --
a thousand runs over four hundred times is 1.6 MB per series in single precision
and 3.2 in double -- and the values are a Monte Carlo sample whose own error
after a thousand draws is a few percent. Seven significant figures is already
far more than the sample means. Ecolego writes its own series as float32 for the
same reason. The narrowing and the transpose both happen in the worker, before
the copy crosses to the page, because doing either afterwards means holding both.

**Three things a file can hold, and the file says which.** The picker asks --
the deterministic run, the mean of the realisations, all of them, or one by
number -- rather than assuming, because for a skewed quantity the answers are
nowhere near each other. On `biosphere.json` the mean of a thousand doses ends
the run at 3.67e-7 Sv/year against the deterministic 4.54e-9, a factor of 81:
the average of a lognormal-ish sample sits far above the curve at the central
parameter values. Two files that looked identical and disagreed by two orders of
magnitude would be worse than no export at all, so a derived file carries
`realisation` (`'mean'`, or the number) and `n_iter`, and a deterministic one
carries neither.

The mean and the single realisation are computed **in the worker**, not on the
page. The mean of fifty series over a thousand realisations is fifty columns of
four hundred numbers; the matrix behind it is fifty thousand. Sending the matrix
so the page could average it would move a thousand times what the answer weighs.
A single realisation is a slice of the values the run already holds, which is
why the test asserts that column `k` of the transposed matrix and the slice for
realisation `k` are the same numbers -- a file labelled *realisation 7* holding
some other run is a mistake no inspection of the file could find, since every
column is a plausible run.

The writer grew two-dimensional datasets for this: `dataset(data, dt, attrs,
dims)`, with the values still flat -- which is how HDF5 stores them anyway -- and
`dims` saying how to read them. It refuses a shape whose product is not the
number of values given, since that is a mistake with no safe reading.

## One panel, not two

The left panel listed every compartment, transfer, parameter and expression
with an editable value beside each; a second panel on the right -- beside the
diagram and the matrix only -- held the tree of the model and the reading view
of what was selected. A model of any size therefore had its blocks in two
places at once, in two orders, in two columns, and the middle of the window got
what was left of 1,500 pixels after 290 and 310 were taken off it.

They are one column now: `Model`, `Simulation`, then the tree and the
Information view. The middle is 1,164 pixels where it was about 850 on the two
tabs that had both.

**The move itself was markup.** Everything in the old rail is addressed by id --
`#picked`, `#search`, `#blocklist`, `#info` -- so `renderRail`, the tree and the
Information card needed no change at all: the elements were cut out of
`<aside id="rail">` and pasted into `<aside id="sidebar">`. Three things did
need care.

`renderSidebar` replaced the children of `#sidebar`, which would have destroyed
the tree on every keystroke. The panel has two parts now: `#sb-top`, which that
function rebuilds, and the tree and reading view below it, which it does not
touch. Rebuilding three thousand tree rows on every keystroke is the thing that
division exists to avoid.

The tree/Information divider writes its shares as custom properties on the
two sections that read them (`--tree-share` on `#blocklist`, `--info-share` on
`#info`), which are not inherited, so a move of it restyles those two and
nothing in them: see *A gesture restyles nothing*.

And the height had to be shared. `#sidebar` is a flex column: `#sb-top` takes
the height it needs, capped at 42% so a model with every section open cannot
leave the tree two rows tall, and the tree and the Information view divide what
is left. Folding `Simulation` gives its 228 pixels straight to them.

**What went with the lists.** The panel's own search, the per-index disclosure,
the start-value column, the distribution button on a parameter row, `BULK_ROWS`,
`ROW_CAP` and about 22,000 characters of `app.js`. Nothing is lost that had only
one route: a distribution is still reached from the settings dialog (twice --
the block's default and one index's), and a block is still added by right-
clicking the canvas, which `graph.js` has always offered for all four kinds.
What *is* lost is editing a value without opening the block, which is what the
lists were for; that is the trade the arrangement makes.

## Not solving again

`Results` keeps the trajectory and nothing else: every expression, flux and
parameter series is computed from `(t, y)` when something asks for it. That was
done for memory -- a run of 831,314 series is not a thing to hold -- and it
turns out to buy something else. An edit that cannot move `y(t)` needs the
system rebuilt, because the generated code has changed, and needs no step taken.

**The test is over what the integration reads.** `integratingBlocks` walks
forward from the roots -- every compartment's initial value and `dy/dt`, every
transfer and source rate, every far-field setting -- and closes over the
references, which is `referencesToAny` read the other way. On
`examples/biosphere.json` that puts the four compartments, the four transfers
and the seven parameters feeding the rates inside, and leaves `Dose`,
`WellConc`, `doseCoeff`, `intake` and `wellVolume` out. The kind of block
decides nothing: `intake` and `soilLeach` are both parameters and only one of
them is in.

`integrationFingerprint` is that set's contents plus the settings a trajectory
is a function of. Conservative in the one direction that matters -- anything it
cannot rule out is included, so an edit that changes nothing may still cost a
solve, which is what every edit costs today. The other error would leave a
wrong curve on the screen looking like a right one.

**What is no block is where it goes wrong.** The chosen scenario was not in it:
the values of every scenario are, in the blocks, and which of them are read is
one word beside them. Choosing another in a model without a recorder kept the
last one's states, under "the states were already right", out by a factor of
90,000 on the bundled scenario example with its peak taken out. The half-lives
and the decay pairs were asked for by the file's names, and a `Project` keeps
them as `halfLivesOverride` and `chainsOverride`; the switch times, the interval
the clock's rates are worked out at and the half-life a chain ends above were
settings nobody had listed. So `test/keptstates.js` edits one model in every way
a file can differ, runs each, and holds the fingerprint to what the runs say. A
new key a run reads wants a row in its table.

**A model that remembers is never reusable**, and this is the part that had to
be measured rather than reasoned about. A peak dose, a mean from a given year, a
value a century ago: each is accumulated *during* the integration into a history
the system carries, and `Results` reads those back when asked. A system built
fresh and handed somebody else's trajectory has never run and remembers nothing.
On `examples/recorders.json`:

```
output                        solved         reused   agree?
Peak_dose [Cs-137]      0.000573159   6.3532011330    NO
Mean_dose_after         6.034404303   6.3532011330    NO
Dose_a_century_ago      4.671663325              0    NO
```

Every one of those is a plausible number and nothing downstream would have
caught it. Refused rather than worked around: carrying the histories across
would mean proving the new system's memory layout matches the old one's, which
is the same proof as the state layout and a good deal less obvious.

**What it is worth, measured.** On model A the build is 537 ms and the
solve 15,296 ms, so skipping the solve is 97% of the wall clock -- and deciding
whether it can be skipped takes 30 ms over 1,413 blocks. What it reaches is
another question, and the corpus answers it honestly:

```
model     blocks   integrating   free
model A        1413          1401     12
model F     5294          5127    167
model E     2619          2584     35
...
across the eleven: 412 of 24,877 blocks
```

A near-field transport model is nearly all integration: 1.7% of its blocks sit
outside. `examples/biosphere.json`, which runs a repository through to a dose,
has five of twenty outside -- the post-processing tail is where the free blocks
are, and a model whose subject *is* the transport has hardly any. Adding is the
case that is free whatever the model, since a new expression or parameter is by
construction read by nothing.

**Refused twice, from both sides.** The page's test is over the model text; the
worker's is over what the model actually *built into* -- `stateSignature`, and
the memory array. They can disagree: an edit that changes no equation the
integration reads can still change how many states there are, through an index
list a sub-system turns on. The worker's answer decides, and a refusal costs one
build, thrown away, and then the run that was going to happen anyway.

**And the states have to be that run's.** What the worker holds is the last run it
finished, which need not be the one on show: a run that was going as an analysis was
started from a window over it goes on behind that window, and its answer is one the
page no longer waits for. So the page says which run's states it means (`of`), and
the worker refuses where it holds another's. The page in its turn lets go of a run
the worker has let go of: every `done` puts one in the place of the last, and an
`error` says which run is held still (`holds`), since a solve that needs the memory
has the one before it go first (`letLastGo`).

## Warnings under a problem

The strip lists the model's problems, and its warnings under them. It did not:
warnings were dropped whenever `state.problems.length`, while the comment three
lines above said they were listed *"under the problems when there are any"* --
and the test pinned the code rather than the comment.

What that cost was the ⚠ button. A model with both showed it, since warnings
existed and were put away; clicking it set the switch, listed no warnings, and
then hid the button too, because the warnings were no longer put away. Two of
the three things on screen changed and the one that was asked for did not.

`Hide` moved with them: keyed to `!all.length`, a list showing both offered no
way to put the warnings away again until the error was fixed. It is keyed to
the warnings now, which is all it has ever hidden. The heading says what else is
in the list, since its own count is of problems -- nine rows under a heading
that says three owes the other six.

## Engines on this machine

Served by `serve.py`, the page can solve Run and a probabilistic run on the
Python engine, the Julia one or the C++ one instead of in the browser. The
pieces:

- **The page** asks `/engine/info` when `index.html` carries the server's token
  (`<meta name="kompartment-engines">`, written in as the server serves it) and
  shows the choice beside Run. `engineFor()` is what a run message carries:
  `{name, token, client}`, or null for the browser. `--engine` wins over the
  choice remembered in the browser (`kompartment.engine`) when it was given.
- **The worker** sees `msg.engine` on `run` and on a `probabilistic` that is
  not a tornado or a sensitivity design, and calls `runOnEngine` or
  `probabilisticOnEngine`. Both post the job, poll it every 150 ms -- its
  stages and progress posted as a run here posts them -- and fetch the archive
  it wrote. A run is asked to be kept by its engine (below) and comes back
  without its states; a whole one -- from an engine that sends it whole -- is
  read with `readDataset` and `restoreRun`, the same function an opened archive
  goes through, so its numbers are checked against this worker's build of the
  same model by `layoutSignature`. A sample is asked to be kept by its engine
  too (below) and comes back without its series; one sent whole is read with
  `readSample`, `sampleResult` and `holdSample`, and is then a sample made here.
- **The server** keeps an `Engine` per engine: one process, started the first
  time it is asked for (the default engine at once), a queue, and the job it is
  on. A new job from the same page and of the same kind cancels the older one;
  a job is cancelled as one whose page has gone only when nothing is heard of
  the page for two minutes (`UNWATCHED`): neither its worker asking after the
  job, which it cannot while it works on something else -- bringing an
  assessment's run over from its engine is a minute of that -- nor the page
  saying it is there, which it posts every ten seconds while it waits on an
  engine (`/engine/clients/<client>/alive`, `sayAlive`). A cancelled job's
  status says why (`why`: `asked`, `replaced`, `gone`, `unwatched`), and the
  worker says one the server stopped on its own as the server's rather than as
  a Stop. An archive is handed over once and kept at most ten minutes.
- **The engines** are `python3 -m kompartment.service`,
  `Kompartment.serve_stdio()` and `kompartment-cpp --serve`: a line of JSON a
  message, jobs and cancels in,
  `ready`/`stage`/`progress`/`done`/`error`/`cancelled` out on a standard
  output that carries nothing else. A run is written as *Save with results*
  writes it (each package's `dataset_archive`), a sample with the new
  `sample_entries`, which writes the layout `sampleEntries` writes here:
  Python's matrices are realisations × times and Julia's are too, so both are
  flattened a realisation at a time, and Julia's 1-based input columns become
  0-based `drawnFrom`.

**What the engines need, checked at every start** (`enginesetup.py`, beside
serve.py). `python_state` imports NumPy and SciPy in the Python asked for -- a
broken install counts as none -- and looks for numba; `julia_state` asks the
Julia found (on PATH, else where juliaup and Homebrew put it) for its version
and where each package of `julia/Project.toml` would be found
(`Base.identify_package`, `Base.locate_package`): a third of a second, installing
nothing. A fresh checkout has no `Manifest.toml`, so FunctionWrappers,
OrderedCollections and PrecompileTools come out missing there, which used to
show only as an engine that stopped during the run. At a terminal (standard
input and output both a TTY, so never in a test or a pipe) `prepare` offers to
set up what is missing: a virtual environment at `~/.kompartment/python`
(`KOMPARTMENT_HOME`) made from the Python serve.py runs on, NumPy and SciPy
installed into it and then numba on its own, so that numba failing costs only
speed; numba, where the engine runs without it, into that Python or by making
it (`_numba`: not on a Python older than 3.10, which numba 0.62 has no wheel
for, nor for one named with `--python`; a no or a failed install is kept as
`numba`); juliaup's installer; in `julia/`, the General registry where Julia has
none (`Pkg.resolve`, unlike `Pkg.instantiate`, does not fetch one, and on a Mac
that had never installed a package it stopped at "no registries have been
installed"), then `Pkg.resolve(); Pkg.instantiate(); Pkg.precompile()` --
resolved first, since a manifest older than the project is otherwise installed
as it stands.
Answers no are kept in `~/.kompartment/serve.json`, and `--setup` is the
consent to all of it. The engine's own Python is used once it is there, unless
`--python` names another. The server binds its port first, so a port in use is
said before any setup, and writes a line at a time, so a log of it is read as it
goes. Each engine's `why` ends with the command that fixes it, which the page
shows beside the engine in the choice.

**The C++ engine** (`cpp/`, its own README beside it) is a program, not a
package: `cpp_state` looks for it in `~/.kompartment/cpp` and compares its date
with the newest file of its source, and `prepare_cpp` builds it there with
CMake -- asked first at a terminal where it has never been built, without a
question where it has and is only out of date, never in a test or a pipe.
It is a port of the Julia package, checked against it to the bit (fixtures
written by Julia tools in `cpp/tools`, read by `cpp/tests`), with one
difference in kind: no source code is written for a model and no compiler
waited for. Each statement of a pass becomes a short program of vector
instructions -- an operand a slot every element shares, a run of consecutive
slots read where they lie, or slots gathered through an index vector -- run a
block of 256 elements at a time; a statement whose conditional guards
something that may refuse its arguments is worked out an element at a time,
only the branch taken. It answers every job the page sends -- `run`,
`probabilistic`, `replay`, `local-sensitivity` and `calibrate` -- kept or
whole, and the questions about a kept run or a kept sample; a
probabilistic run's realisations are shared out between threads, each on a
clone of the built system, and give the same bits on any number of them.
Everything else it refuses by name
(`NotOnThisEngine`) before anything runs, and so does a model it cannot build
or a solver it has not; the worker hears the name, says on the bar that the
engine does not do this, and does the same job itself (`runOnEngine`,
`probabilisticOnEngine` and the replay each caught where they are called), so
choosing the engine never leaves a button that fails.

**Why an archive.** It is the one format the three code bases already write and
read alike, and it carries its own check: an engine's run that did not describe
this model's states would be refused exactly as a doctored file is.

**Runs an engine holds.** The states are most of a run -- 51 MB of the far-field
example's 51.4, and over a hundred on the largest assessment -- and a chart reads
a dozen series. So a `run` job carries `{"keep": true}`, and the engine keeps the
results in memory under the job's id and writes the archive without `y.f64` and
`mem.f64` (0.04 MB for the example): its meta says `onEngine`, with the run's
mass-balance audit, the one thing the page shows that needs every state, worked
out there (Julia's renamed to the page's fields).
- *The worker* checks it as a stored run is checked (`checkLayout`, which
  `restoreResults` uses too) against its own build, and holds an `EngineResults`
  (`src/worker/engine-results.js`): a `Results` with `y` null, answering for
  outputs, parameters, held states and the Jacobian from the build. `columns`
  awaits `fetchSeries` -- a parameter's value worked out here, everything else
  posted to `/engine/runs/<id>/series` by label and read back as the labels'
  values one series after another (`seriesMany` throws, so nothing works one out
  here unawares). A refusal is posted as `columns-failed`: the page says it as
  the run's problem, keeps the run, unmarks the columns so the next drawing asks
  again, and rejects what was waiting on them (an export says *Not exported*).
- *What needs every state* -- `dataset` (a save where the server cannot put
  the file together itself, see below, and Keep this run where the engine
  cannot keep it, see *Runs beside*), and
  `re-evaluate` where the engine cannot work the edit out itself (see below) --
  calls `materialize`: the whole run fetched from
  `/engine/runs/<id>/archive`, restored over the same build, and the engine
  told to let go of it; asked twice at once it is fetched once, and a series
  fetch caught by the engine letting go is answered here.
- *The engines* answer `series`, `archive`, `forget` and the readings below
  beside the jobs (a
  thread of their own in Python, a task in Julia), so a page reading one run is
  not kept waiting by the next solving; each ends with `done` or `error` under
  its own id.
- *The server* asks with `Engine.ask` -- a question id, an event to wait on
  (900 s at most), answered from the engine's output -- and holds one run a
  page: a run taken by its page replaces the page's last (`client`), one nobody
  has asked about for two hours (`KEPT_RUN_FOR`) is let go of, and an engine
  restarted since holds none (`generation`, bumped at every start), which the
  server says as gone. `/engine/info` counts the runs held (`held`).

Measured on the far-field example: the series an engine sends are the ones
worked out in the browser from the same states, to the bit, on Python and on
Julia; the whole run, asked for, takes 1.3 to 1.5 s. Measured on
the examples: Python's run of `four-compartment.json` matches the browser's to
1e-15 of each series' peak, Julia's (fast by default) to 1.7e-5; the two
engines' samples of `biosphere.json` have identical draws -- the design is the
same -- and series within 1.9e-5.

**Readings an engine works out.** What the diagram shows of a run -- what each
block holds and each line carries at every output time (`heldAndCarried`, in
sim/flows.js) --, *Where it goes* (`flowAccount`, beside it), what moves
between a scene's shapes (`sceneFlows`, in sim/sceneflows.js) and a chain read
by place for a Profile part (`chainProfile`, in sim/profiles.js) read every
state but come to a few series. Over a run an engine holds, the worker posts
the question to `/engine/runs/<id>/holdings` or `/engine/runs/<id>/account`
(`{family}`), `/engine/runs/<id>/scene-flows` (`{shapes, nuclide}`, each shape
its `id` and the blocks it shows, `series` of `{block, index}`) or
`/engine/runs/<id>/profile` (`{chain, nuclide}`; serve.py checks their kinds
first), and the engine works the answer out over its states: the Python package's `kompartment/engine/flows.py` and
`engine/profiles.py`, the Julia package's `engine/flows.jl` and
`engine/profiles.jl` and the C++ engine's `engine/flows.cpp` and
`engine/profiles.cpp`, each the page's arithmetic step for step and in its
order, so the numbers are the page's to the bit -- a far-field path's depths
too, its layers laid out again from the run's first values as `geometryAt`
lays them, into arrays of the reading's own, the path's as they were. A
family's routes are all of them, as `familyRoutes` gives them -- the transfers
and the sources, what a set of waste packages does within itself, decay and
ingrowth from the tables the derivative reads -- of which the diagram reads
those of a line. A transport is read along the compartments each engine's
expansion of it records, as the page's does (`transport_elements`,
`transportElements`). The answer (`holdings_answer`, `account_answer`,
`scene_flows_answer`, `profile_answer`; read by `readReading` in
`src/worker/engine-results.js`) is the header's length (four bytes,
little-endian), the header as JSON -- `{family, families, unit, held, carried,
times}`, `{family, families, unit, places: [{key, label, block}], links:
[{kind, name, from, to}], times}`, `{nuclide, unit, arrows: [{from, to, lines,
others}], times}`, or a chain's fields with `depth` how many depths there are
(null for none) -- zeros to the next multiple of eight bytes, then the numbers
as little-endian doubles: every series it names, `times` each, in the header's
order -- an account's output times first, then its places' series and its
routes' totals -- or a chain's depths and then its values. A family's start that is not
finite is null in the header, as `JSON.stringify` writes it. More than
`FLOWS_MOST` numbers of arrows, or `PROFILE_MOST` of a chain, are refused in
the page's words, and so is a name that is no chain. An engine says
in `ready` which readings it answers (`readings`): one from before them drops a
question it does not know and never answers, so serve.py asks an engine no
reading it does not name and says at once that it *is not something this engine
is asked*. A serve.py from before them, left running while the page was
updated, has no route for them and answers 404 *there is no such job*. On
either (`notAskedThere`) the worker brings the run over and works the answer out
itself (`materialize`), and it reads one here too when the run was brought over
while the engine was being asked (`readHeld`). The check is `test/fixtures/flows.json`, which
`test/flows-fixtures.mjs` writes from the browser's own runs of the bundled
examples at a few output times -- the biosphere at its top level and as a
sub-system, the landscape's scenes, the waste packages, the far field with its
paths, recorders, a decay chain -- with their states and what the page read
from them: 89 series, and the 101 places and routes of their accounts --
every kind of route, the waste packages' failures and releases, decay and
ingrowth and what no route accounts for among them -- each engine's equal to
the bit from the same states (`test_flows`, `test/engine/flows.jl`,
`test_engine_flows.py`). And
`test/fixtures/profiles.json`, which `test/profiles-fixtures.mjs` writes from
the cases test/profiles.js asks of the page -- far-field paths on matched and
on reference layers, with cells of their own at the outlet, of two legs, and
one worked out semi-analytically; transports of one to five slices, asked by
each of their names, in units of their own and of stable carbon; and every
name that is no chain: 40 chains read, values and depths each engine's to the
bit, and 14 refusals in the page's words (`test_profiles`,
`test/engine/profiles.jl`, `test_engine_profiles.py`).

Measured on an assessment's model of the scene trials, run on the C++ engine
(20.7 s), its app's first page three Scene parts drawing net arrows: the arrows
were drawn 4.1 s after the run, the engine answering the three in turn (0.9,
2.1 and 2.9 s after they were asked), where with an engine or a server that
does not answer them the worker brought the run over (8.4 s) and worked them out
(3.7 s more), 12.9 s in all. What the diagram shows took 0.8 s a nuclide on the
engine, as in the worker once the run is there, which would first have brought
it over. The tab's renderer held 2.2 to 3.1 GB, and 5.7 to 5.8 GB with the run
brought over. On its page of a Profile part's map of a far-field path beside a
scene in three dimensions: the chain came 0.08 s after it was asked and the
scene's arrows 0.85 s, where with an engine that does not answer the chain the
run was brought over first (9.6 s) and the arrows came after it; the tab held
2.3 GB, and 5.0 GB with the run brought over.

**A run an engine holds is saved where it is held.** Save → Model with results
needs every state, and written in the page the run would come over whole -- on
an assessment, seconds of fetching and every state copied into the worker and
the page -- for `zip` to make the file again in the page. So `saveFile` asks
serve.py to put the file together (`saveOnEngine`, `POST
/engine/runs/<id>/save`) and sends what the page writes itself: the model and
the data file it carries (`modelEntries`, which a ZIP of the model writes too),
a sample's entries where one is saved as well, and the page's account of the
save, the fields of the run's meta it writes (`model`, `name`, `stamp`,
`timing`, `log`). `frameSave` frames them -- the header's length (four bytes,
little-endian), the header as JSON, `{file, meta, entries: [{name, size,
after}]}`, then each entry's bytes -- and serve.py reads the frame as views of
the body, refuses one that does not add up or that names an entry the run's
own (`save_request`), and takes a body up to `MOST_SAVE_BODY`: a model's limit
and a gigabyte more for a sample (`MOST_SAMPLE_BYTES`). It asks the engine for
the run's archive (`archive`, as `materialize` does) and writes the file
(`assemble_save`) in the page's order -- the page's entries, the run's meta,
its arrays, a sample's -- the meta the engine's in the page's order of fields
(`META_KEYS`), with the page's account in place of the engine's and no `held`
among the statistics, as `datasetEntries` writes it; the arrays copied as they
lie in the engine's archive, the compressed bytes, CRC and sizes from its
central directory and the data found past each local header. Its writer,
`_ZipOut`, writes as `zip` does: sizes before the data, no data descriptors,
no ZIP64 (refused past 4 GB, as the page refuses), and a page's entry deflated
only while the file's deflated data stays within what the page's reader
inflates (`INFLATE_ALLOWANCE`, `MAX_INFLATED`). The file waits under a ticket
for one fetch, ten minutes at most (`SAVE_KEPT_FOR`, the sweep), and the run
stays on the engine. With a save dialog the page pipes the fetch into the file
chosen (`writeSavedOnEngine`), and a dialog cancelled lets the file go
(`/engine/saves/<ticket>/forget`); without one, a link downloads it
(`downloadSavedOnEngine`). A link carries no header, so `GET
/engine/saves/<ticket>` asks for no token -- the ticket is the secret -- while
its host and origin are checked as every other request's are; and the file is
named by `Content-Disposition`, which a browser takes over the link's own name,
so the page sends the name it suggests (`file`). A server from before this
answers 404 *there is no such job*, and the run is brought over and written in
the page. The check: test_service.py's `SavedStraight` -- a file put together
from an archive made for it, the frame's refusals, the tickets, the limits
against the page's -- and the routes on the Python engine; and
node/worker_engine.mjs, the file put together where the run is held against
what the page's worker writes of the same run brought over: the same entries
in the same order, the arrays byte for byte and every field of the meta, on
the Python engine in the suite and on C++ and Julia by hand. In a page of the
biosphere example on the Python engine, saved through the dialog, cancelled
there and downloaded: no message between the page and its worker, the file
read back by the page's own reader, and the run still held on the engine.

**A sample an engine holds is saved from there too.** Saved with the run, a
sample's realisations came over whole -- `EngineSample.entries` fetched every
one, a batch of series at a time -- only to be sent back to serve.py in the
save's body. Now the page asks the worker for the sample's entries without
the series (`requestSampleEntries(prob, { series: false })`): `sampleEntries(…,
{ series: false })` makes the meta, the times, the draws and which
realisations ran from what the worker holds anyway, and leaves the series'
entry without bytes, `size` what they come to. `frameSave` writes it into the
header as `fromSample` (the size, none of it in the body) and names the sample
(`sample`, the id it is held under); `save_request` takes one such entry, the
series, after the run's, and refuses anything else of the kind. serve.py asks
the engine holding the sample for its archive too, as for the run's, and copies
the series as they lie in it -- or, where the engine deflated them and the
file's deflated data would then pass what the page's reader inflates, inflates
them as they are copied and stores them, as the page's own writer would, the
sizes and check sum checked against the archive's; a series not the size the
page has for them is another sample, and refused. A server from before this
would take a frame naming a sample for one without it and write the file
without the series, so the page asks only a server that says it takes them
(`saves` in `/engine/info`: `["run", "sample"]`), as said when the page was
opened: a server started in its place meanwhile does what that one did, unless it
is an older one. A sample held in the page, a run solved in the page, and a server from
before this have the sample's entries made in the page, every realisation
fetched where an engine holds them. The check: test_service.py's
`SavedStraight` -- the series copied, stored past the allowance, damaged, not
the page's size, and the frame's refusals -- and the route on the Python
engine against the engine's own archive of the sample; and
node/worker_engine.mjs, the file's sample against what the page's worker writes
of the same sample, entry for entry, on the Python engine in the suite and on
C++ and Julia by hand. In a page of the biosphere example, 2,000 realisations
on the C++ engine saved with the run: the tab at 0.30 GB where it went to 0.96,
serve.py at 44 MB where it held 731, no click of its own for the dialog where
one was asked, and the two files' entries the same, their arrays to the check
sum.

**The C++ engine writes an archive as it makes it.** Every archive it writes --
a run's after its job, the one `archive` asks for (a save put together by
serve.py, a run brought over), a sample's, a results file of the command line
-- goes to its file an entry at a time (`write_zip`, cpp/src/io/zip.cpp):
`write_dataset_archive` hands it the states a time at a time and the recorders'
histories one after another, `write_sample_archive` the series a series at a
time, each read where the run or the sample holds it (`ZipSource`). Made whole
first, the states were laid end to end, copied into bytes and copied again into
the archive beside the run that holds them: on an assessment, 1.1 GB of states
took the engine from 3.0 GB to 7.3 GB, and its allocator kept them. The bytes
are those the archive made whole has: an entry's check sum and sizes are known
before its header -- one stored is read once for its sum and once to be
written, one deflated (only while the deflated total stays within what the
page's reader inflates, so at most 256 MB) is deflated a piece at a time, which
zlib makes the same bytes of as of it whole -- and the sum is zlib's where
there is zlib, the same sum many times quicker. An archive that would pass 4 GB
is refused, as `zip` refuses it here, where its offsets wrapped before; a file
not written whole is removed. The check: test_zip.cpp, against the writer as it
was (kept in the test) for entries handed over in pieces of a byte to a
megabyte, deflated and stored, under and past the allowance, and a run's and a
sample's archive written as made against the same made whole. On the
assessment, Save → Model with results took 3.2 s where it took 6.3, and the
engine held no more for it. The Python and Julia engines still make an archive
whole before they write it.

**A results file opened on an engine.** A file saved with its run was read
whole into the tab to be opened -- `file.arrayBuffer()`, unzipped, the states
read into arrays of their own and handed to the worker -- on an assessment a
gigabyte, for a run an engine could hold. Where the engine chosen beside Run
opens files (`opens` in `/engine/info`), `engineDirectory` reads the file's
directory from its end (`zipDirectory`, src/io/zip.js: null for what needs ZIP64
or does not read so, which is read whole as before) and `readModelFile` reads
only what `readHere` says -- everything outside `results/`, and the run's meta
and the sample's -- from where each lies (`unzipFile`, the same checks and
allowance as `unzip`). `readDatasetAccount` makes the dataset of that, the file
in it: the import chooser describes it as before, the size question is asked of
what is read here, and `openDataset` posts the worker the file (`open-file`),
which a message carries without its bytes. The file goes to serve.py as a
request's body (`/engine/files?client=`), which serve.py writes to its folder as
it arrives (`put_file`): handed over by the page as soon as it knows the file is
one (`handOver`), so that it travels while the model in it is read and set up,
and the id it is kept under passed on to the worker (`handed`) -- or let go of,
where the open goes no further; a worker given none hands the file over itself.
A page that goes while it sends is not always heard to go -- on macOS the word of
it can be lost with what was still on its way -- and one that is silent has not
gone: the browser sends nothing while a cloud folder or a network disk is itself
fetching the file. So nothing is timed: the system asks the other end of a silent
connection every ten seconds whether it is there (`ask_after`: TCP's keep-alive),
and ends the read when three times go unanswered.
The worker asks the engine to open it in `open` jobs -- `part` "run", then
"sample" -- whose path serve.py alone gives (a page's is dropped; another
page's file is 410). Each engine reads the run as
the page reads one, against its build of the page's model, refused in the
page's words (`restore_results`; the C++ engine's `open_run` reads the states
from where they lie straight into the run's rows through `ZipReader`,
cpp/src/io/zipread.cpp, a piece at a time, checked against the build before a
state is read), and the sample as `readSample` and `sampleResult` read it --
readers new to each engine (`read_sample`, `sample_results` and `load_sample` in
Python; `read_sample`, `sample_results` in Julia; `open_sample` in C++). Each
keeps them as a `run` or `probabilistic` job with `keep` keeps one: their
archives without states or series, with the file's stamp and log rather than
the engine's, in the slot of what they open (`Job.slot`), so they take the
place of the page's run and sample. The worker holds them as it holds runs the
engine made (`restoreOnEngine`, `EngineSample`) and tells serve.py to let the
file go; serve.py lets one go too when its page goes, and when nothing has asked
for it for ten minutes -- not while a job that opens it waits. Where the server
takes no file (404, 405), none this large (413) or has no room for it (507), or
the engine opens none ("is not a kind of job"), the worker reads the file
itself (`openHere`, which `open-dataset` uses). The Python and Julia engines
read the file whole first, as they write one whole. The check: test_service.py's
`HandedOver` and the route on the Python engine (the states and the series the
file's, another page's file and a page's path refused); node/worker_engine.mjs,
a file of a run and a sample opened on the engine against the same file opened
in the worker -- the columns and every question of the sample the same, to the
bit, nothing brought over, a run of another model refused, the file read in the
worker with no engine -- on the Python engine in the suite and on C++ and Julia
by hand; cpp/tests/test_zipread.cpp, the reader against the writer and its
refusals, and a run and a sample read back and written again byte for byte;
Julia's test/io/service.jl. The C++ reader takes nothing a file says on trust
that would have it make room for more than the file holds or read past what
it made: a count of the meta past what a double holds whole is none, a stored
entry that says it is more than it takes is damaged, an entry is checked as it
would be read (`ZipReader::check`) before the rows or the series are made for
it, and rows narrower than the build's state vector are refused with the
layout. On an assessment's results file of 1.1 GB, opened on the C++ engine:
no question about the file's size, the tab at 1.9 GB where it went to 2.4
(2.2 GB where 2.7 once the chart is drawn), and 8.5 s where it took 6.9 after
the question -- the file handed over in 1.8 s, beside the model's reading --
with the engine holding the run at 3.1 GB. Of the 8.5 s, 2.6 are the engine
writing what it sends of the run without its states and 1.1 the worker reading
it: the account of its 688,922 series, 247 MB of indented JSON, which every run
of that model an engine holds sends.

**And one opened beside.** Open a run… read its file whole in the tab and
restored the run in a worker of its own, every state in it and the model built
again there. Where serve.py says it holds a file's run beside the page's own
(`opens` lists `beside`), the page reads only the model and hands the file over
as it reads it (`openRunBeside`, `engineDirectory(file, { beside: true })`),
and a worker of the run's own (`startBesideFromFile`) asks the engine to open
it as an opened file is opened, with `beside` in the job's options
(`besideOf`): serve.py holds it under `<page>#kept`, slot "kept", as a run kept
beside is held -- replacing neither the run on show nor the page's sample, kept
while the page is heard from, let go of with the page or when it is forgotten
(the engine run the `done` carries) -- and the sample beside it only until its
bands are read (`keep: false`, then forgotten on the engine). A server from
before this would have held it in the run on show's place, so the page asks
only one that says so; anywhere else the run is read as it was, in the tab or,
where the engine cannot open the file, in its worker. Tested by serve.py's
slots and holds (`test_a_run_opened_beside_is_held_beside_the_run_on_show_and_replaces_none`)
and through the page's worker against each engine (`beside` in
worker_engine.mjs's `openFile`: held under its own id, one more run held, the
run on show still answering, the same series and bands). Measured on the
assessment's results file, opened as the run on show and then beside it on the
C++ engine, by the page from before this and then by this one, twice: 7.74 and
7.75 s by the page before, 7.73 and 6.87 by this one -- the engine's open and
what it sends taking about as long as the tab's own build did -- the tab at 1.9
to 2.1 GB where it
went to 3.3 to 3.4 (at its peak 2.1 where it reached 4.4), the page's own thread
held 1.6 s in all where it was held 2.1, and the engine holding the run beside
at 3 GB. Both spend most of a second of the page's thread setting the run
beside into what is shown.

**And smaller where the C++ engine holds it.** Measured on the largest
assessment (332,575 states at 429 output times), a run the C++ engine held was
the model as the engine reads it, 111 MB; its build, 380 MB; the run, 1,227 MB,
1,141 MB of it the states; and its 688,922 outputs described, 1,339 MB -- a
JSON object each, its keys as text, its index and dimensions arrays of their
own -- with 81 MB more of the same labels again in the set the first series
asked for made. The outputs are now made a descriptor at a time and handed
over (`each_output`), and a run keeps of them only each label and what its
series is read from (`OutputIndex::where`: the source, the slot, the states it
sums or a derived value's rule), from which `find_output` makes the
descriptor a series is read by. What the archive says of them (`by_block_of`,
or the list whole for a page from before) is written in the pass that makes
that index, and a label asked for is looked up in it (`has`). The archive's and
the run log's counts are the index's (`output_count`). What asks for the list
whole -- the command line's result files, a calibration -- still has it, made
then; a probabilistic run's realisations share one index made whole, as before.
The index is 99 MB where the descriptors were 1,339; held by the engine through
serve.py, the run on show takes it to 1.7 GB where it took it to 2.9 (at its
peak 1.8 where it reached 3.0), and with a run opened beside it 3.3 where it
went to 5.9 -- the same engine before this and then this one, twice each, in
about the same time. `test_outputs` reads every series of the five models of
test/fixtures/byblock.json through the index and through the whole descriptor,
to the bit, and checks the descriptors handed over one at a time against the
list `outputs_of` makes. The Python and Julia engines still keep a run's
descriptors whole.

**Samples an engine holds.** A sample is every realisation of every kept series
-- 2,000 realisations of `biosphere.json`'s 40 kept series over 400 times is
256 MB -- and the page draws their bands. So a `probabilistic` job that is a
sample (not a tornado or a sensitivity design) carries `{"keep": true}` too: the
engine keeps the `ProbabilisticResults` under the job's id and writes the sample
without its series (`sample_entries(…, series=False)`, `onEngine` in the
sample's meta). The worker holds what every analysis reads whole and costs
little: the times, the draws, which realisations ran, the outputs and the plan.
- *One interface for both.* `lastProb.sample` is a `LocalSample`
  (`sim-worker.js`, over the arrays the run filled) or an `EngineSample`
  (`src/worker/engine-sample.js`). Each answers `series(ks)` (every realisation),
  `columns(ks, at)`, `realisation(ks, i)`, `bands(percentiles, mask)` and
  `entries({stamp})`, so every handler is written once and asks for what it
  reads: a time a column; a peak (`peakTime`, `ownPeaks`) or an input's influence
  over time (`overTime`) every realisation of the one series; a category's test
  the series it names (`sortInto`); the table's realisation one row of each. A
  varied parameter's values are its draws, never asked for. `EngineSample`
  keeps the series it fetched whole while they come to 128 MB, the oldest let
  go first, so a dialog asked about one output at one time after another fetches
  it once; a series asked for twice in one question is two arrays, each handed
  over on its own.
- *In turn.* Every question about the sample goes through `inTurn`, a promise
  chain, so the answers leave in the order asked even when one waits on the
  engine -- a histogram of a time the reader has moved off cannot arrive after
  the one they moved to -- and after each wait a handler checks the sample is
  still `lastProb`.
- *The questions* go to `/engine/runs/<id>/bands`, `realisations`, `column` and
  `realisation` (serve.py checks their fields first: whole numbers, a list of
  numbers, a mask of 0 and 1 or null) and come back as little-endian doubles:
  `bands` per series a run per percentile, the mean, the deviation and its
  count, and the median's two intervals, each a value a time or one for a
  varied parameter; the others each series asked for, one after another. Both
  engines' bands are the page's `bandsOf` to the bit. Python's were rewritten for
  it: each series sorted once, for the quantiles and the median's intervals both;
  sums by `numpy.add.accumulate`, which is sequential by definition, where
  `sum` is pairwise down a lone column; and -0 put before 0 among equal values,
  as a typed array's sort and Julia's leave them, where NumPy's sort left them in
  any order (the old loops differed from the page there). 100 series × 400
  times × 1,000 realisations take 1.3 s, where the loops took 8.6.
- *Saving* (`sample-entries`) fetches every realisation, a batch of series at a
  time (64 MB of doubles a request), into one array in the sample's precision,
  and writes it with `sampleEntries`. The engine's `archive` of a sample is the
  whole sample as one ZIP, which the worker could not open past 256 MB an entry
  (`unzip`'s inflate cap).
- *Letting go.* `holdSample` tells the engine to forget the sample it replaces,
  and `prob-forget` (Discard sample) does too; an engine answering 404 or 410
  makes the reply `gone`, and the worker lets go of its copy. The server holds
  one run and one sample a page (`slot`: a sample does not replace the run it is
  drawn over), and a page that goes (`pagehide`) posts
  `/engine/clients/<client>/forget`, which lets go of everything held for it
  and for its scenarios (`<client>#<scenario>`), and stops their jobs not yet
  done -- a page going into the back/forward cache too, where it lets go of its
  runs (`letRunsGo`, see *Runs let go as the page is left*).
- *How large.* A tab's limits -- 1 GiB in double without asking, 4 GiB at the
  reader's word -- are about a tab. A sample an engine keeps may come to what the
  machine's memory allows: serve.py says that memory in `/engine/info`
  (`memory`, from `sysconf`), the page draws `engineLimits` from it -- double and
  no question up to an eighth, half at the reader's word, never below a tab's --
  and sends them with the run (`limits`, the job's `most` and `asked`), which the
  engines take only for a sample they keep (`most_bytes`, `asked_bytes`). A
  tornado's or a design's runs come back whole, so a tab's limits stay theirs.
  Python's pooled run now fills one array per series as each chunk comes back,
  and lets the chunk go, where it kept every chunk and then concatenated: on a
  488 MB sample the parent's peak fell from 1,188 MB to 831 MB.

Measured on `biosphere.json` with 2,000 realisations: the worker holds 249 MB
(its heap and array buffers) with the sample made in the browser, 5.4 MB with it
on Python or on Julia. Asked the same questions -- other percentiles, a screen,
a distribution at a time and at each realisation's peak, a histogram, a
scatter, What drove it, a realisation, the mean, the matrix -- the sample on
Python answers as the same sample opened in the page does, to the bit
(`python/tests/node/worker_engine.mjs`), and `test/run.js` drives the worker
against an engine of its own making through every question.

**How far along a sample is.** A sample's progress events carry `done` and
`total`, after each realisation, and `part` while the realisations are solved:
how far along the ones being solved are between them, in realisations -- each
its share of the output times passed (`grid_share`, the reading `gridShare`
makes here), summed over the engine's threads or processes -- so the page's bar
moves while a realisation of minutes is solved, as the pool here moves it
(`(done + part) / total` in `engineArchive`). Each engine's sample runner hears
its realisations' runs through their own progress hook and says the sum at most
ten times a second (`on_part`, `PART_EVERY`); serve.py passes `part` on with the
rest. The numbers are the same with it or without: the hook only listens.

**How many at once.** An engine solves a sample's realisations side by side,
the C++ and Julia engines on a thread each, every core by default, the Python
engine on a process each, one by default; and each holds what a worker of the
pool here does. So the worker sends it `workers` no more than six tenths of
the machine's memory -- which serve.py says, and the page sends as
`limits.memory` -- has room for (`engineWorkers`, `engineRealisationBytes` in
src/worker/prob-pool.js), at the pool's own reckoning of a realisation, and
says so to the footer (`engine-memory`) where that decided. Measured by the
engine's peak physical footprint on an assessment of 315,085 states at 429
times, a realisation came to 2.9 GB on the C++ engine and 1.9 GB on the Julia
one, under the pool's 3.4 GB; the Python engine's process is reckoned 2 GB
more for its build. Resident memory is no measure of it on macOS, which
compresses what is not in use: five at once were 13.7 GB resident and
16.2 GB in all. The memory bounds how many realisations at once, not the cores,
so the worker sends the cores apart, as `threads`: the reader's number, or 0 for
every core (`engineThreads`). The C++ engine holds no more realisations at once
than `workers` (`at_once` in `ProbabilisticOptions`) and splits each it solves
in the model's parts over all of `threads` (below); the Julia and Python engines
take `workers` for both, and so does the C++ engine where a page from before
sends only that. The footer says how many at a time where the memory decided
(`poolNote`: *2 at a time*).

**Or two at a time, in their parts, on the C++ engine.** Whole realisations
side by side slow each other down, sharing the machine's memory: on the
assessment above ten took 1.8 times as long each as one alone. The C++ engine
solves a sample's realisations two at a time instead (`PROB_IN_PARTS_AT_ONCE`),
each on a build of its own and in the model's parts on half the threads it has
(one at a time on all of them where half would be one thread), as a replayed
realisation is -- `run_whole_or_split` with the realisation's build,
each part's build set by name (`set_inputs`) -- where a run of the model on
those threads would be split, by auto's plan, and is expected to be at least
half as many times faster as there are threads (`realisations_in_parts`).
`run_plan` with `weighed` makes that plan: a split asked for is weighed as auto
weighs one, so that *always* on a small model does not have a sample of it
build its parts in every realisation, and nothing is split where splitting is
switched off. Two at a time, because the slowest part sets a realisation's time
while the cores of the parts done wait, and the parts of a second realisation
fill them: on the assessment the engine kept six of its ten cores busy on
average one at a time, and seven two at a time. Each on half the threads,
because two each on every thread were twice as many threads as cores: two runs
of the assessment at once took 16.9 s each on five of the ten threads where
each on all ten took 20.0, at 6.5 GB where it was 7.3, and on four each 17.7 to
20.2 s; through the page, after a run of the model, ten took 98.5 s each on five
threads where each on all ten took 110.0, the engine at 7.2 GB at its peak where
it was 9.0, and 86.9 s with the page told the machine had sixteen gigabytes.
*Cores* below the machine's is the threads in all: at 4 on ten cores the ten
took 148.8 s, each on two threads, where each on four -- eight threads, twice
what was asked -- took 94.1. The sample's `stats.threads` is then 2 and
`stats.parts` the threads each was split over, which the notice at the end says
(`coresText`: *two at a time, each split over 5 cores*) and the run log too. A
realisation in parts agrees with it solved whole to within the tolerance, as a
split run does -- on the assessment a median of 2e-5 of each series' peak, and
its worst series the one an ordinary run of the model split differs most in, by
as much, at seventeen times the absolute tolerance -- so the sample's bands move
in their last digits; and where its parts are solved apart (auto, once it has
timed the model), it is its replay to the bit, whichever realisation it was
solved beside and on however many threads. Should one be solved whole after
all, its split not adding up, the rest are shared out side by side, each whole,
as they would have been. On the assessment, ten realisations through the page
took 122 s two at a time, each split over 8 threads, where one at a time they
took 141 and side by side, each whole, 194; the engine was 11 GB resident at
most, where it was 7.8 one at a time and reached 27 side by side. Where the
memory holds the engine to fewer realisations at once than the cores, they are
two at a time all the same, or one where it has room for no more, each split
over its share of every core (`at_once`; *How many at once*). With the page
told the machine had sixteen gigabytes -- room for two of the assessment's --
ten took 114 s,
where held to two threads auto's plan split none of them and two at a time
whole took 563; the engine's peak footprint was 8.9 GB where it was 7.7. Told
eight -- room for one -- they took 138 s one at a time, at 5.4 GB. A second
realisation in parts added 3.4 GB to the first's, under the 3.6 GB the page
reckons a realisation of the model at, so its bound holds for realisations in
parts as well. The Julia and Python engines solve each realisation whole.

**Each part a bin of its own, on the C++ engine.** A bin of several parts
takes at least the steps its stiffest part needs, and often more -- on the
assessment six parts that took at most 1,846 steps alone took 2,658 together
-- so once a run of the model has been timed, auto there makes each part a bin
of its own instead of packing them by their states into a bin per thread
(`part_bins` in `SPLIT_CONSTANTS`, `plan_split`), the threads taking the bins
largest first, up to sixteen parts a thread -- on three threads each, nearly
eleven a thread, two of the assessment's at once took 21 s apart and 41.7 s in
three bins by states; past that, and for a split asked for (*always*), they
are packed as the application packs them. Not before a
run has been timed: what a whole solve takes is reckoned from a split's bins
(`whole_solve_ms`), and parts alone, each taking fewer steps than the whole,
made the assessment's half of it, and with it the gain a sample is solved in
parts by (`realisations_in_parts`) -- so a model's first split is packed by
states, and what it learns stands for the runs after it. The account's
`workers` is then the threads the bins ran on, not the bins, and no more of
them run at once than the threads the plan was made for. A realisation of a
sample solved so counts in the bar by how much of its parts is solved, having
no clock, where another counts by the output times it has passed
(`grid_share`): by the slowest part's clock it counted for nothing until its
last part had begun. On the assessment an ordinary run took 11.5 s on ten
threads where, packed by states (six bins, once timed), it took 15.8, and 13.5 s
on four where it took 21.5; the spread through the page, after a run of the
model, 105 s on ten cores where it took 128, and 89 s with *Cores* at 4 where it
took 174 -- each of the two then on every thread, which with *Cores* at 4 left
cores free for the other -- at an engine peak of 8.9 GB where it was 7.9, and
7.7 where it was 7.2. The uranium chain, 56,475 of the 332,575 states and 11.4 s
alone, sets the floor: no packing runs the model sooner. The browser and the
Python and Julia engines solve a timed model's parts apart as well since (*Parts
solved apart*, above).

**Parts kept built, and their inputs found at once, on the C++ engine.**
Measured on the assessment, a pair of realisations in parts kept the ten
threads 97 % busy, each part running about 1.6 times as slowly as alone -- 27 %
more cycles an instruction on the performance cores, whose four share a cache,
a clock 6 % lower with every core busy, a sixth of the time on the two
efficiency cores at half the speed, and some waiting for a core -- which is the
machine's, not the schedule's: eight threads, one queue over both realisations
and a higher class for the chain's thread were no quicker. What could be taken
away was work that gives the same answer every realisation. A part's build
reads the model's whole description, every other material switched off,
however few states the part holds -- 0.28 s a part, 8.9 of the 44 s one
thread's work a realisation comes to -- and the inputs it is given were found
by `distributed_slots`, which read every slot of every parameter for a
distribution of its own: 97 ms a part, 3.1 s a realisation. The search now
passes over at once a block none of whose entries gives one, where `value_at`
reads the block's own at every tuple: 0.5 ms a part, the same slots in the same
order (`test_probabilistic` holds it to the search slot by slot on 65 models,
four made up so that a block's own distribution spans an index list). And each
of the two tasks keeps the parts it builds for the realisations it solves after
(`KeptParts`, handed to `run_split` through `PreparedRun::keep`): a part is
taken out while it runs, given that realisation's inputs by name
(`set_inputs`) as one built anew is, and given back after it -- as a whole
build is kept from one realisation to the next side by side and given its
inputs (`apply_realisation`), a run starting from its build and its inputs
whatever ran on it before: the recorders primed, the far-field paths restarted
and their layers pinned, the events drawn. One built anew is kept only while
the process holds less than six tenths of the machine's memory
(`KEEP_PARTS_SHARE`, the share the page plans an engine's realisations at once
by; `machine_memory` and `process_memory`, `util/memory`: the footprint on
macOS, the resident set on Linux, the working set on Windows), and none where
that cannot be told; one whose run failed or was stopped is not given back,
and a plan of other bins lets go of those kept (`keep_only`). A kept part of
the assessment holds about 200 MB, its project and system carrying the whole
model's blocks with its other materials off. The numbers are the same kept or
not: `test_split` holds five models' parts, kept from a run with other inputs,
to them built anew, to the bit -- every part kept, some kept and some built, a
bin of other jobs, no room, a part whose run fails -- and `test_probabilistic`
the four samples in parts with every part kept and with none, kept building
half as many at most (`parts_built`), each realisation its replay built anew
to the bit as before. On the assessment ten realisations after a run of the
model took 71 s where they took 82 -- 78.6 with the inputs found at once alone
-- every value the same to the bit, the engine at 18 GB at its peak where it
was 5.6; before a run, packed by states into five bins a realisation, 128 to
133 s where they took 134 to 137, at 10.4 GB where it was 8. Less than the
quarter of the work taken away, since the uranium chain still sets each
realisation's time: 11 to 12 s with every core busy.

**Stop.** The worker tells the server (`fetch(…, {keepalive: true})`, since the
page may end the worker next) and the server tells the engine. A run stops at
its next progress report -- Python through `signal`, Julia by returning `false`
from `on_progress` -- and a replayed realisation is a run: each engine's
`run_realisation` takes the run's progress callback, which says how far along
it is and stops it. A probabilistic run's realisations each stop at their next
progress report too, however long each is: the sample runners take a stop
(`stopped` in C++ and Julia, `signal` in Python, which hands an event to the
processes it shares the realisations with and cancels the chunks not begun),
ask it in every realisation's progress callback, and raise `SolverError`
`aborted` once every thread or process has let go -- a stop, not a failure.
Between realisations, the service's own callback raises as before. If the
engine has not stopped 2 s later, the server ends the process, and every run
and sample it holds with it, and the next job starts it again. (Python's
`SolverError` pickles itself whole, `__reduce__`: a process pool sends an
error back pickled, and one built from its message alone never arrived -- the
pool's caller waited for ever.)

**Reuse.** Pressing Run on an unchanged model works the algebra out again over
the states held rather than solving (`re-evaluate`). Not across a change of
engine: the reuse test includes `results.engine`, so choosing Julia and pressing
Run is Julia's solve. A re-evaluation over an engine's states keeps saying which
engine solved them -- and over a run an engine holds it is worked out there, a
`re-evaluate` job (`reevaluateOnEngine`): the job names the run and carries the
edited model; the engine builds it, refuses as the worker does -- `NotReused`,
*the model remembers* (a recorder, or a semi-analytical far-field path) or *the
states moved* (`state_signature`, the worker's `stateSignature`) -- and
otherwise holds a run of the edited model over the same states, written as a
kept run is and held in place of the old one (`Job.keep`, slot `run`). A refusal
or a run no engine holds (410) is a `reused` that is not, and the page solves;
a server or an engine that does not know the job, and the worker brings the
states here and works the edit out itself. On the 55,728-state assessment held by
the C++ engine, Run on the unchanged model took 10.8 s and 14.7 MB -- the
stateless archive a run sends -- where bringing the run here took 20.9 s and
137 MB.

**Security.** The server listens on 127.0.0.1 only, and every request under
`/engine/` must name it as it was started (`Host` -- a page elsewhere can point a
name of its own at 127.0.0.1), come from it (`Origin`, where sent) and carry the
token, compared in constant time -- but for the fetch of a file put together to
save (`/engine/saves/<ticket>`), which a download makes without a header of its
own: its ticket, random, unguessable and good for one fetch, is the secret. A
model is code to an engine: without these, any page open in the same browser
could post one.

**It answers to its own name only** (`_its_name` in `serve.py`): 127.0.0.1 or localhost,
whatever the port, since a tunnel to this machine has one of its own. That is asked of a
file as well as of an engine. A page elsewhere that has pointed its own name here reads
what is answered as if it were its own, and one of the files, the page itself, has the
token in it.

**A server started again.** The token is new at each start, so a page left open over
one would be refused everything, with the engines right there. A refusal for the
token says so in a header (`X-Kompartment-Refused: token`), and `engineFetch`
(`src/sim/engineserver.js`), which every request of the page and of its workers goes
through, then reads the page's own address once more for the token there is now and
asks again with that. It opens nothing to a page of another site, which cannot read
this one: that is why the token stands in it. A request that sends a model or a file
asks for `/engine/info` first (`large`), so that the lot is sent once.

**What is refused is read all the same** (`_turn_away`). A connection that closes under
a browser that is still sending is, to the browser, a server that cannot be reached, and
what the server said is lost: that it has no room for a results file (507), say, on which
the worker opens the file itself. What little is sent, up to `MOST_UNHEARD`, is read
before the answer, and the connection goes on being used. Of more the answer goes first,
for one who listens while sending and stops; what still comes is read for nobody, and the
connection is closed and said to be, since what was left on it would be taken for the next
request. One who sends nothing for `UNHEARD_FOR` seconds is not waited for. A page that
goes while it sends or is being answered is not told of in the terminal
(`Server.handle_error`).

**The analyses on an engine.** The page sends the engine with `tornado`, `gsa`,
`replay`, `optimise` and `local-sensitivity` too, and the worker hands each to
the engine as a job of its own kind:
- *A tornado or a sensitivity design* is a `probabilistic` job with `tornado`
  or `gsa` in its options (`designHere`, `designOnEngine`). The worker then draws
  the design as a run here draws it (`designFor`, one build) and refuses the
  engine's runs unless every input the engine set is the design's value to
  1e-9 (`otherDesign`): the analysis pairs each point's outputs with the
  inputs the design here says it had, and a sensitivity design's own data
  (`gsaDesign`) is this one. The result is held as `runDesign`'s is, the kept
  series without the varied parameters beside them. Julia's sample counts a
  tornado's swung inputs from 0 on the way out (`_sample_stats`), as the page
  counts them.
- *A replay* is a `replay` job: one realisation as an ordinary run, held by the
  engine as a run is, its archive's meta saying which realisation and what its
  inputs were (`replayed`).
- *A calibration* is a `calibrate` job, its best so far said as a progress
  `detail` that the server passes on and the worker posts as
  `optimise-progress`; *dy/dp* a `local-sensitivity` job. Each writes its answer
  as JSON (a number that is not finite as null, as `JSON.stringify` writes it),
  fetched with `engineArchive(…, { raw: true })`; dy/dp sends every state the page
  shows, and the elasticities are worked out here. A calibration reports
  `precision` beside its values (`precisionAround` in `src/sim/calibrate.js`,
  after the search, its runs not counted among its evaluations, so a
  calibration's steps and counts are what the engines' are), and so does each
  engine's, worked out there by the same arithmetic: the Python package's
  `kompartment/stats/precision.py`, which agrees with the page's to round-off as
  its runs do, and the Julia package's `stats/precision.jl` and the C++ engine's
  `stats/precision.cpp`, the first the Python package's to the bit and the
  second Julia's. A result without it -- from an engine that does not work it
  out -- gets the dialog's *How well are they known?*, which sends
  `calibration-precision`, answered here by `calibrationPrecision` at the values
  the engine found.
- *Check the run* of a run an engine holds is a `check-run` job
  (`src/sim/enginecheck.js`, sent by the page itself, not the worker): the job
  names the run (`run`, the id the engine holds it under) and carries no model;
  the engine solves the careful run beside it and sets the two against each
  other there -- the Python package's `kompartment/engine/checkrun.py`, which
  gives `compareRuns`'s report to the bit on the same two runs, and Julia's
  `engine/checkrun.jl` and the C++ engine's `engine/checkrun.cpp`, each the
  last one's to the bit, the states named as `stateLabels` names them -- and
  writes the report as JSON (a share that is not finite as null, read back as
  Infinity). Nothing of the run crosses: on a 55,728-state assessment held by
  the C++ engine the check took 7 s and 0.3 MB, where fetching the run into the
  tab and solving it there took 63 s and 140 MB. serve.py takes the job only for
  a run that engine holds for that page in the process it holds it in, and
  answers 410 otherwise; the page then checks the run itself, as it does when
  the server or the engine does not know the job. When the worker brings a run
  over from its engine -- for a save, or a reading or an edit the engine cannot
  work out itself -- it posts `materialized`, and the page stops asking the
  engine about it; until then *Where it goes* says on which engine it is being
  worked out.
- What an engine does not do it refuses before anything runs, as
  `NotOnThisEngine`, and the worker then does it here, posting
  `engine-elsewhere` so the bar says so. Both engines now do everything the
  page sends; the refusal stays for an engine that does not.
- Julia's ports (`julia/src/stats/gsa_design.jl`, `stats/optimise.jl`,
  `stats/precision.jl`, `engine/calibrate.jl`, `engine/localsens.jl`,
  `engine/paramtangent.jl`) are the Python package's step for step, checked
  against it bit for bit by `julia/tools/analysis_fixtures.py` and
  `julia/test/engine/analyses.jl`: every design's points, every step of a
  calibration and how well its values are known, and dy/dp on the examples whose
  augmented system is factorised dense. From 24 states one may be factorised
  sparse, by the application's sparse LUs in both engines, to the bit as well; a
  dense one above 200 states is each engine's own LAPACK, and the two then
  agree to round-off (2e-13 of a series' peak on biosphere, the same steps). A design's
  sin, cos and asin are the C library's in both, as numpy's are; V8's can
  differ in the last bit, which `otherDesign`'s 1e-9 allows. Julia's runner
  takes the augmented system as Python's does (`equations` in `run_project`).

Measured on the examples through the worker (`python/tests/node/worker_engine.mjs`,
which drives it against a running server): a tornado's and a Morris, Sobol,
eFAST, RBD-FAST or DGSM design's tables, a calibration's values and number of
evaluations, and dy/dp, with its elasticities, are the browser's to round-off
or exactly, on either engine (dy/dp to 2.5e-13 of a series' peak on Julia); a
replay's inputs are the same, its series as the engine's runs agree (1.5e-12
Python, 1.6e-5 Julia).

**Scenarios beside the chosen one.** Each scenario's worker sends its run to
the engine as a page of its own -- `scenarioEngine(name)`, the page's client and
the scenario's name -- so the server holds one run a scenario beside the chosen
one's, and replaces a scenario's run with its next one alone. The engine takes
them one after another, the page queueing them as it queues them for cores
(`pumpScenarios`); a scenario's states are reused only from the same engine.
Dropping a scenario (`dropScenario`) asks its worker to stop the job -- the
worker waits on the engine, so it hears -- before ending it, and tells the
server to let its run go (`forgetEngineRun`, by the `engineRun` the done
payload carries for a run an engine holds).

**Several jobs at once.** An engine says in `ready` how many jobs it takes at
once (`concurrent`): Julia one a thread, each job a task of its own; Python one,
since a run holds the interpreter while it solves. The server keeps an engine's
running jobs by id (`Engine.running`) and sends it that many, the rest queued.
A job stopped while others run is let go of for its page after the grace and
finished by the engine in its own time (a run it kept for nobody is then
forgotten); only when every job it is on is being stopped is the process
ended. Three runs of a far-field model at once on Julia took as long as one.

**No build in the page for a run an engine holds.** The engine sends `page` in
the archive's meta: the outputs as the page lists them, each parameter's one
value with it, the nuclides, the length of the state vector, how df/dy was had
and what the zero floor held -- what `donePayload` reads of a run besides its
series. The worker then holds the run without building the model (on the
largest assessment that is 5.3 s and 280 MB); it builds it when the whole run is
brought here (`materialize`), checks the run against it then, and checks that
its list of outputs is the engine's, in the same order, since the page numbers
the series as the engine listed them. A run with no build has no generated code
to show (the code view says so). On the examples the engine's `page` is what
the page's own run of the model says, field for field.

**Its outputs a block at a time.** That `page` listed every output whole, an
object each: on the largest assessment 688,922 of them, 247 MB of indented JSON
written and deflated by the engine and inflated and parsed in the worker, for
every run an engine kept and every results file it opened. The
worker now asks for them a block at a time (`KEPT`: `outputs: "by block"`
beside `keep`), and the engine sends `page.byBlock` in place of `page.outputs`:
every index name, kind, list of dimensions and unit once; runs of outputs of
one block with the same kind, dimensions, place of the nuclide in the index,
unit, change over the run and one value for it; each output's index as numbers;
and those values. The worker reads it back into the same list, once
(`unpackOutputs` in src/sim/byblock.js, from `EngineResults.outputs`):
a label is its block and its index, a nuclide the name at its place. What a
worker beside is handed of a kept run carries it so (`engineData`), and reads it
back itself. An output that is not what its block and its index make of it
sends the list whole, as an engine from before this does, not knowing the
option, and the worker reads that as it always did. Each engine writes the same
lists in the same order (`_by_block`, `_service_by_block`, `by_block_of`) as
`packOutputs` there writes them from the page's own list: each one's
service test compares what it sends of five models with test/fixtures/byblock.json
-- four examples and one made up for what none has: a unit that changes within
a block, a nuclide second in its index, an index without one, values for the
run, derived values -- which run.js checks is what the script writes now, and
reads back, with every example's list, to the page's. The models in it are as
the page holds them once opened (`setModel`): the Julia engine settles a
model's derived units when it runs one, and a flux out of a set of waste
packages then has no unit of its own. A derived value's nuclide is null either
way, where the page's own list leaves it out. Through the page's own worker
(`byBlock` in python/tests/node/worker_engine.mjs) the made-up model's run on
the engine reads as the run here, on all three engines. Measured on the
assessment's results file of 1.1 GB opened on the C++ engine, by the page from
before this and then by this one: open in 6.7 s where it took 9.4; the
engine writing for 1.1 s where it wrote for 2.8, the meta 11.8 MB where it was
247 and the archive 1.1 MB where it was 7.0, and at most 3.0 GB held where it
held 4.1; the tab at 1.1 GB where it went to 1.9 (1.4 and 2.3 with a chart
drawn). What the engine still spends writing is mostly describing the outputs,
which it needs to answer for a series by its label.

**And to the page a block at a time.** Every finished run crosses from the
worker to the page so too (`postDone`, `packPayload`), and the page lists the
outputs again as it takes the message (`unpackPayload`, where it takes a
`done` from its worker, a scenario's or one beside): cloned whole, the
assessment's list was 133 MB, 0.4 s serialised in the worker and 0.7 s rebuilt
on the page's own thread, which can do nothing else meanwhile; packed, 2.6 MB,
0.2 s packed and 0.1 s read back. A run an engine holds hands on the engine's
own packing (`page.byBlock`), and a list that will not go so crosses whole. A
run solved on the page's own thread crosses nothing and is not packed. The
page's list is the one a run here makes, key for key: `donePayload` gives a
derived value a null nuclide, as an engine does. The suite's worker harness
and the engine driver take a `done` as the page does (`askRaw` for what was
sent). Measured on the assessment's results file opened on the C++ engine, by
the page from before this and then by this one, twice: the open in 5.2 s where
it took 6.3, of which from the worker being asked to the run on the page 3.3 s
where it was 4.2; the page's thread held for 0.20 s at once taking it where it
was held 0.57; the tab at 0.89 GB where it went to 1.1 (1.2 and 1.4 with a
chart drawn). (The first pair's open through this page took 12.2 s: its
upload of the file to serve.py, which the page waits for and which nothing
here changes, took six seconds longer while the machine was busy.)

**And held once.** Listed whole, the assessment's outputs are a hundred
megabytes of objects, and they were listed again wherever a run was held: in
the worker holding the run on show, in every worker holding a run kept or
opened beside it, and on the page for every run it had -- the same model's run
run again, kept, or opened from its file each listing its own. A worker holding
a run an engine keeps now reads the engine's packing an output at a time
(`PackedOutputs` in src/sim/byblock.js: `length`; `at(k)`, the object
`unpackOutputs` makes of output `k`, made when it is asked for; `labelAt(k)`,
its label alone; output `k`'s run found by halving) and sends it on as it came
(`donePayload`). The page lists a packing once for the runs whose packings are
the same, value for value (`listOutputs`, which remembers the last eight lists
weakly, so that a run let go of lets its list go), and what it works out from a
list -- the order of its series, its series by block, and where each label is
(`labelIndex`, which the Chart and the Table worked out again at every drawing
beside another run) -- is kept by the list, not by the run. Nothing on the page
writes into a list or into an output in it, so runs sharing one cannot tell.
run.js reads the packing of each of the five models test/fixtures/byblock.json
is made from both ways, output for output, and checks that a packing alike
shares the list and one at other values does not. Measured on the assessment
run on the C++ engine, kept, run again, saved, opened and opened again beside,
by the page from before this and then by this one, twice each, with a full
collection forced in the page and every worker before each reading: the page
and its workers held 480 MB of heap at the end where they held 880, the page's
own 370 to 400 MB throughout where it rose to 620 as runs came; a worker
holding an engine's run 17 MB where it held 114; and the tab 1.6 GB where it
was 2.0, at its peak 2.3 where it reached 2.9 to 3.0. Each step that hands the
page a run -- keeping it, running again, opening the file and opening it beside
-- took 0.7 to 1.3 s less.

## Asking where a file goes

Save… says *Asks where to put it.* under every kind of file. `saveFile` asks
for the model, `saveText` for the run log, and `saveExport` for everything else
written to disk -- the data as Excel or HDF5, the results as CSV or HDF5, the
realisations -- from Save… and from the table's and the chart's menus alike.
Each is `showSaveFilePicker`, with a download only where the browser has no such
dialog, and the notice says which of the two happened.

**Made first, asked second.** The bytes exist before the dialog opens, so what
can be refused -- no run, nothing chosen, realisations the worker no longer
holds -- is refused before a folder has been chosen. The test pins the order in
`downloadRealisations` and `downloadHDF5`.

**A click lasts five seconds.** Measured in Chrome 155:
`navigator.userActivation.isActive` is still true 4.5 s after a click and false
at 5.5 s, and `showSaveFilePicker` then throws a `SecurityError` (*Must be
handling a user gesture to show a file picker*). A thousand realisations
fetched from the worker, or a large run zipped with its model, can take longer
than that. So `showSavePicker` looks first: with the click spent it opens a small
*Ready to save* window, and the dialog opens out of that window's own **Save…**.
Closing the window rejects with an `AbortError`, which every caller already
treats as the cancel it is. `saveFile` goes through it too.

**The types are checked before the gesture.** An invalid MIME type in `types`
is a `TypeError` even with no click behind it, so a wrong one would turn every
export into a download; the three in `EXPORT_TYPES` pass. Headless Chrome answers
a real call with an `AbortError` at once, so the browser check stubs
`window.showSaveFilePicker` and records whether the click still counted when it
was called.

## The file Save writes back to

`src/ui/filehandles.js`. `state.fileHandle` is the file, `state.fileStamp` which
writing of it this page last read or wrote (its size and time), and
`state.savedText` the model's text as it is in the file. *Is there anything to
save?* is `state.savedText !== undoStack.cur` (`isUnsaved`), the undo stack's
own snapshot: it holds everything a file holds, the places of the blocks
included, and undoing back to what was saved is back to nothing to save.

**The text as it was written, not as it is.** Writing a large model takes a
moment and the editor stays open meanwhile, so `saveFile` and `saveToFile` take
the snapshot before they write and record that one. An edit made during the
write is then still unsaved after it.

**A file opened is a file written back to**, when `writesBack` says that it holds
a model alone: its name ends as one does (`.json`, `.json.gz`) and it was read as
one, since an archive may be called anything. An archive holds results
beside its model and an Ecolego project is not this format, and Save would put
the bare model in the place of either. The handle comes from
`showOpenFilePicker`, which *Open…* uses where there is one, or from
`getAsFileSystemHandle` on what is dropped -- asked for while the drop is being
handled, since the list is emptied after it.

**Somebody else's writing is not written over unasked.** `saveToFile` reads the
file's stamp before it writes and compares it with its own (`movedOn`), which is
what makes it safe to hold on to a handle for as long as a draft lives. A file
that has been moved or removed has no stamp and is written again where the
browser allows. One whose stamp the page never came to know, having gone before it
could look at what it had written, has `NOT_KNOWN`, which is no writing of it at
all, and Save asks. The file is looked at as the window comes to the front too
(`lookAtItsFile`), and what another has written there is said, once for each time:
the model on screen is then in no file, whatever the button said.

**One question for all the saves that wait for it.** A file on a slow drive takes a while
to be looked at, and ⌘S can be pressed again meanwhile. Each save takes down how many
such questions there have been (`askedToReplace`), and one that finds the file moved on
after another has asked leaves it at what that one was answered. One pressed while the
question stands (`askingToReplace`) is no answer to it and does nothing.

**One writer of a file at a time** (`turnAt`). A file that two writers are open on holds
what the one that is closed last has written, and a browser does not say which of two
that will be: with ⌘S pressed again while a save is on its way, the older model could
end up in the file. So a save takes its turn when it is asked for, and waits for those
to the same file before it. *Save as* waits for nobody, being the way out where a disk
does not answer.

**One of the browser's dialogs at a time** (`oneFileDialog`). A page that asks for a
second is refused with the error of a page that may not ask at all, which is what
sends a file to the downloads folder; so a second is not asked for, and is answered
as a dialog that was closed.

## What takes a while, and what it was asked of

A file is written, another is read, a run ends and its answer is on its way. Each takes
as long as it takes, and the page can be used all the while: by the end of it another
model may be open, the same one may have been changed or run again, and somebody may be
typing. So whatever waits takes down what it was asked of, and looks when it comes
back.

| Whether it is the same… | goes by |
|---|---|
| model | `state.opened`, an object of its own for each model that is opened. `whileOpen()` takes it down and gives a function that says whether it is that one still. An edit, an undo and Apply leave it as it is |
| model as it was | `state.rev`, which moves with every edit that can change a number |
| run | `state.results` for the one on show, and `state.runId` for the one that is going |
| opening | `openings`, which counts every model asked for |

**A file is written of what was there when Save was pressed** (`takeForSaving` in
`src/ui/app.js`): a copy of the model, its text, its data file, its run and that run's
log. Everything after that -- the run fetched from its worker, the browser's dialog, the
writing -- reads the copy and never `state`. `wasSaved` makes the file the one that the next
Save writes to only where the model is open still. Where it is not, the file goes among
those opened lately, and the notice says which model it holds (`savedNote`). The model
itself has been put aside by then, or has been brought back since: `becameOf` follows it
from the one to the other, however often, and `savedPutAside` says there what `wasSaved`
says of one that is open, that it is in that file. One that was changed between the save
and its being put aside is unsaved still. The two are compared without the times they
were saved (`editedText`), since of two saves on their way the first one's are in it.

**Of the models asked for, the last one is opened**, whichever is there first. Each way of
opening one that has to wait -- a file, an example, a draft -- starts with `beginOpening`
and asks after every wait whether another has been asked for since (`overtaken`).
`setModel` counts as one more itself, for *New* and whatever else has nothing to wait
for; an opening that goes on after it, as a file does that brings its run, says that
the model on screen is its own (`landed`). A file counts from when it was chosen or
dropped and not from when it could be read, which on a drive that has gone to sleep
is seconds later. The bar at the foot belongs to the last:
an opening that begins takes away that of the one before. A file that was overtaken is said
not to have been opened, since somebody chose it. An example gone past in the list with
the arrow keys is not worth a word, and a draft stays in the list it was taken from.

**What is replaced is kept before what replaces it is drawn.** A file may be a model by
every rule there is and still have something in it that a view cannot draw; that is a
mistake in the tool, and by then the page must not have lost anything. So `setModel` goes
in this order. The new model is made ready, its keys, its units, its layout: what fails
here leaves the open one as it was. Then the open one is put aside, with what is being
typed in it. Then all that says what the new one is, its file, its history, what it was
opened as, or ⌘S would write the one into the other's file. And then it is drawn. The
hint that a refused file has left the open model alone is given only where it has.

**A run does not outlive its model.** `setModel` ends whatever is going, of any kind, and
says so (`endRunOfLeftModel`). It does not wait for the worker as Stop does, since nothing
that one holds is on show any more. What waited for the run that was left, as an export
does for its series, is told that it has gone (`letGoOf` and `letSampleGo`, with
`CLOSED`): the answer will not come, and a promise that nobody settles holds up its
file for as long as the page lives.

**An answer does not open its window over somebody.** A window takes the keyboard as it
opens, and the rest of the word being typed would go into it. `showAnswer` opens it by
itself only where nobody types or drags (`handsAreBusy` in `src/ui/keyboard.js`: a box
typed in less than two seconds ago, or not read yet, or a button of the mouse held
down) and there is neither a window in front nor a menu. Otherwise the notice has the
button **Show it**. `whenHandsAreFree` is for what is there in a moment and is said only
where it has to wait; the window it was asked for in is not in its way (`cameInFront`). A window
that was closed while its answer was on its way stays closed. The last answer of each
kind is kept until the next, or until the model goes, and *Analyse* has a line for it.

**Nor does it draw a window again under the hand.** A button drawn again between the press
and the release gets no click. What the result of an import would be comes a moment after a
tick, when the hand is on *Import*, and the rows of the command box change as a run is over:
both wait until nothing is held (`isHeld`).

**A window that lists what is in the model asks again if the model has moved.** *Optimise* and
the sweep have the worker name the parameters first. Where `state.rev` is another by
the time they come, they are asked for once more.

`resources/tests/site/test-chrome-kompartment-waits.py` has a gate for each kind of wait --
a file read or written, an answer of the server, of the browser's database or of a
worker -- shuts one, does something else meanwhile, and lets through what stands there.

## A draft for every window

`src/ui/autosave.js`. A draft is what a page writes down of its model a moment
after each change (`autosaver`), and what the next page to open is offered
(`offerDraft`).

**One for each page that opens**, under an id of its own (`draftStore`). Two
windows never write over one another's, and a page that has just opened writes
over nothing: what the window was working on before is another page's draft, and
stands until it is answered. Which one that was is in `sessionStorage`, the
window's own, which lasts a reload. A window duplicated by the browser has a
copy of it, so `look` says of each draft whether its page is still open.

**Which pages are open is asked of the browser's locks.** Every page holds
`kompartment.page.<id>` for as long as it lives, and the browser lets a lock go
with its page however the page went: closed, crashed or killed. No timer, no
*last seen* time that a sleeping machine makes old, and nothing to clean up. The
lock is let go on `pagehide` and taken again on `pageshow`, because a page
holding one does not go into the back/forward cache.

**Where.** The database `kompartment.drafts`, in two stores: `about`, a few
hundred bytes for each draft, and `models`, the text. A page starting up reads
the first and never the models it does not open. Writing a 35 MB model takes
time, so how long the writer waits for the typing to stop follows what the last
writing cost (`SETTLE_SHARE`), from one second up to six. No edit waits longer than
ten (`AT_LATEST`), however many come after it: whoever types a number every other
second into a large model is never done typing.

**A page on its way out hears no more answers.** What has changed since the last
write goes two ways at once (`hurry`): into `localStorage`, which is written
before the call returns and holds 3 MB (`MOST`), and into the database with an
explicit `commit()`, which in Chrome gets up to about 800 kB through and in
Safari nothing. The next page to open moves what is in `localStorage` into the
database (`moveIn`); that is also how a draft from before there were ids comes
in. A handle to a file cannot go into `localStorage`, which holds text. The draft
says there which of the page's files it was in, by a number (`fileId`), and takes the
handle that the database has only where that is of the same one: what the page wrote
there before may be another model, in another file, and Save would write the one
over the other.

**What is under way as the page goes is taken back.** A browser keeps a page that
is left for another, to come back to, and Safari keeps with it a transaction it was
in the middle of: whatever another page asks of the same stores is then not
answered for as long as that one is kept. Closing the connection does not help;
aborting the transaction does. So `browserdb.js` aborts on `pagehide` what it has
no answer to yet, the opening of the database among it, and asks nothing while the
page is away -- a page hears that it is hidden after it has heard that it goes, and
writes its draft when it is hidden. Shown again (`pageshow`), it asks all of it once
more, and who asked notices only that it took its time. `hurry` alone begins
anything on the way out, and what it tells to `commit()` leaves nothing standing. That
is so of what begins there only. A write that was under way already keeps the next page
waiting in Safari whether it is told to `commit()` or not, so it is taken back there
too, and what must not be lost with it is written elsewhere first.

**A question begins at once** where the connection stands: in the same turn, not in the
next, since what is drawn meanwhile may take seconds and a write that has not begun is
none that a closed window leaves behind. It never begins before one that was asked for
earlier and waits still (`behind`), or a model that is let go of and then kept would be
kept first and let go of after.

**A database may open and then answer nothing**, for another page kept so or a
browser at fault, and the tool has to start all the same. A question is given up
after five seconds (`PATIENCE`), a model after ten and one more for every four
million characters (`patienceFor`), counted one at a time so that those a computer
sleeps through are none of them; and nothing more is asked for half a minute, or
twice as long as the last time. The draft is in `localStorage` then, where
`?model=draft` finds it, and a model too large for that is refused with a word of
what is wrong (`NOT_ANSWERED`).

**A model in a file as it stands** has a draft too, marked `unsaved: false`: it
is offered with *Open it again* to the window that had it, for a day, and to no
other. **What is not worth a draft** has none (`draftNow`): an example or a new
model as it comes, and a link's model until it is edited.

**What is put aside** (`src/ui/aside.js`) is not a draft: the last five models that
another took the place of, kept for the next visit in a database of their own. One
that the database will not take is written into `localStorage` where it is small
(`MOST_BESIDE`) and taken into the database when it can be; one that fits in neither is
in this window only (`only`), and that is said (`onRefused`), since its draft goes as it
leaves the window. Of one that is in both places the one in `localStorage` is the later,
and is what the next page reads. One that is brought back stays in the database until the
page has written it as its own draft, so that there is no moment when it is nowhere.

**One that is on its way there as the page goes** goes into `localStorage` as a draft does
(`hurry`, up to `MOST_GOING`): a window loaded again right after *New* has the model that
was replaced in its list. The handle of its file stays behind, and `filed` says that the
database may have one to ask for. Where there is no room for it, there is one copy left,
the draft this page has of it still, and the draft of the model that took its place is
not written over it but as another page's (`apart`); the next page is offered both. A
page that is shown again takes that one away once it has written its own.

**A draft that is restored** goes on under this page's id with its handle, and
the one it came from is removed in the same transaction that writes the new one
(`takeOver`), so there is always one of them and never two. Where the page goes
before that, `localStorage` says which drafts its own takes the place of (`over`),
and `moveIn` removes them.

`resources/tests/site/test-chrome-kompartment-drafts.py` goes through this section
in a browser; the locked database is Safari's alone, and there the test finds it by
what does not come, in the others by what a page leaves standing.

`browserdb.js` opens the database and answers `{ ok: false, why }` for anything
that goes wrong; nothing throws. Safari's private windows have a database that
refuses some things and Firefox can have none: `write` falls back to
`localStorage`, and a model that fits in neither is refused with its size, once.

## The start window

`src/ui/startdialog.js` holds what a piece of work can begin from. The page itself
still opens on an empty diagram and puts no window in front of anybody: the note on that
diagram (`_renderBlank` in `src/ui/graph.js`) has a button for the window, as the list at
the top and the command box have.

Nothing is written beside an example for it. Its picture is drawn off its own model by
`pictureOf` (`src/ui/modelpicture.js`), which lays out a copy, takes the kinds of block
the model's view shows and draws a line once between two boxes however many transfers
there are; what it says is the beginning of its description (`opening`), and the words
that narrow the list are asked of it (`SHOWS` in `src/domain/shows.js`). A picture takes from
a tenth of a millisecond to five. The examples are read when the window is first
opened, all at once, and held while the page is.

**Which kinds are drawn** is one list for the diagram and the pictures, `DRAWN_KINDS`
in `src/domain/edit.js`: the collection, what one of it is called, and the switch of the
view it goes by. The last part of a block's class is that name (`.gnode-trigger`), and
its colour is a rule of the stylesheet for that class. A kind without a rule is drawn
in the colour of the background and nothing says so, so `test/start.js` holds each kind,
each mark and each rule to one another, both ways.

**Files opened lately** (`src/ui/recent.js`) are kept as the browser's own handles, with
the file's name and the model's, in an IndexedDB of their own, `kompartment.recent`.
Two handles are to one file when the browser says so (`isSameEntry`), not when the names
agree. Several windows write to the list, so it is read again before anything is
added, and one change waits for another. Opening one asks for leave to read it
(`mayRead` in `src/ui/filehandles.js`) before anything else is waited for, since a
browser asks its user only in answer to a press.

**The first model** (`src/ui/firststeps.js`) keeps no place of its own. The next step
is the first of `FIRST_STEPS` that the model and the run do not show as done, asked
again on every edit, run and tab (`renderFirstSteps`, from `renderStaleness`), so an
undo brings a step back and nobody is led through what they have done. The id of the
step is on the page's root as `data-first-step`, and the stylesheet puts the ring on what
the step is about: most of those things are drawn again at every edit, and a class of
their own would go with them. The page keeps two things (`state.steps`): that the chart
has been looked at, and that all of it has been done, after which no edit begins it again.

## One list of the analyses

*Analyse* beside Run, the one in the Simulation section and the command box offer the same
analyses. `src/ui/analyses.js` is the one list of them: what each is called, what it
answers in half a sentence, other words for it, and what it has to wait for as things
stand (`wait`). `analysesStand` in `src/ui/app.js` works out how things stand -- whether the
model builds, whether a run is on show and of what, whether anything has a distribution
-- and `ANALYSIS_OPENS` says what each opens. One that has to wait is listed with the
reason in words under it rather than left out or grey without a word, and the window
looks again before it opens, since a run can begin between the menu and the press.

## Everything by name

⌘K opens a line to type in (`src/ui/commandbox.js`). What it offers is worked out as it
opens (`commandsNow` in `src/ui/app.js`), and again as a run begins or is over under it,
since much of it waits for that (`again`, from `setRunning`): the commands with a button or
a key, named in `COMMANDS` (`src/ui/commands.js`); the diagram's own menus, read as they
stand (`fromMenu`), so that an entry added there is found here; the settings of a run with
what each is set to; the blocks, the examples, the files opened lately, what is put aside,
and the sections of the Help. What has no button of its own is offered only once something
is typed (`found`).

Every word typed has to fit a command, wherever each does (`fits`): the name begins with
it, a word of the name does, it is somewhere in the name, it is the first letters of the
name's words, or it begins one of the command's other words or its heading, in that
order of worth; a word typed in the plural fits what its singular does. Between two that
fit alike the shorter name comes first, and one that is one of many after one that is not.
One that has to wait comes after what can be done, unless what was typed begins its own
name, since Enter on it does nothing. The letters are folded and marked by the search of
the Help (`fold` and `matchRanges` in `src/ui/helpsearch.js`). With nothing typed, the four
used last stand first.

**What does something comes before what is written about it.** The sections of the Help
and the examples (`ELSEWHERE`) stand after every command, setting and block that has one
of the words typed as a word of its own, in its name or among the others it goes by.
Ranked by their names alone they would be first where it matters most: the Guide's heading
is *Sweeping a parameter* and the command *Parameter sweep*, and the sections come into the
list a moment after it is opened, under a hand that is about to press Enter.

**A sentence, and a slip of the finger.** Small words (`SMALL`) rule nothing out, and a word
may be one of what is said of a command where another is the command's own, which counts for
little (`SAID`). Where nothing has every word, `nearest` takes what has the most of them: a
word weighs the more the fewer commands have it, and one that nothing has is tried as a slip
(`slipped`: of four letters or more, with one too many, one too few, one that is another, or
two that have changed places). The answer is then said to be `near`. Where the first of it
has something for each word, as a word with a letter wrong has, it stands first and Enter
does it; where it has only a part of them (`part`), the search of the Help stands before it,
so that Enter does nothing that was not asked for.

**What only comes near is not marked for Enter where it would act at once** (`actsAtOnce`):
add a block, open another model, cut, undo, or turn a switch over. A near answer to a
word that nothing has is a guess, and most commands open a window, which costs an Escape.
These would change the model for it. The arrow keys and the pointer reach the row as ever.

**What a command turns on or off** says which it is in a box of its own beside the name
(`.cmd-state`) and not in the name: a screen reader is given the row's words one after the
other, and *Dark colours off* is another thing to be told than *Dark colours*. An entry of a
menu that has no explanation there has one here (`MENU_WHAT`), by its way through the menu.

`test/commands.js` holds every named command to something the page does, every key to the
Guide's list, and some fifty words that people type to what they are to find among all of
the sections; `resources/tests/site/test-chrome-kompartment-commands.py` tries the box with
real keys.

## A mistake in the tool

`src/ui/faults.js` has what can be decided without a page, `src/ui/faultstrip.js`
the line above the tabs and the window with the report, and `wireFaults` in
`app.js` puts the two on the page before anything else in `boot`.

**The name of an error says whose it is.** Everything raised about a model has a
class of its own (`BuildError`, `ParseError`, `ValidationError`, `SolverError`,
`EditError`), or is a plain `Error` whose words are meant to be read. A name of
the language's, `TypeError` or `RangeError`, is a mistake in the program
(`isProgramFault`). A test reads `domain/`, `sim/`, `parser/`, `io/` and
`worker/` for a `throw` that would break this; the one there is, in the transport
operation, is known by its words.

**Every way out leads to the one line.** What nobody caught comes by the window's
`error` and `unhandledrejection`. An edit is made inside a `try` that shows why
it was refused, which was also where a mistake in the program went, as a notice
of a few seconds in words about the program. So the error itself is handed to the
notice, and not its message: `flash` tells the two apart, and a mistake goes to
`faultLine.note`. A run's is among the problems instead, where a failed run is
looked for (`showError`, `saidOfRun`), with the report behind **Details…**. What
fails beside the run says it in its own place (`whyOf`). The worker sends the
stack with every error it posts (`postError`).

**An edit cut short is seen by the undo history.** `modelChanged` writes every
finished edit down as text, so a model that differs from the last of them has
been changed and not finished (`editUnfinished`), and **Take the edit back** puts
that text in its place, as does Undo while there is such an edit (`takeBack`):
the step before it is not what was done last. Once the history has the model as
it stands, by a finished edit or another model, there is nothing left to take
back by itself, and the line follows (`settled`).

Two things change the model and are no edit, and `ed.editedText` leaves them out:
the dates a save writes into it, and the `enabled` that `findIndexList` fills in
on an index. Anything else that changes the model outside `modelChanged` would
show as a false *not finished*: it was looked for by pressing about at random
with the comparison made after every press, which found one such thing, a place
on the diagram given to a new block after the step was written down.

**The report** holds no name of the model's: its size, the controls pressed by
their tag, id and class (`pressName`), and the address without what follows `#`,
where a link keeps a whole model. The same mistake again is counted (`faultLog`),
since one in what draws the page comes with every movement of the pointer. It is
said again only where it has cut another edit short, which is looked for a quarter
of a second later and once for all that came meanwhile, as the look writes the
whole model down as text. An edit left half done by whoever put the line away is
theirs to leave: the line keeps the text of the model as it was put away with
(`letBe`), and only another text brings it back.

## A file that is no model

`src/domain/modelshape.js` looks at a file before anything is made of it.
Everything that reads a model takes for granted that a list is a list, and a file
with `"transfers": 5` got as far as the first thing that walked the list, with
the open model half replaced behind it.

**Only the containers are looked at**: whether a value is a list, an object or
neither. Whether a plain value is a number or a text is left to what reads it.
Nothing of the format is refused, in whichever of its ways it is written: `null` is
as good as left out, a list of one name may be written as the name, and a block's
value may stand under its older name, `default`. The form is a table beside the code
that reads it (`BLOCKS`, `SIMULATION`, `MODEL_SHAPE`), and three tests hold it to the
rest: every model in the repository passes, a block of every kind that the editor
makes does, and so does every setting of the solvers'.

`checkShape` throws with the first four places, named by the innermost thing that
has a name. Files, links and the JSON tab all go through it, and `setModel` makes
the new model ready before it lets go of anything of the open one.

**The engines refuse the same files in the same words** (`ModelShapeError`;
`modelshape.py`, `modelshape.jl` and `modelshape.cpp`). A language that walks an
empty object as it walks an empty list would run a file with `"entries": {}` less
the entries somebody wrote, and say of `"transfers": 5` whatever it says of a number
that is walked. They have no table of their own: `python/tools/gen_data.mjs` writes
`MODEL_SHAPE`, with the older spellings of the keys, as `data/modelshape.json` for
Python and for Julia, and `cpp/tools/embed_data.py` compiles that into the C++
engine. So a key added to the table here takes those two commands, and each suite
says when they have not been run. What is said is held to
`test/fixtures/modelshape.json`, the application's own answers for a wrong value in
every place the format has, which `test/modelshape-fixtures.mjs` writes; the Python
tests put every kind of value in every place beside, and ask the application through
Node.

They look where a model comes in from outside: a file, a text, a dictionary given
to `Model`, to a run or to an analysis, the model in a run's archive, and a job
from `serve.py`. `Project` does not, here or there: it is given what has been
looked at. What a dictionary made in Python or Julia holds that a file cannot --
an array, a set -- is let through wherever it stands, since only what reads it can
say whether it will do.

**A key the format has not got is not read**, and is a warning (`unknownKeys`,
called by `modelWarnings`), with the nearest key by `nameDistance`. It runs with
every scan: 3 ms on 12,500 blocks, and the check of the form, run once for a file,
takes 26 ms there.

Found by opening damaged copies of the examples, each with one value taken out
or replaced: of the first 300, about 30 were answered in the program's own words.

**A gap is not a nought.** `Number('')`, `Number(null)` and an empty equation are
all 0, and `null` is how JSON writes a value that is not a number. A point of a
table is therefore refused when one of its numbers is missing
(`normalisePoints`, in each engine, in the same words). What a block lacks is
warned of and not refused (`blankValueWarnings`), since models are saved half
done and an equation may be empty on purpose. It has to know which blocks have
none to write: a transport's counter and its operations carry no equation, and
real projects have them by the dozen.

**A setting of the run that a file leaves out is written down as it is opened**
(`RUN_SETTINGS`, in `materialiseShorthand`), with the value the engines take for
it. The panel, the app and the checks on an edit read `simulation` and would each
have to know those values. Only what is not there is written: `null` and a wrong
value stay as they are and are said.

**What is not there may not become a word.** A browser that is given `undefined`
for a tooltip or for the text of a box writes *undefined* in it. So `el()` leaves
such a property out, and `null` too where the property is a text (`WORDS` in
`src/ui/parts.js`). `resources/tests/site/test-chrome-kompartment-faults.py`
opens a model with a block of every kind and nothing in them but their names, and
the same with `null` everywhere, and looks for the program's own words on every
card, in all settings and on all tabs.

**A list shows what the file says** (`choiceList` in `src/ui/parts.js`). A
`<select>` in which nothing is chosen shows its first option as though the file
had said that, and choosing it is then no change: with an unknown solver the panel
said *stiff, NDF*, and nothing that was done there could make it so. So a value
that is none of the choices becomes one, first in the list and as it is written.
Every list over something a run reads is made with it; the lists over how a
shape or an app looks show what is drawn where the file has a word that is none
of theirs.

**A setting no run takes is said by its key before the run**
(`simulationProblems`). The solver's own settings are held in two tables beside
what refuses them, `SOLVER_NUMBERS` and `SOLVER_WORDS` in `src/domain/project.js`,
and both the `Project` and the scan read those: a test puts every one of them to
both and asks for one answer. The panel is drawn before the scan when a model is
opened, so it is drawn again where the marks have changed (`settingMarks`), which
also takes off the last model's.

**What stands beside a problem is words** (`aboutOf` in `src/ui/faults.js`): the
block, or what was asked for, or the file, and never the class of the error.
`errorParts(e, about)` makes an error ready for `showError`, and `about` also says
that it is no run's: `runProblem.kind` is `'asked'` then, the strip offers to
dismiss it, and neither the heading nor the notice over the results speaks of a
run (`runFailure`).

**An engine's words are shown by one function** (`asRead` in `src/ui/parts.js`).
The engines and the importers say one sentence for any number, `3 block(s)`, and
write a dash as two hyphens. Each says it in its own language, and the tests
compare the four word for word, so the sentences stay as they are. Wherever the
page shows one -- the notice, the strip, a mark, a card, a field's own line, a
window, the report of an import -- `asRead` gives the word the number's form and
puts in the dash. It leaves what stands in double quotes, which is the model's: an
equation with two minuses has two. What the page says in words of its own counts
with `plural`, and `test/lint.js` refuses the other spelling in `src/ui`.

## Verifying the installation

`src/domain/verification.js` has the problems, `src/sim/verify.js` puts them to
whatever solves models, `src/domain/verificationreport.js` says what came of it,
and `src/ui/verifydialog.js` is the window. The suite solves the same problems,
so what a copy is verified with cannot fall behind the program.

**The exact value may not come from the tool.** A problem is a model as a project
file has it and, beside it, a function of time written out in the same file, with
the half-lives as numbers. Were it to ask the tool for a half-life, for the
regularised gamma function or for an earlier answer, a mistake there would stand
on both sides and be missed. A test holds the file to two imports, one that sets
an equation in print and one that reads how a distribution is written.

**The problem goes the way a run goes**: `Project`, `buildSystem`, the solver,
and the series asked for by its label. `verifyProblem` is handed what solves it
(`how`), so an engine gets the same problems by the jobs it always gets, one after
another, under a client name of its own: under the page's it would throw out the
run that is on show. An engine's error about a problem means that it has not
held. `NotOnThisEngine` means that the page does this itself while that engine is
chosen, so it is left out, and said to be. A server that has gone ends the whole
verification, since nothing is then known of any problem.

**How much is let differ is fixed beforehand**, by what a run leaves at a relative
tolerance of 1e-9: some tens of times that, and what is let differ is ten to a
hundred times more again. The suite asks that no problem uses more than a fifth
of it, or another machine's last digits would come to decide. Two are theories'
and not the solvers': a Latin hypercube of a thousand draws can lie no more than
a thousandth from its distribution, and the shares of a variance are estimates
from a sample. The functions of an equation are let differ by 4e-15, since every
browser has its own library of them, and a file by nothing.

**A value near nothing is measured against the line's largest** (`FLOOR`, a
thousandth): the last digits of an inventory that has decayed away are below what
the absolute tolerance resolves, and nobody reads them.

**No digest of the numbers is made.** The equations and the solvers use the
browser's `Math`, whose last bit is its own (`src/domain/fdlibm.js`), so two sound
copies differ there. An outcome is therefore about differences and never about
equality, and it is out of date when the build or the version of the browser has
changed (`outOfDate`).

**The outcome is kept by who solved** (`kompartment.verified.browser`, `.cpp`,
`.julia`, `.python` in `localStorage`), as the lines that were compared and not as
words, so the window and the record are written from it anew. `Infinity` and `NaN`
are written as `{number}`, since JSON makes them null, and a problem that a later
build has not got is passed over.

It runs in a worker of its own, so **Stop** ends the worker and a run of the
model's is not touched.

**Faults put in** say what the problems see, in `test/verification.js`: a
tolerance of 1e-3 in place of 1e-9, no decay, every series late by one output,
every value 2e-3 too large, a sample drawn two hundredths too large, the outputs
of a design handed to other runs, dy/dp a thousandth too large, one solver run
loosely and one that gives up, and one function out in its thirteenth digit. None
of them can be seen on a chart, and each is told.

*About Kompartment* names whose work is in the tool, and a test finds every notice
under `src/` and every file that says on its own that it is under other terms, so
one that comes with a new part has to be named. The terms open the notice's text
in the window: a file called `LICENSE` has no type a server knows, and a link to
it would save it instead of showing it.

## Handing the file over

The reader already had a protocol for this -- `resources/js/rb-handoff.js` in
the kvotab repository -- so `src/ui/handoff.js` is the other half of it and not
a new invention. A tab is opened at `rb.html#handoff=<our origin>`, it announces
itself with `rb-ready` once its listener is installed, the bytes cross as a
transferred `ArrayBuffer`, and it answers `rb-opened` or `rb-error`. Nothing
touches the disk.

**The window is opened before the file exists**, which is the only order that
works. A pop-up is allowed out of a user gesture and not out of a promise that
settles after one, and building a result -- fetching realisation matrices from
the worker, writing the tree -- takes seconds. So the click opens the tab and
returns something to send *to*, and `send` waits for `rb-ready` itself. Every
path that gives up afterwards calls `cancel`, or the tab would sit waiting for a
file that is not coming.

**The bytes are transferred, not cloned.** `writeHDF5` returns a `Uint8Array`
over an exactly-sized buffer, so it goes in the transfer list; a structured
clone of a realisation matrix would be a second copy of hundreds of megabytes on
a page already holding the first. The test asserts the transfer list holds the
same buffer that is in the message, because a copy would work and would only
show up as memory.

**What the reader still needs**: its allow-list, `RB_HANDOFF_ALLOWED_ORIGINS`,
is same-origin by default, so the producing page's origin has to be added there.
Nothing on this side can change that, and the refusal is deliberately quiet --
the reader logs to its own console and ignores the message -- so `send` gives up
after a timeout and says what is likely wrong rather than waiting for a reply
that will never arrive. `?rb=<address>` points this at another copy of the
reader, which is how it was tested.

Checked by writing a real file from the browser and opening it in the browser it
is for: the tree opens, `/Dose` expands to its four nuclides, the confidence-band
control appears -- it only appears when the browser recognises probabilistic data
-- and the line it draws is the mean of the realisations, matching what `h5py`
computes from the same file to float32 precision:

```
mean of the last row  : 3.5926859709e-07
browser drew (last)   : 3.592686072742252e-07
```

**The feature was complete and unreachable.** The panel offers *Probabilistic…*
only where `hasDistributions` is true, and not one bundled example carried a
distribution -- so every part of this worked and nobody could get to it from a
fresh start. Giving `biosphere.json` a realistic set is what closed that, and a
test now asserts an example exists that can be run probabilistically at all.


**Every draw is an inverse CDF**, never a sampler of its own. That one decision
buys three things: a run is a function of its seed alone, so a result is
reproducible and therefore quotable; truncation is the same curve read between
`F(lo)` and `F(hi)`, where rejection sampling would have no bound on how long
it takes and real files truncate a distribution into its own tail; and Latin
hypercube becomes a statement about the uniforms rather than about the shapes.

Checked against an exact answer rather than against itself. One compartment
decaying at a log-uniform rate has `A(t) = exp(-k t)`, and the transformation
is monotone, so the q-th quantile of `A` is `exp(-t * the (1-q)-th quantile of
k)`:

```
   t      5%        50%       95%      exact 5%   exact 50%  exact 95%
  50  0.011889  0.205757  0.569088   0.011606   0.205741   0.570633
```

400 realisations, median agreeing to five figures and the tails inside sampling
error. The sampler is also checked against the *density* in `pdf.js` -- two
formulas written from different sources, agreeing to 0.7% over 40,000 draws.

**What is kept, and what is refused.** A thousand realisations of `model G` would
be 831,314 series by 356 times by 1,000, which is 2.4 terabytes. So a run keeps
the series it is asked for -- the model's endpoints by default, where it has
them -- and for those keeps every realisation, because quantiles need them.
What that costs is said before it is spent and refused past a gigabyte rather
than attempted -- by the dialog, and by the run itself before it solves
anything, for a keep list no dialog made (an app's spread).

**What the model says, and what it is not allowed to do.** Ecolego's
probabilistic settings carry the number of simulations, the sampling and the
seed, and all three corpus models that have them say 1000, Latin hypercube and
a seed.
Those are read. They deliberately do **not** make Run probabilistic: a file
saying 1000 must not turn one press into a thousand integrations of a
23,436-state model, so a probabilistic run is started from its own dialog and
the file's numbers are that dialog's defaults. Model L also
selects 427 parameters for sampling, and those are honoured -- 426 of its 626
distributed values are sampled and the rest keep their numbers.

**Not supported: correlated sampling.** An assessment often ties parameters
together -- model B correlates 210 pairs and model G more -- and
this draws each independently, so its spread is wider than Ecolego's. The
import says so rather than letting the difference pass unremarked. Doing it
properly means a Cholesky factor of the correlation matrix over the normal
scores, which is a day's work and a different one.


## Which inputs the answer depends on

"Sensitivity" names two different things, and it was worth finding out which
one Ecolego means before building either. Its default method is not a
derivative at all:

> **Probabilistic.** A Monte Carlo sample is generated using the linear
> congruent method. This common method is used to estimate a number of
> statistics: 1. Pearson product moment correlation 2. Spearman coefficient
> 3. Standardized Regression Coefficient (SRC) 4. Partial Correlation
> Coefficient (PCC) 5. Standardized Rank Regression Coefficient (SRRC)
> 6. Partial Rank Correlation Coefficient (PRCC) 7. First Order Sensitivity
> Index

-- computed from the sample a probabilistic run has already drawn, and shown as
a ranked table and as *correlation rank coefficients over time*. So this is
built on the run rather than beside it: `runProbabilistic` keeps the values it
set, and the analysis is a pass over them.

**Pearson and Spearman are here; the other five are not.** The reason is cost
rather than difficulty. A correlation is a dot product. SRC, PCC, SRRC and PRCC
are all one multiple regression of the output on *every* input at once, and
model B samples 617 values -- a 617-wide least squares at each of
356 output times, for each series. A first-order index from a plain random
sample needs binning or a second sample designed for it. Those are a separate
piece of work.

The two that are here answer the question the others refine. **Spearman finds
any monotone relationship, Pearson only a straight one**, and the table ranks by
Spearman because monotone-and-bent is the normal case: a log-triangular sorption
coefficient driving a dose is nothing like linear, and ranking by Pearson would
put a genuinely important input below a coincidentally straight one. Where they
disagree the relationship is curved, which is worth a column of its own.

**Checked against a model whose sensitivities are known by construction.**
`A(t) = f·exp(-k·t)`: at t = 0 the output *is* `f`, so `f` must explain it
completely and `k` not at all; late on `k` must dominate and be negative; and a
third parameter, sampled and never read, must correlate with nothing anywhere.

```
t=  0  f 1.000   idle 0.031   k -0.022
t= 10  f 0.746   k -0.650     idle 0.043
t= 60  k -0.975  f  0.223     idle 0.016
k over time: -0.02  -0.65  -0.85  -0.92  -0.95  -0.97  -0.97
```

That last row is the shape a single number cannot report, and is why the chart
is above the table rather than instead of it.

**Where it runs.** In the worker, because the sample lives there -- a thousand
realisations of every kept series is the thing that was deliberately not sent to
the page. The page asks about one output at a time and gets back a ranked table
and the over-time curves for the few that matter.

**Two small decisions that are load-bearing.** The *values* drawn are kept
beside the uniforms that chose them, because a log-uniform's uniform is its
logarithm -- it would rank identically and correlate differently. And a constant
input returns NaN rather than zero: a parameter the model never reads, or a
distribution whose whole range is one value, has no correlation with anything,
and answering 0 would claim it had been measured.

**The other kind is built too**, and is `src/sim/localsens.js`. Differentiating
`y' = f(t, y, p)` with respect to a parameter gives

```
S' = J·S + df/dp,      S(0) = dy0/dp
```

-- a linear system driven by `df/dp`, integrated alongside the states, so one
solve gives the states and every sensitivity at once, each to the solver's own
tolerance rather than to whatever differencing two whole runs would leave.

Three decisions made it affordable, and the second of them was the last
approximation in it.

**`J·S` is one tangent call, not a Jacobian.** The generated tangent already
computes `J·v` for any direction in a single pass -- forming the whole matrix is
that same call repeated once per colour group. `jacobian.jvp` exposes it, which
is 3 ms against 158 on model A, and agrees with forming `J` and
multiplying to 2e-16.

**`df/dp` is differentiated too, by the same generator seeded on the
parameters.** It used to be a one-sided difference — an extra evaluation of the
whole derivative per parameter per step, plus two invariant passes to carry the
perturbed parameter into algebra that had been worked out from the old one —
and it was the only approximation left in the calculation. `buildParamTangent`
in `src/sim/jacobian.js` generates it instead: one pattern pass over parameter
columns, one more tangent function, and `(df/dp)·w` in a single call.

It is one generator, not two. The state tangent and the parameter tangent
differ in exactly three places — which reference carries the seed, which column
set says a quantity is structurally still, and which terms of the assembly
survive — so `jvpSourceFor` takes a `seed` option rather than being copied.
Along a parameter the donor of a transfer is held fixed, so `d(donor × rate)`
loses its first term; decay and ingrowth have coefficients from the half-lives
and drop out altogether.

It is built on first ask and kept, so an ordinary run pays nothing for it.

Three block types are refused rather than approximated, because each carries a
runtime piece that knows how to differentiate along the state and not along a
parameter: a semi-analytical far-field path's convolution, a waste package's
hazard, and a disruptive event's rate. A model with any of them differences
`df/dp` exactly as before, which is what `differenced: true` also forces — the
option exists so the two routes can be run against each other on a model with
no closed form.

A far-field path on cells is differentiated through its own rates. Its cells
are states, held, so along a parameter what moves is the rates: nothing along a
leach rate into the path or the flow of a well it releases into, and along a
diffusivity, a Kd, the travel time or any other setting worked out from a
parameter, the transport matrix's and the release weights' own tangents. In
parameter mode the generator emits `releaseAlongParameter` and `alongParameter`
(src/sim/farfield.js), which apply the tangents `refreshTangent` works out
from the settings' (`coefficientsTangent` in src/domain/farfield.js — the
derivative the Jacobian takes when a setting follows the state) to the cells.
The matched layers are held for the run, as they are when the rates are worked
out at a parameter moved by a difference; reference layers follow their
settings, with `layerDepthsTangent`. Against a central difference of the
derivative it agrees to the difference's own error (1e-10 for a Kd or a
diffusivity, 1e-6 to 1e-8 for the path's own settings, whose df/dp is small
beside its rates). The engines carry the same derivative
(`FarfPath.refresh_tangent` in Python, `farfield_tangent!` in Julia, bit for
bit with Python).

It is what made `farfield.json` solvable at all. Differenced, U-234's leach
rate gave up at t = 2e-6: the leach term was lost to the rounding of U-238's
ingrowth in the vault (2.8e6 Bq a year), a hundredth out against dy/dp's
absolute tolerance of 1e-12. Along a diffusivity it needed an absolute
tolerance of 1e-14 and 300,000–790,000 steps. Generated, every parameter of
the example runs in 3,800–4,300 steps, about a second and a half in the page.
A solve that gives up with a difference in it says that (`differencedFailure`),
the solver's own words its hint without the advice about compartments held at
zero; the variable-order adapter keeps the NDF's `code` on the errors it
rewords, which is what that reads. The engines do the same, to the same words.

What it is worth, measured on the bundled examples: the two routes agree to
between 1e-13 and 1e-5 of the state they are a sensitivity of, and the
generated one takes fewer steps because the difference noise is gone from the
term the step-size controller reads. On `four-compartment.json` — rates of
1e-5 against inventories of 1e10, where a forward difference of `f` loses
everything below the rounding of a number of order 1e9 — it is 366 steps
against 1,981 with all four rates (347 against 1,889 for `p12` alone; the
other three are within two steps of each other either way). On `recorders.json`, 529 against 698 for
`k_out[Cs-137]`. (Measured again when the sensitivity solve moved into the
runner; the counts it replaced were older than that.)

**The iteration matrix has the coupling under its diagonal, and is solved a
block at a time.** `S_j' = J(y)·S_j + df/dp_j(y)`, so the true Jacobian of the
augmented system is `J` down the diagonal and, under the states' block,
`C_j = d(S_j')/dy = (dJ/dy)·S_j + d(df/dp_j)/dy` -- on `J`'s own pattern, since
both terms are derivatives of `J`'s entries. CVODES leaves `C_j` out, and so did
this: Newton converges to the same answer, but each sensitivity's correction
trails the state's by an iteration, and the corrector's test reads the trailing
correction as one that has stopped converging. On the far-field example with its
travel time a parameter that was a million steps of failed iterations at step
sizes no cut could mend; with `C_j` it is 1,840 steps, and the plain run takes
1,756. `C_j` is `J`'s own derivative along `(S_j, e_j)`, both terms at once --
`J` at the state moved by `ε·S_j` and the parameter by `ε`, less `J`, over `ε` --
one more Jacobian per parameter where Newton asks for one, which on a linear
model is once a run; the budget rows take none, as `df/dp` writes them nothing.

The matrix is then block lower triangular, and it is not handed to an LU whole
(`blockMatrix` in `src/sim/localsens.js`, the NDF's `iterationMatrix` option):
`A = I - a·J` is factorised once -- a row the floor holds is the identity in it,
and in every sensitivity's block too, each sensitivity being held with its state
(below) -- the states' block is solved first, and each sensitivity's after it
with `a·C_j` times the states' correction on its right-hand side, none of it on
a held row. Besides doing one factorisation where the whole matrix
took `1 + m`, it never takes a pivot across blocks. An LU of the whole matrix
pivots a state's column on a sensitivity's row wherever the coupling is the
larger entry, and mixes that row's rounding into the state's correction: on the
far-field example the emptied vault's corrections came out hundreds of times
their size, and the Python engine's dense LU took 135,587 steps where the page's
block LU took 1,833. That it is always the NDF is for the same matrix: a
Rosenbrock method puts the Jacobian inside its formula, and an incomplete one
changes its order rather than its speed.

**It is solved as a run.** The augmented system used to go straight to
`variableOrder` with its tolerances and nothing else -- no switch-time restarts,
no discrete events, no recorders primed or fed, none of the model's solver
settings, every compartment floored whatever its own switch said, and the
dialog's progress and Stop handed over under names the solver does not read.
A pulse a thousandth of a year wide between two switch times was stepped over
entirely (A = 0 where the run has 0.61), a `max_step` of 10 over 1,000 years
gave 20 steps where the run takes 106, and a compartment allowed below zero
came out floored. Now `run` takes `equations` -- `{ dydt, y0, abstol,
jacobian, solver, onSegment }`, a system standing over the model's own whose
first `nstate` entries are the states -- and integrates it with everything a run
does. The floor is sized by the vector, so it covers the states and nothing
after them; each sensitivity is held with its state instead (below). `onSegment` tells the equations where each segment starts, because
under `min_change_time` the clock slots are interpolated between two ends
anchored there, and those ends were worked out from the parameter as it was:
they are dropped around each difference. The tangents write the clock slots
exactly at their instant, so after the generated `df/dp` the cache is told to
work them out again. What that leaves is an approximation, and a known one:
the states read the clock-only slots interpolated, while `J·S + df/dp` reads
them at the exact instant -- a difference second order in the interval.
Interpolating the tangents between the same two ends, as the values are, would
close it; that has not been done.

**A compartment the floor holds has a sensitivity of zero.** While *cannot go
negative* holds a state at zero, it is zero for every value of the parameter
near this one, so its `dy/dp` is zero: put there the moment the hold begins --
a moment that moves with the parameter, the jump `S⁺ = S⁻ + (f⁻ - f⁺)·dt*/dp` of
a switching system, which is zero in every row but the held one -- kept there
while the hold lasts, and taken up again from zero when the state is released,
where there is no jump (the push changes sign continuously). The NDF's
`heldWith` option says which rows go with which constrained state, the
sensitivity `n·(j+1)+i` with state `i`: such a row's derivative is held at zero
wherever its state's is, it is put onto zero with its history forgotten
wherever its state is put there (`snapOntoBound`, the projection after an
accepted step, the clamp at an event crossing, the interpolant), and its row of
the iteration matrix is held with its state's, so that in `blockMatrix` the
sensitivities' blocks share the states' held pattern. Integrated as if the floor
were not there, as it was, `A' = -k` from `A(0) = 1` emptied at `t = 1/k` and
its `dA/dk` went on from `-1/k` to `-t` where it is 0, and what `A` fed took
`J·S` of that drift: against central differences of whole runs, an error of
the order of the sensitivity itself, now the differences' own (4e-6 of its
scale at worst on the made-up models, every engine). No other caller of the
NDF passes `heldWith`, and their runs are what they were, bit for bit.

**What cannot be carried is refused** (`uncarried`), since each puts a term in
`dy/dp` that `J·S + df/dp` does not have: a jump inside the run (`jumpsOf`); a
min/max, snapshot or delay -- or a running mean an event switches -- that the
derivative reads, found by walking `readsAlg` back from every transfer, source,
dy/dt term, running-mean target and waste, event and far-field setting; and a
chosen parameter that places a corner, found by moving the parameter's block a
little and asking `switchTimes` again -- of the project the system was laid out
from (`builtFrom`), whose block the layout holds: in a model with transports
that is the builder's own copy, the transports written out, and asked of the
project handed in, which moving the copy's block leaves where it was, the
corner was never seen. A recorder no rate reads is a report and is run.

**The dialog's series are per state.** `r.y` and each block of `r.sens` are one
row per state; the worker used to walk `r.states`, which is one entry per
*block*, so on a model indexed by nuclide the labels landed on the wrong rows
and most states were never offered. `runSensitivity` returns `series`, a label
per state as the chart gives it (`stateSeries`), and the worker reads that.

Checked against exact derivatives rather than against itself. `A(t) = f·e^{-kt}`
has `dA/dk = -t·f·e^{-kt}` and `dA/df = e^{-kt}`, and a two-compartment chain
has `dB/dk = A0·t·e^{-kt}` -- which is the case that has to travel through `J`
rather than arriving straight from `df/dp`:

```
   t        A          dA/dk      exact       dA/df     exact
   30  0.4613825  -13.8414764  -13.8414764  0.3295590  0.3295590
   60  0.1520528   -9.1231651   -9.1231651  0.1086091  0.1086091
```

**The sensitivity block gets its own absolute tolerance**, `atol/|p|`, and that
is not a refinement -- without it the feature failed outright on models it
should have been easy on. `abstol` is an *absolute* floor, and `dy/dp` carries
the units of `y` over the units of `p`, so the tolerance that suits an
inventory is wrong for its derivative by a factor of the parameter. On
`four-compartment.json` -- rates of 1e-5, an inventory of 1e10, so `dy/dp`
reaches 1e13 against an `abstol` of 1e-9 -- the solver was being asked to
resolve a quantity of order 1e13 to a part in 1e22 as it passed through zero.
It rejected 79% of its steps (654,238 failures in 830,031 steps) and hit the
million-step ceiling, so *Sensitivity…* on the simplest bundled example
reported a `SolverError` rather than an answer. Scaled, the same run takes 190
steps and agrees with an independent `dp45` integration to nine significant
figures. This is CVODES's rule for the same problem
(`CVodeSensSStolerances` sets the sensitivity tolerances from the state's over
the parameter scale); a parameter that is zero has no scale to read and keeps
the state's tolerance. The state block now takes the run's own per-compartment
tolerances (`absoluteTolerance`) rather than the bare setting, so the states
are integrated to what the plain run integrates them to. The regression test
is a single compartment `dy/dt = -k·y` with `k = 1e-5` and `y₀ = 1e10`, checked
against `dy/dk = -t·y` at every output time.

**And each sensitivity is weighed against its state over `|p|` as well as
against itself** (the NDF's `weightFloor`): the error `dy_k/dp` is held to is
rtol of the larger of `|dy_k/dp|` and `|y_k|/|p|`, which makes the elasticity
the dialog shows right to rtol. Weighed against itself alone, a sensitivity
negligible beside its state was still asked for rtol of itself, and the
rounding of the large terms its equation cancels down to could deny it that: on
the far-field example's travel time a deep matrix cell's 4.6 came out of terms
of 1e7, its Newton corrections stalled at 2e-9 of it against a test of 3e-9,
and the run never finished. Leaving the sensitivities out of the tests
altogether (CVODES's `errconS` off) finished it too, but was measured unsafe:
two to ten times less accurate on the linear examples, failing outright on
`van-der-pol-stiff.json`, and wrong by nine orders of magnitude on
`michaelis-menten.json`. Weighed against their states they stay under control
-- within a factor of two of the old accuracy on every bundled example against
a run at rtol 1e-12, in the same steps or fewer (813 against 1,783 on
`landscape.json`).

Not every model is reachable even so: `examples/farfield.json` is large for
it, since the augmented system carries a copy of its 1,581 states per
parameter. (It stopped early for another reason too while its path used the
reference layers, whose automatic first layer is 44 nanometres; the example has
the matched layers now, 3.6 mm from the wall.)

Reported as an **elasticity**, `(p/y)·(dy/dp)`, because `dy/dp` carries the units
of both and two parameters measured in different things cannot be compared. The
elasticity is dimensionless -- and on that model it is exactly `-k·t`, which the
test checks.

**Where a parameter cannot reach, the answer is exactly zero** -- and that is the
clearest argument for integrating the sensitivity rather than differencing two
runs. On `biosphere.json`, `leachRate[I-129]` moves the four I-129 states and no
others, since each nuclide has its own rate. Running the model twice and
subtracting gives the other twelve states a change of about `1e-11` of
themselves, which is the solver's own noise, and dividing that by a small `h`
turns it into a large and entirely fictional derivative:

```
state                       y(end)      predicted Δ       observed Δ   as % of y
Repository[I-129]         1.303e+8       -1.3032e+7       -1.2401e+7   4.84e-1
Repository[Cl-36]         4.122e+1        0.0000e+0       3.7623e-11   9.13e-11
Repository[Tc-99]        5.494e+10        0.0000e+0        8.5907e-3   1.56e-11
```

The `4.84e-1%` on the top row is not error either. `k·t = 10` at the end of that
run, so a 1% larger rate really gives `e^{-0.1} - 1 = -9.516%` where the
derivative, being linear, says `-10%` -- the gap is second-order curvature, to
three figures. The test checks against *that* rather than against the raw
difference, which is what makes it a test of the derivative instead of a test of
the step size.

The elasticity of `-10` the first browser run reported was likewise real: an
exponential's elasticity is `-k·t`, and the `-1.3e+14` beside it is only
`-10·y/p` with a parameter of `1e-5`. A raw derivative that large next to one of
`4e-2` on the same screen is precisely why the table leads with the elasticity.


## A shared solubility in moles

A shared availability sums the group's inventories, and the obvious way to do
that is in whatever the model holds them in -- becquerels, for every model here.
That is wrong for the thing a shared scheme exists for. An elemental solubility
is a limit on atoms in solution, so it has to be shared in the isotopic molar
ratios; in becquerels the ratio between U-238 and
U-234 at equal activity is 1:1 and in atoms it is 18,200:1, so a limit shared by
activity holds the short-lived isotope back as hard as the long-lived one and
is a different elemental limit for each. `basis: 'moles'` on the scheme makes
the builder weight each member of the sum by `1/(λ[1/s]·N_A)` -- a build-time
constant per isotope from its half-life, written into the generated line where
the tangent generator treats it as the constant it is -- and the limit becomes
a molar amount. The default stays `amount`, because a model in `mol` is already
right and a model in becquerels with a becquerel limit is at least the model its
author wrote; the dialog explains the difference where the basis is chosen.
Tested with two uranium isotopes at equal activity: a limit of half the atoms
gives the shared ½; a limit of exactly U-234's atoms gives 1/18,201 of the
inventory, where by activity it would have been read as half.

## A run log

A status line is replaced by the next run and is the wrong place to keep an
account of one. The run log is that account -- version, date, settings,
warnings, and the values it was run at where they are not the model's -- and `runlog.js` assembles it from what the worker already reports, so the log and the footer cannot disagree; the page shows it
from a `log` button in the footer, and Save → Model with results writes it into
`results/meta.json` as lines, where a reopened archive shows it first under
"as saved with the results" -- the run's own account, from the page that made
it, ahead of anything the opening page can say.

**What is said of a run is said by the model it was made of.** The model on the page
goes on being edited under the results, and moves no number of a run that is made. So
a run keeps the text of the model it was asked for with (`resultsModel`, read back by
`ranModel`), the unit it counted time in and when it was made (`timeUnit`, `madeAt`),
and the log, the HDF5 file, the axis of the Chart and the head of the Table go by
those (`shownTimeUnit`), as does what the notice over an older run says has changed. A
sample, a tornado, a sweep, a design and dy/dp keep the same of their own, and the
report has the count, the seed and the way of sampling from the sample it shows.
Units are never converted here either: a run beside whose unit is another is not
drawn on this one's axis, and is said to be in it.

Two browser rules decide how the text leaves the page. `showSaveFilePicker` is
only allowed inside a user gesture, so *Save as text…* and Save → Run log call
`saveText` from the click itself, before anything awaits; a download is the
fallback only where there is no such dialog, and the notice then says where the
file went. And a modal `<dialog>` makes the rest of the document inert, so
`copyText`'s fallback for a refused Clipboard API -- a hidden textarea,
selected and copied -- puts the textarea inside the open dialog: appended to
`body` it cannot be selected, and the copy silently takes nothing. Save → Run
log makes the log once and hands the same string to the preview and to the
file, since the log's second line is the time it was made.

## A ceiling on the decay chain

The nuclide picker includes a parent's daughters automatically, between a lower
and an upper half-life bound, and names the intermediates it skipped. The upper
bound is not a display filter: `collapse` treats an un-modelled daughter above `ceiling` as a
sink -- the activity ends there, as at a stable nuclide -- rather than walking
through it, because walking through a fourteen-billion-year nuclide hands its
parent's activity on at the *parent's* rate, and `collapse(['U-236', 'Ra-228',
'Th-228'])` did exactly that: `U-236 → Ra-228` at branching 1. So the ceiling
lives on the model (`simulation.decay_ceiling`, years; `Project.decayCeiling`)
and `decayModelFor` collapses with it, so the pairs the picker shows are the
pairs the run integrates. Default never, since every existing model was
collapsed to the stable ends and is not wrong for it; roots are exempt, since
choosing one is deliberate.

## Reading a series period by period

A curve read as an *average*, a *total*, a *change* or a *rate of change* over
each month or year is four more derived kinds (`period_mean`, `period_sum`,
`period_change`, `period_rate`), because a derived output is already "a number read off a finished curve, worked out
when asked" and a period statistic is exactly that with a length attached. Two
decisions. The boundaries are laid over the run as `t0 + kP` and each period's
number comes from the curve *between* them, interpolated at the boundaries, so
the answer does not depend on the output grid -- a logarithmic grid has no
point at year 7,000 and the annual mean there has to exist anyway. And the
answer is a stair-step on the run's own grid rather than one value per period,
so it draws on the same axis as its source and, more to the point, so `max`
of it is the peak annual mean: a derived output may now be *of* another
derived output, admitted in passes until nothing more can be, with a cycle
left out rather than looped on. What is integrated is the *output* curve, by
the trapezium rule, so the accuracy is the grid's: against `100·e^{−t/2}` every
annual mean is within 0.1% on a 200-point grid and up to 7% high late on a
sixty-point logarithmic one, where the points are most of a year apart and the
rule overshoots a convex curve. Both are in the test, because the second is the
grid a long assessment actually uses -- a period statistic wanted to better
than a few percent needs output times dense enough to carry it.

## Asking more of the sample

Each piece below is a question a real assessment asks of a sample it has
already drawn, and the matrix to answer it is already in the worker.

**Correlated inputs are a permutation, not a sampler.** Iman and Conover (1982)
is the standard for a Latin hypercube sample because of what it preserves: it
reorders the values a column was going to take so the columns' *ranks*
correlate as a target matrix says, and touches nothing else. So every marginal
is exactly what it was, value for value; every input outside a pair keeps
exactly the draws it had -- the guarantee `streamFor` makes, that an input's
sample does not depend on what else is sampled, survives; and because it is a
permutation of the whole column before the run is sliced, the pool still gives
the same design on one core and sixteen. The scores are van der Waerden's,
shuffled on a stream named for the input, so the permutation is as reproducible
as the draws. A target that is not a correlation matrix -- pairwise coefficients
typed one at a time need not be -- is moved to the nearest one that is, by
clipping its eigenvalues and putting the diagonal back, and the size of the
move is reported; the alternative, refusing, would have meant a modeller with
600 inputs could not say "these three are alike" without first proving a
matrix positive definite. Coefficients are Spearman's, which is what a
permutation can promise; Pearson's follows as closely as the marginals allow.
Held inputs take no part. `correlations` on the simulation carries pairs and
groups, a group being every sampled index of one parameter pairwise, which is
the Kd-across-compartments case that comes up.

**The regression family is one inverse.** SRC, PCC and their rank forms had been
left out on cost: a 617-wide least squares at every one of 356 output times.
They are in now for *one* time, the one on screen, and computed from the
correlation matrix `R` of `[inputs, output]` -- with `R⁻¹` its inverse,
`PCC_k = −R⁻¹[k,y] / √(R⁻¹[k,k]·R⁻¹[y,y])`, `SRC = R_xx⁻¹·r_xy` and
`R² = r_xy·SRC` -- so the whole family is one (K+1)-wide Cholesky rather than K
regressions. Constant columns are dropped rather than allowed to make the
matrix singular; a singular matrix anyway (more inputs than realisations, two
inputs that are the same numbers) is reported as "cannot" and not as a large
number. The first-order index is the binning estimator, `√n` bins of equal
count, with the `B/n` the bin means add by noise subtracted and the result
clamped at zero; on `y = 2x₁ + x₂` the two indices come out 4:1, and on
`y = (x − ½)²` -- Spearman 0.000 -- it reads 0.96.

**A category is a definition, membership is computed.** The classification
conditions are kept with the model and evaluated over the run rather than
written down as a list of realisation numbers: `simulation.categories` is a
list of {series, statistic,
comparison, value, include}, the worker sorts the matrix as the run lands and
again on every edit, and *screening* is a `Uint8Array` mask threaded through
`quantiles`, `meanOf`, `atTime`, `ranked`, `overTime`, `regressionMeasures`,
`firstOrderIndex` and `sortedColumn` -- a masked realisation is treated exactly
as a failed one, as if it were not there. `null` when nothing is screened, so
the common case pays nothing. Other is always included. First-true-wins in
list order, so the order is part of the definition and the editor lets it be
changed.

A category that reads a value at a time holds the time, in the model's unit, and
the run finds the nearest of its own output times (`placeOf`). Its number among the
output times, which older files have, is another time as soon as those are edited, so
a file is given the time when it is opened (`sayTimes`). The counts in the editor
come a moment after the edit that asked for them. A realisation goes to the first
category it meets, so what the last sorting says of a row holds while that row and
every one above it sort as they did; `sortsBy` is what a category sorts by, the
sorting comes with those it was made by (`of`), and `countsNow` leaves the others
blank.

**A pair is a pair of numbers.** A realisation that gave no number in one of two
series is in neither when they are set against each other (`inPairs`), or the ranks
of the one would be counted over others than those of the other. The spread of the
median is read off the sorted column at two ranks that are rounded outwards
(`medianSpread`), so that it covers what it says or more.

**The distribution summary is the sorted column.** One output at one time,
sorted once in the worker and sent as a `Float64Array`, so the calculator on
the page answers value↔probability by binary search and never asks again. The
statistics are the plain sample ones; the two intervals are the ones a finite
sample honestly supports -- normal bounds on the mean, and the
Dvoretzky–Kiefer–Wolfowitz band on the whole CDF, `ε = √(ln(2/α)/2n)`, which
holds for any shape and says at a glance what a 99th percentile from a thousand
draws is worth (±4.3%). DKW is the
shape-free version of the same idea and needs no assumption a dose would break.

**A fit is a shape the model can take.** `fit.js` fits only the kinds in
`pdf.js`, so every result is an expression a parameter accepts, and the curve a
fit is drawn and scored with is `densityAt` -- the one the specified
distribution is drawn with. That function cuts a truncated curve exactly where
the sampler does, because both ask `probabilityCuts`. Maximum likelihood is a
closed form for the normal, the log-normal and the two uniforms. For the four
triangles the likelihood is convex in the mode between two neighbouring
realisations, so the best mode is always an order statistic, which leaves the
two ends to search: a profile over the order statistics inside a Nelder–Mead
over the ends' log distance past the extremes, on the sample standardised to
[0, 1]. The double triangle's density jumps at its mode, so its profile also
tries the mode a hair *below* each realisation. Without that candidate its
"maximum" was less likely than the true parameters on a quantile sample, which
is what the test checks. The same jump makes a side whose only realisations
sit at the mode a spike: its end closes in on them and the likelihood grows
without bound, which on a small sample or on tied end values beats every
honest fit. Those candidates are left out -- each side needs a realisation
away from the mode, or none -- and the test checks that too. Moments are the
values' own, not their logarithms'. A
log shape's are Z's moment generating function at kL, carried as
E[e^(−kL(1−Z))] so a spread of hundreds of decades neither overflows nor
underflows; the peak comes from the skewness by bisection and the spread from
the CV. The uniforms' likelihood ends are the sample's extremes, where A² is
infinite by construction, so K–S and A² are taken over the realisations
between them -- the conditional test, since given its ends the rest is a sample
of the same curve. A curve over the histogram is n·f(x)·Δx, or n·f(x)·x·Δln x
on a log axis, so it is in the bars' units either way. All eight shapes by
likelihood take about 0.2 s for 10,000 realisations, run off the click.

**A tornado is a design, and goes through the pool.** Three runs per
variable, with the central one shared: `designFor(…, {tornado})` produces
`2K+1` design points -- point 0 everything at the model's values, point `2s+1`
input `s` at its low percentile, `2s+2` at its high -- and `runProbabilistic`
runs them exactly as it runs realisations, so slicing, stitching, progress and
Stop come for nothing and the result is a matrix a table is read out of. The
central point is bit-identical to the deterministic run, which is the test.
The price is one extra build in the coordinator to learn how many points there
are before the pool can be sized. The inputs that *Vary only some* holds are held
here too. The rows are drawn in the order of what they move, so a row's place says
nothing of its input's: each has the two design points of its ends with it
(`points`), and those are what its window runs again.

**A replay needs no matrix.** Because every input's draws are a function of the
seed and its name, realisation 734 is rebuilt from the settings alone, set into
the system, and run as an ordinary run: `last` in the worker becomes that
`Results`, so the chart, the table, the CSV and the HDF5 export all work on it
with no new code, and the page marks it `replayed` so the status line can say
what is on screen. The inputs it used travel with the payload. A tornado point
replays the same way, which is how "what did the run at Kd-high look like" is
answered in full.

**Bands** are the same `quantiles` at a list the model may carry
(`simulation.percentiles`); the chart draws whatever symmetric pairs arrive,
outermost faintest, and the mean when asked, as a dashed series -- the chart
needed one new idea, `dashed`, and no other.

## The sample's two pictures

Over time, a sample is a band. At one time it is a distribution
(`renderHistograms`, src/ui/histview.js) or a scatter (`renderScatter`,
src/ui/scatterview.js), in the chart's place over the same selection.

**The worker counts and the page draws.** `prob-hist` is asked with the series,
the time, the number of bins and their spacing, and the limits on each series.
Its answer has for each its own bins (`hist`), its summary, the points of its
cumulative curve (`curve`) and how many realisations are over each limit
(`over`), and for all of them the same values counted into one set of bins
(`together`, `histogramTogether` in src/domain/distribution.js). An outline over
a shared axis is drawn from `together` and never from the series' own bins: laid
on another axis those are smeared, a bin here being a part of one there and a
half of the next. `prob-points` answers with the columns unsorted, one value a
realisation, and `realisations`, the number each has: a category that is left
out leaves gaps, and row five of what is left is not realisation five.

**A curve is thinned from the middle.** `cumulativePoints` sends every value of
a sample up to 2,000, and of a larger one all of the values at both ends and
fewer towards the middle (`enoughOf`), since an exceedance of a thousandth is
read at the end. A value that several realisations have is two points, the
share below it and the share at or below it, so that a dose that is nought in a
third of them is a step and not a slope; `stepsTo` says which segments are drawn
as steps.

**The fit is of what is drawn.** `lineFit(x, y, { translate })` takes the
logarithm of both, of one or of neither (`translate` is `log`, `x`, `y` or
`none`), and the equation is written for the axes it was fitted on. A panel with
axes of its own has a fit of its own.

**One frame for both.** `PlotView` (src/ui/plotview.js) holds the canvases. Each
is painted at the size it has on screen and again when that changes; what is
under the pointer is found by the picture (`find`), said in a readout (`say`)
and marked on a second canvas laid over the first (`mark`), so that ten thousand
points are not painted again at each move. `savePicture` lays all of them out
as they are on screen, with their names, the lines under them and the key, and
paints them with the same routines, on a canvas or through `SvgCanvas`; the
axes are therefore made of nothing but paths and texts (src/ui/plotaxes.js).
What a series is drawn in is the look it has on the time chart (`looksTogether`
in src/ui/app.js), and the chips and the tree show those colours while the
picture is up.

The picture before stays, dimmed, until the worker has answered for the next one
(`drawSample`): one that goes and comes back a moment later is a flicker. Tested
in `test/pictures.js` and by
resources/tests/site/test-chrome-kompartment-pictures.py.

## A varied parameter is kept as its draws

`runProbabilistic` leaves every parameter out of the matrix (`source === 'P'`)
and returns `inputs`: the output each varied parameter is, and the column of
`samples` that holds it. A parameter is a slot of `P` that the design writes
once per realisation, so in realisation *i* it is `samples[k][i]` exactly. Held
as a curve it would be that number at every output time, which is `times` times
the memory for nothing: gigabytes against megabytes on an assessment with a
thousand varied values. A tornado or a sensitivity design has no `inputs`,
since its points are not realisations. `ran` says which realisations
integrated, and the pool stitches both like `samples`.

The worker's `withInputs` appends them after the kept series. Each is a series
whose values are one number per realisation, marked in `result.flat` and as
`varied` in the descriptors the page gets. Appending leaves every kept index
where it was, so *What drove it* and the tables number what they always did.
A realisation that did not integrate is NaN in them, as in a kept series.

Everything that reads a series goes through `strideOf` and `timeIn`: the bands,
the summaries and histograms, the scatter's points, the categories and the
sensitivity reply. A flat band is sent as one number per statistic
(`flat: true`), and the page's `bandOf` spreads it over the times when a line
of it is drawn. `prob-matrix` spreads the draws back over the times too
(`acrossTimes`), so a result file has the shape every other series has.

A lookup table is an input the same way. Each of its points that carries a
spread is a slot of `P`, and `lookupPointOutputs` in ../sim/runner.js makes
that slot a series of its own, `SRF [@8700]`, the time as one more index along
the pseudo-list `POINT_LIST`. It is a constant in an ordinary run and reaches
`inputs` like a parameter's series. The table's curve is not in the matrix
either: `wanted` leaves out every kind `canBeEndpoint` refuses.

An endpoint is never an input (`canBeEndpoint` in ../domain/edit.js): not a
parameter, not a lookup table. `endpoints()` skips any in the stored list and
leaves the list as the file had it. The picker and Save's endpoint tree do not
offer them. The page compares a Done against the effective list, so dropping
the file's inputs is never an edit on its own.

Save's endpoint tree with every block it offers chosen -- the run's blocks but
its inputs -- writes no list at all (`endpointsChosen`, `runSave`), as the
importer reads in a list of every block a run has a result for
(`namesEveryResult` in ../io/eco.js): a model with no list keeps everything, a
block added later too, where a list of them all would leave that one out; and
on an assessment such a list is 12,314 names, each a row in the tree beside a
chart. Chosen so on a model with no list it is no edit, so Save gets no dot.

`implicitInputs` in ../domain/uncertainty.js lists what else varies, for the
probabilistic dialog's *What will be sampled*: the disruptive events that draw
their occurrences, and the waste packages' failure laws, which are not drawn.
Each realisation follows the expected failure curve. That was the reader's
choice when asked, against drawing each package's failure time, which would be
a solver restart per package.

`sampleContents` on the page says what a sample holds, by block and by label.
The tree's marks and its Probabilistic chip read it, and so do the chart's
chips, their filter (`among` in `filterOutputs`) and the Table's heads.

## What SALib adds

../domain/salib.js ports what SALib 1.6.0 has that GlobalSensitivity.jl does
not:

- PAWN and discrepancy, which read any sample and sit in *What drove it*'s
  distribution family.
- The radial one-at-a-time design, with its elementary effects and Jansen's
  total index.
- Morris's trajectories with Ruano's local search for the optimal ones.
- SALib's bootstrap intervals on μ*, the Sobol indices and ν.
- The fractional factorial's interactions, and RBD-FAST's bias correction.

The designed ones go through the same registry in ../domain/gsa.js
(`GSA_METHODS`, `buildDesign`, `gsaTable`) as the GlobalSensitivity.jl ports.
The intervals are drawn from a stream of the run's seed, so a table read again
gives the same interval, and never for the curves over time, which read only
the rank.

`test/fixtures/salib-reference.json`, from `scripts/gen-salib-ref.py`, gives
each case SALib's own sample or design, outputs and numpy's resample indices,
so the test compares the arithmetic. To regenerate it: a virtualenv with
`pip install SALib==1.6.0`, then `python scripts/gen-salib-ref.py`.

The deviations are listed at the top of the module. The two that matter:

- Numpy's `arange` gives PAWN one slice edge too many for some slice counts, at
  a quantile above one, and SALib then stops. The port's edges are `i/S`.
- SALib's interval on Jansen's Sₜ indexes the differences with a (resamples ×
  inputs) array, which is not a bootstrap. The port resamples the base points
  and checks that against the same computation in the script.

Morris's optimal selection holds its distances in single precision, as SALib
does, so ties break where SALib breaks them. Four candidate sets agree.

Not ported: SALib's HDMR, which SALib is retiring for enhanced HDMR. That one
needs D-MORPH regression, an SVD and an F-test, which the tool does not yet
have.

## Known limitations

Each of these is a decision rather than an oversight, and each says what it
costs and what it would take to lift.

**The analytic Jacobian is optional, and the fallback is dense.** Two things
decline it: a function with no derivative rule, or one reached with a live
argument; and a model large enough to pass the tangent generator's ceiling of
250,000 statements. (An availability and the mass-balance audit used to be two
more; see *Availability* and *Mass-balance audit*.) Without the pattern there is nothing for `src/ode/core/sparse.js`
to factorise either, so those runs difference `df/dy` and factorise it densely —
comfortable to a few hundred states and slow past a thousand. Each refusal
names itself in the run's statistics rather than happening quietly.

**`df/dp` is generated for most models, differenced for three block types.** A
semi-analytical far-field path, a waste package and a disruptive event each
carry a runtime piece that differentiates along the state and not along a
parameter, and a model with one falls back to a one-sided difference. Lifting
it means writing the parameter half of each, which is a piece of work rather
than a line. (A far-field path on cells has its: see *Which inputs the answer
depends on*.)

**`∂f/∂t` is still differenced in the Rosenbrock path.** `ros23` takes one
extra evaluation of `f` per step for it. The same generator would give it
exactly — seeded on the clock rather than on the state or the parameters — but
unlike those two it needs the clock to carry a tangent through
`src/parser/compile.js`, which is a change to the rule that decides whether a
call is live. The cost is one evaluation per step on one solver, and the
vendored `rodas5p` takes an exact `tgrad` already.

**A non-negativity constraint that binds is only safe under `ndf`**, with or without its BDF switch.
Holding a compartment at zero while its equations push it below makes the
derivative discontinuous there. A multistep method's Newton iteration lands on
the kink and carries it; a one-step method's stages straddle it and disagree by
the whole jump, so no step size passes the error test. `ros23` therefore stops
and names the cause rather than creeping towards zero a tolerance at a time,
and `dp45` rejects the step forever. Both failures are reported with a hint
naming `ndf`, because on the face of it they read like stiffness.

**`ros23` is also the wrong solver for a very tight absolute tolerance.** It
crawls at the start of the far-field example at its 1e-16 floor and gives up on
its no-progress check; `ndf` runs the same model in milliseconds, which is one
of the reasons it is the default.

**The solvers written here have a step budget, which the published methods do
not.** Those rely on `hmin`, and the recovery at `hmin` is designed to carry on
rather than to stop — right at an interactive prompt, where there is a person
and a Ctrl-C, and wrong in a browser Worker, where a run that cannot finish has
to say so rather than hold the tab until it is closed. So `maxSteps` and
`stallWindow` are settings of the model like the rest. The no-progress check
requires two signals — no ground covered over the window *and* a step size that
has stopped growing — because a violent initial transient crawls legitimately
before it recovers.

**No saturation band, only a floor.** A compartment in a project file may carry
a lower and an upper saturation. This tool had both and removed them: only
`ros23` could honour a band, `ndf` refused a model that set one and `dp45`
stalled on it, so the same file meant three different things depending on which
solver was chosen. What is left is one flag per compartment — *cannot go
negative* — which every solver here implements. The importer maps a floor of
zero onto it silently, maps a negative floor onto "may go negative", and
reports any real band it had to drop. A cap that is part of the model belongs
in a rate term, or in a min/max block.

**The radionuclide data is ICRP Publication 107.** 1,512 nuclides in
`src/domain/icrp107.js`, with every half-life and every decay pair, and the
chains collapsed from the published ones onto whatever nuclides a model carries
rather than typed by hand. It is the only radionuclide data here. Half-lives
are ICRP 107's, so a handful differ from later evaluations — Se-79 by 10%,
Th-229 by 7% — which is what a citable 2008 source means.

**Charts cap at 32 series**: the validated categorical palette's eight hues,
each in four line styles. The palette is never extended and never cycled on its
own — past the eighth line the hue repeats and the style changes with it, so a
series is a hue and a pattern together. A thirty-third is refused rather than
given an invented hue or a fifth style nobody could tell from the fourth.

**An index reference reaches an index list directly, not through a relation.**
`M[Lake]` finds `Lake` in one of `M`'s own lists; a file may also name an index
of a list that `M`'s is a sub-set of, or mapped to. No file in the corpus needs
it, and the fall-back path — an unpinned dimension carried from the referring
block's position — already goes through the full projection machinery,
relations included.

**A user-defined function's body does not come across.** It is a source file
inside the archive, in a language that is compiled when a run starts and that a
browser cannot run at all. The block arrives with its signature, the
import report says so, and the problem strip asks for the equation before the
model will run.

**An imported file's correlations are counted, not carried.** This tool
correlates sampled parameters by Iman and Conover's permutation — see
`src/domain/correlate.js` — but the correlation matrix of an imported
project is not read into it. The importer counts the pairs and warns that a
probabilistic run here will spread wider than the file's own would; setting the
correlations up again in the model is what makes it agree.

## Generated functions in parts

V8 will not hand a function of more than 60 KB of bytecode to its optimising
compiler (`--max-optimized-bytecode-size`, 61,440 bytes). A longer one stays in
the baseline tier for the whole run, however hot it is. The generated functions
here pass that as soon as a model is large. On a landscape model of 9,462
states, the derivative is 3.0 MB of source in 39,710
lines and the Jacobian tangent 7.3 MB in 246,892 lines. Raising the limit is no
way out: at these sizes the optimising compiler crashes, as it did in Node when
the flag was tried.

So `buildFunction` (`src/parser/compile.js`) cuts a body of more than about
30,000 characters into parts of about 24,000, which is 17 to 24 KB of bytecode.
Each part is compiled as a function of the same arguments, and the result is a
function that calls them in order and returns what the last one returns. A part
is a slice of the body and nothing else. Everything the generated code carries
from one statement to a later one is in the arrays it is handed (`X`, `T`,
`out`, `dX` and so on), which every part sees. `splitBody` cuts only where that
is the whole story:

- between top-level statements, never inside a loop, a block or a bracket;
- past the last use of every top-level local declared so far. A transfer's
  `const f12` or a conditional's `let v3` lives for a few lines, and the cut
  waits for it;
- the tape line (`tapePrelude`) is the one exception: it is idempotent and read
  throughout, so every part begins with it.

A body the scan does not fully understand (a string, a template, a block
comment, a nested function, a `return` before the end, or an unfamiliar
declaration) is compiled whole, as before. So is one whose parts fail to
compile. `fn.source` is still the whole body, which is what the code view
shows, and `fn.parts` says how many parts there are. The jump functions
(`builder.js`, compiled with `new Function` directly) are not cut, because they
run once per jump.

Measured in Node 20, per call, at steady state:

| model | states | derivative | clock-only pass | Jacobian |
|---|---|---|---|---|
| landscape model | 9,462 | 19.4 → 0.76 ms | 1.32 → 0.05 ms | 151 → 7.7 ms |
| model L | 16,244 | 19.7 → 1.0 ms | 0.70 → 0.07 ms | 2,675 → 229 ms |

A whole run of model L took 1,361 s before and takes 186 s now, in
the same 5,741 steps. Build times did not change (4.3 s; model L 5.7 s before,
4.9 s now).

**The results are the same to the last bit.**

- Every one of the 66 files in the `.eco` corpus here that builds gives
  identical derivative and Jacobian values at six (t, y) points.
- The ten bundled examples, and full runs of four corpus models (SimpleSilo,
  BHASimplePA, BHKSimplePA and model L), give identical output series.

`test/run.js` has a test that builds a long body in the generators' shapes and
compares it with the same body compiled whole. It fails if the cut ignores
either the brackets or the liveness of a local.

**Not yet revisited.** The tangent's statement ceiling (`MAX_STATEMENTS` and
`MAX_LINES` in `src/sim/jacobian.js`) was set for the compile time and the cost
per call of one whole function. With parts, the cost per call is an order of
magnitude lower, so the ceiling may now be set too low. It has not been
re-measured. The tangent now leaves out what the derivative does not read
(*Less work per call*), but the ceiling is still judged on the whole of it, so
the same models reach it as before.

## Folding the generated code

A generated function is mostly the same few statements, over and over. The
generators write a statement for every block -- a transfer's three lines for
each of seven thousand transfers, one equation for each of a thousand
compartments -- and most of them differ only in where they read and write: the
offsets into `y`, `X` and `out`. `foldBody` (`src/parser/compile.js`) finds the
runs of statements that are the same but for their whole numbers and writes
each run as one loop that reads those numbers from tables:

```
for (let n0 = 0; n0 < 53; n0++) {              {
    const f0 = y[0 + n0] * X[68342 + n0];          const $t0 = $K[0], $t1 = $K[1], $t2 = $K[2];
    out[0 + n0] -= f0;                             for (let $i = 0; $i < 7013; $i++) {
    out[70225 + n0] += f0;                             const $v0 = $t0[$i], $v1 = $t1[$i], $v2 = $t2[$i];
}                                                      for (let n0 = 0; n0 < 53; n0++) {
for (let n0 = 0; n0 < 53; n0++) {                          const f0 = y[$v0 + n0] * X[$v1 + n0];
    const f1 = y[106 + n0] * X[68395 + n0];                out[$v0 + n0] -= f0;
    out[106 + n0] -= f1;                                   out[$v2 + n0] += f0;
    out[92485 + n0] += f1;                             }
}                                                  }
... 7,011 more                                 }
```

`buildFunction` folds every body it is handed before it cuts it into parts, so
every generated pass has it: the derivative, the two passes that open it, the
tangent, the pass that works results out, the far-field inflows. `fn.source`
is still the body as it was generated, which is what the code view shows;
`fn.loops` says how many loops were made and `fn.compiled` how many characters
were compiled, and a built system has the last per pass (`system.compiled`).

**What counts as the same statement.** The body is taken a *unit* at a time:
a top-level statement with the comment above it, or a few statements that
share a local declared at the top level (a `const f12 = ...` and the two lines
that read it; a unit closes where `splitBody` would allow a cut). Two units
have one shape when their code is equal once every whole number is taken out
and every local the unit declares itself whose name carries a count (`f12`,
`df4811`, `v3`) is called by its place. A number that is not whole, a constant
of an equation, is part of the shape, and so is every name the unit does not
declare. A run may repeat a group of up to twelve units rather than one
(`A B A B A B`). A number that is the same in every turn of a run is written
where it was, so a loop's bounds stay constants; two places that read the same
numbers share a table; a table is 32-bit where its numbers fit.

**The numbers are the same to the last bit**, since the same statements run in
the same order on the same numbers: a whole number read from a table is the
number that was written in the code.

- Every bundled example run with no folding and with every repeat folded,
  however short (`setFolding('always')`), gives the same states at every
  output time and the same series: a test, and the whole suite passes run that
  way.
- An assessment model of 315,085 states gives the same values of every pass
  and the same Jacobian at four states, and the same whole run of 300 years at
  every output time in the same steps.

**What is left alone**: a unit holding a `return`; a local declared at the top
level and read more than forty lines on (the tape, a budget's table), whose
statement stays where it is and whose name any later unit may use; and a body
the scan does not fully understand -- a string, a template, a block comment, a
nested function, a `$`, which is what the loops' own names begin with -- which
is compiled as written. So is a folded body that does not compile.

**What it buys is less code**, and code turned out to be what a large model's
workers were short of (*Solving the parts at once*). On that assessment model:

| pass | generated | compiled |
|---|---|---|
| derivative | 2.10 M characters | 0.018 M |
| tangent | 2.00 M | 0.043 M |
| clock-only pass | 1.24 M | 0.20 M |
| the four a solve runs | 5.39 M | 0.30 M |

Folding takes about 0.15 s of the build, which is the quicker for it (4.7 →
4.2 s in Node). V8 holds 6 MB of machine code for a part's solve where it held
55 MB, and a whole solve is a tenth to a quarter quicker (300 years: 15.5 →
13.7 s in Chrome, 15.6 → 11.4 s in Safari). Three other large assessment
models here fold 7 to 18 times (the largest, 4.6 million characters for a
solve, to 0.42 million), and a small one 2.4 times.

## One reader for every lookup table

A lookup table is an instance of one class, `Table` in `src/domain/lookup.js`:
its points, its rule held as a number (the rule's place in `INTERPOLATIONS`),
and the methods `at` and `slopeAt`, which every table shares and which read
only the table's own fields.

The reason is V8. The generated code reads each table read at the clock with
`TAB[k].at(ctx.t)`, and the optimising compiler inlines that call. V8 11.3, the
engine in Node 20, compiling such code on its background thread, can build code
that reads a step table as straight lines between its points when the reader
compares the name of its rule, and the model keeps that code, and that reading,
to the end of the run. It takes all three: the inlining, the background compile
and the comparison of the name. With the inlining or the background compile
turned off it is not seen, nor with the rule compared as a number, and only
the last of the three is the code's to choose.

Only a model whose generated code is new to the process meets it. Functions
made by `new Function` from the same source share what V8 learns and compiles
for them, so a model's code is compiled afresh only when it is new.

`test/run.js` has two tests for it. One checks that every table has the one
reader and that the reader compares no rule by its name. The other runs 200
models new to the process, each with a clock expression of its own, and checks
that their step table reads as a step at every output time.

## An LU that keeps its pivots

A stiff run factorises I - h*J hundreds or thousands of times. The pattern
never changes and the values change slowly, yet the Gilbert-Peierls LU in
`src/ode/core/sparse.js` redoes all of it every time: a depth-first reach for every
column, and a search for every pivot. On a 16,244-state assessment model the
factorisations were 28 % of the run, and the solves another 5 %.

`src/ode/core/refactor.js` chooses the pivots once, from the values, and records
every elimination. Each later matrix is factorised by replaying the record,
with nothing searched. The canister and reactive-transport pages use the
same module; see *One solver core for three pages*.

**Choosing.** At each step it takes the entry with the least (row count - 1) x
(column count - 1), among those at least 0.1 times the largest in their column
(threshold Markowitz; 0.1 is UMFPACK's and MA48's default). The search looks at
the sixteen sparsest columns that have a candidate. It can also keep the column
order `sparseIterationMatrix` already found (natural or reverse Cuthill-McKee)
and choose only each pivot's row, by the same test, preferring short rows.
`sparseIterationMatrix` runs both on the trial matrix and keeps the cheaper.
Markowitz wins where the bandwidth order fills in, and the fixed order wins on
banded blocks that order keeps together: a decay chain in a column of cells
took 22,800 multiply-adds against Markowitz's 44,000.

**Checking.** Every replayed step is checked. The pivot must be nonzero and
finite, and no entry below it may exceed it by more than 100, a threshold of
0.01 (MA57's default). That bounds the growth of each step. A pivot chosen at
0.1 can drift a long way before it fails 0.01. On a reactive-transport model,
re-checking at 0.1 meant choosing again at half of all factorisations; at 0.01
it was one in twenty. A failing step is chosen again from the matrix as it
stands, and so is every later step. Choosing from the middle keeps pivots
chosen for an earlier matrix, and the order drifts: re-choosing from the
failing step every time took one model's work per factorisation from 190,000
multiply-adds to 820,000. So past 1.2 times the work of the last choice made
from the start, it starts again.

**Declining.** A matrix it cannot factor this way, because nothing acceptable
is left to pivot on or a value is not finite, goes to Gilbert-Peierls. That LU
either factors it or reports it singular with the message it always gave, so
a declined matrix never needs a dense one.

**When it is used.** `sparseIterationMatrix` uses it when a trial on the same
matrix costs no more than the alternative: Gilbert-Peierls's own count where
the factor stays sparse, a quarter of n^3/3 where it would have gone dense.
Both counts are structural. Gilbert-Peierls skips exact zeros as it goes, and
a trial taken at the initial state is full of them, so its runtime count
flattered it by a factor of two on one model. It is also kept under 4 million
multiply-adds. The record holds one index per multiply-add, and past that it is
16 MB; a synthetic chemistry of dense 120 x 120 blocks needed 32 million, and
stays on Gilbert-Peierls. The stats say which LU ran (`lu`), and the UI reports
it as sparse, with its fill.

**Measured.** In Node, with the same steps:
- the 16,244-state assessment model: 176 s to 128 s;
- the mid-size corpus models (1,100 to 1,500 states), where the LU was about
  a tenth of the run: 3 to 6 % faster;
- the farfield example: 0.68 s to 0.64 s.

It does not give the same bits, since the pivots differ. On the farfield and
decay-chain examples and two corpus models, the output series agree to within
a fifth of rtol x |y| + atol. On a third they differ by up to 19 times that.
Nudging rtol by one part in 10^10 moves that model's own answer by 12 to 20
times, so this is the model's sensitivity at its tolerance, not the LU.
`test/run.js` checks the backward error on the farfield model's matrices over
nine orders of magnitude of h, the choosing-again of a collapsed pivot, the
declining of singular and NaN matrices, and the singular message.

The solve has since been made to read the factor in the order it walks it, and
the choosing to set no list length that does not change: see *Less work per
call*.

## One solver core for three pages

facsimile.html and rtm.html used to carry an NDF of their own, written from the
same papers as this one and in the same shape, and the two had drifted: each
page had tuned its copy on its own models, fixed its own faults, and grown
settings the other lacked. They are now one. The integrator and its linear
algebra live in the site at `resources/js/ode/`, and nine files here are
copies of it, the same bytes:

    src/ode/core/linalg.js   src/ode/core/refactor.js   src/ode/core/blocks.js
    src/ode/core/sparse.js   src/ode/core/events.js     src/ode/core/onestep.js
    src/ode/solvers/ndf.js   src/ode/solvers/dormand-prince.js
    src/ode/solvers/rosenbrock23.js

Do not edit them here. Edit the modules in `resources/js/ode/` and run
`node scripts/build-solvers.mjs` from the site's root, which rewrites these
copies and the single-file build the other pages load; `--check` fails when
either is stale. This folder stays self-contained: nothing here reaches up
into the site, and `src/ode/julia/` is the same arrangement for the ported
solvers. The site's `resources/js/ode/README.md` says what every option does.

**The same tree in both places.** `src/ode/` here and `resources/js/ode/` in
the site have one layout: `core/` for the linear algebra and event location,
`solvers/` for the integrators, and `julia/` with its own `core/` and
`solvers/` for the ported package. So a shared module imports its neighbours by
the same relative path in both, and a file is found at the same place in
either. The modules that give each family this tool's shape
(`variable-order.js`, `one-step.js`, `julia-solvers.js`, `scipy.js`) and the
catalogue that names them (`solvers.js`) sit at the top of `src/ode/`.

**The one-step methods joined it later** (2026-10-05), when facsimile.html and
rtm.html were given this tool's solvers: `ros23`, `dp45` and `auto` as well as
the ported ones. The driver and the two pairs moved into the shared tree as
they were; what had to change for a single-file build is the names it would
share with the NDF's -- the error class is `OneStepError` (still exported as
`SolverError`), the stall guard's constants carry `ONE_STEP_` -- and the
advice in their messages. That was this tool's ("turn *cannot go negative* off
on the compartment", "declare its switch times"), and is now `opts.hints`, the
way `ndf` takes its own: `one-step.js` wraps both pairs with this tool's
sentences, and the runner and the tests import them from there. Every
bundled example under `ros23`, `dp45` and `ndf` gives the same hashes as
before, and the same failure messages.

**What differs between the pages is settings, not code.** The defaults of the
shared `ndf` are this tool's, so `variable-order.js` passes only what the
model sets. facsimile.html and rtm.html pass their own: the Newton system
scaled by each species' weight (their species span forty orders of
magnitude), two Newton iterations a step at least, five failing steps at the
floor in a row where this tool allows twenty failed error tests and no failed
iteration, a stall window of 4,000 steps, and their own measurements of when
a dense LU is cheaper (no minimum size, and a third of n² rather than 15 %).
Each of those was measured where it was set, and making them one set of
numbers would move one page's answers or the other's at round-off level. That
is a separate decision, not part of this merge.

**Checked by the bits.** Before the switch, every bundled example ran under
fifteen settings -- the NDF, the BDF, each LU, the differenced Jacobian, a
floating tolerance, both norms and norm control, the floor rule, the stall
tolerance, tight tolerances, a lower top order, and `ros23`, which uses the
shared LU and `sparseIterationMatrix` -- and the SFK FSAR model of 9,120
states with both Jacobians. Each run was recorded as a hash of every output
value at full precision. After the switch 144 of the 152 are bit-identical.
The eight that are not are all *Iteration matrix: sparse LU*, and four of them
differ only in the fill they report. It used to mean
whichever sparse LU was cheaper, which is what `auto` does, and facsimile.html
and rtm.html have always used it for the Gilbert-Peierls LU alone; it now
means that here too, and *sparse LU, pivots kept* (`refactor`) is offered as
it is there. The same hashes over the other two pages found the only other
difference in the floating absolute tolerance, which facsimile.html raised
from the corrector's value before the step was folded in. It now does what
this tool always did.

The ported solvers of `src/ode/julia/` keep their own linear algebra:
column-major storage, a complex LU for Radau's stages, and a sparse LU written
against their own Jacobian cache. They read `refactor` as their sparse LU,
since they have none that keeps its pivots.

## Less work per call

A stiff run spends nearly all of its time in a few calls made thousands of
times: the derivative, the Jacobian, and the LU's factorisations and solves.
Profiling corpus models in Node (`--cpu-prof` with its line ticks, and
`--trace-opt --trace-deopt` for what V8 did with the code) found, in each of
them, work that nothing reads or work done in a shape the engine is slow at.
Five changes came of it. Each does the same arithmetic in the same order, so a
run that keeps its kind of Jacobian gives the same bits as before.

**The tangent no longer works out the clock.** `evaluate` calls the tangent
function once per colour of the pattern (54 times on model L), and
every call worked out every algebraic block again. That included the constant
blocks and the clock-only ones, although along the state their tangents are
zero by construction and their values are the same in every colour. This was
the open item at the end of *Three passes, not one*. `jvpSourceFor` now leaves
out every block of slot class 0 or 1, and `evaluate` and `jvp` run the clock
pass once before the colours (`runtime.clock` in builder.js). That pass is
worked out exactly at `t`: never the cached instant and never the
interpolated `min_change_time` values, since the tangent computed neither of
those. What the tangents leave in `X` is still marked for the cache, and now
for all of them: `evaluate`, `evaluateDense`, `jvp` and `df/dp`'s `pvp`, where
only `evaluate` was wrapped before.

**The derivative no longer works out what only results read.** The moving pass
ran every block that follows the state. On model L 103,167 of the
177,389 moving slots are doses and concentrations: read by results, recorders
and events, never by the derivative, and worked out on every call of the
derivative and in every colour of every Jacobian. The derivative now runs the
blocks its assembly reads and whatever those read in turn, in the same order.
`evaluateAlgebraic`, which results, recorders and events go through, still
runs them all.

- What the assembly reads is read off its lines (`blocksRead` in
  src/sim/jacobian.js): every `X[<slot>`, and for a far-field path its release
  block, whose `needs` name every setting the path reads. The jumps' lines are
  read too, since a jump reads `X` as the derivative left it.
- The lines that will run are then read again. If anything in them reads a
  block left out, or hands `X` to something that cannot be followed, the
  derivative runs every block, as before.
- The tangent along the state leaves out the same blocks, and checks itself
  the same way: if it reads a block left out, it is generated whole.
- The Generated code tab shows the blocks left out in a section of their own
  (`source.forResults`), since they are in no other pass it shows.
- `test/run.js` checks on the lookup-driver example that the dose is left out
  of the derivative and the tables and the dose out of the tangent, that the
  matrix still agrees with differences, and that the results still have the
  dose. Switching off either half fails it.

Two consequences beyond speed:

- A function with no derivative rule, in a block only results read, no longer
  declines the Jacobian. `test/run.js` has a transport's chain functions read
  by results (the Jacobian is generated, and agrees with differences) and by a
  rate (it is declined, as before).
- The tangent's ceilings (`MAX_STATEMENTS`, `MAX_LINES`) are judged on the
  whole tangent, as before anything was left out. A left-out block is still
  emitted, counted and then cut, and a model whose whole tangent is too large
  differences its Jacobian as it did. Judged on the cut tangent instead, two
  corpus models (landscape models of 9,462 states)
  came under the ceiling. Their Jacobians are constant and evaluated once, and
  compiling the tangent and running it cold cost them about 1.7 s a run more
  than differencing it through 17 calls of a derivative that is already hot.
  Emitting the left-out blocks costs about 0.1 s of model L's build.

The Python engine (kompartment/python) leaves out the same blocks: its builder
works them out from the derivative's phases (`_Builder._derivative_reads`), its
derivative runs only the rest (`System._step_d`, and `_moving_d` in a compiled
model's `rhs`), and its analytic Jacobian plans their gradients alone. Its
results are the same bits as before, on the Python path and compiled.

**The NDF adapter allocated a derivative per call.** variable-order.js handed
every call a fresh plain Array, on the belief that ndf keeps past derivatives.
It does not: it passes an output buffer of its own and reads it before it
passes that buffer again. The generated code now writes into the solver's own
Float64Arrays: no allocation per call, and no generic array where doubles are
written.

**The kept-pivot LU reads its factor in order.** `solve` read every value of L
and U through its slot number, and every row and column through the
permutation. V keeps its slots in the order they were made, so a solve
wandered over the whole factor. Now, after every choice, the rows of L and the
columns of U are renamed by the step that pivots on them (`_order`), and after
every factorisation the values are copied out in the order the solve walks
them (`_pack`). The copy is one pass over the factor, and every Newton
iteration made with it then reads it front to back: the farfield example's
solves take a quarter less time. `choose` also no longer sets a list's length
when it does not change. The setter is a call into the engine, and it ran for
every row and column of every choice, which on a large model that chooses
again often was a few per cent of the run.

**The Newton loops left `ndf`.** V8 sends a function the size of `ndf` back to
the interpreter whenever a branch it has not run before is first taken: the
first failed step, the first change of order, a dozen times in one run of
BHKSimplePA. The residual and correction loops written inside it went back
with it, and cost 5 to 10 ns an element. As two small functions of their own
(`newtonResidual`, `takeCorrection`) they are optimised once and stay so: 3 to
6 % of a run of BHKSimplePA and of the farfield example. facsimile.html and
rtm.html share both this and the LU.

**Measured.** Node 20 on an M1 Max, each model's own solver, the same steps,
the solve of a first run (the least of two; one for model L):

| model | states | steps | before | after | |
|---|---|---|---|---|---|
| farfield example | 1,581 | 3,776 | 0.86 s | 0.75 s | 1.16x |
| SimpleSilo | 1,325 | 952 | 0.66 s | 0.49 s | 1.34x |
| BHKSimplePA | 1,474 | 4,174 | 1.44 s | 1.21 s | 1.19x |
| BHASimplePA | 1,139 | 2,322 | 0.65 s | 0.56 s | 1.17x |
| landscape model | 9,462 | 28 | 1.11 s | 0.31 s | 3.6x |
| model L | 16,244 | 5,714 | 128.4 s | 58.4 s | **2.2x** |

Builds are shorter too, since there is less code to compile: 4.6 to 3.4 s on
model L, 4.2 to 3.3 s on the landscape model. The other bundled
examples are too small to move.

**Checked by the bits.** Every run compared here was hashed over every stored
value, at HEAD and after:

- the 220 distinct .eco and .eas files on this machine: 108 run, all identical;
  the other 112 fail to import or build, at HEAD as now;
- the ten examples and three corpus models under all nine local solvers;
- facsimile.html's `run.js --all` (identical apart from timings, and 8 %
  faster), and rtm.html's eleven examples under four settings;
- the test suites: `test/run.js`, resources/tests/ode, facsimile and rtm.

**Measured and not kept.**

- A Float64Array for the tangent's tape: no faster than the double array V8
  makes of the plain one.
- Reading the clock-only slots through the derivative's per-instant cache, which
  saves a clock pass per Jacobian: 2.5 % on model L, and it would make
  the Jacobian rely on every writer of `X` keeping that cache honest.
- Subnormal numbers: up to 4 % of the state on the decay-chain example, at most
  0.2 % on corpus models. They cost nothing on Apple silicon and can be slow on
  x86, but JavaScript cannot flush them to zero, and doing it by hand would
  change results.

**A far-field path visits only the columns a pass seeds.** A Jacobian is
made a colour at a time: `evaluate` (`src/sim/jacobian.js`) runs the tangent
function once per colour, with a seed of ones on that colour's columns, and a
far-field path's tangent (`jvp`, `src/sim/farfield.js`) walked every cell and
nuclide of the path on every pass, though a pass seeds only a few of its
columns and an entry whose column is not seeded adds nothing but a zero. On an
assessment's uranium chain -- 56,475 states, 44,550 of them the cells of
eleven paths, its Jacobian in 65 colours -- that was 7.6 s of a 27.9 s solve
(profiled in Node), the paths' tangents 65 passes over 133,452 entries a
Jacobian. Each path now files its entries by the colour of their column once
a Jacobian is built (`seedFor`; its decay terms at the first pass,
`decaySeeds`), `evaluate` tells it which colour each pass is on, and a pass
visits only that colour's entries, each added as the whole pass adds it, the
transport before the decay. Where a rate moves along the seed -- a setting
that follows a compartment -- the pass stays whole, since that rate's tangent
reaches every entry, and so does every product outside `evaluate`, a
sensitivity's or df/dp's, which never says a colour (`evaluate` takes the
colour back in a `finally`). What is left out is additions of zero, so every
entry keeps its bits, the sign of a zero too: `test/run.js` makes Jacobians
both ways on the far-field example, on two paths with a chain decaying in their
cells and on a path whose travel time follows a compartment, and catches six of
seven deliberate faults; the seventh, the decay before the transport, would
move a last bit only where a first cell's inflow, its own entry and its decay
meet. Every bundled example and the assessment's 32 parts give the same state
at every time, in the same steps. The chain's solve took 18.7 s where it took
24.9 (the least of three rounds, alternated), the 32 parts' solves 94.6 s where
they took 119.5. In Chrome, split on its six workers by the page's own code,
the assessment took 25.1 and 25.2 s where it took 28.4 (and 32.0 with other
programs busier), its chain's solve 23.4 against 26.8 s: six workers at once
slow one another, the chain among them, and the gain of the chain alone is
not all of it there.

**A far-field path takes an entry for all its nuclides at once.** Profiled
over the assessment's 32 parts -- 95.3 s of solves in Node -- the paths'
`apply` (`src/sim/farfield.js`) took 13.7 s, in every part. It went over one
nuclide's cells at a time, working each entry's place in the state out again
for every nuclide, from values held nuclide by nuclide. It now takes each
entry for all of a path's nuclides together: the entry's row and column are
worked out once (`rowOff`, `colOff`), and its nuclides' values lie side by
side (`valsT`, which `refresh` writes beside `vals` whenever it works a slot's
values out again; `vals` stays as `cellValues` writes it and the Jacobian's
passes read it). A nuclide's cells meet the entries in the order they always
did, so each sum is the one it was. A path of one nuclide has a loop of its
own: the loop over the nuclides, entered once an entry, made it a third
slower than taking it by nuclide had been, and the parts of one nuclide each
-- 27 of the 32 -- 2.2 % slower in all. And every call -- `apply`, `release`,
each pass of a Jacobian -- read every setting of every slot to see whether one
had moved, each place looked up by name (`_at`: an object's property and a
set's member), 1.8 s of the paths' 19.4 s; the places are worked out once when
the path is made (`setAt`), since nothing they come from moves after the
build. `test/run.js` compares `apply` with the loop it replaced, bit for bit,
for three nuclides and for one, with and without decay and after settings
move, and a moved path's values with a fresh path's; eleven deliberate faults
are caught, decay before transport among them. Every bundled example and the
32 parts give the same state at every time, in the same steps. The 32 parts'
solves took 83.9 s where they took 89.0 (the least of two rounds,
alternated), the chain's 16.4 where it took 17.9, the parts of one nuclide
4.2 % less. In Chrome, split on its six workers by the page's own code, the
assessment took 22.4 to 22.9 s where it took 23.4 to 23.7 (three rounds,
alternated), its chain's solve 17.7 to 18.0 against 18.9 to 19.1 s.

**The busiest rows by passes of their own.** A colouring needs at least as
many colours as its busiest row has entries, and a few rows that gather from
many states set that number for the whole matrix: on an assessment's uranium
chain, 90 of its 56,475 rows -- inventories summed over many compartments, and
the first cells of far-field paths that many routes deliver into -- hold 1.8 %
of its entries and made 65 colours of a matrix whose other rows colour in 18.
`rowsApart` (`src/sim/jacobian.js`) marks the rows with more entries than a
third of the colours, colours the rest without them and the marked rows by
their own pattern, and runs a second tangent function for the marked rows'
passes, which works out only the terms that write one of them. `rowsOnly` in
`jvpSourceFor` makes it from the whole function's own lines: those terms, in
their order, and the algebraic blocks they read -- by their lines, and by what
the builder says each block reads (`withWhatTheyRead`: a path reads its
settings inside itself, on no line) -- or every block the whole function keeps,
where that cannot be told. Generated afresh, as a prototype did, it cost 70 ms
a build, nearly all of it emitting every algebraic block again; made from the
lines it takes 11 to 14 on the whole model. It zeroes only the rows its terms
write. Each entry is still made once, by a pass that seeds its column and no
other column its row reads, from the same terms in the same order, so it keeps
its bits, the sign of a zero too. It is done where the rest's passes of the
whole function and the rows' passes of theirs, each weighed by the lines it
runs, come to at most half of the whole function's passes over every colour,
and never for a matrix made once for the run; `buildSystem(project,
{ rowsApart: false })` makes every colour a pass of the whole function. It is
chosen at the first matrix a run asks for (`choose`), not by the build, whose
probe (`refuseNonFinite`) still makes a pass per colour: a build that only
plans a split, as the page's coordinator's whole build does, colours nothing
more and files no path again -- on the whole model the two colourings took
110 ms, the paths' filings and the lists of entries 75 to 130 more. Once
chosen, the paths file their entries by the colours in use and let the whole
colouring's go (`unseed`). The prototype found what this has to keep: the
rows' passes are part of `evaluate`, which builder.js marks as writing the
clock (`writesClock`). A second evaluation left unmarked made every matrix
right and the run wrong: the derivative's cache went on using clock-only slots
the matrix had filled at its own instant, and the chain took 1,774 steps where
it takes 1,698. `test/run.js` makes the matrices both ways on chains gathered
into a store and a path -- under ros23 too, with a path whose travel time
follows the store, and with the audit's rows at their diagonal -- and holds
them and the runs to the bit, the derivative after a matrix at another instant
to the same, and the choice to the first matrix; the audit's rows whole and a
model of short rows are left as they were. It catches nine deliberate faults:
the clock unmarked, a transfer or the decay left out of the rows' function, the
rows not zeroed, read back from the other passes, their terms reversed, their
blocks left out, seeded by the other colours, and the choice made by the build.
The Code tab shows the rows' function after the whole one, and the footer's
tooltip and the run log say how the matrix was made. Measured on the
assessment's 32 parts in Node, the code before and after alternated part by
part in one process: every part gives the same state at every time, in the
same steps from the same matrices, with its busiest rows made apart in all 32.
Other programs were busy on six cores, so the times are rough: the parts'
matrices took 6.8 s where they took 13.7, the chain's 8.8 ms each where they
took 19.5, and the parts' solves 87.7 s where they took 98.8, their builds
and the whole model's build what they were. In Chrome, split on its six
workers by the page's own code, the assessment took 23.3 to 24.0 s where it
took 25.2 to 26.2 (three rounds, alternated, other programs on two to three
cores), its parts' solves 90.9 to 91.7 s against 99.7 to 103.0 and its
chain's 17.7 to 19.2 against 19.4 to 20.5, with the same results to the bit
and the same memory.

## The kept-pivot LU a block at a time

Many models are groups of states that feed one another one way only. A
nuclide's compartments feed its daughter's, and nothing flows back up a decay
chain, so with the states numbered group by group, in the right order, I − h·J
is block upper triangular: square blocks on the diagonal, nothing below them.
The kept-pivot LU of *An LU that keeps its pivots* factorised it whole and did
not know that. Eliminating one group's columns writes into every row that
reads them, the coupling to the groups it feeds fills in, and the record holds
all of it.

`src/ode/core/blocks.js` (shared core) factorises it a block at a time, as KLU
does. The blocks are the strongly connected components of the matrix's graph,
an edge from column j to row i for every entry, found by Tarjan's algorithm
without recursion and numbered in the order it closes them, which puts every
entry at or above the block diagonal. The diagonal is always in the pattern of
I − h·J, so no matching is needed first. Each block of more than one state is a
RefactorLU of its own, threshold Markowitz within the block; a block of one
state is its own pivot; the entries between blocks are kept as they are. A
solve takes the blocks from the last to the first: each block's unknowns from
its own factor, and each unknown's column of entries between blocks taken off
the right-hand side of the steps above as soon as the backward pass has it.
The whole factor is laid out in the order the solve walks it, by step
(`_layout`, made again when a block chooses its pivots again, and `_values`
after every factorisation), so a solve is one pass over it. It gives the bits
of a solve block by block through each block's own LU that takes the columns
between blocks in the order the backward pass finds them. What one block
declines, the matrix declines, and Gilbert-Peierls takes it, as it takes a
matrix RefactorLU declines.

**Why the entries between blocks go in the backward pass.** A block's backward
pass is a chain: on a line of cells each unknown waits for the one before it,
a load, a multiply, a subtraction and a division in turn, and on the farfield
example it costs about 7.5 ns a step however few entries the step has. Taken
in passes of their own after it, the entries between blocks and the copy into
the answer made the farfield example's solves a quarter slower than the whole
LU's (29 µs against 23 µs, on the run's own matrices), though its factor holds
three quarters of the entries. Taken inside the backward pass they are worked
off while the chain waits, and the two solve alike. Multiplying by stored
reciprocals of the pivots took another microsecond off and moved answers by up
to 3·10^-13 of themselves; the division stays, as RefactorLU has it.

**When it is used.** `iterationMatrix` tries it first, for `auto` and
`refactor`, where the matrix falls into more than one block. A whole trial is
then kept only where it costs less, and stops as soon as it has spent as much.
A matrix of one state per block -- decay chains with nothing flowing back --
costs nothing to factorise, and no whole trial is made. The stats say `refactor`, ordering `block triangular, threshold Markowitz`.
facsimile.html and rtm.html take it too. `makeIterationMatrix`, which passes
`blocks: false`, was to keep them on the whole LU, but their solver is the same
NDF, which calls `iterationMatrix` itself; only facsimile's LU test calls
`makeIterationMatrix`. Their references are run on the block LU: every one of
the 38 runs of facsimile's `run.js --all` takes it.

**The trial in the model's own order.** The column order of the Gilbert-Peierls
LU was chosen from two whole factorisations, the model's own order and reverse
Cuthill-McKee. On a large model whose states are declared in a scattered
order, the first filled in many times as far as the second and was most of the
time it took to make the iteration matrix. Reverse Cuthill-McKee now goes
first, and the model's own order stops as soon as it fills in past it. The
order chosen is the one the two whole trials chose, so nothing else moves.

**Measured.** Node 20 on an M1 Max, the least of two runs in each of two
sessions, the same steps. The made-up models are sixteen decay chains of
twelve nuclides through a line of compartments: 150 of them one way, or 60 with
a back flow between neighbours, a block of sixty states per nuclide.

| model | states | factor entries | before | after |
|---|---|---|---|---|
| farfield example | 1,581 | 7,886 → 5,788 | 0.71–0.72 s | 0.71–0.72 s |
| made-up chains, one way | 28,800 | 83,808 → 83,808 | 5.92–5.98 s | 5.57–5.78 s |
| made-up chains, back flow | 11,520 | 192,141 → 44,736 | 2.92–2.95 s | 2.14–2.18 s |

Within a run, on the chains with a back flow, making the matrix took 56 ms
instead of 110, the 181 factorisations 93 ms instead of 182 (a refactorisation
does a sixteenth of the multiply-adds) and the 2,578 solves 429 ms instead of
1,081. On the chains one way every block is one state, so the factor is the
matrix itself, as the whole LU had found too; the solves still took 903 ms
instead of 1,045, a run of blocks of one state being solved in one loop, and
no whole trial is made. On the farfield example the 507 factorisations took
28 ms instead of 31 and the 7,548 solves 170 ms instead of 172.

**Checked.** `test/run.js` factorises the farfield model's matrices over twelve
orders of magnitude of h (backward error below 10^-14) and runs three decay
chains through eight cells with a back flow, a block per nuclide, through
`auto`, `sparse` and `dense`, which agree to 10^-9 of each series' peak.
`resources/tests/ode/test-core.mjs` checks the components and their order on a
hand-made pattern, solves against the dense LU scaled and with a mass, the
declining of a zero pivot and a NaN, `auto`'s choice and the pages' entry, and
that the shortened trial decides as the two whole ones did. Every bundled
example takes the steps it took. Two take the block LU: the farfield example
(a factor of 5,788 entries for 7,886), whose outputs moved by 7·10^-14 of their
peaks, and landscape (as full as before), whose moved by 2·10^-15; the rest
are the same bits.

## The application's sparse LUs in the Python and Julia engines

The Python engine factorised a sparse iteration matrix with SuperLU, through
SciPy. Its compiled loops had to call back into Python for that, at every
factorisation and at every solve: on the farfield example the 507
factorisations (314 ms), the 7,548 solves (260 ms) and forming the matrices
for them in Python (120 ms) were most of a compiled run of 0.94 s, in which
the loop's own arithmetic took 183 ms. The Julia engine, with KLU, took the
same 3,776 steps in 0.20 s.

`python/kompartment/engine/solvers/sparselu.py` is the shared core's three
sparse LUs and `iterationMatrix`'s choice between them, compiled with numba:
Gilbert-Peierls in the model's own column order or reverse Cuthill-McKee's
(`sparse.js`), the LU that keeps its pivots (`refactor.js`) and that LU a block
at a time (`blocks.js`). They are ported step for step -- the same trials, the
same pivots, the same eliminations in the same order, one rounding per
operation, numba never fusing a multiply and an add -- so they give the
application's choice, fill, factors and solves to the last bit. A matrix's
state is a numba `structref`: a struct the compiled loops take as an argument
and Python holds as an object, which keeps the arrays the kept-pivot LU grows
when it chooses its pivots again in the middle of a run. The compiled NDF and
Rosenbrock (2,3) loops form and solve with it in place (`MAT_SPARSE` in
`compiled/solvers.py`), and the Python solvers reach it through
`IterationMatrix`, so a compiled run is still the Python path's to the bit.

**Where it is used.** Both local engines factorise as the application does:
dense below 24 states, and above that the application's choice. The Julia
engine's port, `julia/src/solvers/sparselu.jl`, is the Python one line for
line -- its indices counted from zero, as here, so the two read side by side
-- and agrees with it to the bit (`julia/test/solvers/sparselu.jl`, on the
cases `julia/tools/sparse_fixtures.py` writes from the Python package), so the
Julia engine's parity mode reproduces a sparse run to the bit too. A dense
matrix of more than 200 states is LAPACK's in both, each engine's own build.
Without numba, or where the port does not compile, the Python engine keeps to
SuperLU. The Julia engine had KLU, in its default mode too; there the
application's LUs were the quicker on every example and made-up model tried
(farfield 150 ms against 170, with F and TW following the clock 269 against
302, landscape 1.5 against 1.9, the made-up chains of 2,000 states 65
against 63 and of 16,000 states 634 against 672), and KLU is gone. The port
leaves out the Newton weights facsimile.html and rtm.html scale the matrix
by: Kompartment never scales it.

**A solve after a failed formation.** In the application it reads a half-made
factor: an elimination stopped partway leaves the step offsets of the record
pointing past the arrays, which JavaScript reads as undefined, so NaN. In numba
that is memory the process does not own, and it crashed in testing. The solvers
stop at a failed formation and never solve after one, so the port answers NaN
there instead.

**Measured.** On an M1 Max with another program busy on four of its ten cores,
before and after alternately, the least of two rounds; the same steps, but for
the farfield with F and TW following the clock (4,756 steps before, 4,627
after, from round-off alone):

| run | states | Python path | compiled |
|---|---|---|---|
| farfield example | 1,581 | 1.03 → 0.62 s | 0.76 → 0.36 s |
| farfield, F and TW following the clock | 1,581 | 4.03 → 3.25 s | 0.96 → 0.41 s |
| made-up chains (`chains(10, 10, 20)` of `test_engine_split.py`) | 2,000 | 0.36 → 0.27 s | 0.23 → 0.16 s |
| made-up chains (`chains(16, 10, 100)`) | 16,000 | 2.57 → 1.91 s | 1.93 → 1.39 s |

The factors are the application's, and smaller: 5,788 entries on the farfield
example where SuperLU's held 9,427, and 46,240 where it held 62,240 on the
16,000 states. Within the compiled farfield run the loop takes 322 ms: its 507
formations 13 ms (26 µs each, a replay of the record) and its 7,548 solves 156
ms (21 µs each). A solve is the chain *The kept-pivot LU a block at a time*
describes, a division waiting on the one before it down a line of cells, and
takes much the time it takes in V8. What remains is the derivative and the
NDF's own arithmetic. On the 16,000 states a third of the run is building the
model, in Python. Compiling the port is a cost paid once per install or
change: the package's compiled code takes about 50 s on its first use instead
of 18, and a fresh process loads it from the cache in a tenth of a second.

**Checked.** `python/tests/test_engine_sparse.py`, through the application's own
code (`tests/node/engine.mjs`, task `sparse_lu`, doubles in hex): 400 made-up
matrices -- chains of cells, blocks one way round, matrices that fill in, a
decay chain, gaps on the diagonal, algebraic rows, held rows, values that move
far enough for the kept pivots to fail their test, values that tie, singular
ones and ones with a value that is not a number -- each through `auto`,
`refactor` or `sparse` and up to six formations, every choice, every `info` and
every solve to the bit; each LU on its own over 300 more, the kept-pivot one in
fixed column orders too; and the farfield example's own first matrix in the
three modes. The application's `RefactorLU` is wrapped to count its choices from
a step past the first and from the start again, and the test holds that both
were made. Of twelve mutations of the port -- a tie broken the other way, the
keeping threshold, the growth that makes it choose from the start, a block's
backward pass, the order a column's slots are scanned in, reverse
Cuthill-McKee's ties, held rows, the search's width, the trials' rules -- the
test fails on all but one, which cannot change a result (a block LU kept where
a whole one costs as much: the whole trial is stopped short of that). Every
bundled example runs to the same bits on the compiled loop as on the Python
path, under the NDF and Rosenbrock (2,3).

**The choice made lazily, on the C++ engine.** The iteration matrix chooses
its LU at every start of the solver -- every switch time, in every part -- by
factorising the start's matrix with each candidate: Gilbert-Peierls in reverse
Cuthill-McKee's order in full, in the model's own order until it fills in past
that, and the better of the two again for its count of work; then the
kept-pivot LU a block at a time, and whole. On an assessment the block LU won
all 480 choices of a run, and the Gilbert-Peierls trials it beat cost 21 to 217
times its work: 4.9 s of the 35.8 s the model's 32 parts took one after another
on one thread, and 1.8 s of the 8.9 s of the largest, the uranium chain. The
C++ engine now makes the block LU's trial first (`blocks_win` in
`src/solvers/sparselu.cpp`) and chooses it without the Gilbert-Peierls trials
where they could not change the choice. It must be made within the budget. Its
work must be no more than the dense LU's, where the searching factor would
fill in, nor than Gilbert-Peierls's in either column order, each factorised
only until its work reaches the block LU's (`enough`). And neither whole
kept-pivot LU may be made for less, by threshold Markowitz or in either column
order. The limits the block LU was made under are then never reached, so its
factorisation, its pivots and every count are those of the choice made in
full; any other matrix goes to the trials in full, as before. Which column
order Gilbert-Peierls would take, and whether its factor would fill in, matter
only to a formation the kept-pivot LU declines. They are worked out then, from
the start's matrix, which nothing writes before that (`settle`). A run gives
the same bits: on the assessment the same steps and the same 2.7 GB result
file, byte for byte, split into parts and whole. On a quiet machine its uranium
chain took 6.9 s where it took 8.7, the 32 parts one after another 31.2 s where
they took 35.7, and a run on ten threads 9.5 s where it took 11.2 (10.7 s where
it took 12.2 the first time, packed by states). Two realisations at once,
each over five threads, as a sample on ten cores is solved, took 14.6 s where
they took 15.3: with every core busy, less of the saving shows.
`tests/test_sparselu.cpp` makes every choice both ways and compares them, and
six formations after each -- rows held, a value that is not a number, a block
of one state left with nothing on its diagonal -- with every solve to the bit.
It does so on 300 made-up matrices in every mode; on 400 rings whose values
span twelve orders of magnitude, where Gilbert-Peierls in reverse
Cuthill-McKee's order now and then fills in less than the block LU and is
chosen over it; on a dense block past the budget; and on the application's own
400 matrices, where their fixtures are written. Of eleven deliberate faults it
catches eight. Of the other three, one only sends more choices the long way,
and two are in the model's own column order, which in some 80,000 matrices
tried never cost less than the block LU; the browser's tests have since met
matrices on which the kept-pivot LU in that order does (below). The Python and
Julia engines make the choice in full.

**The choice made lazily, in the browser.** The application's own solver now
chooses the same way (`blocksWin` in `iterationMatrix`, `src/ode/core/sparse.js`,
written in the site's resources/js/ode/), by the C++ engine's rules: a
Gilbert-Peierls factorisation stops once its work comes to the block LU's
(`factorize`'s `enough`, which sets `reached`), and the searching LU's column
order and fill are settled from the start's matrix at the first formation that
falls back to it. That matrix is each matrix's own. What the choice works out
from the pattern alone -- M's pattern and where J lands in it, the reverse
Cuthill-McKee order, the blocks -- is now kept by pattern and shared by every
matrix made from it (`shapeOf`), kept with a copy of the pattern and used only
while the pattern holds the same entries. The solver makes a matrix at each of
its starts, so an assessment's part worked all that out fifteen times a run,
and a sample works it out as often again for every realisation.

On the assessment, its 32 parts each run as a page's part worker runs one,
fresh, on one thread (the least of two rounds, before and after alternated,
other programs at up to four cores), gave the same state at every time to the
bit, in the same steps. Their solves took 117.8 s where they took 129.7: the
uranium chain, 56,475 states, 25.4 s where it took 29.3, the parts of 31,375
and 37,650 states 15 and 19 % less, the parts of 6,275 states 3 % less. With
the entries filed once (*Solving the parts at once*), building and solving them
took 147.1 s where it took 222.4. facsimile.html and rtm.html take the block LU
(*The kept-pivot LU a block at a time*), so the lazy choice serves them too:
facsimile's `run.js --all` prints the same 1,724 lines, timings aside, and its
38 runs took 4.6 s where they took 8.1, on a busy machine; rtm's 42 examples
give the same bits in the same steps.

`resources/tests/ode/test-core.mjs` makes every choice both ways (`lazy: false`
is the choice in full) and compares them, with six formations each, as the C++
engine's test does and on the same shapes of matrix: 841 choices made lazily,
234 settled later by a formation that fell back, 7,527 solves to the bit. It
adds four matrices, found among some 700,000 made up, on which a whole
kept-pivot LU in a column order costs less than the block LU: reverse
Cuthill-McKee's order in two, the model's own in two. The C++ engine makes the
same trials, but its tests meet no such matrix. Of sixteen deliberate faults the
test catches fifteen. The sixteenth drops the Gilbert-Peierls trial in the
model's own column order. Wherever, in those 700,000 matrices, that LU cost less
than the block LU, the kept-pivot LU in that order cost less too, and the
choice's next trial catches that. The Python engine's
`python/tests/test_engine_sparse.py`, which plays its port of the choice in
full against the application's, every choice, `info` and solve to the bit,
passes as before.

**The block LU taken again at a run's restarts, in every engine.** The solver
makes its iteration matrix again at every start of a run -- every switch time
and event, in every part -- and the choice above was made each time. On the
assessment's split run in the browser the block LU won all 960 of those
choices, and the trials around it came to 14 % of the parts' solves: about a
quarter of a second for each small part whatever its steps, 1.6 s on the
uranium chain. A start now takes the block LU without them where the run's
start before took it: made on this start's matrix, its pivots chosen afresh,
and kept wherever it is made within the limits the trials hold it to -- the
budget, and in `auto` no more work than the dense LU's. Else the choice is made
as before. Which LU a start took is kept in the run's `carry`, the object the
runner hands every solve of a run, in which the switching solvers already keep
their state: `blockLU` in the browser, `block_lu` in the Python and Julia
engines' dictionaries, `MatrixCarry` on the C++ engine. A run of its own --
each realisation, each part, a run made again -- starts with none. Only the
NDF's own matrix reads it: not Rosenbrock (2,3), not the matrix local
sensitivity makes a block at a time, not the NDF `auto` hands over to, which go
on choosing in full; nor facsimile.html, rtm.html or rdc.html, which never pass
it (facsimile's `run.js --all` prints the same 1,724 lines, timings aside, and
rtm's `test-model.js` the same 758 checks).

This is not exact in general. Wherever the trials would take the block LU
again it is the same LU, with the same pivots and counts, and the run keeps its
bits. Where another LU would cost less at a later start, the run keeps the
block LU, as soundly factorised, and its last bits differ from those of a
choice made afresh at every start. All four engines make the same choice, so
the Python engine and the Julia and C++ engines in parity agree to the bit as
before. On the assessment it is exact: its 32 parts, each run as a page's part
worker runs one, before and after alternated part by part over two rounds (other
programs at 1.3 cores), gave the same state at every time to the bit in the
same steps. Their solves took 69.8 and 68.3 s where they took 75.2 and 73.3:
91 to 113 ms less for each of the 27 small parts, which is the choice's fixed
cost; and the busiest of six workers, laid out from the parts' own times (the
chain on one, the rest largest first), 16.5 and 16.3 s where it was 17.5 and
17.1. In Chrome, split on six workers by the
page's own code, the assessment took 21.9 to 23.3 s where it took 23.5 to 25.9,
in six rounds alternated with other programs at 1.5 to 3 cores: 1.3 to 2.6 s
less in five rounds, and 0.6 s more in the sixth, during which other programs
rose to three cores; Chrome's own CPU came to 153 to 156 s a run where it came
to 159 to 164. On the C++ engine, which already left the Gilbert-Peierls
trials out (above), the run keeps the same 2.7 GB result file, byte for byte,
split into parts and whole. Split on ten threads it used 92 s of CPU where it used 94 to 96, its
time within what other programs moved it by; solved whole it took 51.2 s where
it took 54.5, in both of two rounds alternated.

`resources/tests/ode/test-core.mjs` (section 12) runs the starts of made-up
runs -- six shapes of matrix in three modes, rings, values that move a few
orders of magnitude from one start to the next -- each with the run's carry
and afresh: of 2,866 starts, 1,208 took the block LU again with no other trial,
9 of them where a choice made afresh takes another LU, and every formation and
solve is the afresh choice's, to the bit, wherever the two choose alike, and
solves Mass - a*J where they do not. A block LU past the budget in `auto`, or
past the dense LU's work, is not taken again; nor in `sparse` mode, or with
the blocks turned off. The NDF restarted with a carry gives the same run, to
the bit, as one choosing afresh, and a matrix the caller makes is given no
carry. `test/run.js` holds that a run restarted at its switch times makes the
trials once, and that the same run made again, after another model's, gives
the same bits. The Python engine's `test_engine_sparse.py` plays a third of its
400 matrices, and eleven made by hand, as a start after one that took the block
LU, against the application's own choice, every choice, `info` and solve to
the bit; and holds that a run of the farfield example with two switch times
asks for the block LU again at both restarts, on the Python path and on the
compiled loop. The Julia and C++ engines replay the same cases from the Python
engine's fixtures, and take the carry through their matrix, the NDF restarted
and the solver set; the C++ engine's `test_sparselu` runs the made-up runs too.
Of 29 deliberate faults the tests catch every one: eleven in the application --
the carry never reset, set for any LU, the budget or the dense LU's bound left
out, the block LU taken in `sparse` mode or with the blocks turned off, its
pivots chosen on another matrix, the carry handed to a caller's matrix, dropped
by the NDF or by `variableOrder`, made anew for each stretch of a run, or shared
between runs -- and seven in the Python engine, four in Julia's and seven in
the C++ engine's, among them a choice that leaves its column order and fill to
be settled and never settles them.

**The block LU shared with threads that have nothing else to do, on the C++
engine.** A run split into parts takes as long as its largest part. On the
assessment that is the uranium chain, 56,475 states, which runs alone for the
second half of a run on ten threads while nine threads have nothing to do; of
its 7.1 s the block LU took 3.9 -- 1.0 s in 990 factorisations, 2.4 s in 3,957
solves and 0.5 s choosing. A thread of a split run that has no part left to take
now helps the parts still running (`Helpers`, `src/util/helpers.cpp`): a part's
block LU hands over a factorisation or a solve (`bk_factor`, `bk_solve`), works
at it itself and goes on once it is done, whichever helpers came; a helper
sleeps while nothing is handed over. In a factorisation, each block whose kept
pivots pass is refactorised by whichever thread takes it, the largest first, and
laid out as the solve reads it, with the entries between blocks a run at a time;
a block whose pivots must be chosen again, or whose values are not all numbers,
waits for its turn on the part's own thread, in the blocks' order, as on one
thread. So a formation fails where it fails on one thread, and the blocks after
that, which may have been refactorised, keep nothing that the next formation
does not make again. In a solve, each segment -- a block, or a run of blocks of
one state -- is solved by whichever thread finds it ready, once the segments it
waits for are solved. It takes their unknowns off its right-hand side itself,
rather than have each column taken off as soon as its unknown is known, each
step's entries in the order a solve on one thread takes them off: the same
operations in the same order, so the same numbers to the bit. They are taken
rank by rank, every step's first entry, then every step's second, so that one
subtraction need not wait for the one before. The part's own thread takes the
segments on a longest path through them, and the helpers the others. The chain's
solve has a spine: about 90 of its 261 segments each wait for the one before,
42 % of its work, so its solve can go no more than 2.4 times as fast on any
number of threads, and taking the unknowns off at the segment costs 15 % more
than taking each column off at once. A helper takes 15 to 50 µs to wake; kept
looking instead, nine helpers slowed the part's own thread by more than a third
on a machine running other work, and looking with a yield of the processor cost
as much as it gained. On the chain alone, with nine helpers, a factorisation
took 0.27 ms where it took 1.0, a solve 0.44 ms where it took 0.61, and the
chain 6.1 s where it took 7.4, the two alternated, to the same bits. A run of
the assessment on ten threads, each part a bin, took 3 to 12 % less in four
sessions of runs alternated with the engine before -- 10.3 s where it took 10.6
in the last, six rounds each, whose rounds varied by more than half a second:
for the first half of the run the chain shares the machine with the other parts,
and no thread is free to help. A sample of ten realisations after a run of the
model, two at a time in their parts, took 71.9 s where it took 72.8, and 75.6
where it took 76.3, every value the same to the bit: with every core busy, its
threads are seldom idle. A factorisation or a solve of less work than
`SHARE_WORK` (100,000 multiply-adds, entries and steps, some 250 µs) is not
handed over, nor a solve whose longest path is more than four fifths of its
work: handing it over would cost more than it saves. At 20,000 the assessment's
middling parts handed over solves of some 50 µs, over before a helper woke, and
a run on ten threads came out 1 to 2 % slower than at 100,000.
`tests/test_helpers.cpp` holds the helpers to every piece of work done once,
owners sharing at once, an owner waiting for a helper still at work and for none
that does not come, and help ended before and after it starts.
`tests/test_sparselu.cpp` holds the block LU shared, everything handed over, to
itself on one thread, to the bit -- on the six shapes of matrix and on chains of
blocks side by side, both ways of ordering the solve, with formations that fail,
pivots chosen again, a layout out of date, values that are not numbers and
answers with zeros of both signs, the helpers asleep between pieces of work and
kept looking (`stay_awake`) -- and replays the other engines' fixtures again
shared. `tests/test_split.cpp` holds split runs of five models whose parts use
the block LU, everything shared, to the runs with nothing shared, on 2, 4 and 8
threads. Under the thread sanitizer they report nothing; each of 12
deliberate faults fails one of them.

**The derivative shared with them too, on the C++ engine.** With its block LU
shared, the largest of what the chain still did on its own thread was its
derivative: 2.1 s of 5,764 calls, of which 0.79 s the product of the merged
matrix with the state, on every call, and 0.61 s its entries worked out again,
on the 2,018 calls at a new instant; the rest the clock's own slots (0.41 s, a
program whose statements follow from one another), the far-field paths' terms
(0.17 s) and the slots that move with the state (0.09 s). The product is now
shared as the block LU's work is (`assemble_shared` in `src/engine/system.cpp`).
The merged matrix's rows are cut into chunks of about 4,096 of work
(`RowChunks`, made the first time), and each chunk, on whichever thread takes
it, works its entries out again where they moved, adds the extra terms into them
in their order, makes its rows of the constant column and sums its rows: what
`assemble` makes of every entry and row, the same operations in the same order,
so the same derivative to the bit. What comes before -- whether the entries
moved, as `refresh_merged` decides it, the product terms where they did, the
affine terms -- stays on the part's own thread. A product of less
than `SHARE_DERIVATIVE_WORK` (150,000 entries and rows, some 90 µs) is not
handed over; nor is any with parity on, where the terms are summed one by one as
the other engines sum them. On the assessment the chain alone, with nine
helpers, took 5.1 s where it took 7.1 alone and 6.1 with its block LU shared, to
the same bits. A run on ten threads, each part a bin, took 9.2 s where it took
9.7 with the block LU shared and 10.4 with nothing shared, five rounds each,
alternated. A sample of ten realisations after a run of the model, two at a time
in their parts, took 70.9 s where it took 71.4, and 68.8 where it took 68.7,
every value the same to the bit: its threads are seldom idle.
`tests/test_system.cpp` holds the derivatives of every model it builds, shared
in chunks of a few rows with three threads helping and kept looking, to those
made on one thread, to the bit -- at a new instant, at the same instant with
another state, and again: 1,350 derivatives of 150 models, 46 of them with
entries that move with the state; and 288 of 24 models whose events move out of
one block, so that several of their terms land in one entry, made up for that,
since no model of the fixtures has one. `tests/test_split.cpp` holds its split
runs with the derivatives shared too to the runs with nothing shared. Under the
thread sanitizer they report nothing; each of 8 deliberate faults fails one of
them.

**The far-field paths shared as well.** Where the entries moved, the terms of
the far-field paths come first in the same work handed over: each path is
refreshed and its terms written by whichever thread takes it, and the chunks of
rows, which read those terms, start once every path is done -- one hand-over,
rather than two with a helper's wake between. A path whose settings cannot be
used fails as it does on one thread: no chunk is worked out, and the first path
in their order to fail says why, whichever thread found it. The assessment's
chain has eleven paths of nine slots each, some 8 µs each a refresh, 0.18 s over
its 2,018 instants; with nine helpers the chain took 5.09 s where it took 5.26
with only the rows shared, four rounds each, alternated, to the same bits. A run
on ten threads took 9.2 s where it took 9.6 in one series of five rounds, and
the same in another: the machine's rounds vary by half a second. A path whose
release is read as a rate -- the far-field example's, which sends it to the well
-- is refreshed by the run's own pass for that, on the part's own thread, before
the derivative is put together, and the work handed over finds it done.
`tests/test_system.cpp` holds the bundled models' far-field paths refreshed by
the helpers to the bit, and the far-field example made two paths whose travel
times run out at 30,000 and 50,000 years, neither release read as a rate: its
derivatives the same while both are positive, and after, the same complaint, at
60,000 years the first path's. Of 12 deliberate faults in the derivative shared,
each fails it; those of the complaint only once the paths' releases were no
longer read as a rate.

**Helpers for a run solved whole, on the C++ engine.** A run solved whole -- its
split off, a model that cannot be split, or one the plan finds not worth it --
ran on one thread and left every other core idle. It now starts helpers on the
threads it may use besides its own for as long as it lasts (`HelperThreads` in
`src/util/helpers.cpp`, from `run_whole_or_split`), and its block LU and
derivative share their work with them as a part's do, to the same bits. It does
so only where it is one run, not one of several side by side -- scenarios run at
once, realisations solved whole together -- whose cores are all at work; where
its thread has no helpers already; and where it has at least `HELP_WHOLE_FROM`
states (20,000), below which neither its block LU nor its derivative comes to
what is worth handing over. A realisation solved whole on its share of a
sample's threads is helped by that share. The assessment run whole on ten
threads, its split off, took 56.4 s where it took 98.4, three rounds each,
alternated, in the same 2,941 steps and every value the same to the bit: its
block LU and its derivative are every part's at once, larger and wider than the
largest part's, and what stays on its own thread is the rest -- the clock's
slots, the Jacobian, the solver's own work. `tests/test_split.cpp` runs five
models whole on 2, 4 and 8 threads, every run helped and everything shared, to
the bit of the run on one thread, both ways of ordering the solve, and holds a
run side by side and one of fewer states to nothing shared. Each of three
deliberate faults -- no helper started, or one for a run side by side or one of
few states -- fails it, and the thread sanitizer reports nothing.

**The clock's pass shared too.** Among what a run solved whole still did on its
own thread were the slots that follow from the time alone (`at_instant`): on the
assessment 806 µs at each new instant. Most of that is in a few statements over
runs of tens of thousands of slots -- a rate for each cell of a transport -- whose
every element is worked out from what was there before the statement. A
statement whose every element writes a slot of its own and reads none that the
statement writes, as the program finds when it is compiled (`decide_splits`), and
of at least `SHARE_STATEMENT_FROM` elements (4,096), is now handed out in runs of
`STATEMENT_CHUNK` (2,048), each run worked out by whichever thread takes it; the
part's own thread works out the statements between, in their order, in one call
for each stretch of them (`run_shared` in `src/engine/vm.cpp`). The whole pass is
one hand-over, with a round in it for each statement handed out. Each element is
worked out by the same operations as on one thread, so the same slots to the bit.
An element that cannot be worked out -- a lookup point that is not a number --
fails its run on whichever thread meets it; the statement's other runs are still
worked out, and then the error of the first run that failed is thrown: the one
the pass on one thread throws. With nine helpers the assessment's pass took 360
µs where it took 806, and the assessment run whole on ten threads 51.0 s where it
took 52.7, three rounds each, alternated, what other programs used during each
run counted and under 0.7 cores, in the same 2,941 steps and to the same bits.
Its uranium chain gains nothing measurable: its pass is mostly narrow statements,
worked out one after another, 153 µs where it took 174 on one thread, and the
chain alone with nine helpers took 5.05 s where it took 5.02. The waits in this
work -- a helper's for the next round, the part's own thread's for the helpers to
leave one, and those at the end of every hand-over and for the far-field paths --
look 64 times and then give the core to any thread ready to run (`Backoff` in
`src/util/helpers.hpp`): with the waits only looking, the run whole took 51.7 s
and the pass varied more, 349 to 374 µs where it took 357 to 364. The block LU's
solve keeps its plain looks: its patience is counted in them, and with the core
given at each look after the 64th it lasted some 450 yields of the core rather
than 512 short looks, and the chain alone took 2 % longer. The pass on one
thread, and each stretch of statements between those handed out, is the one loop
over the statements it was, which reads a statement's width where it stands: with
a call for each statement, a pass of many narrow statements -- the chain's --
took a fifth longer, and so it did again with the end of a statement's blocks
kept in a variable of its own, the loop being short of registers. On one thread
the chain's pass now takes 174 µs where it took 170.
`tests/test_system.cpp` holds the clock's slots of every model it builds, each
statement that may be split handed out a slot at a time, to those made on one
thread, to the bit; a rate over twenty nuclides whose lookup fails from time 100
on, handed out three slots at a time: the same complaint, helpers among the
threads that met it; and two statements made to be refused, since no model of the
fixtures compiles one -- each element reading the slot the one before writes,
each slot written twice -- beside one handed out, 300 times.
`tests/test_split.cpp` holds its split runs and the runs solved whole with the
clock's pass shared too to those with nothing shared. Under the thread sanitizer
they report nothing. Of 11 deliberate faults, 10 fail the tests; the eleventh, a
helper that takes runs without looking at the round again once it has counted
itself in, does harm only where the helper is held up at that point across the
close of one round and the opening of the next, and the thread sanitizer reports
it in each of three runs.

## The Python engine's analytic Jacobian, compiled

The Python engine's compiled path ran the derivative, the solvers' loops and
the application's LUs in compiled code, but called back into Python for every
analytic Jacobian a loop asked for. `_Analytic.evaluate` worked the slots the
derivative reads out again in Python, then walked each statement's tree once
for every leaf that reads the state, in numpy. A call cost 20 to 60 µs on the
bundled examples and a few milliseconds on a model of many functions over
many nuclides. On a nonlinear model that was most of a run: 55 % of the
oregonator's under the NDF, and 75 to 90 % under Rodas5P, which asks for a
Jacobian at every step.

`python/kompartment/engine/compiled/jacobian.py` works the same plan out
where the loop runs. `_Analytic`'s plan is laid out once, in the flat arrays
of a numba `structref`:

- each statement's tree as a tape, its nodes children first, as the Julia
  engine's `TangentTape` lays it out;
- its leaves and what they read;
- the y and X terms, and the slot's own gradient that a multiplying statement
  scales;
- the far-field paths' release weights and the recorders' parts;
- the direct and chain terms of the assembly, kind by kind.
  `_plan_assembly` now records each term's kind and numbers beside the
  closure that works it out in Python.

The loop calls the compiled derivative at (t, y), which leaves the slots in X
as `evaluate_for_derivative` leaves them for the Python Jacobian. Then it runs
the program: every node's value for one element at a time, the tangent of each
leaf that reads the state carried up the one path from it to the root, and the
terms added in `np.add.at`'s order. Python loops (SciPy's solvers) are handed
the program as their `evaluate`.

**The same numbers.** Every operation is the Python one's, in its order, with
numpy's semantics where they differ from the C library's:

- A power takes numpy 2's short cut (a square, a square root, a reciprocal)
  where the exponent is one value for every element, numpy's 0-d rule
  included: a conditional whose test is one value takes the shape of the
  branch it chose. So does a smooth step's steepness. numpy 1's `np.power`
  never takes the short cut (its `**` does), so the Python path's powers go
  through `np_power` (`engine/functions.py`), which takes numpy 2's on any
  numpy, and the two paths give the same bits on numpy 1 and 2 alike.
- `min`, `max` and `sign` treat zeros as numpy does. In `minimum` and
  `maximum`, −0 is below +0, as in JavaScript's `Math.min` and `Math.max`; and
  `sign(−0)` is +0. numba's own `np.minimum`, `np.maximum` and `np.sign` differ
  at a zero's sign, and so did the compiled derivative. It now calls kernels of
  the runtime's own (`js_minimum`, `js_maximum`, `js_sign`).
- The Julia engine's `kf_min` and `kf_max` returned either zero too, and now
  put −0 first as well.
- `tanh` is the C library's, as `functions.tanh` now is: numpy's own differs
  from it in the last bit for about one argument in five.

numba's scalar `exp`, `log`, `sin` and the rest give numpy's bits on every
argument tried: 40,000 per function, in arrays of every length and at 0-d.
`sign` was the one exception.

**`pow` by a name of the runtime's own.** The Julia engine's runs of the
made-up models below, against the Python package's, found one more: a model's
`2^A` was not numpy's on the compiled path. numba takes `pow` through LLVM's
intrinsic, and where the base is written into the code and reaches the call
after inlining (`2^A` of one value; not an indexed one, whose loop is not
inlined), LLVM rewrites `pow(2.0, x)` as `exp2(x)`. That rounds otherwise for
about one argument in five hundred. The runtime now calls the C library's
`pow` under a name LLVM does not know (`kompartment_pow`, registered as the
Julia loops' LAPACK is), which is what numpy calls. `test_engine_compiled`
checks it on a model read at 2,001 times, and fails with the intrinsic put
back.

**What it does not take** stays with the callback, and the run's stats say
why (`stats['compiled_jacobian']`, `stats['compiled_jacobian_why']`):

- a semi-analytical path, whose release the Python path works out;
- a path on cells whose settings move. Its refresh keeps a state of its own,
  and working the derivative out once more for the Jacobian could lay its
  layers out at another instant than the Python path does;
- a plan that calls a function the program has no kernel for (the
  interpolations and transports).

**A bug it found.** The Python Jacobian read `start_time()`, `end_time()` and
an event's expected-value switch as 0 in its tangents (`_Analytic._leaf_value`;
`paramtangent.py` read them right). A rate such as `k*A*start_time()` then had
the wrong df/dy wherever the run did not start at 0: −5.82 where the
application has −16.61, on a two-state model started at 5. Newton converged
more slowly, and the runs took other steps than the application's. The Julia
engine had the same `_leaf_value`. Both now read the system's start, end and
switches. `test_engine_parity` checks the matrix of such a model against the
application's, to the bit.

**Checked.** `python/tests/test_engine_compiled_jacobian.py` compares the
program with `_Analytic.evaluate` at 30 states of every bundled example and of
these made-up models:

- every function with a derivative rule, each in an expression of its own;
- powers of both kinds on 400 nuclides;
- tables read at the state: linear, extrapolated, stepped, cyclic, one per
  nuclide;
- every availability scheme;
- recorders and the audit's budgets;
- a far-field path on cells;
- the clock's ends.

It compares the gradients first and then the matrix, to the bit, declines
included, and runs five solvers that work the Jacobian out in the loop against
the Python runs, to the bit. Four mutations were tried against it: a rule's
last bit, and the short cut in a power's value, in a power's tangent and in a
smooth step. The first version of the test caught none of them, because a
one-bit difference in one rule rounds away in the sums the matrix makes. The
test now catches all four.

**Measured.** The bundled examples on the compiled path, the least of three
runs, before and after (an M1 Max, otherwise idle):

| model | solver | before | after | |
|---|---|---|---|---|
| oregonator | NDF | 5.4 ms | 2.2 ms | 2.5x |
| oregonator | Rodas5P | 74.7 ms | 5.8 ms | 13x |
| van-der-pol-stiff | Rodas5P | 55.7 ms | 5.7 ms | 9.8x |
| lotka-volterra | Rodas5P | 39.0 ms | 3.9 ms | 10x |
| robertson | Rodas5P | 22.0 ms | 4.0 ms | 5.5x |
| lookup-driver | FBDF | 10.3 ms | 2.8 ms | 3.7x |
| recorders | FBDF | 18.2 ms | 6.3 ms | 2.9x |
| waste-packages | Rodas5P | 46.3 ms | 28.8 ms | 1.6x |
| farfield | FBDF | 901 ms | 783 ms | 1.15x |

A linear model whose Jacobian is constant evaluates it once under the NDF and
gains nothing there. The Julia-derived solvers evaluate it again at every
refresh, so under them it gains as the others do (decay-chain under Rodas5P:
10.2 to 4.5 ms).

## The Julia-derived solvers' sparse W, the package's own LU

The Julia-derived solvers formed their sparse W in the compiled loop, then
called back into Python for every factorisation and every solve: SciPy's
SuperLU, behind the package's reverse Cuthill-McKee order. The package
(`src/ode/julia/core/linalg.js`) goes sparse wherever the pattern holds less
than a quarter of n², which is nearly every Kompartment model. So 60
realisations of waste-packages under FBDF made 230,000 calls into Python.

`python/kompartment/engine/solvers/julia/packagelu.py` is that file's
`SparseLU`, compiled with numba: the left-looking Gilbert-Peierls LU with its
depth-first search, the first largest pivot in the order the search leaves the
rows, exact zeros left out of the factor, and the solve and its scatter
through the column order. It holds W's pattern in its `structref`, so the
compiled loop factorises and solves with it in place (`FL_PACKAGE_LU` in
`compiled/julia.py`), in the Python solver's own LU state. The Python solver
takes it for a sparse W wherever numba is installed (`linalg.SparseLU`), and
SuperLU otherwise. The compiled loop still calls SuperLU back where the Python
solver has it.

**The application's bits.** SuperLU agreed with the package to rounding; this
LU gives its factors and solves to the last bit. Against the application's own
code (`tests/node/engine.mjs`, task `package_lu`), 1,900 made-up matrices
gave the same outcome, fill and answer in every one of 4,713 factorisations
(657 of them singular) and 4,096 solves. The cases were random patterns,
chains, blocks and anything-goes, with and without the order, with values
zeroed, tied or not a number. `test_engine_package_lu.py` keeps 600 of them.

That makes a sparse run the application's: `test_engine_julia`'s
`BitIdentity` now takes the decay chain and the non-negative problem sparse
under every original method, and the chains of 70 and 120 states sparse under
`auto_julia`, and each is the application's run, step for step and bit for
bit. Before, it had to run them dense. `test_every_count_is_the_applications`
holds the run log's fill to the application's exactly, the NDF's included
(the NDF has had the application's LUs since the section above).

The colouring and the reverse Cuthill-McKee order of a pattern are now kept
for the eight patterns met last. The Python solver is built again for every
span of a run and every realisation, and worked both out again each time:
keeping them takes those 60 realisations from 15.0 to 13.3 ms each.

**Measured.** The same 60 realisations of waste-packages under FBDF, the
package's LU against SuperLU patched back in, one after the other in one
process: 59 ms a realisation with SuperLU, 13 ms with the package's LU. Single
runs on the compiled path, after the compiled Jacobian, before and after:
biosphere under FBDF 20.3 to 3.7 ms, waste-packages under FBDF 25.2 to 5.8 ms
and under Rodas5P 28.8 to 4.2 ms, the farfield example under FBDF 783 to
486 ms. The Python path takes the LU too: biosphere under FBDF, SuperLU against
the package's LU in one process, 105 to 86 ms.

## The loops called past numba's dispatcher

A compiled loop is one call per span, and a run with breaks -- jumps, events,
a waste package's failures -- is many spans: waste-packages makes 23. Each
call went through numba's dispatcher, which types all of the loop's fifty
arguments, eight functions among them, before it calls.

`Loop` (`compiled/model.py`, made once in `solvers.loops()`) calls a loop's
one compiled version directly, through its entry point, once every argument
is seen to be of the type it was compiled for. Anything else goes through the
dispatcher, as before. The check matters: an entry point checks nothing, and
a scratch test showed what it does with the wrong argument. It reads a
strided array as a contiguous one, and an integer array as doubles, both
silently.

**The functions are handed as dispatchers.** A first version also handed the
loops each compiled function as an object holding its address, found once,
to save numba looking it up on every call. Through such an address numba
calls a C wrapper of the function, which prints an error the model raises
(`CompiledFailure`) and carries on, and a run that must stop went on to its
end. `test_what_the_equations_raise_is_raised_alike` caught it. Through the
dispatcher itself numba calls the function's own compiled code, whose errors
reach the loop, so the functions are handed as dispatchers again.

**Measured.** 100 realisations of waste-packages under the NDF, with the
entry points and without, one after the other in one process: 7.4 ms a
realisation without, 6.6 ms with, so about 35 µs saved on each of the 23
calls. A first measurement had made the dispatcher's cost ten times that, but
it was taken under cProfile, which inflates numba's typing (Python code), and
with the test suite running beside it.

## From section to section in the Help

The documents name their own sections: the Guide by an address (`[Groups](#groups)`),
this one mostly by the name in italics. `renderMarkdown` asks its caller for the link a
run of the text is (`lead`), and sets the words of an address that is no URL as code
where nobody answers. An app's Text part is drawn without an answer: what it says comes
out of a model file, which has no place in the page to name. The Help tab answers for
its two documents (`leadsTo` in `src/ui/help.js`), and `test/helpsearch.js` holds every
name in them against the sections there are.

**Each link is an address**, `?tab=help#the-keys`, with `&doc=internals` for this
document (`addressOf`, read by `boot`), so that the browser can open it beside the page
or copy it. A section's own part of it is made by GitHub's rule (`headingId` in
`src/ui/markdown.js`), because the two files are read there as well: what one of them
says after a `#` is the same section in both. Pressed, a link goes there in place
(`visit`), as the contents, the (i)s and the command box do, and the heading come to
has the keyboard: Tab and the keys that scroll go on from it.

**A document that could not be read is not the one on show.** Which one is stands on the
panel (`dataset.doc`), and one asked for that is there already is not fetched again. A
reading that fails therefore takes the mark away, and whatever asks next, the button
*Try again*, a link, the picker or the command box, has it read.

**The place being read** is the first block in view, with how far its top is below the
view's or how much of it has gone past, as a share of its height (`placeNow`). It is not
how far the text is scrolled, which is somewhere else once the text has another width:
at *Full* the Guide is little more than half as high as at *Narrow*. The place is what is
put back (`putPlace`) when the tab is come back to, and when the text's width changes, by
the Width control, the window's edge or the panel beside it. A fraction of a pixel is
another width (`widthOf`): some of the lines above break elsewhere, and what is read is
some lines up or down. It is not measured again where it was put. Each measurement is
rounded to a pixel, and an edge drawn along would move the text line by line.

**The way back** is a list of such places. Every way of leaving one is a step, and the
places of one search gone through with Enter are one step together, so that *Back* is
out of the search and not one place up its list.

**The contents have a column** beside the text where there is room for one. In a narrow
window and at *Full* the same list is laid over the text by a button (`listContents`),
in the text's own cell of the grid and not in place of it: a text that is not laid out
has no first block in view, and the way back would lose the place the list was opened
from.

## Finding a word in the Help

The two documents are some twenty-three thousand lines, and the contents down
the side of the Help tab name their sections, not what is said in them. The
box at the top of the tab looks for words in the text of both and lists every
place (`src/ui/help.js` draws it; the rules are in `src/ui/helpsearch.js`,
which has no page in it and is tested in Node).

**A place is a block as it reads.** `searchIndex(source, doc)` runs the
document through `parseMarkdown`, the parser the tab draws it with, and makes
an entry of each heading, paragraph, quotation, block of code, item of a list
and row of a table: its text after the Markdown is taken for what it means
(`inlineRuns`, so `**Run**` is the word Run), the same text folded, the block's
place among the document's blocks, the item or row within it, and the headings
it is under. A fence that is a figure is left out: its body is the sketch for
what cannot draw it, and nobody reads it on the page. The Guide comes to about
2,100 places and How it works to about 1,800, made in some 60 ms each the
first time something is looked for, and kept.

**Folded one for one.** `fold` lowers the case, takes the accent off a letter
and turns the quotes, dashes and spaces of print into the ones a keyboard has,
a character for a character. So a match found at a place in the folded text is
at the same place in the text itself, which is what lets `snippet` cut the
line about the words and `markWords` mark them where they stand in the
document without looking for them a second time by other rules.

**A match** (`queryTerms`, `findPlaces`) has every word of the query somewhere
in the one place; what stands between double quotes is one run of text. Fewer
than two letters look for nothing. The headings that match come first -- a
search for the name of a thing is most often for the section called so -- and
the rest in the order the document has them, a hundred of each document listed
and all of them counted.

**Going to a place** relies on the tab drawing a document block for block:
`renderMarkdown` gives one element per parsed block, so entry `block` is the
article's child `block`, and `part` the item of its list or the row of its
table (`placeOf`). Should that ever stop being so, the place gone to is the
heading the entry is under, which is checked for by reading the words back
from the element found. The words are marked by wrapping them in `<mark>`
where they stand (`markWords` walks the element's text nodes, since `the
**Run** button` is three of them and `run button` is in two) and the marks are
taken off again, and the text nodes joined, before the next are put on. A
search is of both documents and is kept across visits to the tab; an answer
that arrives after another was asked for is dropped by its ticket.

What the box takes is said by an (i) beside it (`panelTopic('help')`), not by
a tooltip.

## The header on one row

The header's first item is the model's name and its description. They are two
groups in a wrapping flex row of one row's height with its overflow hidden
(`.brand`, `.brand-name`, `.brand-about` in `css/app.css`): the description
has a least width of fourteen letters, so where there is not that much room
beside the name it wraps to a second line, which the height cuts off -- it
drops out whole instead of being squeezed to three letters and an ellipsis --
and the name then narrows by itself. A flex row breaks before it shrinks,
which is what makes the order of giving way the wanted one: first the
description, then the name, and only then the controls to a second row.

For the same reason the room beside the controls is shared by growing and not by
shrinking. The name and its description ask for little and grow to the width of
their text, the list of models grows to that of its longest name, and the spacer
takes what neither has a use for, in shares of 800, 100 and 1. The shares are
whole numbers since a sum of them under one takes only that much of the room.

## A table in a column's order

In the Table's *peaks* and *pivot* layouts a column's heading is a button
(`sortHead` in `src/ui/app.js`). `nextSort` says what a press comes to: the
column's first direction -- the largest first for numbers, A to Z for names --
then the other, then none, which is the order the series were picked in.
`sortedRows(keys, dir)` gives the order of the rows as positions: numbers by
value, names by a collation that counts digits as numbers (`C2` before `C10`),
equal rows in the order they had, and a row with nothing in the column -- no
value, an empty cell, no number -- last whichever way the rest run, since the
empty rows are what a reader is least asking about. The order is the page's
(`state.tableSort`, one per layout), not the model's: it is let go of when a
pivot is given another side, whose columns are other columns, and when a model
is opened. What Copy puts on the clipboard is the rows as they stand.

## A line picked out

A chart of thirty lines has a legend of thirty names, and the question asked
of it is which line is this one. A legend entry is a button where there is
more than one (`renderLegend`): the pointer over it, or a press that holds it,
names the entry to `pickOutLines`, which hands the entry's places -- the panel
and the position of its line in each -- to `ChartStack.setEmphasis`, and that
gives each panel its own set (`TimeChart.setEmphasis`). A panel the line is
not in is given none and draws as usual.

`_paint` draws the lines not picked first, at a fifth of their strength, and
the ones picked last and whole, so that a line under six others is on top
while it is asked about; bands and the names at the right-hand edge fade with
their lines. Only a painting of the screen does this: a picture is painted
with `hover: false`, which is what keeps the crosshair out of it too, and has
every line at full strength. New data lets go of the set, whose positions
were another list's; the page puts a held entry back after the legend is
drawn again, by the entry's key -- its label and look -- for as long as there
is still such a line.

The names stand in the order of how high their lines go, and with *In view* on those
with nothing in the window are put away and counted. While the numbers of a new run are
on their way neither can be told of a line, so while any of them waits for its own
(`waits`) the names keep the order they had, and one that waits is not put away.
Without that the names would move and move back at every run, and be gone from under
the pointer, or the keyboard, that was on one.

A band is its line's colour at a sixth, by the canvas's `globalAlpha`.
`SvgCanvas` has that member too and writes it as each element's `opacity` --
every shape it writes is a fill or a stroke and never both, so the element's
opacity is the alpha of what a canvas would have painted -- which is what
makes a saved SVG of a sample the chart on screen: the bands faint, with the
median lines and each other showing through.

## A picture on the clipboard

*Copy as picture* is beside every *Save as picture*: the diagram, the chart, the
two pictures of a sample, and a scene and a profile in an app. Each of those
already had a `savePicture(kind)`, and `copy` is one more kind of it
(`pictureSpec`), painted as the PNG is. `handOver` (src/ui/picture.js) is where
the kinds part: a file, or `navigator.clipboard.write`.

The clipboard is given a promise of the picture and not the picture. A browser
lets a page write to it only as part of a press, and Safari counts what comes
after an `await` as no longer that, so whatever leads to `handOver` runs without
waiting and what has to be waited for -- the canvas made into a PNG -- is inside
the promise. A browser without `ClipboardItem` says so in the notice.

## Every key in one list

The keys the application answers to are handled where each belongs: the
page's own handler on `window` in `src/ui/app.js` (run, save, undo), and one
on each thing that takes the keyboard -- the diagram, the tree, a menu, an
equation's box, a settings window -- in some twenty files. The Guide says them
in one place, *The keys*: a line in bold for each place and a table under it,
a key in bold in the form the menus show it (`⇧⌘S`, `Alt+↑`, `Del`), or as
code for the two keys Markdown would read as its own marks (`*`, `/`).

`test/keys.js` holds that list to the code both ways. `keyList` reads the
places and their keys off the Guide, `readKey` turning a key as written into
the name a key event gives it; `keysTested` reads off a file's text the keys
its handlers test for, in the ways this code writes the test: `ev.key ===`, a
`switch` on the key, a table read by the key (`{ ArrowLeft: … }[ev.key]`,
`NUDGE[ev.key]`), a name the key was put in (`const k = ev.key`) compared to
the end of its block, and `ev.code === 'KeyC'`. `PLACES` in that file says
whose handlers each place's are. Every key a place lists has to be tested for
in one of its files, and every key a file tests for has to be listed at one of
its places; a file that listens for keys and is read as testing for none
fails unless it is named as leaving the test to another file's function
(`enterTakes`, `keyedLook`). So a key added to a handler fails the suite
until it is in the list, a row of the list whose key the code has let go of
fails too, and a new file with a handler has to be given its place. What is
held with a key is not compared: a place lists ⌘D and its file tests for the
letter. The keys the menus show beside their items (`hint`) are checked to be
ones the list has for that place.

The page's own handler does not ask whether another has had the key
(`defaultPrevented`): that is what lets Ctrl or ⌘ with Enter run the model
from a box whose own Enter is taken. A handler that means to keep those keys
for itself therefore has to stop the event going on (`stopPropagation`), as
the box for a shape's words does (`onPromptLines`): there they set the words,
and left to go on they ran the model as well.

## Copy on the Generated code tab

`generatedCode()` is what the Derivative code view says and whether it is
code: `{ code, text }`, the text being the run's generated functions under
their headings, or the sentence that says why there are none (no run yet, or a
run solved by an engine on this machine). `renderCode` writes the text into
the box; **Copy** (`#codecopy`, `copyGeneratedCode`) asks the same function
again and hands the text to `copyText`, which says how many lines went, so
what is copied is the code whatever the box was last told, and the sentence is
never copied. `syncCodeCopy` greys the button while the run has no generated
source and takes it away beside the Jacobian; it asks that of the run and does
not put the code together, which on a model of an assessment's size is
megabytes of text. Tested in `test/keys.js` and, with a stand-in for the
clipboard, by resources/tests/site/test-chrome-kompartment-generated-copy.py.

## The examples' numbers as written

A bundled example is read in the JSON tab, so its numbers are written as a
person would write them. `examples/biosphere.json` had three that a program
had worked out and written with the noise of the arithmetic in their last
digits: two least values and one greatest of `leachRate`'s log-triangular
distributions, `1.0000000000000002e-06`, `2.0000000000000003e-06` and
`3.9999999999999996e-05` for 1e-06, 2e-06 and 4e-05, each one unit in the last
place from the number meant. They are now the numbers meant.

A log-triangular distribution's quantiles, probabilities and densities are
worked out from the logarithms of its three parameters, and the logarithm of
each of the three is the same double before and after, so nothing sampled
moves: in the application those functions of `src/domain/pdf.js` give the
same bits for the three distributions at 20,001 probabilities and 4,001
values (what differs is the distribution as text and the two ends of what it
can give, which are the numbers themselves), and in the Julia engine the full
texts that the design and probabilistic fixtures hash, 86,000 lines between
them, differ in nothing but the three parameters where they are printed. The C++ engine's
fixtures hash those texts, so seventeen hashes of the example's own entries
were written again (`project` 1, `transport` 3, `design` 8, `probabilistic`
5), and no other entry changed. `test/keys.js` tells such a number -- one
written with sixteen digits or more that is, to fifteen, a number of twelve or
fewer -- and fails on one in any example.

## An (i) instead of a tooltip

The rows of the Simulation section explained themselves on hover, which is the
one way an explanation cannot be read while acting on it: the tooltip goes the
moment the pointer moves to the box, holds a sentence, cannot be reached from
the keyboard and does not exist on a touch screen. They have an **(i)** after
the name instead, opening one panel over the right-hand side of the window
(`src/ui/infopanel.js`). Built to be used anywhere, so adding one to another
panel is two calls:

```js
row.append(infoButton('insp:half_life', () => ({ kicker, title, lead, facts, sections })));
// ...and, where that panel rebuilds itself, after it has:
refreshInfo();
```

A topic is data -- a lead paragraph, a table of facts, sections of paragraphs,
bullets or choices with the one in force marked -- and the panel decides how it
looks. The strings may carry `code` in backticks and **emphasis** in double
stars and nothing else: the panel is built from elements and text nodes, as the
rest of the interface is, because a topic will quote block names and a name
comes out of a file. A topic given as a function is worked out when the panel is
drawn, and drawn again by `refreshInfo`, so what it says is the model as it
stands: the simulation topics (`src/ui/siminfo.js`) read the solver chosen and
quote its defaults, which come from `solverDefault` in `src/ode/solvers.js`
beside the table of who reads what -- the numbers the solvers' own code uses,
which a test holds them to.

One panel at a time: another (i) replaces it, the same one closes it, as do the
× and Escape. Escape from wherever the keyboard is, since the panel is read
while something else is worked in, but last: the listener is on the window, and
what has a use for the key where it is -- the tree a selection to let go of, a
cell of the Inputs table a value to put back -- has taken it by then, with
`preventDefault`. A use, and not a habit: with nothing selected the tree lets the
key by. And never past an open dialog. The keyboard goes back to the (i) only
where the panel had it. It sits between the header and the footer, read off them rather than
written into the stylesheet, since the header wraps on a narrow window.

**Where the (i)s are.** A row's is after its control, in a third grid column
(`.field.has-info`, built by `infoRow` in `renderSidebar`), so every (i) down the
panel is on one right-hand edge; a section heading's is drawn at the end of its
summary (`section({info})` in `parts.js`), pushed right in the flex heading of
`#sb-top` unless a count has already taken the push. Drawn there, not put
there: a button inside a `<summary>` is a control inside a control, which
keyboards and screen readers do not all reach, and Chrome reports each one in
the console (`An interactive element was found within a <summary> element`).
So `framed` puts the (i) in a bar before the `<details>`, in a frame holding the
two, and the summary keeps an empty room where it stood (`toolsRoom`), which a
ResizeObserver keeps as big as the bar while the bar is drawn over it; the
panel takes `frameOf(section)`. The Information card's buttons go the same way
(`section({ tools: true })`, `toolsOf`), with a hidden copy of the first button
in the room to give it the baseline the title lines up with, and so does
Advanced settings' (i). The tree's is beside its
search box, the Information view's is handed in through `hooks.info`, and a
dialog's is `openModal({ info })`, beside the close button. Their topics are in
`src/ui/panelinfo.js` (the sections and the tree, which says what is above it
only when it is there), `src/ui/blockinfo.js` (one per kind of block, read from
whichever block the window shows when the (i) is pressed) and
`src/ui/dialoginfo.js` (`dialogInfo('save')` and the rest). By convention `info`
is a dialog's first option, which is where the test that every dialog has one
looks for it; the exceptions are the two windows of `src/ui/ask.js`, which are one
question each and say under the title what has to be known to answer it.

**Inside a dialog.** A modal dialog makes everything outside it inert, so an (i)
in a dialog opens the panel *inside* the dialog -- still `position: fixed`, so
still laid over the window rather than clipped by the dialog's own
`overflow: hidden`. `place` puts it beside the dialog when there are 300 pixels
to spare, and otherwise over the dialog's right-hand edge, starting below its
title bar so that the (i) and the dialog's × stay in reach. The dialog's
`cancel` handler closes the panel first when one is inside it and refuses the
close, so Escape anywhere in the window closes what is in front; Chrome lets a
page refuse a close request only once per user activation, and Escape is not
one, so the next press closes the window even with nothing clicked between.

**Read more in Help.** A topic's `more` is the heading of the Guide section that
says the rest; `setInfoLinks` in `boot` makes the link close any dialog, switch
to Help and go to `slug(more)`, and `goToHelp` asks again every tenth of a
second, for five seconds, while the Guide is still loading. A test checks every
topic's `more` against the Guide's headings, so renaming a heading there names
the topics it strands.

**Testing it in headless Chrome.** Chrome 153 headless on macOS, with the page
focused (a tab made by `Target.createTarget`, or focus emulation on), hangs the
browser within a few modal dialogs closed with a CDP Escape key -- on the third,
on a twelve-line page with a bare `<dialog>` -- and closing with a click never
does. Close dialogs with their × in a CDP script. A tab made by
`/json/new` is not focused and does not hang, but it also never gets focus
events, so what focus does is not tested there.

An Escape the page acts on is cancelled as well (`preventDefault`): a menu's
(src/ui/menu.js), the diagram's when it clears the selection or ends a gesture,
the list a chart is filtered by. A key the page does not cancel is the
browser's too, and Chrome 158 on macOS, handed an Escape with no text -- as a
CDP script sends one -- opens its About page, after which the next press sent
to that browser can hang. test-chrome-kompartment-canvasbar.py checks that
every Escape it sends is taken, and that the browser opened no page of its own.

## Block settings as floating windows

A block's settings open with `openModal({ floating: true })` (src/ui/modal.js):
`dialog.show()` rather than `showModal()`, so the page is not made inert and a
second block's settings can be opened beside the first. What a modal dialog
gets from the browser, a floating one is given by hand:

* **placing** -- `.modal.is-floating` is `position: fixed; inset: 0; margin:
  auto`, which centres it as the top layer centres a modal one, and `pin` then
  fixes it there; each new one is moved a step down and right of the last
  (`stepOff`: 28 px for each window open, up to seven, and from the start again
  where the next step would go over the edge), so none lands exactly on another
  as long as there is room, and none opens with its × outside;
* **stacking** -- not in the top layer, so `raise` keeps the floating windows
  in a band of their own (z-index 30 and up) under the pickers (40), the info
  panel (45), the drop zone (50), menus and notices (60) and completion (90),
  and brings one to the front on `pointerdown` (capture) and `focusin`;
* **Escape** -- no close request reaches a dialog that is not modal, so a
  `keydown` on the dialog closes it, after a panel an (i) in it opened, unless
  a field has already taken the key (`defaultPrevented`).

It has no backdrop, so `dismissOnBackdrop` is not attached. `refreshModal`
refreshes the modal dialog on top when there is one (everything under it is
inert), and otherwise every floating window, since each is an editor over the
same model. Code that wanted "the open dialog" in order to escape a modal's
inertness now asks for `dialog:modal`: the notice, the copy fallback's
textarea, the info panel's document-level Escape.

`openBlockSettings` keeps `settingsWindows`, block name to window: asked for a
block whose window is open, it calls the handle's `focus()` instead of
opening another. Each window holds its own block, and finds it again under
another name whenever it is drawn (`about`): one typed in its Name box, a move
or a new name for a sub-system on the page beside it, a step back over any of
them. An edit is made in the model itself, where the block is the same object
through all of these. A step back puts a copy of the model there, and in that it
is the block with its name, or else the one in its place where that one's name is
new (`nameNow` in `src/domain/blocks.js`). `state.settingsFor` is only the window
last used, for the undo history's labels. Each window's (i) is keyed by the window
(`dialog:block:<id>`), since two windows can be about two kinds of block.

The Information view uses the same machinery for a window of its own (`popInfo`
in src/ui/app.js), opened by the button at the end of its title bar, after
its (i), and drawn like the (i): the same box, muted, borderless, centred in
the row rather than on the text's baseline.
That button and the window's put-back button, which takes the place of the ×,
are one icon drawn two ways (`popIcon` in src/ui/icons.js): a box with an arrow
leaving it, and coming back into it. `renderInfoCard`
renders into the window's body while `infoWin` is set, and into `#info`
otherwise. With `hooks.bar`, `renderInfo` (src/ui/info.js) skips the fold and
puts its buttons in a slot in the window's head, ahead of its (i).
`#sidebar.is-info-out` hides `#info` and the divider, so the tree takes the
rail. Two options were added to `openModal` for it. `className` is applied
before the first layout. `keep` has `closeAllModals` leave the window open, so a
newly opened model is shown in it rather than closing it. The scroll position
is kept across a rebuild while the same thing is shown. The place, the size and
whether it was out are stored in `localStorage` under `kompartment.infoWindow`
(read and written in try/catch, and saved on every `pointerup` on the window),
and the first model on screen reopens the window if it was out.

**A window that grows stays on the screen.** One is placed when it opens, by the
size it has then, and several grow after it: a list added to, points opened, an
answer come back. `growInView` in `src/ui/modal.js` watches the size and moves the
window up by what it grew past the foot of the screen, and by no more, so one that
somebody has put half off the screen is left where it is.

**And when there is less screen**, as on a phone that is turned or in a window of the
browser's that is pulled in, every open one is moved back into it (`keepInView`), or its
buttons would be where neither a finger nor the keyboard can bring them up. One that
somebody has put partly off the edge stays off it by as much and no more (`outside`), and
one pulled out by its corner to more than there is now is cut to that first. It is asked
for by `roomChanged`, once a frame, and after the layout of a small window has been put
on or taken off: a change of a media query is told after the `resize` it comes with. A
strip of 60 px of each stays within reach whatever is dragged where (`within`).

**It steps aside for the keyboard.** The page behind a floating window is in use, and Tab
goes on to it from the last control in the window. Where the browser's window is low or
narrow, all of the page is under it, and Enter would press what nobody sees. So once
what the keyboard has come to has been scrolled into sight, `makeWay` moves the window
over it to the side where most of the window stays on the screen, with 8 px between them.
What takes up more than half of the view both ways, as the diagram does, may be covered
to two thirds. The window goes back when the keyboard comes into it again or it is asked
for again (`stepBack`), and forgets where that was once somebody has dragged it or pulled
its corner. Nothing moves for a pointer.

## A press after typing

Type in a field and press a button. The field is committed first: its `change`
comes after the button went down and before it comes up. Every form here is drawn
again on a change, the button with the rest, so what comes up is another button
than what went down, and for that a browser sends no click. The first press of
**Add**, **Run** or a row's × after typing did nothing, in every window.

A form that waited to be drawn until the button was up would have buttons that
mean the model as it was before the change. So forms are drawn as they were, and
`src/ui/presses.js` lands the press, once for the whole page: what went down is
known by what it says and by which it is of those in its window that say the same
(`placeOf`), and what stands in that place when the button comes up (`nowAt`) is
clicked, or given the keyboard and the caret where it is a field. Where there are
more of its like than there were, or fewer, nothing is clicked: the × of the wrong
row would be worse than none. Only a press that leaves a field is watched, only
where what was pressed is gone, and a press that moved is a drag.

**A Tab after typing** is the same matter. The browser chooses where the Tab goes,
takes the keyboard from the field, tells it of its change -- on which the form is
drawn again -- and only then gives the keyboard to what it chose, which is no longer
there. Nothing had the keyboard after any changed field, and the next Tab began at
the top of the form. `landTabs`, in the same file, notes at the key what comes after
the field (`nextStop`) and what the window held; when the browser is done and nothing
has the keyboard, it goes to the control that stands where that one stood, and
what is in a field reached so is marked, as after any Tab. Safari's Tab passes what
is only pressed unless the Mac is set otherwise, which shows the first time it stops
at such a control; Firefox gives the keyboard back to the field that was left, which
counts as having lost it. Where nothing comes after the field in its window, as after
the last box of a block's settings in Safari, the contents of the window have it: a
window that floats beside the page hears Escape only while the keyboard is in it.

`test/presses.js` holds the finding, and the ways of the three browsers;
`resources/tests/site/test-chrome-kompartment-presses.py` real presses, by mouse
and by finger, and `test-chrome-kompartment-tabs.py` real keys.

## Where the keyboard is on the page

The forms, the lists and the rows of buttons are drawn again from the model rather
than patched, and what had the keyboard goes with them. A browser gives it to nothing
then: the next key does nothing, and somebody who works without a mouse begins again
from the top. So **what draws a part of the page again says `keepKeyboard(host)`
first** (`src/ui/keyboard.js`), where `host` holds the part and is not drawn again
itself. In a microtask, once whoever draws is done, the control has the keyboard again.
It is known by the id it was given, by its name to a screen reader, by its name in the
form and by what it says, in that order, and by which it is of those called the same
(`focusKey`, `refocus`). An id that `tieLabels` made up is another at every drawing,
and is not counted (`ownId`). Where nothing is called so any more, what stands nearest
to where it stood has it, and only for somebody who is there by keys: some browsers
leave the keyboard on what a mouse pressed, and a neighbour given it would answer to
the next Enter. An edit is not all that draws: the decay chains on *Index lists* are
laid out again for another width (`fitGraph`), and say it as well.

**What has gone leaves the keyboard to what is in its place.** A row of the tree that is
deleted, a part of an app, a box of the *Inputs* table under a filter that it no longer
fits: `standsFor` picks the one that stands where it stood, or the last. A step back or
forward replaces the whole model under whatever has the keyboard, and lends from that
first (`timeTravel`). A tab gone to by its name in the command box hides the panel the
keyboard was in, and has it itself then (`selectTab`); a block gone to has it on the
diagram, where Enter opens its settings and the arrow keys go on from it.

**A button that goes away with its own press**, as what dismisses a line above the tabs
does, leaves the keyboard to what stood nearest to it (`landAnswers` in
`src/ui/presses.js`, once for the whole page). *Run* waits while a run goes, and has it
again when the run is over, where *Run* or *Stop* had it (`runHadIt`). A button that is
hidden, as *Stop* is then, has not got the keyboard whatever the browser says
(`nobodyHasIt`): Safari leaves it there until the page is drawn, and gives it to nothing
then.

**⌘Enter and ⌘S take in what is being typed.** A box is read when it is left, which a
key pressed in it does not do: the run and the file would have the value from before,
under a box that shows the new one. `runNow` and `saveNow` in `src/ui/app.js` go
through `takeIn`, which has the box read (`takeTyped`: it is left, whatever hangs on it
is drawn, and it has the keyboard back) and applies the text of the JSON tab where that
is in front. Where the box then holds another number than the one typed, one out of
bounds having been put back or cut to size, it is selected and nothing is run. A save
is made all the same: what it writes is what the box shows.

**Enter in a box of one line has it read and leaves the keyboard in it**, for what is
typed next. A box whose `change` does that by itself needs nothing for it. One that is
read when it is left, or takes a key for something of its own, has `enterTakes` for its
`keydown`, which reads it by the same `takeTyped`. Under a finger the box is left
instead, since that is what puts the phone's own keyboard away.

**The run key is no control's own.** What answers to Enter -- a row of a tree, a name in
an equation, a suggestion, a tick box -- lets it pass with ⌘ or Ctrl held (`isRunKey`
in `src/ui/parts.js`), so that it runs the model on the page, or presses the main button
of a window, and does nothing else on the way. `test/keys.js` finds every handler of
Enter in the source and refuses one that does not ask, but for the few it lists with
their reasons.

**A drag selects no text where it begins on none** (`landDrags`). Safari begins to
select at the first text such a drag comes over, so that the diagram moved past its
edge would mark the whole panel beside it.

**What the keyboard comes to is in sight, all of it** (`keepInSight`). A browser brings
into view what does not show at all and leaves what shows in part: Chrome and Safari
scroll nothing sideways to a box of which 32 pixels show, and Firefox nothing at all to
one of which any do. Nor does a browser know what stays put over the rest: the headings of a
table, the names down its side, the buttons at the foot of a window. So once a key has
moved the keyboard, `bringInSight` goes through the boxes that scroll round the control,
from the inside out, and scrolls each no further than it takes. What lies over the
control is found by looking, at places of it no further apart than such a row is high
(`whatStaysOver`), and not from a list of what is sticky: a head that is let go of where its
table ends, or stays put only in a wide window, needs no rule of its own. What is larger
than the room there is, as a chart is in a low window, fills it. A pointer or
a finger moves nothing, since another thing would be under it by the time it is let go
of. In a small window the drawer goes first, where it lies over what the keyboard has
come to.

**A list that opens under the pointer is not pointed at.** The rows of the command box and
of the suggestions under an equation mark themselves under the pointer, and Enter takes
the marked one. A browser says that the pointer has come over a row when the row has come
under the pointer too, as it does where the list opens or is scrolled there. So a row asks
whether the pointer has been moved (`pointerMoved`), by where it was before.

`test/keyboard.js` holds the finding and the reading, on a page that stands in for a
browser's, and `test/insight.js` how far each box is scrolled;
`resources/tests/site/test-chrome-kompartment-keyboard.py` real keys: what a
run and a save take in, from boxes, rows, links, lists and windows, and what has the
keyboard after them. `test-chrome-kompartment-sight.py` goes with Tab to every control
of the tabs and the windows, in windows of four sizes.

## Where the keyboard is in a window

A modal window opens with the keyboard on the first thing there is to use in it
(`begin` in `src/ui/modal.js`): the search box of a list, the first of its
choices, the text of a log -- and where the buttons in the foot are all there is,
on the main one of them. Left to itself a browser gives it to the first button it
comes to, which is the (i) in the title bar, and Enter then opens a text about the
window.

The contents themselves have it, `.modal-body`, which Tab does not stop at, where
there is nothing to use; under a finger, where the first thing is a box that would
bring the phone's keyboard up over half of the window; and in a window that floats
beside the page, since what is typed next may be meant for the page, and in a box
⌘Z is the box's own. From there Tab goes to the first control, and the arrow
keys scroll. *Check the run* puts it there as well: while the check goes, all there
is to press is Stop.

What has nothing to use in it to begin with begins when that has come: the window of a
link while the link is made, and one with nothing but its foot while a worker counts,
as *Where it goes*. There the keyboard is on the button that shuts it until then, and
stays on it once anything has been pressed in the window.

⌘Enter runs the model on the page. In a modal window it presses the main button
in the foot (`mainButton`: the `.primary` of a row in `FOOT`), and does nothing
where there is none to press: the model is behind what is being asked
(`enterGoesOn`).

Escape closes the window in front, one for each press (`claimEscape`): Chrome sends
its request to every dialog that is open. The next press is known by its `keydown`,
not by a timer alone, since a browser hands over a key that waits before it runs one.
In a search box Safari takes the key for itself, to empty it, and asks nothing of the
window even where there is nothing to empty. A window that begins in a search box
could not be left with it, so an empty one lets go of the key and the window is asked
as a browser asks it.

**What is being typed when a window goes is taken in**, whichever way it goes: Escape,
the ×, a press beside it, a button of its own (`leave`). A box that goes with its window
is left, and so read, only in Chrome. Safari and Firefox read it where the keyboard
goes back to what the window was opened from, and the first value typed in a block's
settings draws the row they were opened from anew. So the box is read first
(`takeTyped`), as it is before another model takes the place of the one on the page
(`setModel`): a file may be dropped there with half a line typed, which belongs to the
model that is left and is put aside with it.

What cannot be read is not taken in, and most boxes then show the value they had again.
The points of a table are too much to type twice: a text with a line that is no pair of
numbers stays in its box, and in the window's `unread` while the window is drawn again,
those of the block and those of each index by themselves. As the window closes,
`sayUnread` says that it is not in the model and offers the way back: the same settings,
with the same text in the box and the keyboard in it.

**What is folded out stays so.** A part of a window that folds has a `data-fold` of its
own -- the points at one index, what a sample will draw, a truncation -- and is found by
it when the window has been drawn again (`foldedOut` in `src/ui/parts.js`). It is opened
before the keyboard goes back, since nothing in what is folded in can have it.

What opens in front of the page has the keyboard on loan (`lendKeyboard`), a menu as well
as a window. When it goes it gives it back to what it was opened from, found by the same
names where that has been drawn again. What it was opened from may be drawn again by the
very press that opens it, and has not got the keyboard back then: `keyboardBack` sees to
that before it is asked who has it. A button in a row of a tree that Tab passes, as the
star is, shows only while the pointer or the keyboard is on the row, and cannot have it
back: what is opened from one is lent it from the row. Where it was a block on the diagram that is not there
by that name any more, as one that has just been put in a group, the diagram itself has it,
and the arrow keys move the group.

Safari gives a button no keyboard when it is pressed with the mouse, and then nothing on
the page has it to lend. What was pressed (`pressedLast`, which `watchHands` keeps) is lent
it from all the same, and has it once the window has gone, if a key was used in it:
whoever goes on with keys goes on from there. Whoever only used the mouse gets no line
round a button. A menu that goes as one of its items is pressed leaves what opened the
menu to the window that opens then. In a menu the arrow keys, Home and End go between its
items, and Tab shuts it and goes on from what opened it, as from a menu of the browser's.

`openModal({ form: true })` is a window that is filled in and left by that button,
as the setup of a run is. It opens in its first box, with what stands there
selected, and Enter by itself, in a box of one line, presses the button too.

The box is left first, so that its `change` is read and whatever is drawn again on
it is drawn. Where it then holds another number than the one typed, one out of
bounds having been cut to what can be run, the keyboard stays there and nothing
is run: that is to be seen first. The optimiser's window is not one of these. It
has rows of numbers, and Enter there is how one goes from one to the next.

**A window is drawn again where it stood.** What is ticked in one decides what else
there is to show, so nearly every tick and every value builds its contents anew
(`refresh`). They stay scrolled where they were, and so does each list in them
that has a scroll bar of its own (`scrolledIn`): the values of forty nuclides are
typed far down in one, and every value draws it again. A list is found again by
its class and by which it is of those with that class. It is read from its first
row when a search box in the window holds something else than when it was last
drawn, or when it says that it shows something else, in `data-shows`: the isotopes
of another element, other kinds of block. It is drawn again through the handle
`openModal` gives, never looked up in the page: the first `.modal-body` there may
be a block's settings, open beside.
`resources/tests/site/test-chrome-kompartment-windows.py` goes through this
section with real presses.

**Every control has a name.** A `label` that stands beside a field is no name of
it to the browser, which wants the two tied: `tieLabels` in `src/ui/parts.js` ties
each label to the field that comes after it, wherever a form has been drawn, and
what has no label has an `aria-label`. A screen reader says it, and a press on the
word goes to its field. The keyboard's place is found again by the same names when
a window is drawn anew (`focusKey`, `refocus`), so two controls of one window must
not share one: a box of the grid per index is called by its row and its column,
`I-129: value`, and rows that are alike have their number as well, `Dose (row 2)`
(`rowNames`). Where two do share one, the keyboard goes back to the one of them it
was in. Neither a sign nor a title is a name. `×` is read as "times", and a
title comes after the name, as an explanation of it; `test/lint.js` refuses a button
made with a sign for all its words and no `aria-label`. A window is named by its
title, and the line under the title describes it.
`resources/tests/site/test-chrome-kompartment-names.py` asks the browser what a
screen reader would be told, over the tabs, the settings of every kind of block and
the windows, and lists what has no name or shares one.

**One of a long list.** Past `MOST_LISTED` (300) a drop-down is neither quick to
open nor possible to find anything in, and `oneOf` gives a button instead that opens
the list of `src/ui/pick.js`. Every word typed there has to be in a row's name, kind
or unit, wherever and in whatever order. A row is taken by a press, so the one that
is chosen already can be taken as well; and the arrow keys are the list's own,
since the browser's take the neighbour in a set of radio buttons, and one taken
shuts the window.

**What has to be seen over such a window is put inside it.** It lies in the
browser's top layer: a menu or a notice elsewhere in the page is behind it, and
cannot be pressed. `frontWindow` in `src/ui/parts.js` is the window in front, and
where `openMenu` and the notices go.

## Notices

What the page has to say of what was just done lies over the foot of the window, outside
the layout, so that nothing moves under the hand that did it (`flash` in
`src/ui/app.js`). It goes by itself: news after 4.2 seconds, a warning after 7.5, and
what has a button after 15 (`lifeOf` in `src/ui/notices.js`), though not from under
the pointer or the keyboard. A press on it puts it away.

**One press can bring two of them.** ⌘S reads the box that is being typed in, which may
refuse what is in it, and then saves; a model that is opened ends the run of the one
before it, and has a word to say of its own. Were each to take the place of the last,
the first of the two would be there for some hundredths of a second. So each is a line of
its own, one above the other, and `stillUnread` says which of those on show stay when
the next comes. What was there when somebody last pressed a key or anything on the page has
been seen (`lastAct` in `src/ui/keyboard.js`) and goes; what has come since stays. One with a
button stays its time whatever is done, being said most often because somebody was busy.
What says that something is under way, and ends in "…", gives place to what comes of it, and so
does one whose words the next begins with. There are three at the most, and they go
together when the last has had its time.

A line that stays is not put into the document again, which would have it come in anew and
let go of the keyboard. Where the keyboard was on a line that goes, by Tab, it goes back to
where it came from (`keyboardOutOf`).

`test/insight.js` holds which stay, and
`resources/tests/site/test-chrome-kompartment-waits.py` the lines themselves
(`said_at_once`).

## What the page asks

`src/ui/ask.js` stands in for the browser's `prompt` and `confirm`, which
`test/lint.js` refuses in `src/`. Those stop the page while they are up, and a run
with it; they are headed by the page's address; they hold one line, so that a
review was a name and, after a semicolon, a comment; and they are gone before the
answer has been looked at, so a name that was taken was told of when what had been
typed was lost.

`askFor` takes the boxes and a function that does what was asked for with what was
typed. What that function throws is said in the window, which stays: so an edit
that refuses a name in `src/domain/edit.js` needs no check beside it here, and
nothing is made before it has agreed (`_moveIntoNewSystem`, `_groupSelection`).
`hint` is a word about an answer that will do, such as that it saves over a view
of that name. `askName` is the one box, and `askYes` a promise of true or false,
where false is every way of closing the window but its button.

A question may be asked from another window, as a review is from a block's
settings. Its answer is an edit, an edit draws the window in front again
(`refreshModal`), and that is the question: so it is asked for once more when the
question has gone. Code that asks reads the state again after the answer, since a
run may have landed or been started meanwhile (`sampleApp`).

`test/asking.js` holds the rules, and
`resources/tests/site/test-chrome-kompartment-asking.py` the windows themselves.

## The box an equation is typed in

Every equation in a block's settings window -- the block's own, an extra
equation column of a per-index grid, and each row of that grid but a
parameter's -- is typed in `equationBox` (src/ui/equationbox.js). It returns
`{ box, field }`: the box goes into the form, the field is a `<textarea>` and
takes the listeners. At rest it is one line, laid out as the `<input>` it
stands in for -- the same font, padding, border and height, 27.25 px in a
row and 22.5 px in a grid (`.eq-field` in css/app.css, after the
`.insp-row textarea` rule it has to override). While it has the keyboard it
is open: `position: absolute` in its box (`.eq-box.is-open`), which holds
the height it had, so it is drawn over the form and nothing in the form
moves. `fit` sizes it, on opening and on every `input`: as wide as the text
on one line, between its own width and the inside edge of the nearest
ancestor that clips (`roomRight`: the window's body, or the grid's scrolling
list), then as many lines as the text wraps to at that width -- counted in
lines, since `scrollHeight` is a whole number of pixels and a line is not,
so that a box of one line is exactly as tall open as at rest. Past
`max-height` it scrolls. An empty box is sized by its placeholder, which in
a grid is the value the row inherits. `is-grown`, and the shadow with it,
only when it came out bigger than its box. It opens on `focus`, except that a
press opens it on the release (`pointerup`, then a task later, after the
click), so the caret goes where the click was in the line that was seen and a
drag selects in it; `scrollIntoView` then brings all of it into sight, with
`scroll-margin` for the focus ring.

Built on what was measured (Chrome 155):

- a textarea's `scrollWidth` counts its left padding and not its right one:
  218 px for 211.9 px of text with 6 px on either side. The text is measured
  on a hidden `<span>` in the field's font instead (`textWidth`).
- Open, the text wraps with `line-break: anywhere`, wherever a line is full.
  Wrapped between words, the first line of the 89-character
  `x0*exp(-zeta*omega*time())*(cos(omega_d*time()) + ...` ended after 27
  characters where the box at rest showed 46, so the characters under the
  pointer moved between the two clicks of a double-click and the second
  selected something else. Filled to the edge, the line seen at rest keeps
  every character where it was.
- On a Mac, Home and End in a text field are `scrollToBeginningOfDocument:`
  and `scrollToEndOfDocument:`: the caret stays where it is. The box takes
  them in a capture-phase `keydown`, which runs before the completion list's
  own -- in its other fields the list moves to its first and last row on
  them -- closes the list, and goes to the ends of the equation, with Shift
  from the selection's anchor. A CDP key event carries no Mac command unless
  given one (`commands: ['scrollToBeginningOfDocument']`), and without one
  Blink's own table moves the caret, as on Windows and Linux, so a test that
  does not send them would pass on a box of one line with no fix at all.
- Enter raises `change` when the text is new, unless the completion list is
  open, where Enter takes the highlighted row. The browser raises its own
  `change` when the box is left, which after an Enter would commit the same
  text twice; the box's own `change` listener, registered before any
  caller's, stops a `change` that carries nothing new.
- A line break is no part of an equation. One in a value given to the box is
  taken out, as an `<input>` takes it out; in pasted text it becomes a space,
  and one at the end is dropped, as Blink does for an `<input>`.
- ↓ against a closed list asks for it (src/ui/complete.js). In an open box of
  more than one line the box takes it first and lets the caret go down a
  line, except at the end of the equation.
- The window rebuilds its body on every edit and gives the field that had
  the keyboard its caret back (`focusKey` in src/ui/modal.js), which reads
  the caret only of the control types it names: `textarea` is one of them.

The sticky head of a per-index grid is at z-index 3, over an open box (2)
scrolled up under it.

### In colour

A box given `colour` draws its text from a copy under the field (`.eq-hl`),
each part a span, with the field's own glyphs made invisible
(`-webkit-text-fill-color: transparent`, which leaves `color` free to say
what the field is) and the caret, the selection and the placeholder still
the field's: the JSON tab's arrangement. Everything that places a character
is declared for the two in one rule -- at rest, in a grid and open -- and
`fit` gives the copy the field's size. The copy never scrolls of itself: it
clips, `follow` gives it the field's scroll position, and when the field is
past its cap the room its scrollbar takes is added to the copy's padding on
the right, so the two wrap at the same width. A copy that could scroll was
given a scrollbar in the instant it opened, while it was still as narrow as
at rest, kept it, and wrapped a word earlier than the field. Each coloured
part is a text run of its own, and a run's width is rounded to the layout
unit, so the copy can drift from the field by a few hundredths of a pixel a
part: drawn alone, the field and the copy differ by no more than 0.2 px over
a 300 px line, and no shift of a pixel matches better.

What each part is comes from `equationColourer` (src/domain/edit.js), built
once per window from the model -- `blockIndex` for the kinds -- and asked on
every keystroke. It reads names with `nameReader`, the half of the check that
decides what a name refers to and whether it may be read where it is
written, which `equationChecker` calls as well: a name the box marks red is
the name the message under it gives, and `test/run.js` holds the two to that
over every block written into every block's equation in every bundled
example. The tokens come from `tokenize(src, true)`, which goes on past a
character the language has no use for, as a `bad` token, where the parser
throws. A block the run leaves out is coloured with nothing marked (`quiet`),
and the value a per-index row inherits is drawn muted (`muted`).

The field's computed `font` is empty once it has `font-variant-ligatures:
none`, which no shorthand can say, so anything copying its font copies the
longhands, as `textWidth` does.

Tested in `test/run.js` (the keys and the text, and the copy, on a stand-in
for the page; the colourer part by part and against the check) and by
resources/tests/site/test-chrome-kompartment-equations.py, which drives the
layout, the mouse, the keys and the colours in Chrome.

## Equations set as mathematics

The Information view and the line under an equation's box show an equation as a
report prints it. Four modules, the first three with no page in them:

* **src/domain/formula.js** turns a syntax tree into a *layout*, a tree of plain
  objects (`{k: 'frac', over, under}`; the kinds are listed at its top). It knows
  the language's precedence and nothing of a model or of a way to write. Each
  layout is made with how tightly it holds together, and `wrapped` puts it in
  brackets where what it goes into holds tighter, so a bracket is there because
  it is needed and never because it was typed. A run of `*` and `/` goes under
  bars from the left, as the language reads it; the minus of a first factor
  stands before the product; `if` in the last branch of `if` is one more row; a
  function with a sign of its own (`sqrt`, `abs`, `exp`, `power`, `sum`) is drawn
  with it. Inside an exponent everything is on one line (`slash`).
* **src/domain/mathmodel.js** says what a model's names are. `mathOf(project,
  index)` works out once the letters of the lists -- *i* for the nuclides, the
  next free one for each other family, a sub-set sharing the letter of the list
  it is taken from -- and which names have to stay as they are, because two
  blocks would be drawn alike. `indicesOf` and `carried` are the engine's
  `pinIndices` and `makeLocator` again: a bracket pins an index by the list that
  holds it, not by its place, and what is not pinned is read at the equation's
  own index, at the group it belongs to, or, for a value held per compartment or
  transfer, at the block whose equation it is. `rateOfChange` is the derivative
  as `builder.js` puts it together, a term for each flux, the dy/dt term, decay
  and ingrowth, with the pairs of the compartment's own list
  (`effectiveChains(project, list)`).
* **src/domain/mathtext.js** writes a layout as MathML (a small tree, since the
  page needs elements with links on them and a file needs text), as LaTeX (with
  amsmath) and as OMML, which is Word's.
* **src/ui/mathview.js** puts it on the page.

`test/formula.js` does not compare pictures. It reads a layout back as text,
using only the brackets that are *seen* -- a fraction bar brackets, a sign does
not -- compiles that text, and holds its value to the equation's own, over some
thousands of random equations and every equation of the bundled examples; the
rate of change is read back the same way and set against `sys.dydt` at random
states, with every name and index read by what is drawn. Two blocks drawn alike,
a letter for the wrong list or a bracket too few gives another number.

What the browsers do not do, and what is done about it:

- **No browser breaks a line inside a `<math>`.** A long equation is several,
  one for each piece `piecesOf` allows (the terms of a sum with their signs, the
  factors of a long product), with a `<wbr>` between: no space, since a sign has
  its own room round it. What is still too wide by itself is tried at 12.5 and
  11 px and then slides in its row (`fitEquations`, which looks again whenever
  the panel's width changes).
- `mathvariant` other than `normal`, and `columnalign`, are in the standard's old
  parts and not in Chrome: a name of more than one letter is slanted by the class
  `math-word`, in a text face, as a mathematics face has no italics for a word,
  and the rows of a brace are aligned by the stylesheet. The attributes are
  written all the same, for Word and for older readers of MathML.
- A `<math>` is not `display: block` here, so a fraction would be set small:
  `displaystyle="true"` on it, and on the table of a brace, which turns it off.
- Safari counts a scroll bar that comes or goes into the height a layout late,
  where bars take room. `fit` changes the row's foot by a pixel by the class
  `is-sliding` and reads the height, which makes the layout that is owed.

**Under the box** (`readBack`): the same layout from what the box holds, drawn
again on every `input`. `isShaped` says whether being set shows anything the
typed line does not, and the line is there only then; while the text cannot be
parsed the last good one stays, with `is-old`. It has the width of its column and
does not make it (`width: 0; min-width: 100%`): a wide fraction once pushed its
column over its neighbour. The box opens over the form, and would cover it: a
ResizeObserver on the field gives the line a `top` of what the box has grown and
the class `is-lifted`, so it lies under the box and over the form, and its room
in the form stays as it was.

The choice between *as mathematics* and *as typed* is one for the browser
(`kompartment.mathematics` in ./browserstore.js), and a browser without MathML
(`canSet`) is shown equations as they are typed.

## A report of a model

*Save → Report* goes through four steps, and only the third has a page in it.

* **src/domain/report.js**, `reportOf`, makes a list of nodes -- headings,
  paragraphs, equations, tables, figures, lists -- numbered once, so that the
  three files number alike. A reference is a run `{to, k, n}`; what can only be
  said once everything has its number is a function until the end. It is given a
  copy of the model, since reading the index lists makes them whole. What it says of a
  sample it has from the sample (`results.sample`: how many, the seed, and `drawn`, what
  varied and what went together), since the model may say another thing by now.
  `seriesRead` says which series the results will read, so the page can fetch
  those columns first and `reportOf` need not wait for anything.
  **src/domain/reportcontents.js** is the parts it can have, alone, because the
  Save window lists them whenever it opens and the rest is fetched only when a
  report is made.
* **src/io/reporthtml.js**, **src/io/reportdocx.js** and **src/io/reporttex.js**
  each set that list. **src/io/reportparts.js** has what they share: a run as
  plain text, and the widths of a table's columns.
* **src/ui/reportfile.js** draws the pictures and calls the writer. It draws in
  a box of its own off the screen, `.paper.is-paper`: `is-paper` is the light
  set of colours whatever the theme, and the white ground stands on the box
  inside, as the brand's rule for `is-paper` outranks a plain class. One diagram
  editor is walked through the sub-systems (`picture()` in ./graph.js gives the
  SVG and its size); the chart is drawn again, not photographed: `copyTo` in
  ./chartstack.js puts the same lines, axes, prefixes and zoom in another box,
  and `savePicture` takes a `give`, which is handed the picture in place of the
  file dialog. A web page holds the diagrams as SVG, Word and LaTeX as PNG.
* `saveReport` in ./app.js puts the results beside it, and says why it cannot
  (`whyNoResults`): the model has changed since the run, or the run was at other
  values than the model's, is one realisation of a sample, or is held no more; a
  report says none of that of the numbers in it. A new tab is
  opened before anything is waited for, or the browser takes it for a pop-up.

A page opened from a blob keeps the tool's content policy, so the web page has a
`<style>` of its own, pictures as `data:` addresses and no script.

`test/report.js` holds every bundled model's references to what is there, the
numbers to the run's, and the three files to being well formed;
`test-chrome-kompartment-report.py` saves them from the page. The Word file was
held to the ISO schemas, and the LaTeX compiled with all three programs, by hand
when it was made: neither is in the tests.

## An edit on the JSON tab that is not applied

The tab's text is the model written out, and is written again when the model has
changed. What somebody has typed there and not applied is in no other place, so it is
never written over. What the box is to show (`typedOver` in `src/ui/app.js`) comes of
three texts: the one the tab wrote last (`modelEditor.text`), the one that is typed, and
the model as it is now. The second and the third are each taken as the first with one
stretch replaced, which is what `diff` in `src/ui/undo.js` finds for the history, and
`merge` puts both in where the two stretches do not touch. Where they do, the text stays
as it is typed and is `moved`: applying it takes the other change back. The line under
the toolbar says so, and `takeIn` makes no run and no save that is asked for in the text
until *Apply* or *Drop the edit* has been pressed.

One stretch is a coarse measure: two edits far apart make one of all there is between
them. It errs to the side of saying so, never to that of a change lost without a word,
and costs two walks along the text whatever the size of the model.

**It goes where its model goes.** The draft and the list of what is put aside keep that
one stretch (`typedNow`), a few characters for most edits of what may be megabytes, and
nothing past `MOST_TYPED`. It is put into the model's text again when the model is back
(`typedText`), where that text has the length it had, and waits in `modelEditor.carried`
for the tab to be looked at.

**A text is built before it is the model** (`refuseUnbuilt`), and one that does not build
is refused in the words of the build. That holds where the open model builds. A file with
gaps in it opens with what is wrong listed, and a block switched off may be one that
another needs: such a model does not build either, and this tab is one of the places to
put it right in, a part at a time. The error then says so of itself (`asBefore`) and
stands in nobody's way. Whether the open model builds is worked out once for each state of
it (`modelBuilds`).

**What the text is keyed on** is `modelEdits`, which counts every change to the model,
and not `state.rev`, which passes those that move no number: a block dragged, the app
designed. A save counts as one (`adoptStamps`). It writes its dates into the model, the
text has them as well, and an edit applied to a text without them would take them out
again.

`test/keyboard.js` holds `merge` against four hundred pairs of edits,
`test/drafts.js` what a draft keeps, and the steps of
`resources/tests/site/test-chrome-kompartment-keyboard.py` whose names begin with
`text_` all of it in the browser.

## The JSON tab's blocks by sub-system

A file keeps a model's blocks in lists, a kind each, and a block says where it
is with its own `name` and `system`. **Blocks by sub-system** on the JSON tab
shows each list filed instead -- the sub-systems' paths, and under each the
blocks in it by name -- and that is an arrangement of the tab's text and of
nothing else: the model in memory, a saved file, a draft, an undo step and
every engine keep the lists. `src/domain/nested.js` makes it (`nestBlocks`)
and reads it back (`unnestBlocks`).

**Why the file is not written this way.** Not for speed: the same model read,
written and indexed by qualified name in lists, filed by kind and sub-system,
and filed by sub-system alone takes the same time -- 13 to 14 ms to parse at
1,700 blocks and 4.5 MB, 151 ms at ten times that, in all three. For three
other reasons. A list can hold two blocks of one name, and the model's
validation then refuses it by name; an object cannot, and `JSON.parse` keeps the
second of two equal keys without a word, so a block copied and not renamed
would be a block lost. The order of a list is part of the model -- the
transfer grid and the order things are worked out in follow it -- and the
order of an object's keys is no part of JSON, so a tool that sorts keys
would rearrange the model. And the lists are what the page, the Python
package, the Julia package and the C++ engine all read.

**Filing.** `nestBlocks` replaces each of `COLLECTIONS` that is a list by
`{system: {name: block}}`, the block without its `name` and `system`, and
leaves every other key of the model as it is and where it is. The paths are
in the order the block tree walks them (`comparePaths`: a sub-system before
what is inside it, names ignoring case), the model's own level first as `""`;
the blocks of one path are in the order of the list. A list is left a list
where filing it would lose something: an entry that is no object or has no
name, two blocks of one name in one sub-system, a `system` that is no text,
and a name or path of digits alone, which an object lists before its other
keys whenever it was set. Keys are set with `Object.defineProperty`, so a
block called `__proto__` in a file not yet refused is a key like any other.

**Reading it back.** `unnestBlocks(arranged, base)` turns every filed kind
into a list and leaves a kind that is a list alone, so a text in either
arrangement, or in both, reads the same way -- which is why a model put in
through the tab in lists is applied whichever way a browser was left. `base`
is the model as it stands, and two things come from it:

- A block the text left alone -- its body the same, key for key -- is put
  back as a copy of the model's own block, so `name` and `system` are where
  they stood among its keys. A block moved into a sub-system on the diagram
  has its `system` after everything else, and would otherwise be rewritten
  by an edit to another block.
- Every block's place in the list (`place`). The text shows the order of the
  blocks of one sub-system, and not how the blocks of different sub-systems
  lie between each other in the list, so each sub-system has the places in
  the list that the model gives it. Where the text has the model's blocks in
  the model's order, each keeps its own place, and a block that is not the
  model's -- a new one, a renamed one -- takes the place of one of its
  sub-system that the text no longer has, where one lies between its
  neighbours, and otherwise comes straight after the block written before
  it. Where the text has them in another order, the sub-system's places are
  filled in the order written. A sub-system the list had nothing of goes
  last. So an edit that adds and removes nothing leaves the list as it was,
  a rename leaves the block where it was, adding or deleting one moves no
  other, and two blocks written the other way round change places.

Without `base` the lists are in the order written, which is what the check
as you type uses: it only has to say whether the text is a model.

Where what is filed is not blocks -- a number under a path, a list under a
name, a block that has a `name` or a `system` of its own -- `unnestBlocks`
throws an `ArrangementError` in the words of somebody editing the text, and
the check shows it as it shows what `Project` refuses.

**A key written twice.** Nothing that has been through `JSON.parse` can show
it, so `duplicateBlockKeys` reads the text: a scan of its strings and
brackets, which the text being JSON already makes enough, that keeps the keys
seen at three levels -- the model's own, the paths under a kind, the names
under a path -- and gives the offset of the first repeat. It is run only on
a text that has a kind filed (`isArranged`). The editor takes it as `scan`
(`wireJsonEditor`, `checkText`): a third kind of fault, `place`, which has a
line and a column and **Show me** as a fault of syntax has, without being
one. Apply runs the same scan itself, since Apply is offered the moment the
text differs and can be pressed before the check has run.

**Changing the arrangement** (`setJsonFiled` in `src/ui/app.js`) writes the
text again from the model. An edit not applied yet is read as Apply would
read it and written out the other way, still to apply; where it cannot be
read the arrangement stays as it is, with a notice, since the alternative
is to lose the edit. The choice is `kompartment.jsonFiled` in this browser's
storage, off unless it says on.

## The numbers in one table

`src/domain/inputs.js` says which numbers of a model have a row, and writes to
them; `src/ui/inputstable.js` draws the rows and carries the keys and the
clipboard. Nothing in the first knows of the page, so what a paste does to a
model is tested without one (`test/inputs.js`).

**A list of items, and rows as they are asked for.** An item is one setting of
one block. A parameter over two lists of forty is sixteen hundred rows and a
model may have hundreds of such, so `inputList` counts by arithmetic and hands
the rows out of a generator, which the panel stops when its page of 300 is full.
The table is drawn after every edit, and what that costs is a page, not a model.

**A row that is still there keeps its elements**, by an id made of the setting
and the index. That is what leaves the keyboard, the caret and the scroll where
they were while the table is drawn over and over under somebody typing in it.
Only what says something else is written: a class name or `hidden` set again to
what it was is a mutation all the same, and three hundred of those were the
price of one number before each was compared first. The box being typed in is
never drawn over (`typing`).

**`setInput` refuses with a sentence** (`EditError`) and `fillInputs` and
`placeInputs` gather the refusals and go on, so a paste is never half a
decision: what could be written is, in one step to undo, and the line above the
table names the rest. That line belongs to the model it was said of. An undo
replaces the model's object, and the line goes with it.

**The way back is by name.** Copied, the table is headed by `INPUT_HEAD`, and a
paste whose first line has `Block` and one of the columns in it is that table
coming back (`isWholeTable`): `placeInputs` looks each line up by block, input
and index, whatever order they are in. Any other paste goes by where the caret
is and the rows as they are shown. The cells are read by `readCells`, which
undoes the quotation marks a spreadsheet puts round a cell with a line break in
it. A unit is one for its block and stands in the first of its rows, but a
column filled down has it in all of them: the cells that stand where the block
has them are written first (`writeAll`), and the others then say what is there,
in whatever order the rows have come.

The unit of a far-field setting and of a waste package's is worked out in one
place each (`farfSetting`, `wasteUnit`), which the report asks as well.

## A review and its lock

`src/domain/qa.js`. An approval is a **stamp**: the block as it stood, as JSON with
the keys of every object in order, without what no review is about
(`NOT_REVIEWED`). Whether it still holds is never written down, only worked out:
the stamp is the block's, and everything the block reads is approved too.

**A stamp holds what lies inside.** `JSON.stringify(value, keys)` writes only
those keys *at every depth*, so a stamp made with the block's own keys as that
list says `"pdf":{}` whatever the distribution, and leaves out the index an entry
is for: an approval with such a stamp outlives a change of either. `canonical` (`fingerprint.js`) sorts
the keys and leaves none out. Files hold stamps of the other kind, and
`renewStamps` gives each that still matches in its own form the one it would be
given, when the file is opened. The Python and Julia packages make the same stamp to the
letter and renew the same ones (`review_stamp`); `test_app_parity.py` compares
them on blocks made up at random, and the editing fixtures compare Julia's.

**A lock is held in two ways**, since there are two sorts of edit.

- *An edit of values* can leave one block out. Every edit comes through
  `modelChanged`, which holds the model against the copies of the locked blocks
  (`state.locked`, from `lockedCopies`) and puts back what a review is about
  (`restoreLocked`). The rest of the edit stands.
- *An edit written into several blocks* cannot. A new name goes into every
  equation that reads the block; a deleted compartment takes its transfers along.
  With only the locked block put back there would be two blocks where there was
  one, a compartment without its transfers, or an equation reading a name that is
  gone. So each function of `edit.js` that makes such an edit tries it on a copy
  first (`refuseLocked`), looks whether a locked block came out changed, and
  refuses before anything is. Nothing has to know what each of those edits
  reaches, and nothing is copied in a model with no locks.

**What follows from an edit reaches further than the edit.** A flux has its unit and its
lists from its donor, and the first compartment of a transport its lists from what the
last one gives to, so an arrow drawn, a list edited or a unit changed elsewhere can come to
a locked block that nobody touched. The copy is therefore settled (`syncDerivedUnits`)
before it is looked at. An edit of values is not tried on a copy, so `modelChanged` settles
the model and asks then (`heldBack`): where a locked block has come out changed, the model
goes back whole to its last step, with the same words. A block that the last step's model,
settled again, would have changed as well is no doing of this edit and is not counted.

**`state.locked` is of the model on the page**, so it is taken anew wherever that
becomes another: opened, edited, stepped back in, applied from the JSON tab. Held
against the copies of the model before, the first edit after an undo would put
back the value that was just taken back. `test/locks.js` asks this of every
place in `app.js` that assigns `state.raw`.

**A text applied in the JSON tab** may be another model altogether, so a block that it
does not have, or has without its lock, is what the text makes it. One that is locked in
the model and in the text keeps its values, as in any edit, and where what follows from
the rest of the text would change it the text is refused (`heldByText`), which is found
on a copy.

## The bar over the diagram

`CanvasBar` (src/ui/canvasbar.js) is made by `GraphEditor`'s constructor and
put in the canvas's container, over the SVG, for the reason the empty-model
note is there: it stays put whatever the camera does. It holds no menus of its
own. `_canvasMenu` was cut into the pieces it was built from --
`_inflowItems`, `_otherBlockItems(at)`, `_transportOperationItems(at)`,
`_showItems`, `_pictureItems`, `_canvasItems`, `_pickShape(spot)`, and
`_viewToggle` for the switches -- and the menu buttons open those, under the
button, through `openMenu`. The canvas menu came out of the cut item for item
the same, measured by building both menus on five bundled models from the old
and the new file; its *Canvas* gained **Show toolbar**.

Where a block from it goes: `addFromBar(kind, ev)`. From a click, `viewSpot`
-- the middle of what can be seen (`_seen`: the canvas less the strip the bar
covers), moved to the nearest spot `clearSpot` finds that no drawn node
overlaps, on rings a few grid steps apart, and snapped. From a drag, the drop
point, the block centred on it and snapped as a drag is, Alt included. The
drag is the button's own pointer, captured, so the click that ends it lands on
the button and is swallowed there (`b.dragged`); a ghost the size of the block
at the camera's zoom follows the pointer. Escape, or letting go over the bar or
outside the canvas, adds nothing.

Arrange's four buttons -- Align, Order, Group, Flip -- open
`_arrangeItems(what)`, which is the right-click menus' own items for what is
selected: `_alignItem` (blocks, or shapes when shapes are what is selected --
the two selections never hold anything at once), `_orderItems` and
`_flipItems` (shapes; the shape menu's Order and Flip are built from the same
two), and for Group a new group of the selection, Ungroup for a group in it,
and `_groupItem`'s *Put in group*. `syncArrange` greys each by
`arrangeState()`: the blocks selected that this canvas draws -- counted from
`_drawn`, not by laying the nodes out again with `_nodeMap`, since it is asked
at every click -- the shapes selected and the groups among the blocks;
`_applySelection`, `_applyDecorSelection` and `sync` call it. The icons are
`arrangeIcon` (src/ui/icons.js), in the buttons and beside the menu items
(`icon` on a menu item). `orderShapes` takes `forward` and `backward` besides
`front` and `back`: a step past the next shape of the same canvas, the shapes
of every sub-system being one list, from the end they move towards so that
several moved a step keep their order.

`fit`, `centreOn` and `zoomBy` work in `_seen`, so a fitted diagram starts
under the bar. `render` calls `bar.sync` for the switches' state and the
disabled buttons (*Inflow* with nothing to flow into, *Sub-system* inside a
transport), and `_applyView` calls `bar.syncZoom`, which every camera change
goes through.

A menu button closes its menu on a second press. The menu closes itself on any
press outside it, the button's included, before the button's own handlers
run, so `openMenu` gained `onClose`, and the button keeps `menuFor` for a task
after the close: the press that closed its menu sees that it was its own.

Whether the bar is up is `localStorage['kompartment.canvasBar']`, not a view
setting: it is about the person, not the model, so it is not written into
model files and the Python package's view defaults do not grow a key.
`role="toolbar"` with one Tab stop, the arrow keys, Home and End moving
along it, and ↓ opening a menu button's menu.

The bar is as wide as its buttons, 1,043 px, and the canvas is narrower than
that in a window narrower than some 1,440 px with the left panel at its
default width. It then takes more rows, and what goes to the next row is a set of
buttons whole. `build` puts the buttons in five groups (`.canvas-bar-set`:
Add, Arrange, Show, Zoom, Canvas) inside one box (`.canvas-bar-sets`) and the
(i) and the × in a part of their own after it (`.canvas-bar-end`); the order
in the document, which is the order the arrow keys go in, is what it was. The
box of the sets is a wrapping flex row whose items are the sets, so a row
breaks between two of them, and a set breaks within itself only on a canvas
narrower than the set.

The line between two sets is the later set's own (`::before`), drawn six
pixels before it in the eleven of the gap. A line before the first set of a
row would stand at the row's start with nothing to its left; it is there, and
outside the box, which cuts it off (`overflow-x: clip`). The box reaches three
pixels past its content either side (a padding taken back by a negative
margin), which is as far as a button's focus ring goes and not as far as the
line. A separator that is an element of its own, as the bar had, is left at
the end of one row or the start of the next wherever a row breaks at it.

The bar itself wraps too, upwards (`flex-wrap: wrap-reverse`), with two items:
the sets, which grow, and the end part, which does not and is pushed to the
row's end. The sets are given `--canvas-bar-least` at the least, the widest
set and the box's own three pixels a side, so while that fits beside the end
part the two share the bar's row -- the (i) and the × at the end of the first
row of buttons (`align-self: flex-end`, the cross axis being turned round with
the wrap) -- and where it does not, the item that is second in the document
goes to the row above: the two on a row of their own over the sets. Without
the turn they would go under, to the end of the last row; and pinned to the
corner as a column of their own they would take their width off every row,
which on a narrow canvas makes the bar a good deal taller.

`fit`, `centreOn` and `zoomBy` read the bar's height as it is (`_seen`), so a
fitted diagram starts under a bar of two rows as under one.

Tested in `test/run.js` (the canvas menu, `clearSpot`, the (i) topic), in
`test/keys.js` (the sets and their rules in the stylesheet) and by
resources/tests/site/test-chrome-kompartment-canvasbar.py, which reads the
rows off the page at four window widths.

## A small window, and a finger

**When a window is small is said once**, in src/ui/compact.js: no wider than 640
px, which is where an app goes over to one column too, or no higher than 500 and
no wider than 1,000, a phone on its side with its browser's bars. `watchCompact`
puts `is-compact` on the root element, which every rule of the layout in
`css/app.css` is keyed on, and `isCompact()` is asked by the little of the script
that differs. Nothing is drawn differently for a phone as such: a desk's window
made that small has the same layout, which is also how it is tested.

- *The panel is a drawer.* `state.drawer` says whether it is open, apart from
  `state.panes.left.shown`, the desk's own choice, which a phone turned round
  does not change. Where it covers the work (`drawerCovers`, upright)
  `selectTab` puts it away (`uncover`). It lies absolutely in `main`'s grid, and
  an absolutely placed child of a grid is placed from its `grid-column`, so the
  rules set that as well.
- *A bar is one row that slides.* `slide(node)` watches a bar and says at which
  of its ends there is more of it, as two classes the stylesheet fades: a phone
  draws no scroll bar until something is moving. It holds on to its element, so
  it is for bars that are made once, not for rows drawn again. `slideTo` brings a
  button into sight, sideways only -- `scrollIntoView` moves whatever is above it
  as well.
- *A line that repeats another goes.* A chart whose lines are named at their ends
  has a legend that says nothing more (`legendRepeats`), and a low chart puts the
  title of its value axis beside its numbers (`_titleBeside` in
  src/ui/chart.js).
- *A run has the foot to itself.* While one goes, when it began and whose the tool is
  are left out (`.run-began`), and the bar gives way before the numbers do: a foot
  that needs more than the window's width would make the whole page wider than the
  screen.

**A window too low for a chart and its legend scrolls the tab**, on a desk as well. The
chart has a least height, and kept it where there was no room for it would lie over its
own legend. So the Chart tab is what scrolls, and what stands in the chart's place says
nothing of a height of its own (`contain: size`): however many panels or histograms there
are, they scroll in their own list and do not make the tab higher.

**The width that can be seen is measured** (`tellSeen`), and given to the
stylesheet as `--seen` on the panel of the Table and of the Matrix. A bar over a
table that is wider than its panel keeps its place with `position: sticky` and
that width; `100cqw` would be nearly right, but counts in a scroll bar that takes
room.

**A finger held still is a right-click, for the whole page at once**
(`longPresses`, src/ui/touch.js). Android's browser sends `contextmenu` for one
and Safari on an iPhone sends nothing, so half a second without moving more than
10 px is made into one, wherever it is. The press is called off first with a
`pointercancel`, so that what the finger had begun is dropped and not finished
when it is lifted under the menu, and the click some browsers send afterwards is
swallowed. Where a browser sends its own as well, the second of the two within
1.2 seconds is dropped. Whatever answers to a right-click therefore answers to a
finger without knowing, and a new menu needs nothing done for it.

What is dragged and has no menu says `data-no-menu`: the canvas a scene is drawn
on, the title bar and the corner of a window, the lines between the panels, the
map. A finger that rests on one is about to drag it, and calling its press off
would lose the drag. Fields and links are left to the browser as well.

**On the diagram** (src/ui/graph.js) the one press handler is told whether it is
a finger's (`_byFinger`). A finger moves the view from anywhere and never carries
a block that was not picked already, since on a small screen there is a block
under it wherever it is put down; a tap picks. What it is on is worked out from
the handles, lines and blocks within 22 px rather than from the event's target
(`_underFinger`), the port of a block before the grip beside it, because a line
is drawn far more often than a block is sized. A second finger drops what the
first had begun and puts it back (`_secondFinger`), but for a view already on its
way, which goes on from where it is. *Select several* is
Shift for a screen without a keyboard: `_adds(ev)` is asked where a press looked
at the modifiers.

`pinchOf(from, to)` turns two fingers then and now into a factor and a move about
the place between them, for the diagram, the scene editor and, through `pinches`,
for the Matrix, whose panel goes on scrolling under one finger. The chart has a
way of its own (`_pinched`), since there the direction the two are drawn apart in
decides which axis zooms. Two fingers put down close together count as
`PINCH_LEAST` apart, so that the zoom begins at once and has no jump in it.

**Four things only a phone's own Safari shows.** No emulation has them, so each
is held by a test of the rule in `test/phone.js` and was looked at on a simulated
iPhone and iPad:

- *It enlarges the page to a field whose letters are under 16 px*, and leaves it
  so. `keepScale` (src/ui/compact.js) adds `maximum-scale=1` to the viewport of
  the page and of the one round it, on an iPhone and an iPad only. There two
  fingers can still enlarge it; an Android browser would forbid that, which is
  why it is not written into the page.
- *Its keyboard lies over the page.* For a field that was tapped Safari moves the
  page itself; for one a script put the keyboard in -- a window that opens with
  its first box ready -- it does not. `aboveKeyboard` waits for Safari's own
  move, and then scrolls the outermost page by what is still covered: the whole
  window the field is in where that fits, the field where it does not. Safari
  puts the page back when the field is left.
- *It marks the word under a finger held still*, at about the moment a menu opens
  there. From the menu opening until that finger is lifted the root element is
  `is-resting`, under which nothing can be marked.
- *It begins what is typed with a capital, and corrects it.* `el('input', …)` and
  `asTyped(field)` (src/ui/parts.js) switch both off, for one-line boxes and for
  the many-line boxes that hold names, equations or numbers. A box for prose is
  left alone; the test names which are which.

An (i) topic says what a finger does under a heading of its own, where there is a
screen to touch (`withFinger` in src/ui/panelinfo.js), and a sentence that says
*Right-click* takes the word from `menuPress()`, which says *Hold a finger on*
where the main pointer is a finger.

Tested in `test/phone.js` and by
resources/tests/site/test-chrome-kompartment-phone.py, which sends real touches at
the sizes a page has inside a phone's browser: 390 x 664 upright and 844 x 340 on
its side.

## A pipe's place, per canvas

A connection's bend is `layout['edge:<name>']`. A connection is drawn whole on
the one canvas that sees both its ends, as themselves or as the sub-system
nodes holding them, and on each deeper canvas as a line ending in a pipe
(`_elsewhere` in `_renderEdges`). The pipe used to be placed by the same
point, so dragging it inside a sub-system bent the line above, and the other
way round. Now a pipe is `edge:<name>@<canvas>` (`waypointKey`,
`parseEdgeKey` in src/domain/edit.js). `_renderEdges` notes which connections
are pipes on the canvas it draws (`_pipesHere`), and `_wayView` gives the drags
and Straighten the point that canvas owns. The keys follow a renamed block
(`retargetLayout`) and a renamed or moved sub-system (`retargetLayoutAll`'s
`canvasOf`); `pruneLayout` drops a pipe whose canvas has gone; and a moved end
drops every canvas's point (`clearWaypoints`). A file written before this has
only the one key, which is now the whole drawing's; its pipes start from their
default places.

## What a block says in the room it has

A block on the diagram is a box of any width in one of six outlines, with a
name and a line under it, and a tile on the Matrix is a square with a name or a
rate in it. `src/ui/nodelabels.js` decides what fits; `graph.js` and
`matrix.js` draw it.

- **A width is measured**, on a canvas, in the face the stylesheet gives the
  line (`FACES`), and not guessed from the number of characters: a guess is a
  fifth wrong either way. Where there is no canvas, as in Node, a character's
  mean width is what there is.
- **The room is the outline's at the line's own height** (`shapeRoom` in
  `shapes.js`): a diamond is half as wide where its second line stands as it is
  across the middle.
- **Only a line beside a corner's glyph gives way to it**, and from both sides,
  so that it stays centred. A name is set up to a twelfth narrower (`SQUEEZE`)
  before any letter goes, and one that is cut all the same is moved down, clear
  of the glyph, where that says more of it.
- **A number is never what is cut.** `Radionuclides (4)` loses letters of the
  list's name, never the count, and a value drops its unit before a digit.
- **A tile breaks its words where words end** (`wordPieces`: at an underscore, a
  dot, a capital after a small letter, an operator of a rate), and a word longer
  than the tile makes the text smaller (`sizeFor`) before it is broken.

`test/nodelabels.js` holds the rules, and
`resources/tests/site/test-chrome-kompartment-labels.py` holds every bundled
example to them in a browser: no line runs over its outline, and none is cut
that has room.

## A big sub-system on the Build tab

A sub-system of a model of ten thousand blocks can hold four hundred drawn
blocks, two hundred lines and a thousand influence arrows, laid out over a
plane a few hundred times the canvas's size. What the tab costs then is not
the drawing of any one thing but the number of things, and what the views
around the canvas work out about the whole model on every click. Seven parts,
each measured on such a sub-system.

### Only what is in view is in the document

`render` (src/ui/graph.js) still draws every block, line, arrow and group
area, and notes each in `_drawn` -- one record per layer (`node`, `edge`,
`frame`) holding its elements in the order drawn with the box each can reach
in the model's coordinates: `nodeBox` (the body, the selection's glow, the
connect handle, a sub-system's tab), `pathBox` (a line's control points, which
the curve never leaves, grown by its label and the mark at a loose end), and a
group's area. `_keep` adds to it; `_els(kind)` and `_nodeEl(name)` read it; and
`_replace` puts an element drawn again in its old one's place in the order.

`_cull`, run from `_applyView` (every step of a pan or a zoom), from `render`
and from `_applySelection`, takes out of the document what lies outside the
view grown by `CULL_FAR` (three fifths of its size on every side) and puts back
what comes within `CULL_NEAR` (a quarter), walking each layer backwards so that
an element going back is inserted before the next one in the document and the
order -- what is drawn over what -- is the drawing's. The two margins keep a pan
along an edge from taking things out and putting them back at every step. Never
taken out: the blocks selected (`_pins`, which `_applySelection` collects; a
drag moves them wherever they are), the node Tab lands on, the element with
the keyboard, and what a drag of a group carries (`drag.pins`). The view comes
from the camera and `_size`, which the ResizeObserver keeps, so that a pan does
not ask the browser for a layout to find out; until the canvas has a size,
nothing is taken out.

And never put in, wherever the view is: an influence arrow, while influences
are shown for the selection only, that no block selected chooses (`_shut`).
Every arrow is drawn and kept as before, `_renderEdges` keeps those out of the
document from the start (`_keep`'s `out`), and `_applySelection`, which marks
an arrow `is-chosen` as it always has, notes the same on its record
(`chosen`), which is what `_cull` goes by; `_replace` hands an arrow drawn
again the choice of the one it replaces, and `_showEverything` leaves them
out of a picture as the screen does. On a sub-system of three thousand lines
that is seven thousand arrows, two fifths of everything drawn: kept in the
document hidden, they cost every zoom (a scale change lays out what is hidden
too, below) and every restyle, and leaving them out made a zoom there 28%
cheaper and going into the sub-system a fifth. The canvas's
`shows-chosen-influences` rule still hides one that is unchosen, for the
moment between a drawing and the selection that marks it.

Out of the document rather than hidden, for the zoom. A change of scale on the
viewport `<g>` invalidates the layout of every element under it, displayed or
not. Over thirty steps of a zoom at 100%, on the sub-system above, the layout
was 158 ms with everything displayed, 163 ms with what is out of view set to
`display: none`, and 17 ms with it out of the document; hiding saved only the
paint (110 ms to 19).

Everything that marks the drawing walks the record and not the document:
selection, search, problem marks, a pending cut, the marks of a drop and of a
connection's targets. A picture is of the whole diagram: `savePicture` calls
`_showEverything`, which puts every element back in its place and the words
with them, measures and copies, and then takes out again exactly what was out.

### A drag draws only what it moves

A drag calls `_redrawEdges` on every move of the pointer. Drawing every line
and every influence arrow again there costs 57 ms a move on the sub-system
above; `_redrawEdges(touched)` hands `_redrawSome` the names of what moved (a
block's or a folded group's node, or a line whose own bend or loose end is
being dragged), and only the lines with an end drawn there are drawn again,
with the arrows at those or at the middle of a line drawn again: 4 ms a move.
Nothing else about a line changes during a drag -- which lines there are, the
bundle each is in, which of a block's loose ends each is -- and the last is
kept with each line (`slot`, handed back as `_slot`), since it is counted in
the order lines are drawn. For the arrows, `_influences` is the plan -- which
arrows the canvas has, as the names they join -- and `_influenceElement` draws
one from where its ends are now.

The list of what reads what (`ed.influences`, every equation of the model
tokenised) is kept across a drawing that changes no equation: one asked for by
the diagram's own move, resize or regrouping (`_changed` with `layoutOnly`,
which `setProject` reads as `_keepReads`), and going into a sub-system.

### A gesture restyles nothing

A gesture's cursor -- the closed hand of a pan, the crosshair of a connection
being drawn or a line end being moved -- is a rect over the whole canvas for
as long as the gesture lasts (`_shieldFor`, `.gshield.is-pan` and
`.is-connect`), put in at its start and taken out by `_endDrag`, `_endConnect`
and `_endReconnect`. It was a class on the canvas, and the cursor is inherited:
every element of the drawing was restyled at the press and again at the
release, 37,000 on a sub-system of seven hundred blocks and three thousand
lines, a tenth of a second each. A browser keeps its invalidations by class
name, too, so the transfer grid's `#panel-matrix.is-panning *` made the class
restyle everything under the diagram's canvas as well. Nothing a gesture does
asks what is under the pointer -- the canvas holds the pointer, and a target
is found by where the blocks are (`_nodeAt`) -- so the rect takes nothing from
it, and nothing under it is hovered while the drawing slides by. The classes
still put on the canvas (`is-connecting`, `is-far`, `is-searching`, `has-grid`,
`shows-chosen-influences`) set nothing a descendant inherits on the canvas
itself, and none is followed by `*` anywhere; a run.js test holds the
stylesheet to both.

The transfer grid does the same for its pan and for a tile carried along the
diagonal (`shieldOver` in src/ui/carry.js): an element fixed over the panel's
inside, put into the panel -- so that the wheel over it still reaches the
grid's zoom -- when the gesture starts and taken out when it ends. Its
`is-panning` and `is-arranging`, with `*` rules for every cell, restyled the
whole grid each way: 358,000 elements on a sub-system of seven hundred blocks
unfolded, close to half a second at the start and again at the end. A carry's
drop is found from where the rows are (`slotsAt`), so the element takes nothing
from it, and no text is picked up on the way (`selectstart` refused for the
length of the press), which was `user-select: none` on every cell.

The two splitters -- the left panel's edge and the divider between the tree
and the Information view -- likewise. Their cursor is an element over the
whole window for the drag (`dragShield` in app.js, `.drag-shield.is-cols` and
`.is-rows`), where it was a class on the body with a rule for every element of
the page. And the numbers they change at every move of the pointer are
registered as not inherited (`@property --left-w`, `--tree-share`,
`--info-share`, all `syntax: '*'`, so an unset one still takes its `var()`
fallback) and set on the elements whose own rules read them: the width on
`main`, whose columns it is, and on `#sidebar`, whose label column follows it;
the shares on the two sections. The width on `#app` restyled the whole page at
every move -- with an unfolded transfer grid open, 359,000 elements a move, six
seconds over a short drag; now a move restyles the panel's 560. A run.js test
holds the sheet's readers of the three to those four elements. A browser
without `@property` inherits them as it did: slower, and the same.

### How far out

`_minZoom` is 25%, or, on a sub-system too big to be seen whole at 25%, half
the zoom at which it fits (`_fitZoom` of `_extentNow`, the drawing's extent
kept per drawing), never below 1%; `fit` goes down to 1%. Below `WORDS_ZOOM`
(25%) the root carries `is-far`: the blocks' and the lines' words are not
displayed -- a name there is three pixels high, and laying the words out again
at every step was most of what a zoom cost -- and the blocks' outlines, the
lines and the groups' areas are held at the weight they have at 25%. They are
not scaled (`vector-effect: non-scaling-stroke`), and each rule that sets a
width or a dash on them has a twin under `.is-far` with a quarter of it, the
same selector one class heavier, in the same order -- so that out there the
rule that wins is the twin of the one that wins near to. Written out rather
than worked out from one custom property: a width read through `var()` is
worked out again for every shape at every restyle, which made restyling the
whole drawing of a big sub-system a quarter slower. A line's own width and dash
come in custom properties as near to (`--edge-own-width`; `--edge-own-dash` and
a quarter of it, `--edge-own-dash-far`, written beside it). A width worked out
is written as a length (`calc((var(--edge-own-width, 1.8) + 0.8) * 1px)`): a
`calc()` of plain numbers is given back by Chrome as `calc(2.6px)`, which a
picture would write into its file. A run.js test holds the two lists of rules
to each other. A line's width does not ease (its colour does): crossing 25% it
would flash at its whole width in pixels, and a picture reads the widths the
moment `_showEverything` takes `is-far` off.

An arrowhead is a marker six of its line's widths across (`ARROW`). A marker
sized by its line is held with it below 25%, the same size on the screen
however small the blocks get, so `_arrowsFar` sizes the lines' markers in the
diagram's units out there (`userSpaceOnUse`, `ARROW_FAR`: what they are at the
end of a line of the theme's width, 1.8, or of an influence arrow, 1.2), and
they get smaller with everything else. Done when `is-far` changes, in
`_applyView`, for a marker `_arrowFor` makes out there, and undone by
`_showEverything` for a picture. The preview of a connection being drawn
(`arrow-sel`) is drawn to scale at any zoom and keeps its own. A shape's words
stay: a note is wrapped by measuring them.

### The map

`CanvasMap` (src/ui/canvasmap.js), made by `GraphEditor`'s constructor beside
the bar, draws on a `<canvas>` from what the diagram has already worked out --
`_nodes()`, `_frames`, `_shapes`, and each line's path from `_geo` as a
`Path2D` -- rather than copying the SVG. It is shown while `_extentNow()` is not
inside the view (a fitted diagram never is) and the canvas can spare the
corner. `mapSize` gives it the drawing's aspect within about 220 by 160;
`mapFrame` fits the drawing and the view together, and is held still while the
view is dragged on the map so the map does not rescale under the pointer.
`render` and a full redraw of the lines mark it stale (`changed`), a camera
change only moves the view's mark (`moved`); both draw once a frame. Its
colours are read off a stand-in element put in the overlay for the purpose --
most blocks are out of the document, and what is out of it has no computed
style -- and `usable` refuses a colour the canvas cannot read, which a canvas
would otherwise ignore, drawing the next block in the last one's. Whether it is
wanted is `localStorage['kompartment.canvasMap']`, as the bar's is; Canvas ▸
Show map is its switch. Its wheel stops at the map, so the tab's own wheel does
not zoom about the pointer as well.

### The panel beside it

A click on a block changes nothing about the model, yet the Information view
has the whole model's answers to show for it: what reads what (inside
`constancy` as well), what refers to the block, which equations are broken,
what the run leaves out -- each a walk of every equation. And after a move on
the diagram the problem scan runs, which builds a copy of the model with
`Project` and checks every equation and unit, for answers a move cannot
change.

`ed.modelFacts(project)` (src/domain/edit.js) answers each of those the first
time it is asked and keeps the answer: `leftOut`, `implicit`, `influences`,
`equationProblems` and `equationProblemsOf(name)` (the scan filed by block,
which is what asking about one block gives), `unitProblems`, `known` and
`index` (what a unit check of one block is handed), `referencesTo(name)` (one
`referencesToAny` walk for every block's name: what a name resolves to depends
on which blocks exist, not on which is being asked about), and
`constancy(name)`, from `constancyContext` -- who reads whom, each block's
kind, which equations read the clock -- worked out once. Each answer is the
function's own: test/run.js asks every one of them about every block of the
bundled examples and of a model made to have sub-systems, blocks left out and a
broken equation.

app.js keeps one (`modelFacts()`) while `state.raw` is the same object and
`state.rev` has not moved. Undo, a file and the JSON tab put a new object in
`state.raw`; every edit moves `state.rev` but one marked `layoutOnly` -- a move,
a size, a look, a group, a view's setting, a chart's -- and none of the kept
answers depends on any of those: they read equations, names, units, switches
and the index lists. `Project`'s own word on the model is kept with them
(`buildFailure`), since it copies the whole model and reads nothing a
layout-only edit changes either. `rescanProblems` reads the facts, so after a
move it works out again only the warnings and the simulation settings' checks;
the Information view is handed them (`hooks.facts`), and finds the blocks it
names through their index rather than by walking the model.

Drawing every row of every open sub-system again would be most of what a
click costs, so the block tree's rows' handlers read the selection from one
holder, `sel`, in `renderBlockTree` (src/ui/tree.js), rather than each keeping
the one it was drawn with; `markTreeSelection` marks a new selection on the rows as drawn --
selected, the one described, the row Tab lands on, a block selected elsewhere
scrolled to -- and moves `sel`, so a ⌘-click or a drag after it acts on the
selection on screen. A new selection in a sub-system or a group the tree has
shut (`revealKeys`) opens that fold where it is drawn: `reveal`, which each
drawing makes, draws the fold's one row again, open, and what it holds after
it, by the same functions as the drawing, splicing `rows` and `order`, so the
keys and a shift-click's range run over the rows as they stand. It leaves the
fold to a drawing, and `markTreeSelection` declines, for a search's answer,
beside a chart, by kind, narrowed to the endpoints, or at the top level, where
a drawing counts its rows or files them under headings. The sub-system on the
canvas is one row's mark (`is-current`), which `markTreeSystem` moves on the
rows as drawn, and rows drawn after read it from `shown`. app.js asks neither
unless what the tree was drawn from -- the model's edits, the problem marks,
the tab and whether the chart's lines are picked in it (`treeDrawnFrom`,
`treeInputs`) -- is unchanged, the sub-system on the canvas aside. An edit
that only moved something on the diagram says so (`geometry`, from the
diagram's moves, resizes, bends, nudges, alignments and auto-layout): no row
shows a position, so the tree is not drawn again and stays the one a
selection is marked on.

A search's answer has folds of its own. While anything filters, the tree opens
every sub-system, group and kind heading that holds a match, but for those shut
in the answer (`view.searchShut`, which maps a fold's key to the names of the
matches it held when it was shut): the arrows, the arrow keys, `*`, Expand all
and Collapse fold the answer there and leave the tree's own folds (`open`) as
they were, which is what clearing the search brings back, and a search after a
clear starts with every fold open. A fold stays shut while everything it holds
is among what it held -- a search narrowed, or widened back -- and opens,
forgetting it was shut, as soon as it holds a match it did not, so a fold shut
over one answer never hides what another finds (`openInAnswer` in
`src/ui/parts.js`). A selection made elsewhere opens the folds down to it in
both, in the answer only where the answer holds it. A click on a sub-system's
row opens it in both as well, and draws the tree before the diagram goes there,
since that walk only moves the row's mark.

The import dialog's tree and the two trees a choice is made in (`dualtree.js`:
the endpoints, Save…'s lists, the inputs of an analysis) fold their answers by
the same rule, each with a `searchShut` beside its own folds: a sub-system of
the import dialog keeps the names of its matches, a node of the two trees the
keys of what it stands for. There the arrows, the arrow keys, a double-click
on a heading and the menu's Expand all and Collapse all fold the answer; a
block moved into a tree is taken out of what its folds held, so a fold shut in
that tree's answer opens on what came in, even on a block that left it before.
The import dialog's sub-system, folded, still takes what the filter leaves in
it: its tick is about the matches, not the rows drawn.

A press on the empty canvas -- how every pan starts -- changes nothing but the
camera: the selection waits for the release (`_onUp`), and is cleared only
when the press went no further than `PAN_SLACK` (4 pixels, the transfer
grid's), which is a click on nothing. A drag keeps what is selected, and with
it the influence arrows shown for it, which are what one pans to follow to
their far ends. The middle button pans from anywhere, a block or a line
included, and never clears the selection (`_beginPan` with `middle`); the
press is taken from the browser, which would otherwise scroll by itself.
Where a click does clear something, the app leaves the panels as they are if
nothing was selected (the diagram's `onSelect` returns early), and where
something was, the page shown next at the top level is the model's own, whose
one worked-out number, the size of the state vector (`stateCount`), counts
each set of dimensions once: the blocks of a model share a handful, and
resolving the index lists again for each of a thousand compartments held a
press there back by over half a second.

Underneath, four walks of the whole model are one or none:
`systemPaths` stops at a path it has seen (its ancestors came with it, and ten
thousand blocks share a few dozen paths), `blocksIn` chooses before it copies,
`blockCounts` counts every child sub-system in one pass for the nodes' counts,
and `syncTransferDimensions`, after every edit, finds each flux's two ends
through `blockIndex` rather than by a search of the model each.

### Out of sight, nothing is drawn

The canvas is on the Build tab, and the application tells it whether that tab
is in front (`setShown`, from `selectTab`). Out of sight, `render` draws
nothing: it notes that a drawing is owed (`_behind`), forgets what it had
worked out about the groups on the canvas (`_groups`, `_groupCounts`), so that
a menu opened from the tree or the matrix works them out afresh, and counts
itself for `_changed` as a drawing. A fit is owed too (`_fitOwed`) -- out of
sight the canvas has no size to fit to -- and the marks a selection, a search,
a problem or a cut put on what is drawn wait for the drawing. Showing the
canvas draws it, once, and fits it if a fit was asked for meanwhile: a
sub-system opened by a selection made on another tab, or a model opened there.
A group folded from another tab keeps the corner of its area as it would be
drawn now (`_groupFrames` of `_nodeMap`), not as it was last drawn. On a
large sub-system a drawing is a tenth to a quarter of a second, which a click
on the transfer grid that selects something in another sub-system, or an edit
made from the grid, would spend on a canvas nobody can see. Tested in
test/run.js on a diagram with no canvas at all, and by
resources/tests/site/test-chrome-kompartment-matrix-sheet.py.

### Measured

On the sub-system above, in headless Chrome, as time on the page's main
thread; the first column draws and asks for everything, the second as above.

| | Everything | As above |
|---|---|---|
| Opening the sub-system | 270 ms | 100 ms |
| Drawing it, as after any edit | 100 ms | 57 ms |
| A pan at 100%, 60 steps | 450 ms | 176 ms |
| A zoom at 100%, 30 steps | 470 ms | 158 ms |
| A drag of a block, 30 moves, and the drop | 8.5 s | 1.0 s |
| Three clicks on a block, each followed by one on the empty canvas | 1.9 s | 0.19 s |
| A press on the empty canvas at the top level, nothing selected | 650 ms | 0.7 ms |
| The same, with a sub-system selected | 630 ms | 17 ms |

The drawing itself was checked against the drawing of everything, canvas by
canvas -- every sub-system of a model of ten thousand blocks and of the bundled
examples, the default view and one with parameters, every influence and the
tooltips shown -- and the Information view against its own output for over a
hundred blocks of every kind: the same markup. Tested in test/run.js (the
record and `_cull` on stand-in elements, `pathBox`, the map's size and frame,
`blockCounts`, the facts) and by resources/tests/site/test-chrome-kompartment-canvasmap.py
and test-chrome-kompartment-rail.py.

## A big sub-system on the Matrix tab

The transfer grid is n squares by n, n being every block and fold on it, and
nearly all of the squares are empty: a sub-system of five hundred blocks opened
with its ninety groups is 588 rows, 345,744 squares, and fluxes in 1,536 of
them. So the grid is a sheet, `--n` squares of `--cell` each way
(`renderMatrix` in src/ui/matrix.js), and only what is on it is drawn, each
thing placed by its row and column (`place`: `--i` and `--j`, and `--h` and
`--w` squares for a strip), in the order it lies over the rest:

- the strips of empty squares that are not plain (`matrixFills`): the column
  of each set of waste packages, and along the row of each path and set of
  packages the runs of path columns (`matrix-na`); then each open header's
  column and row, a band over what it frames and void beyond it -- the columns
  before the rows, and every strip opaque (the band mixed into the page's
  colour, `--matrix-ground`, rather than laid over it), so that where one
  header's row crosses another header's column the row shows, a square on a
  header's row being that header's; and the ground of each square on the
  diagonal (`matrix-diag`);
- the tints of the open sub-systems and groups that have a colour
  (`matrixTints`, `.matrix-area`, the colour at 14% over nothing), laid over
  all of those rather than mixed into them, so that a void or a refused strip
  crossing one still shows as one; a band in a coloured frame is mixed from its
  colour (`--own`) where the others are from the accent;
- the frames' edges (`matrixEdges`: an edge two frames share is one strip, a
  group's dashed ones go before a sub-system's solid ones), each in its
  frame's colour where it was given one (`--own`); along an edge that nested
  frames share in different colours, each square is the innermost one's, as
  its tint is, so the edge changes colour where the inner frame begins; and
  the lines between the squares, a border along every row and down every column
  (`.matrix-lines`), each column's cut where it crosses a row's so that each
  corner is drawn once;
- and last the squares that hold something, the tiles on the diagonal
  (`.matrix-self`) and the squares with fluxes (`.matrix-pair`, from
  `matrixGrid`'s `cells`), a row at a time and along it, which is the order the
  keyboard takes through them. They have no ground of their own, and
  `content-visibility: auto`: what is inside one out of sight is neither styled
  nor laid out until it comes into view.

Each thing keeps a square's geometry. A square that holds something has a
transparent border along its right and its bottom, where the line between
squares is drawn, so a tile two pixels in sits inside the lines; a frame's
strip is the row or column of squares its edge runs along, with the same
border, and its edge is where a square's own inset shadow would be -- a
sub-system's is that shadow, cut at each line between squares by a mask, a
group's dashes a gradient a square long, which ends a square of 96 in a gap.
The lines are borders, a whole pixel at any zoom, and the frames are as fine as
they fall.

An empty square is no element, so what it says and offers is found from where
the pointer is. `cellAt` reads a square that holds something off its box, and
an empty one off the sheet's rectangle, every square being the same size;
`menuAt` builds its menu from that, and `wireTips` puts what an empty square
says (`emptyTitle`: a band's header, why no flux may fill it, a fold in the
way) on the sheet while the pointer is on the sheet itself, and nothing while
it is on something with a title of its own.

What the grid asks of the model is asked once a drawing: `matrixPlan` hands
`diagonalOf` the blocks of each sub-system and its sub-systems (`around`)
rather than letting each of a hundred runs walk the model for them, and
`matrixGrid` keeps one index of the blocks and one of the groups for the
tiles' kinds, colours and symbols.

A click on a tile selects what it stands for. The grid's mark moves by name:
what stands for each block -- a square by every name it holds, a button by its
own -- is listed once a drawing, the first time a selection is marked on it
(`namedOn`), and `markSelection` takes the mark off what has it and puts it on
what the list gives, so a click touches only the squares and buttons whose
mark changes. A block in another sub-system takes the diagram there, out of
sight (*Out of sight, nothing is drawn*). The walk draws nothing of its own:
`setSelection` in app.js draws the rail once, after the diagram has the
selection (`selecting`), and the tree is marked as drawn, a fold it has shut
opened where it is (*The panel beside it*). On the model opened whole, 1,698
rows, in headless Chrome, to the second frame after the click: a block in
another sub-system whose row the tree shows, about 60 ms; one the tree has to
open a fold for, 0.12 to 0.15 s; the first click after the grid is drawn, a
quarter of a second, the model's facts worked out for the Information view and
the grid's list made. Most of the rest is the page itself: some twenty
thousand positioned boxes on the sheet, and a frame in which anything on it
changes is some 30 ms of style, layout and paint.

On that sub-system opened whole the grid is 28,000 elements, and is drawn again
-- after an edit, a fold -- in about 0.15 s in headless Chrome; the model it is
part of opened whole, 1,698 rows and 71,000 elements, in about 0.35 s. Unfold
every is refused past `UNFOLD_MOST`, 12,000 rows and squares with fluxes, about
twice that. test/run.js works out every square of several grids -- each fill,
each frame's edges, what it holds and what it says -- from the rules for one
square, and compares; resources/tests/site/test-chrome-kompartment-matrix-sheet.py
counts and places the elements, hovers and right-clicks empty squares, and
selects blocks across sub-systems with the tree beside the grid.

## A run on the diagram and the grid

*Results*, on the bar over the diagram and beside the grid's zoom: each block
filled by what it holds of one nuclide at one output time, each line as wide as
what it carries. The Guide's section of the same name says what a reader sees;
this is where it comes from.

**The numbers** are `heldAndCarried(results, {family})` in `src/sim/flows.js`,
beside `flowAccount` and reading the model through the same two functions, so
that a line is drawn by the rate its row of *Where it goes* adds up:
`familyRoutes` -- the family's places and routes, a place now naming its
`owner`, the block of the model it is a state of, and a route its `line`, the
transfer or source it is of -- and `ratesOf`, each route's rate at each output
time, the algebraic vector worked out once a row. A block's series is its
places' states added up: a compartment's other indices, a waste package's
intact and exposed inventories (two states, one `qname`), and a far-field
path's `heldCells`, which are no places of the account -- what a path returns
is not a route of it -- but are what the path holds. A line's is its routes'
rates added up; decay, ingrowth and what a package does within itself are
routes of no line. A line that is zero at every time is left out, which for
most nuclides of an assessment is most lines. One family at a time: every
family at once, on a model of a thousand compartments and fifty nuclides, is a
gigabyte.

**The unit** a family is counted in is what its places are, as the run's
series of them say it (`familyUnit`): `unitAt` in sim/runner.js, the rule
`describeEntry` labels every series by -- what a block states, at every index,
and where it states none the unit of the material at the index; a set of waste
packages' inventories in the model's decay unit. So mol where the blocks state
mol, though the decay unit is Bq, and kgC for stable carbon on a catalogue that
carries it beside C-14 in Bq. Where the places are in more than one there is
no one unit: null, kept so by `readHoldings`, and the numbers on the blocks,
the tiles and the squares are written bare while the keys say *mixed units*.
*Where it goes* takes the unit of the places it shows, or of all the family's
where it shows none, and says *mixed units* over its chart and its table. A
far-field path's cells are counted in what goes into it, and are not asked.
Counted in the model's decay unit instead, a model whose blocks state mol would
say Bq, and so would stable carbon.

**Where it is worked out.** In the worker that holds the run: `holdings`,
`{id, seq, family}`, answered `{ok, holdings}` with every series' buffer handed
over, not copied. Over a run an engine holds, the engine works them out and
sends only them (see *Readings an engine works out*); one that does not know
the question has the run brought over first (`materialize`). A run made in the
page's own thread (`r.local`) is read there.
`app.js` keeps one object, `holdings`: the switch (`on`, this session's, never
stored: showing a run is a pass over it after every run), the nuclide asked
for, the time on show by its number (`k`, null for the last, where a run that
is run again stays), the scale (`kompartment.holdingsScale` in this browser's
storage), and `data`, the answer as `readHoldings` reads it with the run's
times beside it. `acceptResults` asks again while it is on, and the run before
stays in view until the answer comes -- which is why the answer carries its own
times; `restateHoldings`, from `renderStaleness`, drops what was of a run that
is gone and otherwise has the strips say whether the run is out of date
(`holdingsNote`, from `resultChanges`). Put away, the numbers go: the next run
would leave them another run's.

**How a view reads them** is `src/ui/holdings.js`, which touches no page:
`heldUnder` (a sub-system: every held name under its path, added up once),
`heldBy` (a folded group: its blocks and sub-systems, from `groupMembers` with
`deep`), `carriedBy` (the fluxes of one square of the grid), `peakOf` (the most
a series comes to over the run, by size), `scaleFor` and `positionOn` (a
value's place between the foot and the top of a view's scale, by its logarithm
or evenly), `rampOf` (the stylesheet's `--held-1` to `--held-5`, joined in
OKLab in 64 steps, each with the ink `inkFor` reads on it), `tintAt` and
`weightAt`. A view's scale is its own and runs to the most anything it draws
comes to at any time, so a colour is one amount all through a run.

**The diagram.** `GraphEditor.setHoldings(shown)`. `_heldPlanNow` is the plan
of one drawing -- the series of each node drawn and each line, and the two
scales -- and `render` starts without one. `_paintHeld` writes a node's fill
on `.gnode-body` and `.gsystem-tab`, the inks on its name, second line and
glyph, and the amount as the second line's text; a line's weight goes into
`--edge-own-width`, the property a line's own width already comes in, so no
rule draws a run and the quarter widths far out are the ones there were. What
it wrote last is kept per element (`_heldParts`), and a step of the time
writes only what differs. `render` paints everything it drew, in the document
or out of it, so what `_cull` brings in is painted already, and `_replace`
paints what a drag draws again. A step of the time is `_applyHoldings` alone;
another nuclide, another scale, another theme or the run put away is `render`,
since a block's own colour is kept nowhere to put back.

**The grid.** `paintHoldings(host, shown)` in `matrix.js`, with a plan per
drawing (`planHoldings`): the tiles by `data-name` -- a block, a folded
sub-system, a group -- and the squares with a flux, a summary square by its
pair's names. `paint`, which fills a tile in its own colour, fills it here;
the amounts go into `.matrix-held` under a block's name (made for the
drawing), a folded tile's line and a square's rate. `paintMatrixHoldings` in
`app.js` paints for a step and draws the grid again for another run or none.

**The strips** are `HoldingsBar` (`src/ui/holdingsbar.js`), one a view, told
the same by the page (`sync`); a list is filled again when what it is filled
from changes and the keys when the scales or the colours do, not at every
step. Over the canvas's foot the strip is the element after the map, and
`.canvas-map:not([hidden]) + .holdings-bar` keeps it beside the map rather than
under it; `_seen` takes `strip.inset()` off the foot, so a fit leaves it clear.
On the grid it is sticky under the zoom, and no wider than what can be seen of
the panel, which `boot` writes in pixels from a `ResizeObserver` -- the panel
is as wide as its grid -- a frame later, since a width written while sizes are
being reported is an error the browser raises on the window.

**Measured**, in headless Chrome on a model of some 1,300 compartments and
7,000 transfers by fifty nuclides, 300,000 states at 400 output times: the
worker's pass for a nuclide, 1.7 s, the answer some tens of megabytes; a step
of the time on a canvas of 660 blocks and 2,900 lines, all of them drawn, 5 to
8 ms of script and the second frame after. A run is played a step every 90 ms,
in 240 steps at most.

test/run.js has the numbers against the mass-balance audit, the account of
*Where it goes* and models worked by hand, the unit against what the run's own
series say -- mol, none, kgC, a family in more than one, a trigger by nuclide,
which has none, a place the account does not show, and the bundled models --
the reading and the colours, and the wiring (*a run on the model: …*, four
tests); resources/tests/site/test-chrome-kompartment-holdings.py drives both
views on the bundled biosphere model, and on two boxes in mol and in mixed
units. Twenty-six deliberate breaks of the unit's rule, the readings and the
views each fail a test in Node -- the last to be caught, a trigger given its
nuclide's unit, by the trigger added for it -- and the eleven the page can
show fail the page's as well.

## Apps on a model

The App designer tab lays out a page of controls and results over the model,
and *Run app* shows that page and nothing else (GUIDE.md, *Apps on a model*).
Eight files, and one section of app.js:

| File | What it is |
|---|---|
| `src/domain/apps.js` | The app as data: the reader every path goes through, the grid, the edits, and the renames that follow into it. No import from edit.js, which imports it |
| `src/domain/appinputs.js` | The app against a model: what an input can be pointed at, what the model holds there, the copy a run is made on, which series a result names, a first app from the model |
| `src/ui/appwidgets.js` | Each kind of part drawn, and brought up to date in place |
| `src/ui/appdesigner.js` | The tab: the list of parts, the page and its gestures, the settings form |
| `src/ui/apprun.js` | The app running on its own |
| `src/ui/appclock.js` | The time on show on a page that has a Time slider |
| `src/ui/appinfo.js` | The (i) topics |
| `src/io/applink.js` | A model as a link: `#m=` and the compressed file after it |

**Stored as read.** `readApp` is the only reader: it keeps the keys the file
format defines and nothing else, clamps every number to its range, reads an
unknown component type as nothing, gives every component an id of its own and
settles any overlap. Every edit is `editApp`: made on that reading and written
back *whole*, so there is no second, looser path into the file, and the first
edit to an app from a file is also the one that tidies it. A component's keys
are listed once, in `PROPS`, which both reading and `updateComponent` go
through. The example's app is stored in exactly the form it is read in, and a
test holds it there, so opening and editing it rewrites nothing.

**Nothing out of the file becomes markup.** Labels and titles are text nodes;
a Text part is drawn by the Help tab's `renderMarkdown`, which builds elements
and makes a link only of an `http(s)` address; the ids it gives headings are
taken off again, since they would be ids a file chose. An index map is keyed by
list names out of the file, so `readIndex` skips `__proto__`, `constructor`
and `prototype` as keys.

**A run of the app is a preview.** The session values -- where each control
stands, `state.appSession.values`, keyed by `targetKey` so that two controls on
one parameter share one -- are written into a structured clone of the model
(`applyInputs`), exactly as the optimiser's *Run at these values* writes its
answer, and `runSimulation({ app: changes })` runs the clone. So the results are
the page's ordinary results: the Chart and the Table show them, `renderRunKind`
says they are at the app's controls, and a control that does not reach the
integration is a re-evaluation, not a solve, because the clone's integration
fingerprint is what `reuse` compares. `state.preview` is `{ from: 'app',
signature, changes }` for the run asked for; `runPreview` stamps it onto the
results as `preview` when they land, as `runRev` does the revision, and
`appResultsFit` compares that signature with the controls' own -- the empty
string being the model's own values, which an ordinary run is too. A control
moved while a run is in flight sets `appRunWanted`, and `setRunning(false)`
starts one run at the controls' values then. A slider runs while it is dragged
only when the last solve took under `APP_LIVE_MS`.

The run at an app's controls is the run of the model edited to the same values,
bit for bit: `test/apps.js` checks it on the biosphere example with a value and
a factor over every index.

**Laying out an app moves no number.** The designer's commit is
`modelChanged({ layoutOnly: true, appOnly: true, label })`: an undo step with a
name of its own, no new revision, no rescan of the equations, and
`renderEditorViews` draws the tab and nothing else. That exposed a fault the
diagram had had all along: the JSON tab keyed its text on `state.rev` alone, so
after an edit that moves no number -- a block dragged, or anything done on this
tab -- it showed the model as it had been, and Apply on that text put the old
layout back. It is keyed on `modelEdits` as well now, a count of every edit and
every step of undo.

**Renames follow.** `retargetAppNames` is called from `retargetReferences`
(a rename) and `retargetAll` (a move, a sub-system renamed or moved, a
sub-system dissolved), with the same `newNameOf` they apply to the model's own
references -- and a series a run names after a block, `Rock held` or
`Rock.gravel1`, follows the block at its front. `retargetAppIndexes` is called
from `retargetBlockIndexes`, for a compartment's or a transfer's name as an
index of the dimension made of them, and applies every move at once so that two
names swapping swap. `renameIndex` and `renameIndexList` call theirs. A paste
does none of this: the app stays on the blocks it named. The Python package
makes the same four walks from the same edits (`python/kompartment/apps.py`),
and `test_app_parity.py` holds the two to the same JSON. A delete is not
refused over an app: the part says it is not connected, in the designer, which
is the place to mend it.

**The grid is CSS's.** `.app-grid` is twelve columns and rows of `--app-row`
with `--app-gap` between them; a part is placed with `grid-column` and
`grid-row`, so the page lays itself out and the designer only turns a pointer
into a cell, with `ROW` and `GAP` -- the same two numbers, which a test holds to
the stylesheet. `settle` puts one box where it was put and pushes what it lands
on down, in reading order; nothing is pulled up. The page is written into the
DOM in `stackOrder` -- band by band, each band column by column -- which is the
order Tab walks it in and the order a phone stacks it in, where
`.app-run-grid` becomes one column of the same rows.

**Running on its own**, `#app.is-app-run` hides the header and the panels,
and `#app-run` takes the row they leave; the footer stays as a row of no
height, showing nothing but its notices, which rise from it. It is inside `#app`, so a page
framing the tool (`?chrome=`) insets it as it does the editor. The page's key
handler gives it ⌘↵ to run and Esc to leave -- when it was opened from the
designer -- and swallows the editor's ⌘S and ⌘Z, which are about a model its
user is not editing. `?app` in the address, and `app.open: 'app'` in a file or
example that is opened, start there.

**Drawn at a size.** The running page is on a sheet, `.app-run-sheet`, which
the buttons at the end of the bar draw at a size by CSS `zoom` (`applySize` in
apprun.js): the page is laid out again at it, as a browser's own zoom lays out
a page, and is 1400 pixels wide at most at 100% (`PAGE_WIDTH`, the
stylesheet's `max-width`, which a test holds together). Fit is `fitSize`: the
page's rows and gaps in the body's height and 1400 pixels in its width, floored
to a hundredth, and never under 100% for want of width, since a narrower window
lays the page out narrower. It is worked out again for every page drawn and,
from a `ResizeObserver`, at every change of the room. The observer watches the
body's border box, and the room is measured from it, scrollbar and all: a size
drawn in the observer's turn brings a scrollbar or takes one away, and a box
that changes in the turn that watches it is a loop the browser reports as an
error; a page at Fit's size needs no scrollbar. Under the standard `zoom` an
element's own measures (`clientWidth`, `offsetWidth`, `scrollTop`) are in its
own pixels, and `getBoundingClientRect` and a pointer's `clientX` in the
window's. So a part drawn on a canvas holds `cssZoom` (canvasparts.js) times
the screen's dots -- `freshCanvas`, the chart's `draw`, a scene's `ratio` -- and
reads a pointer by `pointerIn`, and the table scrolls its box by the window's
pixels over the zoom. `applySize` paints those parts again after a change of
size, since a zoom leaves their own size, which is what they watch, as it was.
A browser without `currentCSSZoom` has the old `zoom`, under which all of that
reads wrongly, and a phone has its own pinch: in either the buttons are not
shown and the page is at 100%. The size its user chooses is the browser's
(`kompartment.appSize` in its storage), not the file's. An app whose `size` is
`fit` (the designer's Size) opens at Fit all the same, each time: `resetAppRun`
marks an opening, and the drawing after it sets `sized`, the size drawn, from
the app's `size` or from `chosen`, the user's; a size chosen while it runs is
the user's, kept as any other. A page drawn so large that its sheet is as
narrow as a phone's is laid out in one column by a container query on the
sheet, for `.is-larger` alone, so a page at 100% is laid out by the window
alone.

**Parts that hold parts.** A panel holds one grid (`components`), a set of
tabs one per tab (`tabs[].components`); `slotsOf` is the one place that knows
which, and every walk goes through it. A place to put a part is `where` =
`{ page, parent, slot }` (a bare number is a page), and `allComponents` gives
each part with its page, its container, its slot and its depth, so an edit
finds a part wherever it is. Containers go `MAX_NEST` (3) deep: `readComponent`
drops one past that out of a file, and `addComponent` and `moveComponent`
refuse -- the latter counting the levels the part in hand holds itself, and
refusing a part into itself or into what is inside it. `readApp` makes ids
unique across the whole tree, then tidies from the inside out: each
container's grids settled, the container grown to the tallest (`fitBox` -- a
row for its heading, then its rows), and then its own grid settled. An edit
inside a container grows the containers around it (`fitUp`); nothing shrinks
one, since a container taller than its contents is somebody's choice.

The inner grid is the page's grid -- the same rows and gaps -- in a box whose
height is h rows and h-1 gaps: the heading's row, then h-1 rows and h-2 gaps,
then one gap's room at the foot. So a container has no border or padding top
or bottom, and its frame is an inset shadow, or the numbers would not add up
and the last row would be cut. On a phone every grid becomes one column, and
a part spans `--stack` rows (`stackedRows`: a container's heading and what it
holds, stacked, for its fullest tab). In the designer a part dragged by its
body is hit-tested against its grid *as it was* before the preview moved
things out of its way -- the preview pushed a panel down ahead of the pointer,
so it could never be dropped into.

The walks over a *file* -- the renames, `countAppParts` -- do not use the
reader: they run on the model as it is held, which may be nested however a
file wrote it, so they stop at `WALK_DEPTH` (8), deeper than any reading keeps
and shallow enough for no stack to mind. `python/kompartment/apps.py` walks to
the same depth, and a parity test nests a file twelve deep to hold them to it.

**A part keeps the context it is handed now.** A part's closures take the
context each update hands it (`ctx = next ?? ctx`): `buildComponent`'s wrapper
round every part's update, the controls, the button and the text part, as the
outputs already did. A context holds the run on show, the runs beside it and
the app's sample, and a part that kept the one it was first drawn with kept
that run whole until the page was drawn afresh -- on an assessment, a run run
again kept the one before it, 225 MB of its series, through the wrapper's
`showProblem(out.node, c, next ?? ctx)`; and a drop-down's scenarios were the
first context's. apps.js draws every kind of part that kept one, hands it
another, collects the heap, and finds the first gone.

**Pictures** are kept in the file as a data address, and only as one of five
image types in base64 (`readImageSrc`, at most `IMAGE_MAX` characters): no
address that fetches, no other media type, no parameters. Drawn with `<img>`,
which runs nothing -- an SVG's scripts included -- and the page's policy allows
`img-src data:`. A file over 600 kB is drawn to a canvas and written again as
WebP (JPEG where a browser cannot), at 1600, 1200 or 800 pixels on its longer
side, the first that fits `IMAGE_MAX` (`pictureFromFile`); an SVG that large
is refused rather than turned into pixels. A picture dropped
on the designer's page stops there: the page-wide drop that opens a model
file passes over a drag carrying pictures on this tab, and keeps the browser
from navigating to one dropped beside the canvas.

**The spread.** *Run the spread* is a probabilistic run of the page's own,
made on `sampleModel(raw, changes)`: the controls' values applied as for a
run, then every **change** -- a control away from the model's value -- holding
its parameter (the entry's `pdf` set to null, which `effectiveValue` reads as
no distribution) or, for a factor, scaling its distribution (`scalePdf`, every
quantile times the factor: the location and scale parameters of each kind, a
sample's values, a truncation at a value but not at a probability). A control
still at the model's value is no change and leaves its parameter sampled. The
copy asks for `APP_PERCENTILES`, and the worker keeps only `appOutputBlocks`:
the blocks of the parts that read the sample (`readsSpread` -- a chart's bands
or mean, a number at a statistic, a scene coloured by the spread), not of every
result on the app. A scene of the run on another page, of hundreds of shapes,
would otherwise be most of what a sample holds. An app that samples with
nothing reading it keeps what all its results show, since an empty list would
be read as every series. A sub-system's path among them is kept as the sums of
what it holds (`heldSums`; see "A sub-system as one shape" under Scenes).
`state.probPreview` stamps the sample with the controls it was taken at, as
`runPreview` does a run, and `state.probApp` marks it the app's; `currentProb`
draws a sample only under a run at the same values -- an app's sample of
other controls is two models on one chart otherwise -- and `appSampleView`
tells the parts `ready` only for the app's own sample at the controls as they
stand, and says a held sample of other controls is there (`appSampleHeld`).
It replaces the editor's sample, which is the page's one expensive thing, and
asks first when that one is the larger. A sample asked for during a run is
owed (`appSampleWanted`), after any owed run of the app.

**A link** is `#m=` and the model's JSON, raw DEFLATE, base64url
(`src/io/applink.js`). Compressed by `CompressionStream` -- `deflate` with its
two-byte header and checksum stripped where a platform has no `deflate-raw` --
and read back by `io/inflate.js`, which bounds what it expands to (64 MB). The
part after `#` never goes to a server, so a link works from the static pages
and needs nothing stored. Boot opens a link before anything else, as `?app`
says. A link's model is not written as the tab's draft until it is edited
(`source.link` in `setModel`), since the address holds it. The first edit
writes the draft and takes
`#m=` out of the address (`leaveLinkAddress`), so the address and the draft
never disagree about which model is the tab's, and any other model that takes
its place does the same (`clearLinkAddress`), in the address of the site's page
too. kompartment.html hands its `#` to the frame, and *Share* inside the frame
names the site page. Where only what follows the `#` is another a browser loads
nothing, so a link pasted into the address of a page that is open is listened for
(`hashchange`): the site's page hands it on, and the tool opens it in place. (The site
page's full window puts its header and footer away around the frame, in place,
so no model has to leave the frame for it: see `ui/sitechrome.js`.)

**Styles** are `data-app-theme` on `#app-run` and on the designer's
`.appd-canvas` (`wearTheme`), and nowhere else, so the editor keeps its look
around a page wearing another. Each redefines the page's colour tokens inside
it and sets the `--app-…` variables `.app-part` is drawn through, plus a few
rules of its own; `color-scheme` and `accent-color` are set on the themed
root because neither reaches a subtree from `:root` once its tokens differ.
The eight series colours of each were searched for against that style's own
chart surface and checked there for their lightness band, their chroma floor,
and how far adjacent ones stand apart to normal and to colour-deficient
vision; in each light style the
yellow is under 3:1, the relief the page's own palette also takes, which the
app's legend and table part carry. A test holds every style in `THEMES` to a
block in the stylesheet with the tokens the parts read.

**One time for a page.** A page that holds a Time slider (`timeParts`, which
walks its panels and tabs) has a *time on show*, and a page that holds none
has not: there is no setting of the page for it, so a page laid out before
there was such a part is read exactly as it was, and what turns the behaviour
on is a thing the author can see on the page. `PageClock` (appclock.js) is that
time: a place `k` among the run's output times, moved by `set` (a hand) and
`play`. It draws nothing. `renderAppRun` makes one with the page
(`pageClock`), `contextNow` reads the run into it and hands it to every part
as `ctx.clock` -- the same object for as long as the page is up, so a part may
keep its context -- and `onMove` is `tickAll`.

*A tick is not an update.* `update(ctx)` is what a part does when a run
arrives: a chart sets its data and lays its axes out again, a table is built
again. A run played is eleven steps a second, so a part that follows the time
has `tick()` beside `update`, and does in it only what the time changes: the
chart moves a line (`TimeChart.setMark`, one repaint at the next frame), the
table unmarks one row and marks or puts in another (`tableRows` says which,
and the table's own rows are never rebuilt for it), a value, a gauge and a
bar chart read their number again only where they read `now`, a scene paints
its next frame, and a panel or a set of tabs passes the tick to what it
holds. A part with no `tick` is not touched.

*The time is kept as a time.* The slider is over the output times by their
order, as a scene's is, but a run at other controls may report other times, so
what is kept across runs is `{k, time}` and `timeKept` finds it again: the same
place where the time there is still that time -- two output times either side
of an event are equal, and only the place tells them apart -- and otherwise
the nearest. Nothing is kept until the viewer moves the time: until then each
run is opened where the slider's **Opens at** says (`timeIndex`: the nearest
output time, the last where it says nothing), so an author who changes *Opens
at* sees it. From the first move it is the session's
(`state.appSession.time`, one object for every page), which is why a second
page with a Time slider is at the time the first was left at.

*Read at the time on show.* `now` is a statistic like `at`, with the time
supplied by the page (`readAt` in appwidgets.js) instead of by the part. The
time on show is always an output time, so `valueAt` returns the column's own
value there. On a page with no Time slider a `now` part reads the end of the
run and `componentProblem` says what it is missing; `onTimedPage` answers
that from a set of ids worked out once per stored app (a `WeakMap` on
`raw.app`, which every edit replaces).

*The chart.* The mark is drawn in `_paint`, before the crosshair, in the ink
of text: every hue on a chart is a series. It is in a saved picture, where the
crosshair is not, because it is part of what the page is showing. A press let
go where it was made is a pick (`onPick`); a drag still zooms. A double-click
is two picks and then *show everything*, so the chart remembers the mark
before the first click of a pair and `_onDblClick` puts it back: waiting to
see whether a second click follows would make every click slow.

*The scene.* `SceneView` reads its time through `get k()`: the frame being
painted to keep (`frameK`), else the page's clock, else its own `state.k`.
`paintAt` used to move `state.k` and put it back; with a clock that would
have been the page's time, and every part would have run through the times
while one of them was saved. With a clock the strip's play button and slider
are `hidden` -- two sliders for one time is one too many -- and saving a run
stops the page playing, since each step would paint the screen's picture
between two of the pictures being kept. `PLAY_MS` and `PLAY_STEPS` are
appclock.js's, and sceneview.js imports them: a run is played at one pace
wherever it is played.

*In the designer* the page's clock is made for each drawing of the page with
nothing kept, so the page stands where it opens, and its slider is off like
every control there.

test/apptime.js is the part as data, the Time sliders a page has, a time's
place among a run's output times and a kept time found again, a result read
at the time on show, a table's rows with it among them, the clock -- what it
keeps and when, and a run played with the timer in the test's hands -- the
example's page, and the wiring (*one time for a page: …*, 13 tests).
resources/tests/site/test-chrome-kompartment-app-time.py is the page itself,
in the designer and running, with real presses, drags and keys: every part at
the slider's time, the chart's line found on its canvas and the scene's
colours read off its picture, a moving picture saved while the page stays
where it was, the time kept across pages and through a new run. Forty
deliberate breaks of the code under the first each fail one of its tests, and
forty-one of the page each fail the second. Two of the page's passed at
first. Without the rule that fits the slider to its row it still fills the
row, and stands one pixel under its play button: the test now measures the
two. And a rule written to put a scene's own play button and slider away
was no rule at all: neither sets a `display`, so the `hidden` attribute hides
them unaided, and the rule was taken out.

**A chain by place.** A run lists a chain by its ends -- a transport's Begin
and End, a far-field path's release and what it holds in all -- and a Profile
part draws the places between. They are not among the run's series and never
were: a transport's slices are `hidden`, and a path's cells are reported only
where it is asked to, since a 20 × 20 path over ten nuclides is 4,200 of them.
They are all among its states, so `chainProfile` (sim/profiles.js) reads them
out of the run where the run is held, by a message of its own to the worker
(`profile`, answered with the numbers transferred, not copied) -- over a run an
engine holds, by the engine (see *Readings an engine works out*) -- or in the
page's thread where the results are there (`r.local`). Nothing is solved
again, and a model is not asked to report more in order to be drawn.

*What a chain is.* A far-field path is found by its state entry (`kind:
'farfield'`), and its cells by `cellIndex`: a state for each place along it,
each layer and each nuclide, times whatever else the block is indexed by,
which is added up. A transport is found by the chain the run was built with:
`expandTransports` keeps, beside the project it writes out, the qualified
names of each chain's elements in order (`transportElements`, a `Map` by
sub-system), since the names of the ones between are made up as it goes and
nothing else records which belong to which. A part names a transport by its
Begin -- a block, so that `eachReference` carries a rename, a move and a
sub-system's rename into `chain` as it does into any series -- and the reader
takes the sub-system or either end, and nothing else: a compartment may stand
in a transport's sub-system without being of the chain. A Begin that is
switched off is not among the project's blocks, and takes its transport with
it: the reader knows the name by `project.disabled` and by the sub-system
having lost an end, and says the transport is switched off, which is what a
part that names it then shows. The cells of a path
that are past its release point are the ones of an outlet where the rock goes
on (`downstream`); the extra cells of the reference outlets are the path's
own, as `heldCells` has them.

*One nuclide a reading,* or all added up: the far-field example is 17 MB a
nuclide at its 4,176 output times. The page keeps a reading for as long as a
part reads it (`readingOf` in app.js, the store a scene's arrows share: one
entry a chain and a nuclide, shared by the parts that read it, dropped when
the last of them asks for another),
with the run it is of, so a new run takes its readings with it. An answer is
filed under the nuclide it turned out to be of as well as the one asked for,
which may have been none. `PROFILE_MOST` refuses a reading of more than 32
million numbers before it is made. A transport's reading is counted in what
the run's series of its Begin say (`chainUnit`, by `unitAt`): its stated unit,
or each nuclide's own -- kgC for stable carbon -- and null for nuclides added
up that are in more than one; a path's in its release's unit with the time
taken off, as the path's own series are.

*Depths.* The rows of a path are the water in the fracture and then each
matrix layer, and a map per metre of depth needs how deep each is.
`FarfPath.geometryAt` gives the layers as the path itself lays them out -- the
matched ones at the run's first instant, which is when they are fixed -- and
the wetted surface, whose reciprocal is half the aperture: the water's own
depth, which puts the fracture's band on the scale of the rock under it. A
path indexed by more than its nuclides has no one depth to a layer, and gets
none: it is drawn by amount, its layers as equal rows.

*The pictures* (ui/profilepaint.js) are two painters that keep to the calls a
picture of lines can take (svgcanvas.js), so the file saved is the painter run
again, as a chart's is. The curve is not a `TimeChart`: its axis is places,
by name where the names fit, it has a rule at the release point, and it shares
a strip and a scale with the map. On a logarithmic scale a line that goes
under the floor is drawn to where it crosses the foot of the plot and taken up
where it comes back -- clamped to the foot it would say the least the scale
shows, for as far as it ran along it. The map's layers fall by depth
(`depthRows`): by the logarithm unless set otherwise, with the first layer's
near edge, which is at no depth, put as far above its far edge as that is
above the second layer's. The scale of either picture is of every time of the
run, as a scene's is, so a colour is one amount throughout.

*The view* (ui/profileview.js) is a `SceneView`'s shape: the same strip, the
viewer's choices kept by the part's id for the session, the page's clock read
through `get k()` where the page has one, its own play button and slider
`hidden` then. A reading on its way leaves the last one of the same chain up:
a control moved on a running app is a new run and so a new reading, and a
picture that went blank between the two would blink at every step of a
slider. Blocks listed instead of a chain need no reading at all
(`listedProfile`): a place each, added up from the run's series as a shape of
a scene is.

test/profiles.js is the reader against what the run itself reports -- each
cell against the series of that name where a path reports its cells, on a path
over two lists whose two legs differ; a path's cells this side of the release
point against its `held` series for each nuclide; a transport's slices against
its own operation over the chain -- the depths against the Guide's numbers for
the example and against `layerDepths`, what is refused and why, the arithmetic
of the two pictures, the part as data with its renames and its problems, the
example's page, and the painters through a picture of lines, cell by cell: where
each rectangle is, how large, and in which colour of the ramp (*profiles: …*,
21 tests). resources/tests/site/test-chrome-kompartment-profile.py
is the page: the designer's settings, both pictures of the example checked
against a run of the test's own, the pointer, the files saved, the page's time
and theme, the settings the example leaves alone, a column of twelve slices
whose every number is the closed form's, and a transport that is switched off.
Each was run against deliberate breaks of what it is of -- 151 of the reader,
the arithmetic, the part as data and the painters, 102 of the view, the
widget, the designer's rows, the page's store and the worker's answer -- and
fails on every one; the breaks the first drafts let through were mostly a
painter's (which cell, which colour, which line) and a setting the two models
left at what it is by itself, and one was the switched-off Begin above.

**Not done.** A sample is drawn only under the run at its controls; the
designer shows whatever sample is on screen, to see the parts with one. A
link is a copy of the model when it was made; nothing keeps two in step. The
time on show is always one of the output times: a time typed in is not
offered, and the bands of a sample are not read at it. A table on a page with
a Time slider keeps all its rows; it is not cut down to the one. A page's
Time sliders all move one time: two times on a page, to compare, would be two
clocks and a way to say which part follows which. A profile is of the run at
the controls: not of a sample's median or percentiles, and not of two runs
side by side. A transport that is switched off is said on its part when the
app runs, in the reader's words, and not in the designer, where a chart's
series of a block that is off is flagged once the model's series are known:
the part names the chain by its Begin, which is in the model all the same. A
path worked out semi-analytically has no cells and so no profile; its
transfer function could be turned into one, and is not. A
reading a part no longer shows is let go of when the part asks for another,
not when the part goes: a page left for another keeps its readings until the
next run. And a path has no length of its own, so the axis is the author's to
give one; nothing checks it against the travel time.

## Scenes

A scene is the model drawn as what it stands for: forms placed in space, each
showing some of the model's series, coloured by a run and moved through its
output times by a slider (GUIDE.md, *Scenes*). It is kept in the model file
under `scenes`, drawn on a tab of the App designer, and shown by the app's
Scene part. Sixteen files, a module of the Python package, and a little in
the app's own files:

| File | What it is |
|---|---|
| `src/domain/scenes.js` | A scene as data: the reader every path goes through, the edits, and a scene as the table a spreadsheet takes |
| `src/domain/scenegeom.js` | A shape as a solid, and what a view shows of it, whole or cut |
| `src/domain/scenevalues.js` | A scene against a run: the series each shape adds up, the nuclides to choose between, the numbers |
| `src/domain/scenemesh.js` | A scene as surfaces, for a picture in three dimensions: the triangles and the edge lines of every shape, and the faces a plane cuts of them |
| `src/domain/scenecamera.js` | Where such a picture is seen from, and what that makes of a point of the scene |
| `src/ui/scenepaint.js` | The painter: one picture, on a canvas or as SVG |
| `src/ui/scene3d.js` | The renderer: a scene's surfaces through the graphics card (WebGL 2), and which shape is seen where |
| `src/ui/scenespace.js` | A picture in three dimensions as a view holds one, and what a drag, the wheel and a key make of where it is seen from |
| `src/ui/sceneview.js` | The picture with a run on it and the strip under it, which is what a Scene part is |
| `src/sim/sceneflows.js` | What the model's transfers carry between the shapes over a run, read where the run is held |
| `src/ui/scenearrows.js` | That as arrows: which there are, where each goes on a picture, how wide, and their key |
| `src/domain/scenecells.js` | A scene as the cells that fill its shapes, for a program that draws solids itself |
| `src/io/scenefiles.js` | A run on those cells as the files ParaView and Tecplot open |
| `src/io/gif.js` | Pictures one after another as an animated GIF |
| `src/ui/scenesave.js` | A run on a scene saved whole: the moving picture, the files, and the size they are kept to |
| `src/ui/sceneeditor.js` | Drawing a scene, in the App designer |
| `python/kompartment/scenes.py` | The reader and the edits again, for a scene written by a program |

**The file.** `scenes` is a list of `{name, shapes}`, and a shape is `{id,
form, at, …}` with the keys `SHAPE_KEYS` lists for its form: a `box` has a
`size`, a `cylinder` a `radius` and a `height`, a `ring` those and its
`inner` radius, an `outline` its `points` and a `height`; `name`, `turn`,
`colour` and `series` are any form's, and `axis` lays a cylinder or a ring
down. Metres, x east, y north, z up; `at` is the centre in plan and the level
of the underside, so every height is upward from `at[2]`. A shape carries
only what is not its default -- no `turn` of nothing, no `axis` of a standing
cylinder, no empty `series` -- because a scene of a repository is thousands of
shapes: 24 scenes of 5,000 shapes at most, an outline of 400 points.

**Stored as read**, as an app is. `readScenes` is the only reader: those keys
and no others, every number within `REACH`, a form it does not know and an
outline of fewer than three points read as nothing, a scene's name made its
own, and ids made unique once the whole scene is read, so that a missing or
repeated one takes the next free `s<n>` and not one a later shape has. Every
edit is `editScenes`: made on that reading and written back whole. Where a
reading puts right what it is given, an *edit* refuses it (`checked`), in a
sentence that says what a shape takes, since an edit is made by somebody who
can be told. The bundled examples' scenes are stored in the form they are
read in, and a test holds them there.

**Three dimensions, whatever is drawn.** A picture is a *view* of the scene
(`VIEWS`: the plan, and the scene from the south and from the east), whole or
cut by a plane across the axis that runs into it. `solidOf` knows two
families: an upright solid standing on its footprint -- a box, a cylinder or a
ring on end, an outline raised -- and a cylinder or a ring lying along a
horizontal axis; `turn` turns either about the vertical through `at`.
`outlineOf` gives what a view shows of one as rings of `[across, up]`, filled
by the even-odd rule, so a bore stays open. Nothing is meshed for a flat
picture. Seen whole, an
upright solid from the side is the rectangle of its width and its height;
cut, the rectangles of its chords (`chords`, by the even-odd rule too, so a
hook-shaped outline is cut in two). A lying cylinder cut beside its axis is
the rectangle of its chord, across it its circle, and at an angle the part of
the ellipse that lies within its length (`clipBetween`). A circle is a polygon
of `CIRCLE_SIDES` (72), the one approximation, and `volumeOf` goes by the
form's own numbers, not the polygon's -- an outline's by the area it is drawn
with (`drawnArea`): one that crosses itself is filled by the even-odd rule,
and the area its corners add up to is the difference of its loops, nothing
for a bow. `pictureOf` puts the outlines in the
order to draw them: seen whole, the farther first; cut, the larger first,
which is barriers inside each other drawn as they are. `frameOf` is the box a
view fills *uncut*, so a picture stays where it is while a cut is moved
through it. No key of the file says which picture is drawn: the picture in
three dimensions reads the same scenes.

**What a shape shows** is its `series`, each `{block}` or `{block, index}` as
a result of an app names one (`readSeriesRef`, 32 at most), *added up*: a
waste form indexed by package, with no package chosen, is every package.
`sceneNuclides` is the nuclides those series are of; `scenePicks` each
shape's positions in the run's outputs for the nuclide chosen (a series of no
nuclide counts whichever is chosen); `sceneValues` the sums at every output
time -- over the shape's volume where the picture is of concentrations -- and
the most any of them comes to, which the scale runs up to.

`matchSeries` in appinputs.js is the lookup under all of that, and under an
app's results. It used to pass over every series of the run for every
reference, which for an app's dozen results is nothing and for a scene of
5,000 shapes against 20,000 series is a hundred million comparisons, in each
of the two passes a picture makes. Now a run's series are filed once by block
(`byBlock`) and, for a block that is asked about with an index, by each index
of each of its lists (`byIndex`); both are cached on the outputs array (a
`WeakMap`, so they go with the run), and a reference is answered from the
shortest list its indices name. What it returns is what the pass returned, in
the same order; a test holds the two to each other and counts the reads.
`shapeProblems` asks what is wrong with every shape of a scene at once, with
the model's blocks by name read once (`blocksByName`) where there is no run
to ask.

**Added up where the run is.** A run on the page keeps every column it is
asked for (`column`), so that a table scrolled does not work a series out
afresh at every row; a scene's shapes asked for every series they add up --
on an assessment every compartment's amount of every nuclide, 72,800 series
and a quarter of a gigabyte, for every run the page held: the run on show, a
run kept, and the same run run again or opened beside it. Where the run can,
a scene asks it for the sums instead (`sums(groups)` on `appResults` and
`appBeside`, `groupSums` in app.js), a group a shape, added up where the run
is: by the worker that holds it (`groupSums` in src/worker/runseries.js),
which reads the engine holding it 8,192 series at a time and lets each batch
go, or works them out of its states in one pass; and kept on the page by the
groups asked for, a hundred kilobytes. Each group is added up in the order it
lists its series, as `shapeValues` adds them, so a picture is the same to the
bit; a run in the page's own thread adds them up there. A run kept beside a
picture set against it is read so too, and a file of the run for ParaView or
Tecplot asks for a group a shape and a variable it writes, those alone
(`variableGroups`), handed over and not kept (`sumsOnce`): a file of every
variable on every shape at every time is many times what a picture reads.
run.js holds the worker's sums to the page's adding up of the same series, to
the bit, read in batches of every size; sceneagainst.js and scenefiles.js draw
a picture and write a file from sums -- the same numbers, the same files --
reading no series. Measured on the assessment run on the C++ engine, its
pictures and Where it goes, its far field in 3D saved three ways, kept, run
again, saved, opened, opened beside and run twice more, by the page from
before this and then by this one, twice each, with a full collection forced
in the page and every worker before each reading: the page's array buffers 22
MB after the first run where they were 259, 73 after the run kept where they
were 546, 82 after Run again where they were 792, and 78 at the end where they
were 788; the tab 0.62 GB after the first run where it was 0.89 and 0.85 at
the end where it was 1.7. Each step that hands the page a run took 1.3 to 1.6
s less. What it costs: a file of the run reads the run again, as a picture of
its shapes keeps no series to write it from -- on the assessment's far field
ParaView took 3.1 s where it took 2.5, Tecplot 2.0 where it took 1.4, the same
files, and the tab peaked at 2.5 to 2.6 GB while they were written where it
reached 2.1 to 2.2.

**One painter.** `paintScene(ctx, w, h, m)` draws on anything shaped like a
canvas's 2D context, and `SvgCanvas` is one, so the picture saved for a
report is the picture on screen (`savePainted`, as a chart's is). It uses
nothing `SvgCanvas` lacks -- no gradient and no clip -- and no transparency
either, though `SvgCanvas` has a canvas's `globalAlpha` for a chart's bands: a
shape that shows nothing is a *wash*, its colour mixed flat into the surface
(`washOf`), and the key's ramp is forty flat steps. `SvgCanvas` gained
`closePath` and `fill('evenodd')` for a shape with a hole in it. `viewport`
fits a frame at one scale both ways -- a picture of something real is not
stretched -- and gives the two ways between metres and pixels; `shapeAt` is
the shape seen at a point, the last one drawn there. `placeLabels` puts a
name where its shape is seen and only where it fits: at the middle
(`labelSpot`, which for a ring is its wall), and otherwise at the nearest
clear place of a grid over the shape's box, clear meaning that nine points of
the words' box are all on this shape and under no other -- the corners alone
let a name lie across a bore. The 400 largest shapes are tried. `footOf` is
the scale bar with the two directions, and the key, on one row or on two.

The colours are the stylesheet's. `sceneColours` reads the tokens off the
element the picture is in, so a picture in an app wearing a style is in that
style's: `--held-1` to `--held-5` for the ramp, the diagram's, and
`--shape-…` for a shape that shows nothing, which every `data-app-theme`
block defines beside its own surface. A test reads each block for them.

**A colour scale of its own.** A Scene part and a Profile part have
`colour_scale`, one of `SCENE_COLOUR_SCALES`: `blue`, the ramp above, or
`green`, `orange` or `grey`, each `--held-<scale>-1` to `-5` in the same five
places of app.css, light and dark (`scaleTokens`, and `SCALE_STOPS` in
holdings.js where the stylesheet gives none). Each is the blue ramp's five
OKLab lightnesses step for step, with as much chroma at each as blue has --
less only where sRGB cannot hold it, orange at its dark end -- in the hue of
the reference palette's orange and green, or in none: one hue from next to
the page to far from it, so a step means as much in each and the lightness,
not the hue, says how much. Matching the share of the most chroma sRGB holds
instead made the green neon, there being far more green than blue to be had
at a high lightness. Not violet, which the time of a peak is in, nor red, which
is more than a run kept. `sceneColours(node, scale)` and
`profileColours(node, scale)` read it, and the views (`colourScale` in their
cfg) read their colours again when it changes; the key, a picture saved and a
moving picture follow, being painted from the same colours. A test reads
every block for every scale, each stepping one way at blue's lightnesses.

**The view.** `SceneView` is what `scenePart` in appwidgets.js builds.
`show(cfg)` takes the shapes, the view, the cut and the run (`{t, outputs,
column}`); `read` works out the nuclides, the picks, the values and the
scale; `sync` brings the strip up to date; `draw` paints at the next frame,
once however often it is asked. What a viewer chooses -- the time by its
number `k`, the nuclide, the scale -- is `state`, which the page keeps by the
part's id (`state.appSession.views`, `ctx.viewOf`) and writes nowhere; the
part's settings say where a picture starts. One scale over the whole run, the
slider over the output times by their order, a run played a step every 90 ms
in 240 steps at most: as on the diagram (*A run on the diagram and the
grid*), and the strip wears that strip's classes. On a page with a Time slider
the time is the page's instead (`cfg.clock`; *One time for a page* under
*Apps on a model*). Two things to keep:

* The slider's handler reads the slider *before* anything else. Stopping a
  run that is being played brings the strip up to date, and that puts the
  slider back at the time on show -- the place the viewer has just dragged it
  away from.
* Labels are placed once for a geometry and a size (`places`): a step of the
  time changes a number, not where it is written, and placing is most of what
  a frame of a large scene costs.

A value that is not a number at the run's first time is taken for a series
still on its way from the worker (`waiting`), and the strip says so.
`scenePartProblem` is what a part says when it cannot show its scene, and
`appOutputBlocks` counts the blocks its shapes name among the app's results.

**The editor** is a mode of the App designer, not a tab of the page. The
toolbar's scene tabs set `view.scene`, and the designer draws
`renderSceneEditor(scene, sceneKit())` where a page's body would be; `kit`
is the designer's own rows and boxes, so the settings on the right are the
settings form's. Every change is one edit of the model, made when a gesture
ends: `kit.edit(label, fn)`, which is the designer's `edit` and so
`modelChanged({ layoutOnly: true, appOnly: true })` -- an undo step named *a
scene: …*, no new revision, no run out of date -- and the tab is drawn again
from the model. While a shape is dragged what is drawn is `live.preview`,
and Esc drops it; a run of arrow presses is one undo step (`coalesce`).
Where the drawing is looked at from, how close, what is selected and which
form is in hand are `st`, the tab's own and saved nowhere.

A form is drawn in plan only, where a drag says its place and its size
across, and lands with the height of the last one (`st.height`); in every
view a shape is moved by its body and sized by the handles on its sides
(`handlesNow`, `resized`), in steps of the round length under ten pixels
(`gridStep`). The frame is fitted once for a scene and a view and then left,
so the drawing does not jump as shapes are added; `fitIfOutside` fits again
only after an edit that puts shapes out of sight -- a row made, a table
applied. A shape that names what the model has not got is drawn dashed, in
the danger colour (`shapeProblems`), and the words are left off a scene of
more than 300 shapes while it is dragged.

**Keys.** The canvas takes focus (`tabIndex`), and a key it acts on it also
takes: `preventDefault`, and for Esc `stopPropagation`, whatever Esc then
does. A box that is read when it is left is read on Enter through `enterTakes`
(keyboard.js), which *takes the key* and leaves the keyboard in the box; so are
the designer's text boxes and the running app's number boxes. A key the page acts on
and does not take is the browser's as well: headless Chrome answers such an
Enter or Esc with a page of its own, the test's tab is then hidden, a hidden
tab is given no animation frames, and a canvas painted on a frame stays
blank. resources/tests/site/README.md has the rest of that.

**In three dimensions** a picture is drawn by the graphics card from the
scene's surfaces, and everything else about it is the flat pictures': the run
read onto the shapes, the strip, and the names and the foot, which
scenepaint.js paints over what the card drew (`paintOver`, with `placeWords`
for the names and three arrows for the directions, `axesOf`). A Scene part
asks for it with `view: '3d'` (`SCENE_SPACE`), `from` -- `[bearing,
elevation]`, or null for `HOME`, 30 and 30 (`readFrom`) -- and `cut_axis`,
`z`, `y` or `x`, with the `cut` the flat views have.

*The surfaces* (scenemesh.js, pure). Every form is a figure raised
(`raisedOf`): a box, a cylinder or a ring on end and an outline are a figure
in plan raised between two levels, a cylinder or a ring lying down a circle
raised along its axis. So one routine makes them all: a wall over each side
of the figure, and the figure at each end. A wall is smooth across a corner
that turns less than 30 degrees and creased at a sharper one, and a crease is
an edge line. The ends are cut into triangles of the figure's own corners
(`earsOf`), and the thing to keep is that **no triangle's side runs past a
corner lying on it**. A corner on the straight between its neighbours is a
corner still; a fan is cut of a figure only where every corner turns; and an
ear is cut only where no other corner is in it or on its sides. A side that
runs past a point is two triangles on one side of it and one on the other,
which the card draws with hairs of the ground showing between them. An
outline that crosses itself is filled as the flat pictures fill it:
`crossingsOf` finds the levels its sides cross at, `fillOf` cuts it into the
strips between them, and its walls are drawn from both sides. Positions are
metres from `origin`, the middle of the scene's box: a card counts in single
precision, seven digits, which at a national grid's coordinates is half a
metre. `sidesFor` gives a circle 72 sides in a scene of up to 300 round
shapes and fewer in a larger one, down to 24. `cutMesh` is the faces a plane
across an axis makes of the shapes (`sectionOf`: the figure itself where the
plane is across the raising, its chords raised where it is along it, and the
circle clipped for a lying cylinder that is turned), the larger shape first.
It cuts the polygons the walls are made of, so a cut face meets its walls
exactly -- and its area is the polygon's, within half a per cent of what a
flat picture, which cuts the circle itself, shows of a round form.

*Where it is seen from* (scenecamera.js, pure). From far away, not from a
point: parallel lines stay parallel, one length is one size wherever it
stands, and the picture from straight above or from level at the south or
the east is the flat view. A *look* is `{bearing, elevation, zoom, pan,
fitted}`. `cameraOf` fits the scene's box as seen from `fitted` -- where the
picture opened, or was last fitted from -- and keeps that scale while it is
turned, so that turning does not make it swell and shrink; it gives
`project`, a point to pixels, and the same as the sixteen numbers of a
`matrix` for the card, which a test holds to each other. `turned` is 0.4
degrees a pixel, `zoomedAbout` keeps what is under the pointer there, and
`panned` moves by what the pointer moved. The light (`lightOf`) is fixed to
the picture, upper left and towards the viewer, not to the scene: a face
goes between `LIGHT_LEAST` (0.7) and full as the scene is turned and never
dark, and `shadeOf` is the shader's arithmetic in the page, for the tests.
`cutPlane` says which side of a cut is taken away: the side the picture
*opens* from, so a cut does not flip as the picture is turned past it.

*The card* (scene3d.js). One WebGL 2 context for the page, on a canvas that
is never in it (`renderer`), because a browser allows a page only so many
and an app may show a scene in several parts. A picture is drawn in the
corner of that surface, which only grows, and copied onto the view's own
canvas (`drawImage`); a picture saved to a file is made the same way at twice
the size, which is why it is the picture on screen. Three things in it are
there for a reason that does not show:

* **A colour is a look-up.** Each corner carries the number of its shape, and
  the colours are a texture with a texel a shape, 1,024 to a row
  (`setLooks`). A step of the time writes four bytes a shape and draws again;
  the triangles stay on the card for as long as their mesh is (`held`). The
  fourth byte is the shape's level, with `MARKED` added where it is pointed
  at or selected.
* **Two faces in one plane** -- a lid flush with what it closes, a layer in
  its rock -- are drawn by a card in stripes of the two. `levelsOf` gives
  every shape a level: one more than the highest among the larger shapes its
  box runs into. A level deeper is brought forward by `LEVEL_STEPS` of the
  smallest steps the depth is told apart by, which settles a face seen square
  on, and set back less by `LEVEL_SLOPE` of the offset every face is given
  for its edges to show, which settles one seen aslant; the triangles are
  kept level by level (`runs`) for that. 127 levels at most, since the
  eighth bit is `MARKED`.
* **Which shape is where** is the scene drawn once more, into a texture of
  its own, with each shape in the colour that is its number (`idsOf`), read
  back whole and kept for as long as the picture stands as it is
  (`SpacePicture.seeing`). `seenIn` is that as look-ups -- the shape at a
  point, and the pixels each shape is seen in -- and `seenParts` what
  `placeWords` places the names by. So the shape under the pointer costs
  nothing, a name is written where its shape is *seen*, and a shape that is
  hidden has none. While a picture is being turned the words are left off
  and nothing is read back (`settle`, 160 ms).

A cut is a fragment thrown away beyond the plane, with `CUT_SLACK` so that a
face lying in the plane is whole or absent and not specks, and the faces of
`cutMesh` drawn over everything where the side that was taken away looks at
the viewer. An edge is a strip of four corners a line, a pixel wide; a marked
shape's edges are drawn again two pixels wide in the selection's colour where
they are seen, and at three tenths through whatever stands in front of them
-- once a pixel, by a count in the stencil, or a corner where three edges
meet would show as a dot.

The card may take its surface away. `webglcontextlost` is answered with
`preventDefault` -- without it the browser never gives the context back --
the views say `SPACE_AWAY` in the picture's place (`paintNote`), and on
`webglcontextrestored` the renderer makes its programs again (`start`) and
every view that waits (`waiting`) draws. Where the browser offers no WebGL 2
`renderer()` is null, a view says `NO_SPACE`, a picture is not saved, and the
flat views are untouched.

*The views.* `SpacePicture` (scenespace.js) is what `SceneView` and the
editor each hold: `of(shapes)` makes the mesh when the shapes change,
`paint` draws and copies, `shapeAt` and `places` are the look-ups. The look
is the view's: a part's is `state.look`, kept with the time and the nuclide
and put back to the part's `from` when that changes, the editor's `st.look`.
What a drag, the wheel, a key and two fingers make of a look are routines
here (`draggedLook`, `wheeledLook`, `keyedLook`, `pinchedLook`), tested
without a page. On a page of an app the wheel is the page's until the picture
has the focus, or Ctrl or ⌘ is held: a picture that took every wheel would
stop the page scrolling under the pointer. The canvas is `role="application"`
with a `tabIndex`, and every key it acts on it takes. In the editor the
fourth view selects and nothing more: forms are drawn in plan, and the arrow
keys, which move a shape in a flat view, turn the scene.

**The run saved whole.** A saved picture is one time of the run. The same
menu saves all of them (`saveRun` in sceneview.js, scenesave.js), two ways
that have nothing in common but the strip that says how far they have come.

*A moving picture* (`animationOf`) is the picture as it stands painted at
each time the play button shows -- `playedSteps` in scenevalues.js is the one
reckoning of both, every time of a run of up to 240 and of a longer one every
so many, with the last: 241 pictures at most -- by `paintAt`, which is the
painting of a saved picture with the time set for it and put back. Two dots a
pixel, as a saved picture, unless that is more than `MOVING_DOTS` (three
million) a picture; each for `PLAY_MS`, the last for a second and a half. It
is a GIF because that is the one moving picture which plays wherever a still
one shows and which needs nothing of the browser to write -- no encoder it
may or may not have. gif.js is the writer, and three things in it are there
for a reason:

* **One list of colours for the run** (`Colours`), chosen from forty of its
  times at most and not from each picture: a list a picture makes a flat
  area flicker as each chooses a slightly other colour for it. Colours are
  counted each as it is, by pixels and not by stretches, up to 32,768 of
  them (past that in bins of eight levels a side), and shared out among 255
  by cutting the box of them at its median, always the box whose colours
  lie furthest from their mean. Pictures of no more than 255 colours keep
  every one; of a drawing with more the flat areas come through as they
  are, since what is rounded off lies along the edges between them.
* **Only what changes is written** (`GifWriter.add`): a picture after the
  first is the box round the pixels that differ from the one before, the
  rest of it see-through (the 256th colour), each left standing for the
  next. A scene's ground, key and names stand still, which is most of it.
* **The end is said a bit wider** where the picture's last run is the one
  that fills the width of the codes. Whoever reads makes a run of the last
  one as of every other, and so reads the end at the wider width; said at
  the old one the file stops a bit short. Nearly always the last byte has
  room for that bit anyway, which is how such a file passes: in a table's
  first two fillings it always has, and of the first twenty thousand lengths
  of one noise it is one, at 8,662 pixels, that a strict reader refuses.
  The reader in test/scenefiles.js is strict, and that length is among its
  cases.

The pictures are made between turns of the page (`breathe`, a message and
not a timer: a page that is not looked at runs its timers once a second, and
240 pictures would take four minutes).

*The scene itself, for a program that draws solids* (`runFile`). Not what is
on show but everything the shapes show: every nuclide and all of them
together (`sceneVariables`: a variable a nuclide, named with its unit, and
the series it needs), at every output time (`variableValues`), over the
shape's volume where the part's **Colours** says so.

The shapes are written as cells (scenecells.js), not as the surfaces the
card draws: a box is one brick, a cylinder a wedge a side about a point on
its axis, a ring a brick a side, an outline a wedge on every triangle of its
figure (`earsOf`, or the bands of `fillOf` where its line crosses itself --
which is why a bow is four wedges, each half cut at the level of the
crossing). A circle is the polygon *as large as it*, its corners a little
outside the circle, so that the cells of a shape come to the shape's volume
whatever the number of sides: 24, fewer as round shapes multiply
(`cellSides`), since every side is a cell and a cell is said again at every
time. Points are the scene's own metres in double, a national grid's to the
last digit, and no point is shared between two shapes. `cellVolume` measures
a cell by its corners in order, above nought the right way round, for the
tests and for anyone who doubts the order.

*For ParaView* (`paraviewFiles`): VTK's XML, a `.vtu` a time and a `.pvd`
that lists them with their times, in an archive with `shapes.csv` and a page
of text. An array is its numbers as bytes in base64 behind a four-byte count
(`format="binary"`, `header_type="UInt32"`), not compressed: the archive
does that. Each grid says the cells again, the format having no way to say
them once for several files, which is what makes this the larger of the two.
A shape that holds nothing of a variable is NaN. **The corners of a wedge
are not in the order VTK's own account of one gives.** They are as a
hexahedron's: the lower face anticlockwise seen from the upper. Written as
the account has it, VTK 9.7 measures every wedge as a volume below nought
(`vtkCellSizeFilter`) and reports it turned inside out (`vtkCellValidator`);
written as here, every cell is valid and the cells of a shape come to its
volume. `vtuSize` is what a grid weighs without writing it, to the byte: the
grid of no cells with the same variables written and weighed, and what the
scene's numbers add to each array.

*For Tecplot* (`tecplotOf`): one text file. The shapes that show something
are a zone a time (`ZONETYPE=FEBRICK`, `DATAPACKING=BLOCK`, the variables
`CELLCENTERED` and all in `DOUBLE`) on one strand with its `SOLUTIONTIME`,
so that Tecplot steps through them as through a solution; every zone after
the first takes the points and the cells from it (`VARSHARELIST`,
`CONNECTIVITYSHAREZONE`), so they are written once. A wedge is a brick with
its third and its sixth corner said twice. The shapes that show nothing are
a zone before them with no time and the variables passive
(`PASSIVEVARLIST`). The format has no NaN, so nothing is 0. A number is
seven digits in the shorter of its two ways of writing -- an inventory of
1.5e15 Bq written out is sixteen characters, and a file is a million
numbers -- and a coordinate twelve digits, a hundredth of a millimetre on a
national grid.

**A file is kept to a size** (`fitRun`): `BYTES_MOST`, 128 MB before it is
packed, since it is made in the page's memory. Every variable at every time
where that fits; fewer of the times where it does not (`stepsWithin`: the
first, every so many, and the last); and where that leaves fewer than
`TIMES_LEAST` (24), the variable on show alone. `TIMES_MOST` (10,000) is
the most times of any file: a time is a file of the archive, which holds
65,535 without the ZIP64 this writer does not produce, and a zone of the
text file. The archive is packed with `inflateLimit: Infinity`: the
allowance `zip` keeps to is that of this page's own reader, which these
files are not for.

**The whole of the run has to be there.** A part reads a run through
`column(i)`, which hands back NaN for a series the worker has not sent yet
and asks for it -- right for a picture, which is drawn again when it comes,
and wrong for a file. `appResults` in app.js therefore gives a part
`ready(indices)` as well: resolved when those series are here
(`ensureColumns`), refused in a sentence where the run on show is no longer
held. While a run is saved the picture and its strip are `inert` (`busy`),
and a run that arrives or a setting that changes under it ends the saving
with a sentence and no file (`still`).

**A scene as a table** is `sceneTable` and `readSceneTable`: tab-separated
rows under a row of column names (`TABLE_COLUMNS`), which is what a
spreadsheet gives copied and takes pasted. Columns in any order and any left
out but `form`; a number with a decimal comma; `shows` as `Waste
[Package=p1]; Backfill`, or as the file's own JSON where a name holds the
cell's punctuation. `setSceneTable` is all or nothing: a table with a row
wrong changes nothing and says what is wrong row by row. It *replaces* the
scene's shapes and numbers them again by row, so it is a way to write a scene
and to change one wholesale, not to change one shape of it.

**Renames follow, and nothing else does.** `eachReference` in apps.js, which
the four walks of *Apps on a model* go through, walks the scenes' series after
the app's parts, so a block renamed or moved and an index or a list renamed
reach what the shapes show with no code of their own. The Python package's
walk does the same (`_each_reference` in apps.py) and so does the Julia
package's (`_app_each_reference` in `julia/src/model/edit_base.jl`), which
knows nothing else of a scene: it carries one through its edits and makes
none. `renameScene` follows into the Scene parts that show it
(`renameAppScene`). A delete is not refused over a scene: the shape says it
shows what is not there, in the editor. `scenes` is in `MODEL_LOOKS`
(changes.js), with the app: no number of the model, so an edit of one puts no
run out of date and a comparison of two versions calls it a look. An export
to Ecolego leaves the scenes out and says how many (`countScenes`).

**Python.** `python/kompartment/scenes.py` is scenes.js function for
function -- the same reading, the same refusals in the same words, the same
file afterwards key for key -- and `Model` has a method for each edit. The
table is not there, and neither is the geometry or the picture: a program has
the shapes themselves, and nothing in the package draws.

**Measured**, in Node, on a scene of 4,951 shapes and a run of 19,800 series
at 400 output times: the scene read, 4 ms; `pictureOf` 25 to 40 ms and
`frameOf` 25; the labels placed, 2 to 4 ms; painted as SVG, 18 to 65 ms; a
thousand `shapeAt`, under 35 ms; `sceneValues`, 41 ms; the nuclides 11 ms and
the picks 2 to 4, each 1.1 to 1.2 s before the series were filed; a Scene
part's check 8 ms, from 1.5 s; the table written in 7.5 ms and read in 15, of
300 kB; one edit, 3 ms. And in a headless Chrome on the same machine, 5,000
upright cylinders in three dimensions: the surfaces made in 140 ms -- 460,000
triangles -- the first picture drawn in 17 ms, the next in 2, and the shapes
read back off a picture of 1,280 by 720 in about 30. The run of the bundled
biosphere model saved from its app, 4 shapes at 400 output times: the moving
picture of the section, 201 pictures of 1,818 by 826 dots, in 7.4 s and
981 kB, and of the scene in three dimensions in 3.7 s; the archive for
ParaView in 0.2 s, 400 grids of 27 cells each, 655 kB packed; the file for
Tecplot in less than a tenth of a second, 611 kB.

**Arrows between the shapes.** A Scene part set to draw them (`arrows`, one
of `SCENE_ARROWS`: none, net, each) asks the page what the run carries between
its shapes (`r.flows(shapes, nuclide, user)` in `appResults`), and the page
asks where the run is held: `sceneFlows` (sim/sceneflows.js) in the worker, by
a message of its own (`scene-flows`, answered with the series transferred, not
copied) -- over a run an engine holds, by the engine (see *Readings an engine
works out*) -- or in the page's thread for a run that is there (`r.local`). It is
the account's arithmetic (sim/flows.js: the algebra evaluated at each output
time, `locator`, `positions`) over the transfers, the sources and the
releases, with each element's two ends looked for among the shapes as
`matchSeries` matches an app's series: by block, and at each index a shape
names, along the dimension that names it. An element from what one shape shows
to what another shows is that pair's, booked to every such pair, so two
shapes that show one block both have its arrows; one with a single end shown
leaves or enters the scene, and names the block or the source at its other
end (`OUTSIDE` for out of the model); one within a shape is none. A release no
transfer carries -- a set of waste packages', a far-field path's -- leaves the
model from the shape that shows it. Decay and ingrowth move nothing from one
place to another and are not there. An arrow that never carries anything is
left out, and so is a transfer that never does from the names on an arrow,
and a unit only such are counted in. What an end holds is counted in as the
run's outputs count it -- `unitAt` (sim/runner.js), the rule `describeEntry`
labels every series by: what its block states, at every index, and where it
states none the unit of the material at the index -- and so as the shapes say
it: in mol where the blocks state mol, though the model's decay unit is Bq. The
diagram's run is counted by the same rule. A series an arrow, of one
nuclide or all of them added up; `FLOWS_MOST` (32 million numbers) refuses a
reading before any series is made.

*One store of readings.* A profile's reading and this one go through one store
in app.js (`READINGS`, `readingOf`, `askReading`, `acceptReading`): a reading a
question -- its kind and the question as JSON -- shared by the parts that ask
it, let go of when the last of them asks for another, kept with the run it is
of, and with `done`, a promise a saving waits on: a moving picture begins only
once its arrows are there, so that every picture of it has them.

*Which arrows there are* (ui/scenearrows.js, `arrowRoutes`) is the run's: one
each way, or one a pair for the net flux, reckoned from the shape first in the
scene, so that it keeps its key while the flux turns and is drawn the other
way round while it is less than nothing; what leaves a shape's edge and what
enters it, one arrow reckoned outwards. *Where each goes* (`placeRoutes`) is
the picture's, kept while the picture stands (`arrowPlaces`, by what the
picture is and which arrows there are), and asked of the `seen(x, y)` a
picture gives of each shape -- the flat painter's `seenOnPicture`, the
renderer's read-back through `SpacePicture.parts` -- so the same code places
arrows on both. Shapes that meet along the straight line between where each
is seen are joined by a short arrow across the middle of the edge they share
(`middleOf`, followed along it), square to whichever of the two shapes' edges
is straighter there (`across`: of 32 points round it, how many a straight edge
would put on the wrong side), which is why a well sunk in a corner of the soil
is entered square through its own side and not slantwise across the corner.
Shapes apart are joined by a quadratic bow to the right, its pull 0.24 of
the distance off the line, from where it leaves the one to where it reaches
the other, found by bisection along it. One each way is set to its right only
once it is placed: set aside first, the line from a shape to one inside it can
miss the one it starts from, and was dropped as hidden. What leaves the scene
goes through an edge with nothing beyond it, straight and facing away from the
middle of what the shapes fill, out of 32 ways tried; from a shape with others
all round it, across as little of them as it can, to where nothing is; and it
is kept on the picture at its longest (`keptInside`). *How wide* is the
time's: `widthOf`, from 1.5 pixels to 10 on the part's own scale up to the
most any arrow carries at any time; nothing now, or no number, is no arrow.
The arrows at a time (`arrowsAt`: the widths, a net arrow turned while it
carries the other way, the thinnest first and the one pointed at last), the
count of those that cannot be drawn (`hiddenOf`), what words keep clear of
(`keptClear`) and what the strip says of an arrow (`arrowText`) are worked
out there too, out of the view, which keeps what is on screen and asks.

*Painted* (`paintArrows`) each as one outline in the ink of the text, edged in
the ground, after the shapes and their outlines and before their words: on a
flat picture by `paintScene` and over one in three dimensions by `paintOver`,
so a picture saved has them; the one pointed at in the colour of a choice.
Names keep clear of where any arrow is drawn at its widest (`avoid` in
`placeWords`), so they do not move as the time does, and go over an arrow
only where their shape has no other room. The key (`arrowKeyOf`) takes its
place at the foot (`footOf`): the keys from the right, the colours' first,
and the scale bar on the lowest row with room. While a picture in three
dimensions is being turned, its arrows and its words wait for it to stand
still, since both are asked of the shapes it shows, which are read back only
then.

**Placing them on hundreds of shapes.** Placing an arrow asks where shapes are
seen at a few hundred points along its ways out. `shapeAt` files a picture's
shapes by place once (`filedOf`: a grid of about as many cells as shapes, each
listing the shapes whose box reaches into it, in the order drawn) and looks at
the few in a point's cell, the last drawn first -- the same shape a look at
every one finds. And whether any shape is seen at a point is one question of
the picture (`seenAt`, from `seenOnPicture` and from a 3D picture's
`seenParts`), where it was a question of every shape, each asking `shapeAt`. On
a plan of 442 shapes and 558 arrows that is 51 ms against 1.5 s, with the same
places. A picture to keep is placed apart from the screen's, so the screen's
stands, but once for all the frames of a moving picture and all the pictures
of a strip (`printPlaces`, `printWords`), which are one picture at other times.

**As large as the shapes make room for.** Widths, heads and short arrows are
in pixels, and on a picture of small shapes -- a caisson 45 by 22 pixels with
walls 1.4 thick -- full-sized arrows bury them. Which arrows a picture draws is
decided arrow by arrow (`chooseRoutes`): one whose shapes are each at least
`LEAST_SHAPE` (12 px) across -- the square root of the box each is seen in, the
smaller of its two (`routeSize`) -- is drawn; one with a shape smaller than
that is left out and counted, and one with a shape hidden from the view is not
drawn either. So a section of caissons in a vault draws the arrows between the
caissons, the vault and the rock, and leaves out those between the small shapes
inside, where a size for the whole picture, from the median of every shape the
arrows join, had left out all of them for the many small ones. Those drawn are
all of one size, as a share of their full one (`arrowFit`): the median, over
the shapes they join, of each one's size across, against `FULL_SHAPE` (80 px) --
lengths, heads, the side an each-way pair is set by, what names keep clear of,
the key's glyph -- so that a width still says how much against another; a
shaft is never thinner than `ARROW_FLOOR`. Where every arrow seen is too small
(`lay.fit` 0) the key to the arrows goes. **Drawn** keeps the largest so many
of those the picture can carry (`arrows_most`, `largestRoutes`), by the most
each carries over the run, so that the same ones are drawn at every time. What
a picture made of its arrows -- how many it draws, and how many are too small,
hidden or not among the largest -- is set on its placing (`arrowTally`), and
the strip says it as soon as a painting finds it (`arrowsState`, compared
before and after `paint`), which in three dimensions is once the picture
stands still.

**Heights drawn longer.** `stretch` on a Scene part draws heights so many times
as long as lengths across, on a picture whose up is the height. A flat one
stretches what `pictureOf` made (`stretchedPicture`, `stretchedFrame` in
`scenegeom.js`) -- the outlines' second coordinate, which carries every form's
shape, a lying cylinder's ellipse included; in three dimensions the camera does
(`cameraOf`'s `stretch`, the height in its projection and the fit of the
scene), so the solids, their cuts and what is seen at each pixel are of the
scene as it is. The scale bar is of lengths across and says the stretch; the
files for ParaView and Tecplot are of the shapes as they are.

**Shapes left out, and seen through.** A Scene part in three dimensions has
`hidden`, the ids of the shapes its picture opens without, and `see_through`,
those it opens seen through, each with 25, 50 or 75 per cent
(`SCENE_SEE_THROUGH`; `readHidden`, `readSeeThrough` in apps.js: an id no
shape has kept and drawing nothing). The renderer is told how much of each
shape it draws by a byte a shape in a texture of its own (`setShown` in
scene3d.js, texture unit 2; `seenByte` in scenespace.js): nought left out,
255 solid, and between, seen through. The face and the edge shaders put a
left-out shape's corners off the picture in every pass -- its faces, its
edges, its cut and the drawing shapes are read off -- so nothing of it is
drawn, found under the pointer or given words, and an arrow to it is one with
a shape hidden: a texel written, not a mesh made again. Where some are seen
through, the solid shapes are drawn first (`uPass` 1), and then those seen
through (`throughs`): each on its own by its stretch of the mesh's triangles
(`spans` in scenemesh.js), the farthest first by the middle of its box, its
far side and then its near one, blended at its byte and leaving the depth the
solids set, so what is behind it is drawn, and the edges after all. That is
right for one solid seen through and near enough for several; an order for
every pixel would cost a drawing surface a pass. Where shapes are read off
(`idsOf`), the solid ones are drawn first, marking a stencil, and those seen
through only where it is unmarked: the pointer finds a solid shape seen
through another, and the one seen through where nothing solid is. `SpacePicture.paint`
takes `hidden` and `through`, and its `standing()` says the bytes, so what is
seen where, the words and the arrows are found again when they change. The
viewer's looks are `state.looks` -- the part's until changed, as the look is,
and the part's again when the part's own change (`looksOf`) or the view is
reset -- from the part's **Shapes** button or a right-click not dragged
(`shapeMenuAt`), both menus of ./sceneshapes.js, which the designer's
**Shapes** row opens on the part's own (`partLooks`, `looksOfPart`). A scene
of more than `LISTED_ALONE` (24) shapes is listed by group (`shapeGroups` in
scenes.js: a name less the number it ends in). The files for ParaView and
Tecplot hold every shape.

**The viewer's cut.** Where a picture is cut is the viewer's too: `state.cut`
(null for whole) and, in three dimensions, `state.cutAxis` -- the part's until
changed, and the part's again when its view, cut or axis change (`cutOf`) or
the view is reset (`home`, which a flat picture has too once its cut has been
moved). `cutNow` and `cutAxisNow` are what everything cut reads: a flat
picture's shapes (`pictureOf`, again only when the cut is another,
`itemsCut`), the plane of one in three dimensions (`plane`), the caption, and
a run being saved, which gives up where the cut moves under it. The strip's
**Cut** chooses whole or an axis (`syncCut`; a flat view's own only) and its
slider takes the cut across `reachOf`, the scene's own reach along the axis,
in a thousand steps, drawn once a frame however fast it moves. Once the picture
has been cut, the slider and the place stay on the strip (`state.cutShown`,
dropped with the part's cut), the slider disabled and the place blank while it
is seen whole, so that going from a cut to whole and back moves nothing on the
strip. The place is written on its own: the list beside it says the axis, and
the slider's `aria-valuetext` says both. The three are `.scene-cut-group`:
`.scene-cut` is the designer's field, and its width and padding would reach
the strip.

**A sub-system as one shape.** A shape's series may name a sub-system by its
path, for what everything in it holds: `matchShapeSeries` (appinputs.js) is
`matchSeries` where a block has the name, and otherwise every series of
`HELD_KINDS` -- compartments, waste packages, a far-field path's whole
inventory -- whose block is inside the path, filed once per run and path. The
scene's readers go through it (`scenePicks`, `sceneNuclides`, the shapes'
problems, the designer's choice, which lists `systemChoices` with the
dimensions what each holds shares). What holds an amount is what the run on
the diagram counts: a waste package's inventories, intact and exposed
(`waste_inventory`), not the series of kind `waste_package`, which is a set's
release. `sceneFlows` books an end to the shapes that show its block and to
those that show a sub-system it is in, each looked up along the block's path,
so what moves inside the sub-system is no arrow. A sample keeps a path it is
asked for as sums (`heldSums`, which the worker hands `runProbabilistic` as
`sums`): in each realisation, what holds an amount inside it added up, one
series for each unit and index of the parts, of kind `system` (`SUMMED_KIND`)
with the path for its block -- not the parts, which for an assessment's vaults
were tens of thousands of series, a gigabyte for ten realisations, refused.
Read in a few hundred at a time (`SUM_BATCH`) and added in double. The engines
make the same sums from the same list -- the names a sample keeps, which the
page sends them as `blocks` -- in their sample runners (`held_sums` in the
Python package's engine/probabilistic.py, the Julia package's, and the C++
engine's probabilistic_run.cpp): the same groups, the same descriptors, the
parts added in the same order from nought, so a sum is the browser's to the bit
wherever its parts are; on a realisation's own times too (`own_times`). The
page sends such a sample to the engine chosen as any other; one that comes back
without a sum of a sub-system named, though something switched on in it holds an
amount (`sumsMissing` in appinputs.js), is drawn in the browser instead, as for
a model that engine does not run (`NotOnThisEngine`): an engine process started
from code that keeps no sums keeps nothing of a path. A picture of
the spread reads a shape standing for the sub-system off those sums, and a
block by its label (`sampleKs` in scenevalues.js); a shape the sample keeps
not all of shows nothing, as before.
A rename of the sub-system follows into the shape: the app's names are
retargeted with `newNameOf`, else where `newSystemOf` moves the name as a
path -- in edit.js, Python's `_retarget_all` and Julia's alike. A file that
lists more than `MAX_SERIES` on a shape is read to the first 32, and the
shape carries the count it listed, not enumerable so never written back
(`listed`), for its problem to say.

**Names beside the shapes.** A shape too small for its name -- a vault four
pixels wide on a plan of a few hundred metres -- had none, and nothing but
pointing at it said which it was. Given the picture's room, `placeWords` puts
the names of up to `MAX_BESIDE` (24) such shapes beside them (`placeBeside`),
the largest first, once every shape large enough has its own: to the right of
the shape, to its left, over it or under it, `BESIDE_GAP` (6 px) off its edge
-- the first of those inside the room whose box is on no shape (nine points of
it, asked of the picture's `seenAt`), on no name put beside another and on no
arrow (`avoid`). The place carries `beside`, the point of the shape's edge, and
`paintWords` draws a thin line in the muted ink from the name's box to it, then
the name in the page's text ink on a halo of the ground: a shape's own ink is
chosen against its colour, and this name is not on it. The name alone, since
what the shape holds is said when it is pointed at. The app's pictures, flat
and in three dimensions, and the editor's drawing give the room; a caller that
gives none has no names beside, as before.

**Where a picture opens.** A Scene or a Profile part with no time of its own
opens at the end of the run, as a page's Time slider does, and with no nuclide
of its own on all of them together where there are several: the first output
time of a run is where nothing has moved yet, and the first nuclide is no more
the one looked for than any other. The strip's sentence takes a row of its own
where the part is too narrow for it beside the controls.

**Pictures for print.** A Scene part's `shows` (one of `SCENE_SHOWS`) says
what its colours are of in time: `time`, what each shape holds at the time on
show; `peak`, the most each shape holds over the run; `peak_time`, the output
time it first holds that most; `times`, a picture at each of the part's
`times` (at most `MAX_SCENE_TIMES`, twelve), side by side. The last three
stand still (`still()`): the strip's slider and play button are put away as
under a page's Time slider, the page's slider does not move them -- and the
designer's note on a Time slider does not count them (`timeNote`) -- and no
moving picture is made of them (`saveRun`; the menu says why). A peak is
`peakOf` (domain/scenevalues.js): the largest number over the times that are
numbers and the first time it is reached, as a Value part's `statistic`
reads `max` and `max_time` -- the largest number, not the largest size, so a
series below nought peaks nearest it. The peaks are on the scale the times
are, up to the most any shape holds at any time, so a picture of peaks and a
picture of a time read on one key. The time of a peak has a scale of its own
(`timeScaleFor`, ui/holdings.js): the run from its first output time to its
last, evenly; or, where the part's scale is logarithmic, by the logarithm
from its first output time after nought, the times before it at the foot
(`before`: the key's `≤`), since a run reported to a million years is read in
decades of time as it is in decades of amount. It is coloured on a ramp of
its own, `--when-1` to `--when-5`: the five lightnesses of the ramp of
amounts in violet, so that a map of when is not read as one of how much,
light to dark on a light ground and the other way on a dark one; the
painter falls back on `WHEN_STOPS`, the light ones. A shape never above
nought has no time of its peak, and is drawn as one that shows nothing of
the nuclide, dashed. The key is told its ends and its ramp (`low`, `top` and
`tints` in `footOf`), as a key of anything but amounts is. On a picture of
peaks each arrow is drawn at the time it carries the most, either way
(`peakStep`; `arrowsAt` takes a time an arrow), and says when; a picture of
when the peaks fall draws none, there being no one time to draw them at, and
does not ask for them.

*A strip of several times* (`paintStrip`) lays its pictures out by
`panelsOf` (ui/scenepaint.js): in as many columns as make each picture
largest for the scene's proportions -- a flat view's frame, 4:3 in three
dimensions -- along a row in the order the times are named and then down, on
whole pixels. The times are the output times nearest those named
(`nearestSteps`), each once; a part that names none it can draw is at the
time on show. Each picture is painted by the routine that paints one at the
time on show (`model` and `paintScene`, or `paintSpace`), `bare` -- no foot,
and its time over it in `PANEL_HEAD` pixels -- at its own output time through
`frameK`, as a picture of a moving one is, and translated to its place; then
`paintFrame` draws one foot under them all, the scale bar, the key and the
key to the arrows, and on a picture to keep the line over the whole. On the
screen each picture's place, time, viewport and arrows are kept (`panels`),
so the pointer finds the picture it is on and the strip says a shape or an
arrow at that picture's time (`hoverK`). In three dimensions the card keeps
the last picture drawn and no other, so the pointer reads nothing off a strip
of several there. A strip is saved as it stands, as SVG, PNG or JPEG -- in
three dimensions PNG or JPEG.

**Coloured by the spread.** A Scene part's `curve` (one of `SCENE_CURVES`)
says what of the run its colours are: `run`, the run at the controls; `mean`
or a percentile (`p5` to `p95`, `CURVE_QUANTILE`) of what each shape holds in
each realisation of the app's sample; or `over`, the chance of holding more
than the part's `limit`, in the unit of the colours. It is read where the
sample is held, as what moves is where the run is: the view asks the page
(`scene` of `appSampleView`, a reading filed with the sample by `readingOf`)
and the worker answers `scene-spread` -- each shape's series added up in each
realisation, a few series at a time (`SPREAD_BATCH`) so that all the nuclides
of a large shape are never held at once, a varied parameter counted at every
time (`addSeries`), divided by the shape's volume for concentrations
(`overVolume`, a division as `shapeValues` makes it), and then one statistic
at each time over the realisations the categories keep (`sampleStatistic` in
sim/spread.js: the sort and the rounding the bands are read with, and
`chanceOver`, above the limit and not at it, of the realisations that ran).
The sum comes first and the statistic after, so the median of a shape of
three blocks is the median of what the three hold together, not the three
medians added up. A shape's series are found in the sample by their labels
(`kOf`); a shape whose series the sample does not keep is not drawn, rather
than drawn as a sum of some of them, and the strip counts them. The answer is
under the sample's id (`PROB_REPLIES`), whatever has run since, and under the
page's key whether it is an answer or a refusal; it is filed with the sample,
for which `acceptReading` draws the app again as it does for the run, and new
categories let go of what was read over the old (`acceptCategories`). The
curves come back on the sample's times and are brought onto the run's
(`onto`), so the strip, the peaks and a strip of several times read them as
they read a run: the peak of a picture of the median is the peak of the
median's curve, which is what a Value part reading `p50` at its peak says --
not the median of the realisations' own peaks. A chance is on a scale from
nought to one whatever the most it comes to (`scaleFor(1, …)`) and said in
percent (`chanceText`); the key, the caption, the strip and a shape pointed at
each say the statistic (`spreadText`, `SPREAD_WORDS`). No arrows are asked
for: what moves is of the run. The files for ParaView and Tecplot hold every
nuclide of the run and are not offered (`saveRun`, and the menu's hint); a
moving picture is, and waits for the spread as it waits for the arrows. A
reading reads at most `SPREAD_MOST` numbers, two hundred million -- 1.6 GB
sent where an engine holds the sample -- and more is refused, the way round
said.

**Set against a run kept.** A Scene part's `against` (one of `SCENE_AGAINST`)
says what its colours are measured from: `none`, nought, the run as it is;
`kept`, a run kept beside this one -- each shape coloured by what it holds in
the run on show less what it holds in that, on a diverging ramp of its own,
`--diff-1` to `--diff-5`: blue where it holds less, grey where as much, red
where more, the ends darker on a light ground and lighter on a dark one, and
the painter falls back on `DIFF_STOPS`. The runs a part can be set against
are the page's runs beside (`appBeside`, handed to the part as `beside`):
this tool's own, kept or opened from a file, once each is in, the latest
last; the strip lists them by name (`againstBox`) and starts on the last
(`againstOf`). An assessment's stored runs are not among them: they are read
only while one is shown on Results, and name their series as the assessment
does. Each run beside has a key of its own for the session (`addBeside`), by
which the viewer's choice is kept. A run is kept from the editor, as before,
or from the app by a button whose `action` is `keep` (`ACTIONS`):
`keepRun({ app: true })` keeps the run at the app's controls -- which
`keepRefusal` refuses from the editor, as a run at other values than the
model holds -- with the controls written into the model it is kept with
(`applyInputs`, as `r.preview.changes` holds them), and where six runs are
held lets go of the oldest the app kept (`oldestAppKept`), since the app has
no list of runs beside to forget one from. Of a part set against a run kept
with none kept, the picture is of the run as it is, and the strip says how
to keep one. A shape's series are found in the run kept by their labels and
units (`keptPicks`, domain/scenevalues.js): a shape any of whose series it
has not got, in the same unit, shows nothing, rather than a difference of
some of them, and the strip counts them, as a picture of a spread does. The
run kept is read at this run's output times (`ontoTimes`): the same numbers
where the times are the same, on a straight line between its own where they
are not, and no number outside its span -- not its end held on, so a run
kept to a thousand years says nothing of this one at a million. A run kept
that counts time in another unit is not set against at all, and the strip
says why. Its series are read as the run's own are (`ensureColumns`, the
`ready` of a run beside), and a picture stands empty until they come
(`waiting`); a moving picture waits for them, as it does for the arrows. Of
peaks, the difference is of the two peaks, each at its own time; of when the
peaks fall, of the two times, with no number where either run's peak is
never above nought (`numberOf`). The scale is the part's own, linear or in
decades (`scaleFor`), a size laid out on it each way from nought
(`positionAcross`, ui/holdings.js): up to the most the difference comes to at any
time, as a run's scale goes up to the most a shape holds; of peaks, up to
that or the most the peaks differ by, whichever is more; of when the peaks
fall, up to the most the times differ by, in the model's time. On decades, a
difference closer to nought than the floor is grey, and the key's title says
how far grey goes. A number carries its sign (`signedText`, a minus and not a
hyphen). The key, the caption, the strip and a shape pointed at say what the
picture is set against (`howRead`, `againstText`): how much more or less a
shape holds than in the run kept, and the two numbers. No arrows are asked
for -- what moves is of one run, and the designer says so where arrows are
chosen -- and the files for ParaView and Tecplot, of one run's every nuclide,
are not offered; a moving picture is. The designer's Against row says whether
a button of the app keeps a run (`againstNote`), and `scenePartProblem`
refuses a difference of anything but the run: a spread less a run kept is no
one thing.

**A map under the plan.** A scene's `map` (`readMap`, domain/scenes.js) is a
picture, `src`, a data URL of one of `MAP_TYPES` -- PNG, JPEG or WebP -- no
longer than `MAP_MOST`, 2 MB; placed by `box`, its edges west, south, east
and north in the scene's metres; and drawn `pale` of the way to the ground,
from nought to `MAP_PALEST`, and in greys where `grey`. It is kept in the
model file, so that a model and its map travel as one, and it is the scene's,
not a part's: every part that shows the scene draws it, as the editor does.
It is drawn under the plan alone (`mapOf` in ui/sceneview.js, `mapNow` in
ui/sceneeditor.js) -- not from the south or the east, where it would lie edge
on, nor in three dimensions, nor in the files of the run. What is drawn is
made once (`mapPicture`, ui/scenemap.js): the picture decoded, held within
`MAP_SIDE` pixels, 2,048, and paled and greyed in its own pixels
(`paleInPlace`) towards the ground of the picture it is under -- a
see-through pixel laid on that ground first -- rather than drawn see-through:
a canvas would, but the picture saved as SVG would then ask for opacity,
which not every reader of SVG honours. The last `HELD` made, four, are kept,
found by the picture itself and how it is drawn: two parts and the editor
showing one scene make it once, a theme changed makes it again on the new
ground, and no key is built of a picture of up to 2 MB at every frame. Until
it is made a picture is drawn without it and again when it is (`mapWaits`,
which a view let go of clears, so that nothing is drawn for it); a picture
saved waits for it (`mapMade`). The painter draws it under everything else
(`paintMap`, ui/scenepaint.js), cut by `mapPart` to the picture's room,
between its head and its foot -- the part of the map within the room, in the
map's pixels and in the picture's -- so a map larger than the scene is never
drawn over the caption, the key or the picture beside it in a strip. As SVG
(`drawImage`, ui/svgcanvas.js) the picture is written once under `<defs>`, as
its canvas gives it in the type it was given in, and each drawing of it is a
nested `<svg>` whose viewBox looks at the part drawn: a strip of twelve holds
the map once, and what lies outside the part is left out by the viewport, not
by a clip. A shape's `hollow` draws it on a flat picture as a band of its
colour (`HOLLOW_BAND`) between two edges, the inside open to what is under
it, and its words on a halo of the ground (`HALO`, `strokeText`); in three
dimensions it is the solid any shape is.

In the editor (`mapSettings`) a picture chosen is made what the file keeps by
`mapFromFile`: kept as it is where it is within `MAP_SIDE` and short enough;
else drawn within `MAP_SIDE` and written in its own type, or where that is too
long as a JPEG at falling qualities (`JPEG_QUALITIES`), its see-through pixels
made white; and refused, in words, where even that is too long, where it is no
picture of `MAP_TYPES`, and where it cannot be read. The first map is laid
across what the plan shows (`mapBoxIn` of `planFrame`), as large as fits with
its proportions kept, half pale; a map replaced keeps its edges, and the
drawing is fitted round the map as well as the shapes (`fittedFrame`), with
less room round it, since it is the ground. How a picture is read, a canvas
made and a file read whole is the page's (`maker`): a test with no page puts
its own on the module, not on the globals, which the tests that wait share
while they run interleaved. A file too long to keep as it is is not read
whole: it is drawn again at once. The Python package reads, edits and writes a
map as the page does (`set_scene_map`), and refuses what the page refuses. The
landscape example's map is as made up as its site:
scripts/gen-kompartment-landscape-map.py draws it from nothing but numbers of
its own -- no survey and no map data -- and puts it in the example, the rest
of the file left as it is; `--check` says whether the example's map is still
the one it draws.

**Not done.** An arrow is what moves at the time on show: nothing draws what
has moved over the whole run, and nothing splits what a shape holds by where
it came from. A picture of peaks has each shape at its own peak, not the
scene at the time it peaks as a whole, and says nothing of how long a shape
stays near its peak. A picture of the spread is a statistic at each time:
nothing draws how a shape's own peak, or the time of it, is spread over the
realisations, and its chance is of being over the limit at a time, not of
ever being over it; nor is a file of the run written of the spread. A run
set against another is set against it by difference and not by ratio, and
not where the two count time in different units, which could be converted;
the difference of two spreads, or of a spread from a run, is not drawn, nor
are the arrows of a difference; an assessment's stored runs are not offered;
and the time of a peak set against another on a scale in decades is grey
within the part's floor, in the model's time, as an amount is. An arrow
is placed on the picture, not in the scene, and goes nowhere a shape is not
seen. A picture is at one scale both ways, so a section two
kilometres long and fifty metres deep is a line: there is no vertical
exaggeration. A shape wholly behind another in a view is chosen from the list
or through a cut. A shape shows blocks, and not what a sub-system or a group
holds in all, which the diagram's `heldUnder` and `heldBy` work out. In three
dimensions a shape is chosen and not drawn or moved, nothing is seen through
-- what is inside shows where a cut opens it -- and the picture is dots, not
SVG. A run is saved as a GIF and not as a film: an MP4 or a WebM would be
smaller and in more colours, and is written by an encoder a browser may or
may not have. The files for ParaView and Tecplot are of what the shapes
hold, not of what moves between them, and the Tecplot file has been read
back by this project's own reader and by no Tecplot: there is none here. A
map is placed by four edges typed in: no world file or georeferenced picture
is read, and a map cannot be turned. It is under the plan alone -- not a
section, nor three dimensions, nor the files of the run -- and no part can
leave it out. The table is the designer's alone, and the Julia package makes
no scene.

test/scenes.js is the reading, every edit and its refusals, the table, the
geometry against cases worked by hand, the numbers of a run, the lookup
against the pass it replaced with its reads counted, the painter on a canvas
and as SVG, the colours in every style of an app, the bundled examples, and
the wiring (*scenes: …*, 36 tests); `test_app_parity.py` makes the same edits
through both packages and compares the files; the Julia package's edit
fixtures carry scenes through the renames of the `apps` case;
resources/tests/site/test-chrome-kompartment-scenes.py draws a scene on the
bundled biosphere model, puts it on the app and runs it.

test/scenes3d.js is what of the picture in three dimensions needs no card
(*scenes in 3D: …*, 19 tests): every form a closed surface of the right
volume, the triangles of a figure with no side past a point, an outline that
crosses itself, a scene far from the origin, the cuts against the flat
pictures' areas, the levels, the camera against its matrix, what a drag, the
wheel, a key and two fingers make of a look, the read-back look-ups on bytes
made by hand, and the wiring. The card's own work is
resources/tests/site/test-chrome-kompartment-scenes-3d.py, which starts a
Chrome that has its graphics card -- the other page tests' Chrome is started
without -- and reads the picture back pixel by pixel: the faces lit as
`shadeOf` says, a flush lid from eighty-four places, the cuts, the marked
edges, 5,000 shapes, the surface taken away and given back, and then the part
and the editor with real presses, the wheel and the keys, on a screen of one
dot a pixel and of two. Two of its places are a hundredth and a thousandth of
a degree off straight above, and are there for `LEVEL_STEPS`: at every other
look tried the slope of the depth alone tells a lid from the face it lies in,
and exactly square on the two are at one depth to the last bit and the later
drawn wins; in between, the lid is lost over most of its face without the
step. One trap it met: a
context asked back (`WEBGL_lose_context.restoreContext`) from inside the
`webglcontextlost` event is refused, since the browser notes that the event
was taken only once every listener has returned, and nothing is restored
then; the test asks a task later.

test/scenefiles.js is the run saved whole (*scene files: …*, 20 tests), and
every file in it is read back by a reader written for the test from the
format's own account, not from the writer: the cells of every form the right
way round and of the form's volume; a `.vtu` by its tags and its base64; the
archive unpacked; a Tecplot file by its keywords, its bricks measured from
its own coordinates; a GIF bit by bit, with the width of its codes kept as
the format says, at every length up to where the codes have grown twice and
about where they grow again; the colours; `fitRun` and the size a file is
kept to, to the byte for a grid; and `animationOf` on a canvas of the test's
own. Ninety-four deliberate breaks of the code under it each fail a test.
Outside the suite the same files were given to others: VTK 9.7 reads every
grid, finds every cell valid and measures the cells of each shape at the
volume the table has; Pillow reads every picture of a GIF as it was given,
with its times, and ffmpeg decodes it without a word. In a browser, the two
page tests above save from the menu with real presses: the 2D one a moving
picture of a flat view, whose pictures are filled as the screen is at their
times on the page's own ground, and a Tecplot file; the 3D one a moving
picture of the scene as it was turned, its first picture a PNG of the same
dot for dot, the archive for ParaView read back to its cells and its numbers
-- the repository at the start holding what the model starts it with, the
rock at the end what the strip says -- and the Tecplot file held against it.
Twenty-one deliberate breaks of the page's saving each fail one of the two.
Three of them passed at first, and what they were is worth knowing: the
painter of a flat picture fills no ground, so the ground of a moving picture
is the colour `animationOf` is handed and nothing else; and a picture in
three dimensions that is painted to keep leaves the card's last picture
twenty pixels lower than the one on screen, under its caption, so
`savePicture` and `saveRun` draw the screen's again when they are done --
without that the pointer finds, close under a shape's upper edge, the shape
above it.

test/sceneflows.js is the reading and the arrows made of it (*scene arrows:
…*, 22 tests): each move's rate against what the run itself reports -- a
transfer's coefficient times its donor, an absolute flux, a source by nuclide
and zone, what goes into a far-field path and its release, a set of waste
packages' release carried on or leaving the model, of a nuclide past the
first and of two sets -- what a shape that shows a block at some of its
indices is reached by, what stays within a shape, two shapes of one block,
the far end of what leaves, the unit -- a nuclide's as the outputs count it
--, a time the model gives no number at, and the limit; the arrows one each
way and net, reckoned from the shape first in the scene; the widths on the
part's scale; where a shape is seen, a sliver included; the arrow across
where two shapes meet, square to the straighter edge -- a well sunk in a
corner of the soil -- the bow between shapes apart, what leaves through a
free edge, and not past a wall however thin, and what leaves from among
others; the line and the outline; the arrows at a time and what the strip
says of each; the painting on a canvas and as SVG, and over a picture in
three dimensions; the foot with its two keys; the names kept clear; and the
wiring. resources/tests/site/test-chrome-kompartment-scene-arrows.py is the
page (33 checks), on the bundled biosphere model and on three boxes written
in the test: the designer's row, the arrows found as a person finds them --
by the ink of the page's text, then pointed at -- each against a run of the
test's own, the picture saved as SVG measured arrow by arrow, the question
held back on its way to the worker, a moving picture waiting for its arrows,
another nuclide's arrows coming while the app's spread is held on its way to
the worker -- an answer about the run on show, not the one going -- a view
from above where two cannot be drawn, the page's Time slider, between boxes
that touch the net flux turning round and one each way, and of two nuclides
on the boxes the one that goes further chosen where its reading is already
held, its arrow placed anew; the 3D one finds them over a picture the
graphics card draws, and the one inside the rock not drawn. Of 115 deliberate
breaks of the reading, the arrows, the painters, the view and the part's
data, every one fails one of these tests but a head a little narrower, which
is the look and not a fault; 26 breaks of the page each fail the page's.
The first draft let 27 of 105 through. Twelve were the view's widths and
words, worked out in the view and so out of reach of the tests in Node: they
are worked out in ui/scenearrows.js now (`arrowsAt`, `hiddenOf`, `keptClear`,
`arrowText`) and tested there. Two were code that changed nothing -- a guard
on an end that no end could fail, and a shape kept out of what lies beyond
its own edge, where it never is -- and are gone. The rest were cases no test
had: a time with no number, a source by nuclide and zone, a release of a
nuclide past the first, the states of a set of waste packages; a sliver found
at its first point and not its middle, a wall too thin to be seen past, a bow
each way not set aside, a short arrow with less shaft than head, a head
longer than its arrow, the ends of a line and of a box measured past them,
and the arrows over a picture in three dimensions. The page's breaks found
two more: an answer about the run on show while another run goes, and the
arrows placed for the last nuclide kept for one that goes elsewhere; and the
model written for the second found the arrows counted in the decay unit where
the blocks state another, as the shapes beside them were not.

test/scenepictures.js is the pictures for print (*scene pictures: …*, 12
tests): a shape's peak in series written by hand -- the largest number and
the first time it is reached, nearest nought where all are below it -- and
the output times nearest those named, each once; the scale of times, evenly
and in decades, the times before its first after nought at its foot; the
columns of a strip against the most room each picture can have; a key of
times told its ends and its colours, and the ramps of times and of
differences against the stylesheet's; the number each shape is drawn by at
the time on show, at its peak and at the time of its peak, and the colour it
is drawn in; what the strip, the caption and the key say, and a shape
pointed at; a strip painted as SVG, each picture's shapes where its own time
puts them, in its place under its time, on one scale with one foot under
them all; an arrow of peaks drawn and said at its own peak, and on a strip
at the time of the picture it is on; and the part's data, the designer's
When row, and a page's Time slider leaving a still part be.
resources/tests/site/test-chrome-kompartment-scene-pictures.py is the page
(44 checks, the spread's among them), on the landscape example's page For a
report and the biosphere example's Through time: the designer's row, each
still part pointed at over a grid of places and every shape's words held
against a run of the test's own, each picture saved as SVG in the colours
that run makes it, the Save menu, a strip in three dimensions drawn by the
graphics card, and the page's slider moving the part at the time on show and
not the one of peaks. Of 51 deliberate breaks of the code under it, 49
failed a test at first. The two that lived were an arrow on a picture of
peaks drawn at the time on show, which no test had drawn at another, and a
strip's pictures drawn over the room left for their times: the room was
measured with the routine that painted them, so the two were wrong together.
A test of each fails them now, the second measured against a viewport of its
own. Of nine breaks of the page's code, the page's test failed seven at first;
the two that lived -- a still part counted among what follows the page's Time
slider, and the times of a strip typed and not kept -- fail checks of the page
now.

test/scenespread.js is the spread on the shapes (*scene spread: …*, 12
tests, with the suite's worker): a shape summed in each realisation first
and a statistic after, number for number against sums made by hand; the
chance of being over a limit, of the realisations that ran, above it and not
at it, a varied parameter counted at every time; the worker reading a sample
of its own over the realisations the categories keep, and refusing what it
cannot; the sum taken a few series at a time and the curves handed over, and
the answer let through to the sample it was asked of and to no other; the
view asking once for each shape, by the sample's own places, and drawing
what comes back on the run's times; what the key, the caption, the strip and
a shape pointed at say, and a chance in percent on a scale from nothing to
certain; why nothing is drawn -- no sample, one of other controls, no limit,
on its way, refused, a series not kept; no arrows and no files of the run;
the part's data, the designer, the (i) and the Guide; and a reading taken
under the sample's own id, whatever has run since it was sampled. The page is
test-chrome-kompartment-scene-pictures.py again, on the biosphere example's
page The spread: the designer's Of and Limit, the spread run with the page's
button, each shape's median, 95th percentile and chance pointed at and held
against a sample drawn in the test with the app's realisations and seed, the
chance saved as SVG, the Save menu, and what the parts say once a control
has moved. Of 74 deliberate breaks of the code under it, 71 failed a test at
first; the three that lived -- the worker taking series the run has not read,
a shape drawn by those of its series the spread keeps where it should show
nothing, and the 95th percentile named short -- each fail a test now. Of nine
breaks of the page's code, the page's test failed six; the three that lived
-- the worker's answer about the spread dropped once another run has begun
(`PROB_REPLIES`), a spread of other controls drawn as if of these, and a limit
typed and not kept -- fail tests in Node now.

test/sceneagainst.js is a run set against a run kept (*scene against: …*,
12 tests): a difference placed either side of nought on each scale, a run
read at another's times, and a shape's series found by name and unit; what
each shape is drawn by and in, at each time, against two runs written by
hand whose series are in different orders; of peaks the two peaks wherever
each falls, of when they fall the two times, and none where a shape never
holds anything; a run kept at other output times, with no number outside
them; what the key, the caption, the strip and a shape pointed at say; why
nothing is set against -- none kept, time counted otherwise, a series not
kept or in another unit, series on their way, a spread; the run chosen on
the strip, or the last; no arrows, no files of the run, and a moving picture
waiting for the run kept; the part's data and its problem; the page keeping
an app's run and handing the runs kept to the parts; the designer, the (i)
and the Guide; and the landscape example's page.
resources/tests/site/test-chrome-kompartment-scene-against.py is the page
(24 checks), on that page: the designer's row and its notes, the parts before
a run is kept and after, the slider moved by the keyboard, every shape
pointed at over a grid of places and held against two runs the test makes of
the model -- as it is, and with the slider's factor written in by
`applyInputs` -- the picture saved as SVG in the colours of its differences,
the Save menu, and a second run kept chosen and then the first again. Of 106
deliberate breaks of the code under it, 94 failed a test at first. One of the
twelve that lived showed a fault: a time the two runs have in common was read
as the far end of a line from the output time before it, and beside a number
many decades larger that end is lost -- 1 after 10²⁰ was read as nought.
`ontoTimes` walks to the time itself now and reads it as it is. Another
changes nothing: where a run has no peak for a shape, its peak is no number,
and so is the difference, with the guard in `numberOf` or without it. The
other ten fail tests added since. Of fifteen breaks of the page's
code, the page's test failed thirteen; the two that lived -- the app drawn
again for a run kept only where it is the one Results shows, and a run kept
with the model at its own values rather than at the app's controls -- fail
tests in Node now.

test/scenemap.js is the map under a plan and the shape drawn as its outline
(*scene map: …*, 11 tests): the map read from a file -- its picture by its
type and length, its edges, how pale, held to its range, and greys only by
true -- and put, changed, copied with its scene and taken away by an edit,
each refusal with it; `hollow` kept through a change of form, a copy and a
row, written in the table and read from it; the part of a map in a room, cut
at each edge, against cases worked by hand; a map's pixels paled towards a
ground, in greys of their lightness, the see-through laid on the ground, every
one opaque; the sizes a picture is kept at and the place a first map is given;
an SVG holding the picture once and a window onto it for each drawing, moved
with its picture, and text's outline under the text; the painter's order --
the map, the grid, the shapes, the words on their halo; the map made once for
the pictures that draw it, from pictures and canvases of the test's own
(`maker`), and one that cannot be read said; a picture chosen kept as it is,
drawn again in its own type, or as a JPEG on white at the first quality that
fits -- and as a JPEG where the browser writes a PNG for the type asked, as
Safari does for a WebP -- and each refusal in its words, from files of the
test's own; a part drawing it under the plan alone, made for the ground it is
drawn on, in its room and in every picture of a strip, once it is made, and a
picture saved waiting for it; the editor's frame fitted round the map on the
plan, with less room round it (`fittedFrame`), and its map drawn under the
plan alone, over the drawing's foot, and again once it is made; the editor's
settings, the (i), the Guide and the limits they say; and the landscape
example's page. `test_app_parity.py`
makes the map's edits and refusals through both packages and compares the
files. resources/tests/site/test-chrome-kompartment-scene-map.py is the page
(41 checks), on that page and in the editor, with pictures of its own made
for it: the map read by the browser's own decoder at every place where it is
of one colour, and each place found on the picture by the shapes' own metres
-- on the screen, in the SVG as the browser draws it, in the first picture of
a moving one and on the dark theme; the window's edges in metres; a section
with no map; a strip holding it once; the editor's settings and every edit
with its Undo; a picture put in its place byte for byte; outlines filled and
hollow again; and a picture made smaller, one kept as a JPEG, and three
refused.

Of 105 deliberate breaks of what it is made of -- 97 of the page's code, one
of its Guide, one of its example and six of the Python package's -- 76 failed
a test in Node or Python at first. Fifteen that lived fail tests added since:
nine were the reading of a picture chosen, which needs a browser to decode and
write it and is run now through `maker` on files, pictures and canvases of the
test's own, Safari's PNG for a WebP among them; one was a map made for a white
ground whatever the part's; and five were the editor's frame round the map,
now `fittedFrame`, and its map under the plan alone, over the drawing's foot
and drawn again once made. The fourteen that still pass in Node are the
editor's settings, which only a page has, and the page's test fails each of
them. Two more, of the editor's frame as `fittedFrame` has it, each fail a
test in Node. Of 45 breaks of the page's code, the page's test failed 36 at
first. The nine that lived each fail a test now, eight of them in Node: a
picture saved, still or moving, before its map is made, and a part or the
editor not drawn again once it is, which a quick computer never shows; a map
read from its foot, which looks the same on the example, whose map is centred
on what the plan shows, so that the room cuts it evenly; a file too long read
whole before it is drawn again, which costs time and changes nothing on the
page; the editor's frame round the map; and the (i)'s topic left out of the
list the tests go through. The ninth, a map made for one ground and drawn on
another, showed a fault in the page's test: written on a computer set dark, it
opened the page dark -- the page follows the system where no theme is chosen
-- so its dark theme changed nothing. It opens the page light now, whatever
the computer is set to, and fails that break. And the first run of the breaks
in Node went past midnight, UTC: from then on every break of a source file
failed the test of the build stamp, which reads the newest file's date in UTC,
whatever the break did, and those breaks were run again with the stamp moved
on.

## Faults found by building

The problem scan builds a `Project`, not the system, so a fault only the
builder can find -- an equation indexed by a list its slot cannot reach --
used to surface only as a failed run: the strip had it, no block did, and it
named the setting by its slot, `Canisters#degradation_rate`. Three changes:

* `BuildError` files a `Block#setting` owner under the block (with `.setting`
  kept) and says slot names in words (`inWords`, `SLOT_WORDS`): *Canisters's
  matrix degradation rate*, and "add 'WT' to the lists Canisters is indexed
  by";
* the build behind the values at the start (`computeStartValues`), which is
  the builder without df/dy and so fails where a run would, hands what it
  caught to `noteBuildProblem`: a `buildProblem`, shown in the strip ("the
  model will not build as it stands") but not refusing Run. `recheckBuild`
  runs it again after every edit, or forgets the fault for a model whose build
  is over `START_BUDGET`, where the run will say it. The build is done in a
  worker of its own (`previewWorker`, the `start-values` and `start-of`
  messages of the simulation worker): the page sends the undo stack's text,
  the worker builds and evaluates and keeps the answer, and the page asks it
  for the blocks it is showing, filling their lines in when the answers come.
  On the largest imported assessment that took a 2.2 s stop off the page after
  every open; on the page, where no worker can be had, it is done as before;
* `marksByName` marks the block that the run's problem or the build's names,
  and `fillSettingsProblems` puts every problem naming a block at the top of
  that block's settings -- filled in place, since a fault can arrive after the
  window was drawn, and at every scan, which comes after an open window has
  been drawn again.

An equation the scan cannot read stops the build as well, which says it in
other words. `noteBuildProblem` keeps nothing while the scan has a problem, so
one mistake is one problem, and gone at the edit that puts it right. What was
found is about the model it was found in: a step of undo looks again as an edit
does (`recheckBuild`, the cost of the build carried over, since it is the same
model but for that step), and a model opened, or applied on the JSON tab,
starts with nothing found (`forgetFindings`).
`test-chrome-kompartment-problems.py` holds it.
