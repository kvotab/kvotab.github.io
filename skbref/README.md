# SKB Reference Checker

Check the citations and reference list of a report, as Word or PDF, against
SKB's three writing guides: the guide to references in public reports (SKBdoc
1215757), the further writing rules for public reports (1469987) and the
writing handbook (1715629). Citations are checked against the reference list,
and both can be checked against a Zotero library.

**Page:** [`skbref.html`](../skbref.html) · **On the web:** <https://kvotab.se/skbref.html>

## Running it

`skbref.html` stays at the top of the repository, so that its address on the
site does not change. It loads its own files from this folder and the site's
shared ones from `resources/` and `vendors/`. To run it from a copy of the
repository, serve the repository's top folder:

```sh
python3 resources/tests/serve.py 8000
```

and open <http://127.0.0.1:8000/skbref.html>.

### Only this tool

To fetch this tool without the rest of the repository:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/kvotab/kvotab.github.io.git
cd kvotab.github.io
git sparse-checkout set skbref zoterify resources vendors
```

That fetches this folder, `zoterify/` (the page matches references with
Zoterify's scripts, and the tests read its fixtures), and the site's shared
`resources/` and `vendors/`, with the pages at the top of the repository but not
the history (drop `--depth 1` to have it). Serve it as above. The other pages
come along, but each needs its own folder.

## What is in this folder

| Path | What it is |
|---|---|
| `js/` | the page, as classic scripts that share one scope, loaded in a set order; [js/README-skbref.md](js/README-skbref.md) lists them and says what is in each |
| `js/skb-pdf.js` | a PDF turned into paragraphs, rebuilt from the position and font of its text |
| `csl/` | CSL styles for SKB's reference format, in English and Swedish, for Zotero |
| `rules/` | rule packs: project terminology on top of the guides; [rules/README.md](rules/README.md) gives the format |
| `css/skbref.css` | the page's style |
| `tests/` | the tests |

The page matches references with zoterify.html's scripts
(`../zoterify/js/zoterify-parse.js`, `zoterify-match.js` and
`zoterify-zotero.js`), so both pages judge a reference the same way.

## Tests

```sh
python3 skbref/tests/test-page.py    # needs a server and a headless Chrome
```

`test-page.py` runs the three suites (`suite-rules.js`, `suite-references.js`,
`suite-fixes.js`) inside the page, then reads a fixture document and a fixture
Zotero library through it. `tests/csl/` tests the CSL styles against the
strings the guide prints, and `tests/pdf/` tests the PDF reader against Word
documents built for the purpose. [tests/README.md](tests/README.md) says how to
run each.

## Licence

Kvot AB's code in this folder is under the MIT licence: see [LICENSE](LICENSE).
Everything the site uses from others is listed in
[THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
