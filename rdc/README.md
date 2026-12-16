# Radionuclide Decay Chains

Interactive radionuclide decay chains from ICRP Publication 107 or any release
of ENSDF: pick a radionuclide, see its chain drawn with each branch and
half-life, read the data of every member, and plot how an initial inventory
decays over time.

**Page:** [`rdc.html`](../rdc.html) · **On the web:** <https://kvotab.se/rdc.html>

## Running it

`rdc.html` stays at the top of the repository, so that its address on the site
does not change. It loads its own files from this folder and the site's shared
ones from `resources/` and `vendors/`. To run it from a copy of the repository,
serve the repository's top folder:

```sh
python3 resources/tests/serve.py 8000
```

and open <http://127.0.0.1:8000/rdc.html>.

### Only this tool

To fetch this tool without the rest of the repository:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/kvotab/kvotab.github.io.git
cd kvotab.github.io
git sparse-checkout set rdc ensdf resources vendors
```

That fetches this folder, `ensdf/` (the page loads the Chart of Nuclides' ENSDF
scripts), and the site's shared `resources/` and `vendors/`, with the pages at
the top of the repository but not the history (drop `--depth 1` to have it).
Serve it as above. The other pages come along, but each needs its own folder.

## What is in this folder

| Path | What it is |
|---|---|
| `js/rdc.js` | the model, with no page in it: the records of a chain, how it decays, and what the chart and an export show |
| `js/rdc-db.js` | where the chains come from: ICRP Publication 107, built in, or a release of ENSDF |
| `js/rdc-ensdf.js` | chains from an ENSDF summary, in the shape of the ICRP 107 records |
| `js/rdc-graph.js` | the chain drawn as a graph (Cytoscape.js), and each nuclide's menu |
| `js/rdc-chart.js` | the chart window: the chain's decay over time (Plotly) |
| `js/rdc-tree.js` | the list of elements and their radionuclides (jsTree), and the search |
| `js/rdc-page.js` | the page around the chain: the full window, the status line, the help, the theme |
| `css/rdc.css`, `css/radioisotope.svg` | the page's style |

The page also uses the shared decay data and element data in `../resources/js/`
(`rndecaydata.js`, `rndatatree.js`), the shared stiff solver
(`facsimile-solver.js`, `ode-core.js`), and the Chart of Nuclides' ENSDF
scripts in `../ensdf/js/`. Canister Inventory uses `js/rdc-ensdf.js`.

## Tests

rdc.html's tests are among the site's tests in `../resources/tests/site/`:
`test-rdc-data.js` and `test-rdc-ensdf.js` run in Node, and the
`test-chrome-rdc-*.py` files drive the page in a headless Chrome. Its README,
[resources/tests/site/README.md](../resources/tests/site/README.md), says what
each checks and how to run it.

## Licence

Kvot AB's code in this folder is under the MIT licence: see [LICENSE](LICENSE).
The decay data are ICRP Publication 107's (© ICRP), and the element data are
adapted from Wikipedia (CC BY-SA 4.0); both live in `../resources/js/`.
Everything the site uses from others is listed in
[THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
