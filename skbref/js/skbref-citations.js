/* ==========================================================================
   SKB REFERENCE CHECKER — citations

   Finding citations in the running text, telling a Zotero field from typed
   text, and cross-referencing citations against the reference list.

   One of the skbref-*.js classic scripts, which share one global scope; the
   four-space indent is deliberate (README-skbref.md says why).
   ========================================================================== */
'use strict';

    /*
      The patterns citations are found by, built from their parts once.
    */
    const CITATION_RE = (() => {
      const letter = String.raw`\p{L}\p{M}`;
      /* Not a span of years, "2002–2008", a month, "2010-05", the number of a
         regulation, "2008:37", a time to come, "3000 AD", or an amount. */
      const year = String.raw`(?:1[89]|20)\d{2}[a-zA-Z]?(?![${letter}\d]|:\d|\s?[-–—]\s?\d|\s*(?:%|‰|°|(?:AD|BC|BP|CE|[ef]\.?\s?Kr|[kmc]?m[23²³]?|mm|kg|[MGT]Wh?|years?|yrs?|days|år|dagar|samples|prover)(?![${letter}\d])))`;
      const undated = String.raw`(?:${UNDATED})(?![${letter}\d])`;
      /* The first of them with a capital where a sentence begins with it. */
      const particles = String.raw`(?:(?:[Vv]an|[Vv]on|[Dd]e|[Dd]el|[Dd]ella|der|den|[Dd]i|[Dd]a|[Dd]os|[Dd]u|[Ll]a|[Ll]e|[Aa]f)\s+)*`;
      const word = String.raw`\p{Lu}[${letter}'’\-]{0,40}`;
      const acronym = '[A-ZÅÄÖ]{2,}(?:[-/][A-ZÅÄÖ]{2,})*';
      const editor = String.raw`(?:\s*\(ed\))?`;
      const initials = String.raw`(?:\s+\p{Lu}(?:-\p{Lu})?){0,3}`;
      const and = '(?:and|och|&)';
      const etAl = String.raw`(?:et\.?\s*al\.?|m\.?\s?fl\.?|med\s+flera|${and}\s+(?:co-?workers|colleagues|others|medarbetare|medförfattare))`;

      /* One author as a citation in parentheses writes it: an organisation or
         a surname, perhaps "(ed)", perhaps initials. */
      const author = String.raw`(?:${acronym}|${particles}${word}(?:\s+${word})*)${editor}${initials}`;

      /* People in the sentence, one, two or the first of several. */
      const people = String.raw`(?:[UE]\.\s?[SKNU]\.\s+|(?:\p{Lu}\.[\s\-]?)+\s*(?!\p{Lu}{2}))?(?:${acronym}|${particles}${word})${initials}${editor}(?:,?\s+${etAl}|,?\s+${and}\s+${particles}${word}${initials})?`;

      return {
        /* A year by itself: not the end of "UHSD2025" and not the start of
           "SKBdoc 2082885". */
        year: new RegExp(String.raw`(?<![${letter}\d:/\-–—]|\d[.,])(?:${year}|${undated})`, 'gu'),
        yearHere: new RegExp(year, 'uy'),
        undatedHere: new RegExp(undated, 'uy'),
        /* What joins the years of one author: "1999, 2000 and 2003". */
        nextYear: /\s*(?:[,;]\s*(?:(?:and|och|&)\s+)?|(?:and|och|&)\s+)/uy,
        /* The b of "2003a, b" and the c of "2003a–c". */
        letterHere: /[a-z](?=\s*(?:[,;:)\]\-–—]|$|(?:and|och)\s|\.(?:\s*$|\s+\p{Lu})))/uy,
        lettersTo: /\s?[-–—]\s?([a-z])(?![\p{L}\p{M}\d])/uy,

        etAl: new RegExp(String.raw`,?\s+${etAl}$`, 'iu'),
        /* All of a citation's author text: et al., two authors, a list, or one. */
        authors: new RegExp(String.raw`^(?:${author},?\s+${etAl}|${author},?\s+${and}\s+${author}|${author}(?:\s*,\s*${author})+(?:,?\s+${etAl})?|${author})$`, 'u'),
        /* Kostial, Kargacin and Landeka: people, none of them an acronym. */
        listEndingWithAnd: new RegExp(String.raw`^(?!.*\p{Lu}{2})${particles}${word}${initials}(?:\s*,\s*${particles}${word}${initials})+\s*,?\s+${and}\s+${particles}${word}${initials}$`, 'u'),
        /* Ministry of Health and Welfare, Commission on Radiological Protection. */
        institution: new RegExp(String.raw`^(?:${word}\s+)*(?:Ministry|Department|Institute|University|College|Academy|Council|Commission|Committee|Board|Bureau|Office|Agency|Authority|Association|Society|Cent(?:re|er)|Survey|Federation|Organi[sz]ation|Union|Court|Laboratory|Service|Administration|Directorate|Foundation|Group|Institutet|Rådet|Nämnden|Myndigheten|Kommissionen|Departementet)\s+(?:of|on|for|för)\s+(?:the\s+)?${word}(?:\s*,?\s+(?:(?:and|och|of|for|on|för)\s+(?:the\s+)?)?${word})*$`, 'u'),

        /* What stands before "(2004)" in the sentence: people, Crawford,
           Vallery C, Öhman and Odén, R.D. Grolander et al.; the words back to
           the last punctuation mark, which may be introduced and end in an
           organisation's name; and three words or more in capitals, which are
           one by themselves, the World Health Organization. */
        peopleAtEnd: new RegExp(String.raw`(?:^|[^${letter}'’\-])(${people})(?:['’]s)?,?\s*$`, 'u'),
        wordsAtEnd: new RegExp(String.raw`(?:^|[^${letter}'’&\-\s]|(?<=\t))((?:[${letter}'’&\-]|[^\S\t])+(?:,?\s+${etAl})?),?\s*$`, 'u'),
        titleAtEnd: new RegExp(String.raw`(?:^|[^${letter}'’\-])((?:${word}\s+){2,}${word})\s*$`, 'u'),
        /* Alder et al. 2004 without parentheses, in a table or a caption. */
        withoutParentheses: new RegExp(String.raw`(?<![${letter}'’\-])(${people})(?:['’]s)?,?\s+(?=${year}|${undated})`, 'gu'),

        /* SSMFS (2008:37), SSMFS 2008:37. */
        designations: [
          new RegExp(String.raw`\b(${DESIGNATION_PREFIX})\s*\(\s*(${DESIGNATION_NUMBER})\s*\)`, 'gu'),
          new RegExp(String.raw`\b(${DESIGNATION_PREFIX})\s+(${DESIGNATION_NUMBER})(?=$|[^\d])`, 'gu')
        ],
        skbYear: new RegExp(String.raw`\bSKB,?\s+(?=${year})`, 'gu'),
        /* SKB (TR-11-01), SKB TR-11-01, and TR-11-01 without SKB before it,
           which is the same report. */
        skbReport: [
          new RegExp(String.raw`\bSKB\s*\(\s*(${SKB_REPORT_NUMBER})\s*\)`, 'gi'),
          new RegExp(String.raw`\bSKB\s+(${SKB_REPORT_NUMBER})`, 'gi'),
          /(?<![\p{L}\d-]|SKB\s|SKB\s\(|SKB\s[Rr]eport\s)((?:TR|IPR|R|P|TM)-\d{2}-\d{2,3})(?![\d-])/gu
        ],
        skbdoc: SKBDOC_NUMBER,
        /* [3], [3, 7], [3-5] in a text whose dashes are hyphens. Four
           digits in brackets are a year. */
        numbered: /\[\s*(\d{1,3}(?:\s*-\s*\d{1,3})?(?:\s*[,;]\s*\d{1,3}(?:\s*-\s*\d{1,3})?)*)\s*\]/g
      };
    })();

    /*
      The number the report itself has, "SKB TR-23-09", or '': the one its
      file is named by, or one that stands by itself on its first pages. A
      report names itself in its headers and on its title page, which cites
      nothing.
    */
    function ownReportNumber(paragraphs, filename = '') {
      const alone = new RegExp(String.raw`^\s*(?:SKB\s+|Report\s+|Rapport\s+|Technical Report\s+)?(${SKB_REPORT_NUMBER})\s*$`, 'i');
      const named = normaliseDashes(filename).replace(/_/g, ' ').match(new RegExp(String.raw`(?:^|[^A-Za-z0-9])(${SKB_REPORT_NUMBER})(?![\d-])`, 'i'));
      const first = named || paragraphs.slice(0, 60).map(paragraph => normaliseDashes(paragraph.text).match(alone)).find(Boolean);
      return first ? `SKB ${first[1].toUpperCase()}` : '';
    }

    /*
      The citations of the text, in its order. What the list has helps to read
      them: a name of several words, a source named without parentheses, and
      which of two readings is meant.
    */
    function findInTextCites(paragraphs, entries) {
      const citations = [];
      /* A list most of whose entries are numbered is cited by number. */
      const numbered = entries.filter(entry => entry.num !== null).length;
      const citedByNumber = numbered > 0 && 2 * numbered >= entries.length;
      const abbreviations = entries
        .filter(entry => entry.abbreviatedName)
        .map(entry => entry.abbreviatedName)
        .sort((a, b) => b.length - a.length)
        .map(name => ({
          name,
          /* Any run of white space where the name has a space: a report may
             write "Data report" with a non-breaking space or a line break. */
          regex: new RegExp(`(?:^|[^A-Za-zÀ-ÖØ-Þà-öø-ÿ0-9])(${escapeRegExp(name).replace(/\s+/g, '\\s+')})(?=$|[^A-Za-zÀ-ÖØ-Þà-öø-ÿ0-9])`, 'gi')
        }));
      /* What an entry without people is cited by, all of it: an organisation
         or a title, "Ministry of Health and Welfare". */
      const organisations = uniqueBy(entries
        .filter(entry => entry.type === 'author-year' || entry.type === 'numbered')
        .map(entry => ({ opening: readEntryOpening(entry.body || ''), key: extractAuthorYearKey(entry.body || '') }))
        .filter(({ opening }) => opening && opening.names.some(({ initials }) => !initials))
        .map(({ opening, key }) => (opening.names.some(({ initials }) => initials)
          ? { name: opening.names.find(({ initials }) => !initials).name }
          : { name: opening.block.replace(/[\s.,]+$/, ''), author: key.slice(0, -opening.year.length).trim() }))
        .filter(({ name }) => /\s/.test(name)), ({ name }) => name)
        .map(({ name, author = name }) => ({ author, regex: new RegExp(`(?<![\\p{L}\\d])${escapeRegExp(name).replace(/\s+/g, '\\s+')}(?:['’]?s)?\\.?,?\\s*[(\\[]?\\s*(?=[12nu])`, 'gu') }));
      const keys = new Set(entries.flatMap(entry => [entry.key, ...entry.aliases || []]).map(normaliseKey));
      const isListed = key => keys.has(normaliseKey(key)) || keys.has(normaliseKey(stripCitationInitials(key)));
      for (const paragraph of paragraphs) {
        /* A line of the contents list only repeats its heading. */
        if (!paragraph.text || CONTENTS_STYLE.test(paragraph.style)) continue;
        /* This paragraph's: each finder leaves what one before it has read. */
        const found = [];
        findDesignationCitations(paragraph, found);
        const designations = found.length;
        findOrganisationCitations(paragraph, organisations, found);
        findAuthorYearCitations(paragraph, isListed, found);
        findSkbCitations(paragraph, found);
        findCitationsWithoutParentheses(paragraph, isListed, found);
        if (citedByNumber) findNumberedCitations(paragraph, found);
        /*
          "SSMFS 2008:37" also parses as the author-year citation
          "SSMFS 2008". Drop that reading where the paragraph really carries
          the designation, so one citation is not reported twice — once
          correctly and once as an orphan.
        */
        if (designations) {
          const truncated = new Set(found.slice(0, designations)
            .map(citation => truncatedDesignationKey(citation.key))
            .filter(Boolean)
            .map(normaliseKey));
          for (let index = found.length - 1; index >= designations; index--) {
            if (truncated.has(normaliseKey(found[index].key))) found.splice(index, 1);
          }
        }
        for (const { name, regex } of abbreviations) {
          for (const match of paragraph.text.matchAll(regex)) {
            const end = match.index + match[0].length;
            found.push(makeCitation(name, paragraph, 'abbreviated-name', end - match[1].length, end, name));
          }
        }
        found.sort((a, b) => a.matchStart - b.matchStart || b.matchEnd - a.matchEnd);
        nameCitationSources(paragraph, found);
        noteMissingParentheses(paragraph.text, found);
        citations.push(...found);
      }
      return uniqueBy(citations, citation => `${normaliseKey(citation.key)}|${citation.paraIndex}|${citation.matchStart}|${citation.matchEnd}`);
    }

    /*
      What citations by year stand in where that is not parentheses: writtenIn
      is 'brackets' or 'nothing', on the first of several in a row. A citation
      that is no part of a sentence has none: a heading, or the notes under a
      table, "1 Alder 2004. 2 Birch 2005.", "Source: Alder 2004".
    */
    function noteMissingParentheses(text, citations) {
      const byYear = citations.filter(({ type }) => /-year$/.test(type));
      if (!byYear.length) return;
      const [round, square] = ['()', '[]'].map(kind => extractCitationParentheticalGroups(text, kind));
      const holding = (groups, { matchEnd }) => groups.find(({ start, end }) => start < matchEnd && end >= matchEnd);
      const rows = [];
      for (const citation of byYear) {
        if (holding(round, citation)) continue;
        const brackets = holding(square, citation), row = rows.at(-1);
        const goesOn = row && row.brackets === brackets
          && (brackets || /^\s*(?:\([^()]*\))?[\s,;]*(?:and|och|samt|&)?\s*$/.test(text.slice(row.end, citation.matchStart)));
        if (goesOn) row.end = citation.matchEnd;
        /* The "b" and the "2006b" after "Alder (2006a" are the name's. */
        else if (!/^(?:\d|\p{Ll}$)/u.test(citation.raw)) rows.push({ first: citation, brackets, end: citation.matchEnd });
      }
      for (const { first, brackets, end } of rows) {
        let before = text.slice(0, first.matchStart);
        for (const { matchStart, matchEnd } of byYear.filter(({ matchEnd }) => matchEnd <= first.matchStart).reverse()) {
          before = before.slice(0, matchStart) + before.slice(matchEnd);
        }
        const isByItself = !/\p{L}{2}/u.test(before.slice(before.lastIndexOf(':') + 1))
          && /^\s*(?:\([^()]*\))?\s*(?:$|[.;,])/.test(text.slice(end));
        if (brackets || !isByItself) first.writtenIn = brackets ? 'brackets' : 'nothing';
      }
    }

    /* Whether each of a paragraph's citations is a Zotero field, another
       Word field, or typed text: by the field it stands in, or that gives the
       year of it, "Alder (2004)". */
    function nameCitationSources(paragraph, citations) {
      const fields = (paragraph.fields || []).filter(field => !field.isZoteroBibliography && field.result);
      for (const citation of citations) {
        const holding = fields.filter(field => field.start < citation.matchEnd && field.end > citation.matchStart);
        const zotero = holding.find(field => field.isZoteroCitation);
        citation.citationSource = zotero ? 'zotero' : holding.length ? 'field' : 'plain';
        if (!zotero) continue;
        /* The items the field links to (zoterify-zotero.js reads them). */
        citation.zoteroFieldItems = (ZFZotero.readCitationField(zotero.instruction)?.items || []).filter(item => item.key);
        citation.zoteroItemKeys = citation.zoteroFieldItems.map(item => item.key);
      }
    }

    /* The outermost groups in parentheses, "(…)", or in brackets, "[…]", each
       {raw, content, start, end}. A group that is not closed is none, and the
       ones inside it are groups of their own. */
    function extractCitationParentheticalGroups(text, [opening, closing] = '()') {
      const open = [];
      let groups = [];
      for (let index = 0; index < text.length; index++) {
        if (text[index] === opening) {
          open.push({ start: index, before: groups });
          groups = [];
        } else if (text[index] === closing && open.length) {
          const { start, before } = open.pop();
          groups = [...before, { raw: text.slice(start, index + 1), content: text.slice(start + 1, index), start, end: index + 1 }];
        }
      }
      while (open.length) groups = [...open.pop().before, ...groups];
      return groups;
    }

    /* ── An author's name ─────────────────────────────────────────────────── */

    /* What stands before a year and is no author: a month, a season, a part
       of the report, a height system. */
    const NOT_AN_AUTHOR = /(?:^|\s)(?:January|February|March|April|May|June|July|August|September|October|November|December|januari|februari|mars|april|maj|juni|juli|augusti|september|oktober|november|december|Spring|Summer|Autumn|Fall|Winter|Years?|År|Version|Ver|Rev|Revision|Edition|Volume|Vol|Since|Until|Before|After|During|Around|About|Between|From|To|Period|Phase|Stage|Step|Case|Part|Fas|Etapp|Week|Day|Figures?|Tables?|Sections?|Chapters?|Appendix|Figur|Tabell|Avsnitt|Kapitel|Bilaga|RHB?|RT)$/u;
    /* Places by themselves, "(Forsmark 2004)", unless the list has one as an
       author: there is a Forsmark who writes. */
    const PLACE_ALONE = /^(?:(?:Forsmark|Laxemar|Simpevarp|Oskarshamn|Östhammar|Äspö|Olkiluoto|Studsvik|Stockholm|Sweden|Sverige|Finland)(?:$|\s+(?:and|och)\s+))+$/u;

    /* A word a sentence starts with, before the author's name in it. */
    const SENTENCE_OPENING = /^(?:As|In|See|The|From|By|For|And|But|While|When|Since|Although|However|Also|Both|Unlike|Like|After|Before|Following|Per|Then|Thus|Later|Here|If|Because|Where|Whereas|With|Using|Consult|Compare|Moreover|Furthermore|Similarly|Recently|Previously|Earlier|According to|Based on|Contrary to|Similar to|Refer to|Courtesy of|Enligt|Se|I|Från|Av|Som|Även|Därför|Den|Det|De|En|Ett|Vid|Efter|Men|Och|När|Då|Medan|Också|Med|Om|Både|Liksom|Jämför|Jfr|Ur|Eftersom|Utifrån|Baserat på|I likhet med|Till skillnad från)\s+(?=\p{Lu})/u;

    /*
      What may stand before an author's name in the same parentheses or in the
      sentence, the name beginning after it: a comma, "see also", "e.g.",
      "Section 5 in", "modified after", "se t.ex.", "Table 14 of".
    */
    const BEFORE_AN_AUTHOR = [
      /[,;:()[\]/]\s*|\s[-–—]\s/gu,
      /(?<![\p{L}\p{M}\d])(?:see|also|e\.?\s?g\.?|i\.?\s?e\.?|cf\.?|viz\.?|for\s+(?:example|instance)|such\s+as|in|by|from|with|after|following|per|sensu|than|unlike|like|compare|both|either|using|source|according\s+to|(?:based|relying)\s+on|(?:referring|refers|similar|contrary|compared)\s+to|se|även|också|t\.?\s?ex\.?|till\s+exempel|exempelvis|jfr\.?|jämför|enligt|efter|ur|i|av|från|både|såväl|såsom|källa|baser(?:at|ad|ade)\s+på|bl\.?\s?a\.?|bland\s+annat)\s+/giu,
      /(?:\d\S*|(?<![\p{L}\p{M}])\p{Ll}[\p{Ll}’'-]+)\s+of\s+/gu
    ];
    /* "and" begins another source after a year, a number, a report's name or
       ordinary words: "(see Section 2.5 and Lin et al. 2006)". After a name in
       capitals it goes on with that name, "Ministry of Health and Welfare". */
    const JOINING = /(?<![\p{L}\p{M}])(?:and|och|or|eller|samt|as\s+well\s+as|respektive|resp\.?|&)\s+/gu;
    const ENDS_BEFORE_JOINING = /^$|\d|^\p{Ll}|(?:[Rr]eport|[Rr]apport(?:en)?)$/u;

    /* Names as the guide writes them, "Alder R D": "R.D. Alder", "Alder, R. D."
       and "Peter D. Alder"; "U.S. EPA" as "US EPA", "Alder's" as "Alder". */
    function plainNames(text) {
      const bare = initials => initials.replace(/\.(?=-)/g, '').replace(/[.\s]+/g, ' ').trim();
      return text.replace(/\s+/g, ' ').trim()
        .replace(/(?<!\p{L})([UE])\.\s?([SKNU])\.(?=\s)/gu, '$1$2')
        .replace(/(?<!\p{L})(St|Jr|Sr)\./gu, '$1')
        .replace(/['’]s$/, '')
        .replace(/(?<!\p{L})(\p{Lu})\p{Ll}+\s(?=(?:\p{Lu}\.\s?)+\p{Lu}\p{Ll})/gu, '$1. ')
        .replace(/(?<!\p{L})((?:\p{Lu}\.[\s-]?)+)\s*((?:(?:van|von|de|del|della|der|den|di|da|dos|du|la|le|af)\s)*\p{Lu}[\p{L}\p{M}'’-]+)/gu, (_, initials, name) => `${name} ${bare(initials)}`)
        .replace(/(\p{L}{2}),?\s(\p{Lu}\.(?:[\s-]?\p{Lu}\.){0,3})(?=\s*(?:[,(&]|(?:and|och|et|m\.?\s?fl)\b|$))/gu, (_, name, initials) => `${name} ${bare(initials)}`);
    }

    /* Several authors as the text cites them: the first and et al., or two. */
    function citedAs(names) {
      const several = names.replace(CITATION_RE.etAl, '');
      const people = several.split(/\s*,\s*(?:(?:and|och|&)\s+)?|\s+(?:and|och|&)\s+/).filter(Boolean);
      if (several !== names || people.length > 2 && !CITATION_RE.institution.test(names)) return `${people[0].trim()} et al.`;
      return people.join(' and ').replace(/\s*\(ed\)\s*/gi, '(ed) ').replace(/\s+/g, ' ').trim();
    }

    /*
      What a piece of text can be read as, each {author, start}, at being
      where the piece begins; none where it is prose. Those with onlyListed
      are for a list that has them: the surname of "Peter Alder", the name in
      "Aquilonius(ed)", that of the Swedish "Alders (2004) metod", and SKB
      with another, where "Posiva SKB 2017" and "SR-Can, SKB 2006" are
      otherwise SKB's own.
    */
    function readCitedAuthor(piece, at) {
      let text = piece.trimStart(), start = at + piece.length - text.length;
      for (let said; (said = text.match(SENTENCE_OPENING)); start += said[0].length) text = text.slice(said[0].length);
      const names = plainNames(text.replace(/[,;\s]+$/, ''));
      if (!names || /[:!?\d]/.test(names) || /\./.test(names.replace(CITATION_RE.etAl, '')) || NOT_AN_AUTHOR.test(names)) return [];
      if (![CITATION_RE.authors, CITATION_RE.listEndingWithAnd, CITATION_RE.institution].some(form => form.test(names))) return [];
      const read = [{ author: citedAs(names), start, onlyListed: PLACE_ALONE.test(names) }];
      const also = author => read.push({ author, start, onlyListed: true });
      const withSkb = names.match(/^(.*[^\s,]),?\sSKB$/);
      if (withSkb && !/\s(?:and|och|&)$/.test(withSkb[1])) {
        return [
          { author: names, start, onlyListed: true }, { author: `${citedAs(withSkb[1])} and SKB`, start, onlyListed: true },
          { author: 'SKB', start: at + piece.lastIndexOf('SKB') }
        ];
      }
      const [{ author }] = read;
      if (/\(ed\)/.test(author)) also(author.replace(/\s*\(ed\)\s*/g, ' ').trim());
      if (!/ and /.test(author)) {
        const surname = author.match(/^.*?\s(\p{Lu}[\p{L}\p{M}'’-]+(?:\s\p{Lu}(?:-\p{Lu})?)*(?:\set al\.)?)$/u);
        if (surname) also(surname[1]);
        if (/\p{Ll}s$/u.test(author)) also(author.slice(0, -1));
      }
      return read;
    }

    /*
      The authors the end of a text can be read as, the one that begins first
      before the others: "cases 1 and 15 in Öhman and Odén" is Öhman and Odén,
      "Forsmark, Alder" is Forsmark and Alder, or Alder.
    */
    function authorsAtEnd(text) {
      const end = text.search(/[\s,;(\[]*$/), from = Math.max(0, end - 300), piece = text.slice(from, end);
      const starts = new Set([0]);
      for (const pattern of BEFORE_AN_AUTHOR) {
        for (const match of piece.matchAll(pattern)) starts.add(match.index + match[0].length);
      }
      for (const match of piece.matchAll(JOINING)) {
        if (ENDS_BEFORE_JOINING.test(piece.slice(0, match.index).split(/[,;()[\]]/).at(-1).trim())) starts.add(match.index + match[0].length);
      }
      return [...starts].sort((a, b) => a - b).flatMap(start => readCitedAuthor(piece.slice(start), from + start));
    }

    /* ── The years after it ───────────────────────────────────────────────── */

    /*
      The years of one author, from a place in the text on, as {years, end}:
      "2003a, b, 2010b, c", "1999, 2000 and 2003", "2004a–c", "n d". Each has
      its own place. null where no year stands there.
    */
    function yearsFrom(text, at) {
      const here = (pattern, from) => { pattern.lastIndex = from; return pattern.exec(text); };
      const first = here(CITATION_RE.yearHere, at) || here(CITATION_RE.undatedHere, at);
      if (!first) return null;
      const years = [{ year: yearAsWritten(first[0]), start: at, end: at + first[0].length }];
      while (/^\d/.test(years[0].year)) {
        const { year, end } = years.at(-1), letter = year.slice(4);
        const to = letter && here(CITATION_RE.lettersTo, end);
        if (to && to[1] > letter) {
          const stop = end + to[0].length, last = to[1].charCodeAt(0);
          for (let code = letter.charCodeAt(0) + 1; code <= last; code++) years.push({ year: year.slice(0, 4) + String.fromCharCode(code), start: code < last ? end : stop - 1, end: stop });
          continue;
        }
        const joining = here(CITATION_RE.nextYear, end), next = end + (joining?.[0].length || 0);
        const another = joining && here(CITATION_RE.yearHere, next);
        /* "Alder 1999 and 2000 samples" are samples. */
        if (another && !(/[\p{L}&]/u.test(joining[0]) && /^\s+\p{Ll}{4}/u.test(text.slice(next + another[0].length)))) years.push({ year: another[0], start: next, end: next + another[0].length });
        /* The next letter, or one soon after it, and not the p of "2003a, p. 5". */
        else if (joining && letter && isLaterLetter(text, next, letter)) years.push({ year: year.slice(0, 4) + text[next], start: next, end: next + 1 });
        else break;
      }
      return { years, end: years.at(-1).end };
    }

    /* The b of "2003a, b": right after the letter before, or a little later in
       the alphabet and with nothing but punctuation after it. */
    function isLaterLetter(text, at, letter) {
      const step = text.charCodeAt(at) - letter.charCodeAt(0);
      if (step === 1) return !/[\p{L}\p{M}\d'’-]/u.test(text[at + 1] || '');
      CITATION_RE.letterHere.lastIndex = at;
      return step > 1 && step < 9 && CITATION_RE.letterHere.test(text);
    }

    /*
      Why a source that is cited is not to be in the list, or '': a personal
      communication is given in the text only, and of a source read about in
      another the list has the other (1215757, section 3.2.1).
    */
    const SPOKEN = String.raw`(?:personal(?:\s+written)?\s+communications?|pers\.?\s?comm?\.?|personlig(?:t|a)?\s+(?:meddelanden?|kommunikation)|muntlig(?:t|en)?(?:\s+(?:uppgift|information|källa|kommunikation|meddelande))?)`;
    const SPOKEN_AFTER = new RegExp(String.raw`^[\s,;(]*${SPOKEN}`, 'i'), SPOKEN_BEFORE = new RegExp(String.raw`[\s,;(]*${SPOKEN}[\s,;]*$`, 'i');
    const CITED_IN_ANOTHER = /^(?:\s*,\s*pp?\.?\s*\d+(?:[-–]\d+)?)?\s*,?\s*(?:as\s+)?(?:(?:cited|quoted|referred\s+to|referenced|reported)\s+(?:in|by)|citera[dt]\s+(?:i|av)|refererad\s+(?:i|av)|återgiven\s+i)(?![\p{L}])/iu;
    function whyNotListed(after) {
      return SPOKEN_AFTER.test(after) ? 'personal communication' : CITED_IN_ANOTHER.test(after) ? 'read about in another source' : '';
    }

    /* What a paragraph without citations by year has nothing of. */
    const HAS_A_YEAR = /(?:1[89]|20)\d{2}|(?<!\p{L})(?:n\.?\s?d|u\.?\s?å)(?!\p{L})/u;

    /*
      The author-year citations of a paragraph, each with its place: from the
      author's name to the year, or the year alone where the name goes for
      several, "Durbin 1959, 1962". In parentheses or brackets the author may
      be inside, "(Grolander et al. 2024)", or before them, "Grolander et al.
      (2024)"; what is before the name in them is stepped over. SKB's own
      reports are read here too.
    */
    function findAuthorYearCitations(paragraph, isListed, out) {
      const { text } = paragraph;
      if (!HAS_A_YEAR.test(text)) return;
      const round = extractCitationParentheticalGroups(text);
      const square = extractCitationParentheticalGroups(text, '[]').filter(group => !round.some(({ start, end }) => start < group.start && end > group.start));
      for (const { content, start: opening } of [...round, ...square]) {
        const inside = opening + 1;
        /* Up to here the group is read. */
        let read = 0;
        const leading = content.search(/\S/);
        const named = leading >= 0 && yearsFrom(content, leading);
        if (named) {
          const authors = authorsBefore(text, opening);
          if (authors.length) { addCitations(paragraph, authors, named, inside, isListed, out, true); read = named.end; }
        }
        for (const { index } of content.matchAll(CITATION_RE.year)) {
          if (index < read) continue;
          const run = yearsFrom(content, index);
          if (!run) continue;
          const before = content.slice(read, index), names = before.replace(SPOKEN_BEFORE, ''), offset = inside + read;
          const authors = authorsAtEnd(names).map(author => ({ ...author, start: offset + author.start }));
          if (authors.length) addCitations(paragraph, authors, run, inside, isListed, out, false, names !== before ? 'personal communication' : '');
          read = run.end;
        }
      }
    }

    /* The authors that may stand before a year in parentheses at a place in
       the sentence: people, or an organisation's name of several words. */
    function authorsBefore(text, at) {
      const from = Math.max(0, at - 240), before = text.slice(from, at);
      const place = match => from + match.index + match[0].indexOf(match[1]);
      const people = before.match(CITATION_RE.peopleAtEnd);
      const authors = people ? readCitedAuthor(people[1], place(people)) : [];
      /* "Kostial, Kargacin and Landeka (1989)" is three authors, "In
         Forsmark, Brydsten and Strömgren (2013)" two: the list says. */
      if (authors.length) authors.push(...withNamesBefore(text, place(people), authors[0].author));
      /* "World Health Organization", and not "Organization" alone. */
      const words = before.match(CITATION_RE.wordsAtEnd), title = before.match(CITATION_RE.titleAtEnd);
      const longer = [
        ...words ? authorsAtEnd(words[1]).map(author => ({ ...author, start: place(words) + author.start })) : [],
        ...title ? readCitedAuthor(title[1], place(title)).filter(({ author }) => / .* /.test(author)) : []
      ].filter(({ author, start }) => !authors.length || start < authors[0].start && author.endsWith(authors[0].author));
      return [...longer, ...authors];
    }

    /* The names before a name, joined to it by commas, "Kostial, " before
       "Kargacin and Landeka", taken with it, for a list that has them. */
    function withNamesBefore(text, at, author) {
      const names = text.slice(Math.max(0, at - 160), at).match(/(\p{Lu}[\p{L}\p{M}'’-]+)((?:\s*,\s*\p{Lu}[\p{L}\p{M}'’-]+)*)\s*(?:,|,?\s+(?:and|och|&))\s*$/u);
      if (!names) return [];
      const alone = names[2] === '' && !/ and | et al\.$/.test(author);
      return [{ author: alone ? `${names[1]} and ${author}` : `${names[1]} et al.`, start: text.lastIndexOf(names[1], at - 1), onlyListed: true }];
    }

    /*
      The citations a name and the years after it make. Of several readings
      the first that the list has is taken, and otherwise the first that needs
      no list. inside is where the text the years were read in begins.
    */
    function addCitations(paragraph, authors, { years, end }, inside, isListed, out, isNarrative = false, unlisted = '') {
      const { text } = paragraph;
      const { author, start } = authors.find(({ author }) => years.some(({ year }) => isListed(`${author} ${year}`)))
        || authors.find(({ onlyListed }) => !onlyListed) || {};
      if (!author) return;
      const reason = unlisted || whyNotListed(text.slice(inside + end, inside + end + 120));
      const unread = years.map(({ start }) => !isRead(out, inside + start));
      years.forEach(({ year, start: from, end: to }, index) => {
        const at = inside + from, stop = inside + to;
        if (parseInt(year, 10) > new Date().getFullYear() + 1 || !unread[index]) return;
        const closed = isNarrative && !index && /[)\]]/.test(text[stop]) ? stop + 1 : stop;
        const citation = author === 'SKB'
          ? makeCitation(`SKB ${year}`, paragraph, 'skb-year', index ? at : start, closed)
          : makeCitation(`${author} ${year}`, paragraph, 'author-year', index ? at : start, closed, author, year);
        if (reason) citation.unlisted = reason;
        out.push(citation);
      });
    }

    /* Whether a citation of the paragraph has the year at a place already. */
    const isRead = (citations, at) => citations.some(({ matchStart, matchEnd }) => matchStart <= at && matchEnd > at);

    /* Whether a name and a year are the start of an entry in a list that the
       report has somewhere else: "SKB, 2022. Title". */
    const opensAnEntry = (text, start, end) => !text.slice(0, start).trim() && /^\s*\.\s+\S/.test(text.slice(end));
    /* Whether they are the publisher and the year at the end of a source
       given in full: "SKBdoc 1234567 ver 1.0. Title. SKB 2010 (on request)". */
    const endsAReference = (text, start, end) => /^\s*(?:$|[.(])/.test(text.slice(end))
      && /(?:SKBdoc\s?\d{6,}|(?<![\p{L}\d])(?:TR|R|P)-\d{2}-\d{2,3}(?!\d))[^.]{0,40}\..*\.\s+$/su.test(text.slice(0, start));

    /*
      Sources named without parentheses, "Alder et al. 2004", in a table, a
      caption or a sentence. With "et al." it is a citation; any other name
      with a year after it is one where the list has just that.
    */
    function findCitationsWithoutParentheses(paragraph, isListed, out) {
      const { text } = paragraph;
      if (!HAS_A_YEAR.test(text)) return;
      for (const match of text.matchAll(CITATION_RE.withoutParentheses)) {
        const run = yearsFrom(text, match.index + match[0].length);
        const authors = run && !isRead(out, run.years[0].start) ? readCitedAuthor(match[1], match.index) : [];
        if (!authors.length || authors[0].author === 'SKB') continue;
        authors.push(...withNamesBefore(text, match.index, authors[0].author));
        const listed = authors.some(({ author }) => run.years.some(({ year }) => isListed(`${author} ${year}`)));
        if (!listed && (opensAnEntry(text, match.index, run.end) || !/ et al\.$/.test(authors[0].author))) continue;
        addCitations(paragraph, authors, run, 0, isListed, out);
      }
    }

    /* An organisation's name of several words, "Statens strålskyddsinstitut",
       read in the text by the entries that are filed under it. */
    function findOrganisationCitations(paragraph, organisations, out) {
      for (const { author, regex } of organisations) {
        for (const match of paragraph.text.matchAll(regex)) {
          const run = yearsFrom(paragraph.text, match.index + match[0].length);
          if (run) addCitations(paragraph, [{ author, start: match.index }], run, 0, () => false, out, /[(\[]\s*$/.test(match[0]));
        }
      }
    }

    /*
      The three forms that occur in SKB reports:

          (SSMFS 2008:37)                 parenthetical
          SSMFS (2008:37)                 narrative, number in parentheses
          (SSMFS 2008:37, Section 10)     with a precise location
          ... in SSMFS 2008:21 (SSM 2008) bare, in the sentence structure
    */
    function findDesignationCitations(paragraph, out) {
      const text = normaliseDashes(paragraph.text);
      for (const regex of CITATION_RE.designations) {
        for (const match of text.matchAll(regex)) {
          out.push(makeCitation(`${match[1]} ${match[2]}`, paragraph, 'designation', match.index, match.index + match[0].length, match[1], match[2].slice(0, 4)));
        }
      }
    }

    /* SKB's own: by year, "SKB 2014", by report number, "SKB TR-11-01", and
       by the number of a document in its archive, "SKBdoc 1234567". */
    function findSkbCitations(paragraph, out) {
      const text = normaliseDashes(paragraph.text);
      for (const match of text.matchAll(CITATION_RE.skbYear)) {
        const run = yearsFrom(text, match.index + match[0].length);
        if (run && !opensAnEntry(text, match.index, run.end) && !endsAReference(text, match.index, run.end)) addCitations(paragraph, [{ author: 'SKB', start: match.index }], run, 0, () => false, out);
      }
      for (const regex of CITATION_RE.skbReport) {
        for (const match of text.matchAll(regex)) {
          out.push(makeCitation(`SKB ${match[1].toUpperCase()}`, paragraph, 'skb-report', match.index, match.index + match[0].length));
        }
      }
      /* "(SKBdoc 1234567 ver 3.0, internal document, in Swedish)", in the
         text or in a footnote, is given in full: the guide has no entry for
         it in the list. */
      for (const match of text.matchAll(CITATION_RE.skbdoc)) {
        out.push(makeCitation(`SKBdoc ${match[1]}`, paragraph, 'skbdoc', match.index, match.index + match[0].length));
        if (INTERNAL_DOCUMENT.test(text.slice(match.index, match.index + 260))) out.at(-1).unlisted = 'internal document';
      }
      for (const citation of out) {
        if (citation.type === 'skb-year' && /^\W{0,3}\(Intern/i.test(text.slice(citation.matchEnd))) citation.unlisted = 'internal document';
      }
    }

    const INTERNAL_DOCUMENT = /\bintern(?:al document|t dokument|a dokument)/i;

    /*
      A numbered list's citations: each number in "[3, 7]" or "[3–5]" a
      citation of entry [n], at the place of the brackets. A range of more
      than 50 numbers is no citation.
    */
    function findNumberedCitations(paragraph, out) {
      for (const match of normaliseDashes(paragraph.text).matchAll(CITATION_RE.numbered)) {
        const numbers = [];
        for (const part of match[1].split(/\s*[,;]\s*/)) {
          const [first, last = first] = part.split(/\s*-\s*/).map(Number);
          if (last < first || last - first > 50) { numbers.length = 0; break; }
          for (let number = first; number <= last; number++) numbers.push(number);
        }
        for (const number of numbers) out.push(makeCitation(`[${number}]`, paragraph, 'numbered', match.index, match.index + match[0].length));
      }
    }

    /* A citation of a source by what it is cited by, at its place in a
       paragraph. raw is its words. */
    function makeCitation(key, paragraph, type, matchStart, matchEnd, author = null, year = null) {
      return {
        key, raw: paragraph.text.slice(matchStart, matchEnd), paraIndex: paragraph.index,
        ...paragraphPlace(paragraph),
        paraText: paragraph.text, type, author, year, matchStart, matchEnd
      };
    }

    /* A key as keys are compared: without case, spaces and punctuation. "n d"
       and the Swedish "u å" are the same. */
    function normaliseKey(key) {
      return normaliseDashes(key).normalize('NFC').toLowerCase().replace(/et\.?\s*al\.?/g, 'etal').replace(/(?<=\s)u\.?\s?å\.?$/, 'n d')
        .replace(/\s*-\s*/g, '-').replace(/[\s.,;:!?\'"()\[\]{}]/g, '');
    }

    /*
      Section 3.2.4 of the reference guide adds author initials to an in-text
      citation when two authors share a surname: "Vallery C (2001)". The
      reference-list key carries no initials, so drop them when matching.
    */
    function stripCitationInitials(key) {
      return String(key)
        .replace(/\s+(?:[\p{Lu}](?:-[\p{Lu}])?|(?:Jr|Sr)\.?)(?=\s|$)/gu, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    }

    /* A key's name, year and letter, "smithetal", "2003" and "b"; the year
       is "n d" for a source without one, and '' for a report's number or a
       designation. */
    function keyParts(key) {
      const match = String(key).match(/^(.*?)\s*((?:1[89]|20)\d{2})([a-z]?)$/i);
      if (match) return { name: normaliseKey(match[1]), year: match[2], letter: match[3].toLowerCase() };
      const undated = String(key).match(new RegExp(String.raw`^(.*)\s(?:${UNDATED})$`));
      return { name: normaliseKey(undated ? undated[1] : key), year: undated ? 'n d' : '', letter: '' };
    }

    /* Whether a key can be an entry's with its authors told otherwise:
       "Svensson et al." for Svensson and Follin, or two of three authors. */
    function isByTheSame(key, entry) {
      const cited = String(key).match(/^(.*?)(?: (et al\.)| and (.*))? (?:\d{4}[a-z]?|n d|u å)$/i), listed = readEntryOpening(entry.body)?.names;
      if (!cited || !listed || normaliseKey(cited[1]) !== normaliseKey(listed[0].name)) return false;
      return cited[2] ? listed.length < 3 : Boolean(cited[3]) && listed.length > 2 && listed.some(({ name }) => normaliseKey(name) === normaliseKey(cited[3]));
    }

    /* How much alike two names are, 0 to 1: the share of their pairs of
       letters that both have, and 1 where one is the other and more
       ("anderson", "andersonetal"). */
    function nameLikeness(first, second) {
      if (first === second) return 1;
      if (first.length < 4 || second.length < 4) return 0;
      if (first.includes(second) || second.includes(first)) return 1;
      const pairs = value => new Set([...Array(value.length - 1)].map((_, index) => value.slice(index, index + 2)));
      const left = pairs(first), right = pairs(second);
      return [...left].filter(pair => right.has(pair)).length / Math.max(left.size, right.size, 1);
    }

    /* The letters an organisation's name is shortened to, "who" for "World
       Health Organization 2010", or '' for a name of one word. */
    const SHORTENED = Object.freeze({ 'statens strålskyddsinstitut': 'ssi', 'swedish radiation protection authority': 'ssi', 'statens kärnkraftinspektion': 'ski', 'swedish nuclear power inspectorate': 'ski', 'strålsäkerhetsmyndigheten': 'ssm', 'swedish radiation safety authority': 'ssm', 'svensk kärnbränslehantering ab': 'skb', 'svensk kärnbränslehantering': 'skb', 'swedish nuclear fuel and waste management co': 'skb' });
    function shortName(key) {
      const name = String(key).replace(/\s+(?:(?:1[89]|20)\d{2}[a-z]?|n d|u å)$/, '');
      const words = name.split(/[\s-]+/).filter(word => !/^(?:of|on|and|the|for|in|to|och|för|i|av|de|des|du|der|die|und|et)$/i.test(word));
      return SHORTENED[name.toLowerCase()] || (words.length > 1 && !/ et al\.$/.test(name) ? words.map(word => (/^\p{Lu}{2,}$/u.test(word) ? word : word[0])).join('').toLowerCase() : '');
    }

    /*
      The entries a citation most likely means where none has its key: those
      from the same year with a name spelt nearly the same ("Anderson 1997",
      "Andersson 1997") or shortened in one of the two ("WHO 2010"), with
      "et al." for a second author, or with a letter after the year where only
      one of the two has one. Another year, another letter and another report number
      are another source, and give none.
    */
    function entriesWrittenOtherwise(citation, entries) {
      if (!['author-year', 'skb-year', 'abbreviated-name'].includes(citation.type)) return [];
      const cited = keyParts(stripCitationInitials(citation.key));
      if (!cited.year) return [];
      let best = .7, found = [];
      const short = shortName(citation.key);
      for (const entry of entries) {
        const listed = keyParts(entry.key);
        if (listed.year !== cited.year || listed.letter && cited.letter && listed.letter !== cited.letter) continue;
        const likeness = listed.name === cited.name ? 2 : cited.name === shortName(entry.key) || listed.name === short || isByTheSame(stripCitationInitials(citation.key), entry) ? 1.5 : nameLikeness(cited.name, listed.name);
        if (likeness > best) { best = likeness; found = [entry]; } else if (likeness === best) found.push(entry);
      }
      return found;
    }

    /*
      Each citation filed under the entries it cites: by key, by an alias of
      the key, by the key without initials, and last under the entries it is
      written a little differently from. Those citations are told apart
      (otherwiseCites, each with its entries in writtenOtherwise): they are
      cited, and the text or the list has to be put right. What is not to be
      in the list, a personal communication, is no orphan (unlisted).
    */
    function crossReference(entries, citations) {
      const byKey = new Map(), byAlias = new Map();
      const file = (map, key, entry) => (map.get(key) || map.set(key, []).get(key)).push(entry);
      for (const entry of entries) {
        entry.cites = [];
        file(byKey, normaliseKey(entry.key), entry);
        for (const alias of entry.aliases || []) file(byAlias, normaliseKey(alias), entry);
      }
      const entriesFor = key => byKey.get(key) || byAlias.get(key) || [];
      const otherwise = new Map();
      const orphanCites = [], otherwiseCites = [];
      for (const citation of citations) {
        const key = normaliseKey(citation.key);
        let matches = entriesFor(key);
        if (!matches.length) {
          const withoutInitials = normaliseKey(stripCitationInitials(citation.key));
          if (withoutInitials !== key) matches = entriesFor(withoutInitials);
          /* "Erlandsson C 2008" is not the entry of Erlandsson A. */
          const initial = String(citation.key).match(/\s(\p{Lu})(?=[\s-]|$)/u)?.[1];
          const namesakes = initial ? matches.filter(entry => firstInitial(entry) === initial) : [];
          if (namesakes.length) matches = namesakes;
        }
        if (!matches.length) {
          if (!otherwise.has(key)) otherwise.set(key, entriesWrittenOtherwise(citation, entries));
          matches = otherwise.get(key);
          if (matches.length) { citation.writtenOtherwise = matches; otherwiseCites.push(citation); }
        }
        if (matches.length) matches.forEach(entry => entry.cites.push(citation));
        else if (!citation.unlisted) orphanCites.push(citation);
      }
      return { orphanCites, otherwiseCites, uncitedRefs: entries.filter(entry => !entry.cites.length), duplicateKeys: [...byKey.values()].filter(list => list.length > 1) };
    }

    const YEAR_RE = /\b(1[89]\d{2}|20\d{2})[a-z]?\b/;
    /*
      An orphan citation and an uncited reference are usually two views of the
      same mistake: "Smith 2003" in the text against "Smith 2008" in the
      list. Pair them up so the author sees the likely fix instead of two
      unrelated lists. An entry that is cited elsewhere is offered only where
      it is nearly the same.
    */
    function attachOrphanSuggestions(report, entries = report.uncitedRefs) {
      const uncited = new Set(report.uncitedRefs), suggested = new Map();
      for (const citation of report.orphanCites) {
        /* "[12]" missing from the list is not a misspelt "[123]". */
        if (citation.type === 'numbered') continue;
        const citationKey = normaliseKey(stripCitationInitials(citation.key)).replace(/etal/g, '');
        if (!suggested.has(citationKey)) {
          let best = null;
          for (const entry of entries) {
            const score = stringSimilarity(citationKey, normaliseKey(entry.key).replace(/etal/g, ''));
            if (score < (uncited.has(entry) ? 0.62 : 0.85)) continue;
            const rank = score + (uncited.has(entry) ? 1 : 0);
            if (!best || rank > best.rank) best = { entry, score, rank };
          }
          suggested.set(citationKey, best);
        }
        const best = suggested.get(citationKey);
        if (!best) continue;
        citation.suggestion = best.entry;
        citation.suggestionScore = best.score;
        best.entry.suggestedFor = [...new Set([...(best.entry.suggestedFor || []), citation.key])];
      }
      return report;
    }

    /*
      What is wrong with how an entry ends, or with what it lacks: each with
      the entry, the name of its check (CODED_CHECKS) and the words the
      finding marks.
    */
    const lastWords = text => (text.length > 45 ? text.slice(-45).replace(/^\S*\s+/, '') : text);
    function checkSkbFormat(entries) {
      const issues = [];
      const add = (entry, check, severity, issue, match = lastWords(entry.body)) => issues.push({ key: entry.key, issue, severity, check, entry, match });
      const numbered = entries.filter(entry => entry.num !== null).sort((a, b) => a.num - b.num);
      for (let index = 0; index < numbered.length - 1; index++) {
        const entry = numbered[index + 1];
        if (entry.num - numbered[index].num > 1) add(entry, 'numberGap', 'warn', `The list goes from [${numbered[index].num}] to [${entry.num}].`, entryNameAndYear(entry));
      }
      for (const entry of entries) {
        const text = entry.body;
        if (!YEAR_RE.test(text) && !readEntryOpening(text)) add(entry, 'noYear', 'warn', 'No year was found in this entry.', text.slice(0, 60));
        const noStop = text.match(/^.+?,\s*(?:1[89]\d{2}|20\d{2})[a-z]?(?=\s+[A-ZÅÄÖÀ-ÖØ-Þ])/u);
        if (noStop && !/[.,]\s*(?:1[89]\d{2}|20\d{2})[a-z]?\./.test(noStop[0])) add(entry, 'yearStop', 'warn', 'There is no full stop after the year.', noStop[0]);
        if (text.length < 30) add(entry, 'tooShort', 'warn', 'The entry is short for a reference. Is something missing?', text);
        if (/^https?:\/\//.test(text)) add(entry, 'addressOnly', 'error', 'The entry is only an address: it needs an author or an organisation, a title and the day it was read.', text.match(/^\S+/)[0]);
        /*
          A doi is a persistent identifier, not a web page: section 4.4 of the
          reference guide gives doi examples with no access date, and appendix 1
          states that no period is written after a link.
        */
        const isDoi = /(?:doi\.org\/|\bdoi:\s*10\.|\b10\.\d{4,9}\/)/i.test(text);
        const endsWithLink = /(?:https?:\/\/|www\.|\bdoi:\s*10\.)\S+$/i.test(text.trim());
        /*
          Section 4.13 of 1215757 writes the access date in square brackets
          after the address: "Available at: http://… [24 September 2011]."
          Only testing for the word "accessed" rejected every correctly
          formatted reference in the guide.
        */
        const hasBracketedDate = /\[[^\]]*\b(?:1[89]\d{2}|20\d{2})\b[^\]]*\]/.test(text);
        const hasAccessWord = /(?:accessed|hämtad|hämtat|visited|retrieved|besökt)\s/i.test(text);
        if (/https?:\/\//.test(text) && !isDoi && !hasBracketedDate && !hasAccessWord) add(entry, 'accessDate', 'warn', 'A web address without its access date, which may be left out only for what is unlikely to change.', text.match(/https?:\/\/\S+/)[0]);
        /* "Smith J. 2010." and "Smith J (2010)." for "Smith J, 2010." */
        const opening = readEntryOpening(text), written = opening ? opening.block : entry.type === 'author-year' && !entry.unread ? text.match(/^[^\d]+/)?.[0] : '';
        if (written && !(opening ? opening.commaBefore : /,\s*$/.test(written))) {
          const year = opening?.year || keyParts(entry.key).year;
          const names = opening ? opening.names.map(({ name, initials }) => `${name} ${initials.replace(/[.\s]+/g, ' ')}`.trim()) : [written.replace(/[\s.,(]+$/, '')];
          add(entry, 'yearForm', 'warn', `The year is written after a comma, without parentheses: “${names.length > 3 ? '… ' : ''}${names.slice(names.length > 3 ? -2 : 0).join(', ')}, ${year}.”`, lastWords(text.slice(0, opening?.end ?? text.indexOf(year) + year.length)));
        }
        const last = text.trim().slice(-1);
        if (text.length > 20 && !endsWithLink && !['.', ')'].includes(last)) add(entry, 'finalStop', 'info', `The reference ends with “${last}”, not with a full stop.`);
        if (endsWithLink && last === '.') add(entry, 'linkStop', 'info', 'There is a full stop after the link at the end of the reference.');
      }
      return issues;
    }
