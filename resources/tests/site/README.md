# Characterisation tests for the whole site

These answer one question: **did a change alter the site's behaviour?** They do
not assert the behaviour is correct — they record what it currently is, so a
refactor can be shown not to have moved it.

## Running

`resources/tests/serve.py` is `python3 -m http.server` with a longer listen queue
and with connections kept open. With the standard one's queue of five, a page's
burst of module requests loses some and a test fails at random; and with its
connection made and closed for every file, a page of a few hundred modules
loaded test after test is thousands of connections, of which some are not taken
up for a second or more and some never, so that a page is left without a module
and does not start (`net::ERR_CONNECTION_TIMED_OUT` in the browser). The file
says what was measured. It serves the repository on 127.0.0.1.

    python3 resources/tests/serve.py 8765
    rm -rf /tmp/kvottest        # a fresh profile — see Determinism below
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
      --headless=new --remote-debugging-port=9222 --no-first-run \
      --user-data-dir=/tmp/kvottest --disable-gpu about:blank

Then, from this directory:

    python3 characterise.py before      # before the change
    # ... make the change ...
    python3 characterise.py after
    python3 compare.py before.json after.json

`compare.py` prints `IDENTICAL` or lists every field that moved. One full run
takes roughly three minutes and compares 536 fields.

## What is covered

For **every page**: title, header element and tag, nav toggle and its ARIA
state, menu links, footer icon and button counts, theme (applied, stored,
toggled, restored), whether Leaflet is loaded eagerly, the office map's
lazy load and both toggles, and the exported `KVOT` API surface.

Per page, additionally:

| Page | Covered |
|---|---|
| index | project cards, the contact lines and their icons, what can be copied, links, meta description |
| 404 | cards, `<base>` resolution, robots |
| logn | the metrics and the chosen ones, input count, the computed results before and after entering μ and σ |
| proj | a WGS 84 → RT 90 → SWEREF 99 conversion field by field, bulk conversion, zone tables, `fmt_dms`, point-in-zone |
| rdc | element tree, cytoscape/jQuery/Plotly readiness, decay data loaded, selecting an element |
| skbref | rule counts, the guide fixture (loaded into the page from `../../../skbref/tests/suite-rules.js`), SKB collation, chemical-formula detection, rule packs |
| skb_qa_summary | privacy note, which filters there are, that SheetJS is not loaded with the page, `normalize`/`esc`/`csvText` |
| karaoke | language, control and dialog ids, the foyer shown with no player made yet, the page's state, the model's exports, the links under the foyer |
| arsredovisning | **Del A**: a small SIE 4 file written in the test itself is dropped on the page, and the fingerprint records what it said about itself, how many accounts came through, how many stayed unmapped, that the statements balance on their own, the computed resultatdisposition, and — the point of the whole thing — that the iXBRL the page writes passes the page's own checks with no errors. The Word and PDF exports are built from that same document and checked for shape — the title-page block among them, since it is neither heading, paragraph nor table and fell out of the exports until it was given a kind of its own — block counts by kind, the two media types, and the Times metrics that drive wrapping and right-aligned amounts. Every field carries where its value came from — the bookkeeping, a derivation, a calculation, a default, an earlier annual report, or the user's own hand — and the fingerprint records those, since a report that cannot say which of its figures were interpreted rather than read is worth less than one that can. A small .docx is built with the page's own zip writer and read back with its zip reader — the only place those two meet — and the fingerprint records what was recovered from it, where each value came from, and that nothing reached the form until it was asked for. The draft step records that a snapshot round-trips through storage and comes back complete, and — the one line there that is a promise rather than an observation — that no personal number reaches it. **Del B**: the scope block that says the page cannot file anything, the six-step count, every declared control, the three handlingstyper, and the reference headings that say what filing actually requires. A complete iXBRL filing is built in the test file itself and fed through the page: the findings and their levels, the SHA-256 and byte length of the fixture, and that a form organisationsnummer differing from the file's is reported. The page once built the three API request bodies and offered a local mTLS proxy to send them through; that was removed deliberately, since call objects that can never be sent look like a way forward without being one. Its absence is pinned — every id it used, and the module's export surface — so it cannot drift back in unnoticed |
| inkomstdeklaration | the declarations and the periods on offer, the forms of each with the field counts that come from Skatteverket's own field-name tables, and what the *Lägg till blankett* list offers, in its groups; that the century digit is put first (16 for a company, 19/20 for a person), since without it the whole file is rejected; and that the period follows from the last day of the financial year. And, from a small SIE file opened through the page's own file field: every filled row of INK2, INK2R and INK2S with where its amount comes from, the reconciliations, the remarks, and that an amount typed on the tax-adjustment sheet moves the closing sum and the main form with it; that account 8999 lands on the profit row for a profit and on the loss row for a loss, which is visible only as a different field code in the file; that two INK4DU become two `#BLANKETT` records, since Skatteverket requires one per part-owner; the remark on a period that does not match the year, which Skatteverket reports only as an invalid form type; both files, with their time stamps taken out, and that the bytes are ISO 8859-1 with CRLF; that a BLANKETTER.SRU reads back into forms; and that the work is kept in the browser |
| uppsala, solna | the SL board's scripts are all there and the board is mounted, how often it asks and when an answer is old, the relation heading, the Trafiklab attribution link, the link to the other direction, the line diagram with its stations, its two direction lanes and its legend, and that nothing resembling an API key is in the page or in the board's scripts. The trains' positions come through the Worker in `sl/workers/sl-vehicles.js`, which holds the key |

`test-actions.py <page>` covers the control wiring: every element declaring a
`data-on-<event>` attribute is given that event, and its handler must fire
exactly once. Double-firing is the specific regression the design guards
against — a checkbox emits `click` then `change`. A handler that only forwards
to the global function of its own name, as most of rb.html's and proj.html's
do, is proven to reach that function, and a function that is not there fails
the test; the site header's `kvot:` actions and the other handlers written in
place are proven to be reached in the registry. It also checks that an unknown
action name is reported, that a throwing handler is caught, and that the
failure banner appears. It ends with one line, `ok:` and the number of
controls, or what failed, and then exits with 1.

    python3 test-actions.py rb.html
    python3 test-actions.py proj.html
    python3 test-actions.py logn.html

A handler that calls a local function of its own name reads as a forward to a
global that is not there, so a page with such handlers cannot be tested here.
`SITE_HTTP_PORT` and `SITE_CDP_PORT` choose ports other than 8765 and
9222.

## Determinism

A full run is byte-identical between runs **from the same starting state**, and
the starting state includes the browser profile. Start from a fresh
`--user-data-dir`, which is what `finalafter.json` was recorded against. A warm
profile carries two things across runs and moves about thirty fields without a
line of the site having changed:

- the theme a run's own toggle stored, which flips every page's `chrome/theme`
  and `chrome.interactions/themePersisted` to the other word;
- an årsredovisning draft left in storage, which adds `utkast:aterta` and
  `utkast:slang` to `arsred.static/controls`.

Three things had to be handled inside the run itself:

- the two SRU files of `inkomstdeklaration` carry the second they were made, and
  the run takes it out of them;
- the theme-toggle step persists a choice, so the stored theme is cleared at
  the start of each page;
- third-party console noise (the YouTube widget API, CDN and map-tile fetches
  the network happened to drop) varies run to run and is filtered out by
  origin. A failed request for one of *this site's own* files is not external
  and still shows up — that is how a mistyped script URL gets caught.

## What a page raised

The Chrome tests catch what a page raises with a script put on every new
document (`Page.addScriptToEvaluateOnNewDocument`), which pushes each uncaught
error and rejected promise onto `window.__errors`. Chrome takes that script
without `Page.enable` -- it answers with an identifier -- but runs it only once
the Page domain is enabled. Without it `window.__errors` is never there, reads
as nothing, and "the page raised nothing" passes whatever the page raised:
six of the Kompartment tests (canvasbar, checks, equations, matrix-arrange,
no-text-selection, switched-off) passed that way until 2026-12-04. Enable the
Page domain before adding the script.

## test-page-icons.py

    python3 resources/tests/site/test-page-icons.py    # expect 130/130

Every page has a picture for an iPhone's home screen: without an
`apple-touch-icon` link, iOS draws the title's first letter on a grey tile.
No server and no browser: the links are read from the pages, and the PNGs
decoded by `scripts/kvot_icon.py`. For every published page but the 404:

- one touch icon, a 180 × 180 picture of the drawing in the kvot mark's three
  tones: the page's own mark where it has one (Glosor, Winnetkakort, the
  departure boards, the guitar tuner, Kompartment, smui, rb, ENSDF, dose),
  and the kvot mark (`kvot-icon-180.png`) everywhere else;
- a page with a tab icon in SVG links a 32 × 32 PNG of it first, as a plain
  `icon` link with `sizes="32x32"`, for a browser that will not take an SVG
  (Safari before version 26), and then the SVG, which must be well-formed
  XML. With the size given, Chrome fetches only the SVG; without it, Chrome
  fetches both. No page has an `alternate icon` link;
- a page whose icon `scripts/kvot_icon.py` draws says what to call it on the
  home screen (`apple-mobile-web-app-title`).

The icons drawn from blocks have a generator each (`scripts/gen-flashcards-icon.py`,
`gen-winnetkakort-icon.py`, `gen-sl-icon.py`, `gen-gitarr-icon.py`), sharing
`scripts/kvot_icon.py`; `gen-kvot-touch-icon.py` puts the kvot mark on the
dark plate. Change a generator's inputs and run it again, never the SVG.

## test-readmes.py

    python3 resources/tests/site/test-readmes.py    # expect 346/346

Each folder's README says what is in the folder, and a tool's README how to
fetch only that tool. No server and no browser: the files are the ones git
tracks, so it needs a git checkout. For the top README and the README of each
folder at the top of the repository:

- its table of paths, the one whose first column is headed *Path*, names only
  what is there (a file, a folder written with a closing `/`, or a pattern
  with `*` or a `<...>` placeholder), and names every file of the folder but
  the README and the LICENSE: a file added without a row, or renamed or
  removed without its row, fails here;
- its links reach files of the repository, and the scripts its commands run
  (`node`, `python3`, `bash`, `sh` or `julia`, then the script) are there;
- a tool's README has a `git sparse-checkout set` line, which names the tool's
  folder and every folder that its page loads from by its own tags (scripts,
  styles, icons and pictures, not the links it offers) and that those styles
  load from (the fonts); and every folder a `set` or `add` line names exists;
- what a `set` line fetches, and with an `add` line's folders what that line
  fetches, imports nothing it leaves out: every relative `import`, `export
  ... from`, `import()`, `require()` and `importScripts()` of a literal path
  in the scripts of the folders named (but `resources` and `vendors`) reaches
  a file the line brings. A deeper path, such as `kompartment/src`, brings
  that folder and the files directly in its parents, as cone mode does: the
  check is why rtm's line names `kompartment/src` and not
  `kompartment/src/domain`, whose modules import `../parser`, `../io` and
  `../ode`;
- with every folder that its `add` lines name, the paths that the scripts in
  the tool's own folder spell out are fetched too: a string that climbs, such
  as `'../../gitarr/tests/synth.js'`, or a run of strings that starts with
  `'..'`, such as `path.join(__dirname, '..', '..', 'kompartment', 'test',
  'fixtures', name)`, read from the script's folder as far as the repository
  has it. That is how tests reach other tools' files and fixtures when they
  run, and why rtm's `add` line names `kompartment/test/fixtures`. Only the
  tool's own scripts: a folder fetched for the tool is not there to run that
  folder's tests.

What a page loads only when it runs (a worker, a script fetched when first
needed), or a path put together some other way, is not seen here: that is
what serving a sparse checkout of the tool and running its tests shows. A
README that a sparse checkout left out is skipped.

## test-workers.js

    node resources/tests/site/test-workers.js

The service workers at the top of the repository (`<tool>-sw.js`), every one
there is, on a network that takes a request and never answers. The page is
waited for four seconds and then comes out of the copy that is kept, and the
next time at once, for half a minute. A picture that comes at once in between,
as one does that the browser has itself, is not taken for the network: the
page is still not waited for again. No server and no browser: the clock and
the network are the test's own. Where the page begins the copy itself and the
worker only adds to one that is there, as rtm's, the test has begun it. What
else a worker does is tested in its tool's folder.

## test-tool-repos.py

    python3 resources/tests/site/test-tool-repos.py    # expect 165/165

