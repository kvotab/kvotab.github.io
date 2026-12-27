# Tests for ensdf.html

Seventeen suites. Thirteen need only Node; the four that drive the page need a
server and headless Chrome. Each prints a line for every check, `ok` or `FAIL`
with what it got, and at its end how many passed; its exit status is 0 when all
did.

| Suite | What it checks |
|---|---|
| `test-parse.js` | the reader, the chains and the release on the site |
| `test-derive.js` | what follows from the values of a release, and which of them cannot be right |
| `test-trends.js` | a quantity along isotopes, isotones or isobars |
| `test-scheme.js` | decay schemes, the lines of a nuclide, how the data are cited |
| `test-coincidence.js` | which γ rays of a decay come together, and how often |
| `test-find.js` | nuclides by energy, by a whole spectrum and by name, and the reader's own list |
| `test-select.js` | nuclides by half-life and decay, and by what differs from another source |
| `test-amounts.js` | several nuclides through time, and the times and lists a reader types |
| `test-settings.js` | amounts and dates as typed, the settings kept, the page's addresses |
| `test-open.js` | files opened |
| `test-help.js` | the Help, against the release and the page |
| `test-page.js` | the page's markup, stylesheet and scripts against one another |
| `test-ui-files.js` | the page script's files against the rules they share |
| `test-ui.py` | in a browser: the chart, the chain, the Inventory tab, databases, layout |
| `test-ui-finding.py` | in a browser: the search, Find nuclides, the legend, the panel's figures |
| `test-ui-decay.py` | in a browser: the decay scheme, the Radiation and Trends tabs, where the data are from |
| `test-ui-page.py` | in a browser: what is saved, copied and printed, the Help, slow and missing files, addresses, the keyboard |

**After a new release** (`ensdf/scripts/gen-ensdf.mjs`): `test-parse.js
--every-setting`, `test-derive.js`, `test-trends.js`, `test-select.js`,
`test-find.js` and `test-help.js`. What fails there and is no fault says which name, count or
sentence the release has changed. The browser suites name nuclides and energies
of the release on the site as well.

## The reader, the chains and the release on the site

    node ensdf/tests/test-parse.js

Four parts:

1. **Fields**, each against what the ENSDF manual says the record means:
   NUCIDs (including `NN` for the neutron and `Z - 100` above Z = 109),
   uncertainties in the last-digit convention, half-lives and widths, level
   energies with an unknown offset (`0+X`, `SN+120`), continuation fields and
   decay modes (`%EC+%B+`, `%B- EQ`, `%A<1E-4`, `%SF=?`), where each mode
   takes the nucleus, how delayed modes come out of the β or ε branch, XREF,
   and whether two spins can be the same (`(7/2+)` and `7/2+,9/2+`).
2. **A hand-made data set** in which a picosecond level sits 0.4 keV from an
   isomer: the XREF keeps it from being taken for the isomer (the 212Pb/212Bi
   case), and when the XREF does name it the cascade shares the feeding by
   transition intensity (85 %). And a nuclide with two isomers, to see which
   state a decay data set is taken to be of: the one at its parent record's
   energy, or the one its spin and half-life fit, two that have changed places
   told apart by them; of neither for one measured on two states together, for
   a level that is not among the states or for atoms stripped of electrons,
   each of which says what it is of; under both nuclides for fission measured
   on two at once. And γ-ray intensities that are relative only to the others
   from the same level, where the `PN` record says so and the numbers agree.
   And small data sets that each leave out something the energy per decay
   needs, against energies worked out by hand: feedings of the levels, with
   intensities per decay or only relative, a level whose one γ ray has none,
   and rays placed nowhere; feedings of more than all decays, upper limits
   among them or not, and of fewer, which marks the energy as too low; feedings
   per 100 decays of the nuclide where the normalisation is for those of the
   branch, told by the γ rays; what comes down to an isomer, and what goes to
   the ground state unseen; positrons given only together with electron capture
   (11C, 18F, 68Ga, 64Cu and 89Zr as measured, to 0.02); a Q-value in MeV; the
   ways of decay of a state whose adopted level names none; and how large a
   part of the decays each way counts as, where the data set has another
   branching than the adopted level, or 1, where the percentages come to more
   than all decays, where one is a limit, and where an isomer has two ways out.
   And Q-values whose record goes on in a second, numbered 1.
