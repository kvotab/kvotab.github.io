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

    /* Each paragraph's section: the text of the last heading at or before it. */
    function assignSections(paragraphs) {
      let section = '';
      for (const paragraph of paragraphs) {
        if (headingLevel(paragraph.style) && paragraph.text) section = paragraph.text;
        paragraph.section = section;
      }
    }

    /* Which of the two headings SKB's PSAR reports divide a reference list
       with a paragraph is: 'abbreviated', 'other', or null for neither. */
    function internalReferenceHeading(text) {
      const match = normaliseHeadingText(text).match(/^(References with abbreviated names|Other references)\s*[.:]?$/i);
      if (!match) return null;
      return /^references/i.test(match[1]) ? 'abbreviated' : 'other';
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

    function splitAtRefList(paragraphs) {
      const explicitEndRe = /^\s*(?:\d[\d.]*\s+)?(?:appendix|appendices|bilaga|bilagor|annex|glossary|ordlista|index|supplementary material|supporting information|distribution list|approval record|document history)\b/i;

      /*
        Where a list that starts after startIndex ends: at the next paragraph
        that ends it by name (an appendix, a glossary …), and under a heading
        with an outline level at the next heading of that level or above
        that is not one of the list's own ("Other references").
      */
      function findListEnd(startIndex, level = null) {
        for (let index = startIndex + 1; index < paragraphs.length; index++) {
          const { text: raw, outlineLevel } = paragraphs[index];
          const text = normaliseHeadingText(raw);
          if (!text) continue;
          if (explicitEndRe.test(text)) return index;
          if (level !== null && Number.isInteger(outlineLevel) && outlineLevel <= level && !internalReferenceHeading(text)) return index;
        }
        return paragraphs.length;
      }

      function countPlausibleReferences(startIndex, endIndex) {
        let count = 0;
        for (let index = startIndex + 1; index < endIndex; index++) {
          const text = normaliseHeadingText(paragraphs[index].text);
          if (!text || internalReferenceHeading(text) || isReferenceSectionNotice(text)) continue;
          if (extractAbbreviatedReferenceName(text) || looksLikeRefStart(text)) count++;
        }
        return count;
      }

      /* A list starting after start, under the heading at headingIndex. */
      function referenceHeadingCandidate(headingIndex, start, kind) {
        const paragraph = paragraphs[headingIndex];
        const outlineLevel = Number.isInteger(paragraph?.outlineLevel) ? paragraph.outlineLevel : null;
        /* A heading by its style's name ("Heading 1", "Rubrik 1") or by the
           outline level Word gives it: "Título 1" is the style "ttulo1". */
        const isHeading = headingLevel(paragraph?.style || '') > 0 || outlineLevel !== null;
        const end = findListEnd(start, outlineLevel);
        return {
          start,
          end,
          kind,
          plausibleCount: countPlausibleReferences(start, end),
          isHeading,
          isInTable: Boolean(paragraph?.isInTable),
          /* A matching word in an ordinary table cell is usually a label,
             table content, or a table-of-contents entry, not the section
             heading. A genuine heading inside a table is retained as a
             lower-priority exceptional candidate. */
          eligible: !paragraph?.isInTable || isHeading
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
        const text = normaliseHeadingText(paragraphs[index].text);
        if (REF_HEADING_RE.test(text)) candidates.push(referenceHeadingCandidate(index, index, 'main heading'));
        /* An internal heading may open the list with no heading above it, so
           the list it belongs to is taken to start with it. */
        const internal = internalReferenceHeading(text);
        if (internal) candidates.push(referenceHeadingCandidate(index, index - 1, `${internal === 'abbreviated' ? 'abbreviated-references' : 'other-references'} heading`));
      }

      candidates.sort(compareReferenceHeadingCandidates);

      /*
        The list under a heading with references in it; else the list under
        a heading that is one, though nothing in it reads as a reference: an
        empty list, or one in a form the checks do not read (APA's "Surname,
        I. (2010)."). A list elsewhere would be a guess.
      */
      let selected = candidates.find(candidate => candidate.eligible && candidate.plausibleCount > 0)
        || candidates.find(candidate => candidate.eligible && candidate.isHeading)
        || null;

      /* Ordinary author-year fallback if the document has no such heading. */
      if (!selected) {
        const scanFrom = Math.floor(paragraphs.length * 0.45);
        for (let index = scanFrom; index < paragraphs.length; index++) {
          const text = normaliseHeadingText(paragraphs[index].text);
          if (!looksLikeRefStart(text) && !extractAbbreviatedReferenceName(text)) continue;

          const end = findListEnd(index - 1);
          const plausibleCount = countPlausibleReferences(index - 1, end);
          if (plausibleCount >= 3) {
            selected = {
              start: index - 1,
              end,
              kind: 'reference-pattern fallback',
              plausibleCount
            };
            break;
          }
        }
      }

      if (!selected) {
        console.warn('No reference-list anchor produced reference-like paragraphs.', {
          paragraphCount: paragraphs.length,
          candidates
        });
        for (const paragraph of paragraphs) {
          paragraph.documentRegion = 'body';
          paragraph.regionLabel = 'Main text';
        }
        return {
          refListParagraphs: [],
          bodyParagraphs: paragraphs,
          refListStart: -1,
          refListEnd: -1
        };
      }

      const start = Math.max(-1, selected.start);
      const end = Math.max(start + 1, selected.end);
      const refListParagraphs = paragraphs.slice(start + 1, end);

      let mainLocationSection = 'Main text';
      for (let index = 0; index <= start; index++) {
        const paragraph = paragraphs[index];
        const headingText = normaliseHeadingText(paragraph.text);
        if (headingText && headingLevel(paragraph.style) && !REF_HEADING_RE.test(headingText)) mainLocationSection = headingText;
        paragraph.documentRegion = 'before-references';
        paragraph.regionLabel = mainLocationSection;
      }
      for (let index = start + 1; index < end; index++) {
        paragraphs[index].documentRegion = 'references';
        paragraphs[index].regionLabel = 'References';
      }
      let postReferenceSection = 'After references';
      for (let index = end; index < paragraphs.length; index++) {
        const paragraph = paragraphs[index];
        const headingText = normaliseHeadingText(paragraph.text);
        if (headingText && (headingLevel(paragraph.style) || explicitEndRe.test(headingText))) postReferenceSection = headingText;
        paragraph.documentRegion = 'after-references';
        paragraph.regionLabel = postReferenceSection;
      }

      console.info('Selected reference-list anchor', {
        ...selected,
        paragraphCount: paragraphs.length,
        extractedParagraphCount: refListParagraphs.length,
        firstExtractedParagraphs: refListParagraphs.slice(0, 8).map(item => item.text),
        selectedHeadingWasInTable: Boolean(selected.isInTable),
        rejectedTableHeadingCandidates: candidates.filter(candidate => candidate.isInTable && !candidate.eligible)
      });

      return {
        refListParagraphs,
        bodyParagraphs: [
          ...paragraphs.slice(0, Math.max(0, start)),
          ...paragraphs.slice(end)
        ],
        refListStart: Math.max(0, start),
        refListEnd: end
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
        second.plausibleCount - first.plausibleCount ||
        second.start - first.start ||
        (second.end - second.start) - (first.end - first.start);
    }

    function isReferenceSectionNotice(text) {
      const normalized = normaliseHeadingText(text);
      return (
        /^SKB[’'\u2019]s?\s*\(Svensk Kärnbränslehantering AB\) publications can be found at/i.test(normalized) ||
        /^SKBdoc documents will be submitted upon request/i.test(normalized)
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
      const finish = () => { if (current) entries.push(current); current = null; };
      /* An entry opened by a paragraph: the body is the paragraph's text
         from shift on, and the entry is where the paragraph is. */
      const open = (paragraph, body, shift, fields) => ({
        ...fields, body, raw: fields.raw ?? body, paraIndex: paragraph.index, ...paragraphPlace(paragraph),
        boldSpans: boldRanges(paragraph, shift, body.length, 0)
      });
      const unnumbered = (text, paragraph, shift) => {
        const abbreviatedName = abbreviated ? extractAbbreviatedReferenceName(text) : null;
        const reportKey = extractSkbReportKey(text, true);
        const designationKey = reportKey ? null : extractDesignationKey(text, true);
        return open(paragraph, text, shift, {
          key: abbreviatedName || reportKey || designationKey || extractAuthorYearKey(text) || text.slice(0, 40),
          num: null,
          type: abbreviatedName ? 'abbreviated-name'
            : reportKey ? 'skb-report'
            : designationKey ? 'designation'
            : 'author-year',
          abbreviatedName
        });
      };
      for (const paragraph of paragraphs) {
        const text = paragraph.text.trim();
        const trimShift = paragraph.text.length - paragraph.text.trimStart().length;
        const internal = internalReferenceHeading(text);
        if (internal) { finish(); abbreviated = internal === 'abbreviated'; continue; }
        if (isReferenceSectionNotice(text)) { finish(); continue; }
        if (!text) { finish(); continue; }
        const number = text.match(/^(?:\[(\d+)\]|(\d+)[.)\s]\s)/);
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
        } else current = unnumbered(text, paragraph, trimShift);
      }
      finish();
      for (const entry of entries) entry.aliases = collectReferenceAliases(entry);
      return entries;
    }

    function looksLikeRefStart(text) { return Boolean(extractReferenceKey(text)); }

    function extractAuthorYearKey(text) {
      /*
        Editor suffixes are part of the citation key. For example,
        "Aquilonius(ed) K, 2010" produces "Aquilonius(ed) 2010".
      */
      /*
        Accept both the normal form "Authors, 2022. Title" and the common
        punctuation error "Authors, 2022 Title". Without this fallback, a
        reference missing the period after its year is treated as continuation
        text and gets merged into the preceding reference.
      */
      const list = text.match(
        /^(.+),\s*((?:1[89]\d{2}|20\d{2})[a-z]?)(?=\s*[.,]|\s+[A-ZÅÄÖÀ-ÖØ-Þ])/u
      );
      if (list) {
        const surnames = list[1].split(',').map(part => part.trim().split(/\s+/)).map(words => {
          let removed = false;
          while (words.length > 1 && isAuthorInitial(words.at(-1))) { words.pop(); removed = true; }
          return removed ? words.join(' ') : '';
        }).filter(Boolean);
        if (surnames.length === 1) return `${surnames[0]} ${list[2]}`;
        if (surnames.length === 2) return `${surnames[0]} and ${surnames[1]} ${list[2]}`;
        if (surnames.length > 2) return `${surnames[0]} et al. ${list[2]}`;
      }
      const simple = text.match(/^([A-ZÀ-ÖØ-Þ][A-Za-zÀ-ÖØ-Þà-öø-ÿ-]+(?:\s*\(ed\))?(?:\s+(?:et\s+al\.?|m\.fl\.?))?(?:,\s*[A-ZÀ-ÖØ-Þ][A-Za-zÀ-ÖØ-Þà-öø-ÿ.]+)?)(?:,\s*|\s+)((?:1[89]\d{2}|20\d{2})[a-z]?)/i);
      return simple ? `${simple[1]} ${simple[2]}` : null;
    }

    function isAuthorInitial(value) {
      const clean = String(value).replace(/\./g, '');
      return clean.split('-').every(part => /^[A-ZÀ-ÖØ-Þ]{1,3}$/.test(part));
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

    function extractReferenceKey(text) {
      return extractSkbReportKey(text, true)
        || extractDesignationKey(text, true)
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
        extractSkbReportKey(entry.body)
      ];
      return [...new Set(aliases)].filter(Boolean);
    }