Each list in `scripts/tool-repos/` still makes its tool's repository from
`HEAD`, and that repository holds what it loads. For each list, `build.py`
works out the repository, and the test checks that it builds at all (every
path the list names is there, the tool's README has the section the build
rewrites, `site.js`'s menu is written as the build expects); that what it
holds comes from git, but for the README, `index.html` and `.gitignore` it
writes, and none of it is the site's own; that what comes along as a licence
or a notice is a text, not a script or a style that only has the word in its
name; that each line of its `.gitignore` stands under its own note and no
other's; that its pages, styles and web manifests load, and its scripts
import, only files it holds; that its Markdown links reach files it holds,
GitHub or kvotab.se; that
its pages, and the HTML its scripts write, link a page at the top that it does
not hold only on kvotab.se; that it holds no Google API key (the Data
Browser's Drive settings are left empty); and that
`scripts/tool-repos/README.md` has a row for the list. No server and no
browser. What a script loads by a name made when it
runs is not seen: serving a built repository alone and running the tool's
tests in it shows that (`scripts/tool-repos/README.md` says how).

## test-chrome-buttons.py

Clicks the theme toggle and the office-map button on every page and checks
that the theme attribute, the page background, the button icon and the map's
visibility actually change.

    python3 resources/tests/serve.py 8765  # from the repository root
    "$CHROME" --headless=new --remote-debugging-port=9222 --user-data-dir=/tmp/p
    python3 resources/tests/site/test-chrome-buttons.py

These two buttons exist only in markup that `site.js` generates at runtime.
`test-actions.py` finds them there, as it finds every element carrying a
`data-on-*` attribute, and proves each reaches its handler, but it cannot
detect a button that carries the wrong attribute name and therefore never
appears in its inventory. This test starts from the button instead, and
also fails if any element anywhere still uses the superseded `data-action`
name.

## test-chrome-pdf.py

Analyses the same report as `.docx` and as `.pdf` and requires the same answer.
`../../../skbref/tests/pdf/build-fixture-pair.py` writes one document in both formats; the `.docx`
states its own structure, so the checker's report on it is by construction the
right answer for that text, and any difference is a defect in the PDF
reconstruction.

    python3 skbref/tests/pdf/build-fixture-pair.py skbref/tests/pdf
    python3 resources/tests/serve.py 8765  # from the repository root
    "$CHROME" --headless=new --remote-debugging-port=9222 --user-data-dir=/tmp/p
    python3 resources/tests/site/test-chrome-pdf.py

Beyond report equality it asserts that no rule fires on the PDF whose evidence
a PDF does not carry, that the PDF run invents no rule the `.docx` run did not
fire, and that italic and superscript survive — the one place `pdfFontResolver`
runs against real pdf.js font objects. See `../../../skbref/tests/pdf/README.md` for why each of
those is a separate claim.

The target opens on `about:blank` so the cache can be disabled before anything
is fetched, and the loaded `skb-pdf.js` is identified before any measurement is
taken. Navigating first and disabling the cache afterwards leaves the page's
own scripts served from cache, which had this test reporting a stale
`skbref/js/skb-pdf.js` as a code defect.

## test-chrome-presets.py

Importing chart presets on rb.html must merge, not replace.

    python3 resources/tests/site/test-chrome-presets.py

`importPresets()` used to pass the parsed file straight to
`savePresetsToStorage()`, which overwrites the storage key outright — so
importing a colleague's two presets destroyed every preset the user had built
up, silently, and then reported success. Nothing looked wrong: the imported
presets were all present. What was missing was everything else.

The test seeds a collection, drives the real `importPresets()` (stubbing the
file-input click so a file can be delivered to it), and asserts all four
properties that matter: a preset absent from the file survives, a colliding one
is replaced, a new one is added, and Default stays first.

## test-chrome-bulk-worker.py

proj.html's bulk conversion must run in its worker, and agree with the main
thread.

    python3 resources/tests/site/test-chrome-bulk-worker.py

The worker is a blob that imports the page's own scripts — `gausskruger.js`,
`sweref99-zones.js` and `proj-grids.js`, at the URLs the page loaded them
from — and converts each row with the same `convert_row()` as the page. It was
once assembled by serialising page functions into the blob instead, which
dropped everything they closed over — the gausskruger module state, the zone
tables, and `point_in_ring`. It threw a `ReferenceError` on its first message
every time, and `worker.onerror` fell back to `convertMainThread()` without a
word. Every bulk conversion ran on the main thread, which is precisely what the
worker exists to avoid.

Both halves are asserted, because either alone would have passed while the bug
was present: the fallback is spied on and must not be taken, *and* the worker's
numbers must equal the main thread's. The `sweref_99_1200` pair is the
important one — a local zone, decided by its municipalities and the sea beyond
them, so it exercises `point_in_zone_bounds` → `point_in_rings` →
`point_in_ring` → `sweref99_zone_areas`, the kind of dependencies that were
missing. Its flags are checked as well: Göteborg, and the islands Marstrand and
Koster, inside; Halden (Norway) and Malmö (13 30) outside.

The national pair, `wgs84_dd → sweref_99_tm`, is also checked for what it
*says* about each row, not only for agreement — agreement alone passed with the
old check. That check was a longitude band, 10.7–24.45°E: all of Norway east
of Oslo and most of Finnish Lapland were "in zone", and Sandhamn was in only
because a band knows nothing about the sea. "In zone" for a national system
now means inside Sweden, on land and at sea (`sweden_territory` in
`sweref99-zones.js`: Lantmäteriet's border on land and in the territorial
waters, simplified to about 200 m, and beyond them the economic zone, from
the Marine Regions land+EEZ union, generalised to 100 m), which the worker
reaches through `importScripts`. Six rows straddle the border on purpose:
Stockholm, Sandhamn and Ven inside; Halden, Tornio and Helsingør outside.
Sandhamn is an island Natural Earth does not draw, Ven sits in Öresund 4 km
from Denmark, and Tornio is across the river from Haparanda.

The local pair, `wgs84_dd → rt90_2.5_gon_o`, checks the other half of the
rule. A local RT 90 zone is a longitude band *and* Sweden — a band through
Sweden also runs through Norway and Finland, and these zones used to be bands
alone. Skibotn and Kilpisjärvi are inside the 2.5 gon O band (19.2–21.4°E) in
Norway and Finland; Luleå is in Sweden but east of the band. All three must be
flagged, for different reasons, and Kiruna and Gällivare must not be.

## test-chrome-file-origin.py

skbref.html opened from the filesystem rather than from a server.

    python3 skbref/tests/pdf/build-fixture-pair.py skbref/tests/pdf
    "$CHROME" --headless=new --remote-debugging-port=9222 --user-data-dir=/tmp/p
    python3 resources/tests/site/test-chrome-file-origin.py

No server: that is the point. Every other test here loads the page over http,
so none of them could see this. A page opened with `file://` has a null origin,
which makes every blob URL it creates `blob:null/...`. Given a worker URL it
considers cross-origin, pdf.js wraps it in a second blob that calls
`importScripts()` on the first — and a worker started from a blob cannot
`importScripts` a null-origin blob, so the worker died on every PDF:

    Failed to execute 'importScripts' on 'WorkerGlobalScope'
    The script at 'blob:null/...' failed to load

pdf.js then parsed on the main thread. The analysis was still correct, which is
why this went unreported for so long — what was lost was the speed, and what
was gained was an error telling the reader the page had stopped working.

Three things are asserted, because the first passed even while the bug was
present: that a report is produced, that no error reaches the page, and that the
worker actually receives the parsing rather than pdf.js quietly falling back.

## test-chrome-distributions.py

logn.html holding several distributions at once.

    python3 resources/tests/serve.py 8765
    "$CHROME" --headless=new --remote-debugging-port=9222 --user-data-dir=/tmp/p
    python3 resources/tests/site/test-chrome-distributions.py    # expect 31 checks passed

`SITE_HTTP_PORT` and `SITE_CDP_PORT` choose other ports. It runs in a browser
context of its own and waits for each thing it looks at.

Only the selected distribution has fields on the page. Every other one is
worked out from a store of what was typed into it, and the ways that store can
go wrong are all silent:

**One distribution's values written into another's store.** The fields are made
anew when another distribution is selected, and they line up exactly where the
two are given by the same metrics: a store written from the screen after the
change would copy A's numbers into B and destroy B's own. The test gives A and
B by μ and σ and C by the mean and gsd, precisely so that A and B collide and C
does not, and reads each again after going round all three.

**A typed value rebuilt from its own result.** A metric newly chosen starts at
the value the distribution has. Applying that to a value the visitor typed
turns 50 into the 50 that comes back out of `exp(ln(50))`; what is typed is
kept as it was typed.

**The distribution forgotten between two metrics.** Taking σ out and choosing
gsd passes through a moment where one metric is chosen and the distribution is
undetermined. gsd still has to start at e^σ.

It also checks that a distribution that does not resolve leaves the others on
the chart and is the one that is marked; that one hidden in the chart stays in
the comparison; that a data set, left for two numbers and chosen again, is
still there; that a product follows a distribution it is made of, says so when
that is removed, and is whole again after Undo; and that with the others
removed a single distribution draws what a new page draws, with no legend and
no comparison.

The three x-axes have to cover the same percentiles. Switching a thing off has
to switch off what validates it: a percentile of the band outside the range is
reported while the band is drawn, and neither reported nor in the way once it
is off, its fields greyed out. The bars and the steps of a data set go and come
with their switch, and the fit stays.

## test-chrome-rdc-mobile.py

Which selections put rdc.html's element list away on a phone.

    python3 resources/tests/serve.py 8765
    "$CHROME" --headless=new --remote-debugging-port=9222 --user-data-dir=/tmp/p
    python3 resources/tests/site/test-chrome-rdc-mobile.py

Below 600px the list is laid over the graph rather than beside it, so it is
only up when it is wanted.

It starts out of the way: the page chooses U-238 for itself and draws its
chain, and opening on a list of every element with that chain behind it made
choosing one for you pointless. The list is one tap away on the control that
floats over the graph, and the test taps it.

Drawn is not the same as reachable, so the chain's bounding box is checked
against the viewport. How far out the graph could be zoomed was a fixed 0.5,
and U-238's chain — 933 by 1279 — needs **0.375** to fit a phone: `fit()` was
clamped to the floor and quietly did nothing, leaving the bottom of the chain
off the screen with no way to pull back to it. A desktop needs 0.614, which is
why the floor looked right for years. The floor now follows what is on screen
— recomputed rather than simply lowered, so a two-node chain still cannot be
zoomed away to a speck.

Choosing a nuclide moves the list out of the way, and everything turns on which
selections count as choosing. jstree reports all of them through one `changed`
event:

- the page picks U-238 for itself once the list has loaded. Putting the list
  away for that would mean it is never seen;
- re-sorting rebuilds the list, and jstree restores the selection afterwards.
  Nothing was chosen;
- a tap, a key press and a name typed into the search field are each a person
  asking to see a chain.

The first attempt asked whether anybody had touched the page yet, which
separates the startup choice from a tap and nothing else: the touch that
re-sorted the list also answered it, so sorting on a phone made the list
vanish. What separates them properly is the DOM event jstree passes on — it has
one for a tap or a key press and none for a selection it restored by itself.
The search field selects on the person's behalf and says so explicitly.

The test taps the real controls with touch events and hit-tests each one before
using it, because a control that has been covered or moved still reports its
old box. It also runs the same selections at desktop width, where the list is
beside the graph and nothing should ever move it.

## test-chrome-rdc-chart.py

Who decides whether rdc.html's chart window is up.

    python3 resources/tests/serve.py 8765
    "$CHROME" --headless=new --remote-debugging-port=9222 --user-data-dir=/tmp/p
    python3 resources/tests/site/test-chrome-rdc-chart.py

It used to follow the inventory with no way to say otherwise: it appeared the
moment any nuclide had an initial inventory and vanished when the last one was
cleared. There was no toggle, and the title bar's close button was hidden by
the dialog's own `no-close` class, so a chart in the way could only be got rid
of by emptying the model.

It still follows the inventory until somebody says something — adding a first
becquerel shows what it does, which is how the page is discovered. From the
first use of the toggle or the ×, that choice holds, and the two states it has
to survive are exactly the ones the old code could not express:

- **dismissed, then the inventory changes.** The window stays down;
- **asked for, then the inventory is cleared to nothing.** The window stays up,
  and says why it is empty rather than showing bare axes with a modebar over
  them.

Closing because there is nothing left to show is not the user saying anything,
so that path must not be recorded as their choice — otherwise the first
automatic close would freeze the window down for the rest of the session. That
is what the `null` state is for, and the test walks through it in both
directions.

The empty panel says what to do and offers a becquerel of the nuclide the chain
starts from. The plot under it is drawn with `Plotly.react` and a config of its
own, which is the part worth guarding: `react` applies a config, so the plot's
tools disappear with the data and have to come back with it. The test counts
the buttons on both sides.

Dragging the window to a different width was impossible for three reasons at
once, and the test drags the real handles and reads the width back:

- jQuery UI hangs its resize handles off the **outside** of the frame
  (`right: -5px`) and the frame is clipped so its rounded corners hold. The two
  met at a 2px sliver no pointer could find.
- `minWidth` was the same number as the width it opens at, so even a caught
  handle could not narrow it.
- jQuery's `.trigger()` walks a simulated bubble path that **ends at window**.
  The `resize` jQuery UI fires on the dialog for every frame of a drag arrived
  at the page's `$(window).on('resize')` handler as though the screen had
  changed; that handler set a dialog option, jQuery UI answered by re-applying
  `options.width`, and `options.width` stays the old width until the drag
  stops. Every frame was undone as it was drawn. A native `addEventListener`
  hears only real window resizes.

The settings row is checked with it: a window that can be narrowed is only
useful if what is in it follows. Its columns, and the plot's tools beside the
switches, answer to the window's own width through container queries — the
viewport queries they replaced could never match a 510px window on a 1400px
screen.

Two more things are checked because they are invisible until someone is holding
a phone. The window fills the screen there rather than floating in a 374px box,
square at every corner, its title bar too (the bar kept the window's rounded
top, which showed the window's colour at its corners), and is neither draggable
nor resizable, since either could only take it off the screen. And the × has to
be the thing under the thumb: the site's menu button is fixed at z-index
1000000001 in the same top-right corner and took the taps meant for it until it
was hidden for the duration.

Finally, the window takes focus itself on opening. jQuery UI gives focus to the
first tabbable element inside, which is the quantity menu — a menu nobody asked
to open, in front of the chart they did. 42 checks; the test counts them as they
run (it printed 36, whatever it ran).

## test-chrome-rdc-levels.py

rdc.html's circles filling from the chart without the chain blinking.

    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-rdc-levels.py

The pointer's place on the chart's time axis fills each nuclide's circle with
its share of the chain at that time, wherever over the plot it is, a line near
or not. The fill and the label were one SVG picture, built again for every
level, and cytoscape draws a circle whose picture has not decoded yet without
it: no fill and no text for that frame. Sweeping the pointer along the chart
changed every level many times a second, so about every second frame of every
circle was blank — 1030 of 2127 draws in one sweep of U-238's chain. Each sweep
also left cytoscape holding about a thousand more pictures, and on a CPU slowed
four times the frames came 133 ms apart.

The fill is now one picture per theme, slid up and down by
`background-position-y`, and the label one picture per nuclide and theme, so
nothing has to decode while the pointer moves. The test sweeps the real chart
after pressing its real "Compare data on hover" button, counts the draws of a
circle whose pictures were not decoded at that moment (none allowed) and the
pictures cytoscape holds (the sweep may not add any).

Plotly answers each step of the pointer with an unhover for the points it
leaves and a hover for the ones it reaches, back to back, and both used to
restyle every circle's border: 2180 restyles in that sweep. The page now
applies the difference once, in a microtask, and the test allows at most one
round of lighting for the whole sweep.

The levels glide to the point under the pointer (time constant 50 ms) instead
of stepping at Plotly's 20 reports a second, and jump when reduced motion is
asked for; both are checked. So is where they land: at rest, each circle holds
its curve's share of the points Plotly reports, leaving the chart brings back
the shares at the start and the borders as drawn (a circle put out was given
back a border of 1px, where it is drawn with 2px), and the closest mode, too,
puts the circles at the time under the pointer, at 36 places of the plot of
which some have no line near, and lights one nuclide at a time. Last, with each
circle's label hidden, a column of pixels through it must turn to the fill
colour where the level puts the edge, within 1.5 px, in both themes. The new
pictures were also compared with the old single picture, pixel for pixel, at
six levels in both themes: identical. There are 35 checks.

## test-rdc-ensdf.js and test-chrome-rdc-ensdf.py

rdc.html drawing its chains from a release of ENSDF instead of ICRP 107.

    node resources/tests/site/test-rdc-ensdf.js
    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-rdc-ensdf.py

The page draws and decays a chain from records of one shape, the ICRP 107
file's. `rdc/js/rdc-ensdf.js` makes them from an ENSDF summary, by
ensdf-core.js's `buildChain()`, the chains of the Chart of Nuclides. The Node
test (34 checks) reads the release on the site: the names (m for a lone isomer,
m1 and m2 where there are two, one name per state), the half-lives in the ICRP
107 file's words with nothing in them but numbers, units and one `<sup>`, the
decay modes, the dose coefficients each state takes from ICRP 107 by half-life
(178Ta's 2.36 h ground state is ICRP 107's Ta-178m), those of the members left
out of a chain counted with the member that feeds them (every chain of ICRP 107
without the members under a year, against shares followed down the file
itself), and then every chain the element list can start, 4476 of them, at two
settings: each member's arrows move the shares ensdf-core.js's decay system
moves, every arrow ends at a member or in fission, the energies are
`chainEmission()`'s with a fission's added, and no two circles touch. What a
fission gives off is worked out from Z and A, as ICRP 107's was: it agrees with
its records for the nuclides that both have, and is not known where ENSDF does
not say how often a state splits. The circles needed a layout of their own:
rdc.html's 45-degree grid puts each mass number 35 px below the last, and the
beta-delayed neutrons of an ENSDF chain put members one or two mass numbers
apart, so circles overlapped in 1862 of the 4476 chains. ENSDF chains get one
row per mass number that holds a member instead, as ensdf-chain.js draws the
series; ICRP 107's keep the grid.

The browser test (66 checks) starts from a fresh profile: the Database menu and
its groups, ICRP 107 as the page starts, the bar between the header and what is
laid out under it, and its time axis: rndecaydata.js gives half-lives in
tropical years of 365.242196 days, so a span in days or minutes is turned into
those, and one half-life of I-131 in days or of Pa-234m in minutes leaves half
(in 365.25-day years it left 0.500007 Bq); ENSDF's half-lives go into the same
years. Then ENSDF 2026-12-07 with its element list, the U-238 chain as
ensdf-core.js builds it (234Th feeding 234mPa), no touching circles there or in
Kr-101's; the chain settings, which keep the inventory and the time horizon (at
T½ ≥ 1 y, 238U goes to 234U via 234Th and 234mPa); the chart, which goes from
each of its times to the next, against one step from the start to the same
time, in becquerels, alpha energy and moles, to 1e-9; the CSV's source line;
the search (238U, Am-242m for Am-242m1, co60); back to ICRP 107 with the
inventory, and its own chain cut short by the same settings, which are kept
apart from ENSDF's: what the members left out give off is counted with the one
that feeds them; the choice kept over a reload; Open ENSDF... with
`../../../ensdf/tests/fixture/ensdf.003`, kept in IndexedDB and in the menu,
then Forget; a file dropped on the page; the dialog for a release at NNDC, in
one part and in three; and a phone, where the bar takes two lines with its
menus at 16 px.

## test-chrome-rdc-numbers.py

Numbers typed into rdc.html: the initial inventory and the time horizon.

    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-rdc-numbers.py

The Initial inventory dialog takes an activity in Bq or an amount in mol, each
field following the other, and the chart takes a time horizon. All three were
the browser's number fields, which read a comma by the browser's language: in
an English-speaking Chrome "6,21E12" Bq was 6.21E14 Bq, "1,5" mol was 15 mol
and "2,5e3" years was 25 000 years, with nothing said, and letters could not
be typed, so OK took the empty field for no inventory at all. They are text
fields now, read by rdc.js's `readNumber()`: a comma or a point for the decimal
mark and an exponent with e or E, whatever the language.

The test types with real key presses in the chain of Ca-41: 6,21E12 Bq and
6.21E12 Bq are both 6.21E12 Bq, with the mol field following; 1,5 mol is
1.5 mol, with the Bq field following; 6.21E, on its way to 6.21E12, leaves the
other field as it was; text that is no number, and a negative number, are
marked, OK keeps the dialog open over them and the inventory stays, and a
number typed after takes the mark off; a time horizon of 2,5e3 years ends the
chart at 2500 years, and one that is no number is refused and leaves the chart
as it was. 18 checks; the page before the change fails 11 of them.

## test-chrome-rdc-bar.py

rdc.html's bar under the header: the search, the page's buttons, and the full
window.

    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-rdc-bar.py

The search for a radionuclide stood in the site's header, and the page's two
buttons, the chain as a PNG and the help, in its footer, where a full window,
which hides both, would have taken them with it. They are in the bar under the
header (#databar), the search at its start and the buttons at its right end
with the full window's four corners; the PNG is the first line of the save menu
there. The test checks that the search is the bar's first field, out of the
header, and chooses Cs-137 and draws its chain; that the header holds the
page's name alone and the footer none of the page's buttons; that the help
opens and names the buttons, with no empty paragraph (a stray `</p>` made one)
and no backslash before an apostrophe; that the PNG is named after the chain on
show, Cs-137.png, and with no chain on show, nothing chosen or an element, says
to choose a radionuclide (it took the name from the element list's selection,
threw with nothing chosen, and did nothing for an element). Then the full
window: no header or footer, the bar at the top and the graph and the element
list under it to the window's foot (both had the header and the footer written
in as 74px and 32px, and stopped 74px short), cytoscape's own size following
its box, the kvot mark going home and the light/dark switch beside the button,
a nuclide's menu with the whole height under the bar (a hidden footer measures
0, which left the menu 120px at the top), kept in `kvot.rdc.full` and put on by
the page's head before the first paint (a probe records the page when the
parser inserts rdc.js). Last, a phone: the search and the buttons on the bar's
first line and the database under them, in 16px, nothing wider than the screen.
29 checks. With the search in the bar, test-chrome-rdc-ensdf.py lets a phone's
bar take three lines (140px): the search and the buttons, the database, and
with ENSDF the chain settings.

## test-chrome-rdc-search.py

rdc.html's search for a radionuclide and the list of suggestions under it.

    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-rdc-search.py

The search offers every nuclide of the element list, under its element, and
the elements. A name typed in full is chosen at once; anything else is looked
for in the element list after a pause. An entry reached with the arrow keys is
chosen at once, so the chain follows the list as one goes down it. Enter or a
click chooses an entry, and Enter or leaving the field (Tab, or a click
elsewhere) chooses a name typed in full and empties the field. Escape empties
the field or, with the list open, closes the list and gives back what was
typed, as jQuery UI's autocomplete does; so does going down past the last
entry. An element opens its box of information, and on a phone an entry tapped
puts the element list away, as a nuclide chosen there does. What finds nothing
leaves the element list empty, and Escape, or the field emptied key by key,
brings all of it back: an empty search is no search to jstree, which raises
`clear_search.jstree` for it, and the list stayed empty. In the dark theme the
entry the arrow keys are on stands out from the rest, as in the light (it
looked like all the others).

Moving through the list sets the field from the autocomplete widget, which
raises no input event. The page used to watch the field every 40 ms while it
had focus, and again 0, 50 and 150 ms after any press anywhere on the page, to
notice those values; it hears them from the widget now. The test counts the
timers started when the field takes focus: none. 35 checks; the page before
that change fails that one, and the page before 2026-12-09's fixes the three
after a search that found nothing and in the dark theme too.

## test-rdc-data.js

rdc.html's model, rdc/js/rdc.js, and the ICRP 107 data built into the
page, in Node.

    node resources/tests/site/test-rdc-data.js

rdc.js holds what the page computes and draws from, and nothing of the page
itself, so the test runs it as the page does: a classic script after
rndecaydata.js and rndatatree.js, in a context of its own, with the Chart of
Nuclides' ensdf-core.js, whose matrix exponential decays the chains. The data:
every radionuclide of the element list once, 1,252 of them, each with a record
whose half-life, energies and branches are numbers in range and whose daughters
have records too, the branches adding up to no more than one but for rounding
in the file (it prints the 62 nuclides a little over, which the decay scales
back, and the 6 under 0.999). The decay: one nuclide, chains of two and three,
the third fed two ways, and two with one half-life, against their exact
solutions; half-lives from 4.5 billion years to 0.16 ms in one chain, and the
tail of a parent long gone, to ten digits; every chain of the file followed for
a hundred half-lives of its start, with no atom lost or made; equilibrium with
the start, against ten million years of U-238; the units of time and the time
scale a chain opens with, moles and grams per becquerel, the quantities the
chart and the table show, a log axis's points, the CSV files to the character
and the sheets of the workbook. The chain drawn: U-238's 22 circles and 27
arrows, where they stand, their numbers and colours, and the text on an arrow;
the elements' texts, free of words run together and powers of ten written flat;
the cells of the periodic table in an element's box, one for each element, with
the lanthanides 57-71 in their row (it held 56-70: lutetium lit no cell and
barium two). The external coefficients: values of FGR 15 as the EPA revised it
in July 2025, and the nuclides it has none for. A fission's energy: 28 nuclides
against ICRP 107's own radiations in `dose_coefficients/data/`, and the heat of
a gram of Cf-252, 40 W; the shares reached by a branch with no percentage,
which are not known and are not none. Last, the numbers and the times typed
into the page's fields, and the numbers, spans of time and shares it writes. 92
checks.

The page used to make some of these checks itself, on every load, writing
what it found to the console, with more behind `?selftest=1` and
`?validate=verbose`. They are here now, and the page makes none.

## test-ensdf-releases.js

    node resources/tests/site/test-ensdf-releases.js    # expect 24/24; needs bash and jq

The monthly check for new ENSDF releases, `.github/workflows/ensdf-releases.yml`,
which says in an issue what NNDC's archive has that the site has not. It must
tell each thing once, and must not say that all is well when it could not find
out. The comparison (`ensdf/scripts/gen-ensdf-archive.mjs --check`) is given
indexes made from the site's own list: the same, a release more, a part come, a
release gone, and four that are no index. The workflow's shell is taken out of
the file and run by bash as GitHub runs it, with stand-ins for NNDC and for
`gh`: a month with nothing new, a new release, the same a month later, one more
after that, NNDC silent twice and three times, and GitHub silent. Nothing is
asked of either.

## test-rdc-rules.js

rdc.html's rules with no page in them, in Node.

    node resources/tests/site/test-rdc-rules.js

What the search offers for a name still being typed (`rdc-find.js`): U-238 ten
ways of writing it, a symbol, the beginning of a mass number, a mass number
alone, a name being spelled out, what comes first, and each of the 1,252
nuclides first for its own name. The page's addresses (`rdc-link.js`): every
part written and read back to the last digit, one that a program has changed on
the way, the parts that say nothing left out, and nothing of JavaScript's own
let in by a name. The arrows (`rdc-route.js`): every chain of ICRP 107 as the
page draws it, each arrow followed point by point past every circle, by a curve
worked out again in the test: none runs behind a circle that is not its own,
and no two circles overlap. The chain as an SVG document (`rdc-picture.js`):
its size, the circles, their levels, the arrows straight and bent, the raised
exponents, and nothing of a name, a half-life or an arrow's text read as
markup. 60 checks.

## test-chrome-rdc-aids.py

What rdc.html has for going about in a chain, following it over time and
taking it along, in a real browser.

    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-rdc-aids.py
    python3 test-chrome-rdc-aids.py card phone      # the parts named

The rules are the two Node tests'. This one proves the wiring, with real keys,
a real mouse and a real finger: that what is pressed reaches the rule, and that
the rule's answer is what the page then shows. What Sr-90's chain comes to is
worked out again in Python, from the half-lives. Eleven parts, each in a tab
of its own:

- **search**: what is offered as a name is typed, and chosen; `/`; the list
  sorted, or the shown nuclide's name typed again, with every amount left as it
  was; a member found in the element list, open and with the keyboard on it;
  Escape, which does one thing at a time and is kept from the browser, whose
  full screen it would end.
- **typing**: the keyboard, which stays in the search while the chart comes and
  goes with the chains that a name passes through (Ag-110 on the way to
  Ag-110m); a link gone to over a name left there; a number pressed and typed
  over, in the table and in the amount's dialog, where Safari puts the caret
  after the click; the theme changed behind the table; and with ENSDF, the list
  of 4,000 not gone through at every key.
