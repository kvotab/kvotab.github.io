/* ==========================================================================
   SKB REFERENCE CHECKER — references

   Finding the reference list and reading its entries: headings, abbreviated
   names, author-year keys, SKB report numbers and designations.

   One of the skbref-*.js classic scripts, which share one global scope; the
   four-space indent is deliberate (README-skbref.md says why).
   ========================================================================== */
'use strict';

    const REF_HEADING_RE = /^[\s\u00a0]*(?:\d[\d.]*[\s\u00a0]+)?(?:references?|referenser|referenslista|litteratur|bibliography)[\s\u00a0]*[.:]?[\s\u00a0]*$/i;

    function headingLevel(style) {
      const match = style.match(/^(?:heading|rubrik|överskrift|berschrift|titre|t[iî]tulo)\s*([1-6])$/) || style.match(/^([1-6])$/);
      return match ? Number(match[1]) : 0;
    }

    /* Which of the two headings SKB's PSAR reports divide a reference list
       with a paragraph is: 'abbreviated', 'other', or null for neither. */
    function internalReferenceHeading(text) {
      const match = normaliseHeadingText(text).match(/^(References with abbreviated names|Referenser med (?:förkortade namn|kortnamn)|Other references|Övriga referenser)\s*[.:]?$/i);
      if (!match) return null;
      return /^refer/i.test(match[1]) ? 'abbreviated' : 'other';
    }

    function normaliseHeadingText(value) {
      return String(value || '')
        .normalize('NFC')
        .replace(/[\u00a0\u2007\u202f]/g, ' ')
        .replace(/[\u200b\u200c\u200d\ufeff]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    }

    /*
      An author list ends with a surname followed by initials — "Andolfsson T",
      "Höglund L O", "Johannesson L-E". An abbreviated name is a descriptive
      phrase and never does: "Post-closure safety report", "Climate report".

      The distinction matters because both forms are written "<name>, <year>."
      and are otherwise indistinguishable. Without it, every author-year
      reference following a "References with abbreviated names" heading was
      entered under its whole author list: an 85-character key with no year,
      and two works by the same authors reported as duplicates of each other
      because the year that told them apart had been dropped.
    */
    const AUTHOR_LIST_TAIL = /\p{L}{2,}\s+\p{Lu}(?:-\p{Lu})?(?:\s+\p{Lu}(?:-\p{Lu})?){0,3}$/u;

    function looksLikeAuthorList(name) {
      return AUTHOR_LIST_TAIL.test(String(name || '').trim());
    }

    function extractAbbreviatedReferenceName(text) {
      const match = normaliseHeadingText(text).match(
        /^\s*(.+?)\s*,\s*((?:1[89]\d{2}|20\d{2})[a-z]?)\s*[.]/
      );

      if (!match) return null;

      const abbreviatedName = match[1]
        .replace(/\s+/g, ' ')
        .trim();

      if (looksLikeAuthorList(abbreviatedName)) return null;

      return abbreviatedName.length >= 2 && abbreviatedName.length <= 200
        ? abbreviatedName
        : null;
    }

    /* What a list ends at by its first words, the number Word gives a heading
       counted in: "Appendix A". */
    const AFTER_LIST_RE = /^\s*(?:\d[\d.]*\s+)?(?:appendix|appendices|bilaga|bilagor|annex|glossary|ordlista|index|acknowledge?ments?|supplementary material|supporting information|distribution list|approval record|document history)\b/i;

    /* Whether a paragraph opens an entry of a list, whatever its number. */
    function opensEntry(text) {
      const entry = text.replace(/^(?:\[\d{1,3}\]|\d{1,3}[.)])\s+/, '');
      return (entry !== text && text.startsWith('[')) || looksLikeRefStart(entry) || Boolean(extractAbbreviatedReferenceName(entry));
    }

    /* A heading inside a list: "References", or one of Word's headings that
       is no entry set as one ("References in Section 2"). */
    function isListHeading(paragraph) {
      const text = normaliseHeadingText(paragraph.text);
      if (REF_HEADING_RE.test(text)) return true;
      const styled = Number.isInteger(paragraph.outlineLevel) || headingLevel(paragraph.style || '') > 0;
      return styled && Boolean(text) && text.length < 150 && !text.endsWith('.') && !opensEntry(text);
    }

    /*
      The reference list among a document's paragraphs, under a heading that
      names it, or, where there is none, the longest run of entries in the
      second half of the text.

      What follows the heading is taken in parts: a new one begins at each
      heading, at another "References" and where a table begins or ends. The
      first with any text belongs to the list, and of the others those that
      read as references. An appendix, a table or a list of files after the
      entries is the report's own text.
    */
    function splitAtRefList(paragraphs) {
      const texts = paragraphs.map(({ text }) => normaliseHeadingText(text));
      const opening = [];
      const opens = index => opening[index] ??= opensEntry(texts[index]);
      const endsList = index => AFTER_LIST_RE.test(`${paragraphs[index].number || ''} ${texts[index]}`.trim());

      /*
        Where a list that starts after startIndex ends at the latest: at the
        next paragraph that ends it by name (an appendix, a glossary …), and
        under a heading with an outline level at the next heading of that
        level or above that is not one of the list's own ("Other references").
      */
      function findListEnd(startIndex, level) {
        for (let index = startIndex + 1; index < paragraphs.length; index++) {
          if (!texts[index]) continue;
          if (endsList(index)) return index;
          const { outlineLevel } = paragraphs[index];
          if (level !== null && Number.isInteger(outlineLevel) && outlineLevel <= level && !internalReferenceHeading(texts[index])) return index;
        }
        return paragraphs.length;
      }

      function listParts(from, end) {
        const parts = [{ from, lines: 0, entries: 0, inTable: false }];
        let wasInTable = null;
        for (let index = from; index < end; index++) {
          const text = texts[index];
          if (!text || internalReferenceHeading(text)) continue;
          const inTable = Boolean(paragraphs[index].isInTable), heading = isListHeading(paragraphs[index]);
          if (heading || (wasInTable !== null && inTable !== wasInTable)) parts.push({ from: index, lines: 0, entries: 0, inTable });
          wasInTable = inTable;
          if (heading || isReferenceSectionNotice(text)) continue;
          parts.at(-1).lines++;
          if (opens(index)) parts.at(-1).entries++;
        }
        parts.forEach((part, index) => { part.to = parts[index + 1]?.from ?? end; });
        return parts;
      }

      /* One paragraph in six opens an entry, for one may take several; in a
         table after the list, every other. */
      const readsAsList = part => part.entries > 0 && part.entries * (part.inTable ? 2 : 6) >= part.lines;

      /* A list starting after start, under the heading at headingIndex. */
      function referenceHeadingCandidate(headingIndex, start, kind) {
        const paragraph = paragraphs[headingIndex];
        const outlineLevel = Number.isInteger(paragraph.outlineLevel) ? paragraph.outlineLevel : null;
        /* A heading by its style's name ("Heading 1", "Rubrik 1") or by the
           outline level Word gives it: "Título 1" is the style "ttulo1". */
        const isHeading = headingLevel(paragraph.style || '') > 0 || outlineLevel !== null;
        const parts = listParts(start + 1, findListEnd(start, outlineLevel));
        const first = parts.findIndex(part => part.lines);
        const kept = parts.filter((part, index) => first < 0 || index <= first || readsAsList(part));
        return {
          start,
          end: kept.at(-1).to,
          /* The heading the list stands under is no part of the text; one of
             the list's own is in the list. */
          heading: headingIndex === start ? start : -1,
          kind,
          parts: kept,
          plausibleCount: kept.reduce((sum, part) => sum + part.entries, 0),
          readsAsList: kept.some(readsAsList) && (readsAsList(parts[first]) || parts[first].lines < 4),
          isHeading,
          isInTable: Boolean(paragraph.isInTable),
          /* A matching word in an ordinary table cell is usually a label,
             table content, or a table-of-contents entry, not the section
             heading. A genuine heading inside a table is retained as a
             lower-priority exceptional candidate, and so is the word over a
             list in a form that is all one table. */
          eligible: !paragraph.isInTable || isHeading || (first >= 0 && parts[first].entries >= 3 && 4 * parts[first].entries >= 3 * parts[first].lines)
        };
      }

      /*
        Build all useful anchors. In some DOCX files Word's XML order does
        not match the visual order, particularly when text boxes or custom
        layout containers are involved. Selecting only the first "References"
        heading can therefore select a heading at the very end of document.xml.
      */
      const candidates = [];

      for (let index = 0; index < paragraphs.length; index++) {
        const text = texts[index];
        if (REF_HEADING_RE.test(text)) candidates.push(referenceHeadingCandidate(index, index, 'main heading'));
        /* An internal heading may open the list with no heading above it, so
           the list it belongs to is taken to start with it. */
        const internal = internalReferenceHeading(text);
        if (internal) candidates.push(referenceHeadingCandidate(index, index - 1, `${internal === 'abbreviated' ? 'abbreviated-references' : 'other-references'} heading`));
      }

      candidates.sort(compareReferenceHeadingCandidates);

      /*
        The list under a heading with references in it, or under a line of
        text that says "References" where what follows reads as a list; else
        the list under a heading that is one, though nothing in it reads as a
        reference: an empty list, or one in a form the checks do not read. A
        list elsewhere would be a guess.
      */
      const selected = candidates.find(candidate => candidate.eligible && candidate.plausibleCount > 0 && (candidate.isHeading || candidate.readsAsList))
        || candidates.find(candidate => candidate.eligible && candidate.isHeading)
        || longestRunOfEntries();

      /* Without a heading: at least three entries, not in a table, with no
         more than two paragraphs between them that open none. */
      function longestRunOfEntries() {
        let best = null, run = null;
        for (let index = Math.floor(paragraphs.length * 0.45); index < paragraphs.length; index++) {
          if (!texts[index]) continue;
          if (paragraphs[index].isInTable || isListHeading(paragraphs[index]) || endsList(index)) { run = null; continue; }
          if (opens(index)) {
            run ??= { from: index, entries: 0 };
            run.entries++;
            run.missed = 0;
          } else if (run && ++run.missed > 2) run = null;
          if (!run) continue;
          run.to = index + 1;
          if (run.entries >= 3 && run.entries > (best?.entries ?? 0)) best = { ...run };
        }
        return best && { heading: -1, kind: 'reference-pattern fallback', plausibleCount: best.entries, parts: [best] };
      }

      if (!selected) {
        console.warn('No reference-list anchor produced reference-like paragraphs.', {
          paragraphCount: paragraphs.length,
          candidates
        });
        return { refListParagraphs: [], bodyParagraphs: paragraphs, refListStart: -1 };
      }

      const inList = new Set(selected.parts.flatMap(({ from, to }) => paragraphs.slice(from, to)));
      const refListParagraphs = paragraphs.filter(paragraph => inList.has(paragraph));

      console.info('Selected reference-list anchor', {
        kind: selected.kind,
        heading: selected.heading,
        plausibleCount: selected.plausibleCount,
        paragraphCount: paragraphs.length,
        extractedParagraphCount: refListParagraphs.length,
        parts: selected.parts.map(({ from, to }) => [from, to])
      });

      return {
        refListParagraphs,
        /* All but the list and the heading it stands under. */
        bodyParagraphs: paragraphs.filter((paragraph, index) => index !== selected.heading && !inList.has(paragraph)),
        refListStart: selected.heading >= 0 ? selected.heading : selected.parts[0].from
      };
    }

    /*
      Prefer the anchor that actually has reference-like paragraphs after it.
      This avoids choosing a visually correct but XML-last heading.
    */
    function compareReferenceHeadingCandidates(first, second) {
      return Number(second.eligible) - Number(first.eligible) ||
        Number(second.isHeading) - Number(first.isHeading) ||
        Number(first.isInTable) - Number(second.isInTable) ||
        Number(Boolean(second.readsAsList)) - Number(Boolean(first.readsAsList)) ||
        second.plausibleCount - first.plausibleCount ||
        Number(second.kind === 'main heading') - Number(first.kind === 'main heading') ||
        second.start - first.start ||
        (second.end - second.start) - (first.end - first.start);
    }

    /* A sentence before a list's first entry, "The references are given in
       …": no entry, and none that lacks its year. */
    function isListIntroduction(text) {
      return !opensEntry(text) && !/\b(?:1[89]|20)\d{2}\b/.test(text)
        && /(?<!\p{L})(?:is|are|was|were|can|will|have|has|be|found|given|är|ska|kan|anges|ges|finns|har|bör|lämnas|hämtas|behövs)(?!\p{L})/u.test(text);
    }

    /*
      What Zotero writes where the list is to be while its automatic updates
      are off, in the language its user has it in: "Automatic citation updates
      are disabled. To see the bibliography, click Refresh in the Zotero tab."
      And what stands there before it has made the list.
    */
    const ZOTERO_NOTICE = /Automa\p{L}+ [^.]{8,70}\. [^.]{8,90}Zotero[^.]{0,45}\.|\{Bibliography\}/u;

    /* A line of the list that is no entry and no part of one. */
    function isReferenceSectionNotice(text) {
      const normalized = normaliseHeadingText(text);
      return (
        /^SKB[’'\u2019]s?\s*\(Svensk Kärnbränslehantering AB\) publications can be found at/i.test(normalized) ||
        /^SKBdoc documents will be submitted upon request/i.test(normalized) ||
        (ZOTERO_NOTICE.test(text) && !text.replace(ZOTERO_NOTICE, '').trim())
      );
    }

    /*
      The bold runs of a paragraph, expressed as ranges of the entry body being
      built from it. An entry may be assembled from several paragraphs and may
      have had a leading number stripped, so the caller states how far into the
      paragraph its contribution starts and how far into the body it lands.
    */
    function boldRanges(paragraph, shift, length, offset) {
      return (paragraph.formatSpans || [])
        .filter(span => span.bold)
        .map(span => ({
          start: offset + Math.max(0, span.start - shift),
          end: offset + Math.min(length, span.end - shift)
        }))
        .filter(range => range.end > range.start);
    }

    function extractRefEntries(paragraphs) {
      const entries = [];
      let current = null;
      let autoNum = 0;
      let abbreviated = false;
      /* Which part of the list an entry is in: each of the list's own
         headings begins one, and each part is in order by itself. */
      let listPart = 0;
      const finish = () => { if (current) entries.push(current); current = null; };
      /* What a paragraph gave an entry: the entry's text between from and
         to is the paragraph's own from shift on. */
      const piece = (paragraph, from, length, shift) => ({ index: paragraph.index, localIndex: paragraphPlace(paragraph).localIndex, from, to: from + length, shift });
      /* An entry opened by a paragraph: the body is the paragraph's text
         from shift on, and the entry is where the paragraph is. */
      const open = (paragraph, body, shift, fields) => ({
        ...fields, body, raw: fields.raw ?? body, listPart, paraIndex: paragraph.index, ...paragraphPlace(paragraph),
        boldSpans: boldRanges(paragraph, shift, body.length, 0),
        pieces: [piece(paragraph, 0, body.length, shift)]
      });
      const unnumbered = (text, paragraph, shift) => {
        const abbreviatedName = abbreviated ? extractAbbreviatedReferenceName(text) : null;
        const reportKey = extractSkbReportKey(text, true);
        const designationKey = reportKey ? null : extractDesignationKey(text, true);
        const skbdocKey = extractOpeningSkbdocKey(text);
        const key = abbreviatedName || reportKey || designationKey || skbdocKey || extractAuthorYearKey(text);
        return open(paragraph, text, shift, {
          key: key || text.slice(0, 40),
          /* Nothing in it reads as what it is cited by. */
          unread: !key,
          num: null,
          type: abbreviatedName ? 'abbreviated-name'
            : reportKey ? 'skb-report'
            : designationKey ? 'designation'
            : skbdocKey ? 'skbdoc'
            : 'author-year',
          abbreviatedName
        });
      };
      for (const paragraph of paragraphs) {
        const text = paragraph.text.trim();
        const trimShift = paragraph.text.length - paragraph.text.trimStart().length;
        const internal = internalReferenceHeading(text);
        if (internal || isListHeading(paragraph)) { finish(); abbreviated = internal === 'abbreviated'; listPart++; continue; }
        if (isReferenceSectionNotice(text) || (!current && !entries.length && isListIntroduction(text))) { finish(); continue; }
        if (!text) { finish(); continue; }
        /* "2003. Title" goes on with the entry before it. */
        const number = text.match(/^(?:\[(\d{1,3})\]|(\d{1,3})[.)\s]\s)/);
        if (number || (paragraph.numId && paragraph.numId !== '0')) {
          finish();
          autoNum = number ? Number(number[1] || number[2]) : autoNum + 1;
          const withoutNumber = number ? text.replace(/^\[?\d+\]?[.)\s]+/, '') : text;
          const body = number ? withoutNumber.trim() : text;
          /* The stripped number shifts every offset in the paragraph. */
          const bodyShift = trimShift + (text.length - withoutNumber.length)
            + (withoutNumber.length - withoutNumber.trimStart().length);
          const abbreviatedName = abbreviated ? extractAbbreviatedReferenceName(body) : null;
          current = open(paragraph, body, bodyShift, {
            key: `[${autoNum}]`, num: autoNum, raw: text,
            type: abbreviatedName ? 'abbreviated-name' : 'numbered', abbreviatedName
          });
        } else if ((abbreviated && extractAbbreviatedReferenceName(text)) || (current && looksLikeRefStart(text))) {
          finish(); current = unnumbered(text, paragraph, trimShift);
        } else if (current) {
          const offset = current.body.length + 1;
          current.body += ` ${text}`;
          current.raw += ` ${text}`;
          current.boldSpans.push(...boldRanges(paragraph, trimShift, text.length, offset));
          current.pieces.push(piece(paragraph, offset, text.length, trimShift));
        } else current = unnumbered(text, paragraph, trimShift);
      }
      finish();
      for (const entry of entries) entry.aliases = collectReferenceAliases(entry);
      return entries;
    }

    function looksLikeRefStart(text) { return Boolean(extractReferenceKey(text)); }

    /* A word between commas that belongs to the name before it, or to none. */
    const NAME_SUFFIX = /^(?:Jr|Sr|II|III)\.?$/;
    const ET_AL = /(?:^|\s+)(?:et\.?\s+al\.?|m\.?\s?fl\.?)$/i;

    /*
      The names in an entry's opening, "Petrone J, Sohlenius G": each as
      {name, initials}, with .etAl on the array where the opening ends so;
      or null where it is no list of names. Initials after a comma of their
      own, "Ising, J" and "Durbin, P.W.", go with the name before. A name
      with no initials at all is an organisation's.
    */
    function readEntryNames(block) {
      /* "U.S. EPA" is US EPA, not the EPA of somebody U. S. */
      const text = String(block).trim().replace(/(?<!\p{L})([UE])\.\s?([SKNU])\.(?=\s)/gu, '$1$2');
      if (!text || text.length > 600 || /[:!?\d]|\.\s+\p{Ll}{3,}/u.test(text.replace(/\bet\.?\s+al\.?/gi, ''))) return null;
      const names = [];
      names.etAl = false;
      for (const piece of text.split(/\s*[,;]\s*(?:(?:and|och|&)\s+)?|\s+(?:and|och|&)\s+/)) {
        /* "Grenthe I (ed)", and "(eds)" by itself. */
        const named = piece.replace(/(?:^|\s+)\((?:eds?|red)\.?\)$/i, '');
        /* "Smith J et al.", and "et al." by itself. */
        const part = named.replace(ET_AL, '');
        if (part !== named) names.etAl = true;
        if (!part) continue;
        const words = part.split(/\s+/);
        if (NAME_SUFFIX.test(words[0]) && names.length) words.shift();
        const last = names.at(-1);
        if (last && !last.initials && !/^\p{Lu}{2,}$/u.test(last.name)
          && words.every(word => isAuthorInitial(word) && (/\./.test(word) || word.length < 3))) {
          last.initials = words.join(' ');
          continue;
        }
        const initials = [];
        const company = words.length > 2 && /^(?:AB|AG|SA|HB|KB|Oy|AS|SE)$/.test(words.at(-1));
        /* "van Genuchten M Th", "Smith J Jr": two letters after an initial. */
        const isInitial = at => isAuthorInitial(words.at(at)) || (/^\p{Lu}\p{Ll}$/u.test(words.at(at)) && words.length > 2 && isAuthorInitial(words.at(at - 1)));
        while (!company && words.length > 1 && isInitial(-1)) initials.unshift(words.pop());
        /* "J.-P. Smith": initials in front, told by their full stops. */
        if (!initials.length) while (words.length > 1 && /^(?:-?\p{Lu}\.)+$/u.test(words[0])) initials.push(words.shift());
        if (words.length) names.push({ name: words.join(' '), initials: initials.join(' ') });
      }
      /* A name starts with a capital and is no sentence. */
      const isName = ({ name }) => /^(?:(?:van|von|de|del|della|der|den|di|da|dos|du|la|le|af)\s+)*\p{Lu}/iu.test(name)
        && name.split(' ').length <= 8 && !/\s(?:was|is|were|are|by|with|from|that|this|on|at|to|in|an?)\s/i.test(name);
      return names.length && names.every(isName) ? names : null;
    }

    /*
      A source without a year has "n d", no date given, and in Swedish "u å"
      in its place (1215757, section 4.13), here with or without full stops.
    */
    const UNDATED = String.raw`n\.?\s?d\.?|u\.?\s?å\.?`;
    const yearAsWritten = year => (/^\d/.test(year) ? year : /^u/.test(year) ? 'u å' : 'n d');

    /*
      What an author-year entry opens with, as {names, year, block, end}, or
      null: the names read and as they are written, the year, and where it
      ends. commaBefore is whether the year stands as SKB writes it.
      "Authors, 2022. Title", and with the common slip "Authors, 2022 Title",
      which would otherwise be read as more of the entry before it. So would
      the openings of other styles be, "Smith, J. (2010). Title" and
      "Smith J. 2010. Title": without the comma, only people, who have
      initials, are told from a sentence.
    */
    const ENTRY_YEAR = String.raw`((?:1[89]\d{2}|20\d{2})[a-z]?|${UNDATED})`;
    const ENTRY_OPENINGS = [
      { form: new RegExp(String.raw`^(.{1,600}?),\s*${ENTRY_YEAR}(?=\s*[.,#]|\s+[A-ZÅÄÖÀ-ÖØ-Þ])`, 'u') },
      { form: new RegExp(String.raw`^(.{1,600}?)[\s.,]*\s\(${ENTRY_YEAR}\)(?=\s*[.,:])`, 'u') },
      { form: new RegExp(String.raw`^(.{1,600}?)[\s.,]*\s\(${ENTRY_YEAR}\)(?=\s+["“”'‘’]?[A-ZÅÄÖÀ-ÖØ-Þ])`, 'u'), people: true },
      { form: new RegExp(String.raw`^(.{1,600}?)\s+${ENTRY_YEAR}(?=\s*[.,:])`, 'u'), people: true }
    ];

    function readEntryOpening(text) {
      for (const { form, people } of ENTRY_OPENINGS) {
        const match = String(text).match(form);
        const names = match && readEntryNames(match[1]);
        if (names && (!people || names.every(({ initials }) => initials))) return { names, year: yearAsWritten(match[2]), block: match[1], end: match[0].length, commaBefore: form === ENTRY_OPENINGS[0].form };
      }
      return null;
    }

    const ONE_NAME_AND_YEAR = /^((?:(?:van|von|de|del|della|der|den|di|da|du|la|le|af)\s+)*[A-ZÀ-ÖØ-Þ][A-Za-zÀ-ÖØ-Þà-öø-ÿ-]+(?:\s*\([Ee]d\))?(?:\s+(?:[Ee]t\s+al\.?|m\.\s?fl\.?))?(?:,\s*[A-ZÀ-ÖØ-Þ][A-Za-zÀ-ÖØ-Þà-öø-ÿ.]+)?)(?:,\s*|\s+)((?:1[89]\d{2}|20\d{2})[a-z]?|n\.?\s?d\.?|u\.?\s?å\.?)(?=\s*(?:[.,:;(#]|$)|\s+["“”'‘’]?[A-ZÀ-ÖØ-Þ])/;

    /*
      The key an entry is cited by, "Smith et al. 2003". Editor suffixes are
      part of it: "Aquilonius(ed) K, 2010" gives "Aquilonius(ed) 2010".
    */
    function extractAuthorYearKey(text) {
      const opening = readEntryOpening(text);
      if (opening) {
        /* Among people an organisation without initials is left out, as is
           what is no name at all. */
        const people = opening.names.filter(({ initials }) => initials);
        const names = (people.length ? people : opening.names).map(({ name }) => name);
        if (names.length > 2 || opening.names.etAl) return `${names[0]} et al. ${opening.year}`;
        return `${names.join(' and ')} ${opening.year}`;
      }
      /* "BSC 2005. Title", "Smith et al. 2003". */
      const simple = text.match(ONE_NAME_AND_YEAR);
      return simple ? `${simple[1]} ${yearAsWritten(simple[2])}` : null;
    }

    function isAuthorInitial(value) {
      const clean = String(value).replace(/\./g, '');
      return clean.split('-').every(part => /^[A-ZÀ-ÖØ-Þ]{1,3}$/.test(part)) && !/^(?:SKB|SKI|SSI|SSM|NEA|WHO|EPA|DOE|NRC|IEA|ISO)$/.test(clean);
    }

    function normaliseDashes(text) { return String(text).replace(/[\u2010\u2011\u2012\u2013\u2014\u2212]/g, '-'); }

    /* The start of a reference-list entry, before what it is entered under:
       an optional number, "[12]", "12." or "12)". */
    const ENTRY_START = String.raw`^\s*(?:(?:\[\d+\]|\d+[.)])\s*)?`;

    const SKB_REPORT_KEY = {
      atStart: new RegExp(String.raw`${ENTRY_START}(?:SKB[\s-]*)?(${SKB_REPORT_NUMBER})(?=$|[^A-Za-z0-9])`, 'i'),
      anywhere: new RegExp(String.raw`(?:^|[^A-Za-z0-9])(?:SKB[\s-]*)?(${SKB_REPORT_NUMBER})(?=$|[^A-Za-z0-9])`, 'i')
    };

    function extractSkbReportKey(text, startOnly = false) {
      const normalized = normaliseDashes(text).replace(/\s+/g, ' ').trim();
      const match = normalized.match(startOnly ? SKB_REPORT_KEY.atStart : SKB_REPORT_KEY.anywhere);
      return match ? `SKB ${match[1].toUpperCase()}` : null;
    }

    /*
      DESIGNATION REFERENCES

      Sections 4.10-4.12 of 1215757 enter a standard, a government publication
      or a statute under its designation, and there the publication year is
      part of the designation itself:

          SFS 1984:3      SSMFS 2008:21      SOU 2010:6
          Ds 2007:30      SS-EN 1936:1999    BFS 2011:10

      The number after the colon is what tells one regulation from another, so
      it belongs in the key. Read as an ordinary author-year citation the colon
      part is lost, and every SSMFS regulation issued in 2008 collapses onto
      the same key — which reported "SSMFS 2008:37" in the text as a correct
      match for "SSMFS 2008:21" in the list, and two such references in one
      list as duplicates of each other.
    */
    const DESIGNATION_PREFIX = String.raw`[A-ZÅÄÖ][A-Za-zÅÄÖåäö]{0,11}(?:-[A-Z]{1,4})?`;
    const DESIGNATION_NUMBER = String.raw`(?:1[89]|20)\d{2}:\d{1,4}[a-z]?`;

    const DESIGNATION_KEY = {
      atStart: new RegExp(String.raw`${ENTRY_START}(${DESIGNATION_PREFIX})\s+(${DESIGNATION_NUMBER})(?=$|[^\d])`, 'u'),
      anywhere: new RegExp(String.raw`\b(${DESIGNATION_PREFIX})\s+(${DESIGNATION_NUMBER})(?=$|[^\d])`, 'u')
    };

    /**
     * The designation a reference is entered under, if it has one.
     *
     * @param {string} text
     * @param {boolean} [startOnly] - Only match at the start of the reference
     * @returns {string|null} e.g. "SSMFS 2008:21"
     */
    function extractDesignationKey(text, startOnly = false) {
      const match = normaliseDashes(text).replace(/\s+/g, ' ').match(startOnly ? DESIGNATION_KEY.atStart : DESIGNATION_KEY.anywhere);
      return match ? `${match[1]} ${match[2]}` : null;
    }

    /** The author-year reading of a designation, which must not be trusted. */
    function truncatedDesignationKey(designation) {
      const match = String(designation).match(/^(.*?)\s+((?:1[89]|20)\d{2}):/);
      return match ? `${match[1]} ${match[2]}` : null;
    }

    /* The documents of SKB's archive a text names: "SKBdoc 1234567". */
    const SKBDOC_NUMBER = /\bSKBdoc(?:\s*(?:nr|no|id)\.?)?[\s:]*(\d{6,8})(?!\d)/gi;

    function extractSkbdocKeys(text) {
      return [...String(text).matchAll(SKBDOC_NUMBER)].map(match => `SKBdoc ${match[1]}`);
    }

    /* The one an entry is entered under: "SKBdoc 1234567 ver 1.0. Title". */
    function extractOpeningSkbdocKey(text) {
      return /^\s*(?:\d{1,3}[.)]\s+)?SKBdoc\b/i.test(text) ? extractSkbdocKeys(text)[0] || null : null;
    }

    function extractReferenceKey(text) {
      return extractSkbReportKey(text, true)
        || extractDesignationKey(text, true)
        || extractOpeningSkbdocKey(text)
        || extractAuthorYearKey(text);
    }
    function collectReferenceAliases(entry) {
      const designation = extractDesignationKey(entry.body, true);
      /*
        The author-year reading of a designation is deliberately not kept as an
        alias. "SSMFS 2008" identifies no regulation, and as an alias it would
        match every SSMFS reference of that year at once — the silent
        mismatch this whole path exists to prevent. Such a citation is
        reported as an orphan instead.
      */
      const truncated = designation ? normaliseKey(truncatedDesignationKey(designation) || '') : '';
      const authorYear = extractAuthorYearKey(entry.body);
      const aliases = [
        entry.key,
        entry.abbreviatedName,
        truncated && normaliseKey(authorYear || '') === truncated ? null : authorYear,
        designation,
        extractSkbReportKey(entry.body, true),
        extractSkbReportKey(entry.body),
        ...extractSkbdocKeys(entry.body),
        /* "US EPA 2004" is also cited as EPA. */
        /^US \p{Lu}{2}/u.test(authorYear || '') ? authorYear.slice(3) : null
      ];
      return [...new Set(aliases)].filter(Boolean);
    }
