# Tests for erosion_corrosion.html

Four of them. `test-model.js` is the model, `test-files.js` what is read out of
files, and `test-rules.js` the rest of what the page does that has no page in it:
numbers as people write them, cases and links, what is read off a run, many runs
of a case. These need only Node. `test-ui.py` is the page itself, in headless
Chrome or in Safari's engine.

    node erosion_corrosion/tests/test-model.js [--verbose]
    node erosion_corrosion/tests/test-files.js [--verbose] [darcytools excel …]
    node erosion_corrosion/tests/test-rules.js [--verbose] [text case …]
    python3 erosion_corrosion/tests/test-ui.py [typing files …]

Each exits with 0 when every check passes. The names pick parts, which stand on
their own.

`checks.js` counts the checks of the two in the middle, `zip.js` makes zip files
and workbooks for them, with nothing but Node, and stands in for the library the
page reads them with; `books.js` lays a run out as the workbooks of results that
the Python port, the Excel model and the page write; `browser.py` drives the page
for `test-ui.py`.

## The server and the browser

The browser test is written with `websockets`, and drives a browser that is
started first, with a page that a server gives it. Check the ports with
`lsof -nP -iTCP:<port> -sTCP:LISTEN`: other tests use them too, and a server
that fails to start looks like one that works.

    python3 resources/tests/serve.py 8765
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
      --headless=new --remote-debugging-port=9222 --no-first-run --mute-audio \
      --user-data-dir=/tmp/ectest --disable-gpu about:blank

| Set | to have |
|---|---|
| `EC_HTTP_PORT`, `EC_CDP_PORT` | other ports than 8765 and 9222 |
| `EC_PATH` | the page from a folder of what is served, such as `copy/` |
| `EC_TABS` | so many parts at the same time (4) |
| `EC_WAIT` | so many seconds for a thing to come about before it has failed (30) |
| `EC_QUIET` | only what failed, and how many passed of each part |
| `EC_KEEP` | the pictures and the printed pages in this folder, to be looked at |

A library that the page has from a CDN is fetched the first time and kept among
the system's temporary files (`erosion-corrosion-libraries`); the page's own
integrity attribute has the browser check it.

### In Safari's engine

    python3 rb/tests/webkit.py 9322        # where Chrome's port would be; needs a Mac
    EC_CDP_PORT=9322 python3 erosion_corrosion/tests/test-ui.py

`rb/tests/webkit.py` does what the test asks of Chrome with pages of WebKit that
nobody sees (`rb/tests/README.md`). They share one store, so the parts run one by
one there; two of them on ports of their own do half each. It has no paper, no
fingers and no way to keep a file from the page, so `paper` and `offline` look at
nothing, `widths` and `held` leave the finger out, and `phone` presses where one
would touch. Its lists are the system's own, and no test can press one open:
`press`, `presses` and `held` leave them out.

## SKB's test case

SKB's code test case is not in the repository (it is theirs, not ours to
publish). With `TestCaseHydro_2_0.xlsx` (SKBdoc 1895160) on the machine,

    python3 erosion_corrosion/tests/make-local-fixtures.py <folder>

writes `local/TestCaseHydro_2_0.csv` (git-ignored): the ten columns the model
reads, from its sheet Test. `test-model.js` and the part `skb` of `test-ui.py`
then run the checks that need it; without it they skip them and say so.

## What test-model.js checks, and against what

The model has three independent references, and every check is against one
of them rather than against a stored result of its own.

**The code documentation's test case** (SKBdoc 1895157, section 5).
`TestCaseHydro_2_0.xlsx` was built so that the answers can be worked out by
hand: with the SR-Site settings (OldKTH erosion, 25 % dilute time, the
ten-value HSTest table) it must produce exactly 35 failure times -- ten for
hole 1 at 850,000 to 940,000 years in steps of 10,000 (a flow below qlim, so
Qeq = q), ten for hole 2 at 85,000 to 94,000 (above qlim, so Qeq goes as √q),
ten for hole 3 at 900,000 to 990,000 (tAdv = 50,000 with the SR-Site erosion
model) and five for hole 4 at 950,000 to 990,000 (tAdv = 100,000, so only five
sulphide values fail in time) -- and reject 17 holes for stated reasons: 11 by
FPC, 12-16 and 25-33 by EFPC, 17 by fracture length, 18 by T/L, with 19-24
just escaping each criterion. The key outputs of the workbook's Info sheet are
listed in the document and checked one by one. Section 5.7 of the same
document gives the erosion rates of TR-16-11's figure 4-5 at four velocities
and the loss and sedimentation rates of its figure 4-7 at five apertures;
those are held to 4 % and 2 %, which is what reading a log plot allows.

