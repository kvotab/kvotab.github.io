# Tests for SimpleFunctions.html

Three of them. `test-model.js` is the arithmetic and `test-rules.js` what the
page does with what is typed, opened and calculated; both need only Node.
`test-ui.py` is the page itself and needs the server and browser of
`../../rb/tests/README.md`.

    node simplefunctions/tests/test-model.js [--verbose]
    node simplefunctions/tests/test-rules.js [--verbose] [part ...]
    python3 simplefunctions/tests/test-ui.py [part ...]

Each exits 0 when every check passes.

## What test-model.js checks, and against what

**TR-10-61, table 3-2** (Grivé et al. 2010, public). The example water of
table 3-1 through Version A: all 19 solubilities to the report's two
decimals, every controlling solid, the constant that carries most of the
uncertainty, and the report's ± — which comes out as this page's
linearised 2σ divided by ln 10, because the report's workbooks take
ΔK = K·ΔlogK and quote 0.434·ΔS/S (Nb, Pa and Pd have derivative slips of
their own and are left out of that one check).

**TR-10-61, tables B-1 and B-3.** Version A for Forsmark and Grimsel of
table A-1. Grimsel comes out to the report's digits with Ca + Mg. Forsmark
does so (within 0.02) only with the free HCO3- of table 3-1, 1.77e-3 m,
rather than the 2.2e-3 of table A-1: the report's appendix B was evidently
run with the bicarbonate after speciation. With 2.2e-3 the carbonate-
sensitive solids are up to 0.29 log units off (uranium the most).

**The dataset.** Every reaction balances; the activity terms and ligand
dependences derived from the reactions agree with the SR-Site workbooks'
hand-written ones everywhere except the four entries sf-data.js names, and
the option `reactionTerms` removes those; a few terms written out by hand;
the Pu correction of 2011 and the Ra(OH)+ nesting.

**The water.** The sulphate and calcium mass balances of Version B and the
iron balance of Version A close to 1e-13; Eh and pO2 follow their formulas.

**Sampling and statistics.** The normal quantile against tabulated values
to 2e-14; the Latin hypercube's strata; the same seed giving the same
realisations and another giving others; editing one constant moving only its
own draws; the mean and spread of a sampled constant; the groundwater draws;
fixed constants giving the deterministic answer; percentiles as NumPy's;
the KS distance and its p-value, and the normal and skew-normal fits, against
SciPy; Spearman ρ at its limits; the random numbers of a seed, and three runs,
pinned, so that a seed goes on giving the results it gave.

**A sweep** is the calculation at each of its points.

**Files.** The PSAR groundwater header, semicolons and decimal commas, a
missing value, a table without the columns; a CSOL MAT file written and read
back; reference columns by element name.

## With the SR-Site files

The SR-Site calculations (SKBdoc 1282962) and the PSAR data are not public,
so they are not in the repository. With them on the machine,

    python3 simplefunctions/tests/make-local-fixtures.py <folder>

writes `local/` (git-ignored), and test-model.js then also checks:

* the cached values of two SR-Site workbooks — the merged 1000-water set at
  its row 500, and the temperate fixed-TD case — for every element and every
  free ligand, to 1e-12 (the agreement is about 7e-14);
* the distributions over the 6916 PSAR groundwaters against the PSAR CSOL,
  by the two-sample Kolmogorov–Smirnov test, for all 20 elements.

## What test-rules.js checks

A part to each file of `../js/` that has no page in it; a number after the
command runs that part only.

1. `sf-number.js`: decimal commas, real minuses, powers of ten, values below
   a limit; every number printed reads back as itself.
2. `sf-chem.js`: formulas and reactions, and names that are no formula.
3. `sf-io.js`: what parts the cells of a text, encodings, remarks, row
   numbers; an Excel workbook, through a stand-in for the library that unpacks
   it.
4. `sf-table.js`: headings as laboratories write them, units given and
   guessed, what a weight is of, rows left out and why.
5. `sf-water.js`: ionic strength, free HCO3- and charge balance, against
   values worked out by hand.
6. `sf-results.js`: percentiles and their confidence limits, histograms,
   correlations, comparisons.
7. `sf-case.js`: a case written and read back, by file and by link; what is
   refused. Two links are kept as text: they have to stay readable.
8. `sf-jobs.js`: the long calculations in steps give what they give at once.

## What test-ui.py checks

That what is pressed, typed, dropped or pasted reaches the rule, and that what
the page shows, saves and copies is what the calculation gave: the
percentiles, correlations and distances are worked out again in the test, from
the realisations the page saves. Its eighteen parts, each in a browser context
of its own, can be named to run only those:

* `first`, `settings`: a first visit; the settings, refusals, Run and Stop
* `summary`, `dist`, `sens`, `samples`, `compare`, `water`, `sweep`, `table`:
  the tabs, their views and their files
* `open`, `long`: tables opened and pasted, the box of their columns; many
  waters
* `data`, `case`: the thermodynamic data changed, undone and put back; a case
  by file, link and reload
* `panel`, `help`: the keyboard, the menus and the edge; the Help and the (i)
* `phone`, `alone`: a narrow window and a finger; without a worker

| Variable | What it sets |
|---|---|
| `SF_HTTP_PORT`, `SF_CDP_PORT` | the ports of the server (8765) and the browser (9222) |
| `SF_URL` | another address of the page |
| `SF_AT_ONCE` | how many parts run at the same time (3) |
| `SF_WAIT` | the most seconds that anything is waited for (60) |
| `SF_SLOW` | how many times slower the page's thread is made, to try the waits |
| `SF_STOP` | a part ends at its first failed check, for faults put in on purpose |

In Safari's engine, started with `python3 rb/tests/webkit.py <port>`, set
`SF_AT_ONCE=1`; the part `phone` needs a finger and is left out there. The page
is given stand-ins for the clipboard and for saved files.