- **card**: a nuclide's data, in and out of the chain; its parents, from both
  databases; the members left out and counted with it; energies that ENSDF only
  estimates, gives in part or does not have; what a fission gives off; a member
  reached by a share that is not known; the amounts in it at the time shown;
  the chain moved to show a member beside the card, and moved back; a slow
  click, which is not a finger's long press and brings no menu; Escape with the
  help open over the card, which closes the help and leaves the card.
- **keys**: the chain by the arrow keys, Home and End, the menu and the card
  from there or from the mouse, a member out of view brought into it, the zoom,
  and what a screen reader is told; an arrow bent past a circle, straight once
  that circle is dragged away, and bent again when it is put back.
- **time**: the slider under the chain, playing, the dashed line in the chart,
  the pointer on the chart, a press that holds the time and a double one that
  lets it go.
- **table**: its values and its sum, the start typed into it and the keys
  there, the times, equilibrium with the start; scrolled as it was in another
  quantity; its window up when the last amount is cleared.
- **address**: a nuclide's address, Back and Forward with what each chain was
  left with, a reload, a link that brings its database, settings, amounts and
  times and leaves the visitor's own as they were, one that names nothing, one
  with an amount for a nuclide that is not in the chain, a section of the help,
  and an address gone to while the first database is still being read.
- **sources**: another database chosen and then the one in use again; one that
  comes while an amount is being given; Back with that dialog open, and two
  steps of Back as a database comes; an amount typed, and a nuclide chosen,
  while the database of a link is being read; a circle's menu, which goes with
  its chain; a nuclide chosen as soon as the list has been sorted; the
  visitor's own database that cannot be had this once; a file of one mass
  number; and a database that the browser will not let go of.
- **save**: the pictures' size, colours and names, a chart zoomed in on, the
  workbook read with openpyxl, the table's and the chart's CSV files, a refused
  clipboard, the link.
- **phone**: 390 by 664 and 360 by 560, and on its side, where the chart is the
  screen too: nothing outside the screen or over the chain, every field in 16
  px, the card along the foot, a circle held and then dragged, a tap on the
  chart that holds the time.
- **small**: a line's colour chosen before there is a chart, the initial
  amount's dialog, the chart's switches, kept for the next visit, the numbers
  on its axes, the circle under the pointer, the help's contents and every (i),
  whose line to the help opens it at its section (in Safari too), and nothing
  on show that is hidden; and every text on show, in the page, its two dialogs
  and the help, in both themes: at 4.5:1 or more against what it stands on (3:1
  where it is large), and in the page's own typeface.

The page is given stand-ins for the clipboard and for saving a file, and what
it hands them is what is read. Nothing is given a length of time to happen in:
the page is asked until the thing is so, for as long as `SITE_WAIT` says (30
s). 356 checks. All parts but phone, which needs a finger, pass in Safari's
engine too (`pylab/tests/webkit.py`, each page in a browser context of its own
instead of its storage cleared), except for the two checks of **sources** that
hold a file back. Chrome gives a tab that is not in front less and less of a
busy machine, until one key takes it a quarter of a minute: started with
`--disable-renderer-backgrounding`, `--disable-backgrounding-occluded-windows`
and `--disable-background-timer-throttling` it does not.

## test-chrome-full-window.py

The full window on the seventeen pages that have it from the shared
resources/js/kvot-fullwin.js and resources/css/kvot-fullwin.css: FARF31,
SimpleFunctions, erosion_corrosion, zoterify, gitarr, piano, karaoke, logn,
arsredovisning, inkomstdeklaration, proj, skb_qa_summary, skbref, solna,
uppsala, svensk_text and vectorize.

    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-full-window.py
    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 FW_PAGES=gitarr,proj python3 test-chrome-full-window.py

Chrome needs --mute-audio: gitarr, piano and karaoke can make sounds. For each
page: at first the header and footer, the button in the page's own bar, not
pressed, with neither the kvot mark nor the light/dark switch beside it. The
button: no header or footer, the page's box (`.content`) from the window's
top to its foot, one kvot mark (gitarr's
and piano's own), the mark going home and the switch beside the button, the
switch switching, the button pressed and saying so in the page's language, a
window resize event, nothing wider than the window, and `kvot.full.<page>`
kept. The next visit: in the full window before the body is read, and each
place for the buttons filled by the next mutation after the parser puts it in
(the probe is an observer made before the page's own; with the page's
observer switched off, so that the places are filled at DOMContentLoaded, it
fails). The button again: the header and footer back, `kvot.full.<page>` 0.
A phone: the button on the screen, or none on the pages that never show the
site's header and footer on a phone (gitarr, piano, the SL boards). Nothing
raised anywhere.

## test-chrome-drag-edges.py

The edge between the panel at the side and the work area, dragged by a finger
and by the mouse, on FARF31, SimpleFunctions, distributions, dose_coefficients,
ensdf, erosion_corrosion, facsimile, rtm, skbref, smui and zoterify.

    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-drag-edges.py
    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 EDGE_PAGES=rtm,zoterify python3 test-chrome-drag-edges.py

A finger that moves on a page is taken to scroll it, and what it was dragging
is taken away from it (`pointercancel`), unless the thing says otherwise
(`touch-action: none`). On seven of the eleven pages the edge did not, until
2026-12-23 and 24: of 80 px that a finger went, it went 16 to 20. smui's
listened to a mouse only.

Chrome is given real touches (`Input.dispatchTouchEvent`), on a page of
1180 x 820. The edge goes as far as the finger, also where the finger wanders
up or down, and nothing is taken away. It can be taken hold of 11 px to either
side of its middle (on smui 9 px, where fields and buttons are nearer),
moves from where it is held, and lies over no button, link
or field, not even at its rim. The width is there at the next visit. On a phone
on its side (844 x 390) it goes along too, and on an upright one there is no
edge. By the mouse it takes no more room than its own (the panel's scroll bar is
beside it), moves a pixel for a pixel, stays when it is let go of, and does not
answer to the other button. Drawn as far as it goes in a window of 2,200 px, it is
still in one of 1,000, with 300 px at the least beside the panel, both when the
window is made smaller and at the next visit: until 2026-12-24 the panel had all
of the window then on distributions, ensdf, facsimile and SimpleFunctions, and
on distributions no mouse could draw it back.

To a browser a finger that has gone only a little way (in Chrome up to 15 px, in
Safari further) has tapped as well, and the tap goes to the nearest thing that
can be pressed: a short drag beside a button pressed the button, on rtm the one
that says Run. So the edges say that a finger that has moved does not tap. The
test's finger is as wide as a real one, for only then does Chrome look for
something beside it, and no click may come of its short drag, while two quick
taps still are a double click. Safari was looked at on a simulated iPad.

Along an edge there is a line while it is held, and nothing of it is left when
the finger is lifted or the mouse has gone. Until 2026-12-24 it stayed on
FARF31, SimpleFunctions and facsimile. They give the edge the keyboard at a
press, for its arrow keys, and a browser marks what a script has given the
keyboard (`:focus-visible`) when nothing had it before, or when a key was the
last thing used; `focus({ focusVisible: false })` tells it not to. So the arrow
keys have to go on with the edge after a press as well (not on rtm, skbref and
smui, where a press does not bring the keyboard), and whoever comes to the edge
by the Tab key has to see the line, which says where the keyboard is.

Chrome gives a touch to the nearest thing that can be used, Safari to what is
under the finger, so what is under it is asked for besides. The edge over
rtm's Run button goes up and down, and is held to the same; on a phone it is no
wider than for a mouse, since many a swipe through the list above it begins
just there. 241 checks, in a minute or two. Start Chrome with
`--disable-backgrounding-occluded-windows --disable-renderer-backgrounding`
as well: the pages are tried three at a time, each in a window of its own, and
one that Chrome takes to be hidden draws nothing, and the test waits in vain.

## test-sl-time.js, test-sl-data.js and test-sl-list.js

The SL boards' rules, in Node: no page, no network, a few seconds.

    node resources/tests/site/test-sl-time.js    # expect 55 of 55
    node resources/tests/site/test-sl-data.js    # expect 72/72
    node resources/tests/site/test-sl-list.js    # expect 51/51

**Times.** SL's departures come as wall-clock strings with no zone, its journey
planner answers in UTC, and the boards show Swedish time on any device.
`test-sl-time.js` holds `sl/js/sl-time.js` against the runtime's own calendar
(Intl, with the zone named), which is another program's: every quarter of an
hour of two years, written as SL writes it and read back, with the device in
Sweden, London, Helsinki, Tokyo, Los Angeles and on UTC. The hour that October
has twice and the one that March has not have checks of their own. So has the
true time from a device whose clock is fast, slow, or set while the page is
open.

**Answers.** `test-sl-data.js` is what `sl-data.js` and `sl-plan.js` make of SL's
departures and its journey planner, on answers made up in the shape the two had
on 22 December 2026: what is worth a second try and what is not, a question that
is never answered, a train known by one key whichever service names it, trips
with changes, and when the planner is asked again.

**Words.** `test-sl-list.js` is what a reader is told (`sl-list.js`,
`sl-leave.js`, `sl-other.js`), each rule held against a second writing of it: the
time left at each of 7,301 seconds before a train, how a train is doing in every
state and at every delay, when to leave, what a reminder has to say, and which
other ways are worth listing. And that nothing an answer says becomes markup.

## test-chrome-sl-board.py

The boards' list and all that opens in it, in a browser.

    python3 resources/tests/serve.py 8765
    "$CHROME" --headless=new --mute-audio --remote-debugging-port=9222 --user-data-dir=/tmp/p \
        --disable-backgrounding-occluded-windows --disable-renderer-backgrounding
    python3 resources/tests/site/test-chrome-sl-board.py          # expect 388/388
    python3 resources/tests/site/test-chrome-sl-board.py train    # one part of it

SITE_HTTP_PORT and SITE_CDP_PORT choose other ports. The parts are day, seconds,
wrong, others, clocks, later, when, ways, walk, train, reminder, screen, last,
read and width; all of them side by side take about a quarter of a minute.

The pages run in the made-up world of `sl-world.js`, whose timetable says which
trains go when. What a board shows is held against that timetable, written out a
second time in the test: on each page at 900 moments of a day and a night and at
190 of each of the two nights the clocks change, and at every second of a
train's last two minutes. Nothing is asked of SL.

### An hour takes a second

What a departure board does it does as time goes by: a train sets out, the next
one moves up, a reminder comes after half an hour. The test waits for none of
it. `Tab.live(seconds)` lets the page's clock run as fast as the page can follow
(the debugging protocol's virtual time), its timers and dates and the answers it
waits for with it, and then everything stands still to be read.

Two things do not keep to that clock. A page loads in the time it takes, so the
board is held back until its page is there, and mounted at the moment the test
names (`sl_board.py`). And what the browser only tells when it next draws, such
as that the board is in the window again, does not come at once on a machine at
work: the test asks until it is so.

### What SL gets wrong

The part "wrong" is what the board does when it is not told what it asked. SL
refuses (HTTP 429), or does not answer at all, or, now and then, answers 200 with
a list of nothing for a station whose trains are all there a moment later. The
last looks like an answer: taken at its word it made a live board say that there
were no trains. The made-up world gives each of these when it is told to (`fail`,
`hang`, `empty`), and so also a day that really has no trains. The network that
goes and comes back is there too.

The part "others" is the same for the line's other stations. The list does not
need them, but a train that only one of them lists is not on the diagram until
that one has answered: on 23 December 2026 a train on its way from Arlanda to
Uppsala was missing from the published page for at least forty seconds, with
Knivsta refused twice. Such a station is asked again after two seconds, and the
test holds that the train is there then, that several refused are asked one at a
time, that one refused for good keeps none of them waiting, and that a service
with too much to do is not pressed: on solna.html, all answered is 75 questions
in five minutes, all refused 45.

### Stand-ins

An opened train is drawn by `sl-trip.js`, which has a test of its own. Here a
stand-in takes its place, so that the test holds what the board hands it. The
notification, the sound, the buzz and the lock that keeps the screen on are
stand-ins that count, so nothing is ever heard.

### A Mac whose screen is locked

Chrome then calls every tab hidden about a second after it has opened, headless
or not, and a hidden board pauses: check after check fails with "Paused — not in
view", for nothing the page does. The last two flags above are against that.

### On every width

Everything that can be open is opened, with a late train, a cancelled one,
another platform, tomorrow's trains and a message, on both pages at 320, 360,
390, 620, 765 and 1280 px. Nothing may stick out of the window or of its line,
no word stand on another or be cut off, no word have less contrast than 4.5:1,
and on a phone nothing that is pressed be smaller than 40 px.

Under 560 px the panel is the page. The introduction and the site's header,
menu, footer and map are not there, which was asked for, and light is the default
(test-chrome-theme-default.py). The site's light and dark switch sits in the
footer, so on a phone the boards have one of their own behind the gear, and a
test that presses the footer's has to open the page wider, as
test-chrome-buttons.py does.

Where the site's header and footer are shown they lie over the window's edges,
and an opened train has to end up between them in a window that is low, not
under them.

### What it sees

237 faults were put into copies of the boards' files on purpose, one at a time:
209 in `sl-board.js` and its six rule files, 21 in `sl-board.css` and 7 in the
two pages. A limit was moved, a rule turned round, a line taken out. 235 are
caught, each by a check that can see it: 147 here, 67 by the tests in Node, 20
by the idle and the tabular test, and a board that lists the other direction's
trains by the drawing's. 23 of them were caught only after a check had been added
or tightened. The other two change nothing that can be seen: a line of the list
that keeps its first copy of its train, which is looked up again before anything
of it is shown, and an answer about another time that comes after its list has
been closed, which is asked for anew when it opens. Of 20 more in how a station
that was refused is asked again, all are caught, 16 here and 4 by the idle test,
two of them only after a check had been added.

A fault can also be caught for the wrong reason. A question that was counted a
moment too early failed now and then whatever the fault was, and seven faults
passed for caught that no check had seen. Whatever a check waits for, it now
asks until it is so.

## test-chrome-sl-idle.py

What the SL boards ask of the network, and that they ask nothing while nobody
could be looking.

    python3 resources/tests/site/test-chrome-sl-idle.py    # expect 62/62

The server, the browser and the ports are as for test-chrome-sl-board.py.

The trains' positions are asked for every three seconds, of a Cloudflare Worker
that holds a key with an allowance, and SL refuses whoever asks too much (HTTP
429). A board that nobody is watching spends both on nothing. Three things stop
it, and because they are three different mechanisms each is tried on its own:

- **a tab out of sight**, by `visibilitychange`;
- **the board scrolled out of the window**, by `IntersectionObserver`: a tab can
  be in front with the board a page below the fold;
- **a visitor who has gone quiet**, after 15 minutes without a pointer, a key, a
  scroll or a touch. The first two are certain and this one is a guess. A
  departure board is a page one watches without touching it, which is why the
  time is long, why the faintest movement ends it, and why a board told to keep
  the screen on, or mounted with `idleMs: 0`, never pauses for it.

The requests are counted, not the board's own word taken for it. A paused board
says that it has paused and why, since one that shows minutes it no longer
checks is the one failure a departure board must never have, and it asks at once
when it is seen again. With a reminder set it goes on asking about its own
station, once a minute. A station that was refused, and would be asked again two
seconds later, is left alone too until the board is seen again.

While somebody is looking, the board's own station is asked every ten seconds,
each of the others every thirty and never all of them at the same moment, the
positions every three, and the journey planner once a minute and when the list
changes.

## test-chrome-sl-tabular.py

Whether anything on the SL boards moves sideways as its numbers tick.

    python3 resources/tests/site/test-chrome-sl-tabular.py    # expect 32/32

The server, the browser and the ports are as for test-chrome-sl-board.py.

IBM Plex Sans has figures of one width, so the clock, the count of the last two
minutes and the minutes hold still by themselves. That is a property of the face
and of nothing done here: another face, a letter spacing or a cell sized by its
content would undo it. The face before it had a "1" a third as wide as an "8",
and the count jumped by 13 px a second.

Two trains leave in the same minute, so that the large count and a row's both
run to the second, and every second of a minute and a half is measured on both
pages, at 1000 and at 390 px. Positions are taken from the text, through a
`Range`, not from the elements: the count's box is as wide as its column and
stood perfectly still while the digits inside it jumped.

The words beside the live dot are aligned to it and grow away from it, so "Live"
turning into "Last answer 20:36" leaves the dot and the clock where they are.

## test-chrome-sl-arrivals.py

Whether each departure on the SL boards says when the train will be at the far
end: Solna on uppsala.html, Uppsala C on solna.html.

    python3 resources/tests/serve.py 8765
    "$CHROME" --headless=new --remote-debugging-port=9222 --user-data-dir=/tmp/p
    python3 resources/tests/site/test-chrome-sl-arrivals.py    # expect 30/30

SITE_HTTP_PORT and SITE_CDP_PORT choose other ports.

### Where the time comes from

The departures API cannot give it. It lists at most three departures per line
and direction, and at the far end those are the trains already on their way
there; Uppsala C, where line 40 ends, lists no arriving train at all. SL's
journey planner (`journeyplanner.integration.sl.se/v2/trips`) is keyless and
CORS-open like the departures API, and asked for trips from the home station to
the far one it gives each trip's forecast departure and arrival. Its trip id
ends in the advertised train number - `9015001004002243` is train 2243 - which
is how SL's `journey.id` ends too, so trips are joined to departures by number.
Stops are named by the `gid` the departures API lists beside every site,
`9091001000` and the site id in six digits; all 6,501 sites follow that.

Checked live before building on it: the planner's three trips matched the
board's three departures on both pages, and on a metro train running 2 min late
its forecast departure agreed with the departures API to the second while its
arrival showed the delay carried down the line.

The board keeps the planner's forecast *running time* and adds it to its own
forecast for the departure, so a departure that slips between two planner
answers takes the far-end time with it. It asks the planner only when a
departure appears or moves (in whole minutes), or once a minute otherwise,
from the first departure's own scheduled minute, three trips at a time; a
train pushed out of those three by a trip the board does not list is asked for
again from its own minute. With no live forecast the timetable's running time
stands in.

### What is checked

Both APIs are stubbed with trains built from the moment of loading: one on
time, one 7 min late whose forecast catches up 2 min (5 min late at the far
end, so red), one with no live forecast, and a trip the board does not list
between the first two, where matching by position would hand its time to the
wrong train. Then the planner goes down while the first train slips 4 min: the
far-end time must follow at once, the failure must stay quiet, and three more
refreshes must not ask the planner again. A cancelled train shows no time;
rows keep one column on a desktop and fit at 390 and 320px; solna.html asks
from 9509 to 6086 and labels "At Uppsala C"; with the planner down from the
start it is asked once, not on every refresh.

Against the code before the feature it scores **8/30** - the checks that pass
are the ones that hold for any board (three departures listed, no error,
nothing off the screen).

## test-chrome-sl-track.py and test-sl-track.js

The drawing of the line under a board's list (`sl/js/sl-track.js`): which
trains are on it, where, and what is said of each.

    node resources/tests/site/test-sl-track.js
    python3 resources/tests/site/test-chrome-sl-track.py [part ...]

The server, the browser and the ports are as for test-chrome-sl-board.py, for
this test and the two after it.

The rules are tried in Node, without a page: where the forecasts of the
stations put a train, how the line is laid out for both pages at every width a
panel can have, and, in some thousands of made-up scenes, that trains too close
to one another are set apart without changing places or leaving the panel. The
browser test then follows every train of line 40 through half an
hour of the made-up world, on both pages, with the trains' own positions and
without them, and holds each chip and what is said of it against the timetable.
It does the same for a page opened at any of sixty times in that half hour, with
nothing remembered from before. Its other parts are a line 41 train at its
junction, the trains that wait to come in or to leave, where the places are said
to come from, what the stations and the Worker may answer besides the plain
case, shapes, colours, contrast and where the words stand at three widths, a
drawing made where it is not to be seen, the open train's mark, speeds, and what
can be pressed.

What the drawing rests on, each found on live trains:

- **A position belongs to a train by its number, never by being near.** SL's
  `journey.id` is the date and the five-digit train number, and Trafikverket
  keys positions by that number. A position that no departure claims is a real
  train too, a long-distance one or freight, and is left out: a chip with only a
  number on it is a puzzle the board cannot answer.
- **The rails are not where the line is drawn.** The drawing goes straight from
  station to station; the rails run up to 1.6 km to the side of that between
  Uppsala C and Knivsta, and up to 2.0 km between Knivsta and Arlanda C (720
  places told by trains on 22 December 2026). A position counts within 2.5 km.
  The limit was 1.2 km for three months, on the strength of ten rounds of
  positions that happened to have no train out there, so the trains' own places
  went unused on two fifths of the way from Uppsala to Arlanda. No test could see
  it: the made-up rails were straight. They bend as the real ones do now.
- **A line that turns off is followed to its junction and no further.** Its rails
  go on near these for kilometres: Sundbyberg, where a 43 stands, is 2.2 km from
  Solna. As a rule the time a train left the junction is known and it is drawn
  out along its stub by that. Where the station there has not answered, its
  position is believed as far as the platform and it is gone after that; without
  the rule it was on its way to Solna, and at last standing there.
- **A speed of 1 is not a speed.** A train that is placed without its own GPS,
  as every one is in a tunnel and some are all the way, has 1 for a speed
  however fast it goes, and -1 when it stands. On 22 December 2026, 63 of 66
  positions with a 1 were of trains that moved on by 300 m or more within the
  next minute, and a third of all positions had no speed at all. The last speed
  told stands for half a minute; after that the drawing shows the pace the
  forecasts mean, with a tilde. Not at a station: that pace is the mean of the
  whole way there, about 90 km/h, and of 85 speeds that commuter trains told
  within 400 m of a station half were under 35. At Arlanda C, under the ground,
  none of 19 positions had one, so every train coming in there was said to go at
  "about 93 km/h" until it told that it stood.
- **The stations are where the trains stand.** The coordinates in the pages are
  the means of where trains said they stood at each platform that evening. The
  ones SL's services give are up to 230 m from that, which put a train at the
  platform beside its station.

One unit of the drawing is one pixel of the page. It was once drawn in a box
that was stretched to the panel, and every width of a shape had to be corrected
for that; the test holds that nothing is.

## test-chrome-sl-trip.py and test-sl-trip.js

One train opened on a board (`sl/js/sl-trip.js`): its stops, where it is among
them, how full it is expected to be, and sending it on.

    node resources/tests/site/test-sl-trip.js
    python3 resources/tests/site/test-chrome-sl-trip.py [part ...]

In the browser a train is opened before it leaves and followed until two
minutes after it has come, on both pages, and every quarter of a minute the
panel is held against the timetable: the train on its rail, the stops behind it,
the minutes that are left, the words. The rest is what a page adds to that: the
planner that does not answer or has forgotten the train, a position that gets
old, SL's words shown as they stand, the address copied, not allowed to be
copied, or handed to a phone's own sheet, and that all of it can be read at 320
to 1280 px in both themes.

The journey planner is the only source for the stops, and what it says of a
train changes as the train goes: the times of the stops it has made are recorded
to the second, the rest are forecasts in whole minutes, and when the train has
finished only the timetable is left. So the panel keeps what the planner said
while it followed the train, and says "By the timetable" where it never did. A
cancellation is not such a change: it counts whichever of the two services tells
it, also when the other says that the train runs.

## test-chrome-sl-notices.py and test-sl-notices.js

What SL says is wrong (`sl/js/sl-notices.js`): which of its notices about line 40
concern a board, where they stand and how often they are asked for.

    node resources/tests/site/test-sl-notices.js
    python3 resources/tests/site/test-chrome-sl-notices.py [part ...]

The notices are made up, in the shape of SL's. SL asks for no more than one
request a minute; the test holds the page to one in two minutes, one minute
after a refusal, and none at all while the answer another visit has kept is new
enough. A list with nothing in it, right after one that had notices, is asked
for once more before they go: the departures answer with an empty list now and
then when they have too much to do ("What SL gets wrong", above), and nothing
says that the notices never will. The departures repeat some notices in slightly
other words and without their number, and the test holds that such a one is on
the page once.

## sl_driver.py and sl-world.js

What the SL boards' browser tests share. `sl-world.js` is put into a page before
its own scripts and answers everything the boards ask of SL and of the Worker,
from one made-up timetable and one clock, so that a train is at the same place
in the departures, in the planner's journeys and among the positions; a test
sets the clock, makes a train late, cancels it, or lets a service refuse or
answer with nothing in it. Its header lists what can be set. It holds no answer
of SL's: their licence lets a page show them, not keep them.

`sl_driver.py` drives the page. Every tab has a browser context and a connection
of its own, so the parts of a test run side by side. `until()` asks the page
until a thing is so; `live()` lets so many seconds of the page's life go by in
the browser's virtual time, which is how an hour takes a few seconds; `seen()`
says which words in an element are outside the window, cut off or too faint.

A Mac whose screen is locked makes Chrome call every tab hidden about a second
after it has opened, headless or not, and the boards then pause, as they should.
Checks that fail with "Paused, not in view" are that; the flags in the driver's
header keep the tabs in view.

## test-chrome-theme-default.py

Which theme a page starts in, given the system setting and what is stored.

    python3 resources/tests/serve.py 8765
    "$CHROME" --headless=new --remote-debugging-port=9222 --user-data-dir=/tmp/p
    python3 resources/tests/site/test-chrome-theme-default.py

uppsala.html and solna.html fill the screen on a phone and hide the site
chrome, theme toggle included - so a visitor whose phone is set to dark got a
dark board and no way out of it. Below the layout's own 560px breakpoint those
two pages pin light as the **default**, by putting `data-theme-default` on
`<html>`; `site.js` falls back to that instead of the system when nothing is
stored.

A default is not an override, and that distinction is what the file is really
testing. Nine rows: the phone case in both pages, a light system (unchanged), a
desktop-width board (follows the system again), two other pages (untouched),
and a stored choice beating the pinned default in both directions. A change
that fixes the phone by breaking any of those cannot pass.

Two things it does deliberately rather than conveniently:

- the system setting is **emulated** with `Emulation.setEmulatedMedia`, not
  taken from whatever the machine running the test happens to be set to;
- `localStorage` is written with `Page.addScriptToEvaluateOnNewDocument`, since
  each page decides its theme in a `<head>` snippet and a value written after
  load would be read far too late to matter.

The inline snippet and `site.js` both have to agree, because both run: the
snippet sets the attribute before first paint to avoid a flash, and `site.js`
re-applies `storedTheme() || systemTheme()` afterwards. Getting one right and
not the other looks like it works until the page finishes loading.

## test-chrome-map-theme.py

Both maps on the site follow the light/dark switch.

    python3 resources/tests/serve.py 8765
    "$CHROME" --headless=new --remote-debugging-port=9222 --user-data-dir=/tmp/p
    python3 resources/tests/site/test-chrome-map-theme.py    # expect 13/13

The coordinate map on proj.html and the office map in every page's footer were
both nailed to Jawg's light cartography, so a visitor in dark mode got a white
rectangle in the middle of a dark page. They now take their basemap from
`KVOT.themedTileLayer`, which re-points the layer on `kvot-theme-change`; Jawg
publishes the same cartography dark, so nothing on the map moves across the
switch.

Thirteen checks, and each is something that was easy to get wrong:

- the tiles change in **both** directions, checked at the layer's URL and at
  the `img.leaflet-tile` elements that actually made it into the DOM — the
  first alone would pass on a layer that never redrew;
- the view does not move. Leaflet is asked for new images, not for a new map,
  and a theme switch that recentred the map would be its own bug;
- the street layer follows the theme **while it is off the map** — proj.html
  can be showing satellite — so it comes back in the theme in force rather than
  the one it was built in;
- the zone outlines follow. They are drawn in a class and coloured from CSS for
  exactly this reason: the light-mode goldenrod sinks into the dark basemap,
  and the alternative was redrawing every overlay on each switch;
- Leaflet's own furniture is tinted. The attribution strip is checked because
  it is the one piece that is white in *both* of Leaflet's defaults;
- the office map's credit is the one Jawg's terms ask for on every map,
  "© JawgMaps | © OpenStreetMap" (OpenStreetMap's guidelines do not accept
  "OSM"), with no link to Leaflet: the strip may not be hidden, so it is kept
  short.

The theme is driven through `KVOT.toggleTheme`, not by setting the attribute:
the toggle is what a visitor has, and it is what fires the event the layers
listen for. Which theme a page opens in depends on the host's system setting,
so the helper toggles only when it has to rather than assuming light.

## test-chrome-footer-phone.py

The site footer on a phone: one line, and all of it on the screen. It is one
line tall, and at 390px its text did not fit. The end wrapped onto a second
line below the bottom of the screen, where only pulling the page up could
show it, and the theme switch sat on the last icon. Below 560px the street
address gives way; the map button beside it still shows where the office is.
Below 360px the name goes too, since the header's logo carries it. The line
never wraps, and the switch keeps a strip of its own.

    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-footer-phone.py

The ports default to 8765 and 9222. It covers the landing page, rdc.html
(the longest footer, with two icons of its own) and a page in Swedish, at
widths from 390 down to 320. At each one the footer must be a single line,
wholly on the screen, not running off the sides, with the switch clear of
the last icon and the map button kept. At 1400 the address is still there.
There are 45 checks.

## test-chrome-footer-on-top.py

The site footer on top of the page it is fixed over. The page scrolls under
the footer, and a layer of the page's own with a z-index (a map, a table's
sticky header row, a resize handle) passed over it while the footer had
none: proj.html's map covered the footer in a window too short to show the
map above it. The footer's z-index is 10 (kvot.css): above the page's own
layers, which keep under 10, and below its overlays (toasts, panels, menus),
at 20 and up.

    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-footer-on-top.py
    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 FOOTER_PAGES=proj.html,rdc.html python3 test-chrome-footer-on-top.py

Every page in the repository's root that links kvot.css, in a window of
1100 by 480 and one of 390 by 664, scrolled from top to bottom: at each step
the element on top at five points along the middle of the footer must be the
footer or inside it. Then a layer of the page's own is put in its content,
reaching under the footer with a z-index one below the footer's (at most 9),
and the footer must be on top of that too; without the footer's z-index this
fails on every page that sets none of its own. A page that shows no footer
(the phone pages at 390, a full window) is passed over and named. There are
136 checks.

## test-chrome-nav-menu.py

The site menu, with every project under its heading. As one list it had
grown to 1011px in an 800px window, and being fixed it could not be scrolled:
the last seven projects could not be reached on a laptop, and on a phone more
than half were off the bottom. The headings now sit side by side where there
is room, the panel scrolls inside itself where there is not, and a field at
the top narrows the list.

    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-nav-menu.py

The ports default to 8765 and 9222. On every page that calls `renderNav`
(found by reading the pages): the toggle and the menu are children of
`<body>`, since several pages hide them as `body > #menu` in their
full-window modes, and the menu is a `div` with a role rather than a `<nav>`,
which rdc.css styles. Every project is listed once under its heading, the page
itself marked and not a link, and home. At 1440 × 800 the open menu is under
the header, on the screen and has nothing to scroll; Escape closes it and gives
the keyboard back to the toggle.

On the landing page and rdc.html, the find field: a name, accents folded away,
case, a description, two words, a name match picked before a description
match, nothing found. Down and Up between the field and the projects, typing
on a project going on in the field, keys not reaching the page underneath, a
click on the dimmed page closing the menu without reaching the page, the
field empty again on reopening, Tab past the last project closing it, and
Enter opening the project picked. As a tool's own repository has it (rdc.html
with `site.js` as `scripts/tool-repos/build.py` writes it): the other pages and
home linked on kvotab.se, and a search finding what it finds on the site, since
that address is no part of a project's name. On touch screens upright, on
their side and at 600px: the field is not focused (the keyboard would cover the
list) and is 16px or more, the sheet fills the screen below the header, the
last project can be scrolled to, rows are 44px or more, and on a phone the
heading of the projects in view sticks. The landing page and the 404 list the
projects under the same headings, and so do the landing page's list for
browsers without scripts and the sitemap. There are 480 checks.

