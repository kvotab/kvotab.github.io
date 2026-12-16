# Lognormal Conversions

Convert between the parameterisations of the lognormal distribution (μ and σ,
geometric mean and geometric standard deviation, percentiles, the arithmetic
mean and standard deviation), with plots and the equations behind them. Several
distributions can be held at once and compared, and one can be fitted to a data
set.

**Page:** [`logn.html`](../logn.html) · **On the web:** <https://kvotab.se/logn.html>

## Running it

`logn.html` stays at the top of the repository, so that its address on the site
does not change. It loads its own files from this folder and the site's shared
ones from `resources/` and `vendors/`. To run it from a copy of the repository,
serve the repository's top folder:

```sh
python3 resources/tests/serve.py 8000
```

and open <http://127.0.0.1:8000/logn.html>.

### Only this tool

To fetch this tool without the rest of the repository:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/kvotab/kvotab.github.io.git
cd kvotab.github.io
git sparse-checkout set logn resources vendors
```

That fetches this folder and the site's shared `resources/` and `vendors/`, with
the pages at the top of the repository but not the history (drop `--depth 1` to
have it). Serve it as above. The other pages come along, but each needs its own
folder.

## What is in this folder

| Path | What it is |
|---|---|
| `js/logn-model.js` | the arithmetic, with no page in it: which metrics go together, μ and σ from any pair of them, the fits to a data set and every statistic |
| `js/logn-ui.js` | the page: the distributions, their panels, the chart and the comparison table |
| `js/logn-info.js` | the text of the (i) panels |
| `tests/` | the tests |

The page's markup and style are in `logn.html` itself, and it uses the shared
error function in `../resources/js/erf.js`.

## Tests

```sh
node logn/tests/test-model.mjs
node logn/tests/test-erf.mjs           # resources/js/erf.js against mpmath
python3 logn/tests/test-ui.py          # needs a server and a headless Chrome
```

[tests/README.md](tests/README.md) says what each test checks and against what,
and how to start the server and the headless Chrome that the browser tests
drive.

## Licence

Kvot AB's code in this folder is under the MIT licence: see [LICENSE](LICENSE).
Everything the site uses from others is listed in
[THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
