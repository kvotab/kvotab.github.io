# Glosor

Practise English and Spanish vocabulary with cards: the word on the front, the
translation on the back, and a pile for what you know and one for what you need
to practise more. Write the word, build it from its letters, choose among four,
turn the card, or listen and write; or take all the words as a test on one
sheet. Themes from colours and animals to irregular verbs, your own word lists
from school, typed in or photographed, and the words read aloud. Progress and
lists stay in the browser and can be saved to a file; a family can have them on
all their devices ([`family/`](../family/README.md)), so that what a parent
writes on a computer is on a child's tablet. The page is in Swedish.

**Page:** [`flashcards.html`](../flashcards.html) · **On the web:** <https://kvotab.se/flashcards.html>

## Running it

`flashcards.html` stays at the top of the repository, so that its address on
the site does not change. It loads its own files from this folder, looks and
sounds from `winnetkakort/`, the site's shared files from `resources/` and
`vendors/`, a QR code from `cyklar/`, and for the family's devices those in
`family/`. To run it from a copy of the repository, serve the repository's top
folder:

```sh
python3 resources/tests/serve.py 8000
```

and open <http://127.0.0.1:8000/flashcards.html>.

### Only this tool

To fetch this tool without the rest of the repository:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/kvotab/kvotab.github.io.git
cd kvotab.github.io
git sparse-checkout set flashcards winnetkakort cyklar family resources vendors
```

That fetches this folder, `winnetkakort/` (the page shares Winnetkakort's looks
and sounds), `cyklar/` (whose QR codes a shared list and an invitation to the
family use), the family link, and the site's shared `resources/` and `vendors/`,
with the pages at the top of the repository but not the history (drop
`--depth 1` to have it). Serve it as above. The other pages come along, but each
needs its own folder.

## What is in this folder

| Path | What it is |
|---|---|
| `js/flashcards.js` | the page: its first view, the settings, the search, the voices, who practises |
| `js/flashcards-round.js` | practising, and the summary after a round |
| `js/flashcards-study.js` | looking at the words first: covering one side, all of it read out, choosing some |
| `js/flashcards-quiz.js` | a test: all the words on one sheet |
| `js/flashcards-lists.js` | your own lists: written, pasted, photographed, shared |
| `js/flashcards-print.js` | cards, a list and a test on paper |
| `js/flashcards-words.js` | the themes and their words, the cards, how an answer is judged, lists as text and as links, and the boxes that say when a word is due again |
| `js/flashcards-spell.js` | spelling: British and American, short and long forms, words that sound alike, which letters differ, and a word taken apart to be built |
| `js/flashcards-voices.js` | which of the browser's voices reads a language out |
| `js/flashcards-store.js` | what is kept in the browser, checked on its way in, and the copy of it in a file |
| `js/flashcards-family.js` | what a family's devices share of all this, and how what two devices have is put together |
| `js/flashcards-photo.js` | a photo or a screenshot of a word list turned into lines for the list editor, read in the browser |
| `css/flashcards.css` | what words need on top of the cards |
| `tests/` | the tests |

The files for words, spelling, voices, storage, the family and photos know
nothing of the page, so Node runs them as they are for the tests.

The cards, piles, looks and sounds are Winnetkakort's: the page loads
`../winnetkakort/css/winnetkakort.css`, `card-looks.css`, and
`../winnetkakort/js/card-looks.js` and `winnetkakort-sound.js`. The QR codes are
made by `../cyklar/js/cyklar-qr.js`.

## Tests

```sh
node flashcards/tests/test-words.js
node flashcards/tests/test-spell.js
node flashcards/tests/test-store.js
node flashcards/tests/test-photo.js
node flashcards/tests/test-family.js
python3 flashcards/tests/test-ui.py          # needs a server and a headless Chrome
python3 flashcards/tests/test-photo-ui.py    # likewise
python3 flashcards/tests/test-family-ui.py   # a family's devices: starts what it needs
python3 flashcards/tests/test-webkit.py      # Safari's engine: needs a Mac with swiftc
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