## test-chrome-landing.py and test-chrome-landing-files.py

The landing page. `landing.js` draws the projects' cards and, over them, a
search, the groups and the projects opened lately; `landing-open.js` hands a
file dropped there to the project chosen for it. `404.html` has the cards and
the search too.

    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-landing.py
    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-landing.py search bar
    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-landing-files.py
    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-landing-files.py asked proj

The ports default to 8765 and 9222. Without a name every part runs, several at
a time; `landing_driver.py` gives each a browser context of its own, so that
one part's storage is not another's, and counts no visit.

The parts of the first:

- `cards`: every project has a card with its picture, in the order of the
  menu, and words to be found by. At nine widths from 1920 to 320 a
  description is two lines (three where the cards are narrow), and nothing
  runs off the side.
- `search`: what a word finds, on the page and in the site's menu alike, which
  project Enter opens, what is marked, a word that is not on the card, words
  misspelt and words that nothing is like; the keyboard, and the way back.
- `thumb`: the search on a phone and a tablet with the keyboard up, which
  covers half the page: the field at the top, one list under it with the
  likeliest first, and a finger dragging the list puts the keyboard away.
- `bar`: the bar over the cards stays under the header while they go by, each
  group's link leads to its heading, and an address with `#contact` opens there.
- `scrolls`: Space, Page Down, Down and End scroll the page as soon as it is
  open, and Back from a project finds it where it was left.
- `lately`: the projects opened from the page, the latest first, five at most,
  until they are forgotten; also with something else in the storage, or none.
- `contact`: what can be copied, with the clipboard refused too; the office
  map and the ways out of it; the links; and that the contact card
  (`resources/kvot-ab.vcf`) says what the page says.
- `missing`: the 404 page under addresses that are not there, and which
  projects it says may have been meant.
- `paper`: printed it is two sheets of A4, dark on white.
- `unscripted`: without scripts there is a list of the projects.

There are 218 checks. The second test's part `asked` drops files on the
page, by script and as from the Finder, and reads what is offered for them.
Every other part is a project's: one small file is handed to it, and looked
for on its page. A project's page knows nothing of this, so **a change to how
a project takes a dropped file can break it without a word**: run its part
then. The projects fetch their libraries from the CDNs they always do. There
are 154 checks.

## test-chrome-page-rule.py

    python3 resources/tests/site/test-chrome-page-rule.py    # expect 169/169
    python3 resources/tests/site/test-chrome-page-rule.py written rb    # only these

The pages in `PAGES` have a security rule, a Content-Security-Policy: HTML that
gets into a page, as from a file somebody opens, can neither lead the page's
relative addresses to another site (`<base href>`) nor show an `<object>`.
GitHub Pages sends no headers of ours, so the rule has to stand in the page. But
after a `<meta>` tag with such a rule Chrome does not look further down the page
while it waits for a script, and fetches the scripts one at a time, on every
visit. So the first script of these pages puts the tag in: the rule holds from
there on, and the scripts are fetched together.

**A new page with the rule takes the same comment and script**, and its name
goes into `PAGES`; its rule may say more than theirs. `written` names the pages
in the site's top folder that have a rule and are not in `PAGES`. It asks git
which pages there are, so one kept out of the repository is left alone.

In Chrome no script after a page's head is answered until all of them have been
asked for. Then a `<base>` and an `<object>` are put into the page, as a file
might bring them: no address may lead elsewhere, nothing may be shown, and the
browser must say that it stopped both. The test needs the server and Chrome, on
`SITE_HTTP_PORT` and `SITE_CDP_PORT`.

## test-chrome-visit-count.py

The visit count: what a page tells GoatCounter, and when it tells it nothing.
`site.js` sends one request for each page a visitor looks at, and
`privacy.html` promises the visitor what that request holds. This test holds
the site to the promise.

    python3 resources/tests/site/test-chrome-visit-count.py    # expect 75/75

That is for the 37 published pages; a page in the tree that is not in the
repository is opened too, and adds a check.

It needs no server and no ports. The count only leaves a page on kvotab.se,
so the test serves the working tree as `https://kvotab.se` itself: it starts
a headless Chrome of its own (muted, a profile of its own, a free port) in
which kvotab.se and goatcounter.com resolve to nothing, and answers every
request for them over the debugging protocol, the pages from the files here
and the counts with an empty picture. No request reaches the real site or
GoatCounter. `COUNT_SITE`, the site's code at GoatCounter, is replaced with
the test's own on the way to the page, so the checks are the same whether
the tree has a code or not; the last line of the output says which. It is
replaced in the same way in the security rule of a page that says where it
may send things (`zoterify.html`): a rule that names another code than
`site.js` lets no count out, and that page fails. An
address without `.html` is answered as the site's host answers it, with the
page, also where a folder has the page's name: `/rb` is `rb.html`, and only
`/rb/` is the folder `rb/`.

- Every page that loads `site.js`, opened with a query and a fragment, sends
  exactly one count: a GET of `/count` with `p`, the page's canonical path,
  and nothing else. Not the query, not the fragment, no Referer header.
- `/` and `/index.html` are both `/`, a page asked for without `.html` is the
  page, and an address that is not there is counted as that address.
- A visit from another site says the site and not the page on it; one from
  within the site, or from `www.kvotab.se`, says nothing.
- Nothing is sent from another host serving the same files, from a browser a
  program drives, from one sending Global Privacy Control or Do Not Track,
  from a frame, or with the count switched off.
- A page not yet looked at sends nothing, one count when it is shown, and no
  second.
- A count that a content blocker stops raises nothing on the page.
- The box on `privacy.html`: ticking it keeps the choice and stops the count
  on that page and on another, and unticking it counts again.
- In the files: `privacy.html` keeps the choice under the key `site.js`
  reads, every published page asks for the same `site.js`, and no page loads
  a script of GoatCounter's.

Each tab gets a window of its own (`newWindow`). Of the tabs in one headless
window only the newest is looked at, and `site.js` rightly does not count a
page until it is: with six tabs opened at once in one window, five sent
nothing, and the test passed or failed by which page loaded first.

## test-xlsxwrite.py

`resources/js/xlsxwrite.js`, the Excel writer that facsimile, rb,
erosion_corrosion, SimpleFunctions, smui and dose_coefficients share: a cell
comes out in the format it was written with, and a sheet is one sheet
whichever call made it.

    python3 resources/tests/site/test-xlsxwrite.py

No server and no browser. `xlsxwrite-parts.mjs` runs the writer under Node,
with JSZip stood in for by a map of the parts, and prints them; the test zips
them and reads them back with openpyxl, which resolves a cell's style the way
a spreadsheet program does. With `SML_XSD` set to the path of a transitional
`sml.xsd` (ECMA-376, ISO/IEC 29500-4), every part the schema covers is checked
against it as well. It was written for four faults (2026-10-04):

- every format came out one place late. The writer wrote a style for the
  default format after the one that already stood for it, so a cell named the
  style before its own: the bold header plain, the cells after it bold;
- a number format never reached its style, so every number was General;
- a sheet made by `writeData` was unknown to the calls that find a sheet by
  name, so a `setColumn` after it made a second sheet of the same name, which
  openpyxl reads as `Settings1`;
- XlsxWriter's names for an alignment (`valign: 'vcenter'`) and its pattern
  numbers went into the file as they are, which OOXML does not allow: openpyxl
  will not open such a file, and Excel repairs it.

Against the writer before the fixes, 18 of the 24 checks fail. Only rb.html's
two exports write formats, so they are where it showed. In the chart export's
Data sheet the column names came out in the group row's style and the values
in General, in the unit row's small italics. The dataset export asks for
`vcenter`, so its file was one Excel had to repair, and its header row was
plain. `rb/tests/test-excel.py` checks the chart export's Data sheet
styles now.

## test-chrome-summary-controls.py

No control inside a `<summary>`, on any page.

    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-summary-controls.py

Chrome reports every control inside a `<summary>` -- a button, a link, a
field, a label, anything with a tabindex or contenteditable -- in the console:
`An interactive element was found within a <summary> element. These elements
won't consistently be accessible to people navigating by keyboard or using
assistive technology.` The pages had put an (i), a Copy button, a Ta bort or a
pair of arrows there (found 2026-10-04 on facsimile.html, then on ten more
pages). They now sit in a bar beside the summary, drawn over a room the
summary keeps for them, so the heading looks as it did: `kvot-info.js` places
a section's (i), `kvot-summary-tools.js` other buttons (smui's code blocks),
and Kompartment has the same in its own `parts.js` (`framed`).

