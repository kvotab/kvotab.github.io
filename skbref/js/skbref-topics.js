/* ==========================================================================
   SKB REFERENCE CHECKER — topics

   What the (i) beside a section, a setting or a tab's toolbar says, and the
   Help tab it leads on to: the list of its sections, and the way to one of
   them. kvot-info.js shows the topics and says what one is made of; the
   Help's own text is in the page's HTML.

   One of the skbref-*.js classic scripts, which share one global scope
   (README-skbref.md has the load order).
   ========================================================================== */
'use strict';

/* A topic's last line, to a section of the Help by its id. */
const helpAt = (label, id) => ({ label, id });

/* The choices of a <select>, the one chosen marked: about says of each value
   what it does. */
function choicesOf(id, about) {
  const select = $(id);
  return [...select.options].map(option => [option.textContent.replace(/:.*/, ''), about[option.value] || '', option.value === select.value]);
}

const INFO_TOPICS = {
  'sec:report': {
    kicker: 'Section', title: 'Report',
    lead: 'The report that is checked. It is read here, in the browser, and is neither changed nor sent anywhere.',
    facts: [['Files', '.docx and .pdf'], ['Largest', kvotFormatBytes(KVOT_FILE_SIZE_LIMITS.document)]],
    sections: [
      { heading: 'Word or PDF', text: 'A Word file says more than a PDF of it: hard spaces, tables, footnotes and Zotero’s fields. Check the Word file if you have it.' },
      { heading: 'After a correction', text: 'Save the report in Word and press **Read again**. In Chrome and Edge the page reads the file from where it lies; other browsers ask you to choose it again. The Overview then says what is solved and what is new.' },
      { heading: 'Closing it', text: '**Close the report** takes it off the page. What you ticked off is remembered, and there again the next time the report is read.' }
    ],
    more: helpAt('What is read of a file', 'help-files')
  },

  'set:language': () => ({
    kicker: 'Report', title: 'The language of the report',
    lead: 'What the report as a whole is written in. It decides how its citations and its reference list are to look: “and” or “och”, “pp” or “s”, “In Swedish” or “På svenska”.',
    facts: analysis ? [['Found', languageName(calculateDocumentLanguage(analysis.all).language)]] : [],
    sections: [
      { choices: choicesOf('report-language', { auto: 'As Word marks the text, and by its words where Word says nothing.', en: 'Whatever the text is marked as.', sv: 'Whatever the text is marked as.' }) },
      { heading: 'The language of a paragraph', text: 'Rules for English or for Swedish text are still used by each paragraph’s own language, so a Swedish summary in an English report is read as Swedish.' }
    ],
    more: helpAt('What is read of a file', 'help-files')
  }),

  'sec:zotero': {
    kicker: 'Section', title: 'Zotero library',
    lead: 'Where the entries of the list, and the sources missing from it, are looked for when you press **Check** on the Citations or the Reference list tab.',
    sections: [
      { heading: 'What it is good for', list: [
        'To see whether an entry agrees with the library: its year, its authors and its title.',
        'To find what a source that is missing from the list should look like there, and copy it, written as SKB’s guide has it.'
      ] },
      { heading: 'What is sent', text: 'A library on the web is sent the names, the year, the title or the report number of what is looked for, and nothing else of the report. With Zotero’s file, nothing is sent.' },
      { heading: 'Kept for the next visit', text: 'The library chosen and how close a fit must be. Never a key, a user name or a password.' }
    ],
    more: helpAt('Looking references up in Zotero', 'help-zotero')
  },

  'set:source': () => ({
    kicker: 'Zotero library', title: 'Where the items are',
    lead: 'The library that is searched. A change is in use at once, and what was found in another library is let go.',
    sections: [{ choices: choicesOf('zotero-source-type', {
      'public-group': 'Open to anyone. It is asked over the web, a few searches for each reference.',
      sqlite: 'The file Zotero keeps on your computer, read by the page. The fastest: the whole library is there at once, and nothing is sent.',
      'web-group': 'By its number, which is in the group’s address on zotero.org. A group that is not public needs an API key too.',
      'web-user': 'By your user ID, which zotero.org shows under Settings, Security, and with an API key.',
      local: 'Zotero itself, while it runs. The browser may ask whether the page is to be let through; **Ask for access** tries it.',
      custom: 'A server that answers as Zotero’s does.'
    }) }],
    more: helpAt('Looking references up in Zotero', 'help-zotero')
  }),

  'set:level': () => ({
    kicker: 'Zotero library', title: 'How close a fit must be',
    lead: 'How alike the names have to be before an item counts as the one looked for, and how far ahead of the next one it has to be.',
    sections: [
      { choices: choicesOf('zotero-match-level', {
        lenient: 'Takes a name written another way, Smyth for Smith, when no other item comes near.',
        balanced: 'Right for most lists. Such a name is shown as possible instead.',
        strict: 'Says **Choose** as soon as two items are near each other: for a library with many of the same name.'
      }) },
      { heading: 'The title counts too', text: 'For an entry of the list, an item with another title is not taken, however well the name and the year fit.' }
    ],
    more: helpAt('Looking references up in Zotero', 'help-zotero')
  }),

  'set:year': () => ({
    kicker: 'Zotero library', title: 'Items from another year',
    lead: 'Where no item of the right year fits the authors, one from this near is shown as **Year differs**. It never counts as matched.',
    sections: [{ choices: choicesOf('zotero-year-tolerance', {
      0: 'Only the year itself.',
      1: 'A year either way: a report dated by when it was written in one place and by when it came out in the other.',
      2: 'Two years either way.'
    }) }],
    more: helpAt('Looking references up in Zotero', 'help-zotero')
  }),

  'set:auth': () => ({
    kicker: 'Zotero library', title: 'Signing in',
    lead: 'What the library asks for before it answers. A public one asks for nothing.',
    sections: [
      { choices: choicesOf('zotero-auth-type', {
        none: 'For SKB’s group and other public ones.',
        'api-key': 'Made on zotero.org under Settings, Security, New Private Key. Reading is all it has to allow.',
        basic: 'For a server of your own that asks for them. zotero.org does not.'
      }) },
      { heading: 'Not kept', text: 'The key, the name and the password are sent to the library with each search, and are gone when the page is closed.' }
    ],
    more: helpAt('What is sent, and what is kept', 'help-private')
  }),

  'sec:checks': () => ({
    kicker: 'Section', title: 'What is checked',
    lead: 'What is looked at beside the text itself, and which rules are used. A change checks the open report again.',
    sections: [
      { heading: 'One finding for a table', text: 'A table of numbers often breaks a rule in every row. Ticked, the first cell has the finding and it says how many more there are; unticked, every cell has one. It goes for the rules about numbers, units and typography.' },
      { heading: 'Word’s comments too', text: 'Ticked, what reviewers have written in comments is checked like the rest. That is seldom wanted, since a comment is no part of the report.' },
      { heading: 'Rules', text: [`${[...ruleCatalogue().values()].filter(rule => ruleIsOn(rule.rule)).length.toLocaleString('en')} rules are in use. **Every rule, one by one** lists them, with the guide each is from, to be switched off or on.`] }
    ],
    more: helpAt('The rules', 'help-rules')
  }),

  'sec:packs': {
    kicker: 'What is checked', title: 'Rule packs',
    lead: 'Rules about terminology that belong to a project and not to the guides, a file for each project.',
    sections: [
      { heading: 'The one that is built in', text: 'Terms and turns of phrase to look at twice in SKB’s safety assessments. Many of its notes are in Swedish. Untick it for a report of another kind.' },
      { heading: 'Opening one', text: '**Open a rule pack…**, or drop its .json file on the page. It is remembered. A pack of the same name takes the place of the one before.' },
      { heading: 'Making one', text: 'Write rules of your own on the Rules tab, and save **The rules in use** under Export.' }
    ],
    more: helpAt('Rule packs', 'help-packs')
  },

  'sec:styles': {
    kicker: 'Section', title: 'SKB styles for Zotero',
    lead: 'Two citation styles by which Zotero writes the citations and the reference list as SKB’s reference guide has them.',
    sections: [{ heading: 'To use one', list: [
      'Save the one for the report’s language.',
      'In Zotero’s settings, open Cite, then Styles, press + and pick the file.',
      'In Word, on the Zotero tab, choose it under Document Preferences.'
    ] }],
    more: helpAt('SKB’s styles for Zotero', 'help-styles')
  },

  exports: () => ({
    kicker: 'Export', title: 'What can be saved',
    lead: 'All of it is made here in the browser, from what is on the page now.',
    sections: [{ choices: [
      ['Word copy with comments', 'The report with each finding as a comment at its words, for whoever is to correct it. Not for a PDF.'],
      ['Excel workbook', 'The findings, the sources and the list, a sheet each: to sort, and to share out.'],
      ['Web page', 'The whole result in one file, to read or to print.'],
      ['Rule summary', 'A row for each rule, as CSV.'],
      ['The rules in use', 'A rule pack: with it a colleague checks by the same rules as you.']
    ] }],
    more: helpAt('A Word copy with comments', 'help-word')
  }),

  'tab:findings': {
    kicker: 'Tab', title: 'Findings',
    lead: 'The rules the report breaks at the left, and the places that break the chosen one at the right.',
    sections: [
      { choices: Object.values(LEVELS).map(({ label, about }) => [label, about]) },
      { heading: 'Tick off', text: 'For what is corrected, and for what is right as it stands. It stays ticked off when the report is read again, until its words change.' },
      { heading: 'Copy the words', text: 'For Word’s search: the words found, with enough of those around them to be the only ones of their kind in the report.' },
      { heading: 'By the keyboard', text: '`N` and `P` go to the next and the one before, `D` ticks off, `O` shows the place in the document, `C` copies the words and `/` goes to the search.' }
    ],
    more: helpAt('The findings', 'help-findings')
  },

  'tab:citations': {
    kicker: 'Tab', title: 'Citations',
    lead: 'Every source the text cites, once, with the places it is cited at and what the reference list has for it.',
    sections: [
      { choices: [
        [SOURCE_STATES.listed.label, 'Name, year and letter agree with an entry.'],
        [SOURCE_STATES.otherwise.label, 'The year agrees and the name nearly does, or only one of them has a letter after the year. One of the two is to be put right.'],
        [SOURCE_STATES.orphan.label, 'With the nearest entry, where there is one.'],
        [SOURCE_STATES.given.label, 'A personal communication, an internal document given in full, or a source read about in another. It needs no entry.'],
        [SOURCE_STATES.unknown.label, 'The file has no reference list, as when it is one chapter of a report.']
      ] },
      { heading: 'In Zotero', text: '**Check** looks in the Zotero library for a source that the list does not have. Those that are found there can be copied together, written as SKB’s guide has a reference.' }
    ],
    more: helpAt('Citations', 'help-citations')
  },

  'tab:list': {
    kicker: 'Tab', title: 'Reference list',
    lead: 'The entries of the report’s list, with how each is cited, at how many places, and what was found in it.',
    sections: [
      { heading: 'Copy the list in order', text: 'Copies every entry in the order the guide gives, the author and the year in bold, to paste over the list in Word.' },
      { heading: 'In Zotero', text: '**Check** compares an entry with the Zotero library, and the button over the table every entry. **Details** shows the item that fits, or those to choose between, written as SKB’s guide has a reference.' }
    ],
    more: helpAt('The reference list', 'help-list-tab')
  },

  'tab:document': {
    kicker: 'Tab', title: 'Document',
    lead: 'The report’s text with what was found marked in it. Press a mark to see what it stands for.',
    sections: [
      { heading: 'What is marked', text: 'The field over the text chooses: everything, one weight, one kind, or the citations, coloured by whether the list has them.' },
      { heading: 'Going through it', text: 'The arrows by the field, or `N` and `P`, go from mark to mark, and `D` ticks off the one that is open.' }
    ],
    more: helpAt('The document', 'help-document')
  },

  'tab:rules': {
    kicker: 'Tab', title: 'Rules',
    lead: 'Every rule the page has, with the guide it comes from and how often the open report breaks it.',
    sections: [
      { heading: 'Switching off', text: 'Untick a rule, or the box beside a heading for all under it. It is remembered, and goes for every report. **All as they come** puts them all back.' },
      { heading: 'A rule of your own', text: '**New rule…** looks for a word or an expression, and says what you want said about it. It shows as you type where the open report has it.' }
    ],
    more: helpAt('Rules of your own', 'help-own')
  }
};

