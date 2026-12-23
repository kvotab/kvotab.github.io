/* ==========================================================================
   SKB REFERENCE CHECKER — tests: every check that is code

   For each row of CODED_CHECKS a small report that breaks it, with the words
   the page is to mark, and the same report put right, in which the check is
   to find nothing. The reports are written here as a few lines each and made
   into Word files, which the page reads as it reads any other.
   test-page.py runs this in skbref.html; each run…Tests function returns its
   failures, an empty list when it passes. The other suites make their
   reports with reportFile and checkedReport.
   ========================================================================== */
'use strict';

    /* ── A report out of a few lines ────────────────────────────────────── */

    const REPORT_W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"';
    const REPORT_MARKS = {
      i: '<w:i/>', b: '<w:b/>', u: '<w:u w:val="single"/>', '^': '<w:vertAlign w:val="superscript"/>', _: '<w:vertAlign w:val="subscript"/>',
      sv: '<w:lang w:val="sv-SE"/>', en: '<w:lang w:val="en-GB"/>', zotero: '<w:u w:val="dash"/>'
    };

    /* The bytes of a Word file with these parts, path → XML, and what Word
       finds them by: their types and relationships. */
    async function wordFileBytes(parts) {
      const names = Object.keys(parts).map(path => path.slice('word/'.length)), kind = name => name.replace(/\d*\.xml$/, '');
      const main = names.find(name => kind(name) === 'document');
      const relations = (...list) => `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map(([type, target], index) =>
        `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}"/>`).join('')}</Relationships>`;
      const zip = new JSZip();
      for (const [path, xml] of Object.entries({
        '[Content_Types].xml': `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${names.map(name =>
          `<Override PartName="/word/${name}" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${kind(name)}${name === main ? '.main' : ''}+xml"/>`).join('')}</Types>`,
        '_rels/.rels': relations(['officeDocument', `word/${main}`]),
        [`word/_rels/${main}.rels`]: relations(...names.filter(name => name !== main).map(name => [kind(name), name])),
        ...parts
      })) zip.file(path, xml);
      return zip.generateAsync({ type: 'uint8array' });
    }

    /*
      The bytes of a Word file with these lines, a paragraph each:

        # Flow              a heading Word numbers, "1 Flow"; ## Rock is "1.1 Rock"
        #! References       a heading without a number
        = Figure 1-1. Hill  a caption
        | a | b |           a row of a table; rows after each other are one table
        anything else       a paragraph

      In a line {i:…}, {b:…} and {u:…} are italic, bold and underlined, {^:…}
      and {_:…} raised and lowered, {sv:…} and {en:…} in that language,
      {field:REF x|3-1} is a field of Word's with what it shows, {zotero:…} a
      citation Zotero has yet to update, {eq:…} an equation, and {note:…} a
      footnote's mark, with the footnote's text. more:
      language is the document's, 'en' or 'sv'; header a page header's text;
      comment what a comment of Word's says; capabilities what the file can
      tell, where that is not everything.
    */
    async function reportBytes(lines, { language = 'en', header = '', comment = '' } = {}) {
      const notes = [];
      const run = (text, properties = '') => `<w:r>${properties && `<w:rPr>${properties}</w:rPr>`}<w:t xml:space="preserve">${escHtml(text)}</w:t></w:r>`;
      const runs = text => text.split(/(\{(?:[ibu^_]|sv|en|field|zotero|note|eq):[^{}]*\})/).filter(Boolean).map(piece => {
        const [, mark, inside] = piece.match(/^\{([^:]+):([^{}]*)\}$/) || [];
        if (!mark) return run(piece);
        if (mark === 'eq') return `<m:oMath><m:r><m:t>${escHtml(inside)}</m:t></m:r></m:oMath>`;
        if (mark === 'note') return `<w:r><w:footnoteReference w:id="${notes.push(inside)}"/></w:r>`;
        if (!['field', 'zotero'].includes(mark)) return run(inside, REPORT_MARKS[mark]);
        const [instruction, shown] = mark === 'zotero' ? ['ADDIN ZOTERO_ITEM CSL_CITATION', inside] : inside.split('|');
        return `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ${escHtml(instruction)} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>${run(shown, REPORT_MARKS[mark])}<w:r><w:fldChar w:fldCharType="end"/></w:r>`;
      }).join('');
      const paragraph = (text, properties = '') => `<w:p>${properties && `<w:pPr>${properties}</w:pPr>`}${runs(text)}</w:p>`;
      let body = '', rows = '';
      for (const line of [...lines, '']) {
        const row = line.startsWith('| ');
        if (row) rows += `<w:tr>${line.replace(/^\| | \|$/g, '').split(' | ').map(cell => `<w:tc>${paragraph(cell)}</w:tc>`).join('')}</w:tr>`;
        else {
          if (rows) body += `<w:tbl>${rows}</w:tbl>`;
          rows = '';
          const [, hashes, plain, title] = line.match(/^(#+)(!?) (.*)$/) || [];
          if (hashes) body += paragraph(title, `<w:pStyle w:val="Heading${hashes.length}"/>${plain && '<w:numPr><w:numId w:val="0"/></w:numPr>'}`);
          else body += line.startsWith('= ') ? paragraph(line.slice(2), '<w:pStyle w:val="Caption"/>') : paragraph(line);
        }
      }
      const levels = [0, 1, 2].map(level => `<w:lvl w:ilvl="${level}"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:pStyle w:val="Heading${level + 1}"/><w:lvlText w:val="${['%1', '%2', '%3'].slice(0, level + 1).join('.')}"/></w:lvl>`).join('');
      const style = (id, name, inside = '') => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/>${inside}</w:style>`;
      return wordFileBytes({
        'word/document.xml': `<w:document ${REPORT_W}><w:body>${body}</w:body></w:document>`,
        'word/styles.xml': `<w:styles ${REPORT_W}><w:docDefaults><w:rPrDefault><w:rPr>${REPORT_MARKS[language]}</w:rPr></w:rPrDefault></w:docDefaults>${style('Normal', 'Normal')}${[0, 1, 2].map(level =>
          style(`Heading${level + 1}`, `heading ${level + 1}`, `<w:pPr><w:numPr><w:ilvl w:val="${level}"/><w:numId w:val="1"/></w:numPr><w:outlineLvl w:val="${level}"/></w:pPr>`)).join('')}${style('Caption', 'caption')}</w:styles>`,
        'word/numbering.xml': `<w:numbering ${REPORT_W}><w:abstractNum w:abstractNumId="0">${levels}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`,
        ...(notes.length ? { 'word/footnotes.xml': `<w:footnotes ${REPORT_W}>${notes.map((text, index) => `<w:footnote w:id="${index + 1}">${paragraph(text)}</w:footnote>`).join('')}</w:footnotes>` } : {}),
        ...(header ? { 'word/header1.xml': `<w:hdr ${REPORT_W}>${paragraph(header)}</w:hdr>` } : {}),
        ...(comment ? { 'word/comments.xml': `<w:comments ${REPORT_W}><w:comment w:id="0" w:author="A">${paragraph(comment)}</w:comment></w:comments>` } : {})
      });
    }

    async function reportFile(lines, more = {}) { return new File([await reportBytes(lines, more)], more.name || 'report.docx'); }

    /* What every check finds in it, as runChecks gives it; the page keeps
       what it shows. */
    async function checkedReport(lines, more = {}) {
      const file = await reportFile(lines, more);
      const { paragraphs, auxiliaryParagraphs, bytes } = await readDocxDocument(file);
      hideProgress();
      return runChecks({ file, format: 'docx', filename: file.name, readAt: new Date(), main: paragraphs, all: [...paragraphs, ...auxiliaryParagraphs], diagnostics: null, bytes, capabilities: more.capabilities || FULL_CAPABILITIES });
    }

    /* The words a check marks in a report, by its name in CODED_CHECKS. */
    async function wordsMarked(name, lines, more = {}) {
      const { findings } = await checkedReport(lines, more);
      return findings.filter(finding => finding.ruleId === CODED_CHECKS[name].id).map(finding => finding.match);
    }

    /* ── Each check, broken and put right ───────────────────────────────── */

    /* A text and the list after it, for the checks on the list. */
    const listOf = (...entries) => ['The hill is described in the reports below.', '#! References', ...entries];
    const ZOTERO_SAYS = 'Automatic citation updates are disabled. To see the bibliography, click Refresh in the Zotero tab.';
    const ZOTERO_SAYS_IN_SWEDISH = 'Automatiska referensuppdateringar är avaktiverade. För att se källförteckningen, klicka Uppdatera i Zotero-fliken.';
    const inSwedish = { language: 'sv' }, asPdf = { capabilities: { ...FULL_CAPABILITIES, ...SkbPdf.PDF_CAPABILITIES } };

    /*
      name in CODED_CHECKS: [the lines that break it, the words marked, the
      lines put right, more for both]. A check with several rows has several
      forms. Nothing in them is true, and the authors are trees.
    */
    const CODED_CHECK_CASES = {
      noList: [
        [['The flow is slow (Alder 2004, Birch 2005).'], ['Alder 2004'], ['The flow is slow (Alder 2004).', '#! References', '{b:Birch B, 2005.} Wells in hills. Hilltown: The Survey.']],
        [['The flow is slow (Alder 2004).', '#! References'], ['References'], ['The flow is slow.', '#! References']],
        /* Zotero has yet to write it, and the check after this one says so. */
        [['The flow is slow (Alder 2004).', '#! References', 'It is on its way.'], ['References'], ['The flow is slow (Alder 2004).', '#! References', ZOTERO_SAYS]]
      ],
      zoteroNotUpdated: [
        [['The flow is slow (Alder 2004).', '#! References', ZOTERO_SAYS], [ZOTERO_SAYS], ['The flow is slow (Alder 2004).', '#! References', '{b:Alder A, 2004.} Automatic wells. Hilltown: The Survey. Read by Zotero.']],
        [[...listOf('{b:Alder A, 2004.} Brunnar i kullar. Kullstad: Verket.'), ZOTERO_SAYS_IN_SWEDISH], [ZOTERO_SAYS_IN_SWEDISH], listOf('{b:Alder A, 2004.} Brunnar i kullar. Kullstad: Verket.'), inSwedish],
        [listOf('{Bibliography}'), ['{Bibliography}'], listOf('{b:Alder A, 2004.} Bibliography. Hilltown: The Survey.')],
        [['The flow is slow {zotero:(Alder 2004)}.'], ['(Alder 2004)'], ['The flow is slow {field:ADDIN ZOTERO_ITEM CSL_CITATION|(Alder 2004)}.']]
      ],
      notListed: [
        [['The flow is slow (Alder 2004).', '#! References', '{b:Birch B, 2005.} Wells in hills. Hilltown: The Survey.'], ['Alder 2004'],
          ['The flow is slow (Birch 2005).', '#! References', '{b:Birch B, 2005.} Wells in hills. Hilltown: The Survey.']]
      ],
      citedOtherwise: [
        [['The flow is slow (Larsson 1997).', '#! References', '{b:Larson A, 1997.} Wells in hills. Hilltown: The Survey.'], ['Larsson 1997'],
          ['The flow is slow (Larson 1997).', '#! References', '{b:Larson A, 1997.} Wells in hills. Hilltown: The Survey.']]
      ],
      notCited: [
        [['The flow is slow.', '#! References', '{b:Birch B, 2005.} Wells in hills. Hilltown: The Survey.'], ['Birch B, 2005'],
          ['The flow is slow (Birch 2005).', '#! References', '{b:Birch B, 2005.} Wells in hills. Hilltown: The Survey.']]
      ],
      citedAlike: [
        [listOf('{b:Oak O, 2001.} Pumping tests. Hilltown: The Survey.', '{b:Oak O, 2001.} Water levels. Hilltown: The Survey.'), ['Oak O, 2001'],
          listOf('{b:Oak O, 2001a.} Pumping tests. Hilltown: The Survey.', '{b:Oak O, 2001b.} Water levels. Hilltown: The Survey.')]
      ],

      commaBeforeYear: [
        [['The flow is slow (Alder, 2004) and even (Birch 2005, 2007).'], ['Alder, 2004'], ['The flow is slow (Alder 2004) and even (Birch 2005, 2007).']],
        [['As others found (see for instance Alder and Birch, 2004).'], ['Alder and Birch, 2004'], ['As others found (see for instance Alder and Birch 2004).']]
      ],
      semicolon: [
        [['The flow is slow (Alder 2004; Birch 2005).'], ['(Alder 2004; Birch 2005)'], ['The flow is slow (Alder 2004, Birch 2005).']],
        [['The flow is slow (Alder 2004; Section 5).'], ['(Alder 2004; Section 5)'], ['The flow is slow (Alder 2004, Section 5).']]
      ],
      ownPart: [
        [['The flow is slow (Section 2.5, Alder et al. 2006).'], ['(Section 2.5, Alder et al. 2006)'], ['The flow is slow (see Section 2.5 and Alder et al. 2006).']],
        [['The flow is slow (Alder 2006; see Figure 3-1).'], ['(Alder 2006; see Figure 3-1)'], ['The flow is slow (see Figure 3-1 and Alder 2006).']]
      ],
      uprightEtAl: [[['As shown by Alder {i:et al.} 2002, the flow is slow.'], ['et al.'], ['As shown by Alder et al. 2002, the flow is {i:slow}.']]],
      ampersand: [
        [['The flow is slow (Alder & Birch 2004).'], ['(Alder & Birch 2004)'], ['The flow is slow (Alder and Birch 2004).']],
        [['Flödet är långsamt (Alder & Birch 2004).'], ['(Alder & Birch 2004)'], ['Flödet är långsamt (Alder och Birch 2004).'], inSwedish]
      ],
      editorSuffix: [[['The flow is slow (Alder (ed) 2004).'], ['(Alder (ed) 2004)'], ['The flow is slow (Alder 2004).']]],
      pageStop: [[['The flow is slow (Alder 2004, p. 12).'], ['p. 12'], ['The flow is slow (Alder 2004, p 12).']]],
      pageCount: [
        [['The flow is slow (Alder 2004, p 34–36).'], ['p 34–36'], ['The flow is slow (Alder 2004, pp 34–36).']],
        [['The flow is slow (Alder 2004, pp 34).'], ['pp 34'], ['The flow is slow (Alder 2004, p 34).']]
      ],
      yearOrder: [[['The flow is slow (Alder 2007, 2004).'], ['2007, 2004'], ['The flow is slow (Alder 2004, 2007).']]],
      quotationPage: [[['It is said that “the water in the hill has never moved” (Alder 2004).'], ['(Alder 2004)'], ['It is said that “the water in the hill has never moved” (Alder 2004, p 9).']]],
      swedishPage: [[['Flödet är långsamt enligt den som mätte det (Alder 2004, p 12).'], ['p 12'], ['Flödet är långsamt enligt den som mätte det (Alder 2004, s 12).'], inSwedish]],
      inParentheses: [
        [['The flow is slow, as Alder 2004 found.', '#! References', '{b:Alder A, 2004.} Wells in hills. Hilltown: The Survey.'], ['Alder 2004'],
          ['The flow is slow, as Alder (2004) found, and even (Alder 2004).', '#! References', '{b:Alder A, 2004.} Wells in hills. Hilltown: The Survey.']],
        [['The flow is slow [Alder 2004, Birch 2005].', '#! References', '{b:Alder A, 2004.} Wells in hills. Hilltown: The Survey.', '{b:Birch B, 2005.} Wells in rock. Hilltown: The Survey.'], ['Alder 2004'],
          ['The flow is slow (Alder 2004, Birch 2005).', '| Alder 2004 | slow |', '#! References', '{b:Alder A, 2004.} Wells in hills. Hilltown: The Survey.', '{b:Birch B, 2005.} Wells in rock. Hilltown: The Survey.']]
      ],
      spokenForm: [
        [['The flow is slow (A. Alder, personal communication).'], ['(A. Alder, personal communication)'], ['The flow is slow (Alder A 1999, personal communication).']],
        [['Flödet är långsamt (Alder A 1999, personal communication).'], ['(Alder A 1999, personal communication)'], ['Flödet är långsamt (Alder A 1999, personligt meddelande).'], inSwedish]
      ],
      undatedForm: [
        [['The flow is slow (Alder, n.d.).', '#! References', '{b:Alder A, n.d.} Wells in hills. Hilltown: The Survey.'], ['Alder, n.d.', 'n.d.'],
          ['The flow is slow (Alder, n d).', '#! References', '{b:Alder A, n d.} Wells in hills. Hilltown: The Survey.']],
        [['Flödet är långsamt (Alder, n d).'], ['Alder, n d'], ['Flödet är långsamt (Alder, u å).'], inSwedish]
      ],

      brokenField: [[['The flow is in Error! Reference source not found. below.'], ['Error! Reference source not found.'], ['The flow is in the section below.']]],
      noTarget: [
        [['# Hill', 'The hill is old.', 'It is also low.', 'See Figure 1-1 and Figure 1-9.', '= Figure 1-1. The hill.'], ['Figure 1-9'], ['# Hill', 'The hill is old.', 'It is also low.', 'See Figure 1-1, and Figure 1-9 (Alder 2004).', '= Figure 1-1. The hill.']],
        [['# Hill', 'See Sections 2.1, 3.1 and 3.4.', '# Water', '## Flow', 'It is slow.', '# Rock', '## Seams', 'There are two.', '## Age', 'It is old.'], ['Sections 2.1, 3.1 and 3.4'],
          ['# Hill', 'See Sections 2.1, 3.1 and 3.2.', '# Water', '## Flow', 'It is slow.', '# Rock', '## Seams', 'There are two.', '## Age', 'It is old.']]
      ],
      neverMentioned: [[['See Figure 1-1.', '= Figure 1-1. The hill.', '= Figure 1-2. The brook.'], ['Figure 1-2'], ['See Figures 1-1 and 1-2.', '= Figure 1-1. The hill.', '= Figure 1-2. The brook.']]],
      numberTwice: [[['See Table 1-1.', '= Table 1-1. The holes.', '= Table 1-1. The wells.'], ['Table 1-1'], ['See Table 1-1.', '= Table 1-1. The holes.', '= Table 1-1. The holes, continued.']]],
      numberSkipped: [[['See Table 1-1 and Table 1-3.', '= Table 1-1. The holes.', '= Table 1-3. The wells.'], ['Table 1-3'], ['See Table 1-1 and Table 1-2.', '= Table 1-1. The holes.', '= Table 1-2. The wells.']]],
      typedNumber: [[['See {field:REF a|Figure 1-1}, {field:REF b|Figure 1-2} and Figure 1-3.', '= Figure 1-1. The hill.', '= Figure 1-2. The brook.', '= Figure 1-3. The well.'], ['Figure 1-3'],
        ['See {field:REF a|Figure 1-1}, {field:REF b|Figure 1-2} and {field:REF c|Figure 1-3}.', '= Figure 1-1. The hill.', '= Figure 1-2. The brook.', '= Figure 1-3. The well.']]],

      adjacentElements: [
        [['The hill is in Figures 1.1–1.2.'], ['Figures 1.1–1.2'], ['The hill is in Figures 1.1 and 1.2, and in Figure 1-2.']],
        [['Kullen finns i figur 1.1–1.2.'], ['figur 1.1–1.2'], ['Kullen finns i figur 1.1 och 1.2.'], inSwedish]
      ],
      rangeHyphen: [
        [['The samples 2-5 were lost in 2010-2012 at 5-10 m.'], ['2-5', '2010-2012', '5-10'], ['The samples 2–5 were lost in 2010–2012 at 5–10 m, see Table 2-5 and TR-10-12.']],
        [['The ion Th(CO3)5-6 is stable, as is hole #2-5.', 'About 3-4 of them were lost.'], ['3-4'], ['The ion Th(CO3)5-6 is stable, as is hole #2-5.', 'About 3–4 of them were lost.']]
      ],
      exponentNotRaised: [[['The flow is 2.4 × 10-5 of it, or 10^-6 at least.'], ['10-5', '10^-6'], ['The flow is 2.4 × 10{^:−5} of it, or 10{^:−6} at least.']]],
      numeralFirst: [[['The hill was drilled. 30 holes were made.'], ['30 holes'], ['The hill was drilled. Thirty holes were made, see Fig. 3 below.']]],
      italicSymbol: [[['The flow is Q/A, where Q is the volume.'], ['where Q is'], ['The flow is Q/A, where {i:Q} is the volume.']]],
      operatorSpaces: [[['The flow was read at T=293 and 2+3=5 times.'], ['T=293', '2+3=5'], ['The flow was read at T = 293 and 2 + 3 = 5 times.']]],
      coefficient: [[['It reacts as Fe + 2 HCl → FeCl2 + H2.'], ['2'], ['It reacts as Fe + 2HCl → FeCl2 + H2.']]],
      atomCount: [[['The acid is H2SO4 in SFR1 and TR-10-53.'], ['H2SO4'], ['The acid is H{_:2}SO{_:4} in SFR1 and TR-10-53.']]],
      massNumber: [[['The water holds 37Cl and is shown in panel 3B.'], ['37Cl'], ['The water holds {^:37}Cl and is shown in panel 3B.']]],
      subtractionHyphen: [[['The difference 7-4 is small.'], ['7-4'], ['The difference 7 − 4 is small.']]],
      exponentHyphen: [[['The speed is 3 m s{^:-1} at most, or 3 m {^:-2} in all.'], ['s-1', '-2'], ['The speed is 3 m s{^:−1} at most, of {^:134-137}Cs too.']]],

      loneParenthesis: [
        [['The water (salt at depth is old.'], ['(salt'], ['The water (salt at depth) is old.']],
        [['The water (salt at depth)) is old.', '| Depth (m | 5 |'], ['depth))', '(m'], ['a) The well (A) is deep, b) dry.', '*) Dry.', '2.1) Deep.', 'Left) The well. Right) The hill.', '| Depth (m) | 5 |']],
        [['It is between [0, x1) and x2).', 'It is within (0, x1.'], ['x2)', '(0'], ['It is between [0, x1) and x2.', 'It is within (0, x1].']],
        /* Two that have nothing to do with each other. */
        [['The water (salt at depth is old.', 'It is slow (or not)) there.'], ['(salt', 'not))'], ['The water (salt at depth) is old.', 'It is slow (or not) there.']],
        /* Closed further on, or by an equation. */
        [['The well (see {eq:q = f(x)} is slow', 'Hill', 'Hill', 'Hill', 'Hill', 'Hill', 'It is slow).'], ['(see', 'slow)'], ['run(well,', '...', 'depth);', 'The well (see {eq:q = f(x)}) is slow (as is {eq:p = 2)}.']],
        [listOf('{b:Alder A, 2001.} Wells (in hills. Hilltown: The Survey.'), ['(in'], listOf('{b:Alder A, 2001.} Wells (in hills). Hilltown: The Survey.')],
        [['The water (salt at depth'], [], ['is old).'], asPdf]
      ],
      headingStop: [[['# The water.', 'It is slow.'], ['The water.'], ['# The water', 'It is slow.', '# Where is it?']]],
      headingLong: [[['# The water in the old hill', 'It is slow.'], ['The water in the old hill'], ['# The water in the hill', 'It is slow.']]],
      underline: [
        [['The water {u:never} moves.'], ['never'], ['The water {i:never} moves.']],
        /* As long as this, or the two rules' words are the same and make one finding. */
        [['The water {u:never} moves {zotero:(Alder 2004, Birch and Elm 2005, Zorn et al. 2003, Cedar and Dogwood 2006)}.'], ['never'], ['The water {i:never} moves {zotero:(Alder 2004, Birch and Elm 2005, Zorn et al. 2003, Cedar and Dogwood 2006)}.']]
      ],
      captionStop: [[['See Figure 1-1.', '= Figure 1-1. The hill from the south'], ['The hill from the south'], ['See Figure 1-1.', '= Figure 1-1. The hill from the south.']]],
      uprightLatin: [[['The flow was read {i:in situ} there.'], ['in situ'], ['The flow was read in situ {i:there}.', '{i:The caption says in situ.}']]],

      boldNowhere: [[listOf('Alder A, 2001. Wells. Hilltown: The Survey.', 'Birch B, 2002. Wells. Hilltown: The Survey.', 'Cedar C, 2003. Wells. Hilltown: The Survey.', 'Elm E, 2004. Wells. Hilltown: The Survey.'), ['Alder A, 2001.'],
        listOf('{b:Alder A, 2001.} Wells. Hilltown: The Survey.', '{b:Birch B, 2002.} Wells. Hilltown: The Survey.', '{b:Cedar C, 2003.} Wells. Hilltown: The Survey.', '{b:Elm E, 2004.} Wells. Hilltown: The Survey.')]],
      boldStop: [[listOf('{b:Alder A, 2001}. Wells in hills. Hilltown: The Survey.', '{b:Birch B, 2002.} Wells. Hilltown: The Survey.'), ['Alder A, 2001.'], listOf('{b:Alder A, 2001.} Wells in hills. Hilltown: The Survey.', '{b:Birch B, 2002.} Wells. Hilltown: The Survey.')]],
      boldHeading: [[listOf('{b:Alder A}, 2001. Wells in hills. Hilltown: The Survey.', '{b:Birch B, 2002.} Wells. Hilltown: The Survey.'), ['Alder A, 2001.'], listOf('{b:Alder A, 2001.} Wells in hills. Hilltown: The Survey.', '{b:Birch B, 2002.} Wells. Hilltown: The Survey.')]],
      pageLabel: [[listOf('{b:Alder A, 2001.} Wells. In Birch B (ed). Hills. Hilltown: The Survey, pp 3–9.'), ['pp 3–9'], listOf('{b:Alder A, 2001.} Wells. In Birch B (ed). Hills. Hilltown: The Survey, 3–9.')]],
      pageHyphen: [[listOf('{b:Alder A, 2001.} Wells. Journal of Hills 12, 101-118.'), ['101-118'], listOf('{b:Alder A, 2001.} Wells. Journal of Hills 12, 101–118.', '{b:Birch B, 2002.} Rock. Geneva: ISO. (ISO 11005-1)')]],
      editorMark: [
        [listOf('{b:Alder A (Ed.), 2001.} Wells in hills. Hilltown: The Survey.'), ['(Ed.)'], listOf('{b:Alder A (ed), 2001.} Wells in hills. Hilltown: The Survey.')],
        [['Kullen beskrivs i rapporterna nedan, som alla är påhittade.', '#! Referenser', '{b:Alder A (red.), 2001.} Brunnar i kullar. Kullstad: Verket.'], ['(red.)'],
          ['Kullen beskrivs i rapporterna nedan, som alla är påhittade.', '#! Referenser', '{b:Alder A (red), 2001.} Brunnar i kullar. Kullstad: Verket.'], inSwedish]
      ],
      edition: [[listOf('{b:Alder A, 2001.} Wells in hills. 2nd edition. Hilltown: The Survey.'), ['2nd edition'], listOf('{b:Alder A, 2001.} Wells in hills. 2nd ed. Hilltown: The Survey.')]],
      raisedOrdinal: [[listOf('{b:Alder A, 2001.} Wells in hills. 4{^:th} ed. Hilltown: The Survey.'), ['4th ed'], listOf('{b:Alder A, 2001.} Wells in hills. 4th ed. Hilltown: The Survey.')]],
      languageNote: [[listOf('{b:Alder A, 2001.} Brunnar. Hilltown: The Survey. (In Swedish)'), ['(In Swedish)'], listOf('{b:Alder A, 2001.} Brunnar. Hilltown: The Survey. (In Swedish.)')]],
      etAlInList: [[listOf('{b:Alder A, Birch B, et al., 2001.} Wells in hills. Hilltown: The Survey.'), ['et al.'], listOf('{b:Alder A, Birch B, Cedar C, 2001.} Wells in hills. Hilltown: The Survey.')]],
      authorsJoined: [
        [listOf('{b:Alder A & Birch B, 2001.} Wells in hills. Hilltown: The Survey.'), ['A & Birch'], listOf('{b:Alder A, Birch B, 2001.} Wells in hills. Hilltown: The Survey.', '{b:Board of Rock and Water, 2002.} Wells. Hilltown: The Board.')],
        [listOf('{b:Alder A, Birch B, and Cedar C, 2001.} Wells in hills. Hilltown: The Survey.'), ['B, and Cedar C'], listOf('{b:Alder A, Birch B, Cedar C, 2001.} Wells in hills. Hilltown: The Survey.')]
      ],
      initials: [
        [listOf('{b:Alder, A., 2001.} Wells in hills. Hilltown: The Survey.'), ['Alder, A.'], listOf('{b:Alder A, 2001.} Wells in hills. Hilltown: The Survey.')],
        [listOf('{b:Alder A. B., 2001.} Wells in hills. Hilltown: The Survey.'), ['Alder A. B.'], listOf('{b:Alder A B, 2001.} Wells in hills. Hilltown: The Survey.')],
        [listOf('{b:A.-B. Alder, 2001.} Wells in hills. Hilltown: The Survey.'), ['A.-B. Alder'], listOf('{b:Alder A-B, 2001.} Wells in hills. Hilltown: The Survey.')]
      ],
      noYear: [[listOf('{b:Alder A, 2001.} Wells in hills. Hilltown: The Survey.', '', 'Birch B. Wells in rock. Hilltown: The Survey.'), ['Birch B. Wells in rock. Hilltown: The Survey.'], listOf('{b:Alder A, 2001.} Wells in hills. Hilltown: The Survey.', '', '{b:Birch B, 2002.} Wells in rock. Hilltown: The Survey.')]],
      yearForm: [
        [listOf('{b:Alder A (2001).} Wells in hills. Hilltown: The Survey.'), ['Alder A (2001)'], listOf('{b:Alder A, 2001.} Wells in hills. Hilltown: The Survey.')],
        [listOf('{b:Alder A. 2001.} Wells in hills. Hilltown: The Survey.'), ['Alder A. 2001'], listOf('{b:Alder A, 2001.} Wells in hills. Hilltown: The Survey.')]
      ],
      yearStop: [[listOf('{b:Alder A, 2001} Wells in hills. Hilltown: The Survey.'), ['Alder A, 2001'], listOf('{b:Alder A, 2001.} Wells in hills. Hilltown: The Survey.')]],
      tooShort: [[listOf('{b:Alder A, 2001.} Wells.'), ['Alder A, 2001. Wells.'], listOf('{b:Alder A, 2001.} Wells in hills. Hilltown: The Survey.')]],
      spokenSource: [[listOf('{b:Alder A, 2001.} The brook, personal communication, Hilltown.'), ['personal communication'], listOf('{b:Alder A, 2001.} The brook in the valley. Hilltown: The Survey.')]],
      publisher: [[listOf('{b:Alder A, 2001.} Wells in hills. SKB TR-01-99.'), ['SKB TR-01-99'], listOf('{b:Alder A, 2001.} Wells in hills. SKB TR-01-99, Svensk Kärnbränslehantering AB.')]],
      skbdocVersion: [[listOf('{b:SKBdoc 1234567.} Wells in hills. Svensk Kärnbränslehantering AB.'), ['SKBdoc 1234567'], listOf('{b:SKBdoc 1234567 ver 1.0.} Wells in hills. Svensk Kärnbränslehantering AB.')]],
      skbPlace: [[listOf('{b:Alder A, 2001.} Wells in hills. SKB TR-01-99, Svensk Kärnbränslehantering AB, Stockholm.'), [', Stockholm.'], listOf('{b:Alder A, 2001.} Wells in hills. SKB TR-01-99, Svensk Kärnbränslehantering AB.')]],
      issueNumber: [[listOf('{b:Alder A, 2001.} Wells. Journal of Hills 12 (3), 101–118.'), ['12 (3), 101'], listOf('{b:Alder A, 2001.} Wells. Journal of Hills 12, 101–118.')]],
      volumeWord: [[listOf('{b:Alder A, 2001.} Wells. Journal of Hills vol 12, 101–118.'), ['vol 12, 101–118'], listOf('{b:Alder A, 2001.} Wells. Journal of Hills 12, 101–118.')]],
      volumeComma: [[listOf('{b:Alder A, 2001.} Wells. Journal of Hills, 12, 101–118.'), ['s, 12, 101–118'], listOf('{b:Alder A, 2001.} Wells. Journal of Hills 12, 101–118.')]],
      journalAbbreviated: [[listOf('{b:Alder A, 2001.} Wells in hills. J. Hill Eng. 12, 101–118.'), ['J. Hill Eng.'], listOf('{b:Alder A, 2001.} Wells in hills. Journal of Hill Engineering 12, 101–118.')]],
      doiForm: [
        [listOf('{b:Alder A, 2001.} Wells. Journal of Hills 12, 101–118. doi:10.1000/hill'), ['doi:10.1000/hill'], listOf('{b:Alder A, 2001.} Wells. Journal of Hills 12, 101–118. https://doi.org/10.1000/hill')],
        [listOf('{b:Alder A, 2001.} Wells. Journal of Hills 12, 101–118. http://dx.doi.org/10.1000/hill'), ['http://dx.doi.org/10.1000/hill'], listOf('{b:Alder A, 2001.} Wells. Journal of Hills 12, 101–118. https://doi.org/10.1000/hill')]
      ],
      volumeStop: [[listOf('{b:Alder A, 2001.} Hills of the world. Vol. 2. Hilltown: The Survey.'), ['Vol. 2'], listOf('{b:Alder A, 2001.} Hills of the world. Vol 2. Hilltown: The Survey.')]],
      webAddress: [[listOf('{b:Alder A, 2001.} Wells in hills. https://example.org/wells [3 May 2002].'), ['https://example.org/wells'], listOf('{b:Alder A, 2001.} Wells in hills. Available at: https://example.org/wells [3 May 2002].')]],
      accessDate: [[listOf('{b:Alder A, 2001.} Wells in hills. Available at: https://example.org/wells'), ['https://example.org/wells'], listOf('{b:Alder A, 2001.} Wells in hills. Available at: https://example.org/wells [3 May 2002].')]],
      addressOnly: [[listOf('{b:Alder A, 2001.} Wells in hills. Hilltown: The Survey.', '', 'https://example.org/wells in 2002'), ['https://example.org/wells'], listOf('{b:Alder A, 2001.} Wells in hills. Available at: https://example.org/wells [3 May 2002].')]],
      order: [
        [listOf('{b:Alder A, 2001.} Wells. Hilltown: The Survey.', '{b:Elm E, 2002.} Wells. Hilltown: The Survey.', '{b:Maple M, 2003.} Wells. Hilltown: The Survey.', '{b:Birch B, 2004.} Wells. Hilltown: The Survey.', '{b:Oak O, 2005.} Wells. Hilltown: The Survey.'), ['Birch B, 2004'],
          listOf('{b:Alder A, 2001.} Wells. Hilltown: The Survey.', '{b:Birch B, 2004.} Wells. Hilltown: The Survey.', '{b:Elm E, 2002.} Wells. Hilltown: The Survey.', '{b:Maple M, 2003.} Wells. Hilltown: The Survey.', '{b:Oak O, 2005.} Wells. Hilltown: The Survey.')],
        [listOf('{b:Alder A, Cedar C, 2001.} Wells. Hilltown: The Survey.', '{b:Alder A, 2005.} Wells. Hilltown: The Survey.', '{b:Alder A, Birch B, Elm E, 1999.} Wells. Hilltown: The Survey.'), ['Alder A, Cedar C, 2001'],
          listOf('{b:Alder A, 2005.} Wells. Hilltown: The Survey.', '{b:Alder A, Cedar C, 2001.} Wells. Hilltown: The Survey.', '{b:Alder A, Birch B, Elm E, 1999.} Wells. Hilltown: The Survey.')]
      ],
      yearLetters: [
        [listOf('{b:Oak O, 2001a.} Pumping tests. Hilltown: The Survey.', '{b:Oak O, 2001.} Water levels. Hilltown: The Survey.'), ['Oak O, 2001'], listOf('{b:Oak O, 2001a.} Pumping tests. Hilltown: The Survey.', '{b:Oak O, 2001b.} Water levels. Hilltown: The Survey.')],
        [listOf('{b:Oak O, 2001a.} Pumping tests. Hilltown: The Survey.', '{b:Oak O, 2001c.} Water levels. Hilltown: The Survey.'), ['Oak O, 2001a'], listOf('{b:Oak O, 2001a.} Pumping tests. Hilltown: The Survey.', '{b:Oak O, 2001b.} Water levels. Hilltown: The Survey.')]
      ],
      letterOrder: [
        [listOf('{b:Oak O, 2001a.} Water levels. Hilltown: The Survey.', '{b:Oak O, 2001b.} Pumping tests. Hilltown: The Survey.'), ['Oak O, 2001b'], listOf('{b:Oak O, 2001a.} Pumping tests. Hilltown: The Survey.', '{b:Oak O, 2001b.} Water levels. Hilltown: The Survey.')],
        [listOf('Oak O (2001a). Water levels. Hilltown: The Survey.', 'Oak O (2001b). Pumping tests. Hilltown: The Survey.'), ['Oak O (2001b)'], listOf('Oak O (2001a). Pumping tests. Hilltown: The Survey.', 'Oak O (2001b). Water levels. Hilltown: The Survey.')]
      ],
      skbNotice: [[listOf('{b:Alder A, 2001.} Wells in hills. SKB TR-01-99, Svensk Kärnbränslehantering AB.'), ['Reference-list introduction'],
        listOf('SKB’s (Svensk Kärnbränslehantering AB) publications can be found at www.skb.com/publications.', '{b:Alder A, 2001.} Wells in hills. SKB TR-01-99, Svensk Kärnbränslehantering AB.')]],
      skbdocNotice: [[listOf('{b:SKBdoc 1234567 ver 1.0.} Wells in hills. Svensk Kärnbränslehantering AB.'), ['Reference-list introduction'],
        listOf('SKBdoc documents will be submitted upon request to document@skb.se.', '{b:SKBdoc 1234567 ver 1.0.} Wells in hills. Svensk Kärnbränslehantering AB.')]],
      numberGap: [[['It is slow [1, 3].', '#! References', '[1] Alder A, 2001. Wells in hills. Hilltown: The Survey.', '[3] Birch B, 2002. Wells in rock. Hilltown: The Survey.'], ['Birch B, 2002'],
        ['It is slow [1, 2].', '#! References', '[1] Alder A, 2001. Wells in hills. Hilltown: The Survey.', '[2] Birch B, 2002. Wells in rock. Hilltown: The Survey.']]],
      swedishForm: [[['Kullen beskrivs i rapporterna nedan, som alla är påhittade.', '#! Referenser', '{b:Alder A (ed), 2001.} Brunnar i kullar. 2nd ed. Kullstad: Verket. Available at: https://example.org/w [3 maj 2002].'], ['(ed)', '2nd ed', 'Available at:'],
        ['Kullen beskrivs i rapporterna nedan, som alla är påhittade.', '#! Referenser', '{b:Alder A (red), 2001.} Brunnar i kullar. 2. uppl. Kullstad: Verket. Tillgänglig: https://example.org/w [3 maj 2002].'], inSwedish]],
      finalStop: [[listOf('{b:Alder A, 2001.} Wells in hills. Hilltown: The Survey'), ['2001. Wells in hills. Hilltown: The Survey'], listOf('{b:Alder A, 2001.} Wells in hills. Hilltown: The Survey.', '{b:Birch B, 2002.} Rock. Journal of Hills 12, 1–9. https://doi.org/10.1000/hill')]],
      linkStop: [[listOf('{b:Alder A, 2001.} Wells. Journal of Hills 12, 101–118. https://doi.org/10.1000/hill.'), ['12, 101–118. https://doi.org/10.1000/hill.'], listOf('{b:Alder A, 2001.} Wells. Journal of Hills 12, 101–118. https://doi.org/10.1000/hill')]]
    };

    async function runCodedCheckTests() {
      const failures = [];
      for (const name of Object.keys(CODED_CHECKS)) if (!CODED_CHECK_CASES[name]) failures.push(`No report breaks the check ${name}`);
      for (const [name, cases] of Object.entries(CODED_CHECK_CASES)) {
        if (!CODED_CHECKS[name]) { failures.push(`There is no check called ${name}`); continue; }
        for (const [broken, want, right, more] of cases) {
          const got = await wordsMarked(name, broken, more);
          if (JSON.stringify(got) !== JSON.stringify(want)) failures.push(`${name} marked ${JSON.stringify(got)} in ${JSON.stringify(broken.join(' / ')).slice(0, 160)}, not ${JSON.stringify(want)}`);
          const left = await wordsMarked(name, right, more);
          if (left.length) failures.push(`${name} marked ${JSON.stringify(left)} in the report put right, ${JSON.stringify(right.join(' / ')).slice(0, 160)}`);
        }
      }
      return failures;
    }

    /* ── Each rule that is a pattern, broken and put right ──────────────── */

    /*
      A rule's id, a line that breaks it with the words it marks between « and
      », the line put right, more of the paragraph. The rules that a line of
      the guides in suite-rules.js breaks are not here again.
    */
    const PATTERN_RULE_LINES = [
      ['technical-scientific-notation-e-table', '«2.4E-05»', '2.4 × 10⁻⁵', { isInTable: true }],
      ['official-technical-divide-a-number-of-five-digits-or-more-into-groups-of-thre', 'The hill has «28000» trees.', 'The hill has 28 000 trees and 2800 wells, see document 28000 and the like.'],
      ['official-technical-do-not-combine-from-or-between-with-a-dash-range-use-from', 'It took «from 5–10» days.', 'It took from 5 to 10 days, or 5–10.'],
      ['official-technical-use-the-multiplication-sign-not-the-letter-x-in-scientific', 'The flow is «3 x 10^5» at most.', 'The flow is 3 × 10⁵ at most.'],
      ['official-technical-use-to-not-an-en-dash-when-a-value-in-a-range-is-negative', 'It was «−5–10» °C there.', 'It was −5 to 10 °C there, and later 5–10 °C.'],
      ['official-technical-use-a-point-as-the-decimal-separator-in-english-text-a-com', 'The well is «2,5» m deep.', 'The well is 2.5 m deep and 2,500 years old.'],
      ['official-technical-write-a-number-and-a-unit-symbol-with-a-space-also-before', 'It carries a «5-kg» stone.', 'It carries a 5 kg stone.'],
      ['official-technical-use-the-unit-name-not-the-unit-symbol-when-the-unit-is-not', 'It is «a few cm» thick.', 'It is a few centimetres thick, or 5 cm.'],
      ['official-technical-no-unit-expression-may-contain-more-than-one-solidus-use-n', 'The rate is 3 «mg/m2/s» there.', 'The rate is 3 mg/m2 there.'],
      ['official-technical-use-the-half-high-dot-or-the-multiplication-sign-not-a-bul', 'It is «3 • 4» m.', 'It is 3 × 4 m.'],
      ['official-technical-use-the-degree-sign-in-c-not-the-letter-o-or-the-digit-0', 'It was «5 oC» there.', 'It was 5 °C there.'],
      ['official-technical-use-for-a-diameter-and-for-the-greek-letter-is-the-empty-s', 'The hole has «∅» 76 mm.', 'The hole has ⌀ 76 mm.'],
      ['official-technical-write-a-negative-number-with-the-minus-sign-not-with-a-hyp', 'It was «-5» °C there.', 'It was −5 °C there, in hole 2-5.'],
      ['official-technical-surround-the-half-high-dot-with-spaces-in-water-of-crystal', 'They used «CuSO4∙5H2O» there.', 'They used CuSO4 ∙ 5H2O there.'],
      ['official-technical-iupac-spelling-is-used-for-this-element-write-caesium', 'The «cesium» is gone.', 'The caesium is gone.'],
      ['official-technical-iupac-spelling-is-used-for-this-element-write-aluminium', 'The «aluminum» is gone.', 'The aluminium is gone.'],
      ['official-technical-the-element-is-phosphorus-phosphorous-is-the-adjective-che', 'The «phosphorous content» is low.', 'The phosphorus content is low.'],
      ['official-technical-american-spelling-british-english-prefers-ise-and-isation', 'They «realized» that it is slow.', 'They realised that it is slow.'],
      ['official-technical-american-spelling-british-english-writes-ogue-analogue-cat', 'A natural «analog» was studied.', 'A natural analogue was studied.'],
      ['official-technical-american-spelling-british-english-writes-ence-defence-offe', 'The «defense» of the hill.', 'The defence of the hill.'],
      ['official-technical-american-spelling-british-english-keeps-ae-or-oe-archaeolo', 'The «archeology» of the hill.', 'The archaeology of the hill.'],
      ['official-technical-american-spelling-british-english-doubles-the-final-l-mode', 'The «modeling» of the hill.', 'The modelling of the hill.'],
      ['official-technical-american-spelling-british-english-keeps-the-silent-e-agein', 'The «aging» of the hill.', 'The ageing of the hill.'],
      ['official-technical-american-spelling-british-english-writes-mould-grey-artefa', 'The «gray» stone is old.', 'The grey stone is old.'],
      ['official-technical-do-not-begin-a-sentence-with-e-g-or-i-e-spell-out-for-exam', '«E.g.» the old well is dry.', 'For example, the old well is dry.'],
      ['official-technical-in-british-english-do-not-place-a-comma-directly-after-e-g', 'Some wells, «e.g.,» the old one, are dry.', 'Some wells, e.g. the old one, are dry.'],
      ['official-technical-in-british-english-do-not-place-a-comma-directly-after-i-e', 'One well, «i.e.,» the old one, is dry.', 'One well, i.e. the old one, is dry.'],
      ['official-technical-put-a-comma-a-dash-or-a-parenthesis-before-e-g-i-e-and-cf', 'Some wells «e.g.» the old one are dry.', 'Some wells, e.g. the old one, are dry, see e.g. the map.'],
      ['official-technical-do-not-use-etc-in-a-list-introduced-by-e-g', 'Some wells, «e.g. the old, the new, etc.» are dry.', 'Some wells, e.g. the old and the new, are dry.'],
      ['official-technical-do-not-use-etc-in-a-list-introduced-by-i-e', 'Some wells, «i.e. the old, the new, etc.» are dry.', 'Some wells, i.e. the old and the new, are dry.'],
      ['official-technical-the-abbreviation-etc-must-end-with-a-period-and-should-be', 'The wells, the brooks, «etc» are dry.', 'The wells, the brooks, etc. are dry.'],
      ['official-technical-a-numbered-figure-table-chapter-section-or-appendix-starts', 'It is shown in «figure 3-1» below.', 'It is shown in Figure 3-1 below, a figure of the hill.'],
      ['official-technical-avoid-and-or-rewrite-with-or-both-or-another-unambiguous-c', 'It has wells «and/or» brooks.', 'It has wells or brooks or both.'],
      ['official-technical-avoid-contracted-forms-in-scientific-text', 'The water «doesn’t» move.', 'The water does not move.'],
      ['official-technical-in-swedish-write-the-genitive-with-colon-and-s-for-example', 'Här står «SKB’s» brunn.', 'Här står SKB:s brunn.', { language: 'sv' }],
      ['official-technical-write-i-dag-as-two-words', 'Brunnen är torr «idag».', 'Brunnen är torr i dag.', { language: 'sv' }],
      ['official-technical-write-i-stallet-as-two-words', 'Det finns en bäck «istället».', 'Det finns en bäck i stället.', { language: 'sv' }],
      ['official-technical-skb-recommends-ska-rather-than-skall', 'Brunnen «skall» grävas.', 'Brunnen ska grävas.', { language: 'sv' }],
      ['official-technical-use-tidsplan-rather-than-tidplan', 'Se vår «tidplan» för brunnen.', 'Se vår tidsplan för brunnen.', { language: 'sv' }],
      ['official-technical-use-webbplats-rather-than-hemsida', 'Den finns på vår «hemsida» nu.', 'Den finns på vår webbplats nu.', { language: 'sv' }],
      ['official-technical-use-mejl-or-e-post-rather-than-mail', 'Skicka ett «mail» om brunnen.', 'Skicka ett mejl om brunnen.', { language: 'sv' }],
      ['official-technical-use-anvant-karnbransle', 'Här finns inget «utbränt kärnbränsle».', 'Här finns inget använt kärnbränsle.', { language: 'sv' }],
      ['official-technical-use-skipschakt', 'Kullen har ett «skippschakt».', 'Kullen har ett skipschakt.', { language: 'sv' }],
      ['official-technical-use-pressmeddelande', 'Se vår «pressrelease» om brunnen.', 'Se vårt pressmeddelande om brunnen.', { language: 'sv' }],
      ['official-technical-in-english-running-text-write-numbered-references-as-figur', 'It is shown in «figur 3» below.', 'It is shown in Figure 3 below.'],
      ['official-technical-the-facility-name-is-written-clab', 'The fuel is in «CLAB» now.', 'The fuel is in Clab now.'],
      ['official-technical-in-legal-contexts-the-owner-s-name-is-okg-aktiebolag-not-o', 'The owner is «OKG AB» there.', 'The owner is OKG Aktiebolag there.'],
      ['official-technical-write-a-date-in-running-text-in-words-for-example-23-april', 'The well was dug on «2020-04-23» by hand.', 'The well was dug on 23 April 2020 by hand.'],
      ['citation-citation-use-et-al-rather-than-et-al', 'It is slow, as «Alder et.al. (2004)» found.', 'It is slow, as Alder et al. (2004) found.'],
      ['citation-citation-remove-the-period-after-et-write-et-al', 'It is slow, as «Alder et. al. (2004)» found.', 'It is slow, as Alder et al. (2004) found.'],
      ['citation-citation-add-a-period-after-al-write-et-al', 'It is slow, as «Alder et al (2004)» found.', 'It is slow, as Alder et al. (2004) found.'],
      ['citation-citation-possible-stray-comma-between-the-author-name-and-the-paren', 'It is slow, as «Alder, (2004)» found.', 'It is slow, as Alder (2004) found.'],
      ['citation-citation-in-narrative-text-use-and-rather-than-between-two-authors', 'It is slow, as «Alder & Birch (2004)» found.', 'It is slow, as Alder and Birch (2004) found.'],
      ['citation-citation-possible-unnecessary-comma-before-and-in-a-two-author-narr', 'It is slow, as «Alder, and Birch (2004)» found.', 'It is slow, as Alder and Birch (2004) found.'],
      ['citation-citation-a-hyphen-appears-to-be-missing-between-the-report-series-a', 'It is slow, see «SKB TR 04-99» on it.', 'It is slow, see SKB TR-04-99 on it.'],
      ['citation-citation-the-skb-report-number-contains-suspicious-whitespace-aroun', 'It is slow, see «SKB TR-04 -99» on it.', 'It is slow, see SKB TR-04-99 on it.']
    ];

    function runPatternRuleTests() {
      const failures = [], broken = new Set();
      const rules = [...OFFICIAL_SKB_TEXT_RULES, ...POTENTIAL_INVALID_CITATION_RULES].filter(rule => rule.enabled !== false);
      const foundIn = (text, more = {}) => {
        const { language = 'en' } = more;
        const paragraph = { index: 0, localIndex: 0, text, style: '', section: '', sourcePart: 'word/document.xml', languageConfidence: 1, languageRanges: [], formatSpans: [], isInTable: false, ...more, language };
        return [...findOfficialSkbTextIssues([paragraph], { language, confidence: 1 }), ...findPotentialInvalidCitations([paragraph])];
      };
      for (const [id, line, right, more] of PATTERN_RULE_LINES) {
        const words = text => foundIn(text, more).filter(issue => issue.ruleId === id).map(issue => issue.match);
        const marked = words(line.replace(/[«»]/g, '')), want = line.match(/«([^»]*)»/)[1];
        if (marked.join('|') !== want) failures.push(`${id} marked ${JSON.stringify(marked)} in ${line}`);
        else broken.add(id);
        if (words(right).length) failures.push(`${id} marked ${JSON.stringify(words(right))} in the line put right, ${right}`);
      }
      for (const { text, lang, style } of GUIDE_FIXTURE_CASES) for (const { ruleId } of foundIn(text, { language: lang || 'en', style: style || '' })) broken.add(ruleId);
      for (const rule of rules) if (!broken.has(rule.id)) failures.push(`No line breaks the rule ${rule.id}`);
      return failures;
    }
