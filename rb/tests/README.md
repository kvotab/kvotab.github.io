# Characterisation tests for the Data Browser

These exist to answer one question: **did a change to rb.html alter its
behaviour?** They do not assert that the behaviour is correct — they record what
it currently is, so a refactor can be shown not to have moved it.

## Running

Serve the site and start Chrome with remote debugging:

    python3 resources/tests/serve.py 8765
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
      --headless=new --remote-debugging-port=9222 --no-first-run \
      --disable-backgrounding-occluded-windows --disable-renderer-backgrounding \
      --disable-features=MacWebContentsOcclusion,CalculateNativeWinOcclusion \
      --user-data-dir=/tmp/rbtest --disable-gpu about:blank

The switches of the second and third line are for a Mac whose screen is locked.
Without them Chrome goes by what can be seen of its window, and then takes a
page in front for a hidden one: a timer of 20 ms takes a second and no frame is
drawn, so that tests are slow, fail here and there, or get no answer. Or it does
not tell a page that another tab is in front of it: `test-edge-cases.py` cannot
look at a page out of view then, and says so.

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

Tests run at the same time need a browser each, with a port and a profile folder
of its own; the port is written in the tests, so a second set of them is a copy
of this folder with the other port in it. In one browser they share what the
page keeps there (axis presets, the full window, reference lines), and only the
page in front is given frames: the others' charts come late, and their timers
are held back. A page that another program opens in the same browser puts a
test's page behind it just so; a test that then gets no answer from its page
says which other pages are there. What a test that was stopped half way leaves
behind does not spoil the next: `open_page` takes the reference lines, the open
table and the comparison's choice out of the browser before the page begins. It
waits until the page has loaded, however busy the computer is.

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

### In Safari's engine

    python3 webkit.py            # where Chrome was, on its port
    python3 test-keys.py         # as ever

`webkit.py` takes Chrome's place: it listens where the debugging port would be,
9222 or the port named after it, and does what these tests ask of that port with
pages of WebKit, which nobody sees. `webkit-page.swift` holds them; it is built
as `webkit.py` starts, which takes a Mac with Apple's command line tools. Presses,
moves, keys and dropped files are events of the window the page is in, so what
comes of them is the engine's own doing. That is how it was found that the right
button ticks a file's box there while it opens its menu, that a style changed in
the moment sizes are told counts as an error, which the page then told its reader
of, that its XML parser has words of its own for an entity bomb, and that a quick
drag over the names of columns stopped short of where it ended. It prints too, and
has the computer's theme, light or dark.

It has no answer to requests that a test holds back or answers itself, to a tab
behind another or one that a page opens, to the browser's own dialog for files, or
to fingers, and prints what it was asked for in vain. So these need Chrome:
`test-drive.py`, `test-libs.py` and `test-offline.py`; in `test-smui.py` what is
sent to a second tab; in `test-edge-cases.py` the page out of view and h5wasm held
back; in `test-late.py` all but `waits` and `goes`; in `test-layout.py`, `narrow`, the
finger on the bar; in `test-start.py`, `coming` and what is done on a phone; in
`test-cells.py`, `touch`. In `test-source.py`, `recent`, and in `test-session.py` all
but `closed` need a browser that can keep a file's handle, and Safari gives a page
none. All the others pass in both.

### In Firefox

    python3 firefox.py --firefox /where/it/is/Firefox.app/Contents/MacOS/firefox
    python3 test-keys.py         # as ever

`firefox.py` takes Chrome's place in the same way. It is what PyLAB's tests have
(`pylab/tests/firefox.py`, whose head says what it can be told), with what is asked
for here besides. Firefox need not be installed, a copy in any folder will do; it
gets a profile and a home folder of its own, which go when this ends, and is neither
seen nor heard. That is how it was found that a table of more than 370,000 rows lost
the names of its columns as it was scrolled, that XML which is not well formed was
opened as if it were a file, and that the scroll bar lay over the buttons at the
right edge of the panel.

What fails there was looked into, and fails for the sake of the remote control or of
Firefox's own ways, not of the page. The mouse is moved from one whole pixel to another
(`test-axes.py`, `test-prefix.py`: a time beside 1,000 years), and a finger does not
scroll (`test-cells.py`, `touch`). The dialog for files is dismissed as it opens
(`test-session.py`, `asked`), no tab is in front of another (`test-edge-cases.py`),
and there is no handle of a file (`test-source.py`, `recent`). Whether the page can be
an app is asked of Chrome (`test-offline.py`, `app`). Text boxes and scroll bars have
other sizes than Chrome's (`test-reflines.py`, `test-layout.py`). All the others pass.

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
It covers too what such a file is called: as its address reads, or as it is
written where a % in it is no escape.

