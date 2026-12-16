# Erosion and Corrosion

SKB's buffer erosion and canister corrosion calculation for every deposition
hole of a KBS-3 repository layout, in the browser: drop in hydrogeological
data, choose the rejection criteria, buffer model and sulphide distribution,
and get the failure times, key outputs and distribution plots of the PSAR
workbook.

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
git sparse-checkout set erosion_corrosion resources vendors
```

That fetches this folder and the site's shared `resources/` and `vendors/`, with
the pages at the top of the repository but not the history (drop `--depth 1` to
have it). Serve it as above. The other pages come along, but each needs its own
folder.

## What is in this folder

| Path | What it is |
|---|---|
| `js/ec-model.js` | the model: buffer erosion and sedimentation, and copper corrosion by sulphide, hole by hole |
| `js/ec-hydro.js` | the readers for the hydrogeological data: the ten numbers per deposition hole the model wants |
| `js/ec-hsdata.js` | the workbook's sulphide distributions |
| `js/ec-ui.js` | the page: the parameter panel, the tables and the plots |
| `css/erosion_corrosion.css` | the page's layout |
| `tests/` | the tests, with a reference read from the workbook in `tests/ref/` |

## Tests

```sh
node erosion_corrosion/tests/test-model.js
python3 erosion_corrosion/tests/test-ui.py      # needs a server and a headless Chrome
```

The model is checked against the code documentation's test case and against
closed forms, and the readers against the file formats they read. SKB's test
case workbook is not in the repository; `tests/make-local-fixtures.py` reads
your own copy into `tests/local/` (git-ignored), and the checks that need it
are skipped without it. [tests/README.md](tests/README.md) says what each test
checks and against what, and how to start the server and the headless Chrome
that the browser tests drive.

## Licence

Kvot AB's code in this folder is under the MIT licence: see [LICENSE](LICENSE).
Everything the site uses from others is listed in
[THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
