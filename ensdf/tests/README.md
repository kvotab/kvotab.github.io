# Tests for ensdf.html

Eight suites. Five need only Node; the three that drive the page need a server
and headless Chrome.

## The reader, the chains and the release on the site

    node ensdf/tests/test-parse.js

219 checks in four parts:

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
   131Sn at least 96.8 %), and every chain at 1000 y built in under 5 s),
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
   107 data in `resources/js/rndecaydata.js` — at least 1460 of the 1508
   nuclides must agree (1468 do for the 2026-09-01 release; the rest are
   evaluations that have moved on since 2008) — and of the energy given off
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
page offers (about 12 s; 802 223 pairs and 1 137 404 arrows for the 2026-09-01
release), which is what the About tab says was checked.

Part 4 reads the committed data, so run it again after `ensdf/scripts/gen-ensdf.mjs`
installs a release.

## Decay schemes, the lines of a nuclide, and how the data are cited

    node ensdf/tests/test-scheme.js

120 checks in four parts:

1. **`ensdf-scheme.js` on a made-up decay**: a level's energy as the file
   writes it (`8355734E-9`, `108+X`, `X+60.58`); the levels its records name,
   with what the adopted data know of them; the level each γ ray ends in, by
   its energy with the recoil of the nucleus reckoned in, by the daughter's
   adopted data where two levels fit or none does, and nowhere where nothing
   settles it; the rays that can come in one decay with another, which an
   isomer between them ends; how many rays and levels a drawing takes, with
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

## Nuclides by half-life and decay, and by what differs

    node ensdf/tests/test-select.js

69 checks in five parts, of `ensdf-select.js`:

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

## Nuclides by energy, and the search's suggestions

    node ensdf/tests/test-find.js

83 checks in three parts, of the two files that hold the rules with no page
in them:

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
   neutron, hyphens, blanks and capitals, the limit, and nothing for what is
   like no nuclide.

## The page's files keep to their rules

    node ensdf/tests/test-ui-files.js

The page script is ten files, `ensdf-ui-core.js` to `ensdf-ui.js`, that
share one object, `EnsdfUI`, as rtm.html's do; `ensdf-ui-core.js` lists them
and the rules they keep. The files are read, not run, and checked by
`../../resources/tests/ui-files.js`, the checks rtm.html's files are held to (its README says
what each is): loaded once each, stamped, in the order listed; what a file
takes from another at its top given by that file, loaded before it; what it
reads as `ui.name` given by a later one and read only inside a function;
nothing taken, given or declared that nothing uses; no name used that is
neither the file's own nor taken, but the language's, the browser's and
those of the page's other scripts, which this test lists; and each `nz:`
action in the markup registered by one file. 14 checks.

## The page in a browser

Start the server and the browser as in `../../rb/tests/README.md`
(`python3 resources/tests/serve.py 8765` in the repository root, and
Chrome with `--remote-debugging-port=9222`), then

    python3 ensdf/tests/test-ui.py

Where those ports are taken (another session testing at the same time), start
the two on others and say which:

    SITE_HTTP_PORT=8857 SITE_CDP_PORT=9357 python3 ensdf/tests/test-ui.py

