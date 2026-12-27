# Chart of Nuclides

An interactive chart of nuclides drawn from the Evaluated Nuclear Structure
Data File (ENSDF): half-lives, decay modes, Q-values, level schemes and decay
radiation for every nuclide, and the whole decay chain from any radionuclide.
The Decay scheme view draws how one decays, level by level, with the γ rays
between the levels, and the Radiation tab draws its lines, by itself or with
its short-lived daughters. The Inventory tab follows an amount of one nuclide,
or of several together, through time. The Find nuclides view turns the data
round: it lists the nuclides that give off a γ ray or an α particle of an
energy typed, those behind the peaks of a whole spectrum, those of a half-life
and a way of decay, and those whose data differ from ICRP Publication 107 or
another release; and it sets a list of the reader's own nuclides side by side,
with the lines of them all as a library for a program that reads spectra. What
is on show can be saved as a picture, a workbook or a CSV file, printed, and
sent as a link. Open another ENSDF release to switch database.

**Page:** [`ensdf.html`](../ensdf.html) · **On the web:** <https://kvotab.se/ensdf.html>

## Running it

`ensdf.html` stays at the top of the repository, so that its address on the
site does not change. It loads its own files from this folder and the site's
shared ones from `resources/` and `vendors/`. To run it from a copy of the
repository, serve the repository's top folder:

```sh
python3 resources/tests/serve.py 8000
```

and open <http://127.0.0.1:8000/ensdf.html>.

### Only this tool

To fetch this tool without the rest of the repository:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/kvotab/kvotab.github.io.git
cd kvotab.github.io
git sparse-checkout set ensdf resources vendors
```

That fetches this folder and the site's shared `resources/` and `vendors/`, with
the pages at the top of the repository but not the history (drop `--depth 1` to
have it). Serve it as above. The other pages come along, but each needs its own
folder.

## What is in this folder

| Path | What it is |
|---|---|
| `js/ensdf-parse.js` | the reader: ENSDF text to a summary of every nuclide and the details by mass number |
| `js/ensdf-core.js` | what the page knows about a nuclide, with no page in it: lookups, names, decay chains up and down, decay over time |
| `js/ensdf-scheme.js` | a decay data set put together as a scheme, with no page in it: its levels, the level each γ ray ends in, which of them a drawing takes, which come in one decay |
| `js/ensdf-coincidence.js` | how often two of its γ rays do, with the conversion of what lies between them reckoned in, and where the database lacks what that takes |
| `js/ensdf-lines.js` | finding nuclides by energy, with no page in it: which lines of a database are listed, what is typed read as energies, which nuclides have a line at each, what a long-lived nuclide carries; and all the lines of one nuclide, for the Radiation tab's chart |
| `js/ensdf-peaks.js` | the nuclides behind the peaks of a whole spectrum: a list of peaks read, and shared out among nuclides one after the other |
| `js/ensdf-select.js` | the nuclides of a half-life and a way of decay, and what differs between two sources, whose isomers it pairs; and what Radionuclide Decay Chains and Dose Coefficients call a state, for the links to them |
| `js/ensdf-library.js` | the reader's own list: what each nuclide on it comes to, and every line of them all |
| `js/ensdf-derive.js` | what follows from the values of a database: Q(ε), Q(2β⁻), Q(β⁻n), S(2n) and S(2p), the heat of a gram, the half-life a way of decay would have by itself, how much energy fission gives; and which Q-values and separation energies cannot be right, as those of the neighbouring nuclides show |
| `js/ensdf-trends.js` | one quantity along the isotopes, isotones or isobars of a nuclide: each value and how sure it is, the lines beside, the full shells and the axis |
| `js/ensdf-units.js` | numbers, amounts with their units, and dates, as a reader types them |
| `js/ensdf-amounts.js` | what the Inventory tab asks besides: several nuclides as one chain, a pasted list of them, a time as typed, when a value is reached or greatest, and what an amount was on an earlier day |
| `js/ensdf-settings.js` | every setting of the page once: its values, what is kept of it for the next visit, and what it is called in an address (`ensdf.html#137Cs;view=scheme;tab=radiation`) |
| `js/ensdf-suggest.js` | what a name being typed into the search may come to, likeliest first |
| `js/ensdf-cite.js` | how an evaluation, and the database, is cited |
| `js/ensdf-chart.js`, `js/ensdf-chain.js`, `js/ensdf-scheme-svg.js`, `js/ensdf-spectrum.js`, `js/ensdf-inventory.js`, `js/ensdf-trends-svg.js`, `js/ensdf-dom.js` | the drawings: the chart of nuclides, the decay-chain chart, the decay scheme, a nuclide's lines, the inventory over time, a quantity from nuclide to nuclide, and what they share |
| `js/ensdf-ui*.js` | the page, in files that share one object (`ensdf-ui-core.js` lists them) |
| `js/ensdf-open.js`, `js/ensdf-worker.js` | opening an ENSDF release or file of your own, held in a worker |
| `js/ensdf-sources.js`, `js/ensdf-menu.js` | the releases on the site, those opened and NNDC's archive, and the menu that offers them |
| `data/261207/`, `data/260901/` | the 2026-12-07 release of ENSDF, which the page opens, and the 2026-09-01 one, each as the page reads it: a summary, a file for each mass number, and `lines.js`, their γ rays and α particles with an intensity per 100 decays (1.2 MB, read when nuclides are first looked for by energy) |
| `data/releases.js`, `data/nndc.js` | the releases on the site, and the list of NNDC's archive (file names and links only) |
| `scripts/gen-ensdf.mjs` | builds `data/<release>/` from a release zip as NNDC publishes it; `--lines <release>` writes `lines.js` again from the files of each mass number. After a new release, `tests/test-select.js` says which names in `js/ensdf-select.js` it changes |
| `scripts/gen-ensdf-archive.mjs` | writes `data/nndc.js` from NNDC's archive index; with `--check` it writes nothing and says what NNDC has that the site has not |
| `css/ensdf.css` | the page's layout |
| `tests/` | the tests |

