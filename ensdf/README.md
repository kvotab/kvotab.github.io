# Chart of Nuclides

An interactive chart of nuclides drawn from the Evaluated Nuclear Structure
Data File (ENSDF): half-lives, decay modes, Q-values, level schemes and decay
radiation for every nuclide, and the whole decay chain from any radionuclide.
The By energy view turns the decay data round: type the energy of a γ ray or
an α particle, and it lists the nuclides that give one off. Open another
ENSDF release to switch database.

**Page:** [`ensdf.html`](../ensdf.html) · **On the web:** <https://kvotab.se/ensdf.html>

## Running it

`ensdf.html` stays at the top of the repository, so that its address on the
site does not change. It loads its own files from this folder and the site's
shared ones from `resources/` and `vendors/`. To run it from a copy of the
repository, serve the repository's top folder:

```sh
python3 resources/tests/serve.py 8000
```

and open <http://127.0.0.1:8000/ensdf.html>.

### Only this tool

To fetch this tool without the rest of the repository:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/kvotab/kvotab.github.io.git
cd kvotab.github.io
git sparse-checkout set ensdf resources vendors
```

That fetches this folder and the site's shared `resources/` and `vendors/`, with
the pages at the top of the repository but not the history (drop `--depth 1` to
have it). Serve it as above. The other pages come along, but each needs its own
folder.

## What is in this folder

| Path | What it is |
|---|---|
| `js/ensdf-parse.js` | the reader: ENSDF text to a summary of every nuclide and the details by mass number |
| `js/ensdf-core.js` | what the page knows about a nuclide, with no page in it: lookups, names, decay chains up and down, decay over time |
| `js/ensdf-lines.js` | the By energy view's rules, with no page in them: which lines of a database are listed, what is typed read as energies, which nuclides have a line at each, what a long-lived nuclide carries |
| `js/ensdf-suggest.js` | what a name being typed into the search may come to, likeliest first |
| `js/ensdf-chart.js`, `js/ensdf-chain.js`, `js/ensdf-inventory.js`, `js/ensdf-dom.js` | the drawings: the chart of nuclides, the decay-chain chart and the inventory over time |
| `js/ensdf-ui*.js` | the page, in files that share one object (`ensdf-ui-core.js` lists them) |
| `js/ensdf-open.js`, `js/ensdf-worker.js` | opening an ENSDF release or file of your own, held in a worker |
| `js/ensdf-sources.js`, `js/ensdf-menu.js` | the releases on the site, those opened and NNDC's archive, and the menu that offers them |
| `data/260901/` | the 2026-09-01 release of ENSDF, as the page reads it: a summary, a file for each mass number, and `lines.js`, every γ ray and α particle with an intensity per 100 decays (1.2 MB, read when the By energy view first asks) |
| `data/releases.js`, `data/nndc.js` | the releases on the site, and the list of NNDC's archive (file names and links only) |
| `scripts/gen-ensdf.mjs` | builds `data/<release>/` from a release zip as NNDC publishes it; `--lines <release>` writes `lines.js` again from the files of each mass number |
| `scripts/gen-ensdf-archive.mjs` | writes `data/nndc.js` from NNDC's archive index |
| `css/ensdf.css` | the page's layout |
| `tests/` | the tests |

Radionuclide Decay Chains (`rdc.html`), Canister Inventory and Dose
Coefficients read ENSDF through the scripts in `js/` as well.

## Tests

```sh
node ensdf/tests/test-parse.js          # the reader, the chains and the release on the site
node ensdf/tests/test-find.js           # nuclides by energy, and the search's suggestions
node ensdf/tests/test-ui-files.js       # the page script's files against the rules they share
python3 ensdf/tests/test-ui.py          # needs a server and a headless Chrome
python3 ensdf/tests/test-ui-finding.py  # the same: the search, By energy, the legend, the typed time, the CSVs
```

[tests/README.md](tests/README.md) says what each test checks and against what,
and how to start the server and the headless Chrome that the browser tests
drive.

## Licence

Kvot AB's code in this folder is under the MIT licence: see [LICENSE](LICENSE).
The data in `data/` are built from ENSDF, maintained by the National Nuclear
Data Center, Brookhaven National Laboratory, for the international Nuclear
Structure and Decay Data network (<https://www.nndc.bnl.gov/ensdf/>).
Everything the site uses from others is listed in
[THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
