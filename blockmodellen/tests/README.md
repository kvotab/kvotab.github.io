# Tests for blockmodellen.html (Blockmodellen)

Six suites. Four run in Node and need nothing else:

    node blockmodellen/tests/test-problems.js   # the problems, the model checks, the lessons
    node blockmodellen/tests/test-game.js       # stars, days in a row, badges, what is kept
    node blockmodellen/tests/test-own.js        # the pupil's own models, and what is said of them
    node blockmodellen/tests/test-family.js     # what a family's devices share, and how it is put together

`test-problems.js` makes every template from 400 seeds, with and without the
pupil's own name (`BM_SEEDS` sets how many), and checks each problem against
itself: every number written into the model is what the pieces under its place
add up to, the question mark's place adds up to the answer, every line of
working is the arithmetic it shows and ends in the answer, the blocks the pupil
is asked to draw are the model's, and no answer stands in the text to be copied.
All that is said on the way, the hints and the questions too, is held to the
Swedish it should be: "hälften av" and not "en halv av", more money is "60 kr mer"
and more things are "60 fler", and a block is "blocket för pojkarna", not "Pojkar".

`test-own.js` asks what a drawn model says about its question mark, three ways:
every problem of the page drawn as a pupil's own model must give the problem's
answer; models made at random, whose pieces are known, must give what those
pieces add up to, and be found not to be enough exactly where a second reckoning
finds the same; and the cases a pupil runs into are written out by hand. It also
holds the kinds against each other: what each kind begins with looks as its
problems do, and *Vilken modell passar?* never counts a kind as wrong that is
drawn just as the problem is. The words a screen reader gets for a drawing have
every number that stands in it, and the question mark.

`test-family.js` has the devices of a family without any page, brought in step by
the family link's own code (`family/js/family-sync.js`). What has been done goes
to all of them, a lesson under way too; the number keys and the voice stay. What
two have done at the same time is all counted, and nothing twice: also at the
first meeting, after the link to another device, after one of them has begun
anew, and when an answer was lost on the way. A test that both have gone on with
has the answers of both, and one with answers in it does not give way to a lesson
or a practice. The days in a row are those of both, also where the clock of one
has been wrong. A model that two have drawn on becomes two, one that is taken away
is gone everywhere, and those that a shelf of thirty has no room for are the same
on every device. A box from a later version of the page, or with something odd in
it, stops nothing. At the end devices do things at random
(`family/tests/adapter.js`) and must all end with the same:
`test-family.js 200 7` tries 200 rounds from the seed 7.

The fifth drives the page in headless Chrome, with real presses and keys:

    python3 resources/tests/serve.py 8863
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
      --headless=new --remote-debugging-port=9363 --no-first-run \
      --user-data-dir=/tmp/bmtest --disable-gpu --mute-audio about:blank

    python3 blockmodellen/tests/test-ui.py              # all of it
    python3 blockmodellen/tests/test-ui.py exam rita    # these parts

It has twenty parts, each in a browser context of its own and four at work at
once (`BM_ATONCE`):

| Part | What it does |
|---|---|
| `home` | the start, the tabs by mouse and by keys, the addresses, Back and Forward |
| `start` | *Kom igång*: the cards, the worked example forward and back, the eight steps |
| `guided` | a problem drawn step by step, with a mistake at every step |
| `keys` | problems done with the keyboard alone, its place shown all the way |
| `place` | where the keyboard goes when what it stood on goes away: a block, the last thing to take back, a card, a model that does not fit, a lesson; and a key held down presses one thing |
| `solve` | the answer first: a hint, step by step, the board beside the problem |
| `mixed` | which model fits; practice of one kind; what was missed |
| `exam` | the test, until it is handed in |
| `rita` | models of one's own: the board, what is said of them, print, picture, link |
| `resume` | a lesson left, and gone on with |
| `paper` | what a printer gets, as PDFs: on A4 and US Letter, and laid out a quarter wider than the paper and made smaller, as Safari does |
| `settings` | the name, reading aloud (a stand-in for the browser's voices), the number keys, another device |
| `progress` | *Så går det*: the days, the kinds, the tests, the badges |
| `phone` | a phone upright (390 x 664) and on its side (844 x 390), and a low one each way: as every step of every kind begins, what there is to press in it is in sight, and stays so when the footer has more to say |
| `large` | the browser's own text made half as large again, and twice: nothing is wider than its room, and nothing is cut |
| `broken` | each file of the page blocked in turn, an empty one and one that is long in coming: it is said, and *Försök igen* brings the page up; and a browser that keeps nothing |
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

## A family's devices

The sixth has several devices at once: browser contexts with a storage of their
own, in a Chrome without sound that it starts itself, with a server for the pages
and one for the family (`family/tests/devices.py`), on free ports:

    python3 blockmodellen/tests/test-family-ui.py                 # every part, about a minute
    python3 blockmodellen/tests/test-family-ui.py models lesson   # these parts

| Part | What it does |
|---|---|
| `without` | no server, or nobody who has asked for a family: nothing of it is in the way, and nothing is sent |
| `together` | a child has practised on a tablet, a parent makes a family on a computer, and the child goes on there |
| `same_time` | two devices without contact, on the same day |
| `models` | the tab *Rita*: one model on two boards, two who draw on the same one, a blank one, one that is taken away |
| `lesson` | in the middle of a problem nothing is changed; a lesson left halfway can be gone on with on the other device, and here again from where it has come there |
| `two_screens` | a test on the screens of two devices, or of two tabs: no answer is lost, and it is handed in once |
| `anew` | *Börja om från början* on one device, while another goes on |
| `link` | the link to another device, where there is a family too |
| `tabs` | two tabs of one device beside another device |
| `unheard` | another tab that saves each time this one looks or is pressed: nothing of either goes, with a family or without |
| `hands` | a finger on the page, a question, a menu, a word or a number half written: what is new waits, but not for what has been left for two minutes |
| `by_itself` | nobody presses anything: what is new comes when the page is looked at again, and what is looked at and what has the keyboard stay where they were |
| `person` | somebody else practises here, and then the first one again: neither goes on with a lesson of the other's, or can take back a drawing |
| `turned` | the same, said in one tab while another is in the middle of something, awake or asleep: that ends, and none of it is with what the other has done |
| `not_heard` | tabs that have been open since before there was a family |
| `another` | a device that has been in another family; models that have lost their mark |
| `address` | an invitation opened in the page, in the middle of a lesson too |
| `readable` | the section in the settings and the family's dialog: every text measured, in light and dark, and windows down to 320 px |

`FAM_SHOTS=<folder>` saves pictures. How the family's dialog itself behaves is
tried in `family/tests/test-ui.py`, and
[family/tests/README.md](../../family/tests/README.md) says how to run such a
suite in Safari's engine.

## What the tests cannot say

No test is twelve. Whether the explanations are clear, the hints help at the
right moment and the problems are worth doing is for a pupil, and a teacher, to
say. The page follows the eight steps Swedish schools teach; if a school draws a
model another way (a total brace above rather than at the side, say), the drawing
rules are at the top of `blockmodellen/js/blockmodellen-draw.js`.