3. **`fixture/ensdf.003`**, A = 3 from the 2026-09-01 release, read end to end.
4. **The release under `ensdf/data/`**: the isomer feedings that are
   well known (234Th → 234mPa 99.85 %, 99Mo → 99mTc 87.6 %, 137Cs → 137mBa
   94.7 %, 239Pu → 235mU 99.9 %), 212Pb not feeding the 25-minute 212Bi
   isomer, whole chains ending where they must, the page's names for
   nuclides, the half-life filter (a member under the threshold -- nuclide or
   isomer, or isomers alone -- is left out and the chain goes straight on by
   every branch it has; what goes through an isomer's IT joins the arrow to
   the same nuclide, anything else is an arrow "via" what it jumped over: at
   1 h 137Cs → 137Ba is one arrow of 100 %, 94.7 % of it through 137mBa, and
   234Th → 234U 99.69 % via 234mPa; at 1 y 238U → 234U via 234Th and 234mPa,
   226Ra → 210Pb via 222Rn … 214Po, 210Pb → 206Pb via 210Bi and 210Po, no
   member but the start under a year, the start kept however short it lives,
   a branch with no percentage on the way leaving the known part (131In →
   131Sn at least 96.8 %), and every chain at 1000 y built in under 5 s of the
   processor's own time),
   the parents (the direct ones of 226Ra and 234U, each with its share; none
   for 36Cl; the chain built going up -- 226Ac reaching 226Ra by its 17 %, its
   branch to 226Th not drawn, 238U to 234U via 234Th and 234mPa at 1 y, the
   short-lived parents with nothing drawn above them listed, no stable parent
   though 136Ce keeps a 2EC mode with no percentage, a cut-off chain with no
   member left hanging; going up and going down giving the same share and
   the same arrow for every pair of start and member, at three settings, and
   226Ra grown in from 230Th the same in both),
   the list of NNDC's archive in `nndc.js` (2004-03 to the release on this
   site, newest first, every part of a split release covering A = 1 on or
   saying what it lacks -- NNDC lists 2017-05-01 and 2021-07-01 without
   A = 1-99), the names opened files get (`ensdf_250101.zip`,
   `ensdf_120307_099.zip`, `ENSDF_0410_099.zip`) matching that list,
   a cross-check of every branch against the ICRP Publication
   107 data in `resources/js/rndecaydata.js` — at least 1460 of its 1508
   nuclides must agree (1468 do for the 2026-09-01 release: 1214 of the 1249
   that are radioactive there, and 254 of the 259 that are stable). The 35
   radionuclides that differ have the reasons the page's Help names, by the
   nuclides it names: a newer evaluation, another value taken by ICRP, no
   percentage in ENSDF, another state called the ground state, an isomer of a
   few seconds. And of the energy given off
   per decay (at least 1040 of about 1260 within 5 % in all, with isomers
   under a minute counted with their parents; 1049 are, and 1252 in their
   alpha energy), with 210Po, 60Co, 137Cs, 234mPa and 55Fe by name, and
   226Ra carrying 222Rn to 214Po in equilibrium at T½ >= 1 y; twelve
   short-lived states whose data sets leave out what feeds the levels, give too
   much of it or go another way than an isomer is taken for (238Pa, 194Bi,
   152Ho, 191mTl …), and 132Pr, whose energy is not known; five isomers whose
   feedings count once (117mIn, 131mTe, 145mGd …); nine states that go by their
   adopted percentages where their data sets have others (210Fr, 179Au, 271Sg
   …), and two whose alpha decay, an upper limit, counts for nothing (202Pb,
   278Bh); which energies are marked as too low (207Rn, 120mI, 169mRe …) and
   which are whole though one of their data sets is short (54Mn, 133mBa, 197mHg
   …); and no state at all giving off more than its decays have, nor more by
   alpha decay than its percentage of that, but for the 6 % that some alpha
   energies in the file are above Q. And every Q-value a number. Then the decay
   itself: Bateman's two-member chain (15.7214 Bq after 5 d, as rdc.html
   checks), equal half-lives (where Bateman's formula divides by zero), the
   238U chain in secular equilibrium after 10 My, and no atom lost over 10^10
   years. And the decays since t = 0 that the energies integrated over time are
   made of: N0 (1 − e^−λt) for one nuclide over 19 decades of λt, Bateman's
   integral for the daughter, equal half-lives, the activities and atoms of the
   238U chain the same to the last bit with the counting or without, 206Pb
   holding what its feeders' decays sent it, and every member of the 238U chain
   against its activity integrated by Simpson's rule.

With `--every-setting` the up-and-down comparison runs at all 55 settings the
page offers (20 s; 802 223 pairs and 1 137 404 arrows for the 2026-09-01
release).

Part 4 reads the committed data, so run it again after `ensdf/scripts/gen-ensdf.mjs`
installs a release.

## What follows from the values

    node ensdf/tests/test-derive.js

Four parts, of `ensdf-derive.js`:

1. **A made-up database whose nuclides have known masses**, so that each
   Q-value and separation energy, and each of those worked out from them, is
   known by another way. One value at a time is then spoilt as real files have
   them spoilt, by a decimal point astray or a sign turned round, and has to be
   the only one called doubtful.
2. **The release**: the misprints that are in it, by name, 52 of its 13,074
   values in all, and of stable nuclides only 105Pd's; and Q-values and
   separation energies as they have been published.
3. **Heat**, against the specific powers of the calorimetry of plutonium;
   partial half-lives, with the limits turned round; fission, and where the
   energy that is left out for it matters.
4. How a value worked out is written, with its uncertainty.

## A quantity along isotopes, isotones or isobars

    node ensdf/tests/test-trends.js

Three parts, of `ensdf-trends.js`:

1. **A value**, in a made-up database: the file's own figures, limits and
   estimates, stable nuclides, those worked out, and a value that cannot be
   right.
2. **A line**: which nuclides are on it and where along it, those beside it, its
   name and its full shells; and the axis, for energies and for half-lives.
3. **The release**: every quantity along every line there is, each value on its
   axis and with ticks enough to read it by; that each is the value which the
   chart is coloured by; and values as they have been published.

## Decay schemes, the lines of a nuclide, and how the data are cited

    node ensdf/tests/test-scheme.js

Four parts:

1. **`ensdf-scheme.js` on a made-up decay**: a level's energy as the file
   writes it (`8355734E-9`, `108+X`, `X+60.58`); the levels its records name,
   with what the adopted data know of them; the level each γ ray ends in, by
   its energy with the recoil of the nucleus reckoned in, by the daughter's
   adopted data where two levels fit or none does, and nowhere where nothing
   settles it; the rays that can come in one decay with another, which a level
   that lives a microsecond or more between them ends; how many rays and levels a drawing takes, with
   a way down from every level it reaches; which data sets are of electron
   capture and positrons together, whichever of the two they are called after;
   and the state a data set's name tells, by the half-life in it. And one data
   set of each kind that is not of one listed state by itself: the states it
   stands under, what is said of it, what a button and a file call it, and what
   energy there is for its decay; the level an isomeric transition leaves,
   where its data set has the state a few keV off or another level is nearer
   than the state is; and a drawing of the lowest levels, where the
   intensities do not tell which γ rays are the strongest.
2. **The same on the release under `ensdf/data/`**: every decay data set but
   those of fission is a scheme; of those that are of one state, the name alone
   tells which in ninety-nine of a hundred; of the γ rays the evaluators
   place, at most a quarter of a per cent find no final level; of those that
   are in the daughter's adopted data as well, not one in two thousand ends in
   another level than there (the rays of 233U to the ground state of 229Th and
   to its isomer at 8 eV among them); none ends above the level it leaves, and
   no level is drawn that has a way down and is not given one; no drawing left
   to itself has more than 28 γ rays; the level an isomeric transition leaves
   has the spin of the state it is of. Every data set that lists radiation
   stands under a state of its nuclide, those of one state each by a name of
   its own, and what is said of it is a whole sentence. 60Co, 137Cs and 40K by
   hand, and 108In (measured together with its isomer), 206Pb (a level at
   4027 keV), 163Dy (atoms without electrons) and the 25-day isomer of 179Hf.
   And each data set is named as its state's branches are.
3. **`spectrum()` of `ensdf-lines.js`**, the lines the Radiation tab draws:
   those of a state by itself, and with the daughters that live less than a
   half-life, each at the share of the decays that passes through it (226Ra has
   the 609.3 keV of 214Bi at 45.44 %, 232Th the 2614.5 keV of 208Tl at 35.85),
   the 661.7 keV of 137Cs and its isomer told once, two photons of 511 keV for
   each positron, and what cannot be drawn counted; and those of one data set
   given in place of the state's own.
4. **`ensdf-cite.js`**: authors in the ways ENSDF writes them (all capitals,
   `McCutchan`, `S. -C. WU`, `et al.`, the marks for an address), where an
   evaluation was printed, and the database cited with its date.

## Which γ rays come together, and how often

    node ensdf/tests/test-coincidence.js

Four parts:

1. **`ensdf-coincidence.js` on a made-up decay** of four levels, each pair
   worked out by hand: by one way down or two, with the electrons that are
   given off in a ray's place; what a level that lives a microsecond or more
   ends; and what a file may leave out: a conversion coefficient, which makes a
   figure only about right where it is large enough to matter, and an intensity,
   which does not matter for the only way out of a level.
2. **Decays thrown by dice**: eight real ones, 152Eu, 133Ba, 214Bi and 166mHo
   among them, each 200,000 times, level by level, with dice for whether a
   transition gives its ray or an electron. The module knows nothing of this
   way, and every pair of 0.05 in 100 decays or more has to come as often as it
   says, within five standard deviations.
3. **Well-known decays of the release**: 60Co, 152Eu, 133Ba, 134Cs, 57Co and
   99Mo, whose 140.5 keV has no intensity in the file; and which rays are free
   of the others (137Cs, 57Co, 241Am).
4. **All of the release**: no pair comes more often than either of its rays, a
   ray is listed with those that a drawing leaves in full when it is pointed
   at, and none takes a noticeable time. The rule for where a missing
   conversion coefficient may matter is held against the 52,932 that are there.

## Nuclides by energy, by a spectrum and by name

    node ensdf/tests/test-find.js

Five parts:

1. **`ensdf-lines.js` on a made-up database** of four states: which lines are
   collected (not those of a data set with relative intensities only, of
   spontaneous fission or of no one state by itself, with no intensity, or with
   an intensity given as an upper limit; an intensity to four figures), the list made ready in the
   order of energy, what a reader types read as energies (`661,7`,
   `1173.2,1332.5`, `1173,2;1332,5`, the same energy twice, six at the most,
   what is no energy), and what is found: a line at each of several energies,
   the tolerance with its two edges, the least intensity, a half-life asked
   for, and the four orders with each turned round.
2. **The release under `ensdf/data/`**: `lines.js` is, to the character, what
   `collect()` makes of the files of each mass number (so run this after
   `gen-ensdf.mjs` installs a release); 661.7 keV finds 137mBa and 137Cs,
   1173.2 and 1332.5 keV 60Co, 1460.8 keV 40K, and 5485.6 keV of α 241Am.
   With a half-life asked for a nuclide has the lines of what it carries:
   226Ra the 609.3 and 351.9 keV of 214Bi and 214Pb at a year, 228Th the
   2614.5 keV of 208Tl at the 35.9 % of its decays that pass through 208Tl.
   A nuclide carries only as far as the next member that lives that long:
   at a year 238U has none of the radium lines, and 232Th not the 2614.5 keV
   line, which it has at 1000 years. The 661.657 keV photon is told once for
   137Cs, whose own data set has it, and not again as the line of the
   137mBa it carries.
3. **`ensdf-suggest.js`**: an element's isotopes with the stable first and
   then the longest lived, a name or the start of one in either spelling
   (caesium, cesium), the mass number first or last, the start of a mass
   number, a mass number alone, isomers (`tc99m`, `hf178m`, `178m2hf`), the
   neutron, the names some nuclides go by (tritium, radiocarbon, thoron),
   hyphens, blanks and capitals, the limit, and nothing for what is like no
   nuclide; and what the search field takes for an energy (`661.7`, `1.33 MeV`).
4. **`ensdf-peaks.js`**, the nuclides behind a whole spectrum: lists of peaks
   as typed, and as a program for spectra writes its table; on a made-up
   database of four nuclides which of them explain the peaks, in which order,
   and which peaks are left; the three examples of the view, a calibration
   source among them, of which every nuclide is found and no other; and the
   peaks that others account for: escapes, sums, 511 keV.
5. **`ensdf-library.js`**, the reader's own list: names as typed, the
   daughters counted with each nuclide, its activity, energy and heat, and
   every line of the list with the nuclide that gives it off.

## Nuclides by half-life and decay, and by what differs

    node ensdf/tests/test-select.js

Five parts, of `ensdf-select.js`:

1. **What a reader types**: a half-life and its unit (`5,3 h`, `2.1 My`, `3 µs`,
   `12 hours`, a number by itself in years, nothing, what is no time), how the
   page then writes it, and a list of elements (`Cs Ba`, `57-71`, and `N`,
   which is nitrogen and not the neutron).
2. **A made-up database and another beside it**: the states found by half-life,
   way of decay and its least share; the states of the two paired, an isomer
   by the energy of its level, and by its half-life in ICRP 107, which gives no
   levels, a ground state that is the isomer in the other, and one that is
   gone; and what is said to differ.
3. **The release under `ensdf/data/`**: the lists against counts made in
   another way; the release against itself, where nothing differs; and against
   ICRP Publication 107, each of whose 1,252 radionuclides has its state in it
   and 95 % of whose half-lives agree to 5 %.
4. **What the site's other two tools call a state**, which the panel links to
   them by. Dose Coefficients goes by ICRP 107, whose names are not always the
   chart's: 178m2Hf is its Hf-178m, the ground state of 134Pr its Pr-134m, and
   252Es is not in it. The names that differ and the states it does not have
   stand in `ensdf-select.js`, worked out here from the two sources; where a new
   release changes them, the check that fails says what to write. Every link to
   Radionuclide Decay Chains names a state that page has, by its own list
   (`rdc/js/rdc-ensdf.js`; skipped, and said to be, where that is not there,
   as when only this tool was fetched).
5. **The addresses `ensdf-ui-lists.js` has for the worker and for ICRP 107**
   are, stamps and all, those `ensdf-sources.js` and `rdc.html` load them by.

## Several nuclides through time

    node ensdf/tests/test-amounts.js

Of `ensdf-amounts.js` and the parts of `ensdf-units.js` it uses, on the release:
a time as typed (`2857 d`, `1.5 y`, a number in the unit chosen); a list pasted
from a certificate or a sheet; several nuclides as one chain, whose values are
the sum of each by itself; when a value is reached and when it is greatest; and
what an amount was on an earlier day, with where that cannot be known any more.
The numbers it goes by are worked out from the half-lives by the formula that
stands beside each, never with the code they judge.

## Amounts as typed, settings and addresses

    node ensdf/tests/test-settings.js

Three parts:

1. **`ensdf-units.js`**: every unit offered, what is refused and in which words,
   the atoms in an amount and back, against published specific activities, and
   dates, on a computer set to a place with summer time.
2. **What is kept** (`ensdf-settings.js`): a setting is read back only in a value
   it may have, two open tabs do not put back each other's settings, and the
   amounts of up to 300 chains are kept.
3. **Addresses**: written and read back, every setting by itself, a whole link
   whose silence means the value from the start, and addresses that come from
   anywhere.

## Files opened

    node ensdf/tests/test-open.js

`ensdf-open.js`, which the page's worker runs, on files made of the fixture's
text: zip and gzip, damaged in every way a download is, locked, and files that
are something else; several together, of which some can be read; three
hundred zips damaged at a place taken by chance, none of which may be read as if
it were whole; and a reading that is stopped.

## What the Help says is so

    node ensdf/tests/test-help.js

The Help stands in `ensdf.html` itself. Its subjects and what leads to them; how
it is written; each figure in it, worked out from the release with the page's
own modules and looked for in the sentence where it stands, with the right one
said where it is not there; and each button, menu, message and limit it names.
So a change of a button's name, or a new release, says by itself what has to be
written anew. The comparison with ICRP that the Help tells of is held to its
words in `test-parse.js`.

## The page's markup, stylesheet and scripts

    node --expose-internals ensdf/tests/test-page.js

Read, not run: a name that nothing declares, an id that is nowhere, an action
nobody registers or a class without a rule shows itself in a browser only when
somebody comes to that part. And each file has one `?v=` stamp wherever it is
asked for, in the pages and in the scripts. The parser is acorn, or the copy
inside Node, which `--expose-internals` gives: without either, the part that
reads the scripts says that it is left out.

## The page's files keep to their rules

    node ensdf/tests/test-ui-files.js

The page script is twenty files, `ensdf-ui-core.js` to `ensdf-ui.js`, that
share one object, `EnsdfUI`, as rtm.html's do; `ensdf-ui-core.js` lists them
and the rules they keep. The files are read, not run, and checked by
`../../resources/tests/ui-files.js`, the checks rtm.html's files are held to (its README says
what each is): loaded once each, stamped, in the order listed; what a file
takes from another at its top given by that file, loaded before it; what it
reads as `ui.name` given by a later one and read only inside a function;
nothing taken, given or declared that nothing uses; no name used that is
neither the file's own nor taken, but the language's, the browser's and
those of the page's other scripts, which this test lists; and each `nz:`
action in the markup registered by one file.

