# Lognormal Conversions

Convert between the parameterisations of the lognormal distribution: μ and σ,
the geometric mean and the geometric standard deviation, the arithmetic mean and
standard deviation, the mode, the CV, an error factor, percentiles or an
interval. Any two numbers give the rest, one distribution at a time or a whole
table of them.

- Up to eight distributions at once, drawn together and compared.
- One fitted to a data set, also with values below a detection limit, and judged
  by a probability plot, the KS distance and the Anderson-Darling test.
- One as a product of others: A × B, 1000 × A, A × B / C^2.
- The percentiles asked for, and the share below, above or between two values.
- The distribution as Excel, R, SciPy and other programs write it.
- What is on the page as a link, and kept in the browser between visits.
- The numbers and the chart copied or saved: text, CSV, Excel, PNG, SVG.
- The page printed as a page of its own, without what only a screen needs.
- The equations behind all of it.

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

One of the tests has Kompartment read the lines the page writes for it. For that,
add the folder its reader is in:

```sh
git sparse-checkout add kompartment/src
```

## What is in this folder

| Path | What it is |
|---|---|
| `js/logn-number.js` | numbers as people type them: decimal commas, powers of ten, a data set, a list of percentiles, a step up or down |
| `js/logn-model.js` | the arithmetic: which metrics go together, μ and σ from any pair of them, the fits to a data set, products, and every statistic |
| `js/logn-chart.js` | the chart as what Plotly is given, what stands at one x of it, and the curves as a table |
| `js/logn-code.js` | a distribution as other programs write it, and in words |
| `js/logn-link.js` | the page as an address, as what the browser keeps, and with less in it where there is no room for all |
| `js/logn-table.js` | a pasted table read and converted row by row, and tables written as text and CSV |
| `js/logn-ui.js` | the page: the distributions, their tabs, their metrics and fields |
| `js/logn-ui-results.js` | the numbers, the comparison, the other programs |
| `js/logn-ui-chart.js` | the chart, its settings, reading it off, saving it |
| `js/logn-ui-table.js` | the section that converts a table |
| `js/logn-ui-keep.js` | what is kept between visits, and the link |
| `js/logn-ui-paper.js` | the page as it is printed |
| `js/logn-ui-parts.js` | what these share: elements, menus, copying, saving, the message |
| `js/logn-info.js` | the text of the (i) panels |
| `css/logn.css` | the style |
| `tests/` | the tests |

The first six have nothing of the page in them and run under Node. The markup is
`logn.html`. The page uses the site's error function in `../resources/js/erf.js`
and its Excel writer in `../resources/js/xlsxwrite.js`; the chart is drawn by
Plotly and the equations set by MathJax, both loaded from their own addresses,
and the rest of the page works without them.

## Tests

```sh
node logn/tests/test-number.mjs
node logn/tests/test-model.mjs
node logn/tests/test-chart.mjs
node logn/tests/test-code.mjs
node logn/tests/test-link.mjs
node logn/tests/test-table.mjs
node logn/tests/test-info.mjs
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
