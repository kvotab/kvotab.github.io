# skbref.html modules

`skbref.html` is markup that loads `skbref/css/skbref.css` and the classic
scripts below, in this order. Classic scripts share one global scope: a
function or constant of one module is used by name in the others.

## Load order

| module | what is in it |
| --- | --- |
| `skb-pdf.js` | a PDF turned into paragraphs, from the position and font of its text; loaded before the rest, and on its own in the tests |
| `skbref-config.js` | element handles, the Zotero endpoint and matching defaults |
| `skbref-util.js` | what the others share: escaping, bold runs, the context around a match, where a paragraph is (`paragraphPlace`), `uniqueBy`, `groupBy`, `ruleExpression`, `downloadFile`, `loadScript`, the SKB report-number patterns |
| `skbref-keep.js` | what the browser remembers: settings, rules switched on or off, findings ticked off |
| `skbref-rules.js` | the rule tables, the checks that are code by name (`CODED_CHECKS`), what rules are about (`RULE_TOPICS`), and their id/name metadata |
| `skbref-shell.js` | analysis state, status line, progress bar, closing the report |
| `skbref-pdf-input.js` | loading pdf.js, reading a PDF, the format notice |
| `skbref-analyse.js` | `handleFile` reads a report, `checkCurrentDocument` checks it, `runChecks` is every check in turn |
| `skbref-places.js` | the numbers Word gives headings, and the table, row and cell a paragraph is in |
| `skbref-docx.js` | reading a .docx: runs, styles, the paragraph model, the parts it is read from |
| `skbref-references.js` | finding the reference list and reading its entries |
| `skbref-citations.js` | finding citations and cross-referencing them |
| `../../zoterify/js/zoterify-parse.js`, `../../zoterify/js/zoterify-match.js`, `../../zoterify/js/zoterify-zotero.js` | zoterify.html's, see below |
| `skbref-zotero.js` | the Zotero client: settings, zotero.sqlite or a web source, matching, the results, the SKB reference formatter |
| `skbref-checks.js` | the writing rules: one runner for the three rule families, chemistry, ordering, collation, the form of citations, parentheses, and merging the families' findings |
| `skbref-crossrefs.js` | the document's figures, tables, sections, appendices and equations against where its text names them |
| `skbref-rulepacks.js` | loading, storing and exporting rule packs, and checking the document again when they change |
| `skbref-findings.js` | everything the checks found as one list, each with its level, place, mark and id |
| `skbref-export.js` | the rule summary (CSV), the result as a web page, the workbook for Excel |
| `skbref-frame.js` | the tabs, the settings column, the export menu, the dialog, files dropped or chosen, the keys |
| `skbref-overview.js` | the Overview tab |
| `skbref-findings-view.js` | the Findings tab |
| `skbref-lists.js` | the Citations and Reference list tabs |
| `skbref-document.js` | the Document tab: the text with its marks |
| `skbref-rules-view.js` | the Rules tab, and rules of the visitor's own |
| `skbref-word.js` | the copy of a Word report with the findings as comments |
| `skbref-topics.js` | what each (i) says, and the way into the Help |
| `skbref-example.js` | an invented report to try the page on |
| `skbref-boot.js` | **everything that runs at load**: rule metadata, event wiring, the first state of the panels |

`skbref-zotero.js` matches with zoterify.html's modules: `../../zoterify/js/zoterify-parse.js`
reads an entry or a citation, `../../zoterify/js/zoterify-match.js` judges it against library
items (matched, choose, year differs, possible, not found) and
`../../zoterify/js/zoterify-zotero.js` opens zotero.sqlite through sql.js, reads a web-API
item into the same form and reads the items a Zotero field in the document
names (`readCitationField`, which zoterify.html reads them with too). A change
to their interfaces is a change to this page too.

Two more are loaded when they are first used: `../../zoterify/js/zoterify-docx.js`, which
writes the comments into a Word file, and `../../resources/js/xlsxwrite.js`. Their
addresses are constants, `WORD_WRITER_SRC` and `EXCEL_WRITER_SRC`, each with a `?v=`
stamp of its own to change with the pages'.

## Things to know before adding code

**Top-level code may use only the modules above it.** A function runs when it
is called, by which time every module has loaded, so it may call any other. A
top-level `const` is worked out as its module loads: the citation rules in
`skbref-rules.js` and `CITATION_RE` in `skbref-citations.js` are built from
`SKB_REPORT_NUMBER` in `skbref-util.js`, which therefore loads first. Anything
that *runs* at load, a call rather than a declaration, belongs in
`skbref-boot.js`, which loads last.

**A name belongs to one module.** Two functions by one name in two scripts give
no error: the later one takes the place of the other. `test-page.py` looks for
that, and that this table is the page's.

