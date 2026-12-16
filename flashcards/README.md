# Glosor

Practise English and Spanish vocabulary with cards: the word on the front, the
translation on the back, and a pile for what you know and one for what you need
to practise more. Themes from colours and animals to irregular verbs, your own
word lists from school, typed in or photographed, and the words read aloud. The
page is in Swedish.

**Page:** [`flashcards.html`](../flashcards.html) · **On the web:** <https://kvotab.se/flashcards.html>

## Running it

`flashcards.html` stays at the top of the repository, so that its address on
the site does not change. It loads its own files from this folder and the
site's shared ones from `resources/` and `vendors/`. To run it from a copy of
the repository, serve the repository's top folder:

```sh
python3 resources/tests/serve.py 8000
```

and open <http://127.0.0.1:8000/flashcards.html>.

### Only this tool

To fetch this tool without the rest of the repository:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/kvotab/kvotab.github.io.git
cd kvotab.github.io
git sparse-checkout set flashcards winnetkakort resources vendors
```

That fetches this folder, `winnetkakort/` (the page shares Winnetkakort's looks
and sounds), and the site's shared `resources/` and `vendors/`, with the pages
at the top of the repository but not the history (drop `--depth 1` to have it).
Serve it as above. The other pages come along, but each needs its own folder.

## What is in this folder

| Path | What it is |
|---|---|
| `js/flashcards-words.js` | the themes and their words, the cards, how a typed answer is judged, your own lists and the links that share them, and the boxes that say when a word is due again |
| `js/flashcards-photo.js` | a photo or a screenshot of a word list turned into lines for the list editor, read in the browser |
| `js/flashcards.js` | the page |
| `css/flashcards.css` | what words need on top of the cards |
| `tests/` | the tests |

The cards, piles, looks and sounds are Winnetkakort's: the page loads
`../winnetkakort/css/winnetkakort.css`, `card-looks.css`, and
`../winnetkakort/js/card-looks.js` and `winnetkakort-sound.js`.

## Tests

```sh
node flashcards/tests/test-words.js
node flashcards/tests/test-photo.js
python3 flashcards/tests/test-ui.py          # needs a server and a headless Chrome
python3 flashcards/tests/test-photo-ui.py    # likewise
```

[tests/README.md](tests/README.md) says what each test checks and against what,
and how to start the server and the headless Chrome that the browser tests
drive.

## Licence

Kvot AB's code in this folder is under the MIT licence: see [LICENSE](LICENSE).
A photographed list is read with tesseract.js and Tesseract's trained models
(Apache-2.0), fetched from a CDN, pinned and checked against their hashes; the
picture never leaves the browser. Everything the site uses from others is
listed in [THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
