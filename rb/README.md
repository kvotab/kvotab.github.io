# Data Browser

Browse HDF5 (.h5), MATLAB (.mat, .fig), JSON and XML files straight in the
browser: explore the tree, inspect datasets, plot them, see figures drawn, find
what differs between two files and export to Excel. Files are read where they
are, from the disk or from Google Drive; nothing is uploaded.

**Page:** [`rb.html`](../rb.html) · **On the web:** <https://kvotab.se/rb.html>

## Running it

`rb.html` stays at the top of the repository, so that its address on the site
does not change. It loads its own files from this folder and the site's shared
ones from `resources/` and `vendors/`. To run it from a copy of the repository,
serve the repository's top folder:

```sh
python3 resources/tests/serve.py 8000
```

and open <http://127.0.0.1:8000/rb.html>.

### Only this tool

To fetch this tool without the rest of the repository:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/kvotab/kvotab.github.io.git
cd kvotab.github.io
git sparse-checkout set rb resources vendors
```

That fetches this folder and the site's shared `resources/` and `vendors/`, with
the pages at the top of the repository but not the history (drop `--depth 1` to
have it). Serve it as above. The other pages come along, but each needs its own
folder.

*Send to User Interface for statsmodels* opens `smui.html`, which needs its
folder too, and the *VS Code* button downloads the extension from `rb-vscode/`.
For these, and for the tests, which try both, add the two folders:

```sh
git sparse-checkout add smui rb-vscode
```

## What is in this folder

| Path | What it is |
|---|---|
| `js/rb-init.js`, `js/rb-state.js`, `js/rb-actions.js` | start-up, the state the scripts share, and the actions the controls name |
| `js/rb-file.js`, `js/rb-tabs.js`, `js/rb-dragdrop.js`, `js/rb-drive*.js` | the files open: the files bar, dropping files and folders, and opening them from Google Drive |
| `js/rb-source.js`, `js/rb-recent.js`, `js/rb-example.js` | where the open files came from: read again when they have changed there, and links that open a file at a place in it; the list of the files opened before; and the example, made-up numbers the page writes itself |
| `js/rb-hdf5.js`, `js/rb-lazy.js`, `js/rb-lazy-worker.js` | what a file holds, and large files read from the disk a piece at a time, with compression plugins loaded as needed |
| `js/rb-json.js`, `js/rb-xml.js`, `js/rb-fig.js`, `js/rb-eas.js` | JSON, XML, MATLAB figure files and Ecolego assessments, each opened as a tree of its own |
| `js/rb-tree.js`, `js/tree-worker.js`, `js/rb-search.js`, `js/rb-keys.js` | the tree of what the files hold, what they share, the search, and the tree by keyboard |
| `js/rb-place.js`, `js/rb-selection.js` | what is open, in view and selected, kept while the files and the way they are combined change; and the selection, back and forward through it |
| `js/rb-compare.js` | what differs between two files, or two groups: a list beside the chart |
| `js/rb-chart*.js`, `js/rb-series.js`, `js/rb-legend.js` | the charts: time series, statistics over realisations, previews, axis presets, and exports to CSV, Excel and Python |
| `js/rb-reflines.js`, `js/rb-lines.js` | the charts' reference lines, a dose limit say, and the table of the lines under the chart |
| `js/rb-info.js`, `js/rb-values.js`, `js/rb-export.js`, `js/rb-smui.js` | the information panel, with a dataset's values as a table and a group's contents as a list; the clipboard and the chart's menu; and the tree's menu, with the selection handed to the statistics page |
| `js/rb-utils.js`, `js/pdf-sampler.js` | helpers. Long work pauses by `pause()` and not by a timer: the browser holds back the timers of a page behind another tab |
| `js/rb-resize.js`, `js/rb-help.js` | the two bars that are dragged (the tree's size, the chart's height), and the help panel the ? opens |
| `css/` | the page's style |
| `data/files.json` | the list of sample files the page offers; empty here, so it offers the example alone |
| `tests/` | the tests, with their files in `tests/fixtures/` |

Four of its scripts are loaded by other pages too, and so stay in
`../resources/js/`: `rb-mat.js` (MAT-files), `rb-chart-axes.js`,
`rb-handoff.js` and `rb-handoff-send.js` (what another page hands to this one).
The VS Code extension in `../rb-vscode/` is built from the files here.

A damaged HDF5 file is read as far as HDF5 can read it. h5wasm gives an answer
even where HDF5 has failed, so HDF5's error stream is listened to (`hearHdf5` in
`js/rb-utils.js`), and what it could not open, list or read is said to be so
wherever it is met. The reader of large files, `js/rb-lazy-worker.js`, and the
extension's, `../rb-vscode/src/reader.mjs`, have the same code; a test keeps the
three the same.

## Tests

The tests drive the page in a headless Chrome. `tests/characterise.py` records
how the page behaves before and after a change, `tests/compare.py` compares the
two, and each `test-*.py` checks one feature:

```sh
python3 resources/tests/serve.py 8765     # from the top of the repository
cd rb/tests
python3 characterise.py before            # ... make the change ...
python3 characterise.py after
python3 compare.py before.json after.json
python3 test-tree.py                      # and the other test-*.py
```

[tests/README.md](tests/README.md) says how to start the headless Chrome and
what each test checks. On a Mac nearly all of them run in Safari's engine too,
with `tests/webkit.py` started in Chrome's place.

## Licence

Kvot AB's code in this folder is under the MIT licence: see [LICENSE](LICENSE).
HDF5 files are read with h5wasm (BSD-3-Clause), loaded from a CDN. The way
large files are read follows the HDF Group's myHDF5 (H5Web); no code is copied
from it. Everything the site uses from others is listed in
[THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
