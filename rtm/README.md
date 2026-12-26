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
| `js/rtm-worker.js`, `js/rtm-worker-entry.js` | compiling and integrating a model off the page |
| `js/rtm-phreeqc*.js`, `js/rtm-sf-phreeqc.js`, `js/rtm-mix.js` | PHREEQC in the page: a water into a model, a run back out, batches over a table of waters, and the Simple Functions on PHREEQC |
| `js/rtm-import.js` | opening models kept as semicolon-separated database files |
| `js/rtm-hdf5.js` | a run as an HDF5 file, in the shape the Data Browser reads |
| `js/rtm-gsa/` | sensitivity indices for the Uncertainty tab |
| `js/rtm-ui*.js` | the page, as files that share one object (`rtm-ui-core.js` lists them) |
| `js/rtm-edit.js`, `js/rtm-help-find.js`, `js/rtm-link.js`, `js/rtm-library.js`, `js/rtm-tune.js`, `js/rtm-view.js`, `js/rtm-words.js` | the rules of the page's aids, with no page in them: Find and Replace, lines commented out, a name changed everywhere and the way back from such an edit; the Help's search; a model carried in a link; the reader's own models, kept in the browser; the numbers of a text that Try a number moves, and how far; what is done to a chart by hand, kept as it is drawn again; what each word of a model text means |
| `js/rtm-default.js`, `js/rtm-examples.js` | the built-in model and the example models, written by the scripts in `scripts/` |
| `images/examples/` | what each example draws, small, for its card in the window of examples: made from the page itself by `scripts/gen-example-pictures.py` |
| `scripts/` | `gen-rtm-default.py`, `gen-rtm-examples.py` and `gen-example-pictures.py` |
| `css/` | the page's style |
| `tests/` | the tests |

The page builds on other tools' files: the solver and the ODE packages in
`../resources/js/`, FACSIMILE's model language and solver panel
(`../facsimile/js/`), the Simple Functions (`../simplefunctions/js/`), some of
Kompartment's domain modules (`../kompartment/src/domain/`), and PHREEQC
compiled to WebAssembly (`../vendors/phreeqc/`).

## Tests

```sh
node rtm/tests/test-model.js            # the mathematics
node rtm/tests/test-phreeqc.js          # the hand-off to and from PHREEQC
node rtm/tests/test-sf-phreeqc.js       # the Simple Functions on PHREEQC
node rtm/tests/test-ui-files.js         # the page script's files against their rules
node rtm/tests/test-edit.js             # Find and Replace, comments, renaming, the way back
node rtm/tests/test-link.js             # a model carried in a link
node rtm/tests/test-help-find.js        # the Help's search, and the Help against the page
node rtm/tests/test-library.js          # the reader's own models: names, files, the browser's store
node rtm/tests/test-tune.js             # the numbers Try a number finds, and how far each goes
node rtm/tests/test-view.js             # a part of a chart zoomed in on, kept or let go as it is drawn again
node rtm/tests/test-words.js            # what each word of a model text means, against the compiler
python3 rtm/tests/test-hdf5.py          # the HDF5 file, read with h5py
python3 rtm/tests/test-ui.py            # needs a server and a headless Chrome
python3 rtm/tests/test-phreeqc-ui.py    # likewise
python3 rtm/tests/test-ui-aids.py       # likewise: the tabs, Find, renaming, the keys, the Help, links, the examples,
                                        # the reader's own models, Try a number, what a word means, answers that come late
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
