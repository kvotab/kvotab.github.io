# Simple Functions

Radionuclide solubility limits by SKB's Simple Functions, in the browser: the
SR-Site and PSAR calculation of the solubility of 20 elements in the water of a
failed canister, probabilistic over groundwater compositions and thermodynamic
data, with the speciation, the controlling solids and the sensitivities.

**Page:** [`SimpleFunctions.html`](../SimpleFunctions.html) · **On the web:** <https://kvotab.se/SimpleFunctions.html>

The model is the Simple Functions of Grivé et al. (SKB TR-10-61) with the
SR-Site thermodynamic dataset (SKB TR-10-52).

## Running it

`SimpleFunctions.html` stays at the top of the repository, so that its address
on the site does not change. It loads its own files from this folder and the
site's shared ones from `resources/` and `vendors/`. To run it from a copy of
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
git sparse-checkout set simplefunctions resources vendors
```

That fetches this folder and the site's shared `resources/` and `vendors/`, with
the pages at the top of the repository but not the history (drop `--depth 1` to
have it). Serve it as above. The other pages come along, but each needs its own
folder.

## What is in this folder

| Path | What it is |
|---|---|
| `js/sf-model.js` | the model: a small speciation scheme per element, activity corrections, the free ligand concentrations, the solubility and its controlling solid, and the probabilistic calculation |
| `js/sf-data.js` | the SR-Site thermodynamic dataset of the Simple Functions, and the reference groundwaters of TR-10-61 |
| `js/sf-io.js` | files in and out: groundwater tables as CSV, text or Excel, and the results |
| `js/sf-worker.js` | the Monte Carlo off the page |
| `js/sf-ui.js` | the page |
| `css/simplefunctions.css` | the page's layout |
| `tests/` | the tests |

The reactive transport page, `rtm.html`, uses `sf-data.js`, `sf-io.js` and
`sf-model.js` too.

## Tests

```sh
node simplefunctions/tests/test-model.js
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
