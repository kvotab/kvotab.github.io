# Tests for logn.html

Eight tests run under Node, one for each file that has nothing of the page in
it and two more; one drives the page in a headless Chrome.

| Test | What it tests | Checks |
|---|---|---|
| `test-number.mjs` | `js/logn-number.js`: numbers as people type them | 233 |
| `test-model.mjs` | `js/logn-model.js`: the arithmetic | 483 |
| `test-chart.mjs` | `js/logn-chart.js`: the chart as what Plotly is given | 174 |
| `test-code.mjs` | `js/logn-code.js`: the lines for other programs | 45 |
| `test-link.mjs` | `js/logn-link.js`: the page as an address, and what it keeps | 139 |
| `test-table.mjs` | `js/logn-table.js`: a pasted table | 226 |
| `test-info.mjs` | `js/logn-info.js`: what the (i) panels say | 376 |
| `test-erf.mjs` | `resources/js/erf.js`: the error functions, which rb.html uses too | 64 |
| `test-ui.py` | `logn.html` in a browser | 633 |

## Running them

The Node tests need nothing else, and take a few seconds each at the most:

```sh
for t in number model chart code link table info erf; do node logn/tests/test-$t.mjs; done
```

`test-ui.py` needs Python with `websockets`, a server and a headless Chrome, on
ports 8813 and 9313 unless `LOGN_HTTP_PORT` and `LOGN_CDP_PORT` say otherwise.
See that the ports are free first (`lsof -nP -iTCP:8813 -sTCP:LISTEN`): a server
that fails to start looks like one that works.

```sh
python3 resources/tests/serve.py 8813
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --headless=new --remote-debugging-port=9313 --no-first-run --mute-audio \
  --user-data-dir=/tmp/logntest --disable-gpu about:blank

python3 logn/tests/test-ui.py
```

It exits 0 when every check passes. Its parts do not depend on each other, and
those named are run, so several can run side by side:

```sh
python3 logn/tests/test-ui.py metrics fields data &
python3 logn/tests/test-ui.py dists chart files &
python3 logn/tests/test-ui.py windows phones
```

| Set | To |
|---|---|
| `LOGN_SHOTS` | a folder: `windows` and `phones` save a picture of each size there |
| `LOGN_PATH` | the folder of another copy of the site on the same server, with a / after it |
| `LOGN_WAIT` | the seconds the page is given for a thing to come true, 20 |
| `LOGN_SLOW` | how many times slower the page's thread is made, to try the waits |

## The arithmetic

**`test-model.mjs`** has four kinds of check.

Against values worked out elsewhere, written into the file. From mpmath, at 40
to 50 digits: μ and σ from each kind of pair of metrics, every lognormal where a
pair has two or three; the statistics where the spread is small; shares and
percentiles; the fits to a data set, with values below a limit too. From SciPy:
the KS distance, the Anderson-Darling statistic, and the steps of a data set with
values below a limit. The p-value is Stephens' formula, and of 6,000 lognormal
samples a twentieth come out under 0.05, as they have to.

Of itself: any two metrics of a distribution made at random give that
distribution back, and there are as many lognormals as a search along σ finds.

Against the arithmetic as it once stood inline in logn.html, read from git (blob
`24ba26b3`; left out, with a line saying so, where git does not have it): every
selection that page offered over a grid of typed values and at random, 129,284
outcomes. Where it gave a distribution there is the same one, or two lognormals
fit and it is the wider of them (the page shows the narrower first); where it
gave a message there is one, or an empty field is waited for. What is different
on purpose is let through only as that: a percentile on the wrong side of the
mean gave σ < 0 and is refused, a pair that no lognormal fits gave nothing and
says why.

And what the page says and does: each message, what a click on a metric changes,
products of distributions, numbers as the results write them.

**`test-number.mjs`** has the expected values written by hand: what a text is
read as, with decimal commas, thousands, exponents and powers of ten; the step
of an arrow key; what the commas and points of a pasted list are; what is left out
of a data set. Numbers made at random, written the ways people write them, are read
back.

**`test-erf.mjs`** has mpmath's values at 40 digits: erf, erfc, erfcx, erfinv and
erfcinv around each branch of Cody's CALERF and of the inverses, the limits
where a double has no room, NaN in and out, and erf + erfc = 1. The file is
loaded in strict mode, so an undeclared variable throws.

## What is made of it

