/* ==========================================================================
   SKB REFERENCE CHECKER — tests: faults put right

   One check for each fault found when the page's scripts were gone through
   in December 2026, each of which failed on the page as it was. They use
   the page as a reader does where they can: a .docx is made here, read by
   handleFile, and what the page then shows or saves is looked at.
   test-page.py runs them in skbref.html; each returns its failures.
   ========================================================================== */
'use strict';

    const FIX_W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
    const FIX_NBSP = String.fromCharCode(160);

    function fixXml(text) {
      return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    /* A paragraph of runs, each [text, run properties]; a tab in the text
       is written as w:tab. */
    function fixParagraph(runs, paragraphProperties = '') {
      const run = ([text, properties = '']) => `<w:r>${properties ? `<w:rPr>${properties}</w:rPr>` : ''}${
        text.split('\t').map(part => part ? `<w:t xml:space="preserve">${fixXml(part)}</w:t>` : '').join('<w:tab/>')}</w:r>`;
      return `<w:p>${paragraphProperties ? `<w:pPr>${paragraphProperties}</w:pPr>` : ''}${runs.map(run).join('')}</w:p>`;
    }
    const fixEnglish = text => fixParagraph([[text, '<w:lang w:val="en-GB"/>']]);
    const fixDocument = body => `<w:document xmlns:w="${FIX_W}"><w:body>${body}</w:body></w:document>`;
    const fixFootnotes = body => `<w:footnotes xmlns:w="${FIX_W}"><w:footnote w:id="1">${body}</w:footnote></w:footnotes>`;
    const fixHeader = body => `<w:hdr xmlns:w="${FIX_W}">${body}</w:hdr>`;

    /* A .docx of these parts. The page reads parts by their names, so
       nothing else of a package is needed. */
    async function fixDocx(name, parts) {
      const zip = new JSZip();
      for (const [path, xml] of Object.entries(parts)) zip.file(path, xml);
      return new File([await zip.generateAsync({ type: 'blob' })], name);
    }

    async function fixAnalyse(name, parts) {
      await handleFile(await fixDocx(name, parts));
      if (!summaryCards.classList.contains('show')) throw new Error(`${name} was not analysed: ${results.textContent.slice(0, 200)}`);
    }

    function fixBodyParagraph(text, index) {
      return { index, localIndex: index, text, style: '', section: 'Body', sourcePart: 'word/document.xml', sourceLabel: 'Main document',
        documentRegion: 'body', regionLabel: 'Main text', language: 'en', languageConfidence: 1, languageRanges: [], formatSpans: [] };
    }

    /* A rule pack loaded as from a file, and taken away again afterwards,
       whatever the check found. */
    async function fixWithRulePack(pack, during) {
      await addRulePackFiles([new File([JSON.stringify(pack)], `${pack.name}.json`)]);
      try {
        return await during();
      } finally {
        const index = loadedRulePacks.findIndex(item => item.name === pack.name);
        if (index >= 0) loadedRulePacks.splice(index, 1);
        storeRulePacks();
        renderRulePackList();
      }
    }

    /*
      What the page's saves do while action runs: the files made, each link
      clicked (whether it was in the document then) and when each address
      was let go. The links are not followed.
    */
    async function fixCaptureSaves(action) {
      const made = [], clicks = [], revoked = [];
      const { createObjectURL, revokeObjectURL } = URL;
      const click = HTMLAnchorElement.prototype.click;
      URL.createObjectURL = object => { const url = createObjectURL.call(URL, object); made.push({ url, object }); return url; };
      URL.revokeObjectURL = url => { revoked.push({ url, at: performance.now() }); return revokeObjectURL.call(URL, url); };
      HTMLAnchorElement.prototype.click = function () {
        clicks.push({ url: this.href, download: this.download, inDocument: this.isConnected, at: performance.now() });
      };
      try {
        await action();
        await new Promise(resolve => setTimeout(resolve, 1600));
      } finally {
        Object.assign(URL, { createObjectURL, revokeObjectURL });
        HTMLAnchorElement.prototype.click = click;
      }
      return { made, clicks, revoked };
    }

    /* The three saves, once for the two checks that look at them. */
    let fixSaves = null;
    function fixThreeSaves() {
      fixSaves ||= (async () => {
        await fixAnalyse('saves.docx', { 'word/document.xml': fixDocument(fixEnglish('The value was 20% of the total.')) });
        return fixCaptureSaves(() => {
          downloadRuleSummaryBtn.click();
          downloadResultsBtn.click();
          document.getElementById('rule-pack-export').click();
        });
      })();
      return fixSaves;
    }

    /* The cells of a CSV whose every cell is quoted, as the page writes it. */
    function fixCsvCells(csv) {
      const text = csv.charCodeAt(0) === 0xfeff ? csv.slice(1) : csv;
      return text.split('\r\n').flatMap(line => [...line.matchAll(/"((?:[^"]|"")*)"/g)].map(match => match[1].replace(/""/g, '"')));
    }

    /* ── The checks ─────────────────────────────────────────────────────── */

    /*
      An official or citation finding said nothing of where it was, so one
      in a footnote was listed as in the main document, and was not merged
      with a review finding on the same text as one in the main text is.
    */
    async function checkFindingPlaces() {
      const failures = [];
      await fixAnalyse('places.docx', {
        'word/document.xml': fixDocument(fixEnglish('Introduction to the study.') + fixEnglish('The value was 20% of the total.')),
        'word/footnotes.xml': fixFootnotes(fixEnglish('A note on the method.') + fixEnglish('The value was 30% of the total.')
          + fixEnglish('As shown by Smith, (2001) the flow is slow.'))
      });
      const all = RULE_FAMILIES.flatMap(([family]) => currentRuleFindings[family].map(item => ({ ...item, family })));
      const about = text => all.filter(item => String(item.fullContext || item.context || '').includes(text));
      const main = about('20%'), footnote = about('30%');
      if (!main.length) failures.push('Nothing was reported on "20%" in the main text');
      if (footnote.length !== main.length) {
        failures.push(`"30%" in a footnote gave ${footnote.length} finding(s), "20%" in the main text ${main.length}: ${footnote.map(item => `${item.family} ${item.ruleId}`).join(', ')}`);
      }
      for (const item of footnote) {
        if (item.sourcePart !== 'word/footnotes.xml' || item.localIndex !== 1) {
          failures.push(`The ${item.family} finding ${item.ruleId} in the footnotes says it is in ${item.sourcePart}, paragraph index ${item.localIndex}`);
        }
      }
      const citation = currentRuleFindings.citation.find(item => String(item.context || '').includes('Smith, (2001)'));
      if (!citation) failures.push('The comma in "Smith, (2001)" in a footnote was not reported');
      else if (citation.sourcePart !== 'word/footnotes.xml' || citation.localIndex !== 2) {
        failures.push(`The citation finding in the footnotes says it is in ${citation.sourcePart}, paragraph index ${citation.localIndex}`);
      }
      const shown = [...results.querySelectorAll('.rule-location-link')].map(link => link.textContent);
      if (!shown.some(label => label.startsWith('Footnotes, paragraph 2'))) failures.push(`No finding is shown as in "Footnotes, paragraph 2": ${[...new Set(shown)].join(' / ')}`);
      return failures;
    }

    /*
      The language of each run was measured over the text with a tab written
      as two characters, so after a tab every language range was a character
      off for each tab before it.
    */
    function checkLanguageRangesAfterTabs() {
      const [paragraph] = parseDocXml(fixDocument(fixParagraph([
        ['Results\t\t\t', '<w:lang w:val="en-GB"/>'],
        ['och resultat i borrhålet', '<w:lang w:val="sv-SE"/>']
      ])));
      const swedish = paragraph.languageRanges.find(range => range.language === 'sv');
      const start = paragraph.text.indexOf('och');
      return swedish && swedish.start === start && swedish.end === paragraph.text.length ? []
        : [`The Swedish run is at ${start}–${paragraph.text.length} of the paragraph; its language range says ${swedish?.start}–${swedish?.end}`];
    }

    /*
      The language of each run was measured in a second pass over every run
      in a paragraph, so the letters of a text box counted twice: in the run
      holding the box and in each run inside it. A "DRAFT" watermark in a
      French run was a mixed paragraph of French and its own language.
    */
    function checkTextBoxLettersCountOnce() {
      const box = `<w:txbxContent>${fixParagraph([['DRAFT']])}</w:txbxContent>`;
      const paragraphs = parseDocXml(fixDocument(
        '<w:p><w:r><w:rPr><w:lang w:val="fr-FR"/></w:rPr>'
        + '<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006">'
        + `<mc:Choice Requires="wps"><w:drawing><wps:txbx xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape">${box}</wps:txbx></w:drawing></mc:Choice>`
        + `<mc:Fallback><w:pict><v:textbox xmlns:v="urn:schemas-microsoft-com:vml">${box}</v:textbox></w:pict></mc:Fallback>`
        + '</mc:AlternateContent></w:r></w:p>'));
      return paragraphs.flatMap(paragraph => {
        const evidence = paragraph.languageEvidence || {};
        const counted = ['sv', 'en', 'other', 'unknown'].reduce((sum, language) => sum + (evidence[language] || 0), 0);
        const letters = countLetters(paragraph.text);
        return counted === letters ? [] : [`"${paragraph.text}" has ${letters} letters, and its language was measured over ${counted}`];
      });
    }

    /* Two findings of one text were told apart by the kind of space in them:
       the pattern that folds white space matched a backslash and an "s". */
    function checkFindingTextFoldsSpace() {
      const place = { sourcePart: 'word/document.xml', paragraphIndex: 4, matchStart: 10, matchEnd: 14 };
      const merged = deduplicateRuleFindings([{ ...place, ruleId: 'first', match: '20 %' }], [], [{ ...place, ruleId: 'second', match: `20${FIX_NBSP}%` }]);
      return merged.review.length ? ['"20 %" with a non-breaking space was reported again beside "20 %" with a plain one'] : [];
    }

    /* An abbreviated name was looked for with the spaces it is written with
       in the reference list only, and shown the same way. */
    function checkAbbreviatedNameSpaces() {
      const failures = [];
      const entries = extractRefEntries([
        'References with abbreviated names',
        'Data report, 2010. Data report for the safety assessment SR-Site. SKB TR-10-52, Svensk Kärnbränslehantering AB.'
      ].map((text, index) => ({ ...fixBodyParagraph(text, index), section: 'References', documentRegion: 'references', isReferenceList: true })));
      const body = [`The values are those of the Data${FIX_NBSP}report.`, 'The values are those of the Data  report.'].map(fixBodyParagraph);
      const found = findInTextCites(body, entries).filter(citation => citation.key === 'Data report');
      if (found.length !== 2) failures.push(`"Data report" written with a non-breaking space and with two spaces was found ${found.length} time(s), not twice`);
      for (const citation of found) {
        if (!renderCitationContext(citation).includes(`<strong class="citation-context-match">${citation.paraText.slice(citation.matchStart, citation.matchEnd)}</strong>`)) {
          failures.push(`"${citation.raw}" is not shown in bold in its context`);
        }
      }
      const shown = renderCitationContext({ paraText: `Earlier work by Vieira and${FIX_NBSP}Rosa (1996) and others.`, author: 'Vieira and Rosa', year: '1996', key: 'Vieira and Rosa 1996' });
      if (!shown.includes('<strong class="citation-context-match">Vieira and')) failures.push('"Vieira and Rosa" with a non-breaking space is not shown in bold in its context');
      return failures;
    }

    /* The rule-summary CSV wrote the document's own text into cells as it
       was, so a paragraph that began with "=" opened as a formula. */
    async function checkCsvFormulaGuard() {
      await fixAnalyse('formula.docx', { 'word/document.xml': fixDocument(fixEnglish('=SUM(A1) is 20% of the total.')) });
      const saved = await fixCaptureSaves(() => downloadRuleSummaryBtn.click());
      if (saved.made.length !== 1) return [`The CSV button made ${saved.made.length} file(s)`];
      const cells = fixCsvCells(await saved.made[0].object.text());
      const formulas = cells.filter(cell => /^[=+@\t\r]/.test(cell) || /^-(?!\d)/.test(cell));
      if (!cells.some(cell => cell.includes('=SUM(A1)'))) return ['The CSV has no cell with the paragraph in it'];
      return formulas.map(cell => `A cell of the CSV would open as a formula: ${cell.slice(0, 50)}`);
    }

    /* The formatted reference mixed the Swedish "(red)" and "u å" with the
       English "(In …)" note, whatever the report's language. */
    function checkFormatterLanguage() {
      const failures = [];
      const edited = { itemType: 'book', title: 'Groundwater', date: '', place: 'Berlin', publisher: 'Springer', language: 'de',
        creators: [{ creatorType: 'editor', lastName: 'Smith', firstName: 'John' }, { creatorType: 'editor', lastName: 'Jones', firstName: 'Ann' }] };
      const chapter = { itemType: 'bookSection', title: 'A chapter', date: '2001', bookTitle: 'Groundwater', place: 'Berlin', publisher: 'Springer', pages: '1–20', language: 'sv',
        creators: [{ creatorType: 'author', lastName: 'Brown', firstName: 'Carl' }, { creatorType: 'editor', lastName: 'Smith', firstName: 'John' }] };
      const expected = [
        [edited, 'en', 'Smith J, Jones A (eds), n d. Groundwater. Berlin: Springer. (In German.)'],
        [edited, 'sv', 'Smith J, Jones A (red), u å. Groundwater. Berlin: Springer. (På tyska.)'],
        [chapter, 'en', 'Brown C, 2001. A chapter. In Smith J (ed). Groundwater, Berlin: Springer, 1–20. (In Swedish.)'],
        [chapter, 'sv', 'Brown C, 2001. A chapter. I Smith J (red). Groundwater, Berlin: Springer, 1–20.']
      ];
      for (const [data, language, want] of expected) {
        const got = formatSkbReference(data, language).plain;
        if (got !== want) failures.push(`In a report in ${language}: ${got} (expected ${want})`);
      }
      return failures;
    }

    /* The page asked for the permission by a name that crashes the renderer
       of the Chrome versions before it was split, and its messages named
       Edge alone. */
    async function checkLocalNetworkPermission() {
      const asked = [];
      const url = zoteroLocalUrl.value;
      const realFetch = window.fetch;
      navigator.permissions.query = async descriptor => { asked.push(descriptor.name); return { state: 'denied' }; };
      window.fetch = async () => { throw new TypeError('Failed to fetch'); };
      zoteroLocalUrl.value = 'http://localhost:23119/api/users/0/items/top';
      try {
        await testLocalZoteroAccess();
      } finally {
        delete navigator.permissions.query;
        window.fetch = realFetch;
        zoteroLocalUrl.value = url;
      }
      const failures = [];
      const status = zoteroSettingsStatus.textContent;
      if (!asked.length || asked.some(name => name !== 'loopback-network')) failures.push(`The permission asked for: ${asked.join(', ') || 'none'}`);
      if (/\bEdge\b/.test(status) && !/\bChrome\b/.test(status)) failures.push(`The message names one browser: ${status}`);
      return failures;
    }

    /* A reference's text was escaped and then cut, which could cut an entity
       in two ("&am…"). */
    function checkFormatTableTruncation() {
      const html = buildFormatSection([{ key: 'K', issue: 'A finding', severity: 'warning' }], [{ key: 'K', body: `${'A'.repeat(97)}& Co, 2001. A title.` }]);
      return /&[a-z#0-9]*…/i.test(html) ? [`A cut entity in the format table: …${html.match(/.{0,8}&[a-z#0-9]*…/i)[0]}`] : [];
    }

    /* A saved file's address was let go straight after the click, which can
       cancel a download that has not started yet. */
    async function checkSavesLetGoLater() {
      const { clicks, revoked } = await fixThreeSaves();
      if (clicks.length !== 3) return [`The three saves clicked ${clicks.length} link(s)`];
      return clicks.flatMap(click => {
        const done = revoked.find(item => item.url === click.url);
        return done && done.at - click.at >= 500 ? [] : [`${click.download}: its address was let go ${done ? `${Math.round(done.at - click.at)} ms` : 'never'} after the click`];
      });
    }

    /* The rule-pack export clicked a link that was never in the document,
       which Firefox does not follow. */
    async function checkSaveLinksInDocument() {
      const { clicks } = await fixThreeSaves();
      return clicks.filter(click => !click.inDocument).map(click => `${click.download}: the link was not in the document when clicked`);
    }

    /* The Zotero references formatted for copying were kept from one
       analysis to the next, and after "New document". */
    async function checkFormattedReferencesForgotten() {
      const failures = [];
      zoteroFormattedReferenceStore.set('fault-check', { plain: 'x', html: 'x' });
      await fixAnalyse('store.docx', { 'word/document.xml': fixDocument(fixEnglish('A short report.')) });
      if (zoteroFormattedReferenceStore.has('fault-check')) failures.push('A formatted reference outlived the analysis it was made for');
      zoteroFormattedReferenceStore.set('fault-check', { plain: 'x', html: 'x' });
      resetBtn.click();
      if (zoteroFormattedReferenceStore.has('fault-check')) failures.push('A formatted reference outlived "New document"');
      zoteroFormattedReferenceStore.delete('fault-check');
      return failures;
    }

    /*
      A rule-pack rule whose flags lacked g found its first match for ever,
      and an empty match that a rule's language turned away was never moved
      past: either hung the page. test-page.py gives this check a time limit.
      (A rule is reported once in a paragraph, hence two paragraphs.)
    */
    async function checkRulePacksFinish() {
      await fixAnalyse('pack.docx', { 'word/document.xml': fixDocument(fixEnglish('The xylophone was tuned.')
        + fixEnglish('The zither was played after the xylophone, and the zither after that.')) });
      const pack = { name: 'fault-check-pack', rules: [
        { pattern: 'xylophone', flags: 'i', description: 'A rule written without the g flag' },
        { pattern: '\\b(?=zither)', language: 'sv', description: 'An empty match, in English text, for a Swedish rule' }
      ] };
      return fixWithRulePack(pack, () => {
        const hits = currentRuleFindings.review.filter(item => item.packName === pack.name);
        const failures = [];
        if (hits.filter(item => /^xylophone$/i.test(item.match)).length !== 2) failures.push(`The rule without g found ${hits.filter(item => /^xylophone$/i.test(item.match)).length} of the 2 xylophones`);
        if (hits.some(item => item.match === '')) failures.push('The Swedish rule was reported in English text');
        return failures;
      });
    }

    /* Formatting and paragraph properties that a tracked change replaced
       (w:rPrChange, w:pPrChange) were read as the text's own. */
    function checkTrackedChangeProperties() {
      const failures = [];
      const change = id => `w:id="${id}" w:author="Reviewer" w:date="2026-01-01T00:00:00Z"`;
      const [etAl, heading] = parseDocXml(fixDocument(
        fixParagraph([['As shown by Ludvigsson '], ['et al.', `<w:rPrChange ${change(1)}><w:rPr><w:i/></w:rPr></w:rPrChange>`], [' 2002, the flow is slow.']])
        + fixParagraph([['Results of the measurements.']],
          `<w:pPrChange ${change(2)}><w:pPr><w:pStyle w:val="Heading1"/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="7"/></w:numPr></w:pPr></w:pPrChange>`)));
      const span = etAl.formatSpans.find(item => etAl.text.slice(item.start, item.end) === 'et al.');
      if (!span || span.italic) failures.push('"et al." that was italic before a tracked change was read as italic');
      if (heading.style) failures.push(`A paragraph that was a heading before a tracked change was read as of the style ${heading.style}`);
      if (heading.numId) failures.push(`A paragraph that was numbered before a tracked change was read as numbered (${heading.numId})`);
      return failures;
    }

    /* "New document" kept the document, so a rule pack loaded afterwards
       brought its report back. */
    async function checkNewDocumentForgets() {
      await fixAnalyse('reset.docx', { 'word/document.xml': fixDocument(fixEnglish('The xylophone was tuned.')) });
      resetBtn.click();
      return fixWithRulePack({ name: 'reset-check-pack', rules: [{ pattern: 'xylophone' }] },
        () => results.innerHTML.trim() ? ['A rule pack loaded after "New document" brought the last report back'] : []);
    }

    /* The parts of a document were sorted as text, Header 10 before
       Header 2 and Page 10 before Page 2. */
    async function checkPartOrder() {
      await fixAnalyse('parts.docx', {
        'word/document.xml': fixDocument(fixEnglish('The peak was reached in the main text.')),
        'word/header10.xml': fixHeader(fixEnglish('The peak was reached in header ten.')),
        'word/header2.xml': fixHeader(fixEnglish('The peak was reached in header two.'))
      });
      const failures = [];
      const lists = [
        ...[...results.querySelectorAll('[data-rule-detail-filter="part"]')].map(select => [...select.options].map(option => option.textContent.trim())),
        ...[...results.querySelectorAll('.rule-detail-container')].map(container => [...container.querySelectorAll('.rule-document-group > summary')].map(summary => summary.textContent.trim()))
      ].map(labels => labels.filter(label => /^Header/.test(label)).map(label => label.match(/^Header \d+/)[0]));
      if (!lists.some(labels => labels.length === 2)) failures.push('No part filter or group lists both headers');
      for (const labels of lists) if (labels.length === 2 && labels.join() !== 'Header 2,Header 10') failures.push(`Parts listed as ${labels.join(', ')}`);
      return failures;
    }

    /* The page put the site header on layer 20, under its settings panels'
       30, so an open panel scrolled up covered the header. */
    function checkHeaderAbovePanels() {
      const panel = document.querySelector('#zotero-settings .zotero-settings-panel, #zotero-settings .settings-panel');
      const header = Number(getComputedStyle(document.querySelector('header')).zIndex);
      const layer = Number(getComputedStyle(panel).zIndex);
      return header > layer ? [] : [`The site header is on layer ${header}, the settings panels on ${layer}`];
    }

    const FIXED_FAULT_CHECKS = Object.freeze([
      ['Findings in a footnote say where they are, and merge as in the main text', checkFindingPlaces],
      ['Language ranges line up with the text after a tab', checkLanguageRangesAfterTabs],
      ['A text box\'s letters count once towards its paragraph\'s language', checkTextBoxLettersCountOnce],
      ['Finding texts are compared with their white space folded', checkFindingTextFoldsSpace],
      ['Abbreviated names are found and shown across any white space', checkAbbreviatedNameSpaces],
      ['The rule-summary CSV opens no cell as a formula', checkCsvFormulaGuard],
      ['A formatted reference is written in the report\'s language', checkFormatterLanguage],
      ['Local network access is asked for as loopback-network', checkLocalNetworkPermission],
      ['The format table cuts text before escaping it', checkFormatTableTruncation],
      ['A saved file\'s address is let go after the download starts', checkSavesLetGoLater],
      ['Every save clicks a link that is in the document', checkSaveLinksInDocument],
      ['Formatted references are forgotten with their analysis', checkFormattedReferencesForgotten],
      ['Rule-pack rules without g, or with empty matches, finish', checkRulePacksFinish],
      ['Properties a tracked change replaced are not read as current', checkTrackedChangeProperties],
      ['"New document" forgets the document', checkNewDocumentForgets],
      ['Parts are listed in the order of their numbers', checkPartOrder],
      ['The site header is above the settings panels', checkHeaderAbovePanels]
    ].map(([name, run]) => Object.freeze({ name, run })));
