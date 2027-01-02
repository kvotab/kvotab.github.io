# Tests for inkomstdeklaration.html (Inkomstdeklaration)

Four suites run in Node and need nothing else. They take a few seconds:

    node inkomstdeklaration/tests/test-files.js   # the forms, the numbers, the two SRU files
    node inkomstdeklaration/tests/test-books.js   # SIE files, and each account's row
    node inkomstdeklaration/tests/test-forms.js   # the amounts, the suggestions, the remarks
    node inkomstdeklaration/tests/test-work.js    # the work, how it is kept, what is drawn

`test-files.js` writes files and reads them back, tries each kind of field with
what it takes and what it does not, and holds the numbers against the examples
Skatteverket publishes. `test-books.js` reads amounts as other programs write
them, with commas and parted thousands, and puts every account that BAS has a row
for on every declaration, in both editions: its amount must end up on one row,
once, with the right sign. `test-forms.js` has amounts worked out by hand, for
the four made-up companies of `js/sru-exempel.js` and for the example in
Skatteverket's guide to NE, and sets off each remark on purpose.

`test-work.js` freezes a work and does everything to it that can be done, takes
it from one year to the next, puts a personal number in every place there is
for a text, in each way it can be written, and looks for it in what the browser
would keep. It keeps eleven works where there is room for ten, and has two tabs
write over one storage. It reads the HTML strictly on every form with every row folded out:
closed in order, one of each id, every field named, every button known to
`sru-ui.js`. It puts tags in every name a file can bring, and opens 300 damaged
drafts. It also loads the scripts as the page does, and holds the stylesheet's
classes against those in use.

The fifth drives the page in headless Chrome, with real keys, presses, taps and
files. It needs Python 3 with `websockets`:

    python3 resources/tests/serve.py 8884
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
      --headless=new --remote-debugging-port=9384 --no-first-run --mute-audio \
      --user-data-dir=/tmp/srutest --disable-gpu about:blank

    python3 inkomstdeklaration/tests/test-ui.py
    python3 inkomstdeklaration/tests/test-ui.py falt filer   # these parts only

| Part | What it does |
|---|---|
| `start` | the empty page: what it says, and what cannot be done yet |
| `exempel` | the four examples: every field shows what the rules give |
| `forslag` | the suggestions, ticked and unticked |
| `falt` | typing amounts: what follows at once, faults, Escape, from row to row, folding out, and that nothing moves under the one who types, in the two columns of INK3R either |
| `andra` | the other fields: a letter, numbers, countries, the year and the help that goes by it, the limits; and that a list is as tall as the fields beside it |
| `kontona` | the accounts, moving one to another row, and another declaration chosen and that undone |
| `flikar` | the row of forms: by keyboard, added, taken away, for somebody else |
| `panel` | searching, the links beside the sheet, a remark pressed straight from a field with a fault in it, and copying between the two columns of INK3R |
| `filer` | what can be opened and dropped, also with the cursor in a field that the file fills in, the questions it asks, and what is no file of the kind |
| `spara` | what is kept and taken up again, with the same form in front, thrown away and had back, the eleventh work, and a browser that keeps nothing |
| `nasta_ar` | last year's work brought along to this year's: offered when it is the same company's, asked for, undone |
| `tva_flikar` | the same work in two tabs: changed in both, or in one while the other looks, begins anew or undoes something |
| `hamta` | the two files, byte for byte, a draft, a folder, and files that would be too large |
| `excel` | the workbook; JSZip comes from cdnjs, so this needs the network |
| `papper` | the printout, from the dark theme too |
| `bredd` | 320 to 1920 px: nothing outside, and room for the text and the amounts of each row |
| `telefon` | a phone, with fingers |
| `utseende` | light and dark: the contrast of every text, how a fault and a value of one's own are marked, and where the keyboard is |
| `tangenter` | without a mouse, and that everything to press or fill in has a name |
| `ritning` | 150 things done at random; the page must be what it is when drawn from nothing |
| `helfonster` | the full window |

Each part has a tab with a storage of its own, and six run at a time
(`SRU_AT_ONCE`). It takes about half a minute. The page's clock stands at
2027-02-01, in the filing season. Nothing is given a length of time to happen
in: the test asks until it has (`SRU_PATIENCE` seconds at the most, 15 unless
set). Check the ports first (`lsof -nP -iTCP:8884 -sTCP:LISTEN`, and 9384);
`SRU_HTTP_PORT` and `SRU_CDP_PORT` choose others. `SRU_SHOTS=<folder>` saves
pictures, the workbook and the printout.

The sixth puts the same parts to Safari's engine. It runs on a Mac with Xcode's
command line tools, and needs the server but no Chrome:

    python3 -u inkomstdeklaration/tests/test-webkit.py
    python3 -u inkomstdeklaration/tests/test-webkit.py falt papper   # these parts only

It builds `webkit-page.swift`, a small program that holds the pages in windows
that are on no screen. Nothing is seen, and the mouse and keyboard of whoever
sits at the computer are left alone, but the page gets real presses and keys. One
part more, `mapp`, is this engine's own: Safari cannot write in a folder, so the
button for it must not be there. Three things are weaker here than in Chrome.
Files are put in the page's field, or dragged over it, by script; a phone is its
width and its styles, and a finger is a press; and the names a screen reader
would say are read in Chrome only.

To see that a test notices a fault, put one in a copy of the page and its
folder, serve the copy (`resources/tests/serve.py 8885 --directory <copy>`) and
run the test from there.

After a change to `site.js`, run `resources/tests/site/test-chrome-nav-menu.py`
too; the full window is also in
`resources/tests/site/test-chrome-full-window.py`
(`FW_PAGES=inkomstdeklaration`).

## What the tests cannot say

Whether Skatteverket takes the files. Its own test service
(<https://www1.skatteverket.se/fv/fv_web/systemval.do>) says that without
registering anything, but needs an e-identification. Nor whether a suggestion is
right for a company: the rules are read from the law and from Skatteverket's
guides, and the choice is left to the one who fills in the form.

Nor how the page does on a real phone, in Firefox or with a screen reader, or how
the workbook looks in Excel. No test here has any of them.