**Several realisations.** The test file is read twice over to check the pooling
of realisations: the rows carry the realisation number, the summary is the
mean over realisations, and identical realisations give identical bounds.

**Closed forms.** The Lambert W function against known values and against
w·e^w = x; Acklam's inverse normal against tabulated quantiles; every derived
constant of the Info sheet (qLim, CorrHoleFact, the effective DR, rRSS_Sed,
SpallingFactor, QeqGeo) against its formula; and single holes through every
buffer model and every option that changes a formula -- pessimistic aperture,
pessimistic geometry, flow averaging, the cubic transmissivity law, the Darcy
and inflow criteria, OKFLAG, initial advection, an unforced rRSS through W.

**Counted, not listed.** The Variations tab runs a case up to a thousand times
and wants its key outputs, not its table of failures. That shorter way through
the model gives the same outputs to the last digit as the whole one, for nine
cases and three sulphide tables: every value of a hole's distribution counted
against the assessment time, with and without a buffer, rejection and the filter
on time.

**The plain shapes of the files**: a ConnectFlow CSV with a BOM and all 29
columns, a PTB with its comment banner, the two DarcyTools shapes (T/F flags and
`Total DHs` in the `.dtpm`; `iFPC`, porosity and fracture counts in the older
CSV, with the aperture and U0 derived as the 2.0 port derives them), padding to
the layout, an inflow list, a round trip through `toCsv`, and the refusal of a
table without U0 with the header quoted back. All the others are in
`test-files.js`. And the sulphide tables against the workbook's HSData sheet to
the digit, and a generated table of 200,000 values and a pasted one of 150,000
described (spread into `Math.min`, so many ran past the stack).

**The failure histogram**, on a layout of the test's own (60 holes with a
rising fracture flow): that its bars add up to the corrected mean, the mean
and the rows of the failure table in every binning and colouring; that every
row lands in the bin of its failure time; that the canisters' rows and shares
add up to the failure table and the corrected mean; that the decade bands hold
every sulphide value and merge the lowest beyond five, and say, whatever the
colouring, what their values give: rows, part of the corrected mean and
canisters, fewer the lower the decade; that the share of the
table above a canister's HSmin is its share; that its curve runs from its
earliest failure to the assessment time; and that a sulphide table twice as
long gives about twice the rows but the same bars, bin by bin, and every
canister the same share. The split into equal shares of the failures: a
hundred equal values make five groups of twenty, a value with half the
failures is a group of its own (the cuts at 20 and 40 % meet at it), one value
makes one group and three values at most three; on the layout, 2 to 5
divisions within half a per cent, every row in the group of its value, and the
groups' values with those that fail no canister making the whole table. The
split at percentiles of the table (the j-th highest of n at 100·(n − j)/n):
10,000 values at 50, 90, 99 and 99.9 give 10, 90, 900, 4000 and 5000 of them,
46 values leave the two highest groups empty, quintiles of 46 are 9, 9, 9, 9
and 10, cuts outside (0, 100) are left out, and every row goes to the group of
its rank. With the code test case: four canisters, failing for 10, 10, 10 and 5
of the ten values.

## Two mistakes the tests caught, kept as comments in the code

* The NewKTH rim radius uses G/2, and the workbook's cell AB carries that as
  an explicit 0.5 in front of the expression for G. The first version of the
  model dropped it, which put rRSS 2.4 times too far out and every unforced
  erosion rate 55 % too high -- invisible with the PSAR setting "force rRSS",
  and caught only by the TR-16-11 figure values and the Python port's
  SR-Site configuration.
* A Halley refinement of the inverse normal was making it worse, not better,
  because the erfc it leaned on was accurate to 1e-7 and the unrefined
  Acklam value to 1e-9. normInv(0.5) came out as -3.8e-8. The refinement is
  gone.

## What test-files.js checks

Files of a few holes and a few values, made up, whose numbers can be seen in the
test.