**`test-chart.mjs`** checks what is drawn by what it has to be: the pieces of a
PDF hold the share between their ends, the bars of a data set hold its share, the
CDF is the model's, a lognormal is a straight line on the probability plot. The
labels of a logarithmic axis are written out for 30 axes, and on 4,000 at
random they stand at their numbers, have room and are neither too few nor too
many. In 2,000 settings at random there is no number Plotly cannot draw.

**`test-code.mjs`** has the lines for each program as its documentation has them.
Those for Python are run where Python has SciPy, and those for Kompartment are
read by its own reader; each is left out, with a line saying so, where it is not
there. Excel's meaning of its two numbers is its documentation's own example.

**`test-link.mjs`** writes addresses and reads them back, by hand and for states
made at random, and hands the reader what no page would write: what is not
understood is left out piece by piece and named.

**`test-table.mjs`** has tables as they are pasted, from a spreadsheet, a CSV
file or a report, with a heading or without, with titles and units about it; what a
hundred headings say their columns are; each row is worked out as the page
works out one distribution; and what is written as text and CSV is read back.

**`test-info.mjs`** works out again what the (i) panels say: every number, every
formula, every limit of the page, every example of something that can be typed.
It names the words it checks, so a text that is changed is a test to look at.

## The page in a browser

`test-ui.py` proves the wiring, with real keys, a real mouse and a finger. The
numbers it expects are worked out in it, with Python's own normal distribution.

| Part | What it does |
|---|---|
| `load` | a first visit: what is there and what is not, that nothing is kept of a visit in which nothing is done |
| `info` | every (i) opened: each has a text and fits its panel, "Read more" goes to its equation, no control inside a `<summary>` |
| `metrics` | the pills by mouse and keyboard: which two are chosen, that the distribution stays where it was, what is said of it |
| `fields` | typing: commas and exponents, half a number, what is refused and why, two lognormals that fit, the arrow keys, digits, unit, percentiles, shares |
| `data` | the three fits, what is left out, values below a limit, decimal commas, a file dropped on the field |
| `dists` | adding, naming, hiding, removing and undoing; a product; the comparison |
| `chart` | the axes and their labels, what is shown, the settings, reading off by mouse and keyboard, zooming, its box, the dark theme |
| `offline` | without the scripts that come from other addresses |
| `files` | what is copied and what is saved: text, CSV, Excel, PNG, SVG |
| `keep` | the next visit, the link, what a link puts aside, what is not understood in it |
| `table` | pasting, saying what a column is, a row made a distribution, the export |
| `code` | the lines for other programs |
| `marks` | what would be a wrong number without a word: marks of thousands, powers and blanks in a list, in a product and in a table, headings with units and headings that say nothing |
| `work` | that nothing typed is lost: more data than the browser keeps, one link opened after another, each Undo, a file dropped beside a field |
| `steady` | that a press which ends a field's change reaches what it was on, and where the keyboard is when what it was on has gone |
| `small` | very wide distributions, very small percentiles, links other programs have changed, names and files with unusual signs |
| `missing` | the page without one of its own files says so |
| `keyboard` | the Tab key through the page, that where it is can be seen, the menus |
| `windows`, `phones` | the page as full as it gets, at nine sizes, light or dark: nothing wider than the window, no word cut, menus and messages in sight |
| `touch` | the chart read with a finger |
| `paper` | the page as it is printed: its colours, a wide table made to fit, where it is parted, how many pages that makes, and that the screen is as it was |

After each part: no script error, nothing in the console, and no box of the
browser's own.

Every run has a browser context of its own, so nothing the page keeps meets
another run's. The clipboard and the saving of files are stand-ins: nothing
reaches the real ones, and what the page hands them is what is read. Nothing is
given a length of time to happen in: the page is asked until the thing is so.

The behaviour with several distributions is also tested, from outside, by
[`resources/tests/site/test-chrome-distributions.py`](../../resources/tests/site/README.md),
and `characterise.py` there fingerprints the page with the rest of the site.

On a Mac the same parts run in Safari's engine and in Firefox, without a window, by
[`pylab/tests/webkit.py`](../../pylab/tests/webkit.py) and
[`pylab/tests/firefox.py`](../../pylab/tests/firefox.py), which listen where Chrome
would: `LOGN_CDP_PORT` is then their port. `offline` and `missing` need a browser
that can be told to keep a file back, which Safari's engine cannot; and there one
check each of `fields`, `dists` and `touch` takes for granted what only Chrome does:
that a pressed button has the keyboard, and that a window the size of a phone is one.

Not covered by any of these: a real phone, a screen reader, and a real printer.