## In a browser

Start the server and the browser as in `../../rb/tests/README.md`
(`python3 resources/tests/serve.py 8765` in the repository root, and
Chrome with `--remote-debugging-port=9222`), then

    python3 ensdf/tests/test-ui.py                          every part
    python3 ensdf/tests/test-ui-finding.py energy legend    the parts named
    python3 ensdf/tests/test-ui-page.py --jobs 4            four side by side

Where those ports are taken (another session testing at the same time), start
the two on others and say which:

    SITE_HTTP_PORT=8857 SITE_CDP_PORT=9357 python3 ensdf/tests/test-ui.py

Each part has a tab and a storage of its own, with real keys and a real mouse, so
the parts do not depend on each other, and a remembered setting or database of
one does not reach another. They wait for what they ask about, not for a time.
`cdp.py` is the driver of all four, with what they share.

### `test-ui.py`

- **start**: the release, the toolbar and the legend; the tab's icon, drawn in
  the kvot mark's three tones; a nuclide by address, by search, by a click on the
  chart and by the arrow keys; a decay that ENSDF does not give, marked, with why
  (72mGa, 235Ac, 68mCu); the hover card, whose superscripts are raised and not
  Unicode characters, which IBM Plex Sans has only some of; the colourings.
- **chain**: the 238U chain with the branches of 0.001 % or more and with all of
  them; no label on a box or another label, no straight arrow through a box; the
  half-life settings, with the arrows that jump over what is left out (238U at
  1 y, 137Cs at 1 h); the crowded 101Br; a share that is only a lower bound
  (131In); the drawing by the keyboard.
