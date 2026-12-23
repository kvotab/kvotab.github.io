# Tests for blockmodellen.html (Blockmodellen)

Four suites. Three run in Node and need nothing else:

    node blockmodellen/tests/test-problems.js   # the problems, the model checks, the lessons
    node blockmodellen/tests/test-game.js       # stars, days in a row, badges, what is kept
    node blockmodellen/tests/test-own.js        # the pupil's own models, and what is said of them

`test-problems.js` makes every template from 400 seeds, with and without the
pupil's own name (`BM_SEEDS` sets how many), and checks each problem against
itself: every number written into the model is what the pieces under its place
add up to, the question mark's place adds up to the answer, every line of
working is the arithmetic it shows and ends in the answer, the blocks the pupil
is asked to draw are the model's, and no answer stands in the text to be copied.

`test-own.js` asks what a drawn model says about its question mark, three ways:
every problem of the page drawn as a pupil's own model must give the problem's
answer; models made at random, whose pieces are known, must give what those
pieces add up to, and be found not to be enough exactly where a second reckoning
finds the same; and the cases a pupil runs into are written out by hand. It also
holds the kinds against each other: what each kind begins with looks as its
problems do, and *Vilken modell passar?* never counts a kind as wrong that is
drawn just as the problem is.

The fourth drives the page in headless Chrome, with real presses and keys:

    python3 resources/tests/serve.py 8863
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
      --headless=new --remote-debugging-port=9363 --no-first-run \
      --user-data-dir=/tmp/bmtest --disable-gpu --mute-audio about:blank

    python3 blockmodellen/tests/test-ui.py              # all of it
    python3 blockmodellen/tests/test-ui.py exam rita    # these parts

It has seventeen parts, each in a browser context of its own and four at work at
once (`BM_ATONCE`):

| Part | What it does |
|---|---|
| `home` | the start, the tabs by mouse and by keys, the addresses, Back and Forward |
| `start` | *Kom igång*: the cards, the worked example forward and back, the eight steps |
| `guided` | a problem drawn step by step, with a mistake at every step |
| `keys` | problems done with the keyboard alone, its place shown all the way |
| `solve` | the answer first: a hint, step by step, the board beside the problem |
| `mixed` | which model fits; practice of one kind; what was missed |
| `exam` | the test, until it is handed in |
| `rita` | models of one's own: the board, what is said of them, print, picture, link |
| `resume` | a lesson left, and gone on with |
| `paper` | what a printer gets, as PDFs |
| `settings` | the name, reading aloud (a stand-in for the browser's voices), the number keys, another device |
| `progress` | *Så går det*: the days, the kinds, the tests, the badges |
| `phone` | a phone upright (390 x 664) and on its side (844 x 390), and a low one each way: as every step of every kind begins, what there is to press in it is in sight, and stays so when the footer has more to say |
| `looks`, `dark` | every view in each theme: the contrast of every text, a name for everything to press; and less motion where that is asked for |
| `every` | every kind of problem in every mode, by a robot that presses at random before it does the right thing: there must always be a way on |
| `drawings` | every kind of model at five widths: nothing on top of anything, no name cut that could stand elsewhere, no piece a sliver, and the names in one place from the first bit to the answer |

At the end of each part the page must have written no error in the console and
opened no box of the browser's own.

`driver.py` has the pages, the presses and the waiting. Nothing is given a length
of time to happen in: a press waits for its target to be there, to stand still and
to be what the point reaches, and whatever is to come of it is asked for until it
is so. The page is scrolled for a press only where its target is out of sight. What
is not so after 30 seconds (`BM_WAIT`) stops the part, with what was waited for and
how the page stood. Printing, the clipboard and the share sheet are stand-ins; the
PDFs are Chrome's own.

Check the ports first (`lsof -nP -iTCP:8863 -sTCP:LISTEN`, and 9363): other
sessions use ports too. `BM_HTTP_PORT` and `BM_CDP_PORT` choose others.
`BM_SHOTS=<folder>` saves the PDFs, and a picture of the page where a part
stopped. The page makes no sound, but start the test Chrome with `--mute-audio`
all the same.

After a change to `site.js`, run `resources/tests/site/test-chrome-nav-menu.py`
too; the full window is in `resources/tests/site/test-chrome-full-window.py`
(`FW_PAGES=blockmodellen`).

## What the tests cannot say

No test is twelve. Whether the explanations are clear, the hints help at the
right moment and the problems are worth doing is for a pupil, and a teacher, to
say. The page follows the eight steps Swedish schools teach; if a school draws a
model another way (a total brace above rather than at the side, say), the drawing
rules are at the top of `blockmodellen/js/blockmodellen-draw.js`.