The suite starts from a clean origin (its settings, and the database
`kvot-ensdf`, which the Dose Coefficients page shares, deleted before the
page's scripts run). It closes its tab however the run ends. Another tab of
the same origin that holds `kvot-ensdf` open stops it at once, with a message
saying so.

175 checks: the built-in release loads; the tab icon (drawn by
`scripts/gen-ensdf-icon.py`) is linked as a 32-pixel PNG, then an SVG, and a
180-pixel touch icon, each decodes at its size, and the SVG is XML, in the
64-unit square, named for the page and drawn in the kvot mark's three tones
only; the hover card sets its superscripts as
`<sup>` and draws no Unicode superscript character (IBM Plex Sans has the
superscript digits but not ⁺, ⁻ or ᵐ, so "⁹⁹ᵐ" or "β⁻" would come out in two
fonts); a nuclide is reached by address
(`#60Co`), by search, by a click on the chart and by the arrow keys; a decay
ENSDF does not give is marked on the Nuclide tab and says why (IT for an
excited state given none, 72mGa; taken from the Q-values for a ground state,
235Ac), and so is one that only the state's own decay data sets give (68mCu);
every colour mode draws its legend; the 238U chain draws every member with no
branch label on a box, bends the arrows that would cross a box and leaves the
others straight, and has no Unicode superscripts in its text; the half-life
settings run from all members to 1000 years, by default all but isomers
under a second; the options change the chain (branches under 1 %, 109mAg
drawn by default and left out at 1 min; at 1 y the 238U chain keeps 238U,
234U, 230Th, 226Ra, 210Pb and 206Pb, its arrows jump over the rest marked
via, and the note names what was left out; at 1 h 137Cs → 137Ba is one
unlabelled arrow, 234Th → 234U is marked via 234mPa, and the view opens
with 234Th's daughters in it); the crowded 101Br
chain, full of β-delayed neutron branches, has no label on another label or
on a box; a box in the chain opens its member without moving the start of
the chain; a share that is only a lower bound says so in a box's title and
card as in the table (131In reaches 131Sn 96.78 % or more); the series layout (the chain as Radionuclide Decay Chains draws it)
draws every member of the 238U chain as a circle and no box, 234Th straight
under 238U, 214Bi a step of 141.4 px to the right of 214Pb on its row, 234mPa
over 234Pa, every arrow labelled with its mode over its share (α over 100 %),
no label on a circle or another label, no circle on another and no arrow over
a circle not its own -- in the 101Br chain too -- no Unicode superscripts, an
`aria-label` that says how it is laid out; pointing at a circle shows its card and
lights its arrows, a click opens that member and keeps the start, the SVG is
of circles, the Inventory tab fills the start's circle to the brim (and says
circles), a row rings its circle, leaving the tab empties them, and the
layout is kept through a reload and back to the grid, where the drawing stands
on the chart's own background inside the view's padding while a series takes
the view's colour and runs to its edges; a chain opens with the whole of it
in view, at the scale ⤢ gives, and stays whole as the view narrows; the chain
zooms in and out a quarter
a step from the buttons on its bar, ⤢ shows all of it in the view, + − and 0
do the same from the page, a pinch (the wheel with Ctrl) zooms about the
pointer with the box under it staying put and the wheel alone does not zoom,
the SVG and PNG come out at the drawing's own size however it is zoomed, a
click on a box keeps the zoom, and so does a view that changes size, and a
new chain opens whole again; the zoom buttons, on the chain's bar and on the
chart, draw − + ⤢ rather than set them in type, each drawing in the middle
of its button and its lines in the middle of the drawing (the glyphs sat a
pixel or more low, and ⤢ came from another font, smaller still);
the chain settings are there in both views, while Colour by and the Chain
box are on the chart's own toolbar and so only in the chart view; the box
takes the chain off the chart and draws it again, and On chart, on the
chain's bar, ticks it when it is off; the toolbar is one line
where the chart has room, its two parts one over the other where it has
not, inside the chart either way; the six
panel tabs fit with no scroll bar of their own, also dragged to 330 px, and
the panel's row of tabs ends at the same line as the main area's, whether
the chain settings stand beside the view tabs or above them; the panel's
handle, stepped with the arrow keys, stops where a drag does (at 330 px, and
where the chart keeps 360 px of the window); the
Levels, Radiation and Data
sets tabs fill; the four downloads produce files; the Inventory tab draws
the 238U chain over time with 1 Bq at its start and that box full, turns
1 g of 226Ra into 3.66E10 Bq, shows the total emitted energy, and pointing at
a line rings its member in the chain and fills the boxes to that time, while
pointing at a row picks out its line and box, while the table under the chart keeps its columns wherever the cursor is; Run through takes the cursor
to the end, the values save as CSV, and leaving the tab puts the boxes back;
the energies and the power can be integrated over time (a box beside Show
that activity does not have), and 1 Bq of 210Po then gives off T½/ln 2
decays' energy by the end of the span, which the table shows, in MeV, or in
joules for the power, saved as a CSV of its own, and the choice is kept;
an amount typed a key at a time, with pauses longer than the 250 ms after
which the inventory is worked out again, stays as typed (6.21E12 Bq of
41Ca, and with a decimal comma) in the same field, which keeps the focus;
text that is no number is marked when the field is left, and the amount in
use stays; Tab from a field just typed in stays on its unit, and a unit
picked before the amount is kept for it; every column of the table holds the
widest thing it can show, measured to the fraction of a pixel (in Verdana
1.96×10⁻¹⁵ was 70.4 px, and a column with 70 px inside cut it to "1.96×10⁻…"):
every shape of number the values take, every half-life in the release as it lays out,
wrapped before its unit, every name, and the amount field with its unit
menu, in the panel as it opens and at 330 px, where the table scrolls; as it
opens the table fits beside the pane's scroll bar;
the Nuclide tab lists the parents of 226Ra by mode, longest-lived first,
each a link with its share, and says so when there are none (36Cl); with the
chain set to parents the view tab says "Parents of 226Ra", the chart rings
230Th, 234U and 238U and draws an arrow into 226Ra from each direct parent,
the setting is kept, and the Nuclide tab carries no chain card of its own;
the drawing has
230Th, 234U, 238U, 226Ac and 226Fr but not 226Th, no label on a box, opens
with the whole of it in view and 226Ra in its lower half, and the table and
the tooltips give each member's share
of its decays that reaches 226Ra (226Ac 17 %); at 1 y 238U goes to 234U via
234Th and 234mPa and the note names what was left out, nearest first; a box
opens its member without moving the start; the parents save as
parents-226Ra.svg, .png and .csv; a member opened from the chain has a
button on the Nuclide tab that the start has not, "End the chain here" going
up (234U among the parents of 226Ra: the parents of 234U are drawn and the
button goes) and "Start the chain here" going down (234U in the chain of
238U), which stays when the view turns to the chart, where the chain of 238U
is still drawn, and there moves the start: the chart draws the chain of
234U, the view tab names it and the chain view starts from it; a stable
member (206Pb) has no button going down and has one going up, and a member
opened from the chain's table has it too; the inventory of the parents of
226Ra starts empty, and 1 g of
230Th grows 226Ra into equilibrium with it; a stable nuclide (206Pb) has
parents, and the setting beside the view tabs turns the chain back down, to
nothing after it; Back, the arrow beside the search: a link in the Inventory
table starts a chain of its own and Back returns to the chain before with its
inventory, named "Back to 238U"; in the chain view boxes keep the start, Back
is named for the member before ("234Th, in the chain of 238U"), the browser's
Back returns to it with the tab it was left with and Forward comes again;
three arrow-key steps over the chart are one move, and so is an address typed
in;
the database menu lists
NNDC's archive back to 2004 less the release on the site, and choosing one
opens a dialog with the right NNDC link (all three parts, with their mass
numbers, for a release before 2022; a warning for one NNDC lists
incomplete) while staying on the database in use, and its open button brings
up the file picker; a zip made from the fixture
opens in the worker, survives a reload and can be forgotten, and where the
browser keeps nothing is in the menu for the visit and is used again when
chosen after another (the page stayed on the other); the button at
the end of the toolbar gives the page the whole window (no site header or
footer, the chart and the panel taller, the kvot mark leading home and a
theme switch that works in the toolbar), keeps it through a reload and puts
the header and footer back; the theme switch recolours the chart; the phone
layout does not overflow, in the full window either, and on a phone's screen
the legend stays under the chart's toolbar instead of covering it; and no
error reaches the console.

The test starts from a clean state (no remembered settings, no remembered
databases, not in the full window) on its first page of the run, and clears
the database it opens and the full window it remembers.
A reload in the test is `Page.reload`, not `Page.navigate`: navigating to the
same address, or one that differs only after the `#`, does not load the page
again.

## Finding a nuclide, in a browser

    python3 ensdf/tests/test-ui-finding.py                every part
    python3 ensdf/tests/test-ui-finding.py energy legend  the parts named
    python3 ensdf/tests/test-ui-finding.py --jobs 6       six side by side

On the same server and Chrome as `test-ui.py`, and the same two variables for
other ports. 207 checks in seven parts, each in a tab of its own with a storage
of its own, with real keys and a real mouse; six side by side take about half a
minute. The driver, `cdp.py`, is shared with `test-ui-decay.py`:

- **search** (26): the list under the search field while a name is typed, as
  a list box the field owns; the arrow keys round its ends, a key typed after
  them, Enter, Escape, a click (the keyboard stays in the field), the field
  left; Enter on a name
  only begun, a whole name read as before, a mass number alone, an isomer
  begun, the Find button, a name like nothing; `/` from the chart, and as a
  character in a field; where the list is, at 1280 and on a phone.
- **energy** (60): nuclides found by the energy of a line. Energies typed (one, several, a comma
  for the decimal mark, what is no energy, more than six, none), the ± typed a
  key at a time with the page looking between the keys and never rewritten,
  the least intensity, a half-life with the lines a nuclide carries marked
  "via", the three strongest lines at an energy and how many more, the four
  headings that order the list, a nuclide of the list opening its Radiation
  tab, the CSV (read from the bytes the page would save), On chart: the box
  that says what is picked out, the rings while the cells are small, the
  nuclides found in full and the others faint, together with a class held in
  the legend, and Show all; α particles; what a reload keeps; the (i) and its
  Read more; an example pressed. Then, in tabs of their own: the release with
  its file of lines blocked, which gathers them from the 297 files of the
  mass numbers -- with one of those blocked too it asks for it three times
  and then says that the lines could not be read and which file did not
  arrive, with no list short of that mass number's lines, and Try again,
  the file let through, comes to the same answer as the file of lines --
  and the fixture opened as a database, which has no line and lets go of
  what was picked out.
- **lists** (41): the view's two other lists. Half-lives and elements typed a
  key at a time and never rewritten, a comma, what cannot be read (marked, with
  a line that says how to write it), an energy per decay that is not all known
  (≥ before it), a way of decay and its least share, the headings that order
  the list, the CSV, On chart, a nuclide opened from the
  list, what a reload keeps, the (i). What differs from ICRP 107, by half-life,
  by the energy given off per decay and in the nuclides listed; its file
  blocked, which is said, and let through, which Try again brings; two
  databases opened from files, compared with the release and with each other,
  the one on show keeping its own details; and one of them changed and opened
  again under its name, which the comparison then reads again, by a worker that
  answers when the test tells it to: how far it has come is said, but not over
  another list, and where it fails there is a way to try again.
- **legend** (21): the pointer over a class, a press that holds it, a second
  held with it, one let go with the pointer still on it (moved from its name
  to its swatch, which is when the browser says "over" again), Show all, Space and
  Enter, another colouring, a colouring by a number; folded and unfolded and
  kept over a reload; folded by itself on a phone until the reader chooses.
- **inventory** (21): a time typed over the table, never rewritten; its
  values worked for that time (226Ra at 1234 y is 0.586 of what it was, where
  the nearest time drawn has 0.585); the cursor at it; the pointer over the
  chart and away; a comma, text that is no time (marked, with a line under
  the field that says so, and no tooltip), nought, a time past the end, the
  field emptied; a click on the chart and Run through; the row in the
  CSV; another unit; the total, and none for one member; the members whose
  energy is not all known named under the chart.
- **panel** (16): specific activity and energy per decay on the Nuclide tab
  (137Cs, 60Co, 137mBa, 238U, 3H, and none for 60Ni; 120mI and 133mTe, whose
  energy is not all known), and the Levels,
  Radiation and Data sets tabs saved as CSV, an isomer's under its own name,
  each γ ray with the level it ends in and what its data set is of, each button
  named by what it saves and with no tooltip.
- **layout** (22): the four view tabs and the chain settings on one line at
  1280; in both themes the open tab the colour of the bar it stands on and
  every text of the additions at 4.5 to 1 or more against what is under it;
  the Find nuclides view with nothing to scroll sideways at 1024, 820, 390 and
  360 px, its fields 16 px and its menus 28 px tall or more on a touch
  screen (`Emulation.setTouchEmulationEnabled` is what makes
  `(pointer: coarse)` match).

Three things the test relies on:

- The chart is a canvas, so what is drawn faint is read from its pixels:
  `ENSDFPage.chart.fit()` and `centreOn(z, a, 20)` put a nuclide's cell, 20 px
  wide and so without a label, at the middle of the canvas, and the pixel
  there is compared with the same pixel before anything was picked out. The
  part first checks that the pixels read are the legend's colours for those
  nuclides. The rings are told by counting the pixels that differ between
  the canvas with them and without, and so is the chart drawn about what was
  found: a ring is as wide as its cell while cells are under 16 px, so five
  rings in the view drawn about five nuclides are some 550 pixels, about the
  cells of the whole chart some 280, and in larger cells there are none. Chrome draws a canvas by other means once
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
  this test makes thousands. On a machine where other test runs do the same,
  one is now and then not taken up (`net::ERR_CONNECTION_TIMED_OUT`), and the
  page stands without one of its files, "script failed to load" on its
  console. The test then loads that page once more and prints a line saying
  so; a file that fails twice is reported as the error it is.

## How a nuclide decays and what it gives off, in a browser

    python3 ensdf/tests/test-ui-decay.py                  every part
    python3 ensdf/tests/test-ui-decay.py scheme sources   the parts named
    python3 ensdf/tests/test-ui-decay.py --jobs 4         side by side

The same server, Chrome, variables and driver as `test-ui-finding.py`. 161
checks in five parts:

- **scheme** (36): the Decay scheme view. The levels, γ rays, shares and log ft
  of 60Co as drawn; a γ ray pointed at, with what is said of it and those that
  can come in one decay with it, one kept by a click, a level pointed at; the
  two ways 40K decays side by side, and one of them taken away and brought
  back; how many of 152Eu's γ rays are drawn, and the lines that say what was
  left out; zoom, the drawing saved as SVG and PNG, what a reload keeps; a
  nuclide opened from the drawing; what is said of a stable one and of one with
  no radiation of its own, with the parents whose schemes have its levels, and
  of fission, with data sets and without; an isomer, and relative intensities; the (i),
  and that no (i) of the page has a Greek letter in a heading: the headings are
  drawn in capitals, which would make Γ of γ.
- **radiation** (42): the Radiation tab. The chart of its lines, one pointed at
  and picked and then looked up in Find nuclides, a part dragged over, the
  scale, the order of the tables; 226Ra with its short-lived daughters, by
  their colours, in the table and in the CSV; α particles; the photons of
  positrons and end points that are worked out; no text in the chart touching
  another in six nuclides; the energy of the 8 eV isomer of 229Th written out;
  what is said where the data sets give nothing of the nuclide's own.
  The tab and the scheme opened together by a reload. A file of the release
  that does not arrive: said in both, and on the Levels tab, with a way to ask
  again, and not taken for a nuclide with no data; that of a daughter taken
  along: whose lines are missing is said in the tab, the CSV and the picture.
- **others** (30): data sets that are not of the nuclide by itself. 108In and
  its isomer, measured together: a button beside the nuclide's own on the tab
  and on the bar of the view, what is said of it, its intensities as shares of
  each level in the chart, the table, the hover card, the CSV and the pictures,
  the names of the files, and the button pressed again. 118Cs, which opens with
  the one it shares; 187Tl, which has none of its own but daughters to take
  along; the level of 206Pb, a stable nuclide, offered and not shown at once;
  the four of 215Fr; the bare nuclei of 163Dy; the two of 113mRu that are
  matched by their half-lives; 146Er, which has nothing; fission measured on
  248Cm and 252Cf at once; two opened from their daughter's list of data sets;
  and 58Ni, whose daughter's file is asked for only then, and does not arrive.
- **sources** (15): how the evaluation and the database are cited, and copied;
  the links to the site's other pages, each by the name it has there and only
  where it is there (beside this page on the site, and at kvotab.se from the
  tool's own repository, kvotab/ensdf, which does not hold them), and to NNDC;
  the Data sets tab, whose references lead to
  Nuclear Science References and whose decay data sets open the decay they are
  of, that of nitrogen or the neutron among them, and say so where they cannot
  be drawn; and the same of a database that was opened, which the site's other pages
  know nothing of.
- **small** (38): in both themes every text of the drawing, the chart and the
  words about them at 4.5 to 1 or more against what is under it, and the
  drawing made again as the theme is switched; at 1024, 820, 390, 360 and
  320 px nothing past the edge, the five decays of 215Fr by name among it; a
  tap on a γ ray; and what is saved on a phone with all its words inside the
  picture.
