# Tests for skbref.html

`skbref.html`, the SKB Reference Checker, checks a report against the three
SKB writing guides and its reference list against its citations and a Zotero
library. The suites run inside the page, where they call its own functions and
read its own rule tables; `test-page.py` loads them into it. `test-ui.py` uses
the page as a person does.

| file | what it checks |
| --- | --- |
| `suite-rules.js` | the rule tables (ids, names, the cases each rule must and must not match, SVAFO after "AB" across any space), the highlight and escaping of a finding, style inheritance, the language classifier, the Zotero language note in an English and in a Swedish report, which reference-list heading wins, and `GUIDE_FIXTURE_CASES`: 104 lines quoted from the guides, correct lines that must give no finding and the errors the guides name, each with the finding it must give; then the collation of chapter 5 of 1215757, et al. upright, and project identifiers such as SFR1 never read as chemistry |
| `suite-references.js` | abbreviated reference names against author lists, designations ("SSMFS 2008:37") in text and in the list, the references of 1215757 that must and must not be reported, bold headings, the three-tier order, access dates, Zotero matching on a small library, and how a citation's place and context are shown |
| `suite-fixes.js` | one check for each fault put right in December 2026; each failed on the page as it was (see below) |
| `suite-checks.js` | a Word file made of its parts, and a small report made as one from lines, a mark at the start of a line saying what it is: the other suites make theirs with these; for every check that is code (`CODED_CHECKS`) one that breaks it and one that is close to it and right; and a line for every rule that is a pattern and is in use, with the words it finds between « and » |
| `suite-reading.js` | which files are read, whatever their parts are called inside, and what is said of one that is not: damaged, cut short, empty, with a password, of another kind; for which pages of a PDF pdf.js is asked for the fonts; a paragraph's text with Word's fields in it, wherever the marks of a field stand; what an entry of a list is cited by; what is read as a citation in some fifty sentences, and in thirty more against a list, whether it is listed, written otherwise or missing; where a citation is in its paragraph; where a list begins and ends; how figures, tables and sections are named in the text; the edge of a word in a rule with å, ä and ö |
| `suite-results.js` | the list of findings with their places and marks, two readings compared, ticks that stay, a rule switched off, everything that is saved (CSV, web page, workbook, Word copy) read back, the example, and that every link into the Help leads somewhere |
| `test-page.py` | looks at the scripts as files (all in the page, in the README's order, by one stamp, no function declared twice), runs the suites in the page, then reads `../../zoterify/tests/fixtures/fixture.docx` through the page's file field, opens the fixture Zotero library with its `-wal` file, presses "Check all" for the reference list and for the unmatched citations, and compares each row's verdict and items with the ones it lists; requests to api.zotero.org are blocked |
| `test-ui.py` | the page in use, by mouse, keys and files: the start page, the tabs, findings looked through and ticked off, sources and entries, the text with its marks, rules switched and written, a rule pack, every export saved, a report read again after it was changed, a Zotero library on the web (answered by the test), the Help, and a phone; each part in a tab of its own, several at once. A part's name as an argument runs it alone |
| `test-webkit.py` | the checks of both in Safari's engine, on a Mac, in windows that are on no screen; only the part where a report is read again is another one, since Safari gives a page no way to read a file a second time. `page` runs those of `test-page.py`, a part's name that part |
| `driver.py` | the tab the tests are run in: what it waits for, presses, writes, drops, saves and copies; `test-webkit.py` has a tab of the same kind |

From the repository root, with a server there and a headless Chrome:

    python3 resources/tests/serve.py 8765
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --mute-audio \
      --disable-renderer-backgrounding --disable-backgrounding-occluded-windows \
      --remote-debugging-port=9222 --no-first-run --user-data-dir=/tmp/skbref-test about:blank
    python3 skbref/tests/test-page.py
    python3 skbref/tests/test-ui.py
    python3 skbref/tests/test-webkit.py      # on a Mac; needs the server only

`SKBREF_PORT` and `SKBREF_CDP` choose other ports. Each exits non-zero on a
failure. The two flags on the second line matter where several tabs are at
work: without them the browser counts the window it opened last as hidden, and
on a busy computer its page gets next to no time.

What the reports of these tests say is invented, and their authors are trees.

## The faults in suite-fixes.js

Each check builds what it needs, a .docx in the page where it can, and looks
at what the page then shows or saves. The faults were:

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
- a text was escaped and then cut to its length, which could cut an entity in
  two;
- a saved file's address was let go straight after the click, and the
  rule-pack export clicked a link that was not in the document;
- the formatted references kept for copying outlived their analysis;
- a rule-pack rule without the g flag, or an empty match a rule turned away,
  hung the page (the check has a time limit, and a hung page is replaced by
  a new one for the checks after it);
- formatting and paragraph properties that a tracked change replaced were
  read as the text's own;
- closing a report kept the document, so a rule pack loaded afterwards brought
  its report back;
- parts were sorted as text, Header 10 before Header 2;
- the site header was on a layer under some of the page's own;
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
  place, so two of their findings in a paragraph were taken for one;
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

## A line for every rule

Add a rule that is a pattern and `runPatternRuleTests` fails until some line
breaks it: in `PATTERN_RULE_LINES` in `suite-checks.js`, or among the guides'
own examples below. Add a check that is code and `runCodedCheckTests` asks for
its case in `CODED_CHECK_CASES`. What a report wrote and the page misread
belongs in `suite-reading.js`, in invented words.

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
