/* ==========================================================================
   SKB REFERENCE CHECKER — checks

   The writing-rule engine: running the three families of rules (official,
   citation and review), the checks that are code rather than patterns —
   chemistry, formatting, reference-list order and collation — and merging
   what the families find.

   One of the skbref-*.js classic scripts, which share one global scope; the
   four-space indent is deliberate (README-skbref.md says why).
   ========================================================================== */
'use strict';

    /*
      A finding of a rule from the guides: what the rule says of itself, what
      this place adds to it, and where it is. rule is a row of
      OFFICIAL_SKB_TEXT_RULES or of CODED_CHECKS.
    */
    function ruleIssue(rule, { match, paragraph = null, context = '', description = rule.description, severity = rule.severity, matchStart = null, matchEnd = null }) {
      return {
        match, description,
        ruleId: rule.id, ruleName: rule.label, legacyRuleIds: rule.legacyIds || [],
        category: rule.category, topic: rule.topic, severity,
        matchStart, matchEnd,
        source: SKB_RULE_SOURCES[rule.source] || rule.source,
        paragraphIndex: paragraph?.index ?? null,
        ...(paragraph ? paragraphPlace(paragraph) : {}),
        context: context || paragraph?.text || '',
        /* A finding about the list as a whole says so, and shows no words. */
        fullContext: (matchStart === null && context) || paragraph?.text || '',
        language: paragraph?.language || 'unknown',
        languageConfidence: paragraph?.languageConfidence || 0,
        languageRanges: paragraph?.languageRanges || []
      };
    }

    /* The same for a check that is code, by its name in CODED_CHECKS. */
    function checkIssue(name, place) { return ruleIssue(CODED_CHECKS[name], place); }

    /* Where in its paragraph's text a finding is: the start and end of what
       it matched. A rule may match at several places in a paragraph, and each
       is a finding of its own. */
    function placeOf(start, matched) {
      return { matchStart: start, matchEnd: start + matched.length };
    }

    /*
      What the source format lets a rule see. The .docx path records every
      distinction the guides are written in terms of; the PDF path does not,
      and says which — see PDF_CAPABILITIES in skbref/js/skb-pdf.js.
    */
    const FULL_CAPABILITIES = Object.freeze({
      'space-characters': true, 'underline': true, 'field-codes': true,
      'table-context': true, 'paragraph-breaks': true, 'paragraph-styles': true, 'character-styles': true
    });

    function ruleEvidenceAvailable(rule, capabilities) {
      return !rule.needs || capabilities[rule.needs] !== false;
    }

    /*
      A match that straddles a reconstructed line break is partly the
      reconstruction's own work: reading a PDF, the line break was replaced
      either by a space or by a joined-up word. Where the rule is about a dash,
      that character is exactly what was decided there, so the finding would be
      reporting the layout rather than the text.
    */
    function matchCrossesReconstructedBreak(paragraph, start, end, matched) {
      const joins = paragraph.joins;
      if (!joins || !joins.length) return false;
      if (!/[-–—‐]/.test(matched)) return false;
      return joins.some(offset => offset > start && offset < end);
    }

    /*
      The rules of a family compiled once, before any paragraph is read, and
      a rule that does not compile left out with a warning.
    */
    function compileRules(rules, what) {
      const compiled = [];
      for (const rule of rules) {
        try {
          compiled.push({ rule, expression: ruleExpression(rule.pattern, rule.flags || 'gu') });
        } catch (error) {
          console.warn(`Invalid ${what} regular expression:`, rule.pattern, error);
        }
      }
      return compiled;
    }

    /* Every match of a compiled rule in text. A match of no characters moves
       the search on by one. */
    const NO_MATCHES = Object.freeze([]);
    function ruleMatches(expression, text) {
      if (expression.sieve && !expression.sieve.test(text)) return NO_MATCHES;
      const matches = [];
      expression.lastIndex = 0;
      for (let match; (match = expression.exec(text)) !== null;) {
        matches.push(match);
        if (!match[0].length) expression.lastIndex++;
      }
      return matches;
    }

    /* The language of the text at a match, where it is Swedish or English
       with some confidence; null where the text does not say. */
    function confidentLanguage(local) {
      return ['sv', 'en'].includes(local.language) && local.confidence >= .6 ? local.language : null;
    }

    /* What a citation or review rule records of a match. */
    function ruleFinding(rule, match, paragraph, radius) {
      const text = paragraph.text || '';
      const end = match.index + match[0].length;
      return {
        ruleId: rule.id,
        ruleName: rule.label,
        legacyRuleIds: rule.legacyIds || [],
        category: rule.category,
        topic: rule.topic,
        severity: rule.severity,
        pattern: rule.pattern,
        description: rule.description,
        match: match[0],
        matchStart: match.index,
        matchEnd: end,
        paragraphIndex: paragraph.index,
        ...paragraphPlace(paragraph),
        context: contextAround(text, match.index, end, radius)
      };
    }

    /* Whether "AB" stands just before index, as in "Svensk Kärnbränslehantering
       AB", across any kind of space. */
    function hasAbPrefix(text, index) {
      const prefix = text.slice(Math.max(0, index - 12), index).replace(/[\s\u00a0]+$/u, ' ').trimEnd();
      return /\bAB$/u.test(prefix);
    }

    /*
      An entry of the reference list as the paragraph a finding about it is
      in. The text is the whole entry, which may run over several paragraphs;
      the place is that of its first.
    */
    function entryParagraph(entry) {
      return {
        index: entry.paraIndex, localIndex: entry.localIndex,
        sourcePart: entry.sourcePart, sourceLabel: entry.sourceLabel,
        text: entry.body
      };
    }

    /*
      A finding about words of an entry, by a check's name. The words are at
      `at` in the entry's text, which is put together from one paragraph or
      several (entry.pieces): the finding is in the paragraph they stand in,
      and one about no words of the entry is at the entry as a whole.
    */
    function entryIssue(name, entry, { match, at = entry.body.indexOf(match), ...more }) {
      const piece = at < 0 ? null : (entry.pieces || []).find(part => at >= part.from && at + match.length <= part.to);
      const paragraph = piece ? { ...entryParagraph(entry), index: piece.index, localIndex: piece.localIndex } : entryParagraph(entry);
      return {
        ...checkIssue(name, { match, paragraph, ...(piece ? placeOf(at - piece.from + piece.shift, match) : {}), ...more }),
        entryKey: entry.key
      };
    }

    /* ── Numbers with a hyphen between them ───────────────────────────────── */

    /* An SKB report number standing on its own in running text, which a
       hyphen between its digits does not make a subtraction. */
    const REPORT_NUMBER_TOKEN = new RegExp(String.raw`(?:^|[^A-Za-z0-9])(?:SKB\s+)?${SKB_REPORT_NUMBER}(?=$|[^A-Za-z0-9])`, 'i');
    /* An SKB report in a reference: one that needs its publisher, one that
       must not be given a place, and the series that ask for the
       availability notice before the list. */
    const SKB_REPORT_IN_REFERENCE = new RegExp(String.raw`\bSKB\s+${SKB_REPORT_NUMBER}`, 'u');
    const SKB_REPORT_WHOLE_NUMBER = new RegExp(String.raw`\bSKB\s+${SKB_REPORT_NUMBER}\b`, 'i');
    const SKB_REPORT_SERIES_IN_REFERENCE = new RegExp(String.raw`\bSKB\s+${SKB_REPORT_SERIES}-`, 'i');

    /* The elements SKB numbers by chapter with a hyphen: Figure 3-19,
       Table 2-1, equation (4-5). */
    const HYPHEN_NUMBERED_ELEMENT = /^(?:Figur|Table|Tabell|Equation|Ekvation)/i;
    /* What stands before such a number: the element's name, in full, short
       or in the plural, and the numbers of a list before it ("Tables 5-6 and
       5-8", "equations (6-2) and (6-3)", "Figures 3-19 to 3-21"). Sections
       have points in their numbers, so "Sections 2-5" is a range. A # is
       where a number is still to be put, or was: "Figure #5-20". */
    const ELEMENT_NUMBER_BEFORE = /\b(?:(?:Figure|Figur|Table|Tabell|Equation|Ekvation|Bild)(?:s|en|er|erna)?|Section|Avsnitt|Chapter|Kapitel|Appendix|Bilaga|Box|Step|Case|(?:Figs?|Tabs?|Eqs?|Eqns?|Ekv|Sect|Kap)\.?)\s*(?:\(?\d+-\d+[a-z]?\)?\s*(?:,\s*(?:and|och|or|eller)?|and|och|or|eller|&|to|till|–)\s*)*\(?\s*$|#\s*$/i;

    /* What before two numbers makes them an identifier: a series, a
       standard, "report", "version". */
    const IDENTIFIER_BEFORE = /(?<!\p{L})(?:SKB|SFR|SFL|Clab|SSMFS|SFS|ISO|IEC|EN|TR|R|P|IPR|RD|SR|TM|U|F|SKBdoc|[Dd]o[ck]ument(?:\s+[Ii][Dd])?|[Ii][Dd])\s*-?\s*$/u;
    /* Any publisher's report or issue number: "Nagra Technical Report 02-05". */
    const NUMBERED_THING_BEFORE = /(?<!\p{L})(?:report|rapport|technical\s+report|no|nr|number|nummer|issue|utg[åa]va|version|ver|standard|serie|series|patent|tel|telefon|phone|fax)[.:]?\s*$/iu;
    /* What around two numbers makes them a range: "samples 2-5", "5-10 m". */
    const RANGE_BEFORE = /(?<!\p{L})(?:range|interval|period|epoch|span|between|from|to|through|mellan|från|till|years?|åren|år|pages?|pp?|s|sid|sidor(?:na)?|samples?|prov(?:en)?|temperatures?|sections?|figures?|tables?|chapters|kapitel|avsnitt|paragraphs?|rows?|columns?|lines?|items?|days?|months?|weeks?|hours?|steps?|layers?|cells?|cases?|wells?|boreholes?|points?|classes|categories)\.?\s*$/iu;
    const RANGE_AFTER = new RegExp(String.raw`^(?:[ \u00a0\u2009\u202f]*(?:%|‰|°|${UNIT}(?![\p{L}\d]))|[ \u00a0]+(?:years?|days?|months?|weeks?|hours?|minutes?|seconds?|times|pages?|samples?|orders|people|persons|individuals|boreholes?|met(?:re|er)s?|percent|per cent|million|thousand|år|dagar|månader|veckor|timmar|gånger|procent|miljoner|personer|stycken|st)(?![\p{L}\d]))`, 'u');

    /*
      Two numbers with a hyphen between them are a range, which takes an en
      dash, or a subtraction, which takes a minus sign and spaces, or no
      finding at all: the number of a figure or an equation, a report's or a
      standard's, a date, or what stands against a parenthesis, which is an
      ion's count and charge, "Th(CO3)5-6".
    */
    function* hyphenatedNumbers(paragraph) {
      const text = paragraph.text;
      for (const match of text.matchAll(/(?<![\p{L}\d.,/–−)\]-])[-+−]?\d+(?:[.,]\d+)?-[-+−]?\d+(?:[.,]\d+)?(?![\p{L}\d/-]|[.,]\d)/gu)) {
        const end = match.index + match[0].length;
        const before = text.slice(Math.max(0, match.index - 40), match.index), after = text.slice(end, end + 28);
        if (ELEMENT_NUMBER_BEFORE.test(before)) continue;
        /* An equation's number, alone or after a tab at the end of its
           paragraph: "(2-1)", and not "620 (679-59)" or "(2021-2025)". */
        if (/^\d{1,2}-\d{1,3}$/.test(match[0]) && /(?:^|\t)\s*\(\s*$/.test(text.slice(0, match.index)) && /^\s*\)\s*$/.test(text.slice(end))) continue;
        if (IDENTIFIER_BEFORE.test(before) || NUMBERED_THING_BEFORE.test(before)) continue;
        /* "2.4 × 10-5" is a power of ten, which has a check of its own. */
        if (/[×x·]\s*$/.test(before) && /^10-/.test(match[0])) continue;
        if (REPORT_NUMBER_TOKEN.test(text.slice(Math.max(0, match.index - 14), end + 2))) continue;
        const [first, second] = match[0].split(/(?<=\d)-/).map(value => Number(value.replace(',', '.').replace('−', '-')));
        const isYear = value => Number.isInteger(value) && value >= 1800 && value < 2100;
        /* "2010-05" is a month, "2010-11" two years. */
        if (isYear(first) && /-(?:0[1-9]|1[0-2])$/.test(match[0]) && second !== first % 100 + 1) continue;
        const certain = RANGE_BEFORE.test(before) || RANGE_AFTER.test(after) || isYear(first) && isYear(second);
        const place = { match: match[0], paragraph, context: `${before}${match[0]}${after}`, ...placeOf(match.index, match[0]) };
        if (certain) yield checkIssue('rangeHyphen', place);
        else if (first < second) yield checkIssue('rangeHyphen', { ...place, severity: 'review' });
        else yield checkIssue('subtractionHyphen', place);
      }
    }

    /* ── Citations in parentheses ─────────────────────────────────────────── */

    const CITED_YEAR = /(?:1[89]\d{2}|20\d{2})/;
    /* A part of the report itself, with nothing of a source's beside it:
       "Section 2.5", "see Figures 3-1 and 3-2". */
    const OWN_PART = /^(?:(?:see|cf\.|se|jfr)\s+)?(?:also\s+)?(?:Sections?|Chapters?|Figures?|Tables?|Appendix|Appendices|Equations?|Avsnitt|Kapitel|Figur(?:er)?|Tabell(?:er)?|Bilaga|Bilagor)\s+(?:[A-Z]|[A-Z]?\d+(?:[.\-–]\d+)*)(?:\s*(?:and|och|to|till|–)\s*[A-Z]?\d+(?:[.\-–]\d+)*)*$/i;

    /* A source: a name and a year after it, or a year alone, which goes with
       the name before. "2000 AD" is none. */
    const SOURCE_WITH_YEAR = /^(?:1[89]|20)\d{2}[a-z]?$|\p{L}\D*(?:1[89]|20)\d{2}[a-z]?(?![\p{L}\d]|\s*(?:AD|BC|BP|CE|[ef]\.?\s?Kr))/u;

    /* What the reference guide says of a citation in parentheses. */
    function* citationGroupIssues(paragraph, group, isSwedish) {
      const { content } = group;
      if (!CITED_YEAR.test(content)) return;
      const whole = { match: group.raw, paragraph, context: group.raw, ...placeOf(group.start, group.raw) };
      const at = (start, match) => ({ match, paragraph, context: group.raw, ...placeOf(group.start + 1 + start, match) });

      /* A name, a comma and its first year: "(Williams 1999, 2000, 2003)",
         "(Smith 2003a, b, 2010b, c)" and "Halley (1988, 1990)" are the
         guide's own forms. */
      let read = 0;
      for (const { 0: year, index } of content.matchAll(CITATION_RE.year)) {
        const before = content.slice(read, index), author = /,\s*$/.test(before) && /^\d/.test(year) && authorsAtEnd(before)[0];
        if (author) yield checkIssue('commaBeforeYear', at(read + author.start, content.slice(read + author.start, index + year.length)));
        read = index + year.length;
      }

      /* Between two sources, or a source and its page, stands a comma. A
         part of this report comes first, with "and" after it. */
      const parts = [...content.matchAll(/[^;,]+/g)].map(part => ({ text: part[0].trim(), end: part.index + part[0].length }));
      const isSource = part => Boolean(part) && SOURCE_WITH_YEAR.test(part.text);
      const isOwnPart = part => OWN_PART.test(part.text);
      let sourceSeen = false, semicolon = false, ownPart = false;
      parts.forEach((part, index) => {
        const next = parts[index + 1], sign = content[part.end];
        if (isSource(part)) sourceSeen = true;
        if (!next) return;
        if (sign === ';' && sourceSeen) {
          /* "; see Figure 3-1" is this report's figure, "; Section 5.4"
             the section of the source before it. */
          if (isOwnPart(next) && /^(?:see|cf|se|jfr)\b/i.test(next.text)) ownPart = true;
          else if (isSource(next) || isOwnPart(next) || /^(?:pp?|s)\.?\s*\d/.test(next.text)) semicolon = true;
        }
        if (isSource(next) && parts.slice(0, index + 1).every(isOwnPart)) ownPart = true;
      });
      if (semicolon) yield checkIssue('semicolon', whole);
      if (ownPart) yield checkIssue('ownPart', whole);

      if (/\b[\p{L}][\p{L}'’\-]*\s*&\s*[\p{L}]/u.test(content)) {
        const { description, also } = CODED_CHECKS.ampersand;
        yield checkIssue('ampersand', { ...whole, description: isSwedish ? also : description });
      }
      if (/\([Ee][Dd]\)/.test(content)) yield checkIssue('editorSuffix', whole);

      for (const run of content.matchAll(/(?:1[89]|20)\d{2}[a-z]?(?:\s*,\s*(?:(?:1[89]|20)\d{2}[a-z]?|[a-z](?![\p{L}])))+/gu)) {
        const years = run[0].match(/(?:1[89]|20)\d{2}[a-z]?/g);
        if (years.some((year, index) => index && year < years[index - 1])) yield checkIssue('yearOrder', at(run.index, run[0]));
      }

      const page = content.match(/\bpp?\.\s*\d+/);
      if (page) yield checkIssue('pageStop', at(page.index, page[0]));
      if (isSwedish) {
        const label = content.match(/\bpp?\s+\d+/);
        if (label) yield checkIssue('swedishPage', at(label.index, label[0]));
      } else {
        const wrong = content.match(/\bp\.?\s+\d+\s*[–-]\s*\d+/) || content.match(/\bpp\.?\s+\d+(?=\s*(?:$|;|,\s*\p{Lu}))/u);
        if (wrong) yield checkIssue('pageCount', at(wrong.index, wrong[0]));
      }
    }

    /* How a report in English and in Swedish writes a personal communication,
       and the ways it is written otherwise: "pers. comm.". */
    const SPOKEN_IN_PARENTHESES = new RegExp(SPOKEN, 'iu');
    const SPOKEN_FORM = { en: 'personal communication', sv: 'personligt meddelande' };

    /* A personal communication in parentheses, "(Smith P 1999, personal
       communication)" or, after the name, "Ponti C (2000, personal
       communication)", that lacks the initials or the year, or shortens it. */
    function* spokenIssues(paragraph, group, isSwedish) {
      if (!SPOKEN_IN_PARENTHESES.test(group.content)) return;
      const form = isSwedish ? SPOKEN_FORM.sv : SPOKEN_FORM.en, name = String.raw`\p{Lu}[\p{L}\p{M}'’-]+(?:\s\p{Lu}(?:-\p{Lu})?){1,4}`;
      const inside = new RegExp(String.raw`(?:^|[\s,;])${name}\s(?:1[89]|20)\d{2}[a-z]?,\s${form}(?![\p{L}])`, 'u');
      const after = new RegExp(String.raw`(?:^|[^\p{L}])${name}\s\((?:1[89]|20)\d{2}[a-z]?,\s${form}(?![\p{L}])`, 'u');
      if (inside.test(group.content) || after.test(paragraph.text.slice(Math.max(0, group.start - 60), group.end))) return;
      const { description, also } = CODED_CHECKS.spokenForm;
      yield checkIssue('spokenForm', { match: group.raw, paragraph, context: group.raw, description: isSwedish ? also : description, ...placeOf(group.start, group.raw) });
    }

    /*
      What the guide says of a citation that shows once the citations are
      found: one without parentheses, except in a table, and a source without
      a year that is not written "n d", or "u å" in Swedish.
    */
    function findCitationFormIssues(citations, paragraphs, isSwedish) {
      const issues = [];
      for (const { writtenIn, year, raw, matchStart, matchEnd, paraIndex } of citations) {
        const paragraph = paragraphs[paraIndex];
        const add = (check, more = {}) => issues.push(checkIssue(check, { match: raw, paragraph, context: contextAround(paragraph.text, matchStart, matchEnd, 55), ...placeOf(matchStart, raw), ...more }));
        if (writtenIn && !paragraph.isInTable) add('inParentheses');
        if (year === 'n d' || year === 'u å') {
          const { description, also } = CODED_CHECKS.undatedForm, form = isSwedish ? 'u å' : 'n d';
          if (!new RegExp(`(?<!\\p{L})${form.replace(' ', '\\s')}(?![\\p{L}.])`, 'u').test(raw)) add('undatedForm', { description: isSwedish ? also : description });
        }
      }
      return issues;
    }

    /* A quotation of five words or more with a source after it that gives no
       page: "…" (Mill 1999). */
    function* quotationIssues(paragraph) {
      for (const match of paragraph.text.matchAll(/([”“„"‘])([^”“„"]{20,600})[”“"]\s*(\([^()]*(?:1[89]|20)\d{2}[a-z]?[^()]*\))/gu)) {
        const words = match[2].trim().split(/\s+/), citation = match[3];
        if (words.length < 5 || /\b(?:pp?|s|sid)\.?\s*\d|Section|Chapter|Table|Figure|Appendix|Avsnitt|Kapitel|Tabell|Figur|Bilaga|personal|personlig|\d{4}:\d/i.test(citation)) continue;
        /* The name of a report or a model is no quotation. */
        if (/\b(?:titled?|entitled|called|named|model|program(?:me)?|reports?|documents?|regulations?|titel|kallad|modell|rapporten|dokumentet|föreskrift(?:er|erna)?)\W*$/iu.test(paragraph.text.slice(Math.max(0, match.index - 60), match.index))) continue;
        yield checkIssue('quotationPage', { match: citation, paragraph, context: match[0], ...placeOf(match.index + match[0].length - citation.length, citation) });
      }
    }

    /* ── The text ─────────────────────────────────────────────────────────── */

    /* Web addresses and DOIs. What stands in one is not the report's own
       writing. */
    function addressRanges(text) {
      if (!/[/.]/.test(text)) return [];
      return [...text.matchAll(/(?:https?:\/\/|www\.|\bdoi:\s*10\.|\b10\.\d{4,9}\/)\S+/giu)].map(match => ({ start: match.index, end: match.index + match[0].length }));
    }

    /* A contents list's or a list of figures' paragraph, by its style. */
    const CONTENTS_STYLE = /^(?:toc|innehåll|innehll|tableoffigures|figurförteckning|figurfrteckning|tabellförteckning|index)/;

    /* A sentence's first number, before a word in lower case: "30 boreholes
       were". A full stop after an abbreviation or an initial ends no
       sentence. */
    const SENTENCE_NUMERAL = /(?:^|(?<=(?<!(?:^|[^\p{L}])(?:[Aa]pprox|[Cc]a|c|[Ff]igs?|[Nn]os?|[Nn]r|al|pp?|[Ee]qs?|[Ee]qns?|[Ss]ect?s?|[Cc]h|[Cc]hap|[Vv]ol|vs|v|ver|e\.g|i\.e|cf|resp|max|min|incl|excl|[Rr]efs?|[Tt]ab|[Aa]pp|[Ee]ds?|[Aa]rt|St|Dr|Mr|Mrs|Ms|fl|ex|dvs|bl\.a|t\.ex|s|sid|[Kk]ap|[Aa]vsn|[Ee]kv|\p{Lu}))[.!?]\s+))(\d+(?:[.,]\d+)*(?:[ \u00a0]\d{3}(?!\d))*[ \u00a0]+\p{Ll}[\p{Ll}-]*)/gu;

    function findOfficialSkbTextIssues(paragraphs, languageProfile, capabilities = FULL_CAPABILITIES) {
      const issues = [];
      /* The checks that choose Swedish or English wording go by the
         document's language; the pattern rules by the text's at the place,
         through languageAtRange(). */
      const isSwedish = languageProfile?.language === 'sv';
      const documentLanguage = languageProfile?.language || 'unknown';
      const patternRules = compileRules(OFFICIAL_SKB_TEXT_RULES.filter(rule => ruleEvidenceAvailable(rule, capabilities)), 'official-rule');

      for (const paragraph of paragraphs) {
        const text = paragraph.text || '';
        /* The reference list gives titles as they were published, and has
           checks of its own (findOfficialSkbReferenceIssues). A contents
           list repeats the headings and captions. */
        if (!text || paragraph.isReferenceList || CONTENTS_STYLE.test(paragraph.style || '')) continue;
        const isHeading = headingLevel(paragraph.style) > 0;

        /* Heading checks use the Word heading style, or, reading a PDF, the
           level inferred from the type size. */
        /* 1715629 section 6: "Rubriker avslutas inte med punkt" -- a full stop,
           not a question mark -- and "helst färre än sex ord", so six words is
           already one too many. A leading section number is not a word. */
        if (isHeading) {
          if (/\.$/.test(text.trim())) issues.push(checkIssue('headingStop', { match: text, paragraph, ...placeOf(0, text) }));
          if (text.trim().replace(/^(?:\d+|[A-Z])(?:\.\d+)*\.?\s+/, '').split(/\s+/).filter(Boolean).length >= 6) {
            issues.push(checkIssue('headingLong', { match: text, paragraph, ...placeOf(0, text) }));
          }
        } else if (!paragraph.isInTable && /[.!?](?:\s|$)/.test(text)) {
          for (const match of text.matchAll(SENTENCE_NUMERAL)) {
            issues.push(checkIssue('numeralFirst', { match: match[1], paragraph, context: contextAround(text, match.index, match.index + match[0].length, 55), ...placeOf(match.index + match[0].length - match[1].length, match[1]) }));
          }
        }

        const addresses = addressRanges(text);
        const inAddress = (start, end) => addresses.some(range => start < range.end && range.start < end);
        /* A sign that is raised or lowered takes no spaces and is no prefix
           (1469987, section 4.4, exception 1). */
        const raisedOrLowered = index => { const state = formattingAt(paragraph, index, index + 1); return Boolean(state && (state.anySup || state.anySub)); };

        for (const { rule, expression } of patternRules) {
          if (rule.where && (rule.where === 'table') !== Boolean(paragraph.isInTable)) continue;
          for (const match of ruleMatches(expression, text)) {
            const start = match.index, end = start + match[0].length;
            /* Where the text does not say which language it is in, the
               document's language decides. */
            const language = confidentLanguage(languageAtRange(paragraph, start, end)) || documentLanguage;
            if (rule.language && !['mixed','unknown'].includes(language) && rule.language !== language) continue;
            if (matchCrossesReconstructedBreak(paragraph, start, end, match[0])) continue;
            if (inAddress(start, end)) continue;
            /* "Ag-108m" is a nuclide: its mass number is no quantity, and
               the m no metre. */
            if (rule.custom === 'not-a-nuclide' && ELEMENT_SYMBOLS.has(text.slice(Math.max(0, start - 3), start).match(/([A-Z][a-z]?)[-\u2010\u2011]$/)?.[1])) continue;
            if (rule.custom === 'not-raised' && raisedOrLowered(start)) continue;
            /* A header's numbers and dates are the document's own. */
            if (rule.custom === 'body-text' && /(?:header|footer)\d*\.xml$/.test(paragraph.sourcePart || '')) continue;
            issues.push(ruleIssue(rule, { match: match[0], paragraph, context: contextAround(text, start, end, 55), ...placeOf(start, match[0]) }));
          }
        }

        for (const group of extractCitationParentheticalGroups(text)) issues.push(...citationGroupIssues(paragraph, group, isSwedish), ...spokenIssues(paragraph, group, isSwedish));
        issues.push(...quotationIssues(paragraph));

        /*
          A coefficient in a chemical reaction is written directly against the
          formula (2HCl, not 2 HCl). Only checked inside something that really
          is a reaction, so ordinary sentences such as "2 samples" are safe.
        */
        if (/[→⇄⇌]/.test(text)) {
          for (const match of text.matchAll(/(?<![\p{L}\d])(\d+)\s+(?=[A-Z][a-z]?\d*(?:[A-Z(]|\b))/gu)) {
            issues.push(checkIssue('coefficient', { match: match[1], paragraph, context: text, ...placeOf(match.index, match[1]) }));
          }
        }

        /*
          Two numbered elements that follow each other are joined with "and",
          not with an en dash (Figures 1.1 and 1.2, Chapters 9 and 10). A
          hyphen with no space around it is part of a figure's, a table's or
          an equation's number: "Figure 1-2", "Tables 5-6 and 5-8".
        */
        for (const match of text.matchAll(/\b(Figures?|Tables?|Chapters?|Sections?|Appendices|Equations?|Figur(?:er)?|Tabell(?:er)?|Kapitel|Avsnitt|Bilag(?:a|or)|Ekvation(?:er)?)\s+(\d+(?:[.-]\d+)*)(\s*[–-]\s*)(\d+(?:[.-]\d+)*)/giu)) {
          if (match[3] === '-' && HYPHEN_NUMBERED_ELEMENT.test(match[1])) continue;
          const first = match[2].split(/[.-]/).pop();
          const second = match[4].split(/[.-]/).pop();
          if (Number(second) - Number(first) === 1) {
            issues.push(checkIssue('adjacentElements', { match: match[0], paragraph, context: text, ...placeOf(match.index, match[0]) }));
          }
        }

        /* A sum or a relation as a whole, "2+3=5" and "T=293", is one
           finding. */
        for (const match of text.matchAll(/(?<![\p{L}\d.,])(?:\d+(?:[.,]\d+)?|\p{L}[\p{L}\d]{0,7}(?=[=<>≤≥≈≠]))(?:[+−=×±<>≤≥≈≠]\d+(?:[.,]\d+)?)+(?:(?<=×10)[-−–]\d+)?/gu)) {
          const sign = match.index + match[0].search(/[+−=×±<>≤≥≈≠]/);
          if (raisedOrLowered(sign) || inAddress(match.index, match.index + match[0].length)) continue;
          issues.push(checkIssue('operatorSpaces', { match: match[0], paragraph, ...placeOf(match.index, match[0]) }));
        }

        for (const issue of hyphenatedNumbers(paragraph)) {
          if (!inAddress(issue.matchStart, issue.matchEnd) && !raisedOrLowered(issue.matchEnd - 1)) issues.push(issue);
        }
      }

      /* Two rules that say the same may match the same text at one place. */
      return uniqueBy(issues, issue => `${issue.paragraphIndex}\u0000${issue.matchStart}\u0000${issue.match}\u0000${issue.description}`);
    }

    /* ── Character-formatting checks (chapters 4, 5 and 9 of the guides) ────── */

    /* In the order of their atomic numbers. */
    const ELEMENTS = ('H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn '
      + 'Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho '
      + 'Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr').split(' ');
    const ELEMENT_SYMBOLS = new Set(ELEMENTS);

    /* Whether an element has a nuclide of this mass number: "14C" and "59Ni"
       are nuclides, "3B" and "5C" the parts of a figure. */
    function isMassNumber(mass, symbol) {
      const number = ELEMENTS.indexOf(symbol) + 1;
      return number === 1 ? mass === 2 || mass === 3 : number > 0 && mass >= 1.7 * number && mass <= 2.7 * number;
    }

    /*
      Formulas made only of single capital letters are indistinguishable from
      project abbreviations — CCP33 parses as C, C, P just as well as a real
      formula does. A token therefore counts as chemistry only when it either
      contains a two-letter element symbol (Na, Ca, Fe …) or is one of the
      common formulas that SKB reports actually use.
    */
    const COMMON_FORMULAS = new Set(['H2O', 'D2O', 'CO2', 'CO3', 'HCO3', 'SO4', 'SO3', 'SO2', 'NO3', 'NO2',
      'NH4', 'NH3', 'PO4', 'HPO4', 'H2PO4', 'CH4', 'O2', 'N2', 'H2', 'H2S', 'H2SO4', 'HNO3', 'H3PO4', 'H2CO3']);

    function isChemicalFormula(token) {
      let index = 0, elements = 0, hasTwoLetterElement = false;
      while (index < token.length) {
        const character = token[index];
        if (/[()\[\]]/.test(character)) { index++; continue; }
        if (/\d/.test(character)) { index++; continue; }
        if (!/[A-Z]/.test(character)) return false;
        const two = token.slice(index, index + 2);
        if (two.length === 2 && /[a-z]/.test(two[1]) && ELEMENT_SYMBOLS.has(two)) {
          elements++; hasTwoLetterElement = true; index += 2; continue;
        }
        if (ELEMENT_SYMBOLS.has(character)) { elements++; index += 1; continue; }
        return false;
      }
      if (elements < 2) return false;
      return hasTwoLetterElement || COMMON_FORMULAS.has(token);
    }

    function formattingAt(paragraph, start, end) {
      const spans = (paragraph.formatSpans || []).filter(span => span.start < end && span.end > start);
      if (!spans.length) return null;
      return {
        sup: spans.every(span => span.sup),
        sub: spans.every(span => span.sub),
        italic: spans.every(span => span.italic),
        anySup: spans.some(span => span.sup),
        anySub: spans.some(span => span.sub)
      };
    }

    /* The underlined stretches of a paragraph, each as one: a sentence of
       several runs is underlined once. A link's underline is its own. */
    function underlinedStretches(spans) {
      const stretches = [];
      for (const span of spans) {
        if (!span.underline || span.inHyperlink) continue;
        const last = stretches.at(-1);
        if (last && last.end === span.start) last.end = span.end;
        else stretches.push({ start: span.start, end: span.end });
      }
      return stretches;
    }

    function findFormattingIssues(paragraphs, capabilities = FULL_CAPABILITIES) {
      const issues = [];
      for (const paragraph of paragraphs) {
        const text = paragraph.text || '';
        if (!text || CONTENTS_STYLE.test(paragraph.style || '')) continue;
        const add = (name, start, match, more = {}) => issues.push(checkIssue(name, { match, paragraph, context: contextAround(text, start, start + match.length, 90), ...placeOf(start, match), ...more }));

        const notice = text.match(ZOTERO_NOTICE);
        if (notice) add('zoteroNotUpdated', notice.index, notice[0], { description: 'Zotero’s notice stands where the reference list is to be. Press Refresh on the Zotero tab in Word, save the report and read it again.' });

        const spans = paragraph.formatSpans || [];
        if (!spans.length) continue;
        /* The dashed line under a citation is Zotero's, and no underlining. */
        const waiting = (paragraph.fields || []).filter(field => field.isZoteroCitation && spans.some(span => span.dashed && span.start < field.end && span.end > field.start));
        for (const { start, end } of waiting) {
          add('zoteroNotUpdated', start, text.slice(start, end), { description: 'The dashed line under this citation says that Zotero has yet to update it. Press Refresh on the Zotero tab in Word.' });
        }

        /* Skrivhandboken, section 9: never underline. An underline is drawn as
           a graphic in a PDF rather than recorded as a text attribute, so there
           the check is unavailable and not simply passing. */
        const written = spans.filter(span => !waiting.some(field => span.start >= field.start && span.end <= field.end));
        for (const { start, end } of capabilities.underline === false ? [] : underlinedStretches(written)) {
          const underlined = text.slice(start, Math.min(end, start + 60));
          if (/[\p{L}\d]/u.test(underlined)) add('underline', start, underlined);
        }

        /*
          1215757, section 3.2 ("Upplaga"): the ordinal suffix of an edition is
          not superscript. Beyond that and the underline, an entry of the list
          has its title as it was published.
        */
        if (paragraph.isReferenceList) {
          for (const match of text.matchAll(/\b\d+(st|nd|rd|th)\s+ed\b/g)) {
            const start = match.index + match[0].indexOf(match[1]);
            const state = formattingAt(paragraph, start, start + match[1].length);
            if (state && state.anySup) add('raisedOrdinal', match.index, match[0]);
          }
          continue;
        }

        /*
          1469987, chapter 5: the number of like atoms is written as a
          subscript, and a mass number as a superscript before the symbol.
          Both checks require real element symbols, so report and project
          identifiers such as SFR1, CCP33 and TR-10-53 are never mistaken for
          chemistry.
        */
        const isReaction = /[→⇄⇌]/.test(text);
        for (const match of text.matchAll(/\b[A-Z][A-Za-z0-9]*\d[A-Za-z0-9]*\b/g)) {
          if (!isChemicalFormula(match[0])) continue;
          const digits = [...match[0].matchAll(/\d+/g)];
          const unformatted = digits.filter(digit => {
            const start = match.index + digit.index;
            const state = formattingAt(paragraph, start, start + digit[0].length);
            return state && !state.anySub;
          });
          if (digits.length && unformatted.length === digits.length) add('atomCount', match.index, match[0]);
        }

        /*
          A leading number is a mass number outside a reaction, but a
          stoichiometric coefficient inside one, so reactions are skipped.
        */
        if (!isReaction) {
          for (const match of text.matchAll(/(?<![\p{L}\d.\-−])(\d{1,3})([A-Z][a-z]?)(?![\p{L}\d])/gu)) {
            if (!isMassNumber(Number(match[1]), match[2])) continue;
            const state = formattingAt(paragraph, match.index, match.index + match[1].length);
            if (state && !state.anySup) add('massNumber', match.index, match[0]);
          }
        }

        /* 1469987, section 3.1 and appendix 3: the exponent of a power of ten
           is raised, and a negative one has a minus sign. */
        for (const match of text.matchAll(/(?<![\d.,])10(?:\^[-−–]?\d+|(?<=[×x]\s*10)[-−–]\d+)/gu)) {
          const sign = match.index + 2;
          const state = formattingAt(paragraph, sign, sign + 1);
          if (state && !state.anySup) add('exponentNotRaised', match.index, match[0]);
        }
        for (const match of text.matchAll(/[-–](?=\d)/g)) {
          const state = formattingAt(paragraph, match.index, match.index + 1);
          if (!state?.sup) continue;
          const word = text.slice(0, match.index).search(/\S+$/), from = word < 0 ? match.index : word;
          const to = match.index + 1 + text.slice(match.index + 1).match(/^\d+/)[0].length;
          /* "134-137Cs" and other raised ranges. */
          if (/\d$/.test(text.slice(0, match.index)) && formattingAt(paragraph, match.index - 1, match.index)?.sup) continue;
          add('exponentHyphen', from, text.slice(from, to));
        }

        /*
          1215757 appendix 2: "et al." is always upright, with its full stop;
          1469987 section 6.5: so are the common Latin terms. Only an italic
          stretch inside a paragraph that is not italic throughout counts, so
          a caption, which is set in bold italic, is not reported.
        */
        if (capabilities['character-styles'] !== false && !spans.every(span => span.italic)) {
          for (const match of text.matchAll(/\bet al\.|\b(?:in situ|a priori|ad hoc|status quo|e\.g\.|i\.e\.|cf\.|etc\.)/gu)) {
            const state = formattingAt(paragraph, match.index, match.index + match[0].length);
            if (state?.italic) add(match[0] === 'et al.' ? 'uprightEtAl' : 'uprightLatin', match.index, match[0]);
          }
        }

        /*
          1469987, section 4.1: quantity symbols are italic. Checked only in
          the guide's own "where X is …" construction, where the single letter
          is unambiguously a quantity symbol — and only where italic can be
          seen at all, which in a PDF depends on the fonts being readable.
        */
        for (const match of capabilities['character-styles'] === false ? []
             : text.matchAll(/\b(?:where|där)\s+([A-Za-z])\s+(?:is|är)\b/g)) {
          const start = match.index + match[0].indexOf(match[1], match[0].search(/\s/));
          const state = formattingAt(paragraph, start, start + 1);
          if (state && !state.italic) add('italicSymbol', match.index, match[0]);
        }
      }
      return issues;
    }

    /* ── Parentheses that lack their other half ─────────────────────────── */

    /* What stands before a parenthesis that closes none, and is right so: the
       mark of an item or a note, "2)", "b)", "iv)", "*)", and the name of a
       part that opens a sentence, "Left) The flow". */
    const ITEM_MARK = /(?:(?:^|[\s([,;:/–-])(?:\d{1,3}(?:\.\d{1,3})*\p{L}?|\p{L}|[ivx]{1,4})|\*)$/iu;
    const PART_NAME = /(?:^|[.:;]\s+)\p{L}+$/u;
    /* An interval whose one end is a bracket, "(0, 1]" or "[0, 1)": what
       follows the parenthesis that opens it, and what is before the one that
       closes it. */
    const INTERVAL_ENDS = String.raw`\s*[^\s,;()[\]]{1,12}\s*[,;]\s*[^\s,;()[\]]{1,12}\s*`;
    const INTERVAL_OPENED = new RegExp(String.raw`^${INTERVAL_ENDS}[[\]]`), INTERVAL_CLOSED = new RegExp(String.raw`[[\]]${INTERVAL_ENDS}$`);
    /* A parenthesis may be closed so many paragraphs of text further on, but
       not after a paragraph that ends a sentence: a line of code may be
       broken ("..."), or an equation stand by itself. */
    const CLOSED_LATER = 4;
    const ENDS_SENTENCE = /(?<!\.\.)[.!?][”"’)]*\s*$/;

    function findLoneParentheses(paragraphs, capabilities = FULL_CAPABILITIES) {
      if (capabilities['paragraph-breaks'] === false) return [];
      const lone = [];
      let at = 0;
      for (const paragraph of paragraphs) {
        const { text, equations = [], sourcePart } = paragraph;
        if (!text || CONTENTS_STYLE.test(paragraph.style || '')) continue;
        at++;
        /* The equations' are counted, and not reported: they are not in the
           text. */
        const signs = [...equations.flatMap(equation => [...equation.text.matchAll(/[()]/g)].map(([sign]) => ({ sign, place: equation.at }))),
          ...[...text.matchAll(/[()]/g)].map(({ 0: sign, index }) => ({ sign, place: index, index }))].sort((first, second) => first.place - second.place);
        const open = [];
        for (const { sign, index } of signs) {
          if (sign === '(') { open.push({ paragraph, index, at }); continue; }
          if (open.length) { open.pop(); continue; }
          const before = text.slice(0, index);
          if (index === undefined || ITEM_MARK.test(before) || INTERVAL_CLOSED.test(before)) continue;
          const earlier = lone.findLastIndex(other => other.goesOn && at - other.at <= CLOSED_LATER && other.paragraph.sourcePart === sourcePart);
          if (earlier >= 0) lone.splice(earlier, 1);
          else if (!PART_NAME.test(before)) lone.push({ paragraph, index, at });
        }
        const goesOn = !ENDS_SENTENCE.test(text);
        lone.push(...open.filter(({ index }) => index !== undefined && !INTERVAL_OPENED.test(text.slice(index + 1))).map(place => ({ ...place, opens: true, goesOn })));
      }
      return lone.map(({ paragraph, index, opens }) => {
        const { text } = paragraph;
        const [words] = opens ? text.slice(index).match(/^\(\s?[\p{L}\p{M}\d]*/u) : text.slice(0, index + 1).match(/[\p{L}\p{M}\d]*\)+$/u);
        const start = opens ? index : index + 1 - words.length;
        return checkIssue('loneParenthesis', {
          match: words, paragraph, context: contextAround(text, start, start + words.length, 90),
          description: opens ? 'This parenthesis is opened and not closed.' : 'This parenthesis closes one that was not opened.', ...placeOf(start, words)
        });
      });
    }

    /*
      Chapter 5 of 1215757: the reference list is sorted alphabetically with
      u-diaeresis equal to y, the ae ligature to a-diaeresis and o-slash to
      o-diaeresis. Every other diacritic is ignored, as are hyphens, spaces and
      apostrophes, so a compound surname sorts as a single word.
    */
    const SKB_COLLATION_ALPHABET = 'abcdefghijklmnopqrstuvwxyzåäö';

    function skbSortKey(key) {
      const folded = String(key || '')
        .normalize('NFC')
        .toLowerCase()
        .replace(/ü/g, 'y')
        .replace(/æ/g, 'ä')
        .replace(/ø/g, 'ö')
        /* Park the three Swedish letters on characters that cannot occur in a
           name, so that stripping diacritics does not turn them into a and o. */
        .replace(/å/g, '{')
        .replace(/ä/g, '|')
        .replace(/ö/g, '}')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\{/g, 'å')
        .replace(/\|/g, 'ä')
        .replace(/\}/g, 'ö')
        .replace(/[\s\-'’.]/g, '');
      return [...folded]
        .map(character => {
          const position = SKB_COLLATION_ALPHABET.indexOf(character);
          return position < 0 ? character : String.fromCharCode(48 + position);
        })
        .join('');
    }

    /*
      Chapter 5 of 1215757 does not sort a reference list as one alphabetical
      run. Works sharing a first author are grouped in three tiers:

        – first the works by that author alone, chronologically
        – then the works with one co-author, alphabetically by the co-author
        – finally the works with two or more co-authors, chronologically

      Comparing the whole key as a string puts "Bentz A, Conway M, 2001" before
      "Bentz A, 2007", which reported the guide's own example as out of order.
      A work without a year, "DOF n d", is before the author's others.
    */
    function referenceSortFields(key) {
      const text = String(key || '').trim();
      const yearMatch = text.match(/((?:1[89]|20)\d{2}[a-z]?)?(?:\sn d)?\s*$/);
      const year = yearMatch[1] || '';
      const authors = text.slice(0, yearMatch.index).trim();

      /* Three or more authors: the key carries only the first name plus et al. */
      const etAl = authors.match(/^(.*?)\s+(?:et\s+al\.?|m\.fl\.?)$/i);
      if (etAl) return { first: skbSortKey(etAl[1]), tier: 2, within: year };

      const pair = authors.split(/\s+(?:and|och)\s+/i);
      if (pair.length === 2) {
        return { first: skbSortKey(pair[0]), tier: 1, within: skbSortKey(pair[1]) + ' ' + year };
      }
      return { first: skbSortKey(authors), tier: 0, within: year };
    }

    /** Negative when `first` belongs before `second` in an SKB reference list. */
    function compareReferenceKeys(first, second) {
      const a = referenceSortFields(first), b = referenceSortFields(second);
      if (a.first !== b.first) return a.first < b.first ? -1 : 1;
      if (a.tier !== b.tier) return a.tier - b.tier;
      if (a.within !== b.within) return a.within < b.within ? -1 : 1;
      return 0;
    }

    /* The same for two entries. Authors with one surname are in the order of
       their first initials; the number of initials says nothing. */
    function compareReferenceEntries(first, second) {
      const a = referenceSortFields(first.key), b = referenceSortFields(second.key);
      const initials = [firstInitial(first), firstInitial(second)].map(skbSortKey);
      if (a.first === b.first && initials[0] && initials[1] && initials[0] !== initials[1]) return initials[0] < initials[1] ? -1 : 1;
      return compareReferenceKeys(first.key, second.key);
    }

    /*
      The entries out of place in an author-year list. Of a list that is in
      order but for a few entries, the few are named and not their
      neighbours: they are what is left when the longest run in order is
      taken out. Each says which entry it belongs after.
    */
    function findReferenceListOrderIssues(entries) {
      /* Numbered lists keep their own order; only author-year lists are
         sorted, and of a list in two parts each by itself. */
      const parts = new Map();
      for (const entry of entries) {
        if (!entry.key || entry.unread || entry.num !== null) continue;
        const part = entry.listPart || 0;
        if (!parts.has(part)) parts.set(part, []);
        parts.get(part).push(entry);
      }
      const outOfPlace = [];
      for (const sortable of parts.values()) {
        /* The guide does not say on which side of an author's dated works
           those without a year go. One that stands after them is counted as
           the last. */
        const isUndated = ({ key }) => / n d$/.test(key);
        const authorsOf = ({ key }) => key.replace(/\s+(?:n d|\d{4}[a-z]?)$/, '');
        const lastOfTheirs = new Map(sortable.filter((entry, index) => isUndated(entry)
          && sortable.slice(0, index).some(other => !isUndated(other) && authorsOf(other) === authorsOf(entry)))
          .map(entry => [entry, { ...entry, key: `${authorsOf(entry)} 2099` }]));
        const compare = (first, second) => compareReferenceEntries(lastOfTheirs.get(first) || first, lastOfTheirs.get(second) || second);
        const inOrder = longestRunInOrder(sortable, compare);
        const kept = sortable.filter(entry => inOrder.has(entry));
        for (const entry of sortable) {
          if (inOrder.has(entry)) continue;
          /* Of the abbreviated names, the main report's comes first. */
          if (entry === sortable[0] && /^(?:Post-closure safety|Main|Huvud)/i.test(entry.abbreviatedName || '')) continue;
          const before = kept.filter(other => compare(other, entry) <= 0).at(-1);
          outOfPlace.push(entryIssue('order', entry, {
            match: entryNameAndYear(entry),
            description: `Reference list out of alphabetical order: “${entry.key}” belongs ${before ? `after “${before.key}”` : 'first in the list'}.`,
            context: entry.body
          }));
        }
      }
      return outOfPlace;
    }

    /* The most items that are in order as they stand, as a Set. */
    function longestRunInOrder(items, compare) {
      const tails = [], previous = new Map();
      for (const item of items) {
        let low = 0, high = tails.length;
        while (low < high) {
          const middle = (low + high) >> 1;
          if (compare(tails[middle], item) <= 0) low = middle + 1; else high = middle;
        }
        previous.set(item, tails[low - 1] || null);
        tails[low] = item;
      }
      const run = new Set();
      for (let item = tails.at(-1); item; item = previous.get(item)) run.add(item);
      return run;
    }

    /* An entry's opening words, up to its year: what a finding about its
       place in the list marks. */
    function entryNameAndYear(entry) {
      const opening = readEntryOpening(entry.body);
      return opening ? entry.body.slice(0, opening.end) : entry.body.match(/^.{0,300}?(?:1[89]|20)\d{2}[a-z]?/u)?.[0] || entry.body.slice(0, 40);
    }

    /* The authors of an author-year entry as they are written, "Berger A,
       Loutre M F"; '' where no year follows a name. */
    function entryAuthorBlock(entry) {
      return readEntryOpening(entry.body)?.block || entry.body.match(/^(.{0,300}?),\s*(?:1[89]\d{2}|20\d{2})[a-z]?\b/u)?.[1] || '';
    }

    /* The first initial of an entry's first author, '' where there is none:
       it tells Erlandsson A from Erlandsson C, and Werme L O is Werme L. */
    function firstInitial(entry) {
      return readEntryOpening(entry.body)?.names[0].initials[0] || '';
    }

    /* The title of an author-year entry: what follows the year. */
    function entryTitle(entry) {
      const opening = readEntryOpening(entry.body);
      return opening ? entry.body.slice(opening.end).replace(/^[\s.,:]+/, '') : entry.body.replace(/^.{0,300}?,\s*(?:1[89]|20)\d{2}[a-z]?[.,]?\s*/u, '');
    }

    /*
      Chapter 5 of 1215757: works by the same author from the same year are
      separated by a lower-case letter, given in the order of the titles. A
      lone "1993a" therefore means the matching "1993b" is missing, and a
      bare year beside lettered ones is inconsistent.
    */
    function findYearSuffixIssues(entries) {
      const issues = [];
      const groups = new Map();
      for (const entry of entries) {
        const match = String(entry.key || '').match(/^(.*?)\s*((?:1[89]|20)\d{2})([a-z])?$/);
        if (!match) continue;
        const groupKey = match[1].toLowerCase() + ' ' + match[2];
        if (!groups.has(groupKey)) groups.set(groupKey, { author: match[1], year: match[2], items: [] });
        groups.get(groupKey).items.push({ entry, letter: match[3] || '' });
      }
      for (const { author, year, items } of groups.values()) {
        const lettered = items.filter(item => item.letter);
        if (!lettered.length) continue;
        const first = items[0].entry;
        if (lettered.length !== items.length) {
          const bare = items.find(item => !item.letter).entry;
          issues.push(entryIssue('yearLetters', bare, { match: entryNameAndYear(bare), description: `Some entries for ${author} ${year} carry a letter suffix and some do not; letter every work by the same author from the same year.` }));
          continue;
        }
        const expected = lettered.map((_, position) => String.fromCharCode(97 + position));
        const actual = lettered.map(item => item.letter).sort();
        if (actual.join('') !== expected.join('')) {
          issues.push(entryIssue('yearLetters', first, { match: entryNameAndYear(first), description: `Letter suffixes for ${author} ${year} should run ${expected.join(', ')} without gaps; the list has ${actual.join(', ')}.` }));
          continue;
        }
        const byLetter = [...lettered].sort((a, b) => a.letter < b.letter ? -1 : 1);
        const wrong = byLetter.findIndex((item, index) => index && entryTitle(byLetter[index - 1].entry).localeCompare(entryTitle(item.entry), 'sv', { sensitivity: 'base', ignorePunctuation: true }) > 0);
        if (wrong > 0) {
          const { entry, letter } = byLetter[wrong];
          issues.push(entryIssue('letterOrder', entry, { match: entryNameAndYear(entry), description: `The letters after the year follow the alphabetical order of the titles: the title of ${author} ${year}${letter} comes before that of ${author} ${year}${byLetter[wrong - 1].letter}.` }));
        }
      }
      return issues;
    }

    /*
      Chapter 6 of 1215757 tabulates the English forms against the Swedish ones
      a Swedish publication uses instead. "In" is recognised only in front of an
      editor name, because an English title inside a Swedish reference list may
      legitimately begin with the word.
    */
    const SWEDISH_REFERENCE_ABBREVIATIONS = Object.freeze([
      [/\(eds?\)/, '(red)'],
      [/\bPhD thesis\b/, 'Doktorsavh'],
      [/\bLic thesis\b/, 'Lic-avh'],
      [/,\s*n\s+d\b/, 'u å'],
      [/\bIn\s+[A-ZÅÄÖÀ-Þ][a-zåäöà-þ]+\s+[A-ZÅÄÖÀ-Þ]\b/, 'I'],
      [/\b\d+(?:st|nd|rd|th)\s+ed\b/, '2. uppl'],
      [/\bAvailable at:/, 'Tillgänglig:']
    ]);

    /*
      Section 3.2 of 1215757: "Författarnamn, utgivningsår och efterföljande
      punkt i början av referensen skrivs med fet stil" -- the author (or the
      title or designation an entry is entered under), the year and the full
      stop after it, and nothing else. The heading of an entry is the text up
      to that full stop.
    */
    function referenceHeading(text) {
      const authorYear = text.match(/^.+?,\s*(?:(?:1[89]|20)\d{2}[a-z]?|n\s?d|u\s?å)\./u);
      if (authorYear) return authorYear[0];
      const designation = text.match(/^[A-ZÅÄÖ][\p{L}-]{0,11}(?:\s[A-Z]{1,4})?\s+\d{1,4}(?:\/\d{2})?:\d{1,4}[a-z]?\./u);
      return designation ? designation[0] : '';
    }

    function boldCoverage(entry, length) {
      const covered = new Uint8Array(length);
      for (const span of entry.boldSpans || []) {
        for (let index = Math.max(0, span.start); index < Math.min(length, span.end); index++) covered[index] = 1;
      }
      let bold = 0, letters = 0;
      for (let index = 0; index < length; index++) {
        if (/\s/.test(entry.body[index])) continue;
        letters++;
        if (covered[index]) bold++;
      }
      return { bold, letters, stop: length > 0 && covered[length - 1] === 1 };
    }

    function findBoldHeadingIssues(entries, capabilities) {
      if (capabilities && capabilities['character-styles'] === false) return [];
      const checked = entries.filter(entry => entry.num === null && Array.isArray(entry.boldSpans) && referenceHeading(entry.body || ''));
      const problems = [];
      for (const entry of checked) {
        const heading = referenceHeading(entry.body);
        const coverage = boldCoverage(entry, heading.length);
        if (coverage.bold === coverage.letters) continue;
        problems.push({ entry, heading, kind: coverage.bold === 0 ? 'none' : coverage.bold === coverage.letters - 1 && !coverage.stop ? 'stop' : 'part' });
      }
      if (!problems.length) return [];
      /* A list with no bold at all is one finding, not one per entry. */
      if (problems.every(problem => problem.kind === 'none') && problems.length === checked.length && checked.length > 3) {
        return [entryIssue('boldNowhere', problems[0].entry, {
          match: problems[0].heading,
          description: `Write the author, the year and the full stop after it in bold at the start of every reference; none of the ${checked.length} references is.`
        })];
      }
      return problems.map(problem => entryIssue(problem.kind === 'stop' ? 'boldStop' : 'boldHeading', problem.entry, { match: problem.heading }));
    }

    /*
      What the reference guide says of an entry as it is written, each as a
      check, a pattern and, where the finding marks less than the pattern
      finds, the group it marks. unless: what makes the match right after all.
    */
    const REFERENCE_ENTRY_PATTERNS = [
      /* Section 3.2.2 */
      { check: 'pageLabel', pattern: /,\s*((?:pp?|s)\.?\s+\d+(?:\s*[–-]\s*\d+)?)(?=\s*[.,]?\s*(?:\(|https?:|$))/u, group: 1 },
      { check: 'editorMark', pattern: /\((?:[Ee]ds?\.|Eds?|[Rr]ed\.|Red)\)/u },
      { check: 'edition', pattern: /\b\d+(?:st|nd|rd|th)\s+(?:edn\b\.?|edition\b|Ed\b\.?)/u },
      /* The language note ends with a full stop inside the parenthesis. */
      { check: 'languageNote', pattern: /\((?:In|På)\s+[\p{L}]+\)/u },
      { check: 'etAlInList', pattern: /\bet\s+al(?:\.|\b)/i },
      /* Only page ranges, which the guide introduces with a comma and places
         at the end of the reference. Report and standard numbers such as
         "Nagra Technical Report 02-05" or "ISO 11005-1" also contain a
         hyphen between digits but are identifiers, not ranges. */
      { check: 'pageHyphen', pattern: /,\s*(\d+\s*-\s*\d+)\s*\.?\s*(?:\((?:In|På)[^)]*\)\s*|https?:\S+\s*)?$|\bpp?\s+(\d+\s*-\s*\d+)\b/i, group: 1 },
      /* Section 3.2.1: interviews, letters, e-mail and conversations are
         named in the text only. */
      { check: 'spokenSource', pattern: /\b(?:personal communication|personligt meddelande)\b/i },
      /* Section 4.1 */
      { check: 'skbdocVersion', pattern: /SKBdoc\s+\d+/i, unless: /SKBdoc\s+\d+\s+ver(?:sion)?\s+\d/i },
      /* A PDF can lose the diacritics ("Karnbranslehantering"); that is still
         the publisher. */
      { check: 'publisher', pattern: SKB_REPORT_IN_REFERENCE, unless: /Svensk\s+K[äa]rnbr[äa]nslehantering\s+AB/iu },
      { check: 'skbPlace', pattern: /,\s*(?:Stockholm|Sweden|Sverige)\.?\s*$/i, only: SKB_REPORT_WHOLE_NUMBER },
      /* Section 4.4: a journal is identified by title and volume only. The
         issue number within a volume is not given, and the volume carries no
         "vol". Both are recognised by the page range that follows them, which
         a multivolume book ("Thermodynamics. Vol 2.") does not have. */
      { check: 'issueNumber', pattern: /\b\d+\s*\(\s*\d+(?:\s*[–-]\s*\d+)?\s*\)\s*[,:]\s*\d+/ },
      { check: 'volumeWord', pattern: /\bvol\.?\s*\d+\s*,\s*\d+\s*[–-]\s*\d+/i },
      { check: 'volumeComma', pattern: /[\p{L})],\s+\d{1,4}\s*,\s*[A-Z]{0,2}\d+(?:\s*[–-]\s*[A-Z]{0,2}\d+)?(?=\s*\.?\s*(?:\(|https?:|$))/u },
      { check: 'journalAbbreviated', pattern: /(?:\p{Lu}[\p{L}&]*\.?\s+){0,6}\p{L}{1,8}\.(?=\s*\d{1,4}\s*,\s*[A-Z]{0,2}\d+)/u },
      { check: 'doiForm', pattern: /\bdoi:\s*10\.\S+|\b(?:https?:\/\/)?dx\.doi\.org\/\S+|(?<!https:\/\/)(?:http:\/\/)?\bdoi\.org\/\S+/i },
      /* Section 4.7: "Vol 2", without a full stop. */
      { check: 'volumeStop', pattern: /\bVol\.\s*\d/u },
      /* Section 4.13 */
      { check: 'webAddress', pattern: /https?:\/\/\S+/i, unless: /^https?:|Available at:|Tillgänglig:|doi\.org/i },
      { check: 'undatedForm', pattern: /^[^\d]{2,200}?,\s*(n\.\s?d\.?|nd\b)/u, group: 1 }
    ];

    function findOfficialSkbReferenceIssues(entries, refParagraphs, isSwedish, capabilities = FULL_CAPABILITIES) {
      const issues = findBoldHeadingIssues(entries, capabilities);
      const allRefText = refParagraphs.map(p => p.text).join('\n');

      for (const entry of entries) {
        const text = entry.body || '';
        /* Section 3.2.2: "Berger A, Loutre M F, 2002." An "and" between two
           authors has an initial beside it; in the name of an organisation
           it has none. */
        const authors = entryAuthorBlock(entry);
        const joined = authors.match(/\p{Lu}\.?\s+(?:and|och|&)\s+\S+|\S+\s+(?:and|och|&)\s+[^,]*\s\p{Lu}\.?(?=\s*(?:\(|$))|^\S+\s+&\s+\S+$/u);
        if (joined) issues.push(entryIssue('authorsJoined', entry, { match: joined[0] }));
        const initials = text.match(/^[^,]+,\s*\p{Lu}(?:\.|,)/u) || authors.match(/\S+\s\p{Lu}\.(?:\s?-?\p{Lu}\.)*/u);
        /* "J. Smith", and "Smith, J." */
        const initialsFirst = authors.match(/^(?:-?\p{Lu}\.\s?)+\s*\p{Lu}[\p{L}'’-]+/u);
        if (initialsFirst) {
          const [, before, name] = initialsFirst[0].match(/^((?:-?\p{Lu}\.\s?)+)\s*(.+)$/u);
          issues.push(entryIssue('initials', entry, { match: initialsFirst[0], description: `Write an author’s initials after the surname, without full stops: “${name} ${before.replace(/[.\s]+/g, ' ').trim()}”.` }));
        } else if (initials) issues.push(entryIssue('initials', entry, { match: initials[0] }));

        for (const { check, pattern, group, unless, only } of REFERENCE_ENTRY_PATTERNS) {
          const found = text.match(pattern);
          if (!found || unless?.test(text) || only && !only.test(text)) continue;
          const marked = (group ? found.slice(group).find(Boolean) : null) || found[0];
          const { description, also } = CODED_CHECKS[check];
          issues.push(entryIssue(check, entry, {
            match: marked, at: text.indexOf(marked, found.index),
            description: isSwedish && also ? also : description
          }));
        }

        /*
          Chapter 6: abbreviations and comments follow the language of the
          report, so a Swedish reference list uses the Swedish forms.
        */
        if (isSwedish) {
          for (const [expression, swedish] of SWEDISH_REFERENCE_ABBREVIATIONS) {
            const found = text.match(expression);
            if (found) issues.push(entryIssue('swedishForm', entry, { match: found[0], at: found.index, description: `In a Swedish publication write “${swedish}” rather than “${found[0].trim()}”.` }));
          }
        }
      }

      /* The notice belongs before the entries: what lacks one is the list. */
      const paragraph = refParagraphs[0] || null;
      const hasSkbPublication = entries.some(e => SKB_REPORT_SERIES_IN_REFERENCE.test(e.body));
      const hasSkbdoc = entries.some(e => /\bSKBdoc\s+\d+/i.test(e.body));
      if (hasSkbPublication && !/(?:publications can be found|publikationer.*(?:hämtas|finns))/i.test(allRefText)) {
        issues.push(checkIssue('skbNotice', {
          paragraph, match: 'Reference-list introduction',
          context: 'The reference list has publications of SKB’s, and no notice of where they can be found.'
        }));
      }
      if (hasSkbdoc && !/(?:SKBdoc documents will be submitted|SKBdoc-dokument lämnas ut)/i.test(allRefText)) {
        issues.push(checkIssue('skbdocNotice', {
          paragraph, match: 'Reference-list introduction',
          context: 'The reference list has SKBdoc documents, and no notice of how they can be had.'
        }));
      }
      return issues;
    }

    /* ── The citation and review rules ──────────────────────────────────────── */

    function findPotentialInvalidCitations(paragraphs) {
      const matches = [];
      for (const { rule, expression } of compileRules(POTENTIAL_INVALID_CITATION_RULES.filter(ruleIsOn), 'potential-citation')) {
        for (const paragraph of paragraphs) {
          for (const match of ruleMatches(expression, paragraph.text || '')) matches.push(ruleFinding(rule, match, paragraph, 65));
        }
      }
      /* Two rules that say the same may match the same text at one place. */
      return uniqueBy(matches, item => `${item.paragraphIndex}\u0000${item.matchStart}\u0000${item.match}\u0000${item.description}`);
    }

    function findForbiddenWordMatches(paragraphs) {
      const matches = [];
      /*
        Terminology preferences describe how SKB writes, so they do not apply
        to the reference list, where the titles of cited works must be
        reproduced exactly as published.
      */
      const checked = paragraphs.filter(paragraph => !paragraph.isReferenceList);
      for (const { rule, expression } of compileRules(activeReviewRules().filter(ruleIsOn), 'review-rule')) {
        for (const paragraph of checked) {
          const text = paragraph.text || '';
          for (const match of ruleMatches(expression, text)) {
            const local = languageAtRange(paragraph, match.index, match.index + match[0].length);
            const language = confidentLanguage(local);
            if (rule.language && language && rule.language !== language) continue;
            if (rule.custom === 'require-ab-prefix' && hasAbPrefix(text, match.index)) continue;
            matches.push({
              ...ruleFinding(rule, match, paragraph, 55),
              coveredBy: rule.coveredBy || '',
              packName: rule.packName || BUILT_IN_PACK_NAME,
              fullContext: text,
              language: local.language,
              languageConfidence: local.confidence,
              languageRanges: paragraph.languageRanges || []
            });
          }
        }
      }
      return matches;
    }

    /* ── Merging the three families ──────────────────────────────────────────

      A place in the text may be matched by rules of more than one family, or
      by one rule twice. Each finding is kept once: in the first family that
      found it, official before citation before review. A rule that matches
      at two places in a paragraph reports both.
    */
    function findingLocationKey(item) {
      return `${item.sourcePart || 'word/document.xml'}|${item.paragraphIndex ?? item.paraIndex ?? -1}`;
    }

    function hasRange(item) {
      return Number.isFinite(item.matchStart) && Number.isFinite(item.matchEnd);
    }

    function rangesOverlap(first, second) {
      return hasRange(first) && hasRange(second) && first.matchStart < second.matchEnd && second.matchStart < first.matchEnd;
    }

    function normaliseFindingText(value) {
      return String(value || '').normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
    }

    /*
      Whether a finding repeats one kept before it in the same paragraph:
      the same rule at the same place, or, where either records no place, on
      the same words; another rule on the same words at the same place; or a
      review rule where the official rule that covers it has a longer match.
    */
    function repeatsFinding(item, kept) {
      const sameWords = normaliseFindingText(kept.match) === normaliseFindingText(item.match);
      if (item.ruleId && item.ruleId === kept.ruleId) {
        return hasRange(item) && hasRange(kept) ? rangesOverlap(item, kept) : sameWords;
      }
      return rangesOverlap(item, kept) && (sameWords || Boolean(item.coveredBy) && item.coveredBy === kept.ruleId);
    }

    /* Where an official rule was switched off, the review rule that says the
       same of a shorter match does not say it in its stead. */
    function withoutStandIns(review, switchedOff) {
      const off = groupBy(switchedOff, findingLocationKey);
      return review.filter(item => !item.coveredBy
        || !off.get(findingLocationKey(item))?.some(finding => finding.ruleId === item.coveredBy && rangesOverlap(item, finding)));
    }

    function deduplicateRuleFindings(official, citation, review) {
      const acceptedAt = new Map();
      const keep = items => items.filter(item => {
        const key = findingLocationKey(item);
        if (!acceptedAt.has(key)) acceptedAt.set(key, []);
        const here = acceptedAt.get(key);
        const duplicate = here.some(kept => repeatsFinding(item, kept));
        if (!duplicate) here.push(item);
        return !duplicate;
      });
      return { official: keep(official), citation: keep(citation), review: keep(review) };
    }

    /*
      A rule on how numbers are set finds every cell of a column at once. In
      a table such a rule has one finding, its first there, with the number
      of the others (repeats).
    */
    function foldTableFindings(findings, tableOf) {
      const first = new Map();
      return findings.filter(item => {
        const table = ['numbers', 'typography'].includes(item.topic) ? tableOf(item) : null;
        if (table === null || table === undefined) return true;
        const key = `${item.ruleId}|${table}`;
        const kept = first.get(key);
        if (kept) { kept.repeats = (kept.repeats || 0) + 1; return false; }
        first.set(key, item);
        return true;
      });
    }
