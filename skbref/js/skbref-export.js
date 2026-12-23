/* ==========================================================================
   SKB REFERENCE CHECKER — export

   What was found, saved as a file: a row for each rule (CSV), the whole
   result as one web page, and a workbook for Excel. All are written from the
   findings, the sources and the entries, and not from what the page shows.
   The copy of the report with comments is skbref-word.js's.

   One of the skbref-*.js classic scripts, which share one global scope
   (README-skbref.md has the load order).
   ========================================================================== */
'use strict';

/* ── What is said of the sources and the entries ──────────────────────────── */

/* What came of looking for a source or an entry in Zotero: the verdict and
   the references behind it, in the report's language; null where it was not
   looked for. */
function zoteroSaid(kind, source) {
  const result = zoteroResultOf(kind, source);
  if (!result) return null;
  const items = result.status === 'matched' ? [result.item] : result.candidates.slice(0, 5).map(candidate => candidate.item);
  return { verdict: (ZOTERO_VERDICTS[result.status] || ZOTERO_VERDICTS.none).label, references: items.map(item => formatSkbReference(zoteroItemData(item), currentLanguage)) };
}

/* Whether anything of the list was looked for in Zotero. */
function listWasLookedFor() { return analysis.entries.some(entry => zoteroResultOf('reference', entry)); }

