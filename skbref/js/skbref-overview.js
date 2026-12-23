/* ==========================================================================
   SKB REFERENCE CHECKER — overview

   The first tab: how much was found, of what and where, what has changed
   since the last reading, and what the page read the document as.

   One of the skbref-*.js classic scripts, which share one global scope
   (README-skbref.md has the load order).
   ========================================================================== */
'use strict';

function languageName(language) { return ({ sv: 'Swedish', en: 'English', mixed: 'mixed', other: 'another language', unknown: 'not known' })[language] || language; }

/* What the open report is, in a few sentences. */
function reportFacts() {
  const { document: read, main, entries, citations, profile, refListStart } = analysis;
  const zotero = citations.filter(citation => citation.citationSource === 'zotero').length;
  const list = refListStart < 0 ? 'No reference list was found.'
    : entries.length ? `The reference list has ${plural(entries.length, 'entry', 'entries')}.` : 'The reference list has no entries.';
  const language = profile.chosen ? `${languageName(profile.language)}, as chosen`
    : `${languageName(profile.language)}${profile.confidence ? `, ${Math.round(profile.confidence * 100)}% of the text` : ''}`;
  return [`${plural(main.length, 'paragraph')}${read.diagnostics ? ` on ${plural(read.diagnostics.pageCount, 'page')}` : ''}, ${language}.`,
    `${plural(citations.length, 'citation')}${citations.length && read.format === 'docx' ? `, ${zotero ? zotero.toLocaleString('en') : 'none'} of them Zotero’s` : ''}.`, list].join(' ');
}

/* The same in the settings column, under the file's name. */
function drawReportFacts() {
  docInfo.innerHTML = `<div class="sr-file-name">${escHtml(analysis.document.filename)}</div><div class="sr-file-meta">${escHtml(reportFacts())}</div>`;
  docInfo.classList.add('show');
}

/* A card that says a number and leads to what it counts. */
function overviewCard(id, count, label, about, tone) {
  return `<button type="button" class="sr-stat ${count ? tone : 'none'}" data-go="${id}"><b>${count.toLocaleString('en')}</b><span>${label}</span><small>${about}</small></button>`;
}

function drawOverview() {
  if (!analysis) return;
  const { findings, report, entries, citations, changed } = analysis;
  const open = findings.filter(finding => !findingIsDone(finding));
  const count = level => open.filter(finding => finding.level === level).length;
  const orphans = groupBy(report.orphanCites, citation => normaliseKey(citation.key)).size, cited = new Set(citations.map(citation => normaliseKey(citation.key))).size;
  summaryCards.innerHTML = [
    overviewCard('level:fix', count('fix'), 'to correct', LEVELS.fix.about, 'fix'),
    overviewCard('level:judge', count('judge') + count('minor'), 'to judge', LEVELS.judge.about, 'judge'),
    entries.length || !cited
      ? overviewCard('citations:orphan', orphans, orphans === 1 ? 'source not in the list' : 'sources not in the list', `Of ${plural(cited, 'source')} the text cites.`, 'fix')
      : overviewCard('citations:all', cited, cited === 1 ? 'source cited' : 'sources cited', 'There is no reference list to compare with.', 'judge'),
    overviewCard('list:uncited', report.uncitedRefs.length, report.uncitedRefs.length === 1 ? 'entry never cited' : 'entries never cited', `Of ${plural(entries.length, 'entry', 'entries')} in the reference list.`, 'judge')
  ].join('');
  summaryCards.classList.add('show');
  results.innerHTML = overviewChange(changed) + overviewTopics(findings) + overviewChapters(open);
}

function overviewChange(changed) {
  if (!changed) return '';
  const when = changed.readAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (!changed.gone.length && !changed.fresh.size) return `<p class="sr-changed">Nothing has changed since the report was read at ${when}.</p>`;
  return `<p class="sr-changed">Since the report was read at ${when}: <b>${plural(changed.gone.length, 'finding')} solved</b>${changed.fresh.size
    ? `, and <button type="button" class="sr-link" data-go="show:new">${plural(changed.fresh.size, 'new one', 'new ones')}</button>` : ' and no new ones'}.</p>`;
}