Radiation is kept under the state that gives it off, and every decay data set
that lists any is shown: in the 2026-12-07 release 4,026 of 4,237, fission
apart; the other 211 list none. `finish()` in `js/ensdf-parse.js` gives each
its state, by the energy the data set has for its parent, or, where the adopted
levels have it at another (`113RU B- DECAY (0.51 S)`), by its half-life and
spin.

Of those of the 2026-09-01 release 126 are not of one of a nuclide's listed
states by itself. 62 were measured on two or three isomers together
(`108IN EC DECAY (58.0 M+39.6 M)`), 62 are of a level that the reader does not count as an isomer, which takes the
evaluators' mark or a microsecond (`43S IT DECAY (415 NS)`), and two are of
atoms stripped of electrons (`163DY[+66] B- DECAY (48 D)`). The Radiation tab
and the decay scheme offer these beside the state's own (`othersOf()` in
`js/ensdf-scheme.js`). Nothing is reckoned from them: not the branches, the
energy per decay or the chains, and Find nuclides leaves them out.

Which of a daughter's isomers the decays of a state end in, and the energy it
gives off per decay, are worked out from its decay data sets (`feedingOf()` and
`datasetEmission()` in `js/ensdf-parse.js`). Many leave something out, and that
is worked out from what they have. Of 3,582 data sets used in the 2026-09-01
release, 541 of them of isomeric transition, 290 give no feedings of excited
levels: `balancedFeedings()` finds them from the γ rays, from the top level
down. In 413 the feedings add up to more than all decays, and the upper limits among
them give way first. In 13 they are per 100 decays of the parent already,
though the `N` record would have them multiplied by the branching once more;
`feedingFactor()` tells these by the γ rays, which have a normalisation of
their own. A record with only the total of electron capture and positrons is
divided by the theory of allowed decay (`positronShare()`).

Each way of decay counts by its percentage in the adopted level, as in the
chains (`waysOf()`), and not by the branching of its data set. That is another
by more than a percentage point in 102 data sets: of another evaluation, or 1
where nobody has put in what it is. An upper limit, or a way that the adopted
level does not name, counts for no more than the other ways leave: for 11 data
sets nothing. A state whose adopted level names no way of decay takes it from
its own data set, with the mark 2 on that branch in the summary; 1 marks one
the reader assumes.

What rests on a limit is a limit too. `lifeSign()` and `turnedSign()` in
`js/ensdf-core.js` give the sign of a half-life in seconds, turned round where
the file has the width of a level, and that of what is divided by it; where two
limits pull opposite ways, as in the heat of a gram of 95Br, nothing is given.
In a chain a branch counts by `counts` and is drawn by `pct`: an upper limit
counts as far as the other branches leave room, and the one branch without a
percentage has what they leave. Of several data sets of one decay that have a
line in common, `once()` in `js/ensdf-lines.js` takes the one with the most
lines, and `annihilation()` no more than one positron for each decay.

An isomer that would share its label with another goes by the energy of its
level, 69Ge (397.96) or 124Sn (2325.01), so that every state has a name that
`findState()` leads back to it from: addresses, amounts and lists go by names.

