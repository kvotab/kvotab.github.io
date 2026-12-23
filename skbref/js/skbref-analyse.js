/* ==========================================================================
   SKB REFERENCE CHECKER — analyse

   Reading a report and running every check on it, start to finish: the .docx
   and .pdf readers, the reference list, the citations and the three rule
   sets. A setting changed runs the checks again without reading the file.

   One of the skbref-*.js classic scripts, which share one global scope
   (README-skbref.md has the load order).
   ========================================================================== */
'use strict';

/* The document as it was read, and what the checks found in it. */
let currentDocument = null;
let analysis = null;

/* What was found the last time a file of this name was read, to say what is
   solved and what is new. */
const earlierReadings = new Map();

/*
  Read a report and check it. handle is the file's own handle where the
  browser gave one, by which the file is read again after it was saved.
*/
async function handleFile(file, handle = null) {
  const lowered = file.name.toLowerCase();
  const isPdf = lowered.endsWith('.pdf');
  if (!isPdf && !lowered.endsWith('.docx')) {
    notifyUser(`This page reads .docx and .pdf reports. ${/\.(?:doc|docm|dot[xm]?|odt|rtf)$/.test(lowered)
      ? 'In Word, save this one as “Word Document (.docx)” and open that.' : 'Choose one of those.'}`);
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
  currentFilename = file.name;
  dropzone.hidden = true;
  setProgress(5);
  say('Reading the file…');
  /* The notice describes the document on screen. Clear it before reading a
     new one, or a file that fails to open leaves the previous file's notice
     standing over an error message. */
  renderFormatNotice(null);
  try {
    if (!file.size) throw new Error('There is nothing in it: the file is empty.');
    /* A footnote, header or comment is searched for citations and checked
       against the rules, but is never where the reference list is. */
    const { paragraphs, auxiliaryParagraphs, diagnostics = null, bytes = null } = isPdf
      ? await readPdfDocument(file)
      : await readDocxDocument(file);
    /* Another file was chosen while this one was read. */
    if (currentFile !== file) return;
    currentDocument = {
      file, handle, format: currentFormat, filename: file.name, modified: file.lastModified, readAt: new Date(),
      main: paragraphs, all: [...paragraphs, ...auxiliaryParagraphs], diagnostics,
      /* A Word file as it was read: the copy with comments is made of it. */
      bytes,
      capabilities: diagnostics
        ? { ...FULL_CAPABILITIES, ...SkbPdf.PDF_CAPABILITIES, 'character-styles': diagnostics.characterStyles }
        : FULL_CAPABILITIES
    };
    renderFormatNotice(diagnostics);
    await checkCurrentDocument();
  } catch (error) {
    if (currentFile !== file) return;
    currentDocument = null;
    hideProgress();
    showReadingError(error);
  }
}

/* Run the checks on the document that is open, and show what they found. */
async function checkCurrentDocument() {
  const document = currentDocument;
  if (!document) return;
  const found = await runChecks(document, async (value, message) => {
    setProgress(value);
    say(message);
    await yieldToBrowser();
  });
  if (document !== currentDocument) return;
  const last = analysis;
  const before = earlierReadings.get(document.filename);
  if (before && before.document !== document) found.changed = compareReadings(before, found.findings);
  else if (analysis?.document === document) found.changed = analysis.changed;
  earlierReadings.set(document.filename, { document, readAt: document.readAt, findings: found.findings, marks: new Set(found.findings.map(({ mark }) => mark)) });
  analysis = found;
  currentLanguage = found.isSwedish ? 'sv' : 'en';
  currentReport = found.report;
  currentRefEntries = found.entries;
  currentRuleFindings = found.byFamily;
  setProgress(100);
  setTimeout(hideProgress, 450);
  renderResults(found, last);
}

/*
  Every check, on a document as currentDocument holds one. Nothing here reads
  or changes the page.
*/
async function runChecks(document, step = async () => {}) {
  const { main, all, capabilities, filename } = document;
  /* What a comment in Word says is no part of the report. */
  const checked = settings.comments ? all : all.filter(paragraph => !/comments\.xml$/.test(paragraph.sourcePart || ''));
  const inMain = new Set(main);
  const auxiliary = checked.filter(paragraph => !inMain.has(paragraph));
  const detected = calculateDocumentLanguage(checked);
  const profile = settings.language === 'auto' ? detected : { ...detected, language: settings.language, chosen: true };
  const isSwedish = profile.language === 'sv';

  await step(42, 'Finding the reference list…');
  for (const paragraph of all) delete paragraph.isReferenceList;
  const { refListParagraphs, bodyParagraphs, refListStart } = splitAtRefList(main);
  const citing = [...bodyParagraphs, ...auxiliary];
  /*
    Mark the reference list before any rule runs. Terminology preferences
    apply to what SKB writes, not to the titles of the works being cited,
    which must be reproduced exactly as published.
  */
  for (const paragraph of refListParagraphs) paragraph.isReferenceList = true;
  const outline = readOutline(main);
  const tables = tableNames(main);

  await step(45, 'Applying the rules…');
  const review = findForbiddenWordMatches(checked);
  const official = [
    ...findOfficialSkbTextIssues(checked, profile, capabilities),
    ...findFormattingIssues(checked, capabilities),
    ...findLoneParentheses(checked, capabilities)
  ];
  const citation = findPotentialInvalidCitations(citing);
  await step(58, 'Reading the figures, tables and sections…');
  const { issues: crossReferences, captions } = checkCrossReferences(checked, capabilities);

  await step(66, 'Reading the reference list…');
  const entries = extractRefEntries(refListParagraphs);
  official.push(
    ...crossReferences,
    ...findOfficialSkbReferenceIssues(entries, refListParagraphs, isSwedish, capabilities),
    ...findReferenceListOrderIssues(entries),
    ...findYearSuffixIssues(entries)
  );
  const formatIssues = checkSkbFormat(entries);
  for (const { entry, check, issue, severity, match } of formatIssues) {
    official.push(entryIssue(check, entry, { match, description: issue, severity: { warn: 'warning' }[severity] || severity }));
  }

  await step(76, 'Finding the citations…');
  const own = normaliseKey(ownReportNumber(main, filename));
  const citations = findInTextCites(citing, entries).filter(item => normaliseKey(item.key) !== own);
  official.push(...findCitationFormIssues(citations, all, isSwedish));
  await step(88, 'Comparing the citations with the list…');
  const report = attachOrphanSuggestions(crossReference(entries, citations), entries);

  await step(94, 'Sorting what was found…');
  const isOn = item => ruleSwitches.get(item.ruleId) !== false;
  const kept = deduplicateRuleFindings(official.filter(isOn), citation.filter(isOn), withoutStandIns(review.filter(isOn), official.filter(item => !isOn(item))));
  const list = { heading: refListStart < 0 ? null : main[refListStart], isWaiting: refListParagraphs.some(({ text }) => ZOTERO_NOTICE.test(text)) };
  const byFamily = { match: findMatchIssues(report, entries, all, list).filter(isOn), ...kept };
  if (settings.tables) {
    /* Each part of the file counts its tables from 0. */
    const tableOf = item => { const { table, sourcePart } = all[item.paragraphIndex] || {}; return table ? `${sourcePart} ${table.id}` : null; };
    for (const family of ['official', 'citation', 'review']) byFamily[family] = foldTableFindings(byFamily[family], tableOf);
  }
  const findings = listFindings(byFamily, all, tables);
  return { document, all, main, outline, tables, captions, profile, isSwedish, refListStart, entries, citations, report, formatIssues, byFamily, findings, changed: null };
}
