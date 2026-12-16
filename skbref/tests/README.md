# Tests for skbref.html

`skbref.html`, the SKB Reference Checker, checks a report against the three
SKB writing guides and its reference list against its citations and a Zotero
library. Its tests run inside the page, where they call its own functions and
read its own rule tables; `test-page.py` loads them into it.

| file | what it checks |
| --- | --- |
| `suite-rules.js` | the rule tables (ids, names, the cases each rule must and must not match, SVAFO after "AB" across any space), the highlight and escaping of a finding, style inheritance, the language classifier, the Zotero language note in an English and in a Swedish report, which reference-list heading wins, and `GUIDE_FIXTURE_CASES`: 104 lines quoted from the guides, correct lines that must give no finding and the errors the guides name, each with the finding it must give; then the collation of chapter 5 of 1215757, et al. upright, and project identifiers such as SFR1 never read as chemistry |
| `suite-references.js` | abbreviated reference names against author lists, designations ("SSMFS 2008:37") in text and in the list, the references of 1215757 that must and must not be reported, bold headings, the three-tier order, access dates, Zotero matching on a small library, and how a citation's place and context are shown |
| `suite-fixes.js` | one check for each fault put right in December 2026; each failed on the page as it was (see below) |
| `test-page.py` | runs the three in the page, then reads `../../zoterify/tests/fixtures/fixture.docx` through the page's file field, opens the fixture Zotero library with its `-wal` file, presses "Check all" for the reference list and for the unmatched citations, and compares each row's verdict and items with the ones it lists; requests to api.zotero.org are blocked |

From the repository root, with a server there and a headless Chrome:

    python3 resources/tests/serve.py 8765
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --mute-audio \
      --remote-debugging-port=9222 --no-first-run --user-data-dir=/tmp/skbref-test about:blank
    python3 skbref/tests/test-page.py

`SKBREF_PORT` and `SKBREF_CDP` choose other ports. It exits non-zero on a
failure.

## The faults in suite-fixes.js

Each check builds what it needs, a .docx in the page where it can, and looks
at what the page then shows or saves:

- an official or citation finding said nothing of where it was, so one in a
  footnote was listed as in the main document, and was not merged with a
  review finding on the same text as one in the main text is;
- the language of each run was measured with a tab written as two
  characters, so after a tab every language range was a character off;
- and it was measured in a second pass over every run of a paragraph, so
  the letters of a text box counted twice, in the run holding the box and
  in the runs inside it;
- two findings of one text were told apart by the kind of space in them;
- an abbreviated name was looked for, and shown, only with the spaces it is
  written with in the reference list;
- the rule-summary CSV wrote the document's text into cells as it was, so a
  paragraph beginning with "=" opened as a formula;
- a formatted reference mixed the Swedish "(red)" and "u å" with the English
  "(In …)" note, whatever the report's language;
- local network access was asked for by a name that crashes the renderer of
  older Chrome, and the messages named Edge alone;
- the format table escaped a reference and then cut it, which could cut an
  entity in two;
- a saved file's address was let go straight after the click, and the
  rule-pack export clicked a link that was not in the document;
- the formatted references kept for copying outlived their analysis;
- a rule-pack rule without the g flag, or an empty match a rule turned away,
  hung the page (the check has a time limit, and a hung page is replaced by
  a new one for the checks after it);
- formatting and paragraph properties that a tracked change replaced were
  read as the text's own;
- "New document" kept the document, so a rule pack loaded afterwards brought
  its report back;
- parts were sorted as text, Header 10 before Header 2;
- the site header was on a layer under the settings panels;
- a text box's paragraphs were read four times: as paragraphs of their own
  in both copies Word writes of a drawing, and in both again within the
  paragraph the box is anchored in;
- a paragraph's tab stops were read as tabs at its start;
- a non-breaking hyphen was not read, so "SKB TR‑23‑01" was "SKB TR2301" and
  no citation, nor a symbol-font character, which left two spaces: "2 × 3"
  read "2  3";
- text a tracked change moved away was read where it had been as well as
  where it went, and a deleted tab as a tab;
- a reference list ran on past the next heading of its level: TR-23-01's
  empty References section took in the terms table of Appendix A, and a list
  under a heading whose style id does not say so ("Título 1" is "ttulo1")
  took in the chapter after it;
- the citations of a numbered list, "[1, 2]", were not looked for;
- a rule reported once in a paragraph, and once for each text it matched,
  however often it matched; and the checks written as code recorded no
  place, so two of their findings in a paragraph would share an anchor;
- SKB's figure, table and equation numbers, "Figure 1-2", "Tables 5-6 and
  5-8", "(2-1)", were reported as ranges and subtractions, and a metastable
  nuclide, "Ag-108m", as 108 metres without a space;
- a Zotero field's data was read by a reader of the page's own, which missed
  the "uri" of fields from early versions of Zotero; the page now reads it
  as zoterify.html does;
- a language range kept the white space trimmed from its paragraph.

Findings at one place are merged, one rule's or several rules' on the same
words; a rule that matches twice in a paragraph reports both.

`../../resources/tests/site/characterise.py` reads the size of the guide fixture and its
failures as well, loading `suite-rules.js` into the page to do so.

## Guide fixture

`GUIDE_FIXTURE_CASES` in `suite-rules.js` holds lines quoted from the
three official guides: correct lines that must produce no finding, and the
errors the guides name explicitly, each with the finding it must produce.
`runGuideFixtureRegressionTests()` also checks the reference-list collation
from chapter 5 of 1215757 and that project identifiers such as SFR1 and CCP33
are never read as chemical formulas. The page does not run it itself:
`test-page.py` loads it into the page with the other suites (see above).

Add a case to `GUIDE_FIXTURE_CASES` whenever a rule is added or a false
positive is fixed, so it cannot come back.

## End-to-end fixture

`build-fixture-docx.py` writes a small .docx whose runs carry real character
formatting — superscript, subscript, italic and underline — which is the only
way to exercise the checks that read Word formatting rather than plain text:

    python3 build-fixture-docx.py fixture.docx

Then drop `fixture.docx` on the page. The correct paragraphs at the top must
produce no findings; each paragraph under "ERRORS BELOW" must produce exactly
one. The reference list at the end carries a superscript edition ordinal and
an out-of-order entry.

`csl/` holds the tests of the SKB citation styles in `../csl/` against the
guides, and `pdf/` those of the PDF reader (`../js/skb-pdf.js`); each has a
README of its own.