A value of the file is shown as the file has it, also where it cannot be right:
`doubtful()` in `js/ensdf-derive.js` finds 52 Q-values and separation energies
in the 2026-12-07 release that those of the neighbouring nuclides contradict, and the
page says so beside each, leaves it grey on the chart and out of the Trends
tab's curves, and reckons nothing from it.

An energy that rests on found or scaled feedings is flagged (`emitx`), and so
is one that is too low, because a way of decay is left out or less than nine in
ten of the decays are accounted for: 430 states in the 2026-12-07 release. A state whose
data do not tell has none, nor has one whose decays are all fission.
`tests/test-parse.js` says how the energies agree with ICRP Publication 107 and
whether a state gives off more than its decays have. It and the pages read
`data/`, which a change to the reader leaves as it is until
`scripts/gen-ensdf.mjs` is run again.

What the page keeps, it keeps in the reader's browser: the databases opened
from files in IndexedDB (`kvot-ensdf`, which Radionuclide Decay Chains and Dose
Coefficients read and write too), the settings and the amounts of the Inventory
tab in `localStorage`. Nothing typed or opened is sent anywhere.

Radionuclide Decay Chains (`rdc.html`), Canister Inventory and Dose
Coefficients read ENSDF through the scripts in `js/` as well. The data of ICRP
Publication 107 that Find nuclides compares with are the site's own copy,
`resources/js/rndecaydata.js`.

## A new release

NNDC lets no other site's page read its archive, so the list of it is a copy,
and nothing comes by itself. On the 12th of each month
`.github/workflows/ensdf-releases.yml` in kvotab/kvotab.github.io compares the
two on GitHub and opens an issue there, once, when NNDC has something that the
site has not. With the release's zip from
<https://www.nndc.bnl.gov/ensdfarchivals/>:

```sh
node ensdf/scripts/gen-ensdf-archive.mjs                 # the list of the archive
node ensdf/scripts/gen-ensdf.mjs ensdf_YYMMDD.zip        # the release, which the pages open from then on
node dose_coefficients/scripts/gen-dose-ensdf.mjs ensdf_YYMMDD.zip dose_coefficients/data/ensdf/YYMMDD --page
```

The older releases stay in the menus, so that links that name them go on
working. The tests name counts and nuclides of the release:
[tests/README.md](tests/README.md) says which, and `ensdf.html` names it by its
date.

## Tests

```sh
node ensdf/tests/test-parse.js          # the reader, the chains and the release on the site
node ensdf/tests/test-derive.js         # what follows from the values, and which of them cannot be right
node ensdf/tests/test-trends.js         # a quantity along isotopes, isotones or isobars
node ensdf/tests/test-scheme.js         # decay schemes, the lines of a nuclide, how the data are cited
node ensdf/tests/test-coincidence.js    # which γ rays come in one decay, and how often: by hand, by dice, over the release
node ensdf/tests/test-find.js           # nuclides by energy and by a whole spectrum, a list of one's own, the search's suggestions
node ensdf/tests/test-select.js         # nuclides by half-life and decay, and by what differs from another source
node ensdf/tests/test-amounts.js        # amounts, dates and times as typed, and several nuclides through time
node ensdf/tests/test-settings.js       # the settings, what is kept of them, and the page's addresses
node ensdf/tests/test-open.js           # files opened: zips, damaged and foreign ones, what is kept
node ensdf/tests/test-help.js           # the Help: what it says against the data, its links, its words
node ensdf/tests/test-page.js           # the page's markup, its addresses to other files and their stamps
node ensdf/tests/test-ui-files.js       # the page script's files against the rules they share
python3 ensdf/tests/test-ui.py          # needs a server and a headless Chrome
python3 ensdf/tests/test-ui-finding.py  # the same: the search, Find nuclides, the legend, the typed time, the panel
python3 ensdf/tests/test-ui-decay.py    # the same: the decay scheme, the Radiation and Trends tabs, where the data are from
python3 ensdf/tests/test-ui-page.py     # the same: what is saved, printed and copied, the Help, slow and missing files, the keyboard
```

[tests/README.md](tests/README.md) says what each test checks and against what,
and how to start the server and the headless Chrome that the browser tests
drive.

## Licence

Kvot AB's code in this folder is under the MIT licence: see [LICENSE](LICENSE).
The data in `data/` are built from ENSDF, maintained by the National Nuclear
Data Center, Brookhaven National Laboratory, for the international Nuclear
Structure and Decay Data network (<https://www.nndc.bnl.gov/ensdf/>).
Everything the site uses from others is listed in
[THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