| Part | |
|---|---|
| `tables` | Cells with decimal commas and Fortran's exponents, T and F, blanks; what parts the cells of a line, and a comma that can be either; the sheets of a workbook, with texts in runs, formulas and gaps. |
| `connectflow` | CSV and PTB: headings in any order and case, position numbers however they are written, columns that are not there and what is lost without them, cells that cannot be read, tables that are none, and refused with their headings quoted. |
| `darcytools` | The banner and what it says of the run; both spellings of the headings; units, and one that is not known; near-field tables without tw and F; the particles of a hole, by the first, the first that reaches the surface, the lowest F, the median and the mean; the layout's size, and what the padding does. |
| `excel` | The same tables on the sheets of a workbook, one realisation a sheet, among sheets with something else on them; a workbook of results, which is refused with the name of the data it was made with. |
| `zip` | A zip of realisations: which of its files are read, in what order, and what is said of the others. |
| `inflow` | A list of the holes with much inflow, by numbers and by names, and what of it is in no table. |
| `sulphide` | Values pasted, with their units; the quantiles of the generated tables against the closed forms; which columns of a table are series and which go along with them, their names, their units out of the headings; files with one number a line, or all on one. |
| `example` | The made-up layout: the same for the same number, in the ranges it says, and nothing in it that is odd. |
| `results` | A run laid out as the workbooks of the Python port, the Excel model and the page, and read back: its case, its key outputs, its failure times and the curve against time are those of the run; and what such a workbook does not tell is named. |
| `against` | The failure times of a workbook held against those of a run: all the same and to how many digits, a time that is another, holes that fail in the one only, realisations in another order, holes that go by numbers in the one and by names in the other; and nothing said of two that are not of one case. |

## What test-rules.js checks, and against what

A result is held to a count made in the test in the plainest way, or to the model
run again with a setting changed.

| Part | |
|---|---|
| `text` | Numbers with decimal commas and points, commas and spaces between thousands, `1.0D-6`, `6·10⁻⁶`; `1,200`, which can be either, is asked about and not guessed at. Every name of every unit, with what it is worth. Lists and ranges of values. Numbers as the page writes them. |
| `ticks` | The marks along a log axis: those of some ranges, written down by hand; and over many, from a twentieth of a decade to twelve, that there are two or more and no more than there is room for, none outside the range, and none twice. |
| `groups` | What a decade, a range of concentrations and a group between two percentiles are called, on the page and in a file. |
| `case` | A typed value for each parameter, what it may be and why not; a case out of anything is one that can run, and what a reader would miss of it is said; the ready settings; what tells two cases apart; names for files. |
| `idle` | An input that is said to make no difference to a case makes none, for each buffer model and switch, held against the model itself; and there is no number that never makes one. |
| `hints` | What is odd in a case and each thing offered against it, which takes the remark away. |
| `steps`, `links` | Undo and redo; a case through a web address and back, and addresses cut short, spoilt or made to fill the memory. |
| `outputs` | The key outputs, the steps from all holes to the failures, and what each criterion rejects alone and together. |
| `times` | How many canisters are without a buffer and how many have failed at a time, and the ends of the curves. |
| `holes` | One hole's numbers, each worked out again from those before it; its copper against time, and when that runs out; what became of every hole on the map. |
| `curves`, `tables` | The distributions and their percentiles, and what a hole without a value counts as in each: below all the others, above them, or not at all; rows and their order, and the sheets of the workbook. |
| `vary` | Which inputs can be varied, and values suggested; the plans of runs; each run the one that the case gives by itself; the usual variants; stopping. |

## What test-ui.py checks

That what is typed, pressed, dropped and chosen reaches the calculation, and that
what the calculation gives is what the page shows and hands out, with real keys,
a real mouse and files let go over the page. Every part also ends with no script
error, nothing of the page's in the console, and none of the browser's own boxes.

