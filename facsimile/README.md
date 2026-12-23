# Canister Radiolysis

Solve the FACSIMILE radiolysis and corrosion model of the gas in an intact
spent-fuel canister in the browser: edit the reactions, choose a scenario,
integrate with a sparse-Jacobian stiff solver and chart the result. See which
reactions made a species and which used it, and set several runs, or results
that were made elsewhere, beside one another.

**Page:** [`facsimile.html`](../facsimile.html) · **On the web:** <https://kvotab.se/facsimile.html>

The built-in model is the radiolysis and corrosion model of the gas in an
intact KBS-3 canister of SKB TR-22-15, written in a FACSIMILE-style model
language that the page compiles to JavaScript. Any other reaction model in that
language can be opened instead.

## Running it

`facsimile.html` stays at the top of the repository, so that its address on the
site does not change. It loads its own files from this folder and the site's
shared ones from `resources/` and `vendors/`. To run it from a copy of the
repository, serve the repository's top folder:

```sh
python3 resources/tests/serve.py 8000
```

and open <http://127.0.0.1:8000/facsimile.html>.

### Only this tool

To fetch this tool without the rest of the repository:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/kvotab/kvotab.github.io.git
cd kvotab.github.io
git sparse-checkout set facsimile rtm kompartment/src resources vendors
```

That fetches this folder, `rtm/` (the page borrows two files from it, as listed
below) with `kompartment/src/`, which other files of `rtm/` read, and the site's
shared `resources/` and `vendors/`, with the pages at the top of the repository
but not the history (drop `--depth 1` to have it). Serve it as above. The other
pages come along, but each needs its own folder.

*View in Data Browser* opens the Data Browser, and the browser tests drive the
page with the Data Browser's test driver. For either, add its folder:

```sh
git sparse-checkout add rb
```

## What is in this folder

| Path | What it is |
|---|---|
| `js/facsimile-model.js` | the model language: parser and code generator (rates, the analytic sparse Jacobian, events) |
| `js/facsimile-worker.js`, `js/facsimile-worker-entry.js` | compiling and integrating a model off the page |
| `js/facsimile-ode-julia.js` | the adapter that offers the DifferentialEquations.jl solvers (`../resources/js/ode/julia/`) beside the built-in one |
| `js/facsimile-solver-panel.js` | the panel of solver settings, showing only those the chosen method reads |
| `js/facsimile-hdf5.js` | a run as an HDF5 file, in the shape the Data Browser reads |
| `js/facsimile-results.js` | what is worked out of a run once it has ended: the outputs at each time, and how much each reaction has turned over by then |
| `js/facsimile-runs.js` | the rules of comparing runs: what a run is called, the figures read off it, the values of a sweep, and reading results that were made elsewhere |
| `js/facsimile-read-worker.js` | reading a run saved as an Excel file, off the page |
| `js/facsimile-ui.js` | the page: settings, runs, charts, table and the model text |
| `js/facsimile-ui-panel.js` | the page: the row of tabs, the Export menus and the edge of the settings panel |
| `js/facsimile-ui-edit.js` | the page: the editor's line numbers, sections, Find and Replace, keys, and the texts put aside |
| `js/facsimile-ui-reactions.js` | the page: the Reactions tab |
| `js/facsimile-ui-compare.js` | the page: the Compare tab |
| `js/facsimile-ui-help.js` | the page: the Help's list of sections and its search |
| `js/facsimile-default.js` | the built-in model and the scenario presets, generated from `data/facsimile-canister.fac` |
| `data/facsimile-canister.fac` | the canister model, as text |
| `data/facsimile-langmuir.fac` | a worked differential-algebraic example, and a tour of the newer parts of the model language |
| `scripts/gen-facsimile-default.py` | writes `js/facsimile-default.js` |
| `scripts/gen-facsimile-ref.py` | writes the reference results in `tests/ref/` |
| `css/facsimile.css` | the page's layout |
| `tests/` | the tests, with their reference results in `tests/ref/` |

The solver itself is shared with other pages and stays in `../resources/js/`
(`facsimile-solver.js`, `ode-core.js`, `ode-julia.js`). The reactive transport
page, `rtm.html`, uses the model language and the solver panel from here, and
this page uses two files of that one's: the rules of Find, Replace and lines
commented out (`../rtm/js/rtm-edit.js`), and the Help's search
(`../rtm/js/rtm-help-find.js`).

## Tests

```sh
node facsimile/tests/run.js              # the numbers against the reference results
node facsimile/tests/test-features.js    # what the model language can say
node facsimile/tests/test-limits.js      # a long run stays bounded
node facsimile/tests/test-lu.js          # the sparse LU against the dense one
node facsimile/tests/test-results.js     # the outputs of a run, and what each reaction did
node facsimile/tests/test-runs.js        # names, figures, sweeps, and results from elsewhere
python3 facsimile/tests/test-hdf5.py     # the HDF5 file, read with h5py
python3 facsimile/tests/test-ui.py       # needs a server and a headless Chrome
python3 facsimile/tests/test-worker.py   # likewise
python3 facsimile/tests/test-ui-aids.py  # likewise: the tabs, Reactions, Compare, the editor's aids, the Help
python3 facsimile/tests/test-webkit.py   # the same in Safari's engine: a Mac with Xcode's command line tools, and a server
```

[tests/README.md](tests/README.md) says what each test checks and against what,
and how to start the server and the headless Chrome that the browser tests
drive.

## Licence

Kvot AB's code in this folder is under the MIT licence: see [LICENSE](LICENSE).
Everything the site uses from others is listed in
[THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