- **series**: the chain as Radionuclide Decay Chains draws it: circles, their
  places, labels, and the Inventory's levels in them.
- **zoom**: a drawing opens whole; the buttons, the keys, a pinch, a drag, which
  picks nothing, and a click with a pixel of play, which does; the scroll bars.
- **layout**: which settings stand where; one line of toolbar where there is
  room, two at the most; the tab rows of the view and of the panel ending at one
  line; the panel's edge by the arrow keys, and folded away.
- **inventory**: the chain over time, the boxes filled as buckets, 1 g of 226Ra,
  a time pointed at, Run through, energies integrated over time, the CSV.
- **amounts**: an amount typed a key at a time, with pauses longer than the page
  waits before it works the inventory out again, stays as typed in the same
  field; a unit picked before the amount; every value, half-life and name of the
  release fits its column, measured to the fraction of a pixel.
- **mixture**: several nuclides as one inventory: put in one by one or pasted,
  one taken out and brought back by Undo, the values of the parts added up;
- **when**: when a value is reached, a date for the amounts and the values on
  another day, limits, and what is said of little that is left of much;
- **parents**: the chain going up (226Ra, 206Pb, 36Cl), "Start the chain here"
  and "End the chain here", and the inventory of parents.
- **back**: Back and Forward, by the toolbar's button and the browser's.
- **databases**: NNDC's archive in the menu and the box that leads to it; a zip
  opened, kept over a reload, listed, forgotten; and one the browser does not
  keep.