Every page at the repository root is loaded, and the states that make such
headings later are reached: two more forms in inkomstdeklaration.html, a
report with Python code in smui.html (whose engine takes a while to load), a
block chosen in Kompartment (inside kompartment.html's frame) and a second
distribution in logn.html. Each page is checked twice: by Chrome's rule over
the page and its same-origin frames, and by the issues Chrome raised itself
(`Audits.issueAdded`, `InteractiveContentSummaryDescendant`), which the other
tests' drivers do not listen for.

## test-chrome-kompartment-equations.py

Kompartment's equation boxes, in a block's settings window.

    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-equations.py    # expect 30/30

An equation is typed in a box that is one line at rest and opens, while it
has the keyboard, over the window to show the whole equation: as wide as the
text on one line, up to the edge of the panel it is in, then wrapped
(`kompartment/src/ui/equationbox.js`). It is drawn in colour by a copy under
the field, whose own text is invisible. Home and End go to the start and the
end of the equation. On a Mac they are commands to scroll the page, which in
a text field leave the caret where it was; the test sends them both ways,
plain and with the Mac's commands (`commands` on `Input.dispatchKeyEvent`),
since without the commands Blink's own table moves the caret, as on Windows
and Linux, and a box of one line would pass with no fix at all.

With real presses, on the mass on a spring (Exact) and the landscape model's
per-index grid (Release): the box at rest is as tall as an `<input>` in its
place; its text is drawn by the copy, each part in the span for what it is,
with the copy's characters where the field has them (measured with a `Range`
against the field's own character width -- the field's computed `font` is
empty, so the width is measured in its font's longhands); a name the model
has not got is marked, and an inherited value in a grid is muted; a press
puts the caret on the character pressed, also past where the
open box wraps its first line, and the release opens the box with all of the
equation in sight and the line under it where it was; a double-click on a
word in a box at rest selects the word; Home and End, plain, with Shift and
as a Mac sends them, go to the ends and do not scroll the window; the
completion list opens under the open box and Home closes it; Enter with the
list open takes a row and commits nothing, Enter with it closed commits once
and leaves the box open with the caret in place, and Tab commits nothing more
and closes it; a pasted line break is a space; Down moves down a wrapped line
and opens the list at the end; and a grid's box opens wider than its column,
to the right, and wraps a long equation at the grid's edge, with the copy
wrapping where the field does, one line or several.

## test-chrome-kompartment-canvasbar.py

Kompartment's bar over the diagram, on the Build tab.

    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-canvasbar.py    # expect 29/29

The bar floats over the top of the canvas with what the canvas's right-click
menu is reached for most for (`kompartment/src/ui/canvasbar.js`). With real
presses and drags, on the landscape model: it is up, at the top of the canvas,
one stop for Tab, and a fitted diagram starts below it; a click on Compartment
adds one in the middle of what can be seen, selected, and a second click puts
the next beside it rather than on it; a drag of Expression drops one centred
where it is let go, an outline following the pointer, and Escape during a drag
adds nothing; Show opens the canvas menu's own Show under the button and a
second press closes it; the grid switch and the canvas menu's tick follow each
other; the zoom reads 100%, 125% and 80% as its buttons say; the arrow keys
move along the bar and Down opens a menu that Escape closes, the focus going
back to its button; Arrange's Align, Order, Group and Flip are grey with
nothing selected, and with two blocks selected Align and Group come on, Align's
menu has its eight each with a picture, and Align top puts the two on one line;
Group… makes a group of them (the name asked for is answered by a stub of
`window.prompt`) and Ungroup takes it away, the blocks staying; with a shape
selected Order and Flip come on, Send backward and Bring forward move it a step
among the shapes and back, and Flip turns it over; inside a transport the
sub-system button is off and More starts with a transport operation; and ×
puts the bar away, a reload keeps it away, and Canvas ▸ Show toolbar brings it
back. The selection is made as a click makes it (`_pick`), which tells the
page: a selection set from outside (`setSelection`) is put back to the page's
own by the redraw an edit makes.

**A canvas narrower than the bar.** The bar's buttons are five sets
(`.canvas-bar-set`) and the (i) and the × a part of their own at the end
(`.canvas-bar-end`), and the rows are read off the page by the middles of the
buttons. At a window of 1,500 px and of 1,440 px the bar is one row ending
with the ×. At 1,300 px it is two: the five sets are in their order, no set
is broken, no button is alone on a row, the (i) and the × are at the end of
the first, the line before the first set of each row is wholly outside the box
that cuts it off and the line before any other set is inside it (the line's
place is read off the page, not taken from the stylesheet), and a fitted
diagram starts under the taller bar. At 700 px the (i) and the × are on a row
of their own over the sets; and wide again the bar is one row.

**A shape's words.** Ctrl or ⌘ with Enter in the box for a shape's words
(`onPromptLines` in `kompartment/src/ui/app.js`) sets them and closes the box,
and the page's own Ctrl or ⌘ with Enter, which runs the model, does not hear
it. What the page asks of its worker is counted by a wrapper put round
`Worker` on every new document: no run is begun from the box, and the same
keys with the keyboard on the diagram begin one, which is what says the count
counts. The shape is added from the bar and its menu opened by a right-click
where no block is over it; the words are read off the drawing.

**Every Escape.** Each Escape the test sends is one the page has something to
close with, and the test asks of each whether the page cancelled it: Chrome on
a Mac, left an Escape with no text, as a program sends one, opens its About
page (`chrome://settings/help`), and the next test in the same browser can
hang. So an Escape is never sent "to be safe" where nothing is open; the test
fails on one the page leaves, naming the line it was sent at, and on a page
the browser opened by itself.

Of 50 faults put into a copy of the tool on purpose, one at a time, for the
bar's sets, the box for a shape's words, Copy on the Generated code tab, the
Guide's list of keys and the examples' numbers, 24 were tried in the browser:
13 on the two parts above, all caught, two of them only after a check was
tightened (the order of the sets was not read, and the line's place was taken
to be six pixels before its set), and one that had stopped the test with an
error now failing it in words (a bar with no part for the (i) and the ×); and
11 on `test-chrome-kompartment-generated-copy.py`, all caught. The tool's own
tests (`node test/run.js "the keys"`) catch the 42 tried there, so every one
of the 50 is caught by one or the other.

Two things about driving it. A drag's moves are sent with the button that is
held (`button: 'left'`, not `none`): sent as `none`, Chrome takes them for a
hover and never gives the pointer capture a drag asks for. And a menu opened
low in the window is cut to the room there and scrolls, so an item is brought
into sight before it is clicked.

## test-chrome-kompartment-canvasmap.py

Kompartment's diagram on a big sub-system: what is drawn, how far out, and the
map in the corner.

    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-canvasmap.py    # expect 25/25

Only what is in view, or nearly, is in the document at a time, in the order it
was drawn (`_cull` in `kompartment/src/ui/graph.js`); the zoom goes below 25%
only where the diagram needs it to be seen whole, without words below 25%; and
while some of the diagram is out of view a map of all of it sits in the corner
(`kompartment/src/ui/canvasmap.js`). On a model of 140 blocks laid out over
4,800 by 3,000, made in the test, with real presses, drags and the wheel:
fitted, all of it is in the document, wordless, with no map; with influences
shown for the selection only, no arrow is in the document while nothing is
selected, selecting an expression brings in its arrows and only those, marked
and in their places, and clearing the selection takes them out; with it
selected, a drag on the empty canvas moves the view by as much and keeps the
selection and its arrows, a middle-button drag from on a block moves the view
and neither the block nor the selection, and a click on the empty canvas
clears it; a press and a
release on the empty canvas restyle under a tenth of the drawing's elements
(counted from a trace of the two), the closed hand being a rect over the canvas
for the pan and what the pointer is on; at 26% and at 24%
a line and its arrowhead put about as much ink on the screen (the screen less
the same box with the lines hidden), the lines and outlines are held below 25%
at their 25% weight and the arrowheads are sized in the diagram's units, and a
picture taken at 24% has the widths and arrowheads of 100% and leaves the
diagram as it was (needs PIL); at 100% only what
is near the view is, in order, with words and a map as wide as the diagram; two
pans bring in what comes into view, in its place; a press on the map centres
that place, a drag of the view's mark moves the view with it, and the wheel
over the map zooms about the middle of the view and nothing else; × puts the
map away and Canvas ▸ Show map brings it back; a block dragged draws again only
the lines and influence arrows at it, which are checked against a whole drawing
before the block is let go; a picture taken at 100% has every block and line
and no arrow the screen does not show; the zoom out stops where the diagram
fits twice over; and a block selected out of view is kept in the document.

The pan is made twice on purpose: what has gone out of view stays in the
document out to three fifths of the view's size beyond it, so that a pan along
an edge does not take things out and put them back at every step, and one short
pan brings nothing new in.

## test-chrome-kompartment-rail.py

Kompartment's left panel keeping up with a selection without drawing itself
again.

    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-rail.py    # expect 14/14

A click on the diagram marks the block's row in the tree as it is drawn
(`markTreeSelection` in `kompartment/src/ui/tree.js`), and the Information view
reads the model's facts kept while the model is unchanged (`modelFacts` in
`kompartment/src/ui/app.js`). On a model of two sub-systems made in the test,
with real presses: a press on the empty canvas with nothing selected, which is
how every pan starts, pans (the closed hand's rect is over the canvas and under
the pointer) and leaves the Information view and the tree as they
are, and with blocks selected it clears them and the Information view shows the
sub-system; a click on a block marks its row, selected and described,
and a second click moves the mark onto rows that are the same elements as
before -- a property put on a row survives it; a ⌘-click on a row then adds to
the selection on screen and not to the one the tree was drawn with; a block
whose sub-system's row is folded is revealed, the tree drawn again with it open;
a block dragged on the diagram leaves the tree as it is, and the next click is
still marked on it; an edit that adds a block draws the tree again, with the new
row, and the Information view of the block it reads lists it under Used by; and
the panel's edge and the divider in it move by as much as the pointer, with the
resize cursor on an element over the whole window meanwhile and gone at the
release, the width and the shares reach nothing under the elements that read
them, and no restyle in either drag touches half the page (the largest, from a
trace). Against the code with those on `#app` and `#sidebar` and the cursor a
class on the body, the five checks of the splitters fail.

## test-chrome-kompartment-tree-search.py

Kompartment's block tree folding a search's answer, with folds of its own.

    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-tree-search.py    # expect 17/17

A search opens every sub-system and group that holds a match, and the answer's
folds are kept apart from the tree's (`searchShut` beside `open` in
`kompartment/src/ui/tree.js`). On a model of four sub-systems, one inside
another, a group and a block at the top, made in the test, with real clicks and
keys: a search for `Kd` opens everything holding a match; a sub-system's arrow
and a group's shut them in the answer, and their rows say so; narrowed to `Kd_`
and widened back, both stay shut; Collapse shuts the answer down to its top row
and Expand all opens it, each saying so in its title; left and right on a row
shut and open it, each key the page's to take; a block clicked on the diagram
behind a fold shut in the answer opens it and is selected; Clear brings back
the tree folded as it was before the search, with what the clicks opened in
it; with no search, a click on a shut sub-system's name opens its row as well
as showing it on the diagram; and the page raised nothing and the browser
opened no page of its own. Against the code before the answer had folds of its
own, 10 of the 17 fail, the last of them because a click on a shut
sub-system's row only showed it on the diagram.

## test-chrome-kompartment-dialog-tree-search.py

Kompartment's import dialog and the two trees of a choice, folding a search's
answer as the block tree does.

    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-dialog-tree-search.py    # expect 20/20

Both fold by the block tree's rule (`openInAnswer` in
`kompartment/src/ui/parts.js`), with folds of their own beside the tree's. The
import dialog is opened as a person opens it, by Import with a file written by
the test and the chooser's *Import blocks…*; the endpoint picker from the
Probabilistic dialog, whose button the test presses by script, as the datafile
test does, since the tree covers the panel it is in. With real clicks and keys:
in the import dialog a search opens every sub-system holding a match and the
arrows say so; an arrow shuts one in the answer, narrowed and widened back it
stays shut, and its tick still takes the two matches folded away in it; a
search that finds something new in it opens it; and clearing the search brings
back the tree folded as it was. In the picker the same, with the right-click
menu's Collapse all and Expand all, left and right on a row, each key the
page's to take, and a block moved into a fold shut in the other tree's answer
opening it there; and the page raised nothing and the browser opened no page of
its own. Against the code before these folds, 11 of the 20 fail, among them a
search's arrow that changed the import dialog's own folds, so a sub-system shut
in the answer came back open once the search was cleared.

## test-chrome-kompartment-import-rows.py

Kompartment's import chooser and import dialog, each drawn by rules of its own.

    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-import-rows.py    # expect 8/8

The two built their rows under the same class names, and app.css styled both
under them, the chooser's rules further down, so those reached the import
dialog: the tree lost its indent, a block's box, icon and name were spread
across the pane, and the plan's labels stood on lines of their own. The chooser
has names of its own now (`chooser-` in `kompartment/css/app.css`), and
run.js's *styled under names of their own* keeps each to its prefix. Opened as
a person opens them, by Import with a file written by the test and the
chooser's *Import blocks…*, and measured as drawn: the chooser's rows look as
they did, highlighted under the pointer, which stays an arrow over a row that
is not a control; every row of the tree is indented 14 pixels a level, two
sub-systems down; its rows are drawn by their own rule; a block's box, icon and
name sit together at the start of its row; the plan's label shares a line with
the names it labels; and the page raised nothing. Against the code before, 5 of
the 8 fail.

## test-chrome-kompartment-switched-off.py

Kompartment's per-index values for an index that is switched off.

    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-switched-off.py    # expect 24/24

A value set for an index that is switched off -- a scenario that is not run,
an object taken out -- stays in the block, and the influence arrows still draw
from its equation, so a block's settings window lists it: greyed, marked off
and in the list's own order, with the counts keeping it apart from what is set
(`switchedOff` in `kompartment/src/domain/edit.js`); and an influence arrow no
run reads -- every dependency behind it in such a value or in a block that is
switched off -- is drawn faded (`influences`, `dormant`). With real presses, on
a model of its own dropped on the page: the arrows out of a parameter are faded
to 0.4 into an expression naming it only in a scenario's value, into one naming
it only in an object's value and into one switched off, and at full strength
into one that reads it; a scenario-indexed expression whose one
equation naming a parameter belongs to a scenario that is off has the arrow
from the parameter drawn, a grid of Base, Quake, Warm and Cold with the two
that are off greyed, marked and explained and Quake's equation in sight, a
section reading `1/2 set · 2 off` and a hint saying what a greyed row is; the
mark is not cut off and a greyed row's ground is not a set row's; × on a row
that is off clears it and the count follows; a parameter's numbers go the same
way; in a grid with a column of values at the start the row that is off has a
dash there and lines up with the rest; and the Information view counts and
marks the values the same way. Against the code before the grid and the counts
changed, 15 of its checks fail.

## test-chrome-kompartment-matrix-arrange.py

Kompartment's transfer grid, arranged by hand.

    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-matrix-arrange.py    # expect 19/19

A block's tile on the Matrix tab's diagonal, or a sub-system's, is dragged
along the diagonal to another place among the blocks and sub-systems of its
own sub-system, its row and column with it (`wireArrange` in
`kompartment/src/ui/matrix.js`); the place is kept in the model's layout and
changes no number (`moveOnMatrix` in `kompartment/src/domain/edit.js`). With
real presses, drags and keys, on a model of its own pasted into the JSON tab:
a press that does not move selects and moves nothing; a drag of a block up the
diagonal shows a line along a row boundary and one down a column boundary,
meeting in a dot at the corner of the square it would go to, with the tile
faint and its name following the pointer, and the drop puts it there, selected,
with a transfer still between the same two blocks and nothing of the drag left
on the page; Undo puts the order back; a folded sub-system dragged to the top
goes whole and is not unfolded by the release; Escape during a drag puts the
tile back; Alt+Down and Alt+Up move the focused tile a place, the focus staying
on it; a tile's right-click starts with Move up (off on the first tile) and
Move down, which moves it; inside an unfolded sub-system a block moves among
its own neighbours and a drag towards the top of the grid leaves it first among
them; the places are in the model's JSON under `layout`; the margin's
right-click puts the model's own order back; on a grid of thirty
compartments a drag held near the panel's bottom edge scrolls it; and while a
tile is carried, or the grid is panned from its empty space, the closed hand is
an element laid exactly over the panel's inside (`shieldOver`), under the
pointer and gone at the end, and no restyle in the pan or in a carry touches a
tenth of the grid (the largest, from a trace of each). Against the code before
the grid could be arranged, 11 of its 15 checks then fail (the check of where
the cross is drawn needs a cross to look at); against the code with the hand as
a class on the panel, the four checks of the hand fail, the pan and the carry
each restyling the whole grid at once.

A model is pasted into the JSON tab with the tab open, and Apply clicked only
once it is on: it stays off until the text has been checked, and a click
before then does nothing, leaving the example the page opened with.

## test-chrome-kompartment-groups.py

Kompartment's groups, which sort the blocks of one sub-system and change none
of their names.

    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-groups.py    # expect 22 passed, 0 failed

A group is an area on the diagram with a dashed outline round what it holds
(`_foldGroups` and `_groupFrames` in `kompartment/src/ui/graph.js`), framed
like a sub-system, dashed, on the Matrix (`matrixPlan` in
`kompartment/src/domain/edit.js`), and a folder in the tree; what a model file
says about one is in `kompartment/src/domain/groups.js`. With real presses,
drags and keys, on a model of its own pasted into the JSON tab: the open groups
are drawn each round its own blocks, the inner one inside the outer, with their
names; a drag on a group's band moves its blocks and the group inside it by one
distance, on the lattice, and nothing else; a block dragged out of a group's
area is in no group and keeps its name, and dropped back in the ring left of
the area it is in the group again; the band's button folds the group into one
node that a line into a block it hides ends on, folding is kept with the model,
and a double-click opens it out; the folded node has a button where the band's
was, which opens it out again, and a double-click on either button counts as
one press, leaving the group as one press would; Cmd+G with two blocks selected
makes a group
of them under the name the prompt is answered with, and Del on that group
ungroups it and keeps the blocks; on the Matrix the two groups' tiles and a
dashed frame, and a click on a tile folds it into one row; the tree has a
group's row, and selecting it fills the Information view with what it holds;
and the page raised nothing. A prompt is answered over the protocol
(`Page.javascriptDialogOpening`), which needs `Page.enable`.

The test leaves its model unsaved in the tab, and a browser profile that has
run it before is offered that model back by a line over the tabs ("This tab
was working on grouped ..."). The line takes its height off the canvas, and
the drags here are measured for the canvas without it: with it the block
dragged out of its group landed below what can be seen and was never picked
up again, so the test failed at "dragged back in" on every run after the
first in one profile. It now declines the offer first (Discard), and says
where it picked the block up and where the canvas was if that check fails.

## test-chrome-kompartment-system-colour.py

Kompartment's sub-systems in a colour of their own.

    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-system-colour.py    # expect 28 passed, 0 failed

A sub-system has no settings window, so its colour is on its menu
(`_systemColourItem` and `_pickSystemColour` in `kompartment/src/ui/graph.js`)
and kept in its layout entry (`setSystemColor` in
`kompartment/src/domain/edit.js`). With real presses and keys, on a model of
its own pasted into the JSON tab: the sub-system's menu has Colour, Copy format
and Paste format, and Colour offers the theme's, ticked, the colours the model
uses with who wears them, and Other colour…; a colour from that list paints
the node and its tab, inks the name white on it, moves the tick in the menu
left open, is in the model's layout beside the node's place, is on the map
(`gather` in `kompartment/src/ui/canvasmap.js`), leaves the results current,
and Cmd+Z takes it off; Other colour… puts its out-of-sight colour input where
the item was, starting on the grey, three colours passed over and the last let
go of paint the node, and one Cmd+Z takes the whole sweep back; Copy format on
a coloured compartment and Paste format on the sub-system give it that colour;
on the Matrix the tile is painted and its name inked for it, and Colour ▸
Default from the tile's own menu takes it off there and then; a group's Colour,
from its band's menu, offers the colours in use, is its area's outline and the
model's, and folded, its node's and its tab's, with the button that opens it
where the band's was, and its tile on the Matrix is painted in it; and the page
raised nothing. A group's outline is read once a press elsewhere has taken the
selection, which draws an outline of its own.

In headless Chrome `showPicker()` opens the colour chooser, and while it is
open it has the keys, as it has a person's: the test presses the canvas to put
it away before Cmd+Z, as a person would. The tile's menu is long enough to be
cut to the room and scroll, so an item is brought into sight before it is
pressed.

## test-chrome-kompartment-no-text-selection.py

Kompartment's diagram never starts a text selection: a press on it is a pan, a
move, a box or a double-click for a block's settings.

    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-no-text-selection.py    # expect 10/10

`.graph-host` in `kompartment/css/app.css` takes the selection away from the
whole canvas. Without it, a double-click on a block selected its name, and a
shift-click or a shift-drag box, which add blocks to the selection, stretched
the page's text selection over the labels between. With real presses and drags
on the landscape example: a double-click on a block's label (and the block
window it opens, closed by its x), a click and then a shift-click on another
block, a shift-drag box across the labels, a block dragged across others, a pan,
and plain and shift drags from the canvas onto the text of the Information view
beside it each leave nothing selected; a selection made in that text goes when
the canvas is pressed; and the page raised nothing. The test sends no Escape: in
headless Chrome on macOS an Escape the page does not take goes on to the browser,
which opens its About page, and the next press never returns.

