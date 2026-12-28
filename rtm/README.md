# Reactive Transport

Specify and solve reactive transport models in the browser: write the reactions
in the usual way, choose a batch reactor or add diffusion and advection, and
integrate with a stiff solver on an analytic sparse Jacobian built from your
own reaction set. Waters and runs go to and from PHREEQC, which runs in the
page, and a model can be swept, fitted and run under uncertainty.

**Page:** [`rtm.html`](../rtm.html) · **On the web:** <https://kvotab.se/rtm.html>

## Running it

`rtm.html` stays at the top of the repository, so that its address on the site
does not change. It loads its own files from this folder and the site's shared
ones from `resources/` and `vendors/`. To run it from a copy of the repository,
serve the repository's top folder:

```sh
python3 resources/tests/serve.py 8000
```

and open <http://127.0.0.1:8000/rtm.html>.

### Only this tool

To fetch this tool without the rest of the repository:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/kvotab/kvotab.github.io.git
cd kvotab.github.io
git sparse-checkout set rtm facsimile simplefunctions distributions kompartment/src resources vendors
```

That fetches this folder, `facsimile/`, `simplefunctions/`, `distributions/` and
`kompartment/src/` (the page borrows files from those tools, as listed below),
and the site's shared `resources/` and `vendors/`, with the pages at the top of
the repository but not the history (drop `--depth 1` to have it). Serve it as
above. The other pages come along, but each needs its own folder.

*View in Data Browser* opens the Data Browser, which needs its folder too; the
tests try it, and they also need FARF31's model and Kompartment's reference
results for the sensitivity indices. For these, add the three folders:

```sh
git sparse-checkout add rb farf31 kompartment/test/fixtures
```

## What is in this folder

| Path | What it is |
|---|---|
| `js/rtm-model.js` | the compiler: a model text to a right-hand side and an analytic sparse Jacobian, for batch cells or a column with diffusion and advection |
| `js/rtm-notation.js` | what print and other programs write -- Ca²⁺, 1.0×10⁻³, A → B, 10 cm -- as the model text has it |
| `js/rtm-checks.js`, `js/rtm-problems.js` | what is to be said of a model text: what one that compiles may not have meant, and everything wrong with one that does not, each with the edits that put it right |
| `js/rtm-worker.js`, `js/rtm-worker-entry.js` | compiling and integrating a model off the page |
| `js/rtm-phreeqc*.js`, `js/rtm-sf-phreeqc.js`, `js/rtm-mix.js` | PHREEQC in the page: a water into a model, a run back out, batches over a table of waters, and the Simple Functions on PHREEQC |
| `js/rtm-pqmarks.js` | the numbers PHREEQC writes where it has none, `-999.999` and the like |
| `js/rtm-pqwaters.js` | the waters of a table: which column has their names, and a list in order |
| `js/rtm-pqcheck.js` | what PHREEQC would read otherwise than an input means it, and what puts it right; PHREEQC's warnings in plain words |
| `js/rtm-pqview.js` | what PHREEQC finds in a run, in words: the phases, how the run compares, what PHREEQC was given |
| `js/rtm-files.js` | the text of a file that is opened, whatever its letters are written in, and whether it is one for PHREEQC |
| `js/rtm-parts.js` | what the page is made of, read off its own sources: every file it can ask for, for the copy that is kept for work without a network |
| `js/rtm-pqlanes.js` | a batch's runs shared between several PHREEQCs: how it is stopped, and what becomes of the runs of one that breaks down |
| `js/rtm-lanes.js` | the same for the model's own runs, those of a sweep and of an uncertainty: when more workers are worth starting, Stop, and a worker that breaks down |
| `js/rtm-databases.js`, `js/rtm-pqbatch.js` | what is kept in the browser of the work with PHREEQC: a database of the reader's own, and the last batch with its table |
| `js/rtm-work.js` | all of the work as one file, `.rtmwork`: what is in it, what is taken out of one, and what of it is new beside what the page has already; `js/rtm-ui-work.js` is the window *Save everything…* and what *Open…* does with such a file |
| `js/rtm-beside.js` | two runs beside each other: what was done differently in the one, line by line and in a few words, and what a kept run is called; `js/rtm-ui-beside.js` keeps them and has the window *Kept runs…* |
| `js/rtm-history.js`, `js/rtm-store.js` | the earlier versions of the text, the last run and the runs kept to compare with, kept in the browser, and the browser's store that this and the reader's own models lie on, with the rule by which all of it is forgotten at once |
| `js/rtm-account.js` | what is to be said of a run that is not one to rely on: matter from nothing, a sum that does not close, pores filled by minerals, why it came no further; and, while it goes on, how long it has left |
| `js/rtm-cases.js` | models whose answer is known without the page -- a formula, published numbers, PHREEQC -- with the answer and how far off the page may be; the window *Check this page* (`rtm-ui-cases.js`) solves them in the reader's browser |
| `js/rtm-import.js` | opening models kept as semicolon-separated database files |
| `js/rtm-hdf5.js` | a run as an HDF5 file, in the shape the Data Browser reads |
| `js/rtm-gsa/` | sensitivity indices for the Uncertainty tab |
| `js/rtm-ui*.js` | the page, as files that share one object (`rtm-ui-core.js` lists them) |
| `js/rtm-edit.js`, `js/rtm-help-find.js`, `js/rtm-help-tables.js`, `js/rtm-link.js`, `js/rtm-library.js`, `js/rtm-near.js`, `js/rtm-tune.js`, `js/rtm-view.js`, `js/rtm-words.js` | the rules of the page's aids, with no page in them: Find and Replace, lines commented out, a name changed everywhere and the way back from such an edit; the Help's search; the tables of the Help that are the page's own data; a model carried in a link; the reader's own models, kept in the browser; how near a fitted run is to what was measured, in words, and what to know before its numbers are used; the numbers of a text that Try a number moves, and how far; what is done to a chart by hand, kept as it is drawn again; what each word of a model text means |
| `js/rtm-offer.js` | what may stand where the cursor is while a model text is typed: a section, a setting and its values, what a line may say, the names the text has; `js/rtm-ui-offer.js` shows it at the cursor |
| `js/rtm-templates.js` | models to begin from: what each asks, and the text the answers make |
| `js/rtm-column.js` | what the page says and works out of a column: the axis along it, its ends, its layers, how far a front has come; what its distances are written in, metres, millimetres or micrometres; which species a chart along it opens on |
| `js/rtm-look.js` | what the charts are drawn with, with no page in it: their colours in both themes, their lines and marks, and which of them each species has |
| `js/rtm-figure.js` | a chart as a picture in a size and a type of the reader's own: what fits, what gives way, what it is called |
| `js/rtm-equations.js` | the equations of a model, written out: what the solver is given for a text, as plain data, as MathML and as LaTeX; `js/rtm-ui-equations.js` is their window |
| `js/rtm-report.js` | a report of a model and what came of it: what its text says as tables, a chart's numbers as few as a sheet holds, and the document itself, one file with nothing fetched from anywhere; `js/rtm-ui-report.js` gathers what goes into one |
| `js/rtm-names.js` | what every file that is saved is called, and how every column in it is headed |
| `js/rtm-default.js`, `js/rtm-examples.js` | the built-in model and the example models, written by the scripts in `scripts/` |
| `images/examples/` | what each example draws, small, for its card in the window of examples: made from the page itself by `scripts/gen-example-pictures.py` |
| `scripts/` | `gen-rtm-default.py`, `gen-rtm-examples.py`, `gen-example-pictures.py`, and `gen-help-figures.js`, which draws the Help's figures into `rtm.html` out of the model texts that stand there |
| `css/` | the page's style |
| `rtm.webmanifest` | the page as an app of its own. The service worker that answers from a copy where there is no network is `../rtm-sw.js`, beside the page; `js/rtm-ui-offline.js` fills that copy |
| `tests/` | the tests |

The page builds on other tools' files: the solver and the ODE packages in
`../resources/js/`, FACSIMILE's model language and solver panel
(`../facsimile/js/`), the Simple Functions (`../simplefunctions/js/`), some of
Kompartment's domain modules (`../kompartment/src/domain/`), and PHREEQC
compiled to WebAssembly (`../vendors/phreeqc/`).

## Tests

```sh
node rtm/tests/test-model.js            # the mathematics
node rtm/tests/test-cases.js            # models whose answer is known without the page, and how far off each is
node rtm/tests/test-running.js          # one run from its settings: the solver a text asks for, the points between the steps, a run cut short
node rtm/tests/test-account.js          # what is said of a run that is not one to rely on
node rtm/tests/test-geometry.js         # layers of different material, cylinders and spheres, against closed answers
node rtm/tests/test-column.js           # what the page says and works out of a column
node rtm/tests/test-grid.js             # what is said of a grid too coarse for its model
node rtm/tests/test-phreeqc.js          # the hand-off to and from PHREEQC
node rtm/tests/test-sf-phreeqc.js       # the Simple Functions on PHREEQC
node rtm/tests/test-pqmarks.js          # what PHREEQC writes where it has no number, and how the page says it
node rtm/tests/test-pqwaters.js         # which column of a table has the waters' names, and a list in order
node rtm/tests/test-pqcheck.js          # slips in an input for PHREEQC, and what puts each right, PHREEQC itself asked about every one
node rtm/tests/test-files.js            # the text of a file read, what is no text refused, PHREEQC's inputs and databases known
node rtm/tests/test-pqlanes.js          # a batch over several PHREEQCs: stopped, or one of them breaking down, and nothing finished lost
node rtm/tests/test-lanes.js            # the same of many runs of the model over several workers
node rtm/tests/test-pqview.js           # what is said of a run that PHREEQC has looked at, beside PHREEQC's own numbers
node rtm/tests/test-databases.js        # a database of the reader's own kept in the browser: its sum, its name, the store
node rtm/tests/test-pqbatch.js          # the last batch kept in the browser: packed, taken out the same, and the store
node rtm/tests/test-parts.js            # every file that the page can ask for, read off its own sources
node rtm/tests/test-ui-files.js         # the page script's files against their rules
node rtm/tests/test-checks.js           # everything wrong with a text, what one that compiles may not have meant, and the edits
node rtm/tests/test-notation.js         # what print and other programs write, read as the model text has it
node rtm/tests/test-templates.js        # the models of New..., each compiled, run and held against what is known of it
node rtm/tests/test-examples.js         # every number that the examples say of themselves
node rtm/tests/test-history.js          # the earlier versions of the text, the last run and the kept runs, in the browser
node rtm/tests/test-beside.js           # what differs between two runs, and what a kept run is called
node rtm/tests/test-offer.js            # the words offered while a text is typed: which, where, and what each puts in
node rtm/tests/test-store.js            # all that the page keeps in the browser, forgotten at once, and that no name of it is missed
node rtm/tests/test-work.js             # all of the work as one file: out of it as it went in, also a run of every example; damaged; beside what is here
node rtm/tests/test-edit.js             # Find and Replace, comments, renaming, the way back
node rtm/tests/test-link.js             # a model carried in a link
node rtm/tests/test-help-find.js        # the Help's search, and the Help against the page
node rtm/tests/test-help.js             # what the Help says, held against the page: links, settings, limits, its own models
node rtm/tests/test-library.js          # the reader's own models: names, files, the browser's store
node rtm/tests/test-near.js             # how near a fit came to what was measured, in words, and what to know of it
node rtm/tests/test-tune.js             # the numbers Try a number finds, and how far each goes
node rtm/tests/test-view.js             # a part of a chart zoomed in on, kept or let go as it is drawn again
node rtm/tests/test-words.js            # what each word of a model text means, against the compiler
node rtm/tests/test-look.js             # the charts' colours, measured, and formulas as print has them
node rtm/tests/test-figure.js           # a chart as a picture of a chosen size
node rtm/tests/test-names.js            # what a saved file is called, and how its columns are headed
node rtm/tests/test-report.js           # a report of a model: its tables, its numbers, its page
node rtm/tests/test-equations.js        # the equations of a model as they are written, worked out beside what the solver is given
python3 rtm/tests/test-hdf5.py          # the HDF5 file, read with h5py
python3 rtm/tests/test-ui.py            # needs a server and a headless Chrome
python3 rtm/tests/test-phreeqc-ui.py    # likewise
python3 rtm/tests/test-ui-charts.py     # likewise: how the charts are drawn
python3 rtm/tests/test-ui-figure.py     # likewise: a chart as a picture, saved and copied
python3 rtm/tests/test-ui-saved.py      # likewise: the names and the headings of everything that is saved
python3 rtm/tests/test-ui-report.py     # likewise: the window Report..., the document against the run, its file and its print
python3 rtm/tests/test-ui-equations.py  # likewise: the window with the equations of the model, its links to the text, the LaTeX, a phone
python3 rtm/tests/test-ui-aids.py       # likewise: the tabs, Find, renaming, the keys, the Help, links, the examples,
                                        # the reader's own models, Try a number, what a word means, answers that come late