/* ── The Help ─────────────────────────────────────────────────────────────── */

/* The Help, at one of its sections where an id is given. */
function showHelp(id = '') {
  showTab('help');
  const heading = id && $(id);
  if (!heading) return;
  heading.scrollIntoView({ block: 'start' });
  heading.focus({ preventScroll: true });
}

/* The list of the sections, made of their headings, and the one being read
   marked in it. */
function buildHelpList() {
  const text = $('help-text'), list = $('help-list'), headings = [...text.querySelectorAll('h3[id]')];
  for (const heading of headings) heading.tabIndex = -1;
  list.innerHTML = headings.map(heading => `<a href="#${heading.id}">${escHtml(heading.textContent)}</a>`).join('');
  const mark = () => {
    const top = text.getBoundingClientRect().top + 40, atEnd = text.scrollTop + text.clientHeight >= text.scrollHeight - 2;
    const read = atEnd && text.scrollTop ? headings.at(-1) : headings.findLast(heading => heading.getBoundingClientRect().top <= top) || headings[0];
    for (const link of list.children) if (link.hash === `#${read.id}`) link.setAttribute('aria-current', 'true'); else link.removeAttribute('aria-current');
  };
  text.addEventListener('scroll', mark, { passive: true });
  VIEWS.help = mark;
  $('help').addEventListener('click', event => {
    const link = event.target.closest('a[href^="#help-"]');
    if (!link) return;
    event.preventDefault();
    history.replaceState(null, '', link.hash);
    showHelp(link.hash.slice(1));
  });
  /* An address that ends in a section's name opens the page on it. */
  const follow = () => { if (/^#help-/.test(location.hash)) showHelp(location.hash.slice(1)); };
  window.addEventListener('hashchange', follow);
  follow();
}
