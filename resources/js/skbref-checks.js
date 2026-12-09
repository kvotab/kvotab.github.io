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

    function makeOfficialIssue({ match, description, source, paragraph, context, severity = 'warning', ruleId = '', ruleName = '', legacyRuleIds = [], category = 'technical', matchStart = null, matchEnd = null }) {
      return {
        match,
        description,
        ruleId: ruleId || `official-${readableRuleSlug(description||match)||stableRuleHash(`${description}|${match}`)}`,
        ruleName: ruleName || description || 'Official SKB rule', legacyRuleIds,
        category, matchStart, matchEnd,
        source: SKB_RULE_SOURCES[source] || source,
        paragraphIndex: paragraph?.index ?? null,
        /* A finding about the whole reference list is at no paragraph. */
        ...(paragraph ? paragraphPlace(paragraph) : {}),
        section: paragraph?.section || '',
        context: context || paragraph?.text || '',
        fullContext: paragraph?.text || context || '',
        language: paragraph?.language || 'unknown',
        languageConfidence: paragraph?.languageConfidence || 0,
        languageRanges: paragraph?.languageRanges || [],
        severity
      };
    }

    /* Where in its paragraph's text a finding is: the start and end of what
       it matched. A rule may match at several places in a paragraph, and each
       is a finding of its own. */
    function placeOf(start, matched) {
      return { matchStart: start, matchEnd: start + matched.length };
    }

    /*
      What the source format lets a rule see. The .docx path records every
      distinction the guides are written in terms of; the PDF path does not,
      and says which — see PDF_CAPABILITIES in resources/js/skb-pdf.js.
    */
    const FULL_CAPABILITIES = Object.freeze({
      'space-characters': true, 'underline': true, 'field-codes': true,
      'table-context': true, 'paragraph-styles': true, 'character-styles': true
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
      a rule that does not compile left out with a warning. The search is
      always global: a rule pack may give flags without g, and a search that
      is not global finds its first match over and over.
    */
    function compileRules(rules, what) {
      const compiled = [];
      for (const rule of rules) {
        const flags = rule.flags || 'gu';
        try {
          compiled.push({
            rule,
            expression: new RegExp(rule.pattern, flags.includes('g') ? flags : `${flags}g`),
            reject: rule.reject ? new RegExp(rule.reject, 'u') : null
          });
        } catch (error) {
          console.warn(`Invalid ${what} regular expression:`, rule.pattern, error);
        }
      }
      return compiled;
    }

    /* Every match of a compiled rule in text. A match of no characters moves
       the search on by one, whether or not the match is used. */
    function* ruleMatches(expression, text) {
      expression.lastIndex = 0;
      for (let match; (match = expression.exec(text)) !== null;) {
        yield match;
        if (!match[0].length) expression.lastIndex++;
      }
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
        severity: rule.severity,
        pattern: rule.pattern,
        description: rule.description,
        match: match[0],
        matchStart: match.index,
        matchEnd: end,
        paragraphIndex: paragraph.index,
        ...paragraphPlace(paragraph),
        section: paragraph.section || '',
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
        section: 'References', text: entry.body
      };
    }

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
    /* What stands before such a number: the element's name, perhaps in the
       plural, and the numbers of a list before it ("Tables 5-6 and 5-8",
       "equations (6-2) and (6-3)", "Figures 3-19 to 3-21"). */
    const ELEMENT_NUMBER_BEFORE = /\b(?:Figure|Figur|Table|Tabell|Equation|Ekvation)(?:s|en|er|erna)?\s*(?:\(?\d+-\d+[a-z]?\)?\s*(?:,|and|och|or|eller|to|till|–)\s*)*\(?\s*$/i;

    function findOfficialSkbTextIssues(paragraphs, languageProfile, capabilities = FULL_CAPABILITIES) {
      const issues = [];
      /* Compatibility value for non-pattern checks that still choose Swedish
         or English wording at document level. Pattern rules use local run and
         paragraph language through languageAtRange(). */
      const isSwedish = languageProfile?.language === 'sv';
      const documentLanguage = languageProfile?.language || 'unknown';
      const patternRules = compileRules(OFFICIAL_SKB_TEXT_RULES.filter(rule => ruleEvidenceAvailable(rule, capabilities)), 'official-rule');

      for (const paragraph of paragraphs) {
        const text = paragraph.text || '';

        /* Heading checks use the Word heading style, or, reading a PDF, the
           level inferred from the type size. */
        /* 1715629 section 6: "Rubriker avslutas inte med punkt" -- a full stop,
           not a question mark -- and "helst färre än sex ord", so six words is
           already one too many. A leading section number is not a word. */
        if (headingLevel(paragraph.style) > 0 && text) {
          if (/\.$/.test(text.trim())) {
            issues.push(makeOfficialIssue({
              match: text,
              description: 'Headings do not end with a full stop.',
              source: 'handbook', paragraph
            }));
          }
          if (text.trim().replace(/^(?:\d+|[A-Z])(?:\.\d+)*\.?\s+/, '').split(/\s+/).filter(Boolean).length >= 6) {
            issues.push(makeOfficialIssue({
              match: text,
              description: 'Keep headings as short as possible, preferably fewer than six words.',
              source: 'handbook', paragraph, severity: 'review'
            }));
          }
        }

        if (/^\s*\d/.test(text) && /[.!?](?:\s|$)/.test(text)) {
          issues.push(makeOfficialIssue({
            match: text.match(/^\s*\S+/)?.[0] || text.slice(0, 20),
            description: 'A sentence should not begin with a numeral; spell out the number or rewrite the sentence.',
            source: 'technical', paragraph, severity: 'review'
          }));
        }

        for (const { rule, expression, reject } of patternRules) {
          for (const match of ruleMatches(expression, text)) {
            const start = match.index, end = start + match[0].length;
            /* Where the text does not say which language it is in, the
               document's language decides. */
            const language = confidentLanguage(languageAtRange(paragraph, start, end)) || documentLanguage;
            if (rule.language && !['mixed','unknown'].includes(language) && rule.language !== language) continue;
            if (matchCrossesReconstructedBreak(paragraph, start, end, match[0])) continue;
            if (rule.custom === 'unit-space') {
              const between = match[0].match(/^\d+(.*?)[A-Za-zµ]/)?.[1] || '';
              if (between.includes('\u00a0')) continue;
              /* "Ag-108m" is a nuclide: its mass number is no quantity, and
                 the m no metre. */
              if (ELEMENT_SYMBOLS.has(text.slice(Math.max(0, start - 3), start).match(/([A-Z][a-z]?)[-\u2010\u2011]$/)?.[1])) continue;
            }
            if (reject?.test(match[0])) continue;
            issues.push(makeOfficialIssue({
              match: match[0], description: rule.description, source: rule.source,
              ruleId: rule.id, ruleName: rule.label, legacyRuleIds: rule.legacyIds || [], category: rule.category, severity: rule.severity,
              matchStart: start, matchEnd: end,
              paragraph,
              context: contextAround(text, start, end, 55)
            }));
          }
        }

        /* Official Harvard citation punctuation checks. */
        for (const group of extractCitationParentheticalGroups(text)) {
          const content = group.content;
          if (!/(?:1[89]\d{2}|20\d{2})/.test(content)) continue;

          for (const commaYear of content.matchAll(/(?:^|[;,]\s*)([^;,()]{1,80}?),\s*((?:1[89]\d{2}|20\d{2})[a-z]?)/gu)) {
            /* "(Williams 1999, 2000, 2003)", "(Smith 2003a, b, 2010b, c)" and
               "Halley (1988, 1990)" are the guide's own forms: what stands
               before the comma is a year, or a year's letter, not a name. */
            if (/(?:^|\s)(?:(?:1[89]|20)\d{2}[a-z]?|[a-z])$/u.test(commaYear[1].trim())) continue;
            const match = commaYear[0].replace(/^[;,]\s*/, '');
            issues.push(makeOfficialIssue({
              match,
              description: 'Do not place a comma between the author name and publication year in an SKB Harvard in-text citation.',
              source: 'references', paragraph, context: group.raw,
              ...placeOf(group.start + 1 + commaYear.index + commaYear[0].length - match.length, match)
            }));
          }

          if (/;/.test(content)) {
            issues.push(makeOfficialIssue({
              match: group.raw,
              description: 'Separate different sources with commas, not semicolons, in an SKB Harvard citation.',
              source: 'references', paragraph, context: group.raw, ...placeOf(group.start, group.raw)
            }));
          }

          if (/\b[\p{L}][\p{L}'’\-]*\s*&\s*[\p{L}]/u.test(content)) {
            issues.push(makeOfficialIssue({
              match: group.raw,
              description: isSwedish ? 'Use “och”, not &, between two authors in a Swedish in-text citation.' : 'Use “and”, not &, between two authors in an English in-text citation.',
              source: 'references', paragraph, context: group.raw, ...placeOf(group.start, group.raw)
            }));
          }

          if (/\([Ee][Dd]\)/.test(content)) {
            issues.push(makeOfficialIssue({
              match: group.raw,
              description: 'Do not include the editor suffix “(ed)” in an in-text citation; cite the editor surname and year only.',
              source: 'references', paragraph, context: group.raw, ...placeOf(group.start, group.raw)
            }));
          }

          if (/\b(?:p|pp)\./i.test(content)) {
            issues.push(makeOfficialIssue({
              match: group.raw,
              description: 'Write p or pp without a period in an English page citation.',
              source: 'references', paragraph, context: group.raw, ...placeOf(group.start, group.raw)
            }));
          }

          if (isSwedish && /\b(?:p|pp)\s+\d/i.test(content)) {
            issues.push(makeOfficialIssue({
              match: group.raw,
              description: 'Use “s” for page references in Swedish text, not p or pp.',
              source: 'references', paragraph, context: group.raw, ...placeOf(group.start, group.raw)
            }));
          }
        }

        /*
          A coefficient in a chemical reaction is written directly against the
          formula (2HCl, not 2 HCl). Only checked inside something that really
          is a reaction, so ordinary sentences such as "2 samples" are safe.
        */
        if (/[→⇄⇌]/.test(text)) {
          for (const match of text.matchAll(/(?<![\p{L}\d])(\d+)\s+(?=[A-Z][a-z]?\d*(?:[A-Z(]|\b))/gu)) {
            issues.push(makeOfficialIssue({
              match: match[1],
              description: 'Write the coefficient directly against the formula in a chemical reaction, for example 2HCl.',
              source: 'technical', paragraph, context: text, ...placeOf(match.index, match[1])
            }));
          }
        }

        /*
          Two numbered elements that follow each other are joined with "and",
          not with an en dash (Figures 1.1 and 1.2, Chapters 9 and 10). A
          hyphen with no space around it is part of a figure's, a table's or
          an equation's number: "Figure 1-2", "Tables 5-6 and 5-8".
        */
        for (const match of text.matchAll(/\b(Figures?|Tables?|Chapters?|Sections?|Appendices|Equations?|Figurer?|Tabeller?|Kapitel|Avsnitt|Bilagor?|Ekvationer?)\s+(\d+(?:[.-]\d+)*)(\s*[–-]\s*)(\d+(?:[.-]\d+)*)/giu)) {
          if (match[3] === '-' && HYPHEN_NUMBERED_ELEMENT.test(match[1])) continue;
          const first = match[2].split(/[.-]/).pop();
          const second = match[4].split(/[.-]/).pop();
          if (Number(second) - Number(first) === 1) {
            issues.push(makeOfficialIssue({
              match: match[0],
              description: 'Join two adjacent numbered elements with “and”, not with an en dash.',
              source: 'technical', paragraph, context: text, ...placeOf(match.index, match[0])
            }));
          }
        }

        /*
          High-confidence mathematical spacing checks.
          Hyphenated identifiers and internal cross-references such as
          Figure 1-1, Table 2-3, Section 4-2, SKB TR-10-02, SFR1, and
          document numbers are not mathematical subtraction expressions.
          A plain hyphen is therefore checked separately and only in a
          mathematical-looking context.
        */
        const mathematicalOperatorExpression = /\d(?:[+−=×±<>])\d/g;
        for (const match of text.matchAll(mathematicalOperatorExpression)) {
          issues.push(makeOfficialIssue({
            match: match[0],
            description: 'Mathematical binary operators and relation signs should be surrounded by spaces.',
            source: 'technical', paragraph, ...placeOf(match.index, match[0])
          }));
        }

        const subtractionExpression = /(?<![\p{L}\d])[-+−]?\d+(?:[.,]\d+)?-[-+−]?\d+(?:[.,]\d+)?(?![\p{L}\d-])/gu;
        for (const match of text.matchAll(subtractionExpression)) {
          const before = text.slice(Math.max(0, match.index - 28), match.index);
          const after = text.slice(match.index + match[0].length, match.index + match[0].length + 28);
          const surrounding = `${before}${match[0]}${after}`;

          const isCrossReference = /(?:Figure|Figur|Table|Tabell|Section|Avsnitt|Chapter|Kapitel|Appendix|Bilaga|Equation|Ekvation)\s*$/i.test(before)
            || ELEMENT_NUMBER_BEFORE.test(before)
            /* An equation's number, alone or after a tab at the end of its
               paragraph: "(2-1)", and not "620 (679-59)" or "(2021-2025)". */
            || /^\d{1,2}-\d{1,3}$/.test(match[0]) && /(?:^|\t)\s*\(\s*$/.test(text.slice(0, match.index))
              && /^\s*\)\s*$/.test(text.slice(match.index + match[0].length));
          const isIdentifier = /(?:SKB|SFR|SFL|Clab|SSMFS|SFS|ISO|IEC|EN|TR|R|P|IPR|RD|SR|TM|U|F|SKBdoc|document(?:\s+id)?|dokument(?:\s+id)?)\s*-?\s*$/i.test(before)
            /* Any publisher's report/issue number, e.g. "Nagra Technical Report 02-05". */
            || /(?:report|rapport|technical\s+report|no|nr|number|nummer|issue|utg[åa]va|version|ver|standard|serie|series|patent)\.?\s*$/i.test(before);
          const isRangeContext = /(?:range|interval|period|epoch|span|between|from|to|through|years?|pages?|samples?|temperatures?|sections?|figures?|tables?)\s*$/i.test(before) || /^\s*(?:years?|pages?|samples?|°C|K|kg|m|mm|cm|km|s|min|h|%|‰)\b/i.test(after);
          const isYearRange = /^(?:1[89]\d{2}|20\d{2})-(?:1[89]\d{2}|20\d{2})$/.test(match[0]);

          const tokenStart = Math.max(0, match.index - 14);
          const tokenEnd = Math.min(text.length, match.index + match[0].length + 2);
          const tokenContext = text.slice(tokenStart, tokenEnd);
          const isReportNumber = REPORT_NUMBER_TOKEN.test(tokenContext);

          if (isCrossReference || isIdentifier || isReportNumber) continue;

          if (isRangeContext || isYearRange) {
            issues.push(makeOfficialIssue({
              match: match[0],
              description: 'Use an en dash (–), not a hyphen, in a range.',
              source: 'technical', paragraph, context: surrounding, ...placeOf(match.index, match[0])
            }));
            continue;
          }

          issues.push(makeOfficialIssue({
            match: match[0],
            description: 'Possible subtraction written with a hyphen. Use a true minus sign and surround a binary subtraction operator with spaces. If this is an identifier or range, review it manually.',
            source: 'technical', paragraph,
            context: surrounding, ...placeOf(match.index, match[0])
          }));
        }
      }

      /* Two rules that say the same may match the same text at one place. */
      return uniqueBy(issues, issue => `${issue.paragraphIndex}\u0000${issue.matchStart}\u0000${issue.match}\u0000${issue.description}`);
    }

    /* ── Character-formatting checks (chapters 4, 5 and 9 of the guides) ────── */

    const ELEMENT_SYMBOLS = new Set(('H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn '
      + 'Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho '
      + 'Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr').split(' '));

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

    function findFormattingIssues(paragraphs, capabilities = FULL_CAPABILITIES) {
      const issues = [];
      for (const paragraph of paragraphs) {
        const text = paragraph.text || '';
        if (!text) continue;
        const spans = paragraph.formatSpans || [];
        if (!spans.length) continue;

        /* Skrivhandboken, section 9: never underline. An underline is drawn as
           a graphic in a PDF rather than recorded as a text attribute, so there
           the check is unavailable and not simply passing. */
        for (const span of capabilities.underline === false ? [] : spans) {
          if (!span.underline || span.inHyperlink) continue;
          const underlined = text.slice(span.start, Math.min(span.end, span.start + 60));
          issues.push(makeOfficialIssue({
            match: underlined || 'underlined text',
            description: 'Do not underline text; use bold or italic when emphasis is needed.',
            source: 'handbook', paragraph, context: text, ...(underlined ? placeOf(span.start, underlined) : {})
          }));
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
          if (!digits.length) continue;
          const unformatted = digits.filter(digit => {
            const start = match.index + digit.index;
            const state = formattingAt(paragraph, start, start + digit[0].length);
            return state && !state.anySub;
          });
          if (unformatted.length === digits.length) {
            issues.push(makeOfficialIssue({
              match: match[0],
              description: 'Write the number of atoms as a subscript in a chemical formula, for example H2SO4.',
              source: 'technical', paragraph, context: text, severity: 'review', ...placeOf(match.index, match[0])
            }));
          }
        }

        /*
          A leading number is a mass number outside a reaction, but a
          stoichiometric coefficient inside one, so reactions are skipped.
        */
        if (!isReaction) {
          for (const match of text.matchAll(/(?<![\p{L}\d.\-−])(\d{1,3})([A-Z][a-z]?)(?![\p{L}\d])/gu)) {
            if (!ELEMENT_SYMBOLS.has(match[2])) continue;
            const state = formattingAt(paragraph, match.index, match.index + match[1].length);
            if (state && !state.anySup) {
              issues.push(makeOfficialIssue({
                match: match[0],
                description: 'Write the mass number as a superscript before the element symbol, for example 37Cl.',
                source: 'technical', paragraph, context: text, severity: 'review', ...placeOf(match.index, match[0])
              }));
            }
          }
        }

        /*
          1215757, section 3.2 ("Upplaga"): the ordinal suffix of an edition is
          not superscript.
        */
        if (paragraph.isReferenceList) {
          for (const match of text.matchAll(/\b\d+(st|nd|rd|th)\s+ed\b/g)) {
            const start = match.index + match[0].indexOf(match[1]);
            const state = formattingAt(paragraph, start, start + match[1].length);
            if (state && state.anySup) {
              issues.push(makeOfficialIssue({
                match: match[0],
                description: 'Do not write the ordinal suffix of an edition in superscript; write 4th ed.',
                source: 'references', paragraph, context: text, ...placeOf(match.index, match[0])
              }));
            }
          }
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
            if (!state || !state.italic) continue;
            issues.push(makeOfficialIssue({
              match: match[0],
              description: match[0] === 'et al.'
                ? 'Write et al. in upright (roman) type, never in italics.'
                : 'Write common Latin terms and abbreviations such as in situ, e.g. and cf. in upright (roman) type.',
              source: match[0] === 'et al.' ? 'references' : 'technical', paragraph, context: text, ...placeOf(match.index, match[0])
            }));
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
          if (state && !state.italic) {
            issues.push(makeOfficialIssue({
              match: match[0],
              description: 'Write quantity symbols in italics, for example “where V is the volume”.',
              source: 'technical', paragraph, context: text, severity: 'review', ...placeOf(match.index, match[0])
            }));
          }
        }
      }
      return issues;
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
        .replace(/[̀-ͯ]/g, '')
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
    */
    function referenceSortFields(key) {
      const text = String(key || '').trim();
      const yearMatch = text.match(/((?:1[89]|20)\d{2})([a-z]?)\s*$/);
      const year = yearMatch ? yearMatch[1] + (yearMatch[2] || '') : '';
      const authors = (yearMatch ? text.slice(0, yearMatch.index) : text).trim();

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

    function findReferenceListOrderIssues(entries) {
      const issues = [];
      /* Numbered lists keep their own order; only author-year lists are sorted. */
      const sortable = entries.filter(entry => entry.key && entry.num === null);
      for (let index = 1; index < sortable.length; index++) {
        const previous = sortable[index - 1], current = sortable[index];
        if (compareReferenceKeys(previous.key, current.key) > 0) {
          issues.push(makeOfficialIssue({
            match: current.key,
            description: 'Reference list out of alphabetical order: "' + current.key + '" is listed after "' + previous.key + '".',
            source: 'references',
            paragraph: entryParagraph(current),
            context: previous.key + ' / ' + current.key
          }));
        }
      }
      return issues;
    }

    /*
      Chapter 5 of 1215757: works by the same author from the same year are
      separated by a lower-case letter. A lone "1993a" therefore means the
      matching "1993b" is missing, and a bare year beside lettered ones is
      inconsistent.
    */
    function findYearSuffixIssues(entries) {
      const issues = [];
      const groups = new Map();
      for (const entry of entries) {
        const match = String(entry.key || '').match(/^(.*?)\s*((?:1[89]|20)\d{2})([a-z])?$/);
        if (!match) continue;
        const groupKey = match[1].toLowerCase() + ' ' + match[2];
        if (!groups.has(groupKey)) groups.set(groupKey, { author: match[1], year: match[2], suffixes: [], entries: [] });
        groups.get(groupKey).suffixes.push(match[3] || '');
        groups.get(groupKey).entries.push(entry);
      }
      for (const group of groups.values()) {
        const lettered = group.suffixes.filter(Boolean);
        if (!lettered.length) continue;
        const entry = group.entries[0];
        const paragraph = entryParagraph(entry);
        if (lettered.length !== group.suffixes.length) {
          issues.push(makeOfficialIssue({
            match: group.author + ' ' + group.year,
            description: 'Some entries for ' + group.author + ' ' + group.year + ' carry a letter suffix and some do not; letter every work by the same author from the same year.',
            source: 'references', paragraph
          }));
          continue;
        }
        const expected = lettered.map((_, position) => String.fromCharCode(97 + position));
        const actual = [...lettered].sort();
        if (actual.join('') !== expected.join('')) {
          issues.push(makeOfficialIssue({
            match: group.author + ' ' + group.year + actual.join(', '),
            description: 'Letter suffixes for ' + group.author + ' ' + group.year + ' should run ' + expected.join(', ') + ' without gaps; the list has ' + actual.join(', ') + '.',
            source: 'references', paragraph
          }));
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
        const first = problems[0].entry;
        return [makeOfficialIssue({
          match: problems[0].heading,
          description: 'Write the author, the year and the full stop after it in bold at the start of every reference; none of the ' + checked.length + ' references is.',
          source: 'references', paragraph: entryParagraph(first)
        })];
      }
      return problems.map(problem => makeOfficialIssue({
        match: problem.heading,
        description: problem.kind === 'stop'
          ? 'Write the full stop after the year in bold too.'
          : 'Write the author, the year and the full stop after it in bold.',
        source: 'references', paragraph: entryParagraph(problem.entry)
      }));
    }

    function findOfficialSkbReferenceIssues(entries, refParagraphs, isSwedish, capabilities = FULL_CAPABILITIES) {
      const issues = findBoldHeadingIssues(entries, capabilities);
      const allRefText = refParagraphs.map(p => p.text).join('\n');

      for (const entry of entries) {
        const paragraph = entryParagraph(entry);
        const text = entry.body || '';

        /* Section 3.2: page numbers in the list are written without p or pp. */
        const labelledPages = text.match(/,\s*((?:pp?|s)\.?\s+\d+(?:\s*[–-]\s*\d+)?)(?=\s*[.,]?\s*(?:\(|https?:|$))/u);
        if (labelledPages) {
          issues.push(makeOfficialIssue({
            match: labelledPages[1],
            description: 'Write page numbers in the reference list without p, pp or s; the label belongs to in-text citations only.',
            source: 'references', paragraph
          }));
        }

        /* Section 3.2: "(ed)" and "(eds)", lower case and without a full stop. */
        const editorMark = text.match(/\((?:[Ee]ds?\.|Eds?|[Rr]ed\.|Red)\)/u);
        if (editorMark) {
          issues.push(makeOfficialIssue({
            match: editorMark[0],
            description: isSwedish ? 'Write the editor mark as (red), without a full stop.' : 'Write the editor mark as (ed) or (eds), in lower case and without a full stop.',
            source: 'references', paragraph
          }));
        }

        /* Section 3.2: the edition as "2nd ed", "3rd ed". */
        const editionForm = text.match(/\b\d+(?:st|nd|rd|th)\s+(?:edn\b\.?|edition\b|Ed\b\.?)/u);
        if (editionForm) {
          issues.push(makeOfficialIssue({
            match: editionForm[0],
            description: 'Write the edition as 2nd ed, 3rd ed, 4th ed.',
            source: 'references', paragraph
          }));
        }

        /* Section 4.7: "Vol 2", without a full stop. */
        const volumeStop = text.match(/\bVol\.\s*\d/u);
        if (volumeStop) {
          issues.push(makeOfficialIssue({
            match: volumeStop[0],
            description: 'Write the volume of a multivolume work as Vol 2, without a full stop.',
            source: 'references', paragraph, severity: 'review'
          }));
        }

        /* Section 3.2: the language note ends with a full stop inside the parenthesis. */
        const languageNote = text.match(/\((?:In|På)\s+[\p{L}]+\)/u);
        if (languageNote) {
          issues.push(makeOfficialIssue({
            match: languageNote[0],
            description: isSwedish ? 'Write the language note with a full stop inside the parenthesis, for example (På tyska.).' : 'Write the language note with a full stop inside the parenthesis, for example (In Swedish.).',
            source: 'references', paragraph, severity: 'review'
          }));
        }

        /* Section 4.1: an SKB report number is followed by the publisher. */
        /* A PDF can lose the diacritics ("Karnbranslehantering"); that is still the publisher. */
        const skbReport = text.match(SKB_REPORT_IN_REFERENCE);
        if (skbReport && !/Svensk\s+K[äa]rnbr[äa]nslehantering\s+AB/iu.test(text)) {
          issues.push(makeOfficialIssue({
            match: skbReport[0],
            description: 'Give the publisher, Svensk Kärnbränslehantering AB, after the SKB report number.',
            source: 'references', paragraph, severity: 'review'
          }));
        }

        const etAl = text.match(/\bet\s+al\.?\b/i);
        if (etAl) {
          issues.push(makeOfficialIssue({
            match: etAl[0],
            description: 'Write all author names in the reference list; do not use et al.',
            source: 'references', paragraph
          }));
        }

        const authorBlock = text.match(/^(.+?),\s*(?:1[89]\d{2}|20\d{2})[a-z]?\b/);
        if (authorBlock && /\s(?:and|och|&)\s/i.test(authorBlock[1])) {
          issues.push(makeOfficialIssue({
            match: authorBlock[1],
            description: 'Separate all authors with commas in the reference list; do not use and, och or &.',
            source: 'references', paragraph
          }));
        }

        if (/^[^,]+,\s*[A-ZÅÄÖ](?:\.|,)/u.test(text)) {
          issues.push(makeOfficialIssue({
            match: text.slice(0, Math.min(45, text.length)),
            description: 'Do not place a comma after the surname or periods after author initials.',
            source: 'references', paragraph
          }));
        }

        if (/SKBdoc\s+\d+/i.test(text) && !/SKBdoc\s+\d+\s+ver(?:sion)?\s+\d/i.test(text)) {
          issues.push(makeOfficialIssue({
            match: text.match(/SKBdoc\s+\d+/i)[0],
            description: 'An SKBdoc reference must include its version.',
            source: 'references', paragraph
          }));
        }

        const place = /,\s*(?:Stockholm|Sweden|Sverige)\.?\s*$/i.exec(text);
        if (place && SKB_REPORT_WHOLE_NUMBER.test(text)) {
          issues.push(makeOfficialIssue({
            match: place[0],
            description: 'Do not give publication place or country for an SKB report.',
            source: 'references', paragraph
          }));
        }

        if (/https?:\/\//i.test(text) && !/(?:Available at:|Tillgänglig:)/i.test(text) && !/doi\.org/i.test(text)) {
          issues.push(makeOfficialIssue({
            match: text.match(/https?:\/\/\S+/i)?.[0] || 'URL',
            description: isSwedish ? 'Introduce a web address with “Tillgänglig:”.' : 'Introduce a web address with “Available at:”.',
            source: 'references', paragraph
          }));
        }

        /*
          Section 4.4: a journal is identified by title and volume only. The
          issue number within a volume is not given, and the volume carries no
          "vol". Both are recognised by the page range that follows them, which
          a multivolume book ("Thermodynamics. Vol 2.") does not have.
        */
        const issueNumber = text.match(/\b\d+\s*\(\s*\d+\s*\)\s*,\s*\d+/);
        if (issueNumber) {
          issues.push(makeOfficialIssue({
            match: issueNumber[0],
            description: 'Do not give the issue number within a journal volume.',
            source: 'references', paragraph
          }));
        }

        const volumeWord = text.match(/\bvol\.?\s*\d+\s*,\s*\d+\s*[–-]\s*\d+/i);
        if (volumeWord) {
          issues.push(makeOfficialIssue({
            match: volumeWord[0],
            description: 'Write a journal volume number without the abbreviation “vol”.',
            source: 'references', paragraph
          }));
        }

        /*
          Sections 3.2.1 and 5: interviews, letters, e-mail and conversations
          are named in the text only and never appear in the reference list.
        */
        const spokenSource = text.match(/\b(?:personal communication|personligt meddelande)\b/i);
        if (spokenSource) {
          issues.push(makeOfficialIssue({
            match: spokenSource[0],
            description: 'A personal communication is cited in the text only and must not appear in the reference list.',
            source: 'references', paragraph
          }));
        }

        /*
          Chapter 6: abbreviations and comments follow the language of the
          report, so a Swedish reference list uses the Swedish forms.
        */
        if (isSwedish) {
          for (const [expression, swedish] of SWEDISH_REFERENCE_ABBREVIATIONS) {
            const found = text.match(expression);
            if (!found) continue;
            issues.push(makeOfficialIssue({
              match: found[0],
              description: `In a Swedish publication write “${swedish}” rather than “${found[0].trim()}”.`,
              source: 'references', paragraph
            }));
          }
        }

        /*
          Only page ranges, which the guide introduces with a comma and places
          at the end of the reference. Report and standard numbers such as
          "Nagra Technical Report 02-05" or "ISO 11005-1" also contain a
          hyphen between digits but are identifiers, not ranges.
        */
        const pageRange = text.match(/,\s*(\d+\s*-\s*\d+)\s*\.?\s*$/)
          || text.match(/\b(?:pp?)\s+(\d+\s*-\s*\d+)\b/i);
        if (pageRange) {
          issues.push(makeOfficialIssue({
            match: pageRange[1],
            description: 'Use an en dash (–), not a hyphen, in page and numerical ranges.',
            source: 'references', paragraph
          }));
        }
      }

      const hasSkbPublication = entries.some(e => SKB_REPORT_SERIES_IN_REFERENCE.test(e.body));
      const hasSkbdoc = entries.some(e => /\bSKBdoc\s+\d+/i.test(e.body));
      if (hasSkbPublication && !/(?:publications can be found|publikationer.*(?:hämtas|finns))/i.test(allRefText)) {
        issues.push(makeOfficialIssue({
          match: 'Reference-list introduction',
          description: 'Add the prescribed availability notice for SKB publications before the reference list.',
          source: 'references', context: 'The reference list contains SKB publications but no availability notice was detected.'
        }));
      }
      if (hasSkbdoc && !/(?:SKBdoc documents will be submitted|SKBdoc-dokument lämnas ut)/i.test(allRefText)) {
        issues.push(makeOfficialIssue({
          match: 'Reference-list introduction',
          description: 'Add the prescribed availability notice for SKBdoc documents before the reference list.',
          source: 'references', context: 'The reference list contains SKBdoc documents but no availability notice was detected.'
        }));
      }
      return issues;
    }

    /* ── The citation and review rules ──────────────────────────────────────── */

    function findPotentialInvalidCitations(paragraphs) {
      const matches = [];
      for (const { rule, expression } of compileRules(POTENTIAL_INVALID_CITATION_RULES.filter(rule => rule.enabled !== false), 'potential-citation')) {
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
      for (const { rule, expression } of compileRules(activeReviewRules().filter(rule => rule.enabled), 'review-rule')) {
        for (const paragraph of checked) {
          const text = paragraph.text || '';
          for (const match of ruleMatches(expression, text)) {
            const local = languageAtRange(paragraph, match.index, match.index + match[0].length);
            const language = confidentLanguage(local);
            if (rule.language && language && rule.language !== language) continue;
            if (rule.custom === 'require-ab-prefix' && hasAbPrefix(text, match.index)) continue;
            matches.push({
              ...ruleFinding(rule, match, paragraph, 55),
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
      the same words; or another rule on the same words at the same place.
    */
    function repeatsFinding(item, kept) {
      const sameWords = normaliseFindingText(kept.match) === normaliseFindingText(item.match);
      if (item.ruleId && item.ruleId === kept.ruleId) {
        return hasRange(item) && hasRange(kept) ? rangesOverlap(item, kept) : sameWords;
      }
      return rangesOverlap(item, kept) && sameWords;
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
