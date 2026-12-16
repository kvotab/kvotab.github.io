# Canister Inventory

Browse a spent-fuel radionuclide inventory canister by canister: nuclides,
parts, reactors, decay heat and decay over time, in moles, becquerels or grams,
as packed or in any later year, and set it beside SKB's PSAR inventory.
Everything is read in the browser.

**Page:** [`canister_inventory.html`](../canister_inventory.html) · **On the web:** <https://kvotab.se/canister_inventory.html>

The inventory comes as JSON (on its own, in a .zip archive or gzipped): one
member per canister, with each fuel element's parts and nuclides in moles at
the time the canister was packed. PSAR's workbook and report, opened beside it,
give the inventory to compare with. Neither an inventory nor PSAR's numbers are
in this repository.

## Running it

`canister_inventory.html` stays at the top of the repository, so that its
address on the site does not change. It loads its own files from this folder
and the site's shared ones from `resources/` and `vendors/`. To run it from a
copy of the repository, serve the repository's top folder:

```sh
python3 resources/tests/serve.py 8000
```

and open <http://127.0.0.1:8000/canister_inventory.html>.

### Only this tool

To fetch this tool without the rest of the repository:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/kvotab/kvotab.github.io.git
cd kvotab.github.io
git sparse-checkout set canister_inventory ensdf rdc resources vendors
```

That fetches this folder, `ensdf/` and `rdc/` (the page loads the Chart of
Nuclides' ENSDF reader and releases, and `rdc-ensdf.js`), and the site's shared
`resources/` and `vendors/`, with the pages at the top of the repository but not
the history (drop `--depth 1` to have it). Serve it as above. The other pages
come along, but each needs its own folder.

## What is in this folder

| Path | What it is |
|---|---|
| `js/inventory-json.js` | reads the inventory JSON, a slice at a time, so that a file of any size can be read |
| `js/inventory-worker.js` | reads an inventory off the page, unpacking a .zip or gzip file as it goes |
| `js/inventory-model.js` | the inventory at any time and in any unit: decay, decay heat, and the sums by canister, element, part and nuclide |
| `js/inventory-psar.js` | reads PSAR's report (its tables of half-lives, totals and average canisters) for the comparison |
| `js/inventory-ensdf.js` | half-lives and chains from a release of ENSDF on the site, in place of ICRP Publication 107's |
| `js/inventory-excel.js`, `js/inventory-excel-worker.js` | Excel files, written with SheetJS off the page |
| `js/inventory-raw.js`, `js/inventory-raw-worker.js` | the raw data, millions of values, written as a workbook or a CSV file as it goes |
| `js/inventory-ui.js` | the page: the files, the settings bar and the six views |
| `css/inventory.css` | the page's layout, and the chart colours |
| `tests/` | the tests |

The page also loads the Chart of Nuclides' ENSDF reader (`../ensdf/js/`) and
its releases (`../ensdf/data/`), `../rdc/js/rdc-ensdf.js`, and ICRP Publication
107's decay data (`../resources/js/rndecaydata.js`).

## Tests

```sh
node canister_inventory/tests/test-model.mjs
python3 canister_inventory/tests/test-ui.py      # needs a server and a headless Chrome
```

Every file the tests read is made by the tests, from made-up numbers. With real
files on your own machine, `tests/make-local-fixtures.py` writes
`tests/local/expected.json` (git-ignored) and `test-model.mjs` then checks the
page's readers against them too. [tests/README.md](tests/README.md) says what
each test checks and against what, and how to start the server and the headless
Chrome that the browser tests drive.

## Licence

Kvot AB's code in this folder is under the MIT licence: see [LICENSE](LICENSE).
The decay data are ICRP Publication 107's (© ICRP). Everything the site uses
from others is listed in [THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
