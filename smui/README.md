# User Interface for statsmodels

A statistics workbench in the browser with statsmodels as its engine: a data
table with modeling types and row states, analyses launched by casting columns
into roles, and reports of outline boxes with linked graphs. Python runs in the
page (Pyodide); the data stay in the browser.

**Page:** [`smui.html`](../smui.html) · **On the web:** <https://kvotab.se/smui.html>

## Running it

`smui.html` stays at the top of the repository, so that its address on the site
does not change. It loads its own files from this folder and the site's shared
ones from `resources/` and `vendors/`. To run it from a copy of the repository,
serve the repository's top folder:

```sh
python3 resources/tests/serve.py 8000
```

and open <http://127.0.0.1:8000/smui.html>.

### Only this tool

To fetch this tool without the rest of the repository:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/kvotab/kvotab.github.io.git
cd kvotab.github.io
git sparse-checkout set smui resources vendors
```

That fetches this folder and the site's shared `resources/` and `vendors/`, with
the pages at the top of the repository but not the history (drop `--depth 1` to
have it). Serve it as above. The other pages come along, but each needs its own
folder.

Some of the tests compare with Kompartment's own functions and result files, and
read the Data Browser's files and fixtures. For them, add those folders:

```sh
git sparse-checkout add kompartment/src rb
```

## What is in this folder

| Path | What it is |
|---|---|
| `py/smui/` | the statistics, in Python (numpy, scipy, pandas, patsy and statsmodels): a module per platform, dispatched by a registry, each result with the Python that computes it |
| `js/smui-p-*.js` | the platforms: each one's launch dialog, options and report |
| `js/smui-table.js`, `js/smui-grid.js`, `js/smui-cells.js`, `js/smui-colprops.js`, `js/smui-formula.js`, `js/smui-find.js`, `js/smui-paste.js` | the data table, blocks of its cells copied, pasted, cleared and filled, its columns and their properties, and the formula language; Find and Replace in a table, and a table made of cells copied elsewhere |
| `js/smui-launch.js`, `js/smui-report.js`, `js/smui-dates.js`, `js/smui-rtcopy.js`, `js/smui-axis.js`, `js/smui-bootstrap.js` | launch dialogs that cast columns into roles, and reports: a tab of outline boxes per analysis, what is computed from dates written as dates and lengths of time, its tables copied for a document, a spreadsheet, as Markdown or LaTeX, with the axis settings of its graphs, and Bootstrap, from a numeric column of any report table |
| `js/smui-predict.js`, `js/smui-profiler.js` | what the predictive platforms share, and the prediction profiler |
| `js/smui-io.js`, `js/smui-readtext.js`, `js/smui-import.js`, `js/smui-spss.js`, `js/smui-hdf5*.js`, `js/smui-mat.js`, `js/smui-web.js`, `js/smui-docx.js`, `js/smui-xlsx.js`, `js/smui-handoff.js` | files in and out: delimited text (its encoding, separator, names, units, numbers, dates and times of day found, or chosen in File > Open with Options), Excel, SPSS, HDF5 and MAT-files in, a file fetched from a web address, a report out as a Word document, a table or a report's tables as an Excel workbook, the example tables, and the files that the Data Browser hands over |
| `py/smui/datasets.py`, `py/smui/files.py`, `py/smui/xport.py`, `py/smui/jmp.py` | the files that the engine reads: Stata and SAS, the older and the other workbooks (.xls, .xlsb, .ods), Parquet, Feather and Arrow, SAS transport files, and JMP data tables |
| `js/smui-notebook.js`, `js/smui-scripts.js`, `js/smui-jsl.js`, `js/smui-editor.js` | the Python notebook, the scripts kept with a table, and JSL scripts translated to Python, with the code editor they share |
| `js/smui-engine.js`, `js/smui-worker.mjs`, `js/smui-differences.mjs` | Pyodide in a module worker, and the calls to it; what the worker counts for the rank comparisons |
| `js/smui-app.js`, `js/smui-ui.js`, `js/smui-dock.js`, `js/smui-panels.js`, `js/smui-help.js`, `js/smui-search.js`, `js/smui-touchdrag.js`, `js/smui-util.js` | the page around them, with Help's search, drag and drop by touch, and the helpers they all use |
| `js/smui-session.js`, `js/smui-recent.js` | the work of a visit (tables, reports, notebooks, tab groups) kept in the browser's own database for the next visit, and Home's list of it; the question before a page is left with work that would be lost, or with a change that is only now being written; the files opened lately, to open again |
| `css/` | the page's style |
| `tests/` | the tests |

## Tests

```sh
python3 smui/tests/test_distribution.py   # and test_<module>.py for each module of py/smui
node smui/tests/test-formula.js           # the formula language, no browser; and the other test-<name>.js
python3 smui/tests/test-ui-core.py        # needs a server and a headless Chrome; then test-ui-<area>.py
```

The Python suites run the page's package outside the browser, through the same
dispatch and JSON round trip the page uses, and need numpy, scipy, pandas,
patsy and statsmodels 0.14 (test_files.py python-calamine and pyarrow too, and
leaves out what it has no package for). [tests/README.md](tests/README.md) says what each
test checks and against what, and how to start the server and the headless
Chrome that the browser tests drive.

## Licence

Kvot AB's code in this folder is under the MIT licence: see [LICENSE](LICENSE).
Two files hold the work of others, under the notices in LICENSE:
`py/smui/jmp.py` is a port of Jaakko Ruohio's JMPReader.jl (MIT), and
`py/smui/sensitivity.py` ports measures of GlobalSensitivity.jl and SALib (both
MIT) by way of Kompartment. HDF5 files are read with h5wasm (BSD-3-Clause),
loaded from a CDN, as Pyodide and the Python packages are. Everything the site
uses from others is listed in
[THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
