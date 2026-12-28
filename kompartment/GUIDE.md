# Kompartment — guide

Compartment modelling in a browser tab. Draw the boxes, say what flows between
them, press Run: a system of ordinary differential equations is assembled from
what you drew, integrated by a stiff solver, and plotted. No build step, no
dependencies, no server-side code — `index.html` and the files beside it are
the whole of it.

It is built for the kind of model a radiological safety assessment is made of:
inventories in becquerels moving between compartments over a hundred thousand
years, indexed by radionuclide and by landscape object, with decay chains,
solubility limits, discrete events and a far-field pathway. It reads the
project files those assessments are usually written in (`.eco` and `.eas`), so
an existing model can be opened, run and compared rather than retyped.

One deliberate, opt-in exception to "no server-side code": three of the
solvers are SciPy's, run through Pyodide, and fetching that runtime is the only
time this application talks to anything but its own origin. Nothing downloads
it unless you choose one of them, and every other part of the program works
offline. See [Solvers](#solvers).

**This guide is the whole of the user documentation.** It is long because the
application is, and it is meant to be read in pieces: the contents list on the
left of the Help tab is a map of it. If you are starting from nothing, read
[Running it](#running-it) and [Your first model](#your-first-model), then come
back for the rest. [INTERNALS.md](INTERNALS.md) is the other half — how the
machinery works.

## Reading it in the Help tab

The Help tab shows this guide and *How it works*, one at a time, picked by the
two buttons at its top left. The contents of the one on show are down the left,
with the section being read marked. Where they have no column of their own, in a
narrow window and at *Full*, **Contents** opens them over the text.

**A section named in the text is a link to it**, in either document. **←**, beside
the two buttons, goes back to where you were reading and **→** forward again: after
a link, a line of the contents, a place that was searched for, or an (i) that was
read on from. Each link has an address, which the browser's right-click copies.
Whoever is sent it comes to that section, and ⌘-click (Ctrl-click) opens it beside
this page.

**Width**, at the top right, sets how far the text runs before it wraps:
*Narrow* for prose, *Wide* for the reference tables, and *Full* to give the
contents column back to the page as well. What you are reading stays in view.

**Search the Help** looks for what is typed in it in the text of both
documents, and lists every place it stands where the contents were: under each
document's name, with how many places it has, first the sections named after
the words and then the rest in the order they are read, each with the section
it is in and the words in their sentence.

- Part of a word finds it: `sorp` finds sorption. Capitals and accents make no
  difference.
- Several words are each looked for, and a place has to have them all: a
  paragraph, an item of a list, a row of a table, a block of code or a heading.
- Words between double quotes are looked for as they stand, one after the
  other.
- A click on a place goes to it, in the other document too, with the words
  marked where they stand. **Enter** goes to the next place and **Shift+Enter**
  to the one before.
- **Esc** empties the box and gives the contents back, and **/** puts the
  keyboard in the box from anywhere on the tab.

The first hundred places of each document are listed and the rest counted:
another word narrows them. The (i) beside the box says all this where it is
needed.

At the foot are the day this copy was made, *About Kompartment* ([Which copy
this is](#which-copy-this-is)) and *Verify the installation*
([Verifying the installation](#verifying-the-installation)).

## Running it

**On kvotab.se**, [kompartment.html](https://kvotab.se/kompartment.html) runs Kompartment
under the site's header and above its footer. The button with four corners at
the end of the bar gives it the whole window instead — in place, so the model
and its run stay as they are — and then the kvot mark at the start of the bar
opens the site's home page (in a new tab), and ☀️ or 🌙 beside the button changes
between the light and the dark theme. The same button brings the header and
footer back, and the page keeps the choice for the next visit.

**Do not open `index.html` by double-clicking it.** The app is built from ES
modules, and browsers refuse to load those from a `file://` page — you get the
toolbar and tabs but nothing behind them. Serve it instead:

```sh
cd kompartment
python3 serve.py          # http://localhost:8080/
```

(If you do open the file directly, the page says so and gives you this command.)

Use `serve.py` rather than `python3 -m http.server`. The stdlib server sends no
`Cache-Control` header, so browsers reuse JavaScript modules they already
hold — and a Worker keeps its own module cache on top of the page's. Edited code
then keeps running, and the app reports things the source no longer says.
`serve.py` sends `no-store`, so a plain refresh always picks up your edits.

The foot of the **Help** tab shows a **build** stamp. If it looks older than
your last edit, you are looking at a cached copy: hard-reload once
(**Cmd+Shift+R**), and switch to `serve.py` so it cannot happen again. (A test keeps the stamp honest — it fails
if a source file is newer than the stamp, so it cannot quietly start crying
wolf.)

Modules are cached **individually**, which is what makes this confusing rather
than merely annoying: an edited file can meet an old one, and the two disagree
about what the program is. The commonest symptom is a solver the list offers but
the engine will not run, and it is that one the message names, rather than an
unknown solver.

### Solving on an engine on this machine

`serve.py` can also hand a run to the Python engine (`python/`), the Julia one
(`julia/`) or the C++ one (`cpp/`) on the same machine, instead of solving it
in the browser. Where one can be started, a choice appears beside **Run** — *in
the browser*, *on Python*, *on Julia*, *on C++* — and every Run, every
probabilistic run, and every analysis that solves the model — a tornado, a
sensitivity design, a replayed realisation, a calibration, dy/dp; all but a
parameter sweep — after that is solved where it says:

```sh
python3 serve.py 8080 --engine julia     # the page starts on Julia
python3 serve.py 8080 --no-julia         # the browser, Python and C++ only
```

`--engine` says which the page starts on; without it, the page starts on the one
last chosen in this browser. `--python PATH` and `--julia PATH` say which
interpreter to use, `--cpp PATH` which built program. The Julia engine's package
compiles the first time it starts after a change — about a minute, said on the
bar as *Starting Julia…*. The Python engine, where it has numba, compiles its
solvers in its first run after a change, which takes it a minute or two, and a
new model's equations in the model's first run, a few seconds.

The C++ engine is the quickest to answer: it is a program already compiled, and
it works a model's equations out without compiling them, so a run starts at
once however large the model. It solves a run; a probabilistic run, a tornado
and a sensitivity design's runs, its threads sharing the realisations; a
replayed realisation; dy/dp; and a calibration.

**Not every engine has every solver.** Python has them all. C++ and Julia have
`ndf` and `dp45`, and solve a model that asks for `ros23` with `ndf`, which is
several times quicker and closer to the answer. A model on any other solver the
page solves in the browser while one of those two is chosen, and the bar says so
as it does.

**What the engines need is checked at every start.** The Python engine needs
Python 3.9 or newer with NumPy and SciPy, and runs several times quicker with
numba; the Julia engine needs Julia 1.10 or newer and the packages its project
lists; the C++ engine needs to have been built, which takes CMake and a C++
compiler. The server's window says which engines it found, and for the others
what is missing and how to get it, and so does the choice beside **Run**.
Started in a terminal, the server offers to set up what is missing:

- **Python**: a Python of the engine's own, made in `~/.kompartment/python`
  with NumPy, SciPy and numba installed into it, about 300 MB. Nothing is
  installed into your own Python, so one the system manages (Homebrew's, a
  Linux distribution's) is never asked to take a package. The server runs the
  engine on it from then on, unless `--python` says otherwise.
- **numba**, where the engine runs without it: installed into the engine's own
  Python where it has one, or, where your Python has NumPy and SciPy but not
  numba, by making the engine one of its own as above. numba needs Python 3.10
  or newer, so it is not offered on an older one, nor for a Python named with
  `--python`.
- **Julia**: its official installer, juliaup, which asks its own questions.
- **Julia's packages**: installed and compiled once, a few minutes.
- **The C++ engine**: built into `~/.kompartment/cpp`, about a minute, where
  the machine has CMake and a C++ compiler; and built again, without a
  question, when its source is newer than the program — from the beginning
  where the compiler has been updated since.

A question answered no is not asked again. `python3 serve.py --setup` sets up
whatever is missing without asking — the Julia installer still asks its own.

The engine keeps the run it made and sends the page everything about it but its
states. The page checks the run against the model, and asks the engine for each
series as the chart, the table or an export shows it — so the run of a large
assessment, whose states come to well over a hundred megabytes, is on screen as
soon as it is solved. The chart, the table, the mass-balance audit and every
export work on it as on a run made in the browser. *Where it goes*, what
the diagram and the grid show of the run, the arrows between a scene's shapes, a
**Profile** part's chain, **Check the run…** and an edit worked out over the
states are worked out by the engine, over the states it keeps, and only their
answers come over. **Save → Model with results**, which needs every state, is
put together by `serve.py` from the model and the run as the engine keeps it,
and written to the file as it arrives: the same file the page writes of a run
made in the browser, with none of the run held in the tab to write it. A
probabilistic run saved with it comes from the engine the same way, where the
engine keeps that too: its realisations never pass through the tab. A file
saved so, opened while an engine is chosen, goes to that engine: the browser
reads only the model in it, and the engine opens the run and the probabilistic
run beside it and keeps them as it keeps runs it made (see *Saving a run, and
opening it again*).
**Keep this run** keeps the run on the engine as well, beside
the page's next runs, and the page asks it for the kept run's series as it asks
for the run on show's. The engine keeps one run for each page, the runs it kept,
and one for each scenario run beside the chosen one, the next run of each taking
its place; it lets go of a scenario that is no longer ticked, of a run kept that
the page lets go of, of everything it held for a page that is closed, of a run
nobody has asked about for two hours — a run kept, two hours after the page was
last heard from — and of one it held before it was restarted: the page then says
so where a series is missing, and **Run** makes the run again. The Julia engine
solves the scenarios run beside the chosen one side by side, one to a thread, as
the browser solves them on its cores; the Python engine solves them one after
another, each in its parts where a run of the model would be.

A probabilistic run stays on the engine too. The engine keeps every realisation
and sends the page their bands; each question asked of the sample afterwards —
other percentiles, categories, a distribution, a histogram or a scatter, *What
drove it*, a realisation in the table, the realisations' exports — asks the
engine for the part of the sample it reads (one output time across every
realisation, every realisation of one series, or one realisation of several) and
is worked out in the page as for a sample made there, to the same numbers. So a
sample takes no more of the browser's memory than its bands and the values its
inputs were drawn at: 2,000 realisations of the biosphere example are about 250
MB in the browser and 5 MB with an engine holding them, and a sample may come to
what the machine's memory allows rather than a tab's (see *How much a sample
holds* under the probabilistic run). **Save → Model with results** writes the
realisations from the engine where the run saved with them is on an engine too;
with a run made in the browser, every realisation comes over to be written.
The engine keeps one sample for each page, beside
its run, the next probabilistic run taking its place, and lets it go as it lets
a run go — and when the sample is discarded. An app's spread with a picture
whose shape stands for a sub-system keeps what the sub-system holds added up in
each realisation, on the engine as in the browser, to the same numbers; a sample
an engine sends back without those sums is drawn in the browser instead, and the
bar says so. The bar moves while an engine solves a sample, as it does in the
browser: the realisations in, and how far along the ones being solved are.
An engine solves as many realisations at once as **Cores** says — every core,
on the C++ and Julia engines, where it says *auto*; one on the Python engine —
and no more than the machine's memory has room for: each holds a realisation's
states at every output time while it solves it, which on an assessment is
gigabytes, and an engine out of memory loses the whole sample. On a laptop of
sixteen gigabytes an assessment's sample is solved two at a time; the footer
says how many at a time, and why. The C++ engine instead solves them in their
parts, as a run of the model is (*Solving a model in parts*), on the cores
**Cores** says however few at a time the memory has room for: two realisations
at a time, each split over half of the cores, or one over all of them where the
memory has room for no more, wherever a run of the model would be split and is
expected to be at least half as many times faster as there are cores — an
assessment's, as a rule. The parts of one realisation leave cores idle while
the slowest of them finishes, and those of the other fill them; each over every
core, the two would be twice as many as the cores, and slower. It then holds two
realisations and their parts rather than many realisations, and the notice at
the end says *two at a time, each split over 5 cores* on ten. Each of the two
keeps the parts it builds for the realisations it solves after, rather than
build them again, while the engine holds less than six tenths of the machine's
memory: on an assessment the sample then takes about an eighth less time, and
the engine holds a dozen gigabytes more — the same numbers either way. With
room for two, on ten cores, an assessment's sample takes about a fifth of the
time it takes solved whole, two at a time. The numbers agree with the
realisations solved whole to within the tolerance, not to the last digit, as a
split run's do.
The footer says which engine solved a run, and the run log starts with the
engine's own account of it. **Stop**
reaches the engine too: a run — a replayed realisation among them — stops at its
next progress report, and a probabilistic run's realisations each at theirs,
however long each takes; an engine that has not stopped a couple of seconds
later is ended, and started again for the next run. A run on an engine goes on for as long as the page is open,
however long the page is busy with something else meanwhile; closing the page
stops what it asked of the engines.

**An engine that does not answer** — its server closed, or the program ended —
is said where the answer would have stood: in the place of the picture or the
table, with **Try again** under it, or at the foot of the window that asked.
Start `serve.py` again and the page goes on with it as it stands, without being
loaded anew. The run and the realisations the engine held are gone with it: what
has been drawn stays, and what needs more of them says so.

A tornado's or a sensitivity design's runs are made on the engine, and their
tables worked out in the page from what comes back, the inputs of every run
checked against the design first. A calibration searches on the engine, its
best so far shown as it goes, and dy/dp is integrated there; every engine does
all of these.

What stays in the browser: a parameter sweep; the statistics of a sample already
drawn, such as *What drove it*, worked out from what the engine sends of it; and
an edit that changes no state, whose algebra is worked out over the run's
states, brought over from the engine first. Pressing **Run** after choosing another engine
solves again on that one. The results agree with the browser's to the solver's
tolerance, not to the last digit: each engine has arithmetic of its own.

Only this page may ask. The server writes a token into the page it serves, and
a request to an engine has to carry it, come from this machine and name the
server as it was started — any other web page open in the same browser could
otherwise send an engine a model to run.

### Notices

**Notices** — what just happened, why an edit was refused, that the block you
clicked is not drawn on this diagram — appear over the bottom of the window,
above the footer, and go after a few seconds: longer for a warning, longer still
for one with a button, and at once if you click it. They lie over the page and
move nothing on it, since a notice comes because of something you clicked. One
raised inside a window appears in the window.

**Two that come at once are one above the other.** ⌘S with a name in its box that
cannot be used brings both why the name was not taken and that the file is saved.
Press a key or anything on the page, and what was there makes way for the next.

### When a model has a mistake in it

**A problem with the model is never a notice.** Notices are for news; a model
that will not run is a state, and it takes the strip under the tab bar and
stays there until it is fixed. The strip lists what is wrong, one line each,
and every line names the block it is in as a button that goes there —
`C1 · initial · Unexpected 'q' (at character 2)` — so a broken equation is
reachable from whichever tab you were on when it broke. It does move the panels
below it, on purpose: it is the reason there are no results.

That covers four kinds. **Equations are re-scanned on every edit**, so typing
`0q` into a compartment reports itself immediately, and so does an equation
three blocks away that a rename has just broken — you do not have to be looking
at the field. Both halves of a block's value are checked, the default and every
per-index entry, since a model whose default is fine and whose Cs-137 entry is
`0q` is exactly as unrunnable.

**A name that is nobody's comes with the names it was probably meant to be.**
`'Leach_rat' is not a block in this model` is followed by **Change to
Leach_rate**, and by the next nearest beside it when there is one: the names
within a letter or two of the one written, counted without regard to case —
letters put in, left out, changed, or two neighbours swapped — the nearest
first, and among equals those in the equation's own sub-system first. Each is
written the way the equation must write it to reach that block from where it
stands, so a block in another sub-system is offered by its full path. Only
what the equation could read is offered: not a block that is switched off, not
the block itself (except in a compartment's dy/dt term), and in a function's
body its parameters first; a name that is *called* — `Q_gww(time)` — is offered
the functions, lookup tables and transport operations there are. A click
writes the name in, every place that one equation writes the one refused, as
an edit like any other: the strip is scanned again, and one undo takes it
back. The settings window offers the same under the box the equation is in.
Nothing is changed until it is clicked, and a name one letter long is offered
only in its other case, since one letter from `k` is every other one-letter
name in the model.

**The simulation settings are checked too**, and each problem is keyed to its
setting: the field that is wrong is the field that goes red, with the reason in
its tooltip, and its name in the strip is a button that goes to it, opening the
*Simulation* section and *Advanced settings* where they are folded. What is
checked: that the time unit, the spacing and the solver are ones there are; the
time span (the end after the start); a non-negative start when the spacing is
logarithmic; at least two output points when the spacing is logarithmic or
linear (the other three carry their own times and do not show the field), and no
more than a run can keep; each of the solver's own settings, against the numbers
or the words it can be; and **both tolerances strictly greater than zero**. That
last one matters more than it looks: `rtol: 0` is a finite number, but a solver
asked to meet it works out a step-size factor of zero, halves its step for ever
and fails thousands of steps later with a stall naming neither the setting nor
the value. The engine refuses it as well, so a hand-written file cannot slip
one past.
A number out of range is *kept* in the field rather than reverted, marked, with
the reason above: reverting a mistake silently is how it becomes a mystery.

**A word that is none of the choices stands in its list as the file has it.** A
file made elsewhere may ask for a solver this version has not got, a time unit
that is misspelt or a block that is gone. The list shows that word, first among
its choices, here as in the settings of a block, in *Index lists* and in the
windows over the chart, so what you read is what the file says and not the first
thing it could have said. It is put right by choosing another.

**A failed run** — a missing half-life, a solver that gave up — lands in the
same strip and is dropped when the next run is attempted. One mistake is one
line: a model the scan has already objected to is not handed to the solver at
all, since it would fail the same way and say so a second time in slightly
different words.

**What else was asked for and could not be done** is said there as well: a file
that is no model, a save with nowhere to go, a report that could not be made.
Beside it stands the file or what was asked for, instead of a block. It is no
fault of the open model, which is as it was, so nothing has to be put right
before it goes: **Dismiss** at the end of the line puts it away, and so does the
next edit or run.

**A run that stops on a value that is not a number says where it came from.**
The equations are worked out again at the state the solver last held — or at
the start, which is where a model that divides nothing by nothing fails, on
every solver — and the value is followed back to the block that makes it, and
inside that block's equation to the one operation that turned numbers into
something else: *It starts in C_waste [Radionuclides=Cs-137] (and 1 more of its
indices): Waste/(V\*N_cracked) comes to 0/0, with Waste = 0, V = 2 and
N_cracked = 0.* Then what it reached: the compartments whose rate of change it
made meaningless and the transfers that carried it there. That block is the
one the strip links to and the diagram marks. A value that goes wrong only in
the step the solver could not take — a compartment taken a hair below zero under
a square root — is looked for a step past the last state held, and the message
says that is where it was found. Each engine on this machine says it in the same
words.

**And a block carries its own.** The Information view for a block shows what is
wrong with *that block* at the top, above what it is — the same fact the strip
carries for the whole model, where the reader is already looking. Red rather
than the amber of a unit mismatch, because a mismatch is a warning and the
model still runs, while this is the reason it does not.

**And the diagram says which block.** A broken block gets a red ring and a
small `!` in its corner, and a connection whose rate will not parse is drawn
red and dashed with its label to match. The ring is the same mechanism
selection uses — a wide stroke behind the body, so only its outer half shows
and the block's own outline survives, solid for a compartment and dashed for
everything algebraic — in the danger colour instead of the accent. The badge
is there as well because a red ring on a block whose *own* colour is red says
nothing, and it carries the message as its tooltip. A block that is both
selected and broken reads as broken: the selection is still legible from its
handles and its port dot, and of the two facts that is the one that stops the
model running.

**And the mark is carried up to where you are.** A fault in `foo.bar.Expr` is
found by browsing to it, and browsing starts at the top, where only `foo` is
drawn — so `foo` wears the ring and badge at the top level, `foo.bar` wears it
inside `foo`, and `Expr` wears it inside `foo.bar`, each badge saying how many
blocks inside have a problem and naming the first. The block tree puts the same
mark beside its rows, blocks and sub-systems alike, so a fault can be found by
walking the tree as well as by opening sub-systems one by one. Selecting a
sub-system lists what is wrong inside it on its Information page, block by
block and as links; selecting the block says the fault on its own page,
whether it is an equation's or something else the model will not build with.
Warnings — a unit that disagrees with its equation, a far-field release
delivered where it is counted twice — travel the same way in amber: the model
runs with them, which is why they are a different colour, and not a reason for
them to be harder to find. An error outranks a warning, so a sub-system with
one of each is marked red and says two.

**The strip lists the warnings too** — otherwise a model with a dozen unit
warnings wears amber badges on the diagram and in the tree with nowhere to read
them. The strip says *29 warnings — the model runs; these are worth a look*,
with each one named and clickable, and in amber rather than red. A model that
will not run says that first: the problems stand at the top, and the warnings
under them.

**A block can hold nothing.** A list with no enabled indices has width zero, so
a block indexed by it has no slots at all: it is not in the run, reports
nothing, and nothing can read it. That is a real thing to want — a calculation
case that leaves a waste type out empties the list rather than deleting every
block that mentions it — so the model runs, and the block is marked in amber
rather than the file being refused. Reaching *into* such a block is still an
error, caught where it is read.

**A value that nobody wrote is 0 to a run.** A parameter without a value, an
expression without an equation and a transfer without a rate build and run, with
the results of ones that were set to 0. So each is listed, with the indices it
holds for: *Has no value for Cs-137, so a run takes it as 0*. Write the number,
or 0 if that is what is meant. A number box never leaves one behind; they come
with a model that was written by hand or by another program, and from an equation
whose text was taken out. A compartment that starts with nothing written starts
at 0 and is not listed.

**A distribution a run cannot draw from leaves its parameter at its value.** The
spread of the results is then too narrow, and nothing in them shows it. So a
distribution of a kind there is not, one whose text is no distribution, and one
whose numbers describe none — a geometric mean of −1 — are listed, with what is
wrong. So are a truncation that leaves nothing of its curve, which is not used,
and a most likely value outside its own range. A distribution whose numbers are
not filled in is not listed: the window a
[probabilistic run](#a-probabilistic-run) is started from says how many there
are.

**Not every warning is about a block.** A saved time outside the run is a
number written into the saved-times editor that the solver will never reach, so
it is dropped, and a series that saves three of its twelve times has the same
count beside it as one that saves all twelve. So all three ways that can happen
are listed: a series entirely outside
the run, individual times outside it (named, so you can see which), and an end
past the run, which does not lengthen the run but moves the points, since the
spacing is worked out over the series' own ends. A series with no times of its
own is listed too. Such a row has no block name
to click, so it links to **saved times** — the editor that answers it — and
nothing on the diagram is marked, there being nothing to mark. A chosen scenario
the model has not got, or has switched off, is listed the same way: a run takes
the first scenario there is, and the row leads to the list where another is
chosen.

A badge on a sub-system counts **blocks** and the strip counts **faults**, and
both say which. One block can carry several warnings — a unit that
disagrees with its equation at three indices is three — so *10 blocks with a
warning inside NearField* and *29 warnings* are the same model seen two ways.

**The strip shows six and opens out.** A model whose nuclide list has just been
renamed can have a hundred broken equations, and a strip a hundred rows tall is
one nobody reads — so it lists six, and the line under them is a button: *and
23 more — show all 29*, and *Show the first 6* to close it again. That button
is on the header as well as under the last row, and the header stays at the top
of the strip while the rows scroll under it — an opened list of thirty is
taller than the strip, and the control that closes it again should not be at
the far end of what it closes. The strip keeps its own height and scrolls
inside it, so an opened list never pushes the panels down the window.

**And the list can be switched off.** The warnings are worth reading once; they
are not worth reading on every edit for the rest of a model's life. **Hide** on
the warning strip puts the list away.

What stays is the **badge**: the amber circle with a `!` in it, on the block
and on its row in the tree, carrying the reason. What goes with the list is the
**halo** — the amber ring around the whole block, drawn in the colour selection
uses. The two are not the same size of statement: on a model where a third of
the blocks carry a unit warning the halo is most of the diagram, while the
badge is a mark in a corner. Somebody who has read the warnings and decided
about them wants a way to find one again, not a way to be told about it. A
*problem* is not affected either way: a model that will not run says so however
loudly it has to.

The way back is **⚠ 29** in the header, which is there only while the model has
warnings and their list is away — one button, in the place you were already
looking, rather than a menu on a canvas that three of the tabs do not show.
Right-click the canvas for **Show ▸ the warning list** does the same. The
switch is saved with the model, under `view`, because it is that model's
warnings that were read and decided about. Problems have no such button: a
model that will not run has to say so.

So a mistake says the same thing in four places, each answering a
different question: the strip says *what and where*, the field says *which
input*, the Information view says *what about this block*, and the diagram says
*which block* — and the Run button's dot goes from accent to red, so even a
glance at the header distinguishes "not run yet" from "will not run".

### Results that are out of date

**Results that are not this model's say so, and what has changed.** Every
set of results carries the model revision it was computed from and a copy of
the model itself, so the Chart and Table tabs can tell. When the revisions do
not match, the curves and the table stay where they are, under a notice: *These
results are out of date*, then each change since the run in the model's own
terms — *Solver: stiff, low order, Rosenbrock 2-3 → stiff, NDF*, *Rel.
tolerance: 1e-6 → 1e-9*, *k: value 0.1 → 0.2*, *Added parameter p*, *Renamed
Well to Bore* — the first six of them, with **show all** for the rest, and a
**Run** button when running is possible and a pointer to the strip when it is
not. What can move a number comes first. What cannot — a comment, a colour, a
parameter's distribution, the settings of a probabilistic run — is marked as
changing no number, and where nothing else has changed the notice says so
quietly rather than warning. A tolerance tightened or a solver swapped is no
reason to lose the curves being read, and the notice is what keeps them from
passing for the model's as it now stands. A probabilistic run of the same
model stays drawn with them, under the same notice — see *Being rid of a
sample*.

**What is said of a run is said by the model it was made of**, for as long as it is on
show: the unit of its time axis, the solver and the settings in its log, what a file of
it says it is. A model that has since come to count in days leaves a run made in years
in years.

The exception is a run already on its way: with **auto-run** on, the notice
would come up for the third of a second before the new results arrive on every
keystroke, so it waits while a run is in flight.

### While a run is going

**A slow model says which slow thing it is doing.** Building a large model —
generating the derivative, the tangent function and the sparsity pattern — is
seconds before a single step is taken, and the first step can be seconds more.
The bar goes indeterminate and says *Building the model…*, then *Solving…*,
then starts counting. With nothing said through either, a page at work would
look like one that has stopped.

**A run clears the last one's numbers and keeps its own clock.** The moment a
run starts, the statistics of the previous one leave the status line — left up
beside a moving bar they read as this run's — and beside the bar is the clock:
`started 14:32:05 · 1 min 05 s`, wall-clock time, updated every second. When the
run is in, its own numbers take their place. A run that brings no results of its
own — a probabilistic sample, a tornado, a Stop — puts the last run's back if
they are still the model's, and leaves the line empty if the model has moved
since.

**Opening another model stops the run that is going**, of whatever kind it is: its
results would be those of a model that is no longer open. A notice names the model
it was of. The model itself is put aside first, where it is worth keeping (see [A
model that is replaced is put aside](#a-model-that-is-replaced-is-put-aside)).

**The progress bar counts output points, not time.** A fraction of the span is
a poor account of how far a stiff run has got: the first per cent of the model
time can be a tenth of the work, and a silo model of 8,427 states would stand at
0% for its first ten seconds, as if it hung. What a run is actually producing is
its output points, and on a grid dense where the model is interesting — every
logarithmic grid, and every series a real file carries — the early ones tick
over quickly and the rest follow steadily. The model clock goes beside the
percentage, so something is moving even while the percentage rounds to nothing:
`24% · 2.6 year`. A model whose independent parts the cores solve one after
another (see [Solving a model in parts](#solving-a-model-in-parts)) has no one
time: its bar counts how much of the parts is solved, a large part for more than
a small one, and shows no clock. And building a large model is seconds of work
before a single step is taken, which the bar says rather than sitting at zero:
*Building the model…*, with the bar indeterminate.

### Auto-run

**Auto-run starts off.** It is the switch that makes a keystroke start a solve,
and on an imported assessment of fifty thousand states that is a page that goes
away for half a minute every time a digit is typed — a cost paid by everyone
who opens one, to save a click for the people editing a small model. Tick it
beside **Run**, and a third of a second after the typing stops the solve starts.
Everything below is about what happens when it
is on.

**Opening a model does not run it unless auto-run is on.** Running it whatever
the switch says is, on a large file, half a minute of a page doing something
nobody asked for. With the switch off, the chart says *no results for
this model yet, auto-run is off, so nothing will happen until you ask for it*
and puts a **Run** button in the space the curves would take. The JSON tab's
**Apply** follows the switch too: with auto-run on, the run starts once the
edited model is in, and with it off, nothing runs until you ask.

**An edit made while a run is going gets its turn when that run lands.**
Dropping it instead leaves the model dirty with nothing coming and only the Run
button to get out of it. For the solvers in this repository the window is
milliseconds and you would have to be quick; for the first SciPy run it is
*seconds*, spent downloading a Python runtime, and anything touched in that
window — including changing the solver again — would be lost. A **Run** pressed
during a run is remembered the same way, and honoured when that run lands even
with auto-run off. **Stop** is the one thing that clears it: an edit does not get to restart
what you have just stopped, and neither does the timer of an edit whose third
of a second has not elapsed yet.

**Stop also switches auto-run off**, and says so. Left on it is not an escape:
the next edit — or the one already typed a third of a second ago — starts the
very run you just stopped, and the only way out is to press Stop faster than
you can type. It is a control you set, so it changes visibly rather than behind
your back; tick it again, or press **Run**, when you want the model followed
once more.

**Stop ends the run that is going and nothing from before it.** The results on
show, the realisations of the last probabilistic run and the runs behind a
tornado or a sweep are there as they were, and go on answering. The exception is
a model solved whole in the page. Its solve is one long calculation that hears
nothing until it is done, so it is ended with the worker it is in, and the
results and the realisations that worker held go with it. What has been drawn
stays, and what needs more than that — a line not drawn before, the realisations
at another time — says that they are no longer held and what brings them back.

**Auto-run stands down while a solve is slow, and says so.** Re-running on
every commit is only pleasant while a solve is quick, so past about a second
and a half it waits to be asked. A chart that stops following the model with the
box still ticked reads as a program that has stopped working, so the out-of-date
notice gives the reason and the number — *the last solve took 2.6 s under SciPy Radau IIA, which is long enough
that re-running on every edit would get in the way* — with the Run button
beside it. The measurement is of the solver that made it: SciPy's solvers are
there to be independent rather than fast, and a slow run under one of them says
nothing of a solver that takes milliseconds.

The dot on the **Run** button has three states — absent,
accent-coloured for *not run since you changed something*, red for *will not
run until you fix something* — and the button's own tooltip says which, since
the dot is decorative and a screen reader never reaches it.

**A dot on the Chart tab** says that a run has come in that has not been looked
at. It goes when the **Chart** or the **Table** is opened. **A dot on the JSON tab**
says that its text has an edit that is not applied, and so is no part of the model:
see [Editing it in the JSON tab](#editing-it-in-the-json-tab).

## The start window

Everything a piece of work can begin from, in one window. **Examples and
files…** on an empty diagram opens it, as do *All of them, with pictures…*, first
in the list at the top, and *Start window* in [the command
box](#the-command-box).

- **New model**, **Open a file…** and **Your first model** are its three buttons: an
  empty diagram, the computer's own window for choosing a file, and a new model
  with what to do next said step by step (see [Your first
  model](#your-first-model)).
- **Files opened lately** are the last eight files opened or saved here, newest
  first, with the name of the model in each. Opening one reads the file as it is
  now, and **Save** goes on writing to it. On another visit the browser asks
  first whether the page may read it. A file that has been moved, renamed or deleted
  is said to be gone and comes off the list. **×** takes one off, **Clear the list**
  takes off all of them, and neither touches the files. The three newest are on
  the note on an empty diagram as well. It takes a browser that lets a page go
  back to a file, which is Chrome and Edge; in the others there is no such list.
- **Put aside in this browser** are the models another took the place of, and what
  a tab that is gone was working on, as under **Put aside** in the list at the top
  (see [A model that is replaced is put
  aside](#a-model-that-is-replaced-is-put-aside)). Here **×** deletes one, and asks
  first: this browser may have the only copy.
- **Examples** have a picture each, which is the example's own diagram, and the
  beginning of its description. The words over them narrow them to those that have
  that in them — *Radioactive decay*, *Scenarios*, *Waste packages* and so on — and
  the same word pressed again brings all of them back.

Both lists are this browser's own and are sent nowhere. What is kept of a file is
its name, the name of the model in it and the browser's way to it, never what is
in it. Opening anything from here puts the model on screen aside first, if it is
worth keeping. Of two asked for one after the other it is the later that is opened,
however long the first takes to read, and a notice names the file that was not.

## Your first model

```figure anatomy
 +----------------------------------------------------------------+
 |  New   Open   Import   Save     Commands   Run  Analyse  Theme |
 +------------------+---------------------------------------------+
 |  Model           |  Build  Matrix  Inputs  Chart  Table ...    |
 |  Simulation      +---------------------------------------------+
 +------------------+                                             |
 |  the tree of     |                                             |
 |  blocks          |               the diagram,                  |
 +------------------+     or what the tab in front shows          |
 |  Information:    |                                             |
 |  what is picked  |                                             |
 +------------------+---------------------------------------------+
```

1. **New** — an empty canvas with the simulation settings filled in, which is
   also what the page opens on. It starts empty on purpose: a worked model is
   somebody else's, and the first thing to do with one is delete it. If you want
   one to read, [the start window](#the-start-window) has every example with a
   picture of it. The canvas says what to do next and has a button for it,
   **Add a compartment**.
2. **Right-click empty canvas** and choose *Compartment* under *Add here*, and a
   box appears at that point. **Double-click it** for its settings: name, unit,
   initial inventory, whether it may go negative, colour. The Information view, at
   the foot of the left panel, says what it is, and **Edit…** there opens the same
   settings.
3. **Connect two boxes** — drag the round handle on a compartment's right edge
   onto another box. While you drag, legal targets are outlined and everything
   else dims, and a label at the pointer says what will happen on release.
   Dropping on empty space instead creates an outflow leaving the model.
4. **Give the rate a value.** Double-click the arrow. Its **Rate coefficient** is
   multiplied by what is in its source compartment, so `0.05` means 5% per year. To
   use a named parameter, right-click empty canvas and choose *Parameter*, give it a
   name and a value in its settings, then type that name as the rate.
   If the block is indexed, the box is the *default*; individual index combinations
   are set under **Values per index** below it.
5. Press **Run**, or tick **auto-run** beside it to re-run as you edit;
   **Chart** shows the result.

**Show me how**, on the note on an empty canvas, has the page say this as you go: a
line above the tabs with what to do next, in the names your own blocks have, and
a ring round the button or the handle it is about. It asks for two compartments, a
transfer from one to the other, something for the first to hold as its **Initial
inventory**, a **Rate coefficient**, a run, and a look at the **Chart**. The line goes
on by itself when a step is done and goes back when one is undone, so it begins
wherever the model has got to. Its **×** puts it away, and so does opening another
model.

```figure two-box
   [ Source ]  --- rate = k * Source --->  [ Sink ]
    1000 Bq                                   0

   A transfer carries rate x the amount in the compartment it leaves,
   so its unit follows from that and is never typed in.
```

### The right-click menus

**Right-click** is where the Build panel's controls live, all of them. The ones
reached for most are also on the bar along the top of the diagram, which
floats over it rather than taking a row of its own, so the diagram keeps the
room — see [The bar over the diagram](#the-bar-over-the-diagram).

On **empty canvas**, four groups, in the order they are reached for — make
something, move something, go somewhere, then what is about the canvas rather
than about the model:

| | |
|---|---|
| **Add here** | *Compartment*, *Expression*, *Parameter*, *Inflow ▸* into any compartment, *Other blocks ▸*, *Sub-system* — and *Transport operation* when you are inside a transport. The block lands at the point you clicked, which is what the heading's *here* means; from the bar along the top, it lands in the middle of the view, or wherever its button is dragged to. |
| | *Other blocks ▸* holds the rest: *Lookup table*, *Function*, *1-D transport*, *Far-field pathway*, *Event*, *Waste packages*, *Reduce over an index*, *Combine blocks*, and *Recorder ▸* for the five that depend on what has already happened. *Group* is an area to sort blocks into. |
| **Cut · Copy · Paste · Import…** | Cut and Copy act on the selection — right-clicking empty canvas does not clear it — and are there only when something is selected. Paste names what it holds — where it will go is wherever the menu was opened, which is where the pointer already is, so that is in the tooltip rather than in the label. |
| **Leave X · Go to ▸** | Only when there is somewhere to go. |
| **Show ▸ · Add shape… · Save as picture ▸ · Copy as picture · Canvas ▸** | The diagram's toggles, with *Transfer labels* among them since it answers the same question; then a shape to draw, a picture to save or to copy, and auto-layout, fit and zoom. |

**Cut marks a move; it does not take anything away.** The blocks stay exactly
where they are, drawn dashed and faded to say they are going somewhere, until a
**Paste** names the place — and then they *move* there, rather than a copy
appearing and the original being destroyed. Cut a compartment, right-click
inside a sub-system, paste: it is now in that sub-system, at the point you
clicked, with its transfers. Cut and paste on the same canvas and it is simply
in its new position.

Nothing is deleted at any stage, so a cut you change your mind about costs
nothing and there is nothing to undo. **Any other edit calls it off** — an
undo, a value typed, another model loaded — and the blocks are left as they
were; a move whose source has been changed under it is a move nobody asked for.
Navigating is not editing, so going into a sub-system to paste there is exactly
what the mark is for. A **Copy** calls a pending cut off too, and a cut calls
off a copy: both answer the same Paste, so the last one asked for is the one
that is pending.

The toggles are ticked in place and leave the menu open, since you rarely
change only one.

The grouping is deliberate. A context menu that has to scroll is one whose last
item you will not find, so the things reached for most stay at the top level
and everything else goes one step in — and the **Add here** heading says the
verb once instead of every item repeating it.

On a **block or a connection**, a menu of what can be done to it. **Its title
names what it is about** — `compartment Soil`, `parameter Kd`, `sub-system
NearField`, `3 blocks` — so the items under it say only what they do: *Copy*,
*Disable*, *Delete*, not *Copy Soil*, *Disable Soil*, *Delete Soil*. The name
once at the top reads better than the name on every row of a menu that is
entirely about it.
**Centre on the canvas** is first, above all of it. It brings the block to the
middle of the diagram at the zoom it is already at, going into its sub-system
first if that is not the one on screen. This is not *Fit to view*: fit answers
"show me everything", and on four hundred blocks that makes each one four pixels
across with the one you were looking for somewhere in it. The item is worth most
where the diagram is *not* what you are looking at — the same menu opens from
the block tree and from the Information view, so a block found by name in a tree
of four thousand does not have to be found a second time by eye. Picked
from either, it brings the Build tab forward with it. On a connection it centres
the two compartments it joins, which puts the arrow in the middle.

**The rest of every block's menu is in the same three parts**: what to make from
it, what to put on the clipboard, and what to do with the block itself — *Move
into*, *Disable*, *Delete* — in that order. A compartment has the most to make,
under an **Add** heading: **Inflow**, an inflow from outside the model, and
**Transfer to** with every other compartment, every far-field pathway and
*outside the model* (one you are already joined to says how many transfers run
there; picking it adds another). A far-field pathway takes an **Inflow** too,
and it and a set of waste packages have **Release to**: the compartment their
one release goes to, or outside the model. Once that line is drawn, picking
another place moves it there.

A transfer offers **Starts at** and **Ends at** instead, and an inflow **Flows
into**, each listing the blocks that end can be at, which is the way to
re-attach an end onto one that is currently off screen. In all of these lists,
where the model has compartments, far-field pathways and waste packages, each
kind stands under its name, and one that can never be there says why: nothing
flows into waste packages, and a release is not delivered straight into a
pathway. A pathway or a set of packages whose release already goes somewhere is
listed with where, and cannot be the start of a second line.

**A connection cannot be taken anywhere on its own.** *Cut*, *Copy* and *Move
into* are declined on a transfer or a source term selected by itself, and say
why: the arrow between two blocks is nothing without them — copied alone
it would paste pointing at blocks that are not in the copy, moved alone it
would sit in a sub-system its own ends are not in. Select the blocks at
its ends as well and it travels with them, which is the rule a copy has always
followed. Dragging one out of the tree by itself is refused for the same
reason. Escape or a
click anywhere else dismisses it. The arrow keys walk it, with ArrowRight to
enter a submenu and ArrowLeft to come back out.

### The diagram by the keyboard

**Escape abandons a gesture.** Whatever is being dragged — a block or a group
of them, a shape, either kind of resize, a bend point, a loose end, a selection
box, the canvas itself under a pan, or a connection being drawn or re-attached
— goes back to where it was. The key is listened for while the gesture is
running whatever holds the focus, since a press on a node takes the focus off
the canvas.

**The diagram takes the keyboard.** Tab reaches the diagram once — it lands on
the selected block, or the first when nothing is selected — rather than
stopping at every block on the way to the panel beside it; Enter or Space opens
that block's settings, and the arrow keys move the selection a grid step at a
time — one unit with Alt held, the same bargain a drag makes. The tab strip
along the top answers to the arrow keys too: Left and Right move between Build,
Chart, Table and the rest, Home and End go to the ends. Every key the
application answers to is in one list, [The keys](#the-keys).

### Choosing what to chart

Beside the Chart and the Table the tree on the
left is where their series are picked: a box on every block puts all of it on
the chart, a block that is opened has a box for each of its indices, and the
model's endpoints come first — see [Picking from the tree](#picking-from-the-tree).
**Find lines…**, above the chart, opens the other way in: every series in the
model as a chip, for a search across blocks. A model of any size has more of
them than one chart can hold, so narrow the chips with the
search box — the same rules as the block search, so `Water` matches anywhere
and `*I-129*` is a pattern over the whole label — with the kind chips, and with
one **selector per index list**, `Contaminants ▾`. **The box completes as you
type**: it lists the names the labels are made of — the blocks first, then the
indices, each with how many lines it reaches — so what there is to find can be
seen rather than remembered; Ctrl-Space or ↓ lists them all before anything is
typed, Enter or a click takes one, and Escape closes the list (a second Escape
clears the filter). A pattern with `*` or `?` in it is the box's own language
and is left alone. A selector says what it
filters and by how much in three words — `Contaminants · I-129`, `FlowPaths · 4 of
353` — and opens, on a click, into the indices that actually appear in the
results, as chips to switch on and off, with **All**, **None**, and a box to
find one by once there are more than a dozen. It closes on Escape or a click
elsewhere. Rows of chips in the open, one per list, do not scale: one model in
the corpus carries sixteen lists, one of them 353 flow paths long, and the rows
would run well below the fold before the chips or the chart was reached.
A sub-set shares its indices' names with the list it is cut from, so the two
are one selector — `Radionuclides` folds into `Contaminants`, and a nuclide chosen
there narrows a line indexed by either; the tooltip says which lists a selector
stands for. A mapped list, whose indices are its own, keeps a selector of its
own, and a list with one index in the results offers no choice and gets none.
The chips are drawn three hundred at a time, with a line saying how many more
there are and a button for them: a landscape model reports thousands of
outputs, and the filter is how a line is found in a list that long. A line
already on the chart keeps its chip wherever it falls in the list, since that
chip is one way to switch it off again.

**Lines picked one by one: eight hues and four line styles.** A series picked
on its own — a block with no index, or one index of a block — is drawn in one
chart with the others picked that way, and its colour is its place there. (A
block picked whole is drawn as a block, each line in its index's own colour:
see [A block drawn as one thing](#a-block-drawn-as-one-thing).) The palette is the
validated categorical set, which is eight colours — assigned in fixed order,
because a filter that changes the series count must not repaint the survivors.
Past the eighth the hues begin again, and what tells one set from the next is
the *line style*: solid, dashed, dotted, then dash-dot. A series is a hue **and**
a pattern, so no two of the thirty-two look alike.

Cycling a palette on its own is the one thing a categorical palette must not do
— two lines the same colour are two lines you cannot tell apart — and the second
channel is what makes the repeat legible instead of a collision. It is carried
everywhere a series is shown and not only on the line: the label at the line's
end, the legend, the crosshair readout, the chips and the tree's boxes all draw a
short line in that series' own colour and pattern. A dashed line is drawn with a
butt cap rather than the round one the solid lines use, because a round cap adds
half a line width at each end of every dash and closes the gaps of the tightest
pattern.

A chart with nothing picked opens on the model's endpoints; a model with none
opens on one set of its compartments — eight solid lines — rather than on all
of them, and the rest is there to be asked for. And the crosshair readout shows
twelve rows while every line fits in twelve, then switches to the largest values
at that time point and says how many it left out, because a readout of fifty
rows is taller than most charts.

### The chart: zooming, its menu, and a picture of it

**Drag a rectangle** over the part you want —
the conventional gesture, which is what a desktop chart does, and still the
quickest way to say "that peak, at that scale". A drag along one axis only
zooms that axis, which is what a chart is usually asked for: this decade of
time, at whatever the values do. **Scroll** to zoom about the pointer, the way
the diagram does. **Double-click** to show everything again.

**Panning** is a **shift-drag**, or a **middle-button drag**, or a plain drag
with **Drag to pan** ticked on the menu — which is also how anyone finds out
that panning is there. The modifier does the opposite of whatever a plain drag
does, either way round, so both gestures are always available and neither is
behind a mode you have to remember being in; the pointer shows which one it is
about to do. Panning works on an unzoomed chart too: moving a peak off the edge
to look at the shoulder of it is a fair thing to ask for.

Zooming works in the space the axis is even in — the logarithm of the value on
a log axis — because halving the numbers of a four-decade axis would take it to
three and a half and look like nothing had happened. Lines are **clipped at the
plot's edge** rather than dropped at the last point inside it, so a line touches
the boundary it leaves through instead of stopping short of it; the direct
labels follow the window, and are spread apart *after* being clamped into the
plot, since a chart zoomed so that every line leaves through the top has four
labels wanting one height. A window that no longer overlaps the results — a
re-run whose answers moved somewhere else entirely — is dropped rather than
shown, because an empty chart reads as a model that produced nothing. Otherwise
the window **survives a re-run**: watching one decade of one peak while changing
a parameter is the reason to zoom in the first place.

**The chart's own menu.** Right-click the chart for what to do with it:
the two scales, the zoom, a picture of it, a run to set beside it (see [Two
runs side by side](#two-runs-side-by-side)), and the numbers as CSV. The scales
are two ticks, **log time** and **log value** — the same two as **Time** and
**Values** on the line above the chart — and they are **saved with the
model**, the way what the diagram shows is: log-log is how an
activity-versus-time result is read, and what a model that says nothing is
drawn in, while an oscillation, a population cycle or anything that goes
negative wants straight axes, and a model keeps them once they are set. A
change of scale is a step that Undo takes back, and it runs nothing. In the
file they are `chart_time_scale` and `chart_value_scale` under `view`, each
`log` or `linear`.

**Saving the chart as a picture.** **Save as picture ▸ SVG · PNG · JPEG**, on
that menu, and **Copy as picture** under it, which puts the PNG on the clipboard
to be pasted into a document, a slide or a message. Both routes *draw the chart again* rather than copy the pixels on
screen: PNG and JPEG onto a canvas at twice the size, because a bitmap scaled
up is a bitmap scaled up and a figure in a report is read at print resolution;
SVG through a Canvas2D-shaped surface that writes SVG instead of pixels, so
the lines stay lines and the figure can be zoomed, re-lettered or dropped into
a document at whatever size the page wants. A chart of several panels is one
picture: the panels one under the other at their sizes on screen, and under them
the legend as the page shows it.

It is the same drawing code either way: it is handed a surface to draw on and
does not care which it is. A second routine that emitted SVG would be a second
chart, and the two would disagree about a tick label or a dash pattern within a
month.

Three differences from the screen, all deliberate. **The legend is in the
picture** when the chart has more series than it labels at the ends of its own
lines: on screen that legend is HTML beside the canvas, and a picture has no
beside — a chart of sixteen lines with nothing naming them is the one thing a
chart must not be. **The crosshair is not**: it says where the pointer was. And
**a line picked out in the legend is not picked out**: every line of a picture
is at full strength.
A picture of a zoomed chart is the window you are looking at, which is usually
the point of saving one.

### Filtering the outputs

**Every chip you press is a constraint.** To be listed, an output has to be
indexed by each list you have chosen from *and* carry one of the chosen indices
there — so a filter nothing satisfies lists nothing, which is the whole point of
being able to see what a filter did.

Two consequences worth knowing, because a looser rule reads as a bug in both
cases. A line with no dimension of a constrained list is out:
filtering `landscape.json` to `Radionuclides = I-129` does not list the three
`TotalWater [Object]` lines. They are a sum over nuclides, so they are *about*
I-129 in a sense — and 22 lines of which three do not mention I-129 would be a
filter you could not read. And two lists that share a name are two different
constraints: `Wetland` is Lake and Mire out of `Object`'s Lake, Mire and
Forest, so choosing the sub-set's `Lake` lists the four `WetlandLoss [·, Lake]`
lines and nothing else. Nor does `Object = Mire` list `WetlandLoss [Tc-99, Lake]`:
WetlandLoss is indexed by `Wetland` and not by `Object`, so it fails the
constraint outright.

**Show these** charts what the filter found, up to the maximum; **Show none**
clears the chart; **Clear filter** puts the list back. Filtering never changes
what is charted on its own — it changes what you can reach.

After a probabilistic run the filter has one chip more, **Probabilistic**. It
lists only the lines the sample holds: the endpoints it kept and the parameters
it varied. Their chips are marked, as the tree marks their blocks. See [A
probabilistic run](#a-probabilistic-run).

The whole filter is one wrapping row, so on a wide window it costs a single
line and the chart keeps the rest. The layout follows the window in both
directions: the chart redraws at whatever width it is given, and the side
panels and the header give way rather than pushing anything off the edge.

### Connections, and how blocks look

**Reshaping connections.** Select a connection and it grows three handles: one
at each end and one in the middle. Drag an **end** onto a different compartment
to re-attach it there, or onto empty space to leave it open to outside the
model. Drag the **middle** to bend the line around whatever is in the way, and
right-click the line for **Straighten** to drop the bend again. That item is in
the menu whether or not the line is bent, so a line bent by accident has a
visible way back rather than a gesture to remember.

Double-clicking a connection opens its **settings**, the same as
double-clicking a box does. Straightening is on the right-click menu instead:
one gesture meaning two things depending on what is under the pointer would
leave the rate — the thing a transfer mostly *is* — without the shortcut every
other block has.

**Appearance.** Any block drawn on the diagram — compartment, expression or
parameter — can be given a **colour**, a **shape** (rounded, box, ellipse,
hexagon, cylinder, diamond) and a **size**. All three are under *Appearance* in its
settings; size can also be dragged from the grips on the selected node, and
double-clicking a grip resets it. Label ink is chosen from the fill's
luminance, so a dark colour gets white text and a pale one black — a custom
colour never hides the label.

**What a block says** is its name, and under it what is worth knowing at a
glance: the index lists it is over and how many combinations that makes, as in
`Radionuclides x Soils (12)`; the value and unit of a parameter that has one;
how many blocks a sub-system holds. Both lines are fitted to the outline. Where
there is not room for everything a name gives up letters, marked with `…`, and
the count never does; a value gives up its unit first and then its last
decimals, and is never cut in the middle. Drag the block wider to read it whole.

A **connection** has the three things a line can say with: a **colour**, a
**weight** (hairline, normal, thick, heavy) and a **style** (solid, dashed,
dotted). Until one of them is set its look follows its endpoints, which is right
for as long as a model has few transfers; among thirty, telling one route from
another is what the drawing is for. The keys are the canvas shapes' own, `line_width` and
`dash`, so the file format has one way of describing a line, and the arrowhead
takes the line's colour.

A **sub-system** has a colour too, and nothing else to choose: every one is
drawn as the same folder. A double-click opens it rather than its settings, so
the colour is on its right-click menu, under **Colour**: the theme's, the
colours the model already uses — the most used first, each saying which blocks
and sub-systems wear it, since matching a sub-system to the compartments in it
is the usual reason to colour one — and **Other colour…**, which opens the
colour picker; every colour the picker passes over is shown as you go, and the
whole sweep is one step to undo. The colour fills the sub-system's node and its
tab, its tile on the transfer grid and its mark on the map, with the name inked
from it as a block's is, and opened on the transfer grid the sub-system is
framed in it and lays a tint of it over everything it frames there. **Copy
format** and **Paste format** take it too: a block's colour onto sub-systems,
or a sub-system's onto blocks. In the file it sits in the sub-system's layout
entry, beside its place on the diagram —
`"layout": {"Near": {"x": 120, "y": 140, "color": "#aa3300"}}` — so a rename, a
move and a copy take it along, and laying the diagram out again keeps it.

None of it overrides what the diagram is *saying*: selected, joined to the
selection, hovered and carrying-a-problem all still show, because the colour
arrives as a custom property that the state rules override rather than as an
inline `stroke` that would beat them — and the widths those rules use are
`calc()` on the line's own, so a line you made heavy stays heavy when it lights
up. A connection's colour also paints its cell in the transfer grid, with the
rate and name inked from that colour.

### The transfer grid on the Matrix tab

**Folding a sub-system on the transfer grid.** The grid is square — row *i*
and column *i* are the same thing — so a sub-system can only be drawn as a
group if its blocks are a *contiguous run* of slots. They are: the grid is
ordered by walking the sub-system tree, a system's own blocks and its
children, each child with everything inside it, depth first — in the model's
own order until you arrange them (see below).

A **folded** sub-system is one row and one column. Every flux in or out of any
block inside it lands there, and the several that then share a cell stack in it
the way parallel transfers always have — across a folded boundary they are
summarised as a count, because each of them belongs to a block that is not on
the grid, and a dozen stacked in one cell would make the row a screen tall. What is
left over is the fluxes *between* two blocks inside it: those have no row and
no column left to sit on, so they are **counted** on the cell rather than
dropped — `4 blocks, 1 sub-system, 2 flux inside`. A grid that quietly stops
showing part of the model is worse than one that says how much it is not
showing.

An **open** one gets a header slot of its own as well as its members, which is
what gives the group a corner for its name and the caret that folds it back up.
A frame runs from the header to the last member, and a sub-system inside a
sub-system frames strictly inside its parent's. The frames are drawn as
composed `box-shadow` insets rather than borders, because a cell can sit on two
of them — a sub-system whose last member is itself a sub-system shares its
bottom and right edge — and borders cannot stack.

A sub-system or a group given a **colour** is tinted with it, open, over the
whole of its frame, and the band along its header's row and column is a
stronger tint of the same colour. A square inside two coloured frames takes the
innermost one's colour alone — two tints laid one over the other mix into a
third colour that is neither's — and the band of one with no colour of its own
takes the colour of the frame round it. The tint lies under the tiles, the
frames and the lines, which keep their own colours, and over the empty
squares, so a header's row or column crossing it still shows as one.

The **frame** of one given a colour is drawn in it too, and so is the edge of
its tile while it is open, carried a quarter of the way towards the colour of
the text, so that a pale colour still shows on a pale page and a dark one on a
dark page. A frame with no colour of its own keeps the theme's, which says
that it has none. Where two frames share an edge, the inner one's colour runs
along its part of it, and a sub-system's solid line lies over a group's dashed
one.

Inside a frame a block shows its **local** name: `Water`, not
`NearField.Buffer.Water`, because the frame already says where it is. The full
path stays on the tooltip. Folding one folds what is inside it, groups
included, and opening one opens the way to it, so a sub-system reached from a
fold several deep does not vanish behind a closed parent; what is inside it
stays folded, its groups too, until each is opened. A click on its tile folds
or unfolds one and selects it, so the Information view shows what it holds and
what crosses its edge; the right-click on the grid's margin folds every
sub-system and group at once, or unfolds every one
where the grid can hold the result — unfolded, a model of thousands of blocks is
millions of squares, and the item says so instead. None of it is saved or
changes a number — which sub-systems and groups are open is a fact about the
view, and a new model starts folded.

**Arranging the grid's diagonal.** A block's tile on the diagonal, or a
sub-system's, can be dragged along the diagonal to another place. Its row and
its column go there together, so every transfer in them stays between the same
two blocks and only moves on the grid; a sub-system takes everything framed
inside it along. A block or sub-system moves among those beside it — the
blocks and sub-systems of its own sub-system — since what is inside a
sub-system has to stay together on both axes. On the way its tile is left
faint, its name follows the pointer, and a line along a row boundary meets one
down the matching column boundary in a dot on the diagonal, where it would go;
it goes past a neighbour once it is more than half way over it. Near the
panel's edge the grid scrolls under it, and **Escape** puts it back. A press
that does not move is still a click. From the keyboard, **Alt+↑** and
**Alt+↓** on a focused tile move it a place, and its right-click has the same
as **Move up** and **Move down**.

The order is kept with the model, beside the diagram's positions: a `matrix`
number in the block's entry under the project file's `layout`. So it is saved
with the model and undone like any other edit, and it changes no number —
nothing runs again, and the results stay current. What has not been moved
keeps the model's own order — compartments, far-field pathways and waste
packages as the model lists them, then sub-systems — after what has: a block
added to a run that has been arranged arrives at its end, as does one pasted
or moved in from another sub-system. The diagram's **Auto-layout** leaves the
order alone. **Back to the model's order**, on the right-click of the margin —
or of an open sub-system's band, for what is inside it — puts it back.

### What the diagram shows

The toggles under **Show**, and a label mode under
**Transfer labels**, both on the empty-canvas menu. The ones worth a word:

- **expressions** — expression blocks (on by default)
- **parameters** — parameter blocks (off by default; a large model has many)
- **Influences** — dotted arrows from what a block reads to the block that
  reads it, coloured by the source: **none**, **all** of them, or only those of
  the blocks **selected** (the default) — every arrow into or out of whichever
  blocks are selected, one or several, which on a model of any size is the set
  that can actually be read; select another block and the arrows follow it.
  A model in which nobody has chosen opens on the blocks selected, and one in
  which **none** was chosen keeps it. This covers
  **every equation a block holds**, so a parameter feeding a transfer rate
  shows up, not just expression-to-expression links — including a rate that
  only differs for one index, a compartment's initial inventory and its dy/dt
  term, a far-field path's travel time, a waste package's inventory, failure
  settings and degradation rate, a transfer's availability limit, and an
  event's time or rate and the share each action takes. An event's actions
  also name blocks — the packages it fails, the compartments a share moves
  between — and those are drawn into the event, as everything a block's
  settings name is. A **function** is read by being called, so it has an
  arrow out to every block that calls it, wherever the call is written, and
  arrows in from whatever its body reads. It also covers the blocks a
  **reduction** names: an index operation or an aggregate has no equation, so
  its arrows are the only thing on the diagram that says where a total comes
  from. Either end may be a connection rather than a block: a transfer's
  name in an equation is its flux, so an equation reading one gets an arrow
  *from* that transfer's line — `Outflow = TCOut*C3` in
  `examples/four-compartment.json` is exactly that. What is deliberately not
  drawn is the flow itself: a transfer moves material between its two
  compartments, and the transfer arrow already says so. An influence is only
  drawn when both ends are on the canvas, so turning parameters on is what
  makes their influences visible. A sub-system is a fold in the diagram rather
  than a wall: an expression inside `NearField` that reads `Kd` out here gets
  an arrow to the `NearField` node, the same substitution the transfers make,
  and several dependencies that fold onto the same pair are drawn as one arrow
  that says how many it stands for. **An arrow no run reads is faded**: every
  dependency it stands for is in a block that is switched off — by its own
  switch or with its sub-system, or a transfer that goes off with its donor —
  or in a value held for an index that is switched off, such as a scenario's
  own equation with the scenario off. It is still drawn, since the model still
  says it and it is read again once those are back on. A block that runs and
  reads one that is switched off keeps its arrow at full strength: that run
  stops and names the block, and the arrow is the way to it. One arrow folding
  several dependencies together is faded only when all of them are.
- **lookup tables** — lookup-table blocks (on by default; each draws its own
  curve, which is the thing worth seeing at a glance)
- **index operations & aggregates** — the reducing blocks (on by default; they
  are usually a model's outputs)
- **functions** — the user-defined functions (on by default; a model that has
  any has one or two, and the arrows to and from one say what its body reads
  and which equations call it)
- **recorders & events** — the five blocks that depend on what has already
  happened, and the triggers that drive them (on by default; a peak dose is a
  result)
- **outflow icons** — the cloud where a flow leaves the model (on by default)
- **the warning list** — not a kind of block, and not the amber marks either:
  those stay whatever this says. It is the list of warnings under the tabs (on
  by default). Off for a model whose warnings have been read and decided about;
  **Hide** on the warning strip is the same switch from the other end, and the
  **⚠** button in the header is the quicker way back
- **Transfer labels** — what is written along each transfer and source line:
  its `name` (the default), its `rate` (with the donor it multiplies, for a
  rate coefficient), or `none`

These are saved with the project, under `view`.

**More than one transfer between the same two compartments** is allowed, and
often what a model wants: the routes between two places — advection and
diffusion, drainage and overflow — are separate processes with separate rates,
and summing them into one number by hand costs you the ability to name, plot or
switch off each of them. The engine adds their fluxes, which is what parallel
paths mean. On the diagram they bow apart so each keeps its own label, and a
transfer and its counter-transfer separate the same way rather than retracing
one line. In the **Matrix** a cell holds all of them, stacked.

**Selecting a block** thickens every line joined to it — what flows in and
out, and every influence that reads it or that it reads. They keep their own
colours rather than taking the accent, which stays reserved for the one block
the Information view is showing.

**The line of prose under the diagram is off by default.** It is six lines of
the canvas's height, and the canvas is what the tab is for — so **Canvas ▸ Show
help**, in the empty-canvas menu with the other view settings, is where it
comes from when it is wanted, and the 74 pixels go to the diagram the rest of
the time. It is a view flag like `show_parameters`, kept in the project, so the
choice survives a save. Nothing is lost by having it off: the Help tab covers
the same material at length, and every gesture it describes is in a tooltip —
on the handle that performs it always, and on a block with tooltips on.

**So are the tooltips on blocks.** Resting the pointer on a block, on a
connection's cloud, sign or pipe, or on an influence arrow says nothing unless
**Canvas ▸ Show tooltips** is on: on a diagram of any size the pointer is
nearly always resting on something, and a box that follows it about is in the
way more often than it is wanted. The handles keep theirs — a grip, the connect
handle, a line's ends and its bend say what dragging them does, and only to
someone pointing at one — and a problem always gives its reason, on a block's
`!` and along a line. Like the help line, it is a view flag saved with the
model.

The canvas is inset from the panel by the same twelve pixels on all four sides.

### Tidying the diagram, and saving a picture of it

Drag a box to move it; drag the background to pan, or
drag with the middle button from anywhere, and scroll to zoom. A pan keeps what
is selected — the influence arrows shown for it stay, to be followed to where
they go — and a click on the empty canvas clears it.

**The grid is the thing blocks land on.** One pitch — ten model units —
serves three purposes: it is what a drag snaps to, what the automatic layout
rounds to, and what the lattice behind the canvas is drawn at, so the line a
block appears to land on is the one it lands on. The grid follows
the pan and the zoom, and steps up when the pitch would fall below nine pixels,
because a 2.5-pixel lattice at quarter zoom is moiré rather than a grid.

Both halves can be turned off, and they are separate settings, side by side:
**Canvas ▸ Show grid** stops drawing it, **Canvas ▸ Snap to the grid** stops
landing on it, and either is remembered with the model as the other view flags
are. Holding **Alt**
during a drag inverts whichever way the setting is set — snapping when it is
off, placing freely when it is on — read off the pointer move rather than the
press, so it can be taken and released in the middle of a gesture.

What snapping means here is *where the block lands*, not how far it moves. The
block under the pointer goes onto the lattice and the rest of a selection moves
by the same delta, so the one you are dragging aligns and a group keeps its
shape. With snapping off, coordinates are
still rounded to whole units: sub-pixel positions in a project file are noise.

**Saving the diagram as a picture.** **Save as picture ▸ SVG · PNG · JPEG**, on
the canvas menu, or **Copy as picture**, which puts the PNG on the clipboard to
be pasted elsewhere. What it writes is the *whole* diagram of the sub-system you are
looking at, at 1:1 — the camera is dropped and the viewBox is the bounding box
of what is drawn, **shapes included**, with a margin: a group box reaches past
the blocks it is drawn round, and is in the picture whole. What does not go in
is the editing chrome: the selection
rings, the resize grips, the connect handles and the fat invisible shapes that
make thin lines easy to hit are all about the editor rather than the model, and
left in they would come out *more* visible than on screen. The grid does not go
either; it is an editing aid, and a CSS background rather than part of the SVG.

The styles travel with it as inline values on the elements, not as an embedded
stylesheet. Everything about how this diagram looks is a rule in `app.css`
keyed on classes and resolved through custom properties, so a serialised SVG on
its own comes out as unstyled black shapes; and embedding five thousand lines
about a whole application, with its `:root` variables missing, is not a file
anyone can open. A file carrying only what its own shapes need opens in
Inkscape, in Illustrator, in a browser and in Word, which is the point of
exporting one. PNG and JPEG go through the same SVG, rasterised at 2× so the
type is still sharp in print; JPEG gets an opaque ground, since it has no
transparency and a transparent PNG turns black rather than white.

**Auto-layout**, under **Canvas** in the empty-canvas menu,
discards the bends and places everything again from what the diagram draws:
the transfers rank the compartments into columns left to right, ordered inside
each column to cut the number of lines that cross, and the influences hang
expressions, parameters, lookup tables and reductions underneath — each one
under whatever reads it, and a rate parameter under the middle of the transfer
it drives. A model in several unconnected pieces is packed into rows rather
than stacked in one column. Positions and bends live in the project file under
`layout`, and are ignored by the solver.

**Lining a selection up by hand** is the other half of that. Select two or
more — shift-click them, or shift-drag a box over them — and the selection's
menu grows **Align**: the six edges and two spreads every drawing program
offers, *left, centre, right, top, middle, bottom, distribute horizontally,
distribute vertically*. The lines are drawn through the selection itself — the
leftmost left edge, the middle of the whole — because there is no page here to
align them to; the canvas is unbounded. Distributing equalises the **gaps**,
not the centres: the outer edges of the selection stay where they are and
whatever space is left over is shared out evenly, so a compartment you have
made twice as wide does not end up with twice as much air around it. It needs
three to have anything to place between the two ends, and says so when there
are two. Sub-systems are nodes on the diagram, so they line up with the rest;
connections are lines rather than boxes, so they are left out. The same menu is
on a selection of shapes, where a line or an arrow moves by the box it occupies
and goes on pointing the way it did. The whole arrangement is one step of undo,
and an **Align** that finds everything already level says so rather than
recording a step that changes nothing.

The **Matrix** tab is often faster for wiring: rows give, columns receive, and
right-clicking an empty cell offers the transfer between its two blocks. A click
there only selects, as it does everywhere else. A cell that already holds one
offers another alongside it, on the right-click of the transfer that is there.
Each filled cell carries an arrow coming in from the row and turning into the
column, which is the same thing said in a picture.

Everything else is reachable from the left panel: click any block in the tree to
read it in the Information view, and double-click it to edit it. **Del** removes the
selection, and **⌘Z** puts it back. **Save…** writes the model as JSON and asks where to put it; it
says **Save** after that and writes back to the same file, with **⌘S** for the
same thing and a dot on the button while there is anything to write (see [The
file a model is in](#the-file-a-model-is-in)); **Open…**
reads it back, or imports an `.eco` project (see [Importing Ecolego projects](#importing-ecolego-projects)); **Import…** takes blocks *out of* one of those and into the model
already open.

Run the test suite with Node 18 or later:

```sh
node test/run.js
```

### The bar over the diagram

Along the top of the Build tab's canvas, floating over it rather than taking a
row of its own: what the canvas menu is reached for most for, a click away.

| | |
|---|---|
| **Add** | A compartment, an expression, a parameter or a sub-system, with the icons the tree has. A click adds one in the middle of the view, on the nearest place nothing is drawn at, and selects it. **Drag the button onto the diagram** instead and it lands where it is let go, centred on the pointer; an outline of it, at the size it will be drawn, follows the pointer until then. Escape during the drag, or letting go over the bar, adds nothing. |
| **Inflow ▾ · More ▾ · Shape** | A source term into one of the compartments drawn here; the canvas menu's *Other blocks*, landing in the middle of the view; and the shape picker, its shape landing there too. Inside a transport, *More* starts with a transport operation and the sub-system button is off. |
| **Arrange: Align ▾ · Order ▾ · Group ▾ · Flip ▾** | What is selected, lined up, stacked, grouped or turned over, as a drawing program's Arrange has it, each with the right-click menus' own items for the selection. **Align** puts two or more blocks, or two or more shapes, on one edge or one centre, or spaces three or more out evenly. **Order** brings the shapes selected to the front of the shapes, a step forward, a step backward or to the back: every block is drawn over every shape. **Group** puts the selection in a new group, named next, or in another one, or takes a group selected away. **Flip** turns the shapes selected over, left to right or top to bottom. Each is grey until the selection gives it something to do, and says what to select. |
| **Show ▾** | The canvas menu's *Show*: which kinds of block are drawn, the transfer labels and the influence arrows. |
| **Results** | The last run shown on the diagram: each block coloured by what it holds of one nuclide and each line as wide as what it carries, at a time you move along the run. Lit while it is on. See [A run on the diagram and the grid](#a-run-on-the-diagram-and-the-grid). |
| **− 100% + Fit** | The zoom: out, back to the diagram's own size, in, and all of it in view below the bar. |
| **Grid · Snap · Canvas ▾ · Picture ▾** | The lattice behind the diagram and whether a drag lands on it, each lit while it is on; the rest of the canvas menu's *Canvas*; and the diagram saved as SVG, PNG or JPEG, or copied. |

The menus behind its buttons are the canvas menu's own, so the two say the same
things. Tab reaches the bar once, the arrow keys, Home and End move along it,
and ↓ opens a button's menu.

Where the diagram is narrower than the bar, the bar takes a second row, and a
third: each of its five sets of buttons goes to the next row whole, with a line
between two sets that share a row, and the **(i)** and the **×** stay at the
end of the first. Only in a window so narrow that the widest set has no room
beside them do the two sit on a row of their own, above the sets.

**×** puts it away, and **Canvas ▸ Show toolbar** on the right-click menu brings
it back. Whether it is up is remembered by this browser, whatever model is
open, and is not saved with the model.

### The map of the diagram

A sub-system of a real model can be laid out over far more room than the canvas
shows, and with nothing in view there is nothing to say which way the blocks
are. So while some of the diagram is out of view, a map of all of it sits in the
bottom-right corner of the canvas: the blocks, the groups' areas and the lines,
small, with the part in view marked on it. It has the diagram's shape — a
sub-system laid out down the page gets a tall map.

| | |
|---|---|
| **Press** | The view goes there: the place pressed comes to the middle of the canvas, at the zoom it is at. |
| **Drag** | The view follows the pointer. Taken by the mark of the view, it moves from where it was held. |
| **Scroll** | Zooms the diagram about the middle of the view. |

A fitted diagram is all in view, so the map is not there to cover any of it;
zoom in, or pan away, and it comes back. **×** in its corner puts it away, and
**Canvas ▸ Show map** on the right-click menu brings it back. Like the bar,
this browser remembers which, whatever model is open.

**How far out.** The diagram zooms from 250% down to 25% — or, on a sub-system
too big to be seen whole at 25%, down to where it fits twice over, so **Fit**
always shows all of it. Below 25% the blocks are drawn without their names, and
their outlines and the lines keep the weight they have at 25% however far out
you go, while the arrowheads go on getting smaller with the blocks: a name there
would be a few pixels high, lines drawn to scale would fade to nothing, and what
a view that far out is for is where things are. Only what is in
view, or nearly, is drawn at a time, so a pan or a zoom on a big sub-system has
as much to draw as is on screen rather than all of it. A picture of the diagram
is of all of it, names included, whatever the zoom.

## What it does

Build a compartment model graphically — drag compartments, draw transfers,
edit equations — and it assembles the ODE system, compiles the equations,
integrates them, and charts the results.

```figure run-pipeline
  model  ->  build  ->  solve  ->  results
  blocks     one        in a      chart, table,
  and        derivative Worker    file
  equations  function
```

In more detail:

```
equations (text)
   -> parser        tokenize, AST, C-family precedence
   -> compile       AST -> JavaScript source -> new Function
   -> builder       index-list layout, dependency order, decay/ingrowth terms
   -> solver        ndf or ros23 (stiff) or dp45 (non-stiff)
   -> results       time series, peaks, CSV
```

The blocks a model is made of, and how the diagram draws them:

```figure block-kinds
  [ Compartment ]   solid  — the solver integrates it
  [ Expression  ]   dashed — worked out from the others every step
  ( Parameter   )   a number, or an equation of numbers
  ( Lookup      )   a value that changes with time
  < Source/sink >   where material enters or leaves the model
  { Sub-system  }   a model inside the model
  [ Min / max   ]   remembers what has happened
  < Event       >   an instant, not a value
```

The tabs are views over one model, and those that edit it edit the same object:

| Tab | What it is |
|---|---|
| **Build** | The graph editor. Right-click for everything it can do — the empty-canvas menu adds blocks where you clicked and holds the view settings; a block's menu connects and deletes it. The bar along the top of the canvas has the parts of that menu used most — see [The bar over the diagram](#the-bar-over-the-diagram). **Results**, on that bar, shows the last run on the diagram — each block coloured by what it holds and each line as wide as what it carries, at a time you move along the run: see [A run on the diagram and the grid](#a-run-on-the-diagram-and-the-grid). Drag from a compartment's right edge onto another to connect them; double-click anything to open its settings; right-click a connection for **Straighten**; drag the empty canvas to pan, or drag with the middle button from anywhere — a pan keeps the selection, and a click on the empty canvas clears it; Del to remove. The wheel zooms about wherever the pointer is — a mouse notch by about 7%, a trackpad smoothly, since the two report their scrolling in different units and the difference has to be read off `deltaMode` rather than taken at face value. Anywhere in the tab counts, not only over the canvas itself: there is a frame around it — the panel's padding, the breadcrumb above, the help line below — where a wheel doing nothing would read as a zoom that only works over blocks. Nothing in that tab scrolls, so there is nothing else a wheel there could mean, and a pointer outside the canvas zooms about the nearest point of it. Drag a sub-system onto another to move it in, contents and all. Shift-click, or shift-drag a box over them, to select several blocks — and sub-systems, which are nodes here like any other — at once; they then move together, drop into a sub-system together, and are deleted together, a selected sub-system taking everything inside it after a question. Ctrl/Cmd-A takes everything on the diagram. **Cut** (⌘X) and **Copy** (⌘C) are on every block's menu and on a selection's, and both wait for **Paste** (⌘V), which is on the canvas menu, on a sub-system, and on the block tree's rows — so a copy can be pasted into a different sub-system from the one it was taken from, or into a different model, and a cut moves the blocks there instead. **Copy format** (⌥⌘C) and **Paste format** (⌥⌘V) sit beside them, for how a block looks rather than what it is: a block's colour and shape, a connection's colour, weight and line style, or a sub-system's or a group's colour, taken from one block and put on the selection — one block or several — as far as each can take it, in one step to undo. A colour the block has not set is copied as not set, so the blocks it lands on go back to their kinds' own colours, which follow the theme. A name already used where the copy lands gets a number, and **the connections come along**: a transfer is the arrow between two blocks, so it is copied when both of them are, and left behind when only one is. Every reference *inside* the copy follows the copy — a pasted expression reads the pasted parameter — and every reference *out* of it stays where it pointed. **A sub-system copies as a sub-system**: its own menu has Cut and Copy, and what they carry is its contents — every block in it at every depth, the sub-systems nested in it (empty ones included), and the arrows between them. Several of them, or sub-systems and blocks together, copy as one thing, and the connection rule is read across the whole of it: the arrow between two selected sub-systems comes along, and so does the one from a compartment on the canvas into a sub-system that is coming too. It pastes as a child of wherever you aim it, keeping every name it had, since what it lands in did not exist a moment ago; only its own name gets a number. What moves is the node on the parent's canvas — everything inside is drawn on the sub-system's own canvas and lands looking exactly as it did — and a paste onto a canvas the copy did not come from goes to a clear spot rather than on top of whatever was already there. An end that hangs outside the *view* is marked, and there are three different things it can be. A flow that crosses the model's own boundary gets a dashed cloud — the stock-and-flow convention for what lies beyond it — at whichever end is loose: past the arrowhead where the flow leaves, behind the start where a source term comes in, so the arrow always points the way the material moves. The exception is a source term that carries the **radionuclide dimension**, which wears the standard sign instead, a black trefoil on yellow: the cloud says where the material comes from and the sign says what it is. (The two are alternatives rather than one drawn on the other — a cloud is a wide, flat shape, and a trefoil inside one is a smudge at any size either of them can reasonably be.) **Show ▸ inflow icons** and **▸ outflow icons** turn each direction off separately, both on by default: a model of this kind has an outflow on nearly every compartment and two or three source terms, so the reason to hide the first — the same mark over and over — is not a reason to lose the few that say where the inventory enters. A cloud takes the colour its line was given, so a line styled on the **Appearance** rows is that colour to both its ends; the radiation sign does not, since it is recognised by its colours. And a flow whose far end is a real block in another sub-system gets a **pipe** instead: it has not left the model, it has gone *there*. Each of them is picked up and put down like a block: click to select the connection, drag to place the mark where you want it, right-click for **Straighten** to send it back to where it started. A mark put somewhere is reached from the side of its block that faces it, as a line to a block there would be: a cloud put above a compartment rises from its top. A pipe's place belongs to its canvas: dragging it inside a sub-system leaves the same line on the canvas above as it was, and bending that line leaves the pipe where it is. A pipe carries the name of the block at its far end and where that block lives (`Buffer · in NearField`, `Lake · top level`), points along the flow, and has the boundary it crosses drawn as a bar on the side facing the block on screen; double-click it to go there, with that block selected. **A flux that crosses the model's own boundary is drawn where its block is, and nowhere else**: a source term into a compartment inside `NearField` is on the `NearField` canvas, not on the top level as well pointing at the sub-system node. Such a connection has one end that means anything, so there is one canvas it belongs on — unlike a transfer between two real blocks, which still appears on each canvas that can say something about it. The grid is where they are gathered in one place instead. **Show ▸ Transfer labels** chooses what is written along each line — its `name`, its `rate`, or `none` — and sits beside **▸ Influences** — none, all, or those of the blocks selected, which is the default — the other thing drawn between blocks rather than as one. **Canvas ▸ Show grid** turns the lattice behind the canvas off, **▸ Snap to the grid** turns off landing on it — holding Alt during a drag does the opposite of whatever that setting says, for one placement without changing it — **▸ Show help** turns on the line under the diagram, which costs the diagram the room, and **▸ Show tooltips** turns on what a block, a connection's marks or an influence arrow says when the pointer rests on it; both are off by default. **▸ Show toolbar** puts the bar along the top away, or brings it back, and **▸ Show map** the map in the corner (see [The map of the diagram](#the-map-of-the-diagram)). **Add shape…**, **Save as picture ▸** and **Copy as picture** are the last section: the shapes drawn behind the model, and the diagram written out as SVG, PNG or JPEG or put on the clipboard. |
| **Matrix** | The transfer grid, laid out the way a Jacobian is drawn: **the blocks are on the diagonal and the flows between them are off it**. A cell is what leaves the name on the diagonal along its row and arrives at the name down its column — so the diagonal is a staircase of names and the grid needs no header band, in either direction. Each filled cell carries the elbow that traces its route: above the diagonal it turns down, below it turns up, which is also how a feedback loop shows itself at a glance. **Sub-systems fold**, and **a tile on the diagonal can be dragged along it** to another place among its neighbours, its row and column with it: see below. Everything in it that stands for a block behaves like one: a click selects it, a double-click opens its settings and a right-click opens the menu it has on the diagram, on the diagonal and off it alike. Nothing is made by a click. **The right-click offers what can be done where it lands**: on an empty cell, the transfer between its two blocks — shown refused, with the reason, where the diagram refuses the same line (nothing goes into waste packages, a release does not go straight into a far-field pathway, a pathway has one release, a folded sub-system has no one block to connect); on a transfer, its own menu and another between the same pair, since a pair may hold several and their fluxes add; on a sub-system's tile, folding it and the blocks that can be made inside it; on a folded count, unfolding it or selecting any one of the fluxes it stands for; on the dashed *outside*, an inflow into a block or an outflow from one; and on the margin round the grid, or the band along an open sub-system, a new compartment, far-field pathway, set of waste packages or sub-system there, **Paste**, folding or unfolding every sub-system and group at once, and the zoom. A block, a sub-system or a group on the diagonal, and a transfer off it, wears the colour it was given on the diagram, with its label picked from that colour rather than from the theme — a model of any size is read by its colours as much as by its names, and two views showing it in different colours made this one a separate thing to learn. An open sub-system or group is framed in its colour and lays a tint of it over everything it frames. A far-field pathway sits on the diagonal like any other block. **The world outside the model gets a row and a column of its own**, at the end and outside the hierarchy — its row is what comes in, its column what leaves — and only when something actually crosses that boundary, since an empty pair in every closed model is furniture. It is the one view that puts every source term and every outflow together, the diagram having drawn each of them beside its own block. Built when this tab is opened rather than on every edit, and a selection that moves within one model moves the highlight rather than rebuilding the grid. Only what is on the grid is drawn — the tiles on the diagonal and the squares that hold a flux — and nothing where a square is empty, so a sub-system of hundreds of blocks opened with all its groups is drawn in a fraction of a second; an empty square still says what it is when the pointer rests on it, and its right-click still offers what it can hold. **Every cell is the same square**, so the grid reads as a pattern — the shape a Jacobian is drawn in — rather than as a table whose columns are as wide as their longest rate; what does not fit a square is on its tooltip. A transfer is a tile like the blocks on the diagonal, with its rate over its name; two share a square between them, and only a third makes the square scroll. The **zoom** above the grid — −, the percentage (back to 100%), +, and **Fit** for the whole grid in view — or the wheel, or a pinch, scales it about the pointer, a notch at a time as on the diagram, and the level is remembered in this browser. **Results**, beside the zoom, shows the last run on the grid — each tile coloured by what its block holds and each transfer's square by what it carries: see [A run on the diagram and the grid](#a-run-on-the-diagram-and-the-grid). **Dragging the grid's empty space moves it**, as dragging the diagram's empty canvas does, and the middle button drags it from anywhere; a click on empty space clears the selection. |
| **Index lists** | The model's dimensions. One pane lists them, the other is the one you are editing: its name, what it is defined from, its indices in their order, and — for the radionuclide list — half-lives and decay chains. Everything about a list is made, put in order and unmade here. |
| **Inputs** | Every number the model is given, a row for each, to look over, to type in and to fill from a spreadsheet: see [The inputs in one table](#the-inputs-in-one-table). |
| **Chart** | Results over time, log-log unless the model says otherwise. What is on it is picked in the tree on the left — a box on every block, a box for each index of a block that is opened, the model's endpoints first — and each block is drawn as one thing: a line per nuclide in that nuclide's own colour, with the block's total, in a panel of its own or with the others in one chart. A line above the chart holds the scales, the axes' window, saved axes and what the legend says, and **Views ▾** saves all of it by name; **Find lines…** searches every series across blocks. Drag a rectangle over the chart to zoom, scroll to zoom about the pointer, shift-drag or middle-drag to pan, double-click to go back. Right-click it for the zoom, the drag mode, **Save as picture ▸ SVG · PNG · JPEG**, **Copy as picture**, and the numbers as CSV. See [The chart and the table](#the-chart-and-the-table). |
| **Table** | The same numbers, for reading and copying: picked the same way, beside this tab too, and laid out **over time** — at every output time or at the times you type — as **peaks**, a row of numbers per series, or as a **pivot**, nuclides down and objects or blocks across. **Copy** puts all of it on the clipboard for a spreadsheet. Built when this tab is opened rather than on every run, and two thousand rows at a time with a button for the next two thousand: a run may hold a hundred thousand output times, and a row of the table is a DOM element per column. The CSV export is not bounded by that — it streams the whole run. Right-click it for the table as it stands **as CSV**, for its series **as HDF5**, or to **Open in the Data Browser**; every other file the run can make is in **Save…**. See [Saving the results](#saving-the-results). |
| **App designer** | A page of controls and results over the model, for somebody who does not need the editor: laid out here, and run from here. See [Apps on a model](#apps-on-a-model). |
| **JSON** | The project file itself, or its blocks filed by sub-system. |
| **Generated code** | Two views of what the builder made. *Derivative code* is the function compiled from the equations — in the three passes it runs as: what reads neither the clock nor the state, worked out once when the model is built; what reads only the clock, once per instant; and the rest, on every call. **Copy**, beside the two views, puts all of that code on the clipboard, and says how many lines it was; it is grey until the model has been run in the browser, a run solved by an engine on this machine having no code of the page's to show. *Jacobian* is the matrix of its partial derivatives, drawn as its sparsity pattern and checked against finite differences — see [Looking at the Jacobian](#looking-at-the-jacobian). |
| **Help** | This file, and `INTERNALS.md`, read here — with a table of contents down the side, and a box that finds words in both (see [Reading it in the Help tab](#reading-it-in-the-help-tab)). Set apart from the others because it is not a view of the model. |

### The left panel

The left panel is the only panel, and it holds three things in a column:
**Model** (the name and description, which are what the header shows, and
the author), **Simulation**, and below them the **tree of the model** with the
**Information** view of whatever is selected.

**Who wrote it, and when.** Under the description, **Author** is who wrote the
model — a name, a team, an organisation — saved in the file as `author`. The
line under it says when the model was made and when it was last saved, which the
file keeps as `created` and `saved` (ISO 8601 times, UTC): **New** dates a
model when it is made, and every save of the model — JSON, ZIP, gzip, or with
its results — stamps `saved`, and `created` too for a model that has none,
which is then dated by that save. Neither is an edit: nothing
runs again, the Save button does not light up, an undo leaves them as they
are, and the version report does not count two saves of the same model as two
versions. An export to another tool's format is not a save and is not stamped.

It is one panel, not two. Splitting the blocks across a list on the left and a
tree on the right puts them in two places at once, in two orders, in two columns
competing for the width of the window, and the middle of the window gets what is
left. One column, and the diagram, the chart and the table each keep those three
hundred pixels.

**Model and Simulation start folded, and the room goes to the tree.** They are
two short forms read once and changed rarely; the tree is the model. Open they
are capped at a share of the panel's height however much is in them, and a rule
under them marks where the settings end and the model begins. The divider below
splits what is left between the tree and the Information view.

**A value is edited in the block's settings window** — from **Edit…** in the
Information title bar, or by double-clicking the block on the diagram, in the
tree, or on its name in the Information view — or on the **Inputs** tab, where
the model's values stand in one table.

**The tree and the Information view divide the height between them.** Drag the
line between them to give one more room and the other less — the handle is the
only control needed, since the two share all the space and there is no third
arrangement where one is shorter without the other being taller. Double-click
it to even them up, or use the arrow keys with it focused. The share is a
proportion rather than a height, so it survives the window being resized.

Each pane scrolls inside its own share, and the panel as a whole does not. That
is the point of the arrangement: with a model of any size the tree is hundreds
of rows long, and a panel that scrolled meant reading a block's equation and
then losing it to reach the next block in the tree.

**Information can have a window of its own.** The button at the right-hand
end of its title bar, after the (i) — a box with an arrow leaving it — takes
the view out of the panel into a window
that floats over the page. Drag it by its title bar and pull its bottom-right
corner to size it; while it is out, the tree has the whole height of the panel.
It goes on following the selection, and its buttons go with it into the
window's title bar. It stays open when another model is opened. The button
where a window has its ×, the same box with the arrow coming back into it,
puts it back, as does Escape with the keyboard in it.
Unlike the panel's widths, the window is remembered in this browser: where it
was, how big, and whether it was out.

**The panel is resizable, and folds away.** A grip runs down its inside edge:
drag it to take width from the middle or give it back,
double-click it for the panel's usual width, or focus it and use the arrow keys
(a step of 16 pixels, 72 with Page Up and Page Down, *Home* and *End* for the
extremes). The small chevron at the top of the grip folds the panel away
altogether — for a wide diagram, a wide table, or a chart with a long legend —
and it stays where it is when the panel goes, so it is also the way back.

Its width is in pixels rather than a proportion, unlike the divider inside it:
a panel sized to fit the names in it should stay that wide when the window
changes and let the middle take the difference. What the middle never loses is
360 pixels — the panel cannot squeeze it out — and a window that
becomes too narrow for the width you chose squeezes the panel instead,
giving it back when it widens again. None of it is remembered across a
reload, which is true of the theme, the tab and the panel's divider too.

**There is no property form in the panel.** In a column of 310 pixels it would be a
second editor of the same block beside its settings window, and would leave the two
halves anyone actually navigates by sharing whatever is underneath it. Editing
is the window's job: **Edit…** in the Information title bar opens it, and so does
double-clicking the block — on the diagram, in the tree, or on the name at the
top of the Information view itself, so the gesture means the same thing
wherever the block is in front of you. A sub-system has no settings — it is a
place, not a quantity — so **Open** takes its place, and double-clicking its
name goes inside. With nothing selected there is no button at all: the model
has no dialog — its fields *are* the left panel, which is on screen the whole
time — and a door to a room you are already standing in is worse than no door.

**The filter is behind a disclosure.** The kind filter is a chip for every kind of
block there is, which in this column wraps to five rows: above the tree, which is
the main thing in the panel, that is room for as many rows of what it
searches.
Closed it is one line saying what is filtered and how much it leaves —
`Compartments · 4 of 20` — and opened it is the chips.

### Writing an equation

Every field that holds one completes what you are
typing: the blocks you can name from where you are standing, and the function
library with its signatures. It opens on its own once a word is started;
Ctrl-Space opens it against whatever is under the caret, including nothing, for
when the question is *what is available* rather than *finish this*. Up and
down move, Enter or Tab takes one, Escape dismisses it. A function arrives with
its parentheses and the caret inside them, and one that takes no arguments —
`time`, `pi` — arrives bare, since that is how the parser accepts it. A lookup
table that is read at an argument arrives as the call it has to be, `Q_gw()`,
because such a table has no value of its own to refer to.

The list is scoped the way the equation is. Inside a sub-system its own `Kd`
is offered as `Kd` and every other one as a full path, and what is inserted is
guaranteed to resolve back to the block that was shown — over the four real
`.eco` models this tool is checked against, all 16,291 references those files
actually contain can be produced this way. The one case that is *not* offered is a root block
shadowed by a local one of the same name: the format writes both as `Kd`, the
nearer wins on the way back in, and offering it would quietly bind the wrong
one. The line under the list says what the highlighted row is — a block's kind,
dimensions, unit and comment; a function's signature, category and what it
does, taken from the function metadata a project file carries.

Inside `[ ]` it completes **index names** instead, which is the half nobody
can type from memory: `[F.18:00_51_FORSMARK]`, `[_Ra-226]`. The bracket alone
is enough to open it. It offers every index of every dimension the block has,
not only the one this bracket sits in, because a bracket is resolved by name
rather than by position — and 200 of the 506 two-bracket references in these
files are written in the order the *other* dimension would suggest. Each row
says which list its index belongs to.

**The box opens while you type in it.** An equation's box is one line, like
the fields around it, until it has the keyboard. Then it opens over the window
to show the whole equation — wider first, as far as the panel it is in allows,
then over as many lines as the equation takes — and closes when you leave it.
Nothing else in the window moves, and neither does the line the box showed: a
click puts the caret on the character clicked, and a double-click selects the
word under it. In a grid of values per index the box opens across the columns
beside it, so an equation in a narrow column is read on one line where it fits.
An equation is one line however many it is shown on, so the lines break
wherever one is full, and **Home** and **End** go to the start and the end of
the whole equation — with **Shift**, they select to it. ↓ moves down a line,
and at the end of the equation, or in one shown on a single line, it opens the
list. **Enter** keeps what you typed, as leaving the box does; a line break
is no part of an equation, so one in pasted text becomes a space. An empty box
in a per-index grid shows the value it inherits, greyed, and opens to show all
of that too.

**Under the box is the equation as it is read**, set as mathematics and drawn
again at every key. One line of text leaves things to know by heart: in
`a / b * c` only *b* is divided by, in `a / (b * c)` both are, `-x^2` is minus
the square, and `2^3^2` is the square of 2^3. Set, each of them is seen while it
is typed, and each row of a brace is one case of an `if`. The line is there
where there is something of the kind to show, a division, a power, a root or a
condition, and not under a number, a name or a plain sum. While an equation is
half typed, what could be read last stays, paler; a name that is no block's is
red in it, as it is in the box. Under a box that has opened over the window it
goes along, and lies over the window with it. **as typed** in the Information
view turns it off, here as there.

**The equation is in colour.** A block's name is in the colour of its kind,
the hue its box has on the diagram: a compartment green, a parameter amber, an
expression violet, a lookup table olive, and any other block teal. Functions
are blue, index names and units in brackets slate, and operators and brackets
grey; a number keeps the colour of the text. A name the check would refuse —
one the model has not got, a block naming itself, a block that is switched off
— is red with a wavy line under it, and it is the name the message under the
box gives. In a block the run leaves out nothing is marked. The value a row of
a per-index grid inherits from the block is all grey.

### The tree

Its spine is the sub-systems, nested the way their names are:
that is how a model of any size is actually organised, and in one of the real
ones a bare name settles nothing — one assessment model has 1,298 blocks in 55
sub-systems, and several of them are called `Kd`. Each sub-system says how many
blocks are inside it in all; clicking one shows it on the diagram (the
disclosure arrow opens it without going there), and the one the canvas is
currently showing is marked. A block carries a small icon of the shape the
diagram draws it with, in the same colour, so its kind is legible without a
heading over it — and clicking a block on the canvas opens the tree down to it.
Arrow keys walk it: down and up between rows, right to open a sub-system or
step into it, left to close it or step back out. **Group by type** — beside
**All kinds** above the tree, since the two are a pair, one saying what is in
the list and the other how it is arranged — files each sub-system's blocks
under a heading per kind, which is worth having when one holds hundreds;
**Expand all** and **Collapse**, over the tree itself, do what they say. Beside
the Chart and the Table a **☆** follows them, which shows only the endpoints
(see [Picking from the tree](#picking-from-the-tree)).

**The three Add tabs**, on the top edge of the tree at its right, add a
compartment, an expression or a parameter to whichever sub-system the diagram is
showing, and select it, so its settings are one click away. Each is the block's
own symbol and nothing else — the rounded box a compartment is drawn as, that
box with an equals sign for an expression, the hexagon for a parameter — which
is the same glyph on the row it will appear as, and the same shape the diagram
draws.

**A block that looks like a compartment and is not says so.** Five kinds wear
the rounded box — a compartment, an expression, the two reductions and a
function — and on the canvas each carries a name and a dimension line and
nothing else, so what tells them apart is the fill colour and only that. The
four that are not compartments therefore carry their own mark in the corner:
an equals sign, a funnel, a plus, a pair of brackets. The compartment stays
bare, and that is the rule rather than an omission — the shape's plain reading
is *a compartment*, so a mark means *this looks like one and is not*, and
marking all five would leave the mark saying nothing. The same marks appear on
a far-field path, a waste package, the three blocks that remember and a
transport, each of which shares its shape with something else. **Add** at the head of the row says what the three of them do, so none of
them has to say it again. Three, and not every kind: those are what a model is
mostly made of, and the rest are a right-click on the canvas away, where they
can be put somewhere on purpose. The canvas menu is still the way to add one
*at a point*; this is for when the panel is what you are looking at — reading
the tree, or working on the chart with the diagram behind it — and the
alternative is to go to the Build tab, find empty canvas, and right-click it.
A block added inside a sub-system says so, since the tree lists every
sub-system's blocks together.

**Ungrouped, the blocks are in name order**, ignoring case, so `Well` and
`wellVolume` sort together rather than a capital letter putting them in
different halves of the list. With the headings on they go kind by kind
instead — that is what the headings are cut from — and by name inside each. A
block's kind is on it either way, as the icon of the shape the diagram draws
it with.

**With the Chart or the Table tab in view, a row's menu opens with it.** *Add
to chart* puts the block's series beside what is already drawn; *Show in chart*
shows them and nothing else — and on the Table tab the same pair reads *Add to
table* and *Show in table*, since the two views draw the same choice of series. A block is not a series — an indexed one is a line
per index, so `Dose` on a four-nuclide model is four lines and all four go — and
a sub-system stands for everything inside it at any depth. This is the way to
reach one block you are looking at in the tree, as the box on its row is (see
[Picking from the tree](#picking-from-the-tree)). The
two items are there only while one of those two tabs is in view, since on the
Build tab there is neither to add to.

**Clicking the empty space below the rows selects the model**, which is what
pointing at no block means. The Information view then describes the whole model
— what it holds, at every depth, by kind — rather than going on describing a
block the pointer has just been moved away from. Right-clicking that space
offers to paste into the top level, for the same reason.

Adding keeps the lines already drawn, and keeps their order, so a block joining
the chart does not restyle what was on it. A chart holds so many lines before
the colours and dashes run out; past that it says how many would not fit rather
than dropping them quietly.

**It is not a read-only list.** A right-click on a row opens the diagram's own
menu — the whole of it, not a smaller version: connect this compartment to
that one, move an end of a transfer, add a source term, move into a
sub-system, open or rename or dissolve one, delete. There is one menu for a
block and it lives with the diagram, so what a right-click does does not
depend on which panel you found the block in. The same menu is on every
reference in the Information view, since a name in an equation is a block like
any other.

Several rows can be selected at once, with the conventions a list has rather
than the diagram's: click replaces, **shift**-click takes everything between
the last row clicked and this one, and **Ctrl/Cmd**-click adds or removes one.
Shift with an arrow key extends as it goes. The selection is the same
selection the diagram holds, so it is marked in both places at once, and
**Del** and Escape do here what they do there. Right-clicking a member of a
group gives the group's menu — move all of them, delete all of them — and
right-clicking anything else selects that one first, so the menu's title
always names what the menu is about. A sub-system's row joins in under either
modifier, and a range that runs across one takes it: the rows between two rows
are what "between" means here, and what a range has caught is highlighted
before anything acts on it.

**Rows can be dragged.** Drop a block on a sub-system to move it in, on the
top-level row to move it back out. That second half is the one a diagram
cannot offer: on the canvas you can drop a block onto a container, but there
is nothing to drop it on to take it out again. A drop takes the whole
selection when what you dragged was part of it. Where the blocks were drawn is
forgotten, as with a drop on the canvas — coordinates on the diagram they left
mean nothing on the one they arrive at — so they are laid out among their new
neighbours. A sub-system can be dragged too, onto another
sub-system or onto the top-level row. That the format has no place for a
sub-system to *be* is what makes it work rather than what stops it: a
sub-system is the dotted path its blocks wear, so moving one is renaming that
path, and every block inside it, every sub-system nested in it and every
reference to any of them follow the same way they follow a rename. The one drop
it refuses is into itself or into something inside it — nothing can end up
inside itself, and the row does not light up.

### What a block is called, and what it comes to

**Shown as.** A block's name is an identifier — equations refer to it — and
this domain is written in notation identifiers cannot hold. So a block may
carry a **symbol**, set under *Appearance* in its settings, which is what it
is called on screen while the name goes on being what it is called in an
equation:
`<sup>14</sup>C` draws as <sup>14</sup>C and `k<sub>d</sub>` as k<sub>d</sub>.
`<sup> <sub> <b> <i>` are understood and nest; everything else is literal text,
and a symbol that will not parse is shown as written rather than swallowed. It
is parsed into runs and built as elements — never `innerHTML` — because a
project file is a thing people send each other. On the diagram the same runs
become one `<tspan>` each, which is what a superscript is in SVG.

This guide is written in the same notation, which is why the reference tables
below say T<sub>w</sub> and K<sub>d,f</sub> rather than spelling their tags out.

Where the symbol goes depends on how the block is being read. A box on the
diagram is read at a glance, so it carries the symbol alone. A list is read by
name — the block tree, the matrix's diagonal, the Information view's title —
and there the **name comes first with the symbol in brackets after it**:
`Water (H₂O)`. The name is what an equation, the search box and the problem
strip call the block, so it is the thing you look a row up by; the symbol says
what the diagram will show.

**Constant, or something that moves.** The Information view answers it on a row
of its own: *Over time — Constant*, or *Varies — it reads Water, which the
solver integrates*, with the block that moves as a link. It is not a question
you can answer by looking — except of a parameter, which is a constant by
definition and says so at the top of the card, so that row is not drawn for
one. Nor is *At the start*: a parameter's value is printed two lines above, and
it is the same number at every instant. `Kd * rho / porosity` is three
parameters and never changes; `Kd * Water` is the same shape and changes at
every step; and a block four references away from a compartment looks like
arithmetic all the way down. The reason names the *nearest* thing that moves
rather than the whole chain — `A reads B, which reads C, which the solver
integrates` is a sentence nobody finishes, and B's own row says the rest.

The rule is the engine's: a compartment is the state being integrated, a
far-field pathway's release comes out of that state, a table is read at the clock,
and the blocks that remember are functions of history. Everything else is
constant when it reads no clock and everything it reads is constant too — which
is exactly the rule deciding what an [initial condition may
read](#what-an-initial-condition-may-read), and the two are run side by side
over every bundled example and required to agree.

**Which indices differ.** For an indexed block the Information view says what
it is indexed by and how many combinations that is — and, when any of them hold
something of their own, **which ones and what**: `I-129 · Mire — initial 1e12`,
`Cs-137 — abs. tol. 1e-6`, `I-129 · Lake — floor may go negative`. Across every
per-index key, not only the block's own value, so an index that differs solely
in its tolerance or its floor is not an index that looks the same as the rest.
A value held for an index that is switched off is marked **off** and counted
apart — `2 combinations, 1 set, 2 set for indices switched off` — since no run
reads it.
It is the thing you go looking for in the settings dialog, and finding it by
opening the grid and reading down it means — on a model whose nuclide list is
fifty long — passing forty-nine rows that say nothing.

**What the equation comes to.** Under every equation box in the settings dialog
is a line saying what that equation works out to **at the start of the run** —
`= 3000 Bq` under `Conc * Volume`, `= 0.1 1/year` under a rate, `= 0.0017 to
0.05 over 3 indices` under a sorption coefficient that is a table of its own.
The blocks with no equation box — a table, the two reductions, a far-field pathway,
a parameter, and the flux of a release, which the path works out rather than
anyone typing it — get a row of their own saying the same thing. The
Information view carries the number for the block itself, on a row between what
defines it and what it is measured in, so the three read in order: *this is the
equation, this is what it comes to, this is what that number is*. The number
comes when it is known, which on a large model is a
moment after an edit rather than during it.

It is the answer to the question the box itself raises. An initial inventory
written as `Total_inventory * Leaching_fraction` is two names and an operator
until something says it is 3.2e9 Bq; a rate that reads `k_out * (1 - Retention)`
could be anything until it says `0` and you find the parameter nobody filled in.

**A block in a real model is rarely one number** — the median imported block
carries 39, one per nuclide or per region — so there are three ways to read
them, each for a different question. The line under the box gives the range and
how many indices it covers. **Values per index** in the same dialog gains a
column, *at the start*, so each row reads *this is what I wrote here, this is
what it comes to* — and a table, whose row is a whole list of points rather
than a value, gets it on the line that summarises the table instead. Two kinds
of row do without: a far-field pathway's, which already carries a column per
chemistry term, and any block indexed by the scenarios, where one scenario is
live and every row would show that one's value. And
the Information view lists them: up to eight are simply there, more are behind
**show all 53**, and a block with hundreds arrives fifty at a time with **load
50 more of 1134** at the end of the list.

Nothing is hidden for being strange: `infinite at all 3 indices` is what a model
that divides by a compartment starting at zero *says*, `not a number` is what
dividing nothing by it says, and half the imported projects say one or the other
somewhere. What has no answer is a model that will not build, and there the
line goes quiet rather than repeating what the problem strip already says.

**What would stop a run is said before one.** The same pass follows every value
that is not a number back to the block that makes it, and one the run reads is
a warning *at the start of a run* in the problem strip, with a mark on the block:
*Comes to NaN at the start at Radionuclides=Cs-137 (and 1 more of its indices):
Waste/(V\*N_cracked) comes to 0/0, with Waste = 0, V = 2 and N_cracked = 0. The
run reads it, through the transfer Diffusion, so it will stop at its first
step.* A compartment whose initial value is not a number is said the same way,
since a run cannot start from it. One the run comes to later, or only compares
with the clock — the rate packages fail at once they have begun to, the last
time an event can happen — lets it start, and the warning says that and that
what depends on it is not to be relied on. A setting that may be without an end
is not warned about where it is infinite: a Peclet number or a depth into the
matrix of `1/0`, or a time that never comes. The ones only results read do the
run no harm and are common — a landscape model has a concentration for every
object not there yet, the volume of each still zero — so they share one row in
the strip, naming them, carry no marks, and each block's own settings say what
makes it.
Once a run has failed on one, the strip says it once, in the run's words.

**What it costs.** One evaluation of the whole model, which is the same first
step a run takes: a tenth of a millisecond. *Building* the model to do it is the
expensive half — measured in the browser, the whole thing takes a millisecond or
two on the bundled examples, about 100 ms on a model of 1,141 blocks and 2.4 s
on a landscape model of 4,278 — so it is done in a worker of its own, beside
the page rather than on it, a moment after the edit rather than during it: the
page does not stop while a large model builds. A model that turns out to cost
more than 3 s is measured once, said so, and then left alone, since building it
again after every edit would keep a core busy for a line under a box. On one of those the line shows what it worked out and goes quiet at your
next edit rather than showing a number that is no longer true; the table's first
row after a run is the same number.

### Selecting blocks

**Selecting a sub-system.** A sub-system is a block like any other, and
clicking one on the diagram says so: the Information view gives its name and
lists what is inside it by kind, the sub-systems within it, and — the question
you actually have about a part of a model — **what crosses its edge**, as the
connections flowing in and out. **Open**, in the view's title bar, goes inside.

**Selecting several.** Shift-click blocks on the diagram to add them to the
selection, or hold shift and drag a box over them — touching one is enough to
catch it, since a box that has to enclose a block turns picking six out of a
crowded diagram into an exercise in aim. Ctrl/Cmd-A takes everything on the
current diagram, Escape drops it. The foot of the left panel says how many are
selected and which of them the Information view is showing; the tree and the diagram
both mark every member and give that one a full-strength ring while the rest are
softened, so the question "which of these am I reading" is answered wherever
you happen to be looking. Dragging any member moves the whole group. Deleting a
selection is one edit, which is what lets two blocks that read each other go
together though neither could go alone; anything still used from *outside* the
selection stops the whole delete rather than half of it.

**Sub-systems are part of a selection.** A sub-system is a node on the canvas
and a row in the tree, so it is one of the things a selection holds: shift-click
one, sweep the box across it, Ctrl/Cmd-A on a diagram made of them, as the top
level of a nested model mostly is. In
the tree a plain click on a sub-system *opens* it, since that is what a
click on a row in a tree means; Ctrl/Cmd- or shift-click is what picks it out.

What a group is then asked to do says which part of the group it is about, since
a selection holding both kinds cannot honestly be called blocks. **Cut** and
**Copy** take blocks and sub-systems together. **Move ▸** takes both, and moving a
sub-system is renaming the path its blocks wear: everything inside follows,
and so does every reference to it. The targets it offers leave out the ones a
sub-system in the selection cannot go into — itself, and anything inside it —
and when that leaves nowhere the item says so instead of opening onto a
submenu of greyed lines. **Delete** takes
each sub-system with everything inside it, as one edit with the blocks beside
them, and it is the one delete here that asks first: a container stands for
more than you can see, even with **Undo** behind it. Its own menu has the same
thing as **Delete, and everything in it**, next to the **Dissolve** that keeps
them.

**A selection can reach further than the canvas.** The diagram shows one
sub-system at a time, and a selection built in the tree can hold blocks from
several of them. So *adding* to a selection does not bring the canvas along —
jumping to whichever row was clicked last would take the view away from the rest
of the group — and the foot of the left panel says how many are somewhere else:
*3 blocks and 1 sub-system selected · 3 elsewhere*. It is under the Information
card rather than over the tree, where it would push both down the moment a
second block was picked; at the foot it is a status line, which is what it is,
and it is not there at all while nothing is selected. Cut, Copy and Delete act
on all of them, wherever they happen to be drawn.

**What a selected block looks like.** A ring outside it, in the accent colour,
rather than its own outline repainted. That outline is part of what a block is
— solid for a compartment, dashed for everything algebraic — and a thick accent
stroke through it would leave a selected block no longer saying what kind of
block it is. The ring is two strokes of the block's own path drawn *behind* it: since
the fill is opaque, only their outer halves survive, so a wide faint one
becomes a soft aura and a narrow solid one a crisp edge. It costs no geometry
and it is exact for every shape there is — the hexagon and the diamond get a
concentric echo, not a bounding box.

Tab walks the blocks and gives the one it reaches the same ring, dashed — here,
but not chosen, since tabbing does not select. Nothing else marks focus: a
Chromium browser focuses an element carrying a `tabindex` when you *click* it
and then draws its own ring around the bounding box, a hard-cornered rectangle
outside the shape, so that is suppressed.

The resize grips sit on the shape's own corner rather than on the corner of its
box, which on a diamond are a quarter of the block apart. A compartment gets
two of them, at the bottom and the bottom-right corner: the middle of its right
edge belongs to the connect port, and a grip there would lie over that port and
take its clicks, so that the one control for drawing a transfer could not be
reached at its own centre while the block is selected. The corner grip changes
the width too.

### Finding a block

Type in the search box and the tree below narrows to what
matches, opening whatever still holds a match; the diagram dims everything else and rings the matches in amber. A
plain query matches anywhere in the name and ignores case, so `soil` finds
`Soil`, `Soil_Water` and `kSoil`. Add `*` (any run) or `?` (one character) and
it becomes a pattern over the *whole* name, so `*_out` finds names ending that
way and nothing else. Everything else is a literal — `S.il` matches a name
with a dot in it, not `Soil`. The chips under the box limit the search to
particular kinds of block, and several add up; a kind the model has none of is
greyed out. **Clear** or Escape resets both. What the search opens can be
closed again — by a row's arrow, the arrow keys or **Collapse**, with
**Expand all** to open everything — so the sub-systems already looked through
are out of the way. A fold closed during a search stays closed while the search
is narrowed, and opens again if the search finds something in it that was not
there when it was closed. These folds are the search's own: clearing it brings
the tree back folded as it was. The filter is a way of looking at
the model rather than part of it, so it is not saved with the project — and
neither is which sub-systems are open. A search that matches thousands of
blocks draws the first 600 and says how many more there are, because on a model
the size of the largest assessment model a single letter matches 2,875 of them.

### The Information view

At the foot of the left panel, a reading view of the selected block, which writes
each reference as a link that moves the selection: the block's name and kind, the sub-system it is in, its comment, and **its
equation with every block it names rendered as a link you can click to go
there**. Double-clicking the name at the top opens the block's settings, the
same as double-clicking it anywhere else. A compartment — and a far-field
pathway or a set of waste packages — lists **what flows into it and what flows
out of it**, each flux a link with the block at its other end, or the world
outside the model. Under that, *Uses* and *Used by*: what it reads and what
reads it, each one named, typed, given its unit and summarised — `Kd` on its
own says nothing, `Kd · parameter · 0.01` says whether it is the one you meant.
The fluxes listed above are not named again under *Used by*. A list longer than
twelve names its first twelve and says how many more there are, and **show
all** names every one — **show fewer** puts it back, and the view stays where
it was scrolled. Following a link changes the selection
everywhere, so the diagram and the tree move with you, and
**←** / **→** in its title bar walk back and forward through where you have
been. The tree scrolls to a selection made *elsewhere* — a click on the
diagram, a link followed here — and stays where it was for one made in the
tree itself, so a row far down the list can be clicked and then double-clicked
without the list jumping back to its head between the two.

**Equations are set as mathematics**, as a report prints them: a division has a
bar, a power is raised, a root is under its sign, and an `if` is a brace with a
row for each case. Nothing is worked out or rearranged; only the brackets that
the picture makes needless are left out. A block in one is its **symbol** where
it has one, and otherwise its name: `Kd_soil` is a *K* with *d* and *soil* below
it, `rho_b` a *ρ* with a *b*, and a name that is a word, such as `flush_rate`,
stays a word. After that comes the index the block is read at: *i* for the
nuclides in every equation of the model, a letter of its own for each other
list, and an index pinned in brackets by its name. What the letters stand for is
said under the last equation. Each name is a link here as well, for the mouse
and for the keyboard, and a right-click on it opens that block's menu.

**Two of them nobody typed.** A transfer has its **Flux**: its rate times what
its source holds, or times the part of that which is free to move where a
solubility limit or a sorption says so. And a compartment has its **Rate of
change**, which is the equation the solver integrates: what each inflow and
transfer brings, what each transfer takes, the dy/dt term, and decay with what
grows in from its parents. A rate short enough is written out there; a longer
one stands by the transfer's name, with what that is below. A compartment with
more than twelve terms keeps them behind **show all 17 terms**. Blocks the run
leaves out have no part in it.

At the end of the first equation's label is **as typed**, which shows them the
way they are typed — with a block's symbol for its name, so that
`1 + Kd * rho / theta` reads `1 + k_d * ρ / theta` — and then **as
mathematics**, which puts them back. The browser remembers which. **copy**, or a
right-click on the equation, gives it as LaTeX, as MathML — which a web page
takes, and Word when it is pasted as text — or as it is typed; a rate of
change that names its transfers can be copied with their rates below it. An
equation too long for the view is wrapped at its signs, a wide fraction is set
in smaller print, and one wider than that is moved sideways in its row.
**Information can have a window of its own**, above, gives it more room.

In the lists a reference is labelled with the block's symbol too, and a block
with no symbol keeps the identifier exactly as the equation spells it — a path
written as a path stays one. The name it answers to is in the tooltip, and on
its own page as *Named*. This is the reading view; the equation's **box** in a
block's settings still shows the text you typed, because that is the text you
are editing.

It is drawn as a card — its own outline, its own surface, a titled bar with its
own controls — because everything else in that column *edits* the model and
this one reads it: nothing in it should be mistaken for a field to type in. The
card collapses to its bar if you would rather not have it.

**With nothing selected it describes the model.** The panel is not idle then —
it is the only view that can say what the *whole* file is, which is the first
thing anyone wants from one they have just opened: its name and description,
who wrote it, how many blocks it holds and how they split across sub-systems, how many
**states** the solver will integrate (one per compartment per index
combination, plus one per running mean), the **index lists** with the size of
each, and the run settings — time span, output points and spacing, solver, and
the two tolerances. All of it is on one card, rather than split across a
properties dialog for the name and description and a settings dialog for the
run: the reading half sits with the rest of the reading, and the editing stays
where the editing is — the left panel, which never
leaves the screen, so this card has no *Edit…* of its own. Double-clicking the
model's name puts the caret in the field that spells it, the same as clicking
the name in the window header and exactly as double-clicking a block's name
opens the block. Each index list is a link to it on the *Index lists* tab,
each sub-system a link to it on the diagram, and a model whose units do not
add up says so with a link to the first block at fault, and **show all** lists
every one of them. Everything on it is
worked out from the model rather than from the last run, so it says the same
thing before the first simulation as after it.

### Unit checking

An equation is worked out in units and compared with the
unit its block claims, and a mismatch is a **warning** on the field and in the
Information view — never an error. The engine treats units as labels, so a
model with a mismatch still runs and gives the numbers its equations give;
what they may not be is the quantity the label says. The rules are the ordinary
ones: `*` and `/` combine, `+` and `-` must agree
except that a dimensionless side is absorbed, an exponent must be constant, a
comparison is dimensionless, `min`/`max`/`if` need their arguments to agree,
`sqrt` halves, `time` is the simulation's time unit — and the two odd targets,
a flux checked against `1/<time>` or `<donor>/<time>` and a delay time against
the time unit.

It stays quiet unless it is sure. A bare number never complains (a number has
no unit), an equation naming one block without a unit produces no verdict at
all, and a power it cannot follow — `D^k` — is left alone rather than called
wrong. On the 12,205 blocks in the real files here that comes to 178 warnings,
about 1.5%, and reading them they are the sort of thing worth knowing:
`Expected_dose_core_drilling_*` works out as `Sv*year` against a declared `Sv`.
The unit reader handles what modellers actually type — `year^-1`, `m year^-1`,
`kg/(m^2*year)`, `Sv/year per Bq/m3`, `m2`, `Sv/y`, `[-]` — and refuses rather
than guesses at the one thing it cannot represent (`m^(1/3)`). It never
converts: `m` and `cm` are different units here, because nothing in this tool
multiplies by a conversion factor and quietly accepting one for the other would
be worse than saying nothing.

A constant written into an equation is what it finds most often: a bulk density
and a porosity as `1500` and `0.3` inside a retardation factor, a lake volume as
`1e4`. Made parameters with a unit, the numbers are the same and the model says
what they mean.

### What a block's settings hold

The Information view says what a block *is*. Everything it can be given is in its
settings, a window of its own: its name and unit, the equation or value that defines
it, which sub-system holds it, what it is indexed by, the grid of values per index,
colour, shape, size, comment, and the per-kind options (a
compartment's non-negativity and decay flags, a lookup's interpolation and
whether it repeats, a recorder's reset and stop triggers). Double-clicking the
block opens it, on the diagram or in the tree, as do **Edit…** in the title bar of
the Information view and **Settings…** in the right-click menu; Escape or its **×**
closes it. It edits the model live — the diagram and the run behind it follow
each edit, and a rename retitles the window rather than orphaning it. See
[Settings windows](#settings-windows).

**The title carries both names.** A block shown as something else is titled
`Water (H₂O)` — the name the model is written in, and in brackets after it what
the diagram calls it. A dialog titled only with the symbol would be one you
could not find the block from.

**What sits where.** The dialog is two columns, so the first two cells are the
best real estate in it, and they hold **Name** and **Unit** — what the block is
called and what it is measured in, which is the pair you read a block by. Below
those comes what defines it, then the per-kind options. A compartment's
defaults — the **initial inventory**, the **absolute tolerance** the solver
is allowed on it, and the **dy/dt term** if it has one — share one cell, one
under the other, because they are one answer about one compartment and the
per-index grid below sets them in adjacent columns. Five rows further down
among the flags, nothing would connect the two. **Enabled** is last,
just above *Appearance*: it is the one answer that is about the whole block
rather than about any field of it, and in the middle of the form it would read as
a property of whatever it stood beside. *Shown as* is inside
*Appearance* with colour, shape and size, because what a block is called on
screen is one of the things that panel is for; the cell beside the name is a
lot of room for a field most models never set.

Two kinds of block have a value too big for a row of the left panel, which says what
it is: `12 points, 0 to 1e4` of a lookup table, and of an aggregate the names of what
it combines. Their editors — one x, y pair per line, one block name per line — are in
the window, where there is room for the 4,000-point tables and 40-block aggregates the
real files contain.

The equation language is the one those project files use: `+ - * / ^`, the
array-language `~=`, `.*`, `./`, `.^`, a ternary `? :`, and ~50 functions
(`if`, `min`, `max`, `sum`, `mean`, `erf`, `log`, `mod`, `rem`, the trig
family, `time`). Precedence follows the C family, with `^` left-associative —
`2^3^2` is 64.

## The keys

Every key the application answers to, in one list, place by place; the
sections named say more about each place. **⌘** is the Command key of a Mac,
and Ctrl does the same on Windows and Linux; **⇧** is Shift; and **Alt** is a
Mac's Option key, **⌥** in its menus. A key pressed while a box is being typed
in is the box's own, except where the list says otherwise. To a screen reader
every control has a name, and a box in a table of values per index is named by
its row and its column, as *I-129: value*.

**Anywhere**

| Key | What it does |
|---|---|
| **⌘Enter** | Runs the model, wherever the keyboard is, and with what is being typed. A row, a name or a suggestion it is on is left alone. While a dialog is open it is the dialog's: see the windows below. |
| **⌘K** | Opens [the command box](#the-command-box): anything by name, from a box being typed in as well. |
| **⌘S** | Saves the model back to the file it came from, with what is being typed. **⇧⌘S** asks where to put it. |
| **⌘Z** | Takes back the last edit, and **⇧⌘Z**, or **⌘Y**, puts it back. In a box being typed in they are the box's own undo and redo. See [Undo and redo](#undo-and-redo). |
| **Esc** | Closes what is in front: a menu, a list of suggestions, an (i) panel, a settings window. During a drag it gives the drag up, and what was being moved goes back. A use for it where the keyboard is, as in a search box or on a row that is selected, comes first. |
| **Enter** | In a box of one line: keeps what was typed, as leaving the box does, and stays in it. |

Both ⌘Enter and ⌘S take in what is being typed first, as leaving the box does, and the
keyboard stays in the box. A number that cannot be used, and so is put back or
brought inside its bounds, is selected there and nothing is run, for it to be seen
first; a save goes on, and writes what the box shows. While a list of suggestions is
open the text is taken as it is typed, not the row marked. On the JSON tab the text is
applied first: see [Editing it in the JSON tab](#editing-it-in-the-json-tab). When a
run is over the keyboard is where it was.

**The command box** ([The command box](#the-command-box))

| Key | What it does |
|---|---|
| **↑**, **↓** | The row before and the row after, round the ends. |
| **Page Up**, **Page Down** | Eight rows at a time. |
| **Enter** | Does what the row marked says, or goes there. |
| **Esc**, **⌘K** | Closes the box. |

**The tabs along the top**, with the keyboard on one of them

| Key | What it does |
|---|---|
| **←**, **→** | The tab before and the tab after, round the ends. |
| **Home**, **End** | The first tab and the last. |

**The diagram**, on the Build tab

| Key | What it does |
|---|---|
| **Enter**, **Space** | Opens the settings of the block the keyboard is on, or of the one selected. A group folds up, or opens out. |
| **←**, **→**, **↑**, **↓** | Move what is selected a grid step, and a single unit with Alt held. |
| **⌘A** | Selects everything on the diagram. |
| **⌘C**, **⌘X**, **⌘V** | Copy, cut and paste. What is pasted lands in the middle of the view. |
| **⌥⌘C**, **⌥⌘V** | Copy format, of the one block selected, and Paste format, onto every block selected. |
| **⌘G** | Puts what is selected in a new group. **⇧⌘G** takes a selected group away and leaves what was in it. See [Groups](#groups). |
| **Del**, **Backspace** | Removes what is selected. |
| **Esc** | Gives up a drag, or a connection being drawn. With neither under way, lets go of the selection. |

**The bar over the diagram**, which Tab stops at once ([The bar over the diagram](#the-bar-over-the-diagram))

| Key | What it does |
|---|---|
| **←**, **→** | The button before and the button after, round the ends. |
| **Home**, **End** | The first button and the last. |
| **↓** | Opens the menu of a button that has one. |
| **Esc** | While a block is being dragged off the bar: adds nothing. |

**A menu**

| Key | What it does |
|---|---|
| **↑**, **↓** | The item before and the item after. |
| **Home**, **End** | The first item and the last. |
| **→** | Opens the menu behind an item that has one, and **←** closes it again. |
| **Esc** | Closes the menu. |
| **Tab** | Closes it, and goes on from what it was opened from. |

**The tree of blocks**, in the left panel

| Key | What it does |
|---|---|
| **↑**, **↓** | The row before and the row after. With Shift held the selection grows as they go. |
| **Home**, **End** | The first row and the last. |
| **→** | Opens a row that is folded; on an open one, goes to the next row. **←** folds an open row, and otherwise goes to the row it is under. |
| `*` | Opens every row at the level of the one the keyboard is on. |
| **Enter** | Selects the row. |
| **Space** | Beside a chart or a table: ticks the row's box. Otherwise selects the row. |
| **Del**, **Backspace** | Removes what is selected. |
| **Esc** | Lets go of the selection. In the search box: empties it, and takes off all else that narrows the tree, as *Clear* does. |

**The Information view**, with the keyboard on a name in an equation

| Key | What it does |
|---|---|
| **Enter**, **Space** | Goes to that block, as a press on the name does. |

**An equation, and a box with a list of suggestions**

| Key | What it does |
|---|---|
| **Ctrl+Space** | Opens the list of what can be written where the caret is. |
| **↓** | The same, in a box of one line, and at the end of an equation of several; anywhere else in an equation it goes down a line. With the list open, **↑** and **↓** go a row up and down it, and **Page Up** and **Page Down** eight rows. |
| **Enter**, **Tab** | With the list open: takes the row marked. With it shut, **Enter** keeps the equation as typed. |
| **Home**, **End** | In an equation: the start and the end of the whole of it, selecting to there with Shift held. In another box with the list open: the list's first row and its last. |
| **Esc** | Closes the list, and nothing behind it. |

**The edges of the panels**, with the keyboard on one: the left panel's edge, and the bar between the tree and Information

| Key | What it does |
|---|---|
| **←**, **→** | The left panel 16 pixels narrower or wider. |
| **↑**, **↓** | The bar between the tree and Information, 16 pixels up or down. |
| **Page Up**, **Page Down** | The same, 72 pixels at a time. |
| **Home**, **End** | As far as it goes, one way and the other. |

**The transfer grid**, on the Matrix tab

| Key | What it does |
|---|---|
| **Alt+↑**, **Alt+↓** | Move the tile the keyboard is on a place up the diagonal, or down it. |
| **Esc** | While a tile is being dragged: puts it back. |

**Index lists** ([Index lists](#index-lists))

| Key | What it does |
|---|---|
| **Alt+←**, **Alt+→** | Move the index the keyboard is on a place earlier, or later. **Alt+↑** and **Alt+↓** do the same. |
| **Enter** | In the box for a new index: adds it. In a name being changed: keeps the new name. On a nuclide in the picture of the chains: says its half-life at the foot of the window, as **Space** does. |
| **Esc** | In a name being changed: keeps the old one. While an index is being dragged: puts it back. |

**The Inputs tab** ([The inputs in one table](#the-inputs-in-one-table))

| Key | What it does |
|---|---|
| **Enter**, **↓** | In a box of the table: takes what was typed and goes to the row below. In the filter, **↓** goes into the table. |
| **Shift+Enter**, **↑** | Takes it and goes to the row above. |
| **Esc** | Puts back what was in the box. In the filter: empties it. |

**The Chart and the Table** ([The chart and the table](#the-chart-and-the-table))

| Key | What it does |
|---|---|
| **Esc** | Under *Find lines…*, in the box that filters the series: empties it, and takes the kinds and the indices chosen off. With a list of indices open there: closes the list. |

**The Help tab** ([Reading it in the Help tab](#reading-it-in-the-help-tab))

| Key | What it does |
|---|---|
| `/` | Puts the keyboard in the search box. |
| **Enter** | In the search box: goes to the next place found, and **Shift+Enter** to the one before. On a link: goes to the section it names. |
| **Esc** | Empties the search box and gives the contents back. Where *Contents* has laid them over the text: puts them away. |

**A settings window, and an (i) panel** ([Settings windows](#settings-windows))

| Key | What it does |
|---|---|
| **Esc** | Closes the (i) panel, where one is open, and otherwise the window the keyboard is in. What is being typed in the window is kept, as when a box is left. |
| **Enter** | In a question the page asks, such as a name: answers it. In a box of a window that sets up a run, such as *Tornado…*: starts the run. |
| **⌘Enter** | In a dialog, which has to be closed before the page can be used again: presses its main button, such as *Run*, *Add* or *Save…*, from anywhere in it. In the box for a shape's words, where Enter starts a new line: sets them. |
| **⌘A** | In a run log or a report: selects all of its text, and none of the page's. |

**A list to choose from, with a box to search in** ([Choosing in a long list](#choosing-in-a-long-list))

| Key | What it does |
|---|---|
| **↓**, **↑** | From the search box into the rows, and from row to row; **↑** on the first goes back to the box. |
| **Enter** | Takes the row the keyboard is on, or ticks it where several can be chosen. In the search box: takes the only row left. |

**A window with two trees**: what a run keeps, what Save… writes, the inputs of a sensitivity run

| Key | What it does |
|---|---|
| **↑**, **↓** | The row before and the row after, the selection growing with Shift held. **Home** and **End** go to the first row and the last. |
| **→**, **←** | Open a folded row and fold an open one, as in the tree of blocks. |
| **Space** | Selects the row the keyboard is on. |
| **⌘A** | Selects every row the tree is showing. |
| **Enter** | Moves what is selected to the other tree, or the row the keyboard is on where nothing is selected. |
| **Esc** | Lets go of the selection. With nothing selected it closes the window. |

**The App designer**, with a part selected ([Apps on a model](#apps-on-a-model))

| Key | What it does |
|---|---|
| **←**, **→**, **↑**, **↓** | Move the part a cell. With Shift held they make it a cell wider or narrower, taller or shorter. |
| **Enter**, **Space** | Go to the part's settings. In one of their boxes Enter keeps what was typed. |
| **⌘D** | Makes a copy of the part. |
| **Del**, **Backspace** | Removes the part. The one in its place has the keyboard. |
| **Esc** | Lets go of the part. |

**A scene being drawn** ([Scenes](#scenes))

| Key | What it does |
|---|---|
| **←**, **→**, **↑**, **↓** | On the plan or a section: move what is selected a grid step, and ten with Shift held. In three dimensions: turn the picture 15°. |
| **+**, **−** | In three dimensions: closer, and further away. **Home**, or **0**, puts the view back as it opened. |
| **Enter** | Closes an outline being drawn. **Backspace** takes its last corner back. |
| **⌘A** | Selects every shape. **⌘D** makes a copy of what is selected. |
| **Del**, **Backspace** | Removes what is selected. |
| **Esc** | Drops a shape half drawn; pressed again, puts the drawing tool down; and again, lets go of the selection. |

**An app that is running** ([Apps on a model](#apps-on-a-model))

| Key | What it does |
|---|---|
| **⌘Enter** | Runs the app. |
| **Esc** | Goes back to the designer, in an app opened from it. |
| **⇧⌘E** | Leaves the app, whether or not it has an Edit button. |
| **←**, **→**, **↑**, **↓** | On a picture in three dimensions with the keyboard on it: turn it 15°. **+** and **−** bring it closer and take it away, and **Home**, or **0**, puts it back. |

A button, a tick box and a slider answer to the keys every browser gives them:
Enter or Space presses the button the keyboard is on, a menu's items, the names
in a chart's legend and the headings of a table among them; Space ticks a box;
and the arrow keys step a time slider.

Keys held with the mouse are said where the gesture is: Shift or ⌘ with a click
to select several, on the diagram and in the tree; Alt during a drag on the
diagram, which lands a block off the grid where Snap is on and on it where Snap
is off; and ⌘ or Alt with a click in the tree beside a chart, in
[The chart and the table](#the-chart-and-the-table).

## The command box

**⌘K** (Ctrl+K on Windows and Linux), or the magnifying glass in the header,
opens a box to type a name in: of something to do, or of somewhere to go. What
fits is listed under it, the best first; **↑** and **↓** move the mark, **Enter**
does what the marked row says, and **Esc** closes the box. With nothing typed it
lists the commands under their headings, those used lately first, which is the
tool's contents on one page.

| Type | and it finds |
|---|---|
| a button or a menu item | New, Open, Save, Run, Cut, Copy, Paste and Delete, the tabs, [the analyses](#the-analyses), blocks to add, what the diagram shows. A switch says whether it is on. After a tab the keyboard is on that tab. |
| a setting of the run | *tolerance*, *solver*, *switch times* — each with what it is set to. **Enter** opens the panel it is in, with the keyboard in its box. |
| a block, or a sub-system | **Enter** selects it and brings it to the middle of the diagram, in whichever sub-system it is, with the keyboard on it: Enter once more opens its settings. |
| an example, a file opened lately, or a model this browser has kept | **Enter** opens it. The model it replaces is put aside, as with any other way of opening one. |
| a section of the Help | the sections of the Guide and of How it works, by their headings. The last row of any answer looks for what you typed in all of the text of both; where nothing has every word it is the first. |

**Any part of a name will do, and more than one word.** Every word typed has to
fit, in any order. A name that begins with what was typed comes before one with
a word that does, and that before one that has it anywhere. A block's name has
words in it too, though no spaces: `conc` finds *WellConc* and `out` finds
*C_out* as words of their names. The first letters of the words do as well, so
that `gs` is *Global sensitivity*. And most commands go by other words than their
own: `monte carlo` finds *Probabilistic*, `pdf` *Save or export*, `plot` *Chart*
and `nuclide` *Index lists*.

**A whole sentence will do.** `how do I run the model` is *Run*: small words rule
nothing out, and a word may be one of what is said of a command in grey, where
another is the command's own.

**A word with a letter wrong will do**, one too many, one too few or two that have
changed places: `sensetivity` finds *Sensitivity*. And where nothing has every
word, what has the most of them is listed under the search of the Help. The foot
of the box says of both that they only come nearest, and where the first of them
would change the model, put another in its place or turn something on or off, no
row is marked: Enter does nothing until **↓** has gone to one.

**What does something comes before what is written about it.** `sweep` is *Parameter
sweep* first, and then the sections of the Help on sweeping; so are the examples
listed after what the tool does and the blocks of the model.

**What cannot be done now is listed all the same**, in grey, with the reason
where the others say what they do: *Undo — Nothing to undo*, *What drove it —
Needs a probabilistic run*. Pressing Enter on it does nothing.

## The analyses

**Analyse ▾**, beside **Run**, is everything that can be asked of a model beyond
running it. It is the same list whatever the model holds and whatever has been
run: an analysis that has to wait is grey, and what it is waiting for is said
under it, or once under the heading where the whole group waits for the same
thing. The Simulation section has the menu too, once something in the model has
a distribution.

| | |
|---|---|
| **The run on show** | **Check the run…** solves it again to far tighter tolerances and says how far off it is ([Is the run resolved?](#is-the-run-resolved)). **Where the inventory goes…** is one nuclide's account, by compartment and by route ([Where the inventory goes](#where-the-inventory-goes)). **Peaks and totals…** reads numbers off the curves ([Numbers read off a finished curve](#numbers-read-off-a-finished-curve)). **Run log…** is what the run was, in words ([The run log](#the-run-log)). |
| **The inputs at their values** | **Parameter sweep…** runs the model at each of a row of values of one parameter and draws what comes of it, and **Parameter sweep result…** is its answer again ([Sweeping a parameter](#sweeping-a-parameter)). **Sensitivity, dy/dp…** says how much an output moves for a small change of each parameter, and **Sensitivity, dy/dp result…** has the last of them again ([Sensitivity to one parameter](#sensitivity-to-one-parameter)). **Optimise…** finds the values that bring an output to a target or to measured data ([Solving for the inputs](#solving-for-the-inputs)). |
| **The inputs over their distributions** | **Probabilistic…** runs the model once per realisation ([A probabilistic run](#a-probabilistic-run)). **Tornado…** swings each input on its own, and **Tornado result…** has its bars again ([Tornado](#tornado)). **Global sensitivity…** is an experiment designed to say which inputs matter, and **Global sensitivity result…** its table again ([Global sensitivity](#global-sensitivity)). |
| **The realisations** | **What drove it…** reads the sensitivities off the sample ([What drove the spread](#what-drove-the-spread)). **Distribution summary…** is one output at one time ([The distribution of one output](#the-distribution-of-one-output)). **Replay a realisation…** runs one again in full ([Replaying one realisation](#replaying-one-realisation)). **Categories of realisation…** sorts them by what they did ([Categories of realisation](#categories-of-realisation)). **Bands…** sets the percentiles the chart draws. |

The last item, *What each of these answers*, says it in a line each beside the
page.

**An answer opens when it is in.** Where its window would be in the way — while
something is being typed or dragged, with another window in front or a menu open —
a notice says that it is in, and has **Show it**. A window that has been closed is
opened again from the menu: the four that end in *result…* keep their last answer
until the next one or another model, and say so when the model has been edited since.

## On a phone, and with a finger

The editor is laid out for a desk. In a window the size of a phone it is laid
out another way, so that a model can be looked at, run, read and put right from
one. It goes by the window and not by the device: a window no wider than 640
pixels is a small one, as on a phone held upright, and so is one no higher than
500 and no wider than 1,000, as on a phone held on its side. A tablet has the
layout of a desk.

- **The left panel is a drawer.** **Model**, the first button in the row of
  tabs, opens it and puts it away. On a phone held upright it lies over the
  work, and goes by itself when a tab is chosen; on one held on its side it
  stands beside it.
- **A bar is one row that slides**: the buttons at the top, the tabs, the bar
  over the diagram, the settings over the chart and the table. Draw it sideways.
  An end that fades has more of it further along.
- **A window takes the whole width**, and scrolls inside.
- **The Help has its contents under a button**, **Contents**, at the top of the
  tab.

**What a finger does** is the same on a phone, a tablet and a laptop with a
screen to touch:

| | |
|---|---|
| **Held still** | For half a second, on anything a right-click has a menu for, a finger opens that menu: a block, a line or the background of the diagram, a row of the tree, a cell of the Matrix, an index, the chart. |
| **Two taps** | Are a double-click: on a block, its settings; on the chart, all of it again; on an index, its name to be typed. |
| **On the diagram** | One finger moves the view, wherever it is put down, and two bring it closer or take it away. A tap selects a block, and a block that is selected is moved by drawing it along, or joined to another by drawing from its port. |
| **Select several** | A button of the bar over the diagram, there where there is a screen to touch, and lit while it is on: a tap then adds a block to the selection or takes it out, and a finger drawn over the background draws a box round several, as Shift does with a mouse. |
| **On the Chart** | One finger reads the lines at the time it is on, as the pointer does. Two, moved apart or together, zoom — along one axis, that axis alone — and moved together they move what is shown. |
| **On the Matrix** | One finger scrolls, and two zoom. |
| **On a scene being drawn** | One finger moves the shape it is put on, or the drawing where there is none; two bring the drawing closer and move it. |
| **On a scene or a profile in an app** | One finger reads the shape or the place it is on, and scrolls the page when it is drawn up or down. In three dimensions one turns the picture, and two bring it closer and move it. |

**When you type**, the field you are in stays in sight above the phone's
keyboard, and the page keeps its size. A name or an equation is left as you type
it: it is not begun with a capital letter, and not corrected. A description or a
comment is, as everywhere else on the phone.

**An app needs none of this**: on a phone its parts stand one under the other,
at the width there is. See [Running an app](#running-an-app).

## Settings windows

They open in the middle and stay where they are: when a line appears under a
field, to say what is wrong with it, the window grows downwards, and the field
being typed into does not move.

**Drag the title bar to move one**, and the corner at the bottom right to size
it. Both are useful for the same reason: a settings window covers the thing it
is about, and a long form in a short window is a lot of scrolling. Neither is
remembered — each window opens centred at its own size — and a window cannot be
dragged somewhere it cannot be dragged back from. When the browser's window is
made smaller, or a phone is turned, what is open moves with it and stays in sight.

**Several can be open at once.** A block's settings are a window rather than a
dialog: the page behind stays usable, so double-clicking a second block — on
the diagram, in the tree, in the matrix — opens its settings beside the first,
a step down and to the right, and a value can be read off one and typed into
the other. Press a window to bring it to the front; Escape closes the one the
keyboard is in. Asking for a block whose window is open already brings that
window forward instead of opening a second copy. **⌘Enter** in one of them runs
the model with the value just typed, so numbers can be tried in it with the
chart beside it. The other dialogs — Save, the probabilistic run, the
distribution editor — are still dialogs, and while one is open the windows wait
behind it.

**It steps aside for the keyboard.** Tab goes on from the last control of a settings
window to the page behind it. Where the window lies over what the keyboard comes to
there, it moves to the side of it, and back to its place when the keyboard comes into
the window again or its block is asked for again.

**A dialog opens with the keyboard on what comes first in it**: the search box
of a list, the first of its choices, the text of a log, which the arrow keys then
scroll. **⌘Enter** presses its main button, the filled one, from anywhere in it.
One that sets up a run opens in its first box, and Enter in any of its boxes
starts the run: the number of realisations, say, and Enter. A number that cannot
be used is put back, or brought inside its bounds, and then the keyboard stays
there and nothing is run, so that it is seen first. A press on the word beside a
box goes to the box.

**A number can be typed with a point or a comma**, in these windows and in
every other box: `0.5` and `0,5` are the same half, `1,5e-3` is `1.5e-3`, and
spaces between thousands are passed over, `10 000`. The box then shows the
number with a point. A comma is never a thousands separator, so `1,500` is one
and a half — and that is said when it is typed, since somebody accustomed to English
numbers means fifteen hundred by it. In a list — the times to save at, a
sample's values — the numbers are parted by semicolons, spaces or new lines, or
by a comma with a space after it, so a column out of a spreadsheet pastes in
whichever decimal mark it was written with; `0.1,0.2,0.3`, which is no number
as it stands, is read as three. A word among them that is no number is named
and left out. In an **equation** a comma parts a function's arguments, so a
number there takes a point: `0,5 * k` is refused, and **Change to 0.5** beside
the message puts it right.

**What is not a number is not taken.** `1/2`, `5%` or `3 m3` in a box for a number is
said to be none, and the box has the number that was there again. So has one that is
emptied where a number has to be: write 0 if none is meant. A box of one index is
different, and goes back to what every index uses. The points of a table are too much
to type twice: with a line that is no pair of numbers the text stays in its box as it
was typed, with that line named, and the table keeps the points it had. Closing the
window with it says so, and **Back to it** opens the same text again.

**What is wrong with a block is said at the top of its settings**: the faults
in the problem strip that name it, including one that stops the model being
built at all — an equation indexed by a list its block cannot reach, say. That
kind is found by the build that works out the values at the start, as soon as the
edit is made — for any model small enough to build in under half a second;
larger ones find it when they are run — and it is marked on the block in the
tree and on the diagram as well, and said in words: *Canisters’s matrix
degradation rate*, not the name the builder gives the setting inside.

### Choosing in a long list

A window that asks for one output, or one input, has a drop-down of them for as
long as there are three hundred or fewer. An assessment has thousands, and there
the same row has a button with the name of the one chosen, which opens the whole
list with a box to search in. Every word typed has to be in the row — in its
name, its kind or its unit — so `i-129 lake` finds whatever has both, and the
count under the rows says how many do. A press on a row takes it, and Escape
keeps the one there was. With the keyboard, **↓** goes from the box into the
rows, **Enter** takes the row it is on, and where the words have left a single
row, Enter takes that one from the box.

### The Table, after a sample

**Show** above the Table chooses between the run over time — one row per output
time — and **the realisations at one time**: one row per realisation, one column
per selected series, with the mean, median, 5% and 95% above them so the number
you want is read rather than counted to. The time is beside the control, and it
is the same time the Chart's distribution is of: asking the same question in two
tabs is a way of getting two answers. That one is the Chart's distribution as
numbers, which is what pasting into a report needs: **Copy** takes every
realisation and the four rows above them, and **Export table to CSV…**, on a
right-click, writes the same. A series the sample did not keep has no column, and
a line under the table names it. A realisation that came to no number is listed, and
the four rows are of the rest; one that a [category](#categories-of-realisation)
screens out is not listed. A line over the table counts both.

Over time, a second control says **which run** the rows are. A column of numbers
cannot say that by looking, and after a thousand realisations there are several
honest answers:

| | |
|---|---|
| **the median of the realisations** | the middle of them at each time. The default, and the Chart's own default line. |
| **their mean** | their average at each time, which for a skewed output is well above the median. |
| **one realisation** | one of them as it was integrated, chosen by number beside the control. |
| **this model's own run** | the deterministic run — the model at its own values. Where a realisation has been [run again](#replaying-one-realisation), it is that one, and the list says so: *realisation 3*. |
| **every realisation** | the whole matrix: time down the side, realisation across the top. |

**Every realisation** is offered one series at a time, because every column is
already a realisation and a second series would want a second table rather than
more columns. Both directions are capped on screen — a thousand realisations
over four hundred times is four hundred thousand cells — with a button for more
of each, and the line underneath says what is being held back. **Copy** takes the
whole matrix of the one series, up to five million cells. The whole of it, for
every series the run kept, goes out through **Save → Model with results**.

A sample is always reported on the model's grid, and a run may not be — see
*The solver's own points*. So the times down the side are the sample's for the
first three and the run's for *this model's own run*, and each is labelled with
its own.

## The inputs in one table

A number belongs to a block and is set in that block's settings, which is where
to look up what it means. To look two hundred of them over, to put in a column
that came by mail, or to see which have no unit and not a word of where they are
from, there is the **Inputs** tab: every number the model is given, a row for
each, that can be typed in where it stands.

| Block | What has a row |
|---|---|
| Parameter | The value every index takes, and each index that has a value of its own. |
| Compartment | What it holds at the start. |
| Waste packages, far-field pathway | Each of the settings in use, under the words the block's own settings have for it. |
| Inflow, transfer, expression | What is written there, where that is a number. |
| Event | When it happens, where that is a number. |
| Lookup table | How many points it has. A press on that opens its settings, where the points are. |

A setting of a waste package or a pathway that is an **equation** shows the
equation, and a press on it opens the settings of the block, where it is changed.
The name of a block opens them too. A block that is switched off, or left out of
the run with something else, says so and can be typed in like any other.

**A block with index lists** has a row for the value *every index* takes and one
for each index with a value of its own; how many have one is said beside the
first, *3 of 12 set*. The triangle there opens a row for every index, and **A row
for every index**, over the table, opens those of all blocks. A box that is empty
shows, greyed, the value that applies at that index. What is typed in it is the
index's own, and emptying it gives the index the common value back. The unit and
the comment are the whole block's and are written in its first row; a
distribution opens in its own window, for a parameter and for any index of one.

**Typing** goes as in a spreadsheet: Enter and ↓ take what was typed and go to
the row below, Shift+Enter and ↑ to the one above, Tab goes along the row, and
Esc puts back what was there. A number takes a point or a comma, as in
[every other box](#settings-windows). What cannot stand there — a word, a value
taken out of a parameter that has no other — is not taken: a line says why, and
the box has what was there again, marked, to be typed over.

**From a spreadsheet.** Copy a column there, put the caret in the box its first
number belongs in and paste: the numbers fill the rows from there down, in the
order the table shows them. Several columns fill the ones to the right of it —
value, unit, distribution, comment. A line over the table says how many cells
were filled in and how many were left as they were, and gives the reason for the
first of those: a word where a number belongs, an equation, a block that is
[locked](#recording-that-a-definition-has-been-reviewed). The rest are filled all
the same. An empty cell takes a value of an index's own away; a value that has to
be there, a unit, a distribution and a comment it leaves alone. However many
cells, a paste is one step to [undo](#undo-and-redo).

**To a spreadsheet and back.** **Copy** takes every row that is shown, those
further down than the page has drawn as well, with the columns `Block`, `Input`,
`Index`, `Value`, `Unit`, `Distribution` and `Comment`. Pasted back with those
headings, anywhere in the table, each row finds its place by its block, input and
index, so the rows may have been sorted, thinned out and changed there, and a
column left out is left alone. A cell that was emptied there is emptied here too, a
distribution or a comment as well as an index's own value, and the line over the
table counts those apart. A distribution is written in it as the text its
window shows, such as `triang(min=0.4,max=0.9,mode=0.6)`. For a file of the parameters and the
lookup tables with their distributions in columns of their own, see
[Handing the data over](#handing-the-data-over).

**Finding rows.** The filter goes by the name of a block, an index, a unit or
words of a comment, and takes `*` as the search over the block list does: `Cs-137`
gives everything the model says of Cs-137, `m3/kg` every sorption coefficient, whether
the model writes it `m3`, `m^3` or `m³`. The
kinds beside it narrow the table to one or some, and **Show** to what is set, what
has a distribution, and the blocks without a unit or without a comment — the two
to look through before a model is handed on. What is typed, pasted and copied
goes by the rows shown. Of a long table the first three hundred rows are drawn, and a
button under them draws a thousand more.

## Solving for the inputs

A run asks *what does this model give*. **Optimise…**, under **Calibration** in
the left panel, asks the other one: *what would the inputs have to be for it to
give this*. A measured concentration, a dose an assessment has to match, a
release rate calibrated against a field study — each is one or more endpoints
with the value they are supposed to come out at, and a handful of parameters
allowed to move until they do.

### Saying what the answer is

**What these should come to** takes endpoints — *Add endpoints…* opens the same
searchable list the exports use — and for each one: **where** it is read (at a
time, at its highest, at the end of the run), the **value** it should have, how
the miss is **measured**, and a **weight** above zero: one of weight 4 counts as four
of weight 1.

A time can be any time of the run. The search has the model solved at it, whether
results are saved then or not, so the value is the model's own there and not the
nearest saved one's.

**Add measured points…**, there where the model has [measured
data](#limits-and-measured-data), puts in every point the run covers, each at its
own time, and says how many were left out as outside it. They are compared as a
ratio where all of them are above zero and relative to the measured value where
not. A point with a bar is weighed by how far the bar reaches: one known twice as
well counts four times as much. **Fit the model to them…**, beside the points
under *Limits and data…*, opens the window with them already in it, so that only
what may vary is left to choose.

How the miss is measured matters more than it looks:

| | |
|---|---|
| **absolute** | `got − want`. For a quantity whose own scale is the point. |
| **relative** | divided by the target. The default, because two endpoints in different units are otherwise not comparable and the larger one simply wins. |
| **logarithmic** | the ratio. For a dose or a concentration, argued about in orders of magnitude: being out by a factor of two is the same error at 10⁻⁹ as at 10³, and neither of the other two says so. |

### Saying what may move

**What may vary** takes parameters, each with a **range** and whether it is
searched **linearly or logarithmically**. A parameter arrives with a decade
either side of the value it has, logarithmically where that is possible — which
is the range somebody would type, and the one they can then argue with.

The bounds are the important half and the easy one to leave out. A search told
only *vary the leach rate* will put it at 10⁴⁰ if that fits the numbers; a model
is a set of assumptions about what is physical, and the bounds are where those
get written down.

### Which method

Every evaluation is a whole run of the model, so the count is the time this
takes.

| | |
|---|---|
| **Nelder–Mead** | A simplex walking downhill. Few evaluations, no derivatives, and the right first thing to try on a handful of parameters. Finds the bottom of the valley it starts in. |
| **Levenberg–Marquardt** | The classic for least squares, and this is one. Costs one extra evaluation per variable each iteration to build a Jacobian, and is much the fastest once it is near — on the standard test problem, 97 evaluations against Nelder–Mead's 265. Wants a decent starting guess. |
| **Differential evolution** | A population crossed with its own differences. Much the slowest, and the only one that climbs out of a local minimum — what to reach for when the parameters range over decades and nobody knows the answer to within a factor of ten. |

The search is made beside the run on show, which stays as it is and goes on
answering. **Stop** ends it, and so does closing the window.

### What it says, and what you do with it

The report is graded on whether it actually solved the problem rather than on
whether numbers came back: *Every endpoint matched, to within 1%*, or *The
closest it could get*. Each target shows what was wanted, what came out and how
far off — as a factor where the target was set logarithmically, because ×84
says more than 8301% does.

**A parameter that came out on one of its bounds is called out**, because that
is the search saying it wanted to go further and was not allowed. Widen the
range, or take it that the model cannot reach the target from inside it. *On* a
bound means within a thousandth of the range it was searched over, in the space
it was searched in — the same at a bound of zero as anywhere else.

A search can leave a bound it starts on: Levenberg–Marquardt takes its
difference backwards where a forward step would leave the box. And **Stop** gives
the best values found so far, each beside what it was; what the endpoints come to
at them is seen by running the model at them.

**How well each value is known** comes under the answer, worked out after the
search from two things it has there: how much misfit is left, and how the
endpoints move when each value moves. Near the answer the misfit is close to
straight in the values, and then each value has a **standard error** — the
leftover misfit spread over the degrees of freedom the fit did not spend (the
endpoints less the values found), carried to the value by how strongly the
endpoints pin it — and a range of about 95 %, the standard error times
Student's *t* on those degrees of freedom. A value searched logarithmically has
its range as a factor either way, ×1.8, rather than a plus-or-minus that could
run below nought. The **correlations** between the values found say which move
together: two near +1 or −1 are fixed as a combination by the endpoints rather
than each on its own, and are marked. It costs one or two runs per value —
central differences, a thousandth of the value either way, one-sided against a
bound — and nothing the search decided depends on it.

What it cannot say, it says. With no more endpoints than values there is no
misfit left to judge by: the correlations are given and the ranges are not, and
another endpoint — the same one at another time, or its peak — gives each value
one. A value on a bound is held there and has no range, and the others' are
worked out with it held; a value no endpoint moves is said to move none; and
two values the endpoints cannot tell apart are named as that rather than given
ranges of infinity. The whole is a linearisation that treats the misfit as
scatter of one size: as good as the model is straight in the values over each
range, and a calibration to a handful of exact numbers is not scatter at all —
the ranges then say how far the values could move before the misfit grew, not
how far the truth may be from them. A calibration on an engine on this machine
works this out there, the same way, and sends it back with the values. An
engine that reports the values alone gets **How well are they known?**, which
works it out in the tab, at the values found, and says how many runs that
takes.

Then two buttons, which do two different things:

- **Run at these values** runs the model against a *copy* with them in it and
  changes nothing. The corner of the Chart says the run is a preview and the
  model still holds its own values; pressing Run goes back to it.
- **Update the parameters** writes them into the model, as one edit, so one
  undo takes the whole answer back rather than a parameter at a time.

## Handing the data over

An assessment's data — every parameter's value and unit, every lookup table's
points, and whatever distribution each carries — travels separately from the
model that consumes it. **Save → Data** writes it as a spreadsheet or as an
HDF5 tree, and **Import…** reads either back.

Both carry the same thing, spelled two ways.

**The spreadsheet** is one row per value. A parameter is a row; a lookup table
is one row per point with the point's time in the `Time` column, so the table
is the rows sharing an `ID`. The columns are `ID`, `Unit`, `Time`, `Value`,
`Type`, `Group`, `Min`, `Max`, `Mean`, `Std`, `GM`, `GSD`, `Pmin`, `Pmax`, `PDF`
and `Reference` — plus `Subsystem`, `Name`, `Media`, `Position` and `Species`,
which are **helpers rather than data**: in a hand-made sheet they are what the
ID is pasted together from, so they are filled in on the way out and read on
the way in only when `ID` itself is empty.

`Min` and `Max` mean what the shape says they mean. For a uniform they are its
two ends; for a normal or a log-normal they are a truncation of it. `Pmin` and
`Pmax` are always the percentile truncation. A triangular's most likely value
is the `Value` column where `Mean` is empty — the number the model runs at *is*
the mode — for the double triangulars (`dtriang`, `logdt`) as for the
triangulars. The `Type` words are `unif`, `triang`, `dtriang`, `norm`, `logu`,
`logt`, `logdt` and `logn`, spelled as skbrnt spells them, and in HDF5 the
numbers carry skbrnt's names: `{"type": "dtriang", "a": …, "b": …, "m": …}`.

**A distribution the columns cannot hold goes in `PDF`, whole** — a log-normal
given by its mean and standard deviation, one given through two quantiles, a
list of values, or a uniform or triangular with a truncation of its own, whose
`Min` and `Max` are already its ends. `PDF` holds it written out the way a
model file may write a distribution — `logn(mean=2,sd=0.5)`,
`pg(values=1;2;3,inorder=true,pos=0)`, `unif(min=1,max=5,trmin=2)`; see
[Distributions](#distributions) — and `Type`
is left empty. A row with no `Type` is read from its `PDF` column, with the
row's `Group`, `Pmin`, `Pmax` and `Value` filling in whatever the expression
leaves out. In HDF5 the `pdf` attribute holds the same expression where there
is no word for the shape.

**A list too long for one cell goes to a sheet of its own.** Excel keeps at
most 32,767 characters in a cell — a list of a thousand or so values — and
opens a file with a longer one as damaged, cutting the cell short. So a longer
list is written as a column of numbers on a second sheet, `Lists`, headed by
the row's `ID`, and its `PDF` names the range instead of holding the numbers:
`pg(values=Lists!A2:A7001,inorder=true,pos=0)`. Reading follows any such range,
written as Excel writes one — `'My lists'!$B$2:$B$90` — so a hand-made sheet
can keep a long list the same way, and a sheet that only holds lists is not
read as rows. Anything else that long, a `Reference` say, stops the export with
the cell named rather than writing a file Excel has to repair. HDF5 has no such
limit: there the list stays in the attribute.

**A blank cell is no value.** A cell of spaces is empty, not a zero — a `Time`
of spaces is no time, and a `Value` of spaces leaves the value alone.

**A row's `Unit` is its block's**, whichever index the row is for: a block has
one unit, and every row of it in a file carries that one.

**A row with both a `Time` and a `Type`** gives that point of the lookup table
its own distribution. In HDF5 the same thing is a *list* of specs on the
dataset, one per value, in the order the values are in.

A `Value` that is not a number is carried as the text it is — `GROUP1` names a
speciation class — but it cannot be written into a parameter, and an import
says which rows it left alone for that reason.

Datasets may be **chunked and compressed** — gzip, shuffle, or both, which is
what most writers produce the moment anything is squeezed — and are read as
they are.

**What a file gets wrong is said, and the rest of it is read.** A lookup table
whose `index` does not give one time per value (a separator at either end of it
is not a time) and a dataset marked as a sample that holds text are left out; a
`Type` that names no distribution leaves its row without one. Each is a line in
the import's report.

**The HDF5 tree** puts the ID in the path: `/model/Atmosphere/height/L1` is the
id `Atmosphere.height.L1`. A parameter is a scalar dataset, a lookup table is a
dataset of its values with the times beside it in an `index` attribute, and the
rest rides as attributes — `unit`, `reference`, and `pdf`, a JSON object using
the same words the spreadsheet's columns use.

### What an ID means

The dotted path is the sub-systems it lives in, then the block, then one
segment per index it is given at. Nothing in `CR.food.herbiv.Ac` says where the
name stops and the index begins — so the import asks the model: **the longest
prefix that is a block is the block**, and what is left over are its indices in
the order of its own index lists. A segment written `_` is the block's own
value rather than an index of that name, which is how a data set gives one
number for every element and then overrides four of them.

### Importing

The dialog says what the file would do **before it does it**: how many rows it
holds, how many are lookup tables, how many carry a distribution, and then —
from a trial run against a copy of the model — how many values, tables and
distributions would land, which ids matched nothing, and which rows could not
be used. Nothing is changed until *Import* is pressed, and what it then does is
one undo step.

**Only the ids that would change something are listed**, each with what the
model has now and what the file would put there: `value 0.00001 → 0.00002`, a
distribution written out, a list of values by how many of its values change. An id the model already holds just as the file does is counted and left
out — a data set made for a model is mostly that — and one that matches nothing
in the model has a list of its own at the end. Untick a row to leave it as it
is; the line under the list says what the ticked ones come to.

**Create what is missing** decides what an unmatched id does. Off, it is listed
and left alone. On, it becomes a new block — but with no block to ask, there is
no way to tell a name from an index, so the last segment is the name and the
rest are sub-systems, which are made on the way.

It does not make a block the model could not hold: one with a name the model
already gives to a block or a sub-system — a compartment, say — a reserved word
such as `exp`, or an id with no name in it at all. Nor does it make one its rows
would leave empty: a table none of whose rows has both a time and a value, or
two of whose rows are at one time, or a parameter whose value is a word that is
neither a number nor a block. Each is a line in the report, and nothing is made
for it.

A segment a model cannot hold as a name is given one it can: `1BMA` starts with
a digit and becomes `_1BMA`. The report says so once rather than per row, and
the file's own id still finds it afterwards — so importing the same file a
second time matches what the first one made.

## Asking the model about itself

The box at the top of the left panel finds a block by name. The **?** beside it,
or *Ask the model…* in [the command box](#the-command-box), answers the questions
that come up on a model somebody else built, years ago, with four thousand blocks
in it:

| Question | What it is for |
|---|---|
| **That use…** | Everything whose equations name a block — directly, or through others. What to look at before changing a rate constant. |
| **That are used by…** | Everything a block needs to have a value. What has to travel with it into another model. |
| **That nothing reads** | Redundancy, or a mistake — or an output meant for a person rather than for the model. |
| **That are only data** / **That use an expression** | Transcribed numbers against worked-out ones, which is the line a review is drawn along. |
| **Indexed over…**, **In the sub-system…** | Structure. |
| **With the unit…**, **With a unit mentioning…**, **With no unit** | `Bq/m3` and `Bq m-3` are one quantity spelled two ways; finding both is how they come to be spelled one. |
| **That carry a distribution**, **That are switched off** | What a probabilistic run would sample; what the model carries and the run does not. |
| **With a comment containing…** | Where a "check this" was left. |

The answer is **pinned over the block list** rather than shown in a list of its
own, so it composes: ask what reads `leachRate`, then narrow to the transfers
with the kind chips, then find one by name. The line under the search says which
question is pinned, and × takes it off. Matches are marked on the diagram too. The
question is about the block it names, whatever that block is called later, and is
asked of this model alone: opening another takes it off.

## Recording that a definition has been reviewed

Switch **Track review** on under MODEL and every block gains three states —
approved, needs review, or nothing yet — with a record of who approved it, when
and why. The tally in the panel says how far a review has got; clicking it lists
what is left.

**Approve** and **Needs review** are under *Review* in a block's settings. Each
asks for your name and a comment, either of which may be left empty, and the
name is offered again at the next block.

**An approval stops counting when it should.** A parameter approved last month
is not approved now if somebody has changed it since: its number, its unit, its
distribution, a value at an index — and, the part nobody
tracks by hand, it is not approved now if somebody has changed something it is
*worked out from*. Approve `Dose = WellConc × intake × doseCoeff`, halve
`intake`, and the dose that was reviewed is not the dose there is. The panel says
so, and names what changed:

> Approved, but something changed — `doseCoeff` is no longer approved

That works because the editor already knows what reads what. Nothing has to be
told about an edit: the status is worked out from the model each time it is
asked, so no code path can forget to invalidate it.

**Locking** holds an approved block. A change to its own settings is put back,
and the editor says which block it was; the rest of the edit stands. An edit that
is written into several blocks at once — a new name, a move into a sub-system, a
deletion, an index renamed or taken out of its list — is refused whole where it
would reach a locked block, before anything is changed; and one that would change it by
what follows from it, as the unit of a compartment changes that of the flux out of it,
is taken back whole. The JSON tab holds to it
too: a block whose text says that it is locked keeps its definition, and a text that
would change it in another way is not applied. Unlock it in its settings, or in the
text, to edit it again. A copy of a locked block is
a block of its own, and is not locked.

None of this stops a model running. An unapproved block runs exactly as an
approved one does — the record is about whether a person has read it, not about
whether the solver will.

## Version report

**Compare with ▾** under MODEL says what differs between the model in front of
you and another version of it — either **the model as it was opened**, which
answers "what have I changed this session", or **another file**, picked the way
Open picks one (`.json`, `.zip`, `.eco`, `.eas`), which answers "what did they
change between the January and the March assessment". There is no version
history kept inside the file — the two files a reviewer actually has are these,
and the report is between them.

The comparison is by name, block for block, field for field, and as far into a
field as the difference is:

```
Version report: this model against well-jan.json
Blocks: 7 before, 7 after — 1 added, 1 removed, 4 changed, 1 renamed, 1 in the lists and nuclides, 1 setting, the name, description or author
Name: Well → Well, revised

+ compartment Lake
- compartment Well
↔ parameter k_old → k (renamed)
~ expression Dose
    equation: Well * 2 → Lake * 2
~ parameter Kd
    entries[Cs-137].value: 100 → 200
    entries[Ra-226].comment: (absent) → site data
    entries[Ra-226].value: (absent) → 500
    pdf.params.gsd: 2 → 3
~ lookup table Rain
    points[x = 10].value: 0.5 → 0.8
~ transfer Leach
    rate: k_old * Soil → k * Soil
    to: Well → Lake

Index lists
~ RN: + Ra-226

Simulation settings
end_time: 1000 → 10000
```

**A value per index is known by its index**, a point of a lookup table by its `x`, a
number of a distribution by its name. So a value changed at `Cs-137` is reported at
`Cs-137`, whatever has come before it in the file. A block with several lists has them
all, `entries[Bay, Cs-137]`. A table of which more than twelve numbers differ is one
line, and a line of numbers too long to show whole begins a little before the place
where the two part. An equation is always shown whole.

**A block gone under one name and back under another** with nothing else different is a
rename, and is said to be; in another sub-system it is said to have moved.

**What is no difference**: where a block sits on the canvas, its colour and shape and
what else is only drawn, when the file was made and saved, and the order the values
per index are written in. A changed comment is one, because to a reviewer it is, and
so is a review: `review: Approved by A. Reader, 2026-03-02 → Needs review by
A. Reader, 2026-05-11`; two reviews of one day are told apart by their time, in UTC. So is the
order of an index list, which is the order of the rows in a table: *the order*.

The report can be copied or saved as text; a model that is identical gets one line
saying so.

## Disabling a block

Every block but a function has an **Enabled** switch — in its settings, just above
*Appearance*, and as *Disable* / *Enable* on its right-click menu. Off, the block stays in the
model with everything it has: its equations, its per-index values, its place on
the diagram, where it is drawn faded and dashed. What changes is that it takes
no part in the run. It is written as `"enabled": false`; a block that says
nothing is on.

**It is how a model with a broken block in it still runs.** A block whose
equation names something that no longer exists, or that was left half-written,
is disabled rather than deleted — and the model builds and runs as long as
nothing that is *still on* reads it. One assessment model arrives with
29 blocks switched off, one of them reading a block that is not in the file at
all; honouring the switch is the difference between that model building and
not.

**It is still there to be found**, greyed, in the tree and on the diagram, where the
same menu switches it back on. So is a block inside a switched-off sub-system.

**Nothing is said about a block the run leaves out** — switched off itself, off
with the sub-system it is in, or a transfer or source term gone with the
compartment it drains or feeds. Being broken is very often why it was switched
off, so its equations are not checked and its units are not compared: it adds
nothing to the problem strip or to the warnings, carries no mark on the diagram,
in the tree or on a sub-system above it, and its settings show no red or amber
box, while the Information view and its **Enabled** row say it is not being
checked. The rule is said by name wherever it bites: an enabled block that reads
one is told *`Gas_flow` is disabled, so it has no value here. Enable it, or
disable this block as well*, in the problem strip, under the box as you type,
and from the build. Nothing is worked out for a disabled block
at the start of the run, so its lines there go quiet; and it is still a name —
deleting a block it reads is refused the way it would be for any other reader,
since switching it back on would break it.

**A disabled compartment takes its outflows with it.** A transfer whose donor
is disabled has no
inventory to move and is left out of the run too, drawn faded on the diagram
though its own switch is on, with the Information view saying why. A source term
into a disabled compartment has nothing to feed and goes the same way. A
transfer *into* a disabled compartment stays on — its flux still leaves the
donor, and with nothing integrating the receiving end it leaves the model, as a
flux to *outside* does; the Information view says that too, because a flux that
quietly leaves the model is the sort of thing you otherwise learn from a mass
balance.

**A whole sub-system can be switched off.** A sub-system carries a block's switch, so
*Disable* is on its right-click menu, on the diagram and in the tree, and off, everything in it and
every sub-system inside it is left out of the run. The node fades, and so does
every block inside; the Information view of a block in it says *Disabled with
`NF`, the sub-system it is in*, with a link, since that is the switch to find.
The blocks keep their own switches untouched, so turning the sub-system back on
returns it to exactly what it was, including any block that was off on its own
account. A sub-system switched off inside another that is off cannot be
switched on from its own menu — the item says which outer one to enable. A
disabled sub-system is kept as `"disabled_systems": ["NF"]`.

**A transfer into a switched-off compartment is warned about.** Only a
transfer's *donor* decides whether it runs — so one whose target is off keeps
draining its
donor and what it moves leaves the model, exactly as a flux to *outside* does.
That is the right rule and it is quiet: the donor's curve does not change,
nothing fails to build, and what the transfer moves arrives nowhere. So the warning list says it, on the transfer, and clicking the
row selects it.

The other direction says nothing. A transfer whose *donor* is off goes off with
it — there is no inventory for it to move — which is what switching off a donor
is for, and nothing is lost by it.

## Undo and redo

**⌘Z takes back the last edit; ⇧⌘Z puts it back** (Ctrl on Windows and Linux,
where Ctrl+Y also redoes). The two arrows beside **Save…** do the same, and each
says what it would do: *Undo Delete 3 blocks*, *Redo Move 2 blocks*. A button
with nothing to take back is disabled, so the pair also says how far back the
model can be walked.

**Everything is undoable**, because nothing had to be made so one edit at a
time. Every edit in the application goes through one function, and what is kept
is the model itself before and after — so drawing a transfer, renaming a block,
retyping a rate, moving a node, pasting from another model, editing an index
list, changing the solver, changing what the diagram shows, and **Apply** on the
JSON tab are all steps, and a kind of edit added later is a step without being
told to be. What is *not* a step is what is not in the model: which tab is open,
which sub-systems are folded on the grid, what the block filter says. What the step *is called* is worked out by comparing the two: a block that
appeared is an *Add*, one that vanished is a *Delete*, one that changed its name
is a *Rename*, one that changed its sub-system is a *Move*. Where nothing
structural changed, the step is named after whatever the editor was pointed at:
*Edit Buffer*.

A few things go by what is wanted of an undo rather than by what the edit was:

- **The selection travels with the step.** Undo a deletion and the block comes
  back *selected*, on the diagram it was deleted from — even if you have since
  walked out of that sub-system, in which case the view goes back in. Deleting
  clears the selection on its way out, so going by what was selected when the
  edit was recorded would bring three blocks back and leave them to be looked for. A
  sub-system comes back as itself, selected on the diagram it is on, and not as
  the blocks inside it.
- **A colour sweep is one step.** A colour picker reports every colour the
  pointer crosses on the way to the one you meant; the whole sweep folds into a
  single step rather than two hundred.
- **An edit that changed nothing is not a step** — a field committed at the
  value it already held, a menu re-asserting a setting. An undo that does
  nothing visible looks exactly like an undo that is broken.
- **Moving a block does not re-run the model.** Nor does undoing the move: a
  step knows whether it could change a number, and only those mark the results
  stale and start a run.
- **⌘Z inside a text field is the field's own undo.** The model has not heard
  about a half-typed value yet, and the browser's undo is the one meant there.
- **What is on show goes with the step.** Taking back a change of the categories, the
  bands or the lines draws the chart and the Table by what the model says again.
- **The keyboard stays where it was**: on the button, the row or the box it was on,
  drawn again or not.
- **While a dialog is open the keys wait**, since the page behind it cannot be seen
  to change. In a block's settings, which leave the page in use, they work.

Opening a model starts its history over. Undo does not reach back across a
file: the thing it would put back is not on the screen to be looked at first.

The stack holds **200 steps**, and holds them as *differences*. The models this
is for are big — one landscape model in the corpus is 8 MB of JSON — and two consecutive
snapshots of an 8 MB model differ in a few dozen characters, so what is stored
is the characters between the longest common prefix and the longest common
suffix: thirty block moves on that model cost **31 characters** between them.
Taking a step costs one `JSON.stringify` of the model, 19 ms on those 8 MB and
0.05 ms on an ordinary one — against the 265 ms that model already spends
re-scanning its equations after every edit.

## A shape that paints nothing

A shape's **Fill** and **Line** can both be *none*, which is a real thing to
want: a group box that only carries a label, or a shape kept for its text.
Such a shape could be selected again only by a click within a few pixels of an
edge that nobody can see.

So an invisible shape shows a faint dashed outline while you are editing.
It is not part of the picture: **Save as picture** drops it, along with
everything else that is about editing rather than about the model, so what you
export is the shape as the model has it — nothing.

## Compressed model files

A model is repetitive text, so it compresses well — `examples/biosphere.json`
to a sixth of itself, a large assessment from 36 MB to 16 — and the file is
usually on its way somewhere: into a repository, attached to a mail, onto a
memory stick.

**Saving.** The **Save** button opens a dialog: *what* to write down the left,
*how* and *which of it* on the right.

| | |
|---|---|
| **Model** | the model on its own — JSON, ZIP or gzip |
| **Model with results** | the model *and the run it produced*, so it opens again without the solve |
| **Report** | the model written out to be read — as a Word document, a web page or LaTeX: see [A report of the model](#a-report-of-the-model) |
| **Results** | the series themselves — HDF5 or CSV |
| **Realisations** | what a probabilistic run drew: all of it — one row per output time, one column per realisation — their mean, or one realisation by its number |
| **Data** | parameters and lookup tables — Excel or HDF5 |
| **Run log** | what the solver did, as text |

**Results**, **Realisations** and **Data** have **Open in the Data
Browser** beside *Save…*: the same file, handed to the
[Data Browser](https://kvotab.se/rb.html) in a new tab instead of written to
disk. The browser reads HDF5 and nothing else, so that is what it is sent
whichever format the dialog is on.

Results, Realisations and Data are lists of named things, and so is *Model with
results*, whose list is the model's endpoints. For those the right-hand side is
**two trees**: what is not in the file on the left, what is on the right. Each
is laid out like the model tree in the left panel, sub-systems and all, with its
own **search** (wildcards work: `C*_out`) and its own filter by kind; *Group by
type* underneath puts a heading for each kind inside every sub-system. While a
search or filter is on, everything in the tree holding a match is open, and it
folds as the left panel's tree does: by a row's arrow, the arrow keys, a
double-click on a heading, or **Expand all** and **Collapse all** on the
right-click menu. A fold closed during a search stays closed while the search is
narrowed, and opens again once it holds a match it did not hold when it was
closed — one a wider search finds, or a block moved into it. Clearing the search
brings the tree back folded as it was.

Blocks move from one tree to the other by **dragging**, by **double-clicking**,
with **Enter**, from the **right-click menu**, or with the buttons between the
trees: **›** and **‹** move what is selected, **»** and **«** move everything
the search is showing, which is what makes "every far-field path" one gesture.
Selecting works as it does in the left panel: click, ⌘-click (Ctrl-click) to add
or remove one, shift-click for a range, ⌘A for everything shown. A selected
sub-system brings every block in it that the tree is showing, so with the search
set to `*_out` it moves only its `_out` blocks. A block brings every index of
it: move `Dose` and all four nuclides come. The head of each tree says how many
blocks it holds and how many series that comes to, and Save stays disabled
while nothing is chosen.

A row that cannot be written stays where it is and says why — *Nothing has run
yet*, *This needs a probabilistic run*, *The model has changed since this run* —
because "why is this greyed out" is the question a disabled control always asks
and almost never answers.

### The file a model is in

**The keyboard just saves.** **⌘S** writes straight back to the file the model is
in, with no dialog in between. **⇧⌘S** asks where to put it. The dialog is for
choosing; the key is for repeating yesterday's choice, and so is **Save to** in
the dialog, which names the file.

What is being typed when the key is pressed goes into the file with the rest. An
edit on the JSON tab that is not applied does not, unless that tab is in front: it
is no part of the model, and the notice of the save says that it is not in the file
(see [Editing it in the JSON tab](#editing-it-in-the-json-tab)).

**What is written is the model, and the run, as they are when the key or *Save…* is
pressed.** A large file takes a while to make, and the window that asks where to put
it can stand open for long. An edit made meanwhile is not in the file, and the dot
stays for it. Where another model has been opened meanwhile, the file still holds the
one it was asked for, the notice names it, and the next ⌘S does not write the new
model over it.

The button carries a **dot** whenever the model is not as the file has it, so
*have I saved this?* is answered by looking. A block moved on the diagram counts
as much as a number changed, and undoing back to what was saved takes the dot
away.

Which file that is:

- **a file you open** — with **Open…** or dropped on the window — when it is a
  `.json` or a `.json.gz`. An archive, or another tool's project, is not written
  back to, since the model alone would take the place of whatever else is in it:
  the first save asks;
- **the file you last saved to**;
- none, for a new model or an example, and the first save asks.

**A file that somebody else has written to is not written over unasked.** If
another window or another program has changed it since the model was last read from
it or saved there, or another model of this window has been saved in it, Save says
so and asks before it replaces what is there; **⇧⌘S** keeps both. It is said as this
window comes to the front as well, with **Open** for what the file holds by then.

Chrome and Edge let a page write to a file you have chosen, and ask you once per
visit whether this page may. Firefox and Safari do not, so there the file goes
wherever downloads go and every Save is a fresh download — there is no file to
write back to.

### The formats a model is written in

| | what it is | when |
|---|---|---|
| `.json` | the model as readable text | the default; what every other tool takes, and what a diff can show you |
| `.zip` | the same JSON, compressed | sending it to somebody — it double-clicks open on every desktop |
| `.json.gz` | the same, gzipped | keeping it under version control, or anywhere a command line will meet it |
| `.zip` **with results** | the model *and the run it produced* | sending somebody a result, or keeping one — see below |

Pick the format in the dialog, or just type the extension you want — the file
is written as whatever it ends up called, so typing `.zip` gives a ZIP whichever
entry was highlighted. The notice afterwards says how much smaller it came out.

Firefox and Safari have no system dialog a page could open, so the format is
chosen in this tool's own dialog, in every browser.

**Importing.** **Import…** reads the file first and then asks what to take out
of it — because the extension cannot answer that. A `.zip` from this tool is a
model *and* a run; a `.h5` is a table of parameter values, or a thousand
realisations of somebody else's near-field. So the dialog lists what the file
holds, one row each:

- **Model** — *Import blocks…* brings some of them into the model that is open,
  with a survey of what each one drags along; *Open it* replaces what is open.
- **A saved run** — opens the model with its results, no solve needed.
- **Data** — parameters and lookup tables, with the same searchable list and a
  dry run saying what would land before anything does.

Its chooser takes the data files as well as the model files — `.xlsx`, and
`.h5` as **Save → Data** writes them — and a data file dropped on the window
comes here too, since it has no model in it to open.

A row the file does not have stays and says so. Nothing is changed until one of
those buttons is pressed, and each of them asks again.

**Opening.** **Open…** replaces the model. All three formats open, and so does a
compressed `.eco` project (see [Importing Ecolego projects](#importing-ecolego-projects)). The format is read from the file's first four bytes rather than its
name, so a model somebody compressed and never renamed still opens, and so does
a `.zip` that a mail system decided to call something else. A ZIP is looked
*into*: one holding a `model.xml` is an `.eco` project, one holding a `.json`
is a model, and one holding neither says so rather than failing with a parse
error about a byte nobody wrote.

A large file takes a moment: the largest imported assessment, a 37 MB
`model.xml`, takes about a second here and two or three on a slower machine.
The bar in the footer says where the opening has got to — reading the file,
opening the archive, reading `model.xml`, reading the blocks, connecting them,
setting the model up — and moves on at each step, so a page that is working
does not look stuck.

Nothing is lost either way — the JSON inside a `.zip` is the same JSON, and the
model that comes back out is identical to the one that went in.

**A file that does not open** leaves the model that is open as it was. A file
that is not JSON is refused with the line where it stops being so. One that is
JSON without the form of a model is refused with the places where it differs, by
the block they are in: *“entries” of the transfer Runoff is a number, and should
be a list*.

**A file that leaves something out** opens. A setting of the run that is not in
the file gets the value a run takes for it, and its box shows which: 250 output
points, say, or a relative tolerance of 0.001. A number of a block's is not made
up: a parameter without one reads *no value* in the tree, on the diagram and on
its card, its box is empty, and it is listed above the tabs, as in [When a model
has a mistake in it](#when-a-model-has-a-mistake-in-it).

## The solver's own settings

Under **SIMULATION**, below the tolerances, is a fold called **Advanced
settings**, as in facsimile.html and rtm.html, holding four settings of a run by
any solver — *Cannot go negative enabled*, *Mass balance*, *Split into parts* and
*Rates every* — and then those **that the chosen solver actually reads**, and no
others. Leave one of these empty and the solver
chooses for itself, which is almost always right — and **the box says what that
choice is**, greyed: `auto: 1e6` for the step budget, `auto: 100000` for the
longest step, `auto: estimated` for the first; a choice left alone reads
`auto (max)`. They are this solver's own numbers for this run: the longest step
is a tenth of the run for `ndf`, `ros23` and `dp45` and has no limit in the
ported solvers, and the error norm is the maximum in `ndf` and the root mean
square in the ported ones.

Every row of the Simulation section — these and the ones above them — has a
small **(i)** at its right-hand end, after the box. It opens a panel over the
right-hand side of the window saying what the setting does, what the box holds
now, what empty means and what number that comes to, what the choices are (the
one in force marked), and where the setting is kept in the model file. The panel
stays open while you edit and follows the model: choose another solver and the
defaults it lists are that solver's. Another (i) replaces it; the same (i), the
× in its corner or Escape closes it.

The same (i) is at the end of the **MODEL**, **SIMULATION** and **INFORMATION**
headings, saying what the section holds; beside the tree's search box, saying
what the search, the filters, the **Add** tabs and the rows themselves can do;
and in the title bar of every settings window and dialog, saying what it is for
and what each of its parts does — a block's window describes that kind of block.
Opened from a window, the panel stands beside it, or over its edge below its
title bar where there is no room, and Escape closes the panel first and the
window on the next press. Every panel ends with **Read more in Help**, which
opens this Guide at the section that says the rest.

The same settings go by the same names in all three pages, where the name fits
the sidebar's column, and the NDF reads the ones facsimile's NDF reads. Norm
control and the first step are this one's own; the Newton tolerance, Jacobian
reuse and the minimum order belong to the vendored methods in both, since the
NDF's Newton has its own convergence test and keeps a Jacobian until it stalls:

| | what it does | read by |
|---|---|---|
| **BDF formulas** | the plain backward differentiation formulas: every κ of the NDFs zero. Off, since the NDFs take fewer steps for the same answer; on to see what those terms buy, or to match a result worked out with BDF. On QNDF it gives QBDF | `ndf`, `auto`, `qndf` |
| **Maximum step** | the longest step the solver may take | all |
| **First step** | the first step to try | all |
| **Step budget** | how many steps before it gives up and says so: a whole number | all |
| **Maximum order** / **Minimum order** | cap and floor the variable-order formulas, each a whole number from 1 to 5; set both equal for a fixed order | `ndf` and `auto` (maximum only), FBDF and QNDF, `auto_julia` |
| **Norm control** | judge the error against the norm of the whole solution rather than component by component (MATLAB's NormControl) | `ndf`, `auto` |
| **Error norm** | the largest of the components' errors, or their root mean square | `ndf`, `auto`, and the vendored methods except Radau, which uses its own |
| **Stall tolerance** | how large a Newton correction may be and still be taken once it has stopped shrinking | `ndf`, `auto` |
| **Newton tolerance** | how tightly each stage's iteration must converge | the vendored methods with a Newton iteration |
| **Jacobian reuse** | how many steps a Jacobian may be reused: a whole number | as above, except `fbdf_krylov`, which has none |
| **Steps at the floor** | how many failing steps at the smallest representable size may be accepted in a row, a whole number; empty is the solver's own rule, which for `ndf` is twenty failed error tests and no failed Newton iteration | `ndf`, `auto`, the vendored methods |
| **Iteration matrix** | factorise I − hJ with the sparse LU that keeps its pivots from one factorisation to the next (*sparse LU, pivots kept*), the sparse LU that chooses them every time (*sparse LU*) or a dense LU, or let *auto* measure the fill and choose. The vendored methods have no LU that keeps its pivots and use their sparse one for it | `ndf`, `auto`, the vendored methods that factorise one |
| **Jacobian** | generated from the equations, or differenced through the same pattern (*finite differences*): the check to run when the generated one is in doubt | every stiff solver but `fbdf_krylov` |
| **Absolute tolerance follows the solution** | see below | `ndf`, `auto`, the vendored methods |

**What the chosen solver does not read is named rather than hidden.** At the
foot of Advanced settings there is a line — *"stiff, Rosenbrock 5 does not read
the BDF switch, the maximum order, the minimum order, norm control, the stall
tolerance, the Newton tolerance and how long a Jacobian is reused, so they are
not shown"* — because a knob that silently does nothing is worse than a missing
one: nothing on screen would tell you which it was. The SciPy solvers read none
of the settings in the table, and with one of them the line is all that follows the first four. A Rosenbrock method is linearly implicit, so there is no Newton
iteration to give a tolerance to, and it re-forms its Jacobian every step by
definition, so there is no age to set.

## Letting the tolerance follow the solution

**Absolute tolerance follows the solution**, under Advanced settings, is a trade, and worth
understanding before switching it on. Normally a component is judged against an
absolute tolerance fixed before the run — so a nuclide that grew in to 10¹² and
decayed back to 10⁻⁴⁰ is still being resolved to `abstol`, orders below anything
it ever was, and most of the solver's work goes into a number nobody reads. With
this on, after every accepted step a component's absolute tolerance is raised to
the relative tolerance times what it now holds, where that is larger: each
component is judged against the largest it has ever been.

On a decay chain that is most of the work:

| | fixed | floating |
|---|---|---|
| `decay-chain.json`, variable-order | 1,973 steps | **512** |
| the same, FBDF | 3,399 | **886** |
| the same, Rodas5P | 762 | **193** |

**It only ever loosens, which is the point and the risk.** A quantity that
peaked high and then decayed is no longer controlled in its tail: on
`biosphere.json` one nuclide comes out as 94 Bq where it should be 41. So it is
off by default, and a result that leaned on it is worth checking against a run
without it — the run log records that it was on.

`ndf`, `auto` and the solvers from DifferentialEquations.jl can do it. With
`ros23`, `dp45` and the SciPy solvers the switch is not shown, and the line at the
foot of Advanced settings names it among what they do not read.

## Is the run resolved?

A run is solved to the two tolerances the Simulation section gives, and nothing
in it says whether they were tight enough for this model: a run made too loosely
draws a believable curve that is out — a peak a little low and a little early —
and looks exactly like one that is right. The way to know is to run again with
the tolerances tighter and see whether anything moves. **Check the run…**, under
the tolerances, does that for every state at once.

It solves the run on show again with both tolerances a hundred times tighter —
a compartment's own absolute tolerance too, and the relative one no lower than
10⁻¹², as tight as the formulas gain from — with the step budget ten times larger
where the model sets one, the method and everything else the run's own, and
reports at the run's own output times, whatever it chose them by. Each state's
largest difference over the run is then taken as a share of its size: the most
it reaches in either run, or the absolute tolerance over the relative where that
is more, since a state smaller than the run was asked to resolve is not judged
on its last digits.

| | |
|---|---|
| **holds** | no state moved by 0.1 % of its size |
| **nearly holds** | none moved by 1 % |
| **does not hold** | something moved by more: what is read off its curves is out by about that much |

The states that moved most are listed, with how far, when, and what each run
has there, under what each run was solved at and how long the careful one took.
**Run with the careful setting** writes the tighter tolerances into the model,
as one edit that one undo takes back, and runs it.

The careful run is solved in a worker of its own, from the run as a save writes
it, so the run on show is not touched and **Stop** stops only the check. It is a
check of the run in front of you: a model edited since its run is run first, and
a replayed realisation is checked as the run it came from. A run an engine on
this machine holds is checked there instead: the engine solves the careful run
beside the run it holds and sends back only the answer, so nothing is fetched
into the tab and the run stays where it is — on a large assessment seconds
rather than a minute. One the engine no longer holds is checked in the tab.

## The mass-balance audit

**Mass balance**, under SIMULATION in Advanced settings, is a check to run, not a way to run. Switch it
on and the run carries a budget for every radionuclide (and one for the
compartments that are not indexed by one): what came **in** from outside, went
**out**, was lost to **decay**, gained by **ingrowth**, moved by an **explicit**
dy/dt term, or moved **between** families — a per-nuclide compartment draining
into one that is not indexed. At every output time the inventories are checked
against it:

```
Σ inventory(t) − Σ inventory(0) = in − out − decay + ingrowth + explicit + between
```

and the status line says how it went — `mass balance closes (9e-11)` — with a
line per radionuclide in the tooltip and in the run log:

```
Sr-90: holds 345.8 at the end = start 1000 + in 2000 − out 925 − decay 2129
       + ingrowth 0 + explicit 400; residual -1.4e-8 (6.7e-12 relative, worst at t = 76.9 year)
```

The budgets are integrated by the solver with everything else, and every solver
here is linear in the state, so this closes to within the solver's tolerance —
round-off with an explicit solver, about the relative tolerance with an
implicit one, whose Newton iteration stops there — unless something outside
the equations moved mass. The one thing that does is **cannot go
negative**: a compartment held at zero while its equations pushed it below has
had mass put back that the equations took away, and the audit shows it as an
open balance where the held-at-zero count only says it happened. That is what
it is for.

A radionuclide that never holds or moves more than the absolute tolerance of
its compartments is not audited: the solver keeps a state to within that
tolerance and promises nothing finer, so what such a budget holds is round-off
from the rest of the model. Its line says so, and it is left out of the verdict.

It is a check of the bookkeeping, not a conservation law: in becquerels the
total is not conserved, since decay changes activity by the ratio of the
half-lives, and the audit does not pretend otherwise. It costs `6 × (nuclides +
1)` extra states, and because the budgets take part in the solver's step-size
control the curves are the plain run's to within the tolerance rather than to
the bit. That is why it is off by default, and saved with the model as
`simulation.mass_balance`.

The analytic Jacobian stays. Nothing in the model reads a budget, so the solver
needs a budget's row of df/dy only as far as its method uses it. The NDF solver
(the default) gets only the diagonal of those rows: its Newton iteration reaches
the same answer without the rest, and the audit adds nothing to its matrices.
The two Rosenbrock solvers put the matrix into their formula, and the ported
solvers colour it for themselves when they difference it, so those get the rows
whole. A radionuclide's rows reach every compartment it is in, so each matrix
they form takes more evaluations of the model. The Generated code tab says
which a run had.

## Where the inventory goes

The audit says whether the books close; **Where it goes…**, under the
tolerances in the Simulation section, says *by which route*. For one nuclide at
a time — chosen at the top, the one with the most at the start to begin with —
it draws the run on show as an account, at the time the slider names:

- **a flow diagram**: the compartments in columns, in the order the inventory
  reaches them, with what came in from outside and what grew in from parents on
  the left, what left the model and what decayed on the right, and a band for
  every route as wide as the amount it has carried. A route back to a column
  already passed — a back-flow, a loop — is drawn dashed. Each compartment says
  what it holds at that time;
- **where it is**: what each compartment holds over the whole run, stacked, with
  what has left and what has decayed on top, so that the height of the whole is
  what there has been to account for, and a line at the slider's time; and
- **every route**: a row each, the largest first — a transfer, a source, decay,
  ingrowth from the parents — with how much it carried and its share of all
  there was.

A line above them says it in a sentence: of so much at the start and so much
that came in, how much is held, how much has decayed and how much has left.
The amounts are in the unit of the compartments shown, as the run's series of
them say it; where those are in more than one, the amounts are written bare and
the chart and the table say *mixed units*.

**Show** says what a box stands for: each compartment, or the sub-systems at a
depth — a box per vault of an assessment rather than one per compartment of it
— with the routes between them added up and those inside one left out, so that
each box's books still close. The levels offered are the ones the model has,
each with how many boxes it leaves that hold or carry a millionth of all there
was, and the window opens at the finest with no more than forty. The chart
stacks the eight largest one by one and the rest as one layer.

Each route's amount is worked out from the run as it stands, by the run's own
arithmetic: a transfer carries its value — its rate times its availability —
times what its donor holds, or its value alone where it is an absolute flux; a
source delivers its value; a compartment loses its decay constant times what it
holds and gains its parents' share of theirs. Each is worked out at every output
time and added up between them by the trapezium rule, as an
[Integral](#numbers-read-off-a-finished-curve) is, so a route is as good as the
output grid is fine. A waste package's two inventories are in the account too:
what fails moves from the intact packages to the exposed inventory, and the
release leaves that. Nothing is solved again and nothing in the model or the run
changes. A run kept by an engine on this machine is accounted for by the engine,
and only the account comes to the page.

What no route here accounts for — an explicit dy/dt term, a far-field path's
return, an event's jump, and the summing between the output times — is each
compartment's change less every route. It is drawn and listed as **Not accounted
for** rather than spread over the routes, and the line above says how much of
the whole it is. On the bundled examples it is a few parts in ten thousand,
which is also how closely each total agrees with the audit's.

## A run on the diagram and the grid

A chart says how one quantity changes; the diagram says where everything is.
**Results** — on [the bar over the diagram](#the-bar-over-the-diagram), beside
the zoom of the Matrix tab, and under **Show** on the canvas menu — puts the
run on show onto both: for one nuclide at a time, at one of the run's output
times,

- **a block** that holds some of the nuclide is filled by how much it holds,
  from pale for the least to deep for the most, with the amount on the line
  under its name. A compartment is counted over its other indices — one indexed
  by nuclide and by landscape object is the sum over the objects; a set of
  waste packages is what is inside the intact ones and what the failed ones
  have exposed; a far-field path is what its fracture and the rock beside it
  hold, as far as its release point;
- **a sub-system and a folded group** are filled by what everything inside
  them holds, added up, so the top level of an assessment is its vaults, each
  in the colour of its whole inventory; and
- **a transfer or an inflow** is drawn as wide as what it carries at that
  time: its rate times its availability times what its donor holds, or its
  value where that is the flux itself — the arithmetic of
  [Where it goes](#where-the-inventory-goes), whose rows are these lines added
  up over time. On the grid a transfer's square is coloured instead, with the
  number in it in place of its rate, and several fluxes across a folded edge
  are coloured by what they carry between them.

Blocks that hold none of the nuclide — expressions, parameters, a compartment
of something else — and the dotted arrows of what reads what stay as the model
has them. A block drawn too small for a second line shows its colour alone; its
number is on its tile of the grid.

A strip along the foot of the diagram, and one under the grid's zoom, holds
what there is to choose. The two say the same: the time, the nuclide and the
scale are one choice for both views.

| | |
|---|---|
| **▶** | Plays the run from the time on show to its last, and from the first where it is at the last; a run of thousands of output times is played in steps of several. A second press, or a hand on the slider, stops it. |
| **The slider** | Goes over the run's output times one by one — by their order, not by the clock, so a run reported densely in its first century is not squeezed into the first hair of the slider. The arrow keys step it, and the time is written beside it. It opens at the last time. |
| **The nuclide** | The ones the model's compartments are indexed by, the one with the most at the start first, which is also the one shown to begin with. A model whose compartments are not indexed by nuclide has one entry. |
| **The scale** | **Log**, over three, six, nine or twelve decades below the most, places an amount by its order of magnitude; **Linear** by its share of the most. Six decades to begin with: a release is often a millionth of what the waste holds, which a linear scale draws as nothing. The choice is remembered by this browser. |
| **held · carried** | The keys: the least and the most the colours and the widths stand for, with their units — the compartments' own for what is held, as the run's series of them say it, that per unit of the model's time for what is carried. Compartments that state mol are in mol, whatever the model's decay unit, and stable carbon on a catalogue that carries it is in its own kgC. Where the compartments are in more than one unit, the amounts are written bare and the keys say *mixed units*. On a log scale the least is written with ≤: everything at or below it is drawn alike. |
| **×** | Stops showing the run, as a second press of **Results** does. |

**A colour means the same amount at every time.** Each view's scale runs up to
the most anything drawn in it comes to over the whole run, not at the time on
show, so the picture can be watched changing — a vault paling while the rock
downstream of it deepens. And it is the view's own: a sub-system's canvas is
read against the most held in that sub-system, not in the model, since against
a vault's inventory everything downstream of it is one colour. So the same
block may be one colour on its own canvas and another seen from the level
above; the keys say what each stands for.

The numbers are the run's own, read as they stand: nothing is solved again, and
a negative amount a solver left behind in an emptied compartment is written as
it is. Choosing another nuclide works its numbers out afresh, which on a model
of a thousand compartments takes a second or two; moving the time does not. A
run kept by an engine on this machine is read by the engine, over the states it
keeps, and only these numbers come to the page: the run stays where it is, and
on a large assessment a nuclide's numbers come in under a second.

After an edit the run stays in view, with a line on the strip saying that it is
out of date and what has changed, as the chart has over its curves. A new run
takes its place, at the same nuclide and the same place on the slider. Nothing
here changes the model or the run, and neither the switch nor the time on show
is saved with the model: a model opens with the run put away. The colours
follow the theme — pale to deep on a light page, and the other way round on a
dark one, where the most is the brightest.

## Solving a model in parts

**Split into parts**, under SIMULATION in Advanced settings, decides whether a model that falls apart
into independent parts is solved a part per core. Most assessments do: each
decay chain is a system of its own, joined to no other by any transfer, rate
or expression. The parts are found from the model's own Jacobian, so nothing
has to be declared; a chain stays together, and so do nuclides of one element
that share a solubility limit.

- **auto** (the default) splits when it expects the split to be clearly
  faster on this machine. A model it has not yet timed is split only from 2,000
  states up, and only when its largest part is small enough to promise at least
  1.6× over the cores there are. Once it has timed a whole solve it splits when
  that solve took more than 1.5 s and the parts are expected to be at least
  1.2× faster. Once it has timed both ways of solving a model, it takes the
  quicker: the split, where that was at least 1.2× as fast as the whole.
- **always** splits whenever the model can be split, even when that is slower.
- **never** solves the whole model as one system.

Each core is given its share of the parts as one model — every other material
switched off — which it builds once and solves on the output grid at its own
steps, and the states are filed back into the whole model by name. So
everything after the solve is exactly as for a whole run: every series, the
table, the exports, the dataset. The run takes as long as its slowest share
and its build; the others run beside it. Once a whole solve of the model has
been timed in this browser — on an engine on this machine, once any run of it
has — **auto** gives each part a share of its own instead, the cores taking
them one after another, the largest first: parts solved together take the small
steps the fastest-changing of them needs, so solved apart they take fewer steps
in all, though each is built on its own. The Julia and Python engines, where a
build is dear beside a solve, do so only where the builds are expected to cost
less than the steps they save. An assessment's run on the C++ engine then takes
little more than its largest part alone, on four cores as on ten.
On the C++ engine, cores with no part left help the parts still
running solve their matrices and work out their derivatives, to the same
numbers: on an assessment its largest part, which the run waits for, then
takes more than a quarter less time, and the run about an eighth less. A
large model solved whole there — **never**, or one that cannot be split — is
helped the same way by the cores it would otherwise leave idle: an assessment
solved whole on ten cores takes about two fifths less time, to the same numbers.
**always** still shares the parts out a share per core.

**On the Python engine a share is solved in a process of its own**, and ten of
them take a second or two to start. So **auto** divides a model there from
10,000 states up, and once a run of it has been timed, only where the whole
solve takes more than 1.5 s. The engine keeps the processes for two minutes
after a run, for the next one, each holding some 200 MB of memory, or more for a
very large model; a probabilistic run lets them go before it starts. So the
first run of a large model in parts takes about as long as one solved whole, and
the runs that follow it are solved in about a third of the time. No more
processes are started than half of the machine's memory has room for, and the
run log says when that was what decided.

**A model that has only ever been split is compared once.** How much a split
gains depends on the browser and the machine as much as on the model, and
the only way to know is to time both. So the run after a model's first split
starts whole, and the bar says so. A whole solve that turns out quicker, or
nearly as quick, finishes, and from then on the model is solved whole here.
One that has taken as long as building the model again and solving it in parts
would, and is not near its end, is stopped and the model solved in parts
instead: that run takes about twice as long as a split, once. The run log
says which it was, and from then on what was timed: *measured at 2.0× the last
time*. What is timed is kept in this browser, not in the model, under the
simulation settings a solve's cost follows — the time span, the solver, the
tolerances, the output times — so the same model over another span is timed
afresh. Nothing is kept from a run during which the page was in the
background: a browser holds a tab it is not showing back, several times over,
so a long run is best left in front.

**A model run again starts its parts at once.** The page keeps its worker
between runs, and the worker remembers how it divided the model the last time;
this browser keeps that too, beside the times, so that a model's first run in a
page opened again, or after **Stop**, does the same once the browser has split
the model. A run of the same model — the same materials on and off, the same
simulation and split settings, the same number of cores — starts those parts as
soon as it has read the model, so that they are built while the whole model is:
on all its cores but one, so that no more models are built at once than there
are cores. Once the whole model is built, the run keeps the parts if it would
divide the model the same way, and the last core starts on the parts left;
otherwise it lets them go and starts its parts afresh. Either way the results
are those of a run that did not, to the last digit: only the time changes. On an
assessment split on six cores, a run that started its parts so took about 19
seconds where one that started nothing early took about 20. What the browser
keeps of a division is numbers — which of the model's materials went together,
by their place in it, and on how many cores — and a run of the model that is not
split lets it go. The run log says when a run's parts were started so, and on
whose division.

**How many cores is also a question of memory.** Every core's worker builds a
model the size of the whole one — switching materials off shortens what the
code loops over, not the code — and all of a page's workers share one budget
of memory in the browser: past it, the whole tab closes, not only the run. So
a split uses no more workers than the model's size leaves room for, and no
more than half of what the browser says the machine has, and the run log says
when memory was what decided. The workers share the browser's room for
compiled code too, and a model whose code is very long and does not repeat is
given fewer of them for that. It never uses more than four for shares of the
parts, and six for parts solved apart, which the workers take as they come
free: past that, the workers slow each other down more than they share out,
since their solves share the machine's memory and caches, and a large model's
split on eight workers can take longer than on fewer, or than its whole
solve.

**A probabilistic run is split as well, where the memory says so.** Its
realisations are solved side by side, each whole on a core of its own, as many
at once as the memory has room for; where that is fewer than the cores, they
are solved one after another, each in its parts. See *A probabilistic run*. On
the C++ engine they are solved two at a time in their parts wherever a run of
the model would be split and is expected to be at least half as many times
faster as there are cores: see *Solving on an engine on this machine*.

**The parts agree with a whole solve to within the tolerance, not to the last
digit.** Each part takes the steps its own states need rather than the steps
the stiffest state anywhere needs, which is the point. Within the tolerance
means what the tolerances allow at the steps a part takes: a state much smaller
than the rest, held only to the absolute tolerance, can stray further solved
in its part than solved whole, where the stiffer states keep the steps short.
On an assessment with both tolerances at 10⁻³, a compartment that holds at
most 0.23 Bq and empties within a few years came out 30 % of that off at one
output time with its part solved on its own, and within a tenth of a per cent
solved whole; every series that rises above 10 agreed within about 1 %. Tighter
tolerances narrow it, at the cost of time. The setting is part of what a run
is of, so changing it solves again.

**A far-field path keeps the whole model's layers.** A path's matched layers
are sized by every nuclide on it at once, and a part holds only some of them:
left to itself, a part with an independent tracer would lay out a first layer
several times thicker than the whole model's, and solve another path. So the
layers are laid out once, from the whole model at the start of the run, and
every part holds those: the far-field example with I-129 beside its U-238
chain agrees with its whole solve to a few parts in a billion of the peak,
where a part left to lay out its own would put I-129 3 parts in ten thousand
out.

The status line says `split 4 parts on 4 cores` when a run was split, and its
tooltip lists the parts with their steps and times; the run log says why a run
was or was not split. A model is solved whole, whatever the setting, when:

- it carries a delay, a snapshot or a trigger, whose reach the Jacobian does not
  show, so a split could not be proven safe;
- its results are reported at the solver's own steps, which would differ in
  every part — choose a list of times under *Time spacing*;
- it uses a SciPy solver;
- it has no materials to divide it by, or it is one part;
- the browser cannot start a worker from a worker, or the run has one core.

With several scenarios running together, the cores are shared between them,
so several scenarios each divided into parts do not ask for more threads than
the machine has. A split that does not add up — a part that fails, parts that
come back on different times — is solved whole instead, and the log says so.

## The run log

Every run keeps a log — **log** at the right of the status line opens it — of
what the run was, in words that survive it: the program build and the time,
the model's name, every simulation setting (solver, tolerances, output grid,
decay unit, the decay-chain ceiling if one is set), the solver's account of the
run (states, steps, rejections, function evaluations, how df/dy was obtained,
events and restarts), what was held at zero and for how long, the mass-balance
audit when it is on, and — when a probabilistic run or a tornado stands — its
seed, sampling, correlations, failures and categories, and of a parameter sweep
the values it was run at. A replayed realisation says which it is and lists the
value every input took, and so does one of a tornado's runs. A run made at other
values than the model's, from a sweep or an optimisation, says at which.

**It is of the run, not of the model as it stands.** An edit made since, another name
or another unit of time changes no line of it.

The window scrolls through all of it; **Expand** fills the window with the log
and **Shrink** puts it back. **Copy** puts the whole log on the clipboard,
however little of it is in view, and says how many lines that was. **Save as
text…** asks where to put the file, as saving a model does; Firefox and Safari
have no such dialog, so there it goes wherever downloads go and the notice says
so. **Save → Run log** shows the same text before writing it, and writes exactly
what it showed.

It is the audit trail: six months on, somebody asks which tolerance, and the
status line knows only of the last run.
**Save → Model with results** writes the log into the archive (`results/meta.json`),
and a saved result opened later shows the log it was saved with first, under
*as saved with the results*, before the account of the opening.

## Saving a run, and opening it again

**Save → Model with results** writes the model *and the run it produced* as one
`.zip`. Open
that file and the curves are there — the chart, the table, the CSV and the HDF5
export, all of it — with nothing solved, auto-run or not. On the largest assessment here a run is
sixteen minutes in the solver and forty-three end to end, which is the whole
argument for it.

**What is in the file is the state vector, not the series.** Every other series
this editor shows is worked out from the states when something asks for it, so
the file holds what the solver produced and not the hundreds of thousands of
lines that follow from it — the difference between about 80 MB and about 2.8 GB
for the same information. It is also the difference between a picture of a run
and the run itself: what opens is a *live* result, and a series nobody has
looked at yet is worked out the moment you ask for it, exactly as after a solve.

It is an ordinary model file as well. The model sits at the root of the archive
where a plain compressed save puts it, with the run beside it under `results/`,
so anything that reads a `.zip` model — including an older build of this editor
— opens the model and ignores the rest.

```
four-compartment.json      the model
results/meta.json          the run report, and what the numbers mean
results/t.f64              the output times
results/y.f64              the state vector at each of them
results/held.i32           what the zero-floor held, and for how long
results/mem.f64            the histories of the blocks that remember
```

**The blocks that remember are in there too** — a peak, a running mean, a
snapshot, a delay. Their values are accumulated *during* the integration rather
than worked out from the states, so a file without them would reopen with a
model that has never run and report a peak dose of nothing much. (Re-running
after an edit refuses to reuse states for exactly this reason; here the model
travels in the same file as the run, so there is nothing to prove and the
histories simply come along.)

**What it refuses.** The archive records what its numbers mean — every entry of
the state vector and every recorder slot, by the name and offset the model gave
it. Opening checks that against the model in the same file, and a mismatch drops
the results and says so rather than drawing plausible numbers under the wrong
labels. Saving refuses too, if the model has changed since the run: that is the
same dot the **Run** button is already showing, and a file pairing this model
with last model's results would be a lie the layout check could not catch. So it
does where what is on the chart is another run than the model's own — a realisation
run again, one of a tornado's, or a run at values that the model does not hold. The
row says which, and **Run** puts it right.

**Every file it writes opens again.** Opening decompresses at most 256 MB of one
archive — a guard against a file built to exhaust memory — and a large run can
be more than that. Past that allowance the writer stores the rest of the
archive instead of compressing it, since stored data is not decompressed: the
file is larger than it could have been, and it opens.

**And its probabilistic run.** Where a probabilistic run of the model stands,
**Model with results** offers to take it too, and says what it would add to the
file. Ticked, the archive holds the realisations themselves — every realisation
of the series the run kept, the value every sampled input took, and which
realisations integrated:

```
results/sample/meta.json    what it holds, the design, and the run's statistics
results/sample/t.f64        the times every realisation is reported at
results/sample/series.f64   the series it kept, one realisation after another
results/sample/draws.f64    the value each sampled input took
results/sample/ran.u8       which realisations integrated
```

and the file opens with its bands, its distributions, its categories and *What
drove it* as the run left them, without a realisation being run again — the
same numbers to the last digit, since they are written in the precision the run
held them in (`series.f32` for a sample too large to be held in double). A
varied parameter is not written as a series: its values are its draws. What can
go in is a sample of the model in the file at its own values, so one made at an
app's controls is not offered, and one past a gigabyte is not either: **Save →
Realisations** writes that as HDF5. A sample that will not read back is said,
and the run beside it opens without it.

**Opened on an engine.** With an engine on this machine chosen beside **Run**
(see *Solving on an engine on this machine*), the browser reads only the model
in the file, and the file goes to the engine as it is. The engine opens the run
in it, checked against the model as the browser checks it, and then the
probabilistic run beside it, and keeps both as it keeps a run it made: the
chart, the table and the rest ask it for what they show. The run of an
assessment, a gigabyte in its file, opens without its states coming into the
tab, and opening asks first about a large file only where the model in it is
large itself. Where the engine cannot open the file, the browser reads it.

## The chart and the table

What the Chart and the Table show is picked in the tree on the left, a block at
a time, and a block is drawn as one thing: a line per index, in that index's own
colour, with the block's total. The line above the chart says what is on it and
holds how it is drawn.

### Picking from the tree

Beside the Chart and the Table, every block in the tree has a **box**. Ticking it
puts all of the block's series on the chart, or takes them off; it is half
filled when some of them are on. A block's arrow **opens** it into its indices —
a row per index of its first list, each opening onto the next, `Water ▸ I-129 ▸
Lake` — and every row has a box of its own, so one nuclide, or one nuclide in
one landscape object, is a tick away. A row that is a single series shows, once
it is on, the line it is drawn with.

- **⌘-click** (Ctrl-click) a block to add it to the chart, or take it off, as
  well as selecting it beside the others: the gesture the Data Browser at
  kvotab.se compares datasets with.
- **Alt-click** a box for that block or index and nothing else.
- With several blocks selected, ticking one of them ticks them all, so a handful
  go on at once.
- **Space** on a row ticks its box, as it does a checkbox; **Enter** still
  selects.
- A sub-system opens and closes where it is, rather than taking the page to the
  diagram, and a folded one with something on the chart wears a dot.

**The endpoints come first.** The tree opens with the model's endpoints at its
top — the blocks it keeps as its results, by their full names (see [Choosing
endpoints](#choosing-endpoints)) — and the chart opens on the first three of
them. An assessment of forty thousand series opens on the release from the near
field and from the geosphere, a panel each with every nuclide, rather than on
whichever compartment happens to be last; one whose list names three hundred
blocks opens on its first three, and the rest are a tick away. A list of more
than 200 shows its first 200 and says how many more there are: the **☆** beside
**Collapse** shows every one of them, by sub-system. The **star** at the end of a block's row adds it
to the endpoints or takes it off: it shows on the row the pointer is on, and
stays on those that are. A star is an edit of the model — undoable, saved with
it — and runs nothing. A model with no endpoints opens on its compartments.

**Only the endpoints.** The **☆** over the tree, beside **Collapse**, narrows it
to the endpoints: filled, the tree holds nothing but the blocks whose star is
filled and the sub-systems they are in, opened down to every one of them where
there are at most 200 — more, and the sub-systems start folded, to be opened
one at a time — and the list at its top goes, since it would be every row twice. **Expand all**,
**Collapse** and the arrows fold it as usual, and the search narrows it further.
Pressed again, the star brings every block back, folded as it was.

**Above the chart, a chip per block** says what is on it and how many of the
block's series: `Outflow 54`, `Water 4 of 12`. Click the name to find the block
in the tree, × to take it off; **Clear** takes everything off. A series picked
on its own has a chip of its own, with its line.

**Find lines…** opens the other way in: every series in the model as a chip,
with a search across blocks, the kind chips and a filter per index list (see
**Choosing what to chart** under [Your first model](#your-first-model)). It is
the way to put one nuclide on from every block at once: `*I-129*`, then **Show
these**. It is beside the Table as well.

### A block drawn as one thing

A block over the nuclides is drawn as **a line per nuclide, in that nuclide's own
colour and pattern**: I-129 is the same blue on every chart, whatever else is
drawn beside it, so a nuclide is read off a chart without going to the legend
once it has been read there. The colours are the Data Browser's, which also
names the repositories, pathways and exposed groups a safety assessment
reports, so a run opened there from here (right-click the Table) is drawn in the
same colours. A colour that would hardly show on the chart's ground — white or
cream on the light theme, navy or black on the dark — is made lighter or darker
in the same hue, just far enough to stand off it. An index the table does not
know takes the palette's colour at its place in its own list, which is the same
on every chart.

**Total** draws each block's lines added up, in the text colour and a little
thicker, first in the legend. Under a sample (see [A probabilistic
run](#a-probabilistic-run)) each line is the median or the mean of the
realisations with the spread behind it in the line's colour, and a total adds
the lines drawn without a spread of its own: the means of the realisations add up
to the mean of the sum, while the medians add up to no median of anything.

**A block over two lists** — `Water [Radionuclides × Object]` — says beside its
chip which list its **lines** are, and for the other one of three things:

- **a panel each** — a panel per object, the nuclides in each; the default for
  up to six of them;
- **added up** — one panel, each nuclide's line the sum over the objects;
- **one** of its indices — `Lake` — and the rest left out; the default for a
  longer list, where a panel each would be a stack of dozens.

Choosing `Object` for the lines turns it round: a line per object, and a
choice of nuclide.

**How many.** A panel draws up to 300 lines and a chart is cut into at most 12
panels; what does not fit is said under the chart. **Lines**, on the line above
the chart, draws only the largest few of each panel — by how high each line
goes — and keeps every total.

### Panels, or one chart

**Panels** draws a panel per block, stacked over one time axis that is lettered
under the last of them. Zoom or pan one and the others follow in time, each
keeping its own values: two blocks are often two quantities — a release in
Bq/year and an inventory in Bq — and one axis for both would be right for
neither. Past a few panels the stack scrolls rather than squeezing them flat.

**Same chart** draws the blocks in one chart. A block after the first draws its
lines thinner where they are the same nuclides, so the colours still say which
nuclide and the width says which block, and its total is named after it:
`Water total`. Blocks in different units share the one axis, which names every
unit, and the line above the chart says the values are not comparable; a block
is totalled only over lines of one unit. A block's own choice of **a panel
each** still cuts it into panels.

### The chart’s settings

The line under the chips:

- **Time** and **Values**, `lin` or `log` — the scales, saved with the model (and
  on the chart's right-click menu) — each with a **prefix** for its unit beside
  it, P down to f: **k** shows Bq as kBq and the numbers divided by a thousand,
  **µ** shows Sv/year as µSv/year and the numbers times a million, and **k** on
  the time axis shows years as kyear. A unit that has a prefix already takes
  the two together (mSv with k is Sv); one that cannot take a letter — m3, a
  rate in 1/year, a unit of its own — is written with the power of ten
  instead, `10³ m3`. It is lettering only: the numbers are moved by their decimal
  digits, the boxes for the axes read and show them in the prefixed unit, the
  Table and the exports keep the model's own, and the prefixes are saved with
  the model, with a preset and with a view.
- **Axes**: four boxes, the time axis from and to and the value axis from and to.
  Empty is where the data put it, and the box says, greyed, where that is now. A
  comma is a decimal point: `1,5e-2`. A double-click on the chart goes back to the
  axes as they were set.
- **The lock** keeps the axes where they are on screen, whatever is charted
  next — the way to flip between two blocks at one scale. Clicking it again gives
  them back to the data.
- **Presets**, the box beside the lock: *Save these axes…* keeps the ends that
  were set, by name, with the model — leaving the others to follow the data — or,
  zoomed or with nothing set, the window on screen. Picking one puts its scales
  and its window back; **Auto range** lets go.
- **Total**, **Peaks** — each line's highest value beside its name in the
  legend — **In view** — the legend names only the lines with something inside
  the window and counts the rest — **Limits and data**, where the model has any
  (see [Limits and measured data](#limits-and-measured-data)), and **Lines**.

**The legend** has an entry per line, and a line drawn in several panels once:
`I-129` in the lake and in the mire is the same line. The totals come first and
then the lines by how high they go, which is the order a chart of fifty nuclides
is asked about in. Past a few rows it scrolls.

**A name in the legend picks its line out.** With the pointer over the name the
other lines are drawn faint and under it, bands and the names at the right-hand
edge with them, in every panel the line is in — a panel it is not in stays as
it is. A press on the name holds it so until the name is pressed again, which
is how it is done from the keyboard or on a touch screen; the pointer over
another name shows that one for as long as it is there. Nothing is taken off
the chart, and the readout under the pointer still lists every line.

### Saved views

**Views ▾** above the chart saves what is on it by name, with the model: the
blocks and series picked, the layout, each block's choices, the axes and the
settings. Picking a saved view puts all of it back. A block picked whole is
saved as the block, so next time it is every series the block has, a nuclide
added since included; a block picked in part is saved as its series by name,
and one the run does not have is said. **Save over** and **Delete** act on the
view last put on the chart. Saving one is an ordinary edit of the model,
undoable, and runs nothing.

### The table’s layouts

The Table's columns are the series picked — in the tree, as for the chart, with
the same chips above it — and **Layout** says what its rows are:

- **over time** — a row per output time; or, with times typed in **At times**
  (`1e3; 1e4; 1e5`), a row for each of those, each curve read there between its
  points and held flat beyond the run, as a derived value at a time is;
- **peaks** — a row per series: its unit, its highest value, the time it got
  there, the curve added up over the run by the trapezium rule (in its unit times
  the time unit), and its value at each time in **At times**. A curve whose
  highest is at the last output time and still above the point before it is
  **still rising** when the run ends: its time of peak says so, in amber, a line
  under the table counts them, and **Copy** gives them a column of their own. Its
  peak there is where the run stopped, not where the curve turned, and the
  curve's own peak may come after the end of the run — a run that ends later
  finds it. A curve that has levelled off at the end is not rising: its highest
  is first reached earlier, and that is the time given;
- **pivot** — an index list down the side and another, or the blocks, across the
  top; each cell the peak, the time of the peak, the integral or the value at a
  time of the series there. Series that differ only in a list on neither side
  are added up before the number is taken: the peak of the sum, not the sum of
  the peaks. So are blocks that come in the same cell, where the blocks are not
  across the top, and the line under the table names them. What is in two units
  does not add up, and its cell is left empty.

**A column's heading puts the rows in its order**, in *peaks* and in *pivot*:
pressed once, the largest first — or, for a column of names, from A to Z, with
`C10` after `C9` — pressed again the other way round, and a third time as the
series were picked. A mark beside the heading says which way, and a line under
the table says what the order is, with **As picked** to give it up. A row with
nothing in the column comes last either way, and rows that are equal keep the
order they had. The order is a way of looking, not part of the model: a pivot
given another side starts as picked again, and so does a model opened.
**Copy** takes the rows as they stand.

**A table wider than the panel** scrolls sideways, and what it is read by stays
where it is: the first column, which is the time or the name of the series, and
the buttons over the table.

Times are separated by semicolons or spaces, and a comma between two digits is
a decimal point. **Copy** puts the whole table on the clipboard — every row and
every column, not only the ones drawn — tab-separated, which a spreadsheet
pastes straight into cells, and with every digit. A right-click exports it. As
CSV it is the table as it stands, in whichever layout and of whichever run; as
HDF5, and in the Data Browser, it is the series picked, at every output time of
this model's own run.

## Limits and measured data

A result is seldom read on its own. A dose is read against the limit it has to
stay under, a concentration against what was measured in the lake. **Limits and
data…**, on the line above the chart, keeps both with the model, draws them over
the lines they are of, and says how the run on screen compares.

**A limit** is one value, of a block or of one series: `Dose` at `1e-5`. Of a
block it holds for every index the block has. **Measured data** are points of
one series, `Lake [I-129]`, typed or pasted one a line in two to four columns:

| Columns | What they are |
|---|---|
| two | the time and the value |
| three | those, and how far off the value may be, give or take |
| four | the time and the value, and the lowest and the highest it may be |

Times are in the model's time unit and values in the unit of what they are of.
Columns out of a spreadsheet paste as they are, with a heading over them or
without, and with either decimal mark. The line under the box says what was made
of them: how many points, over which times, and any line that is not a time and a
value. Each limit and each set of data can say where it is from, and has a name;
one that nobody has named is called after what it is of, *Limit on Dose*.

**On the chart** a limit is a dashed level line in the text colour, with its name
and value where the curves leave most room, and measured data are hollow marks in
the colour of the line they are of, a shape for each set, with a bar from the
lowest to the highest where a point has them. They are on whichever chart that
block or series is on, in every panel it is in, in the legend, and in a saved
picture. The value axis runs out to them for as long as the lines keep a tenth of
its height: a limit further off than that is named at the edge it is beyond, with
an arrow, and so is one zoomed away from. Rest the pointer on a point to read it
beside the model. The tick **Limits and data**, on the line under the chips, puts
them away and brings them back; a saved view remembers which.

**Under a limit** its row says how high the results come, when, what part of the
limit that is, and from when to when they are over it. For a block with an index
it says which index comes highest, and then what all of them come to added up,
which is what a limit on the dose from every nuclide is about. With a
probabilistic run on screen it says in how many of the realisations the limit is
passed at any time.

**Under measured data** the row says how far the model is from them. Where both
are above zero it is said as a factor, which is how a concentration is compared:
*On average the model is 1.3 times what was measured, give or take a factor of
1.6: within a factor of two at 7 of 8 points.* The average is the geometric mean of
model over measured, and the factor after it the geometric standard deviation.
Then come how many of the bars the model is inside, and the root mean square of
the differences. **5 points ▾** opens the points themselves, to be changed there,
with each beside the model at its time.

The model is read at a measured time as it is anywhere between two saved times,
along a straight line. Where that is too coarse, **Save results at these times
too** adds the times to the ones the run saves, and the next run has them.
**Fit the model to them…** opens *Optimise* with the points as what the model
should come to; see [Solving for the inputs](#solving-for-the-inputs).

No run reads any of this. A limit typed in is on the chart at once, nothing is
solved for it and no result goes out of date. The model file has them as

```json
"references": [
  { "kind": "limit", "name": "Dose limit", "of": "Dose", "value": 1e-5,
    "comment": "Set by the authority" },
  { "kind": "data", "of": "Lake [I-129]", "comment": "Sampled each spring",
    "points": [[10, 5.2], [20, 4.9, 4.4, 5.4]] }
]
```

where a point is `[time, value]` or `[time, value, lowest, highest]`. One of
something the model does not have, or without a value or a point, is said on the
strip over the tabs, with a link to its row, and holds up nothing.

## Two runs side by side

**Run beside**, on the chart's right-click menu and on the table's, puts a
second run next to the one on screen. Each selected series is drawn again in
its own colour, dash-dotted, and the Table puts that run's column straight
after this one's. The legend and the column heads say which run it is:
`Soil (kept at 15:42)`, `Soil (model-v2.zip)`.

- **Keep this run** keeps the run on screen. Change anything — a value, a
  solver setting, the output times — run again, and the kept run stands beside
  the new one. What can be kept is a current run of the model at its own
  values: not one the model has moved on from, not one realisation of a
  sample, and not a run at an app's controls — which the app's own *Keep this
  run* button keeps; see [Set against a run kept](#set-against-a-run-kept). A
  run an engine on this machine made stays on that engine when it is kept,
  rather than coming over to the tab: on a large assessment that is gigabytes of
  the browser's memory a run kept.
- **Open a run…** reads a file saved with **Save → Model with results** and
  sets its run beside this one, without opening its model in place of this
  one: a run from yesterday, or of another version of the model. With an
  engine on this machine chosen beside **Run**, the engine opens the run in
  the file and keeps it beside this one, as it keeps a run it made, and the
  browser reads only the model in the file. An assessment's stored runs join
  the same list; see [Importing Ecolego projects](#importing-ecolego-projects).
- **A probabilistic run beside.** A run kept while a probabilistic run of it
  stands keeps that run's bands with it, and a file saved with its
  probabilistic run brings them: each series is then drawn as its median — or
  its mean, where the chart's lines are means — dash-dotted between the two thin
  lines of its outermost band, so two samples can be compared where they
  differ, and the Table sets that median beside this run's numbers, headed
  *(kept at 15:42, median)*. Before the model on screen has run, a
  probabilistic run beside is drawn as a sample here is, its lines through its
  bands.
- The menu lists every run kept or opened, and one is shown at a time.
  **None** puts the comparison away, and **Forget this one** lets the run go.

Series are matched by name, block and index. A block renamed or deleted since
has no line beside it, and a run of another model shows what the two have in
common. Where the two runs report at different times, the run beside is read
onto this one's along a straight line between its own points, with a dash for a
time outside its span, and the Table says so. A run made in another time unit is not
set beside at all, since one axis and one first column cannot be in two units, and
the line above the chart says why. Before the model on screen has
run, the run beside is what the Chart and the Table show, and the line above
them names it.

**Kept and opened runs stay when another model is opened**, so a run of one
model can be compared with a run of the next, and go when the tab is closed.
Each is held in a worker of its own with its model and its states, as a
scenario run beside the selected one is, and works a series out the first time
it is asked for; keeping a run costs the memory of one. Six can be held at
once. To keep a run past the tab, save it with **Save → Model with results**
before changing the model, and open it beside a later run.

**Leaving the page lets its runs go.** A browser keeps a page left for another
in the same tab — a link followed, an address typed — so that **Back** brings
it back as it was, and with it the workers and everything they hold. A run of a
large model holds more than a gigabyte, and a tab in which the tool is opened
again a few times, with such a run in each, can run out of memory and close.
So the page lets go of its runs as it is left: the run on show and its
probabilistic run, the scenarios run beside it and the runs kept or opened
beside it, and a run still going is stopped. **Back** brings the page back with
its model and everything that was drawn, and says that its runs were let go. A
series not drawn before, saving the run or anything else that needs its states
asks for the model to be run again, and a run kept or opened beside comes back
when it is kept or opened again.

## The tab remembers what you were working on

A model is an hour of somebody's work, and a refresh, a crash or a stray Cmd-W
should not be the end of it. So the tab keeps a **draft**: the model as it
stands, written down a moment after each change. Open the page again and a line
above the tabs says what it was working on and how long ago, with **Restore**
and **Discard**. A model that was in its file as it stood is offered with
**Open it again** instead, since nothing in it is lost.

**Every tab keeps its own.** Two tabs open side by side do not write over each
other's drafts, and each is offered its own when it is loaded again. A tab that
was closed, or crashed, with changes in no file is offered in the next tab you
open: once, to whichever that is. Until they are answered they are all under
**Put aside** in the list at the top, the ten latest of them.

**What is restored goes on where it was.** The changes no file has are still
marked on **Save**, and a model that was in a file is saved back to that file —
after the browser has asked whether this page may write to it, and not without a
question if the file has changed meanwhile (see [The file a model is
in](#the-file-a-model-is-in)).

It is a draft and not a save, and the difference matters:

- it lives in this browser, on this machine, for this address — nobody else can
  open it, and it does not travel;
- **Save…** is still the way to keep a model. That writes a file you can put
  somewhere, send to somebody, and open next year;
- it is the model: not its results, and not its undo history. An edit on the JSON
  tab that is not applied is kept with it, of up to a million characters, and is
  there to be applied when the model is restored;
- a large assessment is kept as well as a small model, up to 64 MB of it. Past
  that, or with the disk full, the model is **not** kept, and the editor says so
  once rather than letting you believe there is a draft when there is not. It says
  so of a model past 3 MB, too, where the browser's own storage gives no answer:
  closing the browser and opening it again puts that right;
- what you change just before a tab is closed is kept for a model of up to 3 MB.
  In a larger one the last seconds may be lost, some ten at the most;
- a browser with site data switched off keeps nothing, and a private window
  keeps it until the window is closed. Everything still works; there is simply
  no offer next time;
- a new model or an example as it comes has no draft, being one choice away, and
  nor has a model opened from a link (see [Handing an app to
  someone](#handing-an-app-to-someone)) until it is edited: the address still
  holds it.

### A model that is replaced is put aside

**New**, an example chosen from the list at the top, a file opened or dropped,
a draft restored: each replaces the model in the tab, and undo does not reach
back past that. So the model being replaced is **put aside** first, when it is
worth keeping — one edited since it was opened, or one that came from anywhere
but the example list, New or a problem of the verification as they come, which
are one choice away. A line
above the tabs names it, with **Bring it back**, which opens it again as it was
and puts the model it replaces aside in its turn; the line goes when it is
answered, or when the new model is edited.

The list at the top keeps the last five put aside under **Put aside**, newest
first with how long ago, and choosing one brings it back the same way. They are
kept between visits too, in this browser's own database, which holds a large
assessment as easily as a small model. Where the browser will not keep one — it has
no room left, or the model is larger than 64 MB — the line says that it was put aside
in this window only: bring it back and save it to a file before the window is closed.
The drafts of tabs that are gone are in the same list until they are restored or
discarded.

What is put aside is the model: not its results, and not its undo history. An edit on
the JSON tab that is not applied goes with it, and comes back with it. A model that was
in a file is saved to that file again when it is back, and **Save** has its dot where it
holds something the file has not.
**Save…** is still the way to keep a model past this browser.

## Verifying the installation

A result is worth no more than the program that worked it out, on the machine
it was worked out on. **Verify the installation…** solves twenty-two problems
whose answers are known without the tool and says whether it got them right. It
is in the command box, in *About Kompartment* and at the foot of this tab, and
takes a second or two in the browser. The model in the tab and its results are
left as they are.

The exact values come from a closed form, worked out beside the problem from the
same numbers, or from the literature. None of them is an earlier answer of the
tool's.

| | |
|---|---|
| **Decay and ingrowth** | nuclides that decay on their own, the uranium chain growing in from pure U-238, and a chain in amounts that ends in lead |
| **Compartments and transfers** | ten compartments in a row, an inflow that stops, a fast exchange beside a slow loss, growth that is held back, Robertson's three reactions, a solubility limit, and sums over index lists |
| **What changes with time** | a rate that follows a table, events in a given year and by chance, a ball that bounces, and blocks that remember |
| **Barriers** | canisters and drums that fail, and paths through rock, semi-analytic and on cells |
| **Chance and sensitivity** | a thousand realisations with every kind of distribution, the shares of a variance, and dy/dp |
| **Solvers, arithmetic and files** | one problem by every solver, the functions an equation can call, and a run saved and read back |

**How a difference is measured.** Every value is set against the exact one at
every time, and the difference is a share of the exact value — or, where that is
less than a thousandth of the largest on its line, of that thousandth. A problem
that compares something else says what: a sample is measured by how far its
distribution lies from the one it was drawn from. *Let differ* is how large the
difference may be. It belongs to the problem and is the same in every browser and
on every engine. In two of them it is a bound a sound copy cannot pass: the sample
of a thousand, and the run saved and read back. In the rest it lies well above what
a sound copy comes to, so that one that does not hold means something. A line that
comes back without all of the times asked for, or a sample without all of its
realisations, does not hold, however well the rest of it agrees.

**A problem opens** where it is pressed: what happens in it, its equations, what
every letter stands for, where the closed form is from, and each line that was
compared with its largest difference, when that was, and the two values there.
**Open as a model** opens the problem in the editor as a model like any other,
with the exact values as points for the chart. The model of yours it replaces is
put aside ([A model that is replaced is put
aside](#a-model-that-is-replaced-is-put-aside)).

**Solved by** is there where an engine can be started ([Solving on an engine on
this machine](#solving-on-an-engine-on-this-machine)). The browser and each
engine have solvers and arithmetic of their own, so each is verified by itself,
and the last outcome of each is kept. What an engine leaves to the browser is
left out of its verification, and said to be. Python takes a minute or two the
first time, while it compiles its solvers.

**The record.** **Save the record** writes the whole of it as a Word document, a
web page or LaTeX: the build, what solved the problems and on what machine, the
date, every problem with its equations and its source, and every line that was
compared. It is made to be put with the results it is for.

**When to do it again.** The outcome belongs to this build, in this version of
the browser. When either is another, the window says that the last one is out of
date.

**What it does not show.** That the problems hold shows that this copy solves the
equations it is given. It does not show that a model is right for its purpose:
that the equations describe the place, that the parameters are well chosen, or
that the tolerances and output times are enough. For the tolerances there is
**Check the run…** ([Is the run resolved?](#is-the-run-resolved)), and for the
inventory the mass-balance audit ([The mass-balance
audit](#the-mass-balance-audit)).

**If one does not hold**, open it: the line that is out is marked, with the value
that came out and the one that should have. Do it again after loading the page
anew, then in another browser or on another engine. One that holds elsewhere puts
the fault in this browser or this copy; one that holds nowhere puts it in the
tool. Rely on no result from here until it is known, and send the record to
whoever looks after the tool.

## Which copy this is

**About Kompartment…**, in the command box and at the foot of this tab, says
what has to be written down with a result, and what is asked for when something
has gone wrong: the build, which is the day this copy was made and its version;
the last verification in this browser and on each engine; the browser and the
machine; what solves the runs; and what the tool keeps in this browser.

**To cite it** is a reference ready to copy, with the build as the version. A
report made here says the same build, and so does the run log ([The run
log](#the-run-log)).

**What it is built on** names the work of others that is in the tool, or that it
follows, and on what terms: the terms open the licence.

**Copy the details** puts all of it on the clipboard as text. Of the model it has
how many blocks there are, and nothing else.

## When the tool itself goes wrong

What is wrong with a *model* is listed above the tabs, by the block it is in. A
mistake in the tool is something else: a button does nothing, or part of the page
stops following the model, and no block is to blame. A line above the tabs then
says *Something went wrong in the tool, not in your model*, and offers what can
be done:

| | |
|---|---|
| **Take the edit back** | where the mistake cut an edit short: the model becomes what it was before that edit. **Undo** does the same |
| **Save…** | the model, to a file — the browser has a draft of it as well, see [The tab remembers what you were working on](#the-tab-remembers-what-you-were-working-on) |
| **Details…** | a report of what happened |

Where the cause is one of the common ones, the line says which. The browser had
no more memory to give: other tabs closed, fewer runs kept beside this one, fewer
output times or fewer realisations all need less. Or a file the tool needs did
not arrive, because the network was away or a new version was put out while the
page was open: load the page again.

A run that stops on a mistake in the tool is listed above the tabs, where a run
that fails always is. It says that the tool is at fault, and has **Details…**
beside it.

**The report** is for whoever looks after the tool. It has the version, the
browser, what was going on, the last few controls pressed, and where in the
program it stopped. Of the model it has the size — how many blocks of each kind —
and nothing else, unless the program's own message quotes a name or an equation.
Nothing is sent from here: the window shows the whole of the report, and **Copy**
and **Save as text…** are for passing it on.

The line is put away with its **×**. The same mistake again is counted in the
report and does not bring the line back, unless it has cut another edit short;
another mistake does. An edit left half done stays in the model until **Undo**
takes it back. Where you edit on instead, it goes into the next step, and Undo
takes the two back together.

## Edits that do not need solving again

A run produces one thing: the inventory of every compartment over time. Every
other line — a concentration, a dose, a flux, a parameter drawn flat beside
them — is worked out from that afterwards, when something asks for it.

So an edit that cannot move the inventories does not start the solver. Change
the dose coefficient, rewrite the dose equation, add an expression that divides
one dose by another: none of that reaches a compartment, the states are still
the states, and what comes back is the same trajectory with the algebra over it
worked out again. On a model that takes a minute to build and sixteen to solve,
that is the difference between an edit you can make and one you plan around.

**It is decided by what the integration reads, not by what kind of block you
edited.** A parameter feeding a transfer rate is part of the integration and a
parameter feeding only a dose is not — the same kind of block, opposite
answers. The chain is followed the whole way: a rate reading an expression
reading a parameter puts all three inside. The footer says which happened —
**solve** carries a time when the model was solved, and reads *not repeated —
the states were already right* when it was not.

**On an engine on this machine** the states stay with the engine that holds the
run, and the edit is worked out there, over them: nothing is fetched into the
tab, and the run goes on being held where it was made.

**Two things always solve again.** Anything reaching a compartment's initial
value, a transfer or source rate, or a far-field pathway; and anything at all in a
model with a **block that remembers**. A peak, a mean from a given year, a value
a century ago — each is accumulated *during* the integration, so a model that
carries one is always solved in full.

**And so does what no equation reads.** Which scenario is chosen, the half-lives
and the decay pairs, how long a transport is and whether a sub-system *is* one,
which sub-systems are switched off, the switch times and the solver's own
settings: each of them can move the inventories, so a change to any of them is
solved again.

**How much of a model is free depends on what the model is for.** A chain that
ends in a dose has a whole tail of post-processing outside the integration:
`examples/biosphere.json` has five of its twenty blocks there. A near-field
transport model has almost none — across eleven assessment models, 412 of
24,877 blocks can be edited without solving again, because in a model whose
subject *is* the transport nearly everything feeds a rate.

**Adding is always free, whatever the model.** A new expression, a new
parameter, an expression over that parameter: nothing integrating reads them, so
nothing needs solving. On model A — 22,842 states, 15.3 seconds in the
solver — adding an expression costs the half-second rebuild instead, and working
out which it is takes 30 milliseconds.

The scan that decides all this — every equation re-read, every unit checked,
every transport looked over — runs after each edit. On the largest assessment
here it takes **64 milliseconds**.

## Telling the solver where the model changes

A solver chooses its steps by fitting a polynomial to what it has just seen,
which works because what it has just seen is smooth. A source that switches on
at year 1,000, a cap that fails at 300, a well drilled at 50 — each is a corner,
and an adaptive stepper meets one in one of two ways: it steps across it and
fits a polynomial through a discontinuity, or it rejects that step and bisects
its way over at considerable cost.

Neither is necessary, because the model knows where its corners are.
**Switch times**, under SIMULATION, is the list of them: `t_cap_fails, 1000,
t_well`. Numbers, or the names of parameters and expressions that come to a
number before the run starts — a name because a switch time is usually *also* a
parameter, and writing the year in two places is how the two come to disagree.
The solver restarts at each of them, exactly as it restarts where a trigger
fires. A name follows the run it is in: a realisation restarts at the year it
drew, and a tornado or an optimisation at the year it is trying.

**The equations are read for the ones that are missing.** They stand under the
box — *Equations also switch at t_on, t_off and 700* — with a button that adds
them: every time the clock is compared with in an `if`, and the two ends of a
`rampUp` or a `rampDown`. One is added by the name the equation has for it, and
by its number where it has none. A parameter with a time for each index of a
list, one a lake or one a canister, is as many corners as it has times, and those
go in as numbers, since a name in the list stands for one time. What nobody can
know before the run is not found: a time that depends on an inventory, or a
comparison that comes round every period.

In the model file it is

```json
"simulation": { "switch_times": ["t_cap_fails", 1000, "t_well"] }
```

**This is not a nicety.** A source that is on for five years out of a thousand,
with the corners undeclared, is stepped clean over: the run reports that nothing
was ever released. Declare them and the same model gives the right answer to
four figures.

A lookup table read at the time needs no declaration. Wherever one rises and
falls back by enough to matter at the run's relative tolerance, the solver ends
a step on the turn rather than step over it, so a twenty-year pulse in a
million-year run arrives whole. Two cases are left to the **Maximum step**,
which then wants to be shorter than the pulse: a cyclic table, where a step on
every turn of every period would cost more than most runs can spend, and the
SciPy solvers, which step as SciPy steps.

## Working the rates out less often

Every rate, source and decay term that varies with time and nothing else is
recomputed at every step the solver takes. On a long-running model those change
over centuries while the solver steps in years, so nearly all of that work
produces a number indistinguishable from the last one.

**Rates every**, under SIMULATION in Advanced settings, says how often they are
really worth recomputing; between two such instants they are interpolated
linearly. The model file has it as `"simulation": { "min_change_time": 500 }`. It
is off while the box is empty, an interval never spans a declared switch time, and
it is an approximation the model chooses knowingly — set it larger than the time over which rates actually change and it
will smooth away a change that mattered. On a model whose algebra dominates,
a coarse interval is worth two or three times the speed for a part in a million
of accuracy.

## Solvers

Each solver has two names. The interface calls it by what it is *for*, since
that is the choice a modeller is actually making; the project file and every
error message use the method's own id, so a run can still be compared against
desktop output.

```figure solver-choice
                    is it stiff?
                   /            \
                 no              yes
                 |                |
      Dormand-Prince 4-5    NDF (the default)
      smooth, well-scaled,        |
      few states           will not converge?
                                  |
                           Rosenbrock 5 — no Newton iteration,
                           so there is nothing to fail
```

| In the interface | id | Method | Notes |
|---|---|---|---|
| **stiff, NDF** | `ndf` | Variable-order numerical differentiation formulas | **The default.** The standard variable-order choice for a stiff problem, and usually the cheapest here: on the bundled `landscape.json` it takes a quarter of `ros23`'s steps for the same answer to seven figures, and it re-forms its iteration matrix only when the step size or order changes, where a Rosenbrock method re-forms it at every step. **BDF formulas**, under Advanced settings, runs the plain variable-order backward differentiation formulas instead: the same integrator with every κ zero, which is exactly what makes an NDF a BDF. A few more steps for the same answer (480 against 477 on `biosphere.json`), so switch it on to see what those terms buy, or to match a result someone else worked out with BDF. A file that names the solver `bdf` opens as this one with the switch on. |
| **stiff, low order, Rosenbrock 2-3** | `ros23` | Rosenbrock (2,3) | Robust, lower order, and it re-forms its iteration matrix every step, which makes it steady through a discontinuity. Holds a compartment on zero once it reaches the bound — see below. |
| **non-stiff, Dormand-Prince 4-5** | `dp45` | Dormand–Prince (4,5) | Cheaper per step on a smooth problem, but stalls when rates differ by orders of magnitude — which most decay chains do. |
| **stiff, Rosenbrock 5** | `rodas5p` | Rodas5P | Order 5, L-stable, and **no Newton iteration at all**, so there is nothing to fail to converge — the one to reach for when a model will not run. On `biosphere.json` it is both the most accurate solver here and a third of `ndf`'s steps. |
| **stiff, Radau IIA 5** | `radau5` | RadauIIA5 | Fully implicit Runge–Kutta of order 5 — a different family from every BDF solver here, and the least order reduction on a stiff problem. The one to believe when two others disagree. It factorises densely, so prefer `fbdf` above a few thousand states. |
| **stiff, fixed-leading-coefficient BDF** | `fbdf` | FBDF | SciML's recommendation for the largest stiff systems: it reuses one matrix factorisation across many steps, which on hundreds of states is most of the cost. |
| **stiff, quasi-constant-step NDF** | `qndf` | QNDF | Shampine and Reichelt's NDFs — the same method `ndf` implements, written independently from the Julia sources. The closest thing here to a line-by-line check of the default solver. With **BDF formulas** on it is QBDF, the same with every κ zero. |
| **stiff, ESDIRK 4** | `kencarp4` | KenCarp4 | Order 4, L-stable. A reasonable middle: cheaper per step than Radau, higher order than the low-order Rosenbrock. |
| **stiff, ESDIRK 2 (loose tolerances)** | `trbdf2` | TRBDF2 | Order 2, L-stable, forgiving — and second order is the catch: on sharp transients it loses phase accuracy long before local accuracy, and reports success either way. Use it loose, or use the ESDIRK 4. |
| **stiff or non-stiff, switching as it runs** | `auto` | DefaultODEAlgorithm's start, then `ndf` | Starts on an explicit method, watches every step for stiffness as DifferentialEquations.jl's default does, and hands the rest of the run to `ndf` once it finds it; a model that never turns stiff stays explicit. About `ndf`'s time on a stiff model, less on one that is not. See [The switching solver](#the-switching-solver). |
| **stiff or non-stiff, as DifferentialEquations.jl chooses** | `auto_julia` | DefaultODEAlgorithm | DifferentialEquations.jl's default as it is: starts on an explicit method, switches to a stiff one when it finds it and back when it passes. For comparing with Julia; `auto` is usually much faster here. |
| **stiff, FBDF by GMRES, no matrix** | `fbdf_krylov` | FBDF with GMRES | FBDF whose Newton iterations are solved by GMRES, matrix-free: no Jacobian formed or factorised. What `auto_julia` takes above 500 states. Where the Jacobian is known and sparse, as here, `fbdf` is usually many times faster. |
| **stiff, low order, Rosenbrock 2-3 as in Julia** | `rosenbrock23` | Rosenbrock23 | The method of `ros23`, as DifferentialEquations.jl runs it: its step control, error norm and starting step. What `auto_julia` takes for a small model that turns stiff at an ordinary tolerance. |
| **non-stiff, Tsitouras 5** | `tsit5` | Tsit5 | Explicit Runge-Kutta of order 5(4), SciML's first choice for a non-stiff problem. No Jacobian at all; grinds on a stiff model. |
| **non-stiff, Verner 7** | `vern7` | Vern7 | Explicit Runge-Kutta of order 7(6), for tight tolerances on a non-stiff problem. |
| **SciPy BDF, stiff** ↓ | `scipy_bdf` | `solve_ivp(method="BDF")` | The same family as `ndf`, written independently of it. A second opinion rather than a faster route to the same one. |
| **SciPy Radau IIA, stiff** ↓ | `scipy_radau` | `solve_ivp(method="Radau")` | Implicit Runge–Kutta of order 5 — a different family altogether, so it agrees with the BDF solvers for different reasons. The strongest check of the three. |
| **SciPy LSODA, auto-switching** ↓ | `scipy_lsoda` | `solve_ivp(method="LSODA")` | The ODEPACK routine that detects stiffness and switches between Adams and BDF itself, so it needs no choice from you. Usually the quickest of the three. |

The three marked ↓ need a download the first time they are used; the rest
never touch the network. See [A second opinion: the SciPy
solvers](#a-second-opinion-the-scipy-solvers).

**Twelve of them come from [DifferentialEquations.jl][sciml]**, vendored whole
and adapted to this tool: its default algorithm, as it is (`auto_julia`) and
with `ndf` for the stiff part of the run (`auto`); six stiff methods (`rodas5p`,
`radau5`, `fbdf`, `qndf`, `kencarp4` and `trbdf2`); and four more that the
default algorithm chooses between (`tsit5`, `vern7`, `rosenbrock23` and
`fbdf_krylov`). They matter for two reasons. Two of them are of another kind
than the BDF solvers: `rodas5p`, a Rosenbrock method as `ros23` is but of
order 5, with no Newton iteration that could fail, and `radau5`, a fully
implicit Runge–Kutta. So a model that will not converge under the BDF solvers
has somewhere to go. And unlike the SciPy solvers they are a second opinion that
works **offline**: the three marked ↓ download a Python runtime, these are just
there.

They take the same analytic Jacobian the built-in solvers take, stop where the
same triggers fire, hand the blocks that remember the same steps and the same
requested times, and report the same statistics, so nothing else in the program
knows the difference.

[sciml]: https://docs.sciml.ai/DiffEqDocs/stable/

### The switching solver

`auto` decides for itself, as the run goes, whether the model is stiff. It
begins on an explicit method — Tsit5, or Vern7 when the relative tolerance is
below 1e-5 — and after every step estimates how stiff the model is there, by the
test DifferentialEquations.jl's default algorithm uses: the largest rate it can
see, times the step, against how far the explicit method can be pushed before it
goes unstable. After eleven stiff verdicts in a row it hands the rest of the run
to the variable-order NDF, `ndf`; a model that never turns stiff stays on the
explicit method to the end. A run restarted at an event or a switch time after
that goes on with the NDF.

Two things keep the explicit start honest. Its error test is on the end of each
step, and at a loose tolerance a long step across a change in a rate can be right
at both ends and wrong in between, where the requested times are read off. So
the explicit methods work at a tenth of the model's tolerances, and their steps
land on every time a table read at the clock turns at. A model whose tables turn
more than a hundred times in a run is the NDF's from the start.

The run log and the status line say which methods took how many steps
(*methods: Vern7 11 steps, NDF 467; 1 switch* on `biosphere.json`).

What that comes to, against `ndf`:

- **On a stiff model, about `ndf`'s time, at any size.** `farfield.json`
  (1581 states) 0.69 s against 0.70 s; `biosphere.json` 3 ms against 3.
- **On one that never turns stiff, fewer steps.** `four-compartment.json` 95
  against 310, `scenarios.json` 89 against 254, `recorders.json` 121 against
  485. Except where it asks for a row at a great many times: those are read off
  the explicit method's interpolant, which costs more a row than `ndf`'s, and on
  a model of a thousand states and a thousand rows that can outweigh the steps
  saved.
- **As accurate, or more.** The worst error at the requested times against a
  reference run at a relative tolerance of 1e-10, in tolerance units, `auto`
  against `ndf`: `biosphere.json` 53 and 53, `decay-chain.json` 14 and 193,
  `landscape.json` 86 and 107, `recorders.json` 0.46 and 147.

`auto_julia` is DifferentialEquations.jl's default as it is, for comparing with
Julia: the same explicit start at the model's own tolerances, Vern7 below 1e-6,
and a stiff method of its own when the run turns stiff, chosen by the size of
the model and the tolerance — and back to the explicit one when the stiffness
passes.

| The model | The stiff method |
|---|---|
| up to 50 states, relative tolerance 1e-6 or more | Rosenbrock 2-3 (`rosenbrock23`) |
| up to 50 states, relative tolerance below 1e-6 | Rosenbrock 5 (`rodas5p`) |
| 51 to 500 states | FBDF (`fbdf`) |
| over 500 states | FBDF by GMRES (`fbdf_krylov`) |

A run restarted at an event goes on with the method it had, as
DifferentialEquations.jl's does across a callback. Those rules cost here:

- **At 1e-6, the usual setting here, a small stiff model gets the second-order
  Rosenbrock**, the least accurate choice on offer: on `biosphere.json` 740
  tolerance units from the reference against `ndf`'s 53, in twice the steps.
  Below 1e-6 it takes Rosenbrock 5 and is the most accurate of all
  (`decay-chain.json` at 1e-8: 3.9 units).
- **Above 500 states it is much slower.** DifferentialEquations.jl's default
  cannot assume it knows the Jacobian, and solves the large stiff case without
  one, by GMRES; this tool always knows it. `farfield.json` takes 31 s against
  `ndf`'s 0.7 s — GMRES needs about twenty model evaluations for every linear
  solve.
- **It goes back and forth.** Where amounts are moving into empty compartments,
  its estimate of the fastest rate runs far above the true one, and once its
  stiff method's step is set by accuracy rather than stability it looks
  non-stiff again: 123 switches on `waste-packages.json`, where `auto` makes one.
  DifferentialEquations.jl does the same on the same kind of model.

Both stiff solvers are handed an analytic Jacobian — see below — which is what
makes the larger models practical.

Pick one under **Solver** in the left panel; hovering an option describes it.
The default is the variable-order stiff solver, because compartment models with
decay almost always are stiff. If a run stops with a step-size or progress
error on the non-stiff solver, that is what it is telling you.

## Looking at the Jacobian

`df/dy` — how each equation moves with each state — is the one thing a stiff
run depends on that nobody ever looks at. It is generated from the model's own
equations, it decides how many steps the solve takes, and **when it is wrong
the symptom is a slow run or a subtly different answer rather than an error**.
The *Jacobian* view of the **Generated code** tab draws it, and checks it.

```figure jacobian-pattern
   columns: the state differentiated with respect to
   rows: the equation
      +-------------------------+
      | #                       |   # the diagonal
      | * #                     |   * an entry
      |   * #                   |
      |     * #                 |   a decay chain is a band
      |       * #               |   just off the diagonal
      +-------------------------+
```

**The picture is the sparsity pattern.** A compartment model's matrix is nearly
all zeros, and the shape of what is left says a great deal at a glance: a decay
chain is a band just under the diagonal, a landscape model is a block per
object, a transport is a tridiagonal stripe. A dense row is something that
reads everything; a dense column is something everything reads. Hover a cell to
name the two states. Above one cell per pixel — past about five hundred states
— each pixel stands for a block of the matrix and is drawn if anything in that
block is non-zero, which over-states the density and is the safe direction for
a picture whose job is to show where the structure is.

**Beside it, what the pattern is worth.** How many entries it has, how dense it
is, whether the matrix is the same at every point (then it is formed and
factorised once for the whole run), and how many evaluations of the model a
*differenced* Jacobian would cost through this pattern — one per group of
columns that share no row, typically five or ten against one per state. That
number is the whole reason the pattern is worked out.

### What the check does

**The picture is drawn as soon as you open the view** — it is structural, and
costs nothing beyond building the model. **Checking the values is a separate
button**, because that is the slow half: it compares the matrix against finite
differences of the derivative it is supposed to be the derivative of. Neither
is the truth — one is exact arithmetic on a possibly wrong expression, the
other inexact arithmetic on the right one — but they come from different code,
so agreement is worth something and a disagreement is always worth reading.

Three things are looked at, and they are reported worst-first because they want
different fixes:

| | What it means |
|---|---|
| **The colouring is wrong** | Two columns in one colour group share a row, so the values read back through it are sums. Nothing about the matrix itself is wrong; the scheme for filling it is. |
| **An entry is missing** | Differencing finds a value where the pattern has no entry. This is the one that matters most: **the solver never evaluates an entry the pattern does not have**, so no tolerance recovers it, and the run converges to something else. |
| **Disagrees** | The pattern is right and a value is out by more than 0.1%, still, when it is differenced again at smaller steps. |
| **Agrees** | Every entry that a difference can resolve matches. |

**Where it is checked.** Not at one point, and not only at the start. The
*pattern* does not depend on the time or the state at all, but the *values* do
— so the comparison is made at the model's own initial state and then at
states with every compartment given something, spread across the run. An empty
compartment contributes nothing to any column, so a model that starts with one
nuclide in one box would otherwise report a clean bill on a matrix it had
barely touched. A very large model checks at two of those rather than four,
and says so.

**"Below what a difference can resolve" is counted, not judged.** A difference
quotient subtracts two nearly equal numbers, so an entry whose effect on the
derivative is smaller than that derivative's own rounding says nothing either
way. Calling those a disagreement would bury the real ones; calling them
agreement would be a lie. Most of a decay chain is unresolvable at the starting
state, which is exactly why several states are used.

**A disagreement is looked at again before it is reported.** One difference is
out wherever the function it differences bends on a scale near its step, however
exact the entry is — a Langmuir availability at an empty compartment turns over
at its own constant, while the step there is a millionth of the largest
inventory in the model. So an entry that differs is differenced again at steps
shrinking towards nought and extrapolated to a step of nought (Ridders' method),
from the check's own step and from several decades below it. An entry that then
meets the generated value is counted as such, and the report says how many did;
one that does not is reported with the extrapolated value — the nearest to the
derivative a difference can come — how sure of it the extrapolation was, and
the single difference that found it out.

**The colouring is what makes it affordable.** A group of columns shares no
row, so perturbing all of them at once moves each row by the one entry of that
group which owns it — which means one evaluation of the model covers every
entry of every column in the group, rather than one evaluation per column.
That is the same trick a differenced Jacobian uses, and it is why the check
reads the whole matrix rather than a sample of it. Finding an entry the
pattern does *not* have is the one question the colouring cannot answer, and
that pass does cost an evaluation per column, so it is sampled — spread across
the matrix, because a model's states are laid out block by block.

The check runs off the page, so a large model does not freeze the tab, and the
report is thrown away as soon as you edit the model: the matrix is generated
from the equations, and a stale *agrees* would be worse than no answer. A model
that cannot be built says why in the picture's place, which is drawn once the
mistake is put right; opened while a run is going, it is drawn when the run is
over.

## What a run keeps

A run stores its **states** — the compartment inventories at each output time —
and nothing else. Every other series you can chart or tabulate — an expression,
a transfer's rate, a table read at the clock, a reduction, what a min/max or a
running mean holds — is worked out from those states when you ask for it, one
pass over the rows for however many lines the chart is showing. The numbers are
the same ones the solver saw: everything algebraic is a function of the clock
and the state, and the blocks that remember keep their histories against time,
so asking about an earlier row afterwards answers as of that row.

That is what lets a large model be held at all. Every series of a landscape
model of 200,000 values over 500 times would be 800 MB before a line was drawn;
the states alone are a twelfth of that. The one thing that costs the whole of it
is an export of every output — **Save →
Results** with every block in the file, CSV or HDF5 — which asks for every column at
once, and says so while it works. See
[Saving the results](#saving-the-results) for what each of them writes.

## Saving the results

Right-click the **Table** for what it holds: **Export table to CSV…**, the table
as it stands; **Export table to HDF5…**, its series over time; or **Open in the
Data Browser**, which hands the same HDF5 file to the reader without saving it.
Everything else is in **Save…**: *Results*
for any of the series, every output included, *Realisations* for a
probabilistic run's sample, its mean or one realisation of it, and *Model with results*, whose chosen
blocks are the model's endpoints.

Each of them, from a menu or from Save…, asks where to put the file in the
operating system's own save dialog; cancelling it saves nothing and says
nothing. Firefox and Safari have no such dialog for a page to open, so there
the file goes wherever downloads go, and the notice says so. A large file — a
thousand realisations, a whole run with its model — can take longer to make
than the few seconds a browser allows between a click and its save dialog; a
small window then says the file is ready, and its **Save…** opens the dialog.

### A report of the model

**Save… → Report** writes the model out to be read by somebody who has not got
it open: the appendix of a modelling report, or what a reviewer wants beside
the screen. Nothing in it is written by hand, so it says what the model says on
the day it is made. Tick what it is to hold:

| Part | What it is |
| --- | --- |
| **Diagrams** | The top level and each sub-system, as they are laid out |
| **Equations** | Every block, sub-system by sub-system: a compartment by its rate of change, the rest by their equations, waste packages and far-field pathways by the equations they stand for. Each is numbered, and below it stands what its symbols are, with a reference to where each is given |
| **Data** | Parameters with their units, distributions and comments, lookup tables, limits and measured data |
| **Settings** | Index lists, half-lives and decay pairs, times, solver, tolerances, and how the model is sampled |
| **Results** | The chart as it stands, the largest value of each line on it, the model's peaks and totals, and how the results stand to the limits and the measured data |

An overview comes first whatever is ticked: the time, the nuclides and the other
materials with their units, the scenario, and how many blocks there are of each
kind. Last come what has been reviewed, where the model keeps reviews, and the
blocks the run leaves out. The numbers are the same in all three formats, so *Equation 7* can
be spoken of whoever has which file.

- **Word document** (`.docx`): the equations are Word's own and can be edited,
  the headings and captions are its styles, and references can be followed. The
  page numbers in the list of contents are Word's to fill in: right-click it and
  choose **Update Field**.
- **Web page** (`.html`): one file with its pictures inside. **Open in a new tab**
  shows it without saving it, and printing it from there gives a PDF.
- **LaTeX** (`.zip`): the text, and its pictures in a folder beside it. It
  compiles with pdfLaTeX, XeLaTeX and LuaLaTeX, and is easily taken apart for a
  document of your own.

*Results* is there while the run on screen is of the model as it stands; after
an edit it says why it is not, and **Run** brings it back. What is on the chart
is what is reported, so pick the lines first. After a probabilistic run the
chart is the one on show — the bands, a distribution or a scatter — with a table
of the mean and the percentiles, each line at the time its mean is largest, and what
it was drawn with: how many realisations, how many of them the
[categories](#categories-of-realisation) let through, the seed and the sampling, which
inputs varied where [*Vary only some*](#partial-sampling-what-one-input-is-worth) held
the rest, and what was correlated. The
tables that are of the single run of the model's own values say so.

### Choosing endpoints

An **endpoint** is a block whose result is kept, and a model can carry the
list — `simulation.endpoints`, which an imported project brings with it (see
[Importing Ecolego projects](#importing-ecolego-projects)). This tool keeps everything — every series is
worked out from the states when asked for, so holding them costs nothing — and
that is right for *looking* at a model and wrong for *saving* one. A run of
model G has 831,314 series, which is 2.8 GB of HDF5 and more than
a tab can build.

So the endpoints are chosen from the blocks the run produces, in three places:
**Choose…** beside *Keep only the endpoints* in Analyse ▾ → Probabilistic…,
**Save → Model with results**, and the **star** on a block in the tree beside
the Chart or the Table, which adds that one block to the list or takes it off.
The list is also what the Chart opens on, and it heads the tree there (see
[Picking from the tree](#picking-from-the-tree)). The first two are the dialog
below. Both are the same two trees as the rest of
Save… (see [Compressed model files](#compressed-model-files)), with *Not kept*
on the left and *Endpoints* on the right. **The model's own endpoint list is what
they open on** when the file came with one, so the common case is one click, and
in the picker **The model's N** puts that list back after a change. A model with
no list opens the picker on whatever the table is showing, and Save on every
block, since that is what a run keeps without one. The line above the trees says what it comes
to — *100 of 1485 blocks kept — 1,835 series over 356 times, about 5 MB a
realisation* — and moves as blocks move.

The picker only chooses. It writes no file and needs no run; **Done** saves the
list with the model and **Cancel** leaves it as it was. Writing any of the
endpoints out is **Save…**, after the run.

**An endpoint is a block**: move `Dose` across and every nuclide of it goes.
Picking 831,314 series one at a time is not something a dialog can offer.

**An endpoint is never an input**: not a parameter, and not a lookup table.
Neither is offered. One named in the model's list is skipped, and the list is
otherwise left as the file had it. A probabilistic run keeps every input it
varies anyway, as the value each realisation drew. See [A probabilistic
run](#a-probabilistic-run).

What you choose is **saved back to the model**, under `simulation.endpoints`,
because an endpoint list is a property of the model rather than of one export,
and because picking the same forty blocks every time is not a thing to ask of
anybody. It is an ordinary edit: undoable, and written into the project file.
It changes no number, so it does not re-run anything.

**Every block chosen is no list.** Save with every block under *Endpoints*
leaves the model with no list at all rather than one that names every block: a
model without one keeps everything, a block added later too, which a list of
them all would leave out. An imported project whose list names every block a
run has a result for arrives the same way, and the Chart opens on such a model
as on one that was never given a list.

An export of more than half a gigabyte of numbers asks before it starts,
whichever it is: the file is built in memory before the browser is
handed it, so the question is not patience but whether the tab can hold it.

**CSV** is one row per output time and one column per series, with the time
first. The header quotes any label that holds a comma or a quote, which every
indexed output's does (`Soil[Cs-137, Lake]`), so a spreadsheet reads one column
per series rather than splitting the label in two.

**HDF5** is what the result browser at
[kvotab.se/rb.html](https://kvotab.se/rb.html) reads: it opens a `.h5`, walks
its tree and draws every radionuclide of a block as one chart. A CSV
cannot say any of that: a column called `Soil [Cs-137, North]` is a name
somebody has to take apart again, and nothing in the file says what the units
are, which index list those nuclides came from, or what the time column is
measured in.

The shape is the one the assessment tools read, taken from real files:

```
/time                        the output grid, once, with its unit
/IndexLists/Radionuclides    the members of each index list, in order
/Lake/                       an indexed block, as a group
     @IndexLists = ['Radionuclides']
     @time_dependent = 'TRUE'
     @unit = 'Bq'
     Cs-137                  one dataset per member
     H-3
/NearField/Flux              a block with no indices, as a dataset
/k                           a value that cannot change over the run, once
     @time_dependent = 'FALSE'
```

**A value that cannot change over the run is written once**, not as the same
number at every output time, and says `time_dependent = 'FALSE'`. These are:

- a parameter;
- a point of a lookup table;
- an expression of parameters alone, such as `2 * k` or a transfer rate written
  as one;
- a derived value that is one number for the run, such as a peak or the time of
  a peak.

In a file of realisations each of these is one value per realisation: a column
of *n* rather than a matrix of times by *n*. The result browser draws that as a
histogram, and Import… takes it back as a sample. Selected together with a
series, any of these values is drawn as a flat line across the series' times: a
column of realisations at its mean, with its 5–95 % band. Which values these
are is the model's to say, not the numbers'. A compartment that stays empty, or
a flux that is zero until a release arrives, is still a quantity that moves. It
is written at every time, with its nuclides.

A sub-system is a group, so `bio.Soil` is at `/bio/Soil`; a block indexed by
two lists nests, `/Dose/<area>/<nuclide>`, with the nuclide as the leaf. Each series carries its unit, its
kind, the block it came from and its full label; the root carries the model's
name, when it was written, the time unit, the run's ends and which solver ran
it. Between them there is enough in the file to read it a year later without
the model beside it.

**The model's description goes in as `Information`**, which is the attribute
the result browser renders as markup rather than prints. So the four lines an
imported model carries — where it came from, what is in it, what it is indexed
by, what it runs — read as four lines there. The description is plain text in
this application, so it is escaped on the way out and only its structure is
turned into tags: a blank line becomes a paragraph and a single newline a
break. A model with nothing to say gets no attribute rather than an empty one.

The writer is this tool's own, because the alternative is a 4.7 MB WebAssembly
build of the HDF5 library fetched from a CDN, and this program is files in a
folder. See [INTERNALS.md](INTERNALS.md) for what it does and
does not write.

## When results are saved

A safety assessment starts at zero and runs for a hundred thousand years, and
**a single series cannot describe both ends of that**. Logarithmic spacing from
a start of zero has to begin somewhere above zero — this tool begins at a
millionth of the end time — so a release that is over in the
first year happens *between the first two saved points*, and the chart shows a
vertical line and nothing else.

**Time spacing**, in the Simulation panel, is therefore five things:

| | What is saved |
|---|---|
| **Logarithmic** | one geometric series over the run, from `output_points`. The shorthand every file of this tool's own uses, and what a result spanning decades is read in |
| **Linear** | one even series over the run |
| **Several series…** | a list of series, combined: a geometric one for the run, an even one for its first year, and any times written out by hand |
| **The solver's own points** | no grid at all — the result is reported at every step the solver took |
| **Series and the solver's points** | both of those, merged: a step within a billionth of a saved time is not a row beside it, and the row is at the saved time itself |

### A list of series

Each series has its own two ends and its own number of points, and contributes
whatever falls inside the run:

```json
"simulation": {
  "start_time": 0, "end_time": 1e6, "spacing": "series",
  "output_times": [
    { "kind": "log",    "points": 400, "from": 1, "to": null },
    { "kind": "linear", "points": 21,  "from": 0, "to": 1 },
    { "kind": "times",  "times": [0.001, 0.01, 0.05] }
  ]
}
```

That is 423 saved times, 22 of them inside the first year, against **none** for
the logarithmic shorthand over the same run. `from` or `to` left out means the
simulation's own start or end — the format's own “not set”.

**A time outside the run is skipped, not refused.** The solver never reaches
it, so it cannot report it, and that is all there is to say: a `times` list
written for a longer run, or a series whose `from` lies past the end, simply
contributes less — or nothing. A series that contributes nothing is worth
knowing about, since it looks exactly like one that is working, so the editor
marks it *nothing in the run* and the sidebar's **Saved times** count says how
many series are entirely outside. The run's own start and end are always saved,
so there is always something in the grid.

The result is a **set**: every series is combined, sorted, and duplicates are
removed, with the run's own start and end always in it. Two series that overlap
therefore cost nothing, and a linear series ending at 1 beside a geometric one
starting there produce one point at 1 rather than 1 and 0.9999999999999998.
Anything outside the run is left out — a time the solver never reaches is not a
time it can report.

Edit them from **Saved times** in the panel, which says how many times the list
comes to and opens an editor for the series. Choosing **Several series…** or
**Series and the solver's points** while there are none starts the list from the
grid the model had — one series with the same spacing and count, or 250 points
when Output points holds no usable count, such as a 0 typed in before the
switch — and opens that editor on it. **Saved times** in [the command
box](#the-command-box) opens it for any model: without a list it says what a run
saves as it stands, *400 times, spread logarithmically over it* or *every step the solver
takes*, and a series added there is put beside those times, not in their place. The preview at the bottom of that
dialog is the *engine's* answer, from the same code a run uses: a
preview that agreed with the editor and disagreed with the run would be worse
than none.

### The solver's own points

The other way round: ask for no times at all and report every step the solver
took. It already takes small steps where the answer is moving and large ones
where it is not, which is the distribution a result wants — so nothing has to
be chosen in advance, and the first year of a run is as well resolved as the
model needs it to be.

Every solver here already announces each accepted step, because the blocks that
remember have to see them, so this needs nothing from the solvers: the span
becomes the two ends of the run and what comes back is the steps collected on
the way. **The step is the output**, not an interpolation onto a grid.

Two things worth knowing. **How the steps are spread is the solver's own
business**: the variable-order stiff solver opens at a fraction of a year and
grows geometrically, which is what makes this mode useful, while an explicit
method is held to a nearly fixed step by its own stability limit — `h·λ` of
about 4 for a decay of `λ = 1` — and gives an almost even spread however small
the inventory becomes. And there are **a great many of them**: a stiff run over
a million years may take a quarter of a million steps, so they are thinned
while being collected, keeping every k-th, and the footer says which: `points
4713 of 301486 steps, every 64`.

A model with nothing to integrate has no steps to report, so it falls back to
the grid: a model of algebraic blocks alone is evaluated on `output_points`. A
count no grid could be spread over — a 0 left in the field from
another spacing, say — is not asked about here, since the field is not shown,
and the grid takes the default 250 instead.

**A probabilistic run cannot use them**, and says so before it starts. The
steps are a per-run answer: a thousand realisations take a thousand different
sets of them, and with no time that every realisation was reported at there is
no column to take a percentile down. So the realisations are reported on the
grid — `output_points` times (250 when that is no usable count), logarithmically
spaced — and the solver is asked
for exactly those, answering out of its own interpolant. They are as accurate as
any other run, the run is a little faster for not collecting a quarter of a
million steps it would discard, and single runs are unaffected. The corner of
the Chart says when this has happened, and the band is drawn against the run's
own times underneath it.

What the grid cannot show is a peak narrower than its spacing at a time that
differs from one realisation to the next: a pulse that every realisation has,
each at its own time, falls between the output times in most of them. A script
can keep each realisation on its own steps as well, with **Series and the
solver's points** (`both` in a file) so that the grid is in every one of them: `own_times=True` in
the Python package's `run_probabilistic` (`own_times=true` in the Julia package's), `--own-times`
for `kompartment-cpp`.
The bands and the statistics are still read at the output times, and the
realisations' own times are there beside them, each exactly as that realisation
replayed as a run reports it; the result file holds every realisation on its
own times (a time × realisation matrix, with how many times each has). The page
itself keeps to the grid.

### An explicit dy/dt term

A compartment's rate of change is normally what its transfers and its decay
say it is: what flows in, minus what flows out, plus ingrowth, minus decay.
A term of your own can be added to that sum — the **dy/dt** column of a
compartment's grid, which a project file carries per entry — and
so does this tool. In the settings dialog it is the **dy/dt term** box under
the initial inventory; in a `.json` file it is `dydt`:

```json
{ "name": "Rabbits", "initial": "10", "unit": "Rabbit",
  "dydt": "a*Rabbits - b*Rabbits*Foxes" }
```

The term is added to the compartment's own equation beside whatever its
transfers give, so `dC/dt = term + inflows − outflows − λC`; a compartment with
no transfers at all and `-k*C` for a term decays exponentially, and one with
`S` for a term and nothing else fills at S per year. It is in the compartment's
unit per unit of time — `Bq/year` for a compartment in `Bq` — and the unit
check says so if the equation works out as something else.

Unlike the initial inventory, which is worked out once before the run, the
term is evaluated with the state at every step, so it may read anything at all:
parameters, expressions, other compartments, the clock — and **the compartment
itself**, which is the one place an equation may name its own block. That is
what makes the predator–prey pair above writable in one indexed compartment:

```json
{ "name": "Eco", "index_lists": ["Animals"], "initial": "10",
  "entries": [
    { "index": { "Animals": "Rabbit" }, "dydt": "a*Eco - b*Eco*Eco[Fox]" },
    { "index": { "Animals": "Fox" },    "dydt": "e*b*Eco*Eco[Rabbit] - c*Eco" }
  ] }
```

A bare `Eco` inside the term is this index; `Eco[Fox]` is the other. A term
set for one index alone is zero at the rest, and the **dy/dt** column of the
per-index grid is where those are typed. The Information view shows the term
under the initial inventory and counts what it reads among the compartment's
*Uses*; renaming a block rewrites it; the analytic Jacobian carries it, so the
stiff solvers see `-k*C` as the diagonal entry it is.

`examples/lotka-volterra.json` is the predator–prey pair written as two
compartments, and the oscillators among the ODE test problems are written the
same way.

Two things it is not for. A flux between two compartments is still a transfer:
a term takes from nowhere and gives to nowhere, so mass written into one
compartment's term does not leave another's. And a term is not the place for a
cap or a floor — the *cannot go negative* switch is the only constraint the
solvers apply, and a term that fights it produces the same hold-at-zero
behaviour any other rate does.

In a transport, Begin's term is every slice's except End's, and End keeps its
own; see *Transports*. An imported project brings its terms with it: see
[Importing Ecolego projects](#importing-ecolego-projects).

### A tolerance for one compartment

The **relative tolerance** judges what there is much of, and the simulation's
**absolute tolerance** what there is little of: it is the error the solver is
allowed on a quantity smaller than the absolute tolerance divided by the relative.
One number rarely fits a
model whose amounts span decades. A trace daughter that really sits at `1e-8` Bq
needs a tolerance far below that to be integrated at all; and with that tolerance
for every compartment, the solver goes on following what is left of a waste of
`1e12` Bq when it has decayed to a millionth of a becquerel.

So a compartment may set its own, in its settings under **Absolute
tolerance** — and, for a compartment that is indexed, one nuclide of it may
differ from the rest, in the `abs. tol.` column of the per-index grid. Blank
means the simulation's, which is what every model says until it says otherwise.

```json
{ "name": "Waste", "initial": "1e12", "unit": "Bq", "abstol": 1e-3,
  "entries": [{ "index": { "Radionuclides": "Pu-239" }, "abstol": 1e-12 }] }
```

At a relative tolerance of `1e-6`, that waste is followed to six figures until
`1e3` Bq are left of it, and its Pu-239 until `1e-6` Bq are. While there is more,
the absolute tolerance changes nothing: a larger one is not a way to make a large
inventory cheaper.

It is per index because the entry is: the run fills the tolerance vector with
the setting and then overrides each state that says something of its own. It
comes across from a `.eco` file too — the field is written on every entry such
a file saves, and is empty in all 9,695 of them across the 87 projects here,
so nothing changes for a model that says nothing.

Every solver takes it, the SciPy ones included. Zero, negative and infinite are
refused: the first asks for a relative-only error test none of these solvers
implements, and the last has nowhere to go in a JSON file.

### Keeping a compartment non-negative

An inventory cannot be negative, so every compartment carries **cannot go
negative**, and it is on unless you turn it off. It is the only constraint any
solver here applies.

It is worth being able to turn off. A compartment held at zero by the
constraint looks like a result, and it is usually a modelling error being
hidden — a rate with the wrong sign, a transfer draining something that was
never filled. Turning the flag off shows the negative inventory the equations
actually produce, which is the thing you need to see.

**And there is one switch over all of them.** *Cannot go negative enabled*,
under **Simulation** in Advanced settings, is the model's master switch: on, every compartment decides for
itself, which is the default and what a model does unless somebody changed it;
off, nothing is held at zero anywhere and the equations are integrated as
written. The per-compartment settings are left exactly as they are and simply
not consulted, so turning it back on restores what the model said rather than
whatever was last edited.

Use it when you want to see what a model really does before deciding which
compartments should be held — unticking one box is a question you can ask of a
three-thousand-block assessment in a second, where clearing three thousand
flags is not a question at all. It is also how you find out whether a flat line
at zero is the constraint or the chemistry: run it once with the switch off,
and the ones that dive were being held.

The switch is read before the first compartment is looked at — off, the solver
is handed no constraint at all. An imported model arrives with the setting it
was saved with: see [Importing Ecolego projects](#importing-ecolego-projects).

Only compartments get it. The blocks that remember carry integrals that may
legitimately be negative — a running mean of a negative quantity is negative —
so holding those at zero would change the number they report.

**A constraint that binds makes the derivative discontinuous at zero**, and the
three solvers do not cope with that equally:

| | behaviour when the constraint actually binds |
|---|---|
| `ndf` | Carries it. Where a compartment sits on zero and its equations push it below, its derivative is held at zero and its row of the iteration matrix becomes a row of the identity, so it stays exactly on the bound while the rest of the model integrates against it — the *projected system*, which is what the option means. A compartment within its absolute tolerance of zero and pushed past it is put onto the bound rather than chased towards it, and the release is found by the error test as it finds any other change in a rate. |
| `ros23` | Carries it once the compartment is on the bound: a compartment within its tolerance of zero and pushed past it is put there, and the derivative of a compartment on the bound is held. The approach to the bound from above is where a one-step method struggles — its stages straddle the kink and disagree, so the step is cut and cut again — and where that never resolves the run stops and says so, naming the cause and the solver to use. |
| `dp45` | Stalls. It folds the violation into the error estimate and rejects the step, which no step size can fix, so it reports that it has stopped making progress. |

A violation inside a step — a compartment carried a little below zero by a
step that was otherwise fine — is bounded by the tolerance and projected back
onto zero, in all three. That is not a hold, and is not reported as one.

**A hold is reported.** When *cannot go negative* holds a compartment at zero
while its equations push it below by more than the tolerance, the footer says
so — `held at zero B 100%` — with the compartments and the share of the
solver's steps they were held for, and the explanation in the row's tooltip.
The flat line at zero is then known for what it is: the constraint's, not the
equations'. A run with nothing held shows nothing, which is most runs.

Every solver here carries a step budget and a no-progress check, since in a
Worker there is nobody to press Ctrl-C. Each check needs two signals before it
gives up — next to no ground covered over two thousand steps, *and* a step that
has stopped growing — because a run can crawl and still be on its way. Under
`ndf`, a model whose derivative starts at 1e150 reaches only t=1e-42 after two
thousand accepted steps, and then recovers; `ros23` at a tight tolerance spends
thousands of steps on the first seconds of `examples/robertson.json`, a run to
10¹¹, growing its step as it goes, and finishes. An explicit method held to its
stability limit does not grow its step, and is stopped early.

When `ros23` or `dp45` stops, the message names what the run showed: the floor,
when a state was cut back, put onto zero or held there in the steps that
crawled — with the advice to use `ndf` or turn the flag off — and otherwise
stiffness for `dp45`, or a rate changing faster than the step can follow for
`ros23`.

If a cap is part of the model rather than a guard against nonsense, express it
as a rate term — a transfer whose rate falls to zero as the compartment fills —
rather than as a hard bound. It is a model the solver can integrate instead of
one it has to fight.

#### Why there is no saturation band

A compartment has no lower and upper band to be held between. Only `ros23` could
honour one: `ndf` would have to refuse a model that set it and `dp45` would stall
on it, so it would mean three different things depending on the solver — which is
not a feature, it is a trap. What an imported band becomes is in
[Importing Ecolego projects](#importing-ecolego-projects).

### A second opinion: the SciPy solvers

The three solvers above are **this project's own**: this code integrating
equations this code generated, checked against closed-form solutions and
published benchmarks. That catches a great deal, but it cannot catch a mistake
shared between the code and its tests. The thing that catches those is a second implementation of
the same mathematics written by other people, and for this class of problem the
best-tested one in existence is SciPy's.

So `scipy_bdf`, `scipy_radau` and `scipy_lsoda` run the model through
[Pyodide](https://pyodide.org) — CPython compiled to WebAssembly, with real
NumPy and SciPy wheels — and hand it to `scipy.integrate.solve_ivp`. When a
result looks wrong, running it again under SciPy says whether the *model* is
wrong or the *solver* is.

**They are not here to be fast.** They are here to be independent.

#### What it costs

About **22 MB over the wire** on first use (the Python runtime, NumPy and
SciPy), then roughly two and a half seconds to start. The browser caches it, so
the second run in a session starts immediately. Nothing is downloaded unless
one of these solvers is actually chosen — the module that loads Pyodide has no
static import of it, so the rest of the application never sees it.

Speed depends almost entirely on the size of the model, because the fixed cost
is per derivative evaluation rather than per state:

| states | `ndf` | `scipy_bdf` | `scipy_lsoda` |
|---|---|---|---|
| 10 | 5 ms | 18 ms | 4 ms |
| 50 | 4 ms | 8 ms | 3 ms |
| 200 | 10 ms | 17 ms | 5 ms |
| 600 | 18 ms | 17 ms | 8 ms |

On a small model SciPy is a few times slower; by six hundred states it has
caught up, because that is where the analytic Jacobian is handed over as a
sparse matrix and the per-call overhead is spread across a longer vector.

#### How the model gets into Python

The derivative **stays in JavaScript**. A model's equations are compiled into a
JavaScript function, and re-emitting them as Python would mean
a second code generator to keep in step with the first — the surest way to make
the "independent check" agree with the thing it is checking.

Instead Python calls back into the generated function through a pair of buffers
that live in the WebAssembly heap and are seen from both sides with no copying:
NumPy writes the state in, JavaScript writes the derivative back. What SciPy
integrates is therefore *exactly* the function the other solvers integrate, and
a disagreement is a disagreement about integration and nothing else.

Growing the WebAssembly heap replaces its backing store, which detaches every
typed array pointing into it — and a detached one reads as empty rather than
throwing, so a solver that did not check would quietly integrate zeros. It
happens on the smallest of the bundled models, so the buffers are re-acquired
whenever it does.

The analytic Jacobian goes across too. It is already stored column-compressed,
which is precisely `scipy.sparse.csc_matrix`'s own layout, so it crosses with
no conversion at all.

#### What they will not do

`solve_ivp` has no callback for accepted steps, which this codebase needs for
the blocks that remember and for progress and cancellation. Rather than
reimplement SciPy's driver — and with it the chance of a bug SciPy does not
have — each solver *class* is subclassed and its step wrapped: SciPy's own
`solve_ivp` runs its own numerics, and this code is merely told when a step is
accepted. Progress, cancellation and the min/max, running-mean and
delay blocks all work as they do under the built-in solvers.

One thing is refused outright rather than quietly ignored:

- **Triggers.** Every trigger is terminal, and they are located by this tool's
  own bracketing search, including the rule that a crossing at the instant a
  previous event fired is not a new one. SciPy has event support and it works,
  but reproducing *that* rule on top of it would risk a subtly different model rather than an
  independent check of this one. Use `ndf`, `ros23` or `dp45`.

**Non-negativity** is honoured as far as it can be. The usual treatment splits the option in
two: the derivative is wrapped so a state that has gone negative cannot be
carried further down, and an accepted step is projected back onto zero with the
violation folded into the error estimate. The first half lives in the
derivative, so it is applied to the function SciPy calls — which makes the
comparison closer, not looser, since it is then the same ODE the built-in
solvers integrate. The second half belongs to the step controller, which is
SciPy's. Whatever is left over is counted and reported in `stats.negative`,
which is zero on every model tested here.

**Pulses in a table** are left to SciPy's own step control. The built-in
solvers end a step on a rise and fall in a table that they would otherwise step
over; SciPy's are not told where those are, so a pulse shorter than their steps
wants a **Maximum step** shorter than the pulse.

#### How closely they agree

Against `ndf` on the bundled models, at each model's own tolerances, over
every output whose magnitude is within eight orders of the largest:

| model | `scipy_bdf` | `scipy_radau` | `scipy_lsoda` |
|---|---|---|---|
| `four-compartment.json` | 2.0e-5 | 5.2e-5 | 5.0e-5 |
| `landscape.json` | 6.4e-5 | 5.5e-5 | 3.2e-5 |
| `decay-chain.json` | 6.7e-7 | 1.2e-6 | 1.1e-6 |
| `biosphere.json` | 2.1e-5 | 5.1e-5 | 2.1e-6 |
| `lookup-driver.json` | 1.1e-5 | 6.0e-6 | 9.9e-6 |
| `post-processing.json` | 0 | 0 | 0 |

On the **Robertson problem** at `rtol=1e-10` the two agree to 2.5e-9 while both
conserve mass to 1e-15, and tightening SciPy to `rtol=1e-9` moves its answer to
within 3e-7 of a `rtol=1e-11` reference — textbook convergence, from two
implementations that share no code.

A **running extremum is the one output that will visibly differ**, because
min/max is sampled at accepted steps and no two solvers step alike. Early in a
run, where a peak has only a handful of steps behind it, `scipy_bdf` differs
from `ndf` by 4%: the built-in `ros23` and `dp45` differ from it by 21%
and 23% on the same series. By the end of the run all five agree to 1e-4. This
is the recorder reporting what it saw, not a solver disagreeing about the
model — the compartment underneath it agrees to 2.9e-8.

#### Pinning

The Python runtime the SciPy solvers download is an exact version, never
`latest`: an independent check that changed under a model without the model
changing would be worse than no check at all. Bumping it is a deliberate act with a
re-run of the comparison above behind it.

#### Offline

With no network the three SciPy solvers fail on the first run with a message
naming the URL they could not reach and telling you to choose a built-in
solver; nothing else is affected, and the built-in solvers keep working in the
same session. A model *saved* with one of them will open anywhere but will not
run without a network — which is why they are marked ↓ in the solver list, and
why the default is still `ndf`.

### The Jacobian

A stiff solver has to know how each compartment's rate of change responds to
every other compartment — the matrix df/dy — and it needs it repeatedly.
Approximating it costs one evaluation of the whole model per state, which for a
thousand-state model is a thousand evaluations for a single matrix, and
`ros23` needs a fresh one at **every step**.

The model already says what that matrix is, so it is generated from the
equations instead. Three things fall out of the model's own structure:

| | |
|---|---|
| **which entries can be non-zero** | read off the equations, so the matrix is stored and factorised sparsely. A compartment couples only to what it exchanges with and to its own decay chain, so a row holds a handful of entries however large the model is. |
| **the entries themselves** | by differentiating the generated code, so they are exact. No perturbation size to choose, no cancellation, and a step function contributes 0 rather than the 1e8 artefact a difference across its jump invents. |
| **how few passes it takes** | columns that share no row are seeded together, so the whole matrix comes out of a handful of passes — five for `landscape.json`, nine for a thousand-state landscape — rather than one per state. A row needs a pass for each of its entries, so a few rows that gather from many compartments — an inventory summed over a repository, the first cell of a far-field pathway — can set that number for the whole matrix. Where that costs enough, those rows are worked out apart: by a function that works out only them, in passes of their own, while the rest takes the few it needs. Every entry comes out the same, to the last bit. |

If nothing in the model depends on the state or the clock, df/dy is *constant*:
it is then built once for the entire run, which is what the variable-order solver calls
a constant Jacobian.

The footer says which of these happened — `df/dy analytic, sparse` — and the
tooltip gives the details. The **Generated code** tab shows the generated tangent
function beside the derivative function.

What it is worth, on a chain of compartments with four nuclides, solved to the
same tolerance and the same answer:

| states | `ndf` before | after | `ros23` before | after |
|---|---|---|---|---|
| 160 | 0.6 s | 0.14 s | 85 s | 0.36 s |
| 640 | 32 s | 0.8 s | 2 h 35 min | 7.8 s |
| 1280 | — | 2.0 s | — | 19 s |

A model using a function with no derivative rule — `factorial` of a state, say —
declines the values and falls back to differencing, rather than shipping a
Jacobian that is right in most columns. The structure stays: the solver
differences the matrix through the same pattern of non-zeros, so a large model
still runs sparse. The tooltip says so, and why, and it names the block, since
one equation in four thousand can be what declines it.

**Nothing that cannot move is differentiated.** A quantity the model shows can
never follow a compartment — a lookup table read at the clock, an expression
built only on parameters — contributes no tangent at all rather than one that
happens to be zero. That keeps the generated function small, and it is what
lets a table read at the clock sit inside a function whose rule refuses a
*moving* table: a staircase in time like
`interpolationUseEndValues(time(), 0, Marine, 6, q*2)`, which is how a
landscape model's water balance is usually written, is differentiated where a
staircase over a compartment is still declined.

An entry that is not a number at one state — `sqrt` or `log` of a compartment
that has reached exactly zero, an infinite slope — declines the matrix for
that evaluation only: the solver differences it there and asks the generated
one again at the next step, in `ros23` and `ndf` alike.
While *cannot go negative* holds a compartment at zero, `ndf` replaces that
compartment's row of the matrix with a row of the identity, for the reason
given under [Keeping a compartment non-negative](#keeping-a-compartment-non-negative).

## Index lists

Every block is indexed by an ordered list of *index lists* — its dimension —
and holds one value per combination. It is what makes a model more than a
handful of boxes: a compartment indexed by `[Radionuclides, Object]` with 4
nuclides and 3 landscape objects is 12 state variables, drawn as one box.

```figure indexing
  [ Soil ]  x  ( Radionuclides )  =  [Soil[I-129]] [Soil[Cs-137]] [Soil[U-238]]
  one block     I-129, Cs-137,       three states, one equation,
  drawn         U-238                one drawn box
```

```json
"index_lists": [
  { "name": "Contaminants", "for_contaminants": true,
    "indices": ["I-129", "Tc-99", "Ra-226"] },
  { "name": "Radionuclides", "for_nuclides": true, "sub_set_of": "Contaminants",
    "indices": ["I-129", "Tc-99", "Ra-226"] },
  { "name": "Object",
    "indices": [{ "name": "Lake", "enabled": true },
                { "name": "Mire", "enabled": true },
                { "name": "Forest", "enabled": false }] },
  { "name": "Wetland", "sub_set_of": "Object", "indices": ["Lake", "Mire"] }
]
```

Three kinds:

- **root** — an independent list.
- **sub-set** (`sub_set_of`) — a selection from a root list. A block indexed by
  the sub-set can read and write blocks indexed by the root.
- **mapped** (`mapping`) — an explicit index-to-index relation onto another
  list, many of its indices to one of yours:

  ```json
  { "name": "Elements",
    "mapping": { "to": "Contaminants", "pairs": [
      { "from": "Cs", "to": "Cs-137" },
      { "from": "Cs", "to": "Cs-135" },
      { "from": "Sr", "to": "Sr-90" } ] },
    "indices": ["Cs", "Sr"] }
  ```

**Scenarios in a new model** are one button: **+ Scenarios** on the **Index
lists** tab, beside *+ Index list*. It makes a list marked as the scenarios with two to
choose between, picks the first as live, and the choice appears at the top of
**Simulation**. Double-click either index to rename it — everything keyed on
the old name follows, including per-index values, sub-sets, groupings and the
scenario chosen for the run, which is why renaming is not delete-and-add-again.
The button is only there while the model has no scenarios: one list at a time
can be them.

### A transfer does not choose its dimensions

A flux is indexed by **the indices its two ends have in common**, and that is
not a setting. A transfer moves inventory out of one cell and into another, so
it exists exactly where there are two such cells.

So there is nothing to work out. A transfer between two compartments on the same
list takes that list; between a compartment on `Contaminants` and one on
`Radionuclides` it takes `Radionuclides`, the indices both of them have; from a
compartment to outside the model it takes that compartment's whole dimension.
Change what either end is indexed by and the flux follows. Its settings say
what it inherited — and when the two ends were on different lists, which two
were intersected — rather than asking you to work it out:

> `Radionuclides` — the indices Waste and Fracture have in common
> (Contaminants ∩ Radionuclides).

The boxes are still there, because **a narrower flux is a real thing to want**
and one this tool can express: a loss that only applies to
the wetland objects is the same dimensions with one of them taken to a sub-set,
and `examples/landscape.json` does exactly that. Beside what the flux was given
stand the sub-sets of it: tick `Wetland` and it takes the place of `Object`, untick
it and all the objects are back. What it was given is greyed, with the reason on
it, since a flux cannot be without a dimension that both its ends have.

What you state is kept when the ends change and when the lists are edited, and what
it had from the ends goes as they do. Beside a sub-set, two kinds of list may be a flux's own: the scenarios,
or a list that comes from them, for a rate in each, one of which is live at a time; and, where it says
that it [sums](#ends-of-different-dimension-and-sum-extra-indices), a list that
it is added up over. Any other list that neither end has is taken off it.

**The values set per index go along.** `Mire` is the same index in `Wetland` as
in `Object`, so its rate is still its rate when the flux is kept to the wetlands,
and again when it is not. The value of an index that the new list does not hold
goes, and so do those of a list the block no longer has. A notice says how many
went, and from which blocks, for that may be several: the lists of a compartment
are those of every arrow at it. **Undo** brings them back. The same holds for a
block of any kind whose lists are changed, and for an arrow moved to another
compartment.

#### Ends of different dimension, and *sum extra indices*

Two ends that do not correspond — a flux from `[Radionuclides, Object]` into
`[Radionuclides]` — make a shape that is not nonsense, and it is worth knowing
why. There is no
intersection to take, so the flux keeps the **union**, which is the only
dimensions that can reach both ends at all — of a list and a sub-set of it, the
sub-set — and reaching the narrower end then
means every index of the extra dimension arriving in its one cell. Into a
target that is a **sum** — three landscape objects discharging into one
downstream compartment. Out of a donor it is the mirror image: the one cell
pays out once per object, three times the flux.

Mass is conserved either way. What is lost is that the model ever said so — a
number that is a total reads exactly like a number that is not.

So this tool allows it and asks first. A flux whose dimensions an end has not
got carries **sum extra indices**, and until that is ticked the model does not
run:

> `T` is indexed by `Obj`, which `Dst` is not: the flux would be added up over
> all 3 of them and delivered into the one `Dst` cell. Give both ends the same
> dimensions, or tick "sum extra indices" on `T` to ask for that total on
> purpose.

The tick is on the transfer's own settings, and appears only where there is
something to add up. Both ways out are real: the message leads with matching
the dimensions because that is the answer nine times in ten — the shape usually
arrives by changing one compartment and forgetting the other — and a deliberate
aggregation only has to be said once. `examples/landscape.json` says it on its
`Discharge`.

The Information view names the end and the dimension, so a flux that sums says
so wherever you meet it:

> **Summed into** `Dst` has no `Obj`, so every `Obj` arrives in the one cell.

Measured across the real projects on this machine, **no flux in any of them has
the shape**: 48,016 fluxes in 134 models, none summing. That is what you would
expect of files written by a program that refuses to draw one.

All three kinds of list are made on the **Index lists** tab. The left pane
lists what the model has — name, size, and what each one is in three words —
and the right pane is the one you are editing.

It opens with *Defined as* — an axis of its own, a sub-set of, or a grouping of.
The list beside it is the one it is made from, chosen by you unless a single one has
every index of this one; nothing changes until it is. A sub-set holds only what the
other list has, so an index that is not there goes, and a notice says how many went
and how many values with them. A list that another is made from, as a sub-set or a
grouping, stays an axis of its own.

Then come the indices themselves as chips: click one to disable it, double-click
to rename it, drag it to move it, **×** to remove it. A right-click has all of
that by name, and two things more: **Leave out all the others**, which runs the
model for that index alone, and **Take all back**. An index that other lists
hold as well — a sub-set and the list it is taken from — is renamed in all of
them at once, whichever of them you rename it in, and an index removed from a
list leaves its sub-sets too. A disabled index stays in
the file and keeps its values but takes no part in a simulation; a block's
settings still list those values, greyed and marked **off**. Past 60 indices
the card grows a filter and shows a windowful at a time, because real lists get
large: one assessment model's `Transfers` list has 1,624, and drawn all at once
that is one card twenty thousand pixels tall.

**A list's order** is the order its indices are kept in — a new one goes at the
end — and it is yours to change: drag a chip to another place, or press
**Alt+←** or **Alt+→** to move the chip that has the focus a place at a time, or
right-click one to move it a place or to either end.
With a filter on, a chip moves among the ones shown, and the ones it hides keep
their places. The order is the one the indices are listed in everywhere — the
chips, a block's values per index, the series of a run — and the order of a
block's values along the list, so a run made before a move is a run of the
model as it was. It is not something the model computes with: a value set for an
index, a sub-set's members and a grouping's pairs all name it, and decay finds a
parent by its name, so a run in one order has the same results under the same
names as a run in another, to within its tolerance. A sub-set keeps an order of
its own, whatever its parent's. The materials and the radionuclides are one list
looked at two ways, so a radionuclide moved in either moves in the other too,
among the radionuclides there, and a material that does not decay stays where it
is.

What comes below depends on what the list is. A **sub-set** gets the indices of
its parent it has not taken, as dashed chips to click (and *Add all*); there is
no free-text box, because a name the parent does not have is accepted and then
fails the build. A **grouping** gets its pairs written the way they are read:
**one cell per index of the parent, saying which of these it belongs to**,
flowing into as many columns as the window is wide. That is the direction a
modeller thinks in — which element is this nuclide — and the only one that is
total; how many are still unassigned is on the card's title, since a
half-written mapping is a model that will not build. The **radionuclide** list
gets its half-lives and its decay chains, described below.

The header also carries **Delete**, which refuses while anything is still
indexed by the list and says what; the line under it names those blocks, so
the answer is on screen before the question is asked.

*these are the model's scenarios* is on the *Defined as* card. One list at a
time can be them, so ticking a second demotes the first, and the live one is
then chosen at the top of **Simulation** — where an *edit* link comes back
here, since that is the one place the two meet. Ticked on a sub-set or a
grouping, it says that what the list is defined from are the scenarios: they
and every list that comes from them are one dimension.

**Two lists are related whenever they share a root**, however many steps apart
they are. An element list mapped onto the materials is readable from a block
indexed by a *sub-set* of those materials, because both resolve to the same
root and the two translations compose. Reading one way is exact — each nuclide
has one element — and the other way has to pick a representative, since an
element has many isotopes; the first the mapping names is taken. Lists with no
root in common are simply unrelated, and a build that needs to carry a
dimension between them says so rather than guessing.

### The element dimension

Chemistry is a property of the element, not of the isotope: a sorption
coefficient, a concentration ratio and a partition factor are all per element,
while inventory and decay are per nuclide. An element list beside the nuclides
is what carries that, and real models lean on it heavily.

So this tool **derives one**. A model with materials automatically gets an
`Elements` list, one index per element, mapped onto the materials:

```json
"parameters": [
  { "name": "Kd", "index_lists": ["Elements"],
    "entries": [{ "index": { "Elements": "Cs" }, "value": 10 }] }
],
"expressions": [{ "name": "Retardation", "equation": "1 + Kd" }]
```

`Retardation` is per nuclide, `Kd` is per element, and every isotope of caesium
gets the same one. It compiles to a table lookup, not a branch.

The list is **derived, not stored**: its indices and its mapping follow the
materials, so adding one brings its element with it, nothing can fall out of
step, and it is left out of the saved file. It shows in the **Index lists**
panel marked *derived*, and nothing there can edit it — change the materials
and it changes with them.

**Every material has an element**, not only the ones that decay, because a
grouping has to cover what it groups: at a material no element stands for,
anything indexed by `Elements` has no cell to be read — and the build refuses
the model rather than guessing. The element symbol is everything up to the
first digit, which covers every spelling the corpus uses (`Cs-137`, `Nb-93m`,
`C-14 organic`, `C-14-inorg`), so stable C-12 joins C-14 under `C`: one
element, one sorption coefficient, right for both. A name that is not a
nuclide's — `water`, `Rabbit` — is its own element, since there is nothing else
it could belong to.

A model that declares its own `Elements` list — an imported one, or one that
needs organic and inorganic carbon apart — keeps it, and nothing is derived
beside it. That one is kept in step by hand instead: adding a material adds its
element and the pair, and removing the last material of an element removes the
element. A grouping of your own making — `Species`, say — is not guessed at:
a new material is left out of it, and the build tells you which index is
missing from which list if anything reads it.

**Decay and ingrowth act on a compartment only where it has a nuclide
dimension.** There is nothing for −λC to act along otherwise, and the engine
has always skipped such a compartment — so the **Handle decay and ingrowth**
checkbox is offered only where it would do something, and says which list it
acts along. A *sub-set* of the nuclides counts (real models keep a catalogue
and the subset of it that decays, and index compartments by either); a
*grouping* of them does not, since one of its indices stands for several
nuclides at once and there is no single decay constant for that.

### Contaminants and radionuclides

Every model has **two** contaminant dimensions, and both are built in: they
are always there, they keep their names, and neither can be deleted.

| | |
|---|---|
| **`Contaminants`** (`for_contaminants`) | every material the model knows |
| **`Radionuclides`** (`for_nuclides`) | a sub-set of it: the ones that have a half-life |

They are one list of materials looked at two ways, and the **Index lists** tab
divides accordingly. On **Radionuclides** you type a name, browse *ICRP 107*,
and edit the half-lives and the decay chains; a radionuclide added there is a
material, so it appears in **Contaminants** as well. On **Contaminants** you type
anything else — a material that does not decay. That is not a theoretical case:
real assessment models carry stable carbon beside C-14, water, and one carries
a population of rabbits and foxes.

Removing a radionuclide removes the *material*: there is one material, and
taking it out of one list takes it out of both. To keep something in the model
without decay, add it to **Contaminants** instead.

**A compartment may be indexed by either**, and one indexed by `Contaminants`
decays the materials that decay and carries the rest unchanged — a pool of
C-14 and stable carbon in one box, with the right physics on each column.
Disabling an index removes it from the simulation but keeps its data, so
re-enabling restores it; switching one off in either list switches off the
material.

**A material that does not decay carries its own unit** — `kgC`, `m^3`,
`Rabbit` — set on the **Units** card of the Contaminants list. A radionuclide's is
not a separate fact: an inventory of one is an activity or an amount, chosen
once for the whole model under **Inventory unit**, and every nuclide follows
it. A compartment that states no unit is labelled per index from the material
it holds, so one on the catalogue reads `kgC` at the stable carbon and `Bq` at
the C-14 — and the chart says so, since it will not put two units on one axis
without warning. A compartment that *does* state a unit means it at every
index. What hands a compartment's values on as they are is labelled the same way:
a sum over another list, the largest it has been, an expression that is its name
and no more. Any other block without a unit — a parameter, a table, an equation
that works something out — is shown without one, since it may be anything: a
fraction, a time, a dose.

A file in which one list does both jobs is split as it is read. Every block keeps the dimension it was indexed by and the
model computes exactly what it computed.

### The compartment and transfer dimensions

Two more lists come free, and they are made of the model itself: **`Compartments`**
has one index per compartment and **`Transfers`** one per transfer, each named
by the block's qualified name — `Water`, or `NearField.Water` for one inside a
sub-system.

They exist because so much of a model is *per compartment* or *per transfer*: a
sorption coefficient, a depth, a volume, a rate coefficient. Without them that
is written as one parameter per compartment — forty blocks whose only
difference is which compartment they belong to — or as a column somebody keeps
in step with the model by hand.

```json
"parameters": [
  { "name": "k", "index_lists": ["Transfers"], "value": 0,
    "entries": [{ "index": { "Transfers": "A_B" }, "value": 0.1 },
                { "index": { "Transfers": "B_C" }, "value": 0.25 }] },
  { "name": "Kd", "index_lists": ["Compartments"], "value": 1,
    "entries": [{ "index": { "Compartments": "A" }, "value": 2 }] }
],
"transfers": [
  { "name": "A_B", "from": "A", "to": "B", "rate": "k / Kd[_source_]" }
]
```

**The block being evaluated supplies the index.** A transfer *is* one of the
transfers, so `k` written in the rate of `A_B` means `k[A_B]`, with nothing to
say. A compartment is one of the compartments, so a parameter indexed by
`Compartments` written in its initial condition means that compartment's value.
That is the whole point: one equation, written once, that means something
different in each block because each block is somewhere different.

**A list made from either is answered for the same way.** A sub-set of
`Transfers` — the advective ones, say — or of `Compartments` — the barriers —
and a list *mapped onto* `Compartments` — the media the compartments are made
of — all inherit it: a per-advective-transfer flow written in an advective
transfer's rate is that transfer's, and a per-medium porosity written in a
compartment's initial condition, or as `porosity[_source_]` in its outflow, is
the porosity of that compartment's medium. That is how a vault model of that
kind writes its flows, one value per advective transfer, and it is how a file of
that shape is read (index-name resolution looks the block's own index up in a
sub-set by name and through a mapping by its element). A block *outside* the
list is the one thing that cannot be answered for, and the error says so and
names the list.

### What an initial condition may read

Anything whose value **cannot change over the run**. It is worked out before
any compartment has a value, so that is the only honest limit — and within it,
an initial inventory can be written the way it is actually derived:

```json
"parameters": [
  { "name": "Conc",   "value": 3 },
  { "name": "Volume", "value": 4 }
],
"expressions": [{ "name": "Amount", "equation": "Conc * Volume" }],
"compartments": [{ "name": "Pool", "initial": "Amount" }]
```

`Amount` is an expression, and an indexed one lands per index: an inventory per
nuclide per object, written once and read in the compartment that holds it.
Chains are followed — an expression built on an expression built on parameters
is still constant — and only the ones an initial condition actually reads are
worked out, before anything else runs.

What it cannot read is what has no value yet, or a different one at every
moment, and the error says which:

| | |
|---|---|
| a **compartment** | it *is* the state being initialised |
| a **lookup table** | read from a table at the clock; one that is called with a value which stands still, `Curve(2)`, may be read |
| a **far-field pathway** | its release comes out of the state |
| a **min/max, running mean, snapshot, delay** | all functions of history |
| a block that reads `time` | including at one remove |

`start_time` and `end_time` are constants of the run, so they are fine. `time`
written in the initial condition itself is the time the run starts at.

A name means there what it means in every other equation of the compartment's
sub-system: where that sub-system has a block called `Water`, `Water` is that one,
and the message says why if it cannot be read, though the top level may have a
parameter of the name.

**A transfer reaches its two ends by name.** A value per *compartment* used in a
transfer is ambiguous — the transfer touches two of them — so it is pinned:

| Written | Means |
|---|---|
| `Kd[_source_]` | the compartment the transfer flows **out of** |
| `Kd[_target_]` | the compartment it flows **into** |

Both are offered while you type, in a transfer's equations and nowhere else.
Anywhere they cannot mean anything — in an expression, or on a transfer with
that end open — they are refused with a message that says why.

Where nothing can supply the index, the model is refused rather than guessed
at, and the message names the fix:

```
A_B: 'Kd' has a value per compartment, and 'A_B' does not say which.
     Write 'Kd[_source_]' for the compartment it flows out of, or
     'Kd[_target_]' for the one it flows into.
```

**Only some blocks can be indexed by them:** an expression, a parameter, a
lookup table, an aggregate or an index operation — the blocks that hold a value
for others to read. A compartment *is* one of the compartments already, which
is exactly what lets a per-compartment value be read inside one with no index;
being indexed by them as well would mean one state per pair of compartments,
and a transfer indexed by the transfers is the same nonsense one step along.
The settings of such a block do not offer them, and a file that says otherwise is
refused.

Like the element dimension these are **derived, not stored**: the model already
says what its compartments are, so writing them down again would only create
something that could fall out of step. Rename a compartment and its column
follows — in the values *and* in an index written into an equation by hand;
delete one and its column goes with it. A value keyed by an index that another
list also holds is left alone on a rename, because a bracket says which *index*
is meant and not which list, and an ambiguity is not something a rename should
settle on its own.


### One dimension twice

A block cannot be indexed by two lists that are **the same dimension**: a list
and a sub-set of it (`Contaminants` and `Radionuclides`), a list and a grouping of
it (`Radionuclides` and `Elements`), or two sub-sets of one list. Any of those
would index the block by one dimension twice, with nothing in an equation to
say which cell of which is meant. Choose the longer list or the shorter — one
value per material, or one per radionuclide — not both. Tick one of them where
the other is ticked and it takes its place, with the values set for the indices
that both have. A file that carries such a pair is refused, and says which two
they are.

This is the rule a project file states: no block may carry two index lists that
come from the same root — two sub-sets of the contaminant catalogue, say. In 87
real projects no block does. The same rule
keeps a block from being indexed by the compartments *and* the transfers at
once — a value per compartment per transfer is not a quantity anything here has
a meaning for.

**Only the lists a block can carry are offered.** A compartment is one of the
compartments and a transfer one of the transfers, so those two lists — the ones
made of the model's own blocks — are not dimensions such a block can have, and
they are not shown in its *Indexed by* box. Nor is a list shown there that a
[transfer](#a-transfer-does-not-choose-its-dimensions) or a part of a
[transport](#transports) could not have for what it is connected to. What is
greyed is a list that such a block has and cannot be without, with the reason on
it.

### Pinning an index in an equation

An equation normally reads an indexed block *at its own position*: inside a
block indexed by `[Radionuclides, Object]`, the name `Soil` means this nuclide in
this object. Square brackets pin one dimension to a particular index instead,
one bracket per dimension:

```
Soil[Cs-137]                  this nuclide fixed, the object still follows
M[_Ra-226][Pb-210]            both dimensions fixed — a cell of a matrix
M[][Pb-210]                   the column fixed, the row follows
```

**The brackets are read by name, not by position.** Each one is matched against
whichever of the target's index lists actually contains it, which is what
the format does, and not a convenience: of the 506
two-bracket references in the `.eco` files tested here, **200 are written in an
order that a positional reading would resolve to the wrong cell**, including
this one, whose block is declared `Ecosystem × Objects`:

```
Ecosystem_area_objects[11][Lake]
```

An empty bracket pins nothing, and fewer brackets than dimensions is fine — the
rest follow the equation's own position. One index may pin two dimensions, so
`M[Cs-137]` on a list and a copy of it is the diagonal. What is refused is
anything genuinely ambiguous or impossible: more brackets than the block has
dimensions, two brackets that want the same dimension, an index that belongs to
none of them, and — separately, because the fix is different — an index that
exists but is disabled.

**A block may read itself at another index.** Where each layer's head follows
from that of the layer above it, or each member of a chain from the one before,
the equation of one index names the other:

```
Head over [low, mid, top]     1 + time
  at mid                      Head[top] * 2
  at low                      Head[mid] * 2
```

The values are worked out each after the ones it reads, in whatever order the
list has them. Values that are read out of one another round a ring are refused,
as blocks are, and the message names them: `Head[a] -> Head[b] -> Head[a]`. It
makes no difference that one of the reads stands on a side of an `if`. An
equation that is one for every index and names an index is the equation of that
index too, where it reads itself: give that index an equation of its own, as
`top` has above.

An index name is raw text up to the closing bracket, as in
index parsing, not an identifier: real models use `_Ra-226`, `01`,
`F.18:00_51_FORSMARK` and `B.04:00_205_BARSEBÄCK`.

### Radionuclides, half-lives and decay chains

The radionuclide dimension is **built in**. Decay and ingrowth act along one
index list, and in this domain that list is not an optional extra, so it is
always the first entry on the **Index lists** tab: it cannot be deleted and it
keeps its name. What decays and how fast is on the same page, under its
indices.

**A compartment holds an activity or an amount, and you say which.**
`decay_unit` is `Bq` or `mol` for the whole model — *Inventory unit*, on the
same page as the half-lives. `Bq` when a file does not say.

The one number it changes is the ingrowth coefficient, and it is the whole of
the difference between the two quantities:

| | ingrowth into a daughter |
|---|---|
| `Bq` | `lambda_daughter * A_parent * ratio` |
| `mol` | `lambda_parent * n_parent * ratio` |

Self-decay is `-lambda_daughter` either way. Both are exact for their own
quantity rather than one being an approximation of the other — they are the same
physics written in `A = lambda*n`, and multiplying the amount equation through
by `lambda_daughter` turns it into the activity one. A test runs the same chain
both ways from matched initial conditions and checks that identity at every
output point.

What must not happen is the two disagreeing: the coefficients differ by
`T½(parent) / T½(daughter)`, which for U-238 into U-234 is a factor of 18,200.
So changing the setting relabels the compartments that carried the other unit,
and says which ones it left alone. Nothing is *converted* — the numbers in the
model are read as being in whatever unit is chosen — and
`bq2mole(bq, half_life_years)` and `mole2bq(mole, half_life_years)` are there
for an equation that has to cross over.

Add nuclides to it like any other index list, then tick that list under
**Indexed by** on the blocks that should be per-nuclide — or take them from the
published database, which is the next section.

**An empty radionuclide list is not a dimension.** A model with no nuclides in
it is a plain compartment model: blocks get no nuclide dimension by default,
and nothing is indexed by a list with nothing in it. Add the first nuclide and
new blocks pick the dimension up.

A file that flags a differently named list — an imported `.eco` may — keeps
that list as the radionuclide one, name and all. Renaming index lists inside
someone's model is not something loading a file should do.

**The field completes as you type**, over the database rather than over the
model: `cs` offers the caesiums, `137` everything with that mass number,
`caesium` the element by name, and `cs137` or `cs-137` go straight to it. Each
row carries the half-life and what the nuclide decays into, because choosing
between Cs-134 and Cs-137 is not a choice the name alone settles. Ctrl-Space
lists all 1,252 of them. It is the same popup, the same keys and the same
behaviour as an equation field — Tab or Enter takes the highlighted one, and
the next Enter adds it — because typing `Cs-137` into a nuclide list is the
same act as typing `Kd_ter` into an equation. Stable nuclides are not offered:
a compartment model does not integrate something that does not decay.

A name the database has never heard of is still accepted and starts
**stable** — a model may carry a tracer that is not a nuclide at all — and you
are told that is what happened, because the one thing that must not be done for
you is to assume a decay rate.

Creating a list never changes what existing blocks are indexed by — they stay
as they were until you tick them. Blocks you add *afterwards* do pick the
radionuclide dimension up, since that is nearly always what a nuclide model
wants; parameters are the exception and default to a single value. Everything
is one tick either way.

### Half-lives, and the decay constant beside them

The radionuclide list carries a table of half-lives — from ICRP 107 unless this
model says otherwise, with `stable` for anything that does not decay, and the
source of each value named in its own column.

**Either column can be typed into.** The half-life is in years, because that is
what the file stores and what ICRP 107 is a table of. The decay constant beside
it is in the model's own time unit, because that is the number that actually
appears in the model — it is what the solver multiplies an inventory by, and
what a report, a review note or another code's input file quotes. Setting one
sets the other, and the table shows the result immediately, so the two are one
value seen two ways rather than two values that can fall out of step.

- `0` in the decay-constant column means **stable** — the same statement as a
  half-life of forever.
- An empty field in *either* column clears the override and falls back to
  ICRP 107.
- A negative decay constant is refused: that would be a nuclide growing rather
  than decaying.
- Changing the model's time unit re-labels the column and re-states every value
  in it. The stored half-lives do not move.

The conversion is exact in both directions to the last bit a double will carry,
in every time unit — a half-life typed as a decay constant comes back as the
half-life it was.

### Choosing nuclides from ICRP 107

**Browse ICRP 107…**, beside the box that adds an index by hand, opens the
1,252 radionuclides of ICRP Publication 107 — every half-life, and every decay
pair with its branching ratio. The database is extracted from the decay-chain
page at [kvotab.se/rdc.html](https://kvotab.se/rdc.html), which publishes the
ICRP 107 tables, and it is the only radionuclide data in this tool. The test
suite keeps fifty half-lives and twenty-four decay pairs typed by hand, as an
independent source: it is what the computed chains are checked against.

The dialog is arranged the way that page is — elements down the left, their
radioisotopes beside them, each with the half-life as ICRP writes it (`3.1 m`,
`0.1643 ms`, `4.468 By`) and its decay modes — because by element is how anyone
who knows the nuclide they want navigates twelve hundred of them. A search box
takes a name, an element symbol or an element's name in words.

**The interesting half is underneath.** Tick U-238 and the band below says what
the model would actually contain — U-238, U-234, Th-230, Ra-226, Pb-210 — and
what it collapsed to get there: fifteen members that live for days or minutes
and are assumed to sit in secular equilibrium with their parents. Change *Model
explicitly above* from a year to a month and Po-210 appears. That is the
modelling decision being made, made where it can be seen rather than in a table
typed afterwards.

Why it needs computing rather than typing. Leaving Pa-234m out means U-238's
daughter is U-234, and the branching that reaches it is the product of the
ratios along the way — 0.9984 through Pa-234m, not 1 — while the other 0.0016
ends up somewhere else. The rule is one sentence: *the effective branching from
A to B is the total probability that a decay of A reaches B through nuclides
that are not being modelled*, and the collapse is that sentence, memoised over
the database's decay graph. A test computes the collapse at a one-year
threshold and checks it against the chains that were typed by hand — all
twenty-two agree, and it finds three the hand table missed: the small
α branch of Pu-241 straight to Np-237, and the fission losses on Cm-246 and
Pu-241 that made their branching 0.9997 rather than 1.

**The chain has an upper bound as well as a lower one.** *Treat as stable above*
stops the walk at a daughter longer-lived than the figure — never, by default;
100 My, 10 Gy or 1 Ty on offer. U-236 decays to Th-232, at fourteen billion
years, and on into the thorium series; walked to its stable end that is four
members and a pair `U-236 → Ra-228` that hands U-236's activity *through*
Th-232 at U-236's own rate — a thing that does not happen within any
assessment. With the ceiling at 10 Gy, Th-232 is a **sink**: the chain is U-236
alone, the band says *1 stopped at: Th-232 (14.05 Gy)*, and the setting is saved
with the model as `simulation.decay_ceiling` (in years) so the run collapses
its decay pairs the same way the panel showed them.

Each pair in the band says what it passes through, in parentheses after
the daughter — `→ U-234 (Th-234, Pa-234m)`, `→ Pb-210 (Rn-222, Po-218, Pb-214,
Bi-214, Po-214)` — so a pair the model asked for wears its assumption where it
is read. *Hide shorter-lived* leaves the nuclides below the threshold out of the
lists, since they would be collapsed into their parents anyway; anything ticked
or in the chain stays.

Each chain member can be dropped from the band itself — truncating a chain is a
real modelling choice, not a mistake — and clicking a member's name shows that
element's isotopes. **Add** writes the nuclides into the radionuclide list with
ICRP 107's half-lives *as explicit values in the project file*, so a chain
worked out from a published database carries that database's numbers where they
can be read and cited, and replaces every decay pair out of those nuclides with
the computed ones. Pairs out of nuclides the selection said nothing about are
left alone.

The half-lives are not always the ones typed by hand: 44 of those 50 agree
with ICRP 107 to within half a percent, and six differ because the
evaluated data moved after 2008 — Se-79 by 10% (re-measured in 2010), Th-229 by
7%, Ag-108m by 5%, Ca-41, Ni-63 and Cm-245 by less. A test names those six, so
that a *new* disagreement is a failure rather than a shrug.

**Transfers follow their endpoints.** A connection is indexed by the union of
the compartments it joins, maintained for you: it has to be, or it could not
say which cell of a per-nuclide compartment it moves. So making a compartment
per-nuclide also indexes the transfers attached to it, and you are told when
that happens.

A per-nuclide compartment draining into a scalar one is fine and means what it
looks like: the scalar compartment receives the **sum over nuclides**.

Selecting the radionuclide list then also gives you the two things behind
decay:

**Half-lives**, in years, with the resulting decay constant beside each. These
are *overrides* on ICRP 107, so a nuclide with no entry still decays at the
published rate — the Source column says `ICRP 107` or `this model`, and **×**
drops an override. Type `stable` for a nuclide that does not decay; that is
also what a name the database does not know starts as. A nuclide with no
half-life anywhere is flagged, and the model will not run until it has one,
which only a file written by hand can bring about.

Stable is stored as the word `"stable"` rather than as a number, because JSON
has no `Infinity`: `JSON.stringify` turns it into `null`, which would read back
as "no half-life at all".

**Decay chains**, as parent → daughter with a branching ratio: the pairs a run
uses. A nuclide that is switched off is passed through like one the model does
not have — without U-234, U-238 grows into Th-230 — and the hint above the
table names the ones it goes past. Among pairs that are the model's own,
ingrowth is applied only where both members are in the model and enabled, which
the Applies column shows.

Beside the table, **the chains drawn**: a box per nuclide with its half-life in
the unit that suits it, a solid arrow carrying the decay mode (`α`, `β−`) where
ICRP 107 states that pair itself, and a dashed one saying `via 5` where the pair
only exists because the model leaves the members between out. Separate series
pack side by side; a fork is labelled with its branching and puts the main line
down the left; a pair whose ends are more than one layer apart is routed round
the boxes between them; a nuclide in no chain at all gets a captioned row of its
own rather than being left out. A disabled index goes pale, matching its Applies
row. The drawing is laid out to the width the column actually has and redrawn
when that changes, and wraps under the table when there is no room for both.

**A model does not normally have any chains in it.** They are worked out from
ICRP 107 for exactly the nuclides it carries, so a list of `U-238, U-234,
Th-230, Ra-226, Pb-210` produces the four pairs between them with no `chains`
key at all — and the branching on each is the total probability of reaching
that nuclide *through the eleven short-lived members left out*, not the 1 a
hand-typed table would say. Add or remove a nuclide and the pairs follow. Keep
only `U-238` and `Pb-210` and you get the single pair between them, at the same
total probability: that is the same rule applied to a shorter list, not a
special case.

Which makes editing one a real decision. `half_lives` *adds to* the database,
but `chains` *replaces* the computed set — so the first chain edit writes the
whole set into the file, as the table shows it, and from that moment the model's
chains stop following its nuclide list: a nuclide that was switched off then is
in none of the pairs, and has no ingrowth when it is switched on again. The panel
says which of the two states it is in, and **Work them out again** is the way
back to the first: the pairs of the model's own are forgotten, and the ones ICRP
107 gives follow the nuclides again.

### Editing values per index

The settings of an indexed block have two things for each of its values:

- the block-level value, labelled **(default)** — it applies wherever nothing
  overrides it;
- **Values per index**, a row per index combination.

A row you have set has a bar at its edge and its **×** is active; the rest show the
inherited default in grey. Type into any row to set that combination; press **×**
to clear the row back to the default, or empty a box to clear that one value. The
header says how many of them are set (`3/12 set`), or only how many there are while
none is.
In a window too narrow for every column, as on a phone, the rows are scrolled
sideways while the names of the indices stay where they are.

**A value set for an index that is switched off is listed too.** Switching an
index off on the **Index lists** tab keeps what is set for it, and it applies
again when the index is switched back on; until then no run reads it. Its row
sits where the list has the index, greyed and marked **off** — the mark says
which index is off and in which list — and it is edited or cleared like any
other. It is counted apart: `1/2 set · 2 off` is one of the two combinations a
run has set, and two values held for indices that are off. The diagram's
influence arrows still come from what such a row's equation names, faded since
no run reads them, so a faded arrow into a block whose other rows name nothing
of the kind comes from one of these: a scenario that is switched off, with an
equation of its own that reads a parameter.

**A row is more than one value.** A compartment's carries its **dy/dt** term,
its **absolute tolerance** and its **floor** — `cannot go negative` — beside
the inventory. The term is an equation like the inventory, checked and
completed as one, and the one box in the grid that may name the compartment it
belongs to; the other two are applied per *state*, and one nuclide of one
compartment is one state. The floor is a three-way picker rather than a box: blank follows the
compartment's own setting and says which way that is, and the two other options
set it here. A daughter that dips below zero while its parent is being
integrated hard is exactly the cell to let go of while the rest of the model
keeps the floor — pinning it hides what the model is doing, and pinning the
whole compartment hides more than that. A far-field pathway's row carries its
chemistry, and its geometry too once it is indexed by something other than the
nuclides; see [Far-field pathways](#far-field-pathways-farfcomp).

**So is a row of a block that remembers.** At any one index a [min/max, a
running mean, a snapshot or a delay](#blocks-that-remember) may watch something
else, and it has a column for each of its other settings: how long the delay
is, what a snapshot reads before it is first taken, and the triggers. A
trigger's row carries both of its expressions and the way it fires. What is
picked from a list — a trigger, or the way one fires — has the block's own as
its first choice, behind a dash: `— Passed` follows the block, and `Passed`
goes by that trigger whatever the block is given later. *never* is a choice of
its own, for an index that no trigger touches though the block has one. A model
without a trigger has no such columns.

**What no run reads has no box.** The last compartment of a
[transport](#transports) starts as the first one says, so its rows have no
inventory of their own. An operation over a transport is worked out from the
chain, and a release from the block it comes out of, and neither has any rows.

Above 240 combinations the grid would be unreadable, so the window instead
lists only what is set, and under that a row of its own for any one cell, picked
by its indices. The row stays at the cell you picked, so its inventory, its
tolerance and its floor are set one after the other.

In the project file, the same thing looks like this:

```json
{ "name": "Kd", "index_lists": ["Radionuclides"], "value": 0.01,
  "entries": [ { "index": { "Radionuclides": "I-129" }, "value": 0.001 } ] }
```

```json
{ "name": "Soil", "index_lists": ["Radionuclides"], "initial": "0",
  "entries": [ { "index": { "Radionuclides": "I-129" },
                 "initial": "1e12", "abstol": 1e-6, "non_negative": false } ] }
```

The block-level value is the default; entries override it, and the entry
naming the most index components wins — so an entry keyed by `Radionuclides` alone
covers that nuclide in every object, while one keyed by both wins over it. Referencing a block of *different*
dimension carries the shared components across and drops the rest; where that
is ambiguous you get an error naming the list, not a guess. `C[Cs-137]` pins
one dimension explicitly.

**The three built-in lists are `Contaminants`, `Radionuclides` and
`Elements`.** `Contaminants` is the catalogue — everything the model transports;
`Radionuclides` is a sub-set of it, and `Elements` a mapping onto it. *Contaminant*
is what a modeller expects the transported things to be called, and it is not
*Species*, which is no use in a biosphere model: real projects already have a
list called `Species` for biota. A model whose contaminants are not radioactive
— stable carbon, water, a Lotka-Volterra rabbit — works exactly the same; read
the list as "what is being transported".

An `.eco` import, whose catalogue is spelled `Materials`, is renamed as it is
read — the list, the lists defined from it, the
dimensions each block declares and the keys of the values they hold per index,
all together, so the file means exactly what it meant. A list of your own that
happens to be called `Nuclide` is left alone, and so is either of them in a
model that already has a list under the new name.

The older `nuclides: ["Cs-137", ...]` shorthand still works — it is sugar for a
`Radionuclides` list flagged `for_nuclides`, and the `Contaminants` catalogue it is
a sub-set of, which blocks pick up unless they set `"per_nuclide": false`. So do the per-nuclide value maps —
`"values_by_nuclide": { "I-129": 1e-5 }` on a parameter, an object `initial` on a
compartment — and `default` as an older name for a block's value.
`examples/biosphere.json` is written that way. All of them are folded into
`entries` when the file is opened, so the editor and the engine read one
representation; the saved file comes back in the current form.

## Importing Ecolego projects

**Open…** accepts four things, and so does **dropping a file anywhere on the
page**:

- `.json` — this tool's own format
- `.eco` — an Ecolego project archive (a ZIP of the project folder)
- `.eas` — an Ecolego **assessment**: the same archive with a run stored in it
- `.xml` — a bare `model.xml`, if you have unzipped the folder yourself

An assessment file reads exactly like a project, because it *is* one: the same
`model.xml`, `views.xml` and `simulation.xml`, plus a `simulation/` folder of
`.dta` result files and whatever raw data a lookup table was linked to. The
model comes across, and so does the run stored with it, as Ecolego's answer to
set beside this tool's — see [The run an assessment
carries](#the-run-an-assessment-carries).

Anything else is named rather than guessed at: reading an unknown file as JSON
gives a parse error that says nothing about what went wrong.

A file past 200 MB asks before it is read: the largest real project here is
11 MB, and one twenty times that will take a while and may run the tab out of
memory. The archive is read lazily — only the XML files the importer looks at
are decompressed, and a stored run's result file when that run is shown, so a
damaged result file in an assessment's `simulation/` folder costs that run and
not the model beside it — and the reader stops at 256 MB of decompressed
output for the whole archive, not per entry. A result file is the exception,
since a run of a large model saves far more numbers than any model holds: it
may expand to 64 times what it takes in the archive, up to 2 GB — numbers
compress a few times over, a file built to exhaust memory about a thousand —
and it is read as it is decompressed, the outputs of blocks this model has
decoded and the rest stepped over, so it is never held whole beside the series
it becomes.

A compartment's dy/dt column in Ecolego comes across as its `dydt` term, at
the block level and per index; see *An explicit dy/dt term*. An entry with no
term, or an empty one, arrives with none.

**An imported model arrives knowing what it is.** A safety assessment of fifteen
thousand blocks is not something anybody reconstructs by browsing it, so two
sorts of fact that would not survive the import otherwise go into the
description:

```
Imported from Vault_assessment.eas, written by Ecolego 6.5, by a.modeller, created Tue May 25 17:41:51 UTC 2021.
Holds 108 compartments, 103 expressions, 67 parameters, 19 lookup tables, 3 index operations and 565 transfers, in 81 sub-systems; 5724 states to integrate.
Indexed by Contaminants (53), Media (10), Species (35), SRFGroup (6), FlowPaths (353), Parts (91) and 12 more.
Runs 2000 to 102000 years with ndf.
```

The first line is the half that cannot be worked out again later — the file,
the Ecolego that wrote it, the author and the date, all read out of the
archive. The rest *is* derivable, which is exactly why it is worth writing
down: it is the reading somebody would otherwise do by hand before they could
say anything at all about the file. The counts are taken after the import has
finished renaming blocks and connecting interfaces, so they
describe the model rather than the file; the dimensions are the ones blocks
actually carry, most used first, because a real project declares one index list
per collection it has and naming all sixteen says less than naming six.

Ecolego writes `Created at <date>` into the comment field by default, so that
one is read as the date it is rather than repeated as a remark; a comment
somebody actually wrote leads the description instead. **The name comes from
the file**, because every project in the corpus calls itself `model` — that is
Ecolego's default, and a result file exported from it would call a whole
assessment `model`.

The description is plain text — the sidebar edits it in a textarea — and the
HDF5 export turns it into markup on the way out, where the result browser
renders it. See [Saving the results](#saving-the-results).

Names come out of the file tidied, and the import report says what changed. A
block or index list with no name is called by its id. A block named after a
function — `min`, `if` — is numbered `min_1`, since the model could not be
loaded with it. A name with an operator in it, `A-B`, is written `A_B` in every
equation and flagged separately, because the same characters spell `A - B` and
the rewrite is textual; a nuclide, material or index called `__proto__` is
refused outright, since those names cannot be tidied without changing what
they mean.

An imported model keeps its **scenarios**: the index list Ecolego marks as its
scenario dimension arrives as this model's, so one index of it is live at a
time and every block indexed by it is read at that one. Three ways a file says
which list that is — the marker in upper case, the marker in title case, and,
in the oldest files, nothing at all but the name `Scenarios` — and all three are
read. The same three settle the `Elements` dimension. A list this tool's own
export wrote as Ecolego's `Scenarios` (see *Exporting to Ecolego* below) arrives
under its own name again.

**Sub-system inputs and outputs are joined up rather than kept.** Ecolego
routes a value across a sub-system boundary through a *model output* block, a
*model input* block and a connector between them — a device for lifting a
ready-made sub-system out of a library and wiring it into a project. There is
no such library here, so the blocks are not kept; but what they *connected* is
carried across, because an unconnected input is a placeholder and every one in
the corpus reads `0.0`. So the block that was fed simply reads the block that
fed it, across the boundary, and several feeding one are added — or combined
with whatever operation the input named. Dropping that wiring would not break a
model; it would leave one that runs and reports zero, which is worse. An input
connected to nothing is left exactly as it is, which is what the file says.

**Block colours come across.** A block given a colour of its own in Ecolego
keeps it: it is filled with it on the diagram, and so is a compartment's tile
on the **Matrix** diagonal, while a transfer's line and its cell in the matrix
are drawn in it, so a model whose transfers are coloured by what carries them
reads the same way here. A block still in the colour Ecolego gives every block
of its type was never given one, and takes this tool's colour for its kind,
which follows the theme; so does a block whose colour is switched off in
Ecolego, and a transfer in the green that older versions gave a transfer
coefficient. A discrete transfer's colour goes onto the event it becomes. A
sub-system's comes across onto the sub-system, its node and its tile, unless it
is the grey Ecolego gives every sub-system (or the lighter grey of a group the
sub-system was made from), a transport's own or an external sub-system's own;
so does a group's, onto the group, unless it is the lighter grey Ecolego gives
every group or the plain grey of a sub-system it was made from. Sources and
sinks have nothing here to carry one. Once imported, a colour is the block's
own **Appearance** setting, or the sub-system's or the group's **Colour**, to
change or clear like any other.

An import always shows a report: what came across, what was renamed (Ecolego
names may contain spaces, which this tool's identifiers cannot), and above all
**what was skipped**. This tool has an equivalent for some twenty of Ecolego's
roughly thirty block types, so a real project can still lose blocks. The report
says which, because an import that quietly dropped them would look like a
working model that gives the wrong answer.

The importer has been run against every Ecolego file on this machine — 211 of
them, 162 `.eco` projects and 49 `.eas` assessments. **136 import**; the other
75 are in the older format of Ecolego 4 and 5, and are refused with an
explanation. Of the 136, **59 build and run** as they stand. See
[INTERNALS.md](INTERNALS.md) for the full breakdown of what stops the rest.

### The run an assessment carries

An `.eas` holds the run Ecolego made of its model, and that run comes in with
the model: Ecolego's answer, to set beside this tool's rather than in place of
it. Nothing in it is computed here, and it is not saved with the model.

**Before the model has run here, the Chart and the Table show the stored run
on its own.** The line above them names it and the file it came from. The
tree's boxes, **Find lines…** and the tree's **Show in chart** work on it as on
any run, so an assessment can be read before anything is integrated.

**Once the model has run, the two stand side by side.** Each selected series
that the stored run also has is drawn again in the same colour, dash-dotted,
and marked *(Ecolego)* in the legend; the Table puts Ecolego's column straight
after this tool's, headed *(Ecolego, unit)*. Series are matched block by block
and index by index, renamed blocks included. The model came with Ecolego's
output times, so the two runs usually report at the same times; where they do
not, Ecolego's values are read onto this run's times along a straight line
between its own points, and a time outside its span is a dash. Ecolego's lines
count towards the lines a panel holds, and the chart says how many did not fit.

An assessment's runs are listed under **Run beside** on the chart's
right-click menu, with any kept or opened there (see [Two runs side by
side](#two-runs-side-by-side)). One that keeps archived runs beside its current
one lists them all, by name, and by date where the file keeps one. The run
shown first is the current one, or else the newest, of those that saved
something this model has: an assessment can keep runs of another model too,
and a run with nothing here says so rather than being drawn empty. **None**
puts the comparison away. Any other assessment's stored runs can be set beside
the model on screen the same way, with **Open a run…**.

What comes across, and what does not:

- **A probabilistic run, as its median and its bands.** A probabilistic run
  keeps every realisation, and comes in as this tool draws a sample: on its
  own, its median through its percentile bands, at the percentiles **Analyse ▾
  → Bands…** sets; beside a run here, its median dash-dotted between the two
  thin lines of its outermost band, marked *(Ecolego, median)*, and its median
  in the Table. Where the chart's lines are means, it is its mean. A transfer
  saved as its flow is divided by its donor realisation by realisation before
  anything is summarised — the median of a quotient is not the quotient of the
  medians — and the parameters the run varied come in as their spread, flat
  across the times. It is drawn and tabulated, not analysed: the histograms,
  the categories and *What drove it* are for a sample run here. The menu marks
  it *probabilistic*, and where an assessment keeps a single run as well, the
  single run is shown first. Its mean is Ecolego's to the last digit; its
  percentiles are this tool's — the realisation at that rank, where Ecolego's
  own statistics average the two either side — so they can differ from
  Ecolego's by the gap between neighbouring realisations, which is less than a
  percentile of a thousand draws is known to.
- **What has something here to stand beside.** Ecolego saves what its output
  settings asked for, which can include blocks of a type this tool does not
  import and the totals of whole sub-systems. Those have no series here, and
  the import report counts them.
- **A transfer as its rate.** A transfer's series here is its rate. Ecolego 5
  saves the rate as well; Ecolego 6 saves the flow of a transfer that
  multiplies by the donor — the rate times what the compartment it leaves
  holds — so the flow is divided by that amount, which the assessment saves
  beside it. Where the compartment holds next to nothing — less than the run's
  absolute tolerance, or a trillionth of its own peak — the quotient is noise,
  and the point is left out: a gap in the line, a dash in the Table. A transfer
  whose donor was not saved cannot be divided, and is counted with what was
  left out. Its unit is written as this tool writes it — `1/year` where
  Ecolego writes `year^-1` — so the two lines are one quantity on one axis.
- **One time unit.** The stored run is shown, on its own or beside this
  tool's, only while the model runs in the time unit the run was made in. A
  model switched to another is shown without it, and the Chart and the Table
  say why.
- **A damaged result file** costs that run, and says so when it is shown; the
  model imports as it would without it.

Where the two runs disagree, look at the size of the amounts before anything
else. A solver controls its error only above its absolute tolerance, so a
compartment holding less than that can differ between the two runs by orders
of magnitude without either being wrong.

### Ecolego's names and defaults, and what differs here

The rest of this Guide is written in this tool's own terms. Where an Ecolego
file says the same thing under another name, or means something slightly
different by it, it is said here.

**Cannot go negative enabled** is Ecolego's *Enable saturation*. Ecolego
defaults it *off* and this tool *on*, because in Ecolego it also gates an upper
and a lower saturation band that this tool does not carry, and here the floor
is all there is. An imported model arrives with whatever it was saved with,
and is told so when that turns the floor off: of the twelve real assessments
tested against, eleven have it on and one has it off. See
[Keeping a compartment non-negative](#keeping-a-compartment-non-negative).

**A compartment's saturation band** — Ecolego's lower and upper saturation
— is mapped where it can be. A floor of zero with no
ceiling says exactly what **cannot go negative** says, so it crosses silently;
a negative floor is the file saying that compartment may go below zero, and
crosses just as cleanly the other way. A real band — a positive floor, or a
finite ceiling — has no equivalent here, so it is dropped and the import
report says so, naming the block: an import that quietly relaxed a cap would
give you a model that runs and is not the one in the file. Ecolego's own
models express a cap as a rate term, a transfer whose rate falls to zero as the
compartment fills, which is what this tool asks for too.

**Enabled** is Ecolego's own switch: a block switched off there arrives as
`"enabled": false`, in the model and out of the run. A sub-system
switched off in the file arrives switched off as a whole, in
`disabled_systems`, rather than as its blocks switched off one by one. See
[Disabling a block](#disabling-a-block).

**When results are saved.** Ecolego's three output modes are three of the
choices under *Time spacing*:

- *Produce specified output only* is **Several series…**, Ecolego's list of time series
- *Produce no additional output*, Ecolego's default, is **The solver's own points**
- *Produce additional output* is **Series and the solver's points**

A logarithmic series from a start of zero begins at 1 in Ecolego, and here at
a millionth of the end time. See [When results are saved](#when-results-are-saved).

**The solver.** Four of Ecolego's solvers arrive as themselves: NDF as ndf,
BDF as ndf with **BDF formulas** on, Rosenbrock as ros23 and DOPRI45 as dp45.
The rest arrive as the nearest solver here — RADAU5 as ndf, TR-BDF2 and
Trapezoidal as ros23, the explicit ones (BOSH23, Adams and the fixed-step rk1
to rk5) as dp45 — and the import report says so. See [Solvers](#solvers).

**Half-lives.** A nuclide's half-life is in seconds in the file, and Ecolego's
year is 365.2425 days where this tool's is the Julian year of 365.25. Ecolego
turns the seconds into the run's own unit with its own year, so a model run in
years reads its half-lives in Ecolego's years: Cs-137's 948,917,546.6 s is the
30.07 years its nuclide database says, where it would be 30.0694 of this
tool's. A model run in days or anything shorter reads them in this tool's
years, since in those units the two agree. Either way the decay constant is
the one Ecolego runs with. Read in Julian years, each would be two parts in a
hundred thousand too large.

**Multiply with donor.** Ecolego keeps it on each row of a transfer's table;
here it is one setting of the whole transfer, since it makes the rate a
coefficient or a flux and so decides its unit. A transfer whose rows disagree
arrives as two between the same ends — the second named after the first,
`Out_absolute` or `Out_by_donor`, holding the rows that say otherwise — each
with a zero rate where the other applies, so that together they move what the
file's one moves; a block that reads the first reads zero at those rows, and
the import report says all of this. None of the project files tested against
does it: they set it once, or leave it to the kind of transfer. A model here
cannot: set per index, a run refuses it.

**Endpoints.** A project file carries the list of blocks whose results are
kept. Ecolego's run writes a series for those and for nothing else, which is why an
Ecolego result file of a three-thousand-block model holds two groups: somebody
decided what was worth keeping. The list arrives as `simulation.endpoints`,
which is what the endpoint trees open on, and decides nothing about the run
here, where every series is kept. A parameter named in it is skipped — a
parameter is not an endpoint — and an Ecolego list often names dozens. A list
that names every block a run has a result for arrives as no list, which is what
keeping everything means here, where a block added later is kept too; it is
also what this tool's own export writes for a model with none. See
[Choosing endpoints](#choosing-endpoints).

**Result files.** The HDF5 export is laid out as Ecolego lays out its own —
a block indexed by two lists nests, with the nuclide as the leaf, as a dose in
one of Ecolego's files sits at `/biosphere/1BLA/drained_mire/total/Cs-137` —
and the realisation file from **Save → Realisations** has the shape Ecolego
writes, one row per output time and one column per realisation. That is why
the result browser at kvotab.se reads both.

**`min` and `max` of a value that is not a number.** Ecolego passes over an
argument of `min` or `max` that is not a number unless it is the last one, so
`min(0/0, limit)` is `limit` there, while `max(1, 0/0)` is not a number. Here
both are not a number, as any arithmetic on one is: a value that is not a
number is a fault in the model, and a function that hides it gives a result
that only looks right. A model that leans on Ecolego passing over one stops
here at its first step, and the warnings at the start of a run say which
equation and why. Guard what divides by zero instead, as in
`if(N > 0, min(x/N, limit), 0)`.

**Blocks and dimensions.**

- A *group* in Ecolego sorts the blocks of a sub-system without scoping their
  names, which is what a [group](#groups) is here, so it comes across as one,
  nested as it was: its blocks keep the ids the file gives them, and a
  sub-system Ecolego keeps in a group is in that group. A group's name is
  tidied into an identifier as a block's is, and a second group of the same
  name in one sub-system is numbered. The rest of the hierarchy comes across as
  it is: 66 of the 71 real models tested use sub-systems, up to five deep.
- A *general variable* stands in for one of a list of blocks: the modeller
  chooses which, per index if need be, and Ecolego works it out as an
  expression that reads the block chosen. That is what it arrives as — an
  expression whose equation is that block's name, in that block's unit. The
  list is a choice this tool does not keep: the import report names the blocks
  each general variable was chosen over, they stay in the model as they were,
  and choosing another is writing its name into the equation. A general
  variable with nothing chosen, which Ecolego will not run, reads 0 and is
  named in the report.
- A transfer with an **event** — a *discrete transfer* — moves nothing
  between events: each time the discrete event it names fires, it moves its
  equation's share of the donor all at once (`1.0` empties it), worked out
  from the state at that instant. Here that is an [event](#events) *set off by
  a trigger*: it arrives under the transfer's name, happening when that trigger
  fires and moving that share of the one compartment to the other, so a run
  stops at the same crossing and makes the same jump. One an event cannot say
  is left out and named in the import report: a discrete transfer that moves an
  amount rather than a share of its donor, one whose share or event is not the
  same at every index, one whose event is indexed — Ecolego fires those index
  by index — and one whose ends are not indexed as it is. Several set off by
  one event act in turn here, each on what the one before left, where Ecolego
  takes every share from what was there before any of them moved: the same,
  unless one takes its share from where another has just moved, and the
  import report says when it does.
- Ecolego too keeps every transfer's dimension in step with both ends and
  offers no picker for it. A narrower flux — the same dimensions with one taken
  to a sub-set — is something Ecolego cannot express, and two ends that do not
  correspond, `[Radionuclides, Object]` into `[Radionuclides]`, it refuses
  outright: the connection cannot be drawn. Here that is *sum extra indices*.
  See [A transfer does not choose its dimensions](#a-transfer-does-not-choose-its-dimensions).
- The **Compartments** and **Transfers** index lists are this tool's own.
  Ecolego has no such dimension, so a model that uses one is a model this tool
  can run and Ecolego cannot read back.
- A lookup table's `linear` interpolation is Ecolego's *Interpolation-Use End
  Values*.
- An `.eco` file carries the **inventory unit** as a unit on every nuclide
  rather than one on the model. `Bq` when it does not say is Ecolego's default,
  and what every nuclide in the corpus is in; the numbers are read in whichever
  unit is chosen, without conversion, as Ecolego reads them.
- Ecolego keeps a **distribution** per entry too — a sorption coefficient has
  one per nuclide per material — and an imported model arrives with them, in
  the Distribution column of *Values per index*: model B carries 644. A
  log-normal through two percentiles has them in percent in the file,
  `logn(p1=5,…,p2=95,…)`, and as 0.05 and 0.95 here. A truncation whose ends are
  the wrong way round is the range between them, as it is to Ecolego.
- Ecolego's probabilistic settings — the number of simulations, the sampling
  and the seed — arrive with the model — 1,000 realisations, Latin hypercube and a seed, in
  every assessment model tested against. Reading them does not make **Run**
  probabilistic.

### Exporting to Ecolego

**Save… → Model → Ecolego project (.eco)** writes the model as an Ecolego 6
project: a ZIP holding `model.xml`, an empty `views.xml` and a `.version`
saying which format it is, laid out the way the importer above reads a project
— the same element names, the same block types, the same spelling of every
setting. It is meant to be opened in Ecolego; read back here, it is the model
that went out, apart from what its report lists. An export is not a save: the
model stays in its own file, and **Save** goes on writing there.

**Before anything is written**, choosing the format shows under it what the
project would hold: how many of each kind of block, **what would be left out
and why**, what would be written in an equivalent form, and anything else
worth knowing. That is the moment it is worth reading — the model can still be
changed to fit, and each block's name in the list is a link that closes the
dialog and takes you to it. Nothing is written until **Export…**; come back
and the list is worked out again. Once the file is written, the same report
appears where an import's does, as the record of what went out. The same model always
gives the same bytes — the archive's entries are stored rather than
compressed, so that the file does not depend on the browser that wrote it —
and the Python package's `Model.save('model.eco')` writes exactly the same
file.

**What goes across as it is.**

- Every block this tool shares with Ecolego becomes that Ecolego block:
  compartments, transfers, parameters, expressions, lookup tables, index
  operations, aggregates, min/max blocks, running means, snapshots, delays and
  triggers (Ecolego's discrete events). A function becomes an expression with
  arguments, which is how Ecolego writes one, and a transport's begin, end,
  number, counter and operations become Ecolego's transport blocks.
- Index lists, with their sub-sets and mappings. The catalogue of materials is
  written under Ecolego's name for it, `Materials`, and it, the radionuclides
  and the elements carry the markers Ecolego puts on its own lists. Each
  material's unit and each nuclide's half-life go with them — the half-life in
  seconds of the year Ecolego will read it in (see *Half-lives* above) — and
  the decay chain is written out pair by pair — the model's own pairs, or the
  ones the database gives it.
- Values per index. Ecolego keeps one row per index combination with every
  column filled in, so a value set for `Cs-137` on a block indexed by nuclide
  and object becomes one row per object, each holding every value that index
  actually has.
- Distributions, in Ecolego's spelling — `logt(min=…,max=…,mode=…)`, with the
  kind named beside it, and the two percentiles of a log-normal in percent —
  sub-systems with their nesting and their switches, switched
  off blocks, units, comments, the run's span, time unit, tolerances and
  endpoints, the probabilistic settings, and the **Cannot go negative** switch.

**What is written in another form**, because Ecolego says the same thing its
own way:

- A compartment whose unit is **empty** — a population, a test problem's
  state, any plain number — is written with an empty unit, and reads back with
  none. A compartment with no unit at all, which is how Ecolego writes an
  inventory in its materials' unit, is read as Bq.
- An **inflow** is a transfer from a *source*, and an open end of a transfer
  runs into a *sink*: those are Ecolego's model boundary. Read back here, an
  inflow comes back as a transfer from outside.
- A transfer **narrowed** onto a sub-set is written over what its two ends
  share, with a zero rate outside the sub-set: Ecolego keeps every transfer's
  dimensions in step with its ends.
- An **event a trigger sets off** that moves shares of compartments is
  Ecolego's *discrete transfer*: a transfer with an event, which moves its
  share of the donor at once each time the event fires. It goes out as one per
  share it moves — under the event's own name when it moves one, `Name_1`,
  `Name_2` … when it moves several — with the trigger as its event, and a sink
  for a share moved out of the model; read back, it is the event again, an
  event per share where it moved several. Its count of occurrences, which no
  equation reads, is not written. An event whose shares Ecolego would take
  differently is not written either. Here an event's actions, and the events
  one trigger sets off, act in turn, each on what the one before left, where
  Ecolego's discrete transfers move every share from what was there before any
  of them moved — the same, unless one takes its share from where another has
  just moved. Nor is one set off by a trigger with an index list named whole,
  which any of its indices sets off: Ecolego sets a transfer off index by
  index.
- A transfer's **availability** — a solubility limit or Langmuir sorption — is
  folded into its rate, `(rate) * if(Donor > 0, min((limit) / Donor, 1), 1)`,
  which moves the same flux.
- A **truncation at percentiles** of a distribution becomes the values those
  percentiles fall at, which cut the curve in the same place.
- A **far-field pathway** is written as what it is on the grid: a sub-system,
  *Rock_cells* for a path called *Rock*, holding a compartment for every cell —
  `F1` … `F20` along the fracture, and `M3_1` … `M3_20` for the matrix layers
  behind the third — and a transfer for every rate between two of them, so
  that the file's transport matrix is the path's own, entry for entry. The
  path's settings (`TW`, `F`, `Kd_m`, `De_m`, …) are expressions there, spelled
  as the path wrote them, and the rates are expressions of those — `adv`,
  `disp`, `k_fm`, `k_1_2`, … — so Ecolego works them out as a run goes and a
  sampled `Kd` or `De` moves them as it does here. The layers' thicknesses are
  the one thing no Ecolego expression can work out — they come out of a
  root-find — so they are parameters `d_1` … `d_20` (and the node spacings
  `h_1` … `h_20` of matched layers), holding the numbers a run here lays out at
  its start; Ecolego keeps those whatever the settings do during a run or from
  one realisation to the next. Everything that read the path reads it still:
  its release is an expression under the path's own name, `Rock`, and what it
  holds is the aggregate `Rock_cells.held`. A transfer into the path arrives in
  `F1`; the transfer that carried its release comes in from a *source* at the
  same rate, since a release takes nothing from the path, and what leaves the
  far end of the cells goes to the sink `Rock_cells.Outflow`. With the rock going
  on past the release point, the cells past it stand for the rock downstream:
  what they hold has been released already, so a total over the whole
  sub-system counts it twice. A path worked out **semi-analytically** has no
  cells; it is written as the same path on cells, with the rock going on past
  the release point, and the report says that it agrees with the exact path
  only as closely as those cells do. A path that is switched off, or cannot be
  laid out, is left out.
- A **logarithmic output grid** is written as the list of its times, since an
  Ecolego geometric series from a start of zero begins at 1 and this grid
  begins far below it. An even grid is Ecolego's linear series, and a list of
  series goes as it is.
- **The solver**: ndf, ros23 and dp45 go out as Ecolego's NDF, Rosenbrock and
  DOPRI45 and come back as themselves, and so does ndf with **BDF formulas**
  on, as Ecolego's BDF. The rest go out as the nearest Ecolego has —
  radau5 as RADAU5, trbdf2 as TR-BDF2 — and the report says which; read back
  here, those arrive as ndf or ros23.
- **Equations** are written in Ecolego's spelling wherever this tool's
  differs, and the report names every block whose equations were written
  again, and what that took. A unit written against a number, `0.01[m]`, goes
  without it: Ecolego reads such an equation as empty. A test standing for a
  number, `(time > 5) * 2`, becomes `if(time > 5, 1, 0) * 2`; a `?:` becomes an
  `if()`, `!=` Ecolego's `~=`, and a sign straight after an operator goes in
  brackets, `2^(-k)`. `ln`, `pow`, `sgn`, `fabs` and `product` are spelled
  `log`, `power`, `sign`, `abs` and `prod`, and `min`, `max`, `sum`, `prod` or
  `mean` of one value is that value. The functions Ecolego has no counterpart
  for — `mole2bq`, `bq2mole`, `ulp`, the ramps and smooth steps, `nand`, `nor`
  and `xor` — are written out as the arithmetic they stand for, which gives the
  same number to the last bit; Ecolego's unit check may then warn that such an
  equation's unit is not its block's, since the constants written out carry
  none. `asinh`, `acosh` and `atanh`, which Ecolego lists and cannot run, are
  written as the logarithms they are, and agree to about twelve figures.
  `mod` and `rem` Ecolego has, and works out as the exact remainder, which is
  not always the number this tool works out — `mod(1, 0.1)` is 0 here and
  0.0999… there — so they are written out too, `a - b * floor(a / b)` and the
  same with `fix`; and since `mod(a, 0)` is `a` here and not a number in
  Ecolego, a `mod` whose divisor may be zero is guarded.
- **Initial values.** Ecolego works a compartment's initial value out before
  the run, from what it has then: parameters, tables read at a value, and
  expressions *set* to be evaluated before the run — its default, which leaves
  the choice to Ecolego, does not count. Here an initial value is worked out at
  the start of the run, from anything. So every expression and function an
  initial value reads, and every one those read, goes out set to be evaluated
  before the run. An initial value that reads the time, another compartment, a
  transfer, a table of the time or a block that records the run cannot be
  worked out then, and the report names the compartment: Ecolego opens such a
  model and will not run it until that value is one it can work out, such as a
  parameter.
- **The scenario list** is written as Ecolego's own list of scenarios,
  `Scenarios`, with a scenario for each of its indices, and the project is set
  to run them: an Ecolego run is then one simulation per scenario switched on,
  each reading its scenario wherever a block is indexed by the list, which is
  what a run of each scenario is here. Read back here, the list has its own
  name again. Ecolego finds that list by its name alone, so where another list
  is already called `Scenarios` the scenario list keeps its own name, and the
  report says the scenarios will not run as scenarios until one of the two is
  renamed.
- **Endpoints.** A model with no list of endpoints keeps every block's
  results, and an Ecolego project saves only the blocks its list of outputs
  names — a run of one with no list saves nothing at all. So a model with none
  goes out with every block a run has results for on the list, which is what
  Ecolego's own projects mostly carry, and read back here that is no list
  again.
- A **lookup table read at a value that repeats over its range**: Ecolego
  repeats a cyclic table over the time, whatever it is read at, so the table
  goes out unrepeated and every call to it puts its value on the range first,
  the way a run here repeats it.
- A transfer's **multiply by the donor** goes out on every row, since
  Ecolego keeps it row by row (see *Multiply with donor* above). A model whose
  entries disagree with the transfer about it is written as it says, row by
  row, and the report says so: a run here refuses such a model, and reading
  the file back makes it two transfers.

**What is left out, and named in the report.** Each has no Ecolego
equivalent, and none is written in a form Ecolego would read as something
else:

- waste packages, every event but one a trigger sets off that moves shares
  (see above), and a far-field pathway that is switched off or whose layers
  cannot be laid out;
- a transfer that adds its flux up over *sum extra indices*, or whose
  availability is shared over a group;
- a block indexed by the `Compartments` or `Transfers` list, and an equation
  that reads `_source_` or `_target_`;
- a function with no parameters, which Ecolego would take for an expression;
- a block whose equation calls `percentile()` or one of the transport
  functions (`transport_point`, `transport_sum`, `transport_mean`), which
  Ecolego has no function for, and a table read at a value that repeats over a
  range that is not the same at every index;
- the two double-triangular distributions, correlation groups, correlations,
  and a distribution on one point of a lookup table (the point keeps its
  value);
- numbers read off finished curves, limits and measured data, and the solver and
  analysis settings an Ecolego project has no field for.

The diagram's layout and the shapes drawn on it are not written either: they
are this tool's own, and Ecolego lays a model out itself. The report says so in
a line rather than counting it as a loss. **Groups are written**, as Ecolego's
groups, with what each holds in it, nested as they are (see
[Groups](#groups)). A group named like a block or a sub-system beside it goes
out under a name of its own, `Lake_group` for `Lake`: in Ecolego a group has an
id as a block has, and one id cannot name two things. The report lists it
among the renamed. Ecolego keeps a transfer beside the block it leaves, in that
block's group, so that is where it is written, and the report says so for one
filed in another group; a transfer from outside the model goes out in its own
group, with the source Ecolego feeds it from. **Block colours are written**, as
Ecolego keeps a colour, so Ecolego draws each block in it and an import brings
it back: a node's on the block, a transfer's and an inflow's on the connection,
an event's on each discrete transfer it becomes, a far-field pathway's on the
expression that carries its name, a sub-system's on the sub-system and a
group's on the group. A colour is written when it is given as
`#rrggbb` or `#rgb`, which is how the colour picker gives one; one given any
other way (a colour name, say) is left out and counted in the same line. So is an app laid out on the model (see
[Apps on a model](#apps-on-a-model)): an Ecolego project has nothing to hold
it, and the report says how many parts were left out.

A block that reads something left out goes with it, and the report says what
it read, so the file never names a block it does not hold. Two settings are
kept per index in the file and read back here per block: a trigger's
direction, and **Cannot go negative** — the report says when a model sets
either differently at different indices.

**What has been checked.** Every bundled example and a set of made-up models
covering every block kind are exported, imported again and run, and give the
same numbers as the model they came from — a far-field pathway's cells to
within the tolerance it was solved to, since the solver steps through the same
equations assembled another way. The same files have been opened and run in
Ecolego 6.5 itself, by its own reader, validator and simulator: each opens
without an error and gives the numbers a run here gives, to the tolerance the
two were solved to — solved tighter, they agree more closely — except where
the next paragraph says otherwise. Real assessment
models of several hundred compartments open there without an error, ready to
run. The rules under *Equations*, *Initial values*, *The scenario list* and
*Endpoints* above were each found that way, from a file the importer here read
back perfectly and Ecolego refused, or ran to a different answer. The author
goes out as the project's author and comes back as the model's.

**Where the two differ.** Three things found by running the ODE test problems
there:

- **Snapshots that read one another.** When a trigger fires, every snapshot it
  drives is taken here from the state just before it, all together; Ecolego
  takes them one after another, each seeing the ones already taken. A snapshot
  whose target reads another snapshot of the same trigger is therefore given a
  different value there. `examples/bouncing-ball.json`, whose rebound speed
  reads the time of the last bounce, bounces once in Ecolego and then falls
  through the floor.
- **States that go negative.** **Cannot go negative** goes out as Ecolego's
  saturation, and a compartment that may go negative as one with no lower
  limit. With the switch on, Ecolego's solvers stalled on van der Pol's
  oscillator although no compartment is held at zero; with it off they run it
  and agree. It is off in the examples whose states go negative.
- **Chaos.** `examples/lorenz.json` agrees until the two runs part, as runs
  here with two different solvers do.

## Copying blocks between two windows

Copy in one tab, paste in another. The two can have different models open, and
neither has to know about the other: a copy is shared with every tab of this
site, and the tab you paste into says where it came from — *Paste Geosphere ·
Into the top level, from Repository to well, copied in another tab*. An open tab
is told the moment a copy is taken somewhere else, so a Paste that has just
become possible does not have to be guessed at.

**The last thing copied anywhere is the thing that pastes**, which is what a
clipboard means. Copy in the left window, then in the right, and the right
window's copy is what both of them paste.

Everything about it is the ordinary paste: a name already in use gets a number,
the connections between copied blocks come along, an index list the receiving
model has never heard of is dropped with the values under it, and the whole
thing is one undo. Bringing *most* of another model across is
[Import…](#importing-blocks-from-another-model) instead, which asks about the
dimensions rather than dropping them.

**The names in a copy go on meaning what they meant where it was taken.** A block
copied with the others is read among the copies, and one left behind is read where it
is, written so that it is found from where the copy lands. In another model a name
means the block that is called so there, and one that model has no block for is said by
its problem strip. Where a name cannot be written so that it keeps its meaning, since a
nearer block is called the same, the message after the paste names the block and the
reference.

Two limits worth knowing. It is the same browser and the same site — two tabs,
not two machines, and not a different browser. And a very large copy (a
sub-system of a landscape model, say) is kept in the tab that took it but not
shared, because the space the tabs of a site share is a few megabytes; the
message after the copy says so when it happens.

## Importing blocks from another model

**Open…** replaces the model. **Import…** — beside it, and on the diagram's
right-click menu next to **Paste** — brings blocks *out of* another file *into*
the one that is open, which stays open. It accepts the same four kinds of file,
so the thing you are taking a near-field from can be an `.eco` archive.

The dialog is two panes. On the left, the file: its sub-systems as a tree, a
search box, a chip per kind of block, and a checkbox on every row. On the right,
**what taking it would mean**, which is the half that matters and the reason
this is a dialog rather than a file picker. Ticking a block in a 3,000-block
model is easy; knowing what it drags with it is not.

**Taking a hundred of them is four clicks, not a hundred.** Anywhere on a row
is its checkbox, and:

- **Shift-click** takes everything between the last row you clicked and this
  one — the run you can see on the screen, in the order it is drawn, either way
  round. Shift-click while *un*ticking and the run goes back the same way.
- **A kind chip, or the search box, narrows the tree — and then `All` means
  those.** Click `parameter 64` and the button reads **All 64**; one click takes
  every parameter in the file and nothing else. `None` follows the same rule.
- **A sub-system's own tick** takes it whole — it arrives as a sub-system, with
  everything in it at every depth. While the tree is filtered it cannot honestly
  mean that, so it takes the blocks the filter leaves in it instead, folded away
  or not, and the count beside it changes to match.
- A block that is already coming inside a sub-system you took whole is shown
  ticked and inert: nothing can take it back out from under the sub-system
  carrying it.

While the search or a chip narrows the tree, every sub-system holding a match is
open, and its arrow folds it out of the way, as in the left panel: it stays
folded while the search is narrowed, and opens again once the search finds
something in it that was not there when it was folded. Clearing the search
brings the tree back folded as it was.

**What comes along without being asked for.** Two things, marked in the tree as
they become relevant so you can see them arrive:

- **what the chosen blocks read** — an expression is half a block without the
  parameter its equation names, and that parameter may name another. The whole
  chain is followed, through every equation a block holds: a compartment whose
  initial inventory is `Conc * Volume` brings both, and one that calls a
  function brings the function and whatever its body reads. (`Bring what they
  need`, on by default; turn it off and the equations arrive reading names this
  model may not have.)
- **the connections between them** — a connection is the arrow between two
  blocks (compartments, far-field paths, waste packages), so it comes when both of them do, and stays behind when only
  one does. One that has to stay behind is said so, by name. An arrow that is
  ticked, by itself or beside other blocks, brings the two blocks it joins.

**And what has to be decided: the dimensions.** This is where a clipboard
cannot help you. A copy carries no index lists of its own, so pasting a
per-nuclide block into a model with no nuclide list drops the dimension and
every value under it. Here each index list the incoming blocks are written in
terms of gets a row — a list is one when an equation names an index of it in
brackets, `Kd[I-129]`, as well as when a block is indexed by it — and the row is a
choice:

| the list | what you are offered |
|---|---|
| **not in this model** | **Add it** (the default — with its indices, and the list it is a sub-set of, and the list that one is a sub-set of) · Use one of this model's instead · Drop the dimension |
| **here already** | **Use it** (the default) · Use a different one · Drop the dimension |
| **here but narrower** | the same, plus **Add the 3 indices to Radionuclides** — off by default, and on where no block of this model is indexed by the list yet, as in a new model |
| **worked out from the model** (`Compartments`, `Transfers`, `Elements`) | nothing to decide: the blocks will be indexed by this model's own |

Two defaults, and both are conservative about the model you are importing
*into*. A dimension it does not have is **added**, because dropping one
collapses the block's whole grid onto a single value. A dimension it does have
is **used as it stands**, because widening one is not a change to the blocks
arriving — it is a change to every block already indexed by it, and to the size
of the state vector. The row says exactly what that costs (*Ra-226 — not in
Radionuclides, so 11 values will be dropped*) and the tick beside it is how you buy
them back. Nothing is guessed at silently in either direction.

**A sub-set comes with the indices its list has here.** `Actinides`, a sub-set of the
file's radionuclides, can hold no nuclide that this model's radionuclides do not. Those
that are missing are left out of it, its row says which and how many values go with
them, and the tick on the row of the whole list brings them all.

**Scenarios stay scenarios.** A model has one list of them. Where this one has none the
file's becomes it, with the scenario that is chosen in the file; where it has one, the
row offers it in the place of the file's.

The same select handles the case that has no other answer: **the same dimension
under a different name**. Point a file's `Nuclide` at this model's `Radionuclides` and
every incoming block, every per-index value and every list defined from it
follows.

The lines under a list say what the choice does: the indices this model is given (what a
sub-set is given, the list it is a sub-set of is given as well), those that are switched off
here and that an incoming equation names, and those that an equation picks in brackets from
one list of a block in the file and picks from two of them here. A grouping comes with the
groups that have something in them here. **An import is made whole or not at all**: where
something in it is refused, the model stays as it is. Whether the result builds is asked at
every choice, and by *Check now* where that takes more than a second.

The rest of the right-hand pane is what you would otherwise find out afterwards:
the names that are already taken and what they will become (`Water` → `Water1`,
the same numbering a paste uses), the radionuclides being added and any whose
half-life the two models disagree about, and — when this model writes its own
decay chains — that a nuclide arriving has no ingrowth until you say what it
decays into. **Units** is there when the file counts time in days and this model in
years, or measures its radionuclides in mol and not in Bq: the numbers arrive as they
are written, and a rate per day is another rate here.

**And, last, whether it would build.** Everything above is a reason the answer
might be no, so the answer itself is worth having before you commit: once the
clicking stops, the import is carried out on a *copy* and that copy is built.
*The model still builds*, or the builder's own complaint about it —
`PartsVolume is indexed by Parts, which does not cover every index of
Compartments`. It is asked by doing it rather than by a rule written to predict
it, because a rule would be a second implementation of the builder's dimension
algebra and it would be the wrong one. On the models this is for it costs about
85 ms; on one where it costs more than a second it stops asking and says so.

That check is what makes the hard case honest. A model like one small vault model
holds index lists made of its *own blocks* — `AdvectiveTransfers` is a sub-set
of the transfer dimension, `Parts` is a mapping onto the compartment one — and
those cannot mean the same thing in a model with different blocks. What can be
done automatically is done: such a list arrives holding only the blocks that
arrived with it, under the names they arrived under, and one left holding
nothing is not added at all. What cannot is *said*: *Parts names blocks rather
than indices, and will not name the 4 already in this model*. Which of your
compartments belong in `Parts` is a modelling decision, so it is left to you —
on the Index lists tab, or by dropping that dimension in the same row.

**Into** chooses where they land: wherever they were (their own sub-systems,
made here if this model has none of that name), the top level, or any
sub-system. They always land on a clear part of the canvas.

Nothing is written until **Import**, and then all of it is written at once — so
the whole import, blocks and index lists and nuclides together, is a single
**Cmd+Z**. Afterwards the strip under the tabs says what was actually done,
including anything that could not be kept. A block that was approved in the file is
approved here, and locked if it was locked there.

## Sub-systems

A real model is not a flat list of two hundred boxes. It is organised into
**sub-systems**, which nest, and which scope the names inside them: two
compartments called `Water` in different sub-systems are different
compartments, and an equation inside one of them that says `Water` means its
own.

```json
{
  "systems": ["NearField", "NearField.Bentonite"],
  "compartments": [
    { "name": "Waste", "system": "NearField", "initial": "1e6" },
    { "name": "Pore",  "system": "NearField.Bentonite", "initial": "0" }
  ],
  "transfers": [
    { "name": "Leach", "system": "NearField",
      "from": "NearField.Waste", "to": "NearField.Bentonite.Pore", "rate": "k" }
  ]
}
```

A block keeps its own `name` and gains a `system` — the dotted path of the
sub-system holding it. Its **qualified name**, `NearField.Bentonite.Pore`, is
what everything else addresses it by. A block with no `system` is at the top.

**How a name is read.** A bare name is looked for in the block's own
sub-system, and failing that at the top level. A name with a dot in it is a
full path from the top. There is nothing in between: to reach a block in a
*neighbouring* sub-system, write the whole path. That is not a simplification
— it is the rule an imported file's own references are written by, so a model
round-trips unchanged. Names have to be unique only within a sub-system.

**One namespace for blocks and sub-systems.** A sub-system and a block in the
same place cannot share a name: `Geo` the sub-system and `Geo` the parameter
would both be written `Geo`, and the tree, the diagram and the Delete command
would have to guess which was meant, and deleting the block might empty the
sub-system instead. The editor refuses it in either direction; the one
exception is naming a new sub-system after the block that is about to move into
it, which is how *Move into ▸ a new sub-system…* names it. A file that carries the
clash is refused when it is opened, and the message names it.

**A rename or a move that cannot be spelled is refused.** From inside `A`, a
block at the top level called `Lake` is out of reach while `A` has a `Lake` of
its own: the bare name means the nearer one, and there is no longer form to
fall back on. So renaming the top-level `Water` to `Lake` while something in
`A` reads it, or moving a block in beside a same-named one it reads, would
rewrite the reference to a name that quietly means a different block, and the
model would run on with a different number in it. The edit stops before anything
has changed and says which block, which reference, and what to rename first.

**So is a new name that would be read in place of another block.** While something in
`A` reads the top level's `Kd`, no block in `A` can be called `Kd`: from then on it
would be the one that is read. The message says which block reads it. A name the tool
gives of itself, to a new block or a copy, has a number instead.

**A rename reaches everything that names the block**, not only the equations:
the switch times, the inputs a sample varies and the ones it draws together,
the endpoints, the series that realisations are sorted by, the peaks and totals
read off a curve, limits and measured data, the saved views of the chart, the
parts of an app and the shapes of a scene. So does a move to another sub-system,
the renaming of a sub-system, and an index or an index list renamed, wherever a
series or a sampled input is named with its index, as in `Dose [I-129]`. A peak
or a limit that nobody has given a name is called after its block, and is called
after the new one from then on. The lines on the chart stay on it: after the next
run they are there under their new names.

**Where a connection lives.** With its donor. `Sub.C1 → C2` is a transfer
*out of* `Sub`, so it belongs to `Sub` and its rate is read from inside `Sub` —
which is the rule every real model here keeps, in all 4,648 of their transfers.
It is an invariant rather than a default: a compartment, a far-field path or a
set of waste packages that moves takes its outgoing transfers and its source terms with it (the status line says how many
went along), and re-attaching a transfer's donor end moves the transfer to
where it now starts. A connection's settings say its sub-system but do not
offer to change it — that choice belongs to the compartment it flows out of.

**Selecting brings the diagram with it.** Picking a block anywhere else — a row
in the tree, a search result, a reference followed in the Information view, a
cell in the Matrix — shows that block's sub-system on the canvas. Otherwise the
selection is real and invisible: the Information view fills in while the canvas goes
on showing somewhere the block is not. Only selections made *elsewhere* do
this; a click on the canvas, or the refresh after an edit, leaves the view
exactly where it was, so dragging a block into a sub-system does not dive into
that sub-system after it. If the block is of a kind the diagram is not drawing
— parameters are hidden unless asked for — it says so and where the switch is,
rather than highlighting nothing.

Double-clicking a block in the tree opens its full settings, as
double-clicking it on the diagram does; double-clicking a sub-system there
opens and closes it.

**Getting around.** The diagram shows one sub-system at a time. A sub-system
inside it is drawn as a container with the number of blocks it holds;
double-click to go in, and the breadcrumb above the canvas leads back out. A
connection whose far end is elsewhere in the model is still drawn, running to
the edge of the view. Right-click the canvas for **Sub-system** or
**Go to**, a block for **Move into**, and a sub-system for **Open**,
**Rename**, **Disable**, **Dissolve** or **Delete, and everything in it** —
the last two being the pair: dissolving moves its blocks out into the
sub-system around it, deleting takes them with it. A transport has no
Dissolve, since its parts are not blocks on their own; it is deleted whole. A block can also be **dragged onto a sub-system**: hold it over the container
and it lights up with *Release to move Kd into NearField* at the pointer, and
letting go puts it inside. A whole selection goes at once — the hint counts
them — and the menu on a selection of several offers **Move into ▸**
and **Delete**. The position is left behind — the coordinates it
was dropped at belong to the diagram it just left — so it is laid out with its
new neighbours the first time that sub-system is drawn. Dropping anywhere else
is an ordinary move. **A sub-system is dragged the same
way**, into another sub-system or out to the top level, and so is a selection
holding one; what it cannot be dropped into is itself or anything inside it,
which is simply not offered — the container does not light up and the release
is an ordinary move.

**Move into ▸ a new sub-system…** makes one where the block
already is and puts it straight in, which is how a model that arrived flat
gets organised: doing it as two steps leaves an empty sub-system behind the
moment you stop halfway. The new one takes the block's place on the diagram,
and everything that referred to the block follows it down. A name already used
by a sub-system there is used rather than side-stepped into `Sand1`, and you
are told that is what happened; a name already used by a *block* is refused,
since the two cannot share an id. The tree in the left panel is the same hierarchy, and
a block's settings say which sub-system it is in.

An imported project brings its hierarchy with it: see
[Importing Ecolego projects](#importing-ecolego-projects).

## Groups

A sub-system changes the names of what is in it — `Water` inside `NearField`
is `NearField.Water` — and everything that reads it says so. A **group** sorts
the blocks of a sub-system without that: a block in a group keeps the name it
has, nothing that reads it changes, and no number in a run depends on which
group anything is in. It is the place for the twenty parameters a pathway
reads, the compartments of one well, the blocks that make up one dose route —
together on the diagram, on the Matrix and in the tree.

```json
{
  "systems": ["NearField"],
  "groups": [
    { "name": "Wells", "system": "NearField" },
    { "name": "Deep", "system": "NearField", "group": "Wells" }
  ],
  "compartments": [
    { "name": "Pond", "system": "NearField", "group": "Wells", "initial": "1" },
    { "name": "Bore", "system": "NearField", "group": "Deep", "initial": "0" }
  ]
}
```

A group belongs to one sub-system (`system`, left out at the top level) and
may sit inside another group of the same sub-system (`group`). It holds what
says it is in it: a block by its own `group`, a sub-system by the `group` in
its entry under `layout`. A group's name is unique among the groups of its
sub-system; it is not a block's name, so a group and a block may share one.

**On the diagram** an open group is an area with a dashed outline round what
it holds, and its name in a band along the top with the number of blocks in
it. Drag the band to move the group with everything in it, the groups inside
it included. Drag a block out of the area and it leaves the group; drop one
inside an area and it joins that group — the area lights up under the pointer
to say which group a block would land in, and the innermost one wins. The area
is drawn round what the group holds, so it follows its blocks wherever they
are put.

The button at the left of the band folds the group up into one node, drawn
like a sub-system's with a dashed outline and the number of blocks it holds,
where the area began. Lines into what it holds end on that node. The node has
a button in the same place, pointing the other way, which opens the group out
where it was, as double-clicking the node does; so a press folds a group and a
second press in the same place opens it again, and a double-click on either
button counts as one press. Whether a group is folded is saved with the model.

**A group's colour** is on its menu, under **Colour**, as a sub-system's is:
the theme's, the colours the model already uses (each saying who wears it), or
any other from the colour picker. It is the outline and the band of the area,
the fill of the node it folds into, and its tile on the Matrix, where the group
opened is framed in it and tinted with it over what it frames, as a sub-system
is; **Copy format** and **Paste format** take it as they take a sub-system's.
In the file it is the group's `color`.

Right-click a block, or a selection, for **Put in group ▸**: a new group made
of them, one of the groups of their sub-system, or none. **Add here ▸ Group**
on the canvas makes an empty one where you clicked, and a block made inside a
group's area, or pasted there, is in that group. **⌘G** (Ctrl+G) puts what is
selected in a new group and asks for its name. **Del**, or **⇧⌘G**, on a
selected group takes the group away and leaves what was in it where it was —
in the group around it, if there is one. A group's own menu has **Fold up** or
**Open out**, **Select what is in it**, **Copy format** and **Paste format**,
**Put in group ▸**, **Rename…**, **Colour ▸**, **Ungroup**, and **Delete, and
everything in it**, which asks first.

A group holds what is on its own sub-system's canvas. Moving a block into
another sub-system takes it out of its group; a sub-system renamed or moved
takes its groups with it; and one that is dissolved brings its groups out into
the sub-system around it — numbered past any of the same name there — while
what was in no group lands in the group the sub-system sat in. A copy of a
sub-system copies its groups; a block pasted where its group is not is in
none.

**On the Matrix** a group folds as a sub-system does: one row and one column,
where every flux in and out of it lands, until a click on its tile opens it —
a tile with its name, and what it holds framed with a dashed line — and the
next click folds it again. Like a sub-system it starts folded, and groups inside
it stay folded until each is opened in turn, so a sub-system of hundreds of
blocks sorted into groups opens as a few rows rather than all of them at once.
Folding it on the grid leaves the diagram as it is. A group's tile is dragged
along the diagonal like any other, taking what it holds with it. A group
holding nothing the grid draws — a group of parameters — is left off it.

**In the tree** a group is a folder under its sub-system, holding its blocks,
the sub-systems in it and its own groups. Drag a row onto a group's row to put
it in the group, and onto its sub-system's row to take it out. The Information
view for a group says where it is, what it holds by kind, and what flows across
its edge; a block's page says which group it is in.

An imported project brings its groups with it, and an exported one takes them
along: see [Importing Ecolego projects](#importing-ecolego-projects).

## Transports

A soil column, a sediment, a stretch of river: transport through a homogeneous
material is modelled by cutting it into N slices and letting each exchange
with the next. Drawing fifty compartments and forty-nine transfers is not how
anyone wants to spend an afternoon, and you do not have to. A **transport** is
a block that is also a sub-system — one node standing for the whole chain,
drawn as its two ends. It has its own icon and colour in the tree and on the
diagram, its own menu, and a connect handle like a compartment's.

Right-click the canvas and choose *Other blocks ▸ 1-D transport*. What arrives is a
sub-system holding four blocks, under the names a project file uses for them:

| Block | What it is |
|---|---|
| **Begin** | a compartment; the first slice. Its initial inventory, its decay setting and its dy/dt term are every slice's. |
| **End** | a compartment; the last slice. What leaves the chain leaves from here. Its own dy/dt term, if it has one, applies to it alone. |
| **N** | an expression, unitless: how many slices. Worked out before the run starts, so numbers, parameters and expressions made of those; a fraction is rounded down. |
| **i** | the element counter: inside a transfer between Begin and End, the number of the slice the transfer leaves, 1 at Begin. It is the chain's own count, not an expression of the model's — it has a value only inside the transport, is offered nowhere else, and does not appear among the Expressions in the left panel. |

Draw the transfers a slice exchanges with the next **between Begin and End** —
downwards, and upwards too if there is dispersion to model — and connect the
outside world to the transport itself: **a line dropped on the transport feeds
its Begin, and a line dragged from its handle leaves from its End**, so the
chain connects from outside like the one block it stands for. (Going inside
and connecting to Begin or End by name does the same thing.) When the model
runs, Begin and End stand at the two ends of a chain of N compartments, every
transfer drawn between them is repeated N−1 times, once per pair of
neighbours, and everything from outside arrives at the first slice or leaves
from the last. Begin, End and the rest of the model report as usual; the
slices in between take part in the run and stay out of the results — a
**Profile** part of an app draws them all, slice by slice: see
[A profile on an app](#a-profile-on-an-app). The node
on the diagram says `chain of N`, and the panel says how long the chain is and
between which two blocks.

```json
{
  "transports": ["Column"],
  "compartments": [
    { "name": "Begin", "system": "Column", "transport": "begin",
      "initial": "if(i == 1, 1000, 0)" },
    { "name": "End",   "system": "Column", "transport": "end" }
  ],
  "expressions": [
    { "name": "N", "system": "Column", "transport": "number", "equation": "20" },
    { "name": "i", "system": "Column", "transport": "counter" }
  ],
  "transfers": [
    { "name": "Down", "system": "Column",
      "from": "Column.Begin", "to": "Column.End", "rate": "v / dx" }
  ]
}
```

**Every slice starts as Begin says.** Begin's initial inventory is the initial
inventory of the whole chain, slice by slice — End's box is shown for what it
is, and not read. To start the first slice alone, use the counter: `if(i == 1,
1000, 0)`. The counter is what makes a slice differ from its neighbours
anywhere else too: a rate written `k * i`, or an expression inside the
transport that reads `i`, `Begin`, `End` or one of the transfers between them,
is evaluated once per pair of neighbours with that pair's values. Seen from
outside the transport, such an expression is what it comes to for the first
pair with the counter at 1, and a transfer drawn between Begin and End is the
one joining the first pair. It stays one transfer in every other respect: a
value held *per transfer* — a flow, in the silo model — is read by every pair
as the drawn transfer's, and `_source_` and `_target_` in its rate are Begin
and End for every pair.

**Its dimensions are inherited.** Begin, End and the operations are one shape,
and the shape is not a choice once the chain is connected: as a transfer takes
the indices its two ends have in common, the transport takes the indices of
what feeds it and what it delivers to have in common — paired by root,
narrowed to a sub-set where one end is one, and left out where only one end
has a dimension of that root. A column between soil per nuclide and object and
a sea per nuclide is a column per nuclide, and the inflow is then the one flux
that sums over objects, which its own row says and its **sum extra indices**
tick allows. Connected at one end only, the chain takes that end's dimensions
whole; unconnected, it keeps what it was given. Change what is connected and
the chain follows; a narrowing you state on Begin is kept, and takes the whole
chain with it. **N** is one number for all of it, so only the scenarios can index
that, and the counter is indexed by nothing. This is more than a
project file asks for: there, Begin's choice is pushed to End and the
operations, leaving the ends to you.

**Operations over the chain.** Right-click the transport for **Add operation
over the chain**, or right-click the canvas *inside* it for **Transport
operation**. It is the **sum** or the **mean** of the slices, and it is
read one of three ways, chosen in its settings: over **the whole chain**, by
name, as any expression is; at **one position**, called as `Depth(0.5)`, where
a position is a fraction of the chain's length, 0 at Begin and 1 at End, and
the value is the slice that fraction falls in; or over **a stretch**, called
as `Depth(0.2, 0.6)`, the sum or the mean of the slices between, the two at
the ends counting by the fraction of each that lies inside. The last two have
no value of their own — they are functions of where you ask — so they are not
in the results and cannot be referred to by name; the checker says so if you
try. A position outside 0 to 1 stops the run with a message.

**What it costs.** N states per index the chain is on, and N−1 copies of each
transfer between the ends: the model is built with the chain written out, so a
column of fifty slices over twenty radionuclides is a thousand states, exactly
as if drawn by hand. Which is the point — nothing runs differently, it is only
drawn differently. One consequence: a model that calls an operation at a
position has no analytic derivative for that call, so its Jacobian is
differenced; the status line says so.

**What is checked.** A transport needs exactly one Begin and one End, indexed
alike — change one's index lists and the other's follow, and the operations'
with them — and an N the run can know before it starts, one or more. The
problem strip says which is missing, naming the block. **A transport is kept
whole or deleted whole.** None of its parts — Begin, End, N, the counter or an
operation — can leave it or be deleted on its own, and it cannot be dissolved
into ordinary blocks: let loose, Begin is a compartment with a misleading name,
the counter an expression that says 1, and an operation a block that comes to
nothing, and the model would build and mean something else with no line saying
so. The same rule refuses those moves in any tool that has transports.
Nothing nests inside a transport, and switching off Begin or End switches off
the chain, its other parts with it. A copy of the transport is a transport; a
Begin copied on its own is a compartment.

**Importing** an `.eco` project brings its transport sub-systems across with
their parts — Begin and End, the number, the element counter and the
operations, an operation with one argument read at a point and one with two
over a stretch. None of the 87
real projects here has one, so this was verified against real files and
against chains drawn by hand rather than against a file: see INTERNALS.md.

## Shapes on the canvas

A compartment model says what flows where and at what rate. It has no way to
say that *these four compartments are the near field*, or to draw the lake that
two of them stand for. So the canvas carries shapes of its own — right-click
the background and choose **Add shape…**

They are annotation. They sit behind every block, take no part in the
equations, and belong to one sub-system's canvas the way a block does. They are
saved with the model, because a drawing that vanished on reload would not be
worth making.

**The dictionary** is 45 figures in six groups: the ordinary boxes and circles,
a group box whose label sits on its top bar, lines and arrows, and the things
these models are usually *about* — a tree, a conifer, grass, a mire, a lake, a
river, soil layers, bedrock, a well, a borehole, a house, a barn, a factory, a
canister, a repository, a drum, a cow, a fish, a crop, a person. The picker
shows each one drawn rather than named: `mire`, `bedrock` and `soil` are three
words for three pictures, and the pictures tell them apart in a glance.

**Adding one** is the last section of the canvas menu, with the other things
that are about the canvas rather than about the model — a picture of it, and
its settings. It goes where the menu was opened.

**Editing one** is the right-click menu on the shape itself: fill and line
colour from a palette of ten, a line style and width, a label and its size,
flips, the order among the shapes, duplicate and delete. Drag it to move it,
its grips to resize it — eight for an area, two for a line, since a line's ends
*are* the corners of its box. **Del** removes what is selected. Shapes and
blocks are selected apart from each other, so nothing has to guess which a
menu or a keystroke is about.

The colours are ten named tokens rather than a colour wheel, each with a step
chosen for the light theme and another for the dark one, and each fill is the
same token mixed down. That is what keeps a diagram legible in both themes and
in an exported picture — where the shapes come along, with the editing chrome
left behind.

Figures are written in the unit square and scaled to the shape's own box, so a
wide, short box has the same line weight on its uprights as on its rails; a
`scale()` transform would have thinned one and fattened the other.

## Lookup tables

A parameter is a constant. A **lookup table** is a value that changes as the
simulation runs: a list of `(x, y)` points and a rule for reading between and
beyond them. It is how a model says *the flow follows this measured series*,
or *the glaciation rescales the groundwater from year 10 000*.

```json
{
  "lookups": [
    { "name": "Q_gw", "unit": "m3/year", "interpolation": "linear",
      "points": [[0, 1.2], [5000, 2.1], [9000, 0.06], [12000, 1.4]] }
  ],
  "transfers": [
    { "name": "Advection", "from": "Regolith", "to": "Lake", "rate": "Q_gw / V" }
  ]
}
```

The table is read at the simulation clock, so `Q_gw` in an equation is its
value *now*. Everything else about it behaves like any other block: it can be
indexed, it appears in the block list and on the chart, and it is drawn on the
diagram — as a box with the shape of its own data in it, which is the fastest
way to tell four drivers apart.

**Every picture of a table is drawn the way the table is read.** The thumbnail
on the diagram and the larger preview over the points
follow the rule the table carries, so a table read with *use input
below* is a staircase and not a sloping line. Straight lines whatever the rule
would show a quantity ramping where the model holds it flat — the opposite of
what the picture is for. The
larger preview carries the table's range as axes do: its largest and smallest
values down the left, level with the top and the bottom of the curve, and its
first and last x along the bottom.

Five rules, with the counts they carry across the `.eco` files on this
machine:

| `interpolation` | What it does | In the corpus |
|---|---|---|
| `linear` | straight lines between the points, held flat beyond the ends (the default) | 3261 |
| `below` | the value at or before the lookup point | 90 |
| `extrapolate` | as `linear`, but the end segments are continued outwards | 31 |
| `above` | the value at or after the lookup point | 0 |
| `nearest` | the value of whichever point is closer | 0 |

`"cyclic": true` wraps the lookup point into the table's own span first, so a
year of data can drive a century of simulation.

Two points at the same `x` are how a table expresses a step: the later one
wins. A table with a single point is that value everywhere; a table with no
points reads as zero. A point needs both its numbers: one that is left out or
empty, or written `null` as a file writes a gap in measured data, is refused
rather than read as 0.

**Editing.** A table's settings show the curve, then a text box with one `x, y`
pair per line — separators are comma, tab, semicolon or space, so a pair of
spreadsheet columns pastes straight in, one that writes `0,5` for a half as
well: where a tab, a semicolon or a space parts the two, a comma is a decimal
mark, and a line of `0,5` alone is the pair 0 and 5. The preview redraws as you type, and a
line that is not a pair of numbers is reported by line number. The text then stays in
the box as it was typed or pasted, for that line to be put right, and the table keeps
the points it had until it is. Where the window is closed before that, a notice says
that what was typed is not in the model, and its **Back to it** opens the window again
with the text in the box. Real tables are long: the ones here average 70 points
and the largest has 181.

**A table with an argument.** A table may be read at something other than the
clock. Give it an `"argument"` and it stops being a value and becomes a
function other equations call:

```json
{ "name": "Kd", "argument": "X", "points": [[0, 0], [1, 2], [10, 20]] }
```

```
Sorbed = Kd(Conc_water)
```

Such a table has no value of its own, so it cannot be referred to by name
alone. Its derivative is the slope of the segment the argument lands in, which
the analytic Jacobian uses — exactly, where a finite difference taken across
one of the table's corners would not be.

**In an equation.** Two functions take a table inline, for one too small to be
worth a block: `interpolationUseEndValues(x, x1, y1, x2, y2, ...)` and
`interpolationExtrapolation(...)`. They are the same arithmetic as `linear` and
`extrapolate`. The corpus uses them 343 times.

**The Jacobian.** A table read at the clock contributes nothing to `df/dy` —
its value does not depend on the state — but it does make the matrix
*time-dependent*, so the solver stops treating it as constant and refreshes it.
An argument-keyed table contributes its slope. Either way the analytic path
stays available; see [The Jacobian](#the-jacobian).

## Functions

When the same arithmetic turns up in fifteen equations, write it once. A
**function** is a block with named parameters and a body, called from any
equation in the model:

```json
"functions": [
  { "name": "TR_adv", "parameters": ["LAI", "leaf_width"],
    "equation": "C_adv * vel_wind * leaf_width^0.2 / sqrt(LAI * area_obj)",
    "unit": "1/year" }
]
```

and then `TR_adv(LAI_ter, 0.02)` wherever it is needed — in an expression, a
rate, an initial inventory, a dy/dt term, anything that holds an equation.

**Making one.** Right-click the canvas and choose *Other blocks ▸ Function*, which
puts it where you clicked; **More** on the bar over the diagram has it too. What arrives is called `Func`, takes one parameter `x`, and
has an empty body — the problem strip says so by name until you write it, since
a body this could invent would be a guess. The settings dialog has the two
boxes that matter: the parameters, written as a comma-separated list, and the
body.

**On the diagram.** A function is drawn where it lives, labelled with its
signature — `ADV(u, d)` — with a longer dash round it than an expression, since
nothing flows through one and it has no connect handle. What joins it to the
rest of the model are the influence arrows: in from whatever its body reads,
out to every equation that calls it. Select it to see them, or choose **all**
under *Show ▸ Influences*; *Show ▸ functions* takes the functions themselves off
the diagram.

**The body reads the model.** Its parameters are extra names beside everything
it could already see: `C_adv` and `area_obj` above are blocks. A name in the
body means what it means *where the function is written* — a function inside a
sub-system reads that sub-system's names, however far away it is called from —
so moving a call never changes what the body means. An argument means what it
means where the call is written, and a number with a unit is converted to that of
what it ends up beside: with `x + 1000[mm]` for a body, an argument in metres is
one metre longer.

**A function shares its names with the other blocks.** It is called by its name
within its sub-system, and by its path, `Bio.TR_adv(2)`, from elsewhere; one at the
top level is called by its name everywhere, except in a sub-system that has a block
of that name, whichever kind it is.

**A parameter may shadow a block.** `ADV(position, kd)` in a model full of
`Kd` values is the case to have in mind. Inside the body the parameter wins;
everywhere else the block is untouched, and renaming that block leaves the
parameter alone.

**A call is worked out where it is written**, at the index of whatever calls
it. So a function is not indexed and has no values per index: the caller is the
one standing at an index, and the body reads the model there. This also means
an argument is evaluated once per place it appears in the body, and that the
analytic Jacobian differentiates through a call like any other arithmetic.

What is refused, and said plainly: the wrong number of arguments, a function
that calls itself directly or round a ring, an index on a parameter
(`x[Cs-137]` — put the index at the call instead), and a body that is still
empty. An empty body is a real state to be in — it is what an import makes of
a function whose definition could not come across — so the model loads, the
problem strip asks for the equation, and only running is refused.

A function has no **Enabled** switch: it has no value to leave out of a run,
and every equation that calls it would stop meaning anything. Delete it
instead, which the editor refuses while an equation still calls it. Where a file has
one switched off its settings have the switch, to turn it on again.

## When only part of an inventory can move

A transfer's flux is `rate × amount`, which is linear in the inventory. That is
right for advection and diffusion, and wrong for the two things a near field is
mostly about: past a solubility limit the excess is precipitate and does not
travel in the water, and under a sorption isotherm the fraction in solution
*rises* with the inventory rather than staying fixed.

Both are the same correction — a fraction between 0 and 1 on the flux.

```figure availability
  flux = rate x availability x amount in the donor

  [ no limit ]        availability = 1
  [ solubility ]      min(limit / amount, 1)
  [ Langmuir ]        (amount + alpha) / (amount + beta)

  The availability belongs to the transfer, not to the compartment:
  a limit holds back what leaches and not what erodes.
```

Set it in the transfer's own settings: **Availability**, under the rate. It is
offered on a transfer that has a donor compartment and multiplies by it, because
those are the two things an availability is a fraction *of* — on a transfer
carrying an absolute flux there is no inventory to take a fraction of, and the
box is not shown rather than shown and then refused. Choosing a scheme reveals
the fields that scheme needs and no others: a limit, or the two Langmuir
coefficients, plus the list a shared scheme sums over.

In the model file it is one object on the transfer:

```json
{ "name": "Leaching", "from": "Waste", "to": "Water", "rate": "k",
  "availability": { "scheme": "shared_limit", "limit": "Sol * V", "over": "Elements", "basis": "moles" } }
```

| `scheme` | What it does |
|---|---|
| `limit` | `min(limit ÷ amount, 1)` — only as much as the limit can travel |
| `shared_limit` | the same with one limit over a group, the amount summed across it |
| `langmuir` | `(amount + α) ÷ (amount + β)` — a sorption isotherm, rising towards 1 |
| `shared_langmuir` | the same over a group |

**Carry what is held back instead** (`"unavailable": true`) is one minus the
scheme — the transfer that carries precisely what the other one leaves behind,
erosion beside leaching.

**It belongs to the transfer, not to the compartment**, and that is the point: a
solubility limit holds back what leaches and does not hold back what erodes, and
a flag on the compartment cannot say that.

**The shared scheme is the one a near field wants.** An elemental solubility
limits the element, and the isotopes leave in the proportions they are present
in. Three nuclides at 100, 50 and 25 under a shared limit stay at 0.571, 0.286
and 0.143 of the total as they drain; under an individual limit they do not,
because each is being held to the same cap regardless of how much of it there is.

**What the group is comes from Shared over** (`over`), read against the donor's
own dimensions:

| `over` | The group |
|---|---|
| a list the donor is indexed by — `Radionuclides` | the whole of it: one limit shared by every nuclide the donor holds |
| a grouping of one of those — `Elements` | one group per index: the isotopes of each element share that element's limit |

The second is an elemental solubility: `Sol` per element, `over: "Elements"`, and
uranium's isotopes share uranium's limit while caesium's share caesium's —
the caesium is not held back by the uranium. The first adds everything the
donor holds into one amount, so every atom in the compartment counts against
the limit read at the index; it is the right choice for one element's
isotopes on their own list, and it is what `over` naming the nuclide list has
always done. An element that should not be limited at all is given a limit
larger than anything the compartment can hold — `1e300`, say. A list that is
neither — nothing along it for the donor to share — leaves the individual
scheme, reading the donor in the model's own unit as that scheme does.

**Sum the group in moles, not becquerels.** A solubility is a limit on atoms
in solution, and becquerels do not count atoms: at equal activity U-238 is
18,200 times the atoms of U-234, so a limit shared by activity holds the U-234
back as hard as the U-238 and is a different limit for each isotope. **Summed
as → moles** (or `"basis": "moles"` in the file) converts each isotope's
inventory through its half-life first — `A/λ` atoms with λ in 1/s, over
Avogadro's number — and the `limit` is then a molar amount in mol, so the share
each isotope takes is its share of the atoms. A model whose decay unit is already `mol` gains nothing from it, and the
dialog says so; a stable isotope has no activity to convert and is left out of
the sum. The proportions of what moves are those of what is there either way —
the basis decides *how much* moves, not *what*. To write a limit from a
solubility, the expression is yours to type: `Sol * (V + Kd * M)` if the
compartment's inventory includes what is sorbed.

**With an availability, the transfer's own value is rate × availability.**
That is what its name means in an equation and what the chart draws for it, so
`Leaching * Waste` is still the flux through `Leaching` — the idiom every
assessment model uses to read a flux keeps working — and the rate as typed is
in the transfer's settings, where it is edited.

This makes the equations non-linear, and the **analytic Jacobian** follows: the
tangent generator differentiates the scheme as the code is written, branch by
branch — nothing past a limit's corner, `(dL·a − L·da)/a²` beyond it, the
quotient rule for Langmuir — and the sparsity pattern takes every member of a
shared group, since each flux reads all of them. The test suite checks the
matrix against differences on both sides of every scheme's limit. On
`examples/biosphere.json` with a solubility limit on the release, ros23 takes
the same 734 steps it took when the matrix was differenced, with 2,204
evaluations of the derivative rather than 13,948 — and on a model of tens of
thousands of states, which could not be differenced at all, it is the
difference between running and not.

## Reducing a dimension

Two blocks collapse many values into one. They reduce along different axes,
which is why they are two blocks and not one:

```json
{
  "index_reductions": [
    { "name": "TotalWater", "target": "Water", "operation": "sum",
      "index_lists": ["Object"] }
  ],
  "block_reductions": [
    { "name": "Inventory", "targets": ["Regolith", "Water"], "operation": "sum",
      "index_lists": ["Radionuclides", "Object"] }
  ]
}
```

**An index operation** takes one block and reduces it along one of its index
lists. Which list is not written down — it follows from the dimensions, and is
the one the operation does *not* keep. `Water` is indexed by `Radionuclides × Object`
and `TotalWater` keeps `Object`, so it sums over the nuclides. A block with no
dimensions of its own reduces the target's first list. That is the rule a
project file states, and it is why an index
operation always has exactly one dimension fewer than its target — its
settings say which list is being reduced, so a mismatch is visible rather
than mysterious.

**An aggregate** takes several blocks and combines them index by index.
Targets may be of lower dimension than the aggregate — a scalar or a
per-nuclide block is read at every combination of the rest — and one whose
dimensions cannot be reached from the aggregate's position is left out rather
than failing the block, as in the aggregate code generator.

| `operation` | | index operation | aggregate |
|---|---|:-:|:-:|
| `sum` | adds them up (the default) | ✓ | ✓ |
| `product` | multiplies them together | ✓ | ✓ |
| `min` / `max` | the smallest / largest | ✓ | ✓ |
| `mean` | the arithmetic mean | ✓ | ✓ |
| `percentile` | with a `percentile` from 0 to 100 | ✓ | |

Both compile to a call in the ordinary equation language — `sum(...)`,
`max(...)` — which means they get the analytic Jacobian, the dependency ordering and the per-index
values for nothing. A `max` over four objects differentiates to the derivative
of whichever object is currently largest, not to a finite-difference smear.

Renaming or deleting a block a reduction reduces behaves like any other
reference: the rename follows through, and the delete is refused while
something still reduces it.

**Scenarios.** A block may be indexed by a *scenario* list — alternative runs
rather than a real axis — and that list is left out when counting dimensions.
So a target indexed by `Scenarios × A × B`, reduced to `A`, is reduced over
`B`. See below.

## Scenarios

An index list marked `for_scenarios` is not an axis of the model but a set of
alternative futures. The usual arrangement is one simulation per scenario. Here
the **Scenario** under **Simulation** in the left panel is the one the model is
built at — every block indexed by that list is read at the index you picked —
and the others can be run beside it (see *Running several scenarios together*
below).

That is exactly what one run of a per-scenario sweep does: with a scenario
selected, a scenario-dependent block is treated *as if
it were not*, with the scenario's index inserted automatically. So the
dimension disappears from the simulation — from the state vector, from the
widths and strides, from the result labels — while staying a dimension you can
edit, so a parameter still holds a value per scenario.

```json
{
  "scenario": "Warmer and wetter",
  "index_lists": [
    { "name": "Climate", "for_scenarios": true,
      "indices": ["Present", "Warmer and wetter", "Drier"] }
  ],
  "parameters": [
    { "name": "Runoff", "index_lists": ["Climate"], "value": 0.02,
      "entries": [
        { "index": { "Climate": "Warmer and wetter" }, "value": 0.05 },
        { "index": { "Climate": "Drier" }, "value": 0.005 }
      ] }
  ]
}
```

`Runoff` holds three values and the simulation sees one of them, so an
expression that reads it needs no scenario dimension of its own — which is the
whole point. The choice is
saved with the project under `scenario`; a saved choice that no longer names a
scenario falls back to the first rather than leaving the model with none.

A block may reach the scenario dimension through a **sub-set** of the scenario
list or through a list **mapped** onto it, and both are the same dimension:
setting the active scenario walks a block's lists for one whose root is the
all-scenarios list and takes the matching index by name or through the
mapping. If the active scenario is not in a sub-set a block is indexed by,
that block has no value for it and falls back to its default.

`examples/scenarios.json` is the same model under three futures.

### Running several scenarios together

Under the **Scenario** select, **Run** shows every scenario as a chip. The
selected one is always on: it is the run. Tick others and each is run beside
it, as a run of its own — the same model with that scenario selected — in a
worker of its own, so on a machine with the cores they take about as long
together as the slowest of them alone. Nothing about one scenario's run depends
on another's, so each is exactly what running it alone would give.

Ticking a scenario while the results on screen are current runs just that one;
unticking one throws its run away. After an edit, **Run** runs them all, and a
scenario whose integrating part did not change keeps its states and only has
the algebra worked out again, as the selected one does. **Stop** stops them all.
How many run at once follows the **Cores** setting of the probabilistic dialog:
the number chosen there, or every core but one.

The results are shown together:

- **The chart** draws every selected output once per scenario, labelled
  `Soil · Drier`. An output keeps its colour in every scenario and each scenario
  wears a line pattern of its own; with a single output selected, each scenario
  takes a colour instead. The legend has a switch per scenario to hide its lines.
  While a probabilistic sample is on the chart the line is its median, and the
  scenarios' deterministic runs are not drawn beside it — choose *this model's
  own run* as the line to see them.
- **The table** has a column per output per scenario, side by side.
- **CSV and HDF5** exports write every scenario, hidden or not: CSV as a column
  per output per scenario, HDF5 with the scenario list as one more index of each
  series, so the file holds a group per scenario under each block.

The status line says how many scenarios are in, and the run log lists each
with its steps and solve time. Everything else — a probabilistic run, a
tornado, a sensitivity, a parameter sweep, a results archive saved with the
model — is of the selected scenario. A scenario that reports the solver's own steps
has them read onto the selected scenario's times along a straight line. Which
scenarios are ticked belongs to the page, not the file: it changes no number of
any of them.

## Numbers read off a finished curve

The peak dose. The year it peaked. How much arrived altogether. These are the
numbers an assessment quotes, and they are all reductions of a curve the run has
already produced — so they cost the solve nothing.

**Peaks and totals…**, on the line above the chart and the table, is the list of
them. The row at its foot adds one: what to read, off which series, and the time
or the period it needs. It reads off the lines on the chart unless you choose
others, one series or many, and each gets a line of its own in the list, with a
name to change and what it comes to in the run on screen. That number is there at
once. The chart, the table and the files have it after the next run, which keeps
the curves it has and solves nothing again. The tree beside them lists them under
**Peaks and totals**, where each is ticked onto the chart as a block is, and
**Change these…** opens the list. **Peaks and totals** under **Simulation** says
how many there are and opens it as well.

A peak goes by a name made from what it is — *Peak of Dose I-129* — until
somebody types another, and a name nobody typed follows its block through a
rename. The model file has the list as

```json
"derived": [
  { "name": "Peak_dose",   "kind": "max",         "of": "Dose [I-129]" },
  { "name": "Peak_year",   "kind": "time_of_max", "of": "Dose [I-129]" },
  { "name": "At_10k",      "kind": "at_time",     "of": "Dose [I-129]", "at": 10000 },
  { "name": "Total",       "kind": "integral",    "of": "Dose [I-129]" },
  { "name": "Annual_mean", "kind": "period_mean", "of": "Dose [I-129]", "period": 1 },
  { "name": "Peak_annual", "kind": "max",         "of": "Annual_mean" }
]
```

| `kind` | What it is |
|---|---|
| `max`, `min` | the largest or smallest value over the run |
| `time_of_max` | when it got there — a time, so it carries the run's time unit |
| `at_time` | the value at one moment, interpolated between the output points and held flat outside the run |
| `integral` | the running total, by the trapezium rule — a curve rather than a number, and it carries `unit × time` |
| `period_mean` | the series averaged over each period of `period` (in the run's time unit): the **annual mean** with a period of 1 |
| `period_sum` | the series integrated over each period — the release in each year; carries `unit × time` |
| `period_change` | the value at the end of each period less its value at the end of the one before |
| `period_rate` | that change over the period's length; carries `unit / time` |

`of` names the series as the chart spells it — **or another derived output**, in
any order, so `Peak_annual` above is the peak annual mean dose, the number
several regulators write their limit against and one that a logarithmic output
grid has nowhere in it. Each becomes an ordinary output: one more line on the
chart, one more column in an export. The three that are a single number draw
as a flat line, which is deliberate — a flat line at the peak drawn across the
series it came from is how a peak is read.

**The period kinds read a curve one period at a time**, and are drawn as a
stair-step: every time in a period carries that period's number. They are worked
out from the curve *between* the period boundaries, interpolating the curve at
the boundaries themselves, so they do not depend on whether the output grid
happens to have a point at each year — a dose that peaks between two output
times still counts for as long as it lasted. The mean is the integral over the
period divided by its length; a last period the run does not fill is worked out
over the part it covers.

**These are not the blocks that remember.** A min/max block, a running mean, a
snapshot and a delay accumulate *during* the integration, because a delay has
to — it feeds its own value back into the derivative. The cost is that a model
carrying one can never have its trajectory re-used, so every edit re-solves
it. A derived parameter costs none of that. Reach for a recorder when the
model *reads* the number while it runs, and one of these when a person reads
it afterwards. Almost every peak dose is the second.

## Blocks that remember

Everything above is a function of the state as it stands: hand it `(t, y)` and
it can be worked out again from scratch, which is why the runner solves first
and fills in the algebraic blocks afterwards. Five block types are not, and
they are the ones that answer the questions a safety assessment actually asks —
*how bad did it get, and when?*

| Block | What it holds |
|---|---|
| **Min/max** | the largest (or smallest) value its target has taken |
| **Running mean** | the mean of its target over the time it has been recording |
| **Snapshot** | its target as it was when a trigger last fired |
| **Delay** | its target as it was a given time ago |
| **Trigger** | not a value so much as an instant: the moment one expression crosses another |

Each keeps a **history** — the (time, value) pairs written as the solver
accepts steps — and reads it back at each output time, which always lies at or
before the last step taken. That is what lets them work in the two-phase
arrangement: the solver fills the history as it goes, and the algebraic pass
afterwards reads it. Between two accepted steps a min/max or a running mean
reports the value at the earlier one, a staircase — there is no value in
between, only the two the solver stopped at.

A **running mean** is the exception that also carries a state: `dS/dt = target`
while it is recording, and the block's value is `S` divided by the time it
covers. That makes it a state block, for exactly this
reason, and here its integral sits in the state vector after the compartments —
hidden from the results, since the block's own value is what you want.

**Triggers** are event functions in the usual sense: `first - second`, with a
direction, and every one of them is *terminal*. The solver locates the crossing
inside the step with regula falsi over its own dense output, stops there,
applies whatever the trigger drives, and starts again from that instant. So a
snapshot taken "when the dose falls back below the limit" is taken at that
instant, not at whichever step the solver happened to land on next — which for
a step spanning a century is a different model. Coming level counts as crossing
— a lake volume that falls to zero and stays there has crossed zero where it
got there — and so does moving off after resting level, in the direction asked,
whichever solver runs the model. A crossing that falls on an output time is
found at that time exactly, so the time has one row, the crossing's, and not a
second a hair after it. A crossing at the very instant a restart begins is
ignored, or a trigger whose two expressions stay equal would fire again
forever.

A min/max or a running mean can be **driven by triggers** as well: **Reset at**
starts the extreme or the mean again, **Start at** holds it until its trigger
fires, and **Stop at** freezes it. Left at *never*, all three, it records from
the beginning to the end. In the project file they are `reset_trigger`,
`start_trigger` and `stop_trigger`, and a snapshot's is `trigger`. What is
watched, by which triggers, and a delay's length may be [different at each
index](#editing-values-per-index). And a trigger can set off an
[event](#events) that acts on the model itself — moves a share of a
compartment, or fails a share of the packages — each time it fires.

All five differentiate exactly, so a model using them keeps its analytic
Jacobian: a min/max is `max(so far, target)`, whose derivative is the target's
wherever one exists; a running mean's is its integral's over the same elapsed
time; a snapshot and a delay report the past, which no present state can move.
The matrix is no longer constant, though — a mean divides by a time that grows
— so it is refreshed rather than factorised once.

`examples/recorders.json` is a release pulse through a lake with all five on it.
`examples/bouncing-ball.json` and `examples/thermostat.json` use triggers and
snapshots for the other thing they are good for: a velocity that jumps at a
bounce, and a heater that switches, each at the instant its crossing is found.

## Far-field pathways (FARFCOMP)

Transport through fractured rock is not a compartment model, and drawing it as
one is a hundred boxes of numerics that say nothing about the model. One
**far-field pathway** block is that whole calculation: a dual-porosity model of a
single migration path, in the formulation set out in Appendix B of *SKB
TR-19-06* with Chapter 3 of *TR-90-01* behind it.

```
   FRACTURE          ROCK MATRIX
   <2·TW/F>    <────── PENDEP ──────>       (m)
NF │████████│ ↔ │ ↔ │███│ ↔ ··· ↔ │████████│
   ⋮   ↑ advection along the fracture
 2 │████████│ ↔ │ ↔ │███│ ↔ ··· ↔ │████████│
 1 │████████│ ↔ │ ↔ │███│ ↔ ··· ↔ │████████│
       ↑ in                ↔ diffusion sideways
```

Solute travels along the fracture by advection and dispersion. Three things
hold it back: sorption on the fracture coating, diffusion into the stagnant
pore water of the rock matrix beside it, and sorption on the matrix's own
micro-surfaces. The diffusion is one-dimensional and perpendicular to the flow,
so the path is N_F fracture cells in series, each with its own chain of N_M
matrix layers behind it — and every one of those cells decays and grows in
along the model's chain, like any other inventory in the model.

**What makes it one block rather than a sub-system full of compartments** is
that the equations are written in terms of the water **travel time** TW and the
**Peclet number** Pe instead of a pore velocity and a dispersion coefficient —
effectively `v = 1`, `z = TW`, `D = TW/Pe`. The whole path is then described by
two numbers a hydrogeological model can supply, TW and the flow-related
transport resistance F, plus sorption and diffusion data per nuclide. The cell
counts are not a modelling choice at all; they are numerics, and the block owns
them.

### Wiring one up

A path is a block with a connection at each end, drawn like any other.

**In.** Anything delivered to a path lands in its first fracture cell — the
inlet end of the fracture, where the water enters. Four ways to send it there:

- **drag a transfer onto it** — from a compartment's right edge, as for any
  other connection. The path lights up as a target like a compartment does;
- **pick it in a menu** — right-click the compartment, **Transfer to ▸**, and the
  path is in the list wherever in the model it is;
- **a source term**, for an input from outside the model: right-click the path,
  **Inflow** — or the canvas, **Inflow ▸**, where the path is in the list beside
  the compartments;
- **the Matrix tab**, where a path is a row and a column both: right-click the
  cell where a compartment's row crosses its column.

**Out.** Drag from the path's own right edge onto a compartment, or right-click
the path and pick the compartment under **Release to ▸**, and you get a
**release**: an ordinary-looking transfer whose rate is **not editable**,
because it *is* the flux out of the far end of the path, which the block has
already worked out. The panel shows it rather than offering it — a rate you
could type would be a second answer to a question the path has answered. There
is no donor multiplication either: the mass has already left the path, taken
off the last cell by the outflow condition, so a release delivers and takes
nothing.

A path has one release, or none. The flux is also the block's own value, so
`Rock` in any equation is that same number — `Rock / well_flow` is a
concentration — whether or not it is delivered anywhere.

What a release cannot do is end at another path. A path's inlet takes an
inventory per unit time and a release is exactly that, but chaining two of them
with nothing in between hides where the mass is; put a compartment between.

Nor is there an ordinary transfer out of a path, a rate coefficient times what
the path holds. The release has already left it — the outflow boundary condition
takes it off the last cell — so a transfer that also took from what is held
would take the same mass twice, and a file with one in it is refused.

### What it may be indexed by

**Whatever a compartment may be indexed by**, including nothing — and a model
needs no radionuclides to have one.

Indexed by the radionuclides it is one path per nuclide, with the decay chain
running between them inside every cell: the ordinary case. A nuclide whose
half-life is *stable* (**Index lists**, under **Radionuclides**) rides the same
path and simply does not decay. Indexed by nothing it transports one
quantity with **no decay and no ingrowth** — a tracer, a stable species, or a
mass — and that is how a path arrives in a model with no radionuclides at all.
Indexed by a list of chemical species, it carries each of them with its own
sorption and diffusion, none of them decaying: nothing about a path needs a
nuclide.

**Indexed by anything else as well, it is that many paths side by side.** One
block per landscape object, per climate, per waste type — the same geometry
read at each index, its own cells, its own states. The only dimension that
cannot be doubled is the radionuclides: the decay chain runs along exactly one
of them, and a block indexed by the nuclide list *and* a sub-set of it is
refused by name.

What that costs is real, and is said where it can be seen rather than refused:
the line under the dimension boxes counts the states, and a second dimension
multiplies several hundred of them by its width. `5 × 20` cells over four
nuclides is 420 states; over four nuclides and ten objects it is 4,200.

**The settings follow the same split as the chemistry.** `Kd,f`, `εm`, `Kd,m`
and `De,m` are properties of the nuclide and hold a value per index. `Tw`, `F`, `Pe`, `ρm` and the penetration depths describe the
*path*, so they hold one value per index of everything **except** the
radionuclides — one travel time per object, not one per (nuclide, object) and
not one for the block. They appear as their own columns in **Values per index**
as soon as the path has a dimension other than the nuclides, and editing one on
any row writes it for that object: the other nuclides' rows show the change,
because it was never theirs to differ on. The same water takes the same time
whatever is dissolved in it.

This was measured rather than assumed. A path indexed by `[Radionuclides, Object]`
with a travel time per object was run against two ordinary one-dimensional
paths carrying those travel times, and the release curves agree to **three
parts in 10⁸ of the peak** — the solver's own noise.

### What the settings mean

Every quantity is an **equation**, so it may be a number, a parameter, a lookup
table of travel times against time, or an expression over the rest of the
model. Units are the model's own time unit throughout.

They divide in two, and the panel is organised by the division — ten settings
in two columns of five, read in pairs:

| | |
|---|---|
| **Release** | **Flow-wetted surface given as** |
| **T<sub>w</sub>** | **F**, **a<sub>w</sub>** or **δ** |
| **K<sub>d,f</sub>** | **P<sub>e</sub>** |
| **ε<sub>m</sub>** | **ρ<sub>m</sub>** |
| **K<sub>d,m</sub>** | **D<sub>e,m</sub>** |

Each retention term sits beside the number it is read against, and where the
release goes and how the wetted surface is given are at the top. The names are the symbols they are on paper —
subscripts and Greek — not a transliteration of them.

**The chemistry belongs to the nuclide**, so each may hold its own value — set
under *Values per index*, the same grid every indexed block has, one
radionuclide per row:

| | |
|---|---|
| **K<sub>d,f</sub>** | sorption on the fracture coating, in m³/m² (0 for none) |
| **ε<sub>m</sub>** | the matrix porosity. Per nuclide, because the porosity a species can reach depends on the size of the species |
| **K<sub>d,m</sub>** | the partition coefficient in the rock matrix, in m³/kg |
| **D<sub>e,m</sub>** | the effective diffusivity in the matrix, in m²/[time] — the diffusivity in the pores times the transport porosity |

**The path holds one value each**, however many nuclides travel along it:

| | |
|---|---|
| **T<sub>w</sub>** | the water travel time along the path |
| **F**, **a<sub>w</sub>** or **δ** | the flow-wetted surface, one of three ways: see below |
| **ρ<sub>m</sub>** | the dry bulk density of the rock |
| **P<sub>e</sub>** | the Peclet number; the dispersion is T<sub>w</sub>/P<sub>e</sub> |
| **PENDEP**, **PENDEP0** | the depths, under *Discretisation* below |

None of K<sub>d,f</sub>, ε<sub>m</sub>, K<sub>d,m</sub>, D<sub>e,m</sub> and
ρ<sub>m</sub> can be below zero. One written as a number below zero is
refused as the model opens, and one an equation works out below zero stops
the run, saying which.

The water does not travel at one speed for caesium and another for iodine, so
there is no per-nuclide box for T<sub>w</sub> to be filled in by accident. They
are still equations, and still read at every step.

**The flow-wetted surface is given one of three ways**, chosen under *Flow-wetted
surface given as*:

| | |
|---|---|
| **F** | the flow-related transport resistance, in [time]·m²/m³ — what a hydrogeological model supplies, beside T<sub>w</sub> |
| **a<sub>w</sub>** | the wetted surface per unit volume of flowing water, in m²/m³ |
| **δ** | the fracture aperture, in m: a fracture has two walls, so a<sub>w</sub> = 2/δ |

They say the same thing — a<sub>w</sub> = F/T<sub>w</sub> — and the line under
the choice works out the other two from whichever is given. Switching carries
the number across when the settings are numbers, so the path does not change;
each of the three is an equation like any other setting. What differs is what
stays put when something else moves: given a<sub>w</sub> or δ, a travel time
that follows a table moves F with it, which is right when the geometry is what
is known; given F, the geometry moves instead.

**The release goes to one place.** It is the flux out of the far end of the
fracture: a single quantity the block works out for itself, so two lines
carrying it would each deliver the whole of it and the model would release
twice what the path let through. Pick the compartment in the panel, or drag
from the dot on the block's right edge; pointing it somewhere new moves the
line that is there. *Read only* takes the line away and leaves the flux
readable as the path's own name in any equation.

The **Discretisation** section is the numerics. Its fields are labelled by
what they choose rather than by the input names the formulation uses —
`PENDEP`, `NF`, `OB` are not symbols anybody reads a report against, and a
panel headed by them reads as a listing of variables. Each name is on its
field's tooltip for anyone cross-checking against SKB's own reports.

| | |
|---|---|
| **Matrix layers laid out** | *matched to diffusion into the rock* (new paths), or *as in SKB's reference implementation* — see below |
| **Depth into the matrix modelled** | `PENDEP` |
| **First layer's thickness** | `PENDEP0`. Left empty it is worked out: for matched layers from the path's own time scales — 3.6 mm in `examples/farfield.json` — and for the reference layers as the thickness that makes them grow by a factor of e, 44 nanometres for a 12.5 m depth in 20 layers |
| **Fracture cells**, **Matrix layers** | `NF` (at least 1) and `NM` (at least 2). A new path has 20 fracture cells and 12 matrix layers; a path whose file has no `NM` has 20 |
| **Water downstream of the path** | `OB`: *the rock goes on past the release point, as in FARF31* (new paths, and this tool's own); or one of the reference implementation's four — infinite dilution, the same concentration as the last cell, linear extrapolation, or quadratic. The stored value is the number the reference uses (4 for the rock going on); the choice is made by what it means |
| **Cells past the release point** | `NB` — extra fracture cells *past* the point the release is read at. Empty works the count out: as many as the rock going on needs, and none for the other four |

### The rock goes on: the outlet new paths have

The analytical far-field models — FARF31's stream tube among them — do not stop
the rock where the release is measured. It goes on, the concentration falls to
zero only infinitely far downstream, and what is released is the whole flux
across the plane at the end of the path, advection and dispersion together.
Water beyond that plane pushes back on it, by dispersion running upstream, and
that is what a finite grid has to say something about.

The reference implementation's four outlets each close the path at the plane
with an assumption about water nobody models. Its default, *the same
concentration as the last cell*, is a closed outlet, and it releases less than
the rock going on would: by 4a/(1+a)² at a frequency where
a = √(1 + 4·T<sub>w</sub>·g/P<sub>e</sub>) — about 3% short at the peak of
`examples/farfield.json`, and far more for a nuclide the path holds back hard.

*The rock goes on* keeps a few cells of the same rock past the plane — each
with its matrix layers, since it is the same rock — reads the release as the
flux across the plane between cell N<sub>F</sub> and the first of them, and
closes the last by linear extrapolation. The push back upstream dies away by a
factor (2·N<sub>F</sub> − P<sub>e</sub>)/(2·N<sub>F</sub> + P<sub>e</sub>) per
cell, so the count is the fewest cells that bring it under a tenth: **5 for 20
cells at P<sub>e</sub> 10**, 10 for 40, none at all where 2·N<sub>F</sub> ≤
P<sub>e</sub> and nothing runs upstream. A Peclet number written as an
equation is taken as 10 for the count, which has to be settled before anything
is worked out; set the count yourself when it is far from that. Measured
against the rock going on for ever, the five cells are within 5×10⁻⁴ in the
logarithm of the transfer function at every frequency — well under what the 20
fracture cells themselves cost.

What those cells hold has already been released, so it is not in the path's
**held** total, and a release drawn into a compartment is not counted twice:
the path and the compartment together hold what went in, less what decayed.
The dispersion comes out right too: a pulse read back off the release gives
P<sub>e</sub> = 10.01 for 20 or 40 cells at P<sub>e</sub> 10, where the
closed outlet gives 11.04 and 11.10.

Against FARF31 (the model of the FARF31 page in this repository, solved in the
Laplace domain), `examples/farfield.json` — its vault's own leaching into the
path, U-238 → U-234 → Th-230 — releases these peaks:

| grid | outlet | states | run | U-238 | U-234 | Th-230 |
|---|---|---|---|---|---|---|
| reference, 20 × 20 | closed | 1,266 | 0.7 s | 1.103 | 1.064 | 1.064 |
| reference, 40 layers from 0.1 mm | closed | 2,466 | 1.7 s | 0.980 | 1.005 | 1.006 |
| reference, 40 layers from 0.1 mm | + 20 extra cells | 4,926 | 3.4 s | 1.007 | 1.001 | 1.001 |
| matched, 20 × 20 | closed | 1,266 | 0.7 s | 0.972 | 1.002 | 1.003 |
| **matched, 20 × 20** | **rock goes on** | **1,581** | **0.9 s** | **0.999** | **0.998** | **0.998** |
| matched, 20 × 12 | rock goes on | 981 | 0.5 s | 0.999 | 0.999 | 0.998 |
| matched, 40 × 12 | rock goes on | 1,956 | 1.0 s | 1.000 | 1.001 | 0.999 |

### Matrix layers matched to diffusion into the rock

All the fracture ever sees of the rock is how much it takes up: the admittance
√(D<sub>e</sub>R<sub>m</sub>s)·tanh(x<sub>0</sub>√(R<sub>m</sub>s/D<sub>e</sub>))
at each frequency s, with R<sub>m</sub> = ε<sub>m</sub> + ρ<sub>m</sub>K<sub>d,m</sub>.
The layers are a ladder of capacities joined by conductances, and how closely
their admittance follows that one over the frequencies a release is made of is
the whole accuracy of the matrix. Two things decide it.

**Where the nodes sit.** With a node at the centre of each layer — the reference
layers — a geometric series takes up a fixed fraction too little: 0.4% at a
ratio of 1.3, 1% at 1.5, 5.8% at e, which is the ratio the reference layers
grow by. An error in what the rock takes up is an error in the exponent of the
release, and it is multiplied by the exponent: the example's peaks come out
6–10% high on the reference layers, and its rising edge twice as high at a
hundredth of the peak. Spacing the nodes by the geometric mean of the layers
they join — the first at d<sub>0</sub>/(1 + √q) from the wall — removes the
bias altogether, leaving a ripple of 10⁻⁷ at a ratio of 1.35 and 10⁻⁵ at 1.5.
It is the interlacing the optimal grids of Ingerman, Druskin and Knizhnerman
have. On the matched layers what is left of the rising edge's error — 12% at
a tenth of the peak — is the fracture cells', not the rock's (see below).

**Where the ladder starts.** It ends at the depth modelled with the whole
capacity in it, so the slowest frequencies are right whatever the layers. It
has to start thin enough for the fastest frequency that still matters, which
is where the path's transfer function has fallen to e⁻²⁵: from there the
first layer is a tenth of the depth diffusion reaches, worked out for every
nuclide on the path — they share the layers, since a daughter grows in cell by
cell — and for one that decays faster than that, at its decay constant. In the
example that is 3.6 mm, growing by 1.44 to 12.5 m in 20 layers, where the
reference layers start at 44 nanometres: the rate ratio across the rock falls
from 10¹⁶ to about 10³. Doubled to 40 layers, the reference ones start at
10⁻¹⁷ m and stall the solver at its step limit; the matched ones run the
example in four seconds.

**Laid out once per run.** The layers are worked out from the path's settings at
the first instant of a run and held to its end, for every realisation afresh:
the layers are where the matrix's inventory is, and a layout that followed a
travel time moving over a glacial cycle would carry one layer's inventory into
another's geometry. The reference layers are the ones that follow their settings.

The matched layers can take a first thickness of their own, like the reference
ones; the node spacing is theirs either way.

**When they grow coarse.** A nuclide that decays fast sizes the first layer by
its own decay, and the layers then have to reach the depth modelled from there
in as many layers as the path has. On the U-238 chain of TR-19-06, Po-210's
half-life of 0.38 years puts the first layer at 4.7 µm, and twelve layers to
4.5 m grow by 3.4 each: coarse at depth, where U-238 spends most of a long run,
and the chain's releases come out 4% off. Twenty layers grow by 2.0, and are
within 0.2%. Where a path's matched layers grow by more than 2.5 from one to the
next, it is warned about on the block, in its settings and in the strip — *at
the start of a run* as soon as the model has been built, and *after the last
run* with the run, and in its log — with how many layers would keep the growth
to 2. More layers is the cure, or a first thickness given outright. The
reference layers grow by e as a rule, and are not warned about.

### Paths that say nothing of these choices

A path whose file says nothing of the outlet and the layers means the reference
implementation's: it opens with the closed outlet, unless it says otherwise, and
the reference layers, written into the block, so that a validated model gives the
numbers it was validated with. Change either in its panel to have the ones a new
path gets.

### The grid disperses on its own

First-order upwinding spreads a front whether or not it is asked to: each cell
adds `v·Δx/2`, which over `NF` cells is the same as a Peclet number of
**2·NF**. So the dispersion the model *adds* is the difference between what was
asked for and what the grid already does — `d_f = adv_f·(NF/Pe − ½)` in
`coefficients`, zero exactly where 2·NF = P<sub>e</sub>. **Five fracture cells
are P<sub>e</sub> = 10.**

Three cases, and the panel warns about the third:

| | |
|---|---|
| 2·NF > P<sub>e</sub> | the grid is finer than needed; the difference is added explicitly and the total is the P<sub>e</sub> asked for, at more states |
| 2·NF = P<sub>e</sub> | the grid's own dispersion *is* the answer. Nothing is added — the cheapest grid that gets it right |
| 2·NF < P<sub>e</sub> | the correction would have to be negative to sharpen the front back up, and `max(0, …)` clamps it away. The path disperses as if P<sub>e</sub> were `2·NF`, more spread than the setting says, and no number in the model reads it off — so the panel says so |

Measured rather than asserted, by pushing a pulse through a non-sorbing,
non-diffusing path and reading the Peclet number back off the spread of the
breakthrough (σ²/t̄² = 2/P<sub>e</sub>), with P<sub>e</sub> set to 10:

| NF | measured P<sub>e</sub>, rock goes on | closed outlet | |
|---|---|---|---|
| 3 | 6.01 | 6.01 | clamped — `2·NF` |
| 4 | 8.00 | 8.00 | clamped — `2·NF` |
| **5** | **10.00** | **10.00** | the boundary: the grid alone gives the P<sub>e</sub> asked for, and nothing runs upstream to feel the outlet |
| 20 | 10.01 | 11.04 | corrected; the closed outlet's residue is its own, 2(1 − e<sup>−P<sub>e</sub></sup>)/P<sub>e</sub>² in σ²/t̄² |
| 40 | 10.01 | 11.10 | |

Above the floor the fracture is a central scheme, second order in the cell
length, and its first two moments — the travel time and the spread — are the
continuous path's exactly. What it cannot do is follow a front the path
sharpens hard: the error in the logarithm of the transfer function grows with
the cube of how strongly the path attenuates and falls as 1/N<sub>F</sub>². In
the example the peaks are within 0.3% of FARF31 at 20 cells and the rising edge
within 12% down to a tenth of the peak (3% at 40 cells). A made-up radium that
the path attenuates by e⁻²⁶ at its steady state comes out ten times too high
at 20 cells, twice at 40, 20% at 80 and 6% at 160 — a release that small is
arithmetic dust beside the others, but when such a nuclide matters, it is the
fracture cells that decide it, not the matrix layers: doubling those changes
nothing.

The layers are a geometric series adding up to exactly PENDEP, because the
concentration gradient is steepest at the fracture wall and all but flat at
depth. A first layer thicker than PENDEP/NM cannot add up to it — the layers
grow with depth — and the block says so rather than modelling a shallower rock
than you asked for.

### What it reports

- **`<name>`** — the release out of the far end, per unit time. This is the
  block's value, so equations read it and the chart draws it.
- **`<name> held`** — the total inventory the path is holding, per nuclide. The
  other half of a mass balance, since the release is only what is leaving.
- **`<name>.F3`, `<name>.M3_1`** — every cell, when **Report every cell** is
  on: the third fracture cell, and the first matrix layer behind it. A 20 × 20
  path over ten nuclides is 4,200 series, which is not a list anyone can read,
  so it is off until it is wanted: it is how one cell is charted against
  time. The profile down the fracture and into the rock at one time needs none
  of it: a **Profile** part of an app draws it from any run, see
  [A profile on an app](#a-profile-on-an-app).

A path starts empty. There is no way to write an initial inventory for one —
it would need a value per cell per nuclide, and a cell is numerics rather than
a place in the model. A path is a route, not a store: what travels it arrives
through its inlet.

### Two things worth knowing

**Extra outflow cells read inside the path** — under the reference
implementation's four outlets. With NB > 0 the reading is taken between cell NF
and the first extra one, so the mass it reports is still in the model.
Delivering it to a compartment as well counts it twice, and the panel says so.
Under *the rock goes on* the same cells are rock downstream of the release
point, what they hold has been released, and a release delivered anywhere is
counted once.

**A quadratic outflow can read backwards.** `C_out = 3C_n − 3C_{n−1} + C_{n−2}`
extrapolates past the last cell, and before the front arrives that is negative:
for a moment the flux it reads runs the wrong way. Charted, that is a known
artefact of the extrapolation. Delivered into a compartment that *cannot go
negative* it is a deadlock — the constraint holds the compartment at zero while the
equation pushes it below — and the solver stops rather than integrating
something untrue. The panel warns about that combination; use a linear outflow,
or turn the constraint off on that compartment.

### Cost

A 20 × 20 path is 420 states per nuclide, and 525 with the five cells of rock
past the release point, so three nuclides is 1,575 — usually most of the state
vector. It is solved *with* the rest of the model, in one system, which is the
point: the release feeds a biosphere model that feeds back into nothing, and
the solver sees all of it at once. `examples/farfield.json` is 1,581 states and
takes about a second.

A path is stiff — the fastest matrix layer exchanges far faster than the water
moves — so use ndf or the SciPy BDF. df/dy is generated analytically and
factorised sparsely, which is what makes that affordable. The matched layers
are much the gentler: the example's first layer is 3.6 mm beside a 3.8 m one, a
rate ratio of about 10³, where the reference layers put 44 nanometres beside
7 metres, 10¹⁶, and twice as many of them stall the solver at its step limit.

### Worked out semi-analytically

**Worked out** in the panel chooses how the path is solved. *On cells* is
everything above. *Semi-analytically* solves the same path — advection and
dispersion along the fracture, sorption on its coating, diffusion into a matrix
of the depth given and sorption there, decay and ingrowth along the model's
chains, branches included — exactly, the way FARF31 does: in the Laplace
domain, where the whole path is one transfer matrix. From it the block works
out, once at the start of the run, the path's **unit responses**: how much of
each nuclide comes out of the far end, at every time, after a unit of each
nuclide goes in at t = 0. During the run the release is what has flowed in so
far convolved with those responses, evaluated at every step the solver takes;
nothing is discretised, so there is nothing to refine.

What is left in the state vector is **what the path holds**, one state per
nuclide: it gains what flows in and loses what is released and what decays,
so `<name> held` is reported as on cells, and the mass balance closes the same
way. The release is still the block's value, drawn into a compartment or read
by an equation.

**When to use it.** When the path's settings are numbers — or parameters,
drawn afresh for each realisation — it is exact and cheap: `examples/farfield.json`
worked out semi-analytically is 9 states instead of 1,581.

| | states | steps | run |
|---|---|---|---|
| on cells, 20 × 20, the rock going on | 1,581 | 3,776 | 0.9 s |
| semi-analytically | 9 | 1,534 | 0.2 s |
| on cells, steps of at most 100 years | 1,581 | 12,318 | 1.8 s |
| semi-analytically, steps of at most 100 years | 9 | 10,354 | 0.8 s |
| on cells, steps of at most 10 years | 1,581 | 101,734 | 12 s |
| semi-analytically, steps of at most 10 years | 9 | 100,163 | 7 s |

The vault in that example leaches at a constant rate, so what enters the path
is a sum of exponentials and the release can be worked out independently, by
quadrature over the responses: the run agrees with it to 2 parts in 10⁸.
FARF31's own output for the same case differs from both by up to a part in a
thousand above a hundredth of the peak — its handling of the input, not the
path. On cells, the matched 20 × 20 grid is within 0.2% at the peaks and
further off on the rising edge.

**What it cannot do**, and says so by name before a run:

- **Settings that change during the run.** The responses are worked out once,
  from the settings at the first instant. A travel time that reads the clock,
  a lookup table over time, or a compartment is refused, naming the setting;
  work the path out on cells, which reads its settings as they change.
- **Anything but the rock going on.** The outlet is the one the exact solution
  has: dispersion carries on past the release point. The four closed outlets
  and the cells past the release point belong to the cells.
- **No cells, so no cell report.** *Report every cell* is not offered; the
  total held is.
- **At most 16 nuclides linked by decay** from any one source nuclide to any
  one daughter: the transfer matrix is worked out for each such group.
- **A nuclide that does not diffuse into the matrix** (D<sub>e</sub> = 0)
  cannot be linked by decay to one that does: give it a small D<sub>e</sub>.
- **An inflow that reads the path's own release** at the same instant, with no
  compartment between: the release is worked out from what flows in, so the
  two cannot be worked out one after the other.
- **Split runs and dy/dp.** The release is a convolution over the whole run so
  far, which neither can carry: both say so and run nothing.

A probabilistic run works each realisation's responses out from its own drawn
settings; realisations that draw the same path share them. Events and jumps
elsewhere in the model are fine — the history of what flowed in is carried
across every restart.

**Plug flow and a matrix without end** are the limits P<sub>e</sub> → ∞ and a
depth → ∞, and are written `1/0`. Under plug flow nothing arrives before the
delay T<sub>w</sub>·R<sub>f</sub>, and where the matrix takes up almost nothing
most of a pulse arrives within a hair of it: that part is kept as a point mass
at the delay and released from the recorded inflow. A very large finite Peclet
number is not the same thing to this method: see below.

**Every unit response is held to its mass balance** — its integral against
what leaves the path by its last time, which is T(0) unless the response runs
on past the end of the run. One that misses is worked out again, from earlier
and on a grid twice as fine; one that misses even so is said, in the run log, in
the problems strip, on the block and in its settings, and the release worked
out from it is not to be relied on. In one made-up case with a front far
sharper than the rest of the response (T<sub>w</sub> 100 years, F 20 years/m, a
matrix 1 m deep that holds almost nothing), P<sub>e</sub> 10⁴, 10⁵ and 10⁶ held
their balance to a part in 10¹⁰, each in under a second; 10⁷ and 10⁸ held it
too, but took about a minute.

## Waste packages: the source term with its barriers

A repository's inventory does not start in the water. It starts inside
packages — canisters, drums, concrete moulds — and reaches the near field only
as those fail and the waste form inside them dissolves. **Waste packages** is
that as one block: add it from the canvas menu (or `waste_packages` in the file), give it the inventory, say how
the packages fail, and send its release to a compartment: drag from its right edge, or right-click it and pick the
compartment under **Release to ▸**. Nothing flows into it, and its release is not delivered straight into a
far-field pathway: put a compartment between.

| Setting | What it is |
|---|---|
| **Inventory** (per nuclide) | What the packages hold at the start — the total over all of them, in the model's inventory unit |
| **Instant release fraction** (per nuclide) | The share of a failed package's inventory that is in the water at once — the gap and grain-boundary inventory of spent fuel, the part that is not bound in the matrix. The rest waits for the matrix |
| **Packages fail** | *never* · *all at one time* · *evenly over a window* · *at a constant rate* · *Weibull* — with only the settings that way reads shown: a time, a window, a start and a rate, or a start, a scale and a shape |
| **Matrix degradation rate** (per index) | The fraction of the exposed waste form dissolving per unit time, which carries everything bound in it out **congruently** — every nuclide in proportion to what the matrix holds. One number serves every index; where the block is indexed by more than the nuclides — a waste type, say, with fuel and metal parts dissolving at very different rates — each index can have its own, under **Values per index** or from an indexed parameter. A rate per nuclide is allowed too, and makes the release incongruent |
| **Packages** | How many the block stands for; for the reader |
| **Handle decay and ingrowth** | On by default: the chain runs inside the packages too, so a daughter grown in inside an intact canister is there to be released when it fails |

**When the packages fail is usually uncertain**, and each of these settings
carries a **±** button that gives it a distribution — see
[A spread on something that is not a parameter](#a-spread-on-something-that-is-not-a-parameter).
*Packages fail* itself does not: Weibull and the constant rate are already
distributions, over the packages.

Behind the block are two inventories per nuclide, *intact* and *exposed*,
which the solver integrates with everything else and which appear as series
(`Canisters intact [Cs-137]`, `Canisters exposed [Cs-137]`); the block's own
value is the **release** — `Canisters [Cs-137]` in the picker and in any
equation — which is what the line drawn out of it carries:

```
intact   dP/dt = −h(t)·P              + decay and ingrowth
exposed  dM/dt = +h(t)·P·(1 − irf) − d(t)·M   + decay and ingrowth
release  R(t)  =  h(t)·P·irf       + d(t)·M
```

`h(t)` is the failure *hazard* — the fraction of the still-intact packages
failing per unit time — which is how a failure distribution multiplies an
inventory that is also decaying. Each way of failing has a closed form for it:
1/(t_to − t) for the window (so the fraction failed rises in a straight line),
a constant for the constant rate, `(k/η)((t − t₀)/η)^(k−1)` for the Weibull
(rising with age above a shape of 1, the corrosion form). **All at one time**
is not a rate at all: at that time the intact inventory moves to the exposed
waste form and the instant-release part goes straight into the release target,
as a jump between two segments of the integration. The times a block names are
corners the solver lands on exactly, without being written into the switch
times as well.

What is not in the block is solubility. The release goes into an ordinary
near-field compartment and the limit sits on the transfer out of it,
as an [availability](#when-only-part-of-an-inventory-can-move) —
with the molar sharing an element's isotopes need — where it can be seen and
where erosion can ignore it. With the mass-balance audit on, the inventories
inside the packages are counted with the compartments, so a release into the
near field is a move and a release drawn to nowhere is counted as *out*. The
analytic Jacobian covers the block: the release is differentiated through both
inventories, and through the instant-release fraction and the degradation rate
when those follow the state. Only a *failure* setting that follows the state —
a window that closes when a compartment fills — makes it decline, and then the
run says so and differences instead.

`examples/waste-packages.json` is 4,500 canisters failing by a Weibull after
year 1,000 into a near field, a geosphere and a biosphere; switch the audit on
under SIMULATION to watch the bookkeeping close.

## Events

An assessment is not only slow processes. An earthquake breaches canisters; a
glacier scrapes the soil off a landscape object; a well is drilled through the
repository. **Event** (canvas menu → *Other blocks*; `events`
in the file) is something that happens to the model at an instant:

| | |
|---|---|
| **Happens** | *at a time* — an equation that comes to a number before the run, so a parameter with a distribution draws it per realisation — or *at random, at a rate*, a Poisson process between **From** and **Until** (the whole run when blank) — or *when a trigger fires*, every time the **Trigger** it names crosses (see [Blocks that remember](#blocks-that-remember)) |
| **Does** | any number of actions, each a share of something: **fail a share of the packages in** a waste-package block (their inventory moves to the exposed waste form, the instant-release part goes wherever the block's release goes), or **move a share of** a compartment to another compartment or out of the model |
| **Draw the occurrences** | on by default: each probabilistic realisation draws its own occurrence times. Off, every realisation keeps the expected-value form below |

Its own value is the **number of occurrences so far**, charted under the
block's name — and there are two readings of a random event, both right. **A
deterministic run has no dice**: a Poisson event at rate λ that fails a share *f*
is read in its *expected-value* form, a hazard *f·λ* added to the waste block's
own, a first-order transfer *f·λ* for a move, and the count is ∫λ dt over the
window. **A probabilistic realisation samples**: its occurrence times come from
a stream keyed by the run's seed, the block's name and the realisation's
number — so a replay reproduces them and two events are independent — and the
actions are applied as jumps at those times with the expected-value terms
switched off, so nothing is counted twice; the count is then a staircase. A
timed event is a jump in both. A model whose only randomness is such an event
can still be run probabilistically; a tornado swings parameters and never
draws events.

The actions act in the order they are listed, each on what the one before
left, and so do events due at the same instant, in the order the model lists
them: moving half of a compartment and then half of it again leaves a quarter.

Each occurrence is a corner the solver lands on, and the jump is applied to the
state between two segments, so the row *at* the corner is the state before it.
With the mass-balance audit on, a move into another compartment is a move and a
move out of the model is counted *out*. The analytic Jacobian covers the block;
a rate or a window that follows the state declines it.

**An event a trigger sets off** happens wherever the crossing falls, which
nobody knows before the run: a lake that has filled in with sediment empties
into the soil the moment its volume comes down to nothing, whenever that turns
out to be. The solver stops at the crossing, as it does for every trigger, the
actions are applied to the state there, and the run goes on from what they
leave — so here too the row *at* the crossing is the state before it, and the
shares are read as they stand at that instant. A trigger with an index list,
named whole, sets the event off when any of its indices fires, once however
many fire together; named with an index, `Gone[Cs-137]`, only that index
does. There are no dice in a crossing, so it is a jump in a deterministic run
and in every realisation alike, and the count steps by one each time. A
model with one is not given a local sensitivity analysis, any more than one
with a timed jump: after the jump, dy/dp depends on how the crossing moves
with the parameters, which the sensitivity equations do not carry.

`examples/waste-packages.json` has an earthquake that fails 5 % of the canisters
at 2 × 10⁻⁵ a year and a glaciation at 100,000 years that strips 80 % of the
biosphere: run it, then run it probabilistically and compare the staircase of
`Quake` with its expected line.

## Models with no compartments

Not every model integrates anything. A great many real projects — 15 of the
71 tested here — have **no compartments at all**: they take a release
computed elsewhere, or a measured series, and work out a concentration and a
dose from it. There is nothing to solve, so nothing is solved: the blocks are
evaluated over the output grid, in dependency order, with the same clock a
solved model would see.

```json
{
  "simulation": { "start_time": 0, "end_time": 12000, "output_points": 300 },
  "lookups":     [{ "name": "Release", "points": [[0, 0], [6000, 4e6]] }],
  "parameters":  [{ "name": "Dilution", "value": 5e5 }],
  "expressions": [{ "name": "Conc", "equation": "Release / Dilution" }]
}
```

Everything the algebraic side can do still works — index lists, lookup tables,
reductions, sub-systems, `time()` — because it is the same generated function,
called on a grid instead of by a solver. What is absent is absent honestly: the
footer says **evaluated · no compartments — algebraic blocks only** rather than
naming a solver, and reports no step count and no Jacobian, since none of the
three exists. `Results.stats.integrated` is `false`.

**A model with neither compartments nor expressions runs too**, and so does one
with nothing in it at all. An empty chart may look like a fault in the program,
but refusing it would make emptying a model, or starting one from nothing, a
fault in the *file*, which is worse. So the
run produces the time grid and whatever constants the model carries, the footer
says **evaluated · nothing to work out — the output grid only**, and the Chart
and Table tabs say what is missing and offer the Build view. An empty diagram
says it too, with a button that adds the first compartment.

## A distribution on a parameter

A parameter in a real assessment is rarely just a number. It is a number *and*
the distribution it was drawn from, and a model keeps both — per index, because
a sorption coefficient has one distribution per nuclide per material, not one
for the block. model B carries 644 of them; of the 302 model files
tested against, 112 have at least one.

**Every parameter can have one**, whether or not it is indexed, and there are two
ways to it. In the block's settings it is a **Distribution** row under the value.
On the **Inputs** tab it is the *Distribution* column, a row per parameter and per
index, which says what is there and opens the editor when it is pressed. Either is
the whole story for a parameter with no index list.

An indexed parameter has the same row — labelled **Distribution (default)** —
*and* a **distribution** column in its per-index grid. The two work the way the
values above them do: the row is what every index uses, and a cell overrides it
for that index alone. A cell showing the default in grey is inheriting it; one
in ordinary ink has its own. Clicking either opens the editor, and the `×` at
the end of a row clears the override and puts the index back on the default. In the
editor of one index, **Use the parameter’s own** takes away its distribution and
leaves its value.

A cell says what is there — *"Log-triangular: min 0.7, max 20, mode 3"* — and
the full text is in its tooltip when the column is too narrow for it.

**The chart is the point of the editor.** Three numbers are not a shape until
they are drawn, and the mistakes they invite are invisible on a form and
obvious on a curve: a most-likely value outside the range, a truncation that
removes nearly all the probability, a geometric standard deviation of 1.05
where 5 was meant. The curve is redrawn as you type. A log-scaled kind gets a
logarithmic axis with a labelled tick per decade and unlabelled ones between
them, at 2 to 9 times each power of ten where there is room, because a
log-triangular over five decades drawn on a linear axis is a spike beside a
flat line and tells you nothing. On that axis the height is the density of the
logarithm, so a log-normal is a symmetric bell centred on its median, a
log-triangular is a triangle peaking at its most likely value, and a
log-uniform is flat.

The parameter's own value — the one a deterministic run uses — is the dashed
line across the chart, with its number above it, wherever it falls inside the
curve. Where it falls outside, there is no line and a note under the chart says
so instead.

Eleven shapes: the nine the corpus uses, and skbrnt's two double triangulars:

| | |
|---|---|
| **Uniform** | every value between the ends equally likely |
| **Triangular** | a rise to the most likely value and a fall away from it |
| **Double-triangular** | two triangles meeting at the most likely value, each holding half the probability — so that value is the median too. skbrnt's `dtriang`, which SKB's SFK data uses for release fractions; its density steps at the mode unless the mode is the middle of the range |
| **Normal** | the bell curve |
| **Log-uniform** | uniform in the logarithm — every decade equally likely |
| **Log-triangular** | a triangle in the logarithm, and the commonest here by far |
| **Log-double-triangular** | the same in the logarithm: skbrnt's `logdt`, which SKB's SFK data uses for diffusivities |
| **Log-normal (geometric)** | a geometric mean and a geometric SD: "a factor of three either way" |
| **Log-normal (mean, SD)** | the same curve from the ordinary mean and standard deviation |
| **Log-normal (two quantiles)** | fitted through two points you know — "5% below this, 95% below that". The two shares are typed as 0.05 and 0.95 or as 5 and 95: where either is more than 1, both are in percent |
| **List of values** | not a curve but values sampled elsewhere, one per realisation |

An entry of a list that is not a number — an empty one, or a word — gives its
realisation the value the realisation before it had: the last number drawn
before it, or the parameter's own value where there was none. The realisation
is run with that value and records it, however the run is shared out among
cores, and a replay of it uses it too. The list of problems says how many such entries
there are.

**A list has percentiles as a curve has.** A probabilistic run takes the values as
they stand, in order or at random. What asks an input for a percentile — a tornado's
5th and 95th, the points of a global sensitivity design, the ends a sweep begins with —
reads the list by size, whatever order it is written in: the 5th percentile of a list of
a thousand is the fiftieth from below.

Any curve can be **truncated** above, below or both. Truncation cuts the
drawing as well as the density and what is left is scaled back up, so the chart
shows the distribution you would actually sample rather than the one you
started from. A list of values is drawn as it stands: take the values that are
not wanted out of it instead.

Two things the editor will tell you that nothing else would. A shape that
cannot exist — *"The most likely value is above the maximum"* — and, more
usefully, a parameter whose own value sits outside its own distribution: a
deterministic run uses that value and a probabilistic one would never draw it,
which is the sort of disagreement that survives a long time unnoticed.

Distributions are read from imported files, kept on the model, shown, editable
and written back in the same spelling — `logt(min=0.7,max=20,mode=3)` — so a
model that arrives with 644 of them leaves with 644 of them. A deterministic run
ignores them and uses the value beside each; the next section is what they are
for.

### A spread on something that is not a parameter

Plenty of the numbers that matter are not parameters. When the packages fail,
how fast the waste form dissolves, how often an event happens, how long the
water takes to travel a far-field path, what a compartment starts with — each of
those is a setting on its own block, and a setting is an equation with nowhere
to keep a distribution.

So every one of those settings has a **±** button beside its box. Press it and
you get the same distribution editor; save a distribution and the setting
becomes a parameter of its own, carrying the value it had, with the setting
pointing at it by name:

```
Weibull scale   [ 20000            ] ±        →    Weibull scale   [ Canisters_fail_scale ] ±
                                                   Uniform: min 5000, max 40000,
                                                   sampled as Canisters_fail_scale.
```

That is the whole mechanism, and it is deliberate: afterwards there is nothing
unusual about the model. The spread is on an ordinary parameter, so it appears
in the **Probabilistic…** dialog, in *What drove the spread*, in the tornado
and in `dy/dp` immediately — and the bar in the tornado plot has a name on it,
which is what makes the plot readable.

The button is filled in when a spread is set, and opening it again edits that
distribution rather than making a second one. Clearing the distribution puts the
value back in the box and removes the parameter, unless something else has come
to read it — a parameter you wired up yourself is yours.

**A setting has to be a number, or a reference to one parameter.** `2 *
canister_life` is arithmetic over something that may already be uncertain, and
replacing it with a parameter would throw the arithmetic away; the button says
so rather than doing it. Give the quantity a parameter of its own first and put
the spread on that.

**The mode selectors have no ±**, and that is not an oversight. *Packages fail:
Weibull* and *Happens: at random, at a rate* are already distributions — over
the packages, and over the occurrences within one run. They are choices rather
than numbers, and a second distribution on top of one would be a different
quantity than anyone means. The settings underneath them — the scale, the shape,
the rate, the start — are numbers, and they all take one.

## A probabilistic run

Give the parameters distributions and the model can be integrated once per
**realisation**, drawing a value for each of them every time. What comes back
is not a curve but a band: at every output time, where the outcomes were.

**Analyse ▾ → Probabilistic…** opens it, and so does the button on the row
*Uncertainty* of the Simulation section. It waits until something in the model
has a distribution, because a thousand runs of a model with none is a thousand
identical answers.

**To see it work, open `examples/biosphere.json`.** Fifteen of its parameters
carry distributions: the four leach rates and the four sorption coefficients
log-triangular a factor of ten either way, the geosphere and soil rates the
same, the well and intake figures triangular, the soil density normal. The
ICRP dose coefficients are deliberately left fixed, because that is how an
assessment treats them — a model where *everything* is distributed would
misrepresent the method. Run it once, then **Probabilistic…**, and at a million
years the leach rate turns out to explain almost the whole spread with a rank
correlation of −1.00: a faster release emptied the repository earlier, so less
of it is left to arrive now.

**It uses the machine's cores.** A thousand realisations are a thousand
independent integrations, and they are shared over as many workers as there are
cores, less one — that one is left for the interface, so the page keeps
answering while it runs. The footer says how many cores the run is on beside
the progress bar, from the moment it starts building — hover it for why, when
that is fewer than you asked for — the notice at the end says it again, and the
estimate before it starts is divided by them.

**And as many as the memory has room for.** Each worker holds a whole
realisation while it solves it — the model's states at every output time, and
the factors of its Jacobian — and every worker of a tab shares the tab's
memory. An assessment of 315,000 states reported at 428 times is about three
gigabytes a worker, so a sample of it runs on two at once however many cores
there are; the footer says so. A realisation the browser has no memory for
fails like any other, and the pictures of the spread and the notice at the end
say how many did and why.

**Or one at a time, each in its parts.** Where the memory holds the run to
fewer workers than the machine has cores, and the model falls apart into
independent parts as a run of it does (*Solving a model in parts*), the
realisations are solved one after another instead, each in its parts at once,
on up to four cores. Each core builds its share of the model once, for the
whole run, and keeps it, so the memory holds one realisation and the parts
rather than several realisations, and each realisation takes about what a run
of the model takes. The few workers the memory has room for are slower than
their count suggests, since they share the tab's memory and its room for
compiled code: on the assessment above, ten realisations took 9.7 minutes
from the press to the last, against 27.6 on the two workers the memory had
room for, on the same machine at the same time. The footer says *4 cores*,
and hovering it, that each run is split over them; the notice at the end says
*each split over 4 cores*.
**Split into parts** decides it as it decides a run: *never* never, *always*
wherever the memory holds the pool back, and *auto* where a run of the model
would be split too. The draws are those of the run solved whole, and the
numbers agree with it to within the tolerance, not to the last digit, as a
split run's do. A realisation one of whose parts fails is counted as any that
fails; parts that do not add up are solved on the pool after all. A tornado,
a sensitivity design and a parameter sweep are solved the same way.

**It says how long it has left.** Beside the percentage is the count of
realisations in — `15% · 1 234 of 8 150` — and in the clock, once the run has
gone a hundredth of the way, the time left:
`started 14:32:05 · 3 min 05 s · about 12 min left`. The percentage counts the
part done of the realisations being solved as well as those in, so the bar
moves while a realisation of minutes is solved. The pace is that of the
percentage since the first report, not since the press of Run, since building
the model and starting the cores is paid once and would make the early
estimates far too long; and a batch of cores finishing together is no pace of
its own. Between reports the estimate counts down. Hover the
clock for the time of day the run is expected to finish. Once every realisation
is in, the clock says *all in, finishing* while they are put together, which on a
large sample takes seconds of its own and is not in the estimate. The tornado,
the sensitivity designs and a sweep are estimated the same way. It is an estimate: it
improves as the run goes on, and a model whose realisations differ widely in
cost, or a machine busy with something else, can still surprise it near the end.

A script has the same on a line of its own, `progress=True` in the Python
package's `run_probabilistic` (`progress=true` in the Julia package's),
`--progress` for `kompartment-cpp`:
`Probabilistic run [#########---------------] 380/1000 realisations  38%  0:41, about 1:07 left`,
on standard error, redrawn in place in a terminal and written as a line per
tenth of the way to a file or a pipe.

**Cores** in the dialog sets the number yourself: *auto*, which says what it
comes to, or any number from 1 to the cores the machine has. A number is used
as it stands — fewer to keep the machine free for something else, or all of
them, the one auto leaves for the page included — bounded by the number of
realisations and by the memory. It is remembered in this browser rather than in the model, since
it is a fact about the machine and changes no number, and the tornado, the
sensitivity designs and a sweep use it too.

The answer does not depend on how many cores there are: the same model with the
same seed gives *identical* numbers on one core and on sixteen, to the last
bit. That is not a happy accident. Latin hypercube sampling is a statement
about the whole set of realisations, so every worker draws the entire design
from the seed and integrates only the ones that are its own, and the results are
put back in realisation order rather than in the order they arrive. There is a
test.

Two cases run on one thread instead, and both are deliberate: a browser that
will not let a worker start workers (Safari before 16.4), whatever **Cores**
says; and, on *auto*, a model whose *build* dwarfs its solve — every worker
builds the model for itself, so a handful of realisations of a model that takes
a minute to build is slower on eight cores than on one. `?workers=1` in the address forces the single-threaded
path, and `?workers=4` caps it, which is the way to measure what it is worth on
your own machine and to leave room for other work.

**It says what it will cost before it starts.** How many values will be drawn
and from what, how many realisations of how many series, how much memory the
result takes, and — measured from the run you have already done, not guessed —
roughly how long it will take. An imported assessment says 1,000 realisations
and takes 50 seconds for one integration, which is fourteen hours; that is
worth knowing before pressing anything rather than after. A result that will
not fit is refused rather than attempted.

**The numbers come from the model**: how many realisations, how they are
sampled and the seed are kept with it, and an imported model arrives with its
own (see [Importing Ecolego projects](#importing-ecolego-projects)). Reading
them does *not* make **Run** probabilistic: Run stays the
deterministic run, and a probabilistic one is started from
its own dialog.

**Keep only the endpoints, and where those are decided.** Holding every series
of every realisation is what makes a probabilistic run expensive — an imported
assessment can be 831,314 series — and an assessment already knows which forty
blocks it is about. That list is the model's **endpoints**, and the tick box in
this dialog is whether to keep those and nothing else.

**Choose blocks…** beside it is where the list itself is set: two trees, the
blocks the run would produce on the left and the endpoints on the right, each
with a search box — see [Choosing endpoints](#choosing-endpoints). A block
brings every index of it — move `Dose` across and all four nuclides of it are
kept — because picking series one at a time is not a thing a dialog can offer.
**Done** saves the choice with the model, so it travels with the project file
and the next run starts where the last one left off. An imported `.eco` arrives
with its own list, which is what the dialog opens on. It is only a choice:
nothing is written to a file there, and **Save…** writes the result once the
run has been made.

The same list is in **Save → Model with results**.

**How much a sample holds, and past a gigabyte.** What the run keeps is every
realisation of every kept series at every output time — the solves themselves
are thrown away as each realisation finishes — and the dialog says what that
comes to before anything runs. Five blocks on a 30-nuclide list are 150 series,
and 10,000 realisations of those at 300 times is 3.4 GB in double precision. So
a sample that would not fit in a gigabyte is **held as float32**: half the size,
and seven significant figures, which is what the realisation files are written
in anyway and far finer than a sample resolves — a percentile read off ten
thousand realisations is uncertain in its second figure, not its seventh.
Everything that reads the sample works in double. A sample that fits keeps
double, so it stays bit for bit what it was.

Past a gigabyte even as float32, the dialog asks: that is more than every
machine can give a tab. On a computer with plenty of memory — 16 GB or more —
it runs; on one without, the browser may close the tab partway through, and the
run with it. Tick the box to go ahead, up to 4 GB; past that the run is
refused, and fewer series or fewer realisations are the way. With several cores
the workers' slices are put together one series at a time and let go as they
are copied, so the sample is never held twice.

On an engine on this machine the engine holds the realisations, not the tab,
so the limits are the machine's memory rather than a tab's: a sample is held in
double, and runs without asking, while it fits in an eighth of the memory, and
past that the dialog asks, up to half of it — 8 GB and 32 GB on a computer with
64 GB, and never less than the tab's gigabyte and four. The dialog says which
engine holds it and how much memory the machine has.

A script sizes a sample itself, the tab's gigabyte and four unless it says
otherwise: `large`, `most_bytes` and `asked_bytes` of `run_probabilistic` in the
Python and Julia packages, and `--large`, `--most-bytes` and `--asked-bytes`
for `kompartment-cpp` — `--large --asked-bytes 16G` holds up to 16 GB, as
float32 past the gigabyte.

**A parameter is not an endpoint, and the ones that vary are always kept.** A
parameter is a constant: one number in an ordinary run, and in a probabilistic
one the number each realisation drew. So the picker does not offer parameters,
and a parameter named in an imported list is skipped. The list itself is left
as the file had it. An imported list often names dozens of them, and every one
would have been a flat line held once per realisation at every output time.
Instead every parameter the run varies is kept whatever the list says, as the
value each realisation drew. It is drawn as a band on the chart (flat, since it
does not change with time) and as a histogram in the distribution view. It is
also a column in the Table, an axis for a scatter against an endpoint, a matrix
in **Save → Realisations**, and something a category can be written on. The
dialog says how many there are. A parameter that does not vary is the same
number in every realisation, which the ordinary run already shows. The varied
ones cost next to nothing: a thousand realisations of a thousand varied values
is 8 MB, where the same held as curves over 400 output times would be over
three gigabytes.

**A lookup table is an input in the same way.** It is not an endpoint, and its
curve is not held per realisation. Each point of it that carries a spread is
kept instead, as the value drawn there. That point is a series of its own, with
the time it sits at as one more index: `SRF [@0]` and `SRF [@8700]` for the
table `SRF` at years 0 and 8,700, and `SRF [Cs-137, @8700]` for an indexed
one. In the ordinary run each is the value the model holds. After a sample each
has the spread of what was drawn, and the chart's index filter offers the
times under **Time point**. Between the points the curve is interpolated in
every realisation as always, so an expression that reads the table is where to
look for it over time.

**What will be sampled** lists every input that is drawn: the parameters and
table points, and every disruptive event at random, whose occurrences are
drawn for each realisation. It also lists what is a distribution without being
drawn: a waste package's way of failing. A Weibull in a block's *Packages fail*
is a spread over the packages within one run, not over realisations. Every
realisation follows its expected curve, the fraction failed by each time, and
the list says so rather than leaving it to be looked for. To vary a failure
law between realisations, give its scale or shape a spread of its own: that
makes it a parameter, drawn like any other.

**An input may have a distribution and keep its value all the same.** One whose
numbers are not filled in has nothing to draw from, nor has one of a kind there
is not or whose numbers describe none. The window says how many values that is
and which, since the spread of the results is without them. Where nothing at all
varies it cannot be run: every realisation would be the same.

**Which blocks the sample holds.** After a probabilistic run the tree in the
left panel marks what the sample holds:

- a band beside an endpoint it kept;
- a bell beside a parameter it varied;
- a dot on every sub-system holding one of them.

Each marked row also has a bar down its edge. The chart's chips and the Table's
column heads wear the same marks. **Probabilistic** in the search line above the
tree shows only the marked blocks. The same chip in the chart's filter lists only
the lines the sample holds, with a count. It is the quickest way to the lines
that will be drawn as a spread rather than as a single curve. The marks and both
chips go with the sample: discard it, or run the model again after an edit, and
they are gone.

**It needs no run.** The blocks it offers come from the model — what a run
*would* report is a function of the layout, and the layout exists as soon as
the model builds. That is the point: deciding what a run should keep is
something to do before it has kept 831,314 series, not after. The cost line in
the probabilistic dialog follows from the same list, so it prices the run
before the run.

**A run is a function of its seed.** The same seed and the same model give the
same realisations, on any machine — which is what makes a probabilistic result
something you can quote and somebody else can check. Change the seed to see
whether an answer was luck.

**Latin hypercube** is the default. Each distribution is cut into as many
equal slices as there are realisations and one value is drawn from each,
shuffled — so the range is covered evenly instead of leaving the clumps and
gaps that independent draws leave. Over 200 realisations it reaches every
slice where independent draws reach about 60% of them, which is why a tail
turns up in hundreds of runs rather than thousands.

**The Chart and the Table say what they are showing.** A line in the corner of
each: *Nothing has run yet*, *One deterministic run · 59 series over 400 times*,
*150 realisations · as a median with its spread behind it*, or *Realisation 734
of the probabilistic run, integrated again on its own values*. A chart of five
curves and a chart of five medians with their spread behind them look alike
from across a desk, and which of them it is changes what every line on it
means. Where a model carries distributions but has only been run
deterministically, the line says so too — a probabilistic run is the thing
nobody knows is available until it is offered.

**The Chart has three pictures of one selection.** *Show* beside the picker
chooses between them, and it is there only once there are realisations to
choose about:

- **over time** — the bands described below, with two controls beside them for
  what the line is and what is drawn behind it.
- **distribution** — what the realisations of each selected series came to at
  one time, as a histogram or a cumulative curve, with the time beside the
  control. This is the picture for a quantity that does not move: a sampled
  parameter is one number per realisation, and a band across the page says only
  that it is flat. See [A distribution at one time](#a-distribution-at-one-time).
- **scatter** — the selection plotted against one of its own members, one point
  per realisation. This is the picture for how two quantities move *together*,
  which neither of the others can show. See [Scatter](#scatter).

The last two have axes with names and units of their own, the colours the
series have on the chart, and a row of choices over them, which stay as they are
set for as long as the page is open.

### A distribution at one time

The row over the picture says how it is drawn:

| | |
|---|---|
| **Draw** | *All in one*, the default: the series ticked together are usually the same quantity, and comparing them is why they were ticked together. They are drawn as outlines over a shared axis. *One panel each* gives every series its own scale, which is the honest picture when they are different quantities — and the only one when the units differ, which the line under the picture then says. It is there once there is more than one series. |
| **As** | A *histogram*, which shows what shape the sample has. *Share at or below* is its cumulative curve: how much of the sample is at or below each value. *Share over* is what is left of it. |
| **Heights**, of a histogram | *Realisations*, how many there are in each bin, or *share of them*, which compares two samples of different sizes. |
| **Share**, of a curve | A *linear* axis or a *logarithmic* one. The latter shows the small shares, the one in a thousand a limit is about. |

**A limit is part of the picture.** One set on a series that is drawn — see
[Limits and measured data](#limits-and-measured-data) — is a dashed line with
its name, and under the picture is the share of the realisations that is over
it. Drawn as *share over*, a curve crosses that line at the probability of
exceeding the limit.

**The strips on top** say where each sample is, whatever is drawn over what: one
for each series, from its 5th percentile to its 95th, thick over the middle
half, with a tick at the median. Under a panel of its own a series also has
them in figures, with the number of realisations it is drawn from.

**Bins** beside the picker is how many, and how they are spaced. Both change
what shape a sample appears to have, which is why neither is decided for you:

- **how many** — leave it empty for the rule. A panel of its own gets Sturges'
  (about eleven bins for a thousand realisations); the shared axis gets a finer
  count, because outlines over one another read as curves and a curve wants
  more than eleven steps. Type a number between 2 and 200 for your own.
- **auto / linear / logarithmic** — what the bin *edges* are spaced by, and with
  them the axis. *Auto* uses the logarithm where the sample is positive and spans
  more than two decades, judged on the body of it rather than its extremes: a
  dose over a thousand realisations on an even spacing is one tall bin and a tail
  nobody can see. *Linear* and *logarithmic* overrule that. A sample that reaches
  zero has no logarithm to bin by, so that request falls back to even spacing and
  the line under the picture says it did. A curve has no bins; for one, this is
  the **Axis** the values are on.

Bins shared by several series are laid over the *bodies* of the samples, from
the lowest of their 1st percentiles to the highest of their 99th, because one
series' smallest realisation can be forty decades below another's and an axis
that reaches it puts everything in the last bin. A realisation past either end
is counted in the bin there, and the line under the picture says so.

The line under the picture always says what it was binned into, so a histogram
copied into a report can be described.

**Point at it to read it**: at a histogram for the bin and how many realisations
of each series are in it, at a curve for the value and the share there.

### Scatter

**Show ▸ scatter** plots the selection against one of its own members: the
series beside the mode control goes across the bottom, the rest go up the side,
and every point is one realisation at the chosen time. It is the only one of
the three pictures where the *shape* of a relationship is visible rather than a
number standing for it — *What drove the spread* reports a rank correlation of
0.91, and this says whether the 0.91 is a line, a curve, a fan, or two clusters
with nothing between them.

**Draw** is *all in one* or *one panel each*, as for a distribution: one pair of
axes for everything, or a panel each so that a small series is not flattened
against a large one. **Across** and **Up** are the axes: *linear*,
*logarithmic*, or *auto*, which is logarithmic where the values are all positive
and span more than a factor of a hundred.

**regression** draws the least-squares line through each set of points, with its
equation and R² under the picture. The fit is to what is *drawn*, on the axes it
is drawn on, so it is straight on them, and the axes are part of what it says:

| Logarithmic | The line | |
|---|---|---|
| neither | `y = 3.2 + 1.4·x` | so much for each unit of `x` |
| both | `y = 3.2·x^1.4` | a power law, whose exponent is the slope |
| **Up** alone | `y = 3.2·e^(1.4·x)` | an exponential |
| **Across** alone | `y = 3.2 + 1.4·log₁₀ x` | so much for each tenfold of `x` |

R² is of the line as drawn, so a curve fitted straight reports the poor number
it deserves; try another axis. The **rank correlation** beside it is how
steadily the one rises with the other whatever the shape — 1 for always, −1 for
always falling, 0 for neither — and is the same on any axes.

Pairs that cannot be drawn — a zero or a negative under a logarithm — are left
out of the fit and counted beside it. Limits on either series are lines here too.

**A point is a realisation**, and pointing at one says which, and what both
series came to in it; the same realisation is marked in every panel.
**Right-click** it for **Show it in the Table**, which is that realisation over
time, or **Run it again, in full…** — see
[Replaying one realisation](#replaying-one-realisation). A sample of more than
20,000 is drawn one realisation in so many, which the line under the picture
says, and its lines are fitted to all of them.

### Keeping one of these pictures

Right-click either for **Save as picture ▸ SVG · PNG · JPEG** and **Copy as
picture**, as on the time chart: the panels, the names of the series, the
numbers under them and the line that says what the picture is of are all in it.
**Copy the numbers** puts what is drawn on the clipboard as a table, for a
spreadsheet, and **Export the numbers to CSV…** in a file: a row for each bin, a
row for each step of a curve, or for a scatter a row for each realisation, by
its number.

**A run of nothing but parameters opens as a distribution.** When everything
selected is a quantity that does not vary over time, the distribution is the
picture that says something, so it is the one the tab opens on. Choose *over
time* and it stays chosen.

### What the lines are, and what is behind them

Beside *over time*, three tick boxes and a select:

| the lines | |
|---|---|
| **median** | the middle of the realisations. On by default, and what an assessment quotes. |
| **mean** | their average. For a skewed output — a dose is one — the two are far apart. |
| **own run** | the deterministic run: the model at its own values, with no band. |

Any combination. They are not alternatives — how far a skewed output's mean sits
above its median, and where the one run the model's own values give falls among
the thousand, are questions about two lines at once. The last one on cannot be
turned off.

All three wear the **output's** colour and are told apart by their pattern —
solid, dashed, dotted. Colour is which series a line is of; the pattern is which
line of it.

| behind it | |
|---|---|
| **percentile bands** | the pairs the run was asked for, outermost faintest. |
| **standard error** | how well the *line itself* is known, which narrows as the sample grows. |
| **standard deviation** | where the *realisations* are, which does not narrow however many are run. |
| **no spread** | a bare line. |

The last two are about whichever line you chose, and they are not the same
numbers for both — so the select renames them as you switch.

For the **mean** they are the textbook pair: ± 1.96 standard errors, and ± one
standard deviation.

For the **median** neither exists in that form. A standard error is the
deviation over the root of the count because the mean of a sample is a sum; the
median is not, and its error is `1 / (2·f(m)·√n)`, which wants the density of
the output at its own median. So both are read off the sorted realisations
instead: *standard error of the median* is the interval between the ranks
`n/2 ∓ 0.98√n`, which is the distribution-free 95% interval for a median, and
*middle 68% of realisations* is the pair of ranks at 16% and 84% — what ± one
standard deviation would be if the output were normal.

Both of the median's come out **lopsided**, and that is the point: a dose whose
logarithm is normal has far more room above its median than below it, and the
same number either side would say otherwise. The corner of the Chart says which
of the six you are looking at.

**Pressing Run once with a sample on screen** shows that one run: the tab goes
back to the curves and *own run* is ticked, and the Table goes to it as well. The
other lines are left as they were, so the single run appears among them rather than
in place of them. A realisation run again is shown in the same way, and one of a
tornado's runs, each under a name of its own in the tick box, the legend and the
Table's list: *realisation 3*. The sample is kept — a thousand integrations is not
something to discard because you wanted to see one.

### Truncating a distribution

Any curve can be cut, and there are two ways to say where. **Truncate below /
above** are the values: *nothing below 0.005 came out of this*. **Truncate
below / above percentile** are the fractions of this curve's own probability:
*the bottom and top 5% did not*. The second cuts wherever the numbers above it
put it, which is how a data set that fixes the same tail fraction for a
thousand element-specific distributions writes it — the values differ in every
one of them and the rule does not.

Both may be set, and then the part inside all four is what is drawn from. A
percentile is a probability, so it is `0.05`, not `5`; the dialog says so if
you type the other one. The two ends of a cut name a range whichever of them is
the larger: *below 9, above 2* is what lies between 2 and 9. A cut that leaves
nothing of the curve is not used, and the whole curve is drawn from; the dialog
says so of both, and the list of problems of the second. Truncation is done by reading the same curve between
two probabilities rather than by drawing until something lands inside, which is
why a distribution truncated to its own tail still starts a run. A curve is read out to
some seven standard deviations: of a cut that leaves only what is beyond those, the draws
are one and the same number, and the dialog and the list of problems say so.

A list of values is no curve, and is handed out as it stands. A cut that a file has on
one does nothing: the dialog and the list of problems say so, and the values that are
not wanted are taken out of the list instead.

### Inputs that move together

A distribution may name a **group**. Every input in one group shares a single
underlying sample: they are not two draws that happen to agree, they are one
draw used in several places — one element's concentration ratio quoted for four
ecosystems, say. Members with the *same* shape get the identical number in
every realisation; members with different shapes share the rank, which is what
full correlation means when the curves differ. A list of values drawn at random
shares it too, its smallest value where the others are at their lowest. One that is
read in order takes its values by the number of the realisation, so nothing can be
made to move with it, and the run says so — unless all of the group are such lists:
those go together as they are written.

A group is a correlation of one, so it beats an ordinary correlation: a pair
naming a grouped input is ignored and the run says so.

### A distribution at one point of a lookup table

A lookup table is a curve, not a number, and a data set that knows how
uncertain a quantity is usually knows it at the years it was measured. So a
**point** may carry its own distribution: a release fraction triangular on
62–1911 at year 0 and on 1–23 at year 8700 is two spreads of one quantity, not
one spread of two.

Each such point is a sampled input of its own, named for the time it sits at —
`SRF@0`, `SRF@8700` — and appears that way in *What drove it* and in the
Probabilistic dialog's plan. On the chart and in the table it is the series
`SRF [@0]`, the time as one more index: see [A probabilistic
run](#a-probabilistic-run). Between them the curve is interpolated as always,
so a realisation is a whole table drawn from the point spreads. Put them in the
same **group** and the curve keeps its shape while scaling as one; leave them
ungrouped and each point moves on its own.

The deterministic run is untouched: a point starts at the value the model holds.
In a project file a point with a spread is `[time, value, pdf]` rather than
`[time, value]`.

### Using somebody else's sample

Some data is not a distribution at all. A near-field release rate is the output
of a thousand runs of another model, and what this model wants is those
thousand curves — not a shape fitted to them. **Import…** reads them.

A **parameter** takes a column of numbers, one per realisation, used in the
order they are written. Realisation 1 gets the first, realisation 2 the second,
and a run therefore reproduces the one the numbers came from rather than
resembling it. In HDF5 such a dataset says so:
`pdf: {"type": "raw", "include_deterministic": true}` — and with that flag the
*first* value is the deterministic one, the one the model runs at, with the
sample beginning after it.

A **lookup table** takes a matrix: one row per time and one column per
realisation, beside a `/time` dataset saying what the rows are. Each point of
the table gets that row as its own sample, and because every point is read at
the same realisation number, realisation 17 is column 17 all the way along —
the curve stays whole. With no deterministic column, the middle of the sample
stands in for the deterministic run.

These files are large — a thousand realisations over four hundred times is four
hundred thousand numbers for one series — so the import says how many values it
would bring before it brings them, and only the rows that match a block in your
model land.

Such a sample shows up like any other uncertainty: each point is a sampled
input named for its time in *What drove it*, and the chart draws the spread the
way it draws any other.

### A sample kept in a data file beside the model

Imported, a sample becomes part of the model: every value is written into the
project file, at twenty to thirty-four bytes a number where the number itself
is eight. A model of thousands of lists, a thousand values each, runs to
hundreds of megabytes of JSON — more than this page opens. Such a model can keep its lists in
an HDF5 file beside it instead, and the project file then says where each one
is rather than holding it:

```
"data_file": {"path": "run7.h5", "sha256": "9f2c…"},
…
"pdf": {"kind": "pg", "values": {"h5": "/parameters/NearField.Kd/values", "row": 3}, "inorder": true, "pos": 0}
```

`path` is the data file, named from the project file's folder (or absolutely).
`sha256` is its SHA-256: when the model gives one, a data file that is not the
one the model was saved with — another run's, or one written over since — is
refused before anything is read. Each list names its dataset with `h5`; `row`
picks one row of a dataset of two dimensions (rows from 0); `start` and `count`
take a part of the row (or of a dataset of one dimension) — `"start": 1` skips
the deterministic value at the head of a column that carries one. The numbers
may be of any width, read as doubles; a NaN in a list is a gap, as a blank is in
a list written out.

The Python package writes such a pair: `m.save('run7.json.gz',
data=True)` puts every list of numbers into `run7.h5` beside the model —
a group per block, the block's lists as the rows of its `values` dataset and
`rows` saying whose each row is — and the model file says where each one went.
`compress=True` shuffles and deflates its larger datasets, as h5py's gzip does: a
sample of doubles comes to some two thirds of its size, and every engine and
this page read it as they read the file uncompressed.
The model in memory keeps its lists; saved again without `data`, a model that
was opened with links keeps them, naming the same file from wherever it is
saved. `m.inline_data()` reads every list back into the model and lets the file
go. A list can be linked by hand, too, to a dataset of a file of your own that
the model's `data_file` names:
`kd.set_distribution('pg', values={'h5': '/samples/Kd', 'row': 3})`, and a
lookup table's point by `set_point_distribution` the same way -- in the Julia
package `set_distribution!` and `set_point_distribution!`, with a `Dict`.

The Python package, the Julia package and the C++ engine read the lists as they
load the model for a run, and the run is the one the same model with its lists
written out would make, to the last bit. A model whose lists cannot be read is
refused, naming the list and what was wrong — never run with the lists left
empty, which would hold each such parameter at its deterministic value in every
realisation.

**Here.** **Open…** on such a model asks for its data file (**Choose …**), and
the model opens with it. So does dropping the model and its data file on the
page together, and opening a `.zip` that holds both. The file is checked as it
is read: its SHA-256 against the one the model names, and every list the model
links against what the file holds. A model that gives no SHA-256 knows its
file by name alone, and the file chosen for it is its file whatever it is
called. The page holds the file while a model that names it is open, so
opening the model again does not ask.

The **Model** section of the left panel says that a model keeps its lists in a
data file: *Data file* names the file, how many lists are kept in it and
whether it is open here — and while the section is folded its heading names the
file, amber while it is not open. **Choose…** there gives the model its file;
or another file that holds every one of its lists, where the model says they
are, which the page asks about before the model takes its lists from it and
names it from then on. **Write them into the model** reads every list into the
model itself, which then names no data file and runs as it did — the page says
first how much the project file grows by. Both are edits, which undo takes back.

The model keeps its links: the JSON tab shows them, and undo, the drafts kept
in the browser and **Save** to `.json` or `.json.gz` write the model without its
numbers — the lists stay in the data file, which has to stay beside the model.
**Save** to `.zip` puts the data file into the archive, named as the model
names it, so the archive opens as it is wherever it goes — here, and in the
Python and Julia packages, which read the file out of the archive. Every run, sample,
tornado, sensitivity and check reads the lists from the file. **Save → Data**
and the exports to other formats write the numbers, which have no other place
for them; a link (**Share**) is refused, since an address cannot carry a data
file.

In the distribution editor a list of values is **Kept** *In the model* or
*In the data file*. In the data file it is a dataset of the file, picked from
the ones the file holds: a list of its own, or a row of a matrix — by name where
the file names its rows, as the Python package's do, and the list's own row is
picked to begin with — and, under *Only part of it…*, where to start and how
many to take. The box under them shows the values read, to copy rather than to
type into. *In the model*, the values are written into the project, the
model's own from then on. The first list taken from a file the model does not
name makes it the model's data file, named by its file name and its SHA-256, so
keep the file in the model file's folder or save the model as a `.zip`. A model
has one data file: while it keeps lists in one, a list is taken from that file.

**Open without it** opens the model all the same: everything but its lists is
there, and the problem strip says which file it is waiting for. Drop the file
onto the page, choose it with **Import…** — *The model's data file*, **Use
it** — or with **Choose…** in the **Model** section, and the model runs.

### A table's curves, one per realisation

A sample of curves — a release rate from a thousand runs of another model —
can be given to a lookup table whole: one curve per realisation, beside the
points it varies.

```
"points": [[0, 0], [100, 2.1e-6], [1000, 3.4e-7]],
"realisations": {"values": [[0, 1.9e-6, 3.1e-7], [0, 2.4e-6, 2.8e-7], …], "pos": 0}
```

Each row of `values` is one curve: a value for every point of the table, in the
points' order, at the points' times. Realisation 1 takes the row at `pos` (from
0, the first when it is left out), realisation 2 the next, and past the last row
the first comes round again — as a list of values read in order does. The
table's own points are the curve of the deterministic run, and of a tornado or
a sensitivity design, whose points are not realisations; they carry no spread
of their own. An entry of an indexed table can have curves of its own, beside
its own points: `Release [I-129]` from one sample, `Release [Cs-135]` from
another.

Such a table is not a sampled input. A point with a spread of its own is one,
named for its time, with a series of its own on the chart and a place in *What
drove it*; a table read whole is one curve per realisation instead, whatever
its number of points, and costs a run nothing beyond the curves themselves.
Other inputs are drawn one value each, and a model whose only uncertainty is such a
table runs probabilistically too. The Probabilistic dialog lists the table
under *What will be sampled* with its number of curves, and says so when a run
has more realisations than the table has curves; the run log names each such
table and the curve it starts from. **Vary only some** lists it by its name
beside the inputs — `Release`, or `Release [I-129]` for an entry's curves —
and a table that is not ticked keeps its points' own curve in every
realisation, as an input that is not ticked keeps its value.

In a data file a table's curves are one matrix, a curve per row or per column,
which the link says, since a square matrix cannot:

```
"realisations": {"values": {"h5": "/lookups/Release/realisations/_", "realisation": "row"}, "pos": 0}
```

`start` and `count` take a run of the curves, as they take a part of a list.
`m.save('run7.json.gz', data=True)` in the Python package moves every table's
curves into the data file along with the lists, a matrix each:
`/lookups/<table>/realisations/_` for the table's own curves, and
`…/realisations/[<index>]` for an entry's.

A table is refused, naming it, when a curve does not have one number for each
of its points, when its points carry spreads of their own, or when its curves
are an entry's and its points the table's (or the other way round).

### Being rid of a sample

A sample stays on screen after an edit, beside the run it was drawn with: the
two are out of date together, under the notice that lists what has changed
since. An edit the numbers depend on — widening a distribution, changing a
shape, adding a block — makes every realisation one of a model that no longer
exists, and the notice is what says so; the bands, the histograms and *What
drove it…* stay, and *What drove it…* says it answers for the model as it was
before the latest edits. **Replay a realisation…** waits for a new sample: a
realisation run again draws from the distributions as they are now, and would
not come out as it was drawn. The notice has **Probabilistic…** beside **Run**,
for a new sample of the model as it now is.

Running the model again on its own puts a line on screen that the sample does
not belong under, so the sample is not drawn under it. The line above the chart
says so, and **Discard sample** is beside it. Run it probabilistically again to
bring the spread back.

To be rid of one sooner, **Discard sample** — beside the line that says what
ran, on both the Chart and the Table, and in the Probabilistic dialog. It
throws away the realisations and the megabytes they are held in without touching
the model.

**On the chart**, a series that was part of the run is drawn as its median with
two bands behind it: 25–75 and 5–95 unless the model says otherwise. **Analyse ▾
→ Bands…** sets the pairs — `1–99, 10–90`, a set of six, or with decimals,
`2.5–97.5` — and says under the box what will be drawn of them; a band leaves as
much out above as below, so `10–80` is none. The window can also draw the
**mean** as a dashed line beside the median. The line is the median of the
realisations, not the deterministic run — a band around one curve with a line
from another would be two pictures overlaid; and for a skewed output the mean
sits well above the median, which is exactly why it is worth seeing both. The
choice is saved with the model and redrawn at once from the realisations the
worker still holds.

**Saving a probabilistic result.** **Save → Realisations** asks what the file
holds — every realisation, their mean, or one realisation by its number. The
deterministic run is the fourth answer, and that is **Save → Results**:

| | What is written |
|---|---|
| **The deterministic run** | The values the model holds, with no sampling: **Save → Results**. |
| **The mean of N realisations** | One curve: the average of the runs at each time. |
| **All N realisations** | The sample itself — one row per output time, one column per realisation. |
| **One realisation** | One curve: that run, exactly as it was integrated. Give its number. |

It is asked rather than assumed because the answers are not close to one
another. On `examples/biosphere.json` the mean of a thousand doses ends up **81
times** the deterministic run: a dose is a skewed quantity, so its average sits
far above the curve at the central parameter values, and a file that did not say
which of the two it held would be quietly unusable. Every file says — the mean
and single-realisation files carry `realisation` and `n_iter` attributes, and
the deterministic one carries neither. CSV always writes the deterministic
values, and says so.

**To close a sample and open it again** with everything it answers — the
bands, the distributions, the categories, *What drove it* — save it with its
model: **Save → Model with results** takes the realisations along, and opening
that file brings them back without running them (see [Saving a run, and
opening it again](#saving-a-run-and-opening-it-again)). The files above are
for reading elsewhere; that one is for coming back to.

The quick version: **Export table to HDF5…** on the table's right-click menu
for the curve, **Save → Realisations** for the sample, its mean or one run of it
— and **Open in the Data Browser**, on that menu and beside *Save…*, to send any
of them straight to the reader without saving a file. The whole run is the usual thing to want there,
which is **Save → Results** with every block in the file (**»** moves them all):
a reader is opened to look around in, which is exactly when you want more than
the four lines you happened to chart.

**Or open it in the reader without saving it at all.** **Open in the Data
Browser** — on the table's menu, and beside *Save…* for Results, Realisations
and Data — opens the Data Browser at kvotab.se in a new tab and hands it the
file directly. No download, nothing to find in a downloads folder afterwards,
and nothing left behind when the tab is closed. From Realisations it sends
whatever *Holds* is set to, so the sample can go across the same way.

A pop-up blocker will stop the tab opening; allow pop-ups for this page and try
again. The reader also has to be told to accept files from wherever this page is
served — it only accepts its own origin until it is told otherwise — so if the
tab opens and nothing arrives, that is what to check. Use `?rb=<address>` to
point it at a different copy of the reader.

The result browser at kvotab.se opens the realisation file as one: it draws the mean of the runs, will put a confidence
band around it, and can pick out a single realisation — none of which would be
possible from a file holding only quantiles, which is why the runs themselves
are what is stored. Series that were not part of the probabilistic run keep
their single curve in the same file and say so. A value that cannot change over
the run is one value per realisation rather than a matrix, and says
`time_dependent = 'FALSE'`: see [Saving the results](#saving-the-results).

**Only the sample is a large file, and it says so before it writes one.** A
realisation matrix is as many times the size of a series as there were
realisations: four dose series over four hundred times, a thousand times over,
is 6.4 MB — and fifty series is 80. The values are written as float32, which
halves that and is still far finer than a Monte Carlo sample of a thousand draws
can justify. A mean or a single realisation is one curve, so those files are the
size of an ordinary export — 26 kB against 1.2 MB for the same four series.

## Partial sampling: what one input is worth

A correlation ranks what the sample happens to show. It cannot answer *how much
of this spread is that one parameter* — for that you need the same run twice,
once with the input varying and once with it held.

**Vary only some** in the Probabilistic dialog does that. Tick the inputs that
should vary; the rest stay at the value the model holds. The difference between
the two bands is the input.

It works because **a parameter's draws do not depend on what else is sampled**.
Each sampled input has a stream of its own, seeded from the run's seed and the
input's name, so:

- a partial run gives every varying input *exactly* the numbers it took in the
  full run — the two are comparable, not two experiments;
- adding a distribution to one parameter leaves every other parameter's sample
  untouched. The same seed on a model that has gained an input answers the same
  for every input it already had, which is what lets a run be repeated after a
  review;
- two indices of one parameter — `Kd[Tc-99]` and `Kd[I-129]` — draw
  independently, because they are two quantities that share a spelling.

The realisation count, the seed and the choice of what varies are all saved with
the model, so a comparison can be repeated next year.

## Correlated inputs

Two sampled inputs are independent unless the model says otherwise, and in an
assessment they often are not: the sorption coefficient of one element in three
compartments was fitted from the same experiments, and a run that draws the
three independently produces realisations — high in the backfill, low in the
rock — that nobody believes. **Correlate inputs** in the Probabilistic dialog is
where the model says so.

Two forms. A **pair** names two sampled inputs and a coefficient: `Kd[Tc-99]`
with `Kd[I-129]` at 0.8. A **group** names a parameter and correlates every one
of its sampled indices with every other — the Kd of one element across every
compartment it is in, which as pairs would be 1,176 lines for a list of 49.
Both are saved with the model, in its `simulation`:

```json
"correlations": [
  { "a": "Kd[Tc-99]", "b": "Kd[I-129]", "r": 0.8 },
  { "group": "Kd", "r": 0.9 }
]
```

The coefficients are **rank** correlations — Spearman's — and they are imposed
by the method every risk tool uses for a Latin hypercube sample, Iman and
Conover's: the values each input was going to take are *reordered* so that the
inputs' ranks correlate as asked. Nothing about any one input changes — the same
strata, the same values, the same distribution — only which realisation gets
which. Two things follow, and both are tested. Every input outside a pair takes
*exactly* the draws it takes with no correlation in the model at all, so adding
one does not move the rest of the sample; and the design comes out the same on
one core and on sixteen.

A set of coefficients no real inputs could have — A with B at 0.9, B with C at
0.9, A with C at −0.9 — is not refused: it is moved to the nearest set that is
achievable, and the notice after the run says how far it had to move. An input
held by *Vary only some* takes no part, since a column of one value has no
ranks to arrange. Nor does a list of values that is read in order, whose place in the
sample is fixed already; the notice after the run names it.

## What drove the spread

A probabilistic run says how uncertain an answer is. **What drove it…**, beside
the probabilistic button once a run has finished, says *because of what*.

It correlates every sampled input against one output, at every output time,
using the realisations already drawn — no further runs. This is the standard
method, and the one an assessment usually reports. The chart above the table
is the rank correlation over time of the inputs that lead it, on the time axis
the Chart tab has, logarithmic or even, so an input that governs the first
centuries and one that governs the end are read beside the curves they drive.

**Two pickers decide which answer you are looking at.** *Of* is the series —
it opens on the first line charted, which is the one in front of you, and the
list offers every series the run kept. *At* is the output time the table is
for. Either one asks the sample again and answers in place: the coefficients
are a pass over realisations that are already in memory, so changing them costs
nothing and no dialog stacks up behind.

**Measures ▸ Distribution** puts six more beside the rank correlation. Four are
the half of GlobalSensitivity.jl that reads any sample: **EASI**'s first-order index,
the share of the variance an input explains alone, of any shape; Borgonovo's
**δ**, how far knowing the input moves the output's whole distribution rather
than only its variance; **mutual information**, in bits, above what shuffling
the output gives by chance; and **RSA**, the Kolmogorov-Smirnov distance
between the input's values in the realisations above the output's mean and in
those below, with ten dummy inputs the model never saw to show what chance
alone reaches. Where the correlations say nothing — an output that peaks in the
middle of an input's range — these still see it. δ and mutual information are
read on scores (normal scores of the output, ranks), which changes neither of
them: a dose that spans thirty decades has no density estimate on a linear
grid, and on the values themselves δ comes out in the hundreds of thousands. δ is a
bootstrap per input, so this takes a few seconds on a large sample.

The other two are from SALib. **PAWN** holds the input to each of ten slices
of its range and measures how far the output's distribution moves, by the
Kolmogorov-Smirnov distance to the whole; the column is the median over the
slices. **Discrepancy** is how unevenly the input's scatter against the output
fills the square: an input the output does not depend on scatters the points
evenly, one it does piles them along a curve. It is read on ranks, the input's
and the output's, which are even whatever the distributions: a dose over
decades scaled onto the square by its extremes, as SALib scales it, sits at the
bottom for nearly every realisation, and gives every input the same
share. It is shown as the input's share of the total over every input that
varies. On a sample too large for that to be quick
it is the share among the inputs listed, and the column's tooltip says so.

*Of* can only offer what the run **kept**. If *Keep only the N endpoints* was
ticked when it ran, that is the endpoint list and nothing else — ask about a
line outside it and this opens on the first endpoint instead and says so. To
widen the choice, run again with the box clear, or add the line to the endpoint
list (**Choose…** beside *Keep only the endpoints* in Probabilistic…). On a
model with more series than the list will hold, chart the one you want and open
this again.

**Two coefficients, and the difference between them means something.**
*Spearman* is a rank correlation and finds any relationship where more of the
input reliably gives more (or less) of the output. *Pearson* finds only a
straight-line one. The table is ranked by Spearman, because the normal case
here is monotone and bent — a log-triangular sorption coefficient driving a
dose through four compartments is nothing like a straight line, and ranking by
Pearson would put a genuinely important input below a coincidentally straight
one. Where the two disagree, the relationship is curved; that is information,
not a warning.

A coefficient near **+1** means the output rises with the input, near **−1**
that it falls, and near **0** that this input does not reach the output at all
— which is worth knowing too: a parameter with a carefully chosen distribution
that turns out to correlate with nothing is either irrelevant or not connected
the way you thought.

**The chart above the table is the part a single number cannot say.** Which
input matters changes with time: a release rate governs the first century and a
sorption coefficient the next ten thousand years. The curves show each of the
top few against time, always on the full −1 to +1 scale so a weak correlation
cannot be made to look strong by rescaling.

**The other five statistics an assessment usually quotes are in the table
too**, for the time the table is showing. **SRC**, the standardized regression
coefficient, is this input's own share of the output's movement *given the
others*, from one regression of the output on every input at once; **PCC**,
the partial correlation, is what is left of the relationship once the other
inputs' linear effects are removed from both. Where the inputs are independent
the two say much what the correlations say; where inputs are correlated — the
case the section above exists for — they are the ones that mean anything,
because a correlation cannot tell an input that drives the output from one
that merely moves with another that does.

**b** beside them is the same coefficient without the standardising: how much
the output moves per unit of this input, with the others held. SRC is the one
to compare *between* inputs — which is why the table is ranked by it — and `b`
is the one to read against what the input actually is, since it is in the
model's own units.

**Translate** is what the regression is fitted to, and it is the control that
decides whether any of these numbers mean anything:

| | |
|---|---|
| **nothing — the values** | As the run drew them. `b` is in units; the fit is a straight line through the model's own arithmetic. |
| **ranks** | Each input and the output replaced by their ranks, giving **SRRC** and **PRCC**. The reading for a relationship that is monotone and bent — which a log-triangular sorption coefficient driving a dose through four compartments is. |
| **logarithms** | The logarithm of each input and of the output. A power law `y = a·xᵇ` is a straight line in logs, so the fit finds it and `b` becomes an **elasticity**: a percentage in the output per percentage in the input. |

On the bundled biosphere example at its peak, the three answers to the same
question are R² = 0.85 on the values, 0.96 on ranks and 0.98 on logarithms,
where `b` for the leach rate reads −1.5e+9 Bq per unit on the values and 0.87
on logarithms. The second number is the one anybody can use.

A logarithm needs a positive number, so realisations where an input or the
output is zero or negative are left out and the line underneath says how many.
Spearman is a rank correlation already and does not move whatever is chosen
here.

The **R²** line says what share of the spread a linear fit to every input
explains at all — a low R² with high rank coefficients is a model that is
monotone and far from linear, and a low R² with low everything is a model whose
spread comes from interactions no one-input statistic can see.

**At** picks the time the table is about, and its first entry is **where it
peaks on average** — the output time at which this series is largest averaged
over the realisations, which is the time a reader means by "at the peak" and
cannot pick out of a list of four hundred. It is the mean over the
realisations, not the largest single one, and it follows the output: change
*Of* and it finds the new series' peak rather than staying at the old one's
time. Screened-out realisations do not count toward it.

**S₁**, the first-order index, is the share of the output's variance that
knowing this one input alone would remove, and it finds a relationship of *any*
shape — an output that peaks in the middle of an input's range has a
correlation of nothing and an S₁ of a lot. It is estimated by binning the
input, with the noise that binning adds subtracted, so an input that does
nothing reads near zero rather than as a small number that looks like
something.

None of this costs a run. The regression is one inverse of a matrix as wide as
the number of inputs plus one; on the largest assessment here, 617 of them,
that is under a second, and it is done for the time on screen rather than for
all four hundred.

## Categories of realisation

A band says how uncertain the dose is. The question after it is *what do the
bad realisations have in common*, and a band has already averaged that away.
**Analyse ▾ → Categories of realisation…** sorts them: a category is a label and
a condition over one series the run kept — its **peak**, its **lowest value**,
its **value at the end** or **at a time**, compared with a number — and every
realisation belongs to the first category in the list whose condition it
meets. What meets none is **Other**. The count and share beside each row are of the
sample that stands, sorted anew at every change; a row shows none while that is
being worked out.

**A time is kept as a time**: 10 000 years, in the model's time unit. It is read at the
output time nearest to it, so other output times leave the category what it was.

Untick a category's **Include** box and it is screened out of everything: the
bands, the mean, *What drove it*, the distribution summary. The legend says so
— *412 of 1,000 realisations shown (categories)* — so a band over a chosen
subset cannot be mistaken for the run. What is on the chart and in the Table already
is drawn again without them. Screening is the way to ask "among the
realisations where the canister failed early, what drove the dose", which is a
different question from "what drove the dose" and often has a different
answer.

The categories are saved with the model, as the seed is; the membership is
worked out from whichever run stands. A category that names a series the run
did not keep is empty and says so.

## The distribution of one output

**Analyse ▾ → Distribution summary…** is one series at one time as a
distribution: a histogram, the cumulative curve, and the numbers a band cannot
give — the mean with its 95% bounds, standard deviation, skewness, excess
kurtosis, the count, a percentile table from the 1st to the 99th, and a
calculator that turns a value into the probability of exceeding it and a
percentile into a value, answered from the realisations already on the page.
The **tail expectation** is the mean of the realisations above a chosen
percentile — not where the tail starts but how heavy it is, which is the number
a regulator asks for after the 95th percentile.

The shaded band on the cumulative curve is the Dvoretzky–Kiefer–Wolfowitz 95%
band: with N realisations no probability read off the curve is closer than
±√(ln 40 / 2N) to the truth, *whatever the shape*. At a thousand realisations
that is ±4.3%, which is worth knowing before quoting a 99th percentile. The
bounds on the mean are the usual normal-approximation ones and are honest only
when N is large; the band is honest always.

The varied parameters are in the **Of** list too, and for one of those the
chart carries the distribution it was drawn from as a dotted curve — truncation
and all — so a glance says whether the draws are what was asked for. A list of
values has no curve to draw.

**Fit** fits every shape a parameter can have — uniform, triangular,
double-triangular, normal, their log counterparts, and the log-normal — to the
sample on screen, by **maximum likelihood** or the **method of moments**, and
ranks the fits by **Anderson–Darling** (A², weighted towards the tails, where a
dose limit is read), **Kolmogorov–Smirnov** (D, the largest gap between the
cumulative curves) or **AIC**. Tick a row to draw it over the histogram and
beside the cumulative curve; its expression, `logt(min=…,max=…,mode=…)`, can be
copied straight into a parameter. The fits follow the sample: another output or
another time is fitted again by the same method. When there is a specified
distribution it is scored in the same table, and its p-values mean what they
say. For a fitted distribution they are too large — the fit has already been
tuned to the sample — so use them to rank, not to accept. A fit by moments can
leave realisations outside its range. It then calls them impossible, and its
A² and AIC are infinite.

## Tornado

**Analyse ▾ → Tornado…** asks the model what a sample asks a sample: hold every
input at the model's own value, move one to its 5th and then its 95th
percentile, and see what the output does; then the next input. That is 2K+1
runs for K sampled inputs — one central run shared — through the same pool of
cores as a probabilistic run, priced the same way before it starts. An input that
[*Vary only some*](#partial-sampling-what-one-input-is-worth) holds is held here too. The result
is a bar per input from the low-input output to the high-input output, ranked
by the swing, with the central value marked; a red bar is an input whose high
end *lowers* the output. **Of**, the reading (peak, end, lowest, at a time)
and the time can be changed without running anything again, and **Analyse ▾ →
Tornado result…** opens a closed window as it was left.

**Press an input**, and the line under the bars says in numbers what it did. **Run at
its low value** and **Run at its high value** make that run again in full, for the
chart and the Table; a double-click on the row is the high one. They wait where the
model has been changed since the tornado was made.

It needs no sample, finds no interactions, and is the chart to draw when the
distributions are not yet trusted enough to sample from — or when the question
is which of six hundred inputs to bother giving a distribution at all. The
percentiles swung to are saved with the model.

## Global sensitivity

**Analyse ▾ → Global sensitivity…** runs the designed methods of SciML's
[GlobalSensitivity.jl](https://github.com/SciML/GlobalSensitivity.jl), and what
the Python library [SALib](https://github.com/SALib/SALib) adds to them. Each
is an experiment of its own over the model's distributions:

| Method | What it gives | Runs for K inputs |
|---|---|---|
| **Morris** | μ∗ (how much an input matters) with its interval, μ (which way), σ (how much that depends on where it is taken — a curve or an interaction). Two designs: GlobalSensitivity.jl's random walks, or Morris's own trajectories as SALib samples them, each moving every input once. For trajectories, *Candidates* draws more than are kept and keeps the most spread out: Campolongo's optimal trajectories | walks: trajectories × points; trajectories: trajectories × (K + 1) |
| **Sobol** | S₁, the share of the variance an input explains alone, and Sₜ, the share it has a hand in; optionally every pair's S₂. Intervals from repeated blocks, or from SALib's bootstrap of the one design | (K + 2) × samples; (2K + 2) with pairs |
| **eFAST** | S₁ and Sₜ from the spectrum along one curve per input | K × points per curve |
| **RBD-FAST** | S₁, from one curve for every input at once, and the same corrected for the bias a random design leaves in it | samples, whatever K is |
| **Fractional factorial** | main effects, each input at a low or a high percentile, and with *Pairs* every pair's two-way interaction | 2 × the power of two at or above K |
| **DGSM** | derivatives with respect to each input; ν, their mean square, bounds Sₜ from above, with its interval and the spread of the squared derivative | (K + 1) × points; with the crossed derivatives (1 + K + K(K − 1)/2) × points |
| **Radial** | Campolongo, Saltelli and Cariboni's radial design: base points spread over the whole space, each moved one input at a time. Jansen's Sₜ and elementary effects (μ∗, μ, σ) from the same runs, both with intervals | (K + 1) × base points |
| **Shapley** | each input's fair share of the variance; they add up to one even when inputs are correlated | variance runs + orders × (K − 1) × outer × inner |

The dialog says what a design will cost before it runs — from the run you have
already made, as the probabilistic dialog does — because the methods differ by
orders of magnitude: a fractional factorial of fifteen inputs is 32 runs, and
Sobol's indices with a thousand samples are 17,000. Screen with Morris or the
factorial, then spend Sobol's runs on the inputs that survive. The runs go
through the same pool of cores, and **Cores** in the dialog is the same setting.

The result is a table per output — **Of**, and the reading (peak, end, lowest,
at a time) — with the ranking index over time for the inputs that lead it;
changing either reads the runs again rather than making more. Closed the window?
**Analyse ▾ → Global sensitivity result…** opens it again, on the output and
reading it was left at: the runs are held until the next design or another
model, and if the model has been edited since, the window says so. Which method,
its settings and the seed are saved with the model, so the answer can be had
again.

**In probability, not in units.** Each design is drawn in the unit hypercube —
a probability per input — and each point becomes a run through each input's
own inverse CDF, the way a Latin hypercube sample does. So the methods work for
every distribution, including unbounded ones, and an elementary effect or a
derivative is per unit of probability: the inputs are comparable with each
other whatever their units. An input given as a list of values is read by size. A
correlation group is one input, its members moving together. The model's other correlations are honoured by Shapley
effects, through a Gaussian copula; the other methods assume independent
inputs, as their designs do, and say so.

Every estimator is GlobalSensitivity.jl's own arithmetic or SALib's, and the
tests hold them to those libraries' results on the same designs and data (see
INTERNALS.md). Where this tool differs it does so on purpose:

- The designs and the bootstrap resamples come from the tool's seeded streams,
  not Julia's or numpy's generator. The same seed gives the same intervals
  every time the table is read.
- eFAST's points per curve are raised to a number its harmonics fit under, and
  DGSM differentiates by finite differences. Along an input that is a list of
  values a step is a whole number of them, one at the least: a list goes from
  one value to the next at once, and has no slope in between.
- Two slips in GlobalSensitivity.jl, and SALib's interval on Jansen's Sₜ (which
  is not a bootstrap of anything), are not carried over.
- Morris's trajectories use the middles of their levels, as the walks do,
  rather than a grid that includes both ends of an unbounded distribution.

SALib's HDMR is not here yet.

## Replaying one realisation

**Analyse ▾ → Replay a realisation…** runs one realisation of the probabilistic
run again as an ordinary run — every series of it, not only the ones the band
kept — and puts it on the chart and in the table in place of the deterministic
run. The status line says which it is, *realisation 734 of 1,000, seed 7*, and
its tooltip lists the value every sampled input took. Realisation 734 is not
read back from the run: the draws are a function of the seed and each input's
name, so the same settings rebuild it to the last digit, and the run need not
still be held.

It is run as the sample was made: with the inputs that varied in it and the
correlations it had, whatever has been set in the dialog since, and at the controls of
the app where the sample was made in one. After an edit of the model it would not come
out as it did, and the dialog says that the sample has to be made again first.

It is solved as a run of the model is, in the browser and on an engine
alike: in the model's independent parts at once where **Split into parts**
would split a run of it, which on an assessment is about a minute where whole
it is several. The bar moves as it goes, and **Stop** stops it. The status
line says when it was split, and the log why or why not.

This is how an outlier gets looked at. A category picks out the realisations
where the dose peaked; the summary says which percentile they are; this shows
one of them in full. One of a tornado's runs is made again in the same way, from the
[tornado's own window](#tornado).

## Sweeping a parameter

**Analyse ▾ → Parameter sweep…** runs the model at each of a row of values of one
parameter, with the rest of it as it is, and draws the outputs against them. A
tornado moves an input to two places and asks how far the output went; a sweep
asks how it got there. An output may rise in proportion, level off, be at its
highest in the middle of the range or fall over an edge, and two points show
none of that. It needs no distribution.

**Input** is a parameter at one of its indices, `Kd[I-129]`, or, where a parameter
has several values, **every index at once**, which multiplies all of them by the
same factor. The window begins with the parameter that is selected, or with what
was swept last. A number written in an equation, or in the settings of another
block, is not in the list: make it a parameter, and it is.

**Values** says how the row is laid out:

| | |
|---|---|
| **by equal factors** | Each value is the one before it times the same number. For a quantity that could as well be ten times more or less, as most coefficients could. Both ends have to be on the same side of zero. |
| **evenly** | The same step from each value to the next. For a year, a share, a thickness. |
| **typed one by one** | Any values, parted by spaces, semicolons or new lines, so that a column of a spreadsheet can be pasted. |

A row begins with eleven values: from the 1st to the 99th percentile of the
parameter's distribution, or, without one, from a tenth of the model's own value
to ten times it. What the row comes to is written under the boxes as they are
typed in. There can be two hundred values. Those between the ends are rounded to
the figures it takes to tell them apart: 1.58 and not 1.584893.

**Vary a second input with it** runs every value of the first at each value of a
second, of which there can be eight, and the chart has a line for each. That is
how to see whether one parameter matters less when another is large.

One run more is of the model as it is, for the others to be compared with. The
window says how many runs it comes to and about how long they take. They are
shared over the cores as a sample's are, **Stop** stops them, and they are of the
[selected scenario](#scenarios). What was swept is saved with the model, so that
it can be had again; it changes no number in the model.

### What a sweep gives

One output against the input, and the same numbers in a table beside it: a row
for each value, with how many times what the model itself comes to. The value the
model has is marked in both, and has a point and a row of its own where it falls
between two of the others.

**Of** and **Reading** choose another output, or another number to read off its
curve: its peak, the time of the peak, its value at the end or at a time, its
lowest. Nothing is run again for it. The window opens on the first line of the
chart. Where the input moves that one by less than a hundredth of its largest and
another by more, it opens on the other, and says so.

An output that is the same at every value is said to be. One that differs by no
more than ten times the model's relative tolerance is drawn level, and the window
says why: two runs take steps of their own through time, and as much can be the
solver's doing and not the input's. A sweep with a smaller tolerance tells.

- **Against the input** is the reading at each value. **every index of…** draws
  the output's other indices with it, each in the colour it has on the Chart: the
  32 largest, where there are more.
- **Over time** is the whole curve at each value, from faint to strong as the value
  rises, with the model's own dashed over them. A press on the chart takes that
  time as the reading.
- **log x** and **log y** put either axis on a logarithmic scale. They begin as
  suits the numbers.

**A row of the table, or a place on the chart, picks a value to go on from.**
**Run at this value** runs the model there and shows the run on the Chart and in
the Table, and nothing in the model is changed: the next **Run** is of the model
as it was. **Use this value** gives the value to the parameter, as an edit that
one Undo takes back. With the keyboard, Tab goes to the table and the arrow keys
from row to row.

**Save ▾** writes the chart as a picture, and the table or the curves as a CSV
file, or puts them on the clipboard for a spreadsheet.

**Parameter sweep result…** in the same menu opens the window again as it was
left. The runs are held until the next sweep or another model, and when the model
has been edited since, the window says so. They can be let go of sooner — by
leaving the page, or by a **Stop** that has to end the worker they are in — and
then what is on screen stays and can be saved and used, and another output needs
another sweep.

A run that does not finish has no point. The window says how many there were and
what stopped the first of them, and the run log has the rest.

## Sensitivity to one parameter

**dy/dp → Sensitivity…** asks a sharper question than the probabilistic one:
at the values the model actually holds, how much does each block move when one
parameter moves? It is a derivative rather than a correlation — exact, and it
needs no distributions at all.

Tick a few parameters and it integrates the model *and* its sensitivities in
one solve. That is why it is a few and not six hundred: each parameter adds a
whole copy of the state vector to the solve, and the dialog says what the total
will be before you start. It shows its progress, and **Stop** stops it.

**It is a run of the model.** The solve goes through the same machinery as a
run: it restarts at the switch times, stops where the triggers fire, feeds the
blocks that remember, keeps each compartment's own *cannot go negative*, and
takes the model's solver settings. While *cannot go negative* holds a
compartment at zero, its `dy/dp` is zero too: at zero it stays zero whatever
the parameter does, so its sensitivity drops to zero the moment it empties and
stays there until it fills again, and what it feeds takes nothing of it. It is
always the NDF, whichever solver the model names — a Rosenbrock method needs
the whole Jacobian of the combined system, which is not formed — and of the
settings it takes those the NDF reads.

**What it cannot carry, it refuses by name.** Three things put a term into
`dy/dp` that the sensitivity equations do not have, and a run with one of them
is refused rather than answered with a number that silently leaves it out:

- **a jump in the state** — waste packages that fail all at once, a disruptive
  event at a time;
- **a block that remembers the path**, where the model's rates read it — a
  min/max, a snapshot or a delay, or a running mean a trigger starts, stops or
  resets. One that only reports, which no rate reads, is fine;
- **a parameter that places a corner** — asked for the sensitivity to a switch
  time, or to when a failure window opens, which moves a discontinuity.

**One line per state.** The result lists every compartment at every index as
the chart names it — `Soil [I-129]` — with a waste package's two inventories
and a disruptive event's count; a far-field path's cells and the other
machinery of the solve are left out.

**The answer is given as an elasticity**, not as dy/dp. The raw derivative
carries the units of both the block and the parameter, so a sensitivity to a
rate in 1/year and one to a coefficient in m³/kg cannot be put side by side.
The elasticity `(p/y)·(dy/dp)` is a relative change for a relative change: an
elasticity of 0.4 means *1% more of this parameter gives 0.4% more of that
block*, which is comparable across a whole model. dy/dp is in the table beside
it for when the units are what you want. **Analyse ▾ → Sensitivity, dy/dp result…**
opens a closed window again, on the block it was left at.

**Against time, because the answer moves.** A parameter that governs the first
century and nothing after it is the normal case, and the chart shows each
chosen parameter's elasticity across the run with zero always in view — the
sign is half of what an elasticity says.

**Each sensitivity is integrated to its own tolerance.** `dy/dp` is not an
inventory — it carries the units of the block over the units of the parameter,
and on a model with small rates and large inventories it can be twenty orders
of magnitude away from what the block holds. The run's absolute tolerance is
therefore divided by the size of the parameter for each sensitivity, which is
what makes this finish at all: on `four-compartment.json` it is the difference
between 190 steps and hitting the step ceiling with a solver error. And each
sensitivity is held to the run's relative tolerance of the larger of itself and
its block over the parameter — what it means for the answer — so the elasticity
the chart shows is right to that tolerance, and a sensitivity that is
negligible beside its block is not asked for more figures than its equations
can give.

**Nothing in it is approximated.** The sensitivities satisfy
`S' = J·S + df/dp`, and both terms are differentiated from the model's own
equations rather than probed with finite differences — `J·S` by the same
generated tangent the stiff solvers use, and `df/dp` by that generator seeded
on the parameters instead of on the state. A far-field pathway on cells is
differentiated through its own rates: along a diffusivity or a Kd its settings
read, the transport matrix and the release move with them, and the matrix
layers stay as the run laid them out. The exceptions fall back to one forward
difference for `df/dp`: a model with a waste package, a disruptive event or a
semi-analytical far-field pathway. A difference is right to about eight
figures, and in a block that turns over many times a year it can lose more
than that to rounding: if the solve then gives up, the dialog says so, and
looser tolerances are the first thing to try.

A model can still be too big for it — each parameter of `farfield.json` adds
another 1,581 states to the system — and the dialog says what the solve will
cost before it starts.

This is exact where the probabilistic sensitivity is sampled, and local where
that one is global: it says how the answer responds to a small change *here*,
not which input explains the spread over a whole distribution. The two answer
different questions and it is worth having both.

## Parameters on the chart

A parameter is a constant, and it is a series like any other: `Results.outputs()`
lists one per parameter per index tuple, after the compartments and the algebraic
blocks, and `series()` gives it as a flat line at its own value. That is what
makes it useful — a rate constant drawn beside the flux it scales says whether
the flux is following the constant or the inventory, and a dose limit drawn
beside a dose says whether the dose crosses it.

They come last and are never what a chart opens on. A real model carries
hundreds of them, so the chart reaches for the model's endpoints first, then for
its compartments, and falls back to parameters only when they are all a model
has — which is the case of a model still being built.

A constant does not travel as a column. `Results.constantOf(output)` gives the
one value behind it and the worker sends that instead, because a Kd indexed by
nuclide and object is several hundred slots and several hundred columns of two
thousand identical numbers is megabytes of nothing to carry across the worker
boundary; the page fills a column from it if and when it charts one. And since
`log value` is on by default, a parameter that is zero or negative throughout —
an ordinary thing for a model to carry — draws nothing on a log axis, so the
chart says so rather than leaving a lit chip beside a line that is not there.

## Apps on a model

A model answers more questions than the person who built it will ask. An
**app** is a page of controls and results laid out over the model for somebody
who does not need the editor: a reviewer asking what a tenfold sorption
coefficient does to the peak dose, a colleague choosing between three
climates, a meeting that wants to watch the curve move. The **App designer**
tab lays one out; **Run app** then shows it on its own — the controls, the
results, and nothing else of the editor — and each change to a control runs the
model at the values the controls hold.

`examples/biosphere.json` carries one: open it, choose the **App designer**
tab, and press **Run app**.

**An app changes no number the model computes.** Moving a slider runs a *copy*
of the model with the slider's value written in, exactly as *Run at these
values* runs an optimiser's answer. The model keeps its own values and the file
is not touched. The Chart and the Table show the app's last run, with a line
saying what it is — *at the app's controls, 2 away from the model's values —
the model still holds its own* — and **Run** in the editor goes back to the
model's own.

**It is kept in the model file**, under `app`, so a model and its app travel as
one file, and Undo takes back an edit to the app like any other. A rename in
the model follows into the app — of a block, a sub-system, an index or an index
list — as it follows into every equation. Laying out an app moves no number, so
nothing is run and nothing goes out of date.

### Designing an app

The tab is three columns: the parts on the left, the page in the middle, and
the settings of what is selected on the right.

- **Add a part** by dragging it from the list onto the page, where a dashed
  outline shows the cells it will take, or by clicking it, which puts it in the
  first place it fits.
- **Drag a block out of the tree** onto the page: a parameter lands as a slider
  over it — over its one value, or as a factor on every index of one that has
  index lists — and anything else as a chart of it. Several at once make a
  column of sliders with one chart beside them.
- **Move** a part by dragging its body, and **resize** it by the handle at its
  bottom-right corner. The page is a grid of twelve columns across whatever
  width there is, and rows of a fixed height. What a part lands on moves down
  out of its way, and whatever that lands on in turn; nothing is pulled up to
  fill a gap, since a gap on a page is somebody's choice. The arrow keys move
  the selected part a cell at a time, **shift** with an arrow resizes it,
  **Delete** removes it, ⌘D duplicates it and **Enter** goes to its settings.
- **Select** a part to set it up on the right: what it sets or shows, its
  range, its title, and where it is in cells. Every setting has its (i). A part
  that is not set up yet — a slider pointed at nothing, a chart with no series
  — has a dashed red outline, and its settings say what it lacks; the line
  above the page counts them.
- **Start from the model**, on a model with no app, makes a first one: a slider
  for each parameter that carries a distribution, at the spread the
  distribution has; the scenario, where the model has several; a chart of the
  endpoints, or of the last result the model is built up to; and its peak and
  when it peaked.
- **Group parts** in a **panel** or a set of **tabs**, which hold a grid of
  their own: drag a part onto one, or select it and click a part in the list.
  See [Panels and tabs](#panels-and-tabs).
- **Drop a picture file** onto the page for a picture there; see
  [Pictures](#pictures).
- **Draw the model as what it stands for** on a scene's tab, after the pages,
  and show it on a page with a **Scene** part; see [Scenes](#scenes).

With nothing selected, the right-hand column holds the page and the app.
**Pages** are the tabs across the top of the running app — the controls and
the main result on one, the detail on another. **+** adds one, and
right-clicking a page's tab renames, moves or deletes it. Every page reads the
same run, so a slider on one moves the results on all of them.

In the designer the parts are drawn but not used: a slider there does not move
when it is dragged, because dragging it is how it is placed. The results drawn
on it are whichever run the model has, so a chart can be seen at the size it
will be before the app is run.

### The parts of an app

| Part | What it does |
|---|---|
| **Slider** | Sets a number by dragging along a range, with a box beside it for typing one. **Min** and **Max** are the range; **Scale** at *logarithmic* spreads it evenly in the logarithm, which is how a rate spanning decades is best dragged; **Step** makes a linear one move in steps. |
| **Number field** | Sets a number typed into a box, within an optional **Min** and **Max**. |
| **Drop-down**, **Option buttons** | Choose one of a list: the model's scenario, or a parameter's value from the **choices** listed under it, each a label and a number. |
| **Switch** | On or off: whether a block takes part in the run, or a parameter at its **On** or **Off** value — 1 and 0 unless set. |
| **Button** | **Run the model** at the values the controls hold, **run the spread** there (see [The spread of the results](#the-spread-of-the-results)), **put the controls back** where the model has them, or **keep this run**, for a scene to set the next runs against (see [Set against a run kept](#set-against-a-run-kept)). |
| **Time slider** | Moves the time its page shows, along the run's output times, with a button that plays the run. The page's charts, tables, scenes and profiles follow it, and so do the values, gauges and bar charts set to. See [One time for a page](#one-time-for-a-page). |
| **Chart** | The series named, over time, drawn as the Chart tab draws them, on logarithmic or linear axes; drag to zoom, double-click for everything. **Spread** draws the percentile bands of a sampled run behind each line, and the mean as a line of its own. |
| **Value** | One number read off one series, large, with its unit. A **Limit** turns it red above and green below, and it says which. **Of** reads it off the run at the controls, or off the mean, the median or a percentile of a sampled run. |
| **Gauge** | One number as an arc on a dial between **Min** and **Max** — left empty, nought and a round number above the value and the limit. |
| **Bar chart** | One number from each of several series, as bars: the peak dose of every radionuclide. Logarithmic by default, over the six decades below the largest. |
| **Table** | The series named, a column each, at the **Times** given — or at **Rows** of the run's own output times, spread evenly along its list. |
| **Scene** | A scene of the model — its shapes where they are, in plan, from a side or as solids to turn — each filled by what it holds in the run, with a slider along the run's output times. See [A scene on an app](#a-scene-on-an-app). |
| **Profile** | A chain by place: what each slice of a transport, or each cell of a far-field path, holds at one of the run's output times, as a curve along the chain — and of a path as a map too, along it one way and into the rock the other. See [A profile on an app](#a-profile-on-an-app). |
| **Text** | Words on the page, as Markdown: `**bold**`, `*italic*`, lists, and web addresses as links. **Style** makes it a title, a heading or a note. |
| **Panel** | A titled box with a grid of its own, for parts that belong together. |
| **Tabs** | Several grids in the space of one, a tab each, one showing at a time. |
| **Picture** | A picture on the page — a sketch of the system, a map of the site — with a caption if it has one. |

A part given no label or title is named after what it sets or shows.

### Panels and tabs

A **panel** is a box with a title and a grid inside it; a set of **tabs** is
several such grids in the space of one, with a row of tabs to choose between
them. The inputs of one kind go in a panel together; the detail of a result
goes on a second tab beside the first, so the page stays short.

The grid inside is the page's own grid: twelve columns across the container,
and rows of the same height, one of them taken by the title or the tabs. A part
moved in or out keeps its height in rows. A container grows to hold what is put
in it, and pushes what is below it down to make room; it cannot be made
smaller than what it holds.

- **Put a part in** by dragging it onto the container — from the list, from
  the tree, or from elsewhere on the page — or by selecting the container and
  clicking a part in the list. **Take it out** in a part's settings puts it
  back on the page beside the container.
- **The tabs** are chosen on the page, in the designer as in the running app:
  choose one to put parts on it. **+** after the last adds a tab, and
  right-clicking one renames it, moves it or deletes it, with what is on it.
  Which tab is showing is the reader's choice, and is not saved.
- Containers go **three deep** — a panel on a tab of a set of tabs in a panel —
  which is as far as a page stays readable.

Moving or duplicating a container takes its parts with it; deleting one deletes
them.

### Pictures

A **picture** is dropped onto the page as a file, or chosen in its settings
with **Choose a picture…**: PNG, JPEG, GIF, WebP or SVG. It is kept in the model
file itself, so it goes wherever the file goes and the app needs nothing else
to show it. A large picture is made smaller before it is kept — to at most 1600
pixels on its longer side, and less if that is still large — since the file
carries it every time it is saved.

**Fits** shows the whole picture in its box, or fills the box with it and
crops the rest. **Describes** is what a screen reader says for it, and should
say what the picture shows. A picture is only drawn: an SVG runs nothing,
whatever is in it.

### What an input sets

Every input is pointed at one thing in the model, chosen under **Sets**:

- **A parameter** — its value. One with index lists is set at one index, chosen
  from a list per dimension, or at **every one, as a factor**: a slider over
  `Kd ×` at 2 doubles the Kd of every nuclide, each from the value the model
  holds for it. The dimensions left at *every one* are multiplied along; the
  others stay at the index chosen.
- **A compartment** — its value at the start, in the same way.
- **Scenario** — which scenario is live, for a drop-down or option buttons.
- **End of the run** — the end time, for a slider or a number field.
- **A block on or off** — for a switch. Off leaves the block out of the run, as
  **Disable** does in the editor, and a model that cannot run without it says
  so.

An input starts where the model stands. A new slider spans the parameter's
distribution where it has one — the spread an assessment has already argued
for, logarithmic when the distribution is — and a decade either side of its
value where it has none; **Range from the model** puts that back once it has
been changed. A compartment whose value at the start is an equation starts at
the bottom of its range, and a run of the app replaces the equation with the
number set.

Two inputs pointed at the same thing share one value, so a slider and a number
field over one parameter move together. Where one is a factor on a parameter and
another the value of it at an index, the value stands as it is set and the factor is
of the others, wherever the two are on the page.

### What a result shows

A chart, a bar chart and a table show the series of the blocks named under
**Shows**, a row per block. A block with index lists shows every index of a
dimension left at **every one** — `Dose` over the radionuclides is a line, or a
bar, for each — or the one chosen. Anything a run reports can be shown: a
compartment, an expression, a transfer, a parameter, a recorder, what a
far-field path holds. Where every series shares the block, or every one the
index, the labels leave it out and the title says it.

A value and a gauge show one number, so they take one index of each dimension,
and a bar chart one number per series. **Reads** says which:

| Reads | The number |
|---|---|
| At the end | the value at the last output time |
| Peak | the largest value; a value says when it was reached |
| Time of the peak | when the series is largest, in the model's time unit |
| Lowest | the smallest value |
| At the start | the value at the first output time |
| At a time | the value at a time given, on the straight line between the output times either side |
| At the time on show | the value at the time the page's Time slider stands at: see [One time for a page](#one-time-for-a-page) |
| Mean over the run | the average over the span of the run, each stretch weighted by how long it lasts |

They are read off the run's output times, so a peak between two of them is the
larger of the two; a peak worked out as a model output is in [Numbers read off
a finished curve](#numbers-read-off-a-finished-curve).

### One time for a page

A **Time slider** gives its page a *time on show*: one of the run's output
times, which whoever uses the app moves, and at which every part of the page
that follows it is read. Moving it runs nothing: the parts show another time of
the run they already have.

| Part | With a Time slider on its page |
|---|---|
| **Value**, **Gauge**, **Bar chart** | Show their number at the time on show where **Reads** is *At the time on show*, and say the time under it. With any other reading they are what they are on any page: a peak stays the peak. |
| **Chart** | A line down the plot marks the time on show, with a dot on each curve where it crosses. A click on the plot moves the time there; a drag still zooms. The line is in a picture saved of the chart. |
| **Table** | The row at the time on show is marked. Where the table has no row at that time, one is put in for it, in its place among the others. |
| **Scene** | Drawn at the time on show. Its own play button and slider are put away, the strip under it keeps the time in words, and **Opens at** is the Time slider's to say. |
| **Profile** | Drawn at the time on show, as a scene is, its own play button and slider put away. The curves at the times named under **Also at** stay where they are, for the one at the time on show to be watched against. |

The slider goes over the run's output times one by one — by their order, not by
the clock, as a scene's does: a run reported closely through its first century
and sparsely to a million years has as much of the slider for the one as for
the other. The arrow keys step it, and the time is written beside its name.
**▶** plays the run from the time on show to its last, and from the first where
it is at the last; a second press, or a hand on the slider or on a chart, stops
it. A run of more than 240 output times is played in steps of several.

**Opens at**, among the slider's settings, is where the time stands when the
app opens: the output time nearest the number given, and the end of the run
where it is left empty, since at the start of a run most numbers are nought.
Once it has been moved the time is the viewer's. It stays where it was put
through a new run — at the nearest output time, where the new run reports
others — and another page with a Time slider is at the same time, so what was
found on one page is looked at on the next. It is kept for as long as the page
is open and saved nowhere.

One Time slider serves the whole of its page, the parts in its panels and tabs
too, wherever on the page it is put; two on a page move the same time. A page
without one has no time on show: each part goes by its own settings, and a
scene or a profile has its own slider. A value, a gauge or a bar chart reading *At the time
on show* on such a page says what it is missing, and shows the end of the run.

### A profile on an app

A run lists a chain by its ends: what a transport's Begin and End hold, and the
release from a far-field path with what the path holds in all. A **Profile**
part draws the places between — what each holds at one of the run's output
times, against where it is along the chain. Nothing is run again for it: every
slice of a transport and every cell of a path is among what the run worked
out, and the part reads them from the run on show. A run kept by an engine on
this machine is read by the engine, and only the chain comes to the page.

**Along** is the chain, one of three things:

- **A far-field path** worked out on cells: its fracture cells from the inlet
  to the release point, and behind each the layers of the rock matrix. A path
  worked out semi-analytically has no cells, and the part says so.
- **A transport**: its slices from Begin to End, the ones between included,
  which the run reports nowhere else. The part names the transport by its
  Begin, so a rename or a move follows. A transport that is switched off has
  no slices in the run, and the part says so.
- **The blocks listed below**, a place each in the order they are listed:
  compartments drawn one by one along a route, or an expression worked out for
  each of them — a concentration by depth is a profile too. These are read off
  the run's series, as a chart's are.

A place holds what it holds of the nuclide on show — or of all of them, with
**All together** — added up over anything else the chain is indexed by: a path
per landscape object is drawn as all of them together.

| Setting | What it does |
|---|---|
| **Picture** | For a far-field path: *a curve along the path*, or *a map, along it and into the rock*. Any other chain is drawn as a curve. |
| **Of** | For a curve along a path: *everything at each place* — the fracture cell and the rock beside it, added up — or *what is in the fracture*, or *what is in the rock beside it*. |
| **Colours** | For a map: *what each cell holds per metre of depth*, or *what each cell holds*. |
| **Depth** | For a map: the depth into the rock on a logarithmic axis, or on a linear one. |
| **Colour scale** | For a map: *blue*, *green*, *orange* or *grey* — the hue what each cell holds is drawn in, as a Scene part's is. |
| **Scale** | Linear, from nought to the most, or logarithmic over three, six, nine or twelve decades below the most. |
| **Length**, **Unit** | What the chain measures to the point its release is taken at, and the unit that is in. Left empty, the places are numbered from 1 at the inlet, or named where the names fit. |
| **Also at** | For a curve: up to eight times at which it is drawn as well as at the time on show, each at the output time nearest it and in a colour of its own, with a legend under the plot. |
| **Opens on**, **Opens at** | The nuclide and the time the picture starts at. Left alone, all the nuclides together — or the one, where the chain has one — and the end of the run, as a page's Time slider opens. On a page with a Time slider the time is the page's, and **Opens at** is not offered. |

**A curve** has a mark for every place and a line through them: a place holds
one amount, and the line is there to carry the eye from one to the next. On a
logarithmic scale a line that falls under the least the scale shows is drawn
to the foot of the plot and stops there, and is taken up again where it comes
back over it; a place under the least has no mark.

**A map** is of a far-field path: a rectangle a cell, as wide as its place
along the path and as tall as its layer is deep, pale where it holds little
and deep in colour where it holds much. The fracture is a band of its own
along the top, with the water going from left to right, and the rock is under
it: the wall of the fracture at the top, the deepest rock modelled at the
foot. Half an aperture against metres of rock is nothing to draw to scale, so
the band is at none. The layers of a path grow with depth, and on the
logarithmic axis each has room; on the linear one the picture is the rock as
it lies, nearly all of it the deepest few layers.

*Per metre of depth* divides what a cell holds by how deep the cell is — a
layer's thickness, and for the water in the fracture half its aperture — which
is a concentration up to the wetted surface every cell of a path shares. It is
what shows a front going into the rock: by amount alone a thick layer deep in
the rock outweighs a thin one at the wall that is far stronger. A path indexed
by more than its nuclides has no one depth to its layers; it is drawn by
amount, its layers as equal rows, numbered.

**Past the release point.** Where a path's rock goes on beyond the point its
release is measured at, the cells beyond are drawn too, past a dashed rule
marked *release point*: what is in them has been released.

**Length.** A path has a travel time and no length, and a transport is N of
one slice, so the places are numbered. With a **Length** the axis is a
distance, and each place an equal stretch of it: a transport's slices are one
slice repeated, and a path's fracture cells are equal shares of its travel
time, which are equal lengths where the water keeps one speed. The length is
to the release point; cells past it go on beyond it at the same stretch each.

The strip under the picture is the one [a scene has](#a-scene-on-an-app): **▶**
and the slider over the run's output times, the nuclide, the scale, and
**Save**. **The picture** is what is on show as SVG, PNG or JPEG, with a line
over it saying what it is of, or on the clipboard with **Copy as picture**.
**The numbers** has **Table (CSV)**, the same as
a file a spreadsheet opens: a row a place, with a column for each curve, or of
a map a column for the fracture and one for each layer. Pointing at a place or
a cell says its name and what it holds — a cell of a path is named as its
series are, `F3` the third fracture cell and `M3_2` the second layer behind
it — and on a map how deep it lies.

**A colour, and a height on the axis, mean the same amount at every time.**
The scale runs up to the most any place holds at any output time, for the
nuclide on show, so the picture can be watched changing: a front moving along
the fracture while the rock behind it fills.

On a page with a **Time slider** the picture is at the page's time, with every
other part of the page: **▶** and the slider leave the strip, which keeps the
time in words. See [One time for a page](#one-time-for-a-page). What is chosen
on the strip is kept for as long as the page is open and saved nowhere.

`examples/farfield.json` has an app with both pictures of its path.

### The spread of the results

A run of the app is one run, at the values the controls hold. How uncertain the
answer is at those values is a question for many runs: **Run the spread** — a
button on the page, or in the title bar of the running app — runs the model
**Realisations** times at the controls, each time with every input that
carries a distribution drawn afresh, as a probabilistic run does in the editor.

What the controls say is kept:

- **A control moved away from the model's value holds its input there.**
  Whoever moved the slider has said what that input is, so it is not drawn. A
  control still at the model's value leaves its input to the distribution the
  model gives it.
- **A factor scales the distribution.** A slider over `Kd ×` at 2 samples twice
  each nuclide's Kd — the whole distribution, its ends and its middle — which
  is the question a factor asks of an uncertain input.
- A compartment's value at the start, the scenario, a block switched off and
  the end of the run are set, and the realisations share them.

The results read the sample as the controls' parts ask: a **chart** with
**Spread** at *percentile bands* draws the 5–95 and 25–75 bands behind each
line, and the mean as a line of its own where asked; a **value**, a **gauge**,
a **bar chart** or a **table** reads its number off the run, or — under **Of**
— off the mean, the median, or the 5th, 25th, 75th or 95th percentile of the
realisations. The peak of the 95th percentile is the peak of that curve, not
the 95th percentile of the peaks. A part that reads the sample says so under
it, with how many realisations there were.

A sample is of the controls as they stood when it ran. Move one and its bands
go, and the parts that read it say the spread is of other values until it is
run again — or, with **Sampled** at *after every change*, it is run again by
itself once each run of the app is in, which suits a quick model. It keeps
only the series the parts that read it show — or, where none does, the series
the app shows — and a shape that stands for a sub-system as what the
sub-system holds, added up in each realisation, not as each block in it. So a
thousand realisations of a large model cost what the page needs, not what the
model reports. It is also the editor's
sample: the Chart tab draws it, saying it is at the app's controls, and it
replaces any sample the editor held — asking first when that one was the
larger.

### Running an app

**Run app**, on the App designer tab and in [the command box](#the-command-box),
shows the app across the whole window: its title and description
at the top, its pages as tabs, and the parts on the grid they were laid out on.
On a window too narrow for twelve columns — a phone — they stack in one column
in the order the page is read: band by band down the page, and each band
column by column, so a column of sliders comes before the chart beside it.

The page is drawn at 100% to begin with: at most 1400 pixels wide, in the
middle of a wider window. The buttons at the right of the title bar draw it at
another size. **−** and **+** make it smaller and larger, from half to four
times, in the steps a browser's own zoom takes, and the size between them takes
it back to 100%. **Fit** draws the whole page in the window, as large as it
will go: a wide page as wide as the window, a tall one as tall. It stays on
from page to page and as the window changes, until it is pressed again or
another size is chosen. Everything on the page is drawn at the size — the
words, the controls, and the charts and scenes, which are drawn sharper, not
stretched — and a page drawn so large that it is as narrow as a phone's is
stacked in one column, as on a phone. The size chosen belongs to the browser,
not to the app: it is kept for the next time on this computer, and goes with
no file or link. An app can open at **Fit** instead, every time, by its
**Size** setting below. On a phone, which has its own pinch, and in a browser
too old to draw a page at another size, the buttons are not shown.

Each change to a control runs the model: a slider as it is let go, and while it
is dragged too when the last solve took less than about four tenths of a
second. A control moved while a run is going leaves one run owed, made when
that one ends, at wherever the controls then stand — so a slider dragged
through twenty values during a slow solve costs one more run, not twenty. A
control the integration does not read — a dose coefficient, say — is worked
out again rather than solved; see [Edits that do not need solving
again](#edits-that-do-not-need-solving-again). While a run goes the results
fade a little and the title bar says so, with a bar and **Stop**; ⌘↵ runs it
again. After a **Stop** the results are still those of the run before: the title bar
says that a control has been changed since, and has a **Run** button until they are of
the controls as they stand.

The app's own settings, with nothing selected in the designer:

- **Runs** — *whenever a control changes*, or *when Run is pressed*, for a
  model slow enough that one run at a time is enough. The title bar then has a
  **Run** button and says when a run is owed.
- **Opens as** — *the app* opens a file that carries it straight into the app;
  *the editor* opens it as usual.
- **Size** — *as its user chose* opens the app at the size its user last chose
  in that browser, 100% until they choose another; *Fit to the window* opens
  it at **Fit** every time, whatever was chosen before, for a page meant to
  fill whatever screen it is shown on. The buttons still change the size while
  it is open.
- **Offer Edit while it runs** — the way back to the editor, at the right of
  the title bar. Opened from the designer, **Edit** and **Esc** always come
  back to it. Left off, ⌘⇧E (Ctrl+Shift+E) still leaves the app, and `?app=off`
  in the address opens a file that opens as its app in the editor instead —
  the two ways back for its author.

A model that cannot run says why under the title bar, since somebody using the
app has nowhere else to look. The controls keep their values for as long as the
page is open; **Reset** puts them back where the model has them, and opening
another model starts its app there too.

### How an app looks

**Looks**, in the app's settings, is the style the app wears: its colours,
its type, the lines and shadows of its parts. The page in the designer wears it
too, so an app is laid out as it will be seen.

| Style | What it is like |
|---|---|
| **Kompartment** | this tool's own, light or dark as the page is |
| **SaaS** | white cards lifted off a cool grey, rounded and quiet |
| **Swiss** | black rules over each part and no boxes; the type does the work |
| **Neo-brutalism** | thick black lines, hard shadows, a yellow bar |
| **Bauhaus** | black frames, square corners, and the three primaries |
| **Flat** | no lines and no shadows, blocks of colour under a dark bar |
| **Neumorphism** | everything the colour of the ground, raised out of it or pressed in |
| **Claymorphism** | soft, puffed-up shapes on a pastel ground |
| **Newsprint** | paper and ink, a serif face, a masthead over a double rule |
| **Academia** | parchment, a book face, small capitals, a ruled double frame |
| **Luxury** | ivory, thin gold lines, capitals spaced wide |
| **Organic** | sand and moss, no two corners alike |
| **Retro** | cream, warm outlines, a mustard shadow and stripes |
| **Modern dark** | slate cards on near-black, with a violet glow |
| **Terminal** | green on black, one face, a prompt before every label |
| **Cyberpunk** | a neon grid, cyan lines and a hot pink notch on every part |
| **Art deco** | gold on night, a double gold frame, a sunburst behind |

The styles follow the design styles of that name, as collected at
designprompts.dev. A dark style is dark in a light page and the other way
round: the style is the app's, and the editor around it keeps its own. Each
has eight chart colours chosen for its own background and checked against it —
lines next to each other are told apart with colour-blindness as well as
without — and the series take them in the same order on every chart. The
fonts are the ones the computer has: a style names a few that give it its
character where they are installed, and ends in one that is always there.
Nothing is fetched for it.

### Handing an app to someone

An app is saved with its model, so the file is the app. Set **Opens as** to *the
app*, and whoever opens the file sees the app first. `?app` in the address does
the same for any model the address opens: `kompartment.html?model=biosphere.json&app`
is the example's app on its own. Set **Size** to *Fit to the window*, and
whoever opens it sees the whole page in their window, as large as it will go.
Nothing the app does is written to the file, so whoever uses it can move every
control to its end and leave the model exactly as it came. The app is not
written into an `.eco` export; see
[Importing Ecolego projects](#importing-ecolego-projects).

**Share…**, on the designer's toolbar, makes a **link** instead: the whole
model, compressed, in the address itself, after `#m=`. Opening it opens the
model — as its app, unless the box for that is cleared — in any browser, with
nothing stored anywhere: the part of an address after `#` is never sent to a
server, so the link works from this site's static pages and nobody in between
sees what is in it. That cuts both ways. Anybody who has the link has the
whole model, so send it where the file could go.

The link is the model as it was when the link was made; anything changed after
is not in it, so make a new one then. How long it is depends on the model — the
example's is about four and a half thousand characters — and the dialog says
whether it is short enough to go anywhere, long enough that some mail and chat
programs break it (it still works pasted whole), or too long for a browser to
take, when the file is the way to send it. A model opened from a link is not
kept as this tab's draft until it is edited, since the address holds it; see
[The tab remembers what you were working
on](#the-tab-remembers-what-you-were-working-on). Edited, or replaced by another
model, it is taken out of the address, so that the address never names another model
than the one on the screen.

## Scenes

A compartment model is boxes and arrows, and what it stands for is a vault in
rock, a lake in a valley, a canister in clay. A **scene** is the model drawn as
that: boxes, cylinders, rings and outlines, each with a place and a size in
metres, and each saying which blocks of the model it shows. A **Scene** part on
an app then fills every shape by what it holds in the run, with a slider along
the run's output times — where the inventory is, as the run goes, on a picture
of where it is.

`examples/biosphere.json` carries one, a section from the repository up to the
well, on the third page of its app; `examples/landscape.json` carries a plan of
three landscape objects, and on the last page of its app the same objects drawn
as their outlines over a map of the site. Open either, choose the **App
designer** tab and press **Run app**.

**A scene is in three dimensions**, whatever picture is drawn of it. A shape
has a place east, north and up and a size along each; a plan, the scene from
the south and the scene from the east are three flat views of it, each of
which can be cut through, and **3D** is a fourth: the shapes as solids, turned
by hand. So one scene serves several pictures: a vault in plan on one page of
an app, in section on the next, and as a solid to look round on a third.

**It is kept in the model file**, under `scenes`, beside the app, so a model
and its pictures travel as one file. Drawing one is an edit like any other —
Undo takes it back — and it changes no number the model computes, so nothing is
run and nothing goes out of date. A rename in the model follows into what the
shapes show, as it follows into an app. A model holds up to 24 scenes, and a
scene up to 5,000 shapes.

There are three ways to make one, and they make the same thing:

- **draw it**, on a tab of its own in the App designer — see
  [Drawing a scene](#drawing-a-scene);
- **paste it** from a spreadsheet, a row a shape, which is the way to a hundred
  canisters whose coordinates are already in a table — see
  [A scene as a table](#a-scene-as-a-table); or
- **write it**, in the JSON tab or from a program — see
  [A scene from code](#a-scene-from-code).

A scene is not written into an `.eco` export; see
[Importing Ecolego projects](#importing-ecolego-projects).

### Drawing a scene

On the App designer's toolbar, after the pages of the app, are the **Scenes**
of the model. **+** adds one and opens it, a scene's tab opens it in place of a
page, and right-clicking the tab renames the scene, copies it or deletes it.

An open scene is three columns, as a page is: the forms and the shapes on the
left, the drawing in the middle, and on the right the settings of what is
selected — or, with nothing selected, of the scene.

**Drawing.** Choose a form under **Draw** and draw it on the plan:

- a **box** is dragged from one corner to the other;
- a **cylinder** and a **ring** — a cylinder with a bore through it — are
  dragged from the centre outwards; and
- an **outline** is clicked corner by corner, and ended by a double click, by a
  click on its first corner or by Enter. Backspace takes the last corner back.

What is drawn is the shape's footprint. It is given the height of the last
shape drawn or typed — the first is as tall as it is wide — and it stands on
level 0, or on the level the plan is cut at; its height and its level are
numbers on the right. A click without a drag puts down a shape of a size to be
seen. **Esc** drops a shape half drawn; pressed again, it puts the form down.

**Selecting and changing.**

- **Click** a shape, on the drawing or in the list, to select it. Shift-click
  adds it to the selection or takes it out, shift-drag from the ground draws a
  box round several, and ⌘A selects them all. A click on the ground, or Esc,
  selects nothing.
- **Drag** a shape to move it, with everything else that is selected. It moves
  in round steps that follow the zoom — a metre from far off, a centimetre from
  close by — and **Alt** lets it land anywhere; **Shift** keeps the move to one
  direction. The arrow keys move the selection a step, and ten with Shift.
- **Size** a shape by the handles on its four sides, in any view. An outline
  has a handle on each corner instead, on the plan. A shape that is turned is
  sized by its numbers.
- **Delete** removes what is selected, and ⌘D duplicates it.

**Looking.** **Plan** looks down, with north up; **From the south** looks
north, with east to the right; **From the east** looks west, with north to the
right. The wheel zooms about the pointer, dragging the ground moves the view,
and **Fit** shows the whole scene — which a row or a table that puts shapes
out of sight does by itself. The line under the drawing says where the
pointer is, in metres. Shapes are drawn on the plan; in the two views from a
side they are moved and sized. A shape's name is written on it where it
fits; a shape too small for it has it beside it, joined to it by a short
line, where the drawing has clear room.

The box beside the views — **Cut at level** on the plan, **Cut north at** and
**Cut east at** on the other two — shows a cut through the scene in place of
the whole of it from outside, at the number typed into it, in metres. Left
empty, the scene is seen whole, the nearer shapes over those behind them — so
a cut is one way to reach a shape that is inside another, and the list on the
left is the other.

**3D** shows the scene as solids, to see that the shapes stand where they
should: a canister inside its buffer, a tunnel through the rock and not beside
it. Drag it to turn it and shift-drag to move it; the wheel brings it closer,
the arrow keys turn it a step, and a double click puts it back as it opened.
The line under the drawing says where the scene is seen from, or which shape
the pointer is on. A click selects a shape, and shift-click one more, for the
settings on the right; what is selected has its edges drawn bold, and faintly
through whatever stands in front of them, so a shape chosen in the list is
found inside the one that hides it. The cut beside the views is across any of
the three directions here — **Cut at level**, **Cut north at** or **Cut east
at** — and takes away what is above the level, or south or east of the line.
Shapes are drawn, moved and sized in the flat views.

The settings of a shape:

| Setting | What it is |
|---|---|
| **Name** | What the shape is called on a picture. Without one it is called by what it shows. |
| **Form** | Makes a box a cylinder or a ring, or the other way, as near its size as the form goes: a cylinder as wide as the box's narrower side, a box round the cylinder. An outline stays an outline. |
| **Place** | So far **east** and **north** — the middle of the shape as the plan shows it — and the level of its underside **up**, in metres from a point of your choosing. A depth is a level below zero: a vault whose floor is 60 m down stands at −60. A cylinder lying down is placed the same way, by its middle and its lowest level. |
| **Size** | A box's lengths east, north and up; a cylinder's **radius** and **height**, and a ring's **bore radius** too; an outline's **height**. |
| **Stands** | *Upright*, or lying east to west or north to south, for a cylinder or a ring: a tunnel, a pipe, a borehole driven sideways. Its height is then its length. |
| **Turned** | Degrees about the upright through its place, anticlockwise seen from above. |
| **Shows** | The blocks it stands for; see [What a shape shows](#what-a-shape-shows). |
| **Colour** | For a shape that shows nothing — the rock, a wall, the ground — one of ten colours, or plain. |
| **Drawn** | *Filled*, or *as its outline*: a band round the shape with its inside open, so that a map under the plan shows through it. See [A map under the plan](#a-map-under-the-plan). |

A number is typed as it is said here: `2,5` is two and a half. One that a shape
cannot take — a radius of nothing, a bore as wide as its ring — is refused with
a line saying why, and the box goes back to what the shape has.

With nothing selected the right-hand column is the scene: its **name**, how
many shapes it has and how many of them show something, **Put it on the app**,
which adds a Scene part showing it to the page of the app that was last open,
**Table…**, **Make a copy** and **Delete the scene** — and, under them, **Map
under the plan**: see [A map under the plan](#a-map-under-the-plan).

### What a shape shows

Under **Shows** a shape names series as [a result of an app](#what-a-result-shows)
does: a block and, for each of its index lists, **every one** or the one index
chosen. **Add a series** adds another.

What a shape shows is **added up**. A waste form indexed by package and left at
*every one* is all the packages in one shape, and with one package chosen it is
that package; a shape given the waste and the backfill of a vault holds what
the two hold. The nuclides are the exception: a picture is of one nuclide at a
time, or of all of them together, and whoever looks at it chooses which. What
is added up should be counted in one unit, since the key of a picture gives
one — over several it says *mixed units*.

Anything a run reports can be shown — a compartment, an expression, a
transfer, what a far-field path holds — by the name it has in the tree.

**A sub-system can be one shape.** Chosen by its path among **Sub-systems: all
each holds**, a shape shows everything in the sub-system that holds an amount —
its compartments, its waste packages and its far-field paths, and those of the
sub-systems inside it — added up: a vault of hundreds of compartments is one
box. With [arrows](#arrows-between-the-shapes), what moves between it and
another shape is drawn, and what moves inside it is not. A nuclide can still be
chosen, along the index lists everything in it shares.

A shape shows at most 32 series. One read from a file that lists more shows the
first 32, and its settings say so: the sub-system they are in shows them all.

A shape without a name is called by what it shows, without the sub-systems its
block is in and with the index chosen: `Waste [p3]`. A shape that shows nothing
is only drawn — pale, in its colour — and says what is there: the rock a vault
is in, the ground over it.

A shape that shows something the model has not got — a block since deleted, an
index that is gone — is dashed in red on the drawing and marked in the list,
and its settings say what it lacks.

### A row of shapes

Under **A row of it**, in a shape's settings, the shape is repeated: the
canisters along a tunnel, the vaults side by side, the layers of a soil.

| Setting | What it is |
|---|---|
| **How many** | In all, counting the shape itself: 5 makes four more. |
| **Step** | How far each is from the one before: east, north and up, in metres. |
| **Each shows** | *The same in each*, or *the next of* an index list the shape shows one index of. |

**Make the row** makes them, after the shape in the list, and selects the row.
Along an index list the first shape shows the index it was given, the next the
index after it, and so on down the list: a canister showing `Waste [p1]`,
repeated along `Package`, is a row of canisters showing `p1`, `p2`, `p3` and
on. The row ends where the list does, however many were asked for, and a line
says how long it came to. What the shape shows besides — a series of no index
of that list — every shape of the row shows alike.

### A scene as a table

**Table…**, over the drawing, shows the shapes of the scene as text: a row a
shape under a row of column names, with a tab between two cells, which is what
a spreadsheet takes pasted and gives back copied. **Copy** puts it on the
clipboard. Change it in the spreadsheet — or make the rows there, from the
coordinates of a drawing — paste it back over the text, and **Use these
shapes** makes the rows the scene's shapes, in one step that Undo takes back.

| Column | What it holds |
|---|---|
| `name` | What the shape is called. |
| `form` | `box`, `cylinder`, `ring` or `outline`. The one column a table must have. |
| `x`, `y`, `z` | Its place, in metres: east and north of its middle as the plan shows it, and the level of its underside. |
| `dx`, `dy`, `dz` | A box's lengths east, north and up. |
| `radius`, `inner`, `height` | A cylinder's or a ring's radius, a ring's bore radius, and the height — an outline's too. |
| `axis` | `x` or `y` for a cylinder or a ring lying along it; empty for one that stands. |
| `turn` | Degrees anticlockwise. |
| `points` | An outline's corners, from its place: `0 0; 10 0; 10 5`. |
| `colour` | For a shape that shows nothing: `slate`, `blue`, `teal`, `green`, `olive`, `amber`, `orange`, `red`, `purple` or `brown`. |
| `hollow` | `yes` for a shape drawn as its outline; empty, or `no`, for one filled. |
| `shows` | What it shows: `Waste [Package=p1]; Backfill` — or a sub-system by its path, for all it holds: `Vault.NearField`. |

The columns can come in any order, and one left out — or a cell left empty — is
as a new shape has it: a metre each way, at the origin. A decimal comma is
read, as in `2,5`, and so are spaces between thousands. A row that cannot be
read is named with what is wrong with it — *Row 14: 'abc' in 'x' is not a
number* — and nothing is changed until every row can.

### A map under the plan

A scene can lie over a map: a site map, an air photo, a drawing of the
facility — a picture placed by its edges in the scene's own metres, so that
the shapes are drawn over what they stand for, and an app's pictures of the
plan show where the inventory is on the ground it is in.

With nothing selected, the scene's settings end in **Map under the plan**.
**Put a map under the plan…** takes a PNG, a JPEG or a WebP picture and lays it
across what the plan shows, as large as fits, its proportions kept, and drawn
pale. Then:

| Setting | What it does |
|---|---|
| **Its edges** | Where the picture's sides lie, in metres: **West** and **East**, **South** and **North**, as the shapes are placed. A map whose corners are known in the coordinates the scene is drawn in is put where it belongs by typing them. The picture is stretched to its edges. |
| **Drawn** | *As it is*, *a little pale*, *pale* or *very pale*: the picture washed towards the ground of the picture it is under, so that the colours of the shapes stand out over it. |
| **Colours** | *Its own*, or *greys*: a map in colour drawn in greys, so that its colours are not taken for what a shape holds. |
| **Replace…** | Another picture in its place, between the same edges. |
| **Take the map away** | Takes it out of the scene. Undo puts it back, as it does every change here. |

**A shape drawn as its outline.** A filled shape hides the map under it. Under
**Drawn**, in a shape's settings, **as its outline** draws it as a band round
its outline, the inside open to the map: a lake, a field, a landscape object
over the map of it. One that shows something is banded in the colour of what
it holds, as it would have been filled, and its name and its number are
written on a halo of the ground, to be read over the map. In three dimensions
it is a solid, as any shape is.

**Where it is drawn.** The map is under the plan, cut through or not: in the
editor, and in every picture an app draws of the plan — on the page, saved as
a picture, in a strip of times and in a picture that moves — between the
picture's title and its key. It is not under the views from the south and the
east, nor in three dimensions, nor in the files of the run for ParaView and
Tecplot. On the dark theme it is washed towards the dark ground.

**It is kept in the model file**, as the picture itself, so that a model and
its map travel as one file. That is why a map is kept small: at most 2,048
pixels along its longer side, and 2 MB in the file. A larger picture is made
smaller as it is put in — in its own type, or as a JPEG where only that fits —
and a line says what was done to it. 2,048 pixels across a few kilometres is a
pixel to a metre or two; for a closer look, a map of only the part the scene
is in.

**A map is a picture, not a survey.** It carries no coordinates of its own: a
world file or a georeferenced TIFF is not read, the edges are typed, and the
top of the picture is the north of the scene.

### A scene on an app

A **Scene** part shows a scene on a page of the app: drag it from the list of
parts, or press **Put it on the app** in the scene's settings. Several parts
can show one scene, each in a view of its own.

| Setting | What it does |
|---|---|
| **Scene** | Which scene it shows. **Draw the scene** opens the scene to be drawn. |
| **View** | **Plan**, **From the south** and **From the east** are flat. **3D** is the scene as solids, which whoever looks at the app turns; see [A picture in three dimensions](#a-picture-in-three-dimensions). |
| **Seen from, in degrees** | For 3D, where the picture opens. **Round from the south**: 0 is from the south, 90 from the east, 180 from the north and 270 from the west. **Up from level**: 0 is level with the scene and 90 straight above it. Left empty they are 30 and 30 — a little east of south, and above. |
| **Cut across** | For 3D, which way its cut goes: *a level, as the plan*, *north, as from the south* or *east, as from the east*. |
| **Cut at level**, **Cut north at**, **Cut east at** | Left empty, the view shows the scene whole from outside. With a number a flat view shows the cut through the scene there — a level for the plan, a distance north or east for the other two — and only what the cut passes through: the waste in its vault in the rock, each a band round the next. In 3D the cut takes away what lies on the side the picture opens from, and the rest stands with its cut faces showing. The box says how far the scene reaches. It is where the picture opens cut: whoever looks at the app moves the cut with **Cut** under the picture. |
| **Colours** | *What each shape holds*, or *that per m³ of the shape* — the same over the volume of the shape as it is drawn, which is a concentration where the shapes are drawn to size. |
| **Of**, **Limit** | *The run at the controls*; or, of the app's sample, the mean, the median or a percentile of what each shape holds in each realisation, or *the chance of being over a limit* — the **Limit**, in the unit of the colours. See [Coloured by the spread](#coloured-by-the-spread). |
| **Against** | *Nothing*, or *a run kept*: the picture is then of the difference from it, either side of nought. See [Set against a run kept](#set-against-a-run-kept). |
| **When** | *At the time on show*, which the strip moves; *at several times, side by side*, a picture for each of the **Times** named; *at the peak over the run*; or *the time of the peak*. See [At several times, and at the peak](#at-several-times-and-at-the-peak). |
| **Scale** | Linear, from nought to the most, or logarithmic over three, six, nine or twelve decades below the most. |
| **Colour scale** | *Blue*, *green*, *orange* or *grey*: the hue what the shapes hold is drawn in, from next to the page for the least to far from it for the most. Each is one hue at the same lightnesses, so a step means as much in each; grey has no hue, for print in black and white. A picture of when the peak falls keeps its violet, and one set against a run kept its red and blue. |
| **Heights** | For a picture from a side, or in three dimensions: heights *as long as lengths across*, or so many times as long. See [Heights drawn longer](#heights-drawn-longer). |
| **Shapes** | In three dimensions: how the picture opens drawing each shape — *solid*, *see-through 25 %*, *50 %* or *75 %*, or *hidden* — chosen from the menu of them whoever looks at it has. See [A picture in three dimensions](#a-picture-in-three-dimensions). |
| **Arrows**, **Drawn** | *None*, *the net flux between shapes* or *one each way*: what the model's transfers carry from one shape to another, drawn over the picture as arrows as wide as what each carries; **Drawn**, *every one* or *the largest* 10 to 200. See [Arrows between the shapes](#arrows-between-the-shapes). |
| **Opens on**, **Opens at** | The nuclide and the time the picture starts at. Left alone, all the nuclides together — or the one, where the shapes show one — and the end of the run, as a page's Time slider opens. On a page with a Time slider the time is the page's, and **Opens at** is not offered; nor is it for a picture that stands still. |
| **Names and numbers on the shapes** | Each shape's name, and under it what it holds at the time on show, on every shape large enough for them. A shape too small for its name has the name alone beside it, joined to it by a short line, where the picture has clear room for it — on no shape, no other name and no arrow: up to 24 of them, the largest shapes first. |
| **A key to the colours** | The key at the foot of the picture. With arrows drawn it is **Keys to the colours and the arrows**, and the key to their widths stands beside it. |

Before the model has run, the picture is the scene alone — over its map, on
a plan of a scene that has one. With a run, every
shape that shows something is filled by what it holds at one of the run's
output times, pale for the least and deep for the most. A shape with nothing of
the nuclide on show is left empty, with a dashed edge, and a shape that shows
nothing stays pale in its own colour. At the foot of the picture are a scale
bar with the directions of the view, and the key: the nuclide and the unit, and
the least and the most the colours stand for.

The strip under the picture is like the one
[a run on the diagram](#a-run-on-the-diagram-and-the-grid) has:

| | |
|---|---|
| **▶** | Plays the run from the time on show to its last, and from the first where it is at the last. A second press, or a hand on the slider, stops it. |
| **The slider** | Goes over the run's output times one by one — by their order, not by the clock. The arrow keys step it, and the time is written beside it. |
| **The nuclide** | The nuclides the shapes are of, and **All together**. |
| **The scale** | The part's own setting, for whoever is looking to change. |
| **Save** | A menu in two parts. **The picture** is what is on show — its time, its nuclide, its scale — as SVG, PNG or JPEG, with a line over it saying what it is of, or on the clipboard with **Copy as picture**; a picture in three dimensions is saved as PNG or JPEG. **The run** is every time of it, as a picture that moves or as files for ParaView or Tecplot: see [The run saved whole](#the-run-saved-whole). |
| **Cut** | *Seen whole*, or cut — in three dimensions at a level, north or east; a flat view the way it is cut — with a slider that moves the cut through the scene, from one end of it to the other, and beside it where the cut is. It starts as the part cuts the picture. Once the picture has been cut, the slider stays when it is seen whole again, greyed, so that nothing on the strip moves. |
| **Reset view** | Under a picture in three dimensions: puts it back as it opened. Under a flat one, once its cut has been moved: puts the cut back. |

Pointing at a shape outlines it, and the strip says its name and its number;
pointing at an arrow, what it carries.

**A colour means the same amount at every time.** The scale runs up to the
most any shape of the picture holds at any output time, for the nuclide on
show, so the picture can be watched changing: a vault paling while the rock
round it deepens.

**A picture is drawn to one scale both ways,** a metre across a metre up, as on
a drawing — unless its **Heights** are drawn longer: see below.

What is chosen on the strip — the time, the nuclide, the scale — is kept for as
long as the page is open and saved nowhere: the part's settings say where a
picture starts. The picture wears the look of the app, as its charts do.

On a page with a **Time slider** the picture is at the page's time, with every
other part of the page: **▶** and the slider leave the strip, which keeps the
time in words, the nuclide, the scale and **Save**. Two scenes on such a page —
a plan beside a section, say — move together. See
[One time for a page](#one-time-for-a-page).

### Heights drawn longer

A section through something thin is a line where a metre up is drawn as long as
a metre across: a vault eight metres high and two hundred long, layers of soil
centimetres thick over hundreds of metres. **Heights** on a Scene part draws
them 2, 5, 10, 20, 50 or 100 times as long as lengths across, on a picture from
a side and on one in three dimensions; a plan has no heights to draw longer.

- The scale bar is of lengths across, and says by how much heights are drawn
  longer: *20 m · heights ×10*.
- Everything the picture says in metres — a cut, how far the scene reaches —
  is of the scene as it is, and so are the files for ParaView and Tecplot,
  which those programs stretch for themselves.
- Arrows are drawn on the picture as it is drawn, and so have more room on a
  section drawn longer: see below.

### Arrows between the shapes

With **Arrows** set, a Scene part draws over its shapes what the model's
transfers carry from one shape to another at the time on show, each arrow as
wide as what it carries:

| | |
|---|---|
| **The net flux between shapes** | One arrow between two shapes, pointing the way more goes: what goes one way less what comes back. It turns round when the flux does. |
| **One each way** | An arrow for each way something goes, side by side. |

- **What counts.** A transfer from a block one shape shows to a block another
  shows is that pair's. A source into a block a shape shows enters the scene,
  and a transfer to a block no shape shows, or out of the model, leaves it.
  What moves between two blocks of one shape stays in it and is no arrow. A
  shape that shows a block at some of its indices — one zone of several, say —
  has the arrows of those alone. A far-field path counts as a block, with what
  goes into it and its release, and so does a set of waste packages, with its
  release. Decay and ingrowth move nothing from one place to another and are
  not drawn.
- **Where they go.** Shapes that meet are joined by a short arrow across the
  middle of the edge they share. Shapes apart are joined by an arrow that bows
  a little to its right, from where it leaves the one to where it reaches the
  other. What leaves the scene is a short arrow out through an edge of its shape
  that faces away from the middle of the picture and has nothing beyond it;
  from a shape with others all round it the arrow crosses as little of them as
  it can, out to where nothing is. What enters the scene is the same arrow
  pointing in. Names and numbers keep clear of where an arrow is drawn at any
  time of the run, and go over one only where their shape has no other room.
- **How wide.** The part's **Scale** sets the widths too, up to the most any
  arrow carries at any output time: the thickest arrow is that most, and the
  thinnest is what is at the foot of the scale or under it. An arrow that
  carries nothing at the time on show is not drawn. The key to the widths says
  what they are counted in: the unit of what the shapes hold, per unit of the
  model's time, *Flux · Bq/year*.
- **Pointing at an arrow** marks it, and the strip says what it carries at the
  time on show and by which transfers: *Repository → Geosphere: 2.198e5
  Bq/year, by Release*. Of a net arrow with something going both ways it says
  how much goes each way.
- **A shape that cannot be seen** from where the picture is seen — under
  another in a plan, or inside another in three dimensions — has none of its
  arrows drawn, and the strip says how many are not.
- The arrows are worked out from the run on show, once for each nuclide chosen;
  until they come the strip says *Working out what moves between the shapes…*
  and the arrows already drawn stay as they are. A run kept by an engine on this
  machine is read by the engine, and only the arrows come to the page.
  They are in a picture saved as SVG, PNG or JPEG, and in a moving picture. The
  files for ParaView and Tecplot hold what each shape holds, not the arrows.
- While a picture in three dimensions is being turned, its arrows wait until
  it stands still.
- **How large.** Arrows are drawn as large as the shapes on the picture make
  room for: at their full size where the shapes they join are about eighty
  pixels across, smaller on smaller ones — every arrow of a picture alike, so
  that a width still says how much one carries against another. An arrow whose
  shapes are too small on the picture to carry one, under about twelve pixels
  across, is left out, arrow by arrow: a section of caissons in a vault draws
  the arrows between the caissons, the vault and the rock, and leaves out those
  between the small shapes inside. The strip says how many are drawn and why
  not the others — *500 of 815 arrows are drawn (312 with shapes too small
  here, 3 with a shape hidden from view)* — or, where none can be, *The arrows
  are left out: the shapes are too small on this picture to carry them*. A cut,
  a larger part, or [heights drawn longer](#heights-drawn-longer) brings them
  back.
- **Drawn.** *Every one*, or only *the largest* 10, 20, 50, 100 or 200 of those
  the picture has room for — by the most each carries at any time of the run,
  so that the same arrows are drawn at every time. A scene of hundreds of
  shapes has hundreds of arrows, and those that carry most are what is looked
  for. The strip says how many of how many are drawn.

### At several times, and at the peak

A picture that moves is read on a screen; one for a report has to say what the
run does standing still. **When**, in a Scene part's settings, gives three
pictures that do:

| | |
|---|---|
| **At several times, side by side** | A picture of the scene at each of the **Times** named — up to twelve, in the model's time unit, typed as `100, 1000, 1e4` — in as many rows and columns as make each picture largest, each with its time over it. They are on one scale, the scale of the whole run, under one key and one scale bar, so that one colour is one amount in all of them. |
| **At the peak over the run** | Each shape filled by the most it holds at any time, each at its own time: where the inventory gets highest, whenever that is. The colours and the key are the ones the picture has at a time, so a peak reads against the run. |
| **The time of the peak** | Each shape filled by when it first holds its most, on a scale of times from the run's first output time to its last, in a colour of its own — violet, from pale for early to deep for late — so that it is not read as an amount. |

- A time named is drawn at the run's output time nearest to it, as the table
  of a Table part is; two names nearest the same output time are one picture.
- The time of a peak is laid out by its logarithm where the part's **Scale**
  is logarithmic, from the first output time after nought — every output time
  before it is at the foot of the scale — and evenly where it is linear.
- A shape that never holds anything above nought has no time of a peak, and
  is left empty with a dashed edge.
- **Arrows** at several times are drawn on each picture at its time. On the
  picture of the peaks each arrow is drawn at its own peak, the most it
  carries either way at any time, and pointing at it says when that was. The
  picture of when the peaks fall draws no arrows: it has no one time to draw
  them at.
- The three stand still: the play button and the slider leave the strip, which
  says what the picture is of, and the page's Time slider, where there is one,
  does not move them. Pointing at a shape says its number and when: *Vault: at
  most 2.4e10 Bq, at 3000 year*, or on a picture of several times, the time of
  the picture pointed at.
- **Save** keeps what is on show: the pictures side by side are one file, with
  a line over them saying what they are of. *Animation (GIF)* is for the time
  on show only; the files for ParaView and Tecplot are the whole run as ever.
- In three dimensions the pictures side by side are each seen from where the
  first is, and turned together; pointing at a shape there names it on a single
  picture only.

### Coloured by the spread

Where the app samples its spread (*The spread of the results*), a Scene part
can be coloured by what each shape holds across the realisations rather than in
the one run at the controls. **Of**, in its settings:

| | |
|---|---|
| **The run at the controls** | What each shape holds in the run, as a scene is drawn without a sample. |
| **Mean**, **median** or a **percentile** | Of what the shape holds in each realisation: its series added up realisation by realisation — over its volume, where its colours are per m³ — and then the mean, or the 5th, 25th, 50th, 75th or 95th percentile of those sums at each output time. A percentile is the value at its place among the realisations sorted, as the bands of a chart are. |
| **The chance of being over a limit** | The share of the realisations in which the shape holds more than the **Limit** at each output time — more than, not as much as — from 0% to 100%. The limit is in the unit of the colours: `Bq` where they are of what a shape holds, `Bq/m³` where they are per m³. |

- A shape is its own sum first and a statistic after. The median of a shape of
  three compartments is the median of what the three hold together, not the
  three medians added up, which is what no one realisation held.
- It is drawn once the spread has been run at the controls as they stand —
  **Run the spread**, or after every change of a control, as the app's
  settings say. Move a control and the strip says the spread is of the
  controls as they were until it is run again.
- A chance is on a scale from nothing to certain, whatever the most it comes
  to: evenly, or by its logarithm, down to one in a million on *Log, 6
  decades*, which is the scale for rare exceedances.
- With **When** at the peak each shape is at the peak of its statistic: the
  most its median comes to at any time, which is the peak of the curve a chart
  of the median draws — not the median of each realisation's own peak. At the
  time of the peak, when that is.
- The realisations are the ones the *Categories of realisation* keep, where
  they have been narrowed in the editor, as the bands are.
- A shape whose series the sample does not keep shows nothing, and the strip
  says how many there are. The app's own sample keeps what its pictures of the
  spread show, a shape that stands for a sub-system as one sum for each
  nuclide; one the editor ran keeps what it was asked to.
- No arrows are drawn: what moves is of the run, not of the realisations.
- **Save** keeps the picture, and a moving picture of it. The files for
  ParaView and Tecplot are of the run, and are not offered for a picture of the
  spread.
- A picture of the spread reads every series of every shape at every
  realisation and output time, up to two hundred million numbers; more is
  refused, and one nuclide rather than all of them together is the way round.

### Set against a run kept

A Scene part can be coloured by how the run on show differs from another: a
run kept beside it. **Against**, in its settings:

| | |
|---|---|
| **Nothing** | The run as it is. |
| **A run kept** | What each shape holds in the run on show less what it holds in the run kept, at each output time: red where this run holds more, blue where it holds less, grey where the two are the same — on a scale either side of nought, up to the most the difference comes to either way over the run. |

- A run is kept by a button of the app whose **Does** is *Keep this run*, or in
  the editor with **Run beside → Keep this run**; one opened with **Run beside
  → Open a run…** can be set against too. Keep one, change the controls — a
  scenario, a value — and every run after is set against it. A run the app
  keeps is of the model at the app's controls.
- With more than one run kept, the strip under the picture chooses which, and
  starts on the one kept last. Until a run is kept the picture is of the run
  itself, and the strip says so.
- With **When** at the peak each shape is coloured by the difference of the two
  peaks: the most it holds in this run less the most it holds in the run kept,
  whenever each comes. At the time of the peak, by how much later or sooner it
  comes, in the model's time.
- On a scale of decades a difference is placed by its size either way: on
  *Log, 6 decades* everything nearer nought than a millionth of the most is
  grey, and the key says where that is.
- A shape is set against the same series in the run kept, by name and in the
  same unit. One the run kept has not got shows nothing, and the strip says how
  many there are. Where the run kept was reported at other output times, it is
  read at this run's on a straight line between its own; outside its times it
  has no number.
- Pointing at a shape says by how much it differs — in its unit, and as a share
  of what the run kept holds — and the two numbers: *Waste 02: 223 Bq (0.001 %)
  less than in the run kept at 07:55 (2.164e7 Bq against 2.164e7 Bq)*. On a
  scale of decades a difference that small can still be a deep colour, since
  the scale is of the differences, not of the amounts: the share says how
  large it is.
- No arrows are drawn: what moves is of one run. **Save** keeps the picture,
  and a moving picture of it; the files for ParaView and Tecplot are of the
  run, and are not offered for a picture of a difference.
- Six runs can be kept at once. The app's button makes room for one more by
  letting go of the oldest it kept. The runs an assessment stored are not
  among those a scene can be set against.

### A picture in three dimensions

With **3D** for its view a Scene part draws the scene as solids, lit from the
upper left and with their edges drawn, and whoever looks at the app turns it:

| | |
|---|---|
| **Drag** | Turns it: sideways goes round the scene, up and down over it and under it. |
| **Shift-drag**, or a drag with the right button | Moves it across. |
| **The wheel** | Brings it closer and takes it away, about the pointer — once the picture has been clicked. Until then the wheel scrolls the page, as it does over anything else on it; with Ctrl or ⌘ held it is the picture's at once. |
| **The keys** | On a picture that has been clicked, or reached with Tab: the arrows turn it 15° a press, **+** and **−** bring it closer and take it away, and **Home** puts it back. |
| **A double click**, or **Reset view** | Puts it back as it opened: seen from where its part says, whole, in the middle, and cut where it cuts it. |
| **On a touch screen** | One finger turns it; two bring it closer and move it. |

The run is read onto it as onto a flat view — the slider, the nuclide and the
scale are the same strip — and a step of the time changes the colours of a
picture that stays as it was turned.

**It is drawn as from far away.** What is parallel in the scene is parallel on
the picture and nothing is smaller for being further off, so the scale bar
holds for whatever lies across the view. Beside the bar three arrows say which
way east, north and up point as the picture stands, and the line over a saved
picture says where it is seen from: *3D from the south-east, 30° up*.

**The colours are the key's, lit.** A face that looks into the light has the
colour the key gives for what its shape holds; a face turned from it is darker,
by up to three tenths, which is what makes a box look like one. For the number
itself, point at the shape: its edges are drawn bold, and the strip says its
name and what it holds.

**A cut opens towards whoever looks.** It takes away what lies on the side the
picture opens from — above a level, or south or east of a line, for a picture
seen from the usual place — and what is left stands with the faces the cut
made, each in its shape's colour: the waste in its vault in the rock. Turning
the picture does not move the cut; seen from behind, what is left is seen from
outside. **Cut** under the picture moves it: whole, or across a level, north
or east, and its slider takes the cut through the scene.

**Shapes can be seen through, or left out.** **Shapes**, beside **Reset
view**, lists the scene's shapes, with a tick on each that is drawn; each
opens the ways it can be: *Solid*, *See-through 25 %*, *50 %* or *75 %* —
that much of what lies behind it shows through it — or *Hidden*. To see what
is inside a shape, see through it or hide it; to look at a few shapes of
many, hide the rest. A scene of more than two dozen shapes is listed by group,
a row of shapes made together being one (`Gravel E 01` to `Gravel E 13` are
*Gravel E*), each group with the same ways for all of it at the top. A
right-click on a shape, without a drag, offers to hide it or see through it,
its group likewise, or to hide all but it or all but its group, and to show
every shape solid again.

What lies behind a shape seen through is drawn, its edges too, and the
pointer finds a solid shape seen through another — and the one seen through
where nothing solid is behind it. A shape left out is not drawn, not found
under the pointer and given no name, and an arrow to it is counted among
those with a shape hidden from view. The button says how many are hidden and
how many seen through; **Reset view** brings back how the part opens, which
its settings say under **Shapes**. A picture saved is as it is drawn; the
files for ParaView and Tecplot hold every shape.

**Names and numbers** are painted where a shape is seen, on what is seen of it
where that has room for them — or the name beside it, as on a flat picture —
and are left off for the moment the picture is being turned. A shape inside another is seen where a cut opens it.

**It is saved as PNG or JPEG**, at twice its size on screen, or copied; SVG is
for the flat views, which are drawings.

**It needs WebGL 2**, which the browser draws it with. Where that is missing or
switched off the part says so in the picture's place, and the flat views show
the same scene.

Where a picture has been turned to is kept as the time and the nuclide are: for
as long as the page is open, and saved nowhere. **Seen from** says where it
opens.

### The run saved whole

A saved picture is one time of the run. Under **The run**, the **Save** menu
of the strip has three ways to save all of it:

| | |
|---|---|
| **Animation (GIF)** | The picture as it stands — its view, as it is turned and cut, its nuclide and its scale — at each of the times **▶** plays, as one picture that moves. |
| **For ParaView** | The scene as solids, with the run on them: a `.zip` to unpack and open in ParaView. |
| **For Tecplot** | The same as one text file, a `.dat`, which Tecplot opens. |

They are there to choose once the model has run and the shapes show something
of the run; until then the menu says *after a run*, or *nothing to show*.
While a run is being saved the strip says how far it has come — *Saving the
run: picture 12 of 240…* — and the picture and its strip wait for it. Then the
strip says what was saved: *Saved for ParaView: 61 times, from 0 to 1e6 year,
with 5 variables.*

**The animation** plays wherever a still picture shows: on a page, on a slide,
in a mail. It has the times the play button shows — every output time of a run
of up to 240, and of a longer run every so many of them, with the first and
the last — each for as long as on screen, and the last for a second and a half
before it starts again. It is drawn at twice its size on screen, or at its
size on screen where twice would be more than three million dots. A GIF has
256 colours, and they are chosen once for the whole run, so a colour is the
same from one picture to the next.

**The files for ParaView and Tecplot hold more than a picture does.** A
picture is one view of one nuclide. These are the scene itself, every shape a
solid, with what each shape holds of *every* nuclide at every output time — to
be cut, coloured, measured and played by a program made for that.

- Each shape is made of cells that fill it: a box of one, a cylinder or a ring
  of 24 round its axis — fewer in a scene of hundreds of round shapes — and an
  outline of one for each triangle of its figure. The cells of a shape add up
  to the volume of the shape: a circle is written as the polygon as large as
  it, a little wider at its corners.
- On every cell there is **Shape**, the number of the shape it is a piece of,
  and a variable for each nuclide the shapes are of — `Tc-99 [Bq]` — with
  **All nuclides** where there are several. A variable is what the shape
  holds, or that per m³ of the shape where the part's **Colours** says so, and
  is the same on every cell of a shape.
- Lengths are in metres, as the scene has them: x east, y north, z up. Times
  are in the model's time unit.

**For ParaView** the archive holds `scene.pvd`, a `.vtu` for each time,
`shapes.csv` — the shapes' numbers, names, forms and volumes, and what each
shows — and a `README.txt` that says what is what. Unpack it, open `scene.pvd`
and press **Apply**; then choose the variable that colours the scene, and step
through the times. A shape that holds nothing of a nuclide, or shows nothing
at all, is *not a number* there, which ParaView draws in a colour of its own.

**For Tecplot** the file has a zone for each time, all of one strand, so that
Tecplot steps through them as through a solution, with the variables at the
centres of the cells. The shapes that show nothing are a zone of their own,
there at every time. A Tecplot file has no way to say *no number*: a shape
that holds nothing of a nuclide is 0 in it.

**A file is kept to a size.** Where every nuclide at every time would come to
more than 128 MB, fewer of the times are written — every second of them, or
every third, always with the first and the last — and where that would leave
fewer than 24, the file is of the nuclide on show alone. No file holds more
than 10,000 times. Which times were written is said on the strip, and in the
file.

### A scene from code

In the model file a scene is a `name` and its `shapes`, and the **JSON** tab
takes one typed or pasted:

```json
"scenes": [{
  "name": "Tunnel",
  "shapes": [
    { "id": "s1", "name": "Rock", "form": "box",
      "at": [0, 0, -70], "size": [120, 30, 30], "colour": "slate" },
    { "id": "s2", "form": "cylinder", "at": [0, 0, -62], "radius": 4, "height": 110, "axis": "x",
      "series": [{ "block": "Backfill" }] },
    { "id": "s3", "form": "cylinder", "at": [-50, 0, -60], "radius": 0.5, "height": 5,
      "series": [{ "block": "Waste", "index": { "Package": "p1" } }] }
  ]
}]
```

`at` is east, north and the level of the underside, in metres. A box has a
`size` — east, north and up; a cylinder a `radius` and a `height`, and an
`axis` of `x` or `y` where it lies down; a ring those and its `inner` radius;
an outline its `points`, as easts and norths from `at`, and a `height`. `name`,
`turn`, `colour`, `hollow` and `series` are there where they are set, and
`series` names what the shape shows as a result of an app does. An `id` left
out is given.

A scene's `map` is its picture, `src`, as a data URL of a PNG, a JPEG or a
WebP; its edges, `box`, as `[west, south, east, north]` in metres; and, where
they are set, `pale`, from 0 to 0.9, and `grey`, `true`.

From Python the same scene is a few lines, and a row along an index list is
one:

```python
import kompartment as kp

m = kp.Model.load('repository.json')
m.add_scene('Tunnel')
m.add_scene_shape('Tunnel', 'box', name='Rock', at=[0, 0, -70], size=[120, 30, 30], colour='slate')
m.add_scene_shape('Tunnel', 'cylinder', at=[0, 0, -62], radius=4, height=110, axis='x',
                  series=[{'block': 'Backfill'}])
first = m.add_scene_shape('Tunnel', 'cylinder', at=[-50, 0, -60], radius=0.5, height=5,
                          series=[{'block': 'Waste', 'index': {'Package': 'p1'}}])
m.repeat_scene_shape('Tunnel', first, count=20, step=[5, 0, 0], along='Package')
m.save('repository.json')
```

`update_scene_shape`, `move_scene_shapes`, `duplicate_scene_shapes`,
`remove_scene_shapes`, `reform_scene_shape`, `rename_scene`, `duplicate_scene`,
`remove_scene` and `set_scene_map` are the rest, and `m.scenes` is the scenes as read. They
keep the rules the designer keeps, and refuse what it refuses in the same
words. The part of the app that shows a scene is put on a page in the App
designer.

## The project format

A model is one JSON object. The smallest useful one:

```json
{
  "name": "Two boxes",
  "simulation": {
    "start_time": 0, "end_time": 100, "output_points": 200,
    "spacing": "log", "solver": "ndf", "rtol": 1e-6, "abstol": 1e-9
  },
  "parameters":   [{ "name": "k", "value": 0.03, "unit": "1/year" }],
  "compartments": [{ "name": "A", "initial": "1e10" },
                   { "name": "B", "initial": "0" }],
  "transfers":    [{ "name": "T", "from": "A", "to": "B", "rate": "k" }]
}
```

Blocks:

| Key | Meaning |
|---|---|
| `compartments` | State variables. `initial` is a number or an equation. `dydt` is an optional extra term in the rate of change, added to what the transfers and decay give; it may read the compartment itself — see [An explicit dy/dt term](#an-explicit-dydt-term). `handle_decay` (default true) adds decay and ingrowth. `non_negative` (default true) stops the solver carrying the inventory below zero. |
| `transfers` | `from` -> `to`, either of which may be `null` for a source or sink. `rate` is multiplied by the donor compartment unless `"multiply_by_donor": false`, in which case it is an absolute flux — one setting for the whole transfer, which an entry cannot change. Several transfers may join the same two compartments; their fluxes add. A flux indexed by a dimension one of its ends has not got needs `"sum_extra_indices": true` to say that the total is meant — see [Ends of different dimension](#ends-of-different-dimension-and-sum-extra-indices). |
| `parameters` | Constants: a `value`, and a `pdf` where a probabilistic run is to draw it. See [Distributions](#distributions). |
| `expressions` | Algebraic quantities evaluated from the state each step. They may reference each other, and themselves [at another index](#pinning-an-index-in-an-equation); circular references are rejected. |
| `functions` | Arithmetic written once and called from any equation: `parameters` names the values passed in, `equation` is the body. See [Functions](#functions). |
| `inflows` | An input flux into a compartment. |
| `waste_packages` | The source term with its barriers: an inventory inside packages that fail (`failure`: `never`, `at`, `uniform`, `exponential`, `weibull`, with `fail_at`, `fail_from`/`fail_to`, `fail_start`/`fail_rate`, `fail_start`/`fail_scale`/`fail_shape`), an instant release fraction `irf`, a `degradation_rate` of the matrix, `packages`, `handle_decay`. Per index `inventory`, `irf` and `degradation_rate` through `entries`. Its release leaves through a transfer drawn out of it. See [Waste packages](#waste-packages-the-source-term-with-its-barriers). |
| `farfields` | A transport path through fractured rock, worked out by `method`: `discretized` or `semi-analytical`. For the path as a whole `tw`, `pe`, `rho_m`, `pen_dep`, `pen_dep_0` and the flow-wetted surface, which `surface` says is given as `f`, `aw` or `aperture`; per index, through `entries`, `kd_f`, `kd_m`, `de_m` and `eps_m`. On cells also how many there are (`n_f`, `n_m`), how the rock's are laid out (`grid`) and what is past the release point (`o_b`, `n_b`). `handle_decay`, `report_cells`. What goes into it and what comes out are transfers and inflows that name it. See [Far-field pathways](#far-field-pathways-farfcomp). |
| `events` | Something that happens at an instant: `timing` `at` (with `at`), `poisson` (with `rate`, `from`, `until`) or `trigger` (with `trigger`, the trigger's name, or `T[index]` for one index), `sampled`, and `actions`: `{kind: 'fail', block, fraction}` or `{kind: 'move', from, to, fraction}`. Its value is the count of occurrences. See [Events](#events). |
| `lookups` | Time-dependent values: a list of `points` and a rule for reading between them (see below). |
| `index_reductions` | One block, reduced along one of its index lists. |
| `block_reductions` | Several blocks, reduced element-wise at each index. |
| `min_maxes` | The largest or smallest value `target` has taken. `operation` is `max` or `min`. |
| `running_means` | The mean of `target` over the time it has been recording. |
| `snapshots` | `target` as it was when `trigger` last fired; `initial` until then. |
| `delays` | `target` as it was `delay` ago. |
| `triggers` | The instant `first` crosses `second`, `rising`, `falling` or `both`. The solver stops there. |
| `index_lists` | The dimensions available to blocks (see above). A list marked `for_scenarios` is not an axis: one of its indices runs at a time. |
| `scenario` | Which scenario is live, when the model has a scenario list. |
| `derived` | Numbers read off the finished curves: each a `name`, a `kind` and the series it is `of`, with `at` or `period` where the kind needs one. See [Numbers read off a finished curve](#numbers-read-off-a-finished-curve). |
| `references` | What the results are set against: a `kind` (`limit` or `data`), what it is `of`, a `value` or `points`, and a `name` and a `comment` where they have one. Ignored by the solver. See [Limits and measured data](#limits-and-measured-data). |
| `decay_unit` | What a radionuclide inventory is measured in: `Bq` (the default) or `mol`. It decides the ingrowth coefficient — see above — and nothing else. |
| `layout` | Diagram geometry per block. Ignored by the solver. |
| `view` | What the diagram shows (`show_parameters`, `show_influences`, `connection_label` and the rest of the **Show** menu), the **Canvas** settings (`show_grid`, `snap_to_grid`, `show_help`, `show_tooltips`) how the chart draws its axes (`chart_time_scale`, `chart_value_scale`: `log` or `linear`), and, where any were saved, the chart's axes by name (`chart_presets`) and its views by name (`chart_views`; see [Saved views](#saved-views)). Ignored by the solver. |
| `systems` | The sub-systems the model is organised into, as dotted paths. A block's `system` says which one holds it. |
| `transports` | Which of those sub-systems are transports — chains of N compartments drawn as two. The parts inside carry `transport`: `begin` or `end` on a compartment, `number`, `counter` or `operation` on an expression. See *Transports*. |
| `app` | An app laid out on the model: `title`, `description`, `theme`, `run` (`change` or `button`), `open` (`editor` or `app`), `size` (`chosen` or `fit`), `edit_button`, `realisations` and `spread_when` (`button` or `change`) for its spread, and `pages`, each a `name` and its `components` — a `type`, an `id`, a place on the grid (`x`, `y`, `w`, `h` in cells), and the settings of its type: `target` for an input, `series` for a result, `components` for a panel, `tabs` (each a `name` and its `components`) for a set of tabs, and `src` for a picture, as a `data:image/…;base64,` address. Ignored by the solver. See [Apps on a model](#apps-on-a-model). |
| `scenes` | The model drawn as what it stands for: each a `name` and its `shapes`, a shape an `id`, a `form` (`box`, `cylinder`, `ring` or `outline`), a place `at` and the size of its form, in metres, and the `series` it shows. Ignored by the solver. See [A scene from code](#a-scene-from-code). |

Every block also takes `index_lists` (its dimensions) and `entries` (values per
index combination).

`simulation` also takes **`endpoints`**: the names of the blocks an export
offers first, read out of an imported model when it carries a list. It decides
nothing about the run — every series is kept — only what the
endpoint export opens on. See [Choosing endpoints](#choosing-endpoints).

And **`sweep`**, the parameter sweep asked for last: one or two `axes`, each with
the input it is `of` and its row, as `spacing` (`factor` or `even`), `from`, `to`
and `points`, or as the `values` themselves. It decides nothing about the run
either. See [Sweeping a parameter](#sweeping-a-parameter).

### Distributions

A parameter's `pdf` is what a probabilistic run draws it from. It stands on the
block, on an entry for the indices of that entry, and as the third part of a
lookup table's point, `[time, value, pdf]`:

```json
{ "name": "Kd", "value": 0.02, "index_lists": ["Radionuclides"],
  "pdf": { "kind": "logt", "params": { "min": 0.002, "max": 0.2, "mode": 0.02 } },
  "entries": [
    { "index": { "Radionuclides": "I-129" }, "value": 0,
      "pdf": { "kind": "unif", "params": { "min": 0, "max": 0.001 } } }
  ] }
```

or the same as text, `"pdf": "logt(min=0.002,max=0.2,mode=0.02)"`, which is
written out as the object when the model is saved. A number may be text as well,
`"0.2"`. What is no number — a word, or `"0,2"` with a decimal comma — is said among
the warnings, and stays in the file as it is until it is put right: the
distribution's window shows it in its box, and reads the comma.

| Kind | Numbers | As text |
|---|---|---|
| `unif` | `min`, `max` | `unif(min=1,max=5)` |
| `triang` | `min`, `max`, `mode` | `triang(min=1,max=5,mode=2)` |
| `dtriang` | `min`, `max`, `mode` | `dtriang(min=1,max=5,mode=2)` |
| `norm` | `mean`, `sd` | `norm(mean=5,sd=0.5)` |
| `logu` | `min`, `max` | `logu(min=0.1,max=10)` |
| `logt` | `min`, `max`, `mode` | `logt(min=0.1,max=10,mode=2)` |
| `logdt` | `min`, `max`, `mode` | `logdt(min=0.1,max=10,mode=2)` |
| `Logn4` | `gm`, `gsd`: the geometric mean and SD | `logn(gm=1,gsd=3)` |
| `logn` | `mean`, `sd` | `logn(mean=2,sd=3)` |
| `logn5` | `p1`, `x1`, `p2`, `x2`: a share of `p1` below `x1` and of `p2` below `x2` | `logn(p1=0.05,x1=0.1,p2=0.95,x2=10)` |
| `pg` | `values`, beside `kind` rather than in `params`: one for each realisation | `pg(values=1;2;3)` |

Beside `params`, any of them but `pg` takes `trmin` and `trmax`, the values it is
cut at, and `pmin` and `pmax`, the percentiles of its own it is cut at, as
probabilities. `group` names the inputs that share one sample. A list of values
takes `inorder` — `true`, the default, for the realisation's own place in the
list, `false` for a place drawn at random — and `pos`, the place it starts at.
The shapes are described under
[A distribution on a parameter](#a-distribution-on-a-parameter).

### Key names

Keys are `snake_case` — `start_time`, `multiply_by_donor`, `index_lists`. A file
with them in camelCase opens as well: the keys the format defines are renamed on
load, and the model is saved in snake_case. Nothing else is touched, because a
model's own names are keys too — `layout` is keyed by block name, `half_lives`
and an object `initial` by nuclide — and any of those may be camelCase.

**A key the format has not got is not read, and is listed.** A model with `intial`
for `initial` opens and runs, from zero, so the warnings above the tabs name each
such key, a block that has it, and the key that was probably meant. They cover
the file itself, `simulation`, the index lists, the blocks and their entries. A key that begins
with `$`, `_` or `x-` is taken for a note of your own, and nothing is said of it.

### Units

Units are labels: they reach the chart, the table and the CSV, and take no part
in the arithmetic. Type them where they are a fact about the model — a
compartment's inventory, a parameter, an expression.

A **transfer's** unit is not a fact of that kind. It follows from what its rate
equation means, and so it is derived rather than typed:

| | The rate is | Unit |
|---|---|---|
| `multiply_by_donor` (the default) | a rate coefficient | `1/<time unit>` |
| `"multiply_by_donor": false` | an absolute flux | `<donor unit>/<time unit>` |

The donor is the `from` compartment; for an inflow from outside there is none,
so the recipient sets the scale. `inflows` are that same case and derive the
same way. A donor unit that itself contains a `/` is bracketed —
`(Bq/m3)/year`. If the donor carries no unit, neither does the flux. What
leaves a far-field pathway or a set of waste packages is that block's own value,
which is an inventory per unit of time already, and is in the unit that block
states.

The settings show the result as a readout rather than a field, and it is
re-derived after every edit that could change it — the flag, the endpoints, the
donor's unit, the simulation's time unit — including a hand-edit in the JSON
tab, which is rewritten on **Apply**. A file that never passed through the
editor is given the same units when it runs.

Referencing a transfer by name yields its rate, so `TCOut*C3` is the flux
through `TCOut` — a common idiom in assessment models. A transfer with an
availability yields its rate times the availability, so the idiom still reads
the flux; see [When only part of an inventory can move](#when-only-part-of-an-inventory-can-move).

**A compartment's unit follows the model too, when it holds a radionuclide.** A
compartment on the radionuclide dimension holds an inventory, and there are
exactly two things an inventory is measured in — `Bq` or `mol`, the model's own
choice. So a per-nuclide compartment with no unit is labelled with it, and one
that says the *other* one is reported: that is a state the model cannot be in,
since the numbers in it are read as being in whichever unit was chosen. A
compartment that says something else — `Bq/m3` — means it, and is left alone.

**Where the equation settles the unit, the unit is offered.** A block with an
empty unit whose equation works out to something — an expression over a
transfer in `1/year` and a compartment in `Bq` is in `Bq/year` — shows that
answer beside the box, as a button that fills it in. Offered, never applied: a
unit is a claim about what a number means, and the equation only settles the
ones it can reach. Taking the offer always leaves the unit checker with nothing
to say, which is the property that makes it worth offering.

**A number in an equation can carry its unit.** `0.01[m]` is a length, `2[year]`
a time, `1e3[Bq/m3]` a concentration — the unit in square brackets after the
number. The arithmetic does not change: the
compiler reads the value and nothing else, so `Depth * 0.01[m]` runs exactly as
`Depth * 0.01` does. What changes is what the checker knows. A bare `0.01` is
absorbed into whatever it multiplies; `0.01[m]` makes the product an area, and
`Depth + 2[year]` is reported. Write the unit where a number *is* a quantity
and a parameter would be ceremony.

**SI prefixes are read.** `kBq`, `mSv`, `MBq`, `µg`, `cm`, `mL` — a prefix from
tera to pico on `Bq`, `Sv`, `Gy`, `g`, `m`, `mol`, `L`, `s`, `J`, `W`, `Pa` or
`Ci` is the base unit at a scale, so `cm3` is 10⁻⁶ m³ and `kBq/m3` is 1000 Bq/m³.
Nothing is converted — this tool applies no factors, and a kilobecquerel is still
not a becquerel — but a mismatch that is only a prefix says so:

> `C: equation works out as Bq/m^3, but this block says 1000 Bq/m^3 — the same
> quantity, 1000 times smaller; nothing here converts, so the factor is yours to
> write in`

rather than treating the two as strangers. The kilogram is the base of mass, as
in SI and in every model here, so `g` reads as 0.001 kg and messages keep saying
`kg`. A symbol whose remainder is not one of those bases is never split: `mol`
is a mole, `min` a minute, `Gy` a gray, `Pa` a pascal, `Ma` a million years.

**A literal is converted to the unit of what it is written against.**
`p1 + 1000[mm]` with `p1` in metres is **2**, not 1001: the literal is scaled by
the factor between the two units and means a metre from there on. This happens
wherever the checker requires two units to *agree* — `+` and `−`, a comparison,
and the arguments of `min`, `max` and `if` — because that is exactly where
there is a unit to convert *to*:

```
p1 + 1000[mm]        ->  2       p1 in m
q  + 500[mm]         ->  150     q in cm — scaled to cm, not to metres
min(p1, 1000[mm])    ->  1
p1 * 5[cm]           ->  5       a product has no target: as written
```

**The target is always the sibling, never a canonical unit.** That is what
makes it safe in a model whose lengths are in centimetres: `q + 500[mm]` is
150 cm, where a tool that scaled to SI would hand you 1.5 and no warning, since
both sides would still agree on the dimension. Two *blocks* whose units differ
are never converted — a number typed into a block is in that block's unit and
only the modeller can restate it — so `Depth + Width` with one in m and one in
mm is still reported, with the factor.

Two things are reported rather than converted, and both are the cases where
there is no single unit to scale to:

> `E: equation — m and 0.001 m cannot be added — the same quantity, a factor of
> 1000 apart; only a literal written directly against the other side is
> converted, so the factor is yours to write in here` — for `p1 + (2 * 1000[mm])`
>
> `E: equation — 1000[mm] is not converted: nothing it is written against says
> what unit it is in` — where the other side is a block with no unit, so that
> typing one on it later cannot quietly change what the equation computes

### Editing it in the JSON tab

The **JSON** tab shows the model as this text, and the text can be edited
there. **Apply** is offered once it differs from the model, and puts it in as
the model in one step, which Undo takes back; with auto-run on, the run
follows. The text is then written out again from the model, because the model
may hold it differently from how it was typed: units that are worked out are
worked out again, and shorthands are spelt in full.

With the tab in front **Run** and **Save** apply the text first, and so do ⌘Enter and
⌘S: what is run and what is saved is what is on the screen. Where the text cannot be
read neither is done, and the line above the tabs says what is wrong with it.

**An edit that is not applied stays**, whatever is done elsewhere meanwhile. The tab
has a dot while another is in front, and what is run or saved from there is the model
without the edit, which the notice of the save says. What is changed in the model, on
the diagram or in a block's settings, is worked into the text around the edit. Where
it is the same place that was changed, the text stays as it was typed and the line
under the toolbar says so: **Apply** takes the other change back, and **Drop the edit**
lets go of what was typed. Until one of the two is pressed, ⌘Enter and ⌘S in the text
do nothing but say why. The place is all of the text from the first thing edited in it
to the last. The edit is kept with the draft of the model and with a model that is put
aside, and is there when either is brought back.

It is checked after each pause in typing. Where it is not JSON, the line under
the toolbar says where and what is wrong — a comma after the last item, a
property name without its double quotes, a string left open — and **Show me**
puts the caret on the spot. Where it is JSON but not a model that builds, the line
says why. Apply waits until either is put right, unless the model that is open does
not build either: then the text can be applied, and what is wrong put right a part at
a time. A block that is
[locked](#recording-that-a-definition-has-been-reviewed) keeps its definition, and a
text that would change it by what follows from the edit is not applied.

**Blocks by sub-system** shows the blocks filed rather than listed. A file
keeps them in lists, one for each kind, and each block says its own `name` and
`system`, so the parameters of one sub-system are wherever in their list they
were made. Ticked, each list is shown as the paths of the sub-systems, in the
order of the block tree, with the blocks of each under their names:

```json
"parameters": {
  "": {
    "k": { "value": 0.1, "unit": "1/year" }
  },
  "North.NearField": {
    "Volume": { "value": 2500.5, "unit": "m3" },
    "porosity": { "value": 0.82 }
  }
}
```

The model's own level has no path, and is `""`. A block has no `name` or
`system` of its own here: its name is the key it is under, and its sub-system
the key over that. So a block is renamed by changing its key, moved by putting
it under another sub-system, and added by writing it under a new name.

It is an arrangement of this text and of nothing else. **Apply** reads it back
into the lists, a saved file is in lists however the text is shown, and with
the choice on a text that is in lists is still read as it is. A block the edit
left alone goes back as it was, and where it was in its list. A new block comes
straight after the one it was written after — or, written where another of its
sub-system was taken out, in that one's place — and a sub-system new to a list
goes to the end of it. Blocks of one sub-system written in another order take
that sub-system's places in the list in the order written. Two blocks of one name under one sub-system would leave
one, since of two equal keys the second is the one that is read, so the line
under the toolbar says where the second is and Apply waits. Changing the
arrangement while an edit is waiting to be applied carries the edit over. The
choice is remembered in this browser.

**Colour the syntax** paints property names, strings, numbers and `true`,
`false` and `null` each in a colour of their own. It is a copy of the text
drawn under the box you type in, which is how a plain text box can be coloured
while keeping its own undo, selection and caret. Only the lines in view are
coloured, so it costs the same for a model of any size. A line of more than
20,000 characters is not coloured: while one is in view, as when a model saved
on one line is pasted in, the box shows its text as it does with the colouring
off. The choice is remembered in this browser.

### From Python

A model can be written by a program as well as drawn, and run by one. The
`python/` directory beside this guide is a Python package that reads a project
file into objects, edits it through methods — `add_compartment`, `add_transfer`,
`rename_block`, `set_dimensions` and the rest — writes it back as a file this
tool opens, and runs it outside the browser with the same equations and the
same solvers:

```python
import kompartment as kp

m = kp.Model.load('examples/biosphere.json')
m['Soil'].set_value('5e9', at='I-129')
m.rename_block('Soil', 'Topsoil')
m.save('biosphere-edited.json')

res = m.run()                                    # the run this tool would make
res['Dose [I-129]']                              # one series, as an array
res.to_hdf5('biosphere.h5')                      # the result file Save writes
p = m.run_probabilistic(1000, workers=8)         # the same samples, on every core
```

It keeps the rules the editor keeps: a rename follows every equation, transfer
end and value keyed by the name, and every switch time, endpoint and sampled
input that is given by it; a delete is refused while something still
reads the block; a name that is taken or reserved is refused. A run agrees
with this tool's to round-off, and a probabilistic run draws the very same
samples. *Split into parts* works there too, a part per process (see
[Solving a model in parts](#solving-a-model-in-parts)); **auto** decides with
numbers measured for processes, which take longer to start than this tool's
workers. Results go out as the files this tool writes — CSV, HDF5, a model
archive with the run beside it, which opens here with the run in place — and
the data files of *Save data* go both ways. Calibration and local sensitivity
are there too, and projects read in as in
[Importing Ecolego projects](#importing-ecolego-projects) come through
`Model.from_eco`. `validate()` checks a model with this tool's own code,
through Node. A scene is made there as well, shape by shape or a row at a
time; see [A scene from code](#a-scene-from-code). Its README has the whole of
it.

## Bundled examples

| File | What it shows |
|---|---|
| `examples/four-compartment.json` | A four-compartment test model: one source draining two ways, rejoining, and discharging |
| `examples/decay-chain.json` | Ingrowth down the 4n+1 chain, Pu-241 to Th-229 |
| `examples/biosphere.json` | Repository to geosphere to soil to well, with a dose calculation — and the one to open for a probabilistic run: 15 of its parameters carry distributions. It carries an app too, on the App designer tab: two pages of sliders, charts and numbers, and a third with the model drawn as a section from the repository up to the well, coloured by the run |
| `examples/landscape.json` | Two dimensions: 4 nuclides × 3 landscape objects, a sub-set list, and three reductions; solved with ndf. Its app shows the three objects in plan as a scene, each an outline, with the run on them |
| `examples/lookup-driver.json` | Two lookup tables driving the model: groundwater flow over a glacial cycle, and a lake silting up |
| `examples/post-processing.json` | No compartments at all: a released inventory, a dilution and a dose, evaluated over the time span |
| `examples/recorders.json` | All five blocks that remember: a peak dose, the year the limit was crossed, a mean from that year on, and the dose a century earlier |
| `examples/scenarios.json` | The same model under three climates, one live at a time |
| `examples/farfield.json` | A FARFCOMP far-field pathway: a vault leaking into a fracture, 20 × 20 cells of rock per nuclide, and a well at the other end; its app draws the path by place, along the fracture and into the rock |
| `examples/waste-packages.json` | 4,500 canisters failing on a Weibull, an instant-release fraction and a dissolving fuel matrix, with an earthquake as a Poisson event and a glaciation at a fixed time |

The picker's second group, **ODE test problems**, holds the problems solvers
are tested on, from the numerical literature. Each says in its description
what it tests and what to try, and the test suite holds each to its closed
form or to its published reference solution.

| File | What it shows |
|---|---|
| `examples/exponential-decay.json` | The linear test equation dy/dt = −k·y as one compartment and a transfer out of the model, beside its closed form; k = 1e6 shows what stiffness is |
| `examples/harmonic-oscillator.json` | A mass on a spring as two dy/dt terms that read each other, with its closed form and its energy: twenty periods of phase error, solver by solver |
| `examples/van-der-pol.json` | Van der Pol's oscillator at μ = 1, winding onto its limit cycle |
| `examples/van-der-pol-stiff.json` | The same at μ = 1000, the standard stiff test: slow drifts and jumps of a few milliseconds, 1,884 steps of the NDF solver against 1.7 million of dp45 |
| `examples/lotka-volterra.json` | Predator and prey, with the quantity their cycles conserve as an expression whose drift measures the solver's error |
| `examples/sir-epidemic.json` | Kermack and McKendrick's epidemic as two transfers whose rates read the compartments |
| `examples/michaelis-menten.json` | Enzyme kinetics as transfers of the substrate, beside the Michaelis–Menten law its quasi-steady state follows |
| `examples/brusselator.json` | An autocatalytic reaction as a source and three transfers, running round a limit cycle |
| `examples/oregonator.json` | The Belousov–Zhabotinsky reaction (OREGO): stiff, across five decades, on a logarithmic value axis |
| `examples/robertson.json` | Robertson's kinetics (ROBER) over seventeen decades of time, the three compartments adding up to 1 |
| `examples/lorenz.json` | The Lorenz attractor, where three solvers agree to t = 20 and part by t = 28 |
| `examples/bouncing-ball.json` | A trigger and two snapshots carrying a velocity that jumps at each bounce, and the Zeno point the bounces pile up towards |
| `examples/thermostat.json` | A heater switched on and off with a dead band: two triggers, two snapshots and a right-hand side that jumps |

The picker in the header lists them, and [the start window](#the-start-window),
its first entry, has them with a picture each. The picker names **where the model in
front of you came from**: one of these, the file that was opened or dropped, or a
blank start. Not what the model now contains — editing an example does not stop it
being the example you loaded — and not the model's name either, which is the
title beside it. Choosing an entry loads it, over whatever is there.

## URL parameters

`?model=decay-chain.json` open a bundled example ·
`?tab=chart` open on a tab (`build`, `chart`, `table`, `code`, `matrix`,
`indexlists`, `inputs`, `model`, `app`, `help`; an unknown name opens Build) ·
`?tab=help#the-keys` open the Help at a section, as a link in it copies it, and with
`&doc=internals` a section of *How it works* ·
`?app` open on the model's app, on its own, and `?app=off` never (see [Apps on a model](#apps-on-a-model)) ·
`#m=…` open the model the address carries, as **Share…** makes it (see [Handing an app to someone](#handing-an-app-to-someone)) ·
`?theme=light` / `?theme=dark` force a colour scheme ·
`?brand=plain` the tool's own neutral palette instead of the site's ·
`?chrome=kvotab` leave room for the site's own header and footer ·
`?full=1` with it, the page's full window: no room kept for them ·
`?mainthread=1` solve without a Worker ·
`?workers=4` at most so many workers for a probabilistic run, and `?workers=1` none beside the one (see [A probabilistic run](#a-probabilistic-run)) ·
`?rb=<address>` another copy of the Data Browser to send files to

### The palette, and embedding it in a page

The interface is one grid that fills its box, and the whole of its colour is
custom properties — so its look is a choice of palette, and putting it inside
another site is a parameter rather than a fork.

**The palette is kvotab's**, wherever the tool is started — at its own address,
from `serve.py`, from the file on disk, or framed in the site. The greys are
warm, the ink is the site's dark brown, and the accent — filled buttons, focus
rings, the tick in a checkbox, links — is the brand's terracotta, so a
Kompartment button looks like a kvotab button. **`?brand=plain`** gives the
tool's own neutral palette instead: near-black ink on paper-white, and greys
with no hue at all.

One exception, and it is the only one: the ring around a **selected** block
is green. That ring is read against the ring around a **broken** one, on the
same canvas at the same moment, and the brand's terracotta against the danger
red is eight degrees of hue and a contrast of 1.4:1 between them — two states,
one colour, and the one that matters is *this model will not run*. So the
selection colour is a token of its own (`--select`, which every other palette
leaves equal to the accent).

What the two palettes share is every colour that carries meaning: the red of a
broken model, the amber of a warning, and the eight series colours of the
chart, which were chosen to be told apart and not to match anything.

**`?chrome=kvotab`** makes room above and below for the page's own fixed header
and footer, and drops the three things the page is already carrying — whose
site this is, the build, and the light/dark switch. The run statistics stay,
because nothing on the page can say those. Leave it off and the tool fills the
window, which is what it does on its own.

The switch goes because two switches for one setting is two of them to find
disagreeing. The page keeps its own and sends the choice in, as a message —

```js
frame.contentWindow.postMessage({ type: 'kvot:theme', theme: 'dark' }, location.origin);
```

— which is taken only from the window that framed this one, only same-origin,
and only as the two words `light` and `dark`. A message rather than a reload:
what is in the frame is somebody's unsaved model. A page that embeds this and
has no switch of its own can leave `?theme=` to say it once at the start.

**The full window.** Framed with `?chrome=kvotab`, the bar ends with one more
button, which asks the page to put its header and footer away — in place, so
nothing reloads, and the model, its run and everything else stay as they are.
The page answers with the same message back, and it is the answer that takes
the room away:

```js
// the button, asking
window.parent.postMessage({ type: 'kvot:full', full: true }, location.origin);
// the page, answering
frame.contentWindow.postMessage({ type: 'kvot:full', full: true }, location.origin);
```

In the full window the bar also carries what the header and the footer did:
the kvot mark, which opens the site's home page in a new tab (as the footer's
kvotab.se link does, since a model in progress lives in this page until it is
saved), and the site's light/dark switch, which asks the page
(`{ type: 'kvot:toggle-theme' }`) and gets the choice back as `kvot:theme`. The
running app's bar carries the same. Either way a message is taken only from
the other window, only same-origin, and `full` only as `true` or `false`.
`?full=1` starts the frame in the full window, before the first paint;
kompartment.html keeps the choice for the next visit and says so in the
address it gives the frame.

The two are separate on purpose: a page may want the palette while the reader
has hidden its navigation, or the navigation with the tool's own colours.

Both are read before the first paint, so there is no flash of the other
palette on the way in.
