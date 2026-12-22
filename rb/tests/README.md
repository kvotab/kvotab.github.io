# Characterisation tests for the Data Browser

These exist to answer one question: **did a change to rb.html alter its
behaviour?** They do not assert that the behaviour is correct — they record what
it currently is, so a refactor can be shown not to have moved it.

## Running

Serve the site and start Chrome with remote debugging:

    python3 resources/tests/serve.py 8765
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
      --headless=new --remote-debugging-port=9222 --no-first-run \
      --user-data-dir=/tmp/rbtest --disable-gpu about:blank

The size of Chrome's window does not matter: `open_page` in `driver.py` gives
every page a 1400 × 1000 viewport. It used to matter. `test-axes.py` points the
mouse at the middle of the chart, and Chrome 153's default headless window,
756 × 469, put that point below the viewport. Every tooltip check then read
nothing, and five checks failed with the page working as it should.

A test's request to the server or to Chrome's debugging port that gets no
answer in four seconds is asked again (`driver.py`, which every test imports,
does this for the tests' own `urlopen` calls too). On a Mac busy with other
work a connection to the debugging port is now and then left unanswered for
seconds, and a request with no time-out then waited 75 s and ended the test
with "Operation timed out" while the page worked as it should.

Then, from this directory:

    python3 characterise.py before      # before the change
    # ... make the change ...
    python3 characterise.py after       # after the change
    python3 compare.py before.json after.json

`compare.py` prints `IDENTICAL` or lists every field that moved.

`characterise.py` registers its two fixtures with h5wasm directly. With
`--open` it opens them through the page's file input instead, as a reader
does, and with rb-lazy.js's switch set either way: `--open never` reads them
into memory, `--open always` reads them lazily from disk in a worker. The two
fingerprints are the check that a lazy file behaves as a file in memory:

    python3 characterise.py memory --open never
    python3 characterise.py lazy --open always
    python3 compare.py memory.json lazy.json

Three fields differ, and should: `load.two.files/lazy`, which says which way
the files were read, and `file.toggle.remove/afterRemove/memfsBefore` and
`memfsAfter`, which count files in h5wasm's in-memory filesystem, where a lazy
file never is. Anything else that moves is a difference a reader would see.

## What is covered

`characterise.py` walks seventeen steps: the initial DOM inventory, the expected
set of globals, loading two files, tree expansion, selecting a dataset and a
radionuclide group, the chart toggles, log/linear axes, ctrl-multi-select,
five search terms, all three tree modes, the dialogs, CSV and Excel export,
enabling/disabling/removing a file, the information panel for a dataset and for
a group, a dataset exported to Excel, and the rejection of malformed input.

The last two were added to cover `rb-info.js` before it was refactored. The
panel step reads back the section labels, the attribute rows and whether any
value arrived as markup, plus a count of `script`/`iframe`/`object`/`embed`
nodes that must stay at zero. The export step captures the workbook itself: it
stubs `URL.createObjectURL` to catch the blob, opens it with the JSZip already
on the page, and records the sheet list, the rows per sheet and the shared
strings, with the export timestamp normalised so two runs can be compared.

`test-strict.py` asserts that every page script is really running in strict
mode. Having `'use strict'` in the source is not the same as it taking effect —
the directive counts only as the first statement, so a stray statement above it
silently turns the file back into sloppy mode with no error anywhere. The test
probes the function objects instead of the text: a sloppy function carries own
`arguments` and `caller` properties and a strict one does not. It includes a
control that must read as *sloppy*, or the probe is measuring nothing.

`test-debug-gate.py` covers the console gate in `kvot-errors.js`: `kvotTrace`
silent by default, `kvotWarn` still printing but once per message, and both
fully restored by `?debug=1` or `localStorage.kvotDebug`.

`test-actions.py` covers the control wiring specifically: every element with a
`data-action` attribute is given the event it declares, and its handler must
fire exactly once. It also checks that an unknown action is reported, that a
throwing handler is caught, and that the failure banner appears.

`test-url.py` covers loading by URL: which host a GitHub address is rewritten
to, and -- the check that matters -- that the token is attached only to a URL
the loader built itself for api.github.com, never to one the reader pasted.

`test-drive.py` covers the Google Drive button (`rb-drive.js`). A real
sign-in needs the Google Cloud project named in `rb-drive-config.js` and a
person at Google's window, so the page's own code runs against stand-ins
served at Google's real addresses through Chrome's request interception (CDP
`Fetch`): a project for the config file, Google's sign-in and picker
scripts, and the Drive API's file requests, CORS preflights included, so
nothing goes to Google. The stand-ins take Google's documented names; what
Google's real scripts do with them is left to a run with the project. With
the config empty, or its file missing, the button and the welcome sentence
naming it are not shown and nothing is fetched from Google; with a project,
nothing is fetched from Google until the button is clicked. The first click
opens the dialog and loads the two scripts once; Choose files asks for
`drive.file` alone, with the project's client, from within the click
(`navigator.userActivation`), so a browser would let Google's window open.
The picker gets the token, the key and the project number. The files picked
open as files from disk do: an HDF5 file, a MAT-file shared by link (its
resource key sent with it), a JSON file, and a name with a slash in it stays
one level. The token goes with the Drive API's file requests and no other,
and is in no storage. A second click goes straight to the picker; a Google
Docs file, a folder, a file over the size limit and an ID that is no Drive
ID are refused before any request; Drive's 403, 404 and 401 are said in
words, and after a 401 the next click asks Google again. Google's refusals,
its window blocked or closed, and a script of Google's that does not load
are each said in the dialog; a window blocked before an account was chosen
leaves that choice for the next try. Last, a file read a piece at a time
(`kvot-rb-lazy` set to `always` stands in for one of 256 MB, and is cleared
after): every request for it is for a range, the page's first one and the
worker's, each with the token; a dataset of 5 MB, larger than the worker
reads through its block cache, is one request of its own; its values are the
same as the same file's read whole; a MAT-file is still read whole; when
Google stops taking the token the next read says so and the file stays open,
and once Google gives a new one the worker reads on with it. Then the page
opened as "Open with" in Google Drive opens it, with `state` in the address:
the dialog opens by itself and says what Drive asked for, the request leaves
the address, and nothing is asked of Drive before Open; Open asks Google
from the click, with the account Drive named as the login hint, then asks
Drive each file's name, type and size and opens the files as picked ones
open, the resource key with both requests and no picker shown. A request
that cannot be acted on is said, with the picker offered instead; a file
Drive will not show the page is said and the rest still open; Cancel lets
Drive's files go. Last, the dialog makes no offer to add the Data Browser to
Drive's Open with menu: a grant of `drive.install` asked for by the page
installs nothing, so that takes the Google Workspace Marketplace. The file
with the 5 MB datasets is made in the test with h5py and numpy. 113 checks.
RB_TEST_HTTP and RB_TEST_CDP choose other ports than 8765 and 9222.

    python3 test-drive.py

`test-sample.py` covers the Sample Data dialog in every state, because the
sample files are deliberately not committed — they were taken out so as not to
publish them — and may come back later. A missing manifest means the same
thing as an empty one, *no samples published*, and says so rather than showing
`HTTP 404` as though the page were broken; with nothing listed the Load button
is disabled rather than answering "Select at least one file"; a name whose file
is not there yet is reported by name; and a manifest that is not JSON still
counts as a fault. The manifest is stubbed by replacing `window.fetch`, so the
test says nothing about what happens to be in `rb/data` when it runs.

    python3 test-sample.py

`test-bar.py` covers the files bar above the panels, which replaced the tabs
and buttons that hung from the site's header on 2026-11-24. A file open is a
box: its tick puts it in the tree and the charts (a click on the tick, the
name, or the box's edge, Space on the tick), its number is its place among
the ticked ones (1 is drawn with full lines in a chart of several files), Alt
with an arrow moves it, and so does a drag, whose end is played by moving the
box and calling the end SortableJS was given (SortableJS drags with the
browser's own drag and drop, which CDP's mouse does not start); Delete or ×
closes it and the keyboard goes to the next box, the one before, or Open.
Open is a menu (a popover) of the ways in: under its button, the first way
focused, ↓ to the next, shut by Escape, a click elsewhere or a way chosen. At
the right end, ∅ ∩ ∪ for two files ticked or more, the ? that opens Help
(`test-layout.py`), and the full window: no
site header or footer, the kvot mark going home and the light/dark switch
beside the button, kept in `kvot.rb.full` and put on by the page's head
before the first paint (a probe records the page when the parser inserts
rb-tabs.js, before the page's script runs). With sixteen files the boxes wrap,
and the kvot mark, Open and the right end stay on the first row. Last, a
phone: the boxes scroll sideways with Open and the button in sight. Clicks and keys are CDP's.

    python3 test-bar.py

`test-tabs.py` covers the file tabs and the tooltip hanging off them (the
files bar's boxes now, which keep the tabs' class names). A tab's
tooltip is a div on the body, shown on the tab's `mouseenter` and hidden on its
`mouseleave` — and a tab that is *removed* never gets a `mouseleave`, so
closing a file left its tooltip on the screen. Hiding it when the strip is
rebuilt is not enough on its own, which is why this is a test rather than a
one-line change: closing a tab shuffles the ones after it leftwards, one slides
under the stationary pointer, Chrome fires `mouseenter` on it, and a tooltip
appears again at once for the next file along. So the tooltip now stays away
until the pointer really moves, as a `title` attribute does after a click, and
that is checked on both removal paths (an enabled file rebuilds the strip; a
disabled one drops the single element), on the last tab where nothing slides
under the pointer, and — the check that would catch a fix that simply broke the
tooltip — that it comes back on a real move. The pointer is driven with CDP
mouse events, not dispatched DOM events: the thing under test is what the
browser does with hover when the element beneath the pointer is replaced, which
a synthetic `MouseEvent` would not reproduce.

The tooltip also shows the root's `Information`, which a file writes as markup,
and so it is untrusted: it goes through `kvotSanitizeHtml` like any other
markup from a file. The test opens a file whose `Information` holds a
`<meta http-equiv="refresh">`, a `<link rel="stylesheet">`, a `javascript:`
link with a tab inside the scheme and one inside an SVG, and hovers its tab:
the page must stay where it is, load no stylesheet, and keep only the text and
the formatting.

    python3 test-tabs.py

`test-axes.py` covers changing the chart's axes. First, a background overlay
across lin/log: every phase must be named correctly by its tooltip on a linear
chart, after clicking log, on a chart drawn on log, and back again, and the
rectangles must be redrawn for the new scale — left at t = 0 on a log axis they
dragged autorange out to 1e-9. The overlay's tooltip used to convert its bounds
once, at draw time, so after clicking log the whole chart named the first
phase. Second, the presets window's rules: the chart's axes at its top,
changed and applied, move the chart without saving anything and turn the
dropdown to Custom, applying nothing changed leaves the selection alone,
editing the *selected* preset keeps it selected and moves the chart, editing
any other preset moves nothing, and closing the window re-applies nothing.
Third, the toggles that redraw a chart
(Show Total, the background) keep its axes, and now keep the dropdown too:
a preset, Custom or Auto range stays selected, where it used to turn to Auto
range over a view that was still the preset's. A group's x lin/log with a
background rebuilds its chart, and the range must go across as Plotly takes it
across without a rebuild (log of each end, an end at zero a millionth of the
other), with the dropdown turning Custom as it does then: the old range used to
be applied as it was, so a zoom on 2000 to 6000 years became 10^2000 on log.
A new chart chosen in the tree still starts on Auto range. The file with the
overlay is built in
the page with h5wasm, as `handoff-demo.html` does, so no data file is
committed for it. The presets are kept in the browser profile, which every
test here shares, and this test edits and deletes them. It puts back what it
found when it finishes; it used to leave "release" deleted, and the next
`characterise.py` then listed one preset fewer.

    python3 test-axes.py

`test-state-bands.py` covers the colours of the degradation states' bands. A
result file's states are spans of time, drawn as the chart's background, and
each band is drawn in the colour of its state's name in `NAMED_LINE_STYLES`
(rb-chart-axes.js). Older files name the physical states Intact, Moderately
degraded, Severely degraded and Completely degraded. Newer files name them by
time period, TP1 to TP4, which must be drawn in those four's colours, in order,
band for band as a file with the older names. The states run from pale to dark
as the concrete degrades, and No barrier after them is the darkest: each band
must be darker than the one before it on a light page. Until 15 December 2026
they ran from dark to pale, and No barrier was white, which drew no band. The
control is TP5, a name the table does not have: it gets a colour made from its
name. Before TP1–TP4 were in the table they got such colours too:
four greens one degree of hue apart, which could not be told apart. The file is
built in the page with h5wasm.

    python3 test-state-bands.py

`test-presets.py` covers the presets window itself, which the gear opens:
it floats over the page rather than blocking it, and moves by its title bar.
The gear opens and closes it, and the focus returns to the gear when Escape
closes it. It blocks nothing: the chart beside it takes the pointer, and a zoom
shows in its fields at once, unless a field has been changed, which stays as
typed until applied (Enter does it too) or reverted. A click on a preset's line
uses it, with real mouse events, and the lines read 100 – 10⁵ rather than
100000. Save as new preset selects what it saved, a name a preset has already
replaces that preset only once the reader says so (never a second of one
name; the page's own Auto range is refused), and Update asks first. A preset's
form cancels on Escape without closing the window, saves on Enter, and refuses
a name another preset has. The axes lock disables all of it that could move
the axes, and says why; with no chart drawn it says so and offers no preset to
use. A preset's name and numbers from a file stay text. It is dragged with real
mouse events: it follows the pointer, stays in view and below the page's header
when dragged into the corners, opens again where it was left, goes back to
where it first opens on a double click on its bar, and moves by the arrow keys
from its grip; until moved it keeps below the chart's controls when they wrap
onto another line. Its table keeps each axis's fields on a line, and a preset's
form opening near the bottom keeps the window in view. The pointer follows a
drag on the window itself, not only through pointer capture, which Chrome
sometimes does not grant: a press where the last drag ended, a moment later,
got none, and the window stayed behind.

    python3 test-presets.py

`test-handoff.py` covers the in-memory handoff — another page opening a file
here without it ever being saved to disk. It drives both transports (the
postMessage handshake and a `?url=` blob link) and the guards that stop an
unwanted file getting in: a disallowed origin, bytes that are not HDF5, an
empty buffer, a name carrying path separators, and a page opened without the
`#handoff` hash, which must not listen at all. Run it directly:

    python3 test-handoff.py

It drives `handoff-demo.html`, which stands in for a page that produces HDF5
data. That page is also worth opening by hand — its three buttons show the
handoff into a new tab, into a blob URL, and into an iframe — and its source is
the copy-paste starting point for a real producer.

`test-smui.py` covers the tree's menu (`rb-smui.js`). A right-click on a
row opens a menu naming the selection: Send to User Interface for
statsmodels, and Save as HDF5…, and under a line what is about the row
itself: Copy the path, and for a group the two that open and close every
group below (`test-keys.py` has those). A row outside the selection is
selected first, as a click selects it, and a multi-selection is kept; a
right-click beside the rows opens no menu. Both package
the selection as one HDF5 file. The test reads each saved package back with
h5py:
- the datasets are at their paths, with their own attributes and their
  groups';
- /time is the dimension scale of the series;
- the values drawn from each distribution are under /samples, checked
  against the distribution (a log-normal's logs, a uniform's range, a
  normal's mean and sd);
- a lookup table's point without a distribution has its value in every
  row, and a raw distribution's values are left as they are.

A selection with distributions first asks how many values to draw: 1,000
to 1,000,000, or another number. The test drives the question with real
keys: Escape and Cancel save nothing, a number outside 2 to 1,000,000 is
refused, and Enter saves. At 1,000 the sample must be exactly the values
the histogram shows, for a parameter and for each point of a lookup table.

Send opens smui.html in a tab of its own and smui makes tables of what it
receives: the samples side by side, a lookup table with its times, a run's
realisations a row each. The next send goes to the same tab. The click is
the gesture the new tab needs, so every click is a CDP mouse event. A
pop-up blocker is reported. A file read lazily must package as the same
file in memory does. Two files combined (∩) go under a group each and
share /time when their times are the same. In VS Code the menu saves
and does not send.

Last, smui's receiver (`smui-handoff.js`), in a frame, takes nothing
without `#handoff` and nothing from another origin. The other origin is a
page served as localhost against smui at 127.0.0.1; as a control, the
localhost page's own smui must answer it. The receiver also refuses bytes
that are not HDF5 and a message without a file.

The files are built in the page with h5wasm, as `'<d'`: h5wasm 0.10.3
reads `'<f8'` as `'<f'`, so the other tests' fixtures are single precision.
Needs h5py and numpy. 134 checks.

    python3 test-smui.py

`test-constants.py` covers a multi-selection that mixes time series with
values that do not vary over time. The chart used to be drawn only when every
selected dataset was time-dependent, so a series selected together with the
parameter that drives it gave the parameter's histogram, or no chart at all.
Now one time-dependent dataset with a `/time` in its file is enough, and each
value that does not vary over time is drawn as a flat line across the chart.
A scalar or a one-element dataset is drawn at its value. A probabilistic column
is drawn at the mean of its realisations, and the CI, SEM and Show iteration
toggles work on it as they do on a series. Strings, tables and values that are
not numbers are not drawn. The test checks that on screen the flat lines span
exactly what the series do, on a linear axis and on a log one (which drops
t = 0). It builds its three files in the page with h5wasm.

It also clicks faster than the chart is drawn. Every chart builder sets the
chart up once `Plotly.newPlot` has finished, and a drawing that finishes after
the next click has replaced it sets up the chart that replaced it. That used to
add its relayout listeners again, until fifteen quick clicks left thirty and
Plotly warned of a leak. Now `onPlotEvent` in `rb-chart-base.js` replaces a
listener's earlier copy, and the test checks that fifteen quick clicks leave
what one click does.

    python3 test-constants.py

`test-tree.py` covers how the file-structure tree is laid out. Rows sit on
one grid: the toggle and its margin are a 20px column, a level indents by
exactly that, and a dataset keeps the column empty, so its icon lines up with
the folders beside it. Before, a dataset's icon sat 18px left of its own
folder's icon and a level indented only 6px, so data did not look as if it
were inside its folder. The test also checks that the arrow is ▶ closed and ▼
open (it was ▲ and ▶), that the folder icon opens with the arrow rather than
with selection, and that the row class `expanded` means selected and nothing
else: a search no longer puts it on every folder above a match, and closing
the selected folder no longer takes it off. The guide line along the selected
item's level, and along a selected group's members, is drawn in the accent
colour. It uses the committed fixture `sample-a.h5`.

    python3 test-tree.py

`test-search.py` covers what the tree's search finds, typed into the search
box on a tree whose folders are not loaded yet. A term is searched in names,
with `*` for any characters. A term with a slash is searched in full paths,
and so is a term with a dot, a space or a star that no name holds as written:
there a star stands for slashes too, so `vault*mire` finds what `vault*/mire`
finds. Before, a star was tried on names alone, and `Kd*Po` found nothing in a
file whose Po datasets sit in Kd groups while `Kd*/Po` found all eleven. A
star term that a name holds stays a name search (`e*9` finds Se-79, not I-129
below biosphere). A search also loads the folders of its matches, at most 200
a file (`SEARCH_LOAD_LIMIT`, 50 before). Those were found by trying the term
on whole paths too, so the limit went on items the filter then hid, and
matches beyond them were never loaded: in a results file `Pu*9` showed 5 of
its 49 Pu-239 items. A file built in the page with h5wasm has more such items
than the limit in the group searched first (250 for `Pu-239`, 500 for
`Pu*9`) and three Pu-239 datasets beyond them; another has 250 Pu-239
datasets, each in a folder of its own, of which a search loads 200. Each of
those terms runs on a fresh page. That last search asks the file for a few
seconds, and the test's last part is what may happen meanwhile. Until
2026-12-22 a word typed while another was being looked for left the tree
showing the earlier word under a box that held the later one; the box
emptied meanwhile had the tree filtered again by the word taken out; a tree
drawn again under a search (a file opened, the files' order changed) was not
searched again, and showed nothing of what its closed groups hold; and the
"Searching…" ticker stayed on after every search that had loaded a group.
The line under the search box says that the files are being asked while they
are, and not that nothing was found, beside how many were found so far where
some were (every text the line is given is recorded, so that one replaced
within the same step is seen too), and a word typed a second time still says
that there may be more. A word left and typed again within one step of its
own search is looked for to its end: the test filters for two words in one
task, which a slow group can make of two keys. The part waits for the search
to be at work and does not read after a fixed time, which on a machine at
work was before anything had started. It runs alone as
`python3 test-search.py meanwhile`. The test also uses the committed fixture
`sample-a.h5`. 42 checks.

    python3 test-search.py

`test-log-range.py` covers auto range on a log y axis. The top is the decade at
or above the highest value drawn, and the bottom the decade at or below the
lowest, but never more than 12 decades below the top. It used to be Plotly's
padded range snapped outwards, so a series reaching 9.5e3 whose first value was
a 3e-30 left by round-off got an axis from 1e-32 to 1e6. The snap has to turn
Plotly's autorange off to set the range, so the axis counts as on auto range
while it still shows the range the snap chose. The test checks that the axis
follows a CI band on and off, and that Show Total refits rather than cutting
the total off at the old top. A zoom, a preset or the axes lock sets a range
that nothing then moves, and switching an auto axis to linear gives linear
auto range from zero. The file is built in the page with h5wasm.

    python3 test-log-range.py

`test-chart-switch.py` covers what one kind of chart leaves behind for the
next. Four kinds are drawn in the same place: a dataset over time, several
datasets over time, a group's members over time, and the data preview of a
dataset that does not vary over time. A time chart has one row of controls
and the preview another, and the page keeps a record of the preview to draw
it again in the other theme's colours. After a preview, a dataset over time
used to keep the preview's controls, and so did several; with several the
page also went on counting the preview as what was on the chart, so a change
of theme drew the preview over them. And a group's chart has 150 px right of
the plot for its legend where a dataset's has 200, for its longer names:
every layout once shared the object that number was written in, so a group
drawn after a dataset had 200 for the rest of the visit. The test draws each
kind after another and checks the controls, the record, the lines drawn and
that room. Every time chart now goes through `renderChart`
(rb-chart-base.js), which sets the first two. The file is built in the page
with h5wasm.

    python3 test-chart-switch.py

`test-prefix.py` covers the prefix beside each axis's lin/log, which shows the
axis's unit with it: k shows Bq as kBq and the values divided by 1000. The
unit is written so that it still means what it says: mSv/year with k is
Sv/year, but m3/year is 10³ m3/year, since km3 would be 10⁹ m3, and no unit is
10³ alone. A change of prefix redraws the chart in place, its values the
file's digits moved rather than multiplied (1.1e-7 / 1000 is
1.1000000000000001e-10): a range set by hand shows the same stretch of data,
a log axis on auto range stays on it, the background's phases stay where they
are in time and are named so under the pointer, Show Max's numbers are the
axis's, and the preset selected stays selected. A chart drawn afterwards, and
a band added later, are in the prefix; panels each take it in their own unit.
Presets keep their limits in the file's units and may carry a prefix: saving
one, choosing it, one without (which keeps the chart's), the presets
window's lines, its edit form (another prefix moves the numbers typed to the
same limits), the chart's axes at its top, and an imported prefix that is not
one of the page's. The axes lock disables the selects. The CSV holds the file's
values, the Excel workbook the axis's under the prefixed unit with a note
saying so, and the Python script divides its labels (test-python.py runs such
scripts). Last, a click on the select is the select's: the label's own control
is still lin. The files are built in the page with h5wasm.

    python3 test-prefix.py

`test-groups.py` covers several groups selected together. Ctrl-click (Cmd on
a Mac) on a group that draws a chart of its own adds it to the groups selected,
and again takes it out. The groups are drawn as one chart with a panel each,
top to bottom in the order picked, and each panel as that group's own chart
would be drawn, with the same colour and dash for a member. One time axis runs
under all of them, and the legend lists each line once and shows or hides it in
every panel. Panels in the same unit share a y axis, so lin/log, presets and
auto range act on all of them; a group in another unit has an axis of its own.
Show Max and Show Ratio would put a number per panel into one legend entry, so
they are not offered. A CI band goes in its line's panel. A folder that draws
no chart of its own is left to the plain click. While no files are combined,
**Same chart** draws the groups in one chart instead, the way intersect and
union draw files: the first group's lines as its own chart draws them, the
others' at half the width, named with the part of the path that tells them
apart, and Show Ratio across two groups as across two files. With files
combined it is not offered, ticked or not, since a thin line already means the
other file there. Last, a group whose index list is Pathways, and one whose is
Exposed groups, must each draw a chart as a Repositories group does, in their
own colours: until 2026-09-28 neither name was among the index lists a group
chart is drawn for, and they drew nothing. The files are built in the page
with h5wasm.

    python3 test-groups.py

`test-saved-total.py` covers the Total of a group of tables of statistics
(columns mean, sigma, 5 %, 95 %), as the summed (SFR) result files keep each
radionuclide. Only means add up, so a Total added up from the radionuclides'
lines has no band. Since 2026-11-20 the sums carry `_total_`, the sum over the
radionuclides with the same columns, taken over the sums of each iteration:
the Total is drawn from it, with its CI band (its 5 % and 95 %) and SEM band
(its sigma over the root of n_iter), and the Python export reads it from there.
A group without `_total_` keeps the sum of the lines, with no band, and neither
`_total_` nor `_total_iterations_` is drawn as a line. Run against the page
before the change, the five checks of the Total's bands and export fail. The
file is built in the page with h5wasm. 12 checks.

    python3 test-saved-total.py

`test-domain-time.py` covers a file whose top-level groups do not share their
time points: a file of the results of several domains, where the doses of the
biosphere have a point on each side of a switch and the releases do not. Such
a group has its time points beside `/time` as `/time_<group>`
(`/time_biosphere`), and `/time` is that of the groups without one
(`timePathFor` in rb-hdf5.js). The test builds such a file and checks that a
dose is drawn against the biosphere's time points, all of them, as a dataset,
in its group's chart and beside a release in one chart; that a release is
drawn against `/time` as before; that the Python export reads the time
dataset each line is drawn against; and that the selection saved as a file
has both time datasets, each series on the scale of its own. It does so for
the file in memory and for the file read lazily, where nothing may be read
before it was loaded. On the code before, a dose was cut to the number of
points of `/time` and drawn against them.

    python3 test-domain-time.py

`test-lazy.py` covers the two things learnt from the HDF Group's myHDF5
(H5Web). First, compression: a dataset compressed with a filter h5wasm has no
decoder for (LZF, h5py's own, and likewise blosc, zstd, lz4, bitshuffle) used
to read as whatever was in memory, with no error on the page: the fixture's
first values came out as 8.8e-308, 0, 4.9e-313, 0. The decoder is now fetched
when a selection needs it, pinned by hash, both for a file in memory and for a
lazy one, and the test reads the fixture both ways, off the table of values
the information panel shows. Second, lazy files: one
session -- the tree, a group's chart, a dataset's, a multi-selection, groups a
panel each, a search -- is run on a file opened lazily and on the same file in
memory, and must come out the same with nothing read before it was fetched.
The size rule (lazy from 256 MB, or `localStorage['kvot-rb-lazy']` set to
`always` or `never`) is checked on stand-ins.

    python3 test-lazy.py

`test-ask.py` covers the questions asked in the page (`rbAskText`,
`rbAskConfirm` in rb-utils.js), which replaced `prompt()` for a preset's name
and `confirm()` before deleting one. In a frame sandboxed without
`allow-modals` -- a VS Code webview, where rb-vscode/ runs this page -- both
return at once and show nothing, so a preset could be neither saved nor
deleted there. Driven with real key events: Enter saves, Escape and Cancel do
not; the delete question opens over the presets window, and the Escape that
closes it must not close the window too; a preset's name, which can come
from an imported file, is shown as text. test-axes.py, which deletes presets
along the way, answers the question by replacing `rbAskConfirm`.

    python3 test-ask.py

`test-extension.py` covers *VS Code extension…* in the files bar's Open menu,
which hands out the HDF5 Browser extension. `rb-vscode/release.mjs` puts the package in
`rb-vscode/dist/hdf5-browser.vsix` with `latest.json` beside it, and the
dialog reads that note each time it opens: with none it says nothing is
published and offers no Download; with one it gives the version, size, date
and the VS Code needed, and Download fetches this version's copy (`?v=`) under
a name with the version in it; a broken note is reported. The note is stubbed
as test-sample.py stubs its manifest, and what is really in `rb-vscode/dist`,
if anything, must be the size and hash its note says, and the note signed with
the release key the extension carries (installed copies check that before
they update themselves; rb-vscode/test/README.md has the updater's own tests).

    python3 test-extension.py

`test-excel.py` covers the chart's Excel export (`rb-chart-excel.js`), which
writes the chart as the page draws it over a Data sheet of what it is drawn
from. It catches the workbook instead of downloading it and reads it back with
the standard library. Every series must point at the Data cells its cache
holds. None may point at a zero or a negative value on a log axis: Excel then
puts up a modal alert every time the workbook is opened, which holds up the
whole of Excel, so the export draws such a line as its runs between those
points, as Plotly does. The legend must be the page's, in the page's order
(rb sorts it by peak, not by trace). Each axis is lin or log over the page's
range, and a linear axis is labelled over the page's exponent (1.6×10⁻¹¹,
0.1M) with fixed decimals. The format may never put General together with
text: Excel then sizes the labels as if General wrote every digit it can,
and moves the plot area right, 56 px for 1.6×10⁻¹¹, so stacked panels no
longer line up. Several groups make a chart per panel, each under its label,
with the plot areas lined up. The Data sheet puts each column's panel, or its
file, over the columns. Every chart is on white, round the plot and behind it,
whatever theme the page is in. A background overlay's phase is a line along
the time it spans, where the page draws its rectangle, at one level, 1584 pt
thick (the most Excel draws) and cut square: so it follows the time axis if
its scale or limits are changed in Excel, and fills the plot whatever its y
limits. The cases are a group chart, the same with CI, an iteration and log
axes, two files, three panels, an overlay on a linear and on a log axis
whose time starts at 0, and a line with zeros in it on log y. How Excel
*draws* the workbook is not checked here: it was compared by eye against the
page when the export was written, before the phases were drawn this way.
A trace's name is a file's: the export takes it as text in an inert
`<template>`, and a name holding an `<img onerror>` must come out as its text
without anything in it running.

    python3 test-excel.py

`test-python.py` covers the chart's Python button (`rb-chart-python.js`): a
matplotlib script that draws the chart on screen, computing each line from the
HDF5 files as the page computed it (each trace carries its recipe, `_py`, from
the chart builder or toggle that made it). Each case draws a chart, takes its
script, and runs it in real Python in a folder holding the files, with
matplotlib's drawing calls recorded. What it drew must be what the page drew:
every line point for point (to 1e-9) with its name, colour, width, dash and
panel; every CI and SEM band's edges and the SEM hatching; the legend, in the
page's order; each panel's axes, lin or log over the range on screen, their
titles, and on a log axis the labels, as Plotly writes them; the background's
phases and the panels' labels; and no line given as its numbers. The file is
built in the page with h5wasm: realisations with a NaN in one, a table of
statistics, mean and sigma attributes, constants, a radionuclide group with
a probabilistic member among deterministic ones (Show Total's bands), a group
of tables of statistics with the `_total_` of the summed files (the Total and its
bands from `_total_`), a second file, and a probabilistic /time. Last, a file named and filled to break
out of a string literal, a comment or the page (quotes, triple quotes, CR, LF,
U+2028, a bidirectional override, `$…$`, `<img onerror>`): its script must
parse with no INJECTED name anywhere in its syntax tree and no file text in a
comment, and run; the page must not have run anything. With an axis's unit
given a prefix (kyears, mBq/year), the page draws in it and the script draws
the files' values with its labels divided, so its labels must be the page's
and its limits the page's range in the files' units. Then the dialog:
the button, the script shown as text in colour, a line a line, Copy and
Download. Needs h5py, numpy and matplotlib. 198 checks.

    python3 test-python.py

`test-icon.py` covers the tab icon, the HDF Group's H cut through its
crossbar in the kvot mark's language, which `scripts/gen-rb-icon.py` draws. The
page links a 32-pixel PNG first, for a browser that will not take an SVG,
then the SVG, and a 180-pixel touch icon; each must decode as a picture of its
size. The SVG must be XML: a comment holding "--" is not, and the browser
drops the icon without a word, leaving the tab blank. It is drawn in the
mark's three tones only, as polygons, and named for the page.

    python3 test-icon.py

`test-eas.py` covers Ecolego assessments (`rb-eas.js`): an `.eas` opens as a
file for each run it keeps, an HDF5 file the page writes in memory in the shape
it reads results in. The assessments are written by the test itself, as
Ecolego 6 and Ecolego 5 wrote them -- a GUID-named result file per run or one
`results.dta`, the index lists named by the run or only by `model.xml`, the
first index fastest or the last -- and every value written encodes its cell,
time and realisation, so one read from the wrong place is a different number.
It drives the run chooser, reads the files back through the page's h5wasm,
draws a group of nuclides and a probabilistic run, checks the Python export
names the run as the HDF5 file it is saved as, opens one by address under a
name that is not `.eas`, reads one again as VS Code does when it is rewritten
on disk (the runs that were open, without asking), and refuses an assessment
without results, a cut-off archive and one that unpacks to more than it says.

    python3 test-eas.py

`test-fig.py` covers MATLAB figure files (`rb-fig.js`): a `.fig` opens as the
MAT-file it is, its figure as the tree of its objects, each a group named by
its place, type and label -- `(1) axes`, `(3) graph2d.lineseries 'half'`,
`(7) text Title '...'` -- with its type, handle and special as attributes and
its properties beside the objects it holds. Selecting the file, the figure or
an object draws the figure in SVG in the information panel, that object set
apart; the test reads the drawing back: the objects by kind, the texts as TeX
made them, the faded and the framed, the figure's size from its Position in
pixels or characters. An object clicked in the drawing is selected in the
tree, and the drawing saves as SVG and PNG. Six figures MATLAB R2023a wrote
(`fig_fixtures.m`: lines and a legend, a subplot of each kind, a window of
controls, two figures in a file, a compact one, a tiled layout); three the
test writes itself: one as releases before R2014b saved them, its legend an
axes of its own, a hostile one, one nested too deep; and a `.fig` that is an
Xfig drawing, refused.

    python3 test-fig.py

`test-json-xml.py` covers JSON and XML files (`rb-json.js`, `rb-xml.js`): each
opens as an HDF5 file the page writes in memory, a group for an object or an
element and a dataset for a value -- numbers as numbers, so an array of them
is a vector or a matrix that draws as any does -- and an array of records, or
elements of one tag that are records, as a table of columns. The files are
written by the test: JSON of every kind of value, JSON as Python writes it
(NaN, Infinity) with comments and trailing commas, JSON nested too deep; XML
as DarcyTools and GDAL write it (Fortran numbers, a list between |, a decimal
comma), attributes, text beside elements, entities, CDATA, namespaces,
UTF-16 and ISO-8859-1; broken files of both, refused saying where, an entity
bomb, an external entity, an HTML page; markup in every name and value.
Why an XML file is refused is the browser's XML parser's to say, and its words
changed under the test in Chrome 159, so the test checks only what the page
adds to them: the file, that it is no XML, and the line and column; and what
it takes away, the pointer to libxml2's own functions that ends one of them
("see xmlCtxtSetMaxAmplification"). One reason the page says in words of its
own (rb-xml.js XML_OWN_WORDS), whatever the parser calls it: entities that
expand past the parser's limit, as an entity bomb's do ("Maximum entity
amplification factor exceeded" in Chrome 159, "Entity too big" before). The
test checks those words for a bomb in text, a bomb in an attribute value and
one entity referenced 50,000 times.

    python3 test-json-xml.py

`test-edge-cases.py` covers cases at the edge of what the page meets, each
where it once failed, in a file it writes with h5py. A dataset of three
dimensions whose `index` attribute is an empty list must export: its Excel
sheet was once a grid of no columns and Infinity rows, which never finished,
and its CSV began with an empty line. A column and a vector whose `index` is
one name kept as a string must be headed by that name, not by its letters. A
group of radionuclides must be drawn in a page given no frame
(`requestAnimationFrame` stubbed) and in a tab behind another, both of which
once drew nothing, and a group marked `time_dependent = 'true'`, lower case,
must be drawn as a group. A chart drawn in place of one over a background must
take away that one's tooltip and its listeners, and taking it away must not
make one on a page that has drawn no chart. A group whose rows could not
be fetched is opened again and fetched again, and two callers asking for one
group's rows at once are both answered when the rows are there. A union of
the files' trees that works out no paths must keep none as its filter (the
page never asks for one below two files, so the test asks by hand). Two
MAT-files, figures, JSON or XML files are told apart in a legend without their
ending, and the page's words about the files it opens must not call them all
HDF5. Last, it opens a file while the h5wasm script is held back eight seconds
(the file waits for it) and while the script cannot be fetched (the file is
refused at once, saying why), by holding the script's request in Chrome.

    python3 test-edge-cases.py

`test-values.py` covers the Values, Contents and Path parts of the
information panel (`rb-values.js`). A dataset of more than one value shows its
values as a table: a column for a vector, rows and columns for a matrix, and
of an array of more dimensions the matrix of its first two at one place in the
others, chosen in a field that is read as it is typed and never written back.
Every row is there to scroll to and only those in view are in the page, on
rows of 24 px under a heading that stays in place, every name of it and not
the corner alone: the test scrolls a vector of 100,000 to its end and counts
the rows in the page. The time stands beside
each row of a series, and the columns are under the names an `index`
attribute gives them. A cell has six significant digits and the one clicked
every digit; the line over the table says how many values there are, the
least, the greatest and the mean of those that are numbers, and how many are
not. Copy takes the table for a spreadsheet, a tab between two cells and none
inside one, of an array the slice on show and of a wide matrix every column,
and where the browser refuses the clipboard the line says that and what to
do; Download CSV has the whole dataset, a matrix of 360 values among them; a
table of 1,000,001 rows is drawn for its first million, says so, and is not
copied. A group shows what
it holds, each name a button that goes to it in the tree, through groups not
yet opened and with a search that hides it put away; the first 200 are
listed and the rest asked for. The path has each group on the way as a
button, and a button that copies it and says so, or that it could not; read
as text it is the path alone. A name, a value and a column name with markup
in them stay text. One value, and a dataset that holds one, keep the line
they had (Data Preview). The file is made in the page with
h5wasm and opened in memory and then lazily, and every table and list must
come out the same either way; two files combined (∩) have a table each. The
clipboard and the saving of files are stand-ins. Where the page has no table
or no list to read, the part that reads it is a failed check that says at
which line it stopped, and the test goes on to its count. A part runs alone
when named: `memory`, `lazy` (both, for the comparison of the two), `two`.
226 checks.

    python3 test-values.py

`test-keys.py` covers the tree by keyboard (`rb-keys.js`), the lines of the
tree's menu that are about the row, and the line under the search box. The
tree is one stop of the Tab key, and in it a cursor goes from row to row: Up,
Down, Home, End, Page Up, Page Down, Right into a group and Left out of it,
and a name's first letters, where a letter pressed again goes on to the next
name with it, a capital is its letter, and a space typed while a name is
typed is of the name and selects nothing. The cursor does not go to a row a
search hides, and Right on an open group with nothing in it stays on it. Enter or Space selects the cursor's row as a click does, and
with Ctrl as a Ctrl+click does. Moving the cursor selects nothing, which the
test checks by the selection and the chart staying as they were. Shift+F10
opens the row's menu under the row, and so does a menu asked of the tree
itself with no button pressed, which is how a screen reader's own command
asks; the ring is 2 px wide; a press of the mouse moves the cursor and
shows no ring; `/` puts the keyboard in the search box unless a field has it
or a dialog is open, and Down from the box goes to the first row found. The
tree and its rows have the roles, levels and states a screen reader goes by
(tree, treeitem, group, aria-level, aria-expanded, aria-selected,
aria-activedescendant), kept as groups are opened, closed and selected by
key, by mouse and by a search, and in a tree drawn again. The menu's lines
for a group, for a dataset and in VS Code; Copy the path; Open every group
below, which stops at 500 groups and says so, on a file of 520 groups made in
the page; and Close every group below. Under the search box: no line before anything is typed, how many were
found, Nothing found, no line for an empty box, and where a file had as many
matches as a search loads, that there may be more. Keys and clicks are CDP's;
the clipboard is a stand-in. A line of the menu is pressed once the menu is
there, and the tree is read once its rows are what the line makes them, each
waited for up to some seconds, and the test prints a line where it had to
wait. Before it waited, four checks failed once on a page with nothing
changed, while three test pages ran at once on a machine at work: the four
that fail when Close every group below is not pressed. That the menu came
after the press is the likely reason and was not seen. A part runs alone when
named: `keys`, `many`. 87 checks.

    python3 test-keys.py

`test-layout.py` covers Help, the chart's menu, the two bars that are dragged
and a narrow window. The ? at the files bar's right end opens the page's
help, the text the page starts with, in a panel at the window's right side:
under the files bar, down to the footer, 480 px wide, with the keyboard in it.
The tree and the chart beside it still take a click; Escape, with the
keyboard in the panel or on the ?, the × and the ? close it and give the
keyboard back; opened again it is at its start and not where it was left; in
the full window it reaches the window's foot. A right-click on a chart opens a menu (`rb-export.js`): Copy
the chart, Save as PNG, Save as SVG, the data as CSV and as Excel, and for a
time chart the Python that draws it, which a histogram's menu has not. On a
light page a picture is saved on white paper, 2400 by 1600 dots as its file
says, and an SVG on none, and the chart has its own ground back after each; on a dark page, where the chart's
lines and letters are light ones, a picture keeps the chart's ground. The
ground is read as Plotly is asked for the picture. The test sets the theme
itself for these: a page whose visitor has not chosen one follows the
browser, so on a Mac in its dark mode the page was dark at an address it had
not been opened at before, where a picture has nothing done to its ground,
and three faults of the light page's pictures passed unseen. A press
elsewhere and a scroll of the panel close the menu; the menu is waited for
before anything is done to it, and what a line saves is waited for and not
read after a fixed time. The page's help said that a right-click on the chart copies it, and
until 2026-12-22 nothing did. The bar between the tree and the panel, and the
bar under the chart (`rb-resize.js`): each is a separator that says its size,
and says it again when the size changes by other means; it is dragged with
the mouse, held at its limits (150 px, and six tenths of the room inside the
container's padding, which is what the style allows), moved by the arrow keys
(16 px, 64 with Shift), Home and End, put back by Enter or a double-click,
and kept for the next visit. Under 720 px of window the tree is above the
panel and the bar sets its height. On a phone's window nothing
is wider than the window, a width kept from a wide window is no height, the
search field is 16 px, a finger drags the bar, and Help is as wide as the
window. What is saved or copied goes to stand-ins. A part runs alone when
named: `help`, `chart`, `bars`, `narrow`. 74 checks.

    python3 test-layout.py

The extension in `rb-vscode/` also runs `characterise.py`'s steps, inside
VS Code (`rb-vscode/test/characterise-vscode.py` imports them), which is why
characterise.py only runs its walk when started as a script.

## Nothing here needs a committed data file

`handoff-demo.html` used to fetch a sample HDF5 file to get valid bytes, and
`test-handoff.py` did the same in four places. When the samples were taken out
of the repository that fetch 404ed — which `fetch` does not treat as an error,
so the page posted an HTML error document as though it were a file, rb.html
refused it, and the check that waits for `rb-opened` waited for ever. The demo
now builds a small file with h5wasm instead, which is what a page that produces
HDF5 data would really do, and the test uses that same builder. Neither needs
anything from `rb/data`. `test-axes.py` builds its overlay file the
same way, and `test-constants.py` its three files. `test-eas.py` writes its
Ecolego assessments in Python, into a temporary folder, with `eas_fixtures.py`,
which the VS Code extension's `test-vscode.py` uses too.

The one exception is `fixtures/lzf.h5` (26 KB, made-up values), which h5wasm
cannot write: writing LZF needs the very plugin `test-lazy.py` checks is
fetched. `fixtures/make-lzf.py` makes it again with h5py. The files MATLAB
wrote are the others: `matlab-v4/v7/v73.mat` (`mat_fixtures.m`) and the six
`figure-*.fig` (`fig_fixtures.m`), made-up values all, written once with MATLAB
R2023a; `test-fig.py` checks that no figure keeps a home folder.

## The padded probabilistic fixture

`prob-fixture.h5` is a small padded probabilistic file: `/time` and `/grp/DS`
both have shape (40, 8) with `probabilistic=1` and `n_times=[40, 37, 34]`, so
only three of the eight columns are real iterations. The y values are encoded as
`k * 1000 + t`, which makes the iteration identifiable from any single value.

None of the sample files the page can list (`rb/data/`) is probabilistic, so
this fixture is the only way to exercise the code that reads one iteration out
of a padded matrix. It is the case where inferring the stride from the flat
length fails: for iteration 1 the time axis has 37 points and 320 / 37 is not
an integer, so the old length division gave up and returned all 320 values as
if they were a 37-point series. The stride now comes from the dataset shape.
smui's tests read it too (`smui/tests/test_hdf5.py`).

Rebuild it with `build-prob-fixture.py`, which drives h5wasm's writer in a
headless browser (the page itself has no HDF5 writing path).

## Known noise

The search step is not reproducible run to run. On identical code, two runs
differed in six fields:

    /search/Am*1/hidden              809 -> 758     (and matches 15 -> 14)
    /search/Am-241/hidden            441 -> 391     (and matches  8 ->  7)
    /search/biosphere/vault_A/hidden   1084 -> 1083
    /search/zzz-no-match/hidden     1520 -> 1519

Lazy tree loading races the search filter: the background expansion that pulls
matching paths into the DOM may or may not have finished when the counts are
taken, so hidden rows swing by about fifty and match counts by one. The swing
is not ±1, despite what this section used to claim.

Treat a diff confined to `/search/**` as inconclusive rather than clean — if it
matters, run the unchanged code twice and compare those two runs, which
separates the noise from a real change. A diff touching any field outside
`/search/**` is a real change.

A group's chart waits for the browser's next frame before it is built, so that
its loading box is painted first (`yieldForPaint` in rb-utils.js, in
`createRadionuclidesChart`), but no longer than a quarter of a second: a page
in a tab behind another, or in a browser whose display has turned off, is
given no frame. Before that wait had an end, a page given no frame drew no
group's chart and reported no error, and it was seen once in a run of
`test-chart-switch.py` that began nine seconds after the Mac's display had
turned off: every check of a group's chart failed and every other passed.
`test-edge-cases.py` now draws a group's chart with no frame. Every wait for a
frame in the page goes through `frameOrTimeout`, so a run that fails in that
shape again points at a new wait for a frame that has no end.
