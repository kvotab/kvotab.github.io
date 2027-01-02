# Zoterify

Turn the plain-text citations in a Word document into live Zotero citations,
matched against your own `zotero.sqlite`, and get the document back with every
change tracked for review. Nothing is uploaded.

**Page:** [`zoterify.html`](../zoterify.html) · **On the web:** <https://kvotab.se/zoterify.html>

## Running it

`zoterify.html` stays at the top of the repository, so that its address on the
site does not change. It loads its own files from this folder and the site's
shared ones from `resources/` and `vendors/`. To run it from a copy of the
repository, serve the repository's top folder:

```sh
python3 resources/tests/serve.py 8000
```

and open <http://127.0.0.1:8000/zoterify.html>.

### Only this tool

To fetch this tool without the rest of the repository:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/kvotab/kvotab.github.io.git
cd kvotab.github.io
git sparse-checkout set zoterify resources vendors
```

That fetches this folder and the site's shared `resources/` and `vendors/`, with
the pages at the top of the repository but not the history (drop `--depth 1` to
have it). Serve it as above. The other pages come along, but each needs its own
folder.

## What is in this folder

| Path | What it is |
|---|---|
| `js/zoterify-file.js` | what a file is, by its first bytes, and what is said of one that cannot be used |
| `js/zoterify-parse.js` | finding the citations in the text, and reading the reference list |
| `js/zoterify-numbers.js` | which raised numbers and numbers in round brackets are citations |
| `js/zoterify-match.js` | matching each citation to the item of the library it means, and how sure that is |
| `js/zoterify-zotero.js` | reading Zotero's database (`zotero.sqlite`, with its write-ahead log) through sql.js |
| `js/zoterify-docx.js` | editing the Word document in place, as Track Changes would |
| `js/zoterify-check.js` | the edited document read again before it is saved, and held against the original |
| `js/zoterify-entry.js` | an entry of the reference list read as an item, for the file of missing works that Zotero imports |
| `js/zoterify-choices.js` | what is decided in a review: what each decision means for the library as it is, the way back from it, and which of those kept are for a document |
| `js/zoterify-keep.js` | what the browser keeps for the next visit: the decisions, and the way to the two files; and what is done when its storage refuses, gives no answer, or is being written to as the page is left |
| `js/zoterify-ui-*.js`, `js/zoterify-ui.js` | the page, in twelve files; the first of them, `zoterify-ui-core.js`, says what is in each and how they share it |
| `css/zoterify.css` | the page's layout |
| `example/` | the example the page opens: an invented report and a library to go with it, and `build-example.py`, which makes them |
| `tests/` | the tests, with a fixture document and Zotero library in `tests/fixtures/` |

A `.docx` is unpacked and packed by JSZip and the database is read by sql.js,
both from the site's own `vendors/js/`. A `Content-Security-Policy`, which the
first script in `zoterify.html` puts there, lets the page ask nobody but its own
site for anything, apart from the site's visit count.

The SKB Reference Checker (`skbref.html`) uses `zoterify-parse.js`,
`zoterify-match.js` and `zoterify-zotero.js` too, and `zoterify-docx.js` for its
Word copy with comments.

## Tests

```sh
node zoterify/tests/test-file.js
node zoterify/tests/test-parse.js
node zoterify/tests/test-numbers.js
node zoterify/tests/test-match.js
node zoterify/tests/test-entry.js
node zoterify/tests/test-choices.js
node zoterify/tests/test-zotero.js
node zoterify/tests/test-field.js
node zoterify/tests/test-ui-files.js # the page script's files against their rules
python3 zoterify/tests/test-ui.py     # the page: these three need a server
python3 zoterify/tests/test-copy.py   # the copy: and a headless Chrome
python3 zoterify/tests/test-random.py # the page under a visitor who does things at random
```

[tests/README.md](tests/README.md) says what each test checks and against what,
and how to start the server and the headless Chrome that the browser tests
drive.

## Licence

Kvot AB's code in this folder is under the MIT licence: see [LICENSE](LICENSE).
The idea of converting a document's citations against the local Zotero database
comes from Jonas Bååth's Identifyer for Zotero, and the way of editing a
document under Track Changes follows DiaTech's docXMLater; no code is copied
from either. Everything the site uses from others is listed in
[THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
