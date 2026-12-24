# Tests for FARF31.html

Three of them. `test-model.js` is the calculation and FARF31's own files, and
`test-rules.js` the rest of what the page does that has no page in it: numbers
as people write them, cases, tables, what is read off a run, studies of many
runs. Both need only Node. `test-ui.py` is the page itself, in headless Chrome or
in Safari's engine.

    node farf31/tests/test-model.js [--verbose]
    node farf31/tests/test-rules.js [--verbose] [text case …]
    python3 farf31/tests/test-ui.py [typing files …]

Each exits with 0 when every check passes. The names pick parts, which stand on
their own.

## The server and the browser

The browser test is written with `websockets`, and drives a browser that is
started first, with a page that a server gives it. Check the ports with
`lsof -nP -iTCP:<port> -sTCP:LISTEN`: other tests use them too, and a server
that fails to start looks like one that works.

    python3 resources/tests/serve.py 8794
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
      --headless=new --remote-debugging-port=9294 --no-first-run --mute-audio \
      --user-data-dir=/tmp/f31test --disable-gpu about:blank

| Set | to have |
|---|---|
| `F31_HTTP_PORT`, `F31_CDP_PORT` | other ports than 8794 and 9294 |
| `F31_PATH` | the page from a folder of what is served, such as `copy/` |
| `F31_TABS` | so many parts at the same time (4) |
| `F31_WAIT` | so many seconds for a thing to come about before it has failed (30) |
| `F31_QUIET` | only what failed, and how many passed of each part |
| `FARF31_REF` | the original's cases from another folder (see below) |

A library that the page has from a CDN is fetched the first time and kept among
the system's temporary files (`farf31-libraries`); the page's own integrity
attribute has the browser check it.

### In Safari's engine

    python3 rb/tests/webkit.py 9296        # where Chrome's port would be; needs a Mac
    F31_CDP_PORT=9296 python3 farf31/tests/test-ui.py

`rb/tests/webkit.py` does what the test asks of Chrome with pages of WebKit that
nobody sees (`rb/tests/README.md`). They share one store, so the parts run one by
one there; two of them on ports of their own do half each. It has no paper, no
fingers and no way to keep a file from the page, so `paper` looks at nothing,
`alone` leaves out the page without its chart library, and `phone` presses where
a finger would touch.

## What test-model.js checks, and against what

**Closed forms.** Without matrix interaction the response is the inverse
Gaussian of advection and dispersion with flux conditions, times e^(−λt), at
Pe from 0.5 to 10^5; under plug flow into an infinite matrix it is the
classical solution k/(2√π u^(3/2)) exp(−k²/4u), u = t − t_w, k = F√(D_e R),
and at Pe = 10^6 the page comes within 10^-3 of it; at finite Pe with an
infinite matrix the reference is the subordination integral
∫ IG(u) K(u, t − u) du by adaptive Gauss–Kronrod. The saddle-point inversion
is held to 10^-9 on all of these (it reaches 10^-12 and better); Talbot's
fixed contour and de Hoog's method to what they can do. The derivatives h′ and
h″ used for the interpolation are checked against the analytic ones.

**Sorption on the fracture surfaces**, the page's addition (K_a, R_f = 1 + K_a a_w).
Without a matrix the transform is H(R_f(s + λ)), so the response is
h(t/R_f)/R_f · e^(−λt), the inverse Gaussian stretched; under plug flow into an
infinite matrix it is the classical solution delayed by R_f t_w, and nothing
arrives before; chains whose members share R_f, R and D_e factorise with
Bateman as below; the mass balance holds with a different K_a per member. A
chain under plug flow whose members the fracture holds back differently has no
single delay and is refused.

