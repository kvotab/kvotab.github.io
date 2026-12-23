# Probability Distributions

Define, draw and compare probability distributions in the browser: 38
parametric families in several parameterisations each, empirical distributions
from data, mixtures, truncation, summary statistics, fits by maximum
likelihood and the method of moments ranked by AIC, BIC and goodness-of-fit
tests, with a parametric bootstrap for how sure a fit is, fits to percentiles,
and calculations from probabilities to Monte Carlo sums, whose draws can have
rank correlations. A set of distributions can be saved as a file, sent as a
link and written as a Python script.

**Page:** [`distributions.html`](../distributions.html) · **On the web:** <https://kvotab.se/distributions.html>

## Running it

`distributions.html` stays at the top of the repository, so that its address on
the site does not change. It loads its own files from this folder and the
site's shared ones from `resources/` and `vendors/`. To run it from a copy of
the repository, serve the repository's top folder:

```sh
python3 resources/tests/serve.py 8000
```

and open <http://127.0.0.1:8000/distributions.html>.

### Only this tool

To fetch this tool without the rest of the repository:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/kvotab/kvotab.github.io.git
cd kvotab.github.io
git sparse-checkout set distributions resources vendors
```

That fetches this folder and the site's shared `resources/` and `vendors/`, with
the pages at the top of the repository but not the history (drop `--depth 1` to
have it). Serve it as above. The other pages come along, but each needs its own
folder.

One of the tests has Kompartment read the lines the page writes for it. For that,
add the folder its reader is in:

```sh
git sparse-checkout add kompartment/src
```

## What is in this folder

The page's script is ES modules in `js/`. The mathematics has no page in it, so
Node runs it for the tests:

| Path | What it is |
|---|---|
| `js/families.js`, `js/continuous.js`, `js/discrete.js`, `js/kit.js` | the families: what a family defines, the continuous and discrete ones, and the pieces they share |
| `js/dist.js` | one distribution, evaluated: every function and statistic the page shows |
| `js/empirical.js`, `js/mixture.js` | distributions from data and from tables, without choosing a family, and mixtures of other distributions |
| `js/special.js`, `js/numeric.js` | the special functions (error and gamma functions and their relatives, incomplete gamma and beta), and roots, minima and integrals |
| `js/expect.js` | the mean of any function of a distribution, over all of it or a part, integrated by what the distribution is made of |
| `js/fit.js`, `js/shapes.js` | fitting families to a sample and ranking the fits |
| `js/bootstrap.js`, `js/pointfit.js` | how sure a fit is, by samples drawn from it and fitted again, and fitting families to percentiles |
| `js/solve.js` | the member of a family with given known values (a mean and a percentile, say) |
| `js/sampling.js`, `js/rng.js`, `js/mc.js`, `js/expr.js` | samples by inverse transform (plain, Latin hypercube, Sobol, Halton), the random numbers, and Monte Carlo of an expression of distributions |
| `js/correlate.js` | draws put in an order that has the rank correlations asked for |
| `js/calcmath.js` | what the Calculate tab works out |
| `js/state.js`, `js/history.js`, `js/link.js`, `js/code.js` | what the page keeps, writes to a file and reads back; undo and redo; a set in a link; and a set as Python or as Kompartment's workbooks hold it |
| `js/ui.js`, `js/*panel.js`, `js/chart.js`, `js/statstable.js`, `js/format.js`, `js/dom.js` | the page: its state, the tabs, the charts and the statistics table |
| `js/filemenu.js`, `js/menus.js`, `js/picker.js`, `js/sketch.js`, `js/pictures.js`, `js/keys.js` | the File menu and the links, the menus themselves, the families chosen by their shapes, the small pictures, the charts as one picture, and the keyboard |
| `js/jobs.js`, `js/worker.js`, `js/signature.js` | the jobs that can take seconds (fits, Monte Carlo, samples, the bootstrap, two large sets compared), run in a worker |
| `js/help.js`, `js/helpfind.js`, `js/info.js` | the Help with its list, its addresses and its cards, made from the families themselves; the rules of its search; and the text of the (i) panels |
| `js/sobol.LICENSE` | the licence of the Sobol direction numbers in `sampling.js` |
| `js/package.json` | tells Node that the scripts here are ES modules (the tests import them) |
| `css/distributions.css` | the page's layout |
| `tests/` | the tests, with the reference values of SciPy and mpmath in `scipy-ref.json`, `qmc-ref.json` and `parts-ref.json` |

## Tests

```sh
node distributions/tests/test-engine.mjs        # the engine, about 7,000 checks
node distributions/tests/test-parts.mjs         # the page's other rules and numbers, about 2,200
python3 distributions/tests/test-code.py        # the Python it writes, run with SciPy
python3 distributions/tests/test-ui.py          # these two need a server and a headless Chrome
python3 distributions/tests/test-aids.py
python3 distributions/tests/gen-scipy-ref.py    # rewrites scipy-ref.json (SciPy and mpmath)
```

The engine is checked against SciPy's values for every family at ordinary and
awkward parameters, with mpmath deciding where the two disagreed.
[tests/README.md](tests/README.md) says what each test checks and against what,
and how to start the server and the headless Chrome that the browser tests
drive.

## Licence

Kvot AB's code in this folder is under the MIT licence: see [LICENSE](LICENSE).
The methods are published ones, each cited in the file that uses it, and the
code is written for this site. `js/special.js` carries coefficients of W. J.
Cody's CALERF (public domain), and `js/sampling.js` the Sobol direction numbers
of Joe and Kuo under the licence in `js/sobol.LICENSE`. Everything the site
uses from others is listed in
[THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
