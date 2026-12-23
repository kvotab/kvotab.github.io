/* ==========================================================================
   SKB REFERENCE CHECKER — boot

   Everything the page does at load: rule metadata, the event wiring and the
   initial state of the panels. The other modules only declare; this one,
   loaded last, runs.

   One of the skbref-*.js classic scripts, which share one global scope
   (README-skbref.md has the load order).
   ========================================================================== */
'use strict';

/* Give every rule its id, name and legacy ids before anything reads them. */
ensureRuleMetadata(FORBIDDEN_WORD_RULES, 'review', { category: 'terminology', severity: 'review', flags: 'gu' });
ensureRuleMetadata(POTENTIAL_INVALID_CITATION_RULES, 'citation', { category: 'citation', topic: 'citations', severity: 'warning', flags: 'gu' });
ensureRuleMetadata(OFFICIAL_SKB_TEXT_RULES, 'official', { category: 'technical', severity: 'warning', flags: 'gu' });
ensureCheckMetadata(CODED_CHECKS);

/* The (i) panels, the frame (tabs, settings column, files, keys) and the Help. */
KvotInfo.setup({ topics: INFO_TOPICS, onMore: ({ id }) => showHelp(id) });
wireFrame();
buildHelpList();

/* What is saved. */
$('export-word-btn').addEventListener('click', saveWordWithComments);
$('export-excel-btn').addEventListener('click', saveExcelWorkbook);
downloadResultsBtn.addEventListener('click', downloadAnalysisReport);
downloadRuleSummaryBtn.addEventListener('click', downloadRuleSummaryCsv);

/* The Zotero library: each field acts as it is changed. */
for (const field of document.querySelectorAll('#zotero-settings input:not([type="file"]), #zotero-settings select')) {
  field.addEventListener('change', () => { updateZoteroSettingsVisibility(); applyZoteroSettings(); });
}
for (const field of [zoteroMatchLevel, zoteroYearTolerance, zoteroDbScope]) field.addEventListener('change', zoteroSourceChanged);
zoteroTestLocalAccess.addEventListener('click', testLocalZoteroAccess);
$('zotero-reset-settings').addEventListener('click', restoreDefaultZoteroSettings);
$('zotero-db-open').addEventListener('click', () => zoteroDbFile.click());
zoteroDbFile.addEventListener('change', async () => { const files = [...zoteroDbFile.files]; zoteroDbFile.value = ''; await addZoteroDatabaseFiles(files); });
readKeptZoteroSettings();

/* Last: these read what is stored into the panels set up above. */
initialiseRulePackControls();
countRulesOff();
viewsChanged();