**Chains.** When every member has the same R and D_e the response factorises,
h_ij(t) = h(t)·B_ij(t) with B the Bateman solution; checked without a matrix
(h the inverse Gaussian) and with one (h computed for a stable nuclide), for
distinct, close (3000 and 3000.0001 years) and equal half-lives, where the
divided differences have coinciding points; also with fracture sorption. The
transfer matrix is also checked against TR 90-01's recursion itself (Appendix C,
Proposition 3), written out again here, at four complex s with
element-specific D_e, and with the fracture term added (F_k = R_f,k(s + λ_k) +
a_w D_e,k h_k tanh(h_k x_0), the parent's term R_f,i−1 P_i−1,j,k) at five s with
a different K_a per element.

**Mass balance.** T_11(0) + T_21(0) = 1 with a stable daughter; the integral
of every computed response equals T_ij(0); a long constant release reaches its
rate times T(0); a 0.001-year pulse of one mole gives the unit response.

**The 40-digit solution.** `ref/mpmath-ref.json` is written by
`gen-mpmath-ref.py`: TR 90-01's recursion in mpmath at 40 digits (with the
fracture term above for the case with K_a), inverted by mpmath's Talbot
routine, the release from the step and ramp responses summed over the kinks of
the piecewise-linear input (exact for such an input). It shares no code with
farf31-model.js. Its cases are made up: `single`, `pulse`, `elem` and `chain`,
at the times of the original program's out.ts and out.response for them;
`fsorb`, a chain with sorption on the fracture surfaces and element-specific
D_e; and nine tubes `tail-Pe-C` with a sharp front and a long slow tail (a
stable nuclide, Pe 30, 100 and 300, a matrix that holds C = 0.1, 1 and 10
times the water it faces and fills over 12 500 a, 250 travel times, under a
constant release for 2·10^4 a; the working precision grows with Pe, since the
transform reaches e^(Pe/2) at its branch point). `tail-30-1` is the case whose
step input once gave an all-zero release. Each carries its input. The page
agrees with it to 2·10^-8 or better (typically 10^-10) over values above 10^-6
of each peak; for the tails, 2·10^-8 above 10^-4 of the peak and 10^-10 of the
peak in absolute terms up to the run's end (late in a tail after a step down
the release is the part of a response held to 10^-13 of its own peak); T(0) to
10^-12; every response's integral to T(0) within 10^-7, and the run's own mass
balance finds nothing. `gen-mpmath-ref.py --only 'tail-*'` recomputes a family.

**Robustness.** The real axis of the tail case: the tilted mean positive and
falling throughout (next to the rightmost singularity rounding once made it
negative, and every saddle search stopped on it), a saddle at every time from
10 to 10^5 a. The mass balance: a response halved, or ended at 300 a, is caught
(and one ended early is held to what has left by then, by de Hoog's inversion
of T/s); a response grid far too coarse to hold the response is retried and
then named in the run's notes. The automatic end follows a release that lasts
past 10^9 a, and a release that never ends stops at 10^12 a with a note. Plug
flow: a matrix that fills at once makes a spike 0.4 a after a delay of 120 a
(found, and it carries T(0)); a daughter born near the outlet arrives within a
hair of the delay (kept as a point mass). Four sharp-front cases, Pe 1000 to
10^4, two of them chains whose daughter the matrix holds back far longer than
its parent: every response carries what leaves the tube, and agrees with de
Hoog's method at twice its usual terms to 10^-7 above 10^-4 of each peak.

**Shared parabolas.** One parabola serves the times of a cell (see the Help,
Numerical inversion). For ten responses of different kinds (one nuclide, two
pairs of the chain case, two of the case with fracture sorption, plug flow
into an infinite matrix and into a matrix that fills at once, two sharp
fronts at Pe 3000 and 1000, and the long tail at Pe 300), h, h′ and h″ from
the cells agree with one parabola per time (`invertParabola`) to 10^-10 of
their largest values (at present 4·10^-12 at most), at 60 times a decade
(200 at least) over each response's support. Against a tighter single
parabola (rtol 10^-15) either can be the one that is off at that level: the
single parabola by its own error, the cells by rounding where their sums
cancel (up to 10^6, the most a shared time may have). A time's value is the
same, bit for bit, whether the times are asked for forwards, backwards,
shuffled or alone, and every cell spans at most a factor 2 either side of
its middle time. Fewer than 1% of the samples of the built-in examples and
the 40-digit cases need a parabola of their own (none, at present), and the
releases of `chain` and `fsorb` equal those of a run with `settings.shared =
false` to 10^-10 of each peak.

