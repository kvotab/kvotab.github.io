# Probability Distributions

Define, draw and compare probability distributions in the browser: 38
parametric families in several parameterisations each, empirical distributions
from data, mixtures, truncation, summary statistics, fits by maximum
likelihood and the method of moments ranked by AIC, BIC and goodness-of-fit
tests, with a parametric bootstrap for how sure a fit is, fits to percentiles,
and calculations from probabilities to Monte Carlo sums, whose draws can have
rank correlations. Data come from CSV files, Excel workbooks or the clipboard,
and values known only as limits ("<0.5") count as what they are. A set of
distributions has a title and notes; it can be saved as a file, sent as a
link, printed or saved as a report, taken to Excel and written as a Python
script.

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

One of the tests has Kompartment read the lines the page writes for it, and two
programs of PyLAB's tests drive Safari's engine and Firefox for these. Add the
folders they are in for that:

```sh
git sparse-checkout add kompartment/src pylab/tests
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
| `js/limits.js` | values known only as limits: their part of a likelihood, and the cumulative curve of data that have some |
| `js/bootstrap.js`, `js/pointfit.js` | how sure a fit is, by samples drawn from it and fitted again, and fitting families to percentiles |
| `js/solve.js` | the member of a family with given known values (a mean and a percentile, say) |
| `js/sampling.js`, `js/rng.js`, `js/mc.js`, `js/expr.js` | samples by inverse transform (plain, Latin hypercube, Sobol, Halton), the random numbers, and Monte Carlo of an expression of distributions |
| `js/correlate.js` | draws put in an order that has the rank correlations asked for |
| `js/calcmath.js` | what the Calculate tab works out |
| `js/state.js`, `js/history.js`, `js/link.js`, `js/code.js` | what the page keeps, writes to a file and reads back; undo and redo; a set in a link; and a set as Python or as Kompartment's workbooks hold it |
| `js/store.js` | the browser's storage: what is there when the page is left at once, open in two windows, or cannot be read |
| `js/datafile.js`, `js/words.js`, `js/examples.js` | data read from texts and workbooks, a distribution in words, and the worked examples |
| `js/ui.js`, `js/*panel.js`, `js/chart.js`, `js/plotter.js`, `js/statstable.js`, `js/format.js`, `js/dom.js` | the page: its state, the tabs, what the charts have in them and how they are drawn, and the statistics table |
| `js/filemenu.js`, `js/menus.js`, `js/picker.js`, `js/sketch.js`, `js/keys.js`, `js/drops.js` | the File menu and the links, the menus themselves, the families chosen by their shapes, the small pictures, the keyboard, and files dropped on the page |
| `js/report.js`, `js/paper.js`, `js/pictures.js`, `js/excel.js` | what leaves the page: the report, the open tab on paper, the charts as one picture, and Excel workbooks |
| `js/once.js` | what has been worked out of a distribution (a curve, an interval), kept with it for as long as it is the same |
| `js/jobs.js`, `js/worker.js`, `js/crew.js`, `js/signature.js` | the jobs that can take seconds (fits, Monte Carlo, samples, the bootstrap, two large sets compared), run in workers, or in the page where there are none |
| `js/help.js`, `js/helpfind.js`, `js/info.js` | the Help with its list, its addresses and its cards, made from the families themselves; the rules of its search; and the text of the (i) panels |
| `js/version.js` | the version, for the Help and the reports; written by `tests/stamp.mjs` |
| `js/sobol.LICENSE` | the licence of the Sobol direction numbers in `sampling.js` |
| `js/package.json` | tells Node that the scripts here are ES modules (the tests import them) |
| `css/distributions.css` | the page's layout |
| `tests/` | the tests, with the reference values of SciPy and mpmath in `scipy-ref.json`, `qmc-ref.json`, `parts-ref.json` and `limits-ref.json`, and `stamp.mjs` |

## After a change

Every file of the page is asked for by an address that says what is in it, so
that a browser never puts an old module beside a new one. The addresses stand
in the head of `distributions.html`. After a change to anything in `js/` or
`css/`, write them again:

```sh
node distributions/tests/stamp.mjs              # --check only says which are old
```

`tests/test-parts.mjs` fails where that has been forgotten.

What the page needs from elsewhere it can do without. The charts are drawn by
Plotly, which the site has a copy of and which is asked for at Plotly's own
server where that does not come; formulas are set by MathJax, and workbooks
unpacked by JSZip, both loaded the first time they are needed. The page says
which of its functions are missing where one of them does not come, and the
rest of it works.

Without one of its own files it cannot work, and says that it could not start:
also where a file came empty, or cut. The button beside those words asks for
every file anew, past what the browser has kept, and then loads the page
again. Loading it again would not be enough: Safari does not ask a second time
for a module that did not come, and every browser keeps a wrong file for as
long as it was told to.

## Tests

```sh
node distributions/tests/test-engine.mjs        # the engine, about 7,000 checks
node distributions/tests/test-parts.mjs         # the page's other rules and numbers, about 2,700
python3 distributions/tests/test-code.py        # the Python it writes, run with SciPy
python3 distributions/tests/test-ui.py          # these five need a server and a headless Chrome
python3 distributions/tests/test-aids.py
python3 distributions/tests/test-work.py
python3 distributions/tests/test-faults.py
python3 distributions/tests/test-random.py      # a visitor who does things at random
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
