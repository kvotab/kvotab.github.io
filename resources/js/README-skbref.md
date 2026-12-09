# skbref.html modules

`skbref.html` is markup that loads `resources/css/skbref.css` and the classic
scripts below, in this order. Classic scripts share one global scope: a
function or constant of one module is used by name in the others.

## Load order

| module | what is in it |
| --- | --- |
| `skbref-config.js` | element handles, the Zotero endpoint and matching defaults, the formatted-reference store |
| `skbref-util.js` | what the others share: section shells, escaping, bold runs, the context around a match, where a paragraph is (`paragraphPlace`), `uniqueBy`, `downloadFile` |
| `skbref-rules.js` | the three rule tables and their id/name metadata |
| `skbref-shell.js` | analysis state, status line, progress bar, reset |
| `skbref-pdf-input.js` | loading pdf.js, reading a PDF, the format notice |
| `skbref-analyse.js` | `handleFile`: the pipeline both formats run through |
| `skbref-docx.js` | reading a .docx: runs, styles, the paragraph model, the parts it is read from |
| `skbref-references.js` | finding the reference list and reading its entries; the SKB report-number patterns |
| `skbref-citations.js` | finding citations and cross-referencing them |
| `zoterify-parse.js`, `zoterify-match.js`, `zoterify-zotero.js` | zoterify.html's, see below |
| `skbref-zotero.js` | the Zotero client: settings, zotero.sqlite or a web source, matching, the results, the SKB reference formatter |
| `skbref-export.js` | the rule-summary CSV and the standalone HTML report |
| `skbref-checks.js` | the writing rules: one runner for the three rule families, chemistry, ordering, collation, and merging the families' findings |
| `skbref-rulepacks.js` | loading, storing and exporting rule packs, and reading the document again when they change |
| `skbref-render.js` | turning a finished analysis into the page: where a finding is, the rule findings, every result section |
| `skbref-boot.js` | **everything that runs at load**: rule metadata, event wiring, the panels' first state |

`skbref-zotero.js` matches with zoterify.html's modules: `zoterify-parse.js`
reads an entry or a citation, `zoterify-match.js` judges it against library
items (matched, choose, year differs, possible, not found) and
`zoterify-zotero.js` opens zotero.sqlite through sql.js and reads a web-API
item into the same form. A change to their interfaces is a change to this page
too.

## Things to know before adding code

**Top-level code may use only the modules above it.** A function runs when it
is called, by which time every module has loaded, so it may call any other. A
top-level `const` is worked out as its module loads: `CITATION_RE` in
`skbref-citations.js` is built from `SKB_REPORT_NUMBER` in
`skbref-references.js`, which therefore loads first. Anything that *runs* at
load, a call rather than a declaration, belongs in `skbref-boot.js`, which
loads last.

**Every finding and reference entry says where it is.** `paragraphPlace` gives
a paragraph's part of the document (`word/footnotes.xml`, a PDF page), the
part's name for a reader and the paragraph's index within it. The page shows
and saves it as `findingPlaceText` does, "Footnotes, paragraph 3", and findings
of the three rule families are merged by it.

**Every rule runs through `compileRules` and `ruleMatches`** in
`skbref-checks.js`. A pattern is compiled once and always searched with `g`,
and an empty match is stepped past even when the rule turns it away: a rule
pack's rule may come with any flags.

**The four-space indent is deliberate.** It is left over from the `<script>`
block the modules came out of, and removing it would also remove four spaces
from every line inside a multi-line template literal, changing the whitespace
of the HTML the page generates. `skbref-boot.js` has no template literal in it,
so it alone is not indented.

## Checking a change

From the repository root:

    python3 resources/tests/serve.py 8765
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --mute-audio \
      --remote-debugging-port=9222 --no-first-run --user-data-dir=/tmp/skbref-test about:blank
    python3 resources/tests/skbref/test-page.py
    python3 resources/tests/site/test-chrome-pdf.py

`resources/tests/skbref/README.md` says what `test-page.py` runs; the test
suites are there, not in the page.
