# Dose Coefficients

Committed equivalent and effective dose coefficients for members of the public,
by age at intake, for ingestion and inhalation of radionuclides, calculated in
the browser with the ICRP's own models: the ICRP 60 system of Publications
56–72 (the values compiled in Publication 119), or the ICRP 103 system of
Publication 158 and its Parts 2 and 3. Also dose rate coefficients for external
exposure to radionuclides in air, water and soil, as Federal Guidance Reports
12 and 15 calculate them, the dose from radon and thoron at home, and the
detriment-adjusted risk coefficients.

Around a coefficient the page shows what it is made of (tissues, chain members,
source regions), the activity in the body and the excretion over time, the
intake and the dose that a measurement means, the models drawn, and the same
calculation beside others: the other system, other forms, routes, aerosol sizes
or decay data. Tables are saved as Excel workbooks and CSV files, or copied; an
address leads to a result; and a tab can be printed.

**Page:** [`dose_coefficients.html`](../dose_coefficients.html) · **On the web:** <https://kvotab.se/dose_coefficients.html>

## Running it

`dose_coefficients.html` stays at the top of the repository, so that its
address on the site does not change. It loads its own files from this folder
and the site's shared ones from `resources/` and `vendors/`. To run it from a
copy of the repository, serve the repository's top folder:

```sh
python3 resources/tests/serve.py 8000
```

and open <http://127.0.0.1:8000/dose_coefficients.html>.

### Only this tool

To fetch this tool without the rest of the repository:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/kvotab/kvotab.github.io.git
cd kvotab.github.io
git sparse-checkout set dose_coefficients ensdf resources vendors
```

That fetches this folder, `ensdf/` (the page loads the Chart of Nuclides' ENSDF
reader), and the site's shared `resources/` and `vendors/`, with the pages at
the top of the repository but not the history (drop `--depth 1` to have it).
Serve it as above. The other pages come along, but each needs its own folder.

## What is in this folder

| Path | What it is |
|---|---|
| `js/model60.js`, `js/model103.js`, `js/progeny103.js` | the compartment system of an intake in each system (the respiratory and alimentary tracts, the bladder and the systemic models), and the models of radioactive progeny |
| `js/solve.js`, `js/chain.js`, `js/interp.js` | solving the compartment system with age-dependent rates, and integrating the dose; the decay chain followed |
| `js/dose60.js`, `js/dose103.js`, `js/see60.js`, `js/see103.js`, `js/regions.js`, `js/tissues.js` | the dose coefficients, the specific effective energies and S coefficients, source regions, and the ages and tissues |
| `js/external.js` | external exposure, as Federal Guidance Reports 12 and 15 |
| `js/radon.js`, `js/risk.js` | radon and thoron in homes, as Publication 158; the risk coefficients, worked out step by step |
| `js/ensdf-*.js`, `js/beta-spectrum.js`, `js/atomic-relax.js`, `js/decay-*.js` | decay radiations made from a release of ENSDF the way ICRP Publication 107's were made, and the decay data the page keeps |
| `js/decay38.js` | the radiations of ICRP Publication 38 as its tables printed them, from which the coefficients of the ICRP 60 system were calculated |
| `js/names72.js` | the names that ICRP Publication 72 gives nuclides of the ICRP 60 system, where they differ from the page's |
| `js/ui*.js`, `js/diagram.js`, `js/figures.js`, `js/body.js` | the page, in layers (`ui-base.js` lists them), and the drawings of the models |
| `js/numbers.js`, `js/link.js`, `js/forms.js`, `js/retention.js`, `js/region-names.js`, `js/help-find.js` | the page's rules that need no page: numbers as people type them, the address of a result, the nearest form in the other system, reading the curves, the source regions in words, the Help's search |
| `js/worker.js`, `js/data.js`, `js/catalog.js` | the calculations in a pool of workers, and the data they read |
| `js/package.json` | tells Node that the scripts here are ES modules (the tests import them) |
| `data/icrp60/`, `data/icrp103/` | each system's models, decay data and specific absorbed fractions |
| `data/ensdf/`, `data/atomic/`, `data/icc/`, `data/capture.json` | decay data made from a release of ENSDF, and the tables that making them needs |
| `data/external/` | the monoenergetic coefficients of Federal Guidance Reports 12 and 15 |
| `scripts/` | the generators that build `data/` from the original distributions (`gen-dose-*.mjs`) |
| `css/dose_coefficients.css` | the page's layout |
| `tests/` | the tests |

The page also loads the Chart of Nuclides' ENSDF reader (`../ensdf/js/`), and
the shared ODE solver in `../resources/js/ode/`.

## Tests

```sh
node dose_coefficients/tests/test-engine.mjs
node dose_coefficients/tests/test-external.mjs
for t in numbers link forms help-find retention; do node dose_coefficients/tests/test-$t.mjs; done
python3 dose_coefficients/tests/test-ui.py       # these two need a server and a headless Chrome
python3 dose_coefficients/tests/test-ui-aids.py
python3 dose_coefficients/tests/test-webkit.py   # the page in Safari's engine: a server, and macOS
```

The ICRP's own tables of dose coefficients are theirs to publish, not ours, so
the comparisons with them read local copies in `tests/local/` (git-ignored),
written by `tests/make-local-fixtures.py`, and are skipped without them.
[tests/README.md](tests/README.md) says what each test checks and against what,
and how to start the server and the headless Chrome that the browser tests
drive.

## Licence

Kvot AB's code in this folder is under the MIT licence: see [LICENSE](LICENSE).
The data in `data/` are the ICRP's, ORNL's (DCAL), the US EPA's and NNDC's
(ENSDF), each under its own terms, with the notices that must travel with them
in `data/icrp103/decay/` and `data/icc/`. Everything the site uses from others
is listed in [THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
