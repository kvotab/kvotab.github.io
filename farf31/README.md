# FARF31 Far-Field Transport

Far-field radionuclide transport along a stream tube, the model of SKB's FARF31
in the browser: advection and dispersion, matrix diffusion into rock of finite
depth with linear sorption, sorption on the fracture surfaces as an option, and
radioactive chain decay, solved in the Laplace domain and convolved with the
release you give. Runs can be kept and compared, and the case run many times
with other inputs: one over a range, each up and down, drawn at random, or a
table of stream tubes.

**Page:** [`FARF31.html`](../FARF31.html) · **On the web:** <https://kvotab.se/FARF31.html>

It reads and writes FARF31's own input and output files, so a case set up for
the original can be run here and compared. Releases can also come from a table
(CSV, text or Excel), and results go out as CSV, an Excel workbook or a picture.

## Running it

`FARF31.html` stays at the top of the repository, so that its address on the
site does not change. It loads its own files from this folder and the site's
shared ones from `resources/` and `vendors/`. To run it from a copy of the
repository, serve the repository's top folder:

```sh
python3 resources/tests/serve.py 8000
```

and open <http://127.0.0.1:8000/FARF31.html>.

### Only this tool

To fetch this tool without the rest of the repository:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/kvotab/kvotab.github.io.git
cd kvotab.github.io
git sparse-checkout set farf31 rtm facsimile kompartment/src resources vendors
```

That fetches this folder, `rtm/` (the search in the Help is borrowed from it)
with `facsimile/` and `kompartment/src/`, which other files of `rtm/` read, and
the site's shared `resources/` and `vendors/`, with the pages at the top of the
repository but not the history (drop `--depth 1` to have it). Serve it as above.
The other pages come along, but each needs its own folder.

## What is in this folder

| Path | What it is |
|---|---|
| `js/farf31-model.js` | the model: the solution in the Laplace domain, its numerical inversion and the convolution with the release; a whole run, and a lean one for studies of many |
| `js/farf31-text.js` | numbers as people write them (decimal commas, units, powers of ten), tables of numbers and lists of times |
| `js/farf31-io.js` | readers and writers for FARF31's files (`in.dat`, `in.par`, `in.ts`, the `.prm` file, `out.ts`, `out.response`), and releases in a table |
| `js/farf31-data.js` | the half-lives, chains and examples there are to choose from, and a nuclide's chain in the site's decay data |
| `js/farf31-case.js` | the rules of a case: reading one from anything, its nuclides and chains, what looks like a slip, undo, a case in a link |
| `js/farf31-results.js` | what is read off a run: sums, amounts, the release into a next tube, comparisons, tables and sheets |
| `js/farf31-vary.js` | the rules of a study of many runs: the inputs, distributions, draws, tables of tubes, percentiles, correlations |
| `js/farf31-worker.js` | the calculation off the page |
| `js/farf31-ui-base.js` | the page: what its scripts share (its state and what is kept of it, elements, fields, messages, colours) |
| `js/farf31-ui-run.js` | the page: running the case, runs of many, undo and redo, the line under Run |
| `js/farf31-ui-charts.js` | the page: every chart, its picture and the rows under it |
| `js/farf31-ui-input.js`, `js/farf31-ui-chain.js` | the page: the settings and the Input tab; the box that looks up a nuclide and its chain |
| `js/farf31-ui-results.js`, `js/farf31-ui-compare.js` | the page: the Table and Summary tabs; the Compare tab |
| `js/farf31-ui-vary.js`, `js/farf31-ui-study.js` | the page: the Variations tab, what is to be varied and what came out |
| `js/farf31-ui-files.js` | the page: files opened, dropped and saved, the Export menus, links |
| `js/farf31-ui-topics.js`, `js/farf31-ui-help.js` | the page: what the (i) buttons say; the Help's sections and its search |
| `js/farf31-ui.js` | the page: tabs, the edge of the settings, keys, paper, and the start |
| `css/farf31.css` | the page's layout |
| `tests/` | the tests, with input files in `tests/fixture/` and reference values in `tests/ref/` |

The reactive transport page and Kompartment load `js/farf31-model.js` in their
tests, to hold their own far fields to it. This page uses a file of the former's,
the Help's search (`../rtm/js/rtm-help-find.js`).

## Tests

```sh
node farf31/tests/test-model.js           # the model, and FARF31's files
node farf31/tests/test-rules.js           # the rest that has no page in it
python3 farf31/tests/test-ui.py           # the page: needs a server and a headless Chrome
python3 farf31/tests/gen-mpmath-ref.py    # rewrites tests/ref/mpmath-ref.json
```

The model is checked against closed forms and against an independent inversion
in mpmath. [tests/README.md](tests/README.md) says what each test checks and
against what, how to start the server and the headless Chrome that the browser
test drives, and how to run it in Safari's engine.

## Licence

Kvot AB's code in this folder is under the MIT licence: see [LICENSE](LICENSE).
The page is written from the published description of the model (Norman and
Kjellbert 1990, SKB TR 90-01; SKB R-04-51, section 3), and contains no code of
FARF31. Everything the site uses from others is listed in
[THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