**Plug flow's exponent, spikes, a weak singularity, a sharp front's rising
edge.**
- Under plug flow T lacks the chain's delay; ln T from `evalBlock` equals
  its closed form, −t_w(R_f λ + a_w D_e τ), to 10^-14 of |ln T| at s from 1
  to 10^8, for an infinite matrix, one with fracture sorption and a finite
  one (the difference g − R_f s once left T 2·10^-8 off at s = 10^7).
- Two spikes right after the delay: the hair case's own response (an
  infinite matrix) against the classical closed form to 10^-12 relative,
  taken at the page's own t − delay (it keeps fewer digits than t), and its
  run's response to 10^-12 of the peak; the matrix that fills at once
  against the Bromwich integral of its closed-form transform on the
  imaginary axis (Gauss–Kronrod in pieces of a few turns), to 5·10^-14 of
  the peak for the parabola and 5·10^-13 for the run's response (before:
  5·10^-13 and 2·10^-12).
- A chain under plug flow with a 1 mm matrix, where the parabola once
  converged on values 10^-4 and 2·10^-5 off: at six times it is right to
  10^-9 or says it has not converged, and the shared parabolas are right,
  against de Hoog at 120 and 240 terms.
- A weak singularity next to a sharp front (t_w 100 a, Pe 10^5, a_w 0.2,
  a 1 m matrix; the first pole of tanh 0.005 left of the saddles just
  after the front): h at 14 times from 97 to 103 a against the
  subordination integral at 40 digits (mpmath, quadrature in ln τ with
  break points, repeated at 60 digits), to 10^-12 of the peak, by the
  parabola of each time (at most a few hundred evaluations) and by the
  shared parabolas; h, h′ and h″ after the peak against the subordination
  integral computed in the test (derivatives moved onto the inverse
  Gaussian by parts, so that the quadrature does not cancel), to 10^-11 of
  each largest value; the run's response from 10^-12 of the peak to 104 a
  against it to 10^-10, no sample going to de Hoog, and its integral
  against what has left by its last time to 10^-9 of T(0) (it missed by
  10^-6 before).
- The same tube without the matrix: the response reaches back to 10^-12 of
  the peak and follows the inverse Gaussian there to 10^-10.
- The same tube at Pe 10^6 (it took two and a half minutes and missed its
  mass balance by 6 %): the mass balance to 10^-9, and the response near
  the front against the subordination integral to 10^-12 of the peak.

**The work, not the time.** How long a case takes depends on what else the
computer does, so what is limited is the number of evaluations of the
transform, which the model counts itself: 60 000 for the four 40-digit cases
together (at present 30 000), 30 000 for each sharp front (13 000 at most), and
700 000 for the tube at Pe 10^6 (340 000).