python3 rtm/tests/test-ui-help.py       # likewise: the Help's contents, search, links, tables and models, narrow and on paper
python3 rtm/tests/test-ui-new.py        # likewise: New..., the models to begin from
python3 rtm/tests/test-ui-problems.py   # likewise: the list under the model text, and the buttons that put a mistake right
python3 rtm/tests/test-ui-running.py    # likewise: the solver a text asks for, the panel that goes before it, and Stop
python3 rtm/tests/test-ui-lanes.py      # likewise: a sweep and an uncertainty over several workers, stopped, broken down, and what is typed as a list
python3 rtm/tests/test-ui-account.py    # likewise: a run not to rely on, one that stopped, how a run was made, and what is saved of a sweep, a fit or a diagram once the text is another
python3 rtm/tests/test-ui-fit.py        # likewise: what the Fit tab says of a fit, and the fits of a visit side by side
python3 rtm/tests/test-ui-kept.py       # likewise: nothing lost and nothing hung: a script or a worker missing, two tabs, earlier versions
python3 rtm/tests/test-ui-geometry.py   # likewise: layers, cylinders and spheres on the charts, a grid too coarse, the
                                        # room that minerals take
python3 rtm/tests/test-ui-marks.py      # likewise: PHREEQC's marks for what is not there, in a batch and in a run looked at
python3 rtm/tests/test-ui-pqstop.py     # likewise: PHREEQC stopped wherever it works, and PHREEQC broken down
python3 rtm/tests/test-ui-pqslips.py    # likewise: slips in an input for PHREEQC, listed under it and put right, and its warnings
python3 rtm/tests/test-ui-filekinds.py  # likewise: files of every kind chosen and dropped, each opened where it belongs or refused with why
python3 rtm/tests/test-ui-early.py      # likewise: the page while its scripts are on their way, and where one never comes
python3 rtm/tests/test-ui-pqview.py     # likewise: the text under the chart of the PHREEQC tab, and the inverse models' table
python3 rtm/tests/test-ui-databases.py  # likewise: a database kept in the browser, there at the next visit, and let go
python3 rtm/tests/test-ui-lastbatch.py  # likewise: the last batch brought back when the page is loaded again
python3 rtm/tests/test-ui-offline.py    # likewise: the page without a network, a new version of it, and as an app
python3 rtm/tests/test-ui-offer.py      # likewise: the list of those words at the cursor, its keys, the mouse, a phone
python3 rtm/tests/test-ui-kept-runs.py  # likewise: the runs kept to compare with, on the charts, in their window, in files, the next day
python3 rtm/tests/test-ui-keeps.py      # likewise: the window of what is kept in the browser, how long it stays there, and all of it forgotten
python3 rtm/tests/test-ui-work.py       # likewise: all of the work saved as one file, and had back in a browser that has none of it, or other work
python3 rtm/tests/test-ui-waters.py     # likewise: the waters of the Batch tab by name and in order, and its example
python3 rtm/tests/test-ui-cases.py      # likewise: the window that solves the models whose answer is known; needs node too
```

[tests/README.md](tests/README.md) says what each test checks and against what,
and how to start the server and the headless Chrome that the browser tests
drive.

## Licence

Kvot AB's code in this folder is under the MIT licence: see [LICENSE](LICENSE).
PHREEQC (IPhreeqc, by D.L. Parkhurst and C.A.J. Appelo, U.S. Geological Survey)
is in the public domain and is compiled unchanged from its source; its notice
is in `../vendors/phreeqc/NOTICE`. Everything the site uses from others is
listed in [THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