## test-chrome-kompartment-checks.py

Kompartment's checks on a model and its run, in the page.

    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-checks.py    # expect 51/51

Eight things a reader does to check a model or read its run. A model edited and
then replaced by an example is put aside first: the line above the tabs names it
and what replaced it, Bring it back opens it with the edit in it, New puts it
aside again, an edit of the new model puts the line away, and after a reload the
list at the top has it under Put aside and brings it back; an example as it
comes is not put aside (`kompartment/src/ui/aside.js`). A name an equation writes
that no block has is offered the block one letter away in the problem strip; the
button writes it in, the problem goes, and one undo takes it back
(`src/domain/suggest.js`). The Jacobian check of a Langmuir availability at an
empty compartment agrees, and says that entries one step put out met the
generated value at smaller steps (`src/sim/jaccheck.js`). The Table's peaks mark
a sink still rising at the end of the run, not a compartment that peaked inside
it, and say so under the table (`src/ui/tableviews.js`). The optimisation window
draws the ranges and the correlations it is handed, marks a correlation of 0.93,
shows a correlation an engine's JSON sent as null as a dash, offers nothing for
an answer whose precision is null, and offers to work them out for an answer
that came without them (`src/ui/optdialog.js`). Check the run of a decay chain at a loose tolerance
says it nearly holds or does not and names the compartment that moved; a second
check stopped at once reports nothing and leaves the run on show answering the
Table; and Run with the careful setting is one named edit
(`src/sim/checkrun.js`, `src/ui/checkdialog.js`). Where it goes draws the
biosphere example's account with its four transfers, answers another nuclide,
and redraws on the slider; and a model of its own in sub-systems is offered
each compartment and the top-level sub-systems, a level up the route inside a
sub-system no longer one and the route between them named Near to Far
(`src/sim/flows.js`, `src/ui/flowsdialog.js`). The JSON tab shows a model
pasted on one line -- thirty thousand parameters more, a megabyte of some three
hundred thousand tokens -- as it is, in the box's own ink with no copy under
it, where the paint threw "Maximum call stack size exceeded" and went on
showing the text the box had held before; and a model written out with a line
too long to colour at its top is uncoloured there and coloured again, row for
row, scrolled to its end (`src/ui/jsoneditor.js`). The windows that open small and
fill later open at their full size, so their Close stays in reach. The
buttons in the Simulation section are pressed from the script: the section
starts folded away, and a mouse press at a folded button's place lands on the
block tree. After each, the page has raised nothing.

