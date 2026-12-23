# Tests for distributions.html

| File | What it proves | Needs |
| --- | --- | --- |
| `test-engine.mjs` (with `engine-checks.mjs`) | The engine in Node: every family's density, CDF, survival function, quantiles in both tails, moments, entropy and median against SciPy (and against mpmath where SciPy loses precision), maximum-likelihood fits at least as good as SciPy's, every parameterisation round-tripping, known values solved and impossible ones refused (a search ends when the values are met or when it stops getting nearer; one given a time says so when the time is up; a beta at shapes of 10^21, whose evaluations took seconds, is found within a fifth of a second; a mean, median, mode, percentile or geometric mean outside where every member of the family lies is refused before any evaluation, and each family's declared range holds its members), the method of moments meeting the sample's moments, truncation, the empirical and table distributions, sampling and Latin hypercube, the expression parser, the calculations and the ranking, one or more checks for each finding of a review of the page (huge shapes against mpmath, standard errors far from zero, the double triangle's likelihood, truncated modes, counts beyond 2^53, the summed CDFs, an incomplete beta whose continued fraction overflows, no loop of the incomplete beta or gamma running long enough to look at the clock at shapes from 10^-12 to 10^300, the clock each long loop looks at and that each looks at it, the incomplete beta with one shape large against mpmath in both orientations and inverted in either tail, subnormal answers included, the incomplete gamma with a shape below 1 against mpmath, and the F, binomial and beta at such shapes; the entropies and logarithmic moments in closed form at shapes from 10^-300 to 10^300, the incomplete beta with one shape tiny, both at most 1 or both large, log Γ below 10, the incomplete gamma where it was weak (shapes below 1 near x = 1, between the median and a + 1, near the mean from a = 20 to 10^30, x below a's last bit) and its inverse, and the log-triangular's and log-double-triangular's mean and variance in closed form, against mpmath), the sampling schemes (plain Sobol and Halton points against SciPy's, one draw in each stratum for Latin hypercube, scrambled Sobol and Halton, seeds, the draws a Monte Carlo expression takes, K–S from the uniforms), truncation at percentiles, a shift (the statistics that move and those that stay, against mpmath for the geometric mean, counts, the order with truncation, known values of a shifted distribution), a change of family (the member with the mean and SD, or the family's defaults when it has none or only a spike; the log shapes' mean and SD in closed form), Monte Carlo by every scheme, the histograms' bin rules (typed bins read as their field reads them), and what the page's modules share (the jobs, run alike in the worker and in the page; the signatures of results; the K–S distance) | Node 26, `scipy-ref.json` and `qmc-ref.json` |
| `test-parts.mjs` | The page's other rules and numbers in Node, in ten sections: its state, written to a file and to a link and read back, and what is made of a damaged one; a link packed and unpacked, and every refusal (one cut short or changed, one that would unpack to more than the page takes, stopped while it is unpacked); undo and redo; the mixtures against mpmath; the rank correlations (the ranks against SciPy, the draws' correlation against the one asked for by every sampling scheme, the nearest that can be of those that contradict one another, and the numbers that would let them hold); the fits to percentiles against SciPy's; the bootstrap against the published tables of Lilliefors and Stephens and against formulas; what Kompartment's own reader makes of the distributions as it is told them; the small rules (a number stepped by the arrow keys, a decimal comma told, a probability between two values, the marks and where their words stand, the search of the Help); and the expectations of data, tables, kernels and mixtures (means beyond a value or a level, statistics between two bounds, the shortest interval), whose quantile functions jump, and one distribution compared with another (counts of any size, densities without bound, divergences that are infinite and those that are only large, a narrow one within a wide), against exact values, with the places each asks counted; moments that hardly exist, most of which lies past the last number there is, and quantiles far out in a tail | Node 26, `parts-ref.json` |
| `test-code.py` (with `code-cases.mjs`) | The Python the page writes, run with the installed NumPy and SciPy, against the page's own numbers: every family as it is, moved and between bounds, distributions from data and from tables, mixtures, and Monte Carlo expressions with and without rank correlations | Node 26, SciPy 1.16 |
| `gen-parts-ref.py` | Writes `parts-ref.json`: the mixtures by mpmath (40 digits), the fits to percentiles by SciPy from many starts, the rank correlations by SciPy | SciPy 1.16, NumPy, mpmath |
| `gen-qmc-ref.py` | Writes `qmc-ref.json`: SciPy's plain Sobol and Halton points, 64 in each of 16 dimensions | SciPy 1.16 |
| `gen-scipy-ref.py` | Writes `scipy-ref.json`: SciPy's values for 108 cases, 26 samples with SciPy's fits, 11 truncated cases; mpmath (40 digits) where SciPy is known to be imprecise | SciPy 1.16, NumPy, mpmath |
| `test-ui.py` | The page in headless Chrome: loads without a script error, every (i) has a topic, nothing interactive in a `<summary>`, a parameterisation converts without moving the distribution, a bad field is marked and explained, a change of family keeps the mean and SD, known values, truncation, visibility, adding and removing, undefined and infinite moments in the table, a pasted sample fitted and ranked with its best fit and a kernel density added, a table and a Monte Carlo distribution, the Calculate tab's numbers, a random sample handed to the Fit tab, a reload (the Fit tab's data keep their name) and starting again, the dark theme in the charts, a phone without sideways scroll; and the review's findings on the page: known values after a detour through other numbers, the fit's family choices per kind, outdated fit results dimmed and an answer for old data dropped, a Monte Carlo draw stopped with the fits drawn again, a hypergeometric with N = 10^6 drawn at once, a damaged stored state repaired (a sampling scheme the page does not know is simple random); and truncation at percentiles and the Sample tab (draws of every distribution, seeds, Latin hypercube and Sobol means, the power-of-two note, draws in the chart, CSV and Excel files, Fit these, a large sample waiting for Draw, a phone); a shift (a family that cannot have the mean starting from its defaults, a geometric mean below the shift refused at once, and known values no member has, whose search stops after two seconds and says so), the numbers under the chart with the draws' rows, the bins of the chart and of the Fit tab, a Monte Carlo expression drawn by the Sobol sequence; the full window (the four corners at the tabs' right end: no site header or footer, the kvot mark and the light/dark switch, kept in `kvot.distributions.full` and put on before the first paint, a phone) | a server and Chrome (below) |
| `test-aids.py` | What is about the distributions rather than in them, with real keys and a real mouse: undo and redo, the File menu, the links, the marks and the shading, the charts as a picture, the decimal comma, the tables copied, data and draws handed to the Fit tab, the code window, how sure a fit is, fits to percentiles, mixtures, rank correlations, the families by their shapes, the keys, a phone (nothing cut off at its edges, charts as wide as their places when it is turned or another tab was open) and the Help; that every (i) has its words and its place in the Help, in every kind of editor, and that nothing hidden is seen | a server and Chrome (below) |
| `browser.py` | What the two browser tests share: the page in a tab and a storage of its own for each part, how it is waited for, and the stand-ins for the clipboard, for files and for the browser's own boxes | |

