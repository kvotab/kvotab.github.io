# Grönsakslandet

A family writes down which vegetables, fruits, berries, nuts and seeds each of
them has eaten during the day, and a garden grows from it. For families with
children; one person can do it for everybody, with a phone in one hand at the
dinner table. The page is in Swedish.

Each in the family has an animal and a bed of their own. A press on a vegetable
gives it to everybody who is ticked: the animals eat, the vegetable is planted
in their beds and lights its colour in the rainbow. A strip under the garden
shows who got it, where one head can be taken away if somebody did not want to
taste.

What the family eats most lies in front, and all the rest in four drawers:
vegetables, fruit, berries, nuts and seeds. Three of the four on one day make a
three-leaf clover, all of them a four-leaf one. Where somebody is allergic, or
too small for whole nuts, nuts, seeds, fruit or berries can be left out, or a
single sort: then the page never proposes it. The first page asks about it.

There are also dishes that hold several sorts and begin with what was in them the
last time, and a field that takes a
word, a list or a whole sentence, "Alla åt gurka och tomat, Elsa åt broccoli
också", written or said to the phone's keyboard. What it does not understand it
asks about, and the sentence stays until all of it is noted. Who "barnen" and
"jag" are it asks once on each phone.

What has been noted gives drops of water, and they water forth fifteen things
for the garden. Every sort has a seed packet that grows with the times it
is eaten and has something to tell. There is a bingo card for each week, a wheel
that says what to taste next, a guessing game, and a wheelbarrow with all that
the week has given, which can be sent on as a picture. The month and the year have
a calendar, greener the more sorts a day had, and another day is chosen in the same
one. The packets can be searched, and show what is in season. For the door of the
refrigerator there are three papers to print: a week of rainbows to colour, the
bingo card, and a list for the shop.

Whoever comes for the first time can look at an example, a garden that a family has
had for some weeks, and press everything in it. Nothing of that is kept.

Nobody is compared with anybody, and nothing is lost by a day when nothing is
noted. Nothing is said of weight, calories or what is unhealthy.

What is noted is kept in the browser. It can be saved to a file and read back, on
another phone for instance, and as a table for a spreadsheet. The page keeps copies
of it by itself, one a day and one before anything greater is taken away, and what
was taken away by mistake comes back with *Ångra*. A family can have the garden on
all their phones ([`family/`](../family/README.md)), so that each of them can note
on their own; nothing else is sent anywhere.

**Page:** [`gronsaker.html`](../gronsaker.html) · **On the web:** <https://kvotab.se/gronsaker.html>

## Running it

`gronsaker.html` and `gronsaker-sw.js`, which keeps a copy of the page for a
kitchen without a connection, stay at the top of the repository, so that their
addresses on the site do not change. The page loads its own files from this
folder, the site's shared ones from `resources/` and `vendors/`, and for the
family's phones those in `family/` and the drawing game's QR code
(`cyklar/js/cyklar-qr.js`). To run it from a copy of the repository, serve the
repository's top folder:

```sh
python3 resources/tests/serve.py 8000
```

and open <http://127.0.0.1:8000/gronsaker.html>.

### Only this tool

