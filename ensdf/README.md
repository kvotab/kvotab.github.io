# Chart of Nuclides

An interactive chart of nuclides drawn from the Evaluated Nuclear Structure
Data File (ENSDF): half-lives, decay modes, Q-values, level schemes and decay
radiation for every nuclide, and the whole decay chain from any radionuclide.
The Decay scheme view draws how one decays, level by level, with the γ rays
between the levels, and the Radiation tab draws its lines, by itself or with
its short-lived daughters. The Find nuclides view turns the data round: it
lists the nuclides that give off a γ ray or an α particle of an energy typed,
those of a half-life and a way of decay, and those whose data differ from ICRP
Publication 107 or another release. Open another ENSDF release to switch
database.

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
| `js/ensdf-lines.js` | finding nuclides by energy, with no page in it: which lines of a database are listed, what is typed read as energies, which nuclides have a line at each, what a long-lived nuclide carries; and all the lines of one nuclide, for the Radiation tab's chart |
| `js/ensdf-select.js` | the same for the view's other two lists: the nuclides of a half-life and a way of decay, and what differs between two sources, whose isomers it pairs; and what Radionuclide Decay Chains and Dose Coefficients call a state, for the links to them |
| `js/ensdf-suggest.js` | what a name being typed into the search may come to, likeliest first |
| `js/ensdf-cite.js` | how an evaluation, and the database, is cited |
| `js/ensdf-chart.js`, `js/ensdf-chain.js`, `js/ensdf-scheme-svg.js`, `js/ensdf-spectrum.js`, `js/ensdf-inventory.js`, `js/ensdf-dom.js` | the drawings: the chart of nuclides, the decay-chain chart, the decay scheme, a nuclide's lines, the inventory over time, and what they share |
| `js/ensdf-ui*.js` | the page, in files that share one object (`ensdf-ui-core.js` lists them) |
| `js/ensdf-open.js`, `js/ensdf-worker.js` | opening an ENSDF release or file of your own, held in a worker |
| `js/ensdf-sources.js`, `js/ensdf-menu.js` | the releases on the site, those opened and NNDC's archive, and the menu that offers them |
| `data/260901/` | the 2026-09-01 release of ENSDF, as the page reads it: a summary, a file for each mass number, and `lines.js`, their γ rays and α particles with an intensity per 100 decays (1.2 MB, read when nuclides are first looked for by energy) |
| `data/releases.js`, `data/nndc.js` | the releases on the site, and the list of NNDC's archive (file names and links only) |
| `scripts/gen-ensdf.mjs` | builds `data/<release>/` from a release zip as NNDC publishes it; `--lines <release>` writes `lines.js` again from the files of each mass number. After a new release, `tests/test-select.js` says which names in `js/ensdf-select.js` it changes |
| `scripts/gen-ensdf-archive.mjs` | writes `data/nndc.js` from NNDC's archive index |
| `css/ensdf.css` | the page's layout |
| `tests/` | the tests |

Radiation is kept under the state that gives it off, and every decay data set
that lists any is shown: in the 2026-09-01 release 4,021 of 4,232, fission
apart; the other 211 list none. `finish()` in `js/ensdf-parse.js` gives each
its state, by the energy the data set has for its parent, or, where the adopted
levels have it at another (`113RU B- DECAY (0.51 S)`), by its half-life and
spin.

126 of them are not of one of a nuclide's listed states by itself. 62 were
measured on two or three isomers together (`108IN EC DECAY (58.0 M+39.6 M)`),
62 are of a level that the reader does not count as an isomer, which takes the
evaluators' mark or a microsecond (`43S IT DECAY (415 NS)`), and two are of
atoms stripped of electrons (`163DY[+66] B- DECAY (48 D)`). The Radiation tab
and the decay scheme offer these beside the state's own (`othersOf()` in
`js/ensdf-scheme.js`). Nothing is reckoned from them: not the branches, the
energy per decay or the chains, and Find nuclides leaves them out.

Which of a daughter's isomers the decays of a state end in, and the energy it
gives off per decay, are worked out from its decay data sets (`feedingOf()` and
`datasetEmission()` in `js/ensdf-parse.js`). Many leave something out, and that
is worked out from what they have. Of 3,582 data sets used, 541 of them of
isomeric transition, 290 give no feedings of excited levels:
`balancedFeedings()` finds them from the γ rays, from the top level down. In
413 the feedings add up to more than all decays, and the upper limits among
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

An energy that rests on found or scaled feedings is flagged (`emitx`), and so
is one that is too low, because a way of decay is left out or less than nine in
ten of the decays are accounted for: 431 states in this release. A state whose
data do not tell has none, nor has one whose decays are all fission.
`tests/test-parse.js` says how the energies agree with ICRP Publication 107 and
whether a state gives off more than its decays have. It and the pages read
`data/`, which a change to the reader leaves as it is until
`scripts/gen-ensdf.mjs` is run again.

Radionuclide Decay Chains (`rdc.html`), Canister Inventory and Dose
Coefficients read ENSDF through the scripts in `js/` as well. The data of ICRP
Publication 107 that Find nuclides compares with are the site's own copy,
`resources/js/rndecaydata.js`.

## Tests

```sh
node ensdf/tests/test-parse.js          # the reader, the chains and the release on the site
node ensdf/tests/test-scheme.js         # decay schemes, the lines of a nuclide, how the data are cited
node ensdf/tests/test-find.js           # nuclides by energy, and the search's suggestions
node ensdf/tests/test-select.js         # nuclides by half-life and decay, and by what differs from another source
node ensdf/tests/test-ui-files.js       # the page script's files against the rules they share
python3 ensdf/tests/test-ui.py          # needs a server and a headless Chrome
python3 ensdf/tests/test-ui-finding.py  # the same: the search, Find nuclides, the legend, the typed time, the CSVs
python3 ensdf/tests/test-ui-decay.py    # the same: the decay scheme, the Radiation tab, where the data are from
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
