/* ==========================================================================
   ZOTERIFY.HTML, THE PAGE: WHAT THE (i) PANELS SAY

   A topic for the (i) beside each section, setting and tab, shown by
   kvot-info.js, which says what a topic is made of: what the thing is, what
   its choices do, when to change it, and where the Help says more. A topic
   that is a function is read each time its panel opens, so it marks the
   current choice; KvotInfo.refresh() redraws an open one when a setting
   changes. Inline markup: `code` and **bold**.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // zoterify-ui-core.js
    $, LEVEL_NAMES, NAMES_MAX, NUMBER_STYLES, state, plural,
  } = ui;

  const more = (label, id) => ({ label, id });
  const ticked = (id) => $(id).checked;
  const LATER = 'A change takes effect at the next Analyse. Your decisions stay.';
  const ON_SAVE = 'These settings apply when you save, without a new analysis.';

  const TOPICS = {
    'sec:doc': {
      kicker: 'Section', title: 'Word document',
      lead: 'The document whose citations are plain text. It is read here, in the browser, and never changed: saving gives you a copy.',
      facts: [['Files', '.docx, .docm'], ['Largest', kvotFormatBytes(KVOT_FILE_SIZE_LIMITS.document)]],
      sections: [
        { heading: 'What is read', list: [
          'The body text with its tables, the footnotes and the endnotes.',
          'Text boxes, headers and footers are read as well, but not changed: the citations found there are listed under Reference list and Saved, and stay text.',
          'The text as it reads with every tracked change accepted: deleted text is left out, inserted text counts. Other people’s revisions stay in the document as they are.',
        ] },
        { heading: 'The box', text: 'How many paragraphs the document has, in the text and in notes; how many tracked changes it already holds and whether Track Changes is on; and how many citations are already Zotero, EndNote or Mendeley fields.' },
        { heading: 'After an edit in Word', text: 'In Chrome and Edge, **Read it again** reads the file from the disk as it is now and analyses it, and the box says when the file has changed since it was read. Save it in Word first. Other browsers give a page no way back to a file: open it anew.' },
        { heading: 'Keep in mind', list: [
          'A .doc, .odt, .rtf or PDF cannot be read: save it as .docx in Word first. A document protected with a password is opened in Word and saved without it.',
          'What a file is, its content decides and not its name. When it cannot be used, the line under the buttons says why and what to do, and what was open stays open.',
          'The document and the library can be dropped anywhere on the page, together or one by one.',
          'The decisions you make are the document’s. They are there again at its next analysis, and can be used in another version of it.',
        ] },
      ],
      more: more('Working through a document', 'help-working'),
    },

    'sec:db': {
      kicker: 'Section', title: 'Zotero library',
      lead: 'Your Zotero database, read here with sql.js, SQLite compiled for the browser. The page only reads it: zotero.sqlite is not changed, and Zotero may stay open.',
      facts: [['Files', 'zotero.sqlite, and zotero.sqlite-wal'], ['On a Mac or Linux', '`~/Zotero`'], ['On Windows', '`C:\\Users\\you\\Zotero`'], ['Largest', kvotFormatBytes(KVOT_FILE_SIZE_LIMITS.dataset)]],
      sections: [
        { heading: 'Where it is', text: 'In Zotero’s data directory. If it is not in the usual place, Zotero → Settings → Advanced → Files and Folders → Show Data Directory opens the folder.' },
        { heading: 'The folder, or the files', list: [
          '**Open the Zotero folder** — in Chrome and Edge — or drop the folder on the page in any browser: the two files are found in it, and nothing else of it is read.',
          '**Open the file** — pick zotero.sqlite and, if it is there, zotero.sqlite-wal; both in one go, or one after the other in either order.',
        ] },
        { heading: 'The -wal file', text: [
          'While Zotero runs, its newest changes wait in `zotero.sqlite-wal`, and reach zotero.sqlite only now and then. The page replays those changes, checking each page of them, and reads the library as Zotero shows it.',
          'Without it, items added or changed since Zotero last copied its changes into zotero.sqlite are missing or out of date. The box says so.',
        ] },
        { heading: 'After a change in Zotero', text: '**Read it again** reads the folder as it is now and analyses the document anew: a work you added is then matched, or offered. It is there when the folder was opened in Chrome or Edge; the box says when the library has changed since it was read.' },
        { heading: 'A backup', text: 'Files such as `zotero.sqlite.bak` and `zotero.sqlite.1.bak` are copies that Zotero keeps beside the library. They can be opened when there is nothing else, and have nothing newer than their date.' },
        { heading: 'What is read', list: [
          'Every item of My Library and of the group libraries: its creators, year, title and report number, and the data a Zotero citation carries.',
          'Left out: attachments, notes, annotations, items in the bin and feed items.',
        ] },
      ],
      more: more('Working through a document', 'help-working'),
    },

    'set:scope': () => {
      const sel = $('zfScope');
      const v = sel.value;
      const chosen = sel.selectedOptions[0];
      return {
        kicker: 'Zotero library', title: 'Look for items in',
        lead: 'The items each reference is matched against, and those the search in a card looks through.',
        facts: state.db && state.db.sqldb && chosen ? [['Chosen', chosen.textContent]] : [],
        sections: [
          { choices: [
            ['All libraries', 'Every item of My Library and of every group library in the database. The default.', v === ''],
            ['One library', 'My Library alone, or one group library. Offered when the database has more than one.', v.startsWith('lib:')],
            ['A collection', 'The items filed in it and in all its subcollections. The number after a collection counts only what is filed in it directly.', v.startsWith('col:')],
          ] },
          { heading: 'When to narrow it', text: 'A project’s collection leaves out namesakes the document does not cite, so there are fewer choices to make. But an item outside it is neither matched nor offered, and the search does not find it: a reference to it comes out as not found, also one you had linked to it.' },
          { heading: 'Keep in mind', list: [LATER, 'It stays when the same library is read again. It is not kept for the next visit: that begins at All libraries.'] },
        ],
        more: more('When something goes wrong', 'help-trouble'),
      };
    },

    'set:prefer': () => {
      const chosen = $('zfPrefer').value;
      return {
        kicker: 'Zotero library', title: 'A work that is in several is taken from',
        lead: 'What is done with a work that both My Library and a group’s library have, or two groups’: the same work, held twice.',
        facts: [['Chosen', chosen || 'Ask me'], ['Default', 'Ask me']],
        sections: [
          { choices: [
            ['Ask me', 'The items are offered side by side, and you choose for each work.', !chosen],
            ['A library', 'Its item is linked at once, and Resolved says that the link rests on this. **Unlink** there offers the others.', !!chosen],
          ] },
          { heading: 'Which one matters', text: 'Zotero in Word follows a citation to the item it was made from. A document that several people work on should cite the group’s items: they are there for everyone in the group, while those of My Library are there only for you.' },
          { heading: 'Keep in mind', list: ['It decides between items that are the same work by title and year. Two works that only fit equally well are always a choice for you.', LATER] },
        ],
        more: more('What is written', 'help-written'),
      };
    },

    'sec:match': {
      kicker: 'Section', title: 'Matching',
      lead: 'How close an item must come before it is linked to a reference without asking you, and how far off its year may be for it to be offered.',
      sections: [
        { heading: 'How a reference is scored', list: [
          '**Name** — the cited authors against the item’s creators, by Jaro–Winkler similarity of the names with accents folded: “Öhman” and “Ohman” are one name. A second cited author is compared with the second creator. An initial written with the name is compared with the given name.',
          '**What a link asks for** — the same names, or a slip of one letter, “Petterson” for “Pettersson”; and as many of them as the item has, or three at least for “et al.” An item by Berg is not linked to “Berglund 2009”, nor one by Jones and Marsh to “Jones et al. 2018”: these are offered among the possible matches. The title in the reference list can settle it.',
          '**Year** — the cited year against the item’s.',
        ] },
        { heading: 'The title in the reference list', text: [
          'When the document’s list has the entry a citation points to, how much of the item’s title is in it is looked at too. A title found there settles a choice between namesakes.',
          'An item whose title is another than the entry’s is not linked, however well the name and the year fit: it is by a namesake, or another work of the same year. The entry’s title is then looked for in the whole library, and an item that has it under another name or year is offered.',
          'Without a reference list, or an entry in it, a link rests on the name and the year alone. The Resolved tab says which those are.',
        ] },
        { heading: 'Several works that fit', text: 'When the list has more than one work a citation may mean — “Öhman et al. 2014” with two such entries — the co-authors decide; when they cannot, the works are offered and none is linked.' },
        { text: 'Only the items whose first creator begins with the same letter as the first cited name are scored, those whose name the cited one abbreviates (“IPCC”), and those found by their title.' },
        { heading: 'Found by number, not by name', text: 'A report number (“SKB TR-11-01”) or a designation (“SSMFS 2008:37”) is looked up in the items’ numbers and titles, whatever is set here. A work cited by a number that no item carries is never linked. Offered for it are an item of the same name and year that has no number, and one with the title that its entry in the reference list gives.' },
        { text: LATER },
      ],
      more: more('Working through a document, step 2', 'help-analyse'),
    },

    'set:level': () => {
      const L = ZFMatch.LEVELS;
      const at = LEVEL_NAMES[Number($('zfLevel').value)] || 'balanced';
      const row = (name) => [name[0].toUpperCase() + name.slice(1), `fit ${L[name].name.toFixed(2)} · ahead ${L[name].margin.toFixed(2)}`];
      return {
        kicker: 'Matching', title: 'How close a fit must be',
        lead: 'The least name similarity at which an item fits a reference (fit), and how far the best item must be ahead of the next to be linked without asking (ahead).',
        facts: [...LEVEL_NAMES.map(row), ['Default', 'balanced']],
        sections: [
          { choices: [
            ['Lenient', 'Links more on its own and asks less. It takes a name written another way, “Smyth” for “Smith”, and a work with more or fewer authors than are named, when no other item comes near.', at === 'lenient'],
            ['Balanced', 'Right for most documents. Such works are offered among the possible matches instead.', at === 'balanced'],
            ['Strict', 'Asks whenever two items are near: for a library with many similar names, when you would rather decide yourself.', at === 'strict'],
          ] },
          { heading: 'What the numbers mean', text: [
            'One cited name against an item with one creator: “Smith” and “Smyth” come to 0.89, “Nilsson” and “Nilson” to 0.97. A name that is not the same counts as a fit only when it is a slip: a letter more, less or another, or two that changed places. Two letters apart, “Andersson” and “Andersen”, they are two names, however alike; and so they are when the library has somebody called what is cited.',
            'An item that fits and has the cited year is linked when it is the only one, when it is ahead of the next by the margin, or when its title is in the reference-list entry and the other’s is not; otherwise the items that fit nearly as well are offered for you to choose. With no such item, one within the year tolerance is offered to confirm, and failing that, items up to 0.06 short of a fit, whatever their year, as possible matches. A title in the reference list that is not the item’s comes before all of it: such an item is not linked.',
          ] },
        ],
        more: more('Working through a document, step 2', 'help-analyse'),
      };
    },

    'set:yearTolerance': () => {
      const tol = Number($('zfYearTolerance').value);
      return {
        kicker: 'Matching', title: 'Offer items whose year is off by',
        lead: 'When no item of the cited year fits the authors, an item this many years away is offered under “The year differs”, for you to confirm. It is never linked without asking.',
        facts: [['Default', '1 year']],
        sections: [
          { choices: [
            ['nothing', 'Only the cited year. An item of another year whose authors fit still comes up, among the possible matches.', tol === 0],
            ['1 year', 'A year either way: a work cited by the year it was written and held in the library by the year it came out, or the other way round.', tol === 1],
            ['2 years', 'Two years either way.', tol === 2],
          ] },
          { heading: 'Years that are not numbers', list: [
            '“n.d.”, “u.å.” and “o.J.” fit an item without a date.',
            '“in press”, “forthcoming”, “unpublished”, “i tryck” and the like fit an item without a date, or one dated from two years ago on.',
          ] },
          { heading: 'Also', text: 'The report number at the end of a reference-list entry (“SKB, 2011. … SKB TR-11-01, …”) is taken only for an item whose creators fit the entry and whose year is this close to it.' },
        ],
        more: more('Working through a document, step 2', 'help-analyse'),
      };
    },

    'set:numbers': () => {
      const v = $('zfNumbers').value;
      const { run } = state;
      const n = run ? run.parsed.refs.filter((ref) => ref.num !== null).length : 0;
      return {
        kicker: 'Matching', title: 'Numbered citations',
        lead: 'How numbers cite in this document. A number is a citation when it leads to an entry of the document’s numbered reference list.',
        facts: [...(run ? [['In this document', n ? `${NUMBER_STYLES[run.style]}: ${plural(n, 'reference')}` : 'no number read as a citation']] : []), ['Default', 'found out']],
        sections: [
          { choices: [
            ['Found out from the document', 'The way whose numbers lead to most entries of the list. Square brackets are taken unless another way clearly has more.', v === 'auto'],
            ['[3] in square brackets', '“[3]”, “[1, 4–6]”, “[3, p. 12]”.', v === 'square'],
            ['Raised numbers', '“as shown before³”, “in both.²,⁵”: typed as raised characters, or numbers in raised type.', v === 'raised'],
            ['(3) in round brackets', '“(3)”, “(1, 4–6)”.', v === 'round'],
            ['None', 'No number is taken for a citation. Citations by author and year are found as always.', v === 'none'],
          ] },
          { heading: 'What is told apart', text: 'Powers, units and isotopes, “10³”, “5 m²”, “¹⁴C”; the marks of notes under a table; the numbers of equations, tables and points, “Eq. (3)”; and counts, “ten (10)”. What could be either is put aside under Not citations.' },
          { heading: 'Under the setting', text: 'After an analysis it says which way the document has, and whether numbers written in another way lead to entries of the list too. If those are citations, choose that way.' },
          { text: LATER },
        ],
        more: more('Numbers that cite', 'help-numbers'),
      };
    },

    'sec:names': {
      kicker: 'Section', title: 'Abbreviated names',
      lead: 'SKB’s reports cite some works by a name instead of an author and year — “the Data report”, “(Main report, Section 6.1)” — and list them under “References with abbreviated names”. A name has no author or year to match by, so this list says which work each one stands for.',
      sections: [
        { heading: 'What a listed name becomes', list: [
          'In a parenthesis, “(Data report, Section 6.1)”, a reference like any other, with its locator.',
          'In running text, “as the **Data report** shows”, a citation of its own: the name itself.',
          'Either way the citation keeps the name as its text. No citation style prints the name, so the citation is marked for Zotero to leave its text as written; the work still goes into the bibliography.',
        ] },
        { heading: 'In running text', text: 'SKB writes the names in bold. A name in bold is taken when it begins as listed; one not in bold only when it is written exactly as listed and stands inside a sentence: not at the start of a line, where it may begin a title, nor after a qualifier such as “SR-Site”, which makes it another work’s name. A name in a heading, in a table of contents or alone on its line is never taken.' },
        { heading: 'The document’s own list', text: 'A name entered under the document’s “References with abbreviated names” is found in a parenthesis without this list, but in running text only when it is listed here. After an analysis, **Add them** under the box copies the names not listed yet.' },
      ],
      more: more('Abbreviated names', 'help-names'),
    },

    'set:names': () => {
      const read = ZFParse.readNameList($('zfNames').value);
      return {
        kicker: 'Abbreviated names', title: 'Names and the works they stand for',
        lead: 'One per line: the name as it stands in the text, a colon or a tab, and the work it stands for — “Data report: SKB TR-10-52”.',
        facts: [['Names read', read.names.length.toLocaleString('en')], ['Lines not read', read.problems.length ? read.problems.length.toLocaleString('en') : 'none'], ['Longest list', `${NAMES_MAX.toLocaleString('en')} characters`]],
        sections: [
          { heading: 'The work, after the colon', list: [
            '`SKB TR-10-52` — an SKB report number, found in the items’ Report Number. Without “SKB”, `TR-10-52` is SKB’s report of that number if the library has it, otherwise any organisation’s.',
            '`SSMFS 2008:37` — a designation, found in the items’ numbers and titles.',
            '`ABCD2345` — a Zotero item key, eight capitals and digits, or a link that ends in `items/ABCD2345`.',
            '`SKB 2010` — an author and year, matched as a citation would be. Several items of that author and year leave you a choice to make; a report number names one work.',
            'Anything else — words of the title: the items that have all of them.',
          ] },
          { heading: 'Also read', list: [
            'An entry pasted from “References with abbreviated names”, such as “Data report, 2010. Data report for the safety assessment SR-Site. SKB TR-10-52, …”: the name, and its report number or else its title and year.',
            'A line that begins with # is a note, and is skipped.',
          ] },
          { heading: 'Keep in mind', list: [
            'Under the box, each line as it was read, and each line that could not be, with the reason. A name listed twice: the first is used.',
            `The list is kept in this browser for your next visit, for any document. ${LATER}`,
          ] },
        ],
        more: more('Abbreviated names', 'help-names'),
      };
    },

    'set:boldNames': () => {
      const on = ticked('zfBoldNames');
      return {
        kicker: 'Abbreviated names', title: 'Write the names in bold',
        lead: 'Whether the name in a citation by abbreviated name is made bold when the document is saved, as SKB writes such names.',
        facts: [['Default', 'ticked']],
        sections: [
          { choices: [
            ['Ticked', 'Each name is made bold where it stands, and only the name: in “(Data report, Section 3)” the brackets and the section keep their formatting. The summary comment counts the names that were not in bold and now are.', on],
            ['Unticked', 'The names keep the formatting they had.', !on],
          ] },
          { text: 'It applies when you save; it changes nothing in the matching and needs no new analysis. With the changes tracked, rejecting one in Word takes the bold away with the citation.' },
        ],
        more: more('Citations by abbreviated name', 'help-names-kept'),
      };
    },

    'sec:fields': {
      kicker: 'Section', title: 'Citations that are already fields',
      lead: 'A document may already hold citations inserted by a reference manager: Word fields whose code names the works they cite. The box under Word document counts them.',
      sections: [
        { heading: 'Recognised', list: ['Zotero — `ADDIN ZOTERO_ITEM`', 'EndNote — `ADDIN EN.CITE`, with its `EN.CITE.DATA`', 'Mendeley — `ADDIN CSL_CITATION`'] },
        { heading: 'Left as they are', text: 'A citation field that is not converted is not read for citations, and a plain-text citation that runs into one is not replaced. A bibliography inserted by any of the three is never changed.' },
        { text: LATER },
      ],
      more: more('When a citation is not written', 'help-refused'),
    },

    'set:recodeOther': () => {
      const on = ticked('zfRecodeOther');
      return {
        kicker: 'Citations that are already fields', title: 'Convert EndNote and Mendeley citations to Zotero',
        lead: 'Whether citations inserted with EndNote or Mendeley become Zotero citations too.',
        facts: [['Default', 'ticked']],
        sections: [
          { choices: [
            ['Ticked', 'The text each such citation shows is read like plain text and matched. When every reference in it is resolved, the whole field is replaced by a Zotero citation, its hidden EndNote data with it.', on],
            ['Unticked', 'They are left as they are, and their text is not read.', !on],
          ] },
          { heading: 'Keep in mind', list: ['An EndNote or Mendeley bibliography in the document is not touched.', 'A citation field that runs over more than one paragraph is not converted.'] },
        ],
        more: more('When a citation is not written', 'help-refused'),
      };
    },

    'set:recodeZotero': () => {
      const on = ticked('zfRecodeZotero');
      return {
        kicker: 'Citations that are already fields', title: 'Match Zotero citations again as well',
        lead: 'Whether the Zotero citations already in the document are matched against your library again.',
        facts: [['Default', 'unticked']],
        sections: [{ choices: [
          ['Unticked', 'They are left as they are, and not read. The works they cite count as cited when the reference list is checked for entries nothing cites, and the Reference list tab lists them.', !on],
          ['Ticked', 'Their text is read like plain text and matched, and each one whose references are all resolved is replaced by a new Zotero citation: for a document whose citations point at the items of another library, a colleague’s say, to link them to yours.', on],
        ] }],
      };
    },

    'sec:track': {
      kicker: 'Section', title: 'Track changes',
      lead: 'Each conversion is written as an editor would write it with Track Changes on: the old text struck through and the Zotero citation inserted, both by the author named here. Everything else in the document, other people’s revisions included, is left as it was.',
      sections: [
        { heading: 'In Word', list: [
          'Review → Show Markup → Specific People shows the page’s changes alone.',
          'Rejecting them gives back the text exactly as it was; accepting them leaves ordinary Zotero citations.',
          '**Accept them before you press Refresh** in Zotero’s tab. Zotero turns Track Changes off while it edits citations, and tracked citations can confuse it.',
        ] },
        { text: ON_SAVE },
      ],
      more: more('Accept before you refresh', 'help-accept'),
    },

    'set:track': () => {
      const on = ticked('zfTrack');
      return {
        kicker: 'Track changes', title: 'Record every conversion as a tracked change',
        lead: 'Whether the page’s own changes carry revision marks.',
        facts: [['Default', 'ticked']],
        sections: [
          { choices: [
            ['Ticked', 'Each conversion is a tracked deletion of the old text and a tracked insertion of the Zotero citation, by the author named below. Each can be accepted or rejected in Word.', on],
            ['Unticked', 'The citations are written in place with no revision marks: there is nothing to accept, and nothing to reject. Your original file, which the page does not change, is then the way back.', !on],
          ] },
          { text: 'Whether Track Changes stays on for your own editing is the last setting of this section.' },
        ],
        more: more('Accept before you refresh', 'help-accept'),
      };
    },

    'set:author': {
      kicker: 'Track changes', title: 'Author of the changes and comments',
      lead: 'The name Word shows on the page’s tracked changes and comments.',
      facts: [['Default', 'Zoterify'], ['Longest', '80 characters']],
      sections: [{ list: [
        'It is added to the document’s list of people, and the comments carry its initials: Z for Zoterify.',
        'Keep Zoterify to pick the page’s changes out with Specific People in Word; put your own name to make them yours.',
        'Left empty, it is Zoterify. The box is greyed out when no change is tracked and no comment written, as nothing then carries a name.',
        'It applies when you save, without a new analysis.',
      ] }],
      more: more('Working through a document, step 4', 'help-review'),
    },

    'set:keepTracking': () => {
      const on = ticked('zfKeepTracking');
      return {
        kicker: 'Track changes', title: 'Leave Track Changes switched on in the saved document',
        lead: 'Word’s own switch, for the editing done after the page’s.',
        facts: [['Default', 'ticked']],
        sections: [
          { choices: [
            ['Ticked', 'Track Changes is on when the saved document opens, so the edits made in it are tracked as well.', on],
            ['Unticked', 'Track Changes is off in the saved document, even if it was on in the one you opened.', !on],
          ] },
          { text: 'Whether the page’s own changes are tracked is the first setting of this section. The box under Word document says whether Track Changes is on in the document you opened.' },
        ],
        more: more('Accept before you refresh', 'help-accept'),
      };
    },

    'sec:comments': {
      kicker: 'Section', title: 'Comments in the document',
      lead: 'Word comments that say what the page left as text and why, so that the reasons go with the document.',
      sections: [{ list: [
        'They are by the author named under Track changes, with its initials.',
        'They are not tracked changes: rejecting the page’s changes leaves them.',
        'Review → Delete → Delete All Comments in Document removes everyone’s. With Show Markup → Specific People set to the page’s author alone, Delete All Comments Shown removes only these.',
        'Comments already in the document are kept.',
        'A citation you left as text on purpose gets none.',
        ON_SAVE,
      ] }],
      more: more('Comments in the document', 'help-comments'),
    },

    'sec:keep': () => ({
      kicker: 'Section', title: 'For the next visit',
      lead: 'What this browser keeps so that a document can be taken up again: another day, with a changed library, or as its next version. It is kept in the browser’s own storage on this computer and nowhere else.',
      sections: [
        { heading: 'Your decisions', list: [
          'The item you chose or picked for a reference, or that it has none, is to stay text or is not a citation. Kept are the reference as the page names it (“Smith 2020”), and the item’s address, creators and title: nothing of the document’s text.',
          'They are kept under the document’s file name, for the latest 30 documents, and used at the next analysis of a document of that name when at least half of them are about references it has.',
          'For another document the page offers the decisions of the one that shares the most with it. Undo takes them back.',
          'That you have looked a link over is kept with them.',
        ] },
        { heading: 'The way to your files', text: 'In Chrome and Edge, where the document and the Zotero folder are — not the files themselves — so that a button opens them again. The browser asks before the page may read them.' },
        { choices: [
          ['Ticked', 'Both are kept. **See or forget…** lists them, and forgets one or all; what is open stays open.', ticked('zfKeep')],
          ['Unticked', 'Nothing is kept, and what was is forgotten. The decisions stay for as long as the page is open, and the browser asks before it closes a page with decisions that are kept nowhere.', !ticked('zfKeep')],
        ] },
        { heading: 'As a file', text: 'Export → Decisions saves them, with the list of abbreviated names, as `name_decisions.json`. **Open a file of decisions…**, or the file dropped on the page, brings them into another browser. What has been decided there already stays.' },
        { heading: 'Keep in mind', list: [
          'What you forget can be put back until the page is closed.',
          'Clearing the browser’s data for this site forgets everything. Safari does so by itself when a site has gone unvisited for a week, and a private window when it is closed.',
          'The settings and the list of abbreviated names are kept in any case.',
          'Where the browser cannot keep something, this section says so, and why. The page works all the same.',
        ] },
      ],
      more: more('Your decisions', 'help-keep'),
    }),

    'set:comment': () => {
      const on = ticked('zfComment');
      return {
        kicker: 'Comments in the document', title: 'Comment on each citation left as text',
        lead: 'A citation is left as text when a reference in it was not found or not decided, or when it cannot be replaced safely.',
        facts: [['Default', 'ticked']],
        sections: [
          { choices: [
            ['Ticked', 'Each one gets a comment over exactly its text saying why: which of its references were not found in the library, turned down, unlinked, left to choose or given a year not confirmed; that the others in it were matched, since a citation is converted only when all its references are; or what stopped the replacement, such as a footnote reference inside it.', on],
            ['Unticked', 'No comments on citations. The tab Saved still lists the places left as text, with the reasons.', !on],
          ] },
          { text: 'A citation in a footnote or an endnote gets its comment on the note’s mark in the body text; the comment begins “In the footnote marked here” (or endnote) and quotes the citation.' },
        ],
        more: more('Comments in the document', 'help-comments'),
      };
    },

    'set:summary': () => {
      const on = ticked('zfSummaryComment');
      return {
        kicker: 'Comments in the document', title: 'Add a summary comment at the start of the document',
        lead: 'One comment on the first paragraph that sums up the run.',
        facts: [['Default', 'ticked']],
        sections: [
          { heading: 'What it says', list: [
            'When, the database and the libraries or collection matched against, and the matching setting.',
            'How many references and citations were found, and how many were converted.',
            'How many citations were left as text and why, those by abbreviated name, and the Zotero citations left as they were.',
            'The reference-list entries nothing cites, and the works cited that are not in the list, the first ten of each.',
            'The citations in text boxes, headers and footers, which are not converted; and, with the changes tracked, to accept them before Refresh.',
          ] },
          { choices: [
            ['Ticked', 'Written at each save, by the author named under Track changes.', on],
            ['Unticked', 'No summary. The tabs Saved and Reference list, and Export → Report, say the same.', !on],
          ] },
        ],
        more: more('Comments in the document', 'help-comments'),
      };
    },

    'act:run': {
      kicker: 'Actions', title: 'Analyse, save, export',
      lead: 'The steps of a run. The line under the buttons says what happened and what to do next; the button to press next has the page’s colour.',
      sections: [
        { heading: 'Analyse', text: 'Reads the document, finds every citation and the reference list, and matches each reference against the library. It is ready once both files are open. Press it again after changing a matching setting or the list of names: your decisions stay.' },
        { heading: 'Save document', text: [
          'Writes the resolved citations into a copy of the document, `name_zotero.docx`; your original is not changed. A citation is written only when every reference in it is resolved.',
          'The copy is opened again and held against your document before you get it. The tab **Saved** says what was checked, what stayed text and why, and what is left to do in Word.',
          'Each save starts again from the document you opened, so you can decide more, change what applies on saving — Track changes, Comments, the bold — and save again.',
        ] },
        { heading: 'Export', list: [
          '**Save the document as…** — in Chrome and Edge: the same copy, in the folder and under the name you choose.',
          '**Report…** — the review as a page to print, save as a PDF or keep: the links and what they rest on, what is open, and how the text and the reference list agree.',
          '**Excel workbook** — a sheet each of the references, the places they stand and the reference list. **CSV** — a row for each place, and after them the entries nothing cites.',
          '**Decisions** — yours about this document, to go on with in another browser.',
          '**Copy the DOIs** — those of the works that are not in the library, for Zotero’s Add Item by Identifier, which fetches each work whole. The best way for the works that have one.',
          '**For Zotero** — `name_missing.json`: the same works, read from their entries in the reference list, as items that Zotero imports (File → Import → A file). Look them over there: authors have initials only, and what the page took for the title or the journal may need a correction.',
          '**Copy the entries** — the same entries as text, a line each.',
        ] },
        { text: 'After adding works in Zotero, read the library again: they are matched, or offered.' },
        { heading: 'From the keyboard', text: 'With Ctrl, or ⌘ on a Mac: `Enter` analyses, `S` saves, `Z` takes the last decision back and `Shift` `Z` makes it again.' },
      ],
      more: more('Working through a document', 'help-working'),
    },

    'pane:review': {
      kicker: 'Tab', title: 'To review',
      lead: 'The references that need a decision from you. Each is listed once, however often it is cited, and a decision holds for every place it stands.',
      sections: [
        { heading: 'The groups', list: [
          '**Choose the item** — more than one item fits equally well: the same authors twice in a year, say, or one work that the library has twice.',
          '**The year differs** — the authors fit an item of another year, within the tolerance set under Matching.',
          '**Possible matches** — only looser fits, of any year: a name nearly the same, or more or fewer authors than are named. Or an item with the title the reference list gives, under another name or year.',
          '**Not found** — nothing near, or you turned down what was offered or unlinked a match.',
        ] },
        { heading: 'The buttons over the list', text: 'Each group alone, with how many there are. Two more are shown only when pressed: **Left as text**, by you, and **Not citations**: what has the form of a citation and was not read as one — “(Windows 2019)”, “He (2019)”, a year still to come, a number no entry of the list is near — or that you said is not one. **It is a citation** puts it among the others.' },
        { heading: 'Each reference', list: [
          'The citation in its sentence, and where it stands: ¶ 12 is the twelfth paragraph of the body text, counting headings, empty paragraphs and table cells. A press on it shows the place in the document; “cited 3 times” lists them all.',
          'Its entry in the reference list; or, when it has none, the nearest entries, which show a year or a name written wrong.',
          'The items offered, each with where it was published, how it was found — by report number, designation, item key or words, or by its title in the reference list — and its fit in per cent. **Show in Zotero** selects the item in Zotero.',
          '**Use** takes an item; **None of these** moves the reference to Not found.',
          'The search: every word must be in an item’s creators, year, title or number; a report number is looked up whole.',
          '**Leave as text** — it is a citation, and is to stay as it is. **Not a citation** — it is left alone, wherever it stands.',
          '**Leave all as text**, over those not found, does it for all of them at once.',
        ] },
        { heading: 'From the keyboard', list: [
          '`↓` and `↑` go from card to card; `1`–`9` take the item with that figure, `0` none of them.',
          '`/` goes to the search, `↓` from there to what it finds, `Esc` back to the card.',
          '`T` leaves it as text, `X` says that it is no citation, `U` undoes the last decision.',
        ] },
        { heading: 'Undo and Redo', text: '**Undo** takes back the last decision, then the one before it; **Redo** makes it again. What was decided for several at once is one step. A single decision is taken back in its card, or under Resolved.' },
        { heading: 'The counts at the top', text: 'References are counted once each. The line under the bar counts citations: a citation is converted only when every reference in it is resolved. The number on the tab is what is left to go through.' },
      ],
      more: more('The keys', 'help-keys'),
    },

    'pane:doc': {
      kicker: 'Tab', title: 'Document',
      lead: 'The text of the document with every citation in it marked by where it stands: to read a citation where it is, and to see that nothing was missed or misread.',
      sections: [
        { heading: 'The marks', choices: [
          ['Resolved', 'Linked to an item. A save writes it when the other references in its citation are resolved too.'],
          ['To decide', 'Items are offered, and none is taken yet.'],
          ['Not found', 'No item, or you turned down what was offered.'],
          ['Left as text', 'By you.'],
          ['Not citations', 'What has the form of a citation and was not read as one, or that you said is not one.'],
        ] },
        { heading: 'Going through it', list: [
          'A press on a mark opens the reference under the paragraph, with all that To review has: the same buttons, and the same keys. `↓` and `↑` go on to the next reference in the text and to the one before.',
          'The numbers of a range, “[1–3]”, share a mark, which has the colour of the one with most left to do. Over the card is a button for each.',
          'The buttons over the text count each kind, every place a reference stands, and go to the next one after the open one.',
          '`Esc`, or a press on the mark again, closes it.',
        ] },
        { heading: 'What is shown', text: 'The text alone, without pictures or formatting, as it reads with every tracked change accepted; the notes after the body. In the reference list, the entries that nothing cites are marked.' },
      ],
      more: more('What is found', 'help-found'),
    },

    'pane:linked': {
      kicker: 'Tab', title: 'Resolved',
      lead: 'The references linked to a Zotero item, which a save writes. Each is listed once, with how often it is cited.',
      sections: [
        { heading: 'What a link rests on', choices: [
          ['name and year alone', 'The document has no reference list, or no entry for this citation: nothing says that the item is the work meant and not another of the same name and year. These are the links to look over.'],
          ['name and year; the title in the list differs', 'Part of the item’s title is in the entry, less than most of it: a title written another way, or another work.'],
          ['title in the reference list', 'The item’s title is in the entry.'],
          ['report number, designation, item key', 'It was found by that.'],
          ['the same work is in several libraries', 'It was taken from the one chosen for that under Zotero library.'],
          ['words of its title', 'Those your list of abbreviated names gives.'],
          ['your choice, your search', 'You took it.'],
        ] },
        { heading: 'Looking them over', list: [
          'Under each item stands the entry the document has for it, to compare.',
          'A tick under **Looked over** says that the link has been looked at and is right. **Mark all** does it for the links shown. A link you made yourself counts as looked over.',
          '**Show** lists one kind alone: those left to look over, those that rest on one thing, or several references that go to one item. Such a pair may be a year typed wrong, or two works of which the library has one.',
          'A press on a heading sorts by it, the next turns it round, and the third gives the order of the document back.',
        ] },
        { heading: 'Fit', text: 'How well the names fit, and the title when there is an entry, in per cent; empty for an item found by searching.' },
        { heading: 'Changing your mind', text: '**Unlink** a match that is wrong: the reference goes to To review, under Not found, with the other items that fit, and **Restore** brings the match back. **Undo** takes back a choice.' },
      ],
      more: more('Working through a document, step 3', 'help-look'),
    },

    'pane:all': {
      kicker: 'Tab', title: 'All citations',
      lead: 'Every reference the page found, in document order, one row for each place it stands.',
      sections: [
        { list: [
          '**Where** — ¶ and the number of the paragraph in the body text, counting headings and table cells; or footnote, endnote. A press shows the place in the document.',
          '**Reference** — as the page read it: authors and year, a report number, a designation, a number in brackets or an abbreviated name; “not in bold” marks a listed name found without bold.',
          '**State** — matched, chosen or picked by hand; choose, year differs or possible; not found, none of those or unlinked; left as text.',
          '**Zotero item** — the item it is linked to or, until then, the best one offered.',
        ] },
        { text: 'The filter wants every word, in any order, in a row’s place, reference, state or item. A press on a heading sorts by it. Export → CSV has the same rows, and the reference-list entries nothing cites.' },
      ],
      more: more('What is found', 'help-found'),
    },

    'pane:refs': {
      kicker: 'Tab', title: 'Reference list',
      lead: 'What the analysis made of the document’s reference list, and how the text and the list agree.',
      sections: [{ list: [
        '**The reference list** — where it begins and ends, how many entries were read, and how the text’s numbers lead to it, if it cites by numbers. Its paragraphs are not searched for citations; what comes after it, appendices say, is. A document may have several, and a citation is looked for in the next one after it first. When none is recognised, every paragraph is searched.',
        '**Cited, and not in the list** — the works the text cites that no entry fits, each with the entries nearest to it: a year or a name that differs between the two is often a slip in one of them.',
        '**Entries nothing cites** — the entries no citation points to. An entry named in running text, “the Data report”, counts as cited, and so does one whose first author and year a Zotero citation already in the document cites.',
        '**Cited, in the list, and not in the library** — the works to add in Zotero. Export makes a file of them to import, or copies their DOIs.',
        '**Zotero citations already in the document** — left as they are, each with the surname and year of every item it cites. None are listed when they are matched again, under Citations that are already fields.',
        '**In text boxes, headers and footers** — the citations found there, when there are any. They stay text.',
      ] },
      { text: 'The number on the tab is the works cited that are not in the list and the entries nothing cites, together.' }],
      more: more('The reference list', 'help-reflist'),
    },

    'pane:saved': {
      kicker: 'Tab', title: 'Saved',
      lead: 'What came of the last save: what was converted, what stayed text, what is left to do in Word, and what was checked.',
      sections: [
        { heading: 'What stayed text', text: 'Each place with the reason: a reference that is not resolved, that you left as text, or something in the text the page will not cut through, such as a footnote reference. A press on ¶ shows the place. Decide it there, and save again.' },
        { heading: 'After a change', text: 'The page says so when you have decided or set something since the save, and that it is not in the copy. **Save again** makes a new one from your original.' },
        { heading: 'What was checked', list: [
          'The copy was opened from its own bytes, as Word opens it, and read again.',
          'With the page’s changes rejected it is your document again; with them accepted it reads as before.',
          'Each new citation shows its text and has its items, and nothing else in the file has changed.',
        ] },
        { heading: 'If it does not pass', text: 'The copy is held back, and the tab says what is wrong with it. Your document is as it was. **Save it all the same** gives you the copy: look it over in Word before you use it.' },
        { text: 'The tab goes when another document or library is opened, or the document analysed anew. The copy you have is not touched by that.' },
      ],
      more: more('The check of the copy', 'help-check'),
    },
  };

  // What the files after this one use of it.
  Object.assign(ui, {
    TOPICS,
  });
}(ZFUi));