| Part | |
|---|---|
| `visit` | What the page says before there are data, the made-up layout, and every tab, which opens and draws. |
| `panels`, `facts`, `words` | Every (i) opens, says the value in force and what the parameter is, and leads to a place in the Help; its figures are those of the case and the run; the Help's sections, its search and its table of parameters; what a screen reader is told, and a name on every field and button. |
| `typing`, `running` | Numbers as people write them; wrong ones, which stay in their field with the reason and what the case goes on with; a run at each change, or by the button only; what is typed is not written over, nor lost when something else is pressed right after. |
| `finding`, `steps` | A parameter looked for, the ticks beside them, and which are at another value than their default; undo and redo over every kind of change. |
| `sulphide` | The workbook's tables, generated ones, values of one's own, and the series of a file with its unit. |
| `files`, `darcy`, `lists`, `handed` | Hydro data opened and let go over the page: one, several, the same twice, ones that are none, named with the reason and nothing else disturbed; which particle speaks for a hole, and how large the layout is; a list of holes to reject; a file that the site's front page hands over. |
| `cases`, `stores`, `room` | A case as a file and as a link, and ones that are not whole; what is kept from one visit to the next; a store with something else in it, with no room, or that keeps nothing. |
| `summary`, `failures` | The key outputs, of one realisation and of ten, against the engine's own numbers; the table of failure times, its order, a hole looked for in it. |
| `histogram`, `groups`, `colours` | Bars that add up to the corrected mean, the mean or the rows; the colours by canister, by the sulphide's decade, by equal shares and by percentiles, each with its part of the bars, as well as whole values allow; a colour taken away and shown alone; what a colour stands for, the same in the bars, the curves, the tables and the files; words that go with the room there is; hundreds of canisters. |
| `time`, `dists`, `nothing` | Canisters without a buffer and canisters failed, against time, and the numbers at times of one's own; the distributions over the holes, against numbers counted in the test, and the names over the lines down the chart, whole and clear of each other however wide it is; data that lack something, and what stands there instead. |
| `holes`, `map`, `hole`, `views` | Every hole in a table, on a map, and one of them step by step, with its copper against time; from each of the three to the others, with what can be chosen in each; a position that not every realisation has. |
| `compare` | Runs kept, named, hidden and taken out; what differs between them; a case or a run got back. |
| `results`, `opened` | Workbooks of results opened: beside the runs that are kept, held against the run that is shown, their cases taken with the sulphide they name, there again at the next visit; a case read out of a workbook. |
| `vary`, `bars`, `stopping` | Runs over the values of one input or two, with each input in turn, and with the usual variants; the bars of each input in turn from made-up results, such as a time that never comes; the page in use meanwhile, the case changed under the runs, and the runs stopped. |
| `zoom`, `filling`, `reading`, `keys` | A part of a chart looked at closer, its marks then, and three ways back; a chart that takes the room there is, as the window and the settings leave it; what is said at the pointer in every chart, against the engine's own numbers; each key in the colour and the dashes, or the shape, of what it stands for, in both themes. |
| `hands`, `messages`, `followed` | What is under the hands while the page is drawn anew: the keyboard's place, a text half typed, and why one cannot be read; the message at the foot of the window, and how it goes; copying where the page may not write to the clipboard. |
| `press`, `presses`, `held` | Everything that can be pressed, on each tab and among the settings, pressed straight from a field that has just been typed in: what was typed is taken, and the press does what it says. What comes to its end while a button, the space bar or a finger is held: it is drawn when that is up. |
| `workbook`, `outputs`, `pictures`, `offline` | Every sheet of the workbook, every entry of the Export menus and every chart as a picture, from the dark theme too; and the page without what it has from elsewhere. |
| `theme`, `widths`, `phone`, `paper`, `menus` | Both themes, changed under the page; windows of other sizes, and the edge of the settings; a phone; every tab on paper; the menus by the mouse and the keys. |
| `skb` | What is published of SKB's test case, on every tab. |

What it has learned, for whoever adds to it:

- `browser.py` asks the page until a thing is so; nothing is given a length of
  time to happen in. The thing asked for must not be true before the act.
- The charts are drawn when their tab is: ask for the tab, then for the chart.
- A field is left by the press on what comes next, before the button is up again.
  The case is changed at once; what shows it is drawn when the press is over.
- A message stands until the next one comes. Ask for the words, not for one.
- "Never" is 1e99 in the files the page writes, as in the workbook's own.
- A section heading's (i) is in a slot before its `<details>`, not in the
  summary: Chrome reports any control inside a `<summary>`.
- The clicks on a chart's own key are Plotly's to count: the two of a double
  click have to come within 300 ms of each other.
- To see whether a check can fail, spoil a copy of the page and give `EC_PATH`
  its folder.
