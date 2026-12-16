/* ==========================================================================
   SKB REFERENCE CHECKER — analyse

   handleFile: the pipeline both formats run through, from the dropped file
   to the rendered report.

   One of the skbref-*.js classic scripts, which share one global scope; the
   four-space indent is deliberate (README-skbref.md says why).
   ========================================================================== */
'use strict';

    async function handleFile(file) {
      const lowered = file.name.toLowerCase();
      const isPdf = lowered.endsWith('.pdf');
      if (!isPdf && !lowered.endsWith('.docx')) {
        notifyUser('This page reads .docx and .pdf reports. Choose one of those.');
        return;
      }
      /*
        The file is read into memory in full, so a mis-dragged archive used to
        give no error and no progress — just a tab that stopped responding.
      */
      const size = kvotFileTooLarge(file);
      if (size.tooLarge) {
        notifyUser(size.reason);
        return;
      }
      currentFile = file;
      currentFormat = isPdf ? 'pdf' : 'docx';
      dropzone.style.display = 'none';
      currentFilename = file.name;
      setProgress(5);
      showStatus('Reading file…');
      /* The notice describes the document on screen. Clear it before reading a
         new one, or a file that fails to open leaves the previous file's notice
         standing over an error message. */
      renderFormatNotice(null);
      try {
        /* A footnote, header or comment is searched for citations and checked
           against the rules, but is never where the reference list is. */
        const { paragraphs, auxiliaryParagraphs, diagnostics = null } = isPdf
          ? await readPdfDocument(file)
          : await readDocxDocument(file);
        const capabilities = diagnostics
          ? { ...FULL_CAPABILITIES, ...SkbPdf.PDF_CAPABILITIES, 'character-styles': diagnostics.characterStyles }
          : FULL_CAPABILITIES;
        renderFormatNotice(diagnostics);
        const allParagraphs = [...paragraphs, ...auxiliaryParagraphs];
        const languageProfile = calculateDocumentLanguage(allParagraphs);
        const isSwedish = languageProfile.language === 'sv';
        currentLanguage = isSwedish ? 'sv' : 'en';
        setProgress(42);
        showStatus('Finding reference list…');
        await yieldToBrowser();
        const { refListParagraphs, bodyParagraphs, refListStart, refListEnd } = splitAtRefList(paragraphs);
        const citingParagraphs = [...bodyParagraphs, ...auxiliaryParagraphs];
        /*
          Mark the reference list before any rule runs. Terminology preferences
          apply to what SKB writes, not to the titles of the works being cited,
          which must be reproduced exactly as published.
        */
        for (const paragraph of refListParagraphs) paragraph.isReferenceList = true;
        setProgress(45);
        showStatus('Applying rules…');
        await yieldToBrowser();
        const review = findForbiddenWordMatches(allParagraphs);
        const official = [
          ...findOfficialSkbTextIssues(allParagraphs, languageProfile, capabilities),
          ...findFormattingIssues(allParagraphs, capabilities)
        ];
        const citation = findPotentialInvalidCitations(citingParagraphs);
        console.info('Reference-list detection', {
          totalParagraphCount: paragraphs.length,
          refListStart,
          refListEnd,
          referenceParagraphCount: refListParagraphs.length,
          paragraphsAroundStart: paragraphs
            .slice(Math.max(0, refListStart - 3), refListStart + 8)
            .map((item, offset) => ({
              index: Math.max(0, refListStart - 3) + offset,
              style: item.style,
              text: item.text
            })),
          firstReferenceParagraphs: refListParagraphs.slice(0, 8).map(item => item.text)
        });
        setProgress(58);
        showStatus('Extracting references…');
        await yieldToBrowser();
        const refEntries = extractRefEntries(refListParagraphs);
        official.push(
          ...findOfficialSkbReferenceIssues(refEntries, refListParagraphs, isSwedish, capabilities),
          ...findReferenceListOrderIssues(refEntries),
          ...findYearSuffixIssues(refEntries)
        );
        currentRuleFindings = deduplicateRuleFindings(official, citation, review);
        setProgress(70);
        showStatus('Finding in-text citations…');
        await yieldToBrowser();
        const inTextCites = findInTextCites(citingParagraphs, refEntries);
        setProgress(82);
        showStatus('Cross-referencing…');
        await yieldToBrowser();
        const report = attachOrphanSuggestions(crossReference(refEntries, inTextCites));
        currentReport = report;
        currentRefEntries = refEntries;
        setProgress(92);
        showStatus('Checking SKB format rules…');
        await yieldToBrowser();
        const formatIssues = checkSkbFormat(refEntries);
        for (const duplicates of report.duplicateKeys) {
          for (const entry of duplicates) {
            formatIssues.push({
              key: entry.key,
              issue: `Duplicate key in reference list — ${duplicates.length} entries share the same key`,
              severity: 'error'
            });
          }
        }
        setProgress(100);
        hideStatus();
        setTimeout(hideProgress, 450);
        renderResults({
          filename: file.name,
          paragraphCount: allParagraphs.length,
          refListStart,
          languageProfile,
          entries: refEntries,
          citations: inTextCites,
          report,
          formatIssues,
          findings: currentRuleFindings
        });
      } catch (error) {
        hideStatus();
        hideProgress();
        results.innerHTML = `<div class="analysis-error"><strong>Error:</strong> ${escHtml(error.message)}</div>`;
        resetBtn.classList.add('show');
      }
    }