To fetch this tool without the rest of the repository:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/kvotab/kvotab.github.io.git
cd kvotab.github.io
git sparse-checkout set gronsaker family cyklar resources vendors
```

That fetches this folder, the family link, the drawing game with its QR code and
the site's shared `resources/` and `vendors/`, with the pages at the top of the
repository but not the history (drop `--depth 1` to have it). Serve it as above.
The other pages come along, but each needs its own folder.

In Safari's engine `tests/test-ui.py`, `tests/test-night.py`, `tests/test-random.py` and
`tests/test-family-ui.py` are run by a program of PyLAB's tests. For it, add that folder:

```sh
git sparse-checkout add pylab
```

## What is in this folder

| Path | What it is |
|---|---|
| `js/gronsaker-veg.js` | the hundred and thirty-eight sorts: name, kind, group, colour, and the words they are found by; the dishes |
| `js/gronsaker-facts.js` | when each is harvested in Sweden, and what its seed packet tells |
| `js/gronsaker-text.js` | the reader of words, lists and sentences |
| `js/gronsaker-store.js` | what is remembered, the file, and the table |
| `js/gronsaker-safe.js` | the copies the page keeps by itself, and which of them stay |
| `js/gronsaker-game.js` | what comes of it: rainbow, clover, drops, packets, bingo card, week, month and year, what to propose |
| `js/gronsaker-example.js` | somebody else's garden, to look at before one has any |
| `js/gronsaker-brush.js` | what every picture is painted with: the colours, and a few ways to give a shape its light |
| `js/gronsaker-art.js` | the vegetables, painted |
| `js/gronsaker-art-fruit.js` | fruit, berries, nuts and seeds, painted |
| `js/gronsaker-animals.js` | the animals, whole and as heads |
| `js/gronsaker-garden.js` | the things that come to the garden |
| `js/gronsaker-pictures.js` | the drawings made into pictures for the page, with a face for what has been eaten |
| `js/gronsaker-dom.js` | the small tools the other files share: elements, icons, boxes, and presses that were meant for another button |
| `js/gronsaker-scene.js` | the garden at the top of the day: beds, animals, rainbow, sky |
| `js/gronsaker-day.js` | *Landet*, the day, where things are noted: the field, the tiles, the drawers, the dishes |
| `js/gronsaker-bars.js` | the strip that says who the next press is for, and the one that says what the last press did |
| `js/gronsaker-week.js` | *Veckan*: the wheelbarrow, the chart, and the picture that is sent on |
| `js/gronsaker-year.js` | the month and the year, also under *Veckan*, and the calendar that a day is chosen in |
| `js/gronsaker-packets.js` | *Fröpåsar*: the packets and what is on them, and the search among them |
| `js/gronsaker-play.js` | *Lek*: the bingo, the wheel, the guessing game |
| `js/gronsaker-paper.js` | the papers for the refrigerator. (What the browser prints of the page itself is in the style sheet) |
| `js/gronsaker-boxes.js` | the first time, the family, the settings, the things in the garden; what is asked on a phone that the garden has come to from another |
| `js/gronsaker-keep.js` | to a file and from one, the table, the copies, and the word about saving a file |
| `js/gronsaker-sound.js` | what is heard, for whoever turns it on |
| `js/gronsaker-family.js` | what a family's phones share of all this, and how what two of them have is put together |
| `js/gronsaker.js` | the page: the state, and the only way to change it |
| `css/gronsaker.css` | the layout, on the screen and on paper |
| `gronsaker.webmanifest` | what a phone needs to have the page as an app: its name, its colours, its icons |
| `images/`, `scripts/` | the picture that is shown where somebody shares the page's address, and what makes it |
| `tests/` | the tests |
| `SOURCES.md` | where the facts, the advice and the seasons come from |

## What there is to eat

There are seventy-two vegetables, thirty-two fruits, fifteen berries, and nineteen
nuts and seeds. What counts is where one finds it in a Swedish shop, not what a
botanist would say: a tomato is a berry, a mushroom no plant at all, a peanut a
pea and a cherry no berry. A sort counts once a day for each person, and a bite
is enough. Potatoes and juice are left out, as
[Livsmedelsverket](https://www.livsmedelsverket.se/matvanor-halsa--miljo/kostrad/kostrad-vuxna/gronsaker-frukt-och-bar/)
leaves them out of its 500 grams a day. Fresh herbs count together as one. What
is missing a family adds itself, with a name, a kind and a colour.

Three sorts, brazil nuts, hemp seeds and star fruit, are never proposed by the
page, since small children or people with an illness are advised against them.
They have a packet like the others, which says why, and whoever wants to try one
can mark it there; but they are not among those still to be tasted, a hundred and
thirty-five in all, until somebody has eaten them. The code and its comments say
*vegetable* of any sort, a pear too.

To add one for everybody:

1. a row in `js/gronsaker-veg.js`, with an `id` that is never to change, since
   what families have in their browsers calls it by that;
2. its season, two facts and a tip in `js/gronsaker-facts.js`, and where they
   come from in `SOURCES.md`;
3. a drawing in `js/gronsaker-art.js` or `js/gronsaker-art-fruit.js`: a string of
   SVG in a square of 100 by 100, painted with `js/gronsaker-brush.js`, standing
   as it grows.

`tests/test-veg.js` and `tests/test-art.js` say what is still missing, and the
part `drawings` of `tests/test-ui.py` whether it can be told from the others.

## How it counts

Everything is worked out from what was eaten, on any day, each time. Nothing of
it is stored, so what is taken back is taken back everywhere.

- **Drops**: one for each sort the family has eaten in a day, one more the first
  time ever, three for a whole rainbow, two for a three-leaf clover and five for a
  four-leaf one, five for each row of four in the week's bingo. The things come to
  the garden at 10, 25, 50 and so on up to 700.
- **The goal** is a number of sorts a day for each person, five unless the family
  says otherwise. It is the page's own, to have something to reach for: there is
  no official number. A family can have it for a week instead: then it is how many
  different sorts one has had from Monday to Sunday, three times the goal of a day
  until another number is chosen, and one can reach it on any day of the week. The
  choice is the same for all of them, the number is each one's own.
- **The day** ends at four in the morning, so that a late evening belongs to the
  day it began.

The rules are in `js/gronsaker-game.js`.

## When something is wrong

- **The page has not come whole**, or cannot start: a short script at the end of
  `gronsaker.html`, with styles of its own, says so and offers to fetch all of it
  again. It names every part of the page (`PARTS`): a new script has to be added
  there too.
- **What the browser has kept cannot be read**: it is put aside as it is, before
  anything is written over it, and can be saved to a file. The first page offers
  the latest copy.
- **Something goes wrong while the page is used**: one line, once, that says that
  what was noted is kept.

## Tests

```sh
node gronsaker/tests/test-veg.js         # the sorts, the dishes, what is told of each
node gronsaker/tests/test-text.js        # the field that takes a word, a list or a sentence
node gronsaker/tests/test-sentences.js   # 2,801 everyday sentences, and how many are read rightly
node gronsaker/tests/test-store.js       # what is remembered
node gronsaker/tests/test-safe.js        # which copies stay, and that they can be read
node gronsaker/tests/test-game.js        # what the days add up to
node gronsaker/tests/test-example.js     # the example, whatever day it is
node gronsaker/tests/test-art.js         # the drawings
node gronsaker/tests/test-family.js      # what a family's phones share, and how it is put together
python3 gronsaker/tests/test-ui.py       # the page; needs a server and a headless Chrome
python3 gronsaker/tests/test-night.py    # the page over the night, a day it has to ask about, two of one name; the same server and Chrome
python3 gronsaker/tests/test-random.py   # the page under somebody who does things at random; the same server and Chrome
python3 gronsaker/tests/test-family-ui.py   # a family's phones; starts what it needs
```

[tests/README.md](tests/README.md) says what each test checks, how to start the
server and the browser, and what no test can say.

## Licence

Kvot AB's code in this folder is under the MIT licence: see [LICENSE](LICENSE).
The pictures are drawn, and the texts written, for this page. Everything the site
uses from others is listed in
[THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
