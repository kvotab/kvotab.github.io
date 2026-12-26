# Tests for bokstaver.html (Bokstäver)

Ten suites. Eight run in Node and need nothing else:

    node bokstaver/tests/test-glyphs.js   # the letters themselves
    node bokstaver/tests/test-path.js     # the pen that shows, and the pen that follows
    node bokstaver/tests/test-judge.js    # which way a letter was written
    node bokstaver/tests/test-say.js      # what is said about it
    node bokstaver/tests/test-line.js     # words on a line
    node bokstaver/tests/test-store.js    # what is remembered, and when a letter comes back
    node bokstaver/tests/test-words.js    # the words and the riddles
    node bokstaver/tests/test-family.js   # what a family's devices share

`hand.js` is the hand they write with. It takes a letter from
`bokstaver-glyphs.js` and writes it larger or smaller, leaning, a little beside
the lines, trembling, with its corners cut; everything comes from a seed, so
what fails fails again.

`test-glyphs.js` holds every letter against its lines and its neighbours: it is
there in both styles, its movements hang together, and it begins where it
should.

`test-judge.js` has every letter written by three such hands (a number after
the command asks for more) the right way, in every other way that is accepted,
and in a number of wrong ones: from the other end, with the strokes in another
order, with the pen lifted, with a part missing or one too many, as another
letter. Each must be seen for what it is, and a letter that was written the
right way must never be said to have gone another.

`test-say.js` puts together every sentence that the letters and their faults
can give and asks that each is short, whole, and about the right part of the
letter; `test-say.js all` writes them out to be read. `test-line.js` writes
words in an uneven hand, with dots that come last and tails that reach in
under the letter before, and asks which letter each stroke belongs to; another
word than the one that stands there is refused.

`test-store.js` looks at what is remembered, too: that nothing that was won or
done goes by itself, whatever the clock says and however much there is; and that
a file from another device makes nobody twice and takes nothing away.

`test-family.js` has two or three devices of a family do something each, and
brings them in step with the family link's own code
(`family/js/family-sync.js`), without any page:

- **What goes and what stays.** All that a child has done and chosen goes to the
  others. Who writes on the device, and how large the rows are there, stay on it.
  There is little to look at in what goes, for that is done while somebody
  writes, too, and no stroke may be late for it.
- **The same child** is known by the name when two devices meet. What was done
  on either is there on both, and nothing is counted twice.
- **Both have done something.** The letters written, the good ones and the bad,
  and the minutes against the clock are added up. A letter sits as well as the
  later practice says, falls as often as it has gone another way, and the finest
  is the one that was picked out last. Words that a parent has put in and words
  that the child has are all there.
- **What is taken away is taken away everywhere**, but only what somebody has
  taken away: not what a file, an old copy of the page or a new device lacks,
  nor a child who has gone on writing. Nobody else is put in the place of
  whoever wrote there.
- **More than there is room for:** nobody is gone from their own device, and
  those who are left out come when there is room.
- **A clock that has been ahead** is not the last word on anything.
- **An earlier day** brings back who has gone, and nothing that is there goes for
  it.
- Three devices that do things at random, lose answers and are given rubbish end
  with the same (`family/tests/adapter.js`): `test-family.js 300 7` runs 300
  rounds from the seed 7.

`test-ui.py` drives the page in a headless Chrome, with a pencil's events:

    python3 resources/tests/serve.py 8878
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
      --headless=new --remote-debugging-port=9378 --no-first-run \
      --user-data-dir=/some/empty/folder --disable-gpu --mute-audio about:blank

    python3 bokstaver/tests/test-ui.py                # all of it
    python3 bokstaver/tests/test-ui.py lesson word    # these parts

It has twenty-four parts, each in a browser context of its own and four at work
at once (`BK_TOGETHER`):

| Part | What it does |
|---|---|
| `hello` | the first time: name and hand, the tabs, the word about the home screen on an iPad |
| `look` | the first look at how somebody writes, with four letters that go another way |
| `lesson` | a letter from the film to the finest of six: begun at the wrong end, turned back, outside the track, lifted, written backwards, with the model covered; and that it is kept at once |
| `shown` | *Visa*, *Långsamt*, *Skriv själv*, *Sudda*; the pen that stops the film; something else than the letter |
| `taps` | quick taps, and a press that comes just as the buttons change |
| `marks` | dots, rings and bars that are forgotten can still be put there |
| `day` | the day's round from beginning to end |
| `word`, `sentence` | words and sentences on lines: what is said of them, invisible ink, an uneven row, letters that hang together, three sizes |
| `riddle`, `minute` | the riddles, and the minute against the clock |
| `palm` | the pencil, a finger, and a hand that lies on the glass before it, during it and after it |
| `steady_tablet`, `steady_phone` | the paper stands still while a letter is learned, at six sizes of window, and nothing lies over it |
| `turned` | a tablet turned in the middle of a word |
| `writers`, `files`, `settings` | several who write, the file (also one from another device, or with more children than there is room for), and what is chosen: each kept at once |
| `night` | a page left open over night, and in two windows |
| `mine` | one's own handwriting |
| `paper` | what a printer gets, as PDFs |
| `everybody` | in each theme: the contrast of every text, a name for everything to press, nothing too small for a finger |
| `keys` | without a pointer |
| `private` | nothing that is written leaves the page |