`test-drive.py` covers the Google Drive button (`rb-drive.js`). A real
sign-in needs the Google Cloud project named in `rb-drive-config.js` and a
person at Google's window, so the page's own code runs against stand-ins
served at Google's real addresses through Chrome's request interception (CDP
`Fetch`): a project for the config file, Google's sign-in and picker
scripts, and the Drive API's file requests, CORS preflights included, so
nothing goes to Google. The stand-ins take Google's documented names; what
Google's real scripts do with them is left to a run with the project. With
the config empty, or its file missing, neither the Open menu, the start screen
nor the help names it and nothing is fetched from Google; with a project,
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
installs nothing, so that takes the Google Workspace Marketplace. And files of
one name: two from Drive, or one from there and one from the disk, are open side
by side, each with its own values, and one of them picked again takes its own
place. The file with the 5 MB datasets is made in the test with h5py and numpy.
138 checks.
RB_TEST_HTTP and RB_TEST_CDP choose other ports than 8765 and 9222.

    python3 test-drive.py

`test-sample.py` covers the Sample Data dialog. The page makes two runs of
made-up numbers itself (`rb-example.js`), so there is always something to open;
files published with the page are listed after them, not ticked. None are
committed — they were taken out so as not to publish them — and they may come
back later. A missing manifest means the same thing as an empty one and does
not show `HTTP 404` as though the page were broken; a name whose file is not
there yet is reported by name; and a manifest that is not JSON still counts as
a fault, with the made-up runs there to open all the same. These say in their
attributes that they describe nothing real, hold no value that is not a number,
and are the same each time they are made. The manifest is stubbed by replacing
`window.fetch`, so the test says nothing about what happens to be in `rb/data`
when it runs.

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
the right end, the ? that opens Help (`test-layout.py`) and the full window; and
by the tree's heading, for two files ticked or more, ∅ ∩ ∪ and ≠
(`test-compare.py`). In the full window: no
site header or footer, the kvot mark going home and the light/dark switch
beside the button, kept in `kvot.rb.full` and put on by the page's head
before the first paint (a probe records the page when the parser inserts
rb-tabs.js, before the page's script runs). With sixteen files the boxes wrap,
and the kvot mark, Open and the right end stay on the first row. Last, a
phone: the boxes scroll sideways with Open and the button in sight. While files
are read a line beside Open says what is being done: on one line, with a ring
that is seen to turn in either theme and, where it is known, how far it has come,
over the boxes, none of which moves for it, and on a phone in their room. One
file is not counted, several are. Clicks and keys are CDP's.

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

`test-line-colours.py` covers the lines' colours in the dark theme
(rb-chart-axes.js). The colours of `NAMED_LINE_STYLES` are made for white paper:
what stands off the dark plot by less than 3:1, Tc-99's navy among it, is drawn
lighter there with its hue kept, just far enough, and black in the text's colour.
Every other colour is left alone, no two colours of the table become one, and
each finds its way back when the theme changes, on the lines, their bands and
their realisations. The Python script and the Excel workbook have the table's own
colours whatever the theme. 20 checks.

    python3 test-line-colours.py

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
other file there. The legend lists the lines in view, in whichever panel they
are in view on that panel's own axes, and follows a zoom of a y axis alone. A
line is in view as it is drawn, also where it only passes through from one time
point to the next, as every line does in a chart zoomed to a time between two of
them. A group whose index list is Pathways, and one whose is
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
file is built in the page with h5wasm. 18 checks.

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
points of `/time` and drawn against them. Last, what is selected together: of a
file with no `/time` but its group's own, and of one whose realisations have a
time each. A part runs alone when named: `memory`, `lazy`, `several`.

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
`always` or `never`) is checked on stand-ins, and the functions that the worker
has copies of, as it cannot share the page's scripts, word for word.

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
along the way, answers the question by replacing `rbAskConfirm`. And the
keyboard in the page's dialogs: Tab goes round in one and does not leave it,
past what is folded away in it; Escape closes it, and the keyboard is back
where it was. A part runs alone when named: `questions`, `dialogs`.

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

