# Tests for zoterify.html

`zoterify.html` turns the plain-text citations in a Word document into Zotero
citations, as tracked changes in the document itself.

| file | what it checks | needs |
| --- | --- | --- |
| `test-file.js` | what a file is by its first bytes, whatever its name: the two the page wants, Zotero's backups and what SQLite keeps beside a database, and what is said of an older Word file, one with a password, a web page saved under the name of a document, one cut short and a dozen others; the directory of a zip file, also with fields of 64 bits | Node |
| `test-numbers.js` | raised numbers and numbers in round brackets: which are citations and which a power, a unit, an isotope, a count, an equation or the mark of a note; how a list entry's number may be written; and whole documents, for which the way they cite is found out | Node |
| `test-parse.js` | the citation finder on 286 paragraphs written out by hand -- parenthetical, narrative, numbered, nested and bare citations, those between slashes and in running text, years and locators, the words kept around references, names of every kind, what is not a citation, and SKB's forms: report numbers, designations ("SSMFS 2008:37"), initials after a name -- with what of them is put aside and why: a date in figures, a program with its year, a word of the sentence, a year still to come, a number the list has nothing near; who the authors are where it is not plain, as the reference list, the rest of the text and the library tell; the surnames that are words as well ("He et al. 2019"), and what the user says is a citation or is none; then reference-list entries with their report numbers, abbreviated names, headings, and whole documents with SKB's two-part list; the user's list of abbreviated names -- how each line is read, and a listed name found in running text in bold or written as listed, not in a heading, a field's result or another citation, nor alone on its line; and an entry's number where Word gives it and the text does not have it, the entries nothing cites, and those nearest to a reference that has none | Node |
| `test-match.js` | Jaro–Winkler against Winkler's published values; the matcher on a small library: folding, co-authors and "et al.", acronyms and names written in more than one way, which names and how many of them a link asks for, year tolerance, the reference list settling a choice, numbered and undated references, the three strictness levels; on a second, SKB library: report numbers and designations in items' numbers and titles, a number no item has, another regulation of the same year, an entry's number settling "SKB 2011", abbreviated names, initials, a report number beside the name of somebody else; names from the user's list by report number (SKB's alone when the list says so), designation, item key or URI, author and year, or title words; and, as the page asks for it, the title in the reference list: an item by the right name and year with another title is offered and not linked, the title under another name or year is found, and of several entries that a citation fits each is offered | Node |
| `test-entry.js` | an entry of a reference list taken apart -- 27 of them, reports, articles, books, chapters, meeting papers, laws and web pages, in the forms real lists have -- and the CSL-JSON made of them for Zotero to import | Node |
| `test-choices.js` | a decision: what it means when the library is another one, when it no longer holds, the way back from it one step at a time, and which of those kept are used for a document, offered for it, or neither | Node |
| `test-field.js` | what a citation in the copy tells Zotero: the places, with the hyphen of "Figure 3-64" told from the dash between two pages; the words around a work; a work cited twice; when a style is told not to sort; and a part of the document in UTF-16 | Node |
| `test-ui-files.js` | the page script's twelve files against the rules they share (`../../resources/tests/ui-files.js`): what each takes and gives, that every action in the markup is registered, that nothing is left unused | Node |
| `test-zotero.js` | reading `zotero.sqlite`, the `-wal` replay (clean, torn, foreign, empty), URIs, CSL-JSON, collections and scopes; opening a database as both pages do (`openDatabase`, which closes an SQLite file that is not Zotero's), what the box under it says about the `-wal` (`walStatus`), a date without a year, the citable libraries and the values of the scope list; the items a Zotero citation field names, as both pages read them (`readCitationField`) | Node |
| `test-ui.py` | the page in Chrome, in sixteen parts (below) | Python `websockets`, Chrome |
| `test-copy.py` | the copy it saves, and what else it gives out and takes back, in seventeen parts (below) | the same |
| `test-random.py` | the page under a visitor who does things at random (below) | the same |

    for t in file numbers parse match entry choices zotero field ui-files; do node zoterify/tests/test-$t.js; done
    python3 zoterify/tests/test-ui.py                # all of it, or
    python3 zoterify/tests/test-ui.py review keep    # the parts named
    python3 zoterify/tests/test-copy.py
    python3 zoterify/tests/test-random.py            # four visitors, or those numbered

The last three want a server at the repository root and a
headless Chrome, as in `../../rb/tests/README.md`; `ZF_PORT` and `ZF_CDP` choose other ports, and
`ZF_KEEP=path` keeps the saved document for a look in Word. Start that Chrome
with `--disable-renderer-backgrounding`,
`--disable-backgrounding-occluded-windows` and
`--disable-background-timer-throttling`: without them it gives a tab that is
not in front next to nothing of a busy machine, and a file that opens in half a
second takes half a minute. Each test exits non-zero on a failure.
`build-fixtures.py` rebuilds `fixtures/`; `asking.py` holds what they ask of
the page and do to it.

## The parts of test-ui.py

Each has a page of its own in a browser storage of its own, so that what one
keeps for the next visit is not there for another, and four run at a time
(`driver.py`; `ZF_AT_ONCE` for another number). Nothing is given a length of
time to happen in: the page is asked until the thing is so, for a minute at the
most (`ZF_WAIT`), and a press waits for its target to stand still and to be
what the pointer reaches. `ZF_SLOW` slows the page's thread so many times and
`ZF_LAG` adds milliseconds to every request, to try that. The page's saves, its
copies and its file dialogs are stand-ins: the dialogs answer with files of the
page's own private folder, whose handles are as real to the page as any; the
file fields and the drops are given real files and folders. A link to Zotero is
noted and not followed. After every part: no error of the page's, nothing on
the console, no box of the browser's own, and nothing asked of any address but
the server's.

| part | what it checks |
| --- | --- |
| `start` | the steps a visit starts with and which button is the one to press; the empty tabs, which say what will be there; the example, with one of each thing the page asks about; that nothing about it is kept, that its items do not lead to the reader's Zotero, and that a file of one's own puts both of its files away; a document with no citation in it, which is said to have none and where else to look |
| `write` | the fixtures analysed, decided and saved, and the saved `.docx` taken apart (below) |
| `info` | the (i) beside each section, setting and tab: every slot has a topic and every "Read more in Help" a target (`KvotInfo.audit()`), each opens its own topic, the ×, the same (i) and Escape close it, a list of choices marks the current setting, the panel sits between header and footer, no `title` tooltip, and no control inside a `<summary>` (a section heading's (i) is in the slot before its `<details>`: Chrome reports any control inside a summary) |
| `names` | the list of abbreviated names as it is typed, used and written, and that its names are not said to be missing in the reference list; the names of a document's own list, offered and added; and a file that is no database, which resets the scope list, the analysis before it still there to be seen and saved |
| `review` | the groups and their chips, every key, where the keyboard goes after a decision, each decision and the way back from it, what is said to be no citation, and that a card is left alone when another is decided |
| `long` | a card with seventy items: five of them, then all; a search with more hits than are shown; an item with another title than the entry's, offered or folded away |
| `document` | the text with a mark for every place a reference stands, the card under its paragraph, the keyboard, the way from mark to mark, and the place in the text kept when the document is read again; the numbers of a range, "[1–3]", which share a mark, each with its card, and a bracket put aside by one of them and taken back |
| `tables` | what each link rests on, the filters, all the places of a reference, unlinking, and the reference list's own page |
| `keep` | the decisions through another analysis, over a reload, through the analysis of another document that failed, offered for another document, when an item is gone and when one has come, and forgotten |
| `files` | the two fields, the dialogs, files and folders dropped, a `-wal` file before its database; a file changed on the disk noticed and read again; one opened while another is analysed or saved, which waits for its turn; one that is kept online only and has to be fetched before a byte of it is read, for which those opened after it wait; one written to after it was chosen, which the browser does not read; a button pressed just as the page would draw it anew; the way to both kept for the next visit |
| `library` | what a Zotero folder has in it beside the library: a backup, which is read and said to be one, a `-wal` file, which is of one database alone and never of the example's, the journal; a library too large; one that Zotero writes to while it is read |
| `exports` | the menu under Export by mouse and by keys; the table; the works not found as a file for Zotero, as DOIs and as text; an entry without a title; a browser that lets no page copy |
| `settings` | what is kept of the settings and what is not taken; the panel's width by drag, by keys and back, and how it gives way in a narrow window and comes back in a wide one; the tabs as one stop of the Tab key; the Help's contents |
| `numbers` | a reference list whose numbers Word makes and the text does not have |
| `keys` | something has the keyboard, whatever becomes of what had it: a button that goes by its own press or is shut while the page is at work, a list drawn anew, a box closed, a menu whose analysis is gone |
| `looks` | nothing wider than the window and no control on another at 1400, 1000, 850, 700, 390 and 320 px, asked once the tab is drawn (a card off the screen has no layout of its own until then); no text under a contrast of 4.5 in either theme; on a phone, fields that do not make it zoom and buttons a finger can hit; the row of tabs where it does not fit; the full window |

## The parts of test-copy.py

| part | what it checks |
| --- | --- |
| `check` | `zoterify-check.js`, which reads a copy again before it is saved: copies with a fault put into them -- a part gone or changed by one letter, a word or a space changed, a run in bold that was not, another's change accepted, a link that leads elsewhere, a table made wider, a citation of another work or page or with other words, two changes with one id, a comment without its place -- each found and said for what it is; and files that are unusual and sound, which pass |
| `held` | a copy that does not pass its check: not saved, said why, nothing left in a place chosen for it, and given when it is asked for all the same; a check that breaks down counts as a fault |
| `saved` | the tab Saved: what was done, what is to be done in Word now, what stayed text and why; when the copy is no longer what one would get; Save again; a document with macros |
| `place` | *Save the document as…*: written there, never over the document itself, nor over one with the same in it; a place that cannot be written to; nothing to write |
| `numbers` | raised numbers and numbers in round brackets found out, shown, written and chosen by hand; two kinds of numbers in one document |
| `apart` | citations in text boxes, headers and footers: told of everywhere, not converted, and their boxes untouched |
| `told` | the places and the words of a citation whole in the copy, and the time of a change; documents as others write them: a citation that Zotero keeps as a bookmark, a part in UTF-16, a list whose numbers come from a list style, characters that take two units where a comment is cut short |
| `looked` | the links looked over, one by one and many at once, sorted and filtered; two references that go to one item |
| `again` | Undo and Redo, several at once, *Leave all as text*, and the keys that work everywhere, also with the keyboard in a box |
| `kept` | what the browser keeps: listed, forgotten, put back; the setting taken off here or in another window; a browser that keeps nothing; the question when the page is left with decisions that are nowhere else |
| `storage` | a storage of the browser's that gives no answer, is full, or has been shut by the browser: the analysis does not wait for it, the page says so, and what was decided meanwhile is kept when it answers again; the page left in the middle of a write, and a decision that was on its way as the page was closed |
| `decisions` | the decisions as a file: opened before an analysis and after one, for another document, with odd things in it, and what is no such file |
| `prefer` | a work that is in two libraries, and the setting for which goes first |
| `given` | the Excel workbook and the report, cell by cell; words that begin as a formula; the report printed by its button and by the browser's keys |
| `paper` | each tab and the report as they are printed; the report on a phone, where a row is a paragraph and it is opened by itself to be printed |
| `parts` | nothing can be sent to anybody else; without any one of the page's parts, or with an empty one, the page says that something is wanting; an address into the Help |
| `later` | what is fetched when it is wanted, and comes late or not at all: the reader of the library, on a slow connection and on one that goes silent; the example, when a file has been opened meanwhile; the writer of workbooks |

## The visitor of test-random.py

It opens files, decides about references, types, chooses, saves and goes from
tab to tab as the dice fall, often before the page is done with the last thing:
the orders that nobody thinks of. Now and then the bytes of a file come late.
Each visitor has 25 seconds (`ZF_SECONDS`), and a number, the seed; every
third is on a phone. After every step:

- no script error, and no "NaN", "undefined" or "[object" among the words;
- the page comes to rest, and the numbers on its tabs are those of the
  references;
- what is in view is what it would be if it were drawn anew;
- something has the keyboard;
- nothing is taken away from under a button between down and up.

At the end a copy passes its check, and the settings and the decisions come back
when the page is loaded again. A fault is printed with the ten steps before it.
It is worth a run after any change to how the page's files work together: what
goes wrong there is mostly between two things that are each right by themselves,
such as a decision made while a copy is written.

`docx_read.py` takes a `.docx` apart for these tests -- its text with a revision
accepted or rejected, the Zotero fields and their JSON, the comments and what
they cover -- and makes small ones.

## In other browsers

The browser tests speak to whatever answers on `ZF_CDP`.

- **Firefox**, by `../../pylab/tests/firefox.py`, which stands in for Chrome's
  debugging port: all parts but `parts` and `later`, for which it has no way to
  keep a file of the page's from coming. What a browser without a file dialog
  of its own for a page, or without handles to what is dropped, cannot do is
  not asked of it.
- **Safari's engine** without a window, by `../../pylab/tests/webkit.py`. It asks
  the page by `eval`, which the page's policy refuses, so it has to be given a
  copy of `zoterify.html` with `'unsafe-eval'` among its `script-src`
  (`ZF_PAGE`). `looks` wants its scroll bars as a phone has them, which is what
  the stand-in gives unless it is told otherwise. `parts` and `later` cannot run
  there either. The engine does not let a page keep the way to a file for the
  next visit, and the stand-in cannot answer that one stays on a page: `files`,
  `place` and `kept` leave out there what wants it. Safari has neither the
  dialogs nor the drops that give a page such a way. A button pressed with the
  mouse does not get the keyboard in Safari: a check of where the keyboard goes
  presses with `enter`. Only this engine keeps a page that is left by a link
  together with what it was writing, and has every other page wait for that: a
  change to `zoterify-keep.js` is not tried before `storage` has run here.

## What test-ui.py asserts about the saved document

- Rejecting every change by the page's author gives back the text of every
  paragraph exactly, other people's revisions included; accepting them gives
  the same text, now the results of Zotero fields.
- Each field's JSON names the right item, with the page locator, the "see" or
  "cf." prefix, and `suppress-author` for a narrative citation, whose author
  stays as text; the reference list settles two papers of the same author
  and year; a choice made in the page is written.
- A citation inside someone else's tracked insertion gets its deletion inside
  that insertion, which is split around the new field; a citation inside a
  hyperlink splits the hyperlink; an EndNote field is deleted whole, its
  nested `EN.CITE.DATA` field with it.
- A footnote reference inside a citation, and a citation only partly
  resolved, are refused with their reasons.
- SKB report numbers are written as the items whose Report Number they
  are: "(SKB R-13-25, Section 4.2)" with its section, "SKB (R-19-01)" with
  "SKB" left as text, and "SKB R-19-01" in running text with only the
  number replaced.
- With the comment options on, each citation left as text gets a Word
  comment over exactly its text saying why -- the reference not found, the
  other one matched, the footnote reference in the way -- and a summary
  comment sits at the start of the document, naming the database, the part
  of it and the strictness the analysis used, not what the controls say by
  the time of the save; comment ids are new, each with its range and
  reference; the text and the fields are as without comments.
  A document with no comments gets `comments.xml` with its relationship and
  content type, and a citation in a footnote gets its comment on the note's
  mark in the body text.
- Revision ids are unique, formatting revisions included, and above every id
  the document had; `w:trackRevisions` sits where the schema puts it;
  `people.xml` lists the author; the parts not edited are byte for byte the
  parts given. Saving without Track Changes writes the same fields with no
  revisions of its own.
- With "Data report: SKB R-19-01" listed, the name becomes a citation where
  it stands in running text -- not in bold but written as listed, and in
  bold -- and in "(Data report, Section 3)", while "the data report" in lower
  case stays prose. Each field keeps its text, run by run, with
  `dontUpdate` so that Zotero leaves it; the names are made bold, `w:b`
  going where the schema puts it among the run's properties; the summary
  counts them. A document's own "References with abbreviated names" offers
  the names not yet listed, and adds one without a report number by its
  title and year.

## Checked against real material, not committed

On 2026-09-22, with documents and a library that are not part of the site:

- **Accuracy.** Two reports already coded with Zotero give 504 citations of
  758 references whose true items are known from the fields themselves. With
  the fields opened up as plain text and the cited items added to a library
  of 22,554, the page found 757 of the 758 references; at the default
  setting it linked 721 to the right item unasked, offered the right item in
  a choice for 25 more, and linked six to another item. One is a paper by
  the same authors in the same year. Five are one report, which the
  document's reference list gives as SKB R-19-20 under a title different
  from the library's record of R-19-20 (same authors, same year): the page
  takes the record with that number. Lenient and strict gave 721 and 723.
  The one reference not found is written without parentheses in running
  text. Without report numbers the same run gives 698, 53 and 1, as before
  SKB's forms were added: report numbers turn 23 of the choices into right
  links and 5 into the R-19-20 record.
  For comparison, Identifyer for Zotero -- the desktop program the idea
  comes from -- run on the same paragraphs and library found no citation in
  89 of the 504 fields and linked 606 references rightly and 3 wrongly.

  Scoring needs care there: the items added from the fields are second
  records of works the library already holds, often with a shorter title
  and without a report number, so a match by report number lands on the
  library's record. Two records count as one work when they share the year
  and one title begins with the other; compared by exact title, those
  matches look wrong (17 instead of 6).
- **SKB's forms.** In three SKB safety-assessment reports (22,000
  paragraphs) the page found 212 citations by report number, 168 by
  abbreviated name and 66 by designation; with the list's own report
  numbers, 200 author-year references of one report were settled by number.
  Every designation stayed unmatched, correctly: the library holds no SSMFS.
  Figures that list the reports ("Initial state report / SKB TR-23-02") and
  the cover's own number are left alone.
- **Integrity.** Six reports of up to 59 MB and 8,320 existing revisions:
  rejecting or accepting the page's changes restored every one of 26,000
  paragraphs, and the Open XML SDK validator (`@xarsh/ooxml-validator`)
  found no error in any saved document that was not already in the
  original. That validator caught a real fault on the way -- a split run
  copying the id of a tracked formatting change -- which `test-ui.py` now
  covers.
- **Comments.** Every plain-text citation of two reports given a comment
  (21 and 465, and a summary): the text read back unchanged, every comment
  id unique with one range and one reference, and nothing new for the
  validator: only two errors in a chart the original already had. It rejected
  comments anchored inside footnotes -- the standard allows them, but the
  SDK does not resolve them -- so those now go on the note's mark.

On 2026-12-09, when the page's scripts were simplified, the old and the
new page were run side by side, each on its own port, on four such
reports (two coded with Zotero, two SKB safety-assessment reports) and the
same library: seven runs (the default settings, Zotero fields
recoded, lenient and strict, one group library, names added from a
document's own list) gave the same results, views, (i) panels and CSV, and
saved documents whose parts were the same once the random `citationID`s,
the revision dates and the summary's time were set aside. The computed
style of every element was compared the same way, with each version of
`zoterify.css` in turn on the same page.

On 2026-12-22, when the page came to match by the titles in the reference
list and to ask where several entries fit, on fifteen documents (2,932
references) and the same library:

- **Accuracy.** On the same two reports the page links 741 of the 758
  references to the right item unasked and offers the right one in a choice
  for 8; one gets no item and one is not found. Seven are scored as linked to
  another: five are the R-19-20 record above, two the right paper, whose title
  one record spells "Kd" and the other "K d". Scored the same way, the page
  before that day has 721, 27, 3 and 6. As `skbref.html` calls the matcher,
  without `byTitle` and `all`, it is 724, 26, none and 7.
- **Links to the wrong work.** That check cannot show them all: the items cited
  are added to the library first. With the library as it is, the page before
  that day links 1,590 of the 2,932, and 45 of these links, in five of the
  documents, are ones the page no longer makes. For 32 the list gives another
  work by the same first author of the same year than the one linked; that one
  is linked now. For 12 the only item by the name and of the year has another
  title, or other authors, than what is cited; it is offered now, and why it is
  not linked is said. One fits two entries of the list, and is asked about.
- **Entries for Zotero.** For 499 entries whose item in the library is known,
  `zoterify-entry.js` reads the authors rightly in 98.5 %, the journal or the
  book in 94 %, the volume in 93 %, the pages in 91 % and the title in 92 %; in
  another 7 % the title is that of the library's record in other words. The
  kind is right for 93 % of the articles, 90 % of the reports and all 26
  chapters, for 9 of 14 meeting papers and 2 of 7 books.
- **Speed.** The longest, 462 citations of 108 works, is analysed in 1.3 s; a
  letter typed in a card's search of the 22,554 items takes 1 to 12 ms.
- **Safari's engine**, WebKit's web view without a window, on 2026-12-23: the
  example and the fixtures are read, matched and saved as in Chrome; the keys,
  the Document tab, a decision kept over a reload and the Export menu do as
  they do there; at 1400, 850 and 390 px nothing is wider than the window and
  no control lies on another. Safari itself, with its dialogs and downloads,
  was not tried, and neither was Firefox.

On 2026-12-27, when the page came to read its copy again before it saves it,
to take raised numbers and numbers in round brackets for citations, and to read
text boxes, headers and footers:

- **The same links.** The page before and after, side by side on 25 documents
  (4,682 references) and the same library: every reference is found at the same
  place and stands as it did, linked to the same item or to none. A document
  that the page before could not analyse, for a bracket with no number in it, is
  read. The two reports of known citations give 741, 8, 7, one and one, as
  `skbref.html` calls the matcher 724, 26, 7 and none, all as before. None of
  these documents cites by raised numbers: for those there are only the made-up
  ones of `test-numbers.js`.
- **The copy.** 25 documents of 2 to 60 MB, 4,338 citations of 1,243 works, of
  which 3,076 were written: each copy passed the page's own check; `docx_read.py`,
  which shares nothing with the page, read every paragraph of the text and the
  notes the same with the page's changes rejected and with them accepted; and
  the schemas of ISO/IEC 29500 (transitional), with ids, relationships, content
  types and the marks of comments looked at beside them, find nothing in any
  copy that is not in its original.
- **Every document at hand.** All 128 Word documents of up to 45 MB on one
  computer (167,000 paragraphs, 2,876 references), with the small library of
  these tests, so that most of what is found is left as text with a comment:
  none refused, no error, and every copy passed the page's check.
- **Speed.** Analysed in 0.5 to 2.4 s. The longest text there was, 99,000
  paragraphs and 937,000 runs in 119 MB of XML, takes 8 to 14 s to open, 10 to
  analyse, and 35 to write, check and save.

On 2027-01-02, when a citation came to be written so that Zotero's Refresh
prints it as it was typed, and the finder and the matcher had been gone through
for citations not found and links to the wrong work, on the 127 Word documents
with citations on one computer and the same library, the page before and after
side by side:

- **What Refresh prints.** Zotero's own engine, taken out of the program and run
  in an empty page with SKB's style for reports in English, was given each of
  the 1,460 citations that have a place or words in them: all 789 places and all
  955 pieces of text come out as they were typed. Of what the page before wrote,
  205 places such as "Figure 3-64" came out as a range, "figs 3–64", five
  "Table 7-11a" as "7–11 a" and nine two places run together, "8.3.29.2.2"; 595
  lost the comma before words such as "Equation C.12"; and in ten, such as "(A,
  cited in B)", the style could put the works the other way round.
- **What is found.** 10,489 references, before that 10,145: most of those new
  stand between slashes, as SKB's reports once had them. Every work of the
  library written out as a citation and read back: 14,623 of 14,855 come back
  with the same names and year, before that 14,589.
- **Links.** 5,670 references lead to an item without a question, before that
  5,563, and 42 that were two, "Smith 2013 #R-13-36", are one of them now. 56
  links, of 29 citations, are not made any more, but the item offered, and in
  one case another is linked: it has other authors than the citation, or another
  number of them, or the title in the reference list is another, or the name and
  the report number are of two works. All were looked at, and each of the 5,670 was held against its item:
  where names, year or title differ, it is by a slip, a shortened title or a
  translated one.
- **Accuracy.** Of the 758 references whose items are known, 744 lead to the
  right one unasked, 8 have it in a choice and one gets no item; five are the
  R-19-20 record. The page before that day, scored the same way: 743, 8, one
  and five, and one not found.
- **The copy.** 119 documents of up to 11 MB, 7,388 references, 3,460 citations
  written: each copy passed the page's own check, and `docx_read.py` read each of
  192,538 paragraphs the same with the page's changes rejected, and but for one
  with them accepted: there a line break inside a citation is a space in
  Zotero's. Of 66 copies the document, the notes and the comments were held
  against the schemas of ISO/IEC 29500, without what only later versions of Word
  know: nothing that is not in the original.
- **Safari's engine** finds and links the same in all 127 documents (its `jsc`,
  which needs no page), and the parts of both browser tests that can run there
  pass.
- **Speed.** Finding and matching in the three longest takes 9 % fewer
  instructions than before.

To hear what Zotero prints: `citeproc.js` and its locales are in
`Contents/Resources/app/omni.ja` of the program, a zip file, and a style is a
file in the folder `styles` beside the library. `new CSL.Engine(sys, style)` in
an empty page, and `processCitationCluster` with what
`ZFDocx.citationInstruction` gives. Neither is to be put in this repository.

To repeat the comparison of links: serve the page as committed beside the new
one, give both the same document and library, and compare the place, the label
and the item of every reference in `ZFPage.getState().run.parsed.groups`.

To repeat the accuracy check: take a `.docx` coded with Zotero, analyse it
with `ZFDocx.analyse(pkg, { recode: { zotero: true } })` so the fields read
as text, keep each field's paragraph, result offsets and `citationItems`,
and score the matcher's result for every reference inside a field against
that field's items (an item with the same year and a title that is the
other's or begins it counts as the same).