The test gives nothing a length of time to happen in. What a step goes on from
(the model the address names, a tab in front, the text in the JSON tab's box,
Apply taken, a button that is only there once the page's worker has answered,
the line of a run that has finished, the model put aside written to the
browser's database before the page is left) is asked of the page until it is
so, at once where it is so and for `LIMIT` seconds (60) at the most; a step
that cannot go on without it stops there and says what never came and what the
page showed. A press of the mouse is made where its target is once that has
stopped moving and is what a press there reaches, and is made again, four times
at the most, where the page moved the target from under it: the strip of
problems and the lines of a model put aside and of a draft are all above the
tabs. A page that the server did not send every file of is loaded again, twice
at the most, and a line before the count says how often; a step that fails
later names the requests not answered since its page was opened. What a worker
of the page asks for is not seen by the test.

Tried with the page's own thread slowed 4, 10 and 25 times, with 60 and 500 ms
added to every request, and six times running on a machine at a load of 33 to
46: 49 of 49 each time, in 6 s where nothing is slowed (44 s with the pauses it
had). Of 19 faults put into a copy of the tool on purpose, one at a time, at
the checks whose pauses became waits, all are caught.

## test-chrome-kompartment-json-filed.py

Kompartment's JSON tab with the blocks filed by sub-system.

    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-json-filed.py    # expect 35/35

A file keeps its blocks in lists, a kind each, and **Blocks by sub-system** on
the JSON tab shows each list as the sub-systems' paths with the blocks of each
under their names: an arrangement of the tab's text and of nothing else
(`kompartment/src/domain/nested.js`, `setJsonFiled` in
`kompartment/src/ui/app.js`). On a model made in the test, whose blocks of two
sub-systems and of the model's own level lie between each other in every list:
the choice starts off and the text is the file's; ticked by a real click, every
list of blocks is filed, the model's own level first as `""`, a block has no
name or system of its own, nothing else has moved, nothing is offered to apply
and the choice is kept in this browser; unticked, the text is the very text it
was. A value edited in the filed text is applied to that block alone, every
list in its order and a block whose `system` stood after its values still so. A
block written in after another comes straight after it in the list, one deleted
moves no other, and a sub-system new to the list goes last. A name written
twice under one sub-system is said with its line and column before it can be
applied, the line is marked, Show me puts the caret on the second, and Apply
waits; while it stands the other arrangement is refused with a notice and the
text kept. An edit not applied yet is carried into the other arrangement, still
to apply. A block that brings a `name` of its own is refused in words. With the
choice on, a text in the file's lists is applied as it is, and the text is then
the model filed. The choice is on again after the page is loaded once more.
After all of it, the page has raised nothing.

## test-chrome-kompartment-index-order.py

Kompartment's index lists, put in order by hand on the Index lists tab.

    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-index-order.py    # expect 32/32

A list's order is the order its indices are listed in everywhere and the order
of a block's values along it. A chip on the Index lists tab can be dragged to
another place among the others, and Alt with an arrow key moves the one that
has the focus a place at a time (`wireMoves` in
`kompartment/src/ui/indexlists.js`, `moveIndex` in
`kompartment/src/domain/edit.js`). With real presses, drags and keys, on a
model of its own pasted into the JSON tab: a press on a chip that does not move
still switches the index off, and another on again; a drag of a chip onto the
left half of another shows a line in the gap before that one, the chip faint,
its name following the pointer and a closed hand laid over the pane, and the
drop puts it there, still on, with nothing of the drag left on the page; Undo
puts the order back; Escape during a drag puts the chip back and is taken by
the page; Alt+Right and Alt+Left move the focused chip a place, the focus
staying on it; a chip let go past the end of a row goes after that row's last
chip, where the line was; a sub-set keeps an order of its own, a move in it
leaving its parent's; a radionuclide moved among the radionuclides moves among
the materials too, before the same neighbour, and the card says so; the orders
are in the model's JSON; in a list of seventy behind a filter a chip moves
among the ones shown, the hidden ones keep their places, one let go after the
last chip shown goes straight after it, and the filter stays, until another
list is opened and this one again, when it is empty; in a pane too short for
its chips a drag held halfway down leaves the pane where it is, and one held
near its bottom edge scrolls it to the end; and the page raised nothing and
opened no page of the browser's own. The test sends Escape only during a drag,
where the page takes it.

## test-chrome-kompartment-holdings.py

Kompartment's last run shown on the Build diagram and on the Matrix.

    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-holdings.py    # expect 55/55

**Results**, on the bar over the diagram and beside the grid's zoom, shows the
last run on the model: each block that holds some of one nuclide is filled by
how much it holds at one of the run's output times, with the amount under its
name, and each transfer is drawn as wide as what it carries, or on the grid its
square coloured (`heldAndCarried` in `kompartment/src/sim/flows.js`,
`kompartment/src/ui/holdings.js`, `kompartment/src/ui/holdingsbar.js`). A strip
over the foot of the diagram, and one under the grid's zoom, moves the time,
plays it and chooses the nuclide and the scale; the two views share all of it.
With real presses and keys, on the bundled biosphere model, whose numbers at
the start are the model file's own: nothing is shown until it is asked for;
asked for with no run, the strip says so with its controls off; after a run it
opens at the last output time on the nuclide with the most to begin with, the
four compartments filled and saying an amount in Bq, every other block as it
was, the four transfers each a weight between the least and the most and no
influence arrow weighed, and the keys reading up to the most held and the most
carried over the run and six decades down; at the first output time the
repository holds what the file starts it with in the deepest colour of the
theme's ramp, the well holds nothing in the palest, the release is the heaviest
line and the flushing the lightest, and the block's element is the one that was
there before the step; Home, End and the arrow keys move the slider and a press
on the middle of its track goes there; play starts again from the first time
when it is at the last, a second press pauses it, and a key on the slider takes
the time over; another nuclide brings its own numbers and keys; the linear
scale reads from nothing and is kept in this browser; Fit, with the strip up,
leaves every block clear of it; the grid has a strip of its own at the same
time, nuclide and scale, its tiles say what the diagram's blocks say, its
transfers are coloured and say their flux in Bq/year (the release's is the
leach rate times what the repository's tile says), a step there keeps the
tile's element and is the diagram's step too, and the strip stays inside its
panel; the slider of each strip, and the one in **Where it goes**, takes its
thumb to both ends of its track; an edit of the relative tolerance leaves the picture with a line saying
it is out of date and what changed, and a new run clears the line and is shown
at the same time and nuclide; × puts every block, line and tile back as the
model has them, on both views; the grid's own Results brings it back for both,
and the canvas menu's Show ▸ the run, on the diagram puts it away again; a
reload opens with it put away and the scale remembered; two boxes written into
the model's text, which state mol in a model whose decay unit is Bq, say mol
on their blocks, their tiles, the transfer's square, both strips' keys and in
**Where it goes** (its chart's upright axis, its table's column of amounts and
its first sentence), and with one in mol and the other in the model's Bq the
amounts are bare and the keys and Where it goes say *mixed units*; and the
page raised nothing.

Four things about driving it. The nuclide and the scale are chosen by setting
the list's value and sending its `change`: a list's own menu is the browser's
and out of a page's reach. The scale is kept in the browser's storage as
`kompartment.holdingsScale`, which every test of this origin shares, so the
test takes it away as it starts and as it ends. A slider is the browser's to
draw, and nothing of the drawing can be asked of the page, so where its thumb
stands is read off a picture of it, which the browser itself decodes: the
slider is set from the script, with no event, to its least and then its most
and put back after, and with the thumb at one end the middle column of the
picture crosses the track alone, so what is drawn above and below the track
is the thumb. And the grid's strip is hidden, not taken out of its panel,
while the run is put away.

## test-chrome-kompartment-scenes.py

Kompartment's scenes: a model drawn as what it stands for, and a run shown on it.

    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-scenes.py    # expect 72/72

A scene places forms in space, in metres, each showing some of the model's
series (`kompartment/src/domain/scenes.js`, `scenegeom.js`, `scenevalues.js`).
It is drawn in the App designer, on a tab of its own after the app's pages
(`kompartment/src/ui/sceneeditor.js`), and a **Scene** part shows it on a page
with the run on it: each shape filled by what it holds of one nuclide at one of
the run's output times, over a strip that moves the time, plays it and chooses
the nuclide and the scale (`kompartment/src/ui/sceneview.js`,
`scenepaint.js`), and saves the picture or the whole run
(`kompartment/src/ui/scenesave.js`, `kompartment/src/io/gif.js` and
`scenefiles.js`). With real presses, drags and keys, on the bundled biosphere
model, whose own scene is a section from the repository to the well: the
page opens with nothing of an earlier visit offered over it; the
designer lists that scene after the app's pages, and **+** adds an empty one
and opens it on its plan with the four forms ready; a box dragged out lands
where the pointer was to a step of the grid, selected, with the form put down,
and is stored as its form, its place and its size and nothing else; Esc puts a
form down; an outline is clicked corner by corner, the last twice, and Delete
takes it off; a height typed as `2,5` is read when its box is left, and the box
is the same box all the while it is typed in; **Add a series** has the shape
show a block, an index chosen names it, and the shape is called by what it
shows; a shape dragged moves by what the pointer moved, Undo puts it back, and
three presses of an arrow key and one of another are steps of the grid and one
undo between them; a row along the nuclides makes a shape a nuclide, each a
step on and showing the next, says where the list ran out, and the view is
fitted again so that the whole row is in it; from the south no form can be
taken in hand, the cut is of the north, the pointer is said in east and up, and
a cut that is no number is said and its box emptied; the table has a row a
shape under the columns' names, a table with two wrong rows says which and why
and changes nothing, and one that reads becomes the scene in one undo step,
the view reaching the shaft it added; **Put it on the app** places a Scene part
on the page that was up, selected, and before any run its **Save** menu has
the three ways to save a run greyed, each saying *after a run*; a name another
scene has is refused and the
box put back, and a rename follows into the tab and the part; on the running
app the bundled scene opens on its part's nuclide at the end of the run, as a
page's Time slider does, and Home takes it to the first output time, the
repository saying what the model file starts it with in the deepest colour
of the ramp and the other three nothing in the palest; the slider takes its
thumb to both ends of its track; Home, End and the arrow keys move it, a press
on the middle of its track goes there, and a step keeps the canvas; play starts again from the first time when it is at the last,
a second press pauses it, and a press on the track while it plays takes the
time over and stops it; another nuclide, and all of them together, bring their
own amounts; the time, the nuclide and the scale are still the viewer's after
another page of the app has been shown; **Save** is a menu in two parts,
**The picture** and **The run**, with every item of both to be had after a
run, and writes an SVG named after the part with the caption, the shapes'
names and the key in it; **Animation (GIF)** writes a moving picture that the
browser's own decoder reads as 201 pictures -- every second of the run's 400
output times and the last, which is what play steps through -- at twice the
size of the picture on screen, each for 90 ms and the last for a second and a
half, going round for ever, with the shapes of its first, its fifty-first and
its last filled as the screen fills them at those times and the ground
between them, at a couple of hundred places, the page's own; while it is
made the
picture and its strip cannot be reached and the strip counts the pictures,
then says what was saved, and the picture on show is at the time it was at;
**For Tecplot** writes one text file of a zone for each of the 400 times,
with a variable a nuclide and one for all of them, and the strip says so;
back in the designer the part shows the same run, its colours
follow the page from dark to light, and a dark look of the app paints it in
that look's colours on the light page; its **Colour scale** offers blue,
green, orange and grey, and green draws it in the look's green and is stored
with the part, blue again as it was; every Enter, Esc and Delete sent was
taken by the page and the browser opened no page of its own; and the page
raised nothing.

Seven things about driving it. A part in the designer is drawn, not used: its
picture and strip are `inert`, so no press reaches its **Save**, and the
check before a run opens that menu from the page (`.click()`), the one place
where this test does not press. A shape's place on the picture is found by
moving the pointer over a grid of points and reading what the strip says is
under it, and its fill is the colour most of those points have where the
picture is flat round them -- the same a pixel away on every side -- since a
shape's name and number are painted over its middle, and a point can fall on
its edge, where the edge blends into the fill: a picture six pixels taller once
put half of the repository's points on one. The moving picture is read the
same way. A slider's thumb is found on a picture of it, as in the test of
Results, since the browser draws it. The pointer's place in
metres is read off the line under the drawing, which is how a drag is checked
against the grid without the test knowing the picture's scale. A key the page
acts on has to be cancelled by it: an Enter that left a box without being
taken opened the browser's own *About* page here, which hides the test's page,
and a hidden page paints no frame -- the canvas stays blank and the next drag
meets no shape. The test would have looked like a broken editor; it asserts
that every such key was taken. The page keeps what a tab was working on for
the next visit (`ecolego.draft.v1` in the browser's storage), written whenever
the page is left, edited or not, and every test of this origin shares it:
taking the key away does nothing, since the page that is open writes it again
as it goes. So the test loads the page twice before it starts -- the second
load finds its own model kept and is offered nothing -- and at the end loads
it afresh and discards the model it edited, which that page is offered. What
stays behind is the example as it comes, as after any visit. And the page's
theme is cycled by its own button and cycled back.

## test-chrome-kompartment-scenes-3d.py

Kompartment's scenes in three dimensions: the picture the graphics card draws, and the part and the editor that show it.

    python3 test-chrome-kompartment-scenes-3d.py    # expect 154/154; CHROME=... names another browser

**It starts a server and a Chrome of its own**, on ports the system hands it,
and stops them when it ends -- also when it is stopped from outside. The
picture is drawn through WebGL 2, and the Chrome of the recipe above is
started with `--disable-gpu`, which offers none; this one is started without,
muted, on a profile in a folder made for the run and removed after it.
Nothing else has to be running, and nothing of the browser's storage is
shared with the other tests.

A Scene part whose view is **3D**, and the fourth view of a scene's tab in the
App designer, draw the scene as lit solids that are turned by hand
(`kompartment/src/domain/scenemesh.js` and `scenecamera.js`,
`kompartment/src/ui/scene3d.js` and `scenespace.js`), and the part saves the
run whole from either kind of picture (`kompartment/src/ui/scenesave.js`,
`kompartment/src/domain/scenecells.js`, `kompartment/src/io/scenefiles.js`
and `gif.js`). First the picture
itself, of a small scene made in the page for it -- a rock with a lid flush
in its top and waste inside it, a drum beside it and a block behind -- drawn
by the page's own renderer and read back pixel by pixel: every face is its
shape's colour times what the light makes of the way it looks, at the place
the page's own arithmetic says the point is; a shape inside another is
hidden; the lid is the lid's colour at 49 points from each of eighty-four
places round and above, never the rock's -- two rings of them a hundredth and
a thousandth of a degree off straight above, the only looks at which the
step a level is brought forward by in depth is what tells the two faces
apart -- and from straight above the lid's own edges are drawn on it whole,
not the half of them that lies over the rock; a cut takes away the side the picture
opens from and shows each shape's cut face, the inner over the outer, is
seen from outside from behind, and takes the other side away when the picture
opens from there; a marked shape's edges are bold on it and change nothing
elsewhere, and show through what hides them at three tenths and no more,
where three of them meet too; the rock seen through by half is half its
colour and half the waste's where the waste is inside it, the waste being
found there, and the rock found, lighter than solid, where nothing is behind
it; left out, nothing of it is drawn or found, and the waste is its own
colour; new colours leave the surfaces on the card;
two device pixels a pixel is the same picture; five thousand drums are each
found where they are, in their own colour, past the 255th and the 1,024th;
and the card's surface taken away is said, and drawn again when it is given
back, with no error reported. Then, with real presses, drags, the wheel and
keys on the bundled biosphere model: the designer offers 3D among a part's
views with where it opens from and what it is cut across, each with an (i)
that opens its own topic, and stores what the reader reads; its **Shapes** row
says *All solid*, opens the menu of the shapes, and stores the soil seen
through by half and the repository left out as the part's own, until *Show
every shape* stores none again; on the running
app the picture opens at the end of the run, and at the first output time, its
view reset, it is reached by the keys and says the shape under the pointer;
pointing at a shape resizes nothing, in a narrow window either; the names are
painted where their shapes are seen; arrows of what moves between the shapes
are drawn over the picture and said under the pointer -- at the last time
into the soil, into the well and out of it -- while the strip says that the
one from the repository, inside the rock, is not drawn, and back at the first
time the picture is as it was; the wheel is the page's until the
picture has been clicked and the picture's with Ctrl at once; a drag turns
it, shift-drag moves it by what the pointer moved, the arrows turn it a step,
+ and - bring it closer and take it away, and Home, a double click and
**Reset view** each put it back pixel for pixel; **Shapes** lists the
scene's shapes, each ticked and opening the ways it can be drawn: the soil
seen through by half lets the geosphere under it be found where the soil's
name was, and left out it is not found there either, the menu staying open
and the button saying so each time; a right-click on the geosphere, not
dragged, offers to hide it, see through it or hide all but it, and all but it
leaves it alone; Reset view brings every shape back, solid; every key it acts on is
taken, and one it does not is left; **Save** offers the picture as PNG and
JPEG and writes the picture on screen at twice the size, and offers the run
three ways. **Animation (GIF)**, of the picture turned four steps to the
east first, is 201 pictures at twice the size, each for as long as play
shows it and the last held, and is the scene as it was turned and not as it
opens: of 73 places spread over it hardly one is off what the screen shows
at the first and at the last time (none, where it was written; three are
allowed, for an edge that falls between two dots), while ten or more are off
the picture as it opened and several change over the run; its first picture
is a PNG saved of the same picture dot for dot -- none of 1.4 million dots
off by more than 24 of 255, where solids drawn at one dot a pixel and blown
up are off at some 2,600 -- and once either is saved the pointer, close
under the upper edge of a shape, finds that shape and not the one the saved
picture, which is drawn twenty pixels lower under its caption, has there;
the picture and its strip are held while it is
made and are as they were after. **For ParaView** is an archive that Python
unpacks and reads: `scene.pvd` names 400 grids at times that rise from 0 to a
million years, each grid's arrays are decoded from their base64, every cell
has its corners the right way round (its volume, by its corners in order, is
above nought), the cells of a shape come to the volume `shapes.csv` gives it
to five digits, the repository holds at the start what the model file starts
it with and the rock at the end what the strip says, and the page of text is
plain ASCII. **For Tecplot** is one file read by its keywords: 400 zones on
one strand, each after the first sharing the first's points and cells, its
bricks of the same volumes as the grids' cells and its numbers theirs to
seven digits. A step of the time is new
colours on the same canvas; on a screen of two dots a pixel the picture has
four times the dots, a shape is still found under the pointer, and the PNG
is the picture on screen dot for dot, off its words (two canvases need not
draw a letter with one weight); cut across north the repository shows in its
rock in the deepest colour of the ramp; with the surface taken away the part
says so and saves no picture, still or moving -- the strip saying why -- while
the file for Tecplot, which needs no picture, is made as ever, and the
picture comes back with the surface; the picture follows the
page from dark to light; in the scene's tab a click selects a shape,
shift-click one more and a click on nothing none, a drag and the arrows turn
it, a double click puts it back, and it is cut across any of the three
directions; and in a second tab whose pages are offered no WebGL at all, the
part and the editor say so in a sentence, no picture is saved, still or
moving, the archive for ParaView is made as ever, and the flat views draw
the scene as they did.

Five things about driving it. A saved file is taken as the page hands it
over: `URL.createObjectURL` and the press on the link the page makes are
wrapped for the length of the test, so the test holds the very bytes and the
name, and nothing lands in a downloads folder; the readers of the files are
the test's own, in Python, written from the formats. No wait of it is without an end: what the
browser is asked must be answered within a time, and a wait in the page for
an event of the card's is a race with a clock -- `Runtime.evaluate`'s own
`timeout` ends a script that runs on, not a promise that never settles, and
the first run of this test stood still on one. That promise was the test's
own fault: it asked the card's surface back
(`WEBGL_lose_context.restoreContext`) from inside the `webglcontextlost`
event, which Chrome refuses, since it notes that the event was taken only
once every listener has returned; the test asks a task later. The (i) panel
lies over the settings it explains, so it is closed before the next (i) is
pressed. And what a picture says where it cannot be drawn is painted when it
is drawn, not when the pointer moves: the words painted on a canvas are
gathered from before the page that paints them is shown.

## test-chrome-kompartment-app-time.py

Kompartment's apps: one time for a page, moved by a Time slider.

    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-app-time.py    # expect 63/63

A **Time slider** gives its page a time on show: one of the run's output
times, which whoever uses the app moves, and at which every part of the page
that follows it is read (`kompartment/src/ui/appclock.js`, and `timeParts` in
`kompartment/src/domain/apps.js`). A chart marks it and a click on the chart
moves it (`chart.js`), a value, a gauge and a bar chart show their number at
it where they read *At the time on show*, a table has a row at it, and a scene
is drawn at it and puts its own slider away (`appwidgets.js`, `sceneview.js`).
With real presses, drags and keys, on the bundled biosphere model, whose app
has a page, *Through time*, laid out round such a slider: in the designer the
part is in the list of parts and, before a run, the page's slider waits and
says so; its settings are a label, where it opens and what on the page follows
it, a scene on the page says its time is the slider's and offers no *Opens at*
of its own, and *At the time on show* is among what a value reads; a value set
to read it on a page with no Time slider says what it is missing, on the page
and in the count over it, a Time slider clicked in the list serves it, *Opens
at* typed with a decimal comma is read when the box is left and a word is said
to be no number, and Undo takes it all back; the running app opens the page at
the time its slider says, with the slider, the time beside it, the value and
the bars with the time under them, the table's marked row and the scene all at
it, the value the bar of the same series, and the scene's shape holding what
the table's row says it does; the arrow keys, Home and End move the time, and
at the first output time the doses are nought and the repository holds what
the model file starts it with; a press on the track goes there; the line down
the chart is in the ink of the page's text, and stands as far from 100 to
10,000 years as from 10,000 to a million on the logarithmic axis; the scene's
picture is painted at the time -- the rock in the palest colour of its ramp at
the first time, when it holds nought, and filled, differently, at two later
ones; a time between two of
the table's rows has a row put in for it in its place, tinted and with a bar at
its head, and a time that is one of them marks that row and adds none; a click
on the chart moves the time there and the line with it, a drag zooms and
leaves the time, and a double-click shows everything again and leaves it too;
play steps through the run two places at a time with every part following, a
second press pauses it, at the last time it starts from the first, and a press
on the chart while it plays takes the time over; a run saved from the scene's
menu stops the page playing, and a moving picture saved there has a picture
for each time play steps through, its first and its last filled as the page is
at those times, while the page and the picture on it stay where they were; a
page left while it plays has stopped when it is come back to; a page without a
Time slider keeps its scene's own play button and slider at its own time; the
time is kept across the app's pages and through a new run at other controls,
whose numbers it then shows; on a window as narrow as a phone the slider fits
its part, and on a wide one it is level with its play button and takes the row
from it to the end; back in the designer the page stands where it opens with its slider
off, and a press on its chart moves nothing; a value reading the time on show
on a page with no Time slider shows the end of the run and says what it is
missing; a table made too short for its rows keeps the row at the time on show
in sight -- drawn, run again, at the last time, at the first, and drawn afresh
at the last -- by scrolling its own box; on a light page the chart's line is
in that page's ink; and the page raised nothing.

Four things about driving it. The time is moved by the keys wherever the test
needs one place exactly: Home, then a press of the right arrow for each place,
with no wait between them -- the slider's value is not set from the script. The
chart's line is found on the chart's own canvas, as the column with the
longest run of the ink of text; nothing else on a chart is in that ink for
more than the height of a letter. A double-click is told from a click by the
chart for a second after the first press, so the test waits that long between
a click and the double-click after it. And the saved files are taken as the
page hands them over, as in the scenes' tests: `URL.createObjectURL` and the
press on the link are wrapped while a file is saved, and the moving picture is
read by the browser's own decoder.

## test-chrome-kompartment-app-size.py

Kompartment's apps: the size a running app is drawn at.

    python3 test-chrome-kompartment-app-size.py    # expect 57/57; CHROME=... names another browser

**It starts a server and a Chrome of its own**, as the scenes' 3D test does,
since one of the scenes it points at is drawn in 3D, through WebGL 2, which the
recipe's `--disable-gpu` Chrome does not offer. Nothing else has to be running.

At 100% a running app's page is 1400 pixels wide at most, whatever the window.
The buttons at the end of its bar draw it at another size -- smaller, back to
100%, larger, and **Fit**, the whole page in the window as large as it will go
-- by CSS `zoom` on the sheet the page is on (`the size the page is drawn at`
in `kompartment/src/ui/apprun.js`, `.app-run-sheet` and `.app-run-size` in
`kompartment/css/app.css`). A canvas is drawn in its own pixels and a pointer
read in the window's, which the chart, the scenes and the profile allow for
(`cssZoom` and `pointerIn` in `canvasparts.js`). With real presses, drags,
keys and turns of the wheel, on the bundled biosphere and far field models:
the four buttons stand after Edit, as tall as it and level with it, each
saying what it does; at 100% the page is 1400 pixels wide in the middle of a
window of 2560; Larger and Smaller go through a browser's steps from 50% to
400%, each greyed out at its end, and the size itself goes back to 100%; at
every size every canvas on the page holds its size on the screen in dots, and
on a screen of two dots a pixel too; Fit draws each of the app's five pages at
the size worked out here from its rows and the room -- the wide pages by the
width, the tall ones by the height -- with no scrollbar and no hundredth to
spare, follows the window down to a size under 100%, keeps its size when it is
pressed off, and fits a page as from 100% when it is pressed with a scrollbar
beside the page; Fit, a size, a size out of range and nonsense are each kept
across a reload as what they are; on a phone's width the buttons go and the
page is at 100% in one column, and the size chosen comes back with the width;
a page drawn so large that its sheet is as narrow as a phone's is in one
column, and at 200% it is not; at 200% the chart reads the time under the
pointer with its readout beside it and a click sets the page's time there, a
flat scene says the shape under the pointer where its own pixels would read
another, a table made four rows high keeps the time's row in sight inside its
scrollbars as the time jumps, a scene in 3D says the shape under the pointer,
offers its menu, moves under shift-drag by as much as the pointer went and
comes closer about the pointer under the wheel, and the far field app's
profile says the place under the pointer on its map and its curve; an app
whose **Size**, in the designer, is *Fit to the window* has it written into
the model and opens at Fit whatever its user chose, from Run app each time and
from a link, a size chosen while it runs is its user's, kept, and another page
keeps it, and set back to *as its user chose* it opens at their size; and the
pages raised nothing and the browser logged no error.

The parts are caught as they draw: the chart's, the scene's and the profile's
drawing methods are wrapped once the page has started, and the page that holds
them drawn again, so the test asks each where a time, a shape or a place is
in its own pixels and points there in the window's. The biosphere's app with
its Section scene in 3D and its table four rows high is made in the page, as a
link (`kompartment/src/io/applink.js`), and opened. `currentCSSZoom` is the
browser's single-precision copy of a size, so a size is compared as the sheet
was given it, in its `style.zoom`.

## test-chrome-kompartment-profile.py

Kompartment's apps: a Profile part, a chain of the model drawn by place.

    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-profile.py    # expect 67/67

A run lists a chain by its ends. A **Profile** part reads every place between
out of the run the page has -- each slice of a transport, each cell of a
far-field path -- and draws what each holds at one of the run's output times
against where it is: a curve along the chain, and of a path a map as well,
along it one way and into the rock the other
(`kompartment/src/sim/profiles.js`, `src/domain/profiles.js`,
`src/ui/profileview.js`, `profilepaint.js`, and `profilePart` in
`appwidgets.js`). With real presses, keys and a moving pointer, first on the
bundled far-field example, whose app has a page with a Time slider, a map of
its path and a curve of it: in the designer the part is in the list of parts
after the Scene, and before a run the two pictures wait and say so, their own
play buttons and sliders put away; the map is set by its chain, its picture,
its colours, its depth axis, its colour scale, its scale, a length and a nuclide, the curve by
what it is of and the times it is drawn at besides, and neither by a time of
its own; the (i) of *Along* and of *Picture* each open their topic, which
leads to the Guide, and the Time slider's settings count two profiles; the
running app draws both at the time the slider opens at and of the nuclide they
open on, with the path's three nuclides and *All together* to choose from, the
map deep in colour at the wall by the inlet and pale deep in the rock at the
far end; pointing at a cell of the map says its name, what it holds a metre of
depth and how deep it lies, at the band along the top the fracture cell, at a
place of the curve the fracture cell with the rock beside it, and past the
release point that it is past it; Save is a menu of the picture and of the
numbers; the table of the curve has a column for the time on show and one for
each time named, and what its places this side of the release point hold
together is what the run says the path holds, at three of those times; the
table of the map has the fracture and every layer per metre of depth, each
place of it times the depths is that place of the curve, and the number the
pointer was told is the table's; the picture saved as SVG says what it is of
in a line over it, letters its axes, marks the release point and carries a
key, and the curve's is lettered in decades on its logarithmic scale and from
nought on a linear one, with a legend of its four curves; a PNG is saved under
the part's name; another nuclide is read with the picture left up meanwhile,
on that part alone, and all of them together; the page's slider moves both
pictures, by a key and while it plays; and the pictures follow the page's
theme, as does the ground a picture is saved on. The example's parts are then
set to what they are not by themselves -- the curve to what is in the
fracture, with no nuclide named and then another, the map to amounts with its
depths laid out evenly and in orange -- and run again, a cell of the map that
holds something being red over green over blue: the curve is called one of the
fracture and says so under the pointer, its numbers are the first column of
the map's, and the point of the map that was a shallow layer is a deep one
holding an amount; and a map taken off its path and put back is a curve. Then
on a model written in the test, a
column as a transport of twelve slices whose answer is known in closed form:
the designer offers the transport as a chain by its sub-system's name, and no
map of it; a length typed gives the places a distance and a unit, which is
typed over; times typed with spaces and a semicolon are read; a part added
from the list says what it is missing until a chain is chosen, and lists
blocks instead where that is chosen; it is given the chain again, with no
length, and another is added and left as it comes; the running app draws the
column at the time the part opens at, on a strip of its own with a play button
and a slider; its table has the slices by name and by distance in the unit
typed, and every number of it is the closed form's to a millionth; pointing at
a slice says its name and its amount; the keys step the time, play from the
end starts at the beginning and a second press stops it; blocks listed are a
place each, read off the run's series, the sink holding what has left the
column by the closed form; saved as SVG the column's axis is a distance in its
unit with the time on show told from the three others, the part with no length
is slice by slice at the end of the run on the scale a part comes with, and the
blocks listed stand under their names; a part with no chain says it is not
connected and has no table to save; on a window as narrow as a phone each
picture fits its part; back in the designer the parts show the run; and with
the column's transport switched off, the part that names it says so in the
run's own words, and a part of one block listed with no title is called by the
block. The page raised nothing.

Five things about driving it. The numbers the pictures are checked against are
not the page's: for the far-field example the test runs the model itself, in
the page, by the modules the worker runs it with, and reads what the path
holds off that run's series; for the column they are the closed form, 100
(kt)^(j-1) / (j-1)! e^(-kt) mol in slice j. The pictures themselves are read
two ways: a pixel of the canvas where a colour is the point, and the SVG the
part saves where words are -- the same painter draws both. What whoever looks
has chosen on a part is kept under the part's id while the page is open, and
putting another model in through the JSON tab does not end that: the column's
parts are given ids the example's do not have. A reading arrives within a
frame or two of being asked for, so "the picture stays up meanwhile" is seen
only with the question held back: the test wraps `Worker.prototype.postMessage`
to keep a `profile` message for two seconds, looks, and puts it back. And the
saved files are taken as the page hands them over, as in the scenes' tests.

## test-chrome-kompartment-scene-arrows.py

Kompartment's scenes: arrows over a Scene part, for what the model's transfers carry between the shapes.

    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-scene-arrows.py    # expect 34/34

A Scene part set to draw **arrows** asks the page what the run carries from
what one shape shows to what another shows; the page reads it where the run
is held, and the part draws each arrow as wide as what it carries at the time
on show (`kompartment/src/sim/sceneflows.js`, `src/ui/scenearrows.js`, and the
arrows in `sceneview.js` and `scenepaint.js`). With real presses, keys and a
moving pointer, first on the bundled biosphere example, whose Section page
shows its scene with the net flux: in the designer the part's *Arrows* comes
after its scale and offers none, the net flux and one each way; the key's tick
is called the keys to the colours and the arrows, and the key to the colours
alone with none; the (i) opens its topic, which leads to the Guide. On the
running app the section opens at the end of the run; at the first output time
there is one arrow, from the
repository to the geosphere across the repository's top: pointed at, it says
what it carries and by which transfer, the number a run of the test's own
gives, and it is drawn in the colour of a choice while it is pointed at. At
the last time there are all four -- up into the soil across its foot, into
the well across its side, and out of the well, which says that it goes out of
the model -- each with its number. The picture saved as SVG has the four,
thinnest first, each as wide as the test works out from its own run on the
part's scale, and the key to them, from "≤" the least to the most carried.
Another nuclide is asked for with the question held back on its way to the
worker: the arrows on show stay up and the strip says the new ones are being
worked out, and a moving picture asked for meanwhile waits for them, its first
picture having them where the screen has. With another run going -- the app's
spread, held on its way to the worker -- another nuclide's arrows come all the
same, being of the run on show and not of the one going. Seen from above, the
two arrows of the shapes under the soil are not drawn, and the strip says so.
On the page with a Time slider the arrows are at the page's time, and follow
the slider.
Then on a model written in the test, three boxes in a row, the first two
touching, fed from a source, with a transfer back between the two and one out
of the model at the far end: the net arrow between the touching two points
the way more goes and says what goes each way: in the picture saved its head
is in the first box at the first time, when more comes back from the second,
and in the second at the last; the source enters the first box from outside,
what leaves the last goes out of the model, and the box apart is reached by a
longer arrow; and a part beside it draws one arrow each way, each with its
own number, by its own transfer. Last, on the same boxes with two nuclides,
one of which goes no further than the second box, a part showing that one is
switched to the other, whose reading the part beside it holds and so is there
at once: the arrow on to the third box, which it had not, is placed and
drawn. The page raised nothing.

Three things about driving it. An arrow is found as a person finds it: the
picture is looked over for pixels in the ink of the page's text, away from the
names and the foot, the pointer is moved to each, and what the strip says
there is the arrow -- its two ends, its number and what carries it. The
numbers it is checked against are the test's own, from the model run in the
page by the modules the worker runs it with: the release from the repository
is its transfer's coefficient times what the repository holds, at that time.
And in the SVG an arrow is two paths of one outline, a line in the page's
colour three wide round it and then the outline filled with the ink: its
width is measured across its tail, between the first point of the outline and
the last, and which way it points from the middle of its tail to its tip, the
outline's middle point; a shape is a path filled even-odd.

## test-chrome-kompartment-scene-pictures.py

Kompartment's scenes: pictures for print -- the peak over the run, the time of the peak, and several times side by side -- and scenes coloured by the spread of a sample.

    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-scene-pictures.py    # expect 44/44

A Scene part's **When** says what its colours are of in time: what each shape
holds at the time on show, which the strip moves; the most each shape holds
over the whole run; when it first holds that most, on a ramp of times of its
own; or the scene at several times named, a picture each, side by side on one
scale (`SCENE_SHOWS` in `kompartment/src/domain/apps.js`, and `sceneview.js`
and `scenepaint.js`). The last three stand still. With real presses and a
moving pointer, first on the bundled landscape example, whose page For a
report shows its scene each of the three ways: in the designer *When* comes
after *Colours* and offers the four; a still part is not opened at a time, one
at several times asks for them in the row after, and keeps them when moved to
the time on show and back, and keeps times typed when opened again, read as
numbers whatever is between them; the time of the peak with arrows asked for says it
draws none; the (i) opens its topic, which leads to the Guide. On the running
app no still part has a slider or a play button, and each strip says what it
is of. The pointer is moved over a grid of places on each: on the peaks every
shape says the most it holds and when, and on the times of the peaks the
same, or that it is never above nought -- each against a run of the test's
own; on the strip each shape says what it holds at the time of the picture
the pointer is on, all four times found. Each picture saved as SVG has every
shape in the colour the run makes it: of its peak on the ramp of amounts, of
the time of its peak on the ramp of times, and on the strip of what it holds
at each time named, the four times written over their pictures in order and
one key under them all. The Save menu of a still part offers no moving
picture and says why, and the strip saved as PNG is as wide as the part. Set
to three dimensions, the strip has a picture of each time, each drawn by the
graphics card. Then on the bundled biosphere example, whose page Through time
has a Time slider: the part there at the time on show is painted otherwise
across its fills when the page's slider moves, and the slider's note in the
designer names a scene among what follows it; set to its peaks, the note names
a chart and no scene, and moving the slider changes none of the part's fills.

On the biosphere example's page The spread, three Scene parts of its section
are coloured by the spread of the app's sample rather than by the run: the
median, the 95th percentile, and the chance of holding more than 10⁹ Bq
(`SCENE_CURVES` in `kompartment/src/domain/apps.js`; the worker's
`scene-spread`). In the designer a part's *Of* offers the run and the
statistics, the chance asks for a *Limit* in the unit of the colours, arrows
asked for are said not to be drawn, and the (i) opens its topic. On the running
app each part first says the spread is to be run; the page's *Run the spread*
is pressed and the page's Time slider set to a time of the test's own. The
pointer is then moved over each part: every shape says its median, its 95th
percentile, or its chance of being over the limit, each the number the test's
own sample gives. The chance saved as SVG has every shape in the colour of its
chance, on a scale from nothing to certain under a key in percent; the Save
menu offers a moving picture of it but not the files of the run, and says
why. A control moved on another page makes each part say the spread is of the
controls as they were. The page raised nothing.

Three things about driving it. The numbers are the test's own: the model run in
the page by the modules the worker runs it with, what each shape adds up read
off that run, and the peaks, the times of the peaks and the output times
nearest those named worked out in the test; and the sample drawn in the page by
those modules with the app's realisations and seed, each realisation's sum
for a shape sorted by the test. A picture is compared with itself
by its fills only -- a pixel the same as the four beside it, away from the
edges: a canvas whose pixels the page has been asked for may be drawn again in
software, and its smoothed edges then differ by a unit or two where nothing
else does. And a picture in three dimensions is looked for where the page lays
the pictures of a strip out, by its own `panelsOf`, the middle of each in
more than a couple of colours.

## test-chrome-kompartment-scene-against.py

Kompartment's scenes set against a run kept: each shape coloured by what it holds in the run on show less what it holds in a run kept beside it, either side of nought.

    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-scene-against.py    # expect 24/24

A Scene part's **Against** sets the run on show against a run kept beside it:
red where a shape holds more than there, blue where less, on a scale either
side of nought; of peaks, the difference of the two peaks, and of when they
fall, how much later or sooner (`SCENE_AGAINST` in
`kompartment/src/domain/apps.js`, `readAgainst` in `sceneview.js`, and
`keepRun` and `appBeside` in `app.js`). With real presses and a moving pointer
on the bundled landscape example, whose page Against a run kept has a slider
on the drainage, a button that keeps the run, and a scene set against the run
kept at the time on show, at its peaks and by when they fall. In the designer
*Against* comes after *Of* and offers nothing or a run kept, the note says a
button of the app keeps one, arrows asked for are said not to be drawn, and
the (i) opens its topic, which leads to the Guide; the button's *Does* is Keep
this run. On the running app each part first says no run is kept and offers
none; Keep this run is pressed and each says there is no difference and offers
the run kept; the slider is moved to its end with the keyboard and each says
which way is red. The parts name no nuclide, and so open on all of them
together: one is chosen on each, as a reader would. The picture at the time on
show is set to a time of the test's own and the pointer moved over a grid of
places on each part: every shape says by how much it differs -- in its unit,
and as a share of what the run kept holds -- how much higher or lower its peak is, or
how much later or sooner it comes -- or that it never holds anything -- and
the two numbers, each against the test's own two runs. Saved as SVG, every
shape is in the colour of its difference under a key from minus the most to
plus it; the Save menu offers a moving picture of it but not the files of the
run, and says why. A second run kept is offered as well and the part is set
against it; the first chosen again on the strip, against that. The page raised
nothing.

The numbers are the test's own: the model settled as the page settles one it
opens, run in the page by the modules the worker runs it with, as it is and
with the slider's factor written in as the app writes it, what each shape adds
up read off each run, and the differences, the peaks and their times worked
out in the test.

## test-chrome-kompartment-scene-map.py

Kompartment's map under a scene's plan: a site map or a drawing, placed by its edges in metres, that the shapes are drawn over.

    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-scene-map.py    # expect 41/41

A scene's map is a picture kept in the model file and placed by its edges,
drawn under the plan alone, paled towards the picture's ground and in greys
where asked (`kompartment/src/ui/scenemap.js`, `mapSettings` in
`sceneeditor.js`, `mapPart` in `scenepaint.js`). With real presses and keys on
the bundled landscape example, whose scene On the map has its landscape
objects as outlines over a map of the site, on a page of its app. The map is
read by the browser's own decoder at every place where it is of one colour,
and each place found on the picture by the shapes' own metres. On the running
app the part has the map paled a quarter of the way to its ground at every
such place outside the shapes and inside the outlines. Saved as SVG it holds
the map once, as one window whose edges lie where the shapes put them in
metres and where the room of the picture cuts them, under the caption and
over the key; the browser draws that file with the map as the screen has it.
A moving picture has the map under its first picture, at twice the size; in
the dark theme it is paled towards the dark ground -- the page is opened light
whatever the computer is set to (`Emulation.setEmulatedMedia`), since it
follows the system's scheme where no theme is chosen, and opened dark the
theme would change nothing. From the south the
part's picture has no map; a strip of three times holds it once, drawn in
each picture and in none beside it. In the scene editor the settings say the
edges under their names, how pale, the colours and the size in the file; the
drawing is fitted round the map and draws it as the scene says; an edge typed
moves it, *very pale*, *greys* and *its own* colours again are drawn as
chosen, Take the map away takes it off, and each is put back by Undo. Replace... keeps the edges and takes the picture
chosen byte for byte. A shape drawn as its outline shows the map inside it,
filled it does not, and four chosen are filled in one step. On a scene with
no map, Put a map under the plan... lays a picture of 4,096 by 2,048 across
what the plan showed, made 2,048 by 1,024 and said to be, half pale, and the
drawing is fitted round it; a picture too large as a PNG is kept as a JPEG
between the same edges; one of noise too large even so, a file of words and a
picture that cannot be read are each refused in words and the map kept; the
(i) leads to the Guide. The page raised nothing.

The pictures chosen are made by the test, in a folder of its own that it
takes away after: four quarters of colour, small and large, one smooth to the
eye but grainy in its last bits, and one of noise.

## test-chrome-kompartment-page-left.py

Kompartment's page left for another and gone back to: the runs its workers hold let go as it is left, and said when it is back.

    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-page-left.py    # expect 33/33

Chrome keeps a page left for another in its tab, to go back to (its
back/forward cache), frozen with its workers and all they hold, and the pages
of a site in one tab share a process: an assessment's run is 1.6 GB in the
page's worker, and a tab in which the tool was opened again from another page
a few times, an assessment run in each, ran out of memory. So the page lets go
of its runs as it is left (`letRunsGo` in `kompartment/src/ui/app.js`). With
real presses on the bundled scenarios example, the page is left for the site's
404 page and gone back to by Back: it is the page that was left, not one
loaded again; while it is away the worker that held the run is ended and the
one that works out the values at the start is not; what was drawn is drawn,
the status line is the run's, and the page says it let its runs go; a series
not drawn before, picked in the chart's finder, is refused with why; left
again with nothing run since, it says nothing; with a second scenario run
beside the selected one, Run runs it again in the same steps and draws the
series picked; and with the run kept beside it as well (the chart's menu, Run
beside > Keep this run), left and gone back to, the workers of the run, the
scenario and the run kept are ended, the page says how a run beside comes
back, and a series picked is refused for them in one line. Left while a sample
of the far-field example runs, its leach rate given a distribution in the JSON
tab, the sample is stopped: while the page is away none of its workers is
alive, and back, nothing runs, the page says it let its runs go, and Run runs
the model. The page raised nothing. The workers are read off Chrome's own list
of its targets (`Target.getTargets`): DevTools lets go of a page's workers as
it goes into the cache and does not take them up again, so the workers it is
attached to say nothing of the ones still there; and a worker whose own
workers are solving takes a second or two to end, which the test waits for.
The browser's cache is cleared at the start, so that the page's files are the
ones served. The code before this fails 10 of the checks.

## test-chrome-kompartment-finding.py

Kompartment finding things: a word in the Help, the section it names, the highest row of a table, one line of a chart; and its header on one row.

    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-finding.py    # expect 108/108

Six parts, each in a tab of its own, with real presses and keys on the
bundled landscape example; a part's name as an argument (`header`,
`help_search`, `help_links`, `help_contents`, `table_order`, `legend`) runs
that part alone.

**The header.** The model's name and its description are two groups in a row
that wraps, one row high, with what wraps cut off (`.brand` in
`kompartment/css/app.css`). At five window widths from 1,500 px down to 1,100
the header is one row; the description is there with room to be read or not
there at all; and the name is whole while the description shows.

**The Help's search** (`kompartment/src/ui/help.js`, the rules in
`helpsearch.js`). The document on show has one element a block, counted
against the parser's blocks, which is what a place is gone to by. A word typed
is looked for in both documents and listed where the contents were, under each
document's name, the count line the sum of theirs and the first place the
section named after the word; Enter goes to the first place, in view, its
words marked and the keyboard still in the box, and to the next; Shift+Enter
goes back; a place of the other document shows that document at the place,
with the list kept; words in quotes are marked as they stand; a place says
which section it is in; a search with nothing found says so, and the marks of
the one before are gone; Esc empties the box, takes the marks off, gives the
contents back and leaves the text in as many elements and no more pieces than
it was; `/` puts the keyboard in the box and is typed when the box has it; and
the (i) beside the box, which has no tooltip, opens the panel that says the
rules and reads on at the Guide's section on the Help tab.

**The Help's links** (`leadsTo`, `visit`, `placeNow` and `putPlace` in
`help.js`). A section named in the text, by its address or in italics and in
either document, is gone to by a press and by Enter, its heading at the top
with the keyboard on it. ← is back where the link was, to the pixel, and →
forward again; three places of a search are one step back; the arrow that has
come to its end hands the keyboard to the other. The place being read is the
same after another width of the text, a narrower window and a wider one, an
edge drawn in and out a pixel at a time, a fraction of a pixel, and another
tab. A link pressed with ⌘ is left to the browser. And the address of a
section opens the tool there, in either document, on the tool's own page and
in the site's frame; one that names no section says so.