- **window**: the full window, the theme, and no view wider than a phone.

### `test-ui-finding.py`

- **search**: the list under the field by the keys and the mouse, a name only
  begun, a mass number alone, isomers, `/`, and a phone.
- **names**: the names some nuclides go by, energies typed in the search field,
  and what is said of a name that is not there.
- **energy**, **marked**, **kept**: nuclides by the energy of a line: what is
  typed, never rewritten; several energies; the ±, the intensity, the half-life
  with its lines marked "via"; the order; the files; Show on chart; what a reload
  and a link keep.
- **gathered**: the release with its file of lines blocked: the view says so and
  offers the 297 files it was taken from. With one of those blocked too there is
  no list that is short of its lines. And a database that was opened.
- **lives**, **diffs**, **others**: by half-life, element and decay; against
  ICRP 107, whose file is blocked and then let through; and against databases
  that were opened, one of them changed and opened again under its name.
- **peaks**: a whole spectrum: a calibration source, the natural background, a
  pasted table, and what is said of the peaks that nothing explains.
- **own**: the reader's own list, side by side and as a library, taken off and
  put back, and in a link, which leaves the list of who opens it alone.
- **legend**: a class pointed at and held, on the chart's pixels.
- **times**: a time typed over the Inventory's table, with values worked for that
  time (226Ra at 1234 y is 0.586 of what it was, where the nearest time drawn
  has 0.585).
