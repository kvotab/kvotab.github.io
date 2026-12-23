/* ==========================================================================
   SKB REFERENCE CHECKER — tests: what is made of the findings

   The list of findings with their places and words, two readings compared,
   what is saved as CSV, web page, workbook and Word copy, the example, and
   the links of the Help. The reports are made by suite-checks.js, which is
   loaded before this. test-page.py runs this in skbref.html; each run…Tests
   function returns its failures, an empty list when it passes.
   ========================================================================== */
'use strict';

    /* One finding or more of most kinds: in the text, a heading, a caption, a
       table, a footnote, a page header and the list. */
    const RESULT_LINES = [
      '# Flow',
      'The flow is slow (Alder 2004, Larsson 1997){note:See Birch & Elm (2005).}.',
      'It holds 20% of the salt & <b>more</b>, as Zorn et al. (2003) found, see Figure 1-1.',
      '= Figure 1-1. The hill.',
      '## Rock',
      '| Rock | 2.4E-05 |',
      '| Sand | 3.1E-05 |',
      '| Clay | 4.1E-05 |',
      'The rock holds 30% of it (Zorn et al. 2003), and the sand holds 40% of it.',
      '#! References',
      '{b:Alder A, 2004.} Wells in hills. Hilltown: The Survey.',
      '{b:Larson L, 1997.} Wells in rock. Hilltown: The Survey.',
      '{b:Oak O, 2012.} Wells in sand. Hilltown: The Survey.'
    ];
    const PERCENT = 'Use a non-breaking space between a number and % or ‰.';

    /* Opens a report as a dropped file is opened, under a name of its own. */
    async function openLines(lines, more = {}) {
      await handleFile(await reportFile(lines, more));
      return analysis;
    }

    /* What the page saves while work runs: [{content, type, name}]. */
    async function savedBy(work) {
      const saved = [], real = window.downloadFile;
      window.downloadFile = (content, type, name) => { saved.push({ content, type, name }); };
      try { await work(); } finally { window.downloadFile = real; }
      return saved;
    }
    const same = (failures, what, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) failures.push(`${what}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`); };
    function forgetTicks() { doneMarks.clear(); keepWrite('done', {}); }

    /* ── The list ───────────────────────────────────────────────────────── */

    /* Every finding with a place has its words at it, an id and a mark no
       other has, a level, a topic and a rule that the Rules tab knows. */
    function faultsOfFindings({ findings, all }) {
      const faults = [], ids = new Set(), marks = new Set();
      for (const finding of findings) {
        const name = `${finding.ruleId} “${finding.match}”`;
        if (Number.isFinite(finding.matchStart) && all[finding.paragraphIndex].text.slice(finding.matchStart, finding.matchEnd) !== finding.match) {
          faults.push(`${name} is not at its place, “${all[finding.paragraphIndex].text.slice(finding.matchStart, finding.matchEnd)}”`);
        }
        if (ids.has(finding.id)) faults.push(`${name} has the id of another`);
        if (marks.has(finding.mark)) faults.push(`${name} has the mark of another`);
        ids.add(finding.id);
        marks.add(finding.mark);
        if (!LEVELS[finding.level] || !RULE_TOPICS[finding.topic]) faults.push(`${name} has the level ${finding.level} and the topic ${finding.topic}`);
        if (!ruleCatalogue().has(finding.ruleId)) faults.push(`${name} has a rule that is not under Rules`);
        if (!placeText(finding.place)) faults.push(`${name} has no place in words`);
      }
      return faults;
    }

    async function runFindingListTests() {
      forgetTicks();
      const found = await openLines(RESULT_LINES, { header: 'Page head with 50% in it' }), failures = faultsOfFindings(found);
      const at = (rule, match) => found.findings.filter(finding => (finding.ruleId === rule || finding.description === rule) && (!match || finding.match === match)).map(finding => `${finding.match} | ${placeText(finding.place)}`);
      same(failures, 'The percentages', at(PERCENT), ['20% | 1 Flow', '30% | 1.1 Rock', '40% | 1.1 Rock', '50% | Header 1']);
      same(failures, 'The source that is not listed', at(CODED_CHECKS.notListed.id), ['Zorn et al. (2003) | 1 Flow', 'Birch & Elm (2005) | Footnote 1']);
      same(failures, 'It is one finding with its places', found.findings.find(finding => finding.citationKey === 'Zorn et al. 2003')?.citations.length, 2);
      same(failures, 'The source written otherwise', at(CODED_CHECKS.citedOtherwise.id), ['Larsson 1997 | 1 Flow']);
      same(failures, 'The entry that is never cited', at(CODED_CHECKS.notCited.id), ['Oak O, 2012 | References']);
      const table = found.findings.filter(finding => finding.ruleId === 'technical-scientific-notation-e-table');
      same(failures, 'The table is one finding', table.map(finding => [finding.match, placeText(finding.place), findingPlaces(finding)]), [['2.4E-05', '1.1 Rock · Table, row 1', 3]]);
      same(failures, 'The rules with the heaviest first', [...new Set(findingsByRule(found.findings).map(({ first }) => first.level))], ['fix', 'judge', 'minor'].filter(level => found.findings.some(finding => finding.level === level)));

      /* The words to look for in Word are in the report once. */
      const [second] = found.findings.filter(finding => finding.match === '30%');
      same(failures, 'The words for Word’s search', searchWords(second), '30%');
      const repeated = await openLines(['# Flow', 'The hill holds 20% of it.', 'The well holds 20% of it.'], { name: 'twice.docx' });
      same(failures, 'Words that are there twice', repeated.findings.filter(finding => finding.match === '20%').map(searchWords), ['hill holds 20% of it.', 'well holds 20% of it.']);

      /* The sources and why some need no entry. */
      const { report } = await openLines(['# Flow', 'It is slow (Alder 2004, Holly H 1999, personal communication).', '#! References', RESULT_LINES[10], RESULT_LINES[12]], { name: 'sources.docx' });
      same(failures, 'The sources', citedSources().map(({ name, state }) => `${name} ${state}`), ['Alder 2004 listed', 'Holly H 1999 given']);
      same(failures, 'The entries nobody cites', report.uncitedRefs.map(({ key }) => key), ['Oak 2012']);

      /* A rule switched off is not said by the one that stands behind it. */
      await openLines(['# Flow', 'It holds 20% of 1200000 pieces at 20°C and is 20mm wide.'], { name: 'behind.docx' });
      const told = () => analysis.findings.map(({ ruleId }) => ruleId);
      for (const { id, description, pattern, coveredBy } of activeReviewRules().filter(rule => rule.coveredBy)) {
        const name = `${description} (${pattern})`, { rule } = ruleCatalogue().get(coveredBy);
        same(failures, `${name}: the guide’s rule and the one behind it`, [told().includes(coveredBy), told().includes(id)], [true, false]);
        switchRule(rule, false);
        await checkCurrentDocument();
        same(failures, `${name}: with the guide’s rule switched off`, [told().includes(coveredBy), told().includes(id)], [false, false]);
        switchRule(rule, true);
        await checkCurrentDocument();
      }
      return failures;
    }

    /* ── Read again ─────────────────────────────────────────────────────── */

    async function runReadingAgainTests() {
      const failures = [];
      forgetTicks();
      const first = await openLines(RESULT_LINES, { name: 'again.docx' });
      same(failures, 'A first reading is compared with nothing', first.changed ?? null, null);
      markFindings(first.findings.filter(finding => finding.match === '30%'), true);

      /* The report has moved on: a chapter before the first, one fault put
         right and one new. */
      const lines = ['# Hill', 'The hill is old.', ...RESULT_LINES].map(line => line.replace('20% of the salt', '20\u00a0% of the salt').replace('The rock holds', 'The rock is 5 % salt and holds'));
      const second = await openLines(lines, { name: 'again.docx' });
      const words = findings => findings.map(finding => finding.match);
      same(failures, 'What is solved', words(second.changed.gone), ['20%', '30%']);
      same(failures, 'What is new', words(second.findings.filter(({ mark }) => second.changed.fresh.has(mark))), ['5 %', '30%']);
      same(failures, 'A tick on words that have changed', words(second.findings.filter(findingIsDone)), []);

      /* The words and those around them as they were: the tick stays. */
      const third = await openLines(['# Hill', 'The hill is old.', ...RESULT_LINES], { name: 'again.docx' });
      same(failures, 'A tick on words that have moved', words(third.findings.filter(findingIsDone)), ['30%']);
      const other = await openLines(RESULT_LINES, { name: 'another-version.docx' });
      same(failures, 'A tick in another file', words(other.findings.filter(findingIsDone)), ['30%']);
      same(failures, 'Another file is compared with nothing', other.changed ?? null, null);
      forgetTicks();
      return failures;
    }

    /* ── What is saved ──────────────────────────────────────────────────── */

    async function runExportTests() {
      const failures = [];
      forgetTicks();
      const found = await openLines([...RESULT_LINES.slice(0, 9), '=1+1 holds 60% of it.', ...RESULT_LINES.slice(9)], { name: 'My report (2).docx' });
      markFindings(found.findings.filter(finding => finding.match === '40%'), true);
      const rules = findingsByRule(found.findings);

      const [csv] = await savedBy(downloadRuleSummaryCsv), rows = csv.content.split('\r\n');
      same(failures, 'The CSV’s name', csv.name, 'My-report-2--rule-summary.csv');
      same(failures, 'The CSV has a row for each rule', rows.length, rules.length + 1);
      const percent = rows.find(row => row.startsWith(`"${PERCENT}`)) || '';
      if (!percent.includes('"4","1"')) failures.push(`The CSV says of the percentages ${percent.slice(0, 200)}`);
      if (rows.some(row => /(?:^|,)"[=+@]/.test(row))) failures.push('The CSV has a cell that a spreadsheet would calculate');

      const [page] = await savedBy(downloadAnalysisReport), shown = new DOMParser().parseFromString(page.content, 'text/html');
      same(failures, 'The web page’s name', page.name, 'My-report-2--analysis.html');
      same(failures, 'The web page’s sources', [...shown.querySelectorAll('#sources + table tbody th')].map(cell => cell.firstChild.textContent.trim()), citedSources().map(({ name }) => name));
      same(failures, 'The web page’s list', [...shown.querySelectorAll('#list + table tbody tr')].map(row => row.cells[0].textContent), found.entries.map(({ body }) => body));
      same(failures, 'The web page marks the words', [...shown.querySelectorAll('.places mark')].filter(mark => /%$/.test(mark.textContent)).map(mark => mark.textContent), ['20%', '30%', '60%']);
      same(failures, 'The web page runs and fetches nothing', shown.querySelectorAll('script, link, img, iframe, [onclick], .places b').length, 0);
      if (!shown.body.textContent.includes('1 finding was ticked off')) failures.push('The web page does not say what was ticked off');
      if (!shown.body.textContent.includes('salt & <b>more</b>')) failures.push('The web page does not show the report’s own markup as text');

      const book = await JSZip.loadAsync(await buildWorkbook()), read = name => book.file(name).async('string');
      same(failures, 'The workbook’s sheets', [...(await read('xl/workbook.xml')).matchAll(/<sheet name="([^"]*)"/g)].map(match => match[1]), ['Findings', 'Sources cited', 'Reference list', 'About']);
      const lengths = [];
      for (const number of [1, 2, 3]) lengths.push([...(await read(`xl/worksheets/sheet${number}.xml`)).matchAll(/<row /g)].length - 1);
      same(failures, 'The workbook’s rows', lengths, [found.findings.length, citedSources().length, found.entries.length]);
      if (/<f>/.test(await read('xl/worksheets/sheet1.xml'))) failures.push('The workbook has a formula');
      same(failures, 'A cell’s text', ['=1+1', 'a\u0000b\u000cc', 'x\ud800y', 'z'.repeat(40000)].map(sheetText).map(text => text.length > 100 ? text.length : text), [' =1+1', 'abc', 'x\ufffdy', 32001]);
      forgetTicks();
      return failures;
    }

    /* The Word copy opened again: its comments as {author, text, words}, the
       words those that the comment stands at, and the text of the report. */
    async function readCopy(bytes) {
      const zip = await JSZip.loadAsync(bytes), parse = async name => new DOMParser().parseFromString(await zip.file(name).async('string'), 'application/xml');
      const main = await parse('word/document.xml'), notes = await parse('word/comments.xml'), all = [...main.getElementsByTagNameNS(WORD_NS, '*')];
      const textOf = nodes => nodes.filter(node => node.localName === 't').map(node => node.textContent).join('');
      const id = node => node.getAttributeNS(WORD_NS, 'id');
      return {
        text: textOf(all),
        comments: [...notes.getElementsByTagNameNS(WORD_NS, 'comment')].map(comment => ({
          author: comment.getAttributeNS(WORD_NS, 'author'),
          text: [...comment.getElementsByTagNameNS(WORD_NS, 'p')].map(line => textOf([...line.getElementsByTagNameNS(WORD_NS, 't')])).join('\n'),
          words: textOf(all.slice(all.findIndex(node => node.localName === 'commentRangeStart' && id(node) === id(comment)), all.findIndex(node => node.localName === 'commentRangeEnd' && id(node) === id(comment))))
        }))
      };
    }

    /* The comments of a copy, whatever its parts are called: the words each
       stands at, and what the first of its lines says. */
    async function commentsIn(bytes) {
      const parts = await partsOf(bytes), named = kind => parts[Object.keys(parts).find(path => new RegExp(`^word/${kind}\\d*\\.xml$`).test(path))];
      const { comments } = await readCopy(await wordFileBytes({ 'word/document.xml': named('document'), 'word/comments.xml': named('comments') }));
      return comments.map(({ words, text }) => [words, text.split('\n')[0].replace(/read .*?\. /, '').replace(/Header \d/, 'Header')]);
    }

    async function runWordCopyTests() {
      const failures = [];
      forgetTicks();
      const found = await openLines(RESULT_LINES, { name: 'copy.docx', header: 'Page head with 50% in it' }), before = new Uint8Array(found.document.bytes).slice();
      markFindings(found.findings.filter(finding => finding.match === '40%'), true);
      const every = { levels: Object.keys(LEVELS), most: 0, author: 'Tester' }, copy = await buildWordCopy(every), { text, comments } = await readCopy(copy.bytes);
      const original = await JSZip.loadAsync(before), body = new DOMParser().parseFromString(await original.file('word/document.xml').async('string'), 'application/xml');
      same(failures, 'The report’s text in the copy', text, [...body.getElementsByTagNameNS(WORD_NS, 't')].map(node => node.textContent).join(''));
      same(failures, 'The bytes that were opened', String(new Uint8Array(found.document.bytes)) === String(before), true);
      same(failures, 'Who the comments are from', [...new Set(comments.map(({ author }) => author))], ['Tester']);
      same(failures, 'How many comments it says it has', copy.comments, comments.length);
      const at = words => comments.filter(comment => comment.words === words).map(comment => comment.text);
      for (const words of ['20%', '30%', 'Larsson 1997', 'Oak O, 2012']) same(failures, `Comments at “${words}”`, at(words).length, 1);
      same(failures, 'Comments at what is ticked off', at('40%').length, 0);
      if (!/Zorn et al\. 2003 is cited, and the reference list has no such entry\./.test(at('Zorn et al. (2003)').join())) failures.push(`The comment on Zorn et al.: ${at('Zorn et al. (2003)').join()}`);
      if (!comments.some(comment => comment.text.includes('Birch & Elm'))) failures.push('Nothing is said of the footnote');
      const opening = comments.find(comment => comment.text.startsWith('What the SKB Reference Checker found in copy.docx'))?.text;
      if (!/Header 1, “50%”/.test(opening)) failures.push(`The comment at the start does not list the page header: ${opening}`);

      const few = await readCopy((await buildWordCopy({ ...every, most: 1 })).bytes);
      same(failures, 'Where one comment a rule is asked for', few.comments.filter(({ words }) => /%$/.test(words)).map(({ words }) => words), ['20%']);
      if (!/broken at 1 more place, without a comment/.test(few.comments.find(({ words }) => words === '20%')?.text || '')) failures.push(`The last comment of the rule: ${few.comments.find(({ words }) => words === '20%')?.text}`);
      const minor = await readCopy((await buildWordCopy({ ...every, levels: ['judge'] })).bytes);
      same(failures, 'Of what is to be judged only', minor.comments.some(({ words }) => words === '20%'), false);

      /* The same of a file whose parts go by other names. */
      forgetTicks();
      await handleFile(new File([before], 'copy.docx'));
      const said = await commentsIn((await buildWordCopy(every)).bytes);
      await handleFile(new File([await withPartsNamedAnew(before)], 'copy.docx'));
      same(failures, 'The comments in a file with its parts by other names', await commentsIn((await buildWordCopy(every)).bytes), said);
      forgetTicks();
      return failures;
    }

    /* ── The example ────────────────────────────────────────────────────── */

    async function runExampleTests() {
      const failures = [];
      forgetTicks();
      await openExample();
      failures.push(...faultsOfFindings(analysis));
      const levels = Object.keys(LEVELS).map(level => analysis.findings.filter(finding => finding.level === level).length);
      if (levels[0] < 15 || levels[1] < 2) failures.push(`The example has ${levels.join(', ')} findings to correct, to judge and minor`);
      same(failures, 'The kinds of findings it has', [...new Set(analysis.findings.map(({ topic }) => topic))].length >= 6, true);
      same(failures, 'The states of its sources', [...new Set(citedSources().map(({ state }) => state))].sort(), ['listed', 'orphan']);
      for (const [rule, words] of [
        [CODED_CHECKS.notListed, ['Cedar 2009', 'Spruce (1987)', 'Aspen 2011']],
        [CODED_CHECKS.notCited, ['Cedar C, 2008', 'Willow W, 1998']],
        [CODED_CHECKS.citedAlike, ['Oak O, 2001']],
        [CODED_CHECKS.noTarget, ['Chapter 5', 'Figure 2-3', 'Section 2.4']]
      ]) same(failures, `In the example, for “${rule.description}”`, analysis.findings.filter(finding => finding.ruleId === rule.id).map(({ match }) => match), words);
      return failures;
    }

    /* ── The Help and the (i) panels ────────────────────────────────────── */

    function runHelpTests() {
      const failures = [], ids = [...document.querySelectorAll('[id]')].map(element => element.id);
      for (const tab of TABS) showTab(tab);
      const keys = [...document.querySelectorAll('.kvot-info-slot[data-info-key], .info-btn[data-info]')].map(element => element.dataset.infoKey || element.dataset.info);
      same(failures, 'Topics no button opens', Object.keys(INFO_TOPICS).filter(key => !keys.includes(key)), []);
      same(failures, 'Buttons without a topic', [...new Set(keys)].filter(key => !INFO_TOPICS[key]), []);
      for (const [key, topic] of Object.entries(INFO_TOPICS)) {
        const { title, lead, more } = typeof topic === 'function' ? topic() : topic;
        if (!title || !lead || !document.getElementById(more?.id)) failures.push(`The topic ${key} lacks a title, a lead or a section of the Help`);
      }
      same(failures, 'Links of the Help that lead nowhere', [...document.querySelectorAll('#pane-help a[href^="#"]')].map(link => link.hash.slice(1)).filter(id => !document.getElementById(id)), []);
      same(failures, 'Ids given twice', ids.filter((id, index) => ids.indexOf(id) !== index), []);
      showTab('overview');
      return failures;
    }
