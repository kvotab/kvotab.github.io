# Bokstäver

Learn to write the letters the right way: where the pen begins, which way it
goes and in what order the strokes come. For children who can read and write
already but draw their letters any way they like, and for whom writing is slow
because of it. The page is in Swedish and made for an iPad with an Apple
Pencil; a finger, a mouse and other screens work too.

A pen shows how a letter is written. Then it is followed three times on a
track that takes ink only where the pen should be next, with less help each
time, and written six times by oneself, the last two from memory. The page
looks at the path of the pen, not at the picture, and says one thing: "Du
började nere till höger. Börja uppe till höger och gå upp åt vänster." Each day
has a round of a few minutes with one or two new letters and those that are
due again, after 1, 2, 4, 8, 16 and 32 days; broken off, it goes on where it
was. Besides that there are words and sentences on lines, riddles, a minute
against the clock where only letters that go the right way count, a blank paper,
the same sentence every other week to be laid beside the first one, a page with
one's own finest letters, and sheets, posters and diplomas to print. Small
letters with å, ä and ö, capitals and figures.

For whoever helps there is an overview: which letters sit, which go another way
and how, and what may be asked for in the homework. How much a round holds and
how closely the form is looked at are set for each child.

What has been written is kept in the browser, and can be saved to a file and
read back. The page puts a copy aside each day that somebody writes, and before
anything is taken away. Once it has been open with a connection it does without
one, and it can be put on the home screen as an app. A family can have it on all
their devices ([`family/`](../family/README.md)): what is practised on the iPad
is seen on the computer, and the words a parent puts in there are on the iPad to
be written. Nothing else is sent anywhere.

**Page:** [`bokstaver.html`](../bokstaver.html) · **On the web:** <https://kvotab.se/bokstaver.html>,
or shorter <https://kvotab.se/bokstaver>

## Running it

`bokstaver.html` stays at the top of the repository, so that its address on
the site does not change, and so does `bokstaver-sw.js`, which keeps a copy of
the page for when there is no connection: a service worker reaches only addresses
at or under its own place. The page loads its own files from this folder, the
site's shared ones from `resources/` and `vendors/`, and for the family's devices
those in `family/` and the drawing game's QR code (`cyklar/js/cyklar-qr.js`). To
run it from a copy of the repository, serve the repository's top folder:

```sh
python3 resources/tests/serve.py 8000
```

and open <http://127.0.0.1:8000/bokstaver.html>.

### Only this tool

