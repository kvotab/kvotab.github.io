# facsimile.html — tests

Eleven of them: `run.js` checks the numbers against the reference results,
`test-features.js` checks what the model language gained from the FACSIMILE
manuals, `test-limits.js` checks that a long run stays bounded, `test-lu.js`
checks the sparse LU that keeps its pivots against the dense LU,
`test-results.js` checks what is worked out of a run once it has ended,
`test-runs.js` checks the rules of comparing runs and of reading results from
elsewhere, `test-hdf5.py` checks the HDF5 file the page writes with the real
library, `test-ui.py` checks the page in a real browser, `test-ui-aids.py`
checks there what stands round a run (the tabs, Reactions, Compare, the
editor's aids, the Help), `test-webkit.py` runs the same checks in Safari's
engine, and `test-worker.py` checks where the work is put. None of them needs
the network.

## The sparse LU that keeps its pivots

`test-lu.js` captures every iteration matrix of a real run of case 13g (4,832
of them). It checks that the kept-pivot LU factors all of them without falling
back to the dense LU, and that its solutions are at round-off (normwise
backward error below 1e-15, the dense LU's is the same). It also checks that a
collapsed pivot is chosen again, that singular and NaN matrices are declined,
that `auto` picks it where it costs no more than the alternative (and leaves a
full matrix on the dense LU), and that the singular message is the dense LU's.

It does not compare step sequences. On this model, a change at the level of
round-off from either factorisation moves a 13g run by hundreds of steps
either way: at rtol 1e-5, seven nudges of it by 1e-10 relative gave the dense
LU 4,718 to 6,271 steps. Against a run at rtol 1e-9, the two LUs give the same
errors, and `run.js --all` shows the same agreement with the references.

The page also offers Kompartment's other solvers: Auto, Rosenbrock 2-3 and
Dormand-Prince 4-5 from the shared solver core, and eleven methods ported from
DifferentialEquations.jl. The ported ones are a package of their own,
`resources/js/ode/julia/`, with its own tests under `resources/tests/ode/julia/`;
what is checked here is that every method is on the menu and in the worker,
that each meets the events of `test-features.js`, that the settings shown are
the ones each method reads, and that Auto and FBDF run the model in the page.
`test-features.js` also checks what Auto does (the NDF from where the run
turns stiff, explicit throughout where it never does, the NDF from the start
for a model with algebraic variables, one switch across an event), that the
first step and norm control reach the solvers, that the explicit methods read
the output times off their own interpolants, and that the clock pass of the
derivative and the Jacobian gives the same bits as working everything out on
every call, an event that moves a constant included.

## The engine

`run.js` drives the browser engine of facsimile.html (the model compiler in
`facsimile/js/facsimile-model.js`, and the solvers in `facsimile-solver.js`
over the solver core it shares with rtm.html and Kompartment,
`resources/js/ode/`, loaded as `ode-core.js`) under Node and compares it
with the reference results kept in `ref/`.

```
node facsimile/tests/run.js                 # Jacobian check, then case 13g
node facsimile/tests/run.js 13g 16a 1       # chosen cases
node facsimile/tests/run.js --all           # every preset (about half a minute)
node facsimile/tests/run.js --norm rms --matrix sparse --jacobian numeric 13g
node facsimile/tests/run.js --debug 3.8e8 13g   # Newton and error-test failures after t = 3.8e8 s
```

Options: `--times <file>` (write the model's own output grid to CSV),
`--no-times` (do not build it), `--solver` (`ndf` or `bdf`), `--rtol`, `--atol` (default 1e-30),
`--belowtol` (steps at the floor that may be accepted after failing the error
test), `--autoatol` (let the absolute tolerance follow the solution upwards),
`--norm max|rms`, `--maxorder 1..5`, `--hmax` (seconds), `--matrix
auto|refactor|sparse|dense`, `--jacobian analytic|numeric`, `--no-nonneg` (the projection is on by default), `--noscaling`,
`--minnewton 1|2`, `--quiet`.

Before the cases it also checks that no part of the generated code is too large
for the browser to optimise. V8 won't optimise a function of more than 60 KB of
bytecode, and whole, the canister model's Jacobian was 156 KB and ran about
thirty times slower. `layOut` in `facsimile-model.js` cuts it into parts, and
this check fails if a part grows past 50,000 characters.

## What is compared

* `ref/py_<case>.csv` — the Python port (`skbcanister.py`, SciPy BDF with
  the tolerances of `test_skbcanister.py`), subsampled from
  `Scenario_<case>_python.xlsx` at 28 times between 1e-3 h and 500 years.
* `ref/fac_<case>.csv` — **SKB's own delivered FACSIMILE result** for the same
  case, 48 log-spaced rows of the study's result workbooks. There are 38 of
  them, one for nearly every preset. `facsimile/scripts/gen-facsimile-ref.py` writes
  them from the delivery folders, which are not in this repository; run it
  with `--source` pointing at them, or `--list` to see the matching without
  writing anything.
* `ref/fac_13g_pcair003.csv` — the FACSIMILE output in `Transfer/out*COR13g.prn`
  (case 13g as run there: 3 % air, no argon), used by the preset `13g-fac`.

Both references are used where both exist, and `--ref python` or `--ref
facsimile` picks one. The Python port is what this engine was written against
and agrees with it to about 1e-6; the FACSIMILE result is the model's own
answer and is the one that settles a disagreement between them.

WHICH WORKBOOK IS WHICH CASE is worked out from the numbers rather than read
off the file name: the generator asks the page what each preset starts from
and requires the workbook's own first row to agree. The names invite a wrong
guess — `Scenario7crev1` for a preset called 7, `scenario16prime` for one
called 16p, two different `scenario18` files in two different folders — and
three files match nothing and are reported rather than forced. A second trap
is that the sheets carry blank separator columns, so a header has to be
mapped to its own column index; filtering the blanks out shifts every column
after the first gap and reads one species' numbers under another's name,
which is silent and plausible.

### What the FACSIMILE reference says

Against the delivered results the engine agrees on the quantities the study
reports to between 2e-4 and 6e-3 for most cases: pressure, total water,
nitrogen, ammonia and hydrogen. For case 13g the end of the 500-year run is

| quantity | FACSIMILE | this engine, at the scenario's own 1e-8 | at rtol 1e-5 |
|---|---|---|---|
| water (g) | 65.955 | 65.936 | 49.216 |
| H2 (mol) | 29.069 | 29.070 | 29.999 |
| NH3 (mol) | 0.29914 | 0.29902 | 0.29902 |
| N2 (mol) | 0.76402 | 0.76367 | 0.76367 |
| pressure (atm) | 0.7531 | 0.7535 | 0.7535 |

which also settles a question the page's own Help raises: the 500-year water
figure is 65.96 g, and what the engine's comes to as its tolerance is tightened
is right to three parts in ten thousand rather than merely self-consistent. At
1e-5, where `test_skbcanister.py` ran the case, it is a quarter short. That is
so for the four cases whose humidity comes to rest at the 60 % under which
nothing corrodes, 10a, 13f, 13g and 13g-fac: their water at 500 years is off by
13, 20, 25 and 4 % at 1e-5 and their hydrogen by 0.5 to 3 %, and both stay
where they are from 1e-8 on, which is why these four come with 1e-8. (2c, 11a
and 11b have the limit too, and end far from it.) The other 35 cases are within
0.04 % at their own tolerance (some highest amounts of NH3 within 0.12 %). The
Compare tab's row of tolerances shows it for any case.

Those four figures at 1e-5 are each one draw of many. A change of round-off
makes another run of this model, and with rtol nudged in its tenth digit, 60 to
100 times over under Node, the water in grams after 500 years was

| case | at 1e-5: lowest, median, highest | at 1e-8 | runs at 1e-8 within 0.1 % of it |
|---|---|---|---|
| 10a | 29.9, 54.2, 68.6 | 68.69 | 99 of 100 |
| 13f | 35.1, 63.6, 80.9 | 79.12 | 100 of 100 |
| 13g | 26.4, 58.7, 65.9 | 65.94 | 100 of 100 |
| 13g-fac | 31.7, 56.0, 64.9 | 65.94 | 99 of 100 |

The odd one of 10a was 9 % low and that of 13g-fac 1.3 %. Two of the hundred of
10a stalled for a while at 95 years, where the humidity has dipped under its
limit and is coming back to it: they took 1.2 and 1.3 million steps instead of
about 42,000, and a minute, to the same water. The BDF does that more often:
three of 24 runs of 13g-fac and one of 24 of 13g were not through in 300,000
steps. At 1e-9 10a takes 311,000 steps, and leaves the same 68.69 g.

**Nitric acid is the exception, and it is a real difference.** Up to about
15 hours all three agree to under 1 %. After that FACSIMILE keeps HNO3 alive
for two more years while this engine and the Python port destroy it within
about a month: at 1200 h FACSIMILE has 1.7e-6 mol and both of the others have
about 3e-18. The amounts are tiny beside the 0.91 mol of nitrogen, so the
mass balance and every other species are unaffected, but HNO3 is one of the
aggressive species the study reports, and how long it persists is not a
detail. This engine follows the Python port here; whether the port or
FACSIMILE is right is a question about the chemistry, not about the solver,
and nothing in this repository answers it. HNO2 and H2O2 disagree the same
way in cases 13a, 13b, 14, 15 and 16.

The same comparison against the note's own **Table 2**, which prints the
amounts at 500 years for the seven zero-argon cases, separates the two halves
of this cleanly. Where corrosion consumes the water and the products are
hydrogen and ammonia, the engine reproduces the published numbers:

| case | H2 | N2 | NH3 |
|---|---|---|---|
| 16′ | 1.8e-6 | 2.2e-4 | 1.2e-4 |
| 16a | 1.1e-3 | 1.6e-3 | 1.5e-4 |
| 16b | 1.0e-3 | 4.6e-4 | 1.9e-4 |
| 13g | 1.0e-3 | 4.3e-4 | 5.2e-5 |

(relative difference from Table 2.) Where there is no corrosion — 16c and 16d
by construction, 11b because the humidity never reaches 60 % — the acids and
the peroxide are the main products rather than a trace, and the same
difference that is invisible above becomes the headline number:

| case | O2 | H2 | HNO3 | HNO2 | H2O2 | N2 |
|---|---|---|---|---|---|---|
| 16c | 0.76 | 0.60 | 0.27 | 0.97 | 0.36 | 0.14 |
| 16d | 0.67 | 0.76 | 0.32 | 0.97 | 0.47 | 0.07 |
| 11b | 0.13 | 0.39 | 0.16 | 1.00 | 0.80 | 0.006 |

The engine is low on every oxidised-nitrogen product and high on N2, which is
the same story as the HNO3 curve above seen at the end of the run instead of
in the middle. So the agreement on the corroding cases is not evidence that
the whole mechanism matches: it is evidence that hydrogen and ammonia match,
and those cases have little else left at 500 years.

Two smaller differences the matching turned up, both reported by
`gen-facsimile-ref.py --list` for every case:

* The delivered 1-atm PWR runs (12, 13a, 14–21) start from 0.6 % more O2 and
  N2 than the presets built from the report's Table 3-1, and 13d and 13e
  start at 70.5 °C where the page's low-temperature profile starts at 70.
* `scenario22_fixed.xlsx` starts with 0.1 g of water where the page's preset
  22 has 1 g, so it matches no preset and case 22 has no FACSIMILE reference.

For each quantity the report gives the largest relative difference over the
reference rows where the reference exceeds a floor, with linear interpolation
of this engine's solver steps to the reference times. The first table columns
are pressure, water, relative humidity and the amounts of O2, H2, HNO3, HNO2,
H2O2, N2, NH3 and water vapour.

Before the cases run, the analytic Jacobian is compared with finite
differences at the initial state and at a state with every species present;
`0 discrepancies` is the expected result for both.

## What to expect

Through the oxygen-consumption and gas-chemistry phase (the first 1e5 hours)
the engine agrees with the Python port to 0.1–0.2 % on every amount. In the
phase where the anoxic corrosion is throttled by the relative-humidity switch
the water depends on the tolerance. At the scenario's own 1e-8, which is what
`run.js 13g` uses, 13g's curve follows the Python port's within 6.4 % at every
time and FACSIMILE's within 13 %, and the three agree on the water left after
500 years (65.96 g FACSIMILE, 65.83 g Python, 65.94 g here). With `--rtol 1e-5`
the curve is within 4 % of the Python port's for the first two million hours and
then falls below it, to 49.2 g at the end: a difference of 38 % there is what to
expect. Local differences at single times in that phase are also
seen between FACSIMILE and the Python port, and reflect how sharply each
integrator resolves the switch.

Runs take about a second each; the Python port needed 2–30 minutes per case
because it differenced its Jacobian.

## The page

`test-ui.py` drives facsimile.html in headless Chrome over the DevTools
protocol, reusing the driver the Data Browser tests use. Start the server and
the browser as in ../../rb/tests/README.md, the browser with two flags more,

    --disable-renderer-backgrounding --disable-backgrounding-occluded-windows

then

    python3 facsimile/tests/test-ui.py

Without the two, Chrome holds back the pages that nobody looks at, which all of
a test's are. On a Mac with much else to do a worker of theirs then took 13 to
60 seconds to begin, and a test that waited for it seemed to hang; with them it
did not in 40 rounds.

When another session has ports 8765 and 9222, `FAC_HTTP_PORT` and
`FAC_CDP_PORT` give this test and `test-worker.py` others:

    FAC_HTTP_PORT=8812 FAC_CDP_PORT=9312 python3 facsimile/tests/test-ui.py

It resets the page, solves a short case, and then works the fourth chart --
"Your own selection" -- the way a reader does: ticking series one after
another, changing the time axis, toggling the log scale, unticking, clearing,
filtering the list, leaving the tab and coming back, and solving again. It
also checks the other three charts, the table, the Jacobian view and the
console. Where the model has a `<TIMES>` section, the table's row control
offers those times: the checks are that the option appears only then, that
choosing it changes the rows, that the times in the table are the ones the
model asked for and in order, and that the entries of the table's Export menu
say *the output times* while it is selected, where they say *every solver step*
otherwise -- an entry that named one thing and wrote another would be the kind
of quiet wrongness nothing else here would catch.
Excel in that menu is pressed and its file caught on the disk (downloads go to
a temporary folder): it is named after the case that was run, and the workbook
has the SETTINGS, DATA and STATES sheets and a row for every solver step under
the headings. Until 2026-10-04 the button
built the workbook and never handed it over, so it did nothing at all, and
nothing here pressed it. Its SETTINGS sheet is the run's, as the HDF5 file is:
a tolerance typed after the run is not the one the sheet records (until
2026-12-09 the sheet took the panel as it stood at the click). Reset is
checked to put every solver setting back to its default, the per-species box
and the advanced ones included, after a few are set otherwise.

The lower end of a log time axis is checked there too. Left to the data it
starts at the first stored point, a fraction of a second on this model, so
most of the width of every chart goes on the interval before anything has
happened; the *from* box sets it, and the checks are that the axis moves to
what is typed, that the points before it are dropped rather than hidden (so
that the height of the chart is decided by what is visible), that emptying the
box gives the data its say again, and that the box goes away on a linear axis.
That last one is read from the computed style, not from the attribute: an
author `display` beats the browser's own `[hidden] { display: none }`, which
is a trap this page has fallen into once already.

The model text's colouring is checked last, and from a fresh load. It is a
second copy of the text in a `<pre>` under the textarea, with the textarea's
own text made transparent over it, which is the only way to colour a text area
without giving up its undo, its selection and its caret. Everything that
decides where a character lands therefore has to be identical in the two
boxes, and that is what is measured: the computed font, size, line height,
letter spacing, padding, border and tab size, and then the two rectangles to
within half a pixel. A mismatch there is invisible in an empty file and
glaring in a full one. The rest is that the copy holds the same text, that
scrolling the box scrolls the copy with it, that typing repaints the copy at
once (it must be synchronous: the reader is watching the copy, not the text
they are typing), that a word is only coloured as a keyword where it means
something, and that the toggle reaches storage and comes back after a reload.
It runs last and leaves the page as it found it, because that state is
remembered between visits and would otherwise be read by the next run.

The panel on the left is checked too: that the buttons at its foot do not move
when it is scrolled, that a heading folds its section away (measured as the
height of the section, since Chrome hides the contents of a closed `<details>`
with `content-visibility`, which leaves them an `offsetParent` and a stale
geometry), that the edge can be dragged and clamps, that the charts are
re-measured to the new width, and that the width and the folded sections come
back after a reload.

Opening a model by dropping it on the page is checked with real drags, sent
through the browser's own drag machinery (`Input.dispatchDragEvent`) rather
than events made up in the page. What matters is how the page answers the
browser: a drag carrying a file has to be cancelled, or the browser will not
drop it, and a file dropped where the page does not take it is shown by the
browser in place of the page. That last part never happens over DevTools -- a
page with no drop handling at all stays put there too -- so the cancelling is
what is asserted, from a listener on the window. The checks are that the
overlay comes up for a file and not for text, that a file dropped on the
charts or on the editor itself replaces the model text and is compiled, that
text dragged into the editor still goes in where it is let go, that a file
that is neither a model nor results, two models at once and a file far larger
than any model are refused with a reason and leave the text alone, and that an overlay left
up by a drag the page never heard leave goes at the next mouse movement.
Open… is checked through the same reading. So is a file dropped during a run:
it is compiled once the run is over or stopped, and the HDF5 file of that run,
caught on its way to the disk, still holds the text the run solved rather than
the one that arrived meanwhile.

The (i) beside every setting, section heading and tab toolbar is checked just
before the colouring. It replaced the hover tooltips, so the first checks are
that no control in the panel still has one, that `KvotInfo.audit()` finds no
slot without a topic and no "Read more in Help" link without a heading to land
on, that there are at least as many buttons as slots in the markup and one on
every case setting (those rows are made after each compile, and so are their
topics), and that the (i)s of the panel are in one line down its right-hand
edge. Then that nothing that is a control is inside a `<summary>`, by Chrome's
own rule (a button, a link, a field, a label, anything with a tabindex):
Chrome reports each one in the console as `An interactive element was found
within a <summary> element`, and the five headings' (i)s were just that until
they moved out beside their summaries (2026-10-04). Each of them still has to
be centred on its heading's line and clear of its title. Then a panel is
opened, and closed the three ways: the same (i), its ×,
and Escape sent through the browser's own input. That Escape is safe here: it
is the page's own keydown handler that closes the panel, not a dialog's close
request, which is what hangs headless Chrome over a `<dialog>`. A topic that
marks the choice in force has to follow its control while it is open, a case
setting's topic has to be made from its line, and Read more has to land on
its heading on the Help tab.

The full window is checked after the (i)s, with the mouse rather than with
`click()` from script, so that a button something covers would fail. The
button at the right end of the tab bar has to take the site's header, menu
and footer away, give the page the whole height of the window (the charts
pane grows by the 74 px the two took), and put them back. In the full window
the kvot mark at the left of the bar has to lead to the home page, the theme
switch beside the button has to change the theme and keep it as the footer's
does, the tabs have to work as before with the two buttons outside the
tablist, and an (i)'s panel has to have the whole height of the window. On a
phone the tabs scroll between the mark and the buttons, and the last of them
can be scrolled to and pressed. The next visit has to be in the full window
before `facsimile-ui.js` has run, which is what keeps the header from showing
while the page loads: a script handed to the browser before the reload
records the page when the parser reaches `facsimile-ui.js`, through a
MutationObserver, whose callback the parser lets run before it runs a script.
The button is not yet marked pressed then, which shows the page's own script
had not run. The choice is kept in the browser's storage
(`kvot.facsimile.full`), and the test profile keeps that from run to run, so
the test removes it at the start and again after these checks: an interrupted
run would otherwise leave the next one without the site's header.

The settings are checked in both directions, because they are one thing seen
twice: a value typed into the panel has to appear on its line in the model
text, a value typed into the line has to appear in the panel, and choosing a
scenario has to write itself into the text and then be recognised there. Each
of those waits on the thing it asserts rather than on the status line, which
already says "Model compiled" from the compile before and so is no signal at
all.

The editor is exercised the same way, by typing a new output at the end of
the file one fragment at a time through the browser's own input pipeline: the
compiler objects to the half-written line, and the checks are that the caret
did not move, that nothing was selected, that the text typed next is still
there, and that the finished output can be solved for and plotted.

Every chart check reads back `<traces Plotly holds>:<traces Plotly has
drawn>`, and both halves have to agree. That is not pedantry: a graph div that
has been emptied by hand still reports its traces in `gd.data` and draws none
of them, which is the shape the one real UI bug so far took -- the custom
chart went blank from the second tick onwards, and an earlier version of this
test counted only `gd.data.length` and called it well.

Both bugs the test was written for fail it loudly if the fixes are backed out:
the chart one as `2:0` where `2:2` is wanted, the editor one as "what was typed
is still there: False".

## Where the work runs

    python3 facsimile/tests/test-worker.py

A solve can happen in one of two places, and the page has to take the better
available and be honest when it cannot:

| | runs | |
|---|---|---|
| a worker | everything | and the page stays alive while it runs |
| the page itself | everything | but nothing else can happen meanwhile |

The second is why this test exists. A run on the main thread is a frozen tab:
no repaint, so the progress bar never moves, and no event loop, so Stop cannot
be clicked. For the built-in NDF that lasts a second and nobody notices; for the Julia
ports it lasts minutes and is indistinguishable from a crash, which is how it
was reported.

There was a third rung between these two while SciPy's solvers were offered:
the worker had to be a module worker, because Pyodide refuses to load in
anything else, and a browser that would not start one fell straight to the
bottom. A classic worker was added for it. SciPy is gone and so is the module
worker, which leaves one kind of worker that more browsers will start.

The fallback is forced by taking `Worker` away before the page's own scripts
run. The test checks that a worker is used when there is one, that what cannot
run without one is refused with a reason rather than attempted, and — the
point — that the page is still answering afterwards.

It also checks that the worker and the menu agree about which solvers exist. A
Worker does not inherit the page's cache-busting, so an entry module whose
import list moved on while its own URL did not is served from cache and the
page offers solvers the worker has never heard of. The page now asks the worker
what it can run as soon as it starts.

Check Jacobian is pressed in both places too: the handler's check of the
analytic Jacobian against finite differences, at the four states it takes,
each with entries to compare and none differing, as the Jacobian tab shows it.
Nothing else reaches that request, in the worker or inline.

## What was removed, and why

`ode23s`, and SciPy's `BDF`, `Radau` and `LSODA` through Pyodide, were on the
page. The SciPy three were there as an independent second opinion — a port
checked only against reference results shares whatever its author
misunderstood with its own tests — and they were checked by a `test-scipy.py`
that is also gone. None of the four suited this class of problem:

* `ode23s` re-forms and re-factorises the Jacobian every step at a lower
  order, which costs hundreds of thousands of steps for a handful of years. It
  is also what "it froze and I could not stop it" first turned out to be: see
  the memory ceiling below.
* `LSODA` gave up with repeated convergence failures about two per cent in, at
  every tolerance from 1e-30 to 1e-9, and with its own differenced Jacobian
  exactly as with the analytic one -- so that was LSODA and not the handoff.
* `BDF` and `Radau` never finished a whole 500-year case. Both stopped where
  the step they wanted fell below the spacing between neighbouring times -- BDF
  at about twelve years, Radau at about four -- which is the corrosion switch,
  and which the built-in NDF crosses only by accepting a few steps at its smallest size
  that still fail the error test. Restarting a stalled solver from its last
  accepted state does not help: the rebuilt solver fails on its first step, so
  the obstacle is the state and not the history behind it.

The seven ported solvers do the second-opinion job instead, offline and
without the 22 MB of CPython, NumPy and SciPy that the first SciPy run
downloaded. What `test-ui.py` and `test-worker.py` still assert from all this
is that a solver giving up arrives as an answer and not as a hang: a message
saying how many steps it took and how far it got, the part it did integrate
left on the charts and in the table, and a footer that stops saying "Running…".

## What the model language gained

    node facsimile/tests/test-features.js

Five features were missing against FACSIMILE's own documentation, and
`test-features.js` checks each of them against what the manuals say it means.

* **A reaction may name its net rate.** `RANOX%K : A = B`, or `rate = RANOX`
  in this page's own form, reports that reaction's net rate as a quantity of
  its own — forward less backward, or the absolute rate where one was given.
  It is FACSIMILE's Technical Reference 1.6, and it is what the 170 `FXn`
  parameters of the original canister model are. The check is that the value
  is the flux the derivative is built from, that it can be used in an output,
  and that emitting it leaves the Jacobian alone.
* **`deriv(X)` in `<OUTPUTS>`** is a species' time derivative. The original
  carried five dummy variables to report its apparent G-value for fixed
  nitrogen; that is now one line, and the check is that it equals what the
  solver integrates and that its sign turns over where the chemistry does.
* **Events have a direction and may stop the run.** `down`, `both` and `stop`
  beside the assignments. A decay crossing a threshold downwards is timed
  against the analytic answer, and the default — upward only — is checked by
  showing that the same fall does not fire it.
* **`<TIMES>`** asks for values at times of the model's own choosing, which is
  what a WHEN/WHENEVER list did. The page reads them off each
  method's own curve between its steps (`ownRows` in `facsimile-solver.js`),
  Rosenbrock 2-3 off a cubic held between the two steps. The driver's plain
  cubic takes its slopes from the equations, and for a radical made and used
  up at great and nearly equal rates those slopes are noise: in case 16, at
  times between two steps that were right, it put trace species up to 1e10
  times out and the water vapour a factor of two. The checks run case 16
  through the worker's own handler, as the page does, hold every row between
  the two steps it lies between, and compare the water with a run at a tighter
  tolerance; every method that gets through the case is held to the first.
  The steps themselves, and so the comparison with the references, are the
  same bit for bit either way.
* **The functions FACSIMILE has and this did not**: `sin cos tan atan artan
  tanh amod sign stepf`. Their values are checked against the library and
  their derivatives against finite differences through the Jacobian. The one
  trap is at zero, where FACSIMILE's `stepf` is 1 and the `step` this page
  already had is 0; both are kept, and both are checked.

Two more were added after the first five, and they go together because both
are FACSIMILE features whose absence had been described as a limit of the
method rather than of the code.

* **Algebraic variables.** `<ALGEBRAIC>` makes the model a
  differential-algebraic system, `M y' = f` with a zero on the mass diagonal
  wherever a variable has a constraint instead of a derivative. Nothing about
  the formula changes: backward differentiation is what DASSL and IDA are
  built on, and the iteration matrix becomes `M - h*gamma*J`. What had to
  change is the plumbing, and the checks are the two problems everyone checks
  a new DAE code against. The circle of the FACSIMILE User Guide is solved
  from its own documented starting guess and followed to 6e-10 against the
  analytic answer, staying on its constraint to 3e-11. Robertson's problem is
  reproduced at t = 40 and t = 4e10 to the published figures.

  The one that took the longest to see is worth recording. Started from an
  inconsistent value the circle problem **stalls at t = 0** rather than
  failing: the first step moves the algebraic variable by 0.034 to satisfy the
  constraint, the error test measures that jump and rejects the step, and
  halving the step does not shrink the jump, because the constraint has to
  hold at the new point whatever the step is. The step size collapses to the
  denormal floor and 8000 steps later the clock reads 1e-319. Two other
  instances of the same mistake were found the same way: the initial-step
  heuristic read the constraint residual as a derivative, which through `J*y'`
  poisoned the differential rows as well, and the output grid interpolated
  between two states that each satisfy the constraint to give one that does
  not, reporting Robertson's three species summing to 1.0003. All three are
  fixed, the constraints are solved before the run rather than demanded of the
  author, and every grid point is put back on them.

* **Events at a list of values, and firing once.** `expression = v1 v2 v3`
  fires wherever the expression passes each value, and `once` makes an event
  fire one time only. Those two are the whole of FACSIMILE's WHEN against its
  WHENEVER. The checks run `sin(t)` past 0.5 over twenty seconds and count
  four firings without `once` and one with it.

  A limitation is checked as well as documented, because it is silent: a
  crossing is found from the sign at the two ends of a step, so a trigger
  moving faster than the solution can have an excursion missed entirely or a
  crossing located on an interpolant too coarse to place it. Against
  `sin(t) = 0.9` the second crossing comes out at 3.01 where it belongs at
  2.02, and capping the step fixes it.

Both are then exercised together on `facsimile/data/facsimile-langmuir.fac`,
a worked example that ships with the page: a gas consumed at a fixed rate
against a surface whose coverage is in equilibrium with it at every instant.
It uses an algebraic variable, a named rate, an output grid, an event value
list fired once each, and an event that stops the run, and every one of those
has an exact answer to check against — the gas is `exp(-kt)`, the coverage
follows from the isotherm, and the five events fire at `ln(2)/k` and its
relatives. It is also the check that the page draws a model that is not the
canister one at all: the three fixed charts report quantities that model does
not have, and they now say so rather than throwing inside the redraw.

The last group of checks is on the model the page ships: that the two
corrosion fluxes it reports are now multiples of the reactions' own named
rates rather than a second copy of the rate laws, and that they still equal
what those rate laws gave.

The final group is on three things the page and its files say. A section line
is read by `FacsimileModel.sectionOf`, which the page's editor and its
settings panel use as well, so the three agree on what a section is. A
`<TIMES>` range of 200,000 times is read whole: it was pushed as the
arguments of one call, past what the stack holds ("Maximum call stack size
exceeded"). And which LU factorised the iteration matrix is named the same way
by the page and the HDF5 file (`FacsimileHDF5.luKind`, `luName`): the file
called the LU that keeps its pivots plain "sparse LU", and a run of an
explicit method, which forms no matrix, "dense LU".

A group after it is about runs with many events, and each check in it failed
before 2026-09-25. A run may apply up to `FacsimileODE.MAX_EVENTS` (10000)
events, and one that needs more stops with an error that says so and hands
back what it did; the driver used to stop at the fiftieth and return the run
as though it were complete, so `sin(t)` rising through 0.5 ended at t = 308
of 400 with no word. A bookkeeping species fed until an event switches the
feed off must fire that event once, under every solver, and stay exactly
where it is after it: FBDF moved it by rounding and fired the event at every
upward pass, and RadauIIA5 ground to a halt at one short step. And a crossing
fires once however close to it the run restarts: two of the ported solvers
restarted from a state a hair short of it and fired `A - 0.97..., down`
twice.

## What keeps a run bounded

    node facsimile/tests/test-limits.js

`test-limits.js` covers the ceiling on the stored points. Every accepted step
used to be kept, which is fine at a few thousand of them and fatal at a few
hundred thousand -- which this model takes as soon as the step size is capped,
and which ode23s took unprompted before it was removed: the memory climbed at
about 3 MB a second until the tab died, and that is what "it froze and I could
not stop it" turned out to be. The store is now thinned as it grows, and the
test checks that the ceiling holds, that it is not thinned further than it has
to be, that the start and the end of the run survive it, and that a run out of
its step budget stops with the right reason and hands back what it had.

## The HDF5 file

`resources/js/kvot-hdf5-write.js` writes HDF5 by hand rather than pulling in
h5wasm, which is 4.7 MB of WebAssembly to fetch in order to *write* a few
hundred kilobytes. So the question that matters is whether libhdf5 agrees that
what it produces is an HDF5 file.

    python3 facsimile/tests/test-hdf5.py         # case 13g
    python3 facsimile/tests/test-hdf5.py 1 16a

It solves a case (`node run.js --h5 <path>` writes the same file the page hands
over), opens it with h5py, and checks the structure, the attributes and the
numbers -- including two things the file has to be internally consistent about:
`/Results/TIMH` is `/time` exactly, and `/Results/O2MOL` is `/Species/O2` times
the free volume in `/Constants`. The root's `iteration_matrix` is checked
against the LU the run reports on its own line of `run.js`.

`test-ui.py` covers the other end of it: it clicks *View in Data Browser*, waits
for the status line to say the file is open, then attaches to the tab that
opened and asks h5wasm -- the real library again, in the browser -- what it
holds. That the tree shows `/Species` and that `f.get('/Species/H2').value` has
values in it is the writer, the handoff and the browser all answering at once.

Three parts of the page are files of their own, which rtm.html uses too: the
sending of a file to the Data Browser (`rb-handoff-send.js`), the coloured copy
of the text, painted a line at a time (`kvot-line-painter.js`), and which rows
of the Solver section a method reads, with what the page says of it
(`facsimile-solver-panel.js`). A change to one of them is checked by this
test and by `../../rtm/tests/test-ui.py`.

## What is worked out of a run

    node facsimile/tests/test-results.js

`test-results.js`, 111 checks, is on `facsimile-results.js`: what the page works
out of a run once the solver is done with it. The solver vouches for none of
it, so each thing is held against an answer that is known some other way.

* **The outputs, with the constants as they stood.** An event may change a
  constant on the way, and an output that reads it has to have, at each time,
  the value it had then. Case 11b lets water in until an event shuts it off:
  its inflow is the case's up to that point and nought after it. (Until
  2026-12-23 the whole of a run was worked out with the values it ended with,
  and that inflow was nought throughout.)
* **Which points are kept.** A run of thousands of points is thinned before
  its reactions are added up. Both ends stay, and every event with the point
  after it; the early decades and the crowd of steps at the end have half
  each; and there are never more than asked for.
* **What a turn of a reaction does** to a species: two of it used is two, and
  one that takes part and comes out again is none.
* **The account**: how much each reaction has turned over by each time kept.
  It is held against closed forms -- a chain, a second-order reaction, a
  reversible one, a rate that two events change -- and, for a dozen reactions
  of case 16a, against species put into the model to count their turns as the
  solver integrates them: the same at every time kept, to 6e-9 of the whole.
* **A rate put right by the balance.** Where a reaction's rate is the little
  that is left of two large ones, adding it up over the steps is not good
  enough, and its amount is taken from the balance of a species it touches.
  The checks hand the account a rate the run did not go by, and ask which
  reaction is put right and from which species, that it then has what the
  reaction did, that every other is left alone, and that what closes neither
  way is left as its rates have it and is reported as off.
* **A species that one reaction alone touches** has changed by what that one
  turned over, and the change is what is told, to its last digit: of a species
  that was made and is gone again, nothing is left as made. Not where another
  reaction touches it too, nor where the change is lost in the last digits of
  what there is of the species, nor where it is far off and going by it would
  open another balance.
* **What made a species and what used it**, between any two times: the largest
  first, in the species' own count, the parts adding up to the whole.
* **The canister model**: every species' balance closes over 500 years in
  cases 1, 13g and 16a, to 2e-4 at the worst, and what made each less what
  used it is what it has changed by.

## The rules of comparing runs

    node facsimile/tests/test-runs.js

`test-runs.js`, 105 checks, is on `facsimile-runs.js`: the rules behind the
Compare tab, and the names that runs and their files go by.

* **What a run is called.** Each of the 39 scenarios is known by its settings,
  a number written some other way being the same number. A scenario with a
  setting of one's own is named for both, with up to four of them listed and
  more counted; and it goes by the scenario it was made from, though another
  is as near by now. A model that was edited is said to be, and one without
  the scenarios' settings goes by its file.
* **What is read off a series**: the start, the end, the highest and the
  lowest, and when each was first there; the value at any time, by a curve
  through the points that never passes a turning point; and when it is down to
  a share of its highest. Points that are no numbers are passed over.
* **From which tolerance on a figure stays where it is.** The others are held
  against the tightest run, and a figure is settled from the first tolerance
  after which none strays. One that agrees by chance before one that does not
  is not settled there; one that is as good as none in every run is said to be
  gone; and where not even the last two agree nothing is known.
* **The values of a sweep as they are typed**: a list, a range in even steps
  or evenly in the logarithm, the names of tables; and what is said of each
  that will not do.
* **Results from elsewhere.** Numbers with a decimal comma, and FACSIMILE's
  own, whose exponents lose their letter past 99 (`1.234-105`); a heading put
  to the column it stands over; columns separated by commas, tabs, semicolons
  or blanks; a time in seconds, hours or years; a second run after the first
  in one file; several print streams that are one run, by their times; a
  workbook whose sheets are one run. A model text is told from a table, though
  it speaks of time and has tables of its own.

The files are made in the test. What FACSIMILE writes is copied in its form
and not in its content, and nobody's results are in the repository.

## The aids round a run, in the page

    python3 facsimile/tests/test-ui-aids.py                 # all of it
    python3 facsimile/tests/test-ui-aids.py compare find    # the parts named

`test-ui-aids.py`, 580 checks, has the same server and browser as `test-ui.py`
(`FAC_HTTP_PORT` and `FAC_CDP_PORT` where the usual ports are taken), and real
keys and a real mouse. The two tests above prove the rules, which have no page
in them. This one proves that what is pressed reaches the rule, that what the
rule answers is what the page then shows, and that the numbers shown are the
run's: they are worked out again in Python from the run's own points, taken
out of the solver's arrays, and those on Compare are held against the page's
own run of the same case.

It has sixteen parts, each in a browser profile of its own with nothing kept
from elsewhere, so that several can be at work at once (`FAC_SIDE` of them,
four where nothing is said):

- **tabs**, 39: the row is a list of tabs to a screen reader, one of them a
  stop of the Tab key; the arrows, Home and End go round it; in a window too
  narrow for it a button at either end moves it, the row faded under the
  button, and a tab opened is brought clear of the fade. The Export menu:
  where it opens, its keys, and what shuts it. The panel's edge, by the mouse,
  a finger and the keys, and in a window made smaller.
- **charts**, 67: what Charts says before a run; *In figures* against the
  run's points; the line that says what the results are of, once a setting,
  the solver or the model has changed; the table's rows, columns and files, and
  every figure in it; the axes, and what is ticked, kept for a later visit; an
  event's line on each chart, and the name a picture of one is saved by; Run
  pressed as soon as something is typed, and three times in a row; each chart
  as wide as its box from the moment its tab is shown, though it was drawn, or
  the panel widened, while another was open.
- **reactions**, 61: what was made less what was used is the change in the
  species, over the whole run and between two times, for every species there
  is; the chart in the list's colours, its lines from the one time to the
  other and ending at the list's amounts; the way to a reaction's line in the
  text, and when it is not offered; the files; a species that goes round and
  round; an amount taken from a balance; and an example whose answer is known
  exactly.
- **compare**, 62: scenarios side by side; the figures at the end, at their
  highest and lowest, at a time typed, and when they are down to a share; one
  run held against the others; the charts; the list put in order, ticked,
  renamed and shortened; a model without the scenarios' settings.
- **series**, 44: a setting at several values and what is drawn against it;
  several tolerances and what is said of them; 24 scenarios at once, with some
  taken off on the way, Stop and Clear; a run that gives up; the workbook; a
  browser whose worker does not start; another visit.
- **files**, 21: the page's own CSV and Excel files read back to the figures
  they were saved with; print streams; decimal commas; a second run in a file;
  files that are refused, and why; results dropped on the page.
- **inline**, 9: a browser without workers, where all of it is done on the
  page.
- **title**, 20: the title of the browser's tab while a run is on and when it
  ends, looked at or not, and the status line's words for how far a run is.
- **find**, 59: each match where Python finds it, and the marks; F3; match
  case and whole words; Replace, one and all, taken back by one undo and made
  again by redo, with the browser's own steps before and after them.
- **settings**, 17: the case settings typed one after another while the text is
  compiled behind them; other settings put in the text meanwhile, and where the
  keyboard is then; values that do not compile; comments after a `;`, as
  FACSIMILE has them.
- **edit**, 38: the numbers beside the lines; the list of sections, from which
  the one the cursor is in can be chosen too; Ctrl+/, and every other key, each
  where it is the page's and where it is the browser's.
- **aside**, 29: the texts put aside when another is opened or the page is
  reset, brought back with what went with them, and forgotten, with what the
  tabs were set to for them, or not after all; a browser that keeps less.
- **settled**, 21: the tolerance a scenario comes with. Choosing one, Reset and
  a first visit set it, and the four whose humidity comes to rest at its limit
  leave the water that a tighter run leaves; Compare runs a scenario at its own
  where that is tighter than the panel's, and says so; a visit that comes back
  has the tolerance its scenario comes with now, and one typed is left alone.
- **press**, 32: what is pressed while the page would draw it anew. A run comes
  in, a name or a field is left by the press itself, or the text is compiled,
  each between the button going down and coming up; by the mouse, the space bar
  and a finger; and where the button is let go somewhere else.
- **help**, 44: the list of its sections, the search and its marks, the links
  the (i)s have to it, an address with a section's name, a narrow window.
- **narrow**, 17: every tab at ten widths from 1,500 px to 320; the menus in a
  small window; the panel folded; type that a phone does not zoom in on; the
  names under a chart.

Each ends with two checks more: that the page raised no error and wrote nothing
on the console, and that no box of the browser's own was opened.

Nothing of the test's reaches the real clipboard or a real file. Every document
of it begins with stand-ins (`STANDINS`): the clipboard keeps what it is handed
(`window.__clip`) and can be told to refuse, a file saved is kept
(`window.__saved`), and the browser is told to deny any download that slips
past. The same script keeps every key with whether the page took it
(`window.__keys`), what the workers were asked and how many of them are left
(`window.__sent`, `window.__workers`), every line the status line and the
banner were given (`window.__said`, `window.__told`), and how each change
reached the model text (`window.__inputs`). What a worker is asked can be held
back and let through later, all of it or what is of one kind, a run or a
compile, and one at a time (`window.__hold`, `window.__let`): a key pressed
while the page waits, or a run that comes in under a button held down, is that
on any machine.

### It waits, it does not pause

It goes about it as rtm.html's does
([rtm/tests/README.md](../../rtm/tests/README.md)): the page is asked until the
thing is so, at once where it is and for `LIMIT` seconds at the most (90, or
`FAC_WAIT`), and a wait that was in vain is a line in the part's list. A
compile is waited for by the text it was of (`state.compiledText`), a run by
the lines the status line was given since Run was pressed, a press by its
target standing still and being what a press there reaches. That nothing
happened is asked once a compile has been answered: the worker answers in turn,
so a run that had been started would have been sent before it.

It takes about a minute with four parts at once. `FAC_SLOW=6` slows the page's
thread six times and `FAC_LAG=40` adds 40 ms to every request; all of it passes
then too, in under three minutes.

### What writing it showed

- **A key sent without its character opens *About Google Chrome*.** On a Mac a
  key that a page leaves alone goes to the browser's menus, and one sent by
  `Input.dispatchKeyEvent` with no `text` matches the first entry that has no
  key of its own. The window it opens lies over whatever the browser is
  looking at, and everything after it stands still. Each key that types
  nothing is sent with the character a Mac gives it (`MUTE`).
- **A field too narrow for its text scrolls it back as the keyboard leaves
  it**, and that is a `scroll` event like any other. A menu that shut at every
  scroll shut 60 ms after it was opened, where the field had been typed in last
  and the press on the menu's button is what took the keyboard away. It shuts
  only where its button has moved.
- **A worker stopped while it still loads its scripts reports an error
  afterwards**: 35 of 160 did that were stopped within 40 ms of their start, an
  `error` event at the worker and, unless it is dealt with there, one at the
  window too, where the page's banner says that something has stopped working.
  Stop on Compare did that at times. The test makes sure of it: a stand-in
  sends the event for every worker that is let go.
- **Two workers that fail are two errors.** Each put its runs back and began to
  make them on the page, and one run was left *running* for good.
- **One undo serves all of a page's fields** in Chrome: an undo in the model
  text, where the text has nothing to take back, takes back what was typed last
  in Find or in Replace. The test types those again after it.
- **A name is not a look.** As it first stood the test read many things off a
  class or an attribute -- a tab's fade, a mark, which row is sorted -- and
  taking away the rule that draws them changed nothing for it. Those are read
  off the screen now, by what is drawn and where. Asked in the same way whether
  anything sticks out of a tab, and not only of the window, it found that
  Reactions' chart was squeezed to a hundred pixels in a window of 861 px, and
  that the Jacobian's map ran out of a phone's.
- **Pictures of the tabs, looked at, had two faults that no check had seen.**
  On the Table tab 948060 ppm of water read 94806: the noughts at the end of a
  whole number were taken off as if they followed a decimal point, and had been
  since the page was first made. (The files and the clipboard have the numbers
  themselves.) And the list of sections named the last one over the text's
  first lines, the browser leaving the cursor at the end of a text it is given;
  that section could then not be chosen, being chosen already.
- **A wait in vain, noted in a part that passed, was the page's worst fault.**
  Every compile made the rows of the case settings anew, some 200 ms after a
  setting was changed, and by then the next one is being typed: it went back to
  its old value with the rest of the letters after it, 30.5 typed over 27.8
  becoming 27.830.5, and 30 becoming 27.830, which is a number like any other.
  No check had seen it, since each waited for the compile before it went on, as
  a hand does not.
- **A button that is written anew while it is held down gets no click.** A
  press on it takes the keyboard out of the field that was typed in, and what
  the page does with the field may draw that very button again: *go to line N*
  did nothing when it was pressed straight from the model text, nor did the
  link to the Help in an open (i) straight from the solver's fields. The new
  Stop, the crosses and the ticks on Compare lost presses while runs came in.
  A list or a line is now left as it is while something in it is held
  (`underPress` in `facsimile-ui.js`), and drawn as soon as it is let go. No
  test had pressed anything in the middle of such a change; one that failed now
  and then in Safari's engine is what showed it.
- **A press that missed its tick was the tab getting shorter.** Plotly keeps the
  width a chart had, and one drawn on a tab that is out of sight has 700 px.
  Charts was shown with each chart lying over the next, and with a scroll bar
  along the bottom, until the charts were measured a fifth of a second later;
  as the bar went, the list of series moved down by its height. Each chart is
  now measured as it is drawn (`autosize` in `baseLayout`). It took a Mac with
  much else to do, and the one check in some thousands that pressed just then.

### Faults put in on purpose

The page's new code, its style sheet and the rules under it were broken in some
780 ways, one at a time and in a copy: a condition turned round, a line left
out, a limit moved, a rule of the style sheet taken away. As the tests first
stood, those of the rules saw 140 of the first 141 and the one in the browser
305 of 494. What was missed was a list of what nobody had looked at, and the
checks were written on until all are caught but nine, which change nothing that
can be seen. Thirty runs with a change that is none, a word in a comment, pass,
so that it is the fault that is caught and not a slow machine.

A slow machine can catch one as well. With the two flags for Chrome (above, at
`test-ui.py`) the pages had their full speed, and four faults that had been
caught got away: the run that was to be stopped had ended before the press on
Stop, both runs were in before a name had been typed, a chart of the wrong
height was put right by a timer of the tab's that had not run out yet, and a
menu had been used before the scroll that would have shut it. Those checks hold
the page at the moment they are about, or bring that moment about themselves.

## In Safari's engine

    python3 -u facsimile/tests/test-webkit.py               # all of it
    python3 -u facsimile/tests/test-webkit.py find edit     # the parts named

`test-webkit.py` runs the parts of `test-ui-aids.py`, and so its checks, on a
Mac in the engine that Safari has: in WKWebViews that are on no screen. They
are in a program of its own, `webkit-page.swift`, which it builds with `swiftc`
(Xcode's command line tools) and tells what to do over a pipe. A press, a key
and the wheel are events of the page's own window, so that the engine does with
them what it always does, and nobody else's mouse or keyboard is touched. It
needs the server as the others do (`FAC_HTTP_PORT`), and no Chrome; `FAC_SIDE`
and `FAC_WAIT` are as there, and `FAC_SHOTS=<folder>` keeps a picture of the
page as each part leaves it. It takes a little over a minute.

577 of the 580 checks are made. A Mac has no finger, and the mouse's right
button would open the engine's own menu on the screen, so the three that need
them are left out; and what a phone's styles are is asked for, there being no
phone. One part more, **clipboard**, 5, is only here: the page's own copying,
with no stand-in before it, since this engine lets a page copy only in the
press that asks for it. The program has a clipboard of its own for that, and
the one of whoever runs the test is left alone. It is the engine that is tried,
and neither Safari's own windows nor an iPhone.

The page had passed all of it in Chrome. What was put right for this engine:

- **A live range that marks something is gone through again whenever anything
  is taken off the page.** *Replace all* in 6,000 places, each marked by one,
  took more than five minutes, and with `StaticRange` a fifth of a second.
- **A press on a button takes the keyboard out of a field and gives it to
  nothing.** The cross that shuts Find left it nowhere; it gives it back to the
  model text.
- **Any new text in a button that is held down loses the click**, be it the same
  word again. In Chrome only another button in its place does.
- **A scroll goes to whole pixels, and drops what is over.** A tab brought
  clear of the row's fade was half a pixel under it.
- **Quotes and dashes are made pretty as they are typed**, unless a field says
  that its spelling is not to be looked at. All that hold the model's own
  language say so.

## Solver notes that came out of these tests

* The Newton system is solved in variables scaled by `max(|y|, atol/rtol)`.
  Without it the pivoting of the LU (sparse or dense) is decided by the
  largest coefficients and the corrections for the trace species — which span
  forty orders of magnitude — are wrong; Newton then diverged on N, NH and NH2.
* At least two Newton iterations are taken per step. The published method
  accepts after one on the strength of an earlier convergence rate; on the RH switch a
  step-old Jacobian damps the first correction by 1e6 while the residual is far
  from zero, and the run accepted states that over-consumed water.
* The non-negativity projection is on by default. A trace species that a step
  has left slightly negative is read as zero in the rate laws, and the exact
  derivative of that clamp is zero on the negative side; a Jacobian formed there
  let Newton jump into the positive region, where the consumption term is
  enormous, and diverge. Keeping the derivative at one instead made Newton
  converge to wrong states. Projecting after each step keeps the Jacobian on
  the physical side, and every case then runs.
* A step at the smallest allowed size that still fails the error test is
  accepted and counted (`nbelowtol`) up to five times in a row. After an
  event the restart is from an interpolated state in which an ion with a
  lifetime of femtoseconds is off its steady state by more than the
  tolerance; the implicit step mends that, no step size does.

  This is a **departure from the published method**, which is worth stating
  plainly because the rest of this solver is a faithful implementation of it.
  Reaching the same point, a variable-order multistep code raises a
  tolerance-not-met error and returns the partial solution; it never accepts a
  step that failed. Measured over the 39 presets, the escape is used three
  times in total, and with it disabled three presets stop early. There were
  two acceptance sites
  and only one of them was bounded — the other could have accepted any number
  of failing steps and still reported success. It has never fired on these
  presets, which is why it needed the bound rather than the benefit of the
  doubt.