- **panel**: specific activity, energy per decay and heat, and the files of the
  panel's tabs.
- **light**, **dark**, **narrow**: every text at 4.5 to 1 or more against what is
  under it, and nothing to scroll sideways from 1024 to 320 px.

### `test-ui-decay.py`

- **scheme**: 60Co, 40K, 152Eu and 252Cf as drawn, a γ ray and a level pointed
  at and kept, how many of the rays are drawn and what is said of the rest, a
  nuclide with nothing to draw, the files.
- **together**: the table under the scheme: 60Co's, and 152Eu's by one decay and by
  both, all of it, its order and what is left of it with a ray picked out; what it
  says of 137Cs, 99Mo, 241Am and 108In; its own table in the files; and on a phone.
- **radiation**: the chart of the lines, one picked and looked up, a part dragged
  over, the daughters by their colours (226Ra), positrons and end points worked
  out, no text on another in six nuclides, the 8 eV isomer of 229Th; and files
  that do not arrive: said, with a way to ask again, and not taken for a nuclide
  with no data.
- **others**: data sets that are not of the nuclide by itself: 108In and its
  isomer measured together, 118Cs, 187Tl, a level of 206Pb, 215Fr, the bare nuclei
  of 163Dy, 113mRu, 146Er, the fission of 252Cf, 58Ni.
