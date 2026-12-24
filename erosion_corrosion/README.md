# Erosion and Corrosion

SKB's buffer erosion and canister corrosion calculation for every deposition
hole of a KBS-3 repository layout, in the browser: drop in hydrogeological
data, choose the rejection criteria, the buffer model and the sulphide
distribution, and get the failure times, the key outputs and the plots of the
PSAR workbook. Runs can be kept and compared, with each other and with those
out of the workbooks of the Excel model and its Python port; one hole can be
followed step by step from its fracture to its copper; and the case run many
times: over the values of an input or two, with each uncertain input up and
down, or with the variants such a case is commonly run with.

**Page:** [`erosion_corrosion.html`](../erosion_corrosion.html) · **On the web:** <https://kvotab.se/erosion_corrosion.html>

The model is the calculation SKB made in Excel for SR-Site and the PSAR
(ErosionCorrosionModel 2.0, SKBdoc 1895159, documented in SKBdoc 1895157).

## Running it

`erosion_corrosion.html` stays at the top of the repository, so that its
address on the site does not change. It loads its own files from this folder
and the site's shared ones from `resources/` and `vendors/`. To run it from a
copy of the repository, serve the repository's top folder:

```sh
python3 resources/tests/serve.py 8000
```

and open <http://127.0.0.1:8000/erosion_corrosion.html>.

### Only this tool

To fetch this tool without the rest of the repository:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/kvotab/kvotab.github.io.git
cd kvotab.github.io
git sparse-checkout set erosion_corrosion rtm facsimile kompartment/src resources vendors
```

That fetches this folder, `rtm/` (the search in the Help is borrowed from it)
with `facsimile/` and `kompartment/src/`, which other files of `rtm/` read, and
the site's shared `resources/` and `vendors/`, with the pages at the top of the
repository but not the history (drop `--depth 1` to have it). Serve it as above.
The other pages come along, but each needs its own folder.

## What is in this folder

| Path | What it is |
|---|---|
| `js/ec-model.js` | the model: buffer erosion and sedimentation, and copper corrosion by sulphide, hole by hole, with the catalogue of its parameters |
| `js/ec-text.js` | numbers as people write them (decimal commas, units, powers of ten), lists of values, and numbers as the page writes them |
| `js/ec-tables.js` | rows out of text and Excel files, and files out of a zip file |
| `js/ec-hydro.js` | the readers for the hydrogeological data: ConnectFlow, DarcyTools and tables of one's own, to the ten numbers per deposition hole that the model wants |
| `js/ec-hsdata.js` | the workbook's sulphide distributions, generated ones, one's own list, and the series of a file |
| `js/ec-example.js` | a made-up layout to try the page with |
| `js/ec-case.js` | the rules of a case: reading one from anything, what cannot be and what looks like a slip, undo, a case as a file and in a link |
| `js/ec-results.js` | what is read off a run: the key outputs, how the holes fall away, the counts against time, one hole step by step, distributions, tables and sheets |
| `js/ec-vary.js` | the rules of many runs of a case: over the values of an input or two, each input in turn, and the usual variants |
| `js/ec-workbook.js` | a run out of a workbook of results, of the Python port, the Excel model or the page itself, and its failure times held against those of a run here |
| `js/ec-ui-base.js` | the page: what its scripts share (its state and what is kept of it, elements, what is drawn only when a press is over, fields, menus, messages, files, colours) |
| `js/ec-ui-charts.js` | the page: what all charts have in common, their keys, and pictures of them |
| `js/ec-ui-input.js`, `js/ec-ui-files.js` | the page: the settings; files opened, dropped and saved, and links |
| `js/ec-ui-run.js` | the page: a change and its run, undo and redo, the line under Run |
| `js/ec-ui-summary.js`, `js/ec-ui-failures.js`, `js/ec-ui-histogram.js`, `js/ec-ui-time.js`, `js/ec-ui-dist.js`, `js/ec-ui-holes.js` | the page: its result tabs, one each |
| `js/ec-ui-compare.js`, `js/ec-ui-vary.js` | the page: the runs that are kept, beside each other; the Variations tab |
| `js/ec-ui-topics.js`, `js/ec-ui-help.js` | the page: what the (i) buttons say; the Help's contents, its search and the table of parameters |
| `js/ec-ui.js` | the page: tabs, the Export menus, the edge of the settings, keys, paper, and the start |
| `css/erosion_corrosion.css` | the page's layout |
| `tests/` | the tests, with a reference read from the workbook in `tests/ref/` |

## Tests

```sh
node erosion_corrosion/tests/test-model.js      # the model
node erosion_corrosion/tests/test-files.js      # what is read out of files
node erosion_corrosion/tests/test-rules.js      # the rest that has no page in it
python3 erosion_corrosion/tests/test-ui.py      # the page: needs a server and a headless Chrome
```

The model is checked against the code documentation's test case and against
closed forms, and the readers against the file formats they read. SKB's test
case workbook is not in the repository; `tests/make-local-fixtures.py` reads
your own copy into `tests/local/` (git-ignored), and the checks that need it
are skipped without it. [tests/README.md](tests/README.md) says what each test
checks and against what, how to start the server and the headless Chrome that
the browser test drives, and how to run it in Safari's engine.

## Licence

Kvot AB's code in this folder is under the MIT licence: see [LICENSE](LICENSE).
Everything the site uses from others is listed in
[THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