`test-python.py` covers *Python for this chart* in the Export menu
(`rb-chart-python.js`): a matplotlib script that draws the chart on screen, computing each line from the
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
the menu's line, the script shown as text in colour, a line a line, Copy and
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
Ecolego 6, 5 and 4 wrote them -- a GUID-named result file per run or one
`results.dta`, the index lists named by the run or only by `model.xml`, the
first index fastest or the last, and for Ecolego 4 a `results.dta` that is an
object as Java writes one, which `eas_fixtures.py` writes too -- and every value
written encodes its cell, time and realisation, so one read from the wrong
place is a different number. A run starts and ends where the assessment says,
or, where it says nothing or 0 of both, at its first and last output time; an
archived run that leaves out its unit of time has the model's. One in which
nothing depends on time opens without a `/time`, its outputs one value each, or
one per realisation, and says so. Java objects that lie are refused in words,
and so is each of some thousands of copies of a result file cut short or
changed in a few bytes, unless it still reads: none may hang the page or fail
in the browser's own words.
It drives the run chooser, reads the files back through the page's h5wasm,
draws a group of nuclides and a probabilistic run, checks the Python export
names the run as the HDF5 file it is saved as, opens one by address under a
name that is not `.eas`, reads one again as VS Code does when it is rewritten
on disk (the runs that were open, without asking), and so by the ↻ of one
opened from a place on the disk, both of two runs opened one after the other;
chosen again, it asks which runs. It refuses an assessment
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
controls, two figures in a file, a compact one, a tiled layout); four the
test writes itself: one as releases before R2014b saved them, its legend an
axes of its own, a hostile one, one nested too deep, one with a line break in a
legend and an image of three columns; and a `.fig` that is an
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
amplification factor exceeded" in Chrome 159, "Entity too big" before, "Entity
reference expansion limit reached" in Safari, and no reason at all in Firefox).
The test checks those words for a bomb in text, a bomb in an attribute value and
one entity referenced 50,000 times, which Safari's parser reads: then it is to
be there whole.

    python3 test-json-xml.py