**A paragraph's text is the text Word shows, with its tracked changes
accepted.** `extractTextFromParagraph` in `skbref-docx.js` passes by properties
(a paragraph's tab stops are `w:tab` elements too), by what a change took away
(`w:del`, `w:moveFrom`) and by a text box's content; it reads a non-breaking
hyphen as "-", a Symbol-font character as the character it is (`SYMBOL_FONT`,
from Unicode's table of the font) and another symbol font's, a Wingdings
arrow, as U+FFFC. A field's code is hidden, wherever the field's marks stand:
in tracked changes they are often in different elements, and what lies between
is still gone through. An equation is no text, and is noted with its place
(`equations`). A text box's paragraphs are paragraphs of their own, after the
one it is anchored in, read from Word's copy of the drawing and not from the
one for older programs (`mc:Fallback`).

The parts of a Word file are found by its relationships and not by their
names, for Word on the web may write `word/document2.xml`. A paragraph has the
name the page knows its part by (`sourcePart`) and the file's own (`partPath`).
A part that is not well-formed is refused: a browser gives what comes before the
fault, which would be checked as if it were the whole report.

A change to the reading can lose text without any check failing. Compare every
paragraph of a few hundred reports as the page read it before and as it reads
it now.

**Every rule runs through `compileRules` and `ruleMatches`** in
`skbref-checks.js`. A pattern is compiled once and always searched with `g`,
and an empty match is stepped past even when the rule turns it away: a rule
pack's rule may come with any flags. `\b` in a pattern is the edge of a word of
any letters, å, ä and ö too, where JavaScript's own is not (`ruleExpression`).
That edge is a look both ways at every character, and Safari compiles no
expression that looks behind itself: a large report took it twenty seconds. So
each expression has a `sieve`, the pattern without its edges, which finds all
that the expression finds and more, and a paragraph that nothing is caught in is
looked at no further. After a change to it, count over real reports that no
rule loses anything by its sieve, and time the page in Safari's engine
(`../tests/test-webkit.py` has the way to run it there).

**What a check finds becomes a finding in `listFindings`.** `runChecks` returns
them as `analysis.findings`, in the document's order, and the tabs, the exports
and the Word comments all read that list. Each has

- `ruleId`, `description`, `topic`, and `level`: `fix`, `judge` or `minor`, from
  the rule's severity;
- `match`, the words found, with `matchStart` and `matchEnd` in the text of
  `paragraphs[paragraphIndex]`. A rule that matches twice in a paragraph gives
  two findings, and a check that is code says where its words are as a pattern
  does (`placeOf`);
- `place`, for a reader: the chapter, the numbered heading above it, the table
  and row, the page or the note;
- `mark`, a number worked out from the rule, the words and those beside them,
  and not from the place. By it a tick stays with its finding, and two readings
  of a report are compared;
- `id`, for this reading only.

Findings of the three rule families are merged by their places: one rule's at
one place, or several rules' on the same words. A review rule with `coveredBy`
stands behind an official one that finds more of the same words, and is silent
where that one matches, switched on or off.

**Citations are read a paragraph at a time** by the finders in
`findInTextCites`, and each leaves alone what one before it has read. The
reference list helps: it settles a name of several words, a source named
without parentheses, and which of two readings is meant (`onlyListed`). A
citation that needs no entry says why in `unlisted`. `crossReference` then
sorts them: listed, not listed, or written otherwise in the list, where the
year, a letter or the spelling differs. Without a list there is nothing to sort
them by, and `findMatchIssues` makes one finding of it.

**A tab is drawn when it is looked at.** Each view puts its function in `VIEWS`
and its keys in `TAB_KEYS`. After a change call `viewsChanged` with the names of
the tabs it shows on, or with none for all of them.

**Ask in the page's own dialog** (`askDialog`), never with `confirm` or
`prompt`: in full screen Safari leaves the browser's own box blank, with the
page stuck behind it.

**The older modules are indented by four spaces**, and say so at their head. It
is left over from the `<script>` block they came out of, and removing it would
also remove four spaces from every line inside a multi-line template literal,
changing the whitespace of the HTML the page generates.

**Every script of this folder and the stylesheet have one `?v=` stamp** in
`skbref.html`. Change it with them, or a browser goes on with the old ones.

## Checking a change

From the repository root:

    python3 resources/tests/serve.py 8765
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --mute-audio \
      --disable-renderer-backgrounding --disable-backgrounding-occluded-windows \
      --remote-debugging-port=9222 --no-first-run --user-data-dir=/tmp/skbref-test about:blank
    python3 skbref/tests/test-page.py
    python3 skbref/tests/test-ui.py
    python3 skbref/tests/test-webkit.py      # the same in Safari's engine, on a Mac
    python3 resources/tests/site/test-chrome-pdf.py

`skbref/tests/README.md` says what each runs; the test suites are there, not in
the page.
