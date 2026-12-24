# Simple Functions

Radionuclide solubility limits by SKB's Simple Functions, in the browser: the
SR-Site and PSAR calculation of the solubility of 20 elements in the water of a
failed canister, probabilistic over groundwater compositions and thermodynamic
data, with the speciation, the controlling solids and the sensitivities. A
run can be laid beside another or beside results from a file, a single water
or a range of a property looked at closely, a laboratory's groundwater table
opened as it is, the thermodynamic data changed, and the whole case kept in a
file or a link. Everything is calculated on the reader's own computer.

**Page:** [`SimpleFunctions.html`](../SimpleFunctions.html) · **On the web:** <https://kvotab.se/SimpleFunctions.html>

The model is the Simple Functions of Grivé et al. (SKB TR-10-61) with the
SR-Site thermodynamic dataset (SKB TR-10-52).

## Running it

`SimpleFunctions.html` stays at the top of the repository, so that its address
on the site does not change. It loads its own files from this folder and the
site's shared ones from `resources/` and `vendors/`, and the search of its
Help, `rtm-help-find.js`, from `rtm/`. To run it from a copy of
the repository, serve the repository's top folder:

```sh
python3 resources/tests/serve.py 8000
```

and open <http://127.0.0.1:8000/SimpleFunctions.html>.

### Only this tool

To fetch this tool without the rest of the repository:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/kvotab/kvotab.github.io.git
cd kvotab.github.io
git sparse-checkout set simplefunctions rtm facsimile kompartment/src resources vendors
```

That fetches this folder, the site's shared `resources/` and `vendors/`, `rtm/`
with the two folders its own files load from, and the pages at the top of the
repository, but not the history (drop `--depth 1` to have it). Serve it as above. The other pages come along, but each needs its own
folder.

## What is in this folder

| Path | What it is |
|---|---|
| `js/sf-model.js` | the model: a small speciation scheme per element, activity corrections, the free ligand concentrations, the solubility and its controlling solid, the probabilistic calculation, the statistics and the fitted distributions |
| `js/sf-data.js` | the SR-Site thermodynamic dataset of the Simple Functions, and the reference groundwaters of TR-10-61 |
| `js/sf-io.js` | files in and out: tables as CSV, text or Excel, MATLAB and HDF5 files of solubilities, and the MATLAB file of a run |
| `js/sf-number.js` | numbers as people write them, read, and as the page prints them |
| `js/sf-chem.js` | formulas and reactions set as print sets them |
| `js/sf-water.js` | what a groundwater analysis leaves out: the ionic strength, the free HCO3-, the charge balance |
| `js/sf-table.js` | what the columns of a groundwater table hold and in what unit, and its rows as waters |
| `js/sf-results.js` | what a run says: percentiles and their limits, histograms, correlations, comparisons |
| `js/sf-case.js` | a case in a file or a link, every value checked as it is read; the changes from SR-Site's data |
| `js/sf-jobs.js` | the long calculations, a step at a time |
| `js/sf-worker.js` | the same off the page's thread |
| `js/sf-ui-core.js` | what the tabs share: the state and how it is kept, typed fields, charts, files written |
| `js/sf-ui-panel.js` | the row of tabs, the menus, the edge between the settings and the work, files dropped |
| `js/sf-ui-run.js` | the settings, a run, and cases saved and opened |
| `js/sf-ui-table.js` | the groundwater: tables opened or pasted, the box of their columns, the Groundwater tab |
| `js/sf-ui-summary.js`, `js/sf-ui-dist.js`, `js/sf-ui-sens.js`, `js/sf-ui-samples.js`, `js/sf-ui-compare.js`, `js/sf-ui-water.js`, `js/sf-ui-sweep.js`, `js/sf-ui-data.js` | the other tabs, a file to each: Summary, Distributions, Sensitivity, Samples, Compare, One water, Sweep, Data |
| `js/sf-ui-topics.js` | the texts of the (i) buttons |
| `js/sf-ui-help.js` | the Help's list of sections and its search |
| `js/sf-ui.js` | the page started |
| `css/simplefunctions.css` | the page's layout |
| `tests/` | the tests |

The reactive transport page, `rtm.html`, uses `sf-data.js`, `sf-io.js` and
`sf-model.js` too.

## Tests

```sh
node simplefunctions/tests/test-model.js
node simplefunctions/tests/test-rules.js
python3 simplefunctions/tests/test-ui.py    # needs a server and a headless Chrome
```

The model is checked against the tables of TR-10-61.
[tests/README.md](tests/README.md) says what each test checks and against what,
and how to start the server and the headless Chrome that the browser tests
drive.

## Licence

Kvot AB's code in this folder is under the MIT licence: see [LICENSE](LICENSE).
Everything the site uses from others is listed in
[THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