**The original program's outputs.** When the reference cases are on the
machine (`$FARF31_REF`, default `~/Downloads/Farf31-SKB-new/reference-cases`;
made-up inputs and the original FARF31 1.2's outputs, not in the repository),
the page reproduces those outputs: the unit responses of all seven cases
(those carrying more than 10^-10 of a pulse) to 5·10^-3 above half their
peaks, and the releases of `chain-dense`, `pulse-nozero` and `elem-ramp` to
5·10^-3 above half of each peak and 2·10^-2 above 10^-2 of it.

**Files.** The made-up case in `fixture/` read, written and read back;
DE_XX per element; the page's own KA_XX (read per element key, 0 where absent,
written only when some K_a is not zero, since it goes beyond FARF31's format);
F in place of TW or ASPEC; the .prm's bare algorithm line and RHOP; errors
that name the line; out.ts and out.response in the
original's layout (header lines, E12.6 and E20.4 columns); the Bq/a conversion
with FARF31's constants (N_A = 6.022045·10^23, a year of 365.2422 days, found
by fitting the reference outputs' Bq/a over mol/a to seven digits); the shapes;
every built-in example runs; a negative travel time gives an empty output.
Releases in tables, and what kind of file a file is, are in `test-rules.js`.

## What test-rules.js checks, and against what

What it holds the page to are closed forms, numbers that can be worked out by
hand, the tabulated normal distribution, and the page's own full run.

| Part | |
|---|---|
| `text` | Numbers with decimal commas and points, spaces and commas between thousands, `1.0D-6`, `3·10⁻⁶`; what cannot be read is refused, not guessed at. Units after a number and in a heading (years, m²/s to m²/a, %, L/kg, g/cm³, Bq, g and mol per year or second). Tables with tabs, semicolons, commas or spaces between, headings and comments; lists and ranges of times. |
| `case` | A case from anything (words for numbers, missing nuclides, unknown settings) is one that can run. A nuclide renamed takes its release with it, one taken out or moved leaves the other chains whole, a value of an element holds for all its nuclides, a chain is cut where the case has its nuclide already. What looks like a slip is remarked on (a diffusivity per second, a porosity in per cent, a K_d in L/kg, a half-life that is not the nuclide's, a chain the wrong way round), and the examples have none. Undo and redo; a case through a link and back, and links cut short, spoilt or made to fill the memory. |
| `cells` | Cells of a spreadsheet pasted into the table of the nuclides: down from a field, rows added by their names, a heading that says which column is which and in what unit, and what is refused, with its row, and nothing taken then. |
| `tables` | A release as a table: which column goes to which nuclide in which unit, what is left out and said, and eleven that are refused with the line and the reason. What kind of file a file is, from its name and what is in it. |
| `files` | `in.dat`, `in.par`, `in.ts`, the `.prm` and FARF31's two output files: decimal commas in them, what is refused with its line, what is only remarked on, and that every digit of a number is kept on the way out and in. |
| `shapes` | An exponential decline as points on straight lines: the curve and its amount within 10^-4, for half-times from far shorter to far longer than the time it lasts. A run's times rise, with none twice; an end before anything leaves is said, and is no fault of the inversion. |
| `results` | The sum over the nuclides and its peak between two times, doses with factors for some, amounts under straight lines; what leaves as each nuclide as a release into the next tube, within 10^-3 of the curve and of the amount; CSV, `out.ts` and `out.response` read back; releases at times of one's own, computed and not read off between others. |
| `lean` | The run that a study makes many of, which leaves out what a study does not show, against the full run for four examples: peaks and releases to 10^-12, amounts to 2·10^-4. |
| `vary` | What can be varied, and what follows from it (F = t_w a_w, whichever two are given); the normal distribution and its inverse to 10^-12, and each distribution where its share is known; Latin hypercube with one draw in each part of the range, the same for the same seed; the table of tubes, its headings, logarithms and units; percentiles, with weights and without; rank correlation. |
| `decay` | A nuclide's chain from the site's decay data, longest-lived members, branches left out and said; the ready-made chains are in the data in that order. |

## What test-ui.py checks

That what is typed, pressed, dropped and chosen reaches the calculation, and that
what the calculation gives is what the page shows and hands out, with real keys,
a real mouse and files let go over the page. Every part also ends with no script
error, nothing of the page's in the console, and none of the browser's own boxes.

| Part | |
|---|---|
| `visit` | The example runs in the worker; every tab opens and draws, by the mouse and the keys; every (i) opens, has a text and a place in the Help; no two ids alike, a name on every field. |
| `theme` | Both themes, changed under the page: the charts, the table's swatches, and a contrast of 4.5 or more everywhere. |
| `files`, `reading` | FARF31's four files dropped together become the case, and are written again; the CSV, `out.ts`, `out.response`, the workbook, pictures and the link hold the run's own numbers, and are read again. Releases from tables, workbooks and an `out.ts`; files that will not do are refused with the reason, and nothing of the case is changed. |
| `typing` | Numbers as people write them; wrong ones, which stay in their field with the reason; what is pressed right after the typing, which must not be lost; undo and redo; runs as the case changes, stopped, or by the button only. |
| `chains`, `series` | Nuclides added, named, moved, taken out and pasted; the box that looks up a chain; what enters the tube, typed, in other units, from a table, by shapes, and from the tube before. |
| `release`, `tables` | Units, amounts and shares, the sum, a line across, a time to read at, the run before, zooming; the table at times of one's own; the Summary of the run, not of the fields of now. |
| `compare`, `held` | Runs kept, named, hidden, taken out and brought back; what differs between them; kept with the page and run again; a file held against them, read again, hidden, and what is drawn as amounts and as a share. |
| `one_input`, `each_input`, `random_inputs`, `tubes`, `together`, `stopped` | The studies of the Variations tab, each run of which is the run that the case gives by itself; the highest of all tubes together and of a mean, against whole runs; stopped on the way; a case that gives nothing. |
| `keeping`, `stores`, `alone` | The page opened again; links, whole and damaged; a browser's store with something else in it, or with no room; no workers, no worker script, no chart library. |
| `runs`, `answers`, `unready` | A run overtaken by the case, failed, stopped or taking its time; a worker's answer that comes late, never, or from one that was stopped; changes on each other's heels; what a run says for itself; a case the model cannot calculate; many runs of which some do not end; the workers given back. |
| `fields`, `rows`, `dialog`, `shapes` | Each field of the settings, each cell of the nuclides, the box for a chain and each shape of a release: what it takes and refuses, what stands beside it, the keys in it. |
| `axes`, `lines`, `rings`, `hues`, `details` | The charts looked at closely: what they span and the marks along them, which lines there are, files drawn beside them, the colour that a nuclide keeps, the label under the pointer, odd cases of all of these. |
| `menus`, `copying`, `room`, `mixed` | The menus by the mouse and the keys, on every tab; a clipboard that refuses, the names and kinds of files, pictures; a browser's store with little room; files to compare with while runs come and go. |
| `help` | Its sections, its search, the links to it, and that it tells of the page as it is. |
| `phone`, `widths`, `place`, `still`, `words`, `notes`, `paper` | A phone from 390 down to 320 px, upright and on its side; windows of other widths, the edge of the settings, and nothing left to move once a tab is drawn; a chart that ends where its place does from the moment it is drawn, whatever comes under it; the chart of Compare as high as there is room for, and the list under it where it was for as long as the mouse is in it; words in the place of a chart as high as it, so that the last tick taken away moves none of the others; "(below the chart)" said of other lines at a tick, and nothing moved by it; every tab on paper, from the dark theme too. |
| `tail`, `reference` | The tail case `tail-30-1` runs to its release (its step input once gave zeros) and holds to its mass balance. With the reference cases at hand, `chain` gives the 40-digit solution at the original's own times, and `chain-dense` dropped with its `out.ts` is compared nuclide by nuclide and reproduces it. |

What it has learned, for whoever adds to it:

- `browser.py` asks the page until a thing is so; nothing is given a length of
  time to happen in. The thing asked for must not be true before the act.
- A chart follows its window after a moment: ask until it does.
- The mouse stays where it pressed last. In Compare that keeps the chart as high
  as it was, until the mouse is moved out of the list.
- `out.ts` rounds times as well as rates to seven digits, which moves a rate on
  a rising edge by a few 10^-6.
- Safari counts a scroll bar that has just come under a table one layout late,
  so that what follows lies over the bar and moves away under a press. The page
  has that layout at once, which `widths` checks; only where scroll bars take
  room is there something to see.
- A section heading's (i) is in a slot before its `<details>`, not in the
  summary: Chrome reports any control inside a `<summary>`.
- To see whether a check can fail, spoil a copy of the page and give
  `F31_PATH` its folder.