- **sources**: how the data are cited; the links to the site's other pages, each
  by the name it has there and only where it is there, and to NNDC; the Data sets
  tab.
- **trends**: a quantity along isotopes, isotones and isobars: the marks, the
  curve and its gaps, the axis, the words under it, the table, the card at the
  pointer, a value that cannot be right, and a nuclide or a line without one.
- **steps**: a mark or a name pressed, the arrow keys, those beside, what a screen
  reader is told; the ways to the tab, its settings kept and in the address, and
  its files.
- **looks**: the tab in both themes, no name in a chart on another or on a mark,
  under a finger, and at every width that the panel can have.
- **small**: the colours in both themes, five widths of window, and what is saved
  on a phone, with all its words inside the picture.

### `test-ui-page.py`

- **files**: every Save menu, by the mouse and the keys; the pictures, the same in
  both themes, with their typeface in them; a workbook, read by its XML; the CSV;
  and a library that does not come.
- **copied**: a link, a table and a picture on the clipboard (a stand-in for the
  browser's), and a browser that does not let the page copy.
- **paper**: the page as paper sees it, between `beforeprint` and `afterprint`,
  and the sheets of a PDF counted.
- **help**, **report**: the Help's search and subjects, and the report of a
  problem, of which nothing is sent.
- **waiting**: requests held or refused: no answer, a slow one, none until the
  reader asks again, no connection, a script that is missing, and a nuclide whose
  file is late.
- **address**: what an address brings, for that visit only, and one that makes no
  sense.
- **keys**, **marks**, **led**: the skip links, the rows of tabs, the one-key
  commands; whatever can have the keyboard marked by a line of three times the
  contrast, in the drawings too; and every button and link of eight places
  pressed, none of which may leave the keyboard nowhere.
- **fields**: what is said of a text that cannot be read, on the line the field
  points to.
- **named**: ids, references, table headings, and the browser's own accessibility
  tree, in which every control has a name.

### What the tests rely on

- The chart is a canvas, so what is drawn faint is read from its pixels:
  `ENSDFPage.chart.fit()` and `centreOn(z, a, 20)` put a nuclide's cell, 20 px
  wide and so without a label, at the middle of the canvas, and the pixel
  there is compared with the same pixel before anything was picked out. The
  part first checks that the pixels read are the legend's colours for those
  nuclides. The rings are told by counting the pixels that differ between
  the canvas with them and without. Chrome draws a canvas by other means once
  its pixels have been read back a few times, and the two do not smooth an
  edge alike, so the canvas is first read four times and drawn again: a
  browser started fresh otherwise gives 400 pixels of difference between the
  rings and the same rings put back.
- A file the page saves is caught by a stand-in for the link's click, which
  keeps the bytes: the byte order mark is looked for in the bytes, since
  reading them as text takes it away.
- A page is loaded by way of `about:blank`: an address that differs only
  after the `#` does not load the page again, and the part would go on in the
  page as the part before left it.
- `serve.py` answers each request on a connection of its own, and a run of
  a suite makes thousands. On a machine where other test runs do the same,
  one is now and then not taken up (`net::ERR_CONNECTION_TIMED_OUT`), and the
  page stands without one of its files. The test then loads that page once
  more and prints a line saying so; a file that fails twice is reported as the
  error it is.
- A finger is `Emulation.setTouchEmulationEnabled`, which is what makes
  `(pointer: coarse)` match.

### In Safari's engine and in Firefox

`../../pylab/tests/webkit.py` and `firefox.py` take Chrome's place on its port,
and the four suites run in them as they are:

    python3 pylab/tests/webkit.py 9331 --bars always &
    SITE_CDP_PORT=9331 python3 ensdf/tests/test-ui-page.py --jobs 4

What needs a request held or refused is left out there by `test-ui-page.py`,
which asks `page.holds()`. The other suites do not ask, and some of their checks
fail there for what the stand-ins lack and not the page: those of files that do
not arrive (58Ni, 152Eu, Levels, **gathered**, **diffs**); in Safari's engine
those of a touch screen, of the keyboard on a button pressed by the mouse, which
Safari does not give it, and of pixels counted, of which it has four for one;
in Firefox those of scroll bars that take room, unless it is started with
`--bars always`, and of texts in the chart touching, as it measures a text's box
taller than Chrome does.