At the end of each part the page must have written no error in the console and
opened no box of the browser's own.

`driver.py` has the pages, the pen and the waiting. Nothing is given a length of
time to happen in: a press waits for its target to be there, to stand still and
to be what the point reaches, and whatever is to come of it is asked for until it
is so. What is not so after 30 seconds (`BK_WAIT`) stops the part, with what was
waited for and what the page said. The page's own clock goes five times as fast
as the one on the wall (`BK_FAST`), and stands still while a test needs a button
that is there only for a moment. `BK_SLOW=6` makes the browser six times
slower, to see that no check depends on how fast the computer is. Printing and
the share sheet are stand-ins; the PDFs are Chrome's own.

Safari's engine and Firefox are driven by the same test, through the stand-ins
for Chrome's debugging port in PyLAB's tests:

    python3 pylab/tests/webkit.py 9411
    BK_CDP_PORT=9411 python3 bokstaver/tests/test-ui.py

    python3 pylab/tests/firefox.py 9413
    BK_CDP_PORT=9413 BK_TOGETHER=2 python3 bokstaver/tests/test-ui.py

There is no pencil to be had in them, so there its events are made in the page.

Check the ports first (`lsof -nP -iTCP:8878 -sTCP:LISTEN`, and 9378): other
sessions use ports too. `BK_HTTP_PORT` and `BK_CDP_PORT` choose others.
`BK_SHOTS=<folder>` saves the PDFs, and pictures of the page on the way and
where a part stopped. The page makes no sound, but start the test Chrome with
`--mute-audio` all the same.

`test-family-ui.py` has several devices at once: browser contexts with a
storage of their own, in a Chrome without sound that the test starts itself, with
a server for the pages and one for the family (`family/tests/devices.py`), all on
free ports.

    python3 bokstaver/tests/test-family-ui.py                # all of it, about half a minute
    python3 bokstaver/tests/test-family-ui.py pencil tabs    # these parts

| Part | What it does |
|---|---|
| `without` | no server, nobody who has asked for a family, or a file of the family link's that does not come: the page is as it is without all this, and what it says of where things are kept is true |
| `together` | a parent puts in words at the computer, the child writes them on the tablet, and the parent sees that it was done |
| `pencil` | nothing is changed while somebody writes or types, though what has been written is with the others already; what came meanwhile is there afterwards, and what was taken away stays away; a tablet that was put away in the middle holds nothing up |
| `day` | the day's round, while one of its letters is practised on another device |
| `choose` | a new device asks who writes; a name that is there already makes no second child; what somebody has begun to fill in is left alone; the thirteenth is told that there is no room |
| `gone` | whoever writes is taken away on another device, with a box open here or in the middle of a word |
| `earlier` | *Hämta tillbaka*: a child who was taken away by mistake |
| `tabs`, `shares` | two tabs of one device, without a family and with one; a child who is taken away in the one while she writes in the other, also when she begins again there |
| `refused` | a browser that keeps nothing |
| `file` | a file read in on a device of a family |
| `by_itself` | nobody presses anything: it comes when the page is looked at again, what is looked at stays where it was, and nothing is drawn anew while somebody scrolls |
| `readable` | everything that belongs to it, by day and by night: the contrast, a name for everything to press, and windows down to 320 px |

`FAM_SHOTS=<folder>` saves pictures. In Safari's engine and in Firefox:

    python3 pylab/tests/webkit.py 9411
    FAM_CDP_PORT=9411 python3 bokstaver/tests/test-family-ui.py

    python3 pylab/tests/firefox.py 9413
    FAM_CDP_PORT=9413 python3 bokstaver/tests/test-family-ui.py

How the family's own dialog behaves is tried in `family/tests/test-ui.py`. After
a change in `family/`, run the two family tests here too.

After a change to `site.js`, run `resources/tests/site/test-chrome-nav-menu.py`
too; the full window is in `resources/tests/site/test-chrome-full-window.py`
(`FW_PAGES=bokstaver`).

## What the tests cannot say

There is no Apple Pencil in any of them. A pencil sends more points than a test
does, with pressure, and comes with a hand that rests on the glass; iPadOS has a
handwriting function of its own that must let go of the pencil on this page
(`bokstaver-pad.js`). That is for a real iPad to say. An iPad asks back before
it prints a page for the second time, and prints on papers of its own size; that
has been tried in Apple's simulator, not with a printer.

And no test is nine or thirteen. Whether the sentences are understood, whether
the judge is too strict or too kind to a real hand, and whether it is fun, is
for those who write there to say. `hand.js` trembles, but it is a program's idea of
a hand.
