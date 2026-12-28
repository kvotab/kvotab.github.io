# Tests for rtm.html

What each of them is:

- `test-model.js` is the mathematics and needs only Node.
- `test-cases.js` is the mathematics against answers that owe the page nothing (`rtm-cases.js`): formulas, published numbers and PHREEQC, each with how far off the page may be, and each shown to go over that when a single number of its text is a little wrong. It needs only Node. `test-ui-cases.py` is the window that solves them in the reader's browser: as far off there as Node finds them, stopped half way, solved where there is no worker, one opened as a model, the table saved.
- `test-running.js` is one run from its settings to its answer, through the worker's own handler: the solver, the tolerances, the points between the steps, and a run that is cut short, of which what it had handed over is drawn. It needs only Node; `test-ui-running.py` is the same in the page, with the solver's panel, which goes before the text, and *Stop*.
- `test-lanes.js` is many runs of the model shared between several workers (`rtm-lanes.js`), by a clock of its own and workers that do as they are told: when more of them are worth starting, how long is left, Stop, a worker that breaks down, one that never comes up, and a run that none gets through. It needs only Node; `test-ui-lanes.py` is the same in the page, on *Sweeps* and *Uncertainty*: the same numbers to the last bit however many share the runs, what Stop keeps, and a list of values as it is typed.
- `test-account.js` is what is said of a run that is not one to rely on (`rtm-account.js`): matter from nothing, a sum that does not close, pores filled by minerals, why a run came no further -- and that nothing is said of any example. It needs only Node; `test-ui-account.py` is the same in the page, with the window that says how a run was made; and that what a tab has worked out by runs of its own -- a sweep, a fit, an uncertainty, a diagram, a look through PHREEQC -- is saved with its own text and settings after the text has been changed and run again, and says so on the tab.
- `test-hdf5.py` is the file the page writes and needs Node and `h5py`.
- `test-ui.py` is the page and needs the server and browser of `../../rb/tests/README.md`.
- `test-phreeqc.js` is the hand-off to and from PHREEQC, on the page's own PHREEQC (`vendors/phreeqc`, compiled to WebAssembly), in Node.
- `test-phreeqc-ui.py` is that hand-off in the page, with the same server and browser as `test-ui.py`.
- `test-sf-phreeqc.js` is the Simple Functions on PHREEQC (`rtm-sf-phreeqc.js`), on the same PHREEQC, in Node.
- `test-ui-files.js` is the page script's own files (`rtm-ui-core.js` to `rtm-ui.js`) read against the rules they share, and needs only Node.
- `test-edit.js`, `test-link.js`, `test-help-find.js`, `test-library.js`, `test-near.js`, `test-tune.js`, `test-view.js` and `test-words.js` are the rules of the page's aids, which have no page in them (`rtm-edit.js`, `rtm-link.js`, `rtm-help-find.js`, `rtm-library.js`, `rtm-near.js`, `rtm-tune.js`, `rtm-view.js`, `rtm-words.js`), and need only Node.
- `test-offer.js` is the words offered while a model text is typed (`rtm-offer.js`): what may stand where the cursor is, in every section, and what is put in for the letters begun. Every word that the examples use and the page can know is typed again by its first letter and by its first two, and has to be offered; and every value offered for a setting is one the model reads. It needs only Node; `test-ui-offer.py` is the list at the cursor in the page: that Enter is a new line until a word has been gone to, that one undo takes a word back, where the list stands, and what a screen reader is told.
- `test-near.js` is what is said of a fit (`rtm-near.js`), of fits that the worker makes: one that went well, one started a hundred million times too small, a number that nothing measured depends on, two and three that cannot be told apart, one that is over before the first measurement, and a wrong kind of reaction. It needs only Node; `test-ui-fit.py` is the same in the page, with the fits of a visit side by side.
- `test-checks.js` is what is said of a model text, before it is run: everything wrong with one that does not compile (`rtm-problems.js`), and what one that does may not have meant (`rtm-checks.js`), each on its line and each edit offered putting it right -- and not a word of any example. `test-notation.js` is what print and other programs write, as the model text has it (`rtm-notation.js`). Both need only Node; `test-ui-problems.py` is the list under the text in the page, and its buttons.
- `test-templates.js` is the models that *New…* makes (`rtm-templates.js`), each with the answers its boxes begin with and with others, held against what is known of it without the page. It needs only Node; `test-ui-new.py` is the window in the page.
- `test-examples.js` is every number that the examples say of themselves, worked out from the example's own text. It needs only Node.
- `test-help.js` is the Help held against the page: every link, every setting with its unit and its value when left out, every limit it names, and every model text in it, run. It needs only Node; `test-ui-help.py` is the Help in the page, narrow and on paper too.
- `test-beside.js` is two runs set beside each other (`rtm-beside.js`): what differs between their texts and their settings, whatever order the lines are in, in full and in the few words that a chart has room for; which of them are another model; and what a kept run is called. It needs only Node; `test-ui-kept-runs.py` is the kept runs in the page: on the charts, in the window *Kept runs…*, in what is saved and in a report, and there with their numbers when the page is opened again.
- `test-history.js` is the earlier versions of the text, the last run and the runs kept to compare with, in the browser (`rtm-history.js`), on a stand-in for its store. It needs only Node; `test-ui-kept.py` is the page where something is missing or breaks down -- the chart library, a script, the worker, the store -- and with two tabs of one visitor.
- `test-store.js` is all of that forgotten at once (`rtm-store.js`), on a stand-in for a browser, and looks through the page's scripts for a name that something is kept under and that would be missed. It needs only Node; `test-ui-keeps.py` is the window that lists what is kept, and what is left in the browser afterwards: nothing; and how long it stays, as the page says it in each kind of browser: when the browser is asked for its promise to keep it, and that Safari forgets after seven days (its answers are stand-ins).
- `test-work.js` is all of the work as one file (`rtm-work.js`): that what goes in comes out as it was, through the `.zip` that it is, a run of every example among it; that a file which is damaged, or somebody else's making, gives nothing but what it should; and what is taken of one where there is something already. It needs only Node; `test-ui-work.py` is the window in the page, for both ways: a browser that has none of it, one that has work of its own, and files that are not what they should be.
- `test-look.js` is what the charts are drawn with (`rtm-look.js`), measured: every colour's contrast with its ground, how far apart any two are to the usual eye and to one that misses the cones for red or for green, and which colour each species has from chart to chart. It needs only Node.
- `test-ui-charts.py` is how the page's charts are drawn, with the same server and browser as `test-ui.py`: one species one colour from tab to tab and in both themes, the unit on an axis where the model names one, formulas as print has them, numbers written one way, the charts on show drawn again as the page goes to its other theme, and what a first run is shown as: what `<DATA>` has measured ticked, a clock that counts no time on a linear axis.
- `test-figure.js` is a chart as a picture of a size and a type that are chosen (`rtm-figure.js`): what fits in it, what gives way, and the picture's own say of its size. It needs only Node.
- `test-ui-figure.py` is that picture out of the page, as SVG, as PNG and on the clipboard, read again part by part, with the same server and browser as `test-ui.py`.
- `test-names.js` is what every file that the page saves is called, and how each column in it is headed (`rtm-names.js`), the species and quantities of every example among them. It needs only Node.
- `test-ui-saved.py` is that the page goes by it, with the same server and browser as `test-ui.py`: one name for a chart whatever it is saved as, headings that say the thing, its unit, where and when, and one number read out of three tables by what is written over it.
- `test-report.js` is a report of a model (`rtm-report.js`): what a text says as tables, each kind of line it can have; the numbers of a chart cut to what a sheet holds, a row here and there, with what all its headings end in said once; and the document, its figures and tables numbered, in which nothing that a text, a name or a comment holds is read as markup or as style. It needs only Node; `test-ui-report.py` is the window *Report…* in the page: what is offered and ticked, the document held against the run it is of, what is written over it and kept, a short column in the unit of its figures, a text changed since, a sweep of another text, the file with its typeface in it, the print, and a phone. (A cell's middle and a point measured there are one row of a table, of the CSV too: it is proved there.)
- `test-equations.js` is the equations of a model as they are written out (`rtm-equations.js`). Each is worked out here sign by sign as it stands, with numbers of the suite's own for every species, and set beside what the compiled model gives the solver: of every example, of models made for what no example has, and of columns, layers, cylinders, spheres and rock whose water is another one from place to place, where the two come closer the finer the cells are. Then that what is written closes all that it opens, in MathML and in LaTeX, that an equation which goes on in the next line has lost nothing, and which words stand by the sums. It needs only Node; `test-ui-equations.py` is their window in the page.
- `test-ui-aids.py` is those aids in the page -- the row of tabs, Find and Replace, a name changed everywhere, the keys, a model in a link, the menus, the window of the examples and of the reader's own models, the texts put aside, a number of the model on a slider, a part of a chart kept as it is drawn again, what the distances along a column are written in and what the charts along it open on, what a word of the text means, no press lost and nothing typed into nowhere where the page draws something anew meanwhile, and an answer that comes late being of what was asked -- with the same server and browser as `test-ui.py`.
- `test-geometry.js`, `test-grid.js` and `test-column.js` are columns that are not one plane of one material: layers, cylinders and spheres against closed answers, what is said of a grid too coarse for its model, and what the page works out of a column to draw it. They need only Node.
- `test-ui-geometry.py` is those columns in the page, by the shared runner `rtm_parts.py`, with the same server and browser as `test-ui.py`.
- `test-pqmarks.js`, `test-pqwaters.js`, `test-pqcheck.js`, `test-pqlanes.js`, `test-pqview.js`, `test-files.js`, `test-databases.js`, `test-pqbatch.js` and `test-parts.js` are the rules around PHREEQC, files and what the browser keeps, with no page in them. They need only Node; where one asks PHREEQC, it is the page's own copy.
- `test-ui-marks.py`, `test-ui-pqstop.py`, `test-ui-pqslips.py`, `test-ui-pqview.py`, `test-ui-filekinds.py`, `test-ui-early.py`, `test-ui-databases.py`, `test-ui-lastbatch.py` and `test-ui-waters.py` are those in the page, by `rtm_parts.py`, with the same server and browser as `test-ui.py`; `test-ui-offline.py` needs the browser alone, as it serves the site itself (`rtm_net.py`), in order to cut it off. `rtm_between.py` stands between a page and the server for the suites that hold a file back or let it never come.

```sh
node rtm/tests/test-model.js [--verbose]
python3 rtm/tests/test-hdf5.py
python3 rtm/tests/test-ui.py
node rtm/tests/test-phreeqc.js
python3 rtm/tests/test-phreeqc-ui.py
node rtm/tests/test-sf-phreeqc.js
node rtm/tests/test-ui-files.js
node rtm/tests/test-edit.js
node rtm/tests/test-link.js
node rtm/tests/test-help-find.js
node rtm/tests/test-library.js
node rtm/tests/test-near.js
python3 rtm/tests/test-ui-fit.py [words] [doubts] [several] [visit] [phone] [--together N]
node rtm/tests/test-tune.js
node rtm/tests/test-view.js
node rtm/tests/test-words.js
node rtm/tests/test-cases.js [-v] [--numbers]
node rtm/tests/test-running.js [-v]
python3 rtm/tests/test-ui-running.py [panel] [visit] [cut] [--together N]
node rtm/tests/test-lanes.js
python3 rtm/tests/test-ui-lanes.py [same] [stop] [breaks] [uncertainty] [each] [alone] [lists] [--together N]
node rtm/tests/test-account.js [-v]
python3 rtm/tests/test-ui-account.py [nothing] [stopped] [sum] [about] [files] [sweep] [fit] [others] [--together N]
node rtm/tests/test-checks.js [-v]
node rtm/tests/test-notation.js [-v]
python3 rtm/tests/test-ui-problems.py [wrong] [slips] [pasted] [odd] [names] [facts] [lines] [settings] [large] [tolerances] [room] [phone] [--together N]
node rtm/tests/test-templates.js
python3 rtm/tests/test-ui-new.py [window] [each] [aside] [phreeqc] [start] [keys] [phone] [dark] [--together N]
node rtm/tests/test-examples.js [example ...]
node rtm/tests/test-help.js
python3 rtm/tests/test-ui-help.py [contents] [search] [links] [filled] [narrow] [paper] [--together N]
node rtm/tests/test-history.js [-v]
node rtm/tests/test-beside.js [-v]
node rtm/tests/test-offer.js [-v]
python3 rtm/tests/test-ui-offer.py [typing] [aside] [told] [place] [mouse] [phone] [--together N]
python3 rtm/tests/test-ui-kept-runs.py [first] [names] [files] [units] [away] [again] [stop] [fifth] [another] [build] [unkept] [tabs] [phone] [--together N]
python3 rtm/tests/test-ui-kept.py [charts] [missing] [worker] [inline] [slow] [start] [run] [versions] [tabs] [nostore] [leaving] [phone] [--together N]
node rtm/tests/test-geometry.js [-v]
node rtm/tests/test-grid.js [-v]
node rtm/tests/test-column.js [-v]
python3 rtm/tests/test-ui-geometry.py [layers] [round] [fronts] [solid] [beside] [measured] [since] [edge] [coarse] [room] [one] [phone] [--together N]
node rtm/tests/test-pqmarks.js [-v]
node rtm/tests/test-pqwaters.js [-v]
node rtm/tests/test-pqcheck.js [-v]
node rtm/tests/test-pqlanes.js
node rtm/tests/test-pqview.js [-v]
node rtm/tests/test-files.js
node rtm/tests/test-databases.js
node rtm/tests/test-pqbatch.js
node rtm/tests/test-parts.js
python3 rtm/tests/test-ui-marks.py [batch] [again] [solids] [none] [tab] [phone] [--together N]
python3 rtm/tests/test-ui-pqstop.py [--together N]
python3 rtm/tests/test-ui-pqslips.py [--together N]
python3 rtm/tests/test-ui-pqview.py [look] [every] [saved] [inverse] [phone] [light] [--together N]
python3 rtm/tests/test-ui-filekinds.py [--together N]
python3 rtm/tests/test-ui-early.py [--together N]
python3 rtm/tests/test-ui-databases.py [--together N]
python3 rtm/tests/test-ui-lastbatch.py [back] [table] [input] [forget] [after] [tabs] [large] [refused] [lost] [late] [keys] [phone] [light] [--together N]
python3 rtm/tests/test-ui-offline.py [--together N]
node rtm/tests/test-store.js
python3 rtm/tests/test-ui-keeps.py [list] [all] [going_on] [phone] [long] [--together N]
node rtm/tests/test-work.js [-v]
python3 rtm/tests/test-ui-work.py [round] [back] [beside] [some] [unlike] [ways] [without] [batch] [phone] [--together N]
python3 rtm/tests/test-ui-waters.py [example] [names] [warned] [order] [files] [solids] [many] [phone] [--together N]
python3 rtm/tests/test-ui-cases.py [run] [wrong] [stop] [alone] [open] [phone] [--together N]
node rtm/tests/test-look.js [-v]
python3 rtm/tests/test-ui-charts.py [begins] [colours] [tabs] [dark] [units] [numbers] [formulas] [theme]
node rtm/tests/test-figure.js [-v]
python3 rtm/tests/test-ui-figure.py [part ...] [--together N]
node rtm/tests/test-names.js [-v]
python3 rtm/tests/test-ui-saved.py [part ...] [--together N]
node rtm/tests/test-report.js
python3 rtm/tests/test-ui-report.py [whole] [short] [written] [other] [listed] [one_row] [safe] [file] [little] [phone] [--together N]
node rtm/tests/test-equations.js [-v]
python3 rtm/tests/test-ui-equations.py [window] [goes] [latex] [follows] [busy] [inline] [report] [phone] [--together N]
python3 rtm/tests/test-ui-aids.py [tabs] [find] [edit] [keys] [links] [small] [menus] [start] [gallery] [examples] [choices] [times] [mine] [earlier] [tune] [view] [axes] [along] [words] [press] [late] [phreeqc]
```

Each exits 0 when every check passes. The browser tests expect the server on 8765 and Chrome on 9222. When another session has those, start yours on other ports and name them: `RTM_HTTP_PORT=8811 RTM_CDP_PORT=9311 python3 …`. Two runs at once need a server port each: what the page keeps, the browser keeps by the address, so that two runs at one address clear and read each other's. And start their Chrome with `--disable-renderer-backgrounding --disable-background-timer-throttling`: without them every tab but the one in front is held back. On a busy machine `RTM_PATIENCE=3` makes every pause of `test-ui.py` and `test-phreeqc-ui.py`, and the limit of every wait, three times as long; `test-ui-aids.py` has `RTM_WAIT`, the seconds it waits at most. `test-ui.py` is run whole, or in order: some of its sections go on from what the one before left chosen.

## What test-ui-files.js checks

The page script is some thirty files, loaded one after another by rtm.html, that
share one object, `RtmUI`. `rtm-ui-core.js` lists them at its top and says how
a file gets at another's names: those of a file before it, it takes from `ui`
by name at its top, under a comment naming the file; those of a file after it,
it reads as `ui.name` where it uses them; what it gives the others, it gives at
its end; and what changes and is shared is a field of `state`, because a name
taken from `ui` is the value it had when the file loaded.

A name used in one file and declared in another is no error until the line
runs, and then it is a `ReferenceError` in the middle of whatever the reader
was doing. So the files are read, not run, and checked to keep to the rules:
rtm.html loads each once, stamped, in the order `rtm-ui-core.js` lists; each is
one function in strict mode; what is taken at a top is given by the file named
over it, which is loaded before; what is read as `ui.name` is given by a later
file and read inside a function, not while the files load; `ui` is written
nowhere but at a file's end; nothing is taken, given or declared at a file's
top that nothing uses; a name given or taken is never assigned again; no name
is used that the file neither declares nor takes, but the language's, the
browser's and the other scripts' own, which the test lists, each under the
script that holds it; and every action in the markup (`data-on-click="rtm:…"`)
is registered by one file, and every one registered is asked for.

The checks themselves are `../../resources/tests/ui-files.js`, which ensdf.html's files, made
the same way, are checked by too (`../../ensdf/tests/test-ui-files.js`); this test gives
it what is rtm.html's own: the page, the files' names, `RtmUI`, the actions'
prefix and the names the files may use.

All but the first few of these need the files parsed. Node carries a parser
(acorn) and lends it when started with `--expose-internals`, so the test starts
itself again that way; an `acorn` that Node finds installed is used before
that. With neither, those checks are skipped and the last line says how many.
The scopes are worked out by function, a block's `let` counting for the whole
function it is in, which is enough to tell a name that is nowhere from one
that is somewhere: on the seventeen files there were when that was tried, it
finds the same outside names as eslint-scope. Each rule was broken on purpose once, in a copy, in 32 ways --
a tag taken out, two in the other order, a later file read while the files
load, a name used and not taken, one left behind at a file's top, an action
registered twice -- and each made the test fail and say which.

## What test-phreeqc.js and test-phreeqc-ui.py check

The hand-off is `rtm/js/rtm-phreeqc.js`, with PHREEQC passed in as an engine. In the page, the engine is IPhreeqc compiled to WebAssembly (`rtm-phreeqc-engine.js`, run by `rtm-phreeqc-worker.js`). The tests check it against what has to be true, not against stored numbers:

- **A water as a model** (an illustrative groundwater, round numbers) compiles, and rtm.html's own speciation, from the conditional constants alone, lands on PHREEQC's molalities to 1e-8 (2.4e-10 measured). The database's log K, worked back from PHREEQC's activities, is phreeqc.dat's own (10.329 for HCO3-).
- **A run of that model read back through PHREEQC** starts at exactly the water's pH and calcite saturation. With 1.5 mM HCl added, it ends where PHREEQC adding the same acid by itself ends: pH within 3e-4, calcite SI within 6e-4.
- **With 0.4 mol/kgw of salt added instead**, the conditional constants go wrong, and the drift of the activity coefficients says so: 0.48 in log K.
- **Without a water**, the temperature is read from the top of the model text. A water PHREEQC refuses is reported, and the look goes on without it.
- **Every stored time of every cell** (`times: 0`): a column of 80 cells read at its 2,003 stored times, 160,240 waters, with PHREEQC's answer for one water standing in for each; the report's ranges over them, which were the waters spread into one call and ran past the stack at some 125,000.
- **The built-in model:** the seven species PHREEQC knows are counted; the hydrated electron, the radicals and the surface sites are not; the missing counter-ion is noticed.
- **Activity coefficients that follow the ionic strength** (`ACTIVITY = debye-huckel`): the database's `-gamma` is read (Ca+2: 5 and 0.165), and a database with LLNL's activity model is refused. The text has the water's `TEMPERATURE`, the water in its relations and the database's own log K. Its start, from the page's own activity coefficients, lands on PHREEQC's molalities (5.6e-12; 9.1e-10 while A and B were pure water's, see below). With 0.4 mol/kgw of NaCl added, every species ends within 1e-5 (3.1e-7 measured) of what PHREEQC alone finds; with the constants fixed at the start, MgSO4 ends 89 % off. The PHREEQC tab then says PHREEQC's activity coefficients moved by 0.48 in log K and the model's own stayed within 1e-6 (7e-15) of them. PHREEQC alone also moves the valence states, which the model never does, so the redox species are left out of that comparison: with acid it re-equilibrates a little carbon, 5e-5, whatever the tolerance.
- **Phases kept at saturation**: a phase's reaction is read from the database's PHASES, and the input's EQUILIBRIUM_PHASES with their SI. Phases are refused unless the relations are held exactly. Calcite and a CO2(g) pressure become minerals and pyrite is not carried (it dissolves with electrons); the start, the amounts included, lands on what PHREEQC left (1.4e-9). With acid in, every species and the calcite left end within 1e-4 of PHREEQC with the same phases (2e-5 measured: PHREEQC leaves CO2(g) about 3e-5 off its SI, which the model then holds). The PHREEQC tab finds the water at saturation with calcite and at that CO2 pressure wherever there is any. Comparisons with PHREEQC alone leave out every species of an element kept in more than one valence state, and the redox species, since PHREEQC alone moves electrons between them.
- **The water held exactly** (`EQUILIBRATE = always`, no `kf`): its start, read from the logarithms and totals the solver keeps, lands on PHREEQC's molalities as closely (2.4e-10). With the same acid it ends 7e-5 in pH from PHREEQC alone, where the fast pairs end 3.3e-4 from it. Exactly and as pairs at once is refused.
- **A reactive column against PHREEQC's own TRANSPORT**: acid entering a water at saturation with calcite, 40 cells at a Peclet number of 40 for two pore volumes. PHREEQC runs TRANSPORT; the page runs the model it writes (activities following, relations held, calcite kept at saturation, limited advection). Read PHREEQC's way (its cell is the downstream face half a shift later), the effluent agrees to 0.009 in pH and 0.026 mM in calcium over the whole run, the calcite left to 0.45 %, and the front to a cell (on 80 cells, measured once: 0.002, 0.008 mM and 0.25 %). The engine is loaded afresh first: TRANSPORT applies every reactant numbered as a cell, and a REACTION 1 left from a test above had put acid into cell 1 at every shift.
- **Calcite formed where two saturated waters mix, against PHREEQC's TRANSPORT** (4b): a sodium bicarbonate water flowing into a calcium chloride one, each settled with calcite in PHREEQC and with none of it, one pore volume over 0.1 m at a dispersivity of 2.5 mm, on 40 and on 80 cells. Mixed, the two are supersaturated; calcite forms where they meet, most where the inflow first meets the column and more there as the column's calcium disperses back to it. Every cell's "precipitates" starts at -2e-9 and fires in the run (62 events on 40 cells, 80 on 80), and the run itself holds the calcite, 6.7e-3 mol/kgw in the first cell on 80 cells. The column's calcite is within 2.2 % of PHREEQC's at a quarter, half and all of the pore volume on 40 cells and within 0.35 % on 80; within 2.5 mm of the inlet the page has 80 % more on 40 cells and 8 % more on 80 (1.7 % on 160, measured once, the column the same to 0.1 %): PHREEQC's first cell takes the inflow whole at every shift and the page's mixes it in, and the two meet as the cells are refined, the page from above and PHREEQC from below, the page nearer at each. With the events watched past saturation by 1e-12, PHREEQC's waters, a few parts in 1e12 over, started every "precipitates" crossed: no event, no calcite in the run, the column 31 % short at the end and none within 2.5 mm, what was shown being each water's calcite read back. `MINERALS = complementarity` gives the same numbers as the events, to the digits shown.
- **A mineral dissolving at a rate against PHREEQC's KINETICS**: calcite into an undersaturated water at k(1 − SR), PHREEQC with a RATES block, the page with `SR(Calcite)` from `<PHASES>` (log K PHREEQC gives at the temperature). The way to saturation agrees at 100 s to 10,000 s, calcium to 1.3e-5 and pH to 2.3e-6.
- **An exchanger**: Example 11's column water with an `EXCHANGE` of 1.1 mmol/kgw loaded from it. The hand-off writes `X- exchanger` and the species PHREEQC put on it, with the database's `-gamma` when the activity coefficients follow (none when conditional), and the page's start is PHREEQC's exchanger to 6.7e-16. Not held exactly, the exchanger is not carried and the report says so. Then Example 11 itself: CaCl2 through 40 cells for three pore volumes, PHREEQC's TRANSPORT against the page's model of the water (limited advection), read as in the calcite column. The effluent agrees to 0.022 mM in Na, 0.033 in K (peaking at 1.115), 0.017 in Ca and 0.005 in Cl (on 80 cells, measured once: 0.016, 0.017, 0.007, 0.001). The PHREEQC tab loads PHREEQC's exchanger from each water of a run at the run's capacity, and the run's fractions are within 6.8e-9 of it over 150 waters.

  These found that a BASIC `FOR` over an empty range, as `SYS("ex")` gives for a water with no exchanger, spoils the WebAssembly PHREEQC's memory: a later load of the database failed with "memory access out of bounds", three tests on. The punch block jumps the loop when there is nothing to loop over.
- **Redox**: the groundwater, given as an analysis at pe −3, is written as PHREEQC's next step: its couples on one pe (−2.946), sulfide, methane, H2 and Fe(3) tied to the electron with the database's log K at 15 °C, and the page's start is that water to 1e-8 (9e-10 measured) and its pe to 1e-9, in both activity modes. A water given sulfate and sulfide, Fe(2) and Fe(3) at pe 4 settles at pe −3.42, as PHREEQC's next step has it. Held as fast pairs, no couple is tied. Oxygen fed into the groundwater at 1e-8 mol/kgw/s against PHREEQC adding the same in REACTION: through the iron's equivalence point (where the pe jumps from 1 to 10) and past it, every species above 1e-12 within 1e-4 (5.9e-5 measured, Fe+2 at the point itself) and the pe within 1e-4 (2.6e-5). The PHREEQC tab on that run gives each water its pe, with C, Fe and S each one total, and PHREEQC shares the valence states out as the run has them, to 4e-10. Then a pyrite column: oxygenated water into an aquifer with pyrite, calcite and goethite (20 cells, 30 shifts), PHREEQC's TRANSPORT against the page's model of the column water (floor 0, so that oxygen has a species to arrive as): the effluent within 0.0011 in pH, 0.0016 in pe, 1.5e-6 mol/kgw in sulfate and 6e-10 in iron, the pyrite gone from the same 12 cells and 3.4 % less of it left. On 40 cells PHREEQC itself fails ("S has not converged").
- **A surface** (`SURFACE` with `-no_edl`): PHREEQC's Example 8 water, zinc on hydrous ferric oxide's strong and weak sites. The hand-off writes the bare sites and the species PHREEQC put on them as `surface` species, grouped by site in the order the input lists them, with the database's log K (conditional in the other mode), and the page's start is PHREEQC's surface to 1e-8 (1.5e-9 measured; 2.3e-10 conditional: the relations take the database's log K, not one read back off the water, so PHREEQC's own convergence shows). Not held exactly, the surface is not carried and the report says why. Then zinc, 0.1 mmol/kgw in 10 of NaCl at pH 6.5, into 40 cells of the same sites loaded from that water without the zinc, for three pore volumes against PHREEQC's TRANSPORT: the effluent within 0.34 µmol/kgw of zinc and 0.0094 in pH (on 20 cells, measured once: 2.7 and 0.078, all in the front), and after three pore volumes 0.002 µmol/kgw and 5e-5. NaCl, not Example 8's NaNO3: PHREEQC's every reaction step puts the nitrate on one pe with a trace of N2 and O2, which takes protons, and a model whose valence states are kept apart then sits 5e-5 mmol/kgw of zinc off on the plateau; held at one pe (the default) it does not. The PHREEQC tab loads PHREEQC's surface from each water of a run with the run's sites, without electrostatics, and the run's fractions are within 4.7e-9 of it over 150 waters.
- **The double layer** (`SURFACE` as PHREEQC has it by default): Example 8 itself. The hand-off writes `Hfo_psi potential area=600 grams=0.09` at PHREEQC's potential (9.094343 mV), and the page's start is PHREEQC's water, surface and potential to 1e-8 (1.7e-9 measured; 2.3e-10 conditional, `TEMPERATURE` written for the double layer without `ACTIVITY`). A surface whose site has no underscore (since 2026-11-17; the tests' own Fhy, its site FhyOH, zinc on it): named as PHREEQC names it, Fhy, the whole of the site's first element, its double layer written `Fhy_psi` and its species under the surface's name, `Fhy_OH`, `Fhy_OZn+`, the report naming them; the start PHREEQC's to 8.3e-9, the potential 102.244436 mV as PHREEQC's; with `-no_edl` the names as PHREEQC writes them, the start 1.4e-14. The PHREEQC tab on a run of it with acid coming in reads the surface back under PHREEQC's names: the fractions within 9e-10 of what PHREEQC loads from each water, the potential within 8e-8 mV. Until then such a surface lost its double layer silently: PHREEQC's Example 14 started at pH 7.80 where PHREEQC's water is at 7.05. PHREEQC's constants are its own, F 96493.5, R 8.31470 and eps0 8.854e-12 (`global_structures.h`), older than CODATA's: with CODATA's the start was 4.7e-5 off, and PHREEQC's `EDL("psi")` is reported with the same F and R. Sites given as `sites=` and loaded from PHREEQC's first water (in NaCl, so that no redox couple moves its reaction step's pH), the potential with them, then the whole speciated: PHREEQC's `-equilibrate` and its reaction step, to 2e-9. The zinc column with the double layer, 40 cells against TRANSPORT: within 0.34 µmol/kgw of zinc and 0.011 in pH, the plateau at pH 6.02 (5.96 without the layer). The PHREEQC tab loads the surface with its double layer, area and grams from the model's potential, and finds the run's fractions within 4.7e-9 and its potential within 4.6e-12 V.
- **SIT** (`ACTIVITY = sit`, `<SIT>`): always on phreeqc.dat with a SIT block of made-up coefficients put in front (PHREEQC reads a database to its first `END`, and phreeqc.dat has one at line 1909: a block appended after it is never read, which is how an early run of this test compared SIT with PHREEQC's Debye-Hueckel and found 0.15 in log gamma; the page's reader now stops there too); and on PHREEQC's own sit.dat (ThermoChimie v12a, never shipped) where it is on this machine, `~/.cache/kvotab-phreeqc/obj/database/sit.dat` from the PHREEQC build or `RTM_SIT_DAT`, skipped otherwise. `KNOBS -convergence_tolerance 1e-14` (1e-12 for TRANSPORT, which does not settle every shift closer): by default PHREEQC's SIT stops at 1e-7 in log gamma. PHREEQC's SIT takes its A at the a(H2O) a calculation starts from (sit.cpp's PTEMP_SIT caches it once a calculation, at calc_rho_0's ah2o_x): 1 for an initial solution, and for a reaction step that of the water it starts from (step.cpp sets ah2o_x from it). The page's A is the water's own (since 2026-11-08; it was at a(H2O) = 1, PHREEQC's initial solutions), so each water here goes through two steps of nothing, `MIX 1` of solution 1 alone, the second starting from the a(H2O) the first gave. The page's coefficients and water activity at PHREEQC's molalities are then PHREEQC's to 6.7e-16 and 1.9e-15 at I = 1.7 (sit.dat: 1 mol/kgw NaCl at 15 C, U(6) carbonate in 3 mol/kgw NaCl, 0.5 mol/kgw NaCl at 60 C, to 4e-15, 5.5e-14 and 2.2e-16, the U(6) water with 20 pairs where its initial solution had 14, the steps having put every couple on one pe). Against the initial solution they are A's part apart, z^2 D (A - A(1)): 3.6e-8 in log gamma for Ca+2, the rest within 6e-16. At 150 C, on the vapour pressure: 1.5e-5 from the initial solution, and 8.8e-12 after the two steps, all of it A at the pressure the hand-off writes, PHREEQC's after the second step, 7e-8 atm above the one that step started at (PHREEQC keeps the highest pressure a water reaches, p_sat a(H2O), and the step takes A at its start): at that pressure 5.3e-16. A third step does not settle it, and a fourth fails to converge at 1e-14. The Jacobian there on the vapour pressure (1 atm given) and above it (10 atm), not at PHREEQC's own pressure, a hair above the vapour pressure, where a difference straddles the corner. The hand-off writes `ACTIVITY = sit`, no a or b, and the database's coefficients between the species written at the water's temperature (`sitParam`, PHREEQC's `calc_sit_param`); the start lands on PHREEQC's molalities to 1e-13 (sit.dat 1.8e-14, 1.1e-13, 9.8e-15; 3.6e-11 at 150 C). The PHREEQC tab on a run adding 1 mol/kgw of salt: PHREEQC's coefficients move 0.15 in log K and the model's own stay within 1.3e-7 of them, all of it A, the tab's waters being initial solutions (3e-14 while the page's A was at a(H2O) = 1). An exchanger in a saline water: its species without a or b, taking their ions' coefficients, the start PHREEQC's exchanger to 1.9e-8. Brine (2 mol/kgw NaCl) into fresh water over calcite, 40 cells, three pore volumes, against TRANSPORT: the effluent within 0.016 in pH and 5 umol/kgw of Ca where the front passes, and at the end pH 8.4903 (sit.dat: 8.2384) within 1e-5. The pyrite column in 0.5 mol/kgw NaCl under SIT: pH 0.0014, pe 0.0019, sulfate 1.5 umol/kgw, the pyrite gone from the same 12 cells, in 3.6 s (the full speciation of every cell took 30 s: the reduced one with V's sums, see test-model.js).
- **A gas phase** (`GAS_PHASE`): ideal gases on phreeqc.dat with the gases' `-T_c`, `-P_c` and `-Omega` and the species' `-Vm` taken out (PHREEQC then holds them ideal and moves no log K with pressure), real ones on phreeqc.dat as it is (Peng and Robinson). Reading: a GAS_PHASE as PHREEQC reads one (fixed pressure by default, -pressure and -volume 1 unless given), a phase's critical constants, GAS_BINARY_PARAMETERS and PHREEQC's own k for water vapour where none is given (calc_gas_binary_parameter). A bubble of ideal gases at 1.1 atm: the start PHREEQC's to 2.8e-10, CO2 added as REACTION adds it to 5e-10 in pH (the water at the bubble's pressure for A and B, as PHREEQC puts it). Real gases at 10 atm: the page's phi and molar volume at PHREEQC's composition (PR_PHI, GAS_VM) PHREEQC's to 4e-15, the start 1.2e-9, CO2 added 8e-9 in pH; the bubble's CO2 2.7e-6 off, PHREEQC's mass of water losing what the CO2 hydrates (the page's kilogram does not). A fixed volume: the start PHREEQC's to 3e-12 ideal and real, no `PRESSURE` written, the water at the gas phase's pressure as it goes, as PHREEQC puts it; with CO2 added, A, B and, with molar volumes, log K follow the pressure in the run as in PHREEQC: 2e-5 in pH ideal (0.76 to 1.13 atm), 7.7e-8 real (17 to 20 atm; held at the start's pressure, as the page did until 2026-11-17, 4.3e-4: CO2's dlogK/dP is about 6e-4 per atm). CO2 into a closed volume at 80 C (0.5 L, Peng and Robinson, 12 mol in steps) to hundreds of atmospheres, against PHREEQC's steps: pH, the totals and the gases, and CO2's dimer, (CO2)2, which the water starts with at none (below the 1e-30 MOL gives), written as what the path brings goes into it. A bubble forming: PHREEQC keeps 1e-25 mol of a gas phase that is not there (MIN_TOTAL), so a bubble is more than 1e-20; the page's event falls between PHREEQC's last step without and first with, the waters within 1e-7 in pH (1e-8 per mmol of CO2, PHREEQC's water mass again). The PHREEQC tab: the run's partial pressures (fugacities for real gases, from the model's own Peng-Robinson) against 10^SI within 1.3e-7 in log.
- **The temperature** (`dH=`, `analytic=`, `TEMPERATURE` a parameter or a table read at the clock): every reaction of phreeqc.dat (368: species, phases, exchange and surface species) has, from its terms as the page reads them (`log_k`, `delta_h` with its unit, `-analytic`, PHREEQC's option prefixes and named expressions), PHREEQC's `LK_SPECIES` / `LK_PHASE` at 0.01, 10, 25, 50, 75 and 90 C to 5.7e-14; reading them found the page's reader taking `Willemite 289` for no phase, so that Willemite's log K went to Sphalerite (a phase's name is the first word of its line, as PHREEQC's read_phases takes it). Calcite and gypsum heated from 25 to 90 C along a table read at the clock, against REACTION_TEMPERATURE in 14 steps: while there is gypsum, log m(H+) 2e-8, Ca 1.2e-7, the minerals 2.8e-7 mol/kgw; the gypsum goes over to anhydrite at 54.3847593 C where PHREEQC's SI(anhydrite) crosses zero at 54.3847595 (bisection); with anhydrite 3.6e-7, 2.6e-6 and 3.4e-6, PHREEQC's kilogram of water 173 ppm heavier for the gypsum's water of hydration. A column of 20 cells held at 10 to 70 C (`TEMPERATURE = Tc`) taking a water of pH 6 over calcite for four pore volumes, against TRANSPORT with `-thermal_diffusion 1e30 0`, which holds each cell at its solution's temperature (step.cpp moves a cell's temperature by 1/tempr of the difference each step); a REACTION_TEMPERATURE 1 left from the batch would be applied to cell 1, so PHREEQC is loaded afresh first. The effluent within 0.003 in pH and 0.015 mmol/kgw in Ca; at the end each cell, the inflow at calcite saturation at its own temperature (the conservative parts of the water are the inflow's everywhere), within 6.6e-6 in pH and 9.4e-6 in Ca: PHREEQC's TRANSPORT is its own batch steady state to every digit, and the page is off by PHREEQC's kilogram of water (calcite and CO2 take water) and, in a temperature gradient, by the limited scheme limiting each species' slope on its own (2e-5 in a cell's Na total; none with upwinding or without the gradient).
- **Solid solutions** (`SOLID_SOLUTIONS`): aragonite and strontianite, phreeqc.dat's, in a water of 3 mmol/kgw Ca and 0.5 Sr. Reading: `-comp1` and `-comp2` first, the options by PHREEQC's prefix rule, and `-tempc` (and `-temp`) as degrees above 25 C: PHREEQC's read_solid_solutions adds 298.15 to them, and the hand-off writes the temperature PHREEQC used. The model written from the water starts on PHREEQC's water and solid to 7.6e-11, ideal and in each of the ten forms PHREEQC takes Guggenheim's parameters in (ss_calc_a0_a1: `-Gugg_nondimensional`, `-Gugg_kJ`, activity and distribution coefficients, a miscibility or spinodal gap, a critical or alyotropic point, Thompson and Waldbaum, Margules), below the gap (2.5e-10), inside it and above it (2e-10), and given at 50 C by `-tempc 25`, at 310 K by `-tempk`, and in a water at 50 C (2.7e-10). That needs the gap where PHREEQC's solve_misc stops, at 1e-6 in the activities: taken on to round-off, the Thompson and Margules starts were 3e-7 and 1.1e-6 off, so the page does that only where the temperature goes with time (see test-model.js). Strontianite added as REACTION adds it, 0.2 mmol at a time to 6: the solid's x_Sr within 3.9e-7 (ideal) and 1.8e-6 (binary), pH 4.9e-6 and 1.1e-6, PHREEQC's kilogram of water growing by what bicarbonate gives up as it goes to CO2 (7.8e-4 mol of water for 7.8e-4 of CO2 formed, ideal, at 6 mmol); the binary one comes to its gap at 0.27104387 mmol and leaves it at 2.40382323, PHREEQC's (by bisection on the amount added) 0.27104445 and 2.40383374: 2.1e-6 and 4.4e-6. The PHREEQC tab: each member's activity in the run, x lambda or the gap edge's, against 10^SI of the pure member, 3e-10 in log over 24 activities, and the members not looked at as pure minerals.
- **Pitzer** (`ACTIVITY = pitzer`, `<PITZER>`): always on phreeqc.dat with a PITZER block of the tests' own in front, round numbers with terms in the temperature, every type of parameter (B0, B1, B2, C0, THETA, LAMDA with a species and itself, ZETA, PSI, MU, ETA, ALPHAS); and on PHREEQC's own pitzer.dat where it is on this machine, `~/.cache/kvotab-phreeqc/obj/database/pitzer.dat` from the PHREEQC build or `RTM_PITZER_DAT`, skipped otherwise. Reading: the options by PHREEQC's prefix rule (`-mac`, `-use_e`), true unless the word begins with f, a parameter given again either way round replacing the first, and `-Aphi`'s values on the lines after it (read_pitzer takes none from the option's own line: a first version of this test gave them there, and so compared no APHI at all). The page's coefficients and water at PHREEQC's molalities are PHREEQC's at I = 4 to 3.6e-15 in log gamma and 8.9e-15 in ln a(H2O), at 25, 70 and 150 C (the last on the vapour pressure times a(H2O)), without the MacInnes scaling and E-theta, and with APHI; on pitzer.dat 5.6e-16 for seawater, 6.7e-16 for a 60 C brine and 8e-15 for one at 150 C. That needed A_phi from the density of water at the vapour pressure times a(H2O): PHREEQC's calc_rho_0 scales the vapour pressure by the water's activity (Raoult), and the molar volumes (phreeqc.dat's and pitzer.dat's) make k_temp work it out again every iteration, so where PHREEQC settles its A_phi is that of the water's own a(H2O), the one the osmotic coefficient gives with that A_phi, an initial solution's as much as a reaction step's (SIT keeps its A from a calculation's first iteration instead, see SIT); without it the brine was 2e-6 off, as z^2. Until 2026-11-08 the page took A_phi after one pass, at the a(H2O) the pure water's A_phi gives: 5e-13 off at 70 C, 2e-13 for the 60 C brine and 1.6e-9 at 150 C, where the water's pressure, and with it the dielectric constant, goes with a(H2O). It now takes the fixed point (one Newton step), and F1 and F2 read the water's pressure there, under APHI too: with the PRESSURE the hand-off writes taken out of the model at 150 C, the page puts the water on the vapour pressure times its own a(H2O), and its coefficients are PHREEQC's to 1.8e-15, with APHI to 7.4e-14 (PHREEQC's initial solution; 2.2e-15 after two MIX steps), where with the pressure left at one atmosphere, as the page had it under APHI, F1 and F2 were 2.5e-3 off. (APHI here is 0.392 -11 0 0.0005: the 1e-4 on T^2 of the 50 C case would make A_phi 9.4 at 150 C, and PHREEQC does not converge.) The hand-off writes `ACTIVITY = pitzer` and each parameter between the species written with its terms, `MACINNES no`, `ETHETA no` and `APHI` where the database says so, and for the MacInnes scaling the B0, B1 and C0 of K+ and Cl- and every parameter of Cl- with the species written; the start lands on PHREEQC's water to 3e-14 (pitzer.dat: seawater 1e-14, the brine over gypsum 2.9e-15, a water with no chloride, scaled by the Cl- it would have, 2.9e-15, the 150 C brine 3.4e-14). At 150 C the hand-off writes a <VOLUMES> after <PITZER>, which the test reads <PITZER> up to. PHREEQC's Pitzer model holds the pe where the water has it unless its PITZER says `-redox` (model.cpp zeroes the pe's column): with 3 mmol of O2 added to the groundwater its pe stays at -3.0000, and with `-redox true` goes to 14.42; the hand-off fixes the electron at PHREEQC's pe, and leaves it free with `-redox`. The PHREEQC tab on a run adding 1 mol/kgw of salt to a 3 mol/kgw brine: PHREEQC's coefficients move 0.25 in log K and the model's own stay within 5.4e-14 of them. On pitzer.dat: NaCl added to a water over anhydrite to 7 mol/kgw against REACTION, calcium within 1.7e-7 and the minerals 1.3e-8 mol, halite forming at 6.09936973 mol for PHREEQC's 6.09936975 (bisection) -- anhydrite, not gypsum, which gives PHREEQC water as it dissolves; and brine into fresh water over calcite (40 cells, 3 pore volumes, I to 2) against TRANSPORT, the effluent within 0.013 in pH and 4 umol/kgw of Ca, the end within 2.4e-5 in pH, PHREEQC 2.2 s and the page 1.7 s.
- **A and B at the water's activity**: PHREEQC works the density of water out at the vapour pressure times a(H2O) (calc_rho_0), and with phreeqc.dat's molar volumes k_temp does so again every iteration, so its Debye-Hueckel A and B are the water's own (SIT's A0 is kept from a calculation's first iteration: at a(H2O) = 1 for an initial solution, which the page's SIT matched until 2026-11-08, and for a reaction step at the a(H2O) of the water it starts from; the page's SIT now takes A at the water's own, see SIT above). PHREEQC's DH_A and DH_B in 3 mol/kgw of NaCl at 90 C are the page's at that a(H2O) to 7e-16, 1.7e-6 from pure water's; the page's coefficients at PHREEQC's molalities, 0.01 to 3 mol/kgw of NaCl at 25 to 150 C, PHREEQC's to 6e-16 in log gamma (with A and B pure water's, 1e-10 for the dilute water to 8e-6 at 150 C, where the water's pressure is the vapour pressure times a(H2O) and moves the dielectric constant too), and the starts to 4e-14 (7e-11 at 150 C).
- **LLNL** (`ACTIVITY = llnl`, `<LLNL>`): always on a database of the tests' own, phreeqc.dat's species with an LLNL_AQUEOUS_MODEL_PARAMETERS block of made-up tables at 0.01, 25, 60, 100 and 150 C, -llnl_gamma on the ions and -co2_llnl_gamma on CO2 and two gases; and on PHREEQC's own llnl.dat where it is on this machine, `~/.cache/kvotab-phreeqc/obj/database/llnl.dat` from the PHREEQC build or `RTM_LLNL_DAT`, skipped otherwise. Reading: the options by PHREEQC's prefix rule and their numbers on the lines after them, and the last of -gamma, -llnl_gamma and -co2_llnl_gamma the species' rule (PHREEQC's gflag). The page's coefficients and water at PHREEQC's molalities in 2 mol/kgw of NaCl at 40 and 120 C, each between two of the tables' temperatures, are PHREEQC's to 2.2e-16 in log gamma, and the model written from it starts on PHREEQC's water to 5e-15; on llnl.dat a 1 mol/kgw NaCl water at 25, 90 and 200 C to 4.4e-16 and 1.5e-14. A water with an ion the database gives no -llnl_gamma is not written following LLNL's model, and says why (PHREEQC has no coefficient for such an ion). The PHREEQC tab on a run adding 1 mol/kgw of salt: PHREEQC's coefficients move 0.047 in log K and the model's own stay within 6e-16 of them.
- **The water's own isotopes** (`-activity_water`, `activity_water`): on phreeqc.dat, with a heavy hydrogen of the tests' own defined in the input -- D2O its master species and HDO, both given -activity_water, as an isotope database gives its forms of water. PHREEQC counts such a species as water, its coefficient a(H2O) times 0.018 (model.cpp's gflag 9; PHREEQC's own log gamma of each against that to 4.4e-16). Reading: the last of -gamma, -llnl_gamma, -co2_llnl_gamma and -activity_water is the species' rule. Following the ionic strength the hand-off writes each with `activity_water`: the page's coefficients and water at PHREEQC's molalities are PHREEQC's to 4.4e-16 in log gamma, and the model starts on PHREEQC's water to 3.6e-15; on the tests' own LLNL tables the same, 4.4e-16 and 2.1e-15. The PHREEQC tab on a run adding 1 mol/kgw of salt: PHREEQC's coefficients move 0.58 in log K and the model's own stay within 1e-15 of them. Fixed at the water, no `activity_water` is written and the model starts on PHREEQC's water to 2.2e-10, the ten decimals each log K is written to. (PHREEQC's own SIT model does not converge on such a water, so there PHREEQC's error comes first; under SIT and Pitzer the hand-off says to fix the coefficients.)
- **Molar volumes, log K at the pressure** (`<VOLUMES>`, `PRESSURE`): on phreeqc.dat. -Vm and -Millero are read as PHREEQC reads them (97 species with -Vm, 37 phases; a phase's unit; a reaction read again starts without). Each species' molar volume and the water's at PHREEQC's water, the page's against PHREEQC's VM(), at 25 C and 300 atm, 60 C and 100 atm, and 150 C on the vapour pressure times a(H2O) and at 50 atm: within 7e-15 cm3/mol. The hand-off punches VM() a column each, in a second run of the same input: a VM put into the string of every species' molality left the WebAssembly PHREEQC's memory spoiled, and a database loaded a few runs later fell over it ("memory access out of bounds", as with the empty FOR). It writes PRESSURE, PHREEQC's -- which above 100 C is the vapour pressure times a(H2O), and PHREEQC keeps that with the solution: a REACTION that lowers a(H2O) leaves the water there (calc_rho_0 raises the pressure to the vapour pressure and never lowers it), so writing it, rather than leaving the model to follow the vapour pressure, is what matches -- and <VOLUMES>, and the model starts on PHREEQC's water to 1.7e-14. The log K written are at one atmosphere: the same from PHREEQC's water before and after 2 mol/kgw of NaCl went in, to 7e-15; and every relation of the model written before holds at PHREEQC's water after (I 1.1 to 3.1) to 6e-15 in log K, where without the volumes it would be 1.14 off at 500 atm, 0.006 at 150 C on the vapour pressure, 0.36 at 150 C and 200 atm. 3 mol/kgw of NaCl into a water over anhydrite at 500 atm against REACTION: calcium within 2.8e-11, the anhydrite left within 1e-9 mol, calcium 25 % above what it is at one atmosphere. (A calcite water will not do for that: PHREEQC's mass of water moves by 1e-5 to 6e-5 kg as calcite's acid-base reactions make and take water, which a model in a fixed kilogram does not follow, at one atmosphere alike.) The PHREEQC tab at 500 atm, a run adding 1 mol/kgw of salt: PHREEQC's waters at the model's PRESSURE, its coefficients and log K moving 0.45, the model's own within 5e-15. On pitzer.dat where it is on this machine: a brine at 90 C and 500 atm handed off under Pitzer starts on PHREEQC's water to 6.2e-15, and its relations hold at PHREEQC's after 1.5 mol/kgw of NaCl to 2.9e-14 (4e-12 and 7e-12 while the page took Pitzer's A_phi after one pass, see Pitzer).
- **Sites that go with a phase** (`sites= per=`, PHREEQC's SURFACE with `equilibrium_phase`): Hfo's weak and strong sites on anhydrite, 0.02 and 0.0005 to each mole, without electrostatics, on phreeqc.dat. Anhydrite, because it dissolves into salt without making water: on ferrihydrite PHREEQC's mass of water moves by 3 H2O a mole dissolved, which a model in a fixed kilogram does not follow. The hand-off writes the bare sites `sites=0.02 per=Anhydrite`, and the model starts on PHREEQC's water and surface to 1.4e-14. 0.3 mol/kgw of NaCl added against REACTION: the anhydrite left within 4e-7, the zinc on the surface 2.2e-6 and the pH 4.8e-7 (PHREEQC's water moves by 1.2e-7 kg), the model's sites 0.02 times its anhydrite exactly and PHREEQC's to 1.2e-7. PHREEQC's own numbers show what -equilibrate means: the surface is loaded from the water as from an endless supply of it, and the batch step then adds what it took up to the system -- 4.8e-4 mol of zinc on the sites from a water given 1e-5. With PHREEQC's double layer, its area 600 m2 to each mole of anhydrite: written `Hfo_psi potential area=600 per=Anhydrite`, the start to 2e-14, and with the salt the anhydrite within 4e-7, the zinc on the surface 3e-7, the pH 2e-8 and the potential as PHREEQC's EDL("psi") (PHREEQC's water moves by 7e-7 kg).
- **CD-MUSIC** (`-cd_music`, three potentials `_psi`, `_psib`, `_psid`, `dz0= dz1= dz2=`, `c0= c1=`): on phreeqc.dat with a goethite-like block of the tests' own in front (made-up constants: protons on plane 0, sodium on plane 1, a chloride pair across both, zinc split by PHREEQC's five numbers, f 0.3 of a charge of 2). -cd_music is read as PHREEQC reads it, dz0 + f z, dz1 + (1 - f) z and dz2. The hand-off writes the surface by CD-MUSIC -- its three potentials at PHREEQC's EDL psi, psi1 and psi2, the first with the area and capacitances, each species' planes as dz0 to dz2 and a half charge as z= -- and the model starts on PHREEQC's water and surface to 5.4e-13 in charge balance and 6.2e-13 with a charge of its own. 1 mmol of HCl added against REACTION: pH 3.12364030 for PHREEQC's 3.12364030, the three potentials within 5.2e-11 V; the PHREEQC tab finds the surface PHREEQC loads from each water within 1e-14 of the run's and the potentials 4.4e-14 V. On the way: the diffuse layer's fictitious ion, |sum m z|, has a corner where the water is in charge balance, which is where PHREEQC's waters are; one-sided, the Jacobian put plane 2's row 2x off against H+ and the run's projection 6 % off; it takes the mean of the two sides there, and a water with a charge of its own checks exact.
- **An exchanger's sites that go with a phase or a kinetic reactant** (`sites= per=` on a species on it, PHREEQC's EXCHANGE with `equilibrium_phase` or `kinetic_reactant`): the formula a species on the exchanger with its ion, as PHREEQC's manual has it. CaX2 on anhydrite, 0.05 of it to each mole (0.1 sites), in a sodium chloride water: the hand-off writes `CaX2 ... exchange ... sites=0.1 per=Anhydrite`, the model starts on PHREEQC's water and exchanger to 1.8e-15, and 0.3 mol/kgw of NaCl, dissolving 86 % of the anhydrite, against REACTION: the anhydrite 2.3e-9, CaX2 1.8e-9, NaX 1.0e-9, pH 9.3e-11 (PHREEQC's water moves by 8e-10 kg). NaX on the NaOH host of the kinetics bullet, 0.1 a mole, in a water with calcium and sodium, against KINETICS at its steps: the host 1.4e-9, Ca+2 4.5e-10, Na+ 2.4e-10, CaX2 2.1e-9 and NaX (a trace beside the calcium) 9.1e-8 in moles, pH 2.7e-9. With the capacity held where it started -- the sites= per= taken off -- CaX2 and NaX end 7 times PHREEQC's in both, so the checks can tell. PHREEQC's own reading, which the page follows: as the phase dissolves the system loses the formula times the proportion (build_min_exch; kinetics.cpp for a reactant), the phase's own formula, which must hold the formula's ions, still dissolving whole; and each species' activity is over the exchanger's moles now (gammas, alk = the unknown's moles). A bare `X` for a formula is held, with the reason: PHREEQC takes its sites away and leaves their charge, the water reduced.
- **A column from TRANSPORT** (since 2026-11-08): the input's first TRANSPORT (or ADVECTION) read as PHREEQC's readtr.cpp reads it -- a word with its dash the first option it begins, without it the whole word, a bare line going on with the list before (lengths, dispersivities), `n*x`, the time step's unit, the old direction after -shifts -- with PHREEQC's defaults (flux at both ends, diffusion coefficient 0.3e-9). Everything before it runs as written, then RUN_CELLS with no time puts each cell and each end's water on what is numbered as it, as TRANSPORT's own "Equilibrating initial solutions" does. Cells that come out alike make a zone, started from its first cell: cell 1's in `<SPECIES>`, every other zone's in `<INITIAL>` (its cells counted from 0, as the page counts them). Alike is each element's total within a part in a million, H - 2 O (the water's acid) within a part in a million of the largest total, each valence state's within a part in 1e4 and a part in 1e6 of the largest total (PHREEQC's redox settles no closer), and what is on the exchangers and surfaces and the phases' and reactants' amounts within a part in a million -- not the species: twenty cells of one nitrate water come out of RUN_CELLS 5.7e-6 apart in H+, 7.6e-5 in O2 and 2e-4 in N2, their totals within 2e-14 (a calcite water, every digit alike), and a first version, comparing species, split cells defined alike into zones of their own. Each water, each zone's and each end's, takes 1e-12 of every other. Since 2026-11-09; until then every cell had to come out as cell 1. Example 11's column in an input of the tests' own written as Example 11's is (ADVECTION, COPY, a graph, then TRANSPORT; its calcium and chloride only in SOLUTION 0): the effluent within Na 0.0216, K 0.0301, Ca 0.0155, Cl 0.0048 mM of TRANSPORT's -- the hand-built test above, with traces put into both waters by hand, 0.022, 0.033, 0.017, 0.005. Acid through calcite in every cell: pH 0.0086, Ca 0.026 mM, the calcite gone from 24 cells against 23. Calcite at a rate: the kinetics bullet's 20-cell numbers exactly. Two waters, each half of 40 cells with its exchanger loaded from its own (1.1 and 0.8 mmol), flushed with calcium chloride: zones 1-20 and 21-40, the effluent within Na 0.0215, K 0.0360, Ca 0.0174, Cl 0.0051 mM. Calcite in the first half only, acid flowing in: zones 1-20 and 21-40, `Calcite 20-39 0` in `<INITIAL>`, pH within 0.019 and Ca 0.047 mM, the calcite gone from all 40 cells as in PHREEQC. Stagnant cells (since 2026-11-09), `-stagnant 1 alpha theta_m theta_im`, PHREEQC's first-order exchange (transport.cpp mixes each cell with the stagnant cell n + 1 + i behind it by b(1 - f) and (1 - b)(1 - f), b = theta_m/(theta_m + theta_im) and f = exp(-alpha dt/(b theta_im)): the exchange solved exactly over each mixing step), as the page's rock matrix of one layer -- MATRIX_CELLS = 1, 1 m deep, MATRIX_POROSITY theta_im, WETTED_SURFACE 1/theta_m and every species' Dm alpha/2, which make the cell's rate alpha/theta_m and the layer's alpha/theta_im -- the stagnant cells' zones in `<INITIAL>` with `matrix` after them. The exchange alone (three closed cells of NaCl, KBr stagnant behind them, a little diffusion so that PHREEQC mixes at all: with neither diffusion nor flow its shifts do nothing, not even punch) against TRANSPORT at all 60 values: within 9e-9 of 1 mmol/kgw. A column of 20 and 40 cells, an exchanger in the cells and in the stagnant water behind them, flushed with salt and nitrate (our own input, written the way PHREEQC's Example 13's first one is): the effluent within Na 0.048, Cl 0.034 mM on 20 cells and 0.039, 0.009 on 40; the stagnant cell behind the last 0.019, 0.018 and 0.013, 0.009. Calcite in the stagnant cells only, acid flowing in: Ca 0.060 and 0.027 mM, the calcite behind the last cell 0.089 and 0.041 mmol, pH 0.22 and 0.18 (the first shift's front). RUN_CELLS skips a cell without a SOLUTION, as TRANSPORT leaves a cell without stagnant water out of the exchange; the hand-off refuses that, the page's stagnant water being behind every cell. Found on the way, and in the committed TRANSPORT hand-off already: nitrate that only the inflow brings into a NaCl water at pe 4 was not written at all -- cell 1's 1e-12 of the inflow put its nitrate into N2 in PHREEQC's speciation, MOL("NO3-") reads 0 below 1e-30, and only species cell 1's water has were written, so the K+ came in without it. Such a species is now written at the trace it came in as (the most any water has of it times 1e-12), its relation with the database's LK_SPECIES, and the text names it: the effluent within 0.051 mM in K, N(5) and Na on 20 cells, the valence states apart and the couples tied alike. The options as the column comes out of them, and twenty-two inputs refused with their reasons (stagnant cells with no water behind some cells, in two layers, without an exchange factor, at a temperature of their own, without the cells' exchanger, with a REACTION, or with -multi_D; under -multi_D cells of their own lengths or porosities, a porosity below its limit, coefficients corrected for the ionic strength, a -multi_D neither true nor false; interlayer diffusion; cells at temperatures of their own and an exchanger in some cells only; a gas phase or a solid solution in a column that starts apart or has stagnant cells is refused too). Three traps: PHREEQC keeps a MIX from one run to the next and RUN_CELLS takes a cell's MIX for its water, so a scratch `MIX 1` made cell 1 a mixture in every later run -- the scratch mixes have the number 9999991 and are DELETEd; a trace of 1e-20 of the other water left totals of 1e-24, from which the NDF could not start (at t = 1e-24 without redox, 12 s with it), 1e-12 runs; and the exchange species of what only the inflow brings (CaX2) are below any floor in the column's water, so the species kept are those above it in any of the waters and in each zone's water and an end's mixed half and half on what the zone holds, its exchanger and surfaces. -correct_disp multiplies PHREEQC's mixing between cells, dispersion and diffusion, by 1 + 1/cells for each flux end (transport.cpp), and the page's PECLET and D the same. An ADVECTION with no -time_step (since 2026-11-17), which PHREEQC shifts with no time at all, as PHREEQC's Example 14's: salt into five cells of KBr with an exchanger, with nothing at a rate, the column written a cell a second, `CLOCK = water moved on (cells)`, VELOCITY 1, TEND the 8 shifts -- the model line for line the one `-time_step 1` gives but for the clock and what the text says of it; with KINETICS in the input refused, the rates needing the time; and a column of one cell, a stirred tank, the text saying so (Example 14, one cell: the page's run meets PHREEQC's once the brine the cell starts with is flushed out, pH 7.047 against 7.046 at shift 200, and parts from it before, pH 7.54 against 9.35 at shift 5, PHREEQC's shift putting the water in place of the cell's whole).
- **EQUILIBRIUM_PHASES as PHREEQC reads a line** (since 2026-11-09): name, SI, an alternative formula or phase where the next word begins with a letter, the amount, `d...` or `p...`, and `-force_equality` on the line after. Five waters handed off with their phases (activities following, relations held, redox off, floor 1e-12) and run with what PHREEQC's REACTION adds in five steps put in at a constant rate, against those steps: a pH-stat, `Fix_H+ -8 NaOH 0.01` with `Fix_H+` written into PHASES, acid coming in, written `NaOH_Fix_H ... mineral` held at `SI(Fix_H+) = -8`, the NaOH within 2.1e-7 of the most there was of it and the pH exact; calcite `dissolve_only` in a water supersaturated with it, acid coming in, 5.6e-6 and pH 8.5e-6, held at its 2 mmol until the water is no longer supersaturated, then dissolving, then dissolved away (two events; PHREEQC's steps 1.55, 0.69, 0, 0, 0 mmol); gypsum `precipitate_only` in a water undersaturated in it, CaCl2 coming in, 4.5e-5 and 5.7e-6, its 10 mmol set aside until the water saturates and gypsum precipitates beside it (one event) -- the 4.5e-5 is PHREEQC's kilogram of water going with the gypsum's two waters of hydration; `Fix_H+ -9 HCl 0` with `-force_equality true`, salt coming in, written `force_equality`, 8.3e-7 and exact -- the HCl taken out of the water to raise its pH to 9, 0.14 mmol and growing, so this one does not go below none: below none is checked in test-model.js only (see below); and anhydrite held where calcite is saturated, `Calcite 0 Anhydrite 0.01`, acid coming in, `Anhydrite_Calcite`, 2.1e-5 and 1.1e-6, dissolved away just after the first step (one event; PHREEQC's 0.65 mmol after it, none after the second). A phase at its bound is written held at its target, not at the SI its bound left the water at (a first version wrote the latter, and the mineral sat at the wrong saturation). PHREEQC's own traps the waters had to avoid: `KNOBS -convergence_tolerance 1e-14` fails some of these steps (1e-12 runs); a water charge-balanced on Cl must keep a positive Cl; and PHREEQC itself failed `-force_equality` in two first tries, NaOH driven below none and calcite from none. Trace S(-2) at the 1e-20 floor made the held runs slow, hence 1e-12.
- **A pulse** (`TRANSPORT` after `TRANSPORT`, since 2026-11-17): the column goes on through the input's later TRANSPORT blocks, as PHREEQC goes on with its cells, while what changes between them is the water flowing in at the left -- `SOLUTION 0` given again, or a `COPY` of a kept water into 0, as PHREEQC's Examples 13A and 15 have it -- and the shifts. Salt (1.2 mmol/kgw of NaCl) through 12 cells of potassium nitrate with an exchanger for 4 shifts, then the column's own water for 14 (the tests' own input): two parts, 4 + 14, `<INFLOW>` at t 7200 with K+ 8e-4 and Na+ at its 1.2e-15 trace, `TEND = 32400`; against PHREEQC's TRANSPORT of the whole, the chloride at the outlet within 0.21, 0.065 and 0.014 mmol/kgw on 12, 24 and 48 cells (the gap a third or less as the cells halve: PHREEQC shifts the water whole, the page's flows), the chloride out 0.957, 0.987 and 0.997 of PHREEQC's, the run started again once, where the water changes; PHREEQC's own column beside it run to the end of the second TRANSPORT, six tables to 33300 s. Bromide flowing in first and then the background, a water kept (`COPY solution 1 50`) and COPYed into 0 after the first TRANSPORT's shifts: `<INFLOW>` at 1800 s with chloride and bromide's trace, the column ending where `COPY cell 50 1-20` resets its cells, the report and the text saying so. And ending with the first TRANSPORT, as long as its shifts, each reason said: a later TRANSPORT changing `-time_step`, cells given another water, a `MIX`, a water flowing in at 40 C into a column at 25 C. The beside run's input that goes on with the column's own water (below) is now that: both carried, 80 + 40 shifts, PHREEQC's twelve tables to 120.5 time steps, the first as the column's alone has it; until then the model carried the first TRANSPORT only.
- **A file the input writes and reads back** (`INCLUDE$`, since 2026-11-17): PHREEQC in the page writes the selected output and the dump an input that includes a file defines into files of its own memory, in a folder of the run's own emptied after it, and reads them back as PHREEQC reads `INCLUDE$`. A water taken through four CO2 pressures at calcite, each step written by a `USER_PUNCH` into `steps.pqi` and read back (the tests' own input): the engine's `expand` gives the four steps as PHREEQC read them, and the hand-off's water is the last, as the same steps written out give it (pH 7.279016 in both, the 15 species above 1e-10 mol/kgw within 2.2e-10: PHREEQC's convergence), the report naming the file. A file no input wrote in that run is not there, and PHREEQC's message says the page reads none from the disk. A water kept by `DUMP -file`, deleted and included again comes back (Na 1e-2 to 1e-9). And an input that switches PHREEQC's selected output off (`PRINT -selected_output false`) before its last water: the hand-off reads it with the selected output on, and its water is that last one, not the one before.
- **Kinetics** (`KINETICS`, `RATES`): each of phreeqc.dat's seven RATES programs as the rate law the hand-off writes (`rateLaw`, PHREEQC's BASIC run symbolically: each variable a name on the line, a condition on the water step(), what is SAVEd over TIME the rate, PHREEQC's x/0 = 0, 0^y = 0 and its unary minus before ^) against the program run by PHREEQC's own BASIC at the same water -- M, M0 and PARM put in as numbers, TIME 1, SAVE as PUNCH -- at an oxic water at 25 C and an anoxic one at 40 C: 14 within 2.8e-14. (A molality is read as 10^LM: PHREEQC's MOL is 0 below 1e-30 where its LM still reads -76, and pyrite's rate in the anoxic water reads LM("O2").) Reading: -m and -m0 each the other's, the formula the name, -parms words and numbers, `-steps 1 day in 4`, `10 4*5`, a RATES given again replacing; and five programs refused with their reasons (a loop, moles not a rate times TIME, a way that saves nothing, PUT, a PARM not given). Handed off and run against PHREEQC's KINETICS at its steps (`-runge_kutta 6`; the page at rtol 1e-10 with a break at each step): calcite into a CO2 water with no calcium, its species from 1e-20 mol of calcite (PHREEQC's REACTION) since a total at none cannot be held, 8.2e-11 in the calcite left and pH 1.8e-10 with PHREEQC's `-tol 1e-14` (1.6e-9 and 9e-10 at `-tol 1e-10`: PHREEQC's error, converging on the page's); K-feldspar 1.5e-13 and 5.1e-9; organic carbon (CH2O, Monod) through the water's O2 into its nitrate, 3.2e-8, 2.2e-7 and pe 4.5e-5 where the pe drops; pyrite with O2 at 1e4 times phreeqc.dat's example area, 8.1e-12, 2.5e-10 and pe 2.1e-9. Organic carbon and pyrite move electrons, CH2O written CO3-2 + 6 H+ + 4 e- less water and pyrite as its PHASES has it, `Pyrite + 2 H+ + 2 e- => Fe+2 + 2 HS-`. Not in the checks: quartz, whose 2 H2O a mole move PHREEQC's kilogram by 1e-5 (the page 1.9e-6 off in Si, 3e-6 in pH), and pyrolusite, phreeqc.dat's rate stopping where Fe(2) falls below 1e-8, around which PHREEQC's steps chatter (pe 3e-3 apart while the Mn is the same). Two bugs the runs found in the page: the derivative in TK of a power whose exponent goes with TK was taken and refused, though TK reads no species; and the negated exponent above. A column, CO2 water through 0.1 m of calcite dissolving at phreeqc.dat's rate for two pore volumes, against PHREEQC's TRANSPORT with KINETICS in each cell, the hand-off's model made a column as in the reactive column above: on 20 cells the effluent within 0.148 in pH and 0.015 mmol/kgw of Ca, the calcite dissolved 0.8 % apart; on 40 cells 0.072, 0.0076 and 0.31 % (80: 0.031, 0.0047, 0.13 %), halving as the cells halve, the velocity and the time kept -- PHREEQC shifts a cell's water whole and then reacts it for the step, the page's cells are mixed, and the two meet. (A first try kept the time step as the cells shrank, which slows the flow and is no refinement.) A surface whose sites go with a kinetic reactant (`Hfo_wOH NaOHs kinetic_reactant 0.2`): a host of the test's own, NaOH, dissolving at a first-order rate into a CO2 water with zinc, 86 % of it, with PHREEQC's SURFACE kinetic_reactant -- PHREEQC wants the surface's H and O in the reactant's formula, which NaOH has and anhydrite has not -- the hand-off writing `sites=0.2 per=NaOHs` and the start water given the sites as PHREEQC loads them at -m (PHREEQC will not load them without the KINETICS): the host within 1.1e-9, Zn+2 2.5e-7 and on the sites 1.2e-6 in moles (PHREEQC's molality times its kilograms, which grow by 3.2e-6 as the OH- makes water with the carbonic acid), pH 6.7e-8; with a double layer of 53300 m2 to each mole 2.7e-10, 3.1e-8, 1.6e-7 and 3.5e-9. Fe(OH)3(a) as the host saturates within the first step, a test of little, and makes 3 H2O a mole. With the valence states apart (redox off) a trace of Fe(2) beside the Fe(3) the reactant brings, 1e-29, is a total no factorisation resolves: the hand-off keeps every species of the valence states a reaction moves, of the whole element only where they are held at one pe. And an exchanger whose capacity goes with the reactant with the bare exchanger for its formula (`X NaOHs kinetic_reactant 0.1`): held at what PHREEQC loads at the start, which the report says, with why -- PHREEQC's manual has the formula a species on it with its ion, and with a bare X PHREEQC takes the sites away and leaves their charge behind, the water reduced (pH 7 to 11.3 and pe 4 to -8.3 as 86 % of an anhydrite host dissolved, in a probe). A formula with its ion is carried: see the exchanger bullet above. What a reactant brings, on an exchanger (since 2026-11-17): a cadmium salt of the tests' own dissolving at 1e-9 mol/s into a water with an exchanger and no cadmium, at the panel's floor of 1e-20 -- the water taken with a trace of it, CdX2 written though the trace puts less than the floor on the exchanger -- against KINETICS: CdX2 8.4e-10, the dissolved Cd 7.0e-9, Ca 2.6e-11, pH 1.8e-8 over six steps. Without it (as until then) CdX2 was left out and the cadmium stayed in the water, 8.6 times PHREEQC's.
- **A path** (`REACTION` in steps, since 2026-11-17): the path read as PHREEQC reads and steps it -- a list, mmol and umol, `31*0.01`, `0.7e-6 in 20`, `INCREMENTAL_REACTIONS`, a REACTION brought in by USE from an earlier part, REACTION_TEMPERATURE and REACTION_PRESSURE by USE -- eight inputs, each step's amount, temperature and pressure PHREEQC's own RXN, TC and PRESSURE exactly (PHREEQC keeps INCREMENTAL_REACTIONS from one run to the next until a database is loaded again, so each input loads it first). Handed off and run, the model of the water before the path, its reactants at a steady rate, the clock counting the reaction's moles in its steps' unit, against PHREEQC at each of its steps: sodium sulphate and salt into a water at calcite saturation, 80 mmol in six steps, gypsum forming on the way -- pH 4.3e-5, the totals in moles 2.1e-4 and the minerals 2.5e-6 mol, PHREEQC's kilogram of water moving by 2.0e-4 as the gypsum takes its water where the page's stays a kilogram; oxygen into pyrite, goethite and calcite, the oxygen written `=> O2` and tied to the electron -- pH 1.3e-5, totals 3.5e-5, minerals 3.5e-9 mol; cadmium into a water with an exchanger and none of it, from the water taken with 1e-20 mol of the reaction, CdX2 written from the start whatever the floor -- pH 6.7e-7, Cd 4.1e-8, on the exchanger 2.1e-12 mol. Water taken away (since 2026-11-17): a water at calcite saturation, open to the air's CO2, 50 mol of H2O taken from it in six steps, gypsum forming on the way -- `EVAPORATION`, PHREEQC's 18.016 g a mole over its 1.0000 kg at the start, `CLOCK = water taken away (mol)`, no source line for the water; at each step the pH within 1.2e-4, the totals 2.5e-3 in moles and the minerals 4.8e-6 mol, PHREEQC's kilogram 2.5e-3 lighter than the run's at the end by the gypsum's own water. Not carried, the report saying why and the model of the water at the end: water taken away (H2O) from a water with an exchanger, a path in temperature, a sorbed species PHREEQC counts as another formula (`-mole_balance`, as in PHREEQC's Example 19), an exchanger left out that would take up what the path brings, the relations not held; a REACTION of one step is no path. PHREEQC's own steps beside the run, as the page asks for them (`besidePath`): six rows of pH, the totals and the minerals under `<DATA>`, the run within 5.8e-4 of them. A path in temperature (REACTION_TEMPERATURE, since 2026-11-17): a water of the test's own at calcite and gypsum saturation heated from 25 to 85 C in 13 steps, the model of the water at 25 C, `TEMPERATURE = 25 + t` to TEND 60, the clock counting the degrees -- the pH within 5.6e-6 while there is gypsum, 1.7e-4 after anhydrite takes over (PHREEQC's kilogram growing by 5.5e-4 with the gypsum's water), the totals 5.5e-4 in moles, the minerals 8.2e-6 mol; the same cooled from 60 to 10 C, `TEMPERATURE = 60 - t`, pH 2.2e-4; PHREEQC's steps beside it at the degrees, 0 to 60. A temperature that goes up and down, and a REACTION whose amounts change along a temperature's steps too, are named as not carried. Organic matter with nitrogen (CH2O(NH3)0.1, the tests' own) into a water at calcite saturation under a gas phase at one atmosphere, 1 to 100 mmol (since 2026-11-17): its nitrogen comes in as nitrate, which PHREEQC has below the 1e-30 it lists and the hand-off writes at PHREEQC's log molality (3.6e-83 mol/kgw, report.faint), NH4+ and N2 tied to it and so to the pe; the bubble forms between PHREEQC's steps at 2 and 5 mmol, and at each step the pH is within 3.3e-6, the totals 2.9e-5 in moles, the CO2, CH4 and N2 of the bubble within 1e-6 mol. Without it (as until then) NH4+ and N2 had no relation, each its own total, and a reactant bringing nitrogen was not carried. The same into a fixed volume of gas, 20 L, to a mole of the organic matter (CH2O(NH3)0.08, 1 to 1000 mmol in 11 steps; since 2026-11-17): run as the page runs it (rtol 1e-6), every one of its 126 points has the nitrogen added in its species, the water's and the gas's, to 7.8e-10; at each of PHREEQC's steps the pH is within 7.5e-5, the totals 9.7e-4 in moles and the gases 1.3e-5 mol, PHREEQC's pressure rising from 0.01 to 1.24 atm where the page holds it at the first. Until then the solver could take a step, near where ammonium gives way to N2, with the held species far from the speciation of the totals it had reached, the totals right: one point of this run, at 5.5 mmol, had 5e49 times the nitrogen added in its species. A step whose held species are further than 1e-3 from that speciation is now taken again, shorter (the model's stepCheck, which the NDF calls once a step's Newton iteration has settled): one step here.
- **The jobs as the page sends them**, through the handler its worker runs. The database the page loads as a script is the file, character for character, and plain ASCII.

With `RTM_PHREEQC_PYTHON` naming a Python that has phreeqpython (`phreeqc-bridge.py` drives it), the same inputs also go through that native PHREEQC on the same database. The WebAssembly build has to agree with it: 1.7e-13 on a model's numbers, and every number of a run's CSV identical.

`test-phreeqc-ui.py` covers the page itself:

- PHREEQC is not fetched until it is used, and then runs in a worker of its own.
- The panel on the Model tab writes the example water and reports the check. By default the activity coefficients follow the ionic strength (`ACTIVITY = debye-huckel` at 15 °C, `H2O` in the relations); fixed at this water, the constants are conditional and the water is left out. By default the relations are held exactly, and the model facts and the Jacobian tab say so (the tab draws the species' 41 × 41 of the 51 × 51 and names the 10 totals it leaves out). Chosen as fast pairs, the rate they relax at is asked for and each of the 30 relations gets its `kf`.
- Keeping the phases needs the relations held exactly (the box is greyed otherwise); with a calcite phase in the example water, calcite becomes a mineral, the report says so, and the model facts count it.
- An `EXCHANGE` in the example water is carried: `X- exchanger`, CaX2 with the database's a and b, the report and the model facts saying so. Run and looked at, the PHREEQC tab finds the run's exchanger within 1e-6 of the one PHREEQC loads from its waters (6e-10 measured).
- A `SURFACE` in the example water is carried with its double layer: the strong and weak sites, what PHREEQC put on them and `Hfo_psi potential area=600 grams=0.09`, the report and the model facts (two kinds of surface site, the potential in mV) saying so. Run and looked at, the PHREEQC tab finds the run's surface within 1e-6 of the one PHREEQC loads from its waters, and its potential within 1e-3 mV.
- The example water's couples are tied to the electron by default, the water PHREEQC's next step (51 species, 41 relations, pe −2.95): the report and the model facts say so, and the run looked at through PHREEQC shares C, Fe and S out at the run's pe as the run has them, within 1e-6.
- A SIT database opened (phreeqc.dat with a SIT block in front, written to a temporary file) is read; with it the example water is written following SIT, `ACTIVITY = sit` and the database's coefficients in `<SIT>`, no a or b, the report and the model facts (SIT at the water's temperature, the pairs) saying so. Run and looked at through PHREEQC on the same database, the model's own coefficients are within 1e-6 of PHREEQC's.
- A `GAS_PHASE` (fixed volume, CO2(g)) in the example water is carried as a real gas: `GAS_VOLUME`, no `PRESSURE` (the water follows the gas's) and `CO2(g) ... gas Tc=304.2 Pc=72.86 omega=0.225`, the report and the model facts saying so, the facts that the water is at the gas's pressure as it goes; run and looked at, the PHREEQC tab finds the run's gas within 1e-4 in log of the pressure the water holds it at. (The volume per kilogram of water is 0.49999..., PHREEQC's kilogram not quite one.)
- A `SOLID_SOLUTIONS` (aragonite and strontianite, -Gugg_nondimensional 3.43 -1.82) in the example water with 0.5 mmol/kgw of Sr is carried: the members as minerals, `CaSrCO3  Aragonite  Strontianite  a0=3.43  a1=-1.82`, the report and the model facts (a miscibility gap) saying so; run and looked at, the PHREEQC tab finds each member's activity in the run's solid within 1e-6 in log of 10^SI of the pure member.
- A Pitzer database opened (phreeqc.dat with a PITZER block of the test's own in front, written to a temporary file) is read; with it the example water is written following Pitzer, `ACTIVITY = pitzer` and the database's parameters in `<PITZER>` with their terms in the temperature, no a or b, and the electron fixed at PHREEQC's pe (its Pitzer model holds the pe, the block giving no `-redox`), the report and the model facts (Pitzer at the water's temperature, the parameters, the MacInnes scaling) saying so. Run and looked at through PHREEQC on the same database, the model's own coefficients are within 1e-6 of PHREEQC's.
- The temperature: the example water written again, the report saying how many relations' log K go with temperature as the database's do; with `TEMPERATURE = warm(t)`, a table from 15 to 35 °C over the run, the model facts say so, and the run looked at through PHREEQC gives each water the temperature it has in the run (the worker keeps each stored point's) and finds the model's own activity coefficients within 1e-6 of PHREEQC's at it. Fixed at this water, the water's dissociation is the database's analytic expression moved to the conditional constant, -14.1398953203 at 15 °C, read off the compiled model.
- **A path** (since 2026-11-17): the tick *PHREEQC's own steps along the path, to set beside the run* there only for an input with a REACTION, not for one with a TRANSPORT alone. With a water of the test's own -- sodium sulphate and salt into a water at calcite saturation, 80 mmol in six steps -- and the tick, the report says the model is of the water before the path and that PHREEQC's steps went under `<DATA>`; the text has `TEND = 80`, `=> 2 Na+ + SO4-2, r = ...` and one table in time. Run, the path ends at 80 s, and Against time, calcite and gypsum ticked, draws PHREEQC's six steps of each beside the run as points (what is ticked is what is drawn, with what `<DATA>` measured of it). Both unticked at once, the chart is cleared with no error left in the console: a chart's purge waits for its last drawing to finish (before, Plotly finished on a chart already purged: a TypeError reading '_redrawFromAutoMarginCount'). Its Against time is titled `reaction added (mmol)`, the model's `CLOCK`.
- **Multicomponent diffusion, -multi_D** (since 2026-11-09): `-multi_D true Dw porosity limit n` read with PHREEQC's defaults (1e-9, 0.3, 0, 1, each back at its default unless given), `-porosities` and `-implicit`. Each species' D is PHREEQC's Dw at the water's temperature as fill_spec takes it -- Dw times viscos_0(25 C)/viscos_0, exp(dw_t/T - dw_t/298.15) and (viscos_0/viscos)^dw_a_v_dif where -dw gives them, -multi_D's Dw times the viscosity ratio alone for a species without -dw -- times the porosity to the n (`-stagnant`'s mobile one where both are given, as PHREEQC has it); the text says `DIFFUSION = nernst-planck` and `DIFFUSION_GRADIENT = activity`, PHREEQC's find_J being the zero-current flux with each difference times 1 + (lg_j - lg_i)/(lm_j - lm_i). At 40 C each written D is DIFF_C's there times 0.3 to 1e-10. PHREEQC's own explicit steps converge at first order (1 to 40 mixing steps a shift moves the answer about 1 %, 10 to 40 about 0.1 %), so the tests set its runs at 10 and 40 steps a shift against each other, (4 x40 - x10)/3: HCl against NaCl in ten closed cells of 2 mm for five hours within 4.6e-9 mol/kgw in Na, 3.4e-9 in Cl and 5.5e-7 in pH; the exponent 2, 4.5e-9, 1.5e-8 and 8.4e-6; with pure water held at both ends 2.5e-7, 3.1e-7 and 5.3e-5, with dilute salt there 6.0e-7, 3.7e-7 and 6.8e-5. Without the activity's part the closed column is Cl 2.5e-5 and pH 1.5e-3 from PHREEQC's at 40 steps, where with it 7e-7 and 2e-4. Four traps. (a) PHREEQC uses its factor only between 0.2 and 2.25 and drops it to 1 beyond -- a species nearly level where its gamma is not -- and the flux jumps, upwards as the difference falls below 0.2: an implicit solver stalls on it (HCl against NaCl, pure water held at both ends, two million steps to 54 hours; a tracer across salt, at 339 s). Leaving the factor unbounded (the activity's gradient all the way, its logarithmic-mean form) runs, but puts a level species where its activity is level, where PHREEQC keeps its concentration level: the bromide 12 % from PHREEQC's. Holding the factor at 0.2 or 2.25 beyond the bounds keeps the flux going without a jump, never up a species' own gradient, and a level species level: the bromide within 8 % (1.3e-4 mol/kgw), the pH 0.008, with sea-strength salt held at one end; the dilute-salt ends above, 6e-7 against 1.2e-6 unbounded. (b) The hand-off's waters carry 1e-12 of what they lack, where PHREEQC's have none and take no factor for a species on one side only: at ends held at pure water that was 4.3e-6 mol/kgw in Na and 3.2e-4 in pH, so the factor fades out as one side falls from 1e-6 to 1e-10 of the other (2.5e-7 and 5.3e-5). Writing those ends' traces as none instead drains the end cells' totals to nothing, and the NDF fails after 32 days. (c) PHREEQC's -implicit scheme has the activity's part commented out (diffuse_implicit: `grad = (Ct2[i1] - Ct2[i])/* * ct[i].v_m[cp].D*/`), and goes its own way within that: the text then leaves DIFFUSION_GRADIENT out, and is within 2.0e-6 mol/kgw and 5.8e-4 in pH of PHREEQC's implicit runs at 160 steps, which are 1.2e-5 and 1.8e-3 from its explicit ones. (d) Under -multi_D PHREEQC exchanges with stagnant cells species by species (kinetics.cpp leaves STAG mixing out, multi_D(1.0, i, 2) runs find_J on -stagnant's MIX), each at its Dw over -multi_D's, porosity cancelling, by the mixing fraction for a step divided by the steps once more: a quarter as much over a shift at four times the steps -- refused. A column with an exchanger flushed with calcium chloride (our own input, written the way Example 11's is), -multi_D beside the dispersivity: the effluent within Na 0.0317, K 0.1297, Ca 0.0608, Cl 0.0186 mM on 20 cells and 0.0206, 0.0282, 0.0146, 0.0044 on 40. A hundred days with pure water held at both ends: 4790 steps, 0.4 s. PHREEQC keeps a TRANSPORT's options for the next TRANSPORT in the same instance (-stagnant, -implicit): the tests' inputs each say both, a later implicit run having failed on an earlier test's -stagnant 1.
- **Conductance, density and viscosity, against PHREEQC** (since 2026-11-09): a handed-off water's `SC`, `rho` and `viscos`, worked out by the model from the `<CONDUCTANCE>` the hand-off writes (each solute's `-dw`, `-viscosity` and gram formula weight) and its `<VOLUMES>` at 1 atm, against PHREEQC's `SC`, `RHO` and `VISCOS` -- calc_SC by Falkenhagen's equation, as phreeqc.dat's H+ has a sixth `-dw` number above 24, calc_dens, and viscosity(), Huber's pure water with the Jones-Dole and Falkenhagen-Dole terms: 10 mM NaCl, a carbonate water, brackish water at 50 C (38,494 uS/cm) and sulfate without chloride, whose viscosity takes Cl-'s volume from its `-Vm` (written `Cl- vm`), within 1e-14; a mixed water under SIT and under Pitzer, with this file's coefficients and PHREEQC's convergence tightened, within 7.3e-11 and 5e-15; and acid into the NaCl at 1e-8 mol/kgw a second for a day, pH 7 to 3.1 and 1,178 to 1,529 uS/cm, at the run's end against `REACTION` within 2e-9, the 2e-9 kg of water PHREEQC's kilogram gains from OH-. Acid into the carbonate water instead ends 1.4e-5 apart: the water its CO2 makes from the bicarbonate, 1.5e-5 kg in a day, which PHREEQC's kilogram of water takes and the page's does not, every molality off by that factor. Cl-'s `-Vm` was first written as the database's raw numbers, 0.7 % off in the sulfate water's viscosity; it is converted as `<VOLUMES>` converts a `-Vm`. With `<VOLUMES>` written at 1 atm, the checks that write `left=` after a species line read `<SPECIES>` alone (SPECIES_LINE), as `<VOLUMES>`' lines have the same shape; the SIT hand-off's check reads `<SIT>` to the next section. In the browser (test-phreeqc-ui.py), the example water handed off has `<CONDUCTANCE>`, Na+'s line with its gfw, `-dw` and `-viscosity`, and `<VOLUMES>`, and the report says so.
- **Fitting, against PHREEQC** (since 2026-11-09): zinc on a ferrihydrite's weak sites (`-no_edl`), titrated with HCl at 1e-8 mol/kgw a second for a day -- PHREEQC's REACTION at ten times -- PHREEQC's dissolved zinc taken as what was measured, pH 7.1 to 3.3. The handed-off model with the acid added at the same rate, the weak sites' log K for zinc moved off by a unit, is fitted back by the worker's `fit` (Levenberg-Marquardt): -1.9899998 for phreeqc.dat's -1.99 in 9 runs, within its standard error (1.7e-7).
- **Diagrams, against PHREEQC** (since 2026-11-09): a handed-off water held by the Diagrams tab's computation (`handleRtmMessage` with a `diagram` message, as the worker answers the page) at a pH, a pe or a total, against PHREEQC's `SOLUTION` of the same totals there, which speciates without a charge balance as the tab does: a carbonate water at pH 4, 6, 8 and 10, every species within 7.6e-9 (PHREEQC's own convergence); iron in both valence states at pe 2 to 11 and pH 6 and 7, within 5e-12; pH 6 and 8 against total carbon 1e-4 and 1e-2 mol/kgw, within 7.4e-9. With the pe varied alone the pH floats, and an unbuffered water's goes where reducing the iron's hydroxides takes it: PHREEQC's `SOLUTION` holds it, so the check holds it too.
- **The boundaries of a map, against PHREEQC** (since 2026-11-09): a handed-off iron water's Pourbaix map (pH 2 to 8, pe -2 to 12.5, 13 x 11 points), its boundaries found by the worker's `diagramBounds`: five boundaries and two points where three fields meet. At each of their 34 points PHREEQC's `SOLUTION` at that pH and pe gives the species either side the same amount of iron (n MOL) to 1e-9 (6.3e-11), and no other species more -- the third as much where a line ends at a point where three meet. The map stays where water does, pe + pH from 0 to 20.5: at pe 18 and pH 12 PHREEQC's dissolved O2 runs to molalities it does not converge on. The same water at 60 C over pH and Eh, -0.12 to 0.72 V (since 2026-11-10): each point's pe its Eh over the volts of a pe at 60 C, 0.066100 V, PHREEQC's `SOLUTION` given that pe and `temp 60`: at each of its 36 points the species either side the same amount of iron to 1e-9 (7.5e-11), no other species more.
- **Eh, against what PHREEQC prints** (since 2026-11-10): PHREEQC gives an Eh only where it prints a water's redox couples, each couple's pe and Eh to four decimals, with its own R and F (`R_KJ_DEG_MOL` 0.00831470 and `F_KJ_V_EQ` 96.4935 of global_structures.h, at the water's temperature). Two waters with Fe(2)/Fe(3) and N(-3)/N(5) at 5, 25, 60 and 90 C: 16 couples, pe -0.4 to 13.7, each printed Eh given back by `RtmModel.ehPerPe` from the pe printed beside it within 4.95e-5 V (both rounded to four decimals, 5.4e-5 at most); CODATA's R and F would be 8.6e-5 off. A handed-off iron water at pe 3.5 at the same temperatures: its iron given to PHREEQC again as Fe(2) and Fe(3) apart, as much of each as the water has at its pe, makes a couple at pe 3.5000, whose printed Eh is the page's quantity to the four decimals, 0.1932 V at 5 C to 0.2522 V at 90 C.
- **A silicate stability map, against PHREEQC** (since 2026-11-10): a handed-off water (K, Al, Si, Na, Cl), with phreeqc.dat's K-feldspar, kaolinite, gibbsite and K-mica added as `<PHASES>` at PHREEQC's own log Ks at 25 C (`LK_PHASE`), mapped over log a(H4SiO4) -5 to -2 and log a(K+)/a(H+) 0 to 6, each phase per mole of aluminium: four boundaries and one point where three meet. At each of their 36 points the page's water there, its totals and pH, given to PHREEQC's `SOLUTION` has the phases either side the same saturation index over their aluminium, to 1e-9 (1.1e-10), and no phase a larger one (5.2e-14).
- **A Pourbaix map with its solids, against PHREEQC** (since 2026-11-11): a handed-off water with iron at 1e-6 and carbonate, its couples tied to the electron, phreeqc.dat's hematite and siderite added as `<PHASES>` at PHREEQC's log Ks, mapped over pH 3 to 11 and pe -12 to 16 as the species or the phase that holds most of the iron (criterion `mixed`): three boundaries, Fe+2 with hematite and with siderite and the two solids with each other, and the point where they meet. The totals are held over the map, so at each of the 79 boundary points PHREEQC's `SOLUTION` of the same water at that pH and pe must give two phases the same index per mole of iron, a phase beside a species an index of 0, two species the same amount of iron, to 1e-8 (3.2e-9). The same water: PHREEQC's H2 is made negligible in those runs (`SOLUTION_SPECIES 2 H+ + 2 e- = H2, log_k -100`), as the hand-off leaves it out of the model -- at pe -8 and pH 8.4 PHREEQC would otherwise hold 1e-4 mol/kgw of it, lower its activity of water by 1.7e-6 and move hematite's index per mole by 1.1e-6, which is how the first try of this check found the difference.
- **A solubility diagram, against PHREEQC** (since 2026-11-11): a handed-off water of 10 mM NaCl with a trace of aluminium, gibbsite and amorphous Al(OH)3 added as `<PHASES>` at PHREEQC's log Ks, the water held at saturation with each from pH 4 to 9 on the Diagrams tab (`sat` in the `diagram` message). At each of the 22 points PHREEQC's `SOLUTION` of the page's water there -- its sodium and chloride, at its pH, `Al 1e-6 Gibbsite 0` -- sets the same aluminium, to 1e-6 (9.3e-9). Gibbsite is least soluble at pH 6.5, 1.49e-8 mol/kgw.
- **A redox ladder, against PHREEQC** (since 2026-11-10): a handed-off water with nitrogen, iron, sulfur and carbon, written with the floor at nought so that every species phreeqc.dat has of them is there, at none where the water has none (sulfide and methane in a water at pe 10, made from its sulfate and carbonate; at pe 4 there would be no nitrate to make the rest of the nitrogen's from, PHREEQC counting none below 1e-30). Every species of the four in the water has the valence state phreeqc.dat has it in -- 22 checked, FeHSO4+2 iron(3) and sulfur(6), FeHSO4+ iron(2), NH4SO4- nitrogen(-3), Fe2(OH)2+4 iron(3), CH4 carbon(-4) -- and the couples are the database's six half-reactions. Its ladder at pH 7 along pe from -7 to 13.5, through the worker's `diagram` and `diagramLadder` messages: NO3-/N2 at 11.931, NO3-/NO2- 7.285, NO3-/NH4+ 6.136, Fe+3/Fe+2 4.532, SO4-2/HS- -3.646 and CO3-2/CH4 -4.046, and at each rung PHREEQC's `SOLUTION` of the model's own totals at pH 7 and that pe gives the couple's two states the same amount of the element (`TOT`) to 7.8e-10; at 40 C, at pH 5 along Eh, each rung's pe its Eh over the volts of a pe at 40 C, to 3.8e-12.
- **The couples across a map, against PHREEQC** (since 2026-11-10): the ladder's handed-off water over pH 4 to 10 and pe -4 to 10.7, where water itself holds (a map past its limits has O2 and H2 at molalities its corners do not settle at), each couple's line found by the worker's `diagramCouples`, a map's boundaries between the couple's two states: all six cross it, and at each of their 82 points PHREEQC's `SOLUTION` of the model's totals at that pH and pe gives the two states the same amount of the element to 7.8e-10. Over Eh across and pH up, the other way round, the same to 1.1e-8: the lines are found to 1e-10 V, 1.7e-9 in pe, and NO3-/N2 moves ten electrons.
- **Redox zones, against PHREEQC** (since 2026-11-10): a water with oxygen, nitrate, sulfate and carbonate, with pyrolusite, ferrihydrite and FeS(ppt) as its EQUILIBRIUM_PHASES, handed off with every species phreeqc.dat has of its elements (`phases`, `redox`, the floor at nought); organic carbon added at a steady rate as `=> CO3-2 + 6 H+ + 4 e-`, against PHREEQC's REACTION adding CH2O in 32 steps. At each step every valence state's total -- the model's twelve, tot(N(5)) to tot(Mn(3)) -- is PHREEQC's TOT within 1.4e-5 of its element's total, each mineral its EQUI within 2.5e-10 mol/kgw, the pH within 5.7e-7 and the pe within 1.6e-4; three mineral events between. The oxygen and the nitrate are used up, then the pyrolusite and the ferrihydrite, the sulfate reduced with FeS forming, then methane; PHREEQC's REACTION makes water as the carbon is oxidised, which the page's kilogram does not count: the parts in 1e5.
- **Redox zones along a plume, against PHREEQC** (since 2026-11-10): a leachate (`SOLUTION 0`: 3 mM of an organic carbon of the test's own, `Doc`, a master species that a KINETICS rate, `PARM(1) * TOT("Doc")` at 5.787e-7 a second, takes out as CH2O; and 15 mM of carbonate) flowing into an oxic aquifer's water (oxygen, nitrate, sulfate), its EQUILIBRIUM_PHASES pyrolusite, Fe(OH)3(a) and calcite, with FeS(ppt) and siderite at none, free to form: PHREEQC's TRANSPORT over 20 m for one pore volume, dispersivity 0.3 m, handed off (`phases`, `redox`, the floor at nought) and run, at 10 cells and at 20. The column's inventory of each zone's mineral and valence state at the end, the page's against PHREEQC's, is nearer at 20 cells than at 10 and within 20 % at 20: Fe(OH)3(a) 11.1 to 2.5 %, siderite 7.3 to 1.7, FeS(ppt) 2.6 to 1.3, calcite 1.2 to 0.4, S(6) 11.0 to 4.2, S(-2) 11.8 to 2.7, C(4) 2.2 to 1.2, C(-4) 28.0 to 16.9, Mn(2) 13.9 to 5.5, the organic carbon 7.3 to 4.2; the pH cell by cell within 0.82 and then 0.34, the organic carbon within 0.20 and then 0.13 mM; 56 mineral events at 20 cells. PHREEQC shifts and then reacts where the page integrates the method of lines, and at a sharp front a cell's value is mostly where the front is: the inventories are compared, and the two meet as the cells shrink. Measured once at 40 cells (100 s, not in the test): C(-4) 6.3 %, pyrolusite 8.6, S(6) 3.3, S(-2) 2.6, the organic carbon 2.3, Fe(OH)3(a) and Mn(2) 2.0, FeS(ppt) and siderite 1.4, calcite 0.24, C(4) 0.18.
- **The water as PHREEQC lists it, against PHREEQC** (since 2026-11-10): the quantities' water handed off -- ion pairs, activities, calcite and an exchanger -- listed by the model (`listingAt`, as the Composition tab reads it): its 25 species' molality, log activity and log gamma, the three on the exchanger, the calcite's SI and log K, the pH, ionic strength, activity of water and percent error, against PHREEQC's MOL, LA, LG, SI, LK_PHASE, MU, ACT("H2O") and PERCENT_ERROR for the same water: the molalities within 1.2e-9 (CaHSO4+, at 4e-11), the log activities 6.1e-10, the log gammas 2.8e-10, the exchanger's 1.5e-11, the SI and log K to rounding, the rest 3.3e-9 (the ionic strength). (CO2)2, which the hand-off writes CO2_2, is asked for by PHREEQC's name. PHREEQC is read through the punch the page's own looks use (`punchBlock`), each phase's LK_PHASE and the percent error after it; until 2026-11-10 through a USER_PUNCH of a line a number, ninety lines of PHREEQC's BASIC, which left its memory spoiled, and a database loaded checks later, in the KINETICS hand-off, fell over it (WebAssembly: memory access out of bounds) on most runs.
- **The listing beside PHREEQC, as the page asks it** (since 2026-11-10): the PHREEQC worker's listing job (`viewRun` with `listing`) on the same water handed off and run, its last water given to PHREEQC as the PHREEQC tab gives a run's -- every species PHREEQC counted within 6.2e-12 in log molality of the model's, calcite at saturation in both. The model's calcite given a log K 0.1 higher, the constant of its analytic expression: its water takes more calcite, the pH 7.30 to 7.38, every species is still within 2.0e-10 of PHREEQC's speciation of it, and PHREEQC's calcite SI is 0.100000 where the model holds it at 0. On the page (test-phreeqc-ui.py), the PHREEQC example water's run, its last water on the Composition tab beside PHREEQC: PHREEQC's molality, log gamma and the difference in the distribution of species, every species within 3.9e-6 in log molality (Fe(OH)4-, the hand-off's log K at 15 °C) and 8.3e-13 in log gamma.
- **Inverse models, through PHREEQC** (since 2026-11-09): PHREEQC's `INVERSE_MODELING` between waters of a run (`viewRun` with `only` and `inverse`), read back from what PHREEQC prints (`engine.printed`): IPhreeqc keeps its inverse models out of every selected output row -- `punch_model` ends a model with a newline, never with the row's end, so the rows hold the heading alone, in PHREEQC 3.8.7 too -- and the module now exports `SetOutputStringOn` and `GetOutputString` for it, rebuilt by `scripts/build-phreeqc-wasm.sh` (with the old exports the build gives the committed `phreeqc.js` byte for byte). A handed-off water whose calcium and carbonate come in at 1e-8 mol/kgw a second for a day: from the run's start to its end the one minimal model is calcite, 8.640e-4, its range at 5 % 7.908e-4 to 9.372e-4. PHREEQC's own waters, the second the first with 1 mmol of calcite and 0.5 of gypsum dissolved by `REACTION`: read back as those two, 1.000e-3 and 5.000e-4, with their ranges and the summary's counts. What flows in, given whole (the summary's `inflow`, each species' `left=` or else its start): a column flushed a hundred times over is that water at its far end, a minimal model of no phase at an uncertainty of 1e-6, no total adjusted. Refused with their reasons: a phase the database lacks, an uncertainty of 1, a phase going a third way. The example of it (water with CO2 through calcite and gypsum, written from PHREEQC by the hand-off and flushed for ten pore volumes): PHREEQC's model is the calcite and gypsum the column dissolved -- the outlet's carbon and sulfur over the inflow's -- to the four figures it prints, the fractions one. Two traps found making it: gypsum's two waters had PHREEQC take 0.9995 of the inflow and nudge Na, Cl and C to fit (`-mineral_water false` now, each water of a run a kilogram of water as the page keeps it); and after three pore volumes a remnant of the column's first water, with the inflow's own Na and Cl, read as calcite 0.3 % off. A hand-written text with fewer species and Davies activities came 2 % off, PHREEQC speciating its waters otherwise. In the page, after the kinetic calcite run: at 5 % the calcite PHREEQC's rate forms in a day (3.9e-7 mol) is inside the calcium's uncertainty and the minimal model has no phase, no bars drawn; at 1e-6 the model is the calcite the run formed, -3.887e-7 for the run's own -3.8869e-7; the note, the CSV and a phase the database lacks; and the example, opening once run on the PHREEQC tab with calcite 1.268e-3 and gypsum 1.470e-2.
- **What a run can be read as, against PHREEQC** (since 2026-11-09): the quantities the model works out of a handed-off water with its own activity model, against PHREEQC's numbers for the same water. A water at calcite saturation with an exchanger: pH, I, a(H2O), the dissolved totals of Ca, C, Na, S, Mg and Cl, SI(Calcite), and CaX2's, NaX's and MgX2's equivalent fractions, within 3.3e-9 (the ionic strength, PHREEQC's own convergence); zinc on Hfo's weak sites: each species' share of the sites within 9.8e-11; CO2(g) in a gas phase of a fixed volume: its partial pressure within 2.7e-8, as 10^SI.
- A `TRANSPORT` in the input becomes a column (5 cells, `SOLUTION 0` flowing in at the left) that compiles and runs; one whose cells start apart, two waters in cells 1-2 and 3-5, is written in two zones, the second in `<INITIAL>` as cells 2-4, the report naming both; one with stagnant cells (`-stagnant 1 5e-6 0.25 0.15`, another water in cells 7-11) is written with a rock matrix of one layer, every species' `Dm=` alpha/2 and the stagnant water in `<INITIAL>` with `matrix`, the report saying so; and a pH-stat, `Fix_H+ -7.5 NaOH 0.01` with `Fix_H+` in the input's PHASES, beside calcite `dissolve_only`, is written as `NaOH_Fix_H` held at `SI(Fix_H+) = -7.5` with the phase in `<PHASES>` and `Calcite ... mineral dissolve_only`, the report saying what holds what; and the column with `-multi_D true 1e-9 0.3 0 1` is written with `DIFFUSION = nernst-planck`, `DIFFUSION_GRADIENT = activity` and K+'s D 1.96e-9 times 0.3, the report saying so; each compiled and run. A pulse (since 2026-11-17): the same column with `SOLUTION 0` given again, potassium bromide, and a second `TRANSPORT` of 4 shifts: the report says its 2 TRANSPORT blocks run one after another, 5 + 4 shifts, the water flowing in another from 5.00 h on in `<INFLOW>`; the text has `<INFLOW>` at t 18000 and `TEND = 32400`; it runs, and the inverse models offer the water flowing in at the start and from 5.00 h, the later one with no time to read it at. A file written and read back: a `USER_PUNCH` writing a step at calcite into `step.pqi`, `INCLUDE$ step.pqi` reading it: the report says the input reads back what it wrote, and the text holds calcite. Water taken away along a path (a REACTION of H2O, 40 mol in four steps): the report says how fast and how much is left, the text has `EVAPORATION = 0.0180...` and `CLOCK = water taken away (mol)`, and it compiles and runs.
- A column is offered against distance as well: each cell at its centre down the column, at one of the times looked at.
- The look takes up to 100 of the waters the run kept. How many the run kept is the solver's business, and a held run keeps fewer than fast pairs do, so the number is read off the run's own status.
- A water PHREEQC refuses is answered in PHREEQC's words, and the text is left alone.
- The PHREEQC tab's chart starts at the water's pH, 7.4 at 15 °C. Before the cache was cleared in this test, a cached worker script ran at 25 °C and gave 7.4012, which is how the test caught it.
- The CSV has a row for each water.
- An earlier look says it is of the run before.
- A database opened is read at once, and a file that is no database is refused.
- All of it also works with no Worker, and from the disk.

PHREEQC's worker fetches its scripts itself, so the test clears the browser's whole cache before each page: turning the cache off for the page does not reach the worker.

## What test-model.js checks, and why those things

A reactive-transport code can be wrong in a way that still looks like
chemistry — the curves bend the right way and settle somewhere plausible — so
nothing here is judged by eye or against a stored result. Every check is
against something independent:

**Chemistry.** A → B → C against the closed solution; 2A → B against the
second-order form, which is the one that catches a stoichiometric coefficient
not being read as an order; a Michaelis–Menten law read straight off the rhs;
a source and a sink reaching source/sink; a reversible pair settling at
kf/kb while conserving A + B; and a `fixed` species driving a rate without
being consumed.

**The functions.** Every one the Help lists, each given an argument whose
answer is only right if the function is the one it claims to be (`log` is the
natural one, `ramp` is zero below zero, `sign` is −1 below), and each checked
against a central difference as well — a function is not much use in a rate law
if it cannot be differentiated. Then the three that are refused there, each for
its own reason, and the same three working in `<PARAMETERS>`, which is where
they are allowed.

**The two ends of the column.** The third-type (`robin`/`cauchy`) inlet and the
`free` outlet are Danckwerts' pair, and together they make the column a closed
account: what the flow brings in, less what it takes out, is all that changes
the mass. That is an identity, so it is checked as one — it holds to 6e-16,
while a `dirichlet` inlet is 6.7 % out, because it adds a diffusive flux on top
of what the water carries. Then the profile against van Genuchten and Alves'
flux-type closed solution, at two grids, since the error has to fall by four per
doubling or it is the formulation that is wrong rather than the resolution; and
the same comparison for a `dirichlet` inlet, which is solving a different
problem and must not come out looking like this one. One cell (since
2026-11-17) is a stirred tank: salt flowing into it at c_in (1 - e^-t/tau), tau
the 4 s the water takes to cross it, within 1e-8 under both advection schemes;
a column of no cells is refused.

That solution needs an `erfc` the rest of this file does not. Its third term
multiplies `erfc` by `exp(v·x/D)`, which reaches e⁵⁰ at the far end of the test
column, and Abramowitz & Stegun 7.1.26 — used everywhere else here — carries an
*absolute* error bound of 1.5e-7, which that factor turns into 1e14. The block
uses the Numerical Recipes form instead, whose bound is fractional.

**The water at the left end as it changes** (`<INFLOW>`, since 2026-11-17). A pulse of salt, 1e-3 for 3e4 s, then none, on 60 cells. With nothing reacting the column is linear, so the pulse is the step less the same step started 3e4 s later: at a dirichlet face with the flow, 9.9e-10 of the pulse; at a robin face, 9.8e-10; under Nernst-Planck at a dirichlet face with no flow, a binary salt (Na+ 1.3e-8, Cl- 2.0e-8 m2/s) whose one ambipolar D keeps it linear over a background of 1e-4, 4.3e-10 -- the run started again once, at 3e4 s. The left face's constant in each stretch, and the waters flowing in from each time on; what came in, as the worker's budget has it, the flow times the pulse to 1e-12, the account open by 1.4e-6 of the pulse (its trapezoid of the outflow); the flux through the left end the pulse's to the stored point at the change and none after; a first time of 0 the water from the start. Refused, each saying why: in a batch, at a wall (`LEFT = neumann`), a mineral, times that do not go up, a count that does not match the times, a name that is no species, a species twice, a first line without `t`, no species.

**A reservoir at an end** (`LEFT = reservoir`, since 2026-11-11). A face held at
the water of a reservoir that the chemistry changes and the column does not
drain: a cell outside the column with the model's chemistry and no transport.
Each check is against something that code does not produce:

- skbrtm's benchmark 5, written out again: A → B diffusing in from a face at
  A₀·exp(−k₀t), against its closed solution, exp(−k₀t) times Crank's slab. On
  100 power-law cells it is 7.7e-5, 1.4e-5, 8.3e-6 and 1.2e-8 of A₀ at 1, 10,
  30 and 100 days.
- The reservoir's own water against the batch solution, to 1e-11.
- With the flow as well: exp(−k₀t) times the same column at a dirichlet face
  where nothing reacts. That is an identity of the discrete equations, and it
  holds to 1e-10. With a rock matrix behind the column and the decay on the
  whole inventory, it holds in the water and the rock alike, to 7e-11.
- What the column gains against what crosses its two ends, the left face read
  off the reservoir: 6e-15.
- With nothing reacting it is the dirichlet face; at the right-hand end, the
  left one mirrored.
- The Jacobian against a difference, with a second-order reaction in the
  reservoir and the column. Nernst-Planck across the face against the
  dirichlet face's rates, and its Jacobian against a difference. The activity
  gradient's Jacobian against the dirichlet face's, entry for entry; it holds
  ln γ at any face, so a difference finds it out on a plain column too.
- Equilibria held all through the run, in the reservoir as in the column: its
  water at the end against a batch run of the same water, to 7e-15.
- `<INITIAL>` naming `left`: over `left=`, an expression read as the cell
  beside it, `fixed` holding it there alone; refused where that end is no
  reservoir, and with `matrix`.
- The worker's budget: a tracer through the reservoir's face against the
  dirichlet face's, to the solver's tolerance. A and B together close within
  the budget's own summing of the flux over the stored points, 2e-5 at
  rtol 1e-8, which a dirichlet face leaves open just the same.

**Transport.** Diffusion against `erfc`, and not at one grid: the error has to
fall by four each time the cells are doubled, which is a far stronger statement
than any single number being close. Advection against Ogata–Banks, compared at
`D + v·Δx/2` because upwind differencing adds exactly that much numerical
dispersion. Mass in a closed box, on both the linear and the log grid, to
within 1e-12. A closed box relaxing flat to the mean. And a species with no
diffusion coefficient staying exactly where it was put.

**The Jacobian.** Against a central difference, on the built-in model in both
modes and in two states. Central rather than forward for a specific reason: a
rate quadratic in a species — and the radiolysis set is full of them — has a
true derivative of zero where that species is zero, and a forward difference
returns `k·h` there. That is an error in the question, not in the Jacobian, and
an earlier version of the check reported hundreds of them.

**Dual porosity: a rock matrix beside the fracture.** Two references that know
nothing of each other. First, SKB's own implementation of the formulation in
TR-19-06 (FARFCOMP), whose layer thicknesses, rates and release curves were
dumped once into `farf-fixture.json` — the same dump the `kompartment` tool
holds its far-field block to, from which this copy was taken. Those cases say
`MATRIX_GRID = reference`, FARFCOMP's own layers, which are no longer the
page's default. The layer
thicknesses come out bit for bit (the FARFCOMP root-find is reproduced step for
step), every rate — advection, dispersion, wall exchange, layer to layer — to
one part in 10¹⁴ in five cases, twenty layers from 4×10⁻⁸ m among them, and two
release curves to 2×10⁻⁹ and 2×10⁻¹⁰ against a bar of 10⁻⁷ at rtol 10⁻⁹. Second,
Neretnieks' closed solution for a step into a fracture beside a semi-infinite
matrix, which the breakthrough follows and converges on at the upwind scheme's
first order as the fracture is refined. Then a closed dual-porosity box
conserving mass to 10⁻¹⁴ and settling to exactly the capacity share between
water and rock; a first-order loss in the rock running at ε·k/R_m on the water
and at k on the inventory; and the refusals and warnings.

**A far-field path as Kompartment has it.** The page's defaults for a rock
matrix are Kompartment's for a new far-field path: twelve layers matched to
diffusion into the rock, the first worked out from the path, and the rock going
on past the release point (`RIGHT = semi-infinite`, with the cells past it
counted as Kompartment counts them). Checked without Kompartment: the defaults
themselves; `TRAVEL_TIME`, `TRANSPORT_RESISTANCE`, `Kd=` and `Kdf=` read back
as the velocity, the wetted surface and the capacities they stand for, and the
refusals where two of them disagree; the extra cells inheriting what a line
reaching the last cell gives, and not a source of the first; the flux through
each end against the column's own balance — what the cells gain is what crosses
the left end less what crosses the right, to 10⁻¹⁴, for six pairs of ends and a
rock matrix; and the model's transfer function, (sI − J)⁻¹ at real s with the
release read off it, against FARF31's exact one from TR 90-01: 2.4 % in ln T
where T is above e⁻⁵, against 9 % for the old layers and a Danckwerts outlet;
four times closer on 40 cells, which is the second order of the fracture's
central scheme; and twelve matched layers no worse than twenty. Then, last
because Kompartment's module is an ES module the test has to wait for, section
9 reads `kompartment/src/domain/farfield.js` itself, on five paths among which
its own far-field example: the matched layers bit for bit, the count of cells
past the release point over twenty pairs of N and Pe, every entry of its
transport matrix and of its chain's ingrowth seen through the capacities
(A = C·J·C⁻¹, C = R in the fracture and a_w·R_m·d_j in layer j) to 5×10⁻¹⁶, and
its release weights.

Three things the block taught, kept as comments:

* The Neretnieks convergence levelled off at 10⁻² whatever the fracture did,
  because the *matrix* grid was the floor: 24 layers from 10⁻⁴ m. With 80 from
  10⁻⁶ m the fracture's own first order shows through (ratios 1.87, 1.83,
  1.71). A convergence test has to know which grid it is refining.
* A `<PARAMETERS>` line naming a fracture cell also applied to the rock behind
  it, so a unit source into the water also fed every layer of rock — and a
  unit release delivered 5.5, which is exactly 1 + a_w·ε_m·d_max. The `fracture`
  and `matrix` words on those lines exist because of it.
* Decay written as a rate on the water is wrong by more than half in a sorbing
  matrix (0.717 against 0.116), because it should remove the same share of the
  sorbed mass too. `on = inventory` is the difference, and the "sorbing" release
  case is what proves it: to 2×10⁻¹⁰ one way, 0.6 out the other.

**Sources that follow the clock: a release history.** `t` in a rate law is the
time, checked against the closed form of a loss that fades, k·exp(−t/τ)·[A]; a
Jacobian that reads it is not called constant; a parameter may not be called
`t`. A `<TABLE>` is read in a rate law at the clock -- `name(t)`, with a column
by name or number when it has several, and `loglog` for a power law between
rows -- and never at a concentration. The run is started again at every corner
of such a table (`model.breaks`, handed to the driver), and the check that this
matters is a pulse of ten years in five thousand: with the restarts it is
integrated to the table's own integral, without them the NDF has grown its
steps over the quiet stretch before it and steps clean over it -- the store
comes out exactly zero. The corners follow the argument when it is a line in
`t`, and there are none for one that is not. End to end, a release history
that rises, holds and falls over twenty thousand years, through Kompartment's
default far-field path, is put beside FARF31.html's convolution of the same
history with the path's exact response: for Ra-226 the peak is 30 %, 7.3 % and
1.8 % high on 20, 40 and 80 cells, the second order of the fracture's scheme.

**What skbrtm's databases needed.** Reading skbrtm-main's examples called for
six things the format lacked, and each is checked against a number worked out
independently rather than against the code's own output:

* *The syntax.* `Fe(OH)3` as a name; `[A]**(2/3)` and `10**-3` in a law, and an
  exponent that is a constant of the line or a parameter varying by cell, each
  with a Jacobian that agrees with a difference; `kr = 1.33*10**12` and
  `kb = kf/4` as constants; `c = [B]` as an alias, whose extra Jacobian entry,
  `-k[A]`, is read out of the pattern; arithmetic in settings and species
  lines; and skbrtm's biotite rate law, passed through verbatim, against its
  value by hand. Since 2026-11-08 a name on the line may stand for an expression
  that reads the water (`x = c*(1 - [B]/cmax)`, `y = exp(-0.1*b2)`), the law the
  same as written out (to the bit) with its Jacobian; a name used before it is
  given, one a rate law reads already (`TK = [B]`) and one given twice are
  refused; and a power's exponent may read the temperature and be negated,
  `10^(-pk)` with pk in TK and `[A]^(-n)`: the derivative of a negated
  exponent was not folded to 0, and `-(n)` read as depending on what n did not.
* *The grids.* A power-law grid's faces at `L(i/N)^3` to 1e-20, `FACES` as a list
  and as an expression in `i`, `GRID_RATIO`, and `SURFACE_LAYER`'s first cell; a
  closed power-law column conserving its content to 4e-15; and skbrtm's own b1
  benchmark -- Crank's slab -- on it: 1.4e-4 at ten days with 50 cells, and
  exactly four times closer with 100, which is second order on a grid this
  uneven.
* *A surface.* `w`, `xl` and `xr` are the cell's width and faces; a site
  density written per m² over `w` is the same amount per m² on three grids; and
  the reason for `SURFACE_LAYER`: a second-order surface reaction whose product
  per m² moves 69 % between 10, 20 and 40 cells without it, and 2.5e-6 % with
  it.
* *Tables.* Interpolated at the cell centres to hand-worked values, held flat
  beyond the ends, the same through `interp(t, x)`, and a `log` table a quarter
  of the way along giving `0.1^(1/4)`; refused when x does not increase, a log
  table holds a zero, or a rate law reads one.
* *Held cells.* A cell held with `fixed` in `<INITIAL>` stays at 1 while feeding
  its neighbours; a species held in cells 5-9 stays at zero there while the
  reaction makes it everywhere else and the reactant still decays under it.
* *The importer.* A small skbrtm case written into the test -- script order and
  time span, decimal commas, bounds, a name in two cases, `<=` and a bare `=`,
  skbrtm's `(kr/kh)`, `boundary_values`, `units:` with a colon, a lone `cell_id`,
  a species constant in one cell, a value per cell width -- opens, compiles and
  runs, with each of skbrtm's four misreadings named. When skbrtm-main is in
  `~/Downloads`, its five cases are opened and run as well. A Dirichlet end
  where something reacts opens as a reservoir holding what skbrtm puts in that
  cell: `boundary_values`, the value per cell width, the `constant` species,
  held there and nowhere else. The first cell starts as the column does, and
  the reservoir's A decays as skbrtm's held cell does. Where nothing reacts
  the end is a face held at that value. One cell in no SOLUTION is said as
  one, and a constant of the parameters dict is written as a number is.

**The examples the page offers.** Every one of them is compiled and run here,
so the picker cannot hand a reader something broken, and the two with a
published answer are held to it: Robertson (1966) at *t* = 0.4 against
0.9851721, 3.3864e-5, 0.0147939, with *A* + *B* + *C* never leaving 1 by more
than 8e-15; and the matrix-diffusion example against the `erfc` its own comment
claims. The U-238 chain is checked on the thing that makes it a chain — deep in
the rock, where nothing flows, each short-lived daughter sits at its parent's
activity, λ·R_m·C, to within 0.2 %, across capacities from R_m = 1.2 to 143,
which puts the concentrations themselves a hundred times apart. In the fracture
it does not, because flow carries a nuclide away before its daughter catches up.

Until 2026-10-06 this check compared concentrations, λ_parent·C_parent with
λ_daughter·C_daughter, and passed to 0.06 % — because `on = inventory` made a
daughter of the parent's *concentration* times the daughter's own capacity, so
a daughter that sorbs harder than its parent was born with more atoms than the
parent lost (a stable daughter with R_m 100 gained 200 times what a parent with
R_m 0.5 lost). Comparing the chain's ingrowth with Kompartment's, entry for
entry, is what showed it. A daughter is now born of the parent's whole
inventory and takes up its own share, as in Kompartment and FARF31, and a
closed rock cell keeps its atoms to 10⁻¹⁶.

That last check was first written the other way round — that decay written
`on = water` would leave *more* Th-230 in the rock, since its own removal is
throttled by ε/R_m. It leaves 3e6 times *less*, because the same throttle is on
its production from U-234, and the source dominates. The secular-equilibrium
form says something true about the chain instead of something plausible about
one term of it.

**The time unit.** `TIME_UNIT` converts nothing, so the check is that two models
differing only in the word give the same numbers, that every spelling resolves
(`s`, `min`, `h`, `d`, `a`, `yr`, `YEARS`), and that one it does not know is
refused.

**The pattern the Jacobian tab draws.** The whole pattern cannot be posted to
the page for a long column, so the worker folds it into three blocks — a cell
against itself and against each of its two neighbours. `test-model.js` checks
that those three put the matrix back together exactly (20×363 + 19×27 + 19×27 =
8286, the model's own `nnz`) and that nothing reaches past one neighbour, so the
picture cannot be silently incomplete. `test-ui.py` then counts painted pixels
on the canvas: an earlier version filled each cell's block solid, which made a
batch model a single square and told the reader nothing, and a filled block is
exactly what a pixel count catches.

Read the counts it prints with one thing in mind. An entry far below the
largest in its column cannot be measured by differencing at all: the change it
makes to the row is lost under the change the big ones make. Those are counted
as *below the noise floor* rather than as failures, and the floor is derived —
roughly `eps·|f_r|/h` — rather than guessed at. Guessing it is what let an
earlier version call an exact zero a disagreement.

**Per-cell parameters.** A dose profile `1.0·exp(-x/3e-5)` against the analytic
profile it is meant to be, in every cell, with the Jacobian still exact; a later
line overriding an earlier one; and a name that is neither parameter nor species
still refused.

**The mass matrix.** `R=2.5` against `exp(-kt/R)`, which is the statement that R
divides the reactions and not just the transport; `R=4` against `erfc` at `D/R`,
which is the statement that it divides the transport too; a per-cell `R` taken
from a parameter; and `R=0` refused rather than quietly turned into an algebraic
equation.

**Equilibrium.** Water autoprotolysis from a badly wrong start, checked on three
counts at once — the product reaches `Kw`, the two come out equal, and the charge
difference is the one it began with — because a speciation routine that hits `K`
by quietly losing mass is the likely way for this to be wrong. Then a carbonate
system of three coupled equilibria, where no hand-written start is right, with
all three `K`, the total carbon and the charge all checked. Then `kf` given as
well, so the pair is integrated: the product has to stay at `K` while the rest
of the chemistry carries on unchanged. Then a transport model, to catch a
speciation that only ever ran in cell 0.

What the conserved totals are is worked out from the stoichiometry alone — the
left null space of the equilibrium matrix — so the check that the basis comes
out as expected is a check on that derivation, not on a table of elements the
page does not have.

**Minerals at saturation** (`mineral`). What a mineral line and a relation
with one may say (no `D`, one mineral to a relation and one relation to a
mineral, no `kf`, never held), and `immobile` keeping a species where advection
carries one with no `D`. The start precipitates calcite from a supersaturated
water (SI 0 to 2e-15, Ca and C conserved) and dissolves what little there is in
an undersaturated one. Held, acid dissolves calcite at saturation (to 2e-15,
the totals to 2e-15) until one event where the last of it goes. The event's
instant is checked apart: the start with all its calcite put in the water and
the acid added by then, speciated afresh, is just saturated with none of it
(SI 9e-11). A point stored before the event is read back with its calcite; a
Ca source precipitates calcite at an event; a column's acid front dissolves it
cell by cell, ten events in order; and under `ACTIVITY` the saturation is in
activities. The Jacobian is checked with the mineral there and with none. And a
water at saturation with none of the mineral, as PHREEQC leaves one, 4e-10 over
in ln: the start leaves it at none, its "precipitates" starts at -1.6e-9, and
calcium added at 1e-11 mol/s precipitates calcite 0.2 s in, the run holding
it (watched past saturation by 1e-12, the event started at +4e-10 and never
fired: no calcite in the run, the water read back at saturation all the same).

A held column's stored points are read back cell by cell (the run's own
modes found again from each state): at saturation wherever there is calcite,
and none at all where there is not. That check guards two faults the PHREEQC
tab showed: an absent mineral's amount was iterated towards zero with a damped
step and left at 1e-29, which read as "some calcite" in a water at SI -7; and
the polish stopped at the first cell whose residual stayed above a tolerance
set under rounding (1e-16 against relations of size 30), leaving every later
cell as the solver had it. The amount is now set to zero, the tolerance is not
below 1e-13, and every cell is settled whatever another does.

**What the run held against what is shown** (`asHeld`, since 2026-11-16). A
stored point is shown as its cell's water settled on its own, so a run that
missed a mineral coming in still shows it: the read-back forms it. After every
run the worker sets each amount the run held as it is (a mineral, a gas of a
bubble, a member of a solid solution) against what is shown, at every stored
point in every cell but those at events, where the state is the instant before
the change. They may part by a hundred times rtol of the cell's largest total
(at the start, or then if more), and held by complementarity by the bend as well
(4 eps times the root of the mineral's own scale and that total). The acid
column's calcite is as held to 4e-5 of what it is allowed; taken out of cells 5
to 9 from the run's middle on with its totals left, as a missed event leaves
them, the read-back forms it again and the check names cells 7 to 9 (5 and 6
are dissolved by then), that point, none held and 2.2e-4 shown, 950 times what
is allowed. One point's calcite moved by half what it is allowed passes and by
twice it does not (0.500 and 2.000). The worker sends it with a run, and none
for a model with no mineral. The stall column holds within the bend by
complementarity (3.4e-2) and as held at events; P1 going over to P2 is as held
but at its event, where counted both are named, the whole amount on the other
side. Every example the page offers that holds a mineral is as held. On a
column whose events were watched past only 1e-12 (the margins before
2026-11-16), where two waters PHREEQC left saturated mixed, the check named
calcite in all 20 cells from 12 s, 465 times what is allowed; over the model
and PHREEQC suites' 300-odd held runs the most any amount came to was 0.074 of
it (the bend), the most at events or in a group 0.0016. The runs the tabs make
are set against what is shown the same way (`rtmUnheld`): the calcium source
swept over TEND, run as the uncertainty's draws read at times, each constant in
turn, its rate fitted to what its own run measured, and a run checked by a
careful one, every run as held; with the model's read-back made to show 1e-4
more calcite than held after 1000 s, every run of each names Calcite, 1e-4
apart, and the fit all 11 of its runs, the fitted one among them. On the page
with no worker (test-ui), the same read-back puts the warning in the status of
a run, of the careful run that checks it, and of a sweep of TEND naming the run
where the two part most.

**Minerals held by complementarity** (`MINERALS = complementarity`). The acid
column above held by the smoothed Fischer-Burmeister equation in place of
events: no event where the ten of the event run were, its calcite within 1e-10
mol of theirs (of 2e-4) and its calcium within 6e-8 of itself at six times, and
each cell's calcite read back as none within 0.2 s of its event. Then a column
made with the same four relations: a water saturated with calcite (speciated in
one cell with calcite to spare) flowing into another saturated one with none,
so that the cells the inflow reaches sit at saturation with little or none of
it. Held by complementarity the run goes through with no event (1,038 steps);
held by events, with 8 at rtol 1e-6 and at 1e-8, the same column, pH within 2e-5
and calcite within 2e-10 mol of 1.7e-4. Every stored point of the first is read back saturated where
there is calcite (to 2e-15) and with none and not supersaturated where there is
not, no cell unsettled and nothing below none; and rtol 1e-6 and 1e-8 agree to
8e-12 mol of calcite (of 1.7e-4). The Jacobian is checked at the start, half
way and the end of the one and at the end of the other, cells on the bend among
them. With the electron, where each cell's species are the speciation of its
totals, the row is in that speciation in the cell's components (reducedResidual):
the same column with an iron couple and the electron in both waters runs with
no event, its pH within 4e-7 of rtol 1e-9's and within 9e-7 of the column
without them held in place, read back as cleanly, and the projected form's
Jacobian checked at the end; the state it ends on is a step the solver may take
(the model's stepCheck), and the same with Fe+3 in one cell moved off its
speciation, the totals as they were, is not (the column without the electron
has no such check); and the redox plume example, five minerals under
Davies, run both ways to 20 days, its minerals within 4e-9 mol and what is
dissolved within 2e-5 of itself. Held by events, the column with the iron is
the same at rtol 1e-6 and 1e-9 (8 events), pH within 2e-5. It does nothing,
and says so, where nothing is held all through the run; a mineral given
dissolve_only still comes and goes at events, and so does every mineral of a
model with the electron whose cells are worked out the full way (here because of
such a mineral), the warning saying which and why; MINERALS takes events or
complementarity. The model counts the minerals it holds so (1 of 1, and 0 under
events), and in test-ui.py what is solved says the calcite of a batch is held by
complementarity with no events.

Two faults the column showed while it was made. A bend of 1e-8 against rtol
1e-7 was narrower than the Newton iteration's own last corrections, and crossed
at every one of them: where two saturated waters met in a column, a cell that
had hovered at saturation for a year had its calcite flung to 1e5 mol. And the start, put on
the relations exactly, is off the smoothed row by eps root 2 wherever a water is
saturated with none of the mineral, which no shorter step mends: the run stopped
at t = 0 at a step of 1e-319 s. The bend is 1e-3 now, the amount is measured
against what the water can take up of it, and the start is polished onto the
smoothed rows cell by cell.

And a fault of the events these columns showed. A mineral that has just
precipitated has the little the totals leave over its saturated water, which can
come out a rounding error below none (-9e-19 of calcite), and a mineral that has
just dissolved away leaves its water saturated to a rounding error either side;
the solver sees a crossing only where an event's sign changes, so watched
against none and saturation themselves the next event could start already
crossed. Held in place, it fired again at once: the column of two saturated
waters spent 200 events by 56,000 s of the 4e6, and a reader's calcite column
2,000 in 1.6 of its 120 years. Projected, it never fired: the run held a
calcite that was gone, its amount ran to -6.7e-4 mol, the cell's totals drained
to a pH of 4.1, and the column came out differently at each tolerance (cell 10
at pH 7.90 at rtol 1e-6, 8.38 at 1e-9, against 7.89). And a water PHREEQC
leaves saturated with calcite and none of it is over by PHREEQC's own
tolerance, a few parts in 1e12, which the start leaves at none (it
precipitates a mineral only past 1e-9 in ln): watched past saturation by
1e-12, its "precipitates" started crossed, and where two such waters mixed no
calcite formed in the whole run -- what was shown was each water's calcite
read back, which falls as the water comes back to the inflow's, so that the
calcite looked to dissolve behind the front and travel with it (test-phreeqc.js,
4b). Each event is now watched past twice what the start leaves as it is: past
the bound by 2e-12 of the cell's largest total, and past saturation by 2e-9 in
ln (heldEvent, roundM, SAT_ROUND), a bubble or a solid solution the same way;
every event check above holds as before.

**Totals that cancel.** A total with a minus sign in it is held to rtol of the
species in it, each counted as large as it is, as well as of itself. Halite
dissolving into fresh water, 20 cells over 1 m for 2e5 s (the column of the
fronts check in test-ui.py): its totals are chloride less sodium and sodium
and halite, and the first is nought but for rounding. Its weight, 1 over the
largest of itself and atol/rtol, 1e14 at the page's settings, is lowered to
1/0.2, the chloride and sodium in it; the other total's is left as it was. At
the page's settings the column runs in 515 steps, the halite gone from four
cells at the instants of a run at rtol 1e-11 (to 1e-3 s), sodium and halite at
1e5 s and at the end within 3e-7 of that run (of 0.1 and 0.8), and chloride
less sodium at most 4e-18 all through. Weighed against itself alone, held to
1e-20 under the rounding of the 0.1 mol of each it is the difference of, every
Newton correction of it was that rounding times the step, and the step was cut
until the two fitted: 52,531 steps and 71,744 failed tries besides, nearly
all from 80,000 s on, and 7.9e-6 off. The examples that hold their equilibria end within
3e-5 of where they ended before, half of them to the digit, the plume in 2,830
steps where it took 3,019.

**Activities and saturation in rate laws** (`{X}`, `I`, `SI()`, `SR()`,
`<PHASES>`). Each against the same quantity worked out apart: `{H+}{Ca+2}` the
coefficients times the concentrations, `I` the ionic strength (a parameter
called I wins), `{X}` the concentration without `ACTIVITY`, `SI(Calcite)`
log(IAP/K) in activities and 0 for a mineral held in `<EQUILIBRIUM>` while
there is any. Calcite dissolving at `k*(1 - SR(Calcite))` ends on the state
calcite held at saturation has, every species to 5e-15, and the Jacobian
follows each quantity through every ion it reads. A phase that is nowhere is
refused.

**Diffusion that keeps the charge** (`DIFFUSION = nernst-planck`). A step
of HCl in a closed column, on a column the spread does not reach the ends of:
each species on its own, the acid runs ahead of its chloride (a sixth of the
step in charge) at its own D (5e-4 of the closed solution); coupled, H+ and
Cl- spread together at 2 D_H D_Cl/(D_H + D_Cl), within 2.4e-5 of the closed
solution, the water neutral to 3e-14. Equal coefficients in a neutral water
are left as they were (1.5e-15), the word is read, and the Jacobian holds,
every ion against every other across each face, beside equilibria held too.
The hand-off writes the setting with each species' own D (`-dw`) and not with
one D for all (test-phreeqc.js). At a Dirichlet end the coupling acts too
(since 2026-11-09; until then the end kept each species on its own): acid held
against a salt water puts no charge into the first cell (4e-16 of the largest
flux, where each species on its own puts in 0.86 of it), its Jacobian with
it. `DIFFUSION_GRADIENT = activity`, PHREEQC's multicomponent factor on each
difference, 1 + dln gamma/dln C between the two cells: by hand from the
cells' Davies gammas, every rate to 1.3e-14, with K+ nearly level where the
ionic strength is not held at 2.25 and a trace of Br- on one side (1e-15
against 1e-3) at 1; refused without ACTIVITY; acid against salt, coupled and
down the activities, neutral to 7e-15 and its chloride kept.

**What a run can be read as** (QUANTITIES, `<OUTPUT>`, `<DATA>`, since
2026-11-09). A species' name read as its formula: the charge left off,
parentheses, From PHREEQC's `UO2_2`, Gapon's `Ca0.5X`, a surface's `Hfo_w`, a
hydrate, and `e-` and `(Ca` as no formula. Each quantity of a carbonate water
under Davies against the same worked out by hand from the model's own
activity coefficients, to 1e-12: pH, I, the charge balance, the totals of C,
Ca and Na (Cl, in one species, has none: its total is the species), SI of a
phase of `<PHASES>`, a log activity, and `<OUTPUT>` -- an alkalinity, an
output of an output, `{H+}`, `SI()` and `{H2O}`. In a column, `x` is the
cell's centre, a parameter the cell's and `t` the time asked at. Seven
`<OUTPUT>` lines and six `<DATA>` tables refused, each with its reason.
Without ACTIVITY the noActivity model marks no species a solute (its water's
activity being 1), so the quantities say for themselves what is dissolved,
and list no log activity: it would be the log of the species itself. So
does the worker, for what a diagram can hold. An exchanger without ACTIVITY
makes that model for itself, and the water is still the water (since
2026-11-10, where it had no pH, no totals and nothing dissolved in the
composition): its pH 7, its ionic strength and its dissolved calcium among
the quantities, the calcium in the water and on the exchanger, every
species dissolved among the solutes a diagram can hold.
What each species is made of (since 2026-11-09, the Composition tab): in a
carbonate and sulfate water with calcite and gypsum held at saturation, a
dolomite dissolving at a rate and an exchanger, each element's species --
a solute's and an exchanged one's from the name, a mineral's from its
relation or its reaction (gypsum's water left out, dolomite two C), no H, O
or X; the sulfate's sulfur (SO4-2 and CaSO4, not HS-) and the carbonate's
equivalents (CO3-2 and CaCO3 two, HCO3- and CaHCO3+ one, CO2 none); and the
two quantities they make, `alk(CO3)` and `tot(SO4)`, by hand to 1e-14.
Valence states and couples (since 2026-11-10, the redox ladder): each
species' state of each element in it, from a name that is a formula with
one element left over once H is +1 and O -2 (Fe(OH)3- iron(2), S2O3-2
sulfur(2), a mean) and from the relations -- a complex its ions' (FeSO4
iron(2) and sulfur(6), FeHS+ sulfur(-2)), a mineral and a species on an
exchanger their ions' (calcite, FeX2), pyrolusite manganese(4) from the
electrons its half-reaction moves; a reaction with O2 tells nothing, which
would make pyrite's sulfur sulfur(6), so pyrite's iron and sulfur are left
untold. The couples, each relation with the electron in it between two
states, the oxidised first: NO3-/NO2-, NO3-/N2, NO3-/NH4+, SO4-2/HS-,
SO4-2/S2O3-2, CO3-2/CH4, Fe+3/Fe+2 and Pyrolusite/Mn+2, the water's own O
and H not among them.
Each element's total in each of its valence states (since 2026-11-10),
PHREEQC's TOT("Fe(2)"), the oxidised first: on the redox zones example's
water, nitrogen in three, iron, sulfur and carbon in two, each the sum of
its species by hand to 1e-15; manganese dissolved in one alone, so none;
and none in a model without the electron, the radiolysis default, whose
radicals and peroxides (CO3-, C2O6-2) are carbon(5) by formula.
The example run with steps a tenth of the run long: every point shown
keeps its iron and its manganese to 1e-12 and is its own speciation:
re-speciated from what it shows (`RtmModel.speciate`), each settles at
its first evaluation, its relations and totals holding there to 1e-13 --
the one a step after the pyrolusite has dissolved away among them, whose
FeS(ppt), none in the run, is 3e-45 in the state. (The one polishing step
moves a trace species by what the point's conditioning lets it: 2.8e-8 of
nitrate at 6e-19 at the moment the pyrolusite is gone.) Read as some, before 2026-11-10, its
speciation did not settle and the point was shown as the solver left it,
and before that as the speciation left it, the ferrihydrite dissolved
into the water as iron(3), the pe at 8 between 5.7 and 4.6 and the iron
5.4e-4 off. And the zones in order: oxygen
gone by day 30, nitrate by 52, manganese(2) and iron(2) then, the
ferrihydrite gone by 55, FeS holding the iron and the sulfate reduced by
160, methane. `MAX_STEP`: the same example, `MAX_STEP = 1`, run by the
worker, no step longer than a day and 193 points; the panel's Maximum
step, 5 days, in its place where it is given.
Redox zones along a plume (since 2026-11-10), the example run by the
worker as the page runs it, 2831 points: every tenth point shown is its
own speciation, re-speciated from what it shows settling at its first
evaluation, its relations and totals holding there to 1.3e-13 (the
polishing step moving FeS(ppt) at 7e-10 by 1.2e-10; nitrate at 1e-26 by
1.4e-6 where a front passed, 3020 points, while a total that cancels was
weighed against itself alone). A
mineral the run holds at none is read back as none: FeS(ppt)
in the oxic water ahead of the plume is 1e-33 or so in the state, the
arithmetic's, and read as some it was held at saturation where it cannot
be -- before 2026-11-10 223 of every tenth point's 303 did not settle and
were shown as the solver left them, the pe up to 6 % off, at 110 ms a
point, and 206 of them re-speciated did not settle either; 1.4 ms now. And the zones from the inlet by the pe -- methane
below -2.5, iron below 3, manganese below 10, nitrate below 12.5, the
oxygen -- at days 20, 30 and 40, each zone's far edge further downstream
each time: 3, 8, 12 and 14 m; 7, 12, 18 and 20; 11, 16, 24 and 26.
The plume's start with more calcite (since 2026-11-10): the example with
5e-3, 1e-2, 0.1 and 1 mol/kgw of calcite compiles and starts in a few
iterations a cell, 7 at most, each cell's water taking the same calcite,
7.43e-4 mol, whatever there is of it. Before, a species that starts at
none was placed by any relation whose other species were there, a
mineral's at none among them: FeS(ppt) at none in the oxic water put
Fe+2 at e^302, capped at the largest total, and every iron species after
it; the capped steps took 95 iterations a cell at 5e-3 and did not settle
in a hundred at 1e-2, which was reported as a singular matrix. A start
that does not settle (three iterations allowed) says so, not that the
matrix is singular.
The water as PHREEQC lists it (since 2026-11-10), as the worker answers
the Composition tab: the redox zones example's water at its last stored
point -- a ln gamma for each species and every quantity -- each phase's
log IAP less its log K its SI, to 8.9e-16 (pyrolusite, ferrihydrite and
FeS); under Davies every ion of one charge one gamma, over five charges;
the carbonate example, without ACTIVITY, every gamma 1; a run the worker
does not have, said so, for the page to send it.
A budget over the run (since 2026-11-10), as the worker answers the
Composition tab: what the column holds of an element or a species at
each stored point, each species weighed by its capacity and its cell's
water as the model's own balance is (a rock layer by the fracture's wall
area per water times its thickness), and what crosses each end summed over
the stored points. What no reaction makes or takes closes: a tracer to
2.4e-7 of what was there and came in, a tracer into the rock matrix, its
rock band among the bands, to 6.4e-6, the acid column's calcium between
the water and the calcite, all of the calcite dissolving, to 2.0e-6. The
redox zones batch's carbon made by its source, 1.6e-3, 1e-5 a day for 160
days, to 1e-9. And at a decaying nuclide's steady state (on its
inventory, R = 10 from a parameter) what comes in less what goes out is
k times what the column holds to 2.0e-10 -- the weights against the
fluxes through the ends, with no summing over stored points in it.
A nuclide's name is one atom of its element (since 2026-11-10): an
element and a number between 0.75 and 1.35 times its atomic weight is a
mass number -- U238, Ra226+2, C14, Cl36, He4, I129, Cs135, and tritium's
H3 -- where a formula's count is far from it and stays a count: O2, H2,
S8, C60, CaCl2. The U-238 chain's tot(U) is then its two uranium
nuclides' sum, by hand, and its uranium's budget the budgets of U238 and
U234 added, to 1.8e-15; the far field's Ra226 and the release history's
I129 and Cs135 each one atom. Until then each counted as its mass number
of atoms: tot(U) was 238 [U238] + 234 [U234].
What each species weighs (since 2026-11-10), for a concentration shown in
mg/kgw: by its name and the standard atomic weights -- Ca+2 40.078,
CaHCO3+ 101.094, CO2(g) 44.009, CaSO4:2H2O 172.164, UO2_2(OH)2+2 -- and
a nuclide by its mass number, U238 238, C14 14, H3 3; none for X-, CaX2,
Hfo_wOH, Tracer or the electron. A mineral by what its relation makes of
it, the water in it counted and the electron weighing nothing, as by
hand: ferrihydrite as Fe(OH)3, 106.866, pyrolusite as MnO2, 86.936, from
Pyrolusite + 4 H+ + 2 e- <=> Mn+2 + 2 H2O, FeS(ppt) 87.905, siderite
115.853, calcite 100.086, gypsum with its two waters; on a surface none.
The worker's summary carries them for the page.
A pore volume (since 2026-11-11), for a time axis counted in them: the
summary's travel time, TRAVEL_TIME where it is given, else LENGTH over
the pore water's speed |VELOCITY|/POROSITY, as by hand -- the freshening
column 2e4 s, the far field 100 a, the tracer 1e6 s, 0.5 m at 0.002 m/h
through a porosity of 0.4 100 h, the same flowing to the left; none where
the water stands, nor in a batch.
What each reaction does (since 2026-11-11): two quantities for each
`<REACTIONS>` line, its rate (on the right, mol/kgw a time unit, or per
time unit without ACTIVITY) and its extent (on the left with the amounts),
named by the line's equation. A first-order decay A => B at k 0.1 a day
over 200 days: its rate k [A] at every stored point to the last digit,
from the code the solver runs; its extent, the rate summed over the stored
points by the trapezoidal rule, A's start less A to 2e-4 of the start
(4.7e-5 measured over 123 points). A reversible C <=> D at kf 0.3 and
kb 0.1: its rate kf [C] - kb [D] exactly, and 1.4e-16 of its first once
it has settled. The plume: its organic carbon's extent, each cell's
times its width and summed over the column, what the budget counts the
reactions as having taken of CH2O, to 1e-6 (1.0e-7 measured): two sums
over the same stored points, the one of the rates, the other of what the
column holds and what crosses its ends.
The budget by each reaction (since 2026-11-11): what each `<REACTIONS>`
line made and took of what a budget is of, its part of the rate of change
the derivative gives it, weighed as the budget weighs it, summed over the
stored points; a line and one written apart that undoes it one reaction.
On the plume, while the worker keeps its run: CH2O's one line all of what
the reactions made of it, to 1e-6 (1.0e-7 measured); carbon, all of it,
made and taken by no line, the line moving it from CH2O to the carbonate;
H+ made six to each CH2O taken, to 1e-12 (1.2e-15), and as much taken
on by the relations, to 7e-6 of it, as they take most of the CO3-2; at cell 5
what the line took of CH2O at every stored point its rate, and its sum
its extent, to the last digit. A pair written apart, A => B and B => A,
does of B what C <=> D at the same constants does of D, to the last digit
measured. A chain A => B => C over 267 stored points: of B, line 1 made
A's start less A and line 2 took C, to 3e-4 of A's start (1.1e-4 and
5.0e-5), neither the other way. The built-in model, which has no
relations: for each of the 32 species a line moves, the reactions'
parts together are what the budget counts the reactions as having made,
to 2e-5 of what they made and took (5.1e-6 the worst).
What the relations moved, relation by relation (since 2026-11-11): for
every species, what the budget counts the reactions as having made less
what the lines made is what the relations moved of it; each relation's
extent is read off the balance of a species of its own, the one fewest
relations share. On the plume, for every species, the lines', the
relations' parts and the summing's error add up to the budget's, the
error under 2e-5 of what was made and taken (1.1e-6, Ca+2, the worst; a
least-squares fit over every species, tried first, let the big species'
errors spread into small relations' extents, NO2-'s as large as its own
flows); HCO3-, which only its own relation makes, all of it from that
relation, to the last digit; carbon, iron and calcium, all of each, moved
by no relation; CO3-2 taken on most into siderite. An acid added at a
steady rate to a water of the test's own held at saturation with
calcite: the calcite relation all that made Ca+2, the calcite dissolved
at every stored point to 1e-12 of it (6.8e-15), and H+ made by the line,
1e-4, and taken by the water, the bicarbonate and the CO2 relations, to
1e-12 of it (6.8e-16).
Each constant in turn (since 2026-11-11): the model as written, then each
constant raised and lowered 1 % of itself, one at a time (`rtmEach`); how
much a result moves is the change in its logarithm over the change in the
constant's. A decay A => B at k 0.1 for 10 days beside a C => D that A
never reads: A at the end, A0 e^-kT, moves -kT = -1 per cent for each per
cent of k, to 1e-4 (4.3e-8), and not for the other's (3.1e-8). A chain
A => B => C at k1 0.4 and k2 0.15 for 5: B's two the closed form's,
0.203102 and -0.451163, to 1e-4 (3.0e-5, the 2 % central difference's
own), and the closed form's own central difference to 1e-5 (1.8e-6, the
solver's). kk, a parameter a rate law reads, as a line's constant. The
built-in model's H2O2 at the end at the fuel surface: up 0.94 per cent
with the radiolysis that makes it, k = G*DOSE, G and DOSE alike to 1e-5
(1.3e-6: G and DOSE raised 1 % give products a bit apart, and the solver
takes 865 steps and 871); down with the three that take most of it. The
whole ranking of the built-in model, 135 constants and 271 runs, takes
218 s and is not in the test: 22 move H2O2 at the fuel surface by more
than 0.01 per cent for 1 %.
Each log K in turn (since 2026-11-11): every relation's and phase's log K
moved by log10 1.01 either way, its K 1 % more and 1 % less, the page
handing the worker each run's value; how much a result moves is the
change in its logarithm over K's. Calcite into water with nothing but its
ions: Ca = sqrt K (1.7e-15), half a per cent for each per cent of K, to
1e-9 (1.2e-13). An ion pair A+ + B- <=> AB at log K 2 with 0.01 of each:
the free A+ the closed form's, x + K x^2 = 0.01, to the last digit; its
exponent, -0.276392907, the closed form's own central difference to the
last digit and its derivative, -K x/(1 + 2 K x) = -0.276393202, to 1e-6
(3e-7, the difference's own).
Each constant in turn, through the run (since 2026-11-11): every run read
at the same 198 times by the solver itself, a hundred spread evenly and a
hundred in the logarithm (`times`, the solver's own output at them, not
interpolated afterwards), and at each how much each constant moves a
result. A decay's A, A0 e^-kt, moves -kt per cent for each per cent of k
at every one, to 1e-4 of kT (3.1e-6); a chain's B the closed form's
central difference at every one, to 1e-4 (8.2e-6), and its derivative
(3.9e-5); the calcite water's Ca half a per cent for each per cent of K
at every one, to 1e-9 (1.2e-13).
A mineral's dissolution front, as the Composition tab follows it (since
2026-11-11): halite in a column of the test's own, 20 cells over 1 m,
fresh water flowing in at 1e-5 m/s, the water at saturation holding S =
sqrt K = 0.1 of Na+ and of Cl-. The length of column cleared of halite,
each cell its width times the share of its first amount gone, moves over
the second half of the run at v S/(S + M) to 2 %, M the halite in each
kilogram of water: 0.4, 5.5e-3 fast, and 0.8, 4.4e-3 slow; at the end it
is 0.4047 m from the inlet for 0.4000, and 0.2251 for 0.2222, within a
cell. On 100 cells the speed was 2.4e-4 off, but a run took 200 s.
`speciate` for a diagram: one cell of a column speciated alone, the other
left exactly as it was, and the carbon's total set there to 0.05 mol/kgw
through the conserved total that carries it, to 1e-12, the relations held.
A sweep's text (`RtmModel.withValue`, since 2026-11-09): a setting the
text gives and one it does not, added to `<SETTINGS>`; a species' start, its
comment kept; an exchanger's capacity after its word; a start where the line
has none; what flows in, and where nothing did; every line of a parameter,
its cells and scope kept; a parameter that is not there refused; and the
number the text gives each (`RtmModel.valueIn`), null where it gives none --
an exchanger's capacity, not what it holds at the start. A sweep of a
parameter and a setting, every pair run by the worker's handler: A decays as
exp(-kk t) in each, the run the same to the bit as the text with those
numbers run by itself, and a TEND below zero refused for its runs alone.
A fit (since 2026-11-09, the worker's `fit`): kk of a first-order decay
measured exactly, from 0.1 to 0.25 to the solver's tolerance; measured with a
pattern of noise, kk and its standard error against the hand's (the residual,
log10 of the run over the measurement, is straight in kk: kk to 2e-8, the
standard error to 1e-6 by central differences at the end -- forward ones were
0.1 % off, half a step's bias); kk and the start of A together; a relation's
log K and a reaction's own constant together (B over A is K, the total grows
by q); a velocity fitted to a front measured along a column at one time; and
four refusals with their reasons.
Runs given one by one, as the uncertainty bands draw them (since
2026-11-09): each read at the same times asked for, A exp(-kk t) at each to
2.4e-10, the same to the bit as the text run by itself at those times.
The boundaries of a map (since 2026-11-09, the worker's `diagramBounds`):
iron's Fe+2, Fe+3, FeOH+, FeOH+2 and Fe(OH)2+ without activity
coefficients, where each species is a line in pH and pe from the log Ks, so
each boundary is a straight line and each point where three fields meet is
where two cross. On a grid of 11 x 9 every boundary point is on its line to
1.8e-15 and the three meeting points within 1.8e-15; on 101 x 81, where the
FeOH+2/Fe(OH)2+ boundary lies along the grid line at pH 3.48, to 2.8e-11
(two species within 1e-10 are a tie, the first taken: without that the
points along the line fell to either field as the rounding had it, the
refinement found boundaries along the grid line, and the map lost 7e-6 of
its area); on one with the point where three meet on a grid point, 3.5e-11;
and on 3 x 3 whose middle is that point, 2.9e-11. Each time the seven
boundaries are the same and the fields' areas are the frame's to 1e-15. A
crossing found at a corner of the grid has the corner's coordinates: tidying
an outline took both for points on a straight line and dropped the corner
(25 % of the area gone on 3 x 3), and now goes a point at a time. A mineral
stability map of calcite and gypsum of `<PHASES>`, calcium held, no
complexes: the boundaries where their indices are zero or the same to
3.3e-11, the point all three meet to 1e-15 (when a phase counted as over
saturation at an index of -1e-6, as the page's points do, the boundaries
were 1e-6 off; a mineral of the model's own counts by its amount instead).
Of the water as a run leaves it: the run kept, a run the worker no longer
has answered `missing`, and the run sent the same to the bit.
Eh (since 2026-11-10, `RtmModel.ehPerPe`): the quantity beside pe, in V,
ln 10 RT/F times the pe with PHREEQC's R and F at the cell's temperature --
in a column whose cells are at 10, 45 and 80 C and in a water warmed along
the clock from 10 to 90 C, exactly; none without the electron; a column of
Eh in `<DATA>`. The iron map over pH and Eh at 25 C, and in the same water
at 60 C: every boundary on its line, a point's pe its Eh over the volts of
a pe there, to 4.9e-11, the points where three meet to 3.6e-15, the iron
couple's boundary at 13.02 pe, 0.7702 and 0.8606 V; an Eh beside a pe, or
of a model without the electron, refused.
Activity ratios and the most stable phase per mole of an element (since
2026-11-10): K-feldspar, kaolinite, gibbsite and K-mica of `<PHASES>`
(phreeqc.dat's log Ks at 25 C) over log a(H4SiO4) and log a(K+)/a(H+), each
phase's saturation index over its aluminium, without activity coefficients:
every boundary on the line the log Ks give, to 4.6e-11; gibbsite, kaolinite
and K-mica meeting at (-4.3925, 1.5505) to 6.4e-15; K-feldspar beside K-mica;
no field of none; the same map with a thousand times less aluminium
dissolved; quartz's saturation along -3.98 to 4.4e-16. Each phase's makeup
from what it dissolves into (K-feldspar K, Al and 3 Si), a mineral's from
its relation. Under Davies activities the ratio, the other axis' activity
and the pH the water's, held at each point to 1e-11, where the activity
coefficients stop moving; a ratio of an anion, of a species the model has
not, and a phase weighed by nothing, refused.
Sensitivity indices (since 2026-11-10, `rtm/js/rtm-gsa/indices.js`)
through the Uncertainty tab's path, on Kompartment's fixtures: EASI's
corrected first-order index GlobalSensitivity.jl's (4.4e-16); Borgonovo's
delta reduced for its bias GlobalSensitivity.jl's with its bootstrap
replayed (8.4e-15), and its interval SALib's, root B times as wide as
GlobalSensitivity.jl's (9.6e-15); PAWN's median over ten slices SALib's
exactly. On the Ishigami function, 2048 runs and a fourth input it never
reads: each first-order index inside its 95 % interval of the exact one
(0.3139 for 0.3139, 0.4282 for 0.4424, 0 and 0); delta largest for x2, then
x1, then x3 -- which matters only through x1, its first-order index
nothing -- clear of the unused input's; delta off the value's normal
scores, as the page reads it, within 0.015 of delta off the value; the same
seed the same intervals. A value 182 of 400 runs share exactly (x1 cut off
at 0.4): off the value itself delta is 1.5e13, its kernel densities
spikes; off the normal scores x1's 0.59, the unused input's 0.04, what
chance gives 400 runs; x1's first-order index 0.995. (On the sorbing front's
runs, 57 of 100 within 1e-4 of the plateau, delta off the value was 42.)
Principal components (since 2026-11-09, `RtmModel.pca`, Jacobi's rotations
on the correlation matrix): two variables correlated by r give 1 + r and
1 - r and components (1, 1) and (1, -1) over root 2, to 1e-15; six waters of
four variables of the test's own give numpy.linalg.eigh's eigenvalues (2.5.4,
on the same standardised table) to 1e-13 of the largest, each component an
eigenvector of the correlation matrix to 1e-14 and orthonormal, the
eigenvalues summing to four, the scores giving the standardised table back,
and a water put on the components where its own scores are; eleven waters
mixing two end members are one component, and a fifth variable the same in
all of them is left out; two waters, or one variable that varies, refused.

**Ion exchange** (`exchanger`, `exchange`). A binary Na/Ca exchange from an
exchanger all Na, against its closed solution (7e-14), the sites and the totals
kept to 1e-12; the same exchange written between the species on the exchanger,
CaX2 then taking 2 sites from the relations; a capacity loaded from a water
that stays as it is, Gaines–Thomas to 1e-12, with none of an ion the water lacks;
Gapon's Ca0_5X; an exchange species' coefficient its ion's, WATEQ with its own
a and b, Davies where both are 0, none without them, and out of I and the
water; `{NaX}` in a rate law the fraction, times its ion's coefficient under
`ACTIVITY`; a kinetic exchange with a `kf` relaxing to the same answer; and a
column of CaCl2 into an exchanger all Na. There the sites and the relation hold
in every cell to rounding, the Ca front sits at v t/R with R = 1 + CEC/(2 Ca)
and the chloride at v t, each within two cells, and the Jacobian holds, the
exchanger in the relations and out of the totals. Eleven texts are refused,
each with its reason.

**Surface complexation** (`surface`, `sites=`). Sites loaded from a water that
stays as it is, each fraction the closed form's (2e-15), the species out of I
and the water with n/sites for their coefficient; a one-site isotherm at a
fixed pH, the zinc and the sites given, against its closed solution (4e-15); a
bidentate species taking two sites, its fraction 2C/sites, the relation held in
fractions (1e-10); strong and weak sites, each kind its own total; `{Hfo_wOZn+}`
in a rate law the fraction; a sorption with a `kf` relaxing to the same
isotherm; under `ACTIVITY` the ions' coefficients and the surface's fractions in
one relation; and a column of zinc into bare sites with a Langmuir isotherm,
where the sites and the relation hold in every cell to rounding, the front sits
at v t/R with R = 1 + q(C)/C within two cells, and the Jacobian holds. Eleven
texts are refused, each with its reason, and a column whose surface is put on
its relations at the start only is warned of.

**The diffuse double layer** (`potential`, `area=`, `grams=`). A surface whose
one charged species takes protons at a fixed pH, against the same two
equations -- the relation with K exp(-F psi/RT), and Gouy and Chapman's --
solved by bisection: the potential to 1e-10 (60.92 mV, 15.4 % of the sites
charged where without the layer it would be 66 %), as amounts speciated and as
sites loaded from a water that stays. The potential is in the relation by the
charge it puts on the surface and in no total. A column of acid into a surface
that charges: the relation and Gouy and Chapman held in every cell to 1e-14,
and the Jacobian of the projected form at the start and on the way. Twelve
texts are refused, each with its reason, and `TEMPERATURE` is not said to do
nothing without `ACTIVITY` where a potential reads it.

**SIT** (`ACTIVITY = sit`, `<SIT>`). The coefficients against SIT written out
apart from the page's code: the Debye-Hueckel term with A at the water's own
a(H2O) (a fixed point, A taken at the a(H2O) it gives; the page gets there with one
Newton step on A's slope from the pure water's A, falling back to iterating where
the step crosses a corner of A's), the pairs counted both ways, a neutral species
paired with itself, eps1 I, and the water's activity from SIT's osmotic coefficient,
to rounding; their derivatives in I, in each partner, through A in the water's
activity (dGw, at every temperature under SIT: 1e-7 absolute at 25 C, which the
check missed until it was counted) and the water's in each species, against
differences (8e-7 with a step of 1e-4 of the value: at 1e-6 rounding dominates). The start, a run held throughout as salt raises I from
0.1 to 1.6 (every stored point on every relation in SIT's activities to 1e-12), a
fast pair, a rate law reading {X} and SR(phase), a column, and an exchanger whose
species take their ions' coefficients (NaX Na+'s, CaX2 Ca+2's): each with its
Jacobian. The electron under SIT, oxygen into a saline Fe and S water: every stored
point on every relation in SIT's activities to 5e-14, the pe from -2 to 11.5, and
the projected form's Jacobian at the start and the end, with an ion outside every
relation but paired and with an exchanger in a column of three cells; and the same
run at 150 C, on the vapour pressure, where A goes a part in 1e3 as far as ln
a(H2O): every relation to 4e-14 and the Jacobian at the start, the middle and the
end (this found the reduced speciation's later species missing A's ln a(H2O) term
in their gradients, 4e-4 off in the iron total's column; at 25 C it was too small to
see). Each cell is
speciated in its components and the sums of V, a set of species touching every pair
between two of the cell's unknowns; the derivatives run as dense gradients over the
unknowns and the outside species' concentrations. Six texts are refused, each with
its reason, and a and b under SIT are said not to be used. (A fixed species' own
column in the projected form misses its ln C in the relations, under Davies as under
SIT: harmless, as a fixed species never moves, and not checked.)

**A gas phase** (`gas`, `GAS_VOLUME`, `GAS_PRESSURE`, `Tc=`, `Pc=`, `omega=`,
`<GAS_PAIRS>`). A fixed volume: CO2 shared between the water and 0.5 L of gas as
the closed form shares it (bisection; the H+ excess the relations conserve, not a
charge balance, which the first version of the test assumed), Henry's law at every
stored point as CO2 comes in, the Jacobian. A bubble at 1 atm: it forms when the water
holds CO2 and N2 at 1 atm between them, at the time the closed form gives (1e-6), then
holds them in the closed form's shares (1e-9), every stored point on it; made and used
up, it forms and dissolves again, and the Jacobian with it there and gone. The electron
with a bubble: hydrogen from a rate law forms one, with no activity model and under
SIT, and in a column of three cells, each cell speciated in its components (the bubble
among the minerals' rows). Real gases in a fixed volume (25.5 atm) and in a bubble at
10 atm: each relation in fugacity, phi from the model's own Peng-Robinson at the run's
composition, and the Jacobian through every gas. Fifteen texts are refused, each with
its reason. The water at the gas's pressure (since 2026-11-17): CO2 into a litre of gas
at 50 C, ideal and real, to 337 and 213 atm, with molar volumes: at the end the run's
residuals are those of the same water held at the pressure the gas then has, to the bit,
and 0.45 and 0.28 from those at 1 atm; the Jacobian, every relation reading every gas
through the pressure, against a central difference at the start and at the end. N2 into
a quarter of a litre past 1500 atm (2093): the water held at 1500, as PHREEQC holds it,
reading no gas, the Jacobian with it. PRESSURE given holds the water there; under SIT
the water stays at PRESSURE, the warning saying so. (At the start of the redox column the Jacobian check differs in the column
of a total of 1.4e-9: the same with no gas at all, the difference step too large for
ln C there; with more H2 it checks.)

**Water taken away** (`EVAPORATION`, since 2026-11-17). A salt water at c0/(1 - E t) to
nine tenths of the water gone, and at c0/(1 + 2 t) with water added (1.4e-8). A calcium
sulphate water dried past gypsum's saturation, Davies, the pair held: the calcium and the
sodium in moles the same all through (1.1e-8), the water on gypsum's saturation once there
is any (9e-16 in log), the event at t = 0.7531939 where the closed form (the start's
water concentrated until IAP = Ksp, by bisection) puts it, the Jacobian; the worker's
budget of calcium, in moles to each kg at the start, closed to 6.8e-8 between the water
and the gypsum. Refused, each saying why: a column, the water gone before TEND, an
exchanger, a fixed volume of gas.

**The temperature** (`dH=`, `analytic=`, `TEMPERATURE`, `TK`, `TC`). log K at 50 C
against van 't Hoff's closed form and an analytic expression, which replaces logK and
dH; at 25 C logK or K as written. A batch heated from 10 to 80 C and back to 40 along a
table read at the clock: K at every stored point the one at its time (3e-16), the run
started again where the table turns. Each cell of a column held at 5, 25, 60 and 95 C
the one-cell model at its own temperature to the last bit, chemistry by chemistry: an
exchanger, a double layer, a gas in a fixed volume, a real one, a bubble of real gases,
the electron's held form, SIT, a mineral, and a mineral at 500 atm with molar volumes,
whose pressure term goes with the temperature; and heated along the table, every stored
state the start of a model at that time's temperature (4e-15). (An exchanger given a
capacity is loaded from the water at the start temperature, so its amounts are given
here.) One mineral over to another, P2 to P1 where their log K cross along the table,
at the closed form's time to 1e-8, and both given at the start, the other way.
Arrhenius on TK cell by cell, TC along the clock, a phase's saturation with its dH; a
fast pair's kb = kf/K at the cell's temperature without ACTIVITY (through AQ) and with
it, and one following the clock within 6e-7 of K (its kf = 1e6 lagging). Seven texts
refused. (The double layer's projected Jacobian differs in H+'s column, H+ held: the
same at a fixed 25 C, a known limit of the projected form with a fixed species.)

**Solid solutions** (`<SOLID_SOLUTIONS>`, `a0=`, `a1=`, `g0=`, `g1=`, `tc=`). MA and MB,
dissolving to A + X and B + X, the end members of MAB. At the start, ideal, binary and
binary with a gap, from five waters: each relation holds the water at the member's x
lambda, or inside the gap at the gap edge's activity (5e-14 in ln), the totals as given
(1e-15), two of the starts inside the gap; where there is none of it, no composition is
supersaturated (the largest sum x_q ln(IAP_q/(K_q a_q(x))) over x, a grid and then a
ternary search: the grid alone sits up to 1e-6 below the top). The gap for a0 = 3.43,
a1 = -1.82: the two compositions with the members' activities the same (2.9e-10;
PHREEQC's solve_misc stops at 1e-6), the spinodal between them where d2G/dx2 = 0, and
for a1 = 0 the regular solution's ln((1 - x)/x) = a0 (1 - 2x) (1e-8), none at a0 = 1.9
and one at 2.05 (PHREEQC's critical a0 is 2). Forming as X comes in, at the time the
closed form gives for the water 2e-9 past saturation in ln, as far as an event is
watched past it, ideal and with a0 = 1.5 (7e-11). Through the gap as B comes in: the
run stops where x_B comes to the gap's lower edge and where it leaves at the upper
(1e-8 at each), every relation held (2.2e-10). Dissolving away as X is taken out: both
members at none after it, no composition supersaturated. Under none, Davies and SIT,
with an electron and without (the projected form): the same run (5e-15), and the
Jacobian a difference's at the end of runs below, inside and above the gap. a0 and a1
at 50 C from 25 C, from `tc=50` and from `g0`/`g1` in kJ: the same start to the bit. A
regular solution (a0 = 2.2) heated along a table leaves its gap where the edge comes to
its composition (1e-15); where the temperature goes with time the gap is taken on to
round-off (the regular solution's to 2e-15), as PHREEQC's stopping point moves in jumps
of 2e-6 within a millikelvin and the run failed on one at 33.6 C. Twelve texts refused,
each with its reason. (Run a second time, the heated model started on the side of the
gap the temperature at the end of the first run gave, 75 C, where there is none, and
the start did not settle: a run's modes are set at t = 0's temperatures.)

**Pitzer** (`ACTIVITY = pitzer`, `<PITZER>`). NaCl alone is the single-salt form: ln
gamma+- and ln a(H2O) in closed form at 0.1 to 6 mol/kg (6e-15 and 3e-16), and without
K+ and Cl- the MacInnes scaling is off with PHREEQC's warning. J(x), which E-theta is
made of, from Harvie's Chebyshev series as PHREEQC takes it, against Pitzer's integral
by 20-point Gauss-Legendre quadrature at x = 0.001 to 100: within 6.6e-10, the series'
own accuracy; E-theta's first and second derivatives in I (the second for the Jacobian,
from the series' second derivative) against differences, 1e-9. Under the MacInnes scaling
ln gamma(Cl-) is KCl's ln gamma+- at the ionic strength, in closed form (1e-15), and a
water with no chloride is scaled by the Cl- it would have, as one with 1e-30 of it is (to
the bit). At 60 C a model is the same model at 25 C given each parameter's value at 60 C
(APHI given, the same at both; to the bit), and a parameter is its six terms as PHREEQC's
calc_pitz_param has them. The Jacobian of a water with every kind of parameter, held,
as fast pairs, in a column of three cells and with an exchanger, at three times each:
1432 entries, none off. At 150 C, on the vapour pressure times a(H2O): NaCl alone in
closed form with A_phi at the water's own a(H2O), the one the osmotic coefficient gives
with it, and F of a charge of 1 at that pressure (to the bit, and 1.4e-17 in ln a(H2O);
A_phi taken after one pass, at the a(H2O) the pure water's A_phi gives, as the page took
it until 2026-11-08, was 9.2e-10 off in ln gamma+- and 3.7e-11 in ln a(H2O)); the
derivatives the Jacobians read, in I, in each species and, through A_phi and the
pressure, in ln a(H2O), and ln a(H2O)'s own, against central differences at two steps
extrapolated (Richardson), on the vapour pressure and at 10 atm at 150 C, with APHI, and
at 250 C: within 5e-7, where without A_phi's and the pressure's part they are 1.3e-2,
5.5e-3, 6.8e-3 and 0.48 off; and the held water's Jacobian at 150 C on the vapour
pressure, with APHI and at 10 atm, 665 entries, none off (38 and 23 off before the part
was in it). Seventeen texts refused, each with its reason. (A held water with
an iron couple tied to the electron differs from the difference in two entries, Fe+3 and
e- in the column of a total, by 2 to 3 %: the same under Davies and SIT, to four digits,
so the projected form's and not Pitzer's.)

**LLNL** (`ACTIVITY = llnl`, `<LLNL>`). The coefficients against LLNL's forms written
out, with the tests' own tables: an ion's B-dot form with A, B and B-dot straight
between the tables' two temperatures on either side (a table temperature's own at
it), a neutral species given a= at 1, one given drummond Drummond's formula in
kelvin, one given neither 0.1 I, at 0 to 100 C on and between the tables' rows
(2.2e-16 in log gamma). A species on an exchanger takes its ion's B-dot form with its
own a, and its fraction (1.1e-16); the Jacobian of a held water with an exchanger and
Drummond's CO2 against differences at three times, 201 entries, none off. Eleven
texts refused, each with its reason.

**A form of water** (`activity_water`, PHREEQC's -activity_water, as an isotope
database gives HDO and D2O). Its coefficient a(H2O) times 0.018 under davies,
debye-huckel and llnl in 2 mol/kgw of NaCl, the water's activity 1 - 0.017 times the
sum of C: exact. A held water with salt coming in (HDO and D2O tied by a relation,
HDO giving D+ and OH- by another, in which the water's activity does not cancel),
whole and speciated in its components (an iron couple tied to the electron, so that
the reduced speciation, where the water's ln a is an unknown, carries it): the same
run to 3.6e-15, each relation holding in activities at the end to 8.9e-16, and the
Jacobian, whole, in components and under llnl, against differences at three times,
426 entries, none off. Refused, each with its reason: under ACTIVITY = none, sit and
pitzer, with b=, and on a mineral.

**Molar volumes** (`<VOLUMES>`). PHREEQC's calc_rho_0, calc_dielectrics and calc_vm written out
in the test: each species' volume (-Vm's ten numbers in PHREEQC's units, with b and the
terms in I; millero's six), a mineral's and the water's, and each relation's ln K less
sum nu V (P - 1)/(R T), at 25 C and 500 atm, 80 C and 50 atm, and 150 C on the vapour
pressure times a(H2O) (to the bit: the same operations). Held while 1 mol/kgw of NaCl
goes in at 500 atm, and at 150 and 110 C on the vapour pressure, which then falls with
a(H2O) (4.54 to 4.38 atm): every stored point on its relations to 7e-15 in ln K, and
the Jacobian against differences at three times each, none of 162 entries off. That
needed A and B's derivative in a(H2O) where the water can be above 100 C -- on the
vapour pressure the dielectric constant follows the pressure, enough to see (33 entries
off at 150 C without it) -- and the volumes' own, through the density, the pressure and
f. A fast pair's backward constant kf/K at the pressure (1e-15); SI in a rate law of a
phase of <PHASES> with its own volume, and an exchanger's relations, ln K less the
ions' volumes alone (exact); their Jacobians. At 1 atm and 25 C the volumes change
nothing and a warning says so; eleven texts refused, each with its reason.

**The conductance, the density and the viscosity** (`<CONDUCTANCE>`, since 2026-11-09).
PHREEQC itself checks them in test-phreeqc.js; here, what needs no PHREEQC. Pure
water's viscosity (Huber et al. 2009) at three of IAPWS R12-08's check values to their
six decimals, and at 25 C and the water's density PHREEQC's 0.8900239182946 mPa s to
2e-14. At infinite dilution the older equation falls below Nernst and Einstein's
conductance as the square root of the salt (8.16e-5 and 8.14e-4 short at 1e-8 and 1e-6
mol/kgw, Kohlrausch), and Falkenhagen's by the Debye-Hueckel-Onsager limiting law, its
relaxation and electrophoretic terms worked out in the test from SI's constants and
PHREEQC's dielectric constant (78.384): the slope -88.954 for -88.956 S cm2/mol to a
square root of mol/kgw. The textbook's 0.2289 and 60.32 take eps 78.54 and are 0.4 %
off it. The ionic strength is floored at 1e-10, so the slope is taken from 2e-10. The SAR
of the dissolved Na, Ca and Mg by hand (11/sqrt(3.5)); none without Ca and Mg; no SC
without `<CONDUCTANCE>`; an `<OUTPUT>` named SC keeping the name; twelve texts refused,
each with its reason.

**Sites that go with a mineral** (`sites= per=`). Made-up constants: calcium taken out of a
water over a mineral, which dissolves, its surface's sites 0.05 to each mole of it. At
every stored point the sites are 0.05 times the mineral (9e-16), the relations hold with
each species' fraction of them (1e-14), the zinc on them comes off into the water and the
total stays; the Jacobian against differences at three times, none of 203 entries off.
With a double layer whose area goes with the mineral too, 500 m2 to each mole: Gouy and
Chapman hold at every stored point at the area the mineral has there, the charge's balance
worked out apart, and the Jacobian against differences has the area's derivative in the
mineral's column. Amounts given with the sites start where loading puts them. Eight texts refused, each
with its reason, and a run that uses the mineral up stops and says why: the event fires
at 1e-4 of what the cell started with, as the species on the sites, held as ln C, cannot
follow them to none (without that the solver stalled at the crossing, 4000 steps in
1e-4 s). Since 2026-11-08 the mineral may have no relation and be made and used at a
rate, PHREEQC's kinetic_reactant: each reaction that changes it takes its sites with it,
0.05 of the bare site to each mole (compile adds them to its stoichiometry), so the sites
stay 0.05 times it (6e-15) as it dissolves to an eighth, the relations hold (1e-14), the
zinc comes off and the total stays; the Jacobian none of three times' entries off; a
reaction that writes the surface's species as well is refused; and one that uses the
mineral up stops the run (an event on its amount, as for the held one: without it the
solver failed at the crossing). The old refusal of a mineral with no relation became one
of a mineral in two relations, which an earlier rule (one saturation) refuses first.

**An exchanger's sites that go with a mineral** (`sites= per=` on a species on it, since
2026-11-08). Made-up constants: calcium taken out of a sodium chloride water over anhydrite
held at saturation, the exchanger's sites 0.1 to each mole of it in the form of CaX2 (0.05
of it a mole, PHREEQC's `CaX2 Anhydrite equilibrium_phase 0.05`). At every stored point what
is on the exchanger is 0.1 times the mineral (1e-15), and the relations hold with each
species' activity its fraction of what is on it now, n C over the sum of n C (2e-15) -- the
coefficient beyond its ion's ln(n/sum) exactly -- as calcium's share falls from 0.78 to 0.69;
the sodium and the sulphate stay; the Jacobian against differences at three times, none
off, without activity coefficients, under Davies and under SIT (each species on it its
ion's coefficient). The derivatives are the new part: a species' fraction reads everything
on its exchanger, d ln(gamma)/dC_j = -n_j/sum, carried through sitPartners into the
speciation, the held rows (actCols) and a rate law's activities. Then the mineral made and
used at a rate (each reaction changing it carries 0.05 CaX2 a mole), a column of 8 cells
with salt coming in, and the electron's projected form: the same to 1e-15 and the
Jacobians exact. Amounts given with the sites start where loading puts them; eleven texts
refused (sites= without per=, two species the form, EQUILIBRATE not always, a kf on it, a
capacity on the exchanger's line, amounts not making the sites, and the surface's rules),
and a run that uses the mineral up, held or at a rate, stops and says so. Before, an
exchanger's capacity was a fixed number of each cell, and the hand-off held one that goes
with a phase at its start: on the kinetic host in test-phreeqc.js that left CaX2 and NaX 7
times PHREEQC's by the end.

**A mineral's bounds, and one held at another phase's saturation** (`dissolve_only`,
`precipitate_only`, `force_equality`, `SI(phase) = target`, since 2026-11-09). Made-up
constants: calcium taken out of a water over anhydrite for 1e4 s, then put back. Under
`dissolve_only` the anhydrite is never above the 0.05 it starts with: the water supersaturated
(SI 0.96) while it is there, the anhydrite dissolving once the water is not (to 0.0386) and back
at 0.05 on the way up, two events ("Anh dissolves", "Anh is back at what it started with, and
precipitates no more (dissolve_only)"), the water supersaturated again after. Under
`precipitate_only` what it starts with is set aside: what precipitates beside it comes and
goes (0.0634 down to 0.0567) at saturation throughout, and in a water undersaturated in it
none of the 0.05 dissolves; with calcium taken out until what precipitated beside it has
dissolved again (17817 s), the 0.05 is left and the event says so, "Anh is back at what it
started with, and dissolves no more (precipitate_only)" -- a first version said it had
dissolved away. Under `force_equality`, from none: held at saturation below none
(-1.6e-4 to -1.1e-3). A pH-stat, NaOH dissolving as much as holds `SI(Fix_H+) = -8` while
acid comes in: the pH 8 exactly, the NaOH used 2.000000e-3 for 2e-3 of acid (2.0014e-3 under
Davies, the carbonate taking a little more as the ionic strength rises), the sodium kept to
4.4e-16. The Jacobians against differences at three times each, 214 entries and 225, none
off. Nine texts refused, each with its reason (a bound on what is no mineral, both bounds,
no relation, the relations not held all through, precipitate_only with force_equality, a rate
law reading a mineral set aside in part, and SI() with no mineral, no such phase or a log K of
its own). The first version held precipitate_only as a lower bound on the whole amount:
the water's part was then the difference of two large numbers, and the run stalled; what it
starts with is now an offset the state does not carry (`model.inert`), added back where the
amount is shown and taken off where a shown amount comes in. Measured once, not in the
checks: a `dissolve_only` mineral at its cap over 14 runs of 401 stored points (seven rates,
with and without Davies) is never shown above it, every point below it is at saturation to
8.9e-16, and none at it undersaturated -- the state at the cap is the cap to the last bit,
which the reading of a stored point's mode (amount at or above the cap) relies on. Rates that
take the last chloride or calcium out with a sink of fixed rate fail there with a plain
mineral as well.

**CD-MUSIC** (`-cd_music`). Made-up constants: a surface of two kinds of site with
protons on plane 0, sodium on plane 1 (and on plane 2 for the second kind), a chloride
pair across planes 0 and 1 and zinc split 0.6 and 1.4, in a water with a charge of its
own, acid going in. Against PHREEQC's equations written out in the test: at every stored
point each relation holds with each plane's potential to the charge it puts there
(7.5e-15), and sigma0 = c0 (psi0 - psi1), sigma0 + sigma1 = c1 (psi1 - psi2) and
sigma0 + sigma1 + sigma2 + sigmad = 0 with the diffuse layer's charge from every ion and
a fictitious one (9.5e-15 of the charges); the Jacobian against differences at three
times, 423 entries, none off. Nine texts refused, each with its reason.

**Redox** (`electron`, `pe=`). One couple at a given pe shares its element as
K/a(e-) has it, from none of one state (1e-12); given no pe, the valence
states set it (1e-12). Two couples tied to the electron are the reaction
between them written without it, as written and from none of the products
(1e-9). A held run with an oxidant consumed at k[Ox] against its closed
solution: the electrons it moves shared by the two couples by their K
(3e-10); fixed, the electron holds the pe and the couple with it. Oxygen past
the last Fe(2), with methane tied to the same pe: the pe jumps by nine and
the run goes through in 27 steps, none failed, at rtol 1e-8. A redox front:
Fe(3) water into a column of immobile reductant, the relations held in every
cell to 5e-15 and the front at v t/R with R = 1 + Y/Fe3_in, within two cells;
the Jacobian of the projected form (each cell's species the speciation of its
totals) against a central difference on a buffered column with ACTIVITY, at
the start and on the way (a cell the front has passed holds Fe(2) at 1e-12,
where no central difference can follow ln Fe(2)). The electron's activity
coefficient is 1, out of I and the water; a rate law reads it as [e-]. Ten
texts are refused, each with its reason. A reaction that takes electrons where
the relations are held (since 2026-11-08, for PHREEQC's kinetic reactants): X +
e- => Fe+2 is X => Fe+3, the couple and O2 sharing out the electrons, run for
run to the bit, and its Jacobian; without the relations held it is refused.

**Limited advection** (`ADVECTION_SCHEME = limited`). A front at a Peclet
number of 400 against van Genuchten and Alves's closed solution for the flux
inlet: the largest error 7.6e-2 on 40 cells and 7.2e-3 on 160, where upwinding
gives 1.9e-1 and 2.9e-2 (the checks: less than half and a third of upwinding's,
and a fall of more than six over four times the cells); nothing below zero; a
Jacobian that moves with the state and that a difference agrees with; and a
calcite column dissolved cell by cell with the relations held.

The slope is 2a²b²(a+b)/((a²+b²)² + E²), zero where the gradients differ in
sign. Van Albada's own, ab(a+b)/(a²+b²), was tried first: scale-free, its
derivatives are O(1) however small the gradients, so in a stretch flat to
rounding behind a front it took a slope of either sign from the rounding, and a
difference of the state could not follow it (55 entries off). This one starts
from zero with zero slope, and E keeps rounding flats smooth. verifyJacobian
also gained two things there: an entry under 1e-7 of its row's terms is set
apart, as one under rounding is, and a disagreement is taken again at half the
step and extrapolated before it is reported, which removes the h² of a central
difference across a slope that varies on not much more than the step. Entries
spoiled by 0.1 % are still caught. It no longer lets a held model's logarithms
set the step floor for its concentrations (ln C of 30 stepped Cl- at 1e-4 by
2 % of itself).

These checks, and the PHREEQC ones, found that the conserved totals were made
from the wrong species. The totals are the free species of the elimination,
and it took them in the order the text lists the species, so a PHREEQC water
(most abundant first) left its trace species free: the total made from Fe+3
was mostly Na+, Ca+2 and Cl-, in which the ferric species are a part in 1e10.
Arithmetic resolved them to a part in a million, the start was 1.6e-5 off
PHREEQC, and a held run stalled, Newton moving Fe+3 by 2e-6 against residuals
of 2e-14. The elimination now takes the least abundant species first, so each
element's most abundant species makes its total; the start lands on PHREEQC to
1e-9 and the runs go through.

**Activity** (`ACTIVITY`). The four forms of PHREEQC's rule worked out by
hand at I = 0.05 (Davies, WATEQ with a and b, b·I for a neutral species, 1 for
the water and for `z=0 b=0`), a(H2O) = 1 − 0.017 ΣC without the water itself,
the derivatives in I against differences, and A and B at 15 and 25 °C against
PHREEQC 3.8.6's DH_A and DH_B (to 1e-9; the formulas agree with PHREEQC to
3e-9 from 0 to 200 °C). `H2O` in a relation changes nothing without
`ACTIVITY`. With it, every relation holds in activities, worked out apart from
the page's code: at the start (9e-16 in log K); held throughout while salt
takes I from 0.1 to 0.5 (4e-15 at every point, carbon to 6e-16, the end a
fresh speciation of its totals, the Jacobian exact); and as a fast pair,
whose backward constant follows I (4e-11 at the end, the Jacobian exact). A
column with every relation held checks the Jacobian across cells. Wrong
words, temperatures and charges are refused, and settings that do nothing
say so. A and B are at the water's activity, as PHREEQC has them (the
density of water at the vapour pressure times a(H2O)): the closed forms
above take them so, and a 3 to 4 mol/kgw brine at 90 C, held throughout, is
the same run speciated in its components (an iron couple tied to the
electron) as whole (the couple untied), 4e-15, which needs the water's ln a
an unknown of the components' speciation wherever A and B read it; its A is
2.3e-6 off pure water's, and ln gamma(Na+) the closed form at its own
a(H2O) to 3e-17.

**Equilibria held throughout the run** (`EQUILIBRATE = always`). Held exactly,
the relations are linear in ln C and the totals are integrated, so the checks
are exact ones. Acid into a carbonate water: every stored point on all three
relations (5e-15 in log K); carbon, the chloride the source put in and the
charge to 1e-12 (about 1e-15 measured); and the state at the end equal to a
speciation, worked out apart, of the totals the end has. Then the Jacobian with
ln C and the totals in it, a state knocked off its relations put back, a method
without a mass matrix refused, `R = 2.5` weighing the carbon inventory, `H+`
fixed, a `kf` pair beside two held relations, and a closed ten-cell column with
five diffusion coefficients, carbon and protons conserved over it to 1e-10
(5e-12 after 800 steps). These checks found two faults, both fixed. The
speciation's convergence test was absolute in mol/L, so a held run started
6.6e-12 off its totals; it is relative now, and takes one Newton step more. And
the NDF weighed ln C against |ln C|, which let the Newton leave a part in 1e9 on
the totals and held a species at 1e-9 mol/L twenty times more loosely than
`rtol` says; ln C is weighed as it stands now, and a point is shown as the exact
speciation of its totals.

**The model text.** Nine things that must be refused with a message that says
what is wrong, and chemical names (`e-`, `H+`, `C2O4-2`, `UO2+2`) surviving the
parser, since those are what a chemist writes.

**Kompartment's solvers.** The derivative works out only the rates and the
Jacobian only their gradients, so the Jacobian is checked against differences
of the derivative once more. Which models say their Jacobian never moves (a
tracer column and the decay chain do, Robertson and the built-in model do not),
and that Rosenbrock 2-3 then forms it once; Rosenbrock 2-3, Dormand-Prince and
Auto against the NDF on the tracer column, Auto handing that to the NDF and
leaving A → B → C explicit; the other new ports on A → B → C against its
closed solution; and the first step and norm control reaching the NDF.

## A limitation the browser test found

The first version of the speciation put every species into the Newton
iteration, including ones no equilibrium mentions. That is fine until such a
species starts at zero — `ln 0` — and the matrix comes out singular. The model
tests all happened to speciate systems where everything took part; the browser
test, which put a product starting at zero next to a water equilibrium, did
not. Speciation is now restricted to the species the equilibria touch, and
`test-model.js` checks that a bystander at zero is left at zero.

## Two mistakes this file made, kept as comments

Both were the test being wrong about a correct answer, which is the failure
mode worth remembering:

* it read `y[1]` as B in a model whose species are declared `W, A, B`, and got
  A — which was exactly `exp(-5.5)`, the right answer to a question it was not
  asking;
* it expected the half-height of an advecting front at `v·t`. At this Péclet
  number the Ogata–Banks solution is 0.586 there, not 0.5. It now compares
  against the analytic half-height, which the model matches to a fiftieth of a
  cell.

## What test-hdf5.py checks

`resources/js/kvot-hdf5-write.js` writes HDF5 by hand rather than through a
library, so the question is whether libhdf5 agrees that the result is a file.
`write-h5.js` runs a model through the page's own worker handler and hands the
reply to `rtm-hdf5.js`, which is exactly what rtm.html sends the Data Browser;
`test-hdf5.py` opens the result with h5py.

Four models, for the shapes the tree can take: a batch, which is one
cell and so has `/Species` and no `/Cells`; a column, where every cell is a
group of series and `/Grid` says where each of them is; and a dual-porosity
column with more cells than one file should hold datasets for, which is the
case where the rock is deliberately left out and `matrix_written` says so (a
text of its own, forty layers behind a hundred cells: the examples no longer
have that many). The far-field example, read at its right-hand end, has
`/Ends` with both ends and every species, `/Species` holding the end the page
showed, a unit release in at the left and all of a tracer out at the right in
the end, and its cells past the release point in `/Cells` and `/Grid`, past
`LENGTH` and saying so.

The numbers are checked, not only the structure: A → B → C ends with the A
spent and nearly all of it in C, and the dose-profile column ends with more in
its first cell than in its last, which is what catches a cell group holding
some other cell's series.

Every series is one-dimensional on purpose. A field of one matrix per species
would be a tidier file and unreadable in the browser it is written for: a
2-D dataset there is a set of realisations, and one that is not probabilistic
is drawn against a clock as long as its first column alone.

## What test-ui.py checks

The wiring rather than the mathematics: that the text compiles through the
worker, that a transport run reaches both chart tabs, that ticking a species
draws it and the chip removes it again, that *Check Jacobian* answers and finds
nothing wrong, that switching to batch recompiles to one cell and the profile
tab says so, that the Example picker offers them all in their groups and loading one brings
its text, its description and a run; that a model in years labels its axis,
its panel and its boxes in years rather than seconds; that the Run button does
not move when the status line below it changes size, which it used to do by
127 px, under the pointer as it was clicked;
that a dual-porosity model compiles with the panel saying how deep and what
enters, that the layer picker appears and the time chart follows it, that the
profile can be drawn into the rock with the fracture at depth zero and falls
inward, and that the gradient draws a rock layer along the fracture —
that the far-field example's panel says its layers are matched, how thick the
first came out and why, how many cells stand past its right-hand end and the
travel time the flow makes, that it runs, that choosing *flux through the right
end* draws the release with a unit release of a tracer all coming out in the
end and no layer to pick, and that a cell again brings the layers back —
that the boundary aliases reach the panel as the names they mean and that a
third-type inlet leaves its first cell below the inlet concentration, that a
`robin` face with no flow into it and a `free` face with nothing to carry
anything out are both warned about rather than silently behaving as `neumann`,
that a model naming an undeclared species is refused by name,
that the *Gradient* tab draws a heatmap with a row per cell and time along x
with distance running down y, starting at the *from* time, or left blank where
things begin to move, rather than at the solver's first femtosecond,
that *log concentration* puts the logarithm into the
data and says so on the colour bar, that smoothing is off unless asked for, that
a batch says there is no distance to plot against —
that the profile's *Times* field draws the times it is given and no others —
with units, as bare seconds, back to the automatic spread when emptied, and
reporting a token it could not read or a time past the end of the run rather
than dropping it silently — that a model typed from scratch runs and puts the
right number on the chart, that *View in Data Browser* then hands that run to
rb.html in a tab of its own (`rb-handoff-send.js`, which facsimile.html uses
too): the status line says the file is open only when the other tab has
mounted it with h5wasm and answered, the tab holds the file under the name the
page gave it and shows the run in its tree, and A read back there ends at
exp(−5) as on the chart — and
that the syntax colouring lays a second copy of the text exactly over the box
being typed in — the same characters, the same metrics, every one of the
examples through the tokeniser unchanged, since a span too many or an escape
too few puts the caret over the wrong letter — and that turning it off puts
the copy away and is remembered; that the page can build the HDF5 file it
offers and says what it wrote;
that a model file dropped on the page outlines the page while it is held
there, loads, switches to the Model tab, is described in the panel -- power-law
grid, table, held cells -- is coloured without a character changed, and runs,
and that skbrtm's files dropped together, a stray `.md` among them, open as one
model with what skbrtm reads differently written at the top;
that a model using a parameter, an `R=` and an equilibrium at once compiles with
all three reported in the panel, runs, verifies, starts its chart from the
speciated state rather than what was typed, and draws a profile whose mean is
`t/R` times the mean of `G·DOSE` — the parameter, the retardation and the two
closed boundaries all in one number.

A run always draws something, and a log time axis that starts by itself (since 2026-12-23). With nothing ticked, a run ticks the species that change most, five at the most, each by a twentieth of itself or more and none of them held, in the model's own order, draws them and says in the note under the chart whose ticks they are (tickMoving); a list the reader has emptied stays empty after the next run. A log time axis whose "from" is blank starts a little before the first of what is drawn begins to move (firstChange: half the first stored time at which a curve has gone a hundredth of its way, down to a power of ten, never past a hundredth of the run), on Against time, Gradient, Composition, Sweeps and Uncertainty alike, where it was 1e-6 s for every model; so it does where the "from" is no number or a time that the run has nothing after, left from a longer one (typedFrom), and the note says so, as eight times spread over the run are drawn on Against distance where none of its Times is within it; it is drawn from the power of ten before that where that leaves no gap (beginAxis): what a test reads at the start of a chart is therefore read off a linear time axis, or with a "from" typed. Every chart is drawn on the tab in sight, and as wide as its box; one on another tab is drawn when that is opened, so the test opens it.

What a run can be read as (since 2026-11-09): the list puts the species first and the quantities after them in groups, the log activities shut until their heading is clicked; ticking pH, SI(Halite) and an `<OUTPUT>` draws the first two on the right-hand axis and the third, in mol/kgw, on the left, with the pH `<DATA>` measured at 500 s as open circles in the pH line's colour; the pH at 500 s is -log a(H+) of the acid the reaction added, 3.31. CSV, Excel, SVG and PNG are each caught as the page hands them over: the CSV's header names the quantities, the workbook starts with a zip's PK, the figures are an SVG and a PNG. The gradient draws as contours with their values and as a surface, and a quantity on it -- the radiolysis model's pH in every cell, from the worker -- with the picker's groups. The block puts back the model and the picks it found, which the checks after it read; and a CSV leaves out a pick the model on show does not have, where it used to write it an empty column.

The Composition tab (since 2026-11-09), on a water whose major ions are round numbers (Ca 2.2, Mg 1, Na + K 2.1, Cl 2, SO4 1, HCO3 + CO3 3 meq/kgw, CaSO4 and CO3-2 counted) and a water measured at 50 s: where calcium is, in the whole cell -- the calcite, made of what its reaction says, Ca+2 and CaSO4, stacked to 100 % at every point -- and in the water alone; the Piper diagram's three points where the shares put them, to 1e-9 against the geometry worked out in the test, the measured water in all three and the type, Ca–Na–HCO₃, in the note; the Schoeller diagram's lines in meq/kgw on a log axis, the measured one dotted; a Stiff diagram per water; the CSV's header and type; and along a three-cell column, a Piper point per cell coloured by distance. A share of exactly a half came out 0.49999999999999994 and missed the half-or-more rule of the type: the rule allows for the rounding.

A Durov diagram (since 2026-11-10), on the same water: the water in the cations' triangle, the anions' and the square where the two meet, HCO3 + SO4/2 across and Ca + Mg/2 up, to 1e-9; its total dissolved solids, every species dissolved by its formula and IUPAC's atomic weights, 405.00 mg/kgw by hand, on the panel at the right; no pH panel, the model having no H+, and the note saying so; the measured water in both triangles and the square. With a run kept beside the salinisation example's, the kept run's path dashed through all five panels, as the run's own.

The examples of fitting, uncertainty, the irrigation classes and principal components (since 2026-11-09) each open, once run, on their view: the sodic water on a Wilcox diagram, excellent to good at the start and doubtful to unsuitable at 1.39 d; the salinity example as principal components, the first between 80 and 95 % of the variance; the calcite example on the Fit tab, kc and its CO2 at the start fitted from 1e-4 and 5e-4 to within 2 % of 5.1e-4 and 1.01e-3; the sorbing front on the Uncertainty tab, a hundred runs drawn as bands with their median and the model as written, on a linear axis.

The Wilcox diagram (since 2026-11-09), on the composition water: the cations' total by hand, Ca 1.1 mmol with its CaSO4, Mg 0.5, Na 2 and K 0.1 being 5.3 meq/kgw, and the percent sodium 2/5.3, to 1e-9; the measured water's, 6.1 and 3/6.1; the conductance along the top a hundred times the e.p.m., as Wilcox took it; excellent to good in the note. Fifteen measured waters across every class: Wilcox's own example, the Colorado River at Yuma (12.06 e.p.m., 39 %), good to permissible as the bulletin has it, and a water 0.25 % either side of each traced curve where it is checked (56.25 % at 12.06, 85.73 at 10, 93.63 at 25, 71.05 at 5), each in the class the side it is on puts it. The curves are traced from the bulletin's scan (USDA Technical Bulletin 962, 1948, figure 1; the scan and the tracing scripts are not in the repository): each circle centred on its white hole, x set by the frame, the class lines falling at 7.52, 19.95 and 30.00 e.p.m., y by the ticks to 0.14 %; the monotone cubic through the circles lies on the drawn lines' ink to 3 pixels for 95 % of it (0.37 %), 5.3 at worst (0.64 %); the Yuma dot sits on the scan at 11.95 e.p.m. and 38.92 % for the 12.06 and 39 the bulletin gives it. Without an ACTIVITY the diagram is refused: the classes need milliequivalents.

Principal components on the Composition tab (since 2026-11-09), on a column whose four ions only mix (one D, no reactions, another water flowing in), at its last cell: by default each element dissolved, here its one species each; taken as they are, the first component carries 100.0 % of the variance, every water's second score within 1e-9 of the scores' reach, a water `<DATA>` measured half and half put on the same line, an arrow for each ion; as logs, which mixing does not keep on a line, the first carries between 90 and 100 %; a variable the model lacks is said; along the column at the start every cell is one water and nothing varies, which is said; the Excel workbook has the sheets run, loadings, variance and model.

The USSL diagram (since 2026-11-09), on the same water: without `<CONDUCTANCE>` it says the conductance is needed and where it comes from; with it (the solutes' gfw and dw, the tests' own) and an SC of 450 measured, the model's point at its SC, between 250 and 750 uS/cm, and its SAR, 2/sqrt(1.6) by hand from the dissolved Na, Ca and Mg, to 1e-9; the measured water's at 450 and 3/sqrt(1.5) from its Na, Ca and Mg; a log axis with the classes split at 250, 750 and 2,250; and C2-S1 in the note.

The Diagrams tab (since 2026-11-09), on a carbonate water without activities: with one thing varied the second axis's range is hidden; pH from 2 to 12 draws the carbon's shares as Bjerrum's fractions, to 1e-9; pH against log total carbon draws the species that holds most of the carbon, CO2 at pH 6, HCO3- at 7 and CO3-2 at 11, and as contours the total worked out at each point is the one it was held at; the CSV has a row per total. The map's boundaries come once it is drawn: the fields as the shapes they bound, the boundaries at pH 6.352 and 10.329 where the log Ks put them, to 1e-9, the note saying they were found; the Excel workbook has the sheets run, boundaries and model. A saturation index held at zero by a mineral present is zero to the rounding either side: the phase map counts it at saturation and the contours round it, where they drew it speckled and as a maze.

The redox couples as lines (since 2026-11-10), on a water with two couples and no complexes or activities, over pH 2 to 8 and pe -4 to 14: iron(3) over iron(2) flat at pe 13.02, the relation's log K, and sulfate over sulfide along pe = (33.65 - 9 pH)/8, each to 1e-9, from the map's left edge; the note saying two turn over. The couples example opens on its pe-pH diagram over pH 4 to 10: the six couples as lines, nitrate to nitrite falling a pe for each pH to 1e-5 and on its log K's (28.57 - 2 pH)/2 to 1e-4, its two species of one charge and the water's activity in its relation between (9e-7 and 3.2e-5), and ferric to ferrous through the ladder's 4.468 at pH 7; the water's limits dashed, the water itself marked.

The redox zones example (since 2026-11-10) opens on the time chart: oxygen, nitrate, manganese(2), iron(2), sulfate, sulfide and methane, a day at most between points (`MAX_STEP = 1`); each oxidant gone when its electrons are, at a hundredth of a millimole of carbon a day -- the oxygen at day 25 (what is left then tails off, below 1e-9 by 25.13 in a run at rtol 1e-10, and the first point under it may be a day after that), the nitrate at 43.75, the pyrolusite's manganese all dissolved at 48.75, the ferrihydrite's iron at 53.75, each to the day -- and methane half the carbon left after the sulfate's 60 days, to 1 %. The ticks are cleared after it.

The redox zones along a plume example (since 2026-11-10), 30 cells over 40 days, run in the page in about ten seconds: it opens on Gradient, the pe as contours over the 40 days, time not on a log axis, the 30 cells up; at the end, from the inlet by the pe, methane, iron, manganese, nitrate and the oxygen ahead of them. Against distance, Show at its first choice, what is ticked against time together at one time: the nine ticked, at the end of the run, on a log axis from 1e-10, the pe on its own axis on the right; methane and siderite from the inlet, ferrihydrite none there and part gone in the iron zone, manganese(2) beyond it, the oxygen at the far end; its legend under the axis' title, though the chart was drawn while its tab was hidden. The same for Against time and Composition (since 2026-11-11): each cleared and drawn again by one of its own settings while Against distance is open is drawn at 700 px, Plotly's own width, and when its tab opens it must be drawn afresh at its box's width, the legend under the x axis's title. Before, Against time kept the place its legend had at 700 px, 25 px over the title; `showTab` now clears a chart whose width is not its box's and draws it again. With Times `20, 30` the first alone, day 20, the note saying so: methane at the inlet, the iron zone still at 5.5 m. Saved as CSV, `rtm_profile_ticked.csv`: the distance and a column for each of the nine, a row for each cell, with what the log axis cannot show -- the oxygen at the inlet under 1e-60, below the floor, and the ferrihydrite there at 0.

Where a log concentration axis starts (since 2026-11-10), on the same run: Against distance from the example's 1e-10, the axis' lower end at -10 and the note saying so. Against time from 1e-10 as well; from 1e-3 the note names the five curves wholly below it (oxygen, nitrate, manganese(2), sulfate, methane at the inlet); `abc` is not read and the note says so, the axis then reaching the least drawn, the oxygen at the inlet at 1e-73, as it does when the field is empty; the field waits, disabled, while the axis is linear. Gradient, methane by log concentration from 1e-10: as a map the colour scale from -10, what lies below in its colour; saved as CSV, every value, methane at 1e-144 where the water is oxic; as a surface the value axis from -10 too, below it out of the box. An example that gives no floor leaves none.

A redox ladder (since 2026-11-10), on a water with one couple, iron(3) over iron(2), no complexes and no activities: the second thing varied set to the pH held at, one box and no range, 7 to begin with; refused where the pH is what is varied; along pe from 10 to 16 at pH 3, the couple turning over at pe 13.02, the relation's log K, to 1e-9, the water's own pe, 12, dotted, the note saying so; the CSV a row per couple with its pe and its Eh; along Eh, the same couple at 13.02 times the volts of a pe at 25 C, to 1e-9. The redox ladder example opens on its ladder at pH 7: nitrate to nitrogen, to nitrite and to ammonium, ferric to ferrous, sulfate to sulfide and carbonate to methane, each within 0.005 of where test-phreeqc.js has phreeqc.dat's, O2 and H2 at 1 atm dashed at 13.78 and -7, the water itself dotted at pe 4.

The iron example (since 2026-11-10) opens, once run, on an Eh-pH Pourbaix diagram: Eh (V) up, the water's own limits at 1.229 - 0.0592 pH and -0.0592 pH volts across pH 2 to 12, to 1e-12, and Eh among the quantities to draw; worked out again over pe, the same range in pe, the same boundaries, each point's Eh its pe in volts, to 1e-9.

A chart saved as HTML (since 2026-11-10), the iron map: a page of its own with plotly.js 2.27.0 in it and nothing loaded from elsewhere; written to the disk and opened in a tab of its own with the network off, it draws the same traces, the same boundaries and the same axes, under the chart's note, the model text below. A model text whose first line is a comment that would close the script, add an image with an onerror and a script of its own comes through as text: nothing of it runs, no image, the page's own two scripts, the comment shown as written.

The silicate example (since 2026-11-10) opens on its stability diagram: K-feldspar, muscovite (K_mica), kaolinite and gibbsite per mole of aluminium over log a(H4SiO4) and log a(K+)/a(H+), the Show and element its own; gibbsite and kaolinite parted at -4.3925 to 1e-9; quartz and amorphous silica dotted where they come to saturation, at -3.9804 and -2.7118 to 1e-9, and the note saying so.

What matters, by sensitivity indices (since 2026-11-10), on the sorbing front's hundred runs: three kinds of bars, Rf, VELOCITY and the dummy drawn and never used; the retardation factor's first-order index (0.45) clear of the velocity's, its delta (0.51) and PAWN (0.57) above the velocity's intervals and its delta clear of the dummy's; the velocity's first-order index under 0.2; every delta between 0 and 1; the status saying from how many runs.

The examples of the sensitivity indices and the Durov diagram (since 2026-11-10) each open, once run, on their view: fresh water through a salty aquifer on a Durov diagram in linear time, the outlet's water from Na–Cl through Na–HCO₃, its pH highest there, between 8.7 and 9, and Mg–HCO₃ to Ca–HCO₃, its TDS from between 3600 and 3800 mg/kgw to between 450 and 550, the model in all five panels and the four measured waters one of each type; a decaying nuclide on its sensitivity indices from 300 runs, the retardation factor's and the velocity's first-order indices and deltas clear of the dummy's, the retardation factor's clear of the velocity's, the dispersivity's and the concentration flowing in's reaching the dummy's, and each first-order index's interval holding the exact one: the column is steady by the end, its outlet Wehner and Wilhelm's formula for a column with these boundaries (to 1.1e-4 at the corners of the draws), whose first-order indices are 0.709, 0.230, 0.0085 and 0.0040 by four million draws.

The same water as PHREEQC lists it (since 2026-11-10), the freshening example's outlet at the end of the run, on the Composition tab: its blocks in PHREEQC's order -- the solution's composition, its description, the distribution of species, the saturation indices, the minerals, the exchange composition -- H+ and OH- first, CaHCO3+ under C and under Ca, each element's total as its species make it, the calcite at saturation, the exchanger's equivalent fractions adding up to 1; Cell and At in the toolbar, Along and log time not, Text among the saves and the picture's not. At `1 d` its water at the stored point nearest; saved as Text, `rtm_freshening_water_cell19.txt`, in PHREEQC's blocks and columns, and as CSV the distribution of species.

Its calcium as a budget over the run (since 2026-11-10): in the water, on the exchanger and in the calcite, stacked, with what has gone out at the right-hand end on top, what was there at the start and came in at the left dashed along the top of the stack and what reactions made dotted; the note saying it closes, within 1e-5 of what was there and came in; saved as CSV, `rtm_freshening_budget_Ca.csv`, a row for each stored time.

The Composition tab one time at a time (since 2026-11-11), on the same run: along the run no slider; along the column one, at the end of the 514 stored points under At, back to At not to be pressed. At point 400 the column's waters on the Piper diagram the very ones At draws when given that point's time, typing At bringing At back. From point 100 to point 400 the waters move and the axes hold still on the Durov diagram (its pH and dissolved-solids panels, every annotation in place), the Schoeller diagram, where an element is (the same bands, picked by the whole run) and the principal components (the same loadings and variance, the whole run's waters'), the note saying the axes are the whole run's. Play, the run in 5 s, moves on from point 300, the button pause, and stops at the end of the run, 6.94 d; back to At draws At's time again.

The same run in mg/kgw (since 2026-11-10), as the freshening example gives it: the four Units selects at mg, the menu mol, mmol, µmol and nmol per kgw and mg and µg per kgw. Against time at the outlet the calcium, magnesium, sodium and chloride dissolved, the title concentration (mg/kgw), calcium's curve 40078 times its mol/kgw to 1e-12 and what was measured of it 40.078, 2.80546, 22.44368 and 92.1794 mg/kgw; mmol/kgw chosen on Against distance's bar sets all four, a thousand times the model's; in the model's own the title as it was. CaX2 ticked in mg: left off, the note naming it, no formula mass; the CSV `t (s)`, each in mg/kgw and CaX2 in mol/kgw. Kept and run again: beside it, dashed, the kept run in mg/kgw, the same to the last digit. Against distance CaX2 alone as the model has it, the note saying why, and Ca+2 in mg/kgw, every header of the CSV after the distance ending ` (mg/kgw)`; on Gradient Ca+2 (mg/kgw). The water's listing then has a column in mg/kgw after PHREEQC's own: in the Text, calcium's total its molality times 40078 to the four figures printed, and last in the CSV. A model without ACTIVITY with mg/kgw still chosen: drawn as its text has it, the note saying mg/kgw needs ACTIVITY; mg and µg on the menu, not to be chosen; times 10³ a thousand times, the title concentration × 10³.

The redox zones on Gradient (since 2026-11-10), on the plume example's run: first in Show where the model has the electron, and not offered for the freshening run, which has none. Each cell at each stored time by the couple holding its pe, the most poising capacity n Tox Tred/(Tox + Tred), the water's O2 at 2 Tox against the water itself. The zones in the order the couples turn over, O2/H2O, NO3-/N2, Pyrolusite/Mn+2, Fe+3/Fe+2, SO4-2/HS-, CO3-2/CH4, the nitrite never holding the pe; at the end of the run from the inlet sulfate, methane, iron, manganese, nitrate and the oxygen ahead; the note giving each zone's share of the waters; drawn as a map though the example's As is contours, log concentration and smooth not to be had. Cell 15 at each of its 2836 stored times, the couple holding the pe worked out by hand from every species' concentration there -- the time chart's CSV, nothing ticked -- with each couple's species written out in the test, is the zone the map's CSV gives by name: oxic, then nitrate, manganese and iron as the plume reaches it.

Against distance one time at a time (since 2026-11-10), on the same run, Ca+2 in mg/kgw: under the Times the slider at the end of its 514 stored points, the eight curves, Back to Times not to be pressed; moved to point 100, one curve at 1.31 h, the note saying it is the slider's and the axis the whole run's, and the axis the same at point 300; that curve the very one the Times draw when given point 300's stored time, which brings the Times back. Play, the run in 5 s, from point 300: the slider moving on, the button pause and the axis still; at the end of the run it stops at 6.94 d, the button play again; Back to Times the eight curves again. Those ticked against time on the slider: the four at 18.4 min and at 2.04 d, their axis the same.

Time in pore volumes, and several cells at once (since 2026-11-11), on the same run, Ca, Mg, Na and Cl ticked in mg/kgw: Time in at pore volumes on Against time, every stored time over 2e4 s to 1e-12, the "from" turned from 1e-6 s into 5e-11 PV, what was measured of chloride put at 0.5, 2.25, 5 and 20 PV by its own times, the three Time in selects as one, the note giving the pore volume, 5.56 h; the chloride at the outlet half-way from the brackish water's to the fresh one's between 0.9 and 1 pore volume (0.94; the cell's centre is 0.975 of the way along). Cells `4, 9, 14, end`: each species at each, named by its distance, `Cl- at 0.045 m` to `Cl- at 0.195 m`, sixteen curves, the cells in steps of contrast against the page, faintest at the inlet and every step 3:1 or more, cell 9's curve the very one Cell draws when it chooses cell 9, Cell set aside; the CSV `rtm_cell4_9_14_19.csv`, pore volumes first, then t (s), then each key at each cell with its distance, a row's pore volume its time over 2e4 s; `4, 40, x` drawing cell 4 and saying 40 and x are no cells of the 20. Gradient across pore volumes, its hover in them, its "from" 5e-11 PV, its x the time chart's, its CSV headed `distance (m) \ pore volumes: Ca+2 (mg/kgw)`. Against distance's Times `0.5, 1, 2 PV, 5` drawing 0.498, 0.999, 2.00 and 4.97 PV; back in seconds the Times turned into `10000, 20000, 2 PV, 100000`, each "from" into 1e-6, and the same curves drawn, named in hours and days. Then a tracer of the test's own through 0.5 m of a porosity of 0.4 with its dispersion a dispersivity (PECLET 50), kept, and run again at twice the speed for half as long, at cells 4, 12 and 24: in hours each front half-way at half the kept run's time, in pore volumes, each run counted in its own, at the same pore volume within 1e-5 and the curves within 1e-4 of each other (1.1e-5 measured: the NDF's starting step does not scale with the speed, so the two are not bit for bit), the note giving each run's pore volume, 2.08 d and 4.17 d. The Danckwerts example opens on Against time in pore volumes, X at cells 9, 19, 29 and 39, half-way up at 0.29, 0.53, 0.75 and 0.86 pore volumes.

The water at the left end as it changes (since 2026-11-17): a model of the test's own on 30 cells, Na+ and Cl- at 1e-3 flowing in until `<INFLOW>` sets them to 0 at 36000 s. The model's facts say where the water at the left end changes (`<INFLOW>`) and that the run is started again there; it runs, the status line saying it was started again at 1 time where the water at the left end changes; on Against time, flux through the left end of Na+ is the flow times the salt, 1e-8, while it comes in, and 0 at the end.

Water taken away (since 2026-11-17): a salt water of the test's own with `EVAPORATION = 1` to TEND 0.9. The model's facts say how fast the water goes, how much of it is left at the end and that everything in it concentrates, of a water with no relation at all; with a mineral in it that takes part in nothing (`Halite 0.5 mineral`), that the minerals concentrate with it. It runs, and Na+ and the halite on Against time end at ten times where they started, 0.1 and 5, with a tenth of the water left, within a part in 10^4: the page's rtol, 1e-6 a step, leaves 2.8e-5 at the end of the tenfold rise (test-model.js has c0/(1 - E t) to 1e-7 at rtol 1e-10).

A clock that is no time (since 2026-11-17): `CLOCK = reaction added (mmol)` in a model of the test's own adding A at 1e-3 to each 1 on the clock to 80. test-model.js: CLOCK read as its words and the unit in its brackets (`heated (°C above 25 °C)` too, words with no brackets no unit, none without it) and converting nothing, A 0.08 at 80. test-ui.py: Against time titled `reaction added (mmol)`, Time in greyed with that one choice, the from in mmol, Simulated time asking for mmol on the model's clock, the run 80 on it with A at 0.08. The hand-off writes it for a path (test-phreeqc.js: `reaction added (mmol)`, `heated (°C above 25 °C)`, `cooled (°C below 60 °C)`).

Two runs side by side (since 2026-11-10), on the salinisation example at cell 19, Na+ and pH ticked: Keep this run keeps it, chosen to be drawn beside the next and named by the time it was kept. Run again with the water twice as fast: against time each line ticked again for the kept run, dashed in its colour, its values the first run's to the last digit, pH on its own axis, this run's not; against distance each profile again for it, dashed; on Gradient its own map under this one, on one colour scale; on the Piper diagram its path through all three panels; beside it nothing, the run alone again. A decay run kept in seconds beside the same decay in minutes: its times drawn in minutes, 600 s at 10, the same end to 1e-3; both kept runs on the menu. The test then clears what it ticked.

The runs that are kept (since 2026-12-27), in test-ui-kept-runs.py, on a decay of two species in a stirred water, its rate constant changed between the runs:

- What was done differently is said over the chart, `(B: 0.0 at the start, here 0.25; A => B: k = 0.5, here 2)`, and in the window with its two numbers in two columns; a time given in the settings column differs as one in the text does.
- A name typed in the window is the run's on the charts, on the menu, in the headings of a CSV, on a workbook's own sheet `kept run` and in a report; the same name is not given twice, and none typed gives back the time.
- A run in seconds beside one in minutes, its two reactions in the other order: each rate is drawn beside that of the same equation, and per minute in both, and so is what flows out of a column. A kept run's rate was drawn sixty times too low, and beside whichever reaction had its place in the text. An output in g/m3 is not drawn beside one in kg/m3, and the line over the chart says so.
- After Stop, which starts another worker, and after a reload, a kept run's pH is still its own. Each worker counted its runs from 1, and one asked for a curve of the first run kept could give that of the first run it had made itself: a run's key now has the worker's own mark in it (test-running.js).
- The page loaded again has them, named, with their numbers to the last digit; one that is too large, or that the browser has no room for, says that it goes with the page. A run kept in one tab is in another's window when that is opened.
- Four at the most: the oldest goes for a fifth, and its text is under Earlier versions. Two that go at once are two versions there.

A Pourbaix map with its solids (since 2026-11-11). In test-model.js, the iron of the map tests at 1e-6 without activity coefficients, with hematite and an iron(2) hydroxide of the test's own (FeOH2s, log K 11.85), mapped over pH 0 to 14 and pe -16 to 20 as the species or the phase that holds most of the iron: every point of the five boundaries is where its two fields' measures are equal by the closed form -- two species' amounts C(Fe+2) 10^(a + b pH + c pe) at the total, two phases' indices per mole, or a phase's index zero -- to 1e-9 (1.3e-10), the two solids' boundary on pe = -0.834 - pH to 1e-12 (8.5e-15), both points where three meet solved. The hydroxide's log K is chosen so that its saturation line (pH 8.9) keeps clear of the FeOH+/Fe+2 boundary (pH 9.5): with 12.85 the two fell in one square of the grid with four fields, which the boundaries' tracing does not solve. In test-ui.py the iron and carbonate example opens on the map over pH 0 to 14 and Eh, Fe+3, Fe+2, hematite and siderite each a field, a solid's points read as its index per mole of iron and a species' as its share of the iron dissolved.

Likely mistakes in the reaction lines (since 2026-11-12). The compiler warns of a line whose charges do not balance (a source or a sink aside; a species' charge its z=, else its name's) and of a species a line uses up that nothing starts, brings in at an end, makes or forms in a relation, which the line's rate does not read -- it can only go below nought, and names within two letters of it are offered, those the rate reads first. Found by a reader's skbrtm set: UVIO2s+ used up by a rate that reads [UVIO2s+2], and UO2CO3 + H2 + E_site => H+ + H+ + E_site, 0 against +2, which skbrtm's own PA_BRUM_test set has too -- so the built-in model, converted from it line for line, compiles with that one warning (its line 194), which test-model.js checks for where it checked for none; test-ui.py's text box ends with the warnings under it at the foot of the panel beside it. A held run's abstract Ox + Fe+2 => Red + Fe+3 gives Red z=-1 so that its line balances. test-model.js plants both mistakes in a model of our own (each warned of, the typo with "Is it B, which the rate reads?") beside a source, a sink and balanced lines that are not, and finds no example warned.

A fix for a name thought mistyped (since 2026-11-12). The warning of a species a line uses up that can only go below nought asked "Is it B?" and left the change to the reader. The compiler hands the page fixes beside the warnings -- { line, name, meant } -- passed on by the worker, and the warning has a button for each name meant, Change to B. fixName changes every place the name stands as a name in the line's equation (up to its first comma outside brackets; a coefficient before it kept, 2Bx to 2B, a longer name such as Bxy left), by the browser's insertText over the equation, so that Cmd+Z takes it back as it would typing, and the text compiles as after any typing; a line no longer holding the name is said so. test-model.js: the planted model's fixes, [{ line 15, Bx, [B] }]. test-ui.py: that model typed in, its warning offering Change to B; a click changing line 15 alone and the warning gone; execCommand('undo') bringing the text back and the warning with it.

Where a name is used (since 2026-11-12). The caret on a name -- a species, a parameter, a table -- and the line under the model text (#rtmUses) says every line that names it and what the line does with it: a species listed, its starting amount set, added by a source, made, used up, removed by a sink, on both sides, in a two-way reaction, read by a rate, in an equilibrium, a phase, an output, the data; a parameter set and used; a table given and read. RtmModel.namesOf, nameAt and usesOf read the text as it stands, so a text that does not compile is read too, and as the compiler reads it: a # where readSections takes it for a comment, the equation up to its first comma outside brackets, its sides split on " + " with the spaces. A species is a name only whole -- CO2 not in CO2-, O2 not in H2O2, H2O in 2H2O after its coefficient -- and a parameter or a table a word outside [ ] and { }. A rate reading a species is said only on a line that neither makes it nor uses it up, since every rate in a model like the built-in one reads what its line uses up. Each line is a link that selects the name there (goUse), scrolled to only when out of view; the lines are marked beside the line numbers (class use) and, with the colouring on, the name in the coloured copy by the CSS Custom Highlight API (ranges over its text nodes, named rtm-use), so the copy is not rewritten. Two lines' height is kept for the sentence, so the text box does not move as the caret goes from name to name; a kind of line past six lists four and "34 more", which lists them all until the caret leaves the name. The importer's note when no script is opened says TEND may take a unit (TEND = 1890 days). A name a line has of its own is not the name (since 2026-12-23): a species called D is not the D= of the others' lines, one called left not their left=, and a parameter called k not a reaction's k =, nor the constant k its law has of its own, while in k = k*3 it is the second. With the caret on another word -- a setting, a value, a key, a section -- the line says what that means (test-words.js, and test-ui-aids.py's words). test-model.js: a model of our own with a line of each kind, every species' roles, the places whole, a parameter set, used and set only, a table, the name at the caret in thirteen places, the built-in model's UVIO2s+2; and for a line's own names, each of six rates worked out with the parameter as it is and as another number: the rates that move are those of the lines said to name it. test-ui.py: the caret on the built-in model's UVIO2s+2, the sentence the Help's example, its links, the marks beside the numbers and nine in the text, the box as high as under the hint; a link selecting the name on line 187; OH- made on 38 lines, four and 34 more, all on a click, four again after the caret leaves; the colouring off and on; a model of our own -- a rate reading B on a line that does not use it, Z idle, a parameter, the hint, and the text not compiling.

Distributions, a reference beside, and what carries the spread (since 2026-11-14). The spread: Show the share at or below (as before), the share above (an exceedance curve, from 100 down), or a histogram of the logarithms a tenth of a decade a bar (thirty bars on a linear axis), stacked by the solid that gave the lowest; fitted, normal and skew-normal: SimpleFunctions.html's own fitDistribution (sf-model.js, loaded the first time it is needed, the batch drawn again then -- batchStats), its curves dashed and dotted (the skew-normal's share added up from its density in steps of a fiftieth of omega from ten omega below xi), its numbers under the spread's and the better by Akaike. Open a reference...: MATLAB (SFIO.readMat, any struct array's fields across it, a struct's vectors, vectors), CSV/Excel (columns of numbers, by the batch's own readers), HDF5 (SFIO.readReference, SF's elements); a column of the batch matched by its own name or its element's, U for U(mol/kgw); beside as a batch kept is (batchBeside: one or the other), grey, its numbers in a column; the Kolmogorov-Smirnov D and p under the spread's numbers and per element in Every element (KS D, p), and in the workbook's spread and elements sheets. What carries the spread: Spearman's rho (SFModel.spearman) of every value drawn and every column of the table that varies with the column's value over the units, the 10, 15, 30 or all largest in size as bars, a value drawn and a column of the table in two colours, the band 2/sqrt(n) dotted; cached per batch and column; Export under What carries the spread, the workbook a sensitivity sheet (every input's rho with every element), the report its chart. Found on the way: SimpleFunctions' ks2 gave p 0 for two samples alike (D 0: the series of terms 2(-1)^(k-1) exp(-2 k^2 lambda^2) never falls under 1e-12 and its 100 terms add to 0); now p 1 where the series does not settle, as Numerical Recipes' probks has it (sf-model.js; SimpleFunctions.html, its worker and sf-ui.js stamped afresh). test-phreeqc-ui.py: the 60 draws of a sodium shown above each value (100 down to 0) and as a histogram (one series, 100 %), fitted (the normal's mean and sd those of the 60 logarithms to 1e-3, the skew-normal's and the better's rows, both curves drawn), what carries it (the sodium drawn at rho 1 exactly, the table's pH below 0.3, the note with +-0.258); the kept NaCl batch's D 0.1000 (PHREEQC's totals differ from whole millimoles in the last digits, so the twenty steps do not tie), p 1.000; a reference CSV of twenty values in Na(mol/kgw), its line, its column and D 0.0500, Keep this batch in its place, forgotten; the barium/strontium batch beside itself kept: grey boxes, D 0 and p 1 for both elements. By hand, Simple Functions' reference waters drawn 2,000 times with the PSAR's CSOL beside: U's spread carried by dK_U(OH)4 (rho 0.75) and dK_UO2:2H2O(am) (0.59), the fits on the curve, the legend moved under the axis's title where it had crossed it.

A batch as a CSOL file (since 2026-11-14). With solids for each element, Export, MATLAB (CSOL): a MATLAB level 5 file of a struct array CSOL(1×N), N the batch's units (rows, draws or realisations, in their order), one scalar double field per element, its lowest in mol/kgw -- the layout of SR-Site's and the PSAR's CSOL files (a reader's PSAR file: CSOL(1×6916), the 20 elements then Ac, C, Ca, Cd, Cl, Cs, Eu, H, I, Mo and Rn at 1e17 in every realisation, no NaN). MATLAB (CSOL), as SR-Site's, adds those eleven at 1e17. Written by SimpleFunctions.html's own writer (sf-io.js writeMatStructArray, given a fifth argument, the page that wrote it, for the file's header; SimpleFunctions.html's calls leave it at its own name), loaded the first time; a unit with no number for an element is NaN, the status line counting them; a field name that MATLAB would not take, S(6), as S_6. test-phreeqc-ui.py: the barium/strontium batch saved both ways and read back by SimpleFunctions.html's own reader (SFIO.readMat): a struct, fields Ba and Sr, CSOL(1×2), each element's lowest to 1e-3, the header ending "by rtm.html"; as SR-Site's, the thirteen fields with the eleven at 1e17; the status line. SimpleFunctions' own suites (test-model.js, test-ui.py) pass with the writer's new argument.

Realisations, and every element at a glance (since 2026-11-14). Waters: each in turn, or drawn at random as the Simple Functions draw them -- Realisations (as many as the rows asked for unless said, up to 100,000), each taking a row at random with replacement and drawing its values, the water and every value by a Latin hypercube over the realisations as @Risk drew SR-Site and the PSAR: stream k's share for realisation r is (permutation(r) + jitter) / n, the permutation an eight-round Feistel network on the fewest even bits that hold n with cycle walking (no memory however many realisations; correlations with the realisation number and between keys as for random permutations: sd 0.101 at n = 100 and 0.032 at 1000, against 1/sqrt(n - 1) = 0.101 and 0.032; four rounds came out 0.104 and 0.037), the jitter batchRandom(seed, 0x80000000 + k, r); the water stream k = 0xffff; values by their inverse distribution, the normal's by AS 241 (batchNormInv). With as many realisations as rows every water is taken once (Simple Functions' default, 6,916 of 6,916). Draws then means nothing and is hidden; Seed shows with either. The result keeps random; the words follow it (realisation for draw, "realisations" the spread's over). The Simple Functions menu's constants drawn now sets Waters drawn at random, a realisation a water; as they are, each in turn. Each solid is now offered as 0.02 mol in halves of 0.01, so that a solubility up to twice the Simple Functions' line is found and a solid that dissolves away gives 0.02 per atom, above it: on 120 of a reader's groundwaters 0.02 refused 25 and left the pH unheld in 11 runs, 0.01 13 and 27 (the same solids that dissolve away); no element lost a result it had. Every element: with solids for two elements or more, a box plot (precomputed q1/median/q3/fences on a log axis; the kept batch grey, boxmode group), the smallest and largest marked, the line of the share above across it (a lines trace, not a shape, on the category axis), and a table -- the solids that held each element lowest with their shares, smallest, 5th, 25th, median, 75th, 95th, largest, the share above (share above, 0.01 mol/kgw unless said, strictly above), left out when any; a box or row clicked sets Spread of. Export: SVG/PNG/HTML under Every element (data-batch-all); the workbook an 'elements' sheet; the report the plot and its table first. test-phreeqc-ui.py: the two-element barium/strontium batch: the boxes' percentiles the two rows' (type 7) to 2e-3, the log axis, the line at 1e-4 named 0.0001 mol/kgw, the table's solids 50 % each and shares above 1e-4 (0 % and 50 %), the export heading, a row clicked drawing strontium's spread; four waters, eight realisations of dNa uniform 1 2 seed 7: each water twice, every eighth of the range once, PHREEQC's Na the value drawn, the note and header; the same seed the same, seed 8 others; Realisations empty: each water once, the placeholder 4; the waters alone (pH from the table), six realisations 1, 1, 2, 2 of the four; Realisations 0 refused; the Simple Functions menu: as they are each in turn, drawn random, 12 realisations 564 runs, three waters six realisations run.

The Simple Functions on PHREEQC (since 2026-11-14). A menu on the Batch tab sets the batch up to calculate what SimpleFunctions.html calculates, through PHREEQC, from that page's own data: rtm-sf-phreeqc.js turns sf-data.js's SR-Site set (158 species, 48 solids of 20 elements) into definitions put into phreeqc.dat before its END -- O2(g) taken out of every reaction with O2(g) + 4 H+ + 4 e- = 2 H2O, log K 83.1, the Simple Functions' own, so log K + 83.1 c; the 18 elements phreeqc.dat lacks with the Simple Functions' masters; phreeqc.dat's other species of Pb (and none of Sr) at log_k -100, and CH4 and HS-; every species and solid -add_logk dK_<name> 1, the named expressions nought; Goethite redefined and Magnetite added at their constants (12.025, 36.06) -- and writes the input for Version B (conditioning with goethite and magnetite at the water's pH, the free HCO3- held, then each solid with them, pH held) or A (the water's Eh and iron, pH and Eh held), each element's solids, and with draws every constant normal about nought, its ± two standard deviations. Ways found on the way, all in test-sf-phreeqc.js or kept out for a reason: the free HCO3- the Simple Functions take is held by a marker anion, Mark, at a millionth of it with HCO3-'s -gamma, and Fix_HCO3- (Mark + HCO3- = Mark-, -no_check) at -6 -- exact in the SOLUTION, and per kilogram of the water it starts with after conditioning, which makes some water (6e-5 for Forsmark, about 1 % at the lowest pH). Eh in mV through Fix_Eh, H2O + 59.16 e- = H2O, -no_check, its SI 59.16 pe, so that a table's Eh goes in as it is, `pe 0 Fix_Eh {Eh (mV)}`. NAMED_EXPRESSIONS and -add_logk take names with brackets, colons and signs (dK_(UO2)2CO3(OH)3-, dK_TcO2:1.63H2O(s)); a species redefined in the database loses its old -analytic (SrHCO3+ at 11.51, not 11.509). The pH is held with HCl alone: a base beside it, Fix_H+ with HCl and another with NaOH at the same target, made PHREEQC add 10 mol of each (ionic strength 10), and with dissolve_only on both still both; dissolve_only on the acid alone failed 415 of 5640 runs. With HCl alone, now and then PHREEQC converges, without an error, to a state with all the chloride taken out and the pH near 12.9 (the spurious state a pH-held batch is known to reach); a run's result also depends on the runs before it in the same PHREEQC (starting guesses), mostly to 1e-12, so which runs land there varies. Each solid is therefore offered in two halves of 0.005 mol, the first with the pH free and the second with it held, which on a reader's 120 groundwaters (5640 runs) took the runs without a number from 94 to 36, nearly all solids that dissolve away (elemental Se refused, AgOH, Pu(VI)); smaller Newton steps for the second half (KNOBS -step_size 3) took 27 to 16 but would leave the setting for whatever runs next, so they are not used. A run whose pH is not within 0.001 of the table's gives no totals (USER_PUNCH under -headings Sr(mol/kgw) ..., END before the PUNCH), so it is never the lowest. 0.01 mol in all is the Simple Functions' line for no solubility limit: a solid that dissolves completely gives 0.01 mol/kgw for each atom of the element in it. The cement pore water (pH 12.5, no Cl, SO4 or HCO3, 1e-20 each) cannot be held with acid and is refused in Version B. Against sf-model.js with every term from the reactions and dimers counted twice: Version B on the reference waters within 0.32 log units in all of 159 results but Gideå's Ra (-1.04: radium sulphate's own sulphate where there is 1e-6 of it) and the ocean's Ag (-0.48), the three most saline waters left out; Version A within 0.32 in its 119. On a reader's 120 groundwaters the medians of PHREEQC minus Simple Functions are within 0.2 log units for all 20 elements, the 95th percentiles of Pd, Ag and Pb about +1.5 where conditioning at a low pH adds tenths of a mole of HCl. test-sf-phreeqc.js (27 checks): the definitions; the database loads; PHREEQC's log K of every species and solid the converted constant to 1e-12, and every one of the Simple Functions' constants back from PHREEQC's activities in three waters to 1e-12; no CH4 or HS- at pe -6; the reference table and footnote-starred columns read; Forsmark conditioned at its pH, goethite and magnetite at SI 0, its free HCO3- the table's per starting kilogram to 1e-9; Version A's pe Eh/59.16; both versions against sf-model.js as above; drawn at nought the same as nominal, dK_UO2:2H2O(am) +1 uranium tenfold; a pH not held, no totals. test-phreeqc-ui.py: the menu, their reference waters, Version B as they are (the database chosen on all three lists, the input, 47 solids, nothing drawn), Forsmark and Laxemar run (94 runs, 20 elements, uranium 3.053e-9 from UO2:2H2O(am)), Version A's Rows 1-8, 12, Version B drawn (206 constants, one water two draws); and on a new visit, the database chosen last time made again with no word of a database to open again. By hand, a reader's 6,916 groundwaters, Version B as they are, in the page: 325,052 runs in 81 s on 8 PHREEQCs, 529 refused (Se(s) 483, Nb2O5(s) 22 -- the only Nb solid, so 22 waters without Nb, the dilute ones of pH 9 and more, where it releases more acid than the water has chloride -- NaNpO2CO3:3.5H2O(s) 14, NiCO3:5.5H2O(s) 10); against sf-model.js on the same waters (every term from the reactions), the medians within 0.23 log units for all 20 elements and the 95th percentiles within 0.21 but Pd +1.54, Ag +0.81 and Pb +0.48, the chloride the conditioning adds at a low pH.

The Simple Functions' own ways, ticked (since 2026-11-14). Asked why strontium, radium and nickel stood apart from the PSAR's results (Kolmogorov-Smirnov 0.16, 0.14 and 0.11 with the page's drawn batch, and 0.16, 0.16 and 0.15 between the two without drawing, so not the drawing), a reader's 6,916 groundwaters, water by water and one change at a time, gave three causes. The Simple Functions read the pH as -log[H+] (their convention, the H+ activity coefficient in their constants), PHREEQC as -log a, a tenth of a unit apart at their ionic strengths: Ni +0.18 log units (its solid dissolves with [H+] squared), Sr +0.08. In Version B the waters of pH 6.5 to 7 (28 %), conditioned with goethite and magnetite at their pH, take up 0.23 mol/kg of iron and ten times their chloride as HCl, ionic strength 0.07 to 0.67, which the Simple Functions do not count (their own Fe2+ 0.063, the table's ionic strength): Sr +0.36, Ra +0.32, Ni +0.23 there. And a solid dissolving brings its own sulphate or carbonate into the kilogram of water, where the Simple Functions keep the water as it is: Sr -0.24 (to -0.7 where there is little sulphate), Ra -0.4 in the 49 waters with sulphate under 1e-5 (the page's Ra never above about 2.2e-5). The activity formulas and the major ions' constants, under 0.03. Two of their ways can now be ticked at the top of the Simple Functions menu (menuitemcheckbox, aria-checked; a tick leaves the menu open). The pH as a concentration: Markh, a marker cation with H+'s -gamma (9 0), at 1 umol/kgw, and Fix_mH+ (Markh + H+ = Markh+, -no_check, log_k -6) at the pH, in the SOLUTION (pH {pH} Fix_mH+ {pH}) and held with HCl: [H+] = 10^-pH for the kilogram of water the water starts with; the guard reads SI("Fix_mH+"). The water kept as it is: the water conditioned (B) or as it is (A) and saved, then USE solution 1, REACTION {solid} 1e-12 moles, goethite and magnetite (B) or the Eh (A), and the pH, held as before; no solid offered to dissolve; a solid's limit TOT(el) 10^(-SI/n) in USER_PUNCH, n the element's atoms in its formula (SF.compileSolid's m), every other element nought. 2.3 ms a run on twenty of a reader's waters with all 47 solids, against 2.5 dissolving and 7.7 with the twenty elements at a trace in the conditioning instead (every run speciating them all; the same limits to 4e-8 log units). The trace's limit is PHREEQC's phase constraint's (SOLUTION ... el 1e-9 solid 0) where the element stays a trace (to 1e-9-1e-5 log for Zr, Tc, Th, Pa, U, Np and Pd in Forsmark's water; within 0.012 under 1e-5 mol/kgw on all the reference waters); larger, the constraint's element changes the water -- its charge, the ionic strength, the ligands its complexes take -- which kept leaves out by design; uranium's three polynuclear species count as at a trace (nothing in these waters). A tick writes the batch's input again at once where it is the menu's (the input the menu would write with the ways as they were, for the table open), and otherwise holds from the next set-up (pq.batch.sfPh 'conc', sfWater 'kept', sfVersion, sfDrawn, kept in storage). On the reference waters with both ticked, every element's median within 0.043 (B) and 0.058 (A) log units of sf-model.js's (unticked: Ni +0.21, Am +0.13, Se -0.11, Nb -0.09); the largest single differences B Ag 0.48 (the ocean), Pu 0.22 and Am 0.21, the conditioning at a low pH, and A Se 0.13 and U 0.11. A test trap: a named expression an input sets (dK +1) stays so in PHREEQC for the inputs after it, so test-sf-phreeqc.js loads the database again before these checks. test-sf-phreeqc.js (40 checks): the marker among the masters; Forsmark conditioned with [H+] 10^-pH per starting kilogram to 1e-9 and goethite at saturation, PHREEQC's own pH 0.08 to 0.13 above; Version A's [H+] and Eh; nickel lower by twice the pH's shift to 0.02; [H+] off its target, no totals; the kept input (the solid at a trace in the conditioned water, two ENDs, Nb2O5 over 2, becquerelite); the phase constraint's limits to 1e-5 log; Gideå's radium kept within 0.1 of the Simple Functions'; Forsmark's strontium kept above dissolved; both ways, every median within 0.06 in both versions (160 and 120 results); drawn and kept, at nought as nominal and dK +1 exactly tenfold. test-phreeqc-ui.py: none ticked at first; the pH ticked writes the drawn Version B's input again at once, the menu left open, Fix_mH+ and Markh in, still drawn; kept too: the solid at a trace, none offered to dissolve, coffinite's line; an input edited: a tick holds from the next use, the input untouched; Version B with both, said so, Forsmark run: U 3.0525e-9 (UO2:2H2O(am)), Sr 1.2017e-3 (celestite), Ni 9.5268e-4 (Ni(OH)2(s)); both unticked, the input PHREEQC's own.

PHREEQC's own column beside the run, and the Nash-Sutcliffe efficiency (since 2026-11-14). From PHREEQC's panel has "PHREEQC's own column, to set beside the run" (#rtmPqBesideT in #rtmPqBesideWrap, pq.besideT, shown where the water has a TRANSPORT block, pqHasTransport). Write the model sends options.beside; the worker's toModel then runs rtm-phreeqc.js transportBeside: the input as it is, SELECTED_OUTPUT 98 + USER_PUNCH 98 put in front of its TRANSPORT (CELL_NO, TOTAL_TIME, -LA("H+"), TOT of each element the model has a tot() of or a single species of, EQUI of each mineral of report.minerals under its `as`), the engine loaded afresh first; rows with time > 0 by shift k = round(t/dt); a punched cell i is the model's cell i-1 at its centre at (k + 0.5) dt (the tests' long-standing reading of PHREEQC's scheme; no flow: k dt) -- with KINETICS, since 2026-11-15, see "Sulphide made at a rate" below; up to 12 shifts spread evenly (first and last), every ceil(n/100)th cell and the last; one punched cell -> a table in time at cell = i-1 (up to 400 rows); stagnant cells n+2..2n+1 of a one-layer -stagnant -> tables with layer = 1; values to 7 figures, times and distances to 12 (7 lost 40 s at 1.27e8 s and the tables no longer met the run's own times); backward flow refused. The text gets <DATA> appended; reply.beside {tables, columns, rows, cells, times, seconds} for the report. The Fit tab's match table: matchStats keeps sse, m1, m2 per column, nse = 1 - sse / (m2 - m1^2/n) on the values (NaN where they do not vary, and for all together), a column after the sum of squares and in the CSV's how far off. A built-in example, besidecolumn (Through PHREEQC): our own input (a fresh water, Na 0.2 Ca 0.3 C(4) 0.6 mmol/kgw pH 8.4, pushing a salty one, Na 60 Ca 2 C(4) 1.5 pH 7.8, both at calcite saturation, through 40 cells of 0.05 m, 80 shifts of 1577880 s, D 1e-9, dispersivity 0.01, punched every 8), its model and PHREEQC's ten tables; it opens on Against distance at four of their times and runs. Found on the way: a mineral in excess, hardly changing, has a small efficiency however close (calcite 0.39 here); and, by hand, a reader's column of 160 cells over 120 years with calcite in excess -- 20 s in PHREEQC, 2 s in the page -- at 0.9999 for the pH, a tracer and every total, the same with calcite absent and held below SI 1, where neither code forms any. test-phreeqc.js (205): the tables, their times and columns; the page's run against them, pH 0.9991 and every total 0.9989 on 40 cells, calcite 0.39; the example's tables the same; an effluent table; stagnant tables; refusals. test-phreeqc-ui.py: the tick hidden and shown; five tables written from a five-cell column; the example run, the Fit tab's efficiencies, 0.998 or more but the calcite's, none for all together.

Tables in depth, into the rock (since 2026-11-14). `<DATA>` reads a table whose first column is `depth` (kind 'depth'): into the rock behind `cell =` (the first unless said) at `at =` (the end of the run unless said), each depth in metres from the fracture's wall, nought the fracture's own water; `layer =` is refused on one, and so is one in a model with no rock matrix, or behind a cell past the column. The worker reads the run there between the fracture's water at nought and each layer's centre along a straight line (rtmValueDepth) for the Fit tab's points (kind 'depth', keyed d|t|cell|key), its curves (x from 0 through matrix.centre), their band and the one to one; the page draws the tables on Against distance across the rock behind their cell, each in the colour of the run's line at its time, and an example's view may open there (profile.axis 'matrix', profile.layer the cell). The matched grid's first layer, where nothing flows or decays, is FARFCOMP's but never below FIRST_FLOOR, a millionth of the depth (growing by e, fifteen layers or more fell below it, twenty-five to 1.7e-11 of it), and any first layer below MIN_FIRST, a billionth, is refused, whichever gave it: a metre of rock in twenty-five layers from 1e-10 m ran to concentrations of 3 where the fracture held 1. Diffusion into the rock is movement for the warning that nothing moves. The example Diffusion into the rock, against the exact solution: a tracer from a fracture held at 1 into half a metre of rock closed at its far face, De 1e-12 m2/s, porosity 0.005, thirty layers from MATRIX_FIRST = 1 mm, the exact slab profile by the method of images (Crank 1975, chapter 4) at 0.25, 1 and 4 years in three tables, to where it falls below a hundredth (written as 1 less the trigonometric series, the tail was all cancellation, its values noise and some below nought); run, a Nash-Sutcliffe efficiency of 0.99998 over its 44 points, none off by more than 7 %, where a first layer of a millionth of the depth gives 0.9987. Further in, layers centimetres thick beside a tail falling tenfold in a few centimetres put the run's tail above the series', twice it at a ten-thousandth. An example chosen gives its own Times on Against distance and on Composition, or clears them: the rock example's were drawn at 0.25, 1 and 4 s of the next example chosen. test-model.js: the table read and refused; the floor, the refusal and its advice, and the warning; the example's tables the series' to 5e-7, every value above a hundredth, and the run at 0.99998, no point off by a tenth; MATRIX_POROSITY fitted from exact profiles where they are above 0.05, from 0.002: 1.38 %, 0.35 % and 0.098 % off on 30, 60 and 120 layers, second order. test-ui.py: the example opens across the rock behind cell 0, its three tables points in the colours of the run's lines, and the Fit tab's one to one gives X 0.9999 or more; the next example chosen has no Times of the rock's. By hand, a reader's column of 160 cells with 25 layers of rock behind each (a glacial water through sea water with calcite): the rock behind a fracture flushed by the inflowing water, against PHREEQC's own rock held at that water, pH and every total at 0.9995 on 25 layers and 0.99999 on 100.

An exchanger in a column, beside PHREEQC's own (since 2026-11-15). The example Ions off an exchanger, beside PHREEQC's own column ('exchangebeside', Through PHREEQC; our own numbers): a calcium-magnesium water (Ca 0.5, Mg 0.25, Br 0.1 mmol/kgw, Cl by charge) pushing a sodium-potassium one (Na 1.2, K 0.3) through 50 cells of 2 mm whose exchanger, X 1.5 mmol/kgw, holds the column's ions. PHREEQC punches its last cell at every shift, so its water is one table in time at cell 49: sodium and potassium as their one species each, the rest as element totals, which are what is dissolved -- the page's tot() leaves the exchanger out, as PHREEQC's TOT does. The outlet: the bromide at one pore volume; the sodium first; the potassium at nearly five times the column's, 1.42 mmol/kgw; the magnesium overshooting to 0.37 against the 0.25 flowing in as the calcium takes its place; the calcium last. The example opens Against time at the outlet in pore volumes, its five lines with PHREEQC's points. test-phreeqc.js: the table (150 rows, its columns, at 900 to 90300 s), the page's run against it at 0.998 or more for every column over the points the Fit tab compares (an amount where it is above nought: the calcium and the magnesium once they arrive; the magnesium 0.9980, 0.9991 over all 150), the potassium's peak within 1 % of PHREEQC's and the magnesium's, a sharp overshoot the two schemes smooth a little differently, within 5 % (the page's 3.6 % above on 50 cells, 2.4 % on 100, both rising as the cells are refined), the example carrying the same table. test-phreeqc-ui.py: the example run, its view, the Fit tab's seven columns at 0.998 or more. By hand, a reader's column of 128 cells (a calcium chloride water through a sodium-potassium exchanger, the water leaving it at 320 shifts): every column at 0.9998 or more.

Sulphide made at a rate, the faces, and totals held at one value (since 2026-11-15). The hand-off with the redox carried and a KINETICS block (kineticRedox): every species of the water's redox elements (ofRedox: a valence label in db.expand) that PHREEQC lists at none is written at none with the database's log K, as with the floor at 0 (atNone), and LK_SPECIES read for each -- for organic carbon given at a rate to a sulphate water, the sulphide's HS-, H2S, S-2, H2S_2 and methane, without which the electron was refused, "in no relation" (or, H2 alone written, every electron went to H2 and the pH was 0.7 off); and a kinetic reaction that moves electrons keeps every species of a redox element, whatever the floor. transportBeside: with the redox carried, an element's valence-state totals (tot(S(6)), TOT("S(6)")) in place of its total; an element total PHREEQC's cells hold within 1e-4 of itself left out (held, said under <DATA> and in the report); and, where the input has KINETICS, the water of a table in distance set at the downstream face of the model's cell i-1 at k dt, the run read there between centres (rtmValueAlong), its minerals in tables of their own at the centre at (k + 0.5) dt (faces in the reply). Why only then: the water in PHREEQC's cell i after shift k has been carried i cells and has reacted i time steps, half a step longer than the cell's own, so what a rate makes on the way is measured against as much of it at the face; for a water with its equilibria carried along, no one placement was best -- measured on a 40-cell calcite column the cell's centre at the shift gave 0.99996 against 0.9989 half a step later and 0.9988 at the faces, but an effluent at the shift 0.997 against 0.999 half a step later, and a mineral that piles up in the first cell 0.77 at the faces -- so the long-standing placement stays there. The sulphide column of 20 cells at the faces: pH 0.99919 against 0.98866 half a step later, every total 0.9999 against 0.993. The example Sulphide from sulphate at a rate, beside PHREEQC's own column ('sulphidebeside', Through PHREEQC; our own numbers): RATES of our own, k [S(6)]/(Ks + [S(6)]), k 1e-10 mol/kgw/s, Ks 1e-4, -formula CH2O 2, a sulphate water (Na 25, Ca 1, S(6) 2.5, C(4) 3 mmol/kgw, Cl by charge, pH 7.4) through 20 cells of 0.05 m at 2 m/yr for three pore volumes; the view Against distance, tot(S(-2)) at 0.3, 0.6, 1.2 and 3 pore volumes, linear. test-phreeqc.js: the species written and the couple, the rate law; the columns and what is held; the page's run at the faces 0.999 or more, every total 0.9995, at the centres half a step later the totals 0.995 at best; the example's tables. test-phreeqc-ui.py: the example run, its view and its ten tables, the Fit tab's five columns at 0.999 or more. test-ui.py: 42 examples. By hand, the same column at 0.2 m/yr, where diffusion carries what the water does (cell Peclet 0.3): sulphide in the first cell 2.9e-4 in the page and 3.9e-4 in PHREEQC on 20 cells, 2.8e-4 and 3.4e-4 at the same place on 40, PHREEQC's splitting closing in on the page; and a reader's brackish water of 83 species on 40 cells with an iron sulphide forming: the pH, the sulphide and the carbon at 0.9999, the iron sulphide at 0.9999 (at the cells, half a step later), the sulphate, which hardly varies, 0.998; at the centres half a step later the pH and the sulphide 0.998.

The waters rebuilt from reference waters (since 2026-11-15). On the Batch tab, From reference waters… (#rtmMixOpener) opens a panel (#rtmMix, the rtm-pq panel's layout; pq.mixOpen kept) whose module, rtm-mix.js, is loaded the first time (mixReady). The reference waters in its box (pq.mix.refs, kept; CSV or tab, or a CSV/xlsx file's first sheet as text): readReference takes a name (a column so called, or the first not all numbers), pH, pe, temp (25 unless given) and every column constituentOf reads as PHREEQC names a constituent -- Ca, S(6), C(+4), or the bracket of [Ca]tot (m), [SO4-2] as S(6) and [HCO3-] as C(4) -- 2 to 8 waters (MOST: every subset is tried), each with a pH, names unique and without braces. readFit, "Cl, Na, Ca, SO4, HCO3 0.3": each term's reference label (SO4 and HCO3 as aliases) and the table's column of the same constituent (columnFor), weight 1 unless given; defaultFit, of Cl, Br, Na, K, Ca, Mg, SO4 and HCO3 0.3, those both have. sharesOf: every non-empty subset free, the equality-constrained least squares of the weighted relative misfit by its KKT system, the best with all shares >= 0 -- exact for the convex problem; misfit the rms log10 of mixture over water. template: the reference SOLUTIONs, MIX 1 from {share <name>} columns, SAVE n+1, USE, REACTION_TEMPERATURE, EQUILIBRIUM_PHASES (each phase at its SI with 10 mol), USER_PUNCH 1 h0.. (pH, pe, MU, TK, MOL("HCO3-"), TOT of each element and each valence label given, SI of each phase). mixRun runs it on the batch's lanes (pqRunRows: parts of PQ_BATCH_PART, the batch's own run left untouched), rebuiltTable writes the table's own non-constituent columns, the Simple Functions' columns (pH, Eh (mV) at the run's TK, I (m), [HCO3-] (m), [SO4-2]tot (m), [Cl]tot (m), [Ca]tot (m), [Mg]tot (m), [Na]tot (m), [K]tot (m), [Fe]tot (m), [Si]tot (m)), the rest, the pe, the shares, the misfit and SI per phase; pq.batchTable becomes it (pq.batchRebuilt keeps both; the table line names it with Use the table as opened / Use the rebuilt waters; a new table or sheet forgets it). The report: the shares, the misfit, how near the table's own on what was fitted and the pH, the Eh; Save the rebuilt waters… as CSV. The example (made up, round numbers): Brine, Sea and Fresh, and twelve waters mixed from them in EXAMPLE_SHARES, their Cl, Na, Ca, SO4, Si and carbonate the mixtures' own. test-phreeqc.js: the reference waters read and five refusals; the default fit and five refusals; the twelve shares found again to 1e-12; with noise, no mixture nearer than projected gradient with a backtracking step finds (by 2e-17); the example rebuilt through runBatch with calcite at 25 C: the columns, chloride the mixture's to 1e-4 (PHREEQC's kilogram of water moves with the carbonate, 8e-6 here), calcite at saturation, every column Version A reads. test-phreeqc-ui.py: the panel shut at first, the example, the default fit, rebuilt with phreeqc.dat (the Simple Functions' database has no sulphide by design), the shares exactly, the table switched both ways, Version A set up on the rebuilt waters. By hand: a reader's 6,916 groundwaters rebuilt from five reference waters in 13 s off the page, the page's own code.

A batch as one page (since 2026-11-14). Export, Report, first in the menu under a heading of its own: the batch as one HTML page (pqBatchReport) -- its title the table's; what was run, a list (the table and its rows, the rows asked for -- kept with each result now, rowsSpec -- the database, PHREEQC's version, the solids, the values drawn with their draws and seed, the column whose lowest or spread is shown, the runs and the time), the input in full and the kept batch's in folds; what came back, the note, the batch kept, the spread's numbers and the tab's tables, their rows' click handles taken off a copy; the charts as drawn, live, their data and layout written as JSON for a script (scriptJson) and plotly.js in the file where it can be read, as a chart's own page has it. test-phreeqc-ui.py: the draws batch over the grid saved as a report: its title, the values drawn, the draws and seed, the database, the input, the spread's numbers, its three charts (the spread, against the value drawn, the map) and nothing of the page's click handles. By hand, a reader's uranium comparison saved and opened from the file alone: 4 MB, plotly.js in it, its three charts drawn.

The batch, a tab of its own (since 2026-11-14). The batch's box and everything it shows moved from the bottom of the PHREEQC tab to a Batch tab after it, unchanged; the PHREEQC tab keeps the look at a run and the inverse models. The box has a Database line of its own (rtmPqBatchDb), one choice with the PHREEQC tab's and the panel's (pqRenderDatabases fills all three; Open a database… among them). The batch's charts are drawn while the Batch tab is shown (state.tab 'batch', showTab drawing them again). The Export menu, twelve formats, is in groups under headings (rtm-menu-head): the numbers; the spread; against a column; the map, its group shown only with a map (data-batch-map); its chart formats named SVG, PNG and HTML under their heading. test-phreeqc-ui.py: the tab list with batch after phreeqc; on the Batch tab, the box there and not on the PHREEQC tab, its database the PHREEQC tab's, Open a database… among its choices, and the menu's headings the numbers, the spread and against a column, the map's hidden; every batch check run on the Batch tab. test-ui.py: the layout's tabs with batch, two Export menus and two setup boxes on PHREEQC, one of each on Batch; the tab list.

A map (since 2026-11-14). Under the chart against a column, where the batch's table has at least two columns with numbers: each water at its place over two of them -- Map over, those named X and Y (/^[xy](\s|\(|_|$)/i, X(km) and Y(km)) unless others are chosen, '-' for none -- coloured by its result (pqBatchMap): one hue, light to dark on the light page and dark to light on the dark one, so that a high value stands out on either; a logarithmic key where the values are all above nought and span a factor of ten, ticked at its decades, a value a hair off one (1.0000000000003e-3) still ticked there and the key's range stretched to reach it (cmin, cmax); two columns named as places drawn at the same scale both ways (scaleanchor). With draws, a water's colour is the median of its draws and its point looks at the draw nearest that median when clicked. Export: SVG, map; PNG, map; HTML, map. test-phreeqc-ui.py: nine waters on a 3 by 3 grid, their sodium doubling from 1 to 256 mmol/kgw: X(km) and Y(km) taken unaided, each water at its place with its sodium, the key ticked at 1e-3, 1e-2 and 1e-1, the same scale both ways; '-' for Y, no map; with draws, a point a water, its colour the median of its draws, a click its nearest draw. By hand, a reader's 6,916 groundwaters with three uranium solids: the map in about 13 s, uranium 2.4e-9 to 3.2e-9 over the area, the lower values scattered.

A batch kept beside (since 2026-11-14). Keep this batch, on the result's bar, keeps the batch shown for the visit (pq.batchKept); the next one run is drawn beside it where it has a result in the same column (batchHas): in the spread, the kept curve grey behind the new one, both in the legend, the axis holding both (logarithmic only where all of both are above nought and span a factor of ten), the median's and the 95th percentile's labels placed on that axis; the numbers in two columns, this batch and kept; in the chart against a column, the kept points faint behind, where the kept batch has the same thing to draw against (its own table, batchAgainstOptions now reading a batch's own table, `source`). A line under the bar says what is kept, with Forget it. The workbook has the kept batch's table ('kept'), input ('kept input') and spread (a column of the spread sheet); Export's tables are built by batchTables from a batch's own table, so a kept one's are its own. Two traps: the spread's own curve had showlegend false, so a legend showed only 'kept'; and the chart, drawn at the width it had beside one column of numbers, kept it when they became two and ran under them -- Plotly.Plots.resize after react. test-phreeqc-ui.py: twenty waters of NaCl run and kept, then the same with a millimole of NaCl more by a REACTION: the kept curve and this batch's both in the legend, the medians 0.0115 and 0.0105 side by side, the kept points in the chart against Na, the line under the bar, the workbook's kept sheets; forgotten, one curve and one column again. By hand, a reader's uranium draws with methane held back beside the same without: the carbonate stays (total CO2 7e-4 for 5e-24), the uranium moves in the fourth digit.

One water of a batch in full (since 2026-11-14). A row of the batch's table, or a point of either chart (their customdata the label, the row and the draw; plotly_click bound afresh after each draw), clicked: that water is run again (pqBatchLook; the PHREEQC worker's `batchOne` job, runBatchOne in rtm-phreeqc-engine.js) -- the input filled as the batch filled it, from the batch's own table, which the result now keeps (`source`), the same draw, with solids the solid that gave the lowest, where every run was refused the first -- on a clean slate after the same warm-up as runBatch's, with PHREEQC's output on (engine.printed). The text in a box of its own over the table, Save as text… and Close; a refused run shows what PHREEQC said and the input as filled. Only with the database the batch ran with; a new batch closes the box. test-phreeqc.js: the first NaCl water's output with its species and saturation indices and the input as filled, and the water with no number for its pH refused in PHREEQC's words. test-phreeqc-ui.py: a draws batch's first row clicked, its first draw run again, the sodium it drew in the output; a point of the chart against a column clicked, the second water's fifth draw; saved as text; closed, the hint back; with solids the lowest's solid run again, and the water every run of which was refused shown with what PHREEQC said and its input as filled. By hand, a reader's uranium draw held by the silicate: the silicate at saturation, uranium 2.231e-8, and the carbonate reduced to methane at that pe.

The result against a column (since 2026-11-13). Under a batch's spread, a second chart (pqBatchAgainst): a point for each unit, the result chosen under Lowest in or Spread of up the side and, along the bottom, what the result's bar's `against` chooses (batchAgainstOptions): a column of the table with numbers in it, while it is the table the batch ran; a value drawn; or one of PHREEQC's columns, of the run kept. Unless chosen, a value drawn, else the table's pH, else its first column. With solids a series for each, in the order they are listed, so that a colour is always the same solid, and a legend; each axis logarithmic where its values are all above nought and span a factor of ten or more; more than 2,000 points as scattergl, smaller. A unit with no number for either is left out and counted under the chart. The choice is kept with the batch's settings, `# Against: table:pH` in a saved input. Export: SVG, against; PNG, against; HTML, against (exportPane 'batchx'). test-phreeqc-ui.py: barium and strontium, against the table's pH, barite at pH 7 and witherite at 9 in two series with a legend; against PHREEQC's own pH of the run kept, 7.0 and 8.957; the choice in the saved input; the SVG. Twenty waters of NaCl against the table's Na, every result Na over 1000, both axes logarithmic, the water with no number counted; with draws, against the value drawn. By hand, a reader's uranium solids with one log K drawn: uranium against the log K rises in a straight line with one solid and runs flat where the other takes over.

Several elements at once (since 2026-11-13). Solids may list the solids of each element, `Ba: Barite, Witherite; Sr: Celestite, Strontianite` (batchSolidGroups: a part that starts with an element, a valence allowed, and a colon; every part so, or the one that is not is said; an element the page does not know, one listed twice, or one with no solid, said). Every distinct solid runs once for each unit, and each element's lowest is kept in its total, `Ba(mol/kgw)`, among its own solids only (batchUnits' bests, one an element): another element's solid leaves it where it was, which may well be lower. The page's table has each element's solid and lowest; the table above, element by element, how each solid fared; Spread of chooses whose spread is drawn. An element whose total the selected output does not give is said after the run, with what to add to -totals. The lowest CSV has a solid and a total for each element, and the workbook's spread sheet a column for each. test-phreeqc-ui.py: two waters of the test's own with barium and strontium, rich in sulfate and in carbonate: barium lowest with barite (1.418e-7) and witherite (1.775e-5), strontium with celestite (1.500e-4) and strontianite (4.071e-5), each solid the lowest in one of two rows; with witherite barium's only solid, its lowest in the sulfate water witherite's 2.769e-4, not the 1e-4 the strontium solids leave it at; a missing total said after the run, a solid under no element and a name that is no element before it; the CSV.

A batch's input as a file (since 2026-11-13). Open an input… and Save the input…, under the batch's text box: the PHREEQC input with the batch's settings above it as comments, a line `# Key: value` each among the comments the file starts with -- Table, Database, Rows, Solids, Uncertain, Draws, Seed, Lowest in (Spread of read as Lowest in, and written and said so without solids) -- under a line `# rtm.html batch settings:` (batchSettingsOf). Opened, the settings fill their fields and leave the text, every field the file does not give emptied, the file's own comments kept; the table and the database it names, which the page cannot open for it, said in the status where they are not the ones open. Saved, the settings written afresh from the fields above the text, any pasted into it dropped, so that a file saved twice has them once; the file named after the table, _batch_input.txt. test-phreeqc-ui.py: a file saved for another table opened -- the text without its settings and with its own comment, the five fields filled, the status naming the table; saved again, the settings once above the text with the table open; without solids the column called Spread of, opened and saved; a plain input emptying every field. By hand, a reader's kit of tests, each opened from its files with nothing typed, gives what it gave with the input pasted and the fields typed, to the last digit.

Several PHREEQCs at once (since 2026-11-13). A batch's parts go to as many PHREEQCs at once as pqLanes allows -- navigator.hardwareConcurrency less one for the page, at most eight, two where navigator.deviceMemory is under 4 GB, and no more than the batch has parts: PHREEQC's own worker and copies of it (pqExtraWorker), started for the batch and terminated with it. Each lane takes the next part when it is done with one (pqRequestOn); the replies are put back in part order before anything is read, so that what comes back, headings and all, is what one PHREEQC gives part after part. Stop, or a part that fails, ends the lanes once their parts are in; the status says `, 8 at a time,` where there were several. A worker that stops now fails only what it had in hand (each pending request knows its worker; pqWorkerFailed), where PHREEQC's own worker failing used to fail every request. On the page (no Worker, or a page opened from the disk) the parts run one after another as before. test-phreeqc-ui.py: thirty waters, twenty draws each of dNa uniform 1 2, 600 runs in three parts, run with navigator.hardwareConcurrency said to be 2 (one PHREEQC) and 8 (three at once): the CSVs the same to the last character, every water's twenty draws in turn, each run's sodium its value drawn. By hand on a Mac of ten cores, eight of them performance cores: a workbook of 6,916 groundwaters with a database of a reader's own and three uranium solids, 20,748 runs 8 at a time in 13.3 s against 92.7 s one at a time, every number of the spread the same; with ten draws of one solid's log K, 207,480 runs in 127 s.

Uncertain values drawn at random (since 2026-11-13). Uncertain, under the batch's Solids: values to draw, each a name, a distribution and its numbers, apart by semicolons -- normal mean sd, uniform least most, triangular least likeliest most (batchUncertain, which says what is wrong with an entry: a distribution it does not know, the wrong count of numbers, a standard deviation below nought, bounds the wrong way round, a name twice or in braces). Each is a {name} of the input; one the input has not, and one that is also a column of the table (or solid, with solids listed), are said before anything runs. Draws (10 unless given) and Seed (1), shown only once something is written under Uncertain. A unit is a water under one draw: its values drawn once (batchRandom, mulberry32 seeded by the seed, the row and the draw through MurmurHash3's finaliser, so that a row's draws are the same whichever other rows run; Box and Muller's for a normal, the inverse distribution for a triangular), passed as columns more after the table's and before solid, the same for every solid of the draw; parts are whole units. batchUnits replaces batchLowest: the units in order, each with its runs, the run kept (with solids the lowest) and those refused; the page's table has draw and the values drawn after row, the summary counts draws, the spread is over waters × draws, and the CSVs and the workbook have draw and the values drawn after the table's values, a PHREEQC heading that is a drawn name said as PHREEQC's. test-phreeqc-ui.py: three waters with dNa uniform 1 2 mmol/kgw, 20 draws from seed 7: 60 runs, each run's sodium its value drawn to 1e-9, every value between 1 and 2 and no two alike; row 2 run alone draws the same 20 values, seed 8 none of them; z normal 0 1 and tri triangular 0 1 4, 400 draws of one water read back through USER_PUNCH, PHREEQC's numbers the values drawn to the last digit, z's mean within 0.15 of nought and its spread within 0.15 of 1, tri within 0 to 4, its mean within 0.13 of 5/3 and its spread within 0.1 of (13/18)^(1/2); with Calcite, Gypsum and dCa uniform 15 25 mM, 2 draws: Calcite the lowest in both draws of the carbonate water and Gypsum in both of the sulfate one, the third refused in all four runs; a misspelt distribution, a value the input has not, one named as a column, and Draws 0, said. In node, PHREEQC's BASIC reads a drawn value back exactly, written -0.123456789012345, 1.2e-05 or -2.5e-07. By hand, a workbook of 200 groundwaters with a database of a reader's own, three uranium solids and the log K of one drawn normal about its value with a standard deviation of 1: 6,000 runs in 27 s, another solid the lowest in a fifth of the draws.

The spread over the waters (since 2026-11-13). Above a batch's rows, a chart of how the column chosen -- Lowest in with solids, Spread of without, the one select either way (batchLowestColumn) -- spreads over the waters (pqBatchSpread, batchSpread): for each value the share of the waters at or below it, a step a water ('hv', from nought at the smallest), on a log axis where every value is above nought and the largest at least ten times the smallest; the median and the 95th percentile as dotted lines, each labelled with its value on the side that has room, the median's a row higher where the two would meet (annotations, at log10 of the value on a log axis). Beside it: waters, smallest, 5th percentile, median, 95th percentile, largest, and the rows left out, refused or with no number there; a percentile between the two nearest values at (n - 1) q, as Excel's PERCENTILE.INC and NumPy's percentile have it. Drawn only while the PHREEQC tab is shown, and again when it is shown (showTab); resized with the others. Export: SVG, PNG and HTML of the chart through exportPane ('batch'), the page with the PHREEQC input under it in place of the model text; the workbook a sheet 'spread'. test-phreeqc-ui.py: the solids batch's lowest calcium, two waters and one left out, 0.009062 to 0.01674, median 0.0129, a linear axis; twenty waters of NaCl, 1 to 20 mmol/kgw, and one with no number: 20 waters, 5th percentile 0.00195, median 0.0105, 95th 0.01905, a log axis, the labels at log10 of their values; the SVG, the PNG, the page and the workbook's sheets batch, spread and input. The test catches a download at the link the page clicks, fetching its href: replacing URL.createObjectURL caught Plotly's own SVG, which Plotly.toImage makes an object URL of on its way to a PNG, and the image then failed to load ('Event' in the console). By hand, a workbook of 6,916 groundwaters with a database of a reader's own and three uranium solids: 20,748 runs in 93 s.

Several solids in a batch, the lowest kept (since 2026-11-13). Solids, under the batch's first line, a list apart by commas, semicolons or spaces: each row runs once for each, `{solid}` in the input the solid, as a column `solid` added to what runBatch fills from (a column of the table so named is then not used). A row's runs go in one part, floor(200 / solids) rows a part, so that a batch stopped has whole rows. For each row, the run with the lowest value in the column chosen under Lowest in -- the first total of an element in the selected output unless another is chosen (batchLowestColumn) -- the first where two are level, a run refused or without a number there passed over (batchLowest); above the rows, each solid's rows lowest, runs refused, and what PHREEQC said first, that column only where a run was refused. Export: CSV the lowest for each row with `solid` and `refused` (each solid refused in it as `name: what PHREEQC said`), CSV, every run, and Excel with sheets lowest, runs and input. A list with no `{solid}` in the input, and `{solid}` with no list, are said before anything runs. test-phreeqc-ui.py: three waters of 20 mM calcium of the test's own -- carbonate, sulfate, and a pH not a number -- with Calcite, Gypsum and a solid phreeqc.dat has not, as `{solid} 0 10`: calcium lowest with Calcite in the first (0.01674 mol/kgw against Gypsum's 0.03015) and with Gypsum in the second (0.009062 against 0.02002), every solid refused in the third, the unknown solid refused in all three runs, `ERROR: Phase not found in database`; Lowest in si_Gypsum, which only Gypsum's runs give, Gypsum in both; the two CSVs, and the two things said before a run. By hand, a workbook of 200 groundwaters with a database of a reader's own and three uranium solids: 600 runs in under 3 s.

A batch over a table of waters (since 2026-11-13). On the PHREEQC tab, one PHREEQC input run for every row of a table (pqBatchRun, the PHREEQC worker's `batch` job, runBatch in rtm-phreeqc-engine.js): each `{name}` in the input the row's value in the column of that name, as the table has it, so that a number goes into PHREEQC as written; a name after a `#` is in a comment and not asked for. Each row runs as `DELETE -all`, END, the row's input, END, so that nothing a row before it saved is there for it. IPhreeqc keeps a SELECTED_OUTPUT's definition from one run to the next, so the input is run once with the first row before the rows, that the first row's columns are the rest's. A row PHREEQC refuses keeps the first line of what it said and the rest go on; the rows go in parts of 200, each part loading the database afresh, so that the progress is the rows done and Stop keeps every part done. test-phreeqc.js: three waters of NaCl, the second's pH not a number -- the first and third as given, their ionic strength the salt's (0.01 to 1e-4; 0.001 to 5e-3, H+ and OH- counted too), the second refused in PHREEQC's words, `ERROR: Concentration data error for ph`; a row that uses the solution the row before saved refused, `Solution 7 not found`, and selected output 2 read where the input defines it. test-phreeqc-ui.py: a CSV of the test's own, semicolons and decimal commas, given to the file input; the input started from it (`SOLUTION 1`, ` pH {pH}`, `# Na {Na}`, `# Cl {Cl}`) and run as it stands, the second row refused; run with the salt in, the rows as above; Rows `1, 3` runs those two; a name the table has not, and an input with no SELECTED_OUTPUT, said before anything runs; an Excel workbook of two sheets made by the page's own writer, the second chosen and its rows run; the CSV saved, `row,pH,Na,Cl,"pH, PHREEQC",mu,refused`, PHREEQC's pH named apart from the table's. test-ui.py counts 41 (i) slots written into rtm.html, the batch's among them. By hand, a workbook of 200 groundwaters with a database of a reader's own ran in about a second.

The pressure each dissolved gas would need (since 2026-11-13). Under the table of every species (gasLine): of each species phreeqc.dat dissolves from a gas -- a PHASES entry X(g) whose reaction gives that one species, CO2(g) = CO2, O2, H2, N2, CH4, NH3, H2O(g) aside, H2S(g) = H+ + HS- not one -- the gas's pressure that would hold the run's highest at the cell shown, its concentration over the phase's K at the temperature there (the analytic expression, else log_k and delta_h, kcal turned to kJ), a litre as a kilogram of water, the activity coefficient 1; above 1 atm in bold, the line on the warning's edge. The page's own phreeqc.dat (vendors/phreeqc/phreeqc-dat.js, the PHREEQC tab's) is loaded the first time it is wanted (PHREEQC_DAT_SRC, readGasPhases). Of a reader's skbrtm set: CO2 123 atm, O2 0.0794, H2 0.0159. test-ui.py: CO2, O2 and H2 held steady at 0.017, 0.001 and 0.01 mol/L, about 0.5, 0.78 and 12.7 atm, H2 in bold; at 60 °C more for CO2; without CONC_UNIT, that the unit is needed.

Where an element goes (since 2026-11-13). On Composition, a budget of an element By where it goes: a Plotly sankey over the whole run and column (drawBudgetFlows, flowsOf kept in a WeakMap by the result) of the element's species and the ends of its account -- put in or taken out by holding, came in or went out at either end, made or lost by reactions, drawn from what was there at the start, built up by the end -- each band what went from one to the other, net. The worker's flows message (rtmFlows): model.lineSpeciesAt gives each line's part of each species' rate of change, held species and all; a line and one written apart that undoes it are one reaction (as rtmLines pairs them), netted at each stored point before the summing, for summed apart a fast pair's rounding is most of what it leaves (of a reader's skbrtm set, CO2 + H2O <=> HCO3- + H+ moves 3.8e14 mol/L each way where 4.2 stays, and the first draft, summing each line apart, lost 0.08 of it); a line's takings go to its givings in proportion, the rest lost or made; each species' balance once the lines and the ends are counted is holding's, or the relations', shared out together, or the summing's error, left out; a pair of species both ways netted. The time controls hide, as for every element. test-model.js: the carbonate run's four flows, 0.1 held, 0.1 on to CO2, 0.1/e lost, 0.1 (1 - 1/e) built up, a species' budget refused; a column bringing chlorine in, every species' flows balanced and the ends and the build-up the budget's own; a fast pair named as one, CO2 balanced. test-ui.py: the menu, the diagram, its table and the note on the carbonate run.

A line whose elements do not balance (since 2026-11-13). Beside its charges, checkReactionLines counts each line's atoms by the names that are formulas of the elements (elementsOf) and warns where a line takes an element it gives back nowhere: Line 194: the elements do not balance, 1 U, 5 O and 1 C on the left, against none on the right. A line is left alone where it moves a name that is no such formula -- a symbol that is no element (Hr, OHr, X, E_site), a lone symbol with no count and no charge (B for a species B, as the textbook examples write them: ab, mm and robertson would otherwise read boron into carbon), or a nuclide, which a decay changes on purpose -- unless that name is on both sides as much; the electron carries no atom; a source or a sink is aside; and a line short only of water, two H to each O, is let be, as a model that does not count its water writes it (the redox plume's CH2O => CO3-2 + 6 H+ + 4 e-, less 2 H2O). Of a reader's skbrtm set it can judge 38 of 127 lines and warns of one, the line that took 4.2 mol/L of carbon out of its run; the built-in model has the same line, 194, and now two warnings of it. test-model.js: a product lost, an O lost, and none of a line short only of water, a balanced line, a lone symbol, a decay, a name with a symbol that is no element, the electron, a source, coefficients of two and a half; no example warned; the built-in model's two warnings. test-ui.py: its two warnings listed, each Line 194 a link.

What holding put in (since 2026-11-13). A species held fixed -- fixed on its line, or in some cells by <INITIAL> -- stays where it is because whatever the reactions, the relations or the water would do to it is made up for, and the budget used to count that as made by the reactions: of a reader's skbrtm set, holding HCO3- put 8.4 mol/L of carbon into the water over the run and one unbalanced line took 4.2 of it out again, the budget showing +4.2 made by reactions. Now model.lineTermsAt and model.linesBySpeciesAt take `held`, to count what the lines do to held species too; rtmBudget gives byHolding and heldBy (rtmHolding): where every held species the sum counts is held everywhere and takes part in no relation, what the lines would have moved of them, made up for, the reactions what the balance leaves; else the balance less what the lines made, which for an element is all of it, relations and water only moving it about. rtmLines counts held species, so a line turning a held HCO3- into CO2 makes no carbon. The worker's held message (rtmHeld) gives, at one cell, what was put in of each species held there and whether that is all that was made up for. On the page: the budget's dash-dotted put in by holding, its note and columns; every element's column; by each reaction a row of it; what has come out of the column a column of it; and the table of every species, held; 1 put in over the run. test-model.js: HCO3- and H+ held, turned into CO2 at a steady rate and the CO2 lost, holding putting in exactly the steady rate summed, the reactions the loss; HCO3-'s own budget and CO2's; the cell; a tracer held in the first cell of a closed column, holding all the column gained. test-ui.py: K held says held; A held and turned into B, 1 put in over 10 s in the row, the budget and by each reaction.

How far a run holds, Check the run (since 2026-11-13). Under every species in numbers, a button that solves the run on show again a hundred times more carefully -- both tolerances a hundred times tighter, never the relative below 1e-12, the method and the other settings the run's own (state.ran), the step budget ten times as large -- through the worker's check message (rtmCheck): the careful run, a model compiled again so that the kept run still answers for the run on show, read at the run's own stored times (outputTimes) and set against it point by point in every cell. Of each species in each cell the largest difference as a share of the most it reaches there in either run, or of a millionth of the most it reaches in any cell, or of the run's absolute tolerance over its relative, where either is more; the stored point where it is largest; the careful value there. A careful run that fails is compared as far as it got; a run the worker has let go is asked for and sent, as for the quantities. On the page: a column, moved when solved more carefully, at the cell shown (0.1 % and more in bold), and a line under the table -- the run holds (under 0.1 % of its highest), nearly holds (under 1 %) or does not -- naming the species that moved most, where and when, and what it is in each run, with Run with the careful setting (the tighter tolerances in the panel and the model run again). Copy the table and Excel have the column. Stop drops a check; a new run drops the last. test-model.js: a decay run at rtol 1e-3 against its closed form, the check finding the run's own error to the careful run's, where it is largest and the answer there; at 1e-8 nothing moving by 1e-6; the kept run's quantities still to be had; the run let go asked for and sent, the same numbers back; a careful run out of steps compared as far as it got; a trace below the absolute tolerance over the relative judged against that size; a column of ten cells. test-ui.py: the model of every species in numbers holding at the page's tolerances, its column, its copy and its sheet; run at rtol 0.5 not holding, B then A in bold and the line naming them; Run with the careful setting, 5e-3 and 1e-22 in the panel; a check stopped, and made again with the worker started afresh.

The unit the concentrations are in, CONC_UNIT (since 2026-11-12). A setting that names it for the page and converts nothing, as TIME_UNIT converts nothing: mol/L (mol/dm3, molar) or mol/kgw (mol/kg, molal), refused as mol/L under an ACTIVITY, whose concentrations are molalities. The model's totals, a reaction's rate and its extent are in it (qConc, molUnit); a model naming none keeps its totals in mol/kgw and its rates per second, as before. On the page (concBase, concNamed, unitSaid): Units offers mmol, µmol and nmol per L and mg and µg per L by the formula masses, and the axes, the tables and the CSV's headers say mol/L in the model's own unit too; a model under ACTIVITY that names none says nothing in its own unit, as before. The skbrtm importer writes CONC_UNIT = mol/L where every solution that gives units gives mol/L, the one skbrtm takes. test-model.js: the seven spellings, the units of tot(C), rate(1) and extent(1) with and without it, the run the same to the last digit, ppm refused and mol/L under davies, each on its line; the importer's set named mol/L, and one in mM not. test-ui.py: the menu for a model naming none now says mg and µg need ACTIVITY or a CONC_UNIT; a model with CONC_UNIT = mol/L, its menu in mol/L, none off, the axis in mol/L, in mg/L the calcium 40078 times as much and the axis, the table and the CSV saying mg/L.

Every species in numbers (since 2026-11-12). Under the Against time chart (#rtmTimeEvery, the checkbox every species in numbers on the quieter row, on by default and kept as state.every), a table of each species at the cell shown -- the first of Cells where it lists several; none at an end, which has fluxes -- read off every stored point: where it starts and ends, its highest and when it first gets within 1e-4 of it (a plateau's last wiggle no time; at the start, at the end of the run), and when it settles: the first stored time from which it stays within 1 % of where it ends (or a billionth of its highest, for one that ends at nought), where that leaves a tenth of the run at least, else still changing at the end; does not change, and nought throughout, said as such. In the unit Units chooses, a species that cannot be shown in it left out and said, the times as Time in shows them; data-v the numbers whole, data-t the time of the highest. A click on a species ticks or unticks it; Copy the table puts it on the clipboard as text/html and tab-separated text/plain (a ClipboardItem, writeText where there is none); Excel has it on a sheet of its own, every species, its times in the model's own unit. test-ui.py: a model of our own -- A and B exchanged, settling by ln(100)/2 = 2.30 s, B highest from ln(1e4)/2 = 4.61 s, C made at a steady rate, K held, Z nought -- the rows, the click on C, the copy (the clipboard stubbed), the sheet, the table off and the choice kept.

What has changed since the text was opened (since 2026-11-12). The text as opened -- a file, an example, Reset, the model PHREEQC wrote, the page first opened -- is kept (localStorage kvot-rtm-opened-v1, and with each text put aside, so that one brought back is compared with what it was opened as); a line under the text (#rtmChanges, under the line of where a name is used, over the warnings, so the text box never moves down) says how much has changed -- "1 line changed since you opened set.zip" -- and Show lists each change: the line it is on, a link, what it was and is, the part taken out and the part put in marked (their common start and end left plain). RtmModel.lineChanges is Myers' O(ND) difference over lines, the lines the two begin and end with set aside first, one change past CHANGES_MAX = 2000 steps. RtmImport.convert returns origins, [{ line, file, at }], the line of skbrtm's file each reaction and source came from (readBlocks keeps each value's line), and a change names them: reaction.in, line 119. Copy the list puts it on the clipboard as plain text. The fitted values put in are changes, not a new text. test-model.js: five changes by hand, 1000 random pairs against the longest common subsequence worked out the slow way (the changes make the one into the other, each where it says, as few as can be), 3000 lines with six changed far apart; the importer's origins, reaction.in 3 to 6 and sourceterm.in 4, none for its NOTE. test-ui.py: set.zip as opened, no line; its 1e-15 typed as 2e-15, the line and the list -- Line 19, reaction.in, line 3, the 1 and the 2 marked; Copy the list, the clipboard stubbed; an example chosen, nothing changed; the set brought back, compared with the set as opened again; typed back, the line gone.

A line a warning or an error names, a link to it (since 2026-11-12). The warnings under the model text were one paragraph, joined by two spaces; they are a list, one a line (#rtmModelNote a <ul>). linkLines turns each "Line 194" -- or "line 5", as <DATA>'s errors write it -- in a warning, and in what the status line says of a compile, into a button: goLine selects that line of the text whole, puts the keyboard in it and scrolls it a third of the way down the box. Only the compile's messages are linked: the importer's and PHREEQC's name lines of other texts. LINE_NAMED is global, and matchAll starts where its last test left it, so it is reset before each. test-ui.py: the built-in model's one warning listed, its Line 194 a link, a click from the top of the text going to the line -- the Model tab, the keyboard in the text, line 194 selected and in view; the error of a model whose line 5 names a species it has not, its Line 5 in the status line a link to that line.

Saving asks where (since 2026-11-12). Save… and every export -- CSV, Excel, SVG, PNG, HTML, HDF5, the PHREEQC tables, the listing -- went straight into the downloads folder, the model always as model.rtm. saveBlob opens the operating system's dialog (showSaveFilePicker), the name offered and its type, and writes the file; a cancel saves nothing and says nothing; where the browser has none (Safari, Firefox) or will not open it, the file is downloaded as before. A page may open the dialog only out of a click, which Chrome lets count for five seconds, so where navigator.userActivation is spent the <dialog> Ready to save opens, and its Save… is a click of its own; closing it is a cancel. The pictures are made by Plotly.toImage and saved the same way. Save… offers the name the text was saved under last, else what it came from -- the .zip or folder or script of skbrtm's files, the file of a model text, the example's id -- else its ## title, else model.rtm; kept between visits. The suites switch the browser's dialog off (window.showSaveFilePicker = undefined in each new document), so every export is downloaded and caught at the anchor as before; test-ui.py puts in a dialog of its own after the .zip of the set is opened, the click alive or spent by navigator.userActivation: Save… offers set.rtm as a model text and writes the text, the name chosen offered the next time, a cancel saving and saying nothing, the CSV export asking with its own name and type; the click spent, Ready to save open with the name and nothing asked, its Save… writing the file, its Cancel nothing.

A time in <SETTINGS> with a unit of its own (since 2026-11-12). TEND, MAX_STEP and TRAVEL_TIME (kind 'time') may end in any word TIME_UNIT takes -- TEND = 1890 days, 2h, 365*2 d -- the number before it arithmetic as any setting's, and are put into the model's unit once TIME_UNIT, which may come after them, is known. The unit converts that one number, the rate constants staying in the model's unit; so it is not TEND = 1890 with TIME_UNIT = day, which reads every rate per day: a reader's skbrtm set run that way gave exactly its run of 1890 seconds (oxygen 35 times low against the run of 1890 days). The skbrtm importer writes TEND in the script's own words, TEND = 1890 days, the model in seconds. readTime(raw, own) reads the panel's Simulated time the same way. Sweeps and fits still offer the three (tuneChoices takes kind 'time'); a value written back replaces the unit with a plain number in the model's unit. test-model.js: 1890 days as 1.63296e8 s and as 1890 d, 2 h as 120 min with TIME_UNIT before and after, 2*365 d, 5 a, MAX_STEP 1 d, TRAVEL_TIME 0.5 h in minutes, 1e5 as it is; "10 weeks" said; A => B at k = 1e-3 /s to TEND = 1 h exp(-3.6) to 3.7e-9; readTime; the importer's TEND = 2 days. test-ui.py: Simulated time '1 h' runs Robertson's problem to 3600 s, '1 fortnight' said and nothing run; the set of 2 hours dropped has TEND = 2 hours.

Times from a thousand up written out (since 2026-11-12). A time is written to three figures; from a thousand to a million (of the three figures rounded) it is written out -- 1890 d, not 1.89e+3 d, which a run of skbrtm's of 1890 days shown in days wrote in the panel's facts, the legends and the notes -- and above a million, and below a thousand, as before. fmtTimeNumber, in fmtTime (the unit chosen and the ladder) and fmtOnAxis; 999.6 is 1000, not 1.00e+3. test-ui.py: the freshening run's 6.94 d in minutes, 10000 min in the facts.

Every tab in the unit Time in chooses (since 2026-11-12). A time unit chosen on Against time is the one the other tabs show their times in too -- Composition (the budget, each reaction's part, the mineral fronts, where an element is, the Piper, Durov, USSL, Wilcox and principal-component colour scales of time and their tables, its from and Times), Sweeps, Fit, Uncertainty and a run looked through PHREEQC -- and every time the page writes: fmtTime writes a time in the unit chosen where one is, else up the ladder from the model's own as before. shownTime() is that unit, { fixed, per, sym }; timeAxis builds on it, and adds pore volumes for the three charts with Time in alone -- with pore volumes chosen the others keep the model's own unit. Rates and speeds (each reaction's made and taken per unit time, a front's speed, a flux) stay per the model's own unit. Composition's from and Times are read in the unit shown and turned with it. test-ui.py: in_another_unit reads a tab's axis title and times, chooses a unit other than the model's own on Against time's Time in, draws the tab afresh, and checks the title names it and every time is the model's times the factor over, and that back in the model's own unit all is as it was -- on Sweeps against time, the Fit tab along time (what was measured) and Uncertainty's bands against time; Composition's Durov path in hours, its colour scale of time, its CSV's t (h), its from (whole in its box, field-sizing as the three charts' from boxes) and the panel's facts, written again as the unit changes: 6.94 d run for 167 h. The Fit tab's CSVs headed their time column "time"; it is "time (s)" and the like now, and the two checks of their heads say so.

Time in any time unit (since 2026-11-12). Time in offered the model's own unit and, greyed out where the water did not flow, pore volumes; a model of skbrtm's in seconds was shown in seconds whatever its script's t_span named. It offers seconds, minutes, hours, days and years now, the model's own said so, and pore volumes only where the water flows. Every axis is the model's time scaled: timeAxis gives per, what a time of the model is multiplied by to be on it (1/t_w for pore volumes), and axisTimes, besideAxis, the measured points, the from boxes (retypeTimes), the bare numbers of Times (parseTimes on the axis) and the CSV of Against time (the axis's column before the model's time) all go through it; the model and the run are not touched. The model's own unit is no choice of its own -- chosen, it is stored as '' and follows the model. The skbrtm importer keeps the model in seconds, as skbrtm counts (TIME_UNIT states the unit the numbers are in and converts nothing), and hands the script's unit to the page, which shows the run in it. test-model.js: a script of 2 days, the model in seconds and "days" handed on. test-ui.py, on the freshening column: the options; in hours each stored time over 3600 s to 1e-12, the from 1e-6 s as 2.77778e-10 h, what was measured at 1e4 to 4e5 s on the axis in hours, the three selects as one, the CSV's first columns t (h), t (s); Against distance's Times '5, 1 d' drawn at about 5 h and 24 h; back in seconds, the Times '18000, 1 d' and the curves as they were. An skbrtm set with t_span (0, 2, 'hours'): TIME_UNIT = second, run for 2.00 h, Time in hours. Back in the model's own unit the three selects show it (they showed nothing chosen). The from boxes of Against time and Gradient size to what they say (field-sizing: content, 70 px to 10 rem; 92 px where it is not known): 2.77778e-10 h was cut off at 70 px, and test-ui.py checks it shows whole.

Texts put aside (since 2026-11-12). An example, Reset, a file, a water from PHREEQC and the fitted values put in replaced the model text with no way back: Cmd+Z undoes typing, but the page setting textarea.value clears the browser's undo (checked: an edit, an example chosen, two Cmd+Z, the edit gone). Each now puts the text there aside first, if it is worth keeping -- not empty, not the built-in model or an example as it comes -- and the line under the toolbar offers it back; bringing one back puts the text it replaces aside in turn. The last five are kept under kvot-rtm-aside-v1, a key of their own so that the state saved at every compile does not carry them, the oldest let go where the browser keeps no more, and the Example picker lists them under "Your earlier texts" by ## title (else the first comment) and time. test-ui.py, at the end after a reload from none (the key cleared once at the start: the per-document script clears only kvot-rtm-v1, so that a reload keeps the list): the built-in replaced by an example, nothing kept; a text of one's own replaced by an example, named and listed, and Bring it back (the example as it comes not kept in its place); Reset, then the picker's entry; a file dropped, and typing putting the offer away; six texts, five kept, the oldest gone; one put aside again moving to the top; after a reload, the five listed and one brought back. The fit's Put the fitted values in leaves the text before them aside; in test-phreeqc-ui.py, a second water written puts the first one's model aside. The picker's example count reads examples only.

A .zip opened, line numbers, and the run's area as tall as wanted (since 2026-11-12). Open… and a drop read a .zip as its folder would be read (JSZip, already on the page for Excel), within the 200 files and 20 MB a drop reads, an entry counted at the size it says it is before it is read out; a Mac's __MACOSX/._ copies of each file's attributes, named as the files are but holding no text, are passed over -- read, ._run.py would be one more script. In test-ui.py the skbrtm set zipped that way, its script run for 20 s, dropped: three files opened and 20.0 s; Open… given a .zip of a model text (DOM.setFileInputFiles), the text; a file called .zip that is none, an error and the text as it was. The line numbers are a column beside the text inside the box's edge, which is the box's own now (round the numbers and the text, and so is the focus ring), not over the text's padding, where a line scrolled sideways and the caret at its start would pass under them; moved by the text's scrollTop. The lines the warnings name are marked, the line an error names (e.line) too. test-ui.py: each of the numbers in view level with its line of the coloured copy to 0 px, the text scrolled to line 194, which is marked; an error on line 5 marked; off, the column gone and the text the box's width, the choice kept. The run's area grows upwards from a handle over its top edge, the status taking the height, from as tall as its contents make it to 120 px short of the panel; the arrow keys move it by 18 px, and a double click resets it. The page's actions are delegated for click, change, input and keys, not dblclick, so the panel's own right edge never had its double click either: both edges now listen for their own. test-ui.py drags the area 250 px up (area, status and Run button 250 px), far up (120 px left), back down (as it was, nothing kept), by keys (54 and 36 px) and resets it; and drags the panel wider and back by a double click. A sized area is a flex column, where the status's 8 px top margin no longer overlaps the bar's 6 px bottom one, so it is 2 px there, and its height is set border-box: content-box put 19 px of padding and edge on top of the height dragged.

Check Jacobian where a rate law bends near its step, the coloured copy's face, and the list's height (since 2026-11-12). A disagreement is looked at again by Ridders' method -- central differences at steps shrinking by 1.4 from the check's, ten of them, extrapolated to nought through a Neville tableau -- and reported with the tableau's difference: a Langmuir-Hinshelwood factor 8.1e4[H2]/(8.1e4[H2] + 1) at [H2] = 0 turns over at 1.2e-5 against a step of 3.4e-6 (a species at zero is stepped by 6e-6 of a hundredth of the largest, here 55.56), its central difference 8 % high and one halving extrapolated still 0.5 %; three entries were reported where the analytic ones were exact. test-model.js checks a model of our own with the factor: no disagreement, and the entry made 0.1 % and 0.03 % wrong still reported with the true derivative beside it; the committed check reported three. The coloured copy's <code> took the browser's monospace (Menlo here, whatever a reader's settings say elsewhere) instead of the textarea's Plex Mono, so its letters drifted from the caret and the selection; it is drawn in the textarea's face now, and a coloured selection is a tint the copy is read through. test-ui.py sets the browser's fixed-width font to Times New Roman and clicks on the left of every fourth character of the first twelve lines: each puts the caret before that character (left to the default, three clicks in four were a character or more out). The list on Against time was capped at 150 px whatever its corner was dragged to, and a grid of a fixed height squeezed its rows into one another (the names clip their overflow, which lets a grid shrink them) and lost its scrollbar: the cap is lifted as a drag on the corner begins, rows keep the height of their names, the height is kept, and a double click on the corner gives it back its own -- test-ui.py drags it to 450 px and 70 px and back.

The band about each fitted curve (since 2026-11-12). After a fit each curve has a band, about 95 % for it: 1.96 of its standard deviation from the fitted numbers' covariance by the delta method, g' C g, g the curve's slope in each number (in the fit's theta: log10 of a number fitted in its logarithm), by central differences of the curves at theta a fit's step either side; an amount's in its log10, a factor either way. At each point measured g is the final Jacobian's row times the point's deviation, so the CSV's two new columns, "about 95 % from" and "to", cost nothing; Excel has every curve with its band on a sheet "curves". In test-model.js the decay measured with noise: in log10 the band is 1.96 se(log10 kk) kk t either way, met along the curve to 8.7e-7 and at the points to 9.3e-7 of the widest; kk and A's start fitted together from noisy data, correlated 0.886, the band against 20000 draws of the two from their covariance (Mulberry32: a linear congruential generator put the tails 2 % out) within 0.8 % at t = 2, 5 and 10; one point and one number unweighted, no band. In test-ui.py the zinc example's curves each with a band in their colour about them, one legend entry for them all, the note saying what it is, the CSV's two columns, and Excel's sheets run, curves and model; the calcite fit's two curves with their bands.

The examples' titles (since 2026-11-12). Each example's text opens with its title, the label the picker gives it, written ## (gen-rtm-examples.py puts it there as it writes the texts out, so an example made from another's text takes that text untitled); its other lines move down one, which no check names. In test-ui.py Robertson's description opens with "Robertson (1966), stiff kinetics" above its first paragraph.

The description's title and fold (since 2026-11-12). A first line with words written ## is the description's title, in bold, as MATLAB's %% starts a cell, a rule before it left aside; a description of more than 300 characters, the title aside, is folded after its first paragraph -- after the sentences of a long first paragraph that fit in 200 characters -- More opening the rest and Less folding it again. The built-in model's title is written so. In test-ui.py its title and first paragraph folded, More opening the second and Less folding it again; Robertson's folded after its first paragraph, More opening its tables; a text of one's own, its title written ##, one paragraph of 335 characters folded after the 84 of its first two sentences, and a short one whole with no More.

The panel's Model in words (since 2026-11-12). The panel gives the model in its own words, the comment its text begins with, and under it what the page solves, a sentence at a time, where it gave a list of terms under "What is being solved". In test-ui.py the built-in model's boxed header comes out as three paragraphs, its rules left out and its margin taken off, with no label over it; Robertson's problem keeps its table of reactions and its answer line for line between its paragraphs; and the checks of what is solved read the sentences: "A column of 20 cells over 200 µm", "The left end is robin: the flow carries in what it is given.", "The right end is semi-infinite: the column goes on past it, in 5 more cells.", "Read at the clock: release, ...", "1 relation at equilibrium, which conserves 1 total.", "X is held in cells 1–7.", "run for 10.0 s.". test-phreeqc-ui.py reads the activities, exchangers, solid solutions and the temperature in theirs. The built-in model's comment now counts its 8 radiolysis sources beside its 119 reactions, the 127 the panel counts under it, wrapped to the same three lines so that no line number the budget checks name moves.

The page and PHREEQC (since 2026-11-12). The Help opens with what the page works out itself and where PHREEQC comes in, before a run and after it, and with which database. test-model.js keeps what it says of a run so: the run's worker loads no PHREEQC among its scripts, and its code calls none.

A sorption isotherm (since 2026-11-12). A table whose first column is `sys(Zn)` is of the water with that much zinc in the cell -- dissolved, sorbed, exchanged and as minerals, PHREEQC's SYS("Zn") -- and `pH = 6.5` on the line of any table of a water holds its pH there. A total set on a diagram, or by such a table, now goes in and out as the element's own dissolved species (Zn+2, ZnOH+: of it and H and O alone, the most of them in the water): moved through the conserved total that weighed most of the element, walked from one point to the next, it came through the sites' total too, 1.1e-4 sites at 1e-4 of zinc where there were 1e-5. In test-model.js one kind of site, zinc as Zn+2 alone, no activity coefficients, at pH 6.5 -- Langmuir's: Diagrams' log total walked up six decades and down again on it to 1.2e-14, the sites 1e-5 throughout to 2e-15; a table against sys(Zn) fitted from log K 0 back to 0.5 to 4e-13, its curve on 101 totals evenly in log, on Langmuir's to 7e-15; sys() of an element the model has not, a total of nought, pH = on a table against pH, and twice, refused. In test-phreeqc.js zinc on ferrihydrite (-no_edl) in 10 mM NaCl at pH 6.5, handed off with its activity coefficients: at each of eight dissolved zincs PHREEQC's SOLUTION with its SURFACE equilibrated, the page's water at the same total in the system its dissolved zinc and its zinc on each kind of site as PHREEQC's to 2.2e-11; with PHREEQC's dissolved zinc as what was measured, both log K a unit off fitted back to 1.5e-11. In test-ui.py the zinc example has an isotherm at pH 6.5 beside its two edges, made up as they are: 1.3108 and -1.5953, chi-square 12.18 on 22 degrees of freedom, a chance of 0.953; against offers pH or the zinc in the cell, the isotherm on a log axis named by its pH; the CSV a pH and a sys(Zn) column; on Diagrams against the log total of zinc held at pH 6.5, the isotherm's measurements at the log of each total.

Several waters in one fit (since 2026-11-12). A table against pH, pe or Eh may start species of its own on its line, `Zn+2 = 1e-4`: its water is the model's text with those starts put in, compiled afresh with the numbers a fit tries. The model refuses one on a table in time or in distance, and one starting a species it has not. In test-model.js a second zinc edge at a hundred times the zinc, both worked out by the page at log K 1.30 and -1.60 and each value given a deviation of 1, fitted from 0.99 and -1.99: back to 1.30 and -1.60 to 1e-9 (2e-11), each table's curve of its own water; and against the first edge alone, the weak sites' standard error halved (0.0439 to 0.0219) and the correlation of the two constants with it (0.288 to 0.145), the strong sites full at the higher loading. In test-ui.py the zinc example has the second edge, made up with a scatter as the first: 1.3257 and -1.5925, chi-square 8.104 on 14 degrees of freedom with a chance of 0.884, each edge drawn and named by its water, the CSV saying each point's water, and Diagrams leaving the second table to the Fit tab.

A weighted fit (since 2026-11-11). A column `sd(KEY)` beside KEY in `<DATA>` gives each value its standard deviation; the model refuses one of a column the table has not, and one at or below zero. In test-model.js the decay measured with the same noise as the unweighted fit, each value given the deviation s d ln 10 that makes its log10 residual's s, 0.01 and 0.02 by turns: kk as worked out by hand, -sum(t ln d / s^2) / sum(t^2 / s^2), to 1e-6 (1.9e-8: the solver's 1e-9 in A is 4e-8 in a residual over 0.01), its standard error in log10 kk the deviations' own, 1 / (kk sqrt(sum t^2 / s^2)), to 1e-5 (8e-7), chi-square to 1e-6 and its tail SciPy's chi2.sf(10.2642, 9) = 0.329522 to 1e-6 (the page's own incomplete gamma, rtmChiSquareTail); values with a deviation and without one in the same fit refused. In test-ui.py the zinc example, its eight measurements each given a deviation of 1 %: the same log K, the standard errors from the deviations, chi-square 3.541 on 6 degrees of freedom with a chance of 0.738, the measured points drawn with their deviations, and the CSV with the deviations and the residuals over them.

A sorption edge fitted (since 2026-11-11). `<DATA>` reads a table whose first column is pH, pe or Eh as a water held there (kind `speciation`), refusing `at =` on one. In test-model.js the share of zinc on ferrihydrite's sites, worked out by the page at log K 1.30 and -1.60 at eight pHs, is fitted from phreeqc.dat's 0.99 and -1.99 with no run, the water speciated at each pH as Diagrams does: back to 1.30 and -1.60 to 1e-9 (7e-13), in 23 speciations, the curve drawn at 101 pHs from 4.325 to 8.175. In test-ui.py the zinc example, its measurements made up from those constants with a scatter, fits to 1.3394 and -1.5625, drawn against pH with the eight measured, on the left as the share it is; the CSV a pH column; and on Diagrams, Zn_sorbed against pH has the eight measured beside it. The one-to-one comparison with a run leaves such a table out: it is no run's.

A solubility diagram (since 2026-11-11). In test-model.js, without activity coefficients, each has a closed form: at saturation with amorphous silica, and with quartz held 0.5 under it, the silicon is K (1 + K1/[H+]) from pH 2 to 11 to 1e-12 (2.2e-15), each saturation index the one asked to 1e-10; gibbsite's aluminium is its closed form over the five species from pH 3 to 11 to 1e-12 (1.8e-14), least where the closed form is, pH 6.3. Two things varied, a total varied, a phase the model has not and one whose aluminium the axis holds are refused. In test-ui.py the gibbsite example opens on what dissolves, from pH 4 to 10: the aluminium least at pH 6.35, its five species dotted beside it adding up to it to 1e-12. Named beside it, amorphous Al(OH)3 is a line of its own, the CSV `rtm_solubility_pH.csv` a column for each; on the saturation indices of the water at saturation with it, its own index is 0 and gibbsite's 10.8 - 8.11 above at every pH to 1e-9, whatever the activity coefficients, since both are of the same water.

The Sweeps tab (since 2026-11-09), on a first-order decay at a rate kk of `<PARAMETERS>`: the parameter is offered, and a new choice starts from half its value, the value and twice it (0.05, 0.1, 0.2); 0.1 to 0.4 in 4 makes four runs; against what was varied, A at the end of each is exp(-10 kk) to the solver's tolerance (1.1e-5 at rtol 1e-6); against time, a curve per run named for its value.

A long tick label stands clear of the axis title (since 2026-11-11), on the same decay: kk at 1.6, 1.6001, 1.6002 and 1.6003, A at the end near 1.1e-7 on a linear axis, ticked in ×10⁻⁷ to four figures. Every chart's y axis grows its margin to take its labels (`automargin`), its title 8 px beyond them; with the 70 px left margin the charts had, the title lay over labels like these (6 px over, measured on the redox plume's velocity swept). The test measures the title's right edge against the labels' left.

Each constant in turn (since 2026-11-11), on the same decay: first in Vary, "its one constant, 1 % either way (3 runs)", the values and the second choice hidden; three runs; A at the end, exp(-10 kk), moving -1 per cent for each per cent of kk, a bar to the left in orange, to 1e-4; the note giving A as written, 0.3679, and kk the one that moves it; the CSV `rtm_each_constant_A_end.csv` a row for kk. Each log K in turn: none offered for the decay, which has no relation; calcite into water with nothing but its ions, "its one log K, K 1 % either way (3 runs)", Ca+2 at the end moving half a per cent for each per cent of K, a bar to the right in blue, to 1e-6, the note giving Ca as written, 5.754e-5. Through the run, on the decay: one curve, kk, A moving -kk t per cent for each per cent of kk, -0.5 at day 5 and -1 at the end, at 198 times.

Breakthrough numbers (since 2026-11-11), under Against time, on a column of the test's own: a tracer X and Y held back with R = 4, 100 cells over 1 m, its dispersion a dispersivity (PECLET 100), for six pore volumes, at cells 24, 49, 74 and the last. Y's semi-discrete equations are X's with time over 4, so its half-way is at four times X's time at every cell, within 1e-3 (3e-6, 3e-6, 2.6e-5 and, at the outlet, where Y is still going at the end of the run and its half-way is of the 0.9987 it got to, 8.8e-4); X's retardation within 1 % of 1 (1.005 to 0.996); only the outlet's Y said to be at its farthest at the end of the run. Out of the column, from the budget: six pore volumes of a unit concentration came in, 0.04 m/d x 150 d = 6 to 1e-12; 5/6 of X gone out to 1e-6 and 1/3 of Y to 1e-3, what reactions made next to nothing. Kept, and run again with Y's R = 2: this run's Y half-way at twice X's time and the kept run's at four, each in rows of its own, and both runs' rows of what has come out.

The run against what was measured, one to one (since 2026-11-11), on the calcite example once it has fitted itself: fitted again from the text's own numbers (kc 5e-4, CO2 1e-3), so that the fit's first misfit is the run on show's, read exactly at the times measured; the run on show, read between its stored points, within 2e-3 of it (6.6e-4 measured), and the fitted run's sum of squares the fit's misfit to the last digit; the CSV `rtm_against_measured.csv` a row per value measured with each run's value and residual, the chart circles for this run and diamonds for the fitted one. Then the run's own values at four stored points written as its `<DATA>`, pH less 0.1 and Ca_mg twice and half by turns: each pH residual +0.1 and each Ca_mg one log10 2 either way to 1e-12, the table pH's bias +0.1 and spread 0.1, Ca_mg's bias a factor of 1 and spread a factor of 2, sums of squares 0.04 and 0.3625, all together 0.2243 and 0.4025; the fit, made against the old measurements, left out and the note saying so. Kept, and run again with kc doubled: the kept run's rows the first run's to the character, its points hollow, this run's sum of squares above the kept one's. A tracer's profile at a stored time, twice over at three cells and before and past the column, as a table in distance: each residual -log10 2, the ends read as the end cells; with a table in time, a value after the run's end and an amount of none, both said.

What each reaction does (since 2026-11-11). On the plume example, at cell 5, where the plume passes: the series list has a group for it after the saturation indices, the one line's rate and extent, `CH2O => CO3-2 + 6 H+ + 4 e-, rate` and `..., extent`. Ticked beside CH2O on a linear axis, the rate is on the right and is kdoc [CH2O], 0.05 of the CH2O drawn, at every stored point to the last digit; the extent is on the left, at each point the trapezoid of the rate's curve up to there, summed step by step as the worker sums it, to the last digit. On Diagrams, cell 5 as the run ends with its pH from 5 to 9: the rate is the same at each pH, the run's last to the last digit (CH2O is in no relation), drawn as `... rate (mol/kgw/d)`, and the extent is not offered. On Sweeps, kk varied in a decay: the rate offered, kk A at the end of each run within 5e-5, as `A => B, rate (/s)`; the extent not. On Uncertainty, the two lines' rates offered and not their extents.

The budget by each reaction (since 2026-11-11). On the built-in model, its H2O2 over the whole column: the radiolysis that makes it first, line 73, nine tenths of what is made; the two equilibria written as two lines each one reaction, `H+ + HO2- <=> H2O2 [135, 149]` and `HO2- + H2O <=> OH- + H2O2 [138, 150]`; the eight that move most named and the rest together, made above nought and taken below; every reaction's net and the summing's error together what the reactions made, to 1e-12, the error under 1e-6 of what they made and took, the model having no relations. At the fuel surface, cell 0, the radiolysis over 95 % of what is made, no leftover row, and the CSV `rtm_budget_H2O2_by_reaction_cell0.csv` each reaction's rates and sum at every stored point. On the plume: of CO3-2 the organic carbon's oxidation all that makes it and nothing taking it, and the relations, relation by relation, taking over nine tenths of it on, the most into siderite, the summing's error under 1e-6 of what was made; HCO3-, which no line makes, the chart saying so and the table its own relation all that made it, the summing's error nought; carbon, all of it, made by no line, the leftover the summing's; and of CH2O at cell 5, in the CSV, what the line took at every stored point the rate Against time draws there and its sum the extent, to the last digit.

Where the minerals' fronts are (since 2026-11-11), on the Composition tab, halite into fresh water in a column of the test's own: the length of column cleared of it, `Halite, cleared to`, moving at v S/(S + M), a fifth of the water's speed, to 2 %, 0.4 m from the inlet by the end to within a cell, and the halite gone at the inlet; with twice the halite, a ninth of the water's speed; the CSV a row per stored time, `t (s),"Halite, cleared to (m)"`. The speed is fitted at 200 even times, read between the stored points: fitted to the stored points themselves it followed where the solver stepped, and once a mineral's next event was watched past rounding the run with twice the halite crept through its last fifth only, stored nine tenths of its points there, and gave 0.104 for 0.111 (0.1106 at even times, and the same from the run before).

The run's balance, every element at once (since 2026-11-11), first in the budget's Of: on the redox plume, which no reaction makes an element in, each of its ten, C Ca Cl Fe K Mg Mn N Na S, closes to 1e-6 and better -- the most the reactions made or took of it at any stored time as a share of the most the column held or was given -- the reactions' choice not offered, a bar each; on the U-238 chain example every element, Pb Po Ra Th U, made or taken by reactions, a decay or the uranium's source.

Units on the right-hand axes (since 2026-11-11): pH and SI(Halite) on the right of Against time, which have none, named as they are; on the plume, the oxidation's rate, Eh and pe ticked, the axis `CH2O => CO3-2 + 6 H+ + 4 e-, rate (mol/kgw/d), Eh (V), pe`, against time and along the column alike.

The Fit tab (since 2026-11-09), on the calcite-at-a-rate example's text: the parameter kc offered from the value the text gives it and both `<DATA>` columns ticked, a relation's log K among what can be fitted; kc fitted, the table giving it and its error as a factor, the chart the run at it beside what was measured; and Put the fitted values in the model writing kc into its line. The check loads the example's text rather than the example, whose view would untick the time chart's log boxes for the checks after it. From the fit, on the Uncertainty tab, then gives kc as a lognormal about its fitted value, times or over its standard error, alone and so without the box of the fit's correlations.

The Uncertainty tab (since 2026-11-09), on a decay at a rate kk and a number zz nothing reads: a number drawn starts as a lognormal about the value the text gives it, times or over 2, and and another takes the next parameter rather than a setting; 101 runs by Latin hypercube from seed 1, kk lognormal times or over 1.5; the 101 values of kk the same as distributions.html's engine draws, imported in the page and run with the same seed and stream; the bands at the end -- 5 %, the median and 95 % of A -- exp(-10 kk) at kk's 95th, 51st and 6th of 101 to the solver's tolerance, as a falling function of kk has them with type-7 percentiles at whole order statistics (101 runs); and what matters, kk's rank correlation with A at the end -1 to 1e-12 and zz's near 0. A hover tooltip on the From the fit button and the rows' leave-it-out buttons broke the page's rule of none; the (i) says what they do.

The examples that show a way of reading results (since 2026-11-09) open on it once they have run: the carbonate example on Diagrams, the carbon against pH worked out; the exchange example on Sweeps, four capacities run and a curve each at the outlet against linear time, the menu naming the exchanger's capacity as the text gives it (0.002); the salinisation example on Composition, the outlet's path through a Piper diagram with the three measured waters there, from Ca–HCO₃ at the start to Na–Cl. The picker offers 35 examples in 12 groups.

That last check was first written expecting the profile to be the shape of the
source. It is not: √(D·t/R) is 2×10⁻⁴ m against a column of 10⁻⁴ m, so by 100 s
the species is very nearly mixed and only the mean is pinned down. Writing it
down wrong is how the check ended up testing something true.

**The (i) beside each setting.** The settings, the two section headings and
the five tab toolbars each have an (i) that opens a panel on the right
(`resources/js/kvot-info.js`, the topics in `rtm-ui-topics.js`), in place of the hover
tooltips they had. The test asks `KvotInfo.audit()` for a slot without a topic
or a "Read more in Help" whose heading is missing, counts an (i) in every one
of the 27 slots, and checks that no `title` is left on the panel or a toolbar.
Then the behaviour: an (i) opens the panel under its own title, between the
header and the footer; the ×, the same (i) and an Escape key press each close
it, the last giving the focus back; the (i) on a section heading leaves the
section open; a topic with choices marks the chosen one and follows the
setting while it is open; its Help link lands on its heading; and the (i)s of
the panel line up at its right-hand edge. A section heading's (i) is in a slot
before its `<details>`, not in the summary, since Chrome reports any control
inside a `<summary>` (`An interactive element was found within a <summary>
element`): the test finds no slot (`audit().inSummary`) and no other control
inside one, and each heading's (i) centred on its line, at its end.

**The full window.** The button at the right end of the tab bar takes away the
site's header, menu and footer, as on smui.html and dose_coefficients.html. The
test presses it with the mouse, so a button covered by something else fails.
It checks that the page then fills the window, that the kvot mark at the left
of the bar leads home, and that the theme switch beside the button works as the
footer's does. The tabs work as before, with the two buttons outside the
tablist. An (i) panel runs from the top of the window to the bottom; before the
fix in `kvot-info.js` it took its height from the hidden header and footer and
had none. A reload is in the full window before `rtm-ui.js`, the last of the
page's files and the one that starts it, runs. The test
records the page as the parser inserts that script's element: the scripts are
classic, so by readyState `interactive` it would already have run, and only the
page's head can have set the full window. At phone width the tabs scroll
between the mark and the buttons, in either mode, so the last of them can be
reached. The line under the tabs is the bar's background, not a border, because
the scrolling row would clip a tab reaching over a border. So the test also
checks that the open tab reaches the bar's foot in its pane's colour.
The tabs come in the order of the work: Model, what a run is made from; Against
time, Against distance, Gradient and Composition, the run itself; Diagrams and
PHREEQC, the waters' chemistry; Sweeps, Fit and Uncertainty, many runs; then
Jacobian and Help. The test reads them in that order, and finds a wider space
with a short line in it before the first tab of each group.

**How each tab is laid out.** After the first transport run the test opens
every tab in turn and reads its layout. Nothing marked `hidden` may be drawn
anywhere on the page: a bar's `display: flex` outranks the browser's own
`[hidden]` rule, and that is how the empty result bars of Diagrams, Sweeps,
Fit, Uncertainty and PHREEQC came to be drawn before there was any result,
so `rtm.css` now says `.rtm-toolbar[hidden] { display: none }`. Hidden but
holding its place (`visibility: hidden`) counts as not drawn: the progress
bar keeps its space so that the Run button does not jump. Every format
a tab saves -- each `rtm:export` button, the CSVs of their own, HDF5 and
View in Data Browser -- must sit in that tab's one Export menu (PHREEQC has
three, one for each chart and one for the batch's table), and the menu at
the right end of its bar. On the
tabs that work something out first, the setup is a box with its button at
the box's right. Then Export on Gradient is pressed with the mouse: the menu
must open 4 px under its button with the right edges together and its first
format focused, shut at a press on the chart, and shut again once a format
is chosen. The menu is a popover, so the browser itself does the opening,
shutting and Escape, but not on a chart: Plotly lays a cover over the page
when it is pressed, the release lands on the cover, and the menu stayed
open. So `rtm-ui-panel.js` also shuts an open menu at any press outside it and its
button, besides placing it, moving the focus, and keeping it by its button while
the page moves under it.

The choice is kept in the browser (`kvot.rtm.full`), and the test profile keeps
it from run to run. rtm.html's head reads it before anything else, so the test
clears it before the first load, from `rtm.css`, a file of the same origin that
runs no script. It clears it again after its checks, so an interrupted run
cannot leave the next one without the site's header.

## What the tests of the aids' rules check

The rules of the page's aids are eight files with no page in them, so that
Node can run them: `rtm-edit.js` (what Find finds; what a Replace all, a
commenting-out and a renaming make of a text; which names are refused; and the
page's own step back), `rtm-link.js` (a model text as an address carries it),
`rtm-help-find.js` (the Help read as places, and a search of them),
`rtm-library.js` (the reader's own models: what is taken for one, its name, and
the browser's store), `rtm-near.js` (how near a fit came to what was measured,
in words, and what to know before its numbers are used), `rtm-tune.js` (where each number of a text stands, and
how far a slider moves it), `rtm-view.js` (what has been done to a chart by
hand, and what of it the next drawing has) and `rtm-words.js` (a sentence for
each word of a model text). The page's part is to hand a rule the text and put
what it answers on the screen, which is `test-ui-aids.py`'s to prove.

**test-edit.js**, 61 checks.

- **Find.** Capitals count only where asked. Whole words ask only at an end
  of what is typed that is a letter, a digit or `_`: `H+` is found before a
  blank, a bracket and a letter, and not inside `OH-`. Matches never lie over
  one another. The first so many are listed and every one counted. A text in
  lower case is as long as it was, a letter whose lower case is two
  characters being left as it is, so that a place found is the place in the
  text. And on the built-in model and three examples, sixteen things looked
  for four ways are found at every place a search written out in the test
  finds, and at no other.
- **Replace all** is the text taken apart at what was looked for and put
  together with what replaces it, as one edit from the first place to the
  last; what replaces may hold what was looked for.
- **Lines commented out.** The `#` in one column at the least indent, a line
  with nothing on it left alone; the same on lines that are all comments
  takes one `#` off each with its one blank; lines of which only some are
  comments are all commented out and come back as they were; a selection
  that ends at the very start of a line does not touch that line; the cursor
  stays on its character. Each of the built-in model's lines by itself,
  commented out and back, is the text again.
- **A name changed everywhere.** `H2O2` of the built-in model at every place
  the line under the text counts and nowhere else, the names it is part of
  or that are part of it (`HO2-`, `H2O`, `O2`, `O2-`, `H2`) left alone. Every name of the built-in model and of
  the 44 examples, renamed by itself: the new name stands where the old one
  did, there are as many names of each kind, used on the same lines, and
  renamed back the text is what it was to the character. A species and a
  parameter of each, renamed and compiled again, give as many species,
  reactions, equations and warnings as before.
- **A name refused**: none, the one it has, one with a blank, one the
  compiler does not read as that kind of name, one that a species, a
  parameter or a table has already (with its line), and one that stands in
  the text without being listed, such as a word a rate law reads. A species
  may be called D, for all the `D=` of the lines, which stay as they are; a
  parameter not k, where a law has a k of its own.
- **The page's own step back** (`RtmEdit.history`): an edit is offered back
  only for the very text it left, and again only for the very text taking it
  back left; the later of two is taken back first; an edit made after one was
  taken back leaves nothing to do again; so many are kept, and fewer where
  their texts together pass a bound. `breaksIn` counts line breaks no
  further than asked, which is how an edit is found to be one the browser
  types (eight line breaks at the most) or one the page sets.

**test-link.js**, 27 checks. The built-in model and the 44 examples, each
packed and read back to the character, in the 64 characters an address takes
as they are; other alphabets, a letter outside the first plane, tabs and both
line ends; what is packed is the text deflated, as Node's zlib inflates it,
and what zlib deflates is read back; the check is FNV-1a of the text's bytes.
Refused, each in words: an address cut short anywhere, a character changed at
any of twenty places (never read as another text), a line break or a blank
put into it, the check of another text, bytes that are no text, a text with
nothing in it, and a text past what the page takes (2,000,000 characters). An
address too long for the text it may hold is refused before anything is
unpacked, and one that unpacks past the bound is stopped there: a stand-in for
the browser's `DecompressionStream` counts how much was unpacked. And what an
address asks for: an example by its name, a text, or nothing.

**test-help-find.js**, 39 checks. Folding: capitals and accents go, print's
quotes, dashes and blanks are the keyboard's, a small digit is the digit, and
the text stays as long as it was, so that what is found can be marked where it
stands. A query: words each once, a run between double quotes kept together,
fewer than two letters not looked for. Places: every word in the place, in any
order, part of a word finding it; the sections named after the words first;
the first hundred listed and every one counted; what is found cut to a window
about the first word, opening and closing between words. And rtm.html's own
Help, read from the file: one title, every section with an address of its own
and none twice; each section found by its own name; what the Help says of its
search is so (`precip` finds *precipitate*, `co2` the CO2 printed with a small
2); every section an (i) panel sends its reader to is one the Help has; and
every key the page's handler answers to (read off `rtm-ui-edit.js`) has a row
under *The keys*.

**test-library.js**, 26 checks. What is taken for a model: every example, and
not a note, a table or nothing at all. What a model is at a glance (a stirred
cell or a column of so many cells, its species, its reactions, how long, a time
in the largest unit it fills), for every example against the compiler. Names:
one that is taken gets the first number that is free, capitals aside; a file's
name without what no system takes. Files that came together stand by their
names, 2 before 10, for a browser gives a folder's in the disk's order; those of
the page's own .zip as they stood in the list. And the store, on stand-ins for
the browser's IndexedDB: the latest first, one put again in its own place, found
again by the next visit, what is not a model passed over; let go of when
another tab asks for it, or shut by the browser, it is opened again when it is
next needed; with no room for them none is kept, what was there still is, and
that is said; and a browser that opens no store, or has none, holds them for
the visit and says so.

**test-tune.js**, 37 checks. Where a number stands: a setting, a time with the
unit left where it is, a parameter of two lines, each line's own by the cells it
is for, a species at the start and flowing in, a reaction's constant, a
relation's log K; an expression has none.
In the built-in model and the examples each of the 1,297 numbers a text gives
is found, and put back as it was written the text is the same; the list read
off a text in one go has those and no others; one of each moved changes its own
line alone and compiles; and the cursor in each is on it, and on none where it
is on a name, a unit, a comment or an expression. The slider: a number above
zero a tenth to ten times, itself in the middle; a log K three to each side;
cells a quarter to four times, whole and never none; a porosity no further than
1; nothing, from 0 to the largest of its like. A number typed with a comma or
print's minus sign.

**test-view.js**, 64 checks. A part of a chart zoomed in on is an axis's, and
stays while the axis stands for the same: linear or log as it was, and by its
title and the range the page gives it, or by what the page says it is of, and
then by that alone; of a list of things some may be gone, none come. It is let
go of where nothing drawn would be seen, the values' axis first: a point, a
line on its way between two, a bar from its foot, a map from its first cell to
its last, numbers and powers of ten. What Plotly says of a zoom, a pan and the
whole chart given back. And the curves put out, the pan chosen for the mouse,
the way a surface is turned; and what the page hands over is not written in.

**test-words.js**, 41 checks, against the compiler itself: a sentence for every
section, every setting, every word a setting may take and none it may not,
every key and word a species' line may carry (read off the model's own reader
of that line). The 254 sentences: none empty, none longer than a line and a
half, each pointing to a heading the Help has. What stands at the cursor: a
setting wherever on its line, with the value it has and the others it might
have; a key, a word, a function, the cell's own numbers, cells given in
metres; and nothing on a number, a name or a comment. Each setting, heading,
key and word of the built-in model and the examples is explained (1,483 of
them in 45 texts).

Of 92 faults put into a copy of these files on purpose, one at a time -- the
first three rule files, and the Help, the (i) topics and the key handler where
these tests read them -- all 92 make a test fail, in one run of the list
(test-edit.js 42, one of them by never ending, which the run stops after a
minute and counts; test-help-find.js 30, test-link.js 17, test-ui-files.js
3). As the tests first stood, 84 did. Five needed a check added: a renaming's places given out of their order,
a table's name taken for a species, an address unpacked to its end past the
bound, an over-long address unpacked before it was refused, and marks that
touch not made one. Three were the run's own fault: the copy's
`test-ui-files.js` reached its checker through a link and read the real
files. Of 28 more, in the three later files and in how the compiler's reader
finds a name (2026-12-23), 23 were caught as the tests first stood and all 28
with a check added for each of the others.

## What the tests of layers, cylinders and spheres check

A column is a row of cells between faces. Each face has an area and each cell a
volume with so much water in it (`columnShape` in `rtm-model.js`), and in a
plane of one porosity all of them fall away: that column goes the way it always
went, number for number, which `test-model.js` and the examples hold.

**test-geometry.js**, 189 checks, against closed answers and against what every
column must keep.

- **Layers.** Two held at 1 and 0 let through 1 over their resistances in a
  row, whatever the number of cells; a front through one layer into the next
  is its series of images, four times nearer on half the cells' width; what
  decays on its way; the water's own front, which is half-way through as the
  last of the old water leaves; a salt, neutral in every cell.
- **A cylinder and a sphere.** Held at both faces, the flux over the way
  between and the profile of ln r or 1/r in every cell, exact however coarse
  the cells are. A solid one held at its surface against its series (Crank's)
  at four times, what it takes up and where, the error a quarter on half the
  cells' width. A ball and a rod that use up what comes in, and what a ball
  gives off decaying round it, by the square of the cells' width. A flow out
  through one against diffusion from its far side, and inwards. The travel
  time.
- **What every one of them keeps**, seventeen ways of layers and fourteen each
  of cylinders and spheres: at a state chosen to be far from any balance, what
  a column holds changes by what crosses its ends and by its reactions and by
  nothing else, to round-off; its Jacobian is that of its derivative
  (`verifyJacobian`; but for what spreads down its activity, where the
  Jacobian leaves out how the coefficients change with the water, by
  intention); and over a run the account closes.
- **Limits.** A great radius gives the plane's numbers, a semi-infinite end
  those of a longer column, and layers of one material those of a column with
  no layers, to the last bit.
- **Metres.** `0-0.35m` is the cells whose middle lies there; an edge inside a
  cell is said once, with where the run has it and the grid that has a side
  there.
- **The two examples** give what their texts say, and nothing is said of
  either. And each thing that is refused, by its words.

**test-grid.js**, 66 checks. What is said of a grid too coarse for its model is
true and does what it says: how much of a column a front takes up, how far in a
species reaches from an end that is held, and how much of what should come in
does, each against a run of the same model on that grid and against a closed
answer; each button's settings put in, after which 95 % comes in at least and
nothing is said; and fourteen models where it could not be certain, of which
it says nothing.

**test-column.js**, 52 checks: the axis, the ends' names, what an amount is
counted to, how much water lies before a place, how far a front has come that
has cleared so much, the layers in a sentence, the thin lines; what distances are
written in, by how far the column goes, a depth into the rock by the rock's own,
and a table put in that unit; and which species a chart along the column opens on.

**test-ui-geometry.py**, in parts that can be run alone: what the panel says a
column is, the axis and the thin lines on each chart along it (`layers`,
`round`, `solid`), the minerals' fronts by the water behind them (`fronts`), a
plane kept beside a cylinder (`beside`), what was measured by its radius
(`measured`), a fit, a sweep and draws that stay with the column they were made
in when the text has become another (`since`), the button that puts a cell's
side at a layer's edge (`edge`), a grid that is too coarse, said under the text
and over the charts (`coarse`), the room that minerals take (`room`), one
layer's number varied by itself (`one`), and a phone (`phone`).

## What the tests of PHREEQC's part, of files and of what is kept check

Each file of rules has a suite of its own in Node, and the page another on the
shared runner. What they are held against is never what the page gave the day
before:

- **PHREEQC's marks for what is not there** (`test-pqmarks.js`,
  `test-ui-marks.py`): PHREEQC is run on waters without an element, and every
  number it writes of what they cannot have is known by its heading; the spread,
  the percentiles and the counts of a batch are worked out again in Python from
  the rows that have a number.
- **The waters of a table by name** (`test-pqwaters.js`, `test-ui-waters.py`):
  tables as they come, with names under every kind of heading and with columns
  that only look like names. The Help's own twelve wells are run as its example,
  and the numbers are held against what the Help says of them.
- **A slip in an input** (`test-pqcheck.js`, `test-ui-pqslips.py`): PHREEQC is
  asked about each: that it reads the line as the page says, and as it was meant
  once the button has put it right. The PHREEQC of the tests is that of the page.
- **PHREEQC stopped, or broken down** (`test-pqlanes.js`, `test-ui-pqstop.py`):
  a worker of the suite's own stands in where one has to hang or fall, so that
  the moment is chosen and not waited for.
- **What PHREEQC finds in a run, in words** (`test-pqview.js`,
  `test-ui-pqview.py`): small models are run by the page's solver; the saturation
  index that the text gives is worked out from PHREEQC's activities and the
  database's log K, the pressure of a gas by Henry's law. What no small model
  comes to is a report made up for it.
- **Files** (`test-files.js`, `test-ui-filekinds.py`): the same text in each way
  it may be written, texts that are none, PHREEQC's inputs and databases among
  model texts, one at a time and many together, chosen and dropped.
- **A database and the last batch kept in the browser** (`test-databases.js`,
  `test-pqbatch.js`, `test-ui-databases.py`, `test-ui-lastbatch.py`): in Node on a
  stand-in for IndexedDB (`stand-in-store.js`) that can refuse, be full or lose
  something; in the page on the browser's own, with what it throws put in where a
  check wants it. A file's sum is worked out by Node and by Python as well. A
  batch that is brought back is compared number for number, chart for chart and
  file for file with what it was before the page was loaded again.
- **All of the work as one file** (`test-work.js`, `test-ui-work.py`): what the
  page has before it is saved is held against what a browser with nothing in it
  has once the file is opened, runs and batches by the sum of their bytes. The
  file is read by Python's zipfile too, which also makes those that are not as
  they should be: cut off, of a later version, with a letter changed, with a run
  whose text is another model's.
- **The page without a network** (`test-parts.js`, `test-ui-offline.py`): every
  file that the page's sources name is there, and none is missed that a script
  has in quotes. The site is served by the suite, which cuts it off, lets it go
  silent, or puts a new version in its place half way through; nothing of one
  version may be found in the copy of another.
- **The page while it loads** (`test-ui-early.py`): a script held back, one that
  never comes, one that comes empty; what is pressed meanwhile.

Faults were put into copies of the page, one at a time, to see that these suites
catch them.

## What test-ui-aids.py checks

That the rules reach the page: the key pressed is the one answered, what a
rule answers is what the text box then holds and what is marked, and one undo
takes an edit back. Real keys and a real mouse (`Input.dispatchKeyEvent`,
`Input.dispatchMouseEvent`, and `Input.insertText` for what is typed), 485
checks: twenty-two parts, each in a tab of its own and runnable by name, each
ending with a check that the page raised no error and wrote nothing on the
console, and one check after them all, that no box of the browser's own was
opened.

- **tabs**, 24: the row is a list of tabs to a screen reader, one of them a
  stop of the Tab key; the arrows, Home and End go round it; in a window too
  narrow for the row a button at an end moves it, the row is faded under the
  button and has no scrollbar; a tab opened is brought clear of the fade,
  from the keyboard, by a press where it is half under the fade, and when the
  page is opened again on it.
- **find**, 58: Ctrl+F on a selection, by the key or by the button; Enter,
  Shift+Enter, the arrows, F3 and Shift+F3 round the ends and from where the
  cursor was put; each mark where Python finds the text (a rule written again
  in the test); match case and whole words, kept in the browser's storage; Esc
  and the cross close it and put the keyboard back in the text; the marks with
  the colouring off, the copy under the text moved in the same step as the text
  and following a scroll by hand; Replace typed as if by hand, a browser's undo
  step each; Replace all set by the page in one go, within two lines as over
  six thousand places, taken back by one undo and made again by redo, by the
  keys (Ctrl+Y among them) and when asked for as the browser's Edit menu asks;
  the count whole beside its arrows, on a phone too; and every mark a range
  that stays as it was made. Safari's engine goes through every live range of
  the page for each node taken off it: with five thousand of them *Replace all*
  froze the page there for 71 s, and takes 0.1 s with `StaticRange`. Chrome
  shows no difference.
- **edit**, 40: Ctrl+/ on a line, on a selection, on forty lines; F2, the
  *rename…* link, the Rename button, Esc and Cancel; each refusal in words;
  what the charts draw by the name following it and following it back; a
  parameter and a table.
- **keys**, 21: Ctrl+Enter runs from anywhere and types no line; not with Alt
  (AltGr), not under an open window, not while Run is grey; Ctrl+S saves and
  the browser's own Save does not open; Ctrl+F is the page's where the model
  text is and the browser's elsewhere, and in the page's own Find box; `/` on
  the Help tab.
- **links**, 26: an example by its address; a model text carried in an
  address offered and never opened by itself, opened by *Open it* with the
  text that was there put aside, and later changes counted from the link's
  text; an address changed under the page; a link damaged three ways, one
  written some other way, one to the text already there; lines ended as
  Windows ends them; a section of the Help by its address; *Copy link*, whose
  address Python unpacks to the text, for an example, for a long text, from
  an address that ends with a section's, and with a clipboard that refuses.
- **small**, 13: the Model tab's bar by
  role; no tooltip on anything added; the browser tab's title while a run is
  on and when one ends or is stopped out of sight; what one text is warned of
  not said of the next, which does not compile; a phone 390 px wide.
- **menus**, 14: an Export menu opened just after a long number was typed in a
  narrow field stays open, though that field scrolls its text back as the
  keyboard leaves it, and Esc shuts it; it stands under its button and goes
  with it, above it where there is no room below, and is shut where the button
  has been scrolled out of sight, but not where a key opened it there; two
  presses in a hurry leave it, and an (i), open.
- **start**, 10: where nothing has been run, Against time has four of the
  examples and the way to them all; one pressed is opened, run and drawn in
  their place; pressed by a key, the keyboard goes on from the tab shown.
- **gallery**, 22: the window of the examples, each under its kind with its
  sentence and its picture; looked for by a word, those named by it first; one
  opened over a run that is on, which is stopped; on a phone, the screen. And
  two presses in a hurry, where the first brings the window or takes it away:
  the second is not on what has come up under the pointer.
- **examples**, 5: every example pressed in the window in turn, all in one
  page. Each draws something on the tab it opens on, as wide as its box and of
  a height to be read, and what it draws is what the example asks for: its
  species, its cell, what is varied, fitted or drawn at random. A log time axis
  begins at a power of ten, with its number written there.
- **choices**, 13: what is chosen on a tab stays chosen while there is no
  model to hold it to -- the page loaded again on that tab, a text that does
  not compile, an example whose tab is looked at before it is compiled;
  another model stops what is running; Reset to the built-in model leaves
  nothing of an example's behind; Run pressed twice runs once, and an example
  chosen just after a change to the text is compiled once; one chosen in the
  list while another waits for its run is not run in its place; whether a
  method takes a model is asked of the model that is run.
- **times**, 14: what one run leaves to a shorter one. The *Times* of a profile
  all past the end of the run, eight spread over it are drawn and the note says
  why; a log time axis's *from* past the end, or no number, is passed over on
  Against time, Gradient and Composition alike, and that is said; times typed
  in years are those again after a look at them in seconds. And how a box for
  one number is read: 0,5 is a half, in the *from* boxes, the solver's panel, a
  fit's start, a diagram's axis and a distribution, what the engine is asked
  taken as it is posted; 1,250, which may as well be a thousand, is said to be
  no number.
- **mine**, 30: the reader's own models: the one in the page kept, files, a
  .zip and a folder added, by hand and dropped, those that came together by
  their names, 9 before 10, and those of the page's own .zip as they stood;
  renamed, taken away and brought back, kept over a visit; saved as files; a
  browser with no store.
- **earlier**, 14: the texts put aside, after the reader's own models: one
  looked for, kept, forgotten and had back, by the keyboard too, all of them at
  once; a model of one's own replaced as it is kept takes no place among them,
  and one given another title is kept as another by that title; and after a
  model deleted, a Reset and Forget nothing of that model is left in what the
  browser has stored.
- **tune**, 37: Try a number: a number of the model on a slider, by hand and
  by the keys, the curves following it with the run as it was dashed beside;
  the number written into the text, once for a whole drag, and taken back by
  one undo; typed with a decimal comma.
- **view**, 33: a part of a chart dragged over is what the chart goes on
  showing -- after another tab, at another width, in another run, as a curve
  goes and comes back, while a number is on its slider -- until it stands for
  something else, or until the whole of it is asked for by its button or by a
  double click, which give what the page draws now and not what it drew first;
  none of Plotly's own tips over the buttons above; curves put out, a surface
  turned; a model kept has its whole chart for a picture.
- **axes**, 15: what an axis is of, chart by chart, where its title and range do
  not say: Against time's two axes, the rock behind a cell, diagrams, budgets,
  a map after a longer run, sweeps, how many runs came to what, a fit made
  again, PHREEQC's view along the column. A part dragged over, something
  changed, and the axis still there or whole again.
- **along**, 19: a film of 200 µm in micrometres, on the axes of Against
  distance and Gradient, a surface's too, in the list of cells and in the notes,
  and in metres in what is saved; 5 mm, 99.9 mm, 0.1 m and 20 m; a part zoomed in
  on kept in that unit. And what those two charts open on: something that is not
  the same all along the column, kept at the next run, the reader's own choice
  kept in another model and over a visit, the page's chosen again, what has been
  measured along the column first.
- **words**, 22: the line under the text on a setting, a value, a key and a
  section; one of its values pressed and put into the text; its links to the
  Help, and to the slider for a number.
- **press**, 31: no press lost, and no keyboard left nowhere, where the page
  draws a list anew between a press and its release or while somebody types: a
  number typed and the next field pressed, a row's × with a number just typed
  above it, a run that ends while a button is down or a number half typed,
  *pause* on a chart that is playing; a × pressed twice in a hurry takes one
  row, not the one that comes up in its place.
- **late**, 12: something else chosen, typed or run between a question and its
  answer. The Jacobian's check says which text it is of, takes no tab from
  somebody who writes and nothing is said of a model no longer there; a model
  kept while its picture is made is not taken for the one opened meanwhile; the
  uncertainty runs and a diagram are said to be of what was set as they were
  asked for, and two presses are one lot of runs; a pH a chart waits for comes
  though the run going on beside it is stopped; a file of numbers waits for the
  quantities still being worked out, and is not made of a run it was not asked
  of.
- **phreeqc**, 12: the same on the PHREEQC tab, with PHREEQC itself: a database
  read, a table opened, a batch in two parts, waters rebuilt and a run looked at,
  each with another database, table, choice of rows or run chosen before the
  answer.

Nothing of the test's reaches the real clipboard or a real file. Every
document of the test begins with stand-ins (`STANDINS`): the clipboard's two
ways of writing and the older `document.execCommand('copy')` keep what they
are handed (`window.__clip`) and can be told to refuse; the save dialog keeps
the file (`window.__saved`), and the browser is told to deny any download
that slips past it. The same script keeps every key that goes down, with
whether the page took it (`window.__keys`); how each change reached the model
text, `insertText` where the browser typed it and nothing where the page set
it (`window.__inputs`); every line the status line is given
(`window.__said`); and reads what is marked (`window.__marks`: each mark's
line of the copy under the text, where on the line, and its text). A box of
the browser's own (alert, confirm, prompt) is counted and answered, and the
count has to be nought.

### It waits, it does not pause

Nothing is given a length of time to happen in. The page is asked until the
thing is so, at once where it is and for `LIMIT` seconds at the most (60, or
`RTM_WAIT`), 50 ms between two askings, which are the test's only sleeps:
`until` for what is to be true, `settle` for an expression that is to give a
value, `when` for an object some of whose parts are named, each returning
what the page gave last for the check to judge, and `need` for what a part
cannot go on without, which stops the part saying what never came.

- **A compile** is waited for by the text it was of. The page notes which
  text its last compile was of when all that follows from the answer is on
  the page (`state.compiledText`, in `rtm-ui-run.js`), and `compiled()` waits
  for that to be the text in the box. The status line alone cannot say it: it
  says *Compiled* of the text before as well.
- **A run** is waited for in the lines the status line was given since Run
  was pressed (`run()`, `said_since()`), so that the *Done* of an earlier run
  is not taken for this one's.
- **A press** (`press()`) waits for its target to be there, to stand still
  between two askings, and to be what a press at that point reaches.
- **A key** needs no wait: the browser answers `Input.dispatchKeyEvent` when
  the page has had the key, and whether the page took it is read off the
  event itself.
- **The row of tabs** moved by a button is waited for by the browser's
  `scrollend`; the mark in the Help's list, the line under the text, a
  colour that changes by a transition, the title of the browser's tab and
  the clipboard are each asked for until they are what the check expects.
- **What comes late** is kept back: the page's `Worker` is a stand-in that
  hands every message on, except between `hold()` and `let_go()`, when the
  answers are kept in the order they came. So what is chosen meanwhile is chosen
  between the question and the answer on every machine, however fast.
- **That nothing happened** cannot be waited for. Where a key is to start no
  run, the test asks the page to compile and waits for that: the page's
  worker answers in turn, so the compile a run begins with has been answered
  by then, and a run would be on.

With its pauses the test took about five minutes and passed alone; with three
runs at once on a busy machine two of the three failed, at a run that had not
ended within its pause and at a status line read too early. As it is now it
took about 45 s for the first seven parts, and took some five minutes for the
first twenty with the two other browser tests going beside it. To try the waits, the
test slows its own tabs: `RTM_SLOW=10` slows the page's thread ten times
(`Emulation.setCPUThrottlingRate`) and `RTM_LAG=60` adds 60 ms to every request
(`Network.emulateNetworkConditions`). The first seven parts, 210 checks, pass
with the page's thread slowed ten times (316 s), slowed six times with 40 ms
added to every request (209 s), and as three runs at once in one browser (121
s). As it stood with 203 checks it also passed slowed 4 and 25 times, the last
in 21 minutes, and with 60 ms added to every request.

### What writing it showed

- **Chrome types a pasted text a line at a time.**
  `document.execCommand('insertText')` in a text box costs time that grows
  with the square of the line breaks put in: 100 lines 0.2 s, 600 lines 6 s,
  2,500 lines over two minutes, an `input` event for every piece. A Replace
  all in the built-in model took 1.9 s that way and 16.8 s in the longest
  example. So the page types an edit only where it has few line breaks
  (`RtmEdit.TYPED_BREAKS`, 8), which keeps it in the browser's own undo, and
  sets the rest itself (`setRangeText`), keeping its own step back. The test
  found it by standing still for five minutes at six thousand lines.
- **After the page sets a text box's text, the browser's undo steps from
  before do nothing**: an undo answers that it was done and changes nothing.
  That is why undo does not reach what was typed before a Replace all or a
  renaming, which the Help says.
- **Chrome has one undo for all of a page's fields.** An undo with the
  keyboard in the model text, where the model text has nothing to take back,
  takes back what was typed last in the Find or the Replace box.
- **Undo asked for by a script is not undo asked for by a person.** The
  browser tells the page before it undoes (`beforeinput`, `historyUndo`)
  where a key or a menu asked, not where `document.execCommand('undo')` was
  called. The test asks as a menu does: a key the page does not answer (F13)
  carrying the editing command (`commands: ['undo']`).
- **`Network.setCacheDisabled` does nothing until `Network.enable` has been
  called** in that tab: a file changed since the browser last read it is
  served as it was. `test-ui.py` calls them in that order too.
- **A page is loaded by way of `about:blank`**: an address that differs from
  the one shown only after its `#` loads nothing.
- **`-0` does not come back from the browser by value**: a place 0 px under
  an edge, worked out as a difference, was no number to the test until
  `+ 0` was added.
- **A page looked at by a test is not in front**, and Chrome slows the timers
  of a hidden tab to one a second or less, and stops its frames: a part that
  took a minute stood still for ten beside another. `Emulation.setFocusEmulationEnabled`
  makes the tab one in front; every browser test here asks for it.
- **A tab behind another is starved all the same.** The page thinks it is in
  front, but Chrome puts the process of every tab that is not at the system's
  lowest priority (`ps -o pri`: 47 in front, 4 behind), and beside other work
  such a process gets next to nothing: a run of 3 s was not done in 90, and the
  part that opens every example took 16 minutes instead of one and gave up on
  the last. It reads as a page that hangs, or as a busy machine. Chrome started
  with `--disable-renderer-backgrounding --disable-background-timer-throttling`
  runs it in 3 s wherever its tab is.
- **A chart can draw itself without end.** With scroll bars that take room (a
  Mac set to show them always), a chart as tall as its tab made the bar come,
  the bar made the chart narrower, the narrower one was drawn less tall, and
  the bar went. The room for the bar is kept (`scrollbar-gutter`), whether
  there is one or not.
- **A chart drawn is not the right chart.** The part that opens every example
  passed while a sweep ran of the wrong number: an example's tab shown before
  its text was compiled was held to the model before, whose first number took
  the place of the one the example varies. It stood out only because that one
  would not solve. So the part now asks, of each example, for what it asks for;
  and the model before is let go of when another comes (`anotherModel`), so
  that nothing is held to it.
- **A press is lost where the thing pressed is not there at the release.** The
  browser makes a click of the two only where both fell on one element. A
  number typed is taken as the keyboard leaves its field, which the press on
  the next thing makes it do; so a list drawn anew by what follows took the
  thing pressed away under the finger. A test that presses and lets go in one
  breath never sees it: here the button is held until what follows has been
  done, and the worker's answers are kept back until the button is down. A list
  with buttons or fields in it is now written over where it stands (`redraw`),
  and what moves things, or comes from a worker, waits for the release
  (`afterPress`).
- **The second press of a double click falls on what the first one brought.**
  The browser counts the two by time and place, not by what they fall on: a
  window's button pressed twice opened the card that came up under it. How long
  is between them, the page reads off the events (`timeStamp`), and Plotly, for
  a double click on a chart, off `Date`, 300 ms at the most: on a busy machine
  two presses sent one after the other come later than that, and the test sets
  the clock itself.
- **Plotly answers to `uirevision` by itself.** With that name on an axis it
  keeps a zoom through a drawing only where the drawing before had left the
  axis to it, so a check that began at a chart zoomed in on already saw
  nothing of it. The page keeps the zoom itself and takes the name out.
- **What is waited for in vain, in a part that passes, is a finding.** Every
  wait was made to say so once, and two did: the test looked for the wrong name
  at both, and at one of them the page had given a model the wrong name.
- **A sweep of one's own does not go into the browser a test runs in.** Each
  tab it opens takes the front from the test's.
- **In Safari's engine** these tests run as they are, on `rb/tests/webkit.py`
  in Chrome's place, but for the checks that need a finger for a pointer, a
  second window or a file held over the page, which it has not. It showed what
  Chrome does not: a word written again under a press loses the press (*pause*
  never worked there), and a button pressed with the mouse does not get the
  keyboard. And what a window on a Mac is told of in one turn of its loop is one
  step to undo: a word typed and Enter pressed at once were taken back together.
- **In Firefox** they run as they are too, on `rb/tests/firefox.py`, which says
  in its head how, with a copy of Firefox in any folder. It showed what a Chrome
  in English does not: counts were written by the computer's own language, so that
  a German one had "138.240 steps" (`test-ui-files.js` holds the page's files to one
  way now); its key Tab goes on out of the page after the last button of a window;
  and its letters are a little wider, so that a small figure may have no room for
  the legend that it has in Chrome, which the window *Figure* says. What fails there
  fails for the sake of the stand-in: it holds back no file (`charts` and `missing` in
  `test-ui-kept.py`, a database that does not come in `test-ui-pqslips.py`, nearly
  all of `test-ui-early.py`), it has
  no theme of the computer's to change (`test-ui-charts.py`), and Firefox itself
  writes of a missing worker on the console (`test-ui-kept.py`, `test-ui-cases.py`).
  Only one page of a Firefox has the keyboard, so each run has a Firefox of its own.

### Faults put in on purpose

Of 153 faults put into copies of the page on purpose, one at a time, 148 make
the test fail, each at a check that can see it: three copies of the site, each
served at an address of its own, a third of the list each, the three runs at
once in one browser. As the test first stood, 136 did. Twelve needed a check
added or tightened:

- Find closed, by Esc and by its cross, leaving the keyboard nowhere;
- the copy under the text moved a frame after the text, and not following a
  scroll by hand while the colouring is off;
- Ctrl+Y left to the browser;
- a Replace all of a few places typed, and not set by the page;
- the Help's list not moved to show the section marked; a table's row found
  with no blank between its cells; a section found by its own name given
  words under it;
- a text with Windows' line ends measured, and kept, with them;
- *Copy link* writing the link after an address's old `#`;
- the link's text not noted as the text opened, so that the page counted
  changes from the text before it;
- and a button's words on two lines on a phone: the check let 40 px pass,
  and two lines of such a button are 36.

Of the 118 put in with the parts that came on 2026-12-23 (menus 3, start 6,
gallery 13, mine 27, tune 26, words 15, and 28 in the rules, in Node), 107 were
caught at first, and all of them with a check added for each of ten and a
condition that could never matter taken out of the page. Of 67 more -- in what
`choices` (18), `examples` (8), `earlier` (12) and `times` (20) cover, in the
marks of Find and of the Help's search and in the Find bar (4), and in the
order files added together stand in (5) -- 65 were caught as the tests stood.
The other two are caught since their checks were changed: a method refused by
what the model before could not take, and the count in the Find bar squeezed on
a phone, which is looked at in a window of 390 now as well.

Of the 120 put in with the last parts -- `press` 37, six of them seen in
Safari's engine alone, two presses in a hurry and the menus' places 16, `view`,
`axes` and `times` 60, where the keyboard goes and which model is run 7 -- 99
were caught as the checks first stood, and 119 are. The one left changes
nothing that can be seen. A check of the zoom that missed its fault had changed
nothing that moves the range the page gives the axis, so the rule made no
difference there; or it had left nothing in sight, and the part was let go of
by another rule. Each now begins at the whole chart, moves the page's range,
and has something in sight whichever way it goes.

Of the 153, five change nothing that can be seen: a rule of its own for the
first and the last tab, whose place the row's ends hold the same without it; a
`focus()` before a `select()`, twice, where Chrome's `select()` puts the
keyboard in the field by itself; the cursor put after what Replace put in,
where typing leaves it; and a guard against a place of the Help that is within
another, of which the Help has none.
