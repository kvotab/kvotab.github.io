/* ==========================================================================
   SKB REFERENCE CHECKER — tests: what is read

   Which files are read and what is said of the others, and which pages of a
   PDF are worked out in full; and how a paragraph's fields, the entries of a
   reference list, the citations of a text, the list itself and the mentions of
   figures and sections are read: each a table of texts with what is to be read
   in them. The reports are made by suite-checks.js, which is loaded before
   this. test-page.py runs this in skbref.html; each run…Tests function returns
   its failures, an empty list when it passes.
   ========================================================================== */
'use strict';

    const textParagraph = (text, index = 0) => ({ index, localIndex: index, text, style: '', sourcePart: 'word/document.xml', fields: [], formatSpans: [], languageRanges: [], language: 'en', languageConfidence: 1 });
    const differences = (what, cases, read) => cases.flatMap(([text, want, ...more]) => {
      const got = read(text, ...more);
      return JSON.stringify(got) === JSON.stringify(want) ? [] : [`${what} in ${JSON.stringify(text)}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`];
    });

    /* ── The file ───────────────────────────────────────────────────────── */

    /* A Word file with its parts, as path → XML, and one with them changed. */
    async function partsOf(bytes) {
      const zip = await JSZip.loadAsync(bytes), paths = Object.keys(zip.files).filter(path => /^word\/\w+\.xml$/.test(path));
      return Object.fromEntries(await Promise.all(paths.map(async path => [path, await zip.file(path).async('string')])));
    }
    /* Named "document7.xml", "styles7.xml": Word on the web may name a file's
       parts so. */
    async function withPartsNamedAnew(bytes) {
      return wordFileBytes(Object.fromEntries(Object.entries(await partsOf(bytes)).map(([path, xml]) => [path.replace(/\d*\.xml$/, '7.xml'), xml])));
    }

    async function runFileReadingTests() {
      const failures = [], lines = ['# Flow', 'It is slow.{note:See Birch.}', '## Rock', 'It is hard.'];
      const bytes = await reportBytes(lines, { header: 'The head', comment: 'A word' });
      const read = async content => {
        const { paragraphs, auxiliaryParagraphs } = await readDocxDocument(new File([content], 'parts.docx'));
        return [...paragraphs, ...auxiliaryParagraphs].map(({ number, text, sourcePart, sourceLabel, noteNumber, outlineLevel }) => [number, text, sourcePart.replace(/\d*\.xml$/, ''), sourceLabel.replace(/ \d+$/, ''), noteNumber || 0, outlineLevel]);
      };
      const want = await read(bytes), got = await read(await withPartsNamedAnew(bytes));
      const shown = JSON.stringify(want.filter(([, text]) => text).map(([number, text, , label, note]) => [label, note, number, text].filter(Boolean).join(' ')));
      if (shown !== '["Main document 1 Flow","Main document It is slow.","Main document 1.1 Rock","Main document It is hard.","Footnotes 1 See Birch.","Comments A word","Header The head"]') failures.push(`The parts by their usual names: ${shown}`);
      if (JSON.stringify(got) !== JSON.stringify(want)) failures.push(`The parts by other names: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`);

      /* What cannot be read, and what the page says of it. */
      const parts = await partsOf(bytes), cut = path => wordFileBytes({ ...parts, [path]: parts[path].slice(0, -30) });
      const older = new Uint8Array(600);
      older.set([0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1]);
      const book = await wordFileBytes({ 'word/document.xml': '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"/>' });
      const strict = await wordFileBytes({ ...parts, 'word/document.xml': parts['word/document.xml'].replaceAll('http://schemas.openxmlformats.org/wordprocessingml/2006/main', 'http://purl.oclc.org/ooxml/wordprocessingml/main') });
      const pdfThat = (name, message) => async () => ({ getDocument: () => ({ promise: Promise.reject(Object.assign(new Error(message), { name })) }) });
      const loader = loadPdfJs;
      for (const [what, name, content, says, pdf] of [
        ['A Word file with a password', 'a.docx', older, /protected by a password/],
        ['A text under a Word file’s name', 'b.docx', 'This is a text.', /no Word file/],
        ['Half a Word file', 'c.docx', bytes.slice(0, bytes.length / 2), /damaged/],
        ['A Word file whose text breaks off', 'd.docx', await cut('word/document.xml'), /damaged/],
        ['A Word file whose footnotes break off', 'e.docx', await cut('word/footnotes.xml'), /damaged/],
        ['A Word file whose styles break off', 'f.docx', await cut('word/styles.xml'), /damaged/],
        ['A workbook under a Word file’s name', 'g.docx', book, /no Word file/],
        ['A strict Open XML file', 'h.docx', strict, /Strict Open XML/],
        ['An empty Word file', 'i.docx', '', /the file is empty/],
        ['An empty PDF', 'j.pdf', '', /the file is empty/],
        ['A PDF with a password', 'k.pdf', '%PDF', /protected by a password/, pdfThat('PasswordException', 'No password given')],
        ['A PDF that breaks off', 'l.pdf', '%PDF', /damaged, or no PDF/, pdfThat('InvalidPDFException', 'Invalid PDF structure.')]
      ]) {
        if (pdf) window.loadPdfJs = pdf;
        try { await handleFile(new File([content], name)); } finally { window.loadPdfJs = loader; }
        const said = results.querySelector('.analysis-error')?.textContent || '';
        if (!said.startsWith(`${name} could not be read`) || !says.test(said) || analysis) failures.push(`${what}: ${analysis ? 'it was checked' : said || 'nothing is said'}`);
      }
      resetUI();
      return failures;
    }

    /* ── A PDF's fonts ──────────────────────────────────────────────────── */

    /*
      The fonts of a PDF's pages, and the pages pdf.js is asked to work out in
      full for them. It never tells of the font x, and fails at a page with !.
    */
    const FONTS_ASKED_FOR = [
      ['A | A | A B | B | A B', '1 3'],
      [' | A | ', '2'],
      ['A x | x | A x', '1'],
      ['A ! | A | A', '1 2']
    ];
    async function runPdfFontTests() {
      const failures = [];
      for (const [pages, want] of FONTS_ASKED_FOR) {
        const known = new Set(), asked = new Set(), worked = [];
        for (const [index, fonts] of pages.split('|').map(page => page.split(' ').filter(Boolean)).entries()) {
          await loadPdfPageFonts({
            pageNumber: index + 1, commonObjs: known,
            getOperatorList: async () => {
              worked.push(index + 1);
              if (fonts.includes('!')) throw new Error('This page is broken on purpose.');
              for (const font of fonts) if (font !== 'x') known.add(font);
            }
          }, { items: fonts.filter(font => font !== '!').map(fontName => ({ fontName })) }, asked);
        }
        if (worked.join(' ') !== want) failures.push(`Pages set in ${pages}: worked out ${worked.join(' ') || 'none'}, not ${want}`);
      }
      return failures;
    }

    /* ── A paragraph's fields ───────────────────────────────────────────── */

    /*
      A field is written «code|what it shows». Its code is not shown, wherever
      its marks stand: in a tracked insertion, [ and ], or in a content
      control, { and }, of its own, or in the code of another field.
    */
    const FIELDS = [
      ['It is seen («REF a|Figure 3-1»). It is slow.', 'It is seen (Figure 3-1). It is slow. REF “Figure 3-1”'],
      ['It is seen [(«REF a][|Figure 3-1»). It is slow.]', 'It is seen (Figure 3-1). It is slow. REF “Figure 3-1”'],
      ['It is seen («REF a{|Figure 3-1»)}. It is slow.', 'It is seen (Figure 3-1). It is slow. REF “Figure 3-1”'],
      ['It is «IF «PAGE|7» = 7|slow».', 'It is slow. PAGE “”, IF “slow”'],
      ['It is «XE well»slow.', 'It is slow. XE “”']
    ];
    function runFieldReadingTests() {
      const mark = type => `<w:r><w:fldChar w:fldCharType="${type}"/></w:r>`;
      const wraps = { '[': '<w:ins w:id="1">', ']': '</w:ins>', '{': '<w:sdt><w:sdtContent>', '}': '</w:sdtContent></w:sdt>' };
      const written = text => {
        const open = [];
        return text.split(/([«|»[\]{}])/).filter(Boolean).map(piece => {
          if (piece === '«') { open.push('instrText'); return mark('begin'); }
          if (piece === '|') { open[open.length - 1] = 't'; return mark('separate'); }
          if (piece === '»') { open.pop(); return mark('end'); }
          const kind = open.at(-1) || 't';
          return wraps[piece] || `<w:r><w:${kind} xml:space="preserve">${escHtml(piece)}</w:${kind}></w:r>`;
        }).join('');
      };
      return differences('The text', FIELDS, text => {
        const [paragraph] = parseDocXml(`<w:document ${REPORT_W}><w:body><w:p>${written(text)}</w:p></w:body></w:document>`);
        return `${paragraph.text} ${paragraph.fields.map(({ type, result }) => `${type} “${result}”`).join(', ')}`;
      });
    }

    /* ── An entry's names and year ──────────────────────────────────────── */

    /* What an entry of the list is known by, or null where it opens with no
       name and year. */
    const ENTRY_KEYS = [
      ['Alder J, 2003. Title.', 'Alder 2003'],
      ['Alder J, Birch K, 2003a. Title.', 'Alder and Birch 2003a'],
      ['Alder J, Birch K, Cedar L, 2003. Title.', 'Alder et al. 2003'],
      ['Alder, J., 2003. Title.', 'Alder 2003'],
      ['Alder, J., and Birch, K., 2003. Title.', 'Alder and Birch 2003'],
      ['Alder, J., & Birch, K. (2010). Title.', 'Alder and Birch 2010'],
      ['Alder, J., Birch, K., & Cedar, L. (2010). Title', 'Alder et al. 2010'],
      ['Alder J. 2003. Title', 'Alder 2003'],
      ['Alder J and Birch K. 2003. Title', 'Alder and Birch 2003'],
      ['Alder M, Birch F, Cedar E & Elm C. 2018. Title', 'Alder et al. 2018'],
      ['Öberg R (Ed.) 2003. Title', 'Öberg 2003'],
      ['Alder JA, Birch KB 2003. Title', 'Alder and Birch 2003'],
      ['J. Alder and K. Birch, 2003. Title', 'Alder and Birch 2003'],
      ['Alder J, Birch K 2003: Title', 'Alder and Birch 2003'],
      ['van der Elm M Th, 1980. Title', 'van der Elm 1980'],
      ['O’Birch P, 2001. Title', 'O’Birch 2001'],
      ['Alder J Jr, 2001. Title', 'Alder 2001'],
      ['Alder J, et al., 2001. Title', 'Alder et al. 2001'],
      ['Alder J m fl, 2001. Title', 'Alder et al. 2001'],
      ['Alder D, Hilltown Survey AB, 2001. Title', 'Alder 2001'],
      ['World Health Organization, 2024. Title', 'World Health Organization 2024'],
      ['World Health Organization (2024). Title.', 'World Health Organization 2024'],
      ['Ministry of Hills and Water, 2004. Rules.', 'Ministry of Hills and Water 2004'],
      ['U.S. EPA, 2004. Water. Washington: EPA.', 'US EPA 2004'],
      ['HSS 2005. Title', 'HSS 2005'],
      ['Climate report, 2010. Title', 'Climate report 2010'],
      ['SMHI, n d. Weather. Available at: https://example.org [1 May 2010].', 'SMHI n d'],
      ['SMHI, u å. Väder. Tillgänglig: https://example.org [1 maj 2010].', 'SMHI u å'],
      ['SKBdoc 1234567 ver 1.0. Title', 'SKBdoc 1234567'],
      ['SKB TR-06-99. SKB 2006. Title', 'SKB TR-06-99'],
      ['SSMFS 2008:37. Title', 'SSMFS 2008:37'],
      ['Alder, R.L., and M.J. Birch, “A program”, 1984.', null],
      ['These numbers were taken from Alder, 2003. The rest', null],
      ['Chapter 3 presents 2003 values', null],
      ['In 2003 the work went on', null],
      ['Figure 3-1, 2003. A map', null]
    ];
    const runEntryKeyTests = () => differences('The key', ENTRY_KEYS, text => extractReferenceKey(text) || null);

    /* ── Citations ──────────────────────────────────────────────────────── */

    /* What is read in "The flow … is slow." by a report without a list. */
    const CITED_WITHOUT_A_LIST = [
      /* Years and letters. */
      ['(Alder 2003a, b, 2010b, c)', 'Alder 2003a | Alder 2003b | Alder 2010b | Alder 2010c'],
      ['Alder et al. (1993a, b)', 'Alder et al. 1993a | Alder et al. 1993b'],
      ['Alder (1988, 1990)', 'Alder 1988 | Alder 1990'],
      ['(Alder 1999, 2000 and 2003)', 'Alder 1999 | Alder 2000 | Alder 2003'],
      ['(Alder 2004a–c)', 'Alder 2004a | Alder 2004b | Alder 2004c'],
      ['(IAEA, 2004a,b,c)', 'IAEA 2004a | IAEA 2004b | IAEA 2004c'],
      ['(Alder 2004, Birch and Cedar 2005 and 2006)', 'Alder 2004 | Birch and Cedar 2005 | Birch and Cedar 2006'],
      ['(SMHI, n d)', 'SMHI n d'],
      ['(SMHI, n.d.)', 'SMHI n d'],
      ['(Alder 2004: 12–14)', 'Alder 2004'],
      ['(Alder 2004, 2005 samples)', 'Alder 2004'],
      /* Several, and what introduces them. */
      ['(Alder 2002, p 352, Birch 2000, pp 34–36)', 'Alder 2002 | Birch 2000'],
      ['(e.g. SSM, 2008; Alder et al, 2004 and 2005; and IAEA, 2007)', 'SSM 2008 | Alder et al. 2004 | Alder et al. 2005 | IAEA 2007'],
      ['(Alder et al. 2004a, Birch 2004, and Cedar and Elm 2005)', 'Alder et al. 2004a | Birch 2004 | Cedar and Elm 2005'],
      ['(Alder et al. 2004 for clay and Birch et al. 2006 for sand)', 'Alder et al. 2004 | Birch et al. 2006'],
      ['(see also Alder 2004)', 'Alder 2004'],
      ['(see Section 2.5 and Alder et al. 2006)', 'Alder et al. 2006'],
      ['(see Table 14 of ICRP, 1995)', 'ICRP 1995'],
      ['(modified after Alder 2004)', 'Alder 2004'],
      ['(Photo: Alder 2004)', 'Alder 2004'],
      ['(se t.ex. Alder och Birch 1995, avsnitt 2)', 'Alder and Birch 1995'],
      ['(enligt Alder m.fl. 2004)', 'Alder et al. 2004'],
      ['(the hill report and Alder 2004)', 'Alder 2004'],
      ['(SKB 2005 and Alder 2004)', 'SKB 2005 | Alder 2004'],
      /* Names in every form. */
      ['Alder’s (2004)', 'Alder 2004'],
      ['(Alder, et al. 2004)', 'Alder et al. 2004'],
      ['(Alder et. al. 2004)', 'Alder et al. 2004'],
      ['(Alder m fl 2004)', 'Alder et al. 2004'],
      ['(R.D. Alder et al., 2004)', 'Alder R D et al. 2004'],
      ['(Peter D. Alder et al., 2004)', 'Alder P D et al. 2004'],
      ['(Alder, B., Birch, C. and Cedar, D., 2004)', 'Alder B et al. 2004'],
      ['(Alder, Birch and Cedar 2004)', 'Alder et al. 2004'],
      ['Alder & Birch (2004)', 'Alder and Birch 2004'],
      ['(McAlder and O’Birch 2004)', 'McAlder and O’Birch 2004'],
      ['(Alder-Birch et al. 2004)', 'Alder-Birch et al. 2004'],
      ['(U.S. EPA 2004)', 'US EPA 2004'],
      ['(Ministry of Hills and Water 2004)', 'Ministry of Hills and Water 2004'],
      ['(OECD/NEA 2004)', 'OECD/NEA 2004'],
      ['for H and C. NCRP (1999)', 'NCRP 1999'],
      ['(Alder\u00a0et\u00a0al.\u00a02004)', 'Alder et al. 2004'],
      /* Brackets, parentheses in parentheses, and one that is not closed. */
      ['[Alder et al. 2004]', 'Alder et al. 2004'],
      ['(for detail see (Alder, 2004) and so on)', 'Alder 2004'],
      ['(from Alder (2004) and Birch et al. (2006))', 'Alder 2004 | Birch et al. 2006'],
      ['(which is told in Alder et al. (2004)', 'Alder et al. 2004'],
      /* By number. */
      ['(SKB TR-04-99)', 'SKB TR-04-99'],
      ['(R-08-999)', 'SKB R-08-999'],
      ['(SKBdoc 1234567 ver 1.0)', 'SKBdoc 1234567'],
      ['(SSMFS 2008:37, Section 10)', 'SSMFS 2008:37'],
      ['SSMFS (2008:37)', 'SSMFS 2008:37'],
      /* No citations. */
      ['(28 November 2008)', ''],
      ['(Forsmark 2004)', ''],
      ['(from the period 1990–2004)', ''],
      ['in the silo (2000 m3)', ''],
      ['of the PSAR (2000\u00a0AD, 2500\u00a0AD)', ''],
      ['by Alder 2004', '']
    ];

    /* Against a list: ✓ in it, ~ the entry it is taken for, ✗ not in it, –
       given in the text. */
    const A_LIST = [
      'Alder B, 2004. Wells. Hilltown: The Survey.', 'Alder B, Birch C, 2005. Wells. Hilltown: The Survey.', 'Alder B, Birch C, Cedar D, 2006a. Wells. Hilltown: The Survey.',
      'Alder B, Birch C, Cedar D, 2006b. Wells in rock. Hilltown: The Survey.', 'SMHI, n d. Weather. Available at: https://example.org [1 May 2010].', 'World Health Organization, 2010. Water. Geneva: WHO.',
      'U.S. EPA, 2004. Water. Washington: EPA.', 'van der Elm K, 1999. Trees. Hilltown: The Survey.', 'Forsmark T, 2004. Wells. Hilltown: The Survey.', 'SKB, 2010a. Water. SKB TR-10-98, Svensk Kärnbränslehantering AB.',
      'Larson E, 1997. Wells. Hilltown: The Survey.', 'Ministry of Hills and Water, 2004. Rules. Hilltown: The Ministry.', 'SSMFS 2008:37. Rules. Stockholm: The Authority.', 'Oak O, 2012. Wells. Hilltown: The Survey.'
    ];
    const CITED_AGAINST_A_LIST = [
      ['(Alder 2004)', 'Alder 2004 ✓'],
      ['as Alder 2004 found', 'Alder 2004 ✓'],
      ['Alder and Birch, 2005', 'Alder and Birch 2005 ✓'],
      ['Alder et al. 2006a, b', 'Alder et al. 2006a ✓ | Alder et al. 2006b ✓'],
      ['Alder, Birch and Cedar (2006a)', 'Alder et al. 2006a ✓'],
      ['the Ministry of Hills and Water (2004)', 'Ministry of Hills and Water 2004 ✓'],
      ['(EPA 2004)', 'EPA 2004 ✓'],
      ['(Forsmark 2004)', 'Forsmark 2004 ✓'],
      ['Van der Elm (1999)', 'Van der Elm 1999 ✓'],
      ['(SMHI, u å)', 'SMHI u å ✓'],
      ['(SKB 2010a)', 'SKB 2010a ✓'],
      ['(SSMFS 2008:37)', 'SSMFS 2008:37 ✓'],
      ['Alders (2004)', 'Alder 2004 ✓'],
      ['Alder B (2004)', 'Alder B 2004 ✓'],
      /* Written otherwise. */
      ['WHO (2010)', 'WHO 2010 ~ World Health Organization 2010'],
      ['(Larsson 1997)', 'Larsson 1997 ~ Larson 1997'],
      ['(SKB 2010)', 'SKB 2010 ~ SKB 2010a'],
      ['(Alder et al. 2005)', 'Alder et al. 2005 ~ Alder and Birch 2005'],
      ['(Oak et al. 2012)', 'Oak et al. 2012 ~ Oak 2012'],
      /* Another year, another person, another number. */
      ['(Alder 2007)', 'Alder 2007 ✗'],
      ['(Alder and Cedar 2005)', 'Alder and Cedar 2005 ✗'],
      ['(SKB 2011)', 'SKB 2011 ✗'],
      ['(SKB TR-10-97)', 'SKB TR-10-97 ✗'],
      ['(SSMFS 2008:38)', 'SSMFS 2008:38 ✗'],
      ['Zorn et al. 2004', 'Zorn et al. 2004 ✗'],
      /* Not to be in the list. */
      ['(Holly H 1999, personal communication)', 'Holly H 1999 –'],
      ['Holly H (1999, personal communication)', 'Holly H 1999 –'],
      ['(Holly 1999, cited in Alder 2004, p 3)', 'Holly 1999 – | Alder 2004 ✓'],
      ['(SKBdoc 1234567 ver 3.0, internal document)', 'SKBdoc 1234567 –'],
      /* Nothing: the list has no such name and year. */
      ['Alder 2005', ''],
      ['Zorn 2004', ''],
      ['Forsmark 2005', ''],
      ['May 2004', '']
    ];

    function runCitationReadingTests() {
      const sentence = form => [textParagraph(`The flow ${form} is slow.`)];
      const entries = extractRefEntries(A_LIST.map((text, index) => textParagraph(text, 100 + index)));
      return [
        ...differences('Without a list', CITED_WITHOUT_A_LIST, form => findInTextCites(sentence(form), []).map(({ key }) => key).join(' | ')),
        ...differences('Against the list', CITED_AGAINST_A_LIST, form => {
          const citations = findInTextCites(sentence(form), entries), { orphanCites, otherwiseCites } = crossReference(entries, citations);
          return citations.map(citation => `${citation.key} ${orphanCites.includes(citation) ? '✗' : otherwiseCites.includes(citation) ? `~ ${citation.writtenOtherwise[0].key}` : citation.unlisted ? '–' : '✓'}`).join(' | ');
        })
      ];
    }

    /* Where in the text a citation is, and what it is written in: nothing
       where that is right or it is no part of a sentence. */
    const CITATION_PLACES = [
      ['As Alder (2004) and Birch (2005) found.', 'Alder (2004) | Birch (2005)'],
      ['It is slow (Alder 2004, Birch 2005).', 'Alder 2004 | Birch 2005'],
      ['As Alder et al. 2006a, b found.', 'Alder et al. 2006a nothing | b'],
      ['It is slow [Alder 2004, Birch 2005].', 'Alder 2004 brackets | Birch 2005'],
      ['Data from Alder 2004, Birch 2005 (and those before) and Cedar et al. 2006.', 'Alder 2004 nothing | Birch 2005 | Cedar et al. 2006'],
      ['1 Alder 2004. 2 Birch 2005. 3 Based on Cedar et al. 2006.', 'Alder 2004 | Birch 2005 | Cedar et al. 2006 nothing'],
      ['Source: Alder 2004', 'Alder 2004'],
      ['Alder 2004 found it.', 'Alder 2004 nothing'],
      ['SKBdoc 1234567 ver 1.0. Model data. SKB 2010 (on request).', 'SKBdoc 1234567']
    ];
    function runCitationPlaceTests() {
      const entries = extractRefEntries(['Alder B, 2004. Wells.', 'Birch C, 2005. Wells.'].map((text, index) => textParagraph(`${text} Hilltown: The Survey.`, 100 + index)));
      return differences('The places', CITATION_PLACES, text => findInTextCites([textParagraph(text)], entries).map(({ raw, matchStart, matchEnd, writtenIn }) =>
        `${text.slice(matchStart, matchEnd) === raw ? raw : `“${raw}” at “${text.slice(matchStart, matchEnd)}”`}${writtenIn ? ` ${writtenIn}` : ''}`).join(' | '));
    }

    /* ── The list in its report ─────────────────────────────────────────── */

    const HILL = '{b:Alder A, 2001.} Wells in hills. Hilltown: The Survey.', ROCK = '{b:Birch B, 2002.} Wells in rock. Hilltown: The Survey.', SAND = '{b:Cedar C, 2003.} Wells in sand. Hilltown: The Survey.';
    const CITING = 'It is slow (Alder 2001, Birch 2002, Cedar 2003).';
    /* A report and the keys of the entries read, those of a list's second
       part after a semicolon. */
    const LISTS = [
      ['to the end', ['# Flow', CITING, '#! References', HILL, ROCK], 'Alder 2001, Birch 2002'],
      ['with a number', ['# Flow', CITING, '# References', HILL, ROCK], 'Alder 2001, Birch 2002'],
      ['in Swedish', ['# Flöde', CITING, '#! Referenser', HILL, ROCK], 'Alder 2001, Birch 2002'],
      ['under a heading that is only bold', ['# Flow', CITING, '{b:References}', HILL, ROCK], 'Alder 2001, Birch 2002'],
      ['before an appendix', ['# Flow', CITING, '#! References', HILL, ROCK, '#! Appendix A', 'The wells were seen by Cedar C, 2003. They were dry.'], 'Alder 2001, Birch 2002'],
      ['before an appendix whose title is no heading', ['# Flow', CITING, '#! References', HILL, ROCK, 'Appendix A', SAND], 'Alder 2001, Birch 2002'],
      ['before another chapter', ['# Flow', CITING, '#! References', HILL, ROCK, '# Rock', 'The rock is old.', SAND], 'Alder 2001, Birch 2002'],
      ['with headings of its own', ['# Flow', CITING, '#! References', '## Published', HILL, ROCK, '## Unpublished', SAND], 'Alder 2001, Birch 2002; Cedar 2003'],
      ['in two parts', ['# Flow', CITING, '#! References', '#! References with abbreviated names', '{b:Main report, 2010.} The hill. SKB TR-10-99, Svensk Kärnbränslehantering AB.', '{b:Climate report, 2010.} Rain. SKB TR-10-98, Svensk Kärnbränslehantering AB.', '#! Other references', HILL, ROCK], 'Main report, Climate report; Alder 2001, Birch 2002'],
      ['with an entry in two paragraphs', ['# Flow', CITING, '#! References', '{b:Alder A, 2001.} Wells in', 'hills. Hilltown: The Survey.', ROCK], 'Alder 2001, Birch 2002'],
      ['numbered', ['# Flow', 'It is slow [1, 2].', '#! References', '[1] Alder A, 2001. Wells in hills. Hilltown: The Survey.', '[2] Birch B, 2002. Wells in rock. Hilltown: The Survey.'], 'Alder 2001, Birch 2002'],
      ['with what Zotero says at its end', ['# Flow', CITING, '#! References', HILL, ROCK, ZOTERO_SAYS], 'Alder 2001, Birch 2002'],
      ['that Zotero has yet to make', ['# Flow', CITING, '#! References', '{Bibliography}'], ''],
      ['in a report that has none', ['# Flow', CITING, 'The rock is old.'], '']
    ];
    async function runReferenceListTests() {
      const failures = [];
      for (const [what, lines, want] of LISTS) {
        const { entries } = await checkedReport(lines);
        const got = [...groupBy(entries, entry => entry.listPart || 0).values()].map(part => part.map(({ key, body }) => /^\[\d+\]$/.test(key || '') ? extractReferenceKey(body) : key).join(', ')).join('; ');
        if (got !== want) failures.push(`The list ${what}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`);
        if (entries.some(({ body }) => body.includes('Zotero'))) failures.push(`The list ${what}: an entry has Zotero’s notice in it`);
      }
      return failures;
    }

    /* ── Figures, tables and sections in the text ───────────────────────── */

    /* What a sentence names of the report's own, where figures and tables are
       numbered by chapter: "Figures 3-1 to 3-3" has 3-2 between them. */
    const MENTIONS = [
      ['See Figure 3-1 and Table 2-4.', 'figure 3-1, table 2-4'],
      ['See Figures 3-1, 3-2 and 3-4.', 'figure 3-1, figure 3-2, figure 3-4'],
      ['See Figures 3-1 to 3-3.', 'figure 3-1 (3-2), figure 3-3'],
      ['See Figure 3–1a.', 'figure 3-1'],
      ['Se figur 3-1 och tabell 2-4 i avsnitt 3.2.', 'figure 3-1, table 2-4, section 3.2'],
      ['See Sections 3.1 and 4.', 'section 3.1, section 4'],
      ['See Appendix B and Equation (3-2).', 'appendix B, equation 3-2'],
      /* Those of another work. */
      ['See Figure 3-1 in Alder (2004).', ''],
      ['See Table 2-4 of the climate report.', ''],
      ['It is slow (Alder 2004, Figure 3-1, Table 2-4).', ''],
      ['It is slow (SKB TR-10-99, Section 3.1).', ''],
      ['See Figure 3-1 in this report.', 'figure 3-1'],
      ['See SSMFS 2008:37, Section 10.', ''],
      ['See equation 3-1 in (SKB TR-10-99).', ''],
      ['Se figur 3-1 i miljöbalken.', ''],
      /* What only looks like one. */
      ['A section 10 m long.', ''],
      ['See Section 3.3, 62.0 % of it.', 'section 3.3'],
      ['Se 5 kap. 3 § om det.', '']
    ];
    const runMentionTests = () => differences('The mentions', MENTIONS, text => readMentions(textParagraph(text), { figure: true, table: true, equation: true })
      .map(({ kind, key, through }) => `${kind} ${key}${through.length ? ` (${through.join(', ')})` : ''}`).join(', '));

    /* ── The edge of a word ─────────────────────────────────────────────── */

    /* In a rule \b is the edge of a word of any letters, å, ä and ö too. */
    const WORD_EDGES = [
      ['den är här', ['är'], String.raw`\bär\b`],
      ['kär och bär', [], String.raw`\bär\b`],
      ['ålen och len', ['len'], String.raw`\blen\b`],
      ['öppen, över', ['över'], String.raw`\böver\b`],
      ['on, in, tin', ['in'], String.raw`\bin\b`],
      ['a [b] c', ['b'], String.raw`[\b]?\bb\b`],
      /* Where there must be no edge, and where there must not be none. */
      ['5 inuti', ['5 inuti'], String.raw`\d (?!in\b|och\b)\p{Ll}+`],
      ['5 in, 6 och', [], String.raw`\d (?!in\b|och\b)\p{Ll}+`],
      ['utan ås', ['ås'], String.raw`(?<!\bmed )\bås\b`],
      ['med ås, hed ås', ['ås'], String.raw`(?<!\bmed )\bås\b`],
      ['5 inuti, 5 in', ['5 in'], String.raw`\d (?!(?!in\b)\p{Ll})\p{Ll}+`]
    ];
    const runWordEdgeTests = () => differences('The words', WORD_EDGES, (text, pattern) => ruleMatches(ruleExpression(pattern), text).map(match => match[0]));

    /* Safari compiles no expression that looks behind itself, and is twenty
       times as slow over a report without the sieve. */
    function runSieveTests() {
      const expression = ruleExpression(String.raw`\bab\b`);
      let looked = 0;
      expression.exec = text => { looked++; return RegExp.prototype.exec.call(expression, text); };
      const found = [ruleMatches(expression, 'nothing of it').length, looked, ruleMatches(expression, 'ab, cab').length, looked];
      return [
        ...(found.join() === '0,0,1,2' ? [] : [`a text with nothing in the sieve is looked at all the same: ${found}`]),
        ...compileRules([...OFFICIAL_SKB_TEXT_RULES, ...FORBIDDEN_WORD_RULES, ...POTENTIAL_INVALID_CITATION_RULES], 'rule')
          .filter(({ rule, expression }) => rule.pattern.replace(/\[(?:\\[^]|[^\]\\])*\]/g, '').includes('\\b') && (!expression.sieve || expression.sieve.source.includes(WORD_EDGE)))
          .map(({ rule }) => `${rule.id} has no sieve without the edge of a word`)
      ];
    }
