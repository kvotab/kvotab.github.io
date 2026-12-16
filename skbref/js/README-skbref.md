# skbref.html modules

`skbref.html` is markup that loads `skbref/css/skbref.css` and the classic
scripts below, in this order. Classic scripts share one global scope: a
function or constant of one module is used by name in the others.

## Load order

| module | what is in it |
| --- | --- |
| `skbref-config.js` | element handles, the Zotero endpoint and matching defaults, the formatted-reference store |
| `skbref-util.js` | what the others share: section shells, escaping, bold runs, the context around a match, where a paragraph is (`paragraphPlace`), `uniqueBy`, `downloadFile`, the SKB report-number patterns |
| `skbref-rules.js` | the three rule tables and their id/name metadata |
| `skbref-shell.js` | analysis state, status line, progress bar, reset |
| `skbref-pdf-input.js` | loading pdf.js, reading a PDF, the format notice |
| `skbref-analyse.js` | `handleFile`: the pipeline both formats run through |
| `skbref-docx.js` | reading a .docx: runs, styles, the paragraph model, the parts it is read from |
| `skbref-references.js` | finding the reference list and reading its entries |
| `skbref-citations.js` | finding citations and cross-referencing them |
| `../../zoterify/js/zoterify-parse.js`, `../../zoterify/js/zoterify-match.js`, `../../zoterify/js/zoterify-zotero.js` | zoterify.html's, see below |
| `skbref-zotero.js` | the Zotero client: settings, zotero.sqlite or a web source, matching, the results, the SKB reference formatter |
| `skbref-export.js` | the rule-summary CSV and the standalone HTML report |
| `skbref-checks.js` | the writing rules: one runner for the three rule families, chemistry, ordering, collation, and merging the families' findings |
| `skbref-rulepacks.js` | loading, storing and exporting rule packs, and reading the document again when they change |
| `skbref-render.js` | turning a finished analysis into the page: where a finding is, the rule findings, every result section |
| `skbref-boot.js` | **everything that runs at load**: rule metadata, event wiring, the panels' first state |

`skbref-zotero.js` matches with zoterify.html's modules: `../../zoterify/js/zoterify-parse.js`
reads an entry or a citation, `../../zoterify/js/zoterify-match.js` judges it against library
items (matched, choose, year differs, possible, not found) and
`../../zoterify/js/zoterify-zotero.js` opens zotero.sqlite through sql.js, reads a web-API
item into the same form and reads the items a Zotero field in the document
names (`readCitationField`, which zoterify.html reads them with too). A change
to their interfaces is a change to this page too.

## Things to know before adding code

**Top-level code may use only the modules above it.** A function runs when it
is called, by which time every module has loaded, so it may call any other. A
top-level `const` is worked out as its module loads: the citation rules in
`skbref-rules.js` and `CITATION_RE` in `skbref-citations.js` are built from
`SKB_REPORT_NUMBER` in `skbref-util.js`, which therefore loads first. Anything
that *runs* at load, a call rather than a declaration, belongs in
`skbref-boot.js`, which loads last.

**A paragraph's text is the text Word shows, with its tracked changes
accepted.** `extractTextFromParagraph` in `skbref-docx.js` passes by properties
(a paragraph's tab stops are `w:tab` elements too), by what a change took away
(`w:del`, `w:moveFrom`) and by a text box's content; it reads a non-breaking
hyphen as "-", a Symbol-font character as the character it is (`SYMBOL_FONT`,
from Unicode's table of the font) and another symbol font's, a Wingdings
arrow, as U+FFFC. A text box's paragraphs
are paragraphs of their own, after the one it is anchored in, read from Word's
copy of the drawing and not from the one for older programs (`mc:Fallback`).

**Every finding and reference entry says where it is.** `paragraphPlace` gives
a paragraph's part of the document (`word/footnotes.xml`, a PDF page), the
part's name for a reader and the paragraph's index within it. The page shows
and saves it as `findingPlaceText` does, "Footnotes, paragraph 3", and findings
of the three rule families are merged by it: one rule's at one place, or
several rules' on the same words. A rule that matches twice in a paragraph
reports both, so a finding in a paragraph records where in its text it is,
`matchStart` and `matchEnd` (`placeOf` in `skbref-checks.js`): its anchor is
made from them, and the page shows the words there in bold.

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
    python3 skbref/tests/test-page.py
    python3 resources/tests/site/test-chrome-pdf.py

`skbref/tests/README.md` says what `test-page.py` runs; the test
suites are there, not in the page.