To fetch this tool without the rest of the repository:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/kvotab/kvotab.github.io.git
cd kvotab.github.io
git sparse-checkout set bokstaver family cyklar resources vendors
```

That fetches this folder, the family link, the drawing game with its QR code and
the site's shared `resources/` and `vendors/`, with the pages at the top of the
repository but not the history (drop `--depth 1` to have it). Serve it as above.
The other pages come along, but each needs its own folder.

In Safari's engine and in Firefox the page is tried by programs of PyLAB's
tests. For them, add that folder:

```sh
git sparse-checkout add pylab
```

## What is in this folder

| Path | What it is |
|---|---|
| `js/bokstaver-glyphs.js` | the letters: the strokes of each, in the order they are made and cut into movements that have a word each |
| `js/bokstaver-judge.js` | which way a letter was written, from the path of the pen, and how neat it is |
| `js/bokstaver-say.js` | what was found, in Swedish: one thing at a time, and what to do about it |
| `js/bokstaver-path.js` | along a letter from its beginning to its end: the pen that shows it, and the pen that follows it |
| `js/bokstaver-line.js` | a word on a line: which stroke belongs to which letter, and how even the row is |
| `js/bokstaver-store.js` | what is remembered of whoever writes here, when a letter comes back, the day's round, the file, and how a child who is in two places is made into one |
| `js/bokstaver-safe.js` | the copies of earlier days and of how it was before a change, and which of them stay |
| `js/bokstaver-kept.js` | when what is kept is put down and copied, and all that is said and pressed about it: the line that says that nothing is kept, *Tidigare dagar*, files, taking somebody away |
| `js/bokstaver-offline.js` | the copy of the page for use without a connection, whether there is a newer version, and the page as an app |
| `js/bokstaver-family.js` | what a family's devices share of all this, and how what two of them have done is put together |
| `js/bokstaver-words.js` | the words, the sentences and the riddles |
| `js/bokstaver-draw.js` | letters, lines and ink on a canvas and as SVG |
| `js/bokstaver-dom.js` | the small tools the other files share: elements, icons, rows of choices, boxes, files to keep, presses that were meant for another button, where the keyboard is when something has been drawn anew, and how much of the window a tablet's own keyboard covers |
| `js/bokstaver-pad.js` | the paper that is written on: the pencil, the hand that rests on the glass, a finger |
| `js/bokstaver-stage.js` | what is round the paper during an exercise: what to do, the buttons, how far it has come |
| `js/bokstaver-boxes.js` | letters in boxes, one in each, looked at as they are written |
| `js/bokstaver-lesson.js` | learning a letter; repetition from memory; the first look at how somebody writes |
| `js/bokstaver-play.js` | words and sentences, the minute, the riddles, the blank paper |
| `js/bokstaver-paper.js` | what is printed, and the box where it is chosen |
| `js/bokstaver-mine.js` | *Min handstil*: one's own alphabet, before and now, the inks, the same sentence then and now, the diplomas |
| `js/bokstaver-over.js` | the overview for whoever helps |
| `js/bokstaver-help.js` | the Help: its contents, the pictures of the marks, and where it is opened from an exercise. What it says is in the page |
| `js/bokstaver-settings.js` | the settings |
| `js/bokstaver.js` | the page: who is writing, the tabs, what comes before an exercise and after it |
| `css/bokstaver.css` | the layout, on a screen and on paper |
| `bokstaver.webmanifest` | what a browser needs to know to make an app of the page |
| `index.html` | answers at `kvotab.se/bokstaver/` and sends whoever opens it on to the page; without a connection `bokstaver-sw.js` does |
| `images/bokstaver-share.png` | the picture that a link to the page is shown with, made by `scripts/gen-share-picture.py` |
| `scripts/` | `gen-share-picture.py` photographs `share-picture.html`. (The page's icons are made by `scripts/gen-bokstaver-icon.py` at the top of the repository.) |
| `tests/` | the tests |

## The letters

There is one official sheet of Swedish letters with their writing directions:
the [model letters](https://www.oph.fi/sv/utbildning-och-examina/bokstaver-siffror-och-andra-tecken)
of the Finnish National Agency for Education, from 2016. Where the pen begins,
which way it goes and the order of the strokes follow it. For A, K, k, M, N, Y,
1 and the bars of Z, z, q and 7 the sheet says itself that it goes another way
than is usual in the West; there the usual way is taught. Both are taken as
right, as are other ways that are just as quick: a t whose bar comes from the
right in a left hand, for instance. Sweden has not prescribed any letters since
1985. The shapes are drawn for this page.

A letter is a list of strokes in `js/bokstaver-glyphs.js`, and everything else
follows from it: the film, the track, the words for the movements, what is
looked for and what is said. To teach a letter another way, change it there; to
take another way as right as well, add it under `also`. `tests/test-glyphs.js`
and `tests/test-judge.js` then try the letter in every way there is to go wrong.

How the practice is laid out follows what has been found to help: arrows to
look at and then writing from memory
([Berninger et al. 1997](https://eric.ed.gov/?id=EJ560297)), and letters that
are taught, since exercises for the hand alone have not made handwriting
better ([Santangelo and Graham 2016](https://doi.org/10.1007/s10648-015-9335-1)).

## What is kept, and what may go wrong with it

All is kept in the browser, under these names:

| Where | What |
|---|---|
| `bokstaver.v1` in localStorage | everybody who writes there, with letters, days, ink, words and settings: one text, put down after every letter |
| `bokstaver.v1.damaged` | such a text that could not be read, as it was |
| `bokstaver.paper.` and a writer's id | what that writer last wrote on the blank paper (`bokstaver.paper` alone: from when there was one for all of them) |
| `bokstaver.file` | the day somebody last saved to a file |
| `bokstaver.pen` | what writes here: `1` only a pencil, since one has been used or was chosen; `any` a finger too, chosen in the settings |
| `bokstaver-copies` in IndexedDB | the copies: the last seven days, a day a week for eight weeks before them, and the last five from before a change |
| the cache `bokstaver-v1` | the page and its files |

What is read may have been written by an earlier version of the page, by another
window, or be half of what it was. `sound()` in `js/bokstaver-store.js` puts every
number, list and stroke of it right, so that nothing else has to doubt them, and
`tests/test-hostile.js` gives it fifteen hundred stores that are wrong in as many
ways. A text that is no store at all is put aside and the page says so; it does
not write over it in silence. A browser that keeps nothing, or has no room, is
told of in a line that stays, with a button for saving to a file.

An exercise in which something breaks says so and goes on with the next. A page
that has not got all of its files says that, and *Ladda om sidan* then fetches
each of them past the browser's own copies.

The copy for use without a connection needs nothing done to it when the page is
changed: it goes by the names and stamps (`?v=`) in `bokstaver.html`. The page is
asked for on the network first; the copy answers when there is none, or when it
has been silent for four seconds. A new version takes the place of the one before
when all of its files have come, and not until then.

## Tests

```sh
node bokstaver/tests/test-glyphs.js    # the letters themselves
node bokstaver/tests/test-path.js      # the pen that shows, and the pen that follows
node bokstaver/tests/test-judge.js     # which way a letter was written, by a trembling hand
node bokstaver/tests/test-say.js       # what is said about it
node bokstaver/tests/test-line.js      # words on a line
node bokstaver/tests/test-draw.js      # letters side by side, in a word that is copied
node bokstaver/tests/test-store.js     # what is remembered, and when a letter comes back
node bokstaver/tests/test-words.js     # the words and the riddles
node bokstaver/tests/test-family.js    # what a family's devices share, and how it is put together
node bokstaver/tests/test-safe.js      # which copies stay
node bokstaver/tests/test-over.js      # what the overview says
node bokstaver/tests/test-offline.js   # the page's files, and the worker that keeps them
node bokstaver/tests/test-hostile.js   # stores that are broken in every way
python3 bokstaver/tests/test-ui.py     # the page; needs a server and a headless Chrome
python3 bokstaver/tests/test-kept.py   # what is kept, and what happens when something goes wrong
python3 bokstaver/tests/test-offline.py   # without a connection; starts a server of its own
python3 bokstaver/tests/test-random.py    # somebody who presses and writes at random
python3 bokstaver/tests/test-family-ui.py # a family's devices; starts what it needs
```

[tests/README.md](tests/README.md) says what each test checks, how to start the
server and the browser, and what no test can say.

## Licence

Kvot AB's code in this folder is under the MIT licence: see [LICENSE](LICENSE).
The letters are drawn, and the words, sentences and riddles written, for this
page. Everything the site uses from others is listed in
[THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
