/* ==========================================================================
   SKB REFERENCE CHECKER — citations

   Finding citations in the running text, telling a Zotero field from typed
   text, and cross-referencing citations against the reference list.

   One of the skbref-*.js classic scripts, which share one global scope; the
   four-space indent is deliberate (README-skbref.md says why).
   ========================================================================== */
'use strict';

    /*
      The patterns citations are found by, built from their parts once. An
      author list in parentheses is tried at every comma before every year,
      and each try used to compile its pattern again.
    */
    const CITATION_RE = (() => {
      const year = String.raw`(?:1[89]\d{2}|20\d{2})[a-z]?`;
      const particles = String.raw`(?:(?:van|von|de|del|della|der|den|di|da|dos|du|la|le|af)\s+)*`;
      const word = String.raw`[\p{Lu}][\p{L}'’\-]{0,40}`;
      const editor = String.raw`(?:\s*\(ed\))?`;
      const etAl = String.raw`(?:et\s+al\.?|m\.fl\.?)`;
      const and = '(?:and|och|&)';

      /* One author as a parenthetical citation writes it: an organisation or
         a surname, perhaps "(ed)", perhaps initials. */
      const author = String.raw`(?:[A-ZÅÄÖ]{2,}(?:-[A-ZÅÄÖ]{2,})?|${particles}${word}(?:\s+${word})*)${editor}(?:\s+[A-ZÅÄÖ](?:-[A-ZÅÄÖ])?){0,3}`;

      /* An author before "(year)" in the sentence. Looser than the above:
         any letter may start a word, and no initials are read. */
      const narrativeName = String.raw`(?:[A-ZÅÄÖ]{2,}|(?:[\p{L}][\p{L}'’\-]{0,40})(?:\s+[\p{L}][\p{L}'’\-]{0,40})*${editor})`;

      return {
        year: new RegExp(year, 'giu'),
        /* All of a citation's author text: et al., two authors, a list, or one. */
        authorExpression: new RegExp(String.raw`^(?:${author}\s+${etAl}|${author}\s+${and}\s+${author}|${author}(?:\s*,\s*${author}){1,}|${author})$`, 'u'),
        /* What introduces a citation after prose in the same parentheses. */
        introduction: /\b(?:in|by|from|see|cf\.|according to|reported by|described by)\s+([^;]+)$/iu,
        /* Crawford (2018), Vallery C (2001). */
        singleNarrative: new RegExp(String.raw`(?:^|[^\p{L}'’\-])(${particles}[\p{Lu}][\p{L}'’\-]{1,40}(?:\s+[\p{Lu}](?:-[\p{Lu}])?){0,3}${editor})\s*\((${year})\)`, 'gu'),
        /* Vidstrand et al. (2013, 2014b). */
        multiYearNarrative: new RegExp(String.raw`(?:^|[^\p{L}'’\-])(${particles}${word}${editor}(?:\s+${etAl})?|${particles}${word}\s+${and}\s+${particles}${word})\s*\((${year}(?:\s*,\s*${year})+)\)`, 'gu'),
        /* Grolander et al. (2024), Smith and Jones (2020). */
        narrative: new RegExp(String.raw`(?:^|[^\p{L}])(${narrativeName}(?:\s+${etAl})?(?:\s+${and}\s+${narrativeName})?)\s*\((${year})(?:\s*,\s*[^()]*)?\)`, 'gu'),
        /* SSMFS (2008:37), SSMFS 2008:37. */
        designations: [
          new RegExp(String.raw`\b(${DESIGNATION_PREFIX})\s*\(\s*(${DESIGNATION_NUMBER})\s*\)`, 'gu'),
          new RegExp(String.raw`\b(${DESIGNATION_PREFIX})\s+(${DESIGNATION_NUMBER})(?=$|[^\d])`, 'gu')
        ],
        /* SKB (TR-11-01). */
        skbReportInParentheses: new RegExp(String.raw`\bSKB\s*\(\s*(${SKB_REPORT_NUMBER})\s*\)`, 'gi'),
        skbParenthetical: new RegExp(String.raw`\(\s*SKB\s*,\s*(${year})([^()]*)\)`, 'gi'),
        /* SKB (2014, 2015), SKB 2014, SKB TR-11-01. */
        skb: new RegExp(String.raw`\bSKB\s+(?:\((${year}(?:[,\s]+${year})*)\)|(${year})|(${SKB_REPORT_NUMBER}))`, 'gi')
      };
    })();

    function findInTextCites(paragraphs, entries) {
      const citations = [];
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
      for (const paragraph of paragraphs) {
        if (!paragraph.text) continue;
        const first = citations.length;
        findDesignationCitations(paragraph, citations);
        const designations = citations.slice(first);
        findAuthorYearCitations(paragraph, citations);
        findSkbCitations(paragraph, citations);
        /*
          "SSMFS 2008:37" also parses as the author-year citation
          "SSMFS 2008". Drop that reading where the paragraph really carries
          the designation, so one citation is not reported twice — once
          correctly and once as an orphan.
        */
        if (designations.length) {
          const truncated = new Set(designations
            .map(citation => truncatedDesignationKey(citation.key))
            .filter(Boolean)
            .map(normaliseKey));
          for (let index = citations.length - 1; index >= first; index--) {
            const citation = citations[index];
            if (citation.type !== 'designation' && truncated.has(normaliseKey(citation.key))) {
              citations.splice(index, 1);
            }
          }
        }
        for (const { name, regex } of abbreviations) {
          for (const match of paragraph.text.matchAll(regex)) {
            const end = match.index + match[0].length;
            citations.push({
              ...makeCitation(name, paragraph, 'abbreviated-name', name),
              raw: match[1], matchStart: end - match[1].length, matchEnd: end
            });
          }
        }
        classifyCitationSources(paragraph, citations.slice(first));
      }
      assignCitationOccurrenceOffsets(citations);
      return uniqueBy(citations, citation => `${normaliseKey(citation.key)}|${citation.paraIndex}|${citation.matchStart ?? -1}|${citation.matchEnd ?? -1}`);
    }

    /*
      Where in its paragraph a citation's text is, as {start, end}, or null:
      the first of "author (year)", "author year", what was matched and the
      key that occurs, looked for after `from` and then from the start.
    */
    function locateCitationText(citation, from = 0) {
      const text = String(citation.paraText || '');
      const candidates = [];
      if (citation.author && citation.year) candidates.push(`${citation.author} (${citation.year})`, `${citation.author} ${citation.year}`);
      candidates.push(citation.raw, citation.key);
      for (const value of candidates) {
        const candidate = String(value || '').trim();
        if (!candidate) continue;
        let start = text.indexOf(candidate, from);
        if (start < 0) start = text.indexOf(candidate);
        if (start >= 0) return { start, end: start + candidate.length };
      }
      return null;
    }

    /* Offsets for the citations found without them. A key cited twice in a
       paragraph is looked for after the place of the one before. */
    function assignCitationOccurrenceOffsets(citations) {
      const cursors = new Map();
      for (const citation of citations) {
        if (Number.isFinite(citation.matchStart) && Number.isFinite(citation.matchEnd)) continue;
        const cursorKey = `${citation.paraIndex}|${normaliseKey(citation.key)}`;
        const found = locateCitationText(citation, cursors.get(cursorKey) || 0);
        if (!found) continue;
        citation.matchStart = found.start;
        citation.matchEnd = found.end;
        cursors.set(cursorKey, found.end);
      }
    }

    function normaliseCitationEvidence(value) {
      return normaliseDashes(String(value || ''))
        .normalize('NFC').toLowerCase()
        .replace(/\bet\s+al\.?/g, ' et al ')
        .replace(/\bm\.fl\.?/g, ' et al ')
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .replace(/\s+/g, ' ').trim();
    }

    function citationMatchesField(citation, field) {
      const fieldText = normaliseCitationEvidence(field.result);
      if (!fieldText) return false;
      const keyText = normaliseCitationEvidence(citation.key);
      if (keyText && fieldText.includes(keyText)) return true;
      const year = citation.year || String(citation.key).match(/\b(?:1[89]\d{2}|20\d{2})[a-z]?\b/i)?.[0] || '';
      const report = extractSkbReportKey(citation.key || '');
      if (report && fieldText.includes(normaliseCitationEvidence(report))) return true;
      const author = String(citation.author || citation.key)
        .replace(/\s+(?:1[89]\d{2}|20\d{2})[a-z]?.*$/i, '')
        .replace(/\s+(?:et\s+al\.?|m\.fl\.?).*$/i, '')
        .split(/\s+(?:and|och|&)\s+/i)[0]
        .trim();
      return Boolean(year && author && fieldText.includes(normaliseCitationEvidence(year)) && fieldText.includes(normaliseCitationEvidence(author)));
    }

    function extractBalancedJsonObject(value, startIndex) {
      let depth = 0, inString = false, escaped = false;
      for (let index = startIndex; index < value.length; index++) {
        const character = value[index];
        if (inString) {
          if (escaped) escaped = false;
          else if (character === '\\') escaped = true;
          else if (character === '"') inString = false;
          continue;
        }
        if (character === '"') { inString = true; continue; }
        if (character === '{') depth++;
        else if (character === '}') {
          depth--;
          if (depth === 0) return value.slice(startIndex, index + 1);
        }
      }
      return '';
    }

    function parseZoteroCitationField(instruction) {
      const marker = String(instruction || '').match(/ADDIN\s+ZOTERO_ITEM\s+CSL_CITATION\b/i);
      if (!marker) return null;
      const objectStart = instruction.indexOf('{', marker.index + marker[0].length);
      if (objectStart < 0) return null;
      const json = extractBalancedJsonObject(instruction, objectStart);
      if (!json) return null;
      try {
        const payload = JSON.parse(json);
        const citationItems = Array.isArray(payload.citationItems) ? payload.citationItems : [];
        const linkedItems = citationItems.map(citationItem => {
          const uris = Array.isArray(citationItem.uris) ? citationItem.uris : [];
          const uri = uris.find(value => /\/items\/[A-Z0-9]+\/?$/i.test(value)) || uris[0] || '';
          const itemKey = uri.match(/\/items\/([A-Z0-9]+)\/?$/i)?.[1] || citationItem.itemData?.key || '';
          return { itemKey, uri, itemData: citationItem.itemData || null };
        }).filter(item => item.itemKey);
        return { payload, linkedItems };
      } catch (error) {
        console.warn('Could not parse Zotero citation field JSON:', error);
        return null;
      }
    }

    /* Whether each of a paragraph's citations is a Zotero field, another
       Word field, or typed text. */
    function classifyCitationSources(paragraph, citations) {
      const fields = paragraph.fields || [];
      const zoteroFields = fields.filter(field => field.isZoteroCitation);
      const otherFields = fields.filter(field => !field.isZoteroCitation && !field.isZoteroBibliography && field.result);
      for (const citation of citations) {
        const zoteroField = zoteroFields.find(field => citationMatchesField(citation, field));
        if (zoteroField) {
          citation.citationSource = 'zotero';
          citation.citationSourceLabel = 'Zotero field';
          citation.citationSourceDetail = 'ADDIN ZOTERO_ITEM CSL_CITATION';
          citation.zoteroFieldData = parseZoteroCitationField(zoteroField.instruction);
          citation.zoteroItemKeys = citation.zoteroFieldData?.linkedItems.map(item => item.itemKey) || [];
          continue;
        }
        const otherField = otherFields.find(field => citationMatchesField(citation, field));
        if (otherField) {
          citation.citationSource = 'field';
          citation.citationSourceLabel = 'Other Word field';
          citation.citationSourceDetail = otherField.type || 'FIELD';
        } else {
          citation.citationSource = 'plain';
          citation.citationSourceLabel = 'Plain text';
          citation.citationSourceDetail = zoteroFields.length
            ? 'Not matched to the Zotero field present in this paragraph'
            : 'No Zotero citation field detected';
        }
      }
    }

    function citationSourceBadge(citation) {
      const source = citation.citationSource || 'plain';
      const label = citation.citationSourceLabel || 'Plain text';
      const icon = source === 'zotero' ? 'Z' : source === 'field' ? 'F' : 'T';
      return `<span class="citation-source-badge ${source}" title="${escHtml(citation.citationSourceDetail || label)}">${icon} ${escHtml(label)}</span>`;
    }

    function extractCitationParentheticalGroups(text) {
      const groups = [];
      let depth = 0;
      let groupStart = -1;

      for (let index = 0; index < text.length; index++) {
        const character = text[index];

        if (character === '(') {
          if (depth === 0) groupStart = index;
          depth++;
          continue;
        }

        if (character === ')' && depth > 0) {
          depth--;

          if (depth === 0 && groupStart >= 0) {
            groups.push({
              raw: text.slice(groupStart, index + 1),
              content: text.slice(groupStart + 1, index),
              start: groupStart,
              end: index + 1
            });
            groupStart = -1;
          }
        }
      }

      return groups;
    }

    /* The author part of what precedes a year in parentheses, or null where
       that is prose rather than an author. */
    function extractCitationAuthorCandidate(prefixText) {
      let candidate = String(prefixText || '')
        .replace(/[,;\s]+$/, '')
        .trim()
        .replace(/^(?:e\.g\.|cf\.|see)\s+/iu, '');

      if (!candidate) return null;

      /*
        If explanatory prose precedes a citation inside the same pair of
        parentheses, keep only the text after the final citation-introducing
        boundary. Example: "cases 1, 11, and 15 in Öhman and Odén 2018"
        gives "Öhman and Odén", not "cases 1 et al.".
      */
      const introduced = candidate.match(CITATION_RE.introduction);
      if (introduced) candidate = introduced[1].trim();

      /* Colons, digits and sentence punctuation indicate ordinary prose,
         not an author or institutional-author expression. */
      if (/[:!?]/u.test(candidate) || /\d/u.test(candidate)) return null;
      if (/\.(?!\s*(?:al|fl)\.?\s*$)/iu.test(candidate.replace(/\bet\s+al\.?$/iu, '').replace(/\bm\.fl\.?$/iu, ''))) return null;

      return CITATION_RE.authorExpression.test(candidate) ? candidate : null;
    }

    /* The author as a reference-list key writes it. */
    function citationAuthorFromText(authorText) {
      const candidate = extractCitationAuthorCandidate(authorText);
      if (!candidate) return null;

      const cleaned = candidate
        .replace(/^\s*(?:see|e\.g\.|cf\.)\s+/i, '')
        .replace(/\s+/g, ' ')
        .replace(/[,;]\s*$/, '')
        .trim();

      const etAlMatch = cleaned.match(
        /^(.+?)\s+(?:et\s+al\.?|m\.fl\.?)$/i
      );
      if (etAlMatch) {
        return `${etAlMatch[1].trim()} et al.`;
      }

      /*
        Citation styles sometimes write all authors inside parentheses:
        (Lidman, Boily, Laudon, & Köhler, 2017). The reference-list key is
        first-author + et al., so convert lists of three or more authors.
      */
      const listedAuthors = cleaned
        .replace(/,?\s*&\s*/g, ', ')
        .split(/\s*,\s*/)
        .map(value => value.trim())
        .filter(Boolean);

      if (listedAuthors.length >= 3) {
        return `${listedAuthors[0]} et al.`;
      }

      if (listedAuthors.length === 2) {
        return `${listedAuthors[0]} and ${listedAuthors[1]}`;
      }

      return cleaned
        .replace(/\s*\(ed\)\s*/gi, '(ed) ')
        .replace(/\s*&\s*/g, ' and ')
        .replace(/\s+och\s+/gi, ' and ')
        .replace(/\s+/g, ' ')
        .trim();
    }

    function findAuthorYearCitations(paragraph, out) {
      function addCitation(authorText, year, raw) {
        const author = citationAuthorFromText(authorText);
        if (!author || author.toUpperCase() === 'SKB') return;

        out.push({
          ...makeCitation(`${author} ${year}`, paragraph, 'author-year', author, year),
          raw
        });
      }

      /*
        Parenthetical citations in the supplied document use comma style:
        (Grolander et al., 2024), (SSM, 2008), and semicolon-separated groups.
        A balanced-parentheses scanner is required because editor suffixes such
        as Aquilonius(ed) introduce nested parentheses inside the citation.
        The old parser split at every comma, separating authors from years and
        therefore finding no citations.
      */
      for (const groupMatch of extractCitationParentheticalGroups(paragraph.text)) {
        const group = groupMatch.content;
        const years = [...group.matchAll(CITATION_RE.year)];
        let previousAuthorText = null;
        let previousYearEnd = 0;

        for (const yearMatch of years) {
          const year = yearMatch[0];
          const yearStart = yearMatch.index;
          const textBeforeYear = group.slice(0, yearStart);

          /*
            Try every comma/semicolon boundary before this year. The earliest
            valid candidate preserves full author lists, while later boundaries
            allow a new citation after repeated years, for example:
            Bergman et al. 1977, 1979, Bergström 1983.
          */
          const candidateStarts = [0];
          for (const delimiter of textBeforeYear.matchAll(/[,;]\s*/g)) {
            candidateStarts.push(delimiter.index + delimiter[0].length);
          }

          let authorText = null;
          for (const candidateStart of candidateStarts) {
            const candidate = textBeforeYear.slice(candidateStart).trim();
            if (extractCitationAuthorCandidate(candidate)) {
              authorText = candidate;
              break;
            }
          }

          /* A bare subsequent year inherits the preceding author. */
          if (!authorText && previousAuthorText) {
            const betweenYears = group.slice(previousYearEnd, yearStart);
            if (/^[\s,]*$/.test(betweenYears)) {
              authorText = previousAuthorText;
            }
          }

          if (authorText) {
            addCitation(authorText, year, group.trim());
            previousAuthorText = authorText;
          }

          previousYearEnd = yearStart + year.length;
        }

        /* Suffix shorthand: (SSM 2021a, b) -> SSM 2021a and SSM 2021b. */
        if (previousAuthorText && years.length) {
          const lastYear = years.at(-1)[0];
          const suffixTail = group.slice(years.at(-1).index + lastYear.length);
          const baseYear = lastYear.slice(0, 4);
          for (const suffix of suffixTail.matchAll(/,\s*([a-z])(?=\s*(?:,|$))/gi)) {
            addCitation(previousAuthorText, `${baseYear}${suffix[1].toLowerCase()}`, group.trim());
          }
        }
      }

      /*
        Direct narrative citations with a single surname are handled first.
        This deliberately simple pass catches constructions such as
        "based on Crawford (2018)" without trying to interpret the preceding
        prose as part of the author name.
      */
      for (const [, authorText, year] of paragraph.text.matchAll(CITATION_RE.singleNarrative)) {
        addCitation(authorText, year, `${authorText} (${year})`);
      }

      /*
        Narrative citations can contain several years inside one pair of
        parentheses, for example Vidstrand et al. (2013, 2014b). Extract the
        author once and create one citation for every full year listed.
      */
      for (const [, authorText, yearList] of paragraph.text.matchAll(CITATION_RE.multiYearNarrative)) {
        for (const year of yearList.split(/\s*,\s*/).filter(Boolean)) {
          addCitation(authorText, year, `${authorText} (${yearList})`);
        }
      }

      for (const [, authorText, year] of paragraph.text.matchAll(CITATION_RE.narrative)) {
        addCitation(authorText, year, `${authorText} (${year})`);
      }
    }

    /*
      The three forms that occur in SKB reports:

          (SSMFS 2008:37)                 parenthetical
          SSMFS (2008:37)                 narrative, number in parentheses
          (SSMFS 2008:37, Section 10)     with a precise location
          ... in SSMFS 2008:21 (SSM 2008) bare, in the sentence structure

      Offsets are recorded from the match itself. The generic fallback in
      assignCitationOccurrenceOffsets looks for "author (year)" and
      "author year", neither of which occurs literally in "SSMFS (2008:37)".
    */
    function findDesignationCitations(paragraph, out) {
      const text = normaliseDashes(paragraph.text);
      for (const regex of CITATION_RE.designations) {
        for (const match of text.matchAll(regex)) {
          out.push({
            ...makeCitation(`${match[1]} ${match[2]}`, paragraph, 'designation', match[1], match[2].slice(0, 4)),
            raw: match[0],
            matchStart: match.index,
            matchEnd: match.index + match[0].length
          });
        }
      }
    }

    function findSkbCitations(paragraph, out) {
      const text = normaliseDashes(paragraph.text);
      for (const [, report] of text.matchAll(CITATION_RE.skbReportInParentheses)) {
        out.push(makeCitation(`SKB ${report.toUpperCase()}`, paragraph, 'skb-report'));
      }

      /* Parenthetical author-year form used throughout Swedish documents:
         (SKB, 2014), (SKB, 2008, 2009), and (SKB, 2021a, b). */
      for (const [, firstYear, rest] of paragraph.text.matchAll(CITATION_RE.skbParenthetical)) {
        out.push(makeCitation(`SKB ${firstYear}`, paragraph, 'skb-year'));
        const baseYear = firstYear.slice(0, 4);
        for (const extra of rest.split(/\s*,\s*/).map(value => value.trim()).filter(Boolean)) {
          if (/^(?:1[89]\d{2}|20\d{2})[a-z]?$/.test(extra)) {
            out.push(makeCitation(`SKB ${extra}`, paragraph, 'skb-year'));
          } else if (/^[a-z]$/i.test(extra)) {
            out.push(makeCitation(`SKB ${baseYear}${extra.toLowerCase()}`, paragraph, 'skb-year'));
          }
        }
      }

      for (const [, yearList, year, report] of text.matchAll(CITATION_RE.skb)) {
        if (yearList) for (const value of yearList.split(/\s*,\s*/)) out.push(makeCitation(`SKB ${value}`, paragraph, 'skb-year'));
        else if (year) out.push(makeCitation(`SKB ${year}`, paragraph, 'skb-year'));
        else out.push(makeCitation(`SKB ${report.toUpperCase()}`, paragraph, 'skb-report'));
      }
    }

    function makeCitation(key, paragraph, type, author = null, year = null) {
      return {
        key, raw: key, paraIndex: paragraph.index,
        ...paragraphPlace(paragraph),
        section: paragraph.section,
        documentRegion: paragraph.documentRegion || 'body',
        regionLabel: paragraph.regionLabel || paragraph.section || 'Main text',
        paraText: paragraph.text, type, author, year
      };
    }
    function normaliseKey(key) { return normaliseDashes(key).normalize('NFC').toLowerCase().replace(/et\s*al\.?/g, 'etal').replace(/\s*-\s*/g, '-').replace(/[\s.,;:!?\'"()\[\]{}]/g, ''); }

    /*
      Section 3.2.4 of the reference guide adds author initials to an in-text
      citation when two authors share a surname: "Vallery C (2001)". The
      reference-list key carries no initials, so drop them when matching.
    */
    function stripCitationInitials(key) {
      return String(key)
        .replace(/\s+[\p{Lu}](?:-[\p{Lu}])?(?=\s|$)/gu, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    }

    function fuzzyMatch(first, second) {
      if (first.length < 4 || second.length < 4) return false;
      if (first.includes(second) || second.includes(first)) return true;
      const grams = value => new Set([...Array(Math.max(0, value.length - 1))].map((_, index) => value.slice(index, index + 2)));
      const left = grams(first), right = grams(second);
      return [...left].filter(gram => right.has(gram)).length / Math.max(left.size, right.size, 1) > .7;
    }

    /*
      Each citation filed under the entries it cites: by key, by an alias of
      the key, by the key without initials, and last by a close key.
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
      const orphanCites = [];
      for (const citation of citations) {
        const key = normaliseKey(citation.key);
        let matches = entriesFor(key);
        if (!matches.length) {
          const withoutInitials = normaliseKey(stripCitationInitials(citation.key));
          if (withoutInitials !== key) matches = entriesFor(withoutInitials);
        }
        if (!matches.length) for (const [candidate, list] of byKey) if (fuzzyMatch(key, candidate)) { matches = list; break; }
        if (matches.length) matches.forEach(entry => entry.cites.push(citation));
        else orphanCites.push(citation);
      }
      return { orphanCites, uncitedRefs: entries.filter(entry => !entry.cites.length), duplicateKeys: [...byKey.values()].filter(list => list.length > 1) };
    }

    const YEAR_RE = /\b(1[89]\d{2}|20\d{2})[a-z]?\b/;
    /*
      An orphan citation and an uncited reference are usually two views of the
      same mistake: "Anderson et al. 1997" in the text against "Anderson 1997"
      in the list. Pair them up so the author sees the likely fix instead of
      two unrelated lists.
    */
    function attachOrphanSuggestions(report) {
      for (const citation of report.orphanCites) {
        const citationKey = normaliseKey(stripCitationInitials(citation.key)).replace(/etal/g, '');
        let best = null;
        for (const entry of report.uncitedRefs) {
          const entryKey = normaliseKey(entry.key).replace(/etal/g, '');
          const score = stringSimilarity(citationKey, entryKey);
          if (!best || score > best.score) best = { entry, score };
        }
        if (best && best.score >= 0.62) {
          citation.suggestion = best.entry;
          citation.suggestionScore = best.score;
          best.entry.suggestedFor = [...(best.entry.suggestedFor || []), citation.key];
        }
      }
      return report;
    }

    function checkSkbFormat(entries) {
      const issues = [];
      const numbered = entries.filter(entry => entry.num !== null).sort((a, b) => a.num - b.num);
      for (let index = 0; index < numbered.length - 1; index++) {
        if (numbered[index + 1].num - numbered[index].num > 1) issues.push({ key: numbered[index + 1].key, issue: `Numbering gap: expected [${numbered[index].num + 1}] before [${numbered[index + 1].num}]`, severity: 'warn' });
      }
      for (const entry of entries) {
        const text = entry.body;
        if (!YEAR_RE.test(text)) issues.push({ key: entry.key, issue: 'No year detected in reference', severity: 'warn' });
        if (/^.+,\s*(?:1[89]\d{2}|20\d{2})[a-z]?\s+[A-ZÅÄÖÀ-ÖØ-Þ]/u.test(text)) {
          issues.push({
            key: entry.key,
            issue: 'Missing period after publication year',
            severity: 'warn'
          });
        }
        if (text.length < 30) issues.push({ key: entry.key, issue: 'Entry seems too short — likely incomplete', severity: 'warn' });
        if (/^https?:\/\//.test(text)) issues.push({ key: entry.key, issue: 'URL-only reference; add author, title, and access date', severity: 'error' });
        /*
          A doi is a persistent identifier, not a web page: section 4.4 of the
          reference guide gives doi examples with no access date, and appendix 1
          states that no period is written after a link.
        */
        const isDoi = /(?:doi\.org\/|\bdoi:\s*10\.|\b10\.\d{4,9}\/)/i.test(text);
        const endsWithLink = /(?:https?:\/\/|www\.)\S+$/i.test(text.trim());
        /*
          Section 4.13 of 1215757 writes the access date in square brackets
          after the address: "Available at: http://… [24 September 2011]."
          Only testing for the word "accessed" rejected every correctly
          formatted reference in the guide.
        */
        const hasBracketedDate = /\[[^\]]*\b(?:1[89]\d{2}|20\d{2})\b[^\]]*\]/.test(text);
        const hasAccessWord = /(?:accessed|hämtad|hämtat|visited|retrieved|besökt)\s/i.test(text);
        if (/https?:\/\//.test(text) && !isDoi && !hasBracketedDate && !hasAccessWord) issues.push({ key: entry.key, issue: 'URL present but no access date; it may be left out only for material that is unlikely to change (1215757, section 4.13)', severity: 'warn' });
        const last = text.trim().slice(-1);
        if (text.length > 20 && !endsWithLink && !['.', ')'].includes(last)) issues.push({ key: entry.key, issue: `Reference does not end with a period (ends with "${last}")`, severity: 'info' });
        if (endsWithLink && last === '.') issues.push({ key: entry.key, issue: 'Do not write a period after a link at the end of a reference', severity: 'info' });
      }
      return issues;
    }
