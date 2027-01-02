# Radionuclide Decay Chains

Interactive radionuclide decay chains from ICRP Publication 107 or any release
of ENSDF: pick a radionuclide, see its chain drawn with each branch and
half-life, read the data of every member, and follow how an initial inventory
decays over time, in the chain itself, on a chart and in a table. Pictures,
data and an Excel workbook of it are there to save, and a chain has an address
to send.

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
| `js/rdc.js` | the model, with no page in it: the records of a chain, how it decays, and what the chart, the table and a file show |
| `js/rdc-ensdf.js` | chains from an ENSDF summary, in the shape of the ICRP 107 records, and ICRP 107's own cut short; no page in it either |
| `js/rdc-route.js`, `js/rdc-find.js`, `js/rdc-link.js`, `js/rdc-picture.js` | four more with no page in them: arrows that keep clear of the circles, what the search offers, the page's addresses, and the chain as an SVG document |
| `js/rdc-page.js` | the page around the chain: the full window, the status line, the help, the menus, the theme |
| `js/rdc-graph.js` | the chain drawn as a graph (Cytoscape.js), going through it by the keyboard, and each nuclide's menu |
| `js/rdc-card.js` | a nuclide's card: its half-life, branches, parents, energies and dose coefficients |
| `js/rdc-chart.js`, `js/rdc-table.js` | the chart window: the chain's decay over time (Plotly), and the same as a table |
| `js/rdc-time.js` | the time the circles show: the slider under the chain |
| `js/rdc-save.js` | the save menus: pictures, CSV, the Excel workbook and the link |
| `js/rdc-db.js` | where the chains come from: ICRP Publication 107, built in, or a release of ENSDF |
| `js/rdc-address.js` | a chain's address, and Back and Forward between chains |
| `js/rdc-topics.js` | what the (i) beside a setting says |
| `js/rdc-tree.js` | the list of elements and their radionuclides (jsTree), the search, and an element's box |
| `css/rdc.css`, `css/radioisotope.svg` | the page's style |
| `scripts/fgr15.py` | puts the external dose coefficients of the EPA's Federal Guidance Report 15 into the decay data, from the archive that the EPA publishes |

The page also uses the shared decay data and element data in `../resources/js/`
(`rndecaydata.js`, `rndatatree.js`), its writer of Excel files
(`xlsxwrite.js`), and the Chart of Nuclides' scripts in `../ensdf/js/`: the
ENSDF releases, and the decay of a chain. Canister Inventory uses
`js/rdc-ensdf.js`.

## Tests

rdc.html's tests are among the site's tests in `../resources/tests/site/`:
`test-rdc-data.js`, `test-rdc-rules.js` and `test-rdc-ensdf.js` run in Node,
and the `test-chrome-rdc-*.py` files drive the page in a headless Chrome. Its
README,
[resources/tests/site/README.md](../resources/tests/site/README.md), says what
each checks and how to run it.

## Licence

Kvot AB's code in this folder is under the MIT licence: see [LICENSE](LICENSE).
The decay data are ICRP Publication 107's (© ICRP), and the element data are
adapted from Wikipedia (CC BY-SA 4.0); both live in `../resources/js/`.
Everything the site uses from others is listed in
[THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
