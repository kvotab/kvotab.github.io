# Winnetkakort

Practise number facts with Winnetka cards: the question on the front, the
answer on the back, and a pile for what you know and one for what you need to
practise more. Addition and subtraction, the multiplication tables, division,
fractions, percentages, negative numbers and units, in 52 piles, and piles one
writes oneself. The page is in Swedish.

A card that is known comes back after 2, 7, 21 and 60 days. Each day has a
round put together from the cards that were missed, those on their way, those
due and a few new ones. Progress stays in the browser and can be saved to a
file; a family can have it, and the piles they write, on all their devices
([`family/`](../family/README.md)). Cards to cut out, a page of problems with
its key and a diploma can be printed.

**Page:** [`winnetkakort.html`](../winnetkakort.html) · **On the web:** <https://kvotab.se/winnetkakort.html>

## Running it

`winnetkakort.html` stays at the top of the repository, so that its address on
the site does not change. It loads its own files from this folder, the site's
shared ones from `resources/` and `vendors/`, and for the family's devices
those in `family/` and the drawing game's QR code (`cyklar/js/cyklar-qr.js`). To
run it from a copy of the repository, serve the repository's top folder:

```sh
python3 resources/tests/serve.py 8000
```

and open <http://127.0.0.1:8000/winnetkakort.html>.

### Only this tool

To fetch this tool without the rest of the repository:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/kvotab/kvotab.github.io.git
cd kvotab.github.io
git sparse-checkout set winnetkakort family cyklar resources vendors
```

That fetches this folder, the family link, the drawing game with its QR code and
the site's shared `resources/` and `vendors/`, with the pages at the top of the
repository but not the history (drop `--depth 1` to have it). Serve it as above.
The other pages come along, but each needs its own folder.

`tests/test-looks.py` tries every look in Glosor (`flashcards.html`) too, which
shares them. For it, add that folder:

```sh
git sparse-checkout add flashcards
```

## What is in this folder

| Path | What it is |
|---|---|
| `js/winnetkakort-sets.js` | the card sets: the piles, the facts in each, the forms a fact can be asked in, the hints, and the order to take the piles in |
| `js/winnetkakort-plan.js` | the rules about days: when a known card comes back, what the day's round is, which pile is next, days in a row |
| `js/winnetkakort-own.js` | piles of one's own: what a written line becomes, what is refused and why, and the link that carries a pile |
| `js/winnetkakort-keep.js` | what is kept in the browser: how it looks and is checked when read, the file with everybody's progress, and how a file is put together with what is there |
| `js/winnetkakort-draw.js` | a question, its answer and the pictures of the hints, as HTML |
| `js/winnetkakort-paper.js` | the pages that are printed |
| `js/winnetkakort.js` | the page: who is practising, their settings and progress, the storage, the start |
| `js/winnetkakort-home.js` | the first view: the day's cards, the settings, the piles in their groups |
| `js/winnetkakort-round.js` | the practice itself, in rounds, and what is shown after one |
| `js/winnetkakort-progress.js` | *Mina framsteg*: the tables and the calendar |
| `js/winnetkakort-boxes.js` | the boxes: a pile of one's own, a shared pile, printing, the file |
| `js/winnetkakort-family.js` | what a family's devices share of all this, and how two devices' progress is put together |
| `js/winnetkakort-sound.js` | the sound effects, made with the Web Audio API |
| `js/card-looks.js`, `css/card-looks.css` | the looks (*Utseenden*) a person can choose, and the picker |
| `css/winnetkakort.css` | the cards, piles, tiles, page bar and phone layouts |
| `css/winnetkakort-page.css` | what only this page has: the day's cards, the calendar, the pause, the boxes, the printed pages |
| `tests/` | the tests |

Glosor (`flashcards.html`) is built on the same cards: it loads
`css/winnetkakort.css`, `css/card-looks.css`, `js/card-looks.js` and
`js/winnetkakort-sound.js` from here, so a change to them shows on both pages.

## Tests

```sh
for t in sets plan own keep paper family; do node winnetkakort/tests/test-$t.js; done
python3 winnetkakort/tests/test-ui.py        # these three need a server and a headless Chrome
python3 winnetkakort/tests/test-ui-more.py
python3 winnetkakort/tests/test-looks.py     # the looks, on this page and Glosor
python3 winnetkakort/tests/test-family-ui.py # a family's devices: starts what it needs
python3 winnetkakort/tests/test-webkit.py    # Safari's engine: needs a Mac with swiftc
```

[tests/README.md](tests/README.md) says what each test checks and against what,
and how to start the server and the headless Chrome that the browser tests
drive.

## Licence

Kvot AB's code in this folder is under the MIT licence: see [LICENSE](LICENSE).
Everything the site uses from others is listed in
[THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
