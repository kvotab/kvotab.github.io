# Data Browser

Browse HDF5 (.h5), NetCDF (.nc), MATLAB (.mat, .fig), NumPy (.npy, .npz), CSV,
JSON and XML files straight in the browser: explore the tree, inspect datasets,
plot them, see figures drawn, find what differs between two files and export to
Excel. Files are read where they are, from the disk or from Google Drive; nothing
is uploaded.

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
For these, and for the tests, which try both, add the two folders. The tests run
in Firefox by `tests/firefox.py`, which is built on PyLAB's: for that, add
`pylab/tests` too.

```sh
git sparse-checkout add smui rb-vscode pylab/tests
```

## Without a network, and as an app

After a visit the browser keeps a copy of the page, its files and the libraries,
so that it opens without a network too, with everything but files from an address
and from Google Drive. A compression plugin is in the copy once a file has needed
it. No copy is made of a file that is opened.

`../rb-sw.js`, the service worker, answers from the copy, and `js/rb-offline.js`
fills it. The page itself is asked for on the network first, so a reader with a
network always has what the site has. Its files answer from the copy by their
address, whose `?v=` therefore has to change with the file. (One that changed
without that is found within a day, when the copy is compared with the site.) A
new version takes the place of the one before it only when all of its files are
there, so that a connection lost half way leaves the older one whole.

Chrome and Edge can install the page as an app, described by `rb.webmanifest`: a
window of its own, without the site around it, in which the computer opens a data
file at a double-click. The icons are drawn by `../scripts/gen-rb-icon.py`. When
the page learns to open another kind of file, its ending goes into the manifest
too; `tests/test-offline.py` compares the two lists.

The copy is made over https only. On a server of your own nothing is kept, unless
`localStorage['kvot-rb-offline']` is `'on'`, as in the tests.

## What is in this folder

| Path | What it is |
|---|---|
| `js/rb-init.js`, `js/rb-state.js`, `js/rb-actions.js` | start-up, the state the scripts share, and the actions the controls name |
| `js/rb-start.js`, `js/rb-example.js` | what is shown before anything is looked at: the start screen, with the ways in and what opens here, and the files once some are open; and the example, made-up numbers the page writes itself |
| `js/rb-messages.js` | what the reader is told when something fails, and why, in words; what has been told, and a report of a problem to send |
| `js/rb-file.js`, `js/rb-tabs.js`, `js/rb-dragdrop.js`, `js/rb-drive*.js` | the files open: the files bar, dropping files and folders, and opening them from Google Drive |
| `js/rb-source.js`, `js/rb-recent.js`, `js/rb-session.js` | where the open files came from: read again when they have changed there, and links that open a file at a place in it; the list of the files opened before; and a file just closed opened again, and the last visit gone on with |
| `js/rb-hdf5.js`, `js/rb-lazy.js`, `js/rb-lazy-worker.js` | what a file holds, and large files read from the disk a piece at a time, with compression plugins loaded as needed |
| `js/rb-scales.js` | what a file says beside its values: units, scales, dates, packed numbers; and which part of an array is looked at |
| `js/rb-kinds.js` | what kind of file it is, by its first bytes, and what is said of one the page does not open |
| `js/rb-json.js`, `js/rb-xml.js`, `js/rb-fig.js`, `js/rb-eas.js` | JSON, XML, MATLAB figure files and Ecolego assessments, each opened as a tree of its own |
| `js/rb-netcdf.js`, `js/rb-numpy.js`, `js/rb-table.js`, `js/rb-packed.js` | NetCDF of the classic formats, NumPy's arrays, tables in text (CSV and the like), and files packed with gzip or zip |
| `js/rb-libs.js` | the libraries from other servers, fetched while the page is used, and from a second server where the first has none |
| `js/rb-offline.js`, `rb.webmanifest` | the copy of the page that opens it without a network, answered from by `rb-sw.js` beside the page, and the page as an app that opens data files at a double-click |
| `js/rb-tree.js`, `js/tree-worker.js`, `js/rb-search.js`, `js/rb-search-attributes.js`, `js/rb-keys.js` | the tree of what the files hold, what they share, the search by names and by what attributes say, and the tree by keyboard |
| `js/rb-place.js`, `js/rb-selection.js` | what is open, in view and selected, kept while the files and the way they are combined change; and the selection, back and forward through it, and what the page shows while the values of what was chosen last are being read |
| `js/rb-compare.js` | what differs between two files, or two groups: a list beside the chart |
| `js/rb-chart*.js`, `js/rb-series.js`, `js/rb-legend.js` | the charts: time series, statistics over realisations, previews, axis presets, and exports to CSV, Excel and Python |
| `js/rb-reflines.js`, `js/rb-lines.js` | the charts' reference lines, a dose limit say, and the table of the lines under the chart |
| `js/rb-info.js`, `js/rb-values.js`, `js/rb-cells.js`, `js/rb-statistics.js` | the information panel: a dataset's attributes, its values as a table whose cells can be chosen, added up and copied, its statistics; and a group's contents as a list |
| `js/rb-paper.js` | the page on paper, by the browser's own Print: the chart drawn anew for a sheet, what is said of it and a part of its values, a comparison, or the help |
| `js/rb-export.js`, `js/rb-smui.js` | the menu of what can be made of a chart, and the chart as a picture; and the tree's menu, with the selection handed to the statistics page |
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

HDF5 has numbers that h5wasm has no way to read: whole ones of 24, 40, 48, 56 or
128 bits, those with a point of 16 bits in an attribute or a compound, and a
compound in which only some numbers have their highest byte first. h5wasm is told
of numbers that it can take in their place, and what HDF5 has read is laid out as
those before h5wasm has it (`readOddNumbers`, called by `hearHdf5`). Whole numbers
past 64 bits come as text. A text marked as ASCII, as HDF5 marks one unless it is
told otherwise, is read by its bytes, which are nearly always UTF-8 (`withTexts`).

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
