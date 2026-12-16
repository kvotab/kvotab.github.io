/* ==========================================================================
   SKB REFERENCE CHECKER — shell

   The state of the analysis on screen, and the status line, progress bar
   and reset that frame every run.

   One of the skbref-*.js classic scripts, which share one global scope; the
   four-space indent is deliberate (README-skbref.md says why).
   ========================================================================== */
'use strict';

    let currentFile = null;
    let currentFormat = 'docx';
    let currentFilename = '';
    /* 'sv' or 'en': the language the report is written in, which decides the
       Swedish or English forms of a formatted reference. */
    let currentLanguage = 'en';
    let currentReport = null;
    let currentRuleFindings = { official: [], citation: [], review: [] };
    let currentRefEntries = [];
    const activeInlineZoteroSearches = new Map();
    const zoteroSearchCache = new Map();

    function showStatus(message) { statusMsg.textContent = message; statusBar.classList.add('show'); }
    function hideStatus() { statusBar.classList.remove('show'); }
    function setProgress(value, indeterminate = false) {
      progressTrack.classList.add('show');
      progressTrack.classList.toggle('indeterminate', indeterminate);
      const safeValue = Math.max(0, Math.min(100, Number(value) || 0));
      progressFill.style.width = indeterminate ? '' : `${safeValue}%`;
      progressTrack.setAttribute('aria-valuenow', String(Math.round(safeValue)));
    }
    function hideProgress() {
      progressTrack.classList.remove('show', 'indeterminate');
      progressFill.style.width = '0%';
      progressTrack.setAttribute('aria-valuenow', '0');
    }
    function yieldToBrowser() { return new Promise(resolve => setTimeout(resolve, 0)); }

    function resetUI() {
      for (const controller of activeInlineZoteroSearches.values()) controller.abort();
      activeInlineZoteroSearches.clear();
      zoteroFormattedReferenceStore.clear();
      dropzone.style.display = '';
      statusBar.classList.remove('show');
      docInfo.classList.remove('show');
      renderFormatNotice(null);
      summaryCards.classList.remove('show');
      results.innerHTML = '';
      hideProgress();
      resultActions.classList.remove('show');
      resetBtn.classList.remove('show');
      fileInput.value = '';
      currentReport = null;
      currentRuleFindings = { official: [], citation: [], review: [] };
      currentRefEntries = [];
      /* Forgotten too, or a rule pack changed after "New document" would
         bring the last report back on to the page. */
      currentFile = null;
      currentFormat = 'docx';
      currentFilename = '';
      currentLanguage = 'en';
    }
