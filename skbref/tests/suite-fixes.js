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

    /* A .docx of these parts (wordFileBytes in suite-checks.js). */
    async function fixDocx(name, parts) { return new File([await wordFileBytes(parts)], name); }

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
      was let go. The links are not followed, and what the page puts off is
      done at the end, at the time it would have been.
    */
    async function fixCaptureSaves(action) {
      const made = [], clicks = [], revoked = [], putOff = [];
      const { createObjectURL, revokeObjectURL } = URL, { setTimeout } = window;
      const click = HTMLAnchorElement.prototype.click;
      let ahead = 0;
      window.setTimeout = (work, delay = 0, ...rest) => delay < 500 ? setTimeout(work, delay, ...rest) : putOff.push({ work, delay });
      URL.createObjectURL = object => { const url = createObjectURL.call(URL, object); made.push({ url, object }); return url; };
      URL.revokeObjectURL = url => { revoked.push({ url, at: performance.now() + ahead }); return revokeObjectURL.call(URL, url); };
      HTMLAnchorElement.prototype.click = function () {
        clicks.push({ url: this.href, download: this.download, inDocument: this.isConnected, at: performance.now() });
      };
      try {
        await action();
        for (const { work, delay } of putOff) { ahead = delay; work(); }
      } finally {
        window.setTimeout = setTimeout;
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
        'word/document.xml': fixDocument(fixEnglish('Introduction to the study.').replace('</w:p>', '<w:r><w:footnoteReference w:id="1"/></w:r></w:p>')
          + fixEnglish('The value was 20% of the total.')),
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
      /* And as the page says it, over the finding itself. */
      for (const [words, want] of [['20%', 'Before the first heading'], ['30%', 'Footnote 1'], ['Smith, (2001)', 'Footnote 1']]) {
        for (const finding of analysis.findings.filter(item => item.fullContext.includes(words))) {
          showFindings({}, finding);
          const shown = document.querySelector('.sr-finding.current .sr-finding-head')?.textContent;
          if (shown !== want) failures.push(`The finding ${finding.ruleId} on "${words}" is shown as in ${JSON.stringify(shown)}, not ${want}`);
        }
      }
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
      /* The words are marked where they stand, a non-breaking space in them
         shown as one, and an author with such a space is found the same. */
      const names = findInTextCites([fixBodyParagraph(`Earlier work by Vieira and${FIX_NBSP}Rosa (1996) and others.`, 0)], []);
      if (names.map(citation => citation.key).join() !== 'Vieira and Rosa 1996') failures.push(`"Vieira and Rosa (1996)" with a non-breaking space was read as ${JSON.stringify(names.map(citation => citation.key))}`);
      const space = `<span class="sr-nbsp">${FIX_NBSP}</span>`;
      const marked = [...found, ...names].map(citation => markedText(citation.paraText, citation.matchStart, citation.matchEnd).match(/<mark>(.*)<\/mark>/)?.[1]);
      const want = [`Data${space}report`, 'Data  report', `Vieira and${space}Rosa (1996)`];
      if (JSON.stringify(marked) !== JSON.stringify(want)) failures.push(`The names are marked as ${JSON.stringify(marked)}`);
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
       in two ("&am…"). Five entries of ampersands, each beginning a letter
       further on than the one before, have one at every place a cut can
       fall; every tab is looked through for half of one. */
    async function checkCutBeforeEscaped() {
      const names = ['Berg', 'Brown', 'Carter', 'Dawkins', 'Erickson'];
      await fixAnalyse('entities.docx', {
        'word/styles.xml': FIX_STYLES,
        'word/document.xml': fixDocument(fixEnglish(`${names.map(name => `${name} (2001)`).join(', ')} and Brown (2002) agree.`) + fixStyled('References', 'Heading1')
          + names.map(name => fixEnglish(`${name} J, 2001. ${'&'.repeat(400)}. Stockholm: Publisher.`)).join(''))
      });
      const failures = [];
      if (analysis.entries.length !== names.length) failures.push(`The list has ${analysis.entries.length} entries, not ${names.length}`);
      let cut = 0;
      const look = where => {
        const text = $(`pane-${shownTab}`).textContent;
        cut += (text.match(/&…/g) || []).length;
        const half = text.match(/&(?:amp?|a|[lg]t?|#\d*|q[uot]*)…/);
        if (half) failures.push(`Half an entity ${where}: ${half[0]}`);
      };
      for (const tab of TABS) { showTab(tab); look(`on the tab ${tab}`); }
      for (const finding of analysis.findings) { showFindings({}, finding); look(`at the finding ${finding.ruleId}`); }
      if (cut < names.length) failures.push(`Only ${cut} texts were cut among ampersands`);
      return failures;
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
      /* In the findings' choice of a chapter, chapter by chapter, and in the
         overview's bars. */
      const failures = [], want = 'Before the first heading, Header 2, Header 10';
      showFindings({});
      const by = findingsView.by;
      const lists = { 'the choice of a chapter': [...$('findings-chapter').options].slice(1).map(option => option.textContent) };
      Object.assign(findingsView, { by: 'chapter', group: null });
      drawFindings();
      lists['the findings chapter by chapter'] = [...$('findings-groups').querySelectorAll('.sr-group-name')].map(name => name.textContent);
      Object.assign(findingsView, { by, group: null });
      drawFindings();
      showTab('overview');
      lists['the overview'] = [...results.querySelectorAll('.sr-chapters [data-go]')].map(link => link.textContent);
      for (const [where, labels] of Object.entries(lists)) if (labels.join(', ') !== want) failures.push(`In ${where} the parts are ${labels.join(', ')}`);
      return failures;
    }

    /* The page put the site header on layer 20, under its settings panels'
       30, so an open panel scrolled up covered the header. */
    function checkHeaderAboveLayers() {
      const header = Number(getComputedStyle(document.querySelector('header')).zIndex);
      const layers = [...document.querySelectorAll('#app, #app *')].map(element => ({ element, layer: Number(getComputedStyle(element).zIndex) })).filter(({ layer }) => layer);
      const failures = layers.filter(({ layer }) => layer >= header).map(({ element, layer }) => `#${element.id || element.className} is on layer ${layer}, the site header on ${header}`);
      if (!layers.some(({ element }) => element.id === 'export-menu')) failures.push('The export menu has no layer of its own, so nothing was compared');
      return failures;
    }

    /* ── Put right after the first commit of the audit ───────────────── */

    /* A drawing with a text box, in the run of an English paragraph: Word's
       copy (mc:Choice) and the one for older programs (mc:Fallback). */
    function fixTextBox(box) {
      const content = `<w:txbxContent>${box}</w:txbxContent>`;
      return '<w:r><mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006">'
        + `<mc:Choice Requires="wps"><w:drawing><wps:txbx xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape">${content}</wps:txbx></w:drawing></mc:Choice>`
        + `<mc:Fallback><w:pict><v:textbox xmlns:v="urn:schemas-microsoft-com:vml">${content}</v:textbox></w:pict></mc:Fallback>`
        + '</mc:AlternateContent></w:r>';
    }

    /* Word's "heading 1", once under its own id and once under the id a
       Spanish Word gives it, which says nothing of a heading and has no
       outline level of its own; and SKB's appendix heading, based on it. */
    const FIX_STYLES = `<w:styles xmlns:w="${FIX_W}">`
      + '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:pPr><w:outlineLvl w:val="0"/></w:pPr></w:style>'
      + '<w:style w:type="paragraph" w:styleId="Ttulo1"><w:name w:val="heading 1"/></w:style>'
      + '<w:style w:type="paragraph" w:customStyle="1" w:styleId="AppendixRubrik"><w:name w:val="Appendix Rubrik"/><w:basedOn w:val="Heading1"/></w:style>'
      + '</w:styles>';
    const fixStyled = (text, style) => fixParagraph([[text, '<w:lang w:val="en-GB"/>']], `<w:pStyle w:val="${style}"/>`);

    /*
      A text box's paragraphs were read four times: as paragraphs of their
      own in both of Word's copies of the drawing, and in both again as part
      of the paragraph the box is anchored in, so a caption "(Smith 2001)"
      in a text box was four citations.
    */
    function checkTextBoxReadOnce() {
      const paragraphs = parseDocXml(fixDocument(
        fixEnglish('The site is shown below.').replace('</w:p>', `${fixTextBox(fixEnglish('Map of the site (Smith 2001).'))}</w:p>`)));
      const texts = paragraphs.map(paragraph => paragraph.text);
      const cited = findInTextCites(paragraphs, []).filter(citation => citation.key === 'Smith 2001').length;
      return texts.join(' | ') === 'The site is shown below. | Map of the site (Smith 2001).' && cited === 1 ? []
        : [`The paragraphs read are ${JSON.stringify(texts)}, and "Smith 2001" is cited ${cited} times`];
    }

    /* A paragraph's tab stops (w:tabs in its properties) are w:tab elements
       as well, and were read as tab characters at its start. */
    function checkTabStopsAreNoText() {
      const xml = fixDocument(fixParagraph([['Results']], '<w:tabs><w:tab w:val="left" w:pos="851"/><w:tab w:val="right" w:pos="9072"/></w:tabs>'));
      const node = new DOMParser().parseFromString(xml, 'application/xml').getElementsByTagNameNS(FIX_W, 'p')[0];
      const { text } = extractTextFromParagraph(node, parseWordStyles(''));
      return text === 'Results' ? [] : [`The paragraph's text is ${JSON.stringify(text)}`];
    }

    /*
      A non-breaking hyphen is an element of its own in a run, and was not
      read: "SKB TR‑23‑01" was "SKB TR2301", and no citation. Nor was a
      symbol from a symbol font, which left two spaces, a finding of their
      own, where it stood between words, and "2 × 3" read "2  3". A Symbol-
      font character is that character, with or without Word's private-use
      offset; another font's is a placeholder.
    */
    function checkCharacterElements() {
      const [paragraph] = parseDocXml(fixDocument('<w:p><w:r><w:rPr><w:lang w:val="en-GB"/></w:rPr>'
        + '<w:t xml:space="preserve">As in SKB TR</w:t><w:noBreakHyphen/><w:t>23</w:t><w:noBreakHyphen/>'
        + '<w:t xml:space="preserve">01, the inflow </w:t><w:sym w:font="Wingdings" w:char="F0E0"/><w:t xml:space="preserve"> the outflow, 2 </w:t>'
        + '<w:sym w:font="Symbol" w:char="F0B4"/><w:t xml:space="preserve"> 3 </w:t><w:sym w:font="Symbol" w:char="6D"/><w:t>m.</w:t></w:r></w:p>'));
      const failures = [];
      if (paragraph.text !== 'As in SKB TR-23-01, the inflow \uFFFC the outflow, 2 \u00D7 3 \u03BCm.') failures.push(`The paragraph reads ${JSON.stringify(paragraph.text)}`);
      const keys = findInTextCites([paragraph], []).map(citation => citation.key);
      if (!keys.includes('SKB TR-23-01')) failures.push(`The citations found are ${JSON.stringify(keys)}`);
      return failures;
    }

    /* Text that a tracked change moved away (w:moveFrom) was read where it
       had been as well as where it went, and a deleted tab as a tab. */
    function checkMovedTextReadOnce() {
      const change = id => `w:id="${id}" w:author="Reviewer" w:date="2026-01-01T00:00:00Z"`;
      const paragraphs = parseDocXml(fixDocument(
        `<w:p><w:r><w:t>The flow is slow.</w:t></w:r><w:moveFrom ${change(1)}><w:r><w:t xml:space="preserve"> As shown by Smith (2001).</w:t></w:r></w:moveFrom>`
        + `<w:del ${change(2)}><w:r><w:tab/><w:delText>Old text.</w:delText></w:r></w:del></w:p>`
        + `<w:p><w:moveTo ${change(3)}><w:r><w:t>As shown by Smith (2001).</w:t></w:r></w:moveTo></w:p>`));
      const texts = paragraphs.map(paragraph => paragraph.text);
      const cited = findInTextCites(paragraphs, []).filter(citation => citation.key === 'Smith 2001').length;
      const raw = extractTextFromParagraph(new DOMParser().parseFromString(fixDocument(
        `<w:p><w:r><w:t>Kept</w:t></w:r><w:del ${change(4)}><w:r><w:tab/><w:delText>gone</w:delText></w:r></w:del><w:r><w:t>.</w:t></w:r></w:p>`), 'application/xml')
        .getElementsByTagNameNS(FIX_W, 'p')[0], parseWordStyles('')).text;
      return texts.join(' | ') === 'The flow is slow. | As shown by Smith (2001).' && cited === 1 && raw === 'Kept.' ? []
        : [`The paragraphs read are ${JSON.stringify(texts)}, "Smith 2001" is cited ${cited} times, and one with a deleted tab reads ${JSON.stringify(raw)}`];
    }

    /*
      A reference list ran on to the next heading that names an end
      (appendix, glossary …), past the next chapter: TR-23-01's empty
      References section took in the terms table of Appendix A, and a list
      under "Título 1", a heading whose style id does not say so, took in
      the chapter after it.
    */
    async function checkListEndsAtItsHeading() {
      const failures = [];
      await fixAnalyse('empty-list.docx', {
        'word/styles.xml': FIX_STYLES,
        'word/document.xml': fixDocument(fixEnglish('The site was described by Andersson (2010).') + fixStyled('References', 'Heading1')
          + fixEnglish('') + fixStyled('Terms and abbreviations', 'AppendixRubrik') + fixEnglish('Andersson J, 2010. A report on the site.'))
      });
      if (currentRefEntries.length) failures.push(`An empty References section has the entries ${JSON.stringify(currentRefEntries.map(entry => entry.body))}`);
      if (!/has no entries/.test(docInfo.textContent)) failures.push(`An empty References section is reported as: ${docInfo.textContent.slice(0, 160)}`);
      await fixAnalyse('next-chapter.docx', {
        'word/styles.xml': FIX_STYLES,
        'word/document.xml': fixDocument(fixEnglish('The site was described by Abarca and Molinero (2020).') + fixStyled('References', 'Ttulo1')
          + fixEnglish('Abarca, E., & Molinero, J. (2020). Flow models. Barcelona: Amphos 21.') + fixStyled('Input data', 'Ttulo1')
          + fixEnglish('Smith J, 2010. Data from the site.'))
      });
      const bodies = currentRefEntries.map(entry => entry.body);
      if (!bodies.length || bodies.some(body => /Input data|Smith J/.test(body))) failures.push(`The list under "Título 1" is ${JSON.stringify(bodies)}`);
      return failures;
    }

    /* A numbered reference list was read, and its citations "[1, 2]" were
       not looked for: every entry was uncited, and "[3]" with no entry no
       orphan. */
    async function checkNumberedCitations() {
      await fixAnalyse('numbered.docx', {
        'word/document.xml': fixDocument(fixEnglish('The flow was measured [1, 2] and modelled [3].') + fixStyled('References', 'Heading1')
          + fixEnglish('[1] Smith J, 2010. Flow in rock. Stockholm: Publisher.') + fixEnglish('[2] Jones K, 2011. Models of flow. Stockholm: Publisher.'))
      });
      const cited = currentRefEntries.map(entry => `${entry.key} cited ${entry.cites.length}`).join(', ');
      const orphans = currentReport.orphanCites.map(citation => citation.key).join(', ');
      return cited === '[1] cited 1, [2] cited 1' && orphans === '[3]' ? [] : [`Entries: ${cited}; orphan citations: ${orphans || 'none'}`];
    }

    /*
      A rule reported once in a paragraph however often it matched there,
      and once for each text it matched, so the second of two errors in a
      sentence was not listed. Each place is a finding with an id and a mark
      of its own, and the text at its place is what it matched: a check
      written as code, not as a pattern, recorded no place, and its two
      findings in a paragraph were taken for one and showed the first place
      twice.
    */
    async function checkRuleReportsEachPlace() {
      const text = 'The value was 20% of the total and 30% of the rest (Smith, 2010) (Jones, 2012).';
      await fixAnalyse('twice.docx', { 'word/document.xml': fixDocument(fixEnglish(text) + fixStyled('References', 'Heading1') + fixEnglish('Brown B, 2002. Totals. Stockholm: Publisher.')) });
      const all = RULE_FAMILIES.flatMap(([family]) => currentRuleFindings[family].map(item => ({ ...item, family }))).filter(item => item.paragraphIndex === 0);
      const at = (item, value) => item.matchStart >= text.indexOf(value) && item.matchEnd <= text.indexOf(value) + value.length;
      const failures = [];
      for (const [first, second] of [['20%', '30%'], ['Smith, 2010', 'Jones, 2012']]) {
        const rules = new Set(all.filter(item => at(item, first)).map(item => item.ruleId));
        if (!rules.size) failures.push(`Nothing was reported on "${first}"`);
        for (const ruleId of rules) {
          if (!all.some(item => item.ruleId === ruleId && at(item, second))) failures.push(`${ruleId} reported "${first}" and not "${second}"`);
        }
      }
      for (const name of ['id', 'mark']) {
        const names = analysis.findings.map(item => item[name]);
        if (names.some(value => !value) || new Set(names).size !== names.length) failures.push(`Findings share their ${name}: ${names.join(', ')}`);
      }
      for (const item of all) {
        const there = text.slice(item.matchStart, item.matchEnd);
        if (there !== item.match) failures.push(`${item.ruleId} found "${item.match}" where the text reads "${there}"`);
      }
      return failures;
    }

    /*
      SKB numbers figures, tables and equations by chapter with a hyphen.
      "Figure 1-2" was reported as two adjacent figures joined by a dash,
      "Tables 5-6 and 5-8" as a range and a subtraction, and an equation's
      number, "(2-1)", as a subtraction. Two adjacent figures joined by an
      en dash, a subtraction, and a range of years are still reported, in
      parentheses too.
    */
    async function checkElementNumbers() {
      const numbers = 'As Figure 1-2 shows, Tables 5-6 and 5-8 and equations (6-2) and (6-3) agree, see Figures 3-19 to 3-21.';
      const wrong = 'Figures 1-2\u20131-3 show that the difference 7-4 is small.';
      await fixAnalyse('numbers.docx', { 'word/document.xml': fixDocument(fixEnglish(numbers) + fixEnglish('(2-1)') + fixEnglish(wrong)
        + fixEnglish('620 (679-59)') + fixEnglish('(2021-2025)')) });
      const found = currentRuleFindings.official
        .filter(item => /adjacent|subtraction|en-dash-not-a-hyphen/.test(item.ruleId))
        .map(item => `${item.paragraphIndex}: ${item.match}`).sort();
      const expected = ['2: 7-4', '2: Figures 1-2\u20131-3', '3: 679-59', '4: 2021-2025'];
      return JSON.stringify(found) === JSON.stringify(expected) ? [] : [`The findings on hyphens are ${JSON.stringify(found)}`];
    }

    /*
      "Ag-108m" and "Nb-93m", metastable nuclides, were reported as 108 and
      93 metres written without a space: once a non-breaking hyphen was read,
      in every report that names one. A number and its unit are still.
    */
    async function checkNuclidesAreNoQuantities() {
      await fixAnalyse('nuclides.docx', { 'word/document.xml': fixDocument(fixEnglish('Ag-108m and Nb-93m are released 5m below the surface.')) });
      const found = currentRuleFindings.official.filter(item => /numerical-value-and-a-u/.test(item.ruleId)).map(item => item.match);
      return JSON.stringify(found) === '["5m"]' ? [] : [`The unit findings are ${JSON.stringify(found)}`];
    }

    /*
      zoterify.html and skbref.html each read a Zotero field's data their
      own way, and skbref.html's did not know the "uri" of fields written by
      early versions of Zotero: such a citation linked to no item.
    */
    async function checkZoteroFieldItems() {
      const instruction = 'ADDIN ZOTERO_ITEM CSL_CITATION {"citationID":"a1","properties":{"formattedCitation":"(Smith 2001)"},'
        + '"citationItems":[{"id":1,"uri":["http://zotero.org/users/local/abc/items/ABCD2345"],'
        + '"itemData":{"id":1,"type":"report","title":"A {braced} title","author":[{"family":"Smith","given":"J"}],"issued":{"date-parts":[[2001]]}}}]}';
      const field = `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve">${fixXml(instruction)}</w:instrText></w:r>`
        + '<w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>(Smith 2001)</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>';
      await fixAnalyse('field.docx', {
        'word/document.xml': fixDocument(fixEnglish('The flow is slow ').replace('</w:p>', `${field}<w:r><w:t>.</w:t></w:r></w:p>`)
          + fixStyled('References', 'Heading1') + fixEnglish('Smith J, 2001. A braced title. Stockholm: Publisher.'))
      });
      const citation = currentReport.orphanCites.concat(currentRefEntries.flatMap(entry => entry.cites)).find(item => item.key === 'Smith 2001');
      const keys = JSON.stringify(citation?.zoteroItemKeys);
      return citation?.citationSource === 'zotero' && keys === '["ABCD2345"]' ? []
        : [`"(Smith 2001)" is a ${citation?.citationSource} citation linked to ${keys}`];
    }

    /* A language range's offsets were moved with the paragraph's trimmed
       white space, and its text was not: the range shown said " Results". */
    function checkLanguageRangeText() {
      const [paragraph] = parseDocXml(fixDocument(fixEnglish('  The flow is slow.  ')));
      return paragraph.languageRanges
        .filter(range => range.text !== paragraph.text.slice(range.start, range.end))
        .map(range => `The range ${range.start}–${range.end} of ${JSON.stringify(paragraph.text)} says its text is ${JSON.stringify(range.text)}`);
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
      ['Text that is cut is cut before it is escaped', checkCutBeforeEscaped],
      ['A saved file\'s address is let go after the download starts', checkSavesLetGoLater],
      ['Every save clicks a link that is in the document', checkSaveLinksInDocument],
      ['Formatted references are forgotten with their analysis', checkFormattedReferencesForgotten],
      ['Rule-pack rules without g, or with empty matches, finish', checkRulePacksFinish],
      ['Properties a tracked change replaced are not read as current', checkTrackedChangeProperties],
      ['"New document" forgets the document', checkNewDocumentForgets],
      ['Parts are listed in the order of their numbers', checkPartOrder],
      ['The site header is above the page\'s own layers', checkHeaderAboveLayers],
      ['A text box\'s paragraphs are read once, on their own', checkTextBoxReadOnce],
      ['A paragraph\'s tab stops are no text', checkTabStopsAreNoText],
      ['Non-breaking hyphens and symbols are read', checkCharacterElements],
      ['Text a tracked change moved away or deleted is not read', checkMovedTextReadOnce],
      ['A reference list ends at the next heading of its level', checkListEndsAtItsHeading],
      ['A numbered list\'s citations are found', checkNumberedCitations],
      ['A rule reports each place it matches in a paragraph', checkRuleReportsEachPlace],
      ['Figure, table and equation numbers are no ranges', checkElementNumbers],
      ['A metastable nuclide is no quantity with a unit', checkNuclidesAreNoQuantities],
      ['A Zotero field from an early version links to its item', checkZoteroFieldItems],
      ['A language range\'s text is the text at its offsets', checkLanguageRangeText]
    ].map(([name, run]) => Object.freeze({ name, run })));