`test-edge-cases.py` covers cases at the edge of what the page meets, each
where it once failed, in a file it writes with h5py. A dataset of three
dimensions whose `index` attribute is an empty list must export: its Excel
sheet was once a grid of no columns and Infinity rows, which never finished,
and its CSV began with an empty line. A column and a vector whose `index` is
one name kept as a string must be headed by that name, not by its letters. A
group of radionuclides must be drawn in a page given no frame
(`requestAnimationFrame` stubbed) and in a tab behind another, both of which
once drew nothing. Behind another tab a page's timers are held back too, so
there `setTimeout` is stubbed as well, and a file must open all the same, its
tree be drawn and names in it be searched; what is waited for is asked from
outside the page. A group marked `time_dependent = 'true'`, lower case,
must be drawn as a group. A chart drawn in place of one over a background must
take away that one's tooltip and its listeners, and taking it away must not
make one on a page that has drawn no chart. A group whose rows could not
be fetched is opened again and fetched again, and two callers asking for one
group's rows at once are both answered when the rows are there. A union of
the files' trees that works out no paths must keep none as its filter (the
page never asks for one below two files, so the test asks by hand). Two
MAT-files, figures, JSON or XML files are told apart in a legend without their
ending, by the words that differ in their names and never by a number alone,
and the page's words about the files it opens must not call them all
HDF5. Last, it opens a file while the h5wasm script is held back, for eight
seconds after the file was asked for (it waits for the script), and while the
script cannot be fetched (the file is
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
inside one, of an array the matrix on show and of a wide matrix every column,
and where the browser refuses the clipboard the line says that and what to
do; Download CSV has the whole dataset, a matrix of 360 values among them; a
table of 1,000,001 rows is scrolled to its last, and is not copied, which it
says. A group shows what
it holds, each name a button that goes to it in the tree, through groups not
yet opened and with a search that hides it put away; the first 200 are
listed and the rest asked for. The path has each group on the way as a
button, and a button that copies it and says so, or that it could not; read
as text it is the path alone. A name, a value and a column name with markup
in them stay text. One value, and a dataset that holds one, keep the line
they had (Value). The file is made in the page with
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
test checks by the selection and the chart staying as they were. A
file read again has its tree drawn as it was, the cursor on the row it was on.
Shift+F10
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
named: `keys`, `many`. 89 checks.

    python3 test-keys.py

`test-layout.py` covers where Help lies, the chart's menu, the two bars that are
dragged and a narrow window. The ? at the files bar's right end opens the page's
help, whose text is `test-help.py`'s, in a panel at the window's right side:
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
read after a fixed time. Each file is named after what the chart is of. The bar
between the tree and the panel, and the
bar under the chart (`rb-resize.js`): each is a separator that says its size,
and says it again when the size changes by other means; it is dragged with
the mouse, held at its limits (150 px, and six tenths of the room inside the
container's padding, which is what the style allows), moved by the arrow keys
(16 px, 64 with Shift), Home and End, put back by Enter or a double-click,
and kept for the next visit. Under 720 px of window the tree is above the
panel and the bar sets its height. On a phone's window nothing
is wider than the window, a width kept from a wide window is no height, the
search field is 16 px, a finger drags the bar, and Help is as wide as the
window. The title of the y axis stands beside the axis's numbers, however long
they are, and a picture that cannot be made is said, the chart with its own
ground again. The legend is beside a chart's lines where that leaves them 240
pixels of its width, and else under them, just below the name of the axis
however high it is and at most half the chart: for a group, for one of forty
nuclides and for a preview, and again when the window is made wide and narrow.
The chart's buttons all fit a phone's width, and the workbook and the Python
script have the legend at the right with room for it, whatever the page has.
The panel's own scroll bar stands beside what it scrolls, and the chart is as
wide, and not drawn again, when there is nothing to scroll.
What is saved or copied goes to stand-ins. A part runs alone when
named: `help`, `chart`, `bars`, `narrow`, `legend`. 88 checks.

    python3 test-layout.py

`test-place.py` covers the reader's place while the files change (`rb-place.js`).
A file opened, ticked, moved, read again or closed changes that file's tree and
leaves the others as they were: their groups open, the rows in view in view, the
selection and its chart not drawn again. A file read again has its selection
drawn from what it holds now, on the axes the chart had. ∅, ∩ and ∪ keep what is
open and selected as far as the new tree has it, a file unticked and ticked
again leaves the mode as it was, and files that share nothing are shown apart. A
row is marked selected by its path and its file. A search stays in its box and
is looked for in the new tree; put away, it leaves no arrow drawn open over a
closed group, and nothing hidden in the tree of a file unticked meanwhile. Parts:
`apart`, `modes`, `search`. 55 checks.

    python3 test-place.py

`test-selection.py` covers what `rb-selection.js` adds to a click. Shift with a
click selects the datasets in view from the row chosen last to this one, or the
groups that draw a chart where both are groups, and with Ctrl adds them: at most
a hundred. Shift with the tree's keys draws the range out, marked at once and
drawn when the keys rest. The two arrows by the tree's heading, and Alt with an
arrow key, go back to the selection before and forward again, with the axes its
chart was left with, past what an unticked file holds, its rows brought into
view. The keys are taken with no step left too: Alt+← is the browser's own way
off the page. Parts: `range`, `keys`, `steps`. 70 checks.

    python3 test-selection.py

`test-source.py` covers where the open files came from (`rb-source.js`) and the
list of those opened before (`rb-recent.js`). Where the browser gives a handle
to a file: two of one name are open side by side, the same one chosen again is
read again, one that has changed on the disk is marked with ↻ and read again
with its selection kept, and one half written or gone is said. Without handles,
as in Safari and Firefox, the reader is asked which of two of one name it is.
Files and folders are really dropped on the page (CDP's
`Input.dispatchDragEvent`), and a folder's files are listed to choose among. The
list of files opened before is kept over a reload, and an address with a token
in it is never on it. A link names a file and what is to be selected in it. And
what a right-click on a file's box offers, which leaves its tick as it was. The
files with a handle are in the browser's private file system
(`navigator.storage.getDirectory`), whose handles are the real thing: they
change, and can be taken away. Parts: `disk`, `asked`, `drop`, `recent`,
`address`, `menu`. 74 checks.

    python3 test-source.py

`test-compare.py` covers the comparison of two files, or two groups
(`rb-compare.js`), which ≠ by the tree's heading opens. Two small files hold
every kind of difference, each worked out by hand: another value, a value missing
in one, another size, another type, a group in one and a dataset in the other,
what one of them has alone, attributes. The lists are read back with their order,
their filter and their limit. Series whose times differ are held against each
other by the straight lines between their points, over the times in both, with a
step and a gap in them; years are not held against seconds. Two files read lazily
are read only once that is asked for, and give the same lists; a comparison is
stopped half way; a file is closed, or read again, while one goes on. A name in a
list is gone to with the trees apart and in each merged tree. Copy, CSV and the
Excel workbook have every digit, and text that looks like a formula as text.
Parts: `values`, `lines`, `large`, `follow`, `panel`, `files`. 95 checks.

    python3 test-compare.py

`test-lines.py` covers the table of the lines under a time chart
(`rb-lines.js`): each line's peak and its time, its value at a time, its share of
the total and its integral, worked out by hand for a small file, over all times
and over those in view, with a prefix, on a log axis with a time of 0, in panels
of different units and with two files. The time that was typed is the same time
where the axis gets a prefix and in a chart whose file counts in thousands of
years, and is let go in one that counts in days. Then its order, a time typed or
clicked in the chart, a line hidden in the legend, a name gone to, and the table
copied and saved with every digit and open again on the next visit. A table too wide for
its place has a bar, and what follows is under it from the first: in Safari's
engine it lay over the bar until the next press. A band and a realisation
dotted over a mean are no lines of it. Parts: `numbers`, `table`.
53 checks.

    python3 test-lines.py

`test-reflines.py` covers the reference lines (`rb-reflines.js`), a dose limit or
a time: made, changed, put off and taken away in the axes' window and from the
chart's menu, in the unit of an axis whatever prefix it or another chart has, and
kept for the next visit. The unit chosen for the next one stays chosen, and where
none can be made the window says why. The axes on auto range take them in with room for the
name, and a zoomed one stays; a value a log axis has no place for is not drawn;
with panels each is in the panel of its unit. The Excel workbook has them as
series, the Python script draws them (it is run with matplotlib), the picture
shows them, and the table of the lines gives the peaks in per cent of them.
Parts: `window`, `axes`, `exports`. Needs h5py, numpy and matplotlib.
83 checks.

    python3 test-reflines.py

`test-preview.py` covers what the preview of values that do not vary over time is
drawn against (`rb-chart-against.js`): as a line or a scatter, a vector against
its file's time points without being asked, against another vector of its group or
of one above it, or against its place; a matrix by its columns or its rows, and as
a heatmap one with more of them than a browser's picture has dots a side; two
files each against its own; and the same of a file read lazily, whose values come
later. The choice is kept for what is selected next. Series selected together
with values that are not drawn: the chart says what is left out. And a chart
overtaken by another selection while it is prepared is not drawn over it. Parts:
`vectors`, `several`, `matrix`, `lazy`, `note`, `late`. 64 checks.

    python3 test-preview.py

`test-scales.py` covers what a file says of its values beside them, and which part of
an array is looked at (`rb-scales.js`). A file as NetCDF-4 has them, written in the
test: a map at a time, by its longitudes and latitudes whichever way they lie in the
file; a depth, which counts downwards; stations by name; a series against its dates; a
line through an array. The fields of the chart and of the table under it, which follow
each other, at the place typed, slid to or left at in another array along the same
times; rows and columns that change places; and a field that is never written in under
the hands that type in it. Packed numbers (`scale_factor`, `add_offset`, `_FillValue`,
`_Unsigned`) as what they stand for, in the comparison and the Python script too. Dates
by the calendars that have ours, the old one before October 1582 among them, and
numbers where a calendar has not. A matrix of 7.5 million values, a line of 1.5
million with one peak, and a dataset of 641 MB that is read a part at a time. What is
saved: the chart's CSV and the dataset's with the coordinates round the values, and
workbooks with dates that are dates. And all of it the same in a file read a piece at
a time as in one in memory. Parts: `maps`, `lines`, `views`, `packed`, `dates`, `big`,
`files`, `lazy`. Needs h5py, NumPy and openpyxl. 106 checks.

    python3 test-scales.py

`test-formats.py` covers the files that are not HDF5 and are read as it is: NetCDF of
the classic formats (`rb-netcdf.js`), NumPy's `.npy` and `.npz` (`rb-numpy.js`), tables
in text with whatever stands between their columns (`rb-table.js`), what is packed with
gzip or zip (`rb-packed.js`), and what kind of file it is at all, by its first bytes and
not by its name (`rb-kinds.js`). The files are made in the test by the formats' own
descriptions or by NumPy, and what the page makes of each is compared with what went
in. Damaged ones, those cut short and those of kinds the page does not open are refused
in words, each kind in its own. Parts: `netcdf`, `numpy`, `tables`, `packed`, `others`.
Needs NumPy, and SciPy where it is there, to read what the test writes. 156 checks.

    python3 test-formats.py

`test-libs.py` covers the libraries from other servers (`rb-libs.js`): the page there
before they are, each had from a second server where the first has none or does not
answer, and one that none has said to be missing where it is missed, with a way to try
again; and the worker that makes one tree of what files share, which has HDF5 for itself:
it is started ahead once there are two files, and not before, and the page does without
it where that HDF5 cannot be had. The servers are played by the test. Parts: `before`,
`another`, `none`, `silent`, `worker`. 37 checks.

    python3 test-libs.py [part ...]

`test-cells.py` covers the table of values as a spreadsheet (`rb-cells.js`) and the
statistics (`rb-statistics.js`): cells chosen by a press, a drag, Shift and the keys,
with how many they are, their sum and their mean under the table, copied as they stand
in the file; a row or a column gone to by its number; three million rows scrolled to the
last; of an array with more columns than a page has, a part at a time; small numbers
with the digits that tell them apart; a finger's drag, which scrolls. The statistics are
NumPy's to the last digits, for values whose squares are past what a number holds, or
lost, and for whole numbers of 64 bits. And how a dataset is stored: its chunks, its
filters, its size in the file. Parts: `cells`, `keys`, `rows`, `statistics`, `digits`,
`facts`, `parts`, `touch`. 135 checks.

    python3 test-cells.py

`test-search-attributes.py` covers the search by what attributes say
(`rb-search-attributes.js`): `@unit` finds what has such an attribute, `@unit=Bq` where
it says that, `@=soil` in any of them; what was found stands beside the name. In one
file, in several, in the merged trees, in a file read a piece at a time, and while
another word is typed. Parts: `one`, `several`, `piecemeal`, `meanwhile`. 55 checks.

    python3 test-search-attributes.py

`test-messages.py` covers what the page tells its reader (`rb-messages.js`): the banner,
how long it stays and that it stays while the mouse is on it, and errors that nobody
foresaw, or that come of what was selected; the sign in the files bar and the list it
opens; and the report of a problem, which has the page's version, the browser, what was
told, and of the open files their kinds and sizes but not their names, to be read and
changed before it is copied or put in an e-mail. Text from a file stays text in all of
them. Parts: `banner`, `list`, `report`, `phone`. 53 checks.

    python3 test-messages.py

`test-session.py` covers what was open (`rb-session.js`). A file just closed is offered
back for a while, by the line or by Ctrl/Cmd+Z, with its place, its tree and its
selection, and its memory is let go when it is not taken. A page loaded again offers to
go on from the last visit: the files, those ticked, the open groups, the selection, the
chart's settings and its axes, compared as a whole with what they were. Files that are
gone, changed or not let be read are told of and the rest opens; what came from another
page, from Google Drive or by an address with a token is never kept. Where the browser
gives no handles the files are chosen again. Parts: `closed`, `visit`, `less`, `asked`.
51 checks.

    python3 test-session.py

`test-late.py` covers what comes late, when its reader has gone on to something else. In
a file read as it is looked at, the values of a dataset are held back once it has been
chosen: its row is marked at once, after a moment the page says what is being read and
dims what it shows, and a picture, a table, a script or a sheet of paper made meanwhile is
called after the chart that is on the page, not after the one that is to come; a switch
does not empty that chart, and its axes and a preset saved from it are not given to the
next. A file that a link names, the last visit and the example leave what has been chosen
since, and the page as its reader has it: its trees apart or as one, its switches, their
own files before those that come. An address asked for in a dialog that was put away
neither shuts the next one nor writes in it; two files of one name on their way at once
are both opened; and a row that has to be fetched does not take the choice, or a file
being closed the keyboard, from who has gone elsewhere. And a file that another page hands
over is not asked for until the last of the page's scripts has come: where one was still
on its way it was refused. The answers are held by the test, so that something is done
between the question and the answer. Parts: `waits`, `link`, `visit`, `dialog`, `names`,
`goes`, `handed`. 52 checks.

    python3 test-late.py

`test-start.py` covers what is shown before anything is looked at, and what stands over a
chart (`rb-start.js`, `rb-chart-base.js`, `rb-export.js`): the start screen, whose
endings are those the browser's own dialog is given; a file on its way from the address
in a link or from another page, which is said from the first thing painted, with the
start screen back where none comes; the panel with nothing selected, with what each file
holds; a chart's heading, the rows of its controls and the part of the help its (i)
opens; the Export menu, by the mouse and by the keys, with what it has for each kind of
chart; the names of the files it saves, whatever the dataset is called; and the chart's
own buttons. On a phone too. Parts: `start`, `coming`, `nothing`, `head`, `export`.
86 checks.

    python3 test-start.py

`test-histogram.py` covers what a histogram shows of values with a long tail
(`rb-chart-preview.js`): the axis has the bulk of them, in bars of a round width that
show their shape, it is said how many lie outside, and a double-click has them all; the
bars' heights are the density of all the values either way. Of values whose squares are
past what a number holds, or lost, and of a great many that are nearly all the same
there are no more bars than can be seen, where Plotly makes up to a million. The curve
of a distribution is scipy's, however skewed, with an area of 1; and the colours of a
matrix's logarithms are named by the values. Parts: `tail`, `density`, `powers`. Needs
h5py, NumPy and scipy. 74 checks.

    python3 test-histogram.py

`test-help.py` covers the page's help (`rb-help.js`, `#rbHelpText` in `rb.html`): its
parts and the way to each, its search with the words marked where they stand, the version
and *Report a problem* at its foot; and that what it says holds where that can be looked
up: the names on the page's buttons, its numbers, its keys. It says what the page does
and nothing of how it was. Parts: `parts`, `search`, `foot`, `text`. 37 checks.

    python3 test-help.py

`test-offline.py` covers the page without a network, and as an app (`rb-sw.js`,
`rb-offline.js`, `rb.webmanifest`). It runs a proxy that everything the browser asks for
goes by, which answers for the site out of the repository and can be cut off or fall
silent; so it needs the browser, but no server. After the first visit all that the page
is made of is kept, and nothing of a data file; with no network the page starts, opens
files, one of them a piece at a time, and draws them; on a network that never answers it
starts from the copy. A new version lost half way leaves the one before it whole, one
that comes whole takes its place, for a file that comes empty an earlier one stands in,
and a file changed on the site under the same address is found by the daily comparison.
The manifest has no fault and names the endings the page opens; the start screen offers
to install it when the browser does; and files the computer opens the app with are open,
beside those that were. Parts: `copy`, `versions`, `app`. 67 checks.

    RB_TEST_CDP=9222 python3 test-offline.py

`test-paper.py` covers the page on paper (`rb-paper.js`, section 24 of `rb.css`) and the
chart as a picture (`chartPicture` in `rb-export.js`). The browser prints, and what is on
the sheet is asked for at the moment it takes it: a chart with what is said of it, light
whatever the theme, and none of the page's buttons and fields; the chart drawn for the
sheet even where the page is on a phone, with every line of a long legend, room for each
panel, and a map whose picture is there; the tables of values, with as many columns as
there is room for and in words which part it is; the comparison, the table of the lines,
a figure, the help. Afterwards the page is as it was. Then the chart copied, saved as a
PNG and as an SVG, in the page's type and with its whole legend, and what is said where
the clipboard may not be written to. Parts: `sheet`, `chart`, `values`, `others`,
`pictures`. Needs h5py and NumPy. 80 checks.

    python3 test-paper.py

The tests from `test-scales.py` on, but for those the list has after this, use `page.py`
in place of `driver.py`: a page with a reader's hands. It presses, types and drops files
as a reader does, waits for what a test goes on from and not for a time, and answers the
page's requests in the servers' place where a test says so. Each page of it has storage
of its own, as a new reader's browser has. The ports are said to it:

    RB_TEST_HTTP=8893 RB_TEST_CDP=9493 python3 test-start.py export

`RB_TEST_WAIT` is how long it waits before it gives up, in seconds, for a computer that is
busy. With `RB_TEST_FAULT` it plants a fault in one of the page's scripts on its way to
the browser, the files untouched, to see that a test fails as it should: the top of the
file says how.

`test-odd-files.py` covers what a file seldom has, and what cannot be opened at
all, with `fixtures/odd.h5` and `fixtures/unclosed.h5`. A dataset of each kind HDF5
has, what the tree and the panel call it, and its values: 16-bit numbers,
enumerations by their names, compounds, 64-bit integers, lists, bytes, datasets
that hold nothing. Soft links, to a group, to a dataset, to nothing and back to
where they are, and one to another file: in the tree, the panel, the search and
the merged trees. The same as CSV and as an Excel workbook, where text that looks
like a formula is text. The kinds and the links also in the file read a piece at a
time, as a large one is. And files cut short, still being written, damaged, empty
and of another kind, a MATLAB 7.3 file among them: refused in words, whichever way
they come, with the others opened all the same. Parts: `types`, `links`,
`exports`, `broken`. 78 checks.

    python3 test-odd-files.py

`test-found.py` has the faults that reading random files showed, with the page on
one side and h5py, NumPy, pandas and openpyxl on the other: each is a file the page
misread, written by the test, and what it has to come to. The parts run alone when
named. `texts`: letters past ASCII in texts marked as ASCII, and those filled up with
spaces. `merged`: one thing in different units in two files, in the titles, the
names of the lines, with a prefix on the axis and without, a CSV and Ratio. `tables`:
a decimal comma in the only column, years as the names of columns, and what of a table
is left out. `whole`: whole numbers that a double would round, in JSON, tables, XML and
an attribute. `chance`: distributions
cut off at a value or that cannot be drawn, and a realisation without a value.
`books`: workbooks with infinity, more points than a sheet has rows, and times in
several units. `records`: NumPy's arrays of records. `numbers`: those that h5wasm has
no way to read (`readOddNumbers`), wherever they are met. `archives`: names in ZIP
archives in the letters of Windows, a Mac and others. `kinds`: HDF5 that is called
.mat, datatypes with a name, one packed number, a place typed past the end, and
numbers of 32 and 64 bits compared. `packed`: times, scales and a background packed
with LZF where the values drawn are not. `ways`: the progress of a download that was
packed for the way, and a file among several from another page that cannot be opened.
`reader`: the worker that reads large files, where it could not be fetched the first
time. `axes`: limits from 0 on a log axis, an integral over times in several units,
and colours that the styles name and nothing gives.

    python3 test-found.py [part ...]

`test-damaged.py` covers files that open and are not whole: what HDF5 cannot
open, list or read is said to be so in the tree, the panel, the chart and its
Excel export, the merged trees, the comparison and a selection that is saved, and
is never shown as an empty group, a list that is short or values that are not
there. A chart whose time points are lost is not drawn over others. A file that
says it ends before it does is read whole, and a mended copy of it is the file as
it was. Compression that no reader knows is not called damage, and a decompressor
that could not be fetched is asked for again. A large file that is changed or
removed on the disk while it is open is said to be, once, and what was read of it
stays, and what could not be read again is not called damaged; a group that could
not be fetched is fetched when it is opened again. Of sound files nothing of the
kind is said, and the three readers -- the page's, the large files' and the
extension's -- hear HDF5 by the same code. Each is done with the file in memory
and read a piece at a time. Parts: `read`, `chart`, `end`, `merged`, `compare`,
`send`, `compressed`, `reach`, `quiet`. 185 checks.

    python3 test-damaged.py

`test-mat.py` covers MAT-files (`rb-mat.js`, in `resources/js/`), which open as an
HDF5 file the page writes in memory: a variable of each kind MATLAB saves, from
the three files MATLAB wrote and from files the test writes in both byte orders,
and damaged and hostile ones, the 7.3 file with one thing in it spoiled among them;
and the preview drawn of a vector and a matrix. 115 checks.

    python3 test-mat.py

`test-group-attrs.py` covers result files that keep the attributes their datasets
share (`time_dependent`, `probabilistic`, `unit`, `columns`) on the group alone.
One session is run on the same results written both ways, each in memory and
lazily, and all four must come out the same. It also asks what counts as *yes* in
an attribute.

    python3 test-group-attrs.py

`test-pdf-exact.py` covers distributions that carry the state of their random
generator: the page draws the numbers the Python code draws, to the bit where only
arithmetic is between, and within 1e-14 elsewhere. `fixtures/pdf-exact.json` holds
what numpy and scipy drew.

    python3 test-pdf-exact.py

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

The exceptions: `fixtures/lzf.h5` (26 KB, made-up values), which h5wasm
cannot write: writing LZF needs the very plugin `test-lazy.py` checks is
fetched. `fixtures/make-lzf.py` makes it again with h5py. `fixtures/odd.h5` and
`fixtures/unclosed.h5` (`make-odd.py`, h5py again, made-up values) hold more
that h5wasm does not write, 16-bit numbers and enumerations among it, and the
mark of a file whose program is still running. `fixtures/whole.h5` is a sound file
and `fixtures/damage.json` which of its bytes to change, and to what, for each kind
of damage (`make-damaged.py`, made-up values; it looks for the places itself, so a
file made anew has its own): `damaged()` in `driver.py` gives a test the bytes of
the file so spoiled. The files MATLAB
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