/* The day and the time, as the page's language writes them. */
function writtenDate(date) { return date.toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short' }); }

/* How many places the findings stand for. */
function countPlaces(findings) { return findings.reduce((sum, finding) => sum + findingPlaces(finding), 0); }

/* ── A row for each rule ──────────────────────────────────────────────────── */

/* A cell of the CSV: on one line, quoted, and kept from being read as a
   formula when the file is opened in a spreadsheet (kvot-safe.js). The
   examples are the document's own text, which may begin with "=". */
function csvCell(value) {
  return kvotCsvCell(String(value ?? '').replace(/\r?\n/g, ' '));
}

function downloadRuleSummaryCsv() {
  if (!analysis) return;
  const rows = findingsByRule(analysis.findings).map(({ first, findings }) => {
    const rule = ruleCatalogue().get(first.ruleId);
    const examples = uniqueBy(findings.map(finding => finding.fullContext || finding.context || finding.match).filter(Boolean), text => text).slice(0, 5);
    return [
      ruleHeading(first), RULE_TOPICS[first.topic], LEVELS[first.level].label, rule?.guide || first.source || '',
      countPlaces(findings), findings.filter(findingIsDone).length,
      examples.join(' | '), uniqueBy(findings.map(finding => placeText(finding.place)), text => text).join(' | '),
      first.ruleId, first.legacyRuleIds.join(' | ')
    ];
  });
  const header = ['Rule', 'Kind', 'Weight', 'From', 'Places', 'Ticked off', 'Examples', 'Where', 'Rule ID', 'Earlier rule IDs'];
  const csv = '\ufeff' + [header, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n');
  downloadFile(csv, 'text/csv;charset=utf-8', `${reportBaseName()}-rule-summary.csv`);
}

/* ── One web page ─────────────────────────────────────────────────────────── */

const RESULT_PAGE_STYLE = `
:root{color-scheme:light dark;--text:#1f2429;--soft:#59626c;--line:#d9dee3;--ground:#fff;--raised:#f5f7f9;--fix:#a3402f;--judge:#a77a12;--minor:#87919b;--ok:#2f6b3c;--mark:#f3d9d2}
@media screen and (prefers-color-scheme:dark){:root{--text:#e4e8ec;--soft:#a3adb7;--line:#3a424a;--ground:#15191d;--raised:#1d2227;--fix:#e08a76;--judge:#d9ab45;--minor:#7d8791;--ok:#7fbf8c;--mark:#5a2f27}}
body{max-width:62rem;margin:0 auto;padding:28px 20px 60px;background:var(--ground);color:var(--text);font:15px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif;overflow-wrap:anywhere}
h1{margin:0 0 4px;font-size:1.6rem;line-height:1.25}h2{margin:40px 0 10px;padding-bottom:6px;border-bottom:2px solid var(--line);font-size:1.25rem}
h3{margin:0 0 2px;font-size:1rem;line-height:1.4}p{margin:0 0 8px}.soft,small{color:var(--soft)}small{display:block;font-size:.86em;line-height:1.5}
a{color:var(--fix)}nav{margin:14px 0 0}nav a{margin-right:18px}
table{width:100%;border-collapse:collapse}th,td{padding:7px 12px 7px 0;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}thead th{color:var(--soft);font-size:.86em}.num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.rule{margin:0 0 22px;padding:0 0 0 14px;border-left:4px solid var(--minor);break-inside:avoid-page}.rule.fix{border-color:var(--fix)}.rule.judge{border-color:var(--judge)}
.places th{width:30%;font-weight:600;font-size:.92em}mark{padding:0 2px;border-radius:2px;background:var(--mark);color:inherit;font-weight:600}
summary{padding:6px 0;color:var(--soft);cursor:pointer}.fixed{table-layout:fixed}.state{font-size:.86em;font-weight:600}.state.fix{color:var(--fix)}.state.judge{color:var(--judge)}.state.ok{color:var(--ok);font-weight:400}
.notice{margin:14px 0;padding:10px 14px;border-left:4px solid var(--judge);background:var(--raised)}
@media print{body{max-width:none;padding:0;font-size:10.5pt}h2{break-after:avoid}}`;

const PLACES_SHOWN_AT_ONCE = 25;

/* A rule and the places that break it, those past the first behind a line. */
function resultRuleHtml({ first, findings }) {
  const row = finding => {
    const { heading, detail, chapter } = finding.place;
    return `<tr><th scope="row">${escHtml(heading || detail || chapter)}${heading && detail ? `<small>${escHtml(detail)}</small>` : ''}</th><td>${findingContext(finding, 170)}${findingNotes(finding).map(note => `<small>${escHtml(note)}</small>`).join('')}</td></tr>`;
  };
  const table = list => `<table class="places"><tbody>${list.map(row).join('')}</tbody></table>`;
  const rest = findings.slice(PLACES_SHOWN_AT_ONCE);
  return `<section class="rule ${first.level}"><h3>${escHtml(ruleHeading(first))}</h3><p class="soft">${escHtml(ruleCatalogue().get(first.ruleId)?.guide || first.source || '')} · ${plural(countPlaces(findings), 'place')}</p>
${table(findings.slice(0, PLACES_SHOWN_AT_ONCE))}${rest.length ? `<details><summary>${plural(rest.length, 'more place', 'more places')}</summary>${table(rest)}</details>` : ''}</section>`;
}

/* How many of each kind and weight are left to look at. */
function resultSummaryHtml(left) {
  const cell = count => `<td class="num">${count ? count.toLocaleString('en') : '·'}</td>`;
  const rows = Object.entries(RULE_TOPICS).map(([topic, label]) => [label, left.filter(finding => finding.topic === topic)]).filter(([, list]) => list.length)
    .map(([label, list]) => `<tr><th scope="row">${escHtml(label)}</th>${Object.keys(LEVELS).map(level => cell(list.filter(finding => finding.level === level).length)).join('')}</tr>`);
  return `<table><thead><tr><th scope="col">Kind</th>${Object.values(LEVELS).map(({ label }) => `<th scope="col" class="num">${label}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
}

function resultZoteroCell(entry) {
  const said = zoteroSaid('reference', entry);
  return `<td>${said ? `${escHtml(said.verdict)}${said.references.map(({ html }) => `<small>${html}</small>`).join('')}` : ''}</td>`;
}

/* What there is of a source that is not in the list: the entry nearest to it,
   and what Zotero has. */
function resultUnlistedHtml({ citations, nearest }) {
  const said = zoteroSaid('citation', citations[0]);
  return [
    ...(nearest ? [`Nearest: ${escHtml(nearest.body)}`] : []),
    ...(said ? [`In Zotero: ${escHtml(said.verdict.toLowerCase())}`, ...said.references.map(({ html }) => html)] : [])
  ].map(line => `<small>${line}</small>`).join('');
}

function resultSourcesHtml() {
  const rows = citedSources().map(source => `<tr><th scope="row">${escHtml(source.name)} <span class="state ${SOURCE_STATES[source.state].tone}">${SOURCE_STATES[source.state].label}</span></th>
<td class="num">${source.citations.length.toLocaleString('en')}</td><td>${headingsCited(source.citations).map(escHtml).join(' · ')}</td>
<td>${source.entries.map(entry => `<div>${escHtml(entry.body)}</div>`).join('') || resultUnlistedHtml(source)}</td></tr>`);
  return `<table class="fixed"><colgroup><col style="width:24%"><col style="width:8%"><col style="width:26%"><col></colgroup><thead><tr><th scope="col">Source</th><th scope="col" class="num">Places</th><th scope="col">Cited under</th><th scope="col">In the reference list</th></tr></thead><tbody>${rows.join('')}</tbody></table>`;
}

function resultListHtml() {
  const zotero = listWasLookedFor();
  const rows = analysis.entries.map(entry => `<tr><td>${renderTextWithBold(entry.body, entry.boldSpans)}</td><td class="num">${entry.cites.length ? entry.cites.length.toLocaleString('en') : '<span class="state judge">never</span>'}</td>${zotero ? resultZoteroCell(entry) : ''}</tr>`);
  return `<table class="fixed"><colgroup><col><col style="width:10%">${zotero ? '<col style="width:40%">' : ''}</colgroup><thead><tr><th scope="col">Entry</th><th scope="col" class="num">Cited</th>${zotero ? '<th scope="col">In Zotero</th>' : ''}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
}

/* The whole result as a page that needs nothing but itself: what is ticked
   off is counted and left out. */
function resultPageHtml() {
  const { findings, entries, citations, document: { filename, diagnostics, readAt } } = analysis;
  const left = findings.filter(finding => !findingIsDone(finding)), done = findings.length - left.length;
  const groups = findingsByRule(left);
  const levels = Object.entries(LEVELS).map(([level, { label, about }]) => {
    const rules = groups.filter(({ first }) => first.level === level);
    return rules.length ? `<h2 id="${level}">${label}: ${plural(countPlaces(rules.flatMap(group => group.findings)), 'place')}</h2><p class="soft">${about}</p>${rules.map(resultRuleHtml).join('\n')}` : '';
  });
  const links = [...Object.entries(LEVELS).filter((_, index) => levels[index]).map(([level, { label }]) => [level, label]),
    ...(citations.length ? [['sources', 'Sources cited']] : []), ...(entries.length ? [['list', 'Reference list']] : [])];
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escHtml(filename)}: what was found</title>
<style>${RESULT_PAGE_STYLE}</style>
</head>
<body>
<h1>${escHtml(filename)}</h1>
<p class="soft">What the SKB Reference Checker found. The report was read ${escHtml(writtenDate(readAt))}.</p>
<p>${escHtml(reportFacts())}</p>
<nav>${links.map(([id, label]) => `<a href="#${id}">${label}</a>`).join('')}</nav>
${diagnostics ? `<div class="notice">${formatNoticeHtml(diagnostics)}</div>` : ''}
<h2>What was found</h2>
${left.length ? resultSummaryHtml(left) : '<p>Nothing is left to look at.</p>'}
${done ? `<p class="soft">${plural(done, 'finding')} ${done === 1 ? 'was' : 'were'} ticked off, and ${done === 1 ? 'is' : 'are'} left out here.</p>` : ''}
${levels.join('\n')}
${citations.length ? `<h2 id="sources">Sources cited: ${citedSources().length.toLocaleString('en')}</h2>${resultSourcesHtml()}` : ''}
${entries.length ? `<h2 id="list">Reference list: ${plural(entries.length, 'entry', 'entries')}</h2>${resultListHtml()}` : ''}
</body>
</html>`;
}

function downloadAnalysisReport() {
  if (analysis) downloadFile(resultPageHtml(), 'text/html;charset=utf-8', `${reportBaseName()}-analysis.html`);
}

/* ── A workbook ───────────────────────────────────────────────────────────── */

const EXCEL_WRITER_SRC = './resources/js/xlsxwrite.js?v=20261004';

/* A cell's text: Excel takes 32,767 characters and no control characters, and
   the writer would make a formula of words that begin with "=". */
function sheetText(value) {
  const text = String(value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '\ufffd');
  const guarded = text.startsWith('=') ? ` ${text}` : text;
  return guarded.length > 32000 ? `${guarded.slice(0, 32000)}…` : guarded;
}

/* The sheets: a name, the columns as [heading, width] and the rows. */
function workbookSheets() {
  const { findings, entries, document: { filename, readAt } } = analysis;
  const zotero = (kind, source) => { const said = zoteroSaid(kind, source); return [said?.verdict || '', said?.references.map(({ plain }) => plain).join('\n') || '']; };
  const sheets = [{
    name: 'Findings',
    columns: [['Weight', 11], ['Kind', 21], ['Rule', 46], ['Heading', 30], ['Place', 20], ['Words', 30], ['In the text', 70], ['More', 50], ['From', 26], ['Ticked off', 10]],
    rows: findingsByRule(findings).flatMap(({ first, findings: list }) => list.map(finding => {
      const text = String(finding.fullContext || finding.context || ''), cut = Number.isFinite(finding.matchStart) ? contextAround(text, finding.matchStart, finding.matchEnd, 250) : truncate(text, 500);
      const { heading, detail, chapter } = finding.place;
      return [LEVELS[finding.level].label, RULE_TOPICS[finding.topic], ruleHeading(first), heading || (detail ? '' : chapter), detail, finding.match, cut, findingNotes(finding).join('\n'), ruleCatalogue().get(finding.ruleId)?.guide || finding.source || '', findingIsDone(finding) ? 'yes' : ''];
    }))
  }, {
    name: 'Sources cited',
    columns: [['Source', 30], ['In the list?', 26], ['Places', 8], ['Cited under', 60], ['Entry in the list', 70], ['Nearest entry', 60], ['Zotero', 13], ['Zotero’s reference', 70]],
    rows: citedSources().map(({ name, state, citations, entries: listed, nearest }) => [name, SOURCE_STATES[state].label, citations.length, headingsCited(citations).join('\n'),
      listed.map(entry => entry.body).join('\n'), listed.length ? '' : nearest?.body || '', ...zotero('citation', citations[0])])
  }, {
    name: 'Reference list',
    columns: [['No.', 6], ['Cited as', 30], ['Entry', 90], ['Cited', 8], ['Cited under', 60], ['Other findings', 9], ['Zotero', 13], ['Zotero’s reference', 70]],
    rows: entries.map((entry, index) => [index + 1, entry.key, entry.body, entry.cites.length, headingsCited(entry.cites).join('\n'), findingsByEntry().get(index)?.length || 0, ...zotero('reference', entry)])
  }];
  const about = [['Report', filename], ['Read', writtenDate(readAt)], ['What it is', reportFacts()], ['Found', `${plural(findings.length, 'finding')}, ${findings.filter(findingIsDone).length.toLocaleString('en')} of them ticked off.`], ['Checked with', 'SKB Reference Checker, https://kvotab.se/skbref.html']];
  return { sheets, about };
}

/* The workbook as a Blob. */
async function buildWorkbook() {
  await loadScript(EXCEL_WRITER_SRC);
  const { sheets, about } = workbookSheets(), book = new XlsxWriter(`${reportBaseName()}.xlsx`);
  const cell = { font_name: 'Arial', font_size: 10, valign: 'top' };
  const text = book.addFormat({ ...cell, text_wrap: true }), number = book.addFormat({ ...cell, align: 'right' });
  const head = book.addFormat({ ...cell, bold: true, text_wrap: true, bottom: 1, bottom_color: '8A949E', bg_color: 'E9EDF0' }), label = book.addFormat({ ...cell, bold: true });
  for (const { name, columns, rows } of sheets) {
    columns.forEach(([heading, width], column) => { book.setColumn(column, column, width, undefined, {}, name); book.write(0, column, heading, head, name); });
    rows.forEach((row, index) => row.forEach((value, column) => {
      if (value !== '') book.write(index + 1, column, typeof value === 'number' ? value : sheetText(value), typeof value === 'number' ? number : text, name);
    }));
    book.freezePanes(name, 1, 0);
    book.fitToPage(name, { landscape: true });
  }
  about.forEach(([what, value], row) => { book.write(row, 0, what, label, 'About'); book.write(row, 1, sheetText(value), text, 'About'); });
  book.setColumn(0, 0, 14, undefined, {}, 'About');
  book.setColumn(1, 1, 90, undefined, {}, 'About');
  return book.save();
}

async function saveExcelWorkbook() {
  if (!analysis) return;
  try {
    const book = await buildWorkbook();
    downloadFile(book, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', `${reportBaseName()}-findings.xlsx`);
  } catch (error) {
    say(`The workbook could not be written: ${error.message}`, 'warn');
  }
}