**The Help's contents** where they have no column (`listContents`). In a window
of 360 and of 390 px the top of the tab is two rows, the box with its (i)
beside it, and the widths, which make no difference there, are away. *Contents*
lays the list over the text at the section being read; Escape, an arrow, a
search and a section chosen put it away, and ← is then where it was opened.
At 1,280 px the list has its column, the top is one row for either document,
and the button is there at *Full* only, where a press on the text or a Tab out
of the list puts it away.

**The Table's order** (`sortHead` in `kompartment/src/ui/app.js`, `sortedRows`
and `nextSort` in `tableviews.js`). In the peaks layout no heading has a
tooltip; a press on the Peak heading puts the largest first, the rows
themselves unchanged, the heading saying which way and keeping the keyboard,
and the line under the table saying what the order is and what the heading
does next; Enter there turns the rows round, and again gives them back as
picked; the names go from A to Z; Copy takes the rows as they stand; As picked
gives the order up; and a pivot's rows go by a column of numbers.

**The Chart's legend** (`pickOutLines` in `app.js`, `setEmphasis` in
`chartstack.js` and `chart.js`). The ink of each line is counted on the canvas
by its colour, each pixel by how much of itself it is, since a line drawn
faint is its own colour, thin. With the pointer over a name that line keeps
its ink and another loses most of it; over another name it is the other way
round; the pointer gone, every line has the ink it had; a press holds the
line with the pointer elsewhere and the entry says so; another name under the
pointer goes before the one held, which comes back when the pointer leaves; a
second press lets go; and Enter on a name does as a press. The canvas is read
a few times and drawn again before anything is compared: Chrome draws a canvas
by other means once its pixels have been read back a few times, and the two
do not smooth an edge alike (2 to 3 % of a line's ink, with nothing changed).

The page raised nothing in any part. Of 84 faults put into a copy of the tool on
purpose, one at a time, 49 were tried here and 46 are caught here; the other
three are caught by the tool's own tests (`node test/run.js "help search"` and
`"charting"`, which catch 70 of the 72 tried there): a document looked through
as its Markdown is written, the peaks ordered by the column before the one
pressed (the same column for Peak, the one pressed here), and a description
with no least width, which is no sliver at the five widths tried. Between
them the two catch all 84.

## Twelve more for Kompartment

Each is run as the others are, says at its top what the browser is needed for,
and opens a browsing context of its own, so it clears nothing another test may
be using:

    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-report.py

| `test-chrome-kompartment-…` | What it holds | Expect |
| --- | --- | --- |
| `labels.py` | a block's name and the line under it, inside its outline on every bundled example | 38/38 |
| `peaks.py` | the window of peaks and totals, and what they come to beside the run | 35/35 |
| `problems.py` | the strip of what is wrong: one mistake is one problem, gone when it is put right | 17/17 |
| `rerun.py` | a run solved again where it has to be: another scenario gives its own numbers | 18/18 |
| `typed-numbers.py` | numbers typed and pasted with a decimal comma | 18/18 |
| `presses.py` | a button pressed right after typing in a field | 14 passed, 0 failed |
| `references.py` | limits and measured data: on the chart, in their window, and in Optimise | 55/55 |
| `asking.py` | the page's own questions, for a name, a comment, yes or no | 41/41 |
| `pictures.py` | the sample's distribution and scatter, and every picture saved and copied | 72/72 |
| `phone.py` | the layout of a small window, and the work done with a finger | 346/346 |
| `mathematics.py` | equations set as mathematics, and copied | 55/55 |
| `report.py` | Save, Report: the three files, their pictures, and the tab | 56/56 |

`phone`, `pictures`, `references`, `mathematics` and `report` take names of their
parts, to run those alone. `REPORT_KEEP=DIR` keeps the files `report` saves. A
scripted press is not one of the reader's to a browser, so a save dialog cannot be
opened out of it: the tests take the way of a browser that has none.

## Twenty-four for Kompartment that share a driver

Each says at its top what it holds, step by step, and takes names of its steps:

    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-drafts.py    # expect 99/99
    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-faults.py    # expect 194/194
    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-stopping.py    # expect 98/98
    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-commands.py    # expect 145/145
    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-start.py    # expect 81/81
    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-tabs.py    # expect 51/51
    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-inputs.py    # expect 109/109
    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-sweep.py    # expect 180/180
    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-verify.py    # expect 261/261
    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-names.py    # expect 444/444
    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-windows.py    # expect 183/183
    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-table.py    # expect 125/125
    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-keyboard.py    # expect 254/254
    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-sight.py    # expect 583/583
    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-waits.py    # expect 193/193
    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-visitor.py    # expect 615/615
    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-sensitivity.py    # expect 40/40
    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-files.py    # expect 120/120
    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-answers.py    # expect 99/99
    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-boxes.py    # expect 87/87
    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-astray.py    # expect 58/58
    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-halfway.py    # expect 50/50
    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-rules.py    # expect 68/68
    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-contrast.py    # expect 468/468

| `test-chrome-kompartment-…` | What it holds |
| --- | --- |
| `drafts.py` | work that is in no file is not lost: a draft for every window, offered when the window is gone, and Save that goes on in the model's file; a page left in the middle of a write keeps no other page waiting, and a database that never answers does not stop the tool |
| `faults.py` | a mistake in the tool is told apart from one in a model, with a report; a file that is no model leaves the open one as it was, and one with gaps opens and says where they are; no word of the program's own is shown; a locked block holds |
| `stopping.py` | what is broken off leaves what was there before it: a run, a search or a check of the run that is stopped, a worker that does not hear, a question that has no answer, and `kompartment/serve.py` started again while the page is open |
| `commands.py` | the menu of the analyses and what each waits for; and the box that does everything by name |
| `start.py` | the start window, the files opened lately, the first model step by step, and the dot on Chart for a run not looked at yet |
| `tabs.py` | Tab out of a field somebody has typed in, whose change draws the form again |
| `inputs.py` | every number of a model in one table: typed in, pasted into and copied out of |
| `sweep.py` | a parameter sweep: its two windows, and what they share with the windows of the other analyses |
| `verify.py` | the installation verified in the browser, its record, each problem as a model; and About |
| `names.py` | everything that can be pressed or typed in has a name for a screen reader, by the browser's accessibility tree; no sign, title or example passes for one, and no two boxes of a window share theirs |
| `windows.py` | where the keyboard is when a window opens, what ⌘Enter and Escape do in one, and that a list in it stays where it is, and the keyboard where it was, when the window is drawn again |
| `table.py` | Copy and the CSV file have the table on the screen, whole and with every digit, however it is laid out and whichever run or realisations it is of |
| `keyboard.py` | ⌘Enter runs and ⌘S saves what is being typed, from wherever the keyboard is, and does nothing else; the keyboard is where it was afterwards; and text on the JSON tab that is not applied is not lost |
| `sight.py` | what the keyboard comes to lies wholly in sight: in every window and tab, on a desk, in a low window and on a phone, also behind a block's settings |
| `waits.py` | what waits for an answer goes by what it was asked of: an example, a file, a run or a sample that comes late does nothing to the model opened since |
| `visitor.py` | a visitor who presses and types at random, by a seed: no error, no window without a way out, no lost keyboard (a few checks more or fewer, by what is open when it presses) |
| `sensitivity.py` | the charts over time of the sensitivity windows, on the Chart's own time axis |
| `files.py` | which file a model belongs to: saved, saved twice, put aside, brought back, dropped, and an archive under another name |
| `answers.py` | what a sample, a tornado and a design are said to be of, and that a row run again is the one that is then shown |
| `boxes.py` | a number read whole or refused with a word, an emptied box, a table pasted from a spreadsheet |
| `astray.py` | where the keyboard is after something has gone: a row, a block, a tab, a part of an app |
| `halfway.py` | what is typed and not yet taken when its window is closed, in any way |
| `rules.py` | the units of what states none, the scenarios as a list, a flux kept to a part, what is switched off, and what a flux may run between: the same in the diagram, its lists, the matrix and the panel |
| `contrast.py` | every text can be read against its ground, in both themes |

`kompartment_files.py` holds back a file, a write or an answer until a test lets it go, `kompartment_runs.py` has the runs and
`kompartment_places.py` every window and tab there is to come to. **The driver** (`kompartment_driver.py`) gives each step a browser context of its own,
so that nothing is kept from one step to the next and three can run at the same time
(`SITE_LANES`; 1 where the browser cannot). Nothing is given a length of time to
happen in: `wait` asks the page until the answer is yes, for `SITE_LIMIT` seconds at the
most (60), and `need` stops the step and says what never came and what the page
showed. A press is the mouse's, where the thing is once it has stopped moving, and
only where a press reaches it; it can last as long as a person's (`held`), which a
button that is drawn again in the meantime does not live through. An element that a
check takes for an answer is refused: it comes here as an empty object, which is
false, and a check that something is gone would pass whether it is or not. Files are
the origin's private ones and the clipboard is a stand-in: nothing of the computer's
own is read or written. `stopping` starts a server of its own on a port of its own, with
the engine in Python; that step is left out where Python has no NumPy and SciPy.

They were tried on mistakes put into copies of the tool, one at a time, and in two
other browsers. `tabs`, `inputs`, `verify`, `stopping` and `faults` run in Safari's
engine too (`python3 pylab/tests/webkit.py 9351`, then `SITE_CDP_PORT=9351
SITE_LANES=1`). There one check of `inputs` fails, since that engine cannot be told
that it has a finger, and four steps of `faults`, since it says nothing but *Script
error* of a mistake that comes from outside the page's own scripts, as the ones those
steps make do. And all but `names`, which reads Chrome's own accessibility tree, run in
Firefox (`pylab/tests/firefox.py`, the same way). What fails there is what its remote
control cannot do: it gives a second window no keyboard, leaves the last window that is
closed open, and can neither have an address refused nor a page crash, which steps of
`drafts`, `files`, `sensitivity`, `sight`, `start` and `waits` need. It also listens to
every worker that is started: a worker that starts others waits until it has heard, on a
busy computer now and then for ever, and a step in which a run or an analysis stands at
*Building the model…* is made again by itself. Without remote control that does not
happen.

## test-chrome-kompartment-generated-copy.py

Kompartment: Copy on the Generated code tab.

    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 test-chrome-kompartment-generated-copy.py    # expect 12/12

The tab's box shows the derivative code a run in the browser was compiled
from, and Copy, in the row of the tab's two views, puts all of it on the
clipboard (`generatedCode`, `syncCodeCopy` and `copyGeneratedCode` in
`kompartment/src/ui/app.js`). With real presses on the bundled biosphere
model: before a run the box says to run the model and Copy is there, grey,
with no tooltip, after the two views in their row and clear of the note beside
them; after a run it is live and the box holds the code with the headings of
its parts; pressed, one text goes to the clipboard, the box's to the
character, and the line at the top of the page says how many lines went;
beside the Jacobian it is away, and back with the code; a browser that refuses
the clipboard is told what to do instead, the older way of copying having been
tried once and nothing more said to be copied; Enter with the keyboard on it
presses it; at 700 px of window it is in the row, on the screen, and can be
pressed; and the page raised nothing.

The clipboard is a stand-in put in the page before any of its scripts run, and
so is `document.execCommand`, the older way of copying, which the stand-in
refuses: nothing of the test's reaches the real clipboard. The test presses
nothing unless both are in the page.
