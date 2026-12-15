# Tests for ensdf.html

Three suites. The first two need only Node; the third a server and headless
Chrome.

## The reader, the chains and the release on the site

    node resources/tests/ensdf/test-parse.js

139 checks in four parts:

1. **Fields**, each against what the ENSDF manual says the record means:
   NUCIDs (including `NN` for the neutron and `Z - 100` above Z = 109),
   uncertainties in the last-digit convention, half-lives and widths, level
   energies with an unknown offset (`0+X`, `SN+120`), continuation fields and
   decay modes (`%EC+%B+`, `%B- EQ`, `%A<1E-4`, `%SF=?`), where each mode
   takes the nucleus, how delayed modes come out of the β or ε branch, XREF.
2. **A hand-made data set** in which a picosecond level sits 0.4 keV from an
   isomer: the XREF keeps it from being taken for the isomer (the 212Pb/212Bi
   case), and when the XREF does name it the cascade shares the feeding by
   transition intensity (85 %).
3. **`fixture/ensdf.003`**, A = 3 from the 2026-09-01 release, read end to end.
4. **The release under `resources/data/ensdf/`**: the isomer feedings that are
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
   131Sn at least 81.5 %), and every chain at 1000 y built in under 5 s),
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
   nuclides must agree (1470 do for the 2026-09-01 release; the rest are
   evaluations that have moved on since 2008) — and of the energy given off
   per decay (at least 1000 of about 1260 within 5 % in all, with isomers
   under a minute counted with their parents; 1025 are, and 1252 in their
   alpha energy), with 210Po, 60Co, 137Cs, 234mPa and 55Fe by name, and
   226Ra carrying 222Rn to 214Po in equilibrium at T½ >= 1 y. Then the decay
   itself: Bateman's two-member chain (15.7214 Bq after 5 d, as rdc.html
   checks), equal half-lives (where Bateman's formula divides by zero),
   the 238U chain in secular equilibrium after 10 My, and no atom lost over
   10^10 years. And the decays since t = 0 that the energies integrated over
   time are made of: N0 (1 − e^−λt) for one nuclide over 19 decades of λt,
   Bateman's integral for the daughter, equal half-lives, the activities and
   atoms of the 238U chain the same to the last bit with the counting or
   without, 206Pb holding what its feeders' decays sent it, and every member
   of the 238U chain against its activity integrated by Simpson's rule.

With `--every-setting` the up-and-down comparison runs at all 55 settings the
page offers (about 12 s; 795 290 pairs and 1 121 653 arrows for the 2026-09-01
release), which is what the About tab says was checked.

Part 4 reads the committed data, so run it again after `scripts/gen-ensdf.mjs`
installs a release.

## The page's files keep to their rules

    node resources/tests/ensdf/test-ui-files.js

The page script is five files, `ensdf-ui-core.js` to `ensdf-ui.js`, that
share one object, `EnsdfUI`, as rtm.html's do; `ensdf-ui-core.js` lists them
and the rules they keep. The files are read, not run, and checked by
`../ui-files.js`, the checks rtm.html's files are held to (its README says
what each is): loaded once each, stamped, in the order listed; what a file
takes from another at its top given by that file, loaded before it; what it
reads as `ui.name` given by a later one and read only inside a function;
nothing taken, given or declared that nothing uses; no name used that is
neither the file's own nor taken, but the language's, the browser's and
those of the page's other scripts, which this test lists; and each `nz:`
action in the markup registered by one file. 14 checks.

## The page in a browser

Start the server and the browser as in `../../../rb/tests/README.md`
(`python3 resources/tests/serve.py 8765` in the repository root, and
Chrome with `--remote-debugging-port=9222`), then

    python3 resources/tests/ensdf/test-ui.py

Where those ports are taken (another session testing at the same time), start
the two on others and say which:

    SITE_HTTP_PORT=8857 SITE_CDP_PORT=9357 python3 resources/tests/ensdf/test-ui.py

The suite starts from a clean origin (its settings, and the database
`kvot-ensdf`, which the Dose Coefficients page shares, deleted before the
page's scripts run). It closes its tab however the run ends. Another tab of
the same origin that holds `kvot-ensdf` open stops it at once, with a message
saying so.

174 checks: the built-in release loads; the tab icon (drawn by
`scripts/gen-ensdf-icon.py`) is linked as a 32-pixel PNG, then an SVG, and a
180-pixel touch icon, each decodes at its size, and the SVG is XML, in the
64-unit square, named for the page and drawn in the kvot mark's three tones
only; the hover card sets its superscripts as
`<sup>` and draws no Unicode superscript character (IBM Plex Sans has the
superscript digits but not ⁺, ⁻ or ᵐ, so "⁹⁹ᵐ" or "β⁻" would come out in two
fonts); a nuclide is reached by address
(`#60Co`), by search, by a click on the chart and by the arrow keys; a decay
ENSDF does not give is marked on the Nuclide tab and says why (IT for an
excited state given none, 68mCu; taken from the Q-values for a ground state,
68Cu); every
colour mode draws its legend; the 238U chain draws every member with no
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
card as in the table (131In reaches 131Sn 81.5 % or more); the series layout (the chain as Radionuclide Decay Chains draws it)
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
