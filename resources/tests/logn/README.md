# Tests for logn.html

The page keeps its markup and style; its arithmetic is
`resources/js/logn-model.js`, which has nothing of the page in it (Node runs
it), the page's script is `resources/js/logn-ui.js`, and the text of its (i)
panels is `resources/js/logn-info.js`.

`test-ui.py` is the page in headless Chrome: its (i) panels, and that the page
still does what it did. Serve the repository and start Chrome first, on ports
8813 and 9313 unless `LOGN_HTTP_PORT` and `LOGN_CDP_PORT` say otherwise
(check them with `lsof -nP -iTCP:<port> -sTCP:LISTEN`: other sessions use
ports too, and a server that fails to start looks like one that works):

    python3 resources/tests/serve.py 8813
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
      --headless=new --remote-debugging-port=9313 --no-first-run --mute-audio \
      --user-data-dir=/tmp/logntest --disable-gpu about:blank

    python3 resources/tests/logn/test-ui.py

It exits 0 when every check passes (96 of them). With `LOGN_SHOTS=<folder>` it
also saves a screenshot with a panel open in each of the four layouts it
checks: light and dark, 1500 × 950 and 420 × 900.

## What it checks

**The (i)s.** `KvotInfo.audit()` (resources/js/kvot-info.js) finds 32 topics,
no slot without a topic and no "Read more" whose target is missing. At load
the (i)s on screen are those of the Distributions bar, the metric pills, the
two metric panels and the four open or closed section headings; opening the
settings shows one per setting. One opens its panel with its title and kicker,
between the site header and footer and against the right-hand edge; the ×,
Escape (sent as a CDP key event) and the same (i) close it, and the × gives the
focus back to the (i). A topic that marks the current choice follows the
setting while it is open. "Read more" opens the equations and brings the
heading into view below the header. The metrics topic lists what cannot be
chosen and why, the Distributions topic counts the distributions and names
the hidden ones, and the (i) in a panel's heading follows the metric in the
panel. The fit method's (i) is in a cloned template, so it is checked that it
works there. The section headings' (i)s are in slots before their `<details>`,
not in the summaries, since Chrome reports any control inside a `<summary>`
(`An interactive element was found within a <summary> element`): no slot
(`audit().inSummary`) and no other control is inside one, and each heading's
(i) is centred on its line, at its end -- in the four layouts, and while the
results heading carries the chip naming its distribution, which makes that
line taller.

**Where they stand.** The (i)s of the two bars, the right-hand panel and the
section headings share one right-hand edge, in all four layouts; a setting's
(i) ends its label line, over the right-hand end of its field; the settings'
(i)s stand level row by row; and there is no horizontal scroll.

**No tooltips.** The only `title` left in the page's content is on the dot of
a distribution tab, a button with no text (the × of a tab keeps one too, once
there are two). The metric fields keep their names as `aria-label`, and each
setting is named by its `<label>`. A greyed-out metric says why it cannot be
chosen when it is clicked, which its tooltip used to say on hover only.

**The page as it was.** μ = 0 and σ = 1 give a mean of 1.6487; the chart
draws the five traces it always drew; swapping σ for gsd offers e^σ and leaves
the result where it was; the data set 2 3 4 … 48 is fitted by maximum
likelihood to μ = 2.225879 and σ = 1.021352 and by the method of moments to a
mean of 136/9; a second distribution brings the Comparison. No script error
at any point.

**At the edges.** Each group on a fresh page. The chart is drawn again at the
width of its column when the window narrows to 800 px and widens back: Plotly
is given a size, so it does not follow its box by itself. A chart minimum of 0
is refused with its reason, and a setting changed meanwhile (the unit) is
drawn without it, as is a distribution changed meanwhile, the chart still
starting at P0.1, until a minimum that passes. μ = 0 with a P95 of 0.5, below
the median, is no distribution: the message says that P95 cannot be below the
median, e^μ = 1, and the tab is outlined; a P95 of 2 is one, with neither. A
mean of 1 with a P95 of 4 is told that P95 cannot be above 3.8681, and 3.8681
typed is a distribution. A percentile whose value is emptied gives dashes and
no message, in either panel. One percentile is a pair of points, P5 = 1 and
P95 = 10, and either point left incomplete has the same message; a data set of
no value or of one asks for two in the same words. A percentile beside the
mean keeps the 1 it was given through a second run. Hiding a distribution says
"hidden in chart" in the Comparison at once. The Comparison's CSV, caught at
its link so that nothing is downloaded, is `lognormal-comparison.csv`: a
byte-order mark and fifteen rows of quoted cells; its object URL is let go a
second after the click, not in the same task.

The multi-distribution behaviour is tested in more depth by
`resources/tests/site/test-chrome-distributions.py` (ports 8765 and 9222
written into it; copy it and change them to run it beside another session),
and `resources/tests/site/characterise.py` fingerprints the page with the
rest of the site.

## The arithmetic

`test-model.mjs` runs `resources/js/logn-model.js` in Node, after erf.js and
in one global object with it, as the page has them:

    node resources/tests/logn/test-model.mjs     # 182 checks, a few seconds

Against mpmath at 50 digits (the values are written into the file): μ and σ
from each kind of pair of metrics, both fits of a data set and the KS
distance of one, and every statistic of one distribution.

Against the arithmetic as it was written inline in logn.html before it was the
model, read from git (blob `24ba26b3`, logn.html at a249ed88; skipped, with a
line saying so, where git does not have it): every selection the page offers
over a grid of typed values with the edge cases, and random ones, at 5 and 3
digits: 122,184 outcomes, each the same bit for bit but where the old page was
wrong, which is checked for what it is now. A percentile on the wrong side of
μ, the mean or the mode gave σ < 0 (2,519 of them), and now there is no
distribution and a message says why, as it does where 4,630 pairs that no
lognormal fits gave nothing: P50 with μ or gm, a percentile beyond the
farthest the mean or the mode allows, and gm with a mean below it or a mode
above it. A data set with no positive value had a message of its own,
"…positive numeric values", and has the one any short data set has. The 7,106
outcomes where an empty field gave a message beside another metric are not
compared; that an empty field is no argument wherever it stands is checked on
its own. The statistics, the panels refilled from them, the curves, the
chart's grid and the numbers as written are the same bit for bit.

And what the page says about its inputs: each message, the pairs of metrics
the page offers (either way round), the panels a selection fills and how a
number is written. Why a pair has no lognormal, in each case; the two limits
that are no statistic, mean · e^(z²/2) and mode · e^(−z²/4), are rounded
toward the values that pass, so that the number shown, typed, is taken: 3.86
and not 3.87 for P95 with a mean of 1 at 3 digits. That rounding is checked
on 40,000 random limits. And each selection that is a distribution once
filled in (a pair, two percentile points, min/max, a data set), filled in at
random 1,500 times, 100,500 in all, has a distribution or a message every
time, and every limit a message gave is taken when typed.

## The error functions

`test-erf.mjs` checks `resources/js/erf.js`, which logn.html and rb.html
share, against mpmath's values at 40 digits: erf, erfc, erfcx, erfinv and
erfcinv at points around each branch of Cody's CALERF and of the inverses,
the limits where a double has no room (erfc 0 and 2, erfcx ∞ and 0, erfcinv
±∞), NaN in and out, and erf + erfc = 1. It loads the file in strict mode, so
an undeclared variable throws. It needs nothing but Node:

    node resources/tests/logn/test-erf.mjs     # 64 checks, instant