```sh
node distributions/tests/test-engine.mjs            # about three seconds; 6,958 checks
node distributions/tests/test-engine.mjs --verbose  # every check, not only failures
node distributions/tests/test-parts.mjs             # about a minute; 2,163 checks
node distributions/tests/test-parts.mjs 4 10        # those sections only
python3 distributions/tests/test-code.py            # about half a minute; 15,165 checks
python3 distributions/tests/gen-scipy-ref.py        # rewrites scipy-ref.json
python3 distributions/tests/gen-qmc-ref.py          # rewrites qmc-ref.json
python3 distributions/tests/gen-parts-ref.py        # rewrites parts-ref.json
```

## The reference values

`scipy-ref.json` holds SciPy's numbers for every family at ordinary and
awkward parameters: tiny shapes (a gamma with k = 0.05), huge counts (a
binomial of five million trials), shapes near a boundary (a GEV with
ξ = 0.0005, a Student's t with ν = 0.7), and points in both tails down to
10⁻¹². The generated values are SciPy's; the file is ours.

Where the engine and SciPy disagreed, mpmath decided, and the generator now
takes those values from mpmath at 40 digits (each such case lists what was
replaced under `arbiter`): the far-tail quantiles of the F and inverse
Gaussian distributions (SciPy is off by about 10⁻⁵ there), the half-normal's
quantiles below 10⁻⁶ (SciPy takes `ndtri((1 + u)/2)`, which loses u),
survival functions SciPy forms as 1 − cdf (the triangular, log-uniform and
Pareto near their ends), the binomial for millions of trials (SciPy is off
by about 10⁻⁹), the GEV's skewness and kurtosis near ξ = 0 and the
log-uniform's over a narrow range (cancellation in SciPy's formulas), and
the entropy of a discrete distribution (SciPy's sum stops early: half the
value for a Poisson of mean 10⁵). Each was confirmed one by one before it
went into the generator.

`mpmath` must convert a double with `mp.mpf(float(x))`, not
`mp.mpf(repr(x))`: the decimal string is a slightly different number, and
the reference is then that of another x (this made the Pareto CDF just
above its minimum look wrong by 3 × 10⁻⁵).

Some moments that do not exist are reported differently on purpose
(`CONVENTION` in `test-engine.mjs`): the page says **∞** when one tail makes
a moment infinite while the moments below it are finite (a Pareto with α = 3
has an infinite skewness), and **undefined** when both tails do (a Student's
t with ν = 0.7 has no mean, where SciPy says inf).

## The browser tests

Check the ports first; other sessions use 8765 and 9222 and others:

```sh
lsof -nP -iTCP:8851 -sTCP:LISTEN; lsof -nP -iTCP:9351 -sTCP:LISTEN
python3 resources/tests/serve.py 8851 &                 # from the repository root
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new \
    --remote-debugging-port=9351 --no-first-run --mute-audio --user-data-dir=/tmp/dstest --disable-gpu about:blank &
DS_HTTP_PORT=8851 DS_CDP_PORT=9351 python3 distributions/tests/test-ui.py    # 154 checks, about a minute
DS_HTTP_PORT=8851 DS_CDP_PORT=9351 python3 distributions/tests/test-aids.py  # 380 checks, about two minutes
python3 distributions/tests/test-aids.py undo files                          # those parts only
DS_SHOTS=/tmp/ds-shots python3 distributions/tests/test-ui.py                # with screenshots
```

Both are made of parts, three side by side (`DS_AT_ONCE`), each in a browser
context of its own, so that none sees what another left. No part waits a
length of time: the page's short timers and the jobs its workers have been
given are counted, and a check comes when there are none and two frames have
been drawn, or when what it waits for has come, at most `DS_WAIT` seconds (60)
later. `DS_SLOW=6` slows the page's own thread six times. `DS_PATH=copy/` runs
them on a copy of the page in a folder the server serves.

A check that reads the page's state imports the page's own module, by the
URL its `<script>` tag gives (`ui.js?v=…`): importing `ui.js` without the
stamp is another module to the browser, which runs the page a second time
beside the first, with its own state and its actions registered twice.

The site-wide guard `resources/tests/site/test-chrome-summary-controls.py`
covers this page too (it opens every page in the root).
