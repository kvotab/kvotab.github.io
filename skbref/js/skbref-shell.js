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
    const NO_RULE_FINDINGS = Object.freeze({ match: [], official: [], citation: [], review: [] });
    let currentRuleFindings = NO_RULE_FINDINGS;
    let currentRefEntries = [];
    const activeInlineZoteroSearches = new Map();
    const zoteroSearchCache = new Map();

    /* What was done or went wrong, said at the foot of the settings column;
       tone is 'ok', 'warn' or nothing. */
    function say(message, tone = '') {
      statusMsg.textContent = message;
      statusBar.className = `sr-status${tone ? ` ${tone}` : ''}`;
    }
    const NOTHING_OPEN = 'No report is open.';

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

    /* Close the report: nothing of it stays, or a rule pack changed
       afterwards would bring it back on to the page. */
    function resetUI() {
      stopZoteroSearches();
      forgetZoteroResults();
      currentDocument = null;
      analysis = null;
      currentReport = null;
      currentRuleFindings = NO_RULE_FINDINGS;
      currentRefEntries = [];
      currentFile = null;
      currentFormat = 'docx';
      currentFilename = '';
      currentLanguage = 'en';
      fileInput.value = '';
      renderFormatNotice(null);
      summaryCards.classList.remove('show');
      summaryCards.innerHTML = '';
      results.innerHTML = '';
      hideProgress();
      drawFrameFor(null);
      say(NOTHING_OPEN);
      viewsChanged();
      showTab('overview');
    }
