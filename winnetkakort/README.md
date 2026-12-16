# Winnetkakort

Practise number facts with Winnetka cards: the question on the front, the
answer on the back, and a pile for what you know and one for what you need to
practise more. Addition and subtraction, the multiplication tables, division,
fractions, percentages and negative numbers. The page is in Swedish.

**Page:** [`winnetkakort.html`](../winnetkakort.html) · **On the web:** <https://kvotab.se/winnetkakort.html>

## Running it

`winnetkakort.html` stays at the top of the repository, so that its address on
the site does not change. It loads its own files from this folder and the
site's shared ones from `resources/` and `vendors/`. To run it from a copy of
the repository, serve the repository's top folder:

```sh
python3 resources/tests/serve.py 8000
```

and open <http://127.0.0.1:8000/winnetkakort.html>.

### Only this tool

To fetch this tool without the rest of the repository:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/kvotab/kvotab.github.io.git
cd kvotab.github.io
git sparse-checkout set winnetkakort resources vendors
```

That fetches this folder and the site's shared `resources/` and `vendors/`, with
the pages at the top of the repository but not the history (drop `--depth 1` to
have it). Serve it as above. The other pages come along, but each needs its own
folder.

`tests/test-looks.py` tries every look in Glosor (`flashcards.html`) too, which
shares them. For it, add Glosor's folder:

```sh
git sparse-checkout add flashcards
```

## What is in this folder

| Path | What it is |
|---|---|
| `js/winnetkakort-sets.js` | the card sets: the piles, the facts in each, the forms a fact can be asked in, and the hints |
| `js/winnetkakort.js` | the page: the practice itself, in rounds |
| `js/winnetkakort-sound.js` | the sound effects, made with the Web Audio API |
| `js/card-looks.js`, `css/card-looks.css` | the looks (*Utseenden*) a person can choose, and the picker |
| `css/winnetkakort.css` | the cards, piles, tiles, page bar and phone layouts |
| `tests/` | the tests |

Glosor (`flashcards.html`) is built on the same cards: it loads
`css/winnetkakort.css`, `css/card-looks.css`, `js/card-looks.js` and
`js/winnetkakort-sound.js` from here, so a change to them shows on both pages.

## Tests

```sh
node winnetkakort/tests/test-sets.js
python3 winnetkakort/tests/test-ui.py       # needs a server and a headless Chrome
python3 winnetkakort/tests/test-looks.py    # the looks, on this page and Glosor
```

[tests/README.md](tests/README.md) says what each test checks and against what,
and how to start the server and the headless Chrome that the browser tests
drive.

## Licence

Kvot AB's code in this folder is under the MIT licence: see [LICENSE](LICENSE).
Everything the site uses from others is listed in
[THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