/* A row for each kind of finding, with how many of each weight are left. */
function overviewTopics(findings) {
  const rows = Object.entries(RULE_TOPICS).map(([topic, label]) => {
    const all = findings.filter(finding => finding.topic === topic);
    if (!all.length) return `<tr class="none"><th scope="row">${escHtml(label)}</th><td colspan="4">${topic === 'own' ? 'No rules of your own, or nothing they apply to' : 'Nothing found'}</td></tr>`;
    const cell = level => { const left = all.filter(finding => finding.level === level && !findingIsDone(finding)).length; return `<td class="num${left ? ` ${level}` : ''}">${left ? left.toLocaleString('en') : '·'}</td>`; };
    const done = all.filter(findingIsDone).length;
    return `<tr><th scope="row"><button type="button" class="sr-link" data-go="topic:${topic}">${escHtml(label)}</button></th>${cell('fix')}${cell('judge')}${cell('minor')}<td class="num">${done ? done.toLocaleString('en') : '·'}</td></tr>`;
  }).join('');
  return `<section class="sr-block"><h3>What was found</h3><table class="sr-table"><thead><tr><th scope="col">Kind</th>${Object.values(LEVELS).map(({ label }) => `<th scope="col" class="num">${label}</th>`).join('')}<th scope="col" class="num">Ticked off</th></tr></thead><tbody>${rows}</tbody></table></section>`;
}

/* Where the findings are: a bar for each chapter, in the document's order. */
function overviewChapters(open) {
  const chapters = groupBy(open, finding => finding.place.chapter);
  if (chapters.size < 2) return '';
  const most = Math.max(...[...chapters.values()].map(list => list.length));
  const rows = [...chapters].map(([chapter, list]) => {
    const parts = Object.keys(LEVELS).map(level => [level, list.filter(finding => finding.level === level).length]).filter(([, count]) => count);
    return `<li><button type="button" class="sr-link" data-go="chapter:${escHtml(chapter)}">${escHtml(truncate(chapter, 70))}</button><span class="sr-bar" aria-hidden="true">${parts.map(([level, count]) => `<i class="${level}" style="width:${(100 * count / most).toFixed(2)}%"></i>`).join('')}</span><span class="num">${list.length.toLocaleString('en')}</span></li>`;
  }).join('');
  return `<section class="sr-block"><h3>Where</h3><p class="sr-legend">${Object.entries(LEVELS).map(([level, { label }]) => `<span><i class="${level}"></i>${label}</span>`).join('')}</p><ul class="sr-chapters">${rows}</ul></section>`;
}

/* A number, a kind or a chapter pressed: the tab that has them, filtered. */
function followOverview(event) {
  const target = event.target.closest('[data-go]');
  if (!target) return;
  const [what, value] = [target.dataset.go.slice(0, target.dataset.go.indexOf(':')), target.dataset.go.slice(target.dataset.go.indexOf(':') + 1)];
  if (what === 'citations') { citationsView.filter = value; viewsChanged('citations'); showTab('citations', { focus: true }); return; }
  if (what === 'list') { listView.filter = value; viewsChanged('list'); showTab('list', { focus: true }); return; }
  showFindings({ [what]: value === 'judge' ? 'judge+' : value });
}

/* A file that could not be read: why, in the place of the results. */
function showReadingError(error) {
  analysis = null;
  summaryCards.classList.remove('show');
  results.innerHTML = `<div class="analysis-error"><h3>${escHtml(currentFilename)} could not be read</h3><p>${escHtml(error.message)}</p>
    <p><button type="button" class="sr-btn" data-start>Open another report…</button></p></div>`;
  drawFrameFor(null);
  dropzone.hidden = true;
  $('report-actions').hidden = false;
  resetBtn.classList.add('show');
  say('The file could not be read.', 'warn');
  viewsChanged();
  showTab('overview');
}

VIEWS.overview = drawOverview;
