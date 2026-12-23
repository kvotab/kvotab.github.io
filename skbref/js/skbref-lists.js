/* ==========================================================================
   SKB REFERENCE CHECKER — lists

   Two tabs: every source the text cites, with the places and what the
   reference list has for it, and every entry of the list, with where it is
   cited and what was found in it. Both can be matched against Zotero.

   One of the skbref-*.js classic scripts, which share one global scope
   (README-skbref.md has the load order).
   ========================================================================== */
'use strict';

const ROWS_AT_A_TIME = 200;

/* ── The sources the text cites ───────────────────────────────────────────── */

const SOURCE_STATES = Object.freeze({
  orphan: { label: 'Not in the list', tone: 'fix' },
  otherwise: { label: 'Written otherwise in the list', tone: 'judge' },
  given: { label: 'Given in the text', tone: '' },
  listed: { label: 'In the list', tone: 'ok' },
  unknown: { label: 'No list to compare with', tone: '' }
});

/* Why a source given in the text needs no entry, by a citation's unlisted. */
const GIVEN_IN_THE_TEXT = Object.freeze({
  'personal communication': 'A personal communication has no entry in the list.',
  'internal document': 'An internal document given in full has no entry in the list.',
  'read about in another source': 'Read about in another source, which is the one listed.'
});

/*
  Each source once, in the order of the text: {key, name, state, citations,
  entries, nearest, check}, where check is its row among those to look for in
  Zotero (zoteroCheckSources), or -1.
*/
function citedSources() {
  if (analysis.sources) return analysis.sources;
  const { entries, citations, report } = analysis;
  const listed = new Map(), orphans = new Set(report.orphanCites), otherwise = new Set(report.otherwiseCites);
  for (const entry of entries) for (const citation of entry.cites) (listed.get(citation) || listed.set(citation, []).get(citation)).push(entry);
  const missing = new Map(zoteroCheckSources('citation').map((citation, index) => [normaliseKey(citation.key), index]));
  analysis.sources = [...groupBy(citations, citation => normaliseKey(citation.key))].map(([key, at]) => {
    const state = at.some(citation => orphans.has(citation)) ? (entries.length ? 'orphan' : 'unknown') : at.some(citation => otherwise.has(citation)) ? 'otherwise'
      : at.some(citation => listed.has(citation)) ? 'listed' : 'given';
    return {
      key, name: at[0].key, state, citations: at, entries: [...new Set(at.flatMap(citation => listed.get(citation) || []))],
      nearest: at.find(citation => citation.suggestion)?.suggestion || null, check: missing.get(key) ?? -1
    };
  });
  return analysis.sources;
}

const citationsView = { filter: 'all', search: '', sort: 'text', open: new Set(), limit: ROWS_AT_A_TIME };

/* The filters of the tab: a name, what it says, and which sources pass. */
const SOURCE_FILTERS = [
  ['all', 'Every source', () => true],
  ['orphan', 'Not in the list', source => source.state === 'orphan'],
  ['otherwise', 'Written otherwise', source => source.state === 'otherwise'],
  ['listed', 'In the list', source => source.state === 'listed'],
  ['given', 'Given in the text', source => source.state === 'given'],
  ['typed', 'Typed, not by Zotero', source => analysis.citations.some(citation => citation.citationSource === 'zotero') && source.citations.some(citation => citation.citationSource !== 'zotero')],
  ['unmatched', 'Not matched in Zotero', source => { const result = source.check >= 0 && zoteroResultOf('citation', source.citations[0]); return Boolean(result) && result.status !== 'matched'; }]
];

function sourcesLookedAt() {
  const { filter, search, sort } = citationsView, words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const passes = SOURCE_FILTERS.find(([name]) => name === filter)?.[2] || (() => true);
  const list = citedSources().filter(source => passes(source) && (!words.length || words.every(word =>
    `${source.name} ${source.entries.map(entry => entry.body).join(' ')} ${source.citations.map(citation => citationWhere(citation).heading).join(' ')}`.toLowerCase().includes(word))));
  if (sort === 'name') list.sort((a, b) => a.name.localeCompare(b.name, 'sv'));
  if (sort === 'count') list.sort((a, b) => b.citations.length - a.citations.length);
  return list;
}

/* How citations were put into the report: by Zotero, by another field of
   Word's or typed. What most of the report's are is no news, and not said. */
const CITATION_SOURCES = Object.freeze({ zotero: 'Zotero', field: 'Word field', plain: 'typed' });
function sourceBadges(citations) {
  if (!analysis.usualSource) {
    const kinds = groupBy(analysis.citations, ({ citationSource }) => citationSource);
    analysis.usualSource = Object.keys(CITATION_SOURCES).sort((a, b) => (kinds.get(b)?.length || 0) - (kinds.get(a)?.length || 0))[0];
  }
  return [...new Set(citations.map(({ citationSource }) => citationSource))].filter(kind => kind !== analysis.usualSource)
    .map(kind => `<span class="citation-source-badge ${kind}">${CITATION_SOURCES[kind]}</span>`).join(' ');
}

/* The first headings a source is cited under. */
function whereCited(citations, most = 3) {
  const names = headingsCited(citations);
  return `${names.slice(0, most).map(name => escHtml(truncate(name, 60))).join(' · ')}${names.length > most ? ` and ${names.length - most} more` : ''}`;
}

function sourceRow(source) {
  const { key, name, state, citations, entries, nearest, check } = source, open = citationsView.open.has(key);
  const { label, tone } = SOURCE_STATES[state];
  const inList = entries.length ? entries.map(entry => `<button type="button" class="sr-entry" data-entry="${analysis.entries.indexOf(entry)}">${escHtml(truncate(entry.body, 150))}</button>`).join('')
    : nearest ? `<span class="sr-near">Nearest: </span><button type="button" class="sr-entry" data-entry="${analysis.entries.indexOf(nearest)}">${escHtml(truncate(nearest.body, 150))}</button>`
    : state === 'orphan' ? '<span class="sr-near">Nothing like it</span>'
    : `<span class="sr-near">${GIVEN_IN_THE_TEXT[citations.find(({ unlisted }) => unlisted)?.unlisted] || ''}</span>`;
  const result = check >= 0 ? zoteroRow('citation', check).result : null;
  return `<tr class="sr-source" data-source="${escHtml(key)}" tabindex="-1"${result ? ` data-zotero-status="${result.status}"` : ''}>
      <td data-label="Source"><span class="ref-key">${escHtml(name)}</span><div class="sr-tags"><span class="sr-state ${tone}">${label}</span> ${sourceBadges(citations)}</div></td>
      <td data-label="Cited"><button type="button" class="sr-link" data-places="${escHtml(key)}" aria-expanded="${open}">${plural(citations.length, 'place')}</button><div class="cite-pages">${whereCited(citations)}</div></td>
      <td data-label="In the list">${inList}</td>
      ${check >= 0 ? zoteroCellHtml('citation', check, `Look for ${name} in Zotero`) : '<td class="zotero-cell"></td>'}
    </tr>
    <tr class="sr-places"${open ? '' : ' hidden'}><td colspan="4">${open ? placesHtml(source) : ''}</td></tr>
    ${check >= 0 ? zoteroDetailRowHtml('citation', check, 4) : ''}`;
}

/* The sentences a source is cited in, each leading to its place. */
function placesHtml({ citations }) {
  const shown = citations.slice(0, 100);
  return `<ul class="sr-place-list">${shown.map(citation => `<li>
      <div class="sr-finding-head">${placeHtml(citationWhere(citation))}<button type="button" class="sr-link" data-paragraph="${citation.paraIndex}" data-from="${citation.matchStart ?? ''}">In the document</button></div>
      <p class="sr-finding-text">${markedText(citation.paraText, citation.matchStart ?? -1, citation.matchEnd ?? -1, 130)}</p>
    </li>`).join('')}</ul>${citations.length > shown.length ? `<p class="sr-about">and ${citations.length - shown.length} more places</p>` : ''}`;
}

function buildCitationsPane() {
  const pane = $('pane-citations');
  pane.innerHTML = `<div class="sr-toolbar">
      <div class="sr-filters">
        <input type="search" id="citations-search" placeholder="Search the sources" aria-label="Search the sources" autocomplete="off" spellcheck="false">
        <select id="citations-sort" aria-label="In what order"><option value="text">In the order of the text</option><option value="name">By name</option><option value="count">Most often cited first</option></select>
        <div id="citations-zotero"></div>
        <button type="button" class="sr-btn small secondary" id="citations-copy" hidden>Copy the references found</button>
      </div>
      <span class="kvot-info-slot" data-info-key="tab:citations"></span>
    </div>
    <div class="sr-chips" id="citations-chips" role="group" aria-label="Which sources"></div>
    <div class="sr-scroll" id="citations-table"></div>`;
  KvotInfo.mount(pane);
  wireList(pane, citationsView, 'citations', drawCitations);
  $('citations-sort').addEventListener('change', event => { citationsView.sort = event.target.value; drawCitations(); });
  $('citations-copy').addEventListener('click', event => copyFoundReferences(event.currentTarget));
}

/* What the two tabs' pages share: the search, the chips and the presses. */
function wireList(pane, view, name, draw) {
  let waiting = 0;
  $(`${name}-search`).addEventListener('input', event => {
    clearTimeout(waiting);
    waiting = setTimeout(() => { Object.assign(view, { search: event.target.value.trim(), limit: ROWS_AT_A_TIME }); draw(); }, 160);
  });
  $(`${name}-chips`).addEventListener('click', event => {
    const chip = event.target.closest('[data-filter]');
    if (chip) { Object.assign(view, { filter: chip.dataset.filter, limit: ROWS_AT_A_TIME }); draw(); }
  });
  pane.addEventListener('click', event => {
    if (handleInlineZoteroClick(event)) return;
    if (event.target.closest('[data-more]')) { view.limit += ROWS_AT_A_TIME; draw(); return; }
    const paragraph = event.target.closest('[data-paragraph]');
    if (paragraph) { showParagraph(Number(paragraph.dataset.paragraph), paragraph.dataset.from === '' ? null : Number(paragraph.dataset.from)); return; }
    const unfold = event.target.closest('[data-places]');
    if (unfold) { unfoldRow(unfold, view, name); return; }
    followFinding(event);
  });
}

/* A row's own second row, opened or shut in its place. */
function unfoldRow(button, view, name) {
  const key = name === 'list' ? Number(button.dataset.places) : button.dataset.places, open = !view.open.has(key);
  if (open) view.open.add(key); else view.open.delete(key);
  const row = button.closest('tr').nextElementSibling;
  button.setAttribute('aria-expanded', String(open));
  row.hidden = !open;
  if (open) row.firstElementChild.innerHTML = name === 'list' ? entryFindingsHtml(key) : placesHtml(citedSources().find(source => source.key === key));
}

function chipsHtml(filters, items, chosen) {
  return filters.map(([name, label, passes]) => {
    const count = items.filter(passes).length;
    return count || name === chosen || name === 'all' ? `<button type="button" class="sr-chip" data-filter="${name}" aria-pressed="${name === chosen}">${label}<span class="sr-count">${count.toLocaleString('en')}</span></button>` : '';
  }).join('');
}

/* The button for the rows of a table that are not shown yet. */
function moreRowsHtml(count, limit) {
  return count > limit ? `<p class="sr-more-rows"><button type="button" class="sr-btn small secondary" data-more>Show ${Math.min(ROWS_AT_A_TIME, count - limit)} more of ${(count - limit).toLocaleString('en')}</button></p>` : '';
}

function drawCitations() {
  const pane = $('pane-citations');
  if (!analysis) { emptyPane(pane, 'Every source the text cites is listed here, with the places it is cited at and what the reference list has for it. Open a report first.'); return; }
  if (!$('citations-table')) buildCitationsPane();
  const view = citationsView, list = sourcesLookedAt();
  if (document.activeElement !== $('citations-search')) $('citations-search').value = view.search;
  $('citations-sort').value = view.sort;
  drawCitationChips();
  $('citations-table').innerHTML = !analysis.citations.length ? '<p class="sr-empty">No citation was found in the text.</p>'
    : !list.length ? '<p class="sr-empty">No source passes this filter and search.</p>'
    : `<table class="ref-table"><colgroup><col class="col-key"><col class="col-where"><col><col class="col-zotero"></colgroup><thead><tr><th scope="col">Source</th><th scope="col">Cited</th><th scope="col">In the list</th><th scope="col">Zotero</th></tr></thead><tbody>${list.slice(0, view.limit).map(sourceRow).join('')}</tbody></table>${moreRowsHtml(list.length, view.limit)}`;
}

function drawCitationChips() {
  $('citations-chips').innerHTML = chipsHtml(SOURCE_FILTERS, citedSources(), citationsView.filter);
  if (!$('citations-zotero').querySelector('.searching')) $('citations-zotero').innerHTML = zoteroBulkBarHtml('citation');
  const found = foundReferences().length;
  $('citations-copy').hidden = !found;
  $('citations-copy').textContent = `Copy the ${plural(found, 'reference')} found`;
  updateZoteroBulkBars();
}

/* The missing sources that one item of the library fits, as entries of the
   list in the report's language, in the list's order. */
function foundReferences() {
  const found = new Map();
  for (const source of zoteroCheckSources('citation')) {
    const result = zoteroResultOf('citation', source);
    if (result?.status === 'matched') found.set(result.item.uri || result.item.key || source.key, formatSkbReference(zoteroItemData(result.item), currentLanguage));
  }
  const keyOf = reference => extractReferenceKey(reference.plain) || reference.plain;
  return [...found.values()].sort((a, b) => compareReferenceKeys(keyOf(a), keyOf(b)));
}

async function copyFoundReferences(button) {
  const list = foundReferences();
  if (await copyText(list.map(reference => reference.plain).join('\n'), list.map(reference => `<p>${reference.html}</p>`).join(''))) flashButton(button, 'Copied');
}

/* ── The entries of the list ──────────────────────────────────────────────── */

const listView = { filter: 'all', search: '', open: new Set(), limit: ROWS_AT_A_TIME };

/* What was found in each entry, by its place in the list; whether it is
   cited has a column of its own. */
function findingsByEntry() {
  if (analysis.byEntry) return analysis.byEntry;
  const at = new Map();
  analysis.entries.forEach((entry, index) => { for (const piece of entry.pieces) at.set(piece.index, index); });
  const own = analysis.findings.filter(finding => finding.topic !== 'match' && at.has(finding.paragraphIndex));
  analysis.byEntry = groupBy(own, finding => at.get(finding.paragraphIndex));
  return analysis.byEntry;
}

const ENTRY_FILTERS = [
  ['all', 'Every entry', () => true],
  ['uncited', 'Never cited', entry => !entry.cites.length],
  ['found', 'With findings', entry => (findingsByEntry().get(analysis.entries.indexOf(entry)) || []).some(finding => !findingIsDone(finding))],
  ['alike', 'Cited alike', entry => analysis.report.duplicateKeys.some(list => list.includes(entry))],
  ['unread', 'Not read as a reference', entry => entry.unread],
  ['unmatched', 'Not matched in Zotero', entry => { const result = zoteroResultOf('reference', entry); return Boolean(result) && result.status !== 'matched'; }]
];

function entryFindingsHtml(index) {
  return (findingsByEntry().get(index) || []).map(finding => findingCard(finding, { rule: true, radius: 90 })).join('');
}

function entryRow(entry) {
  const index = analysis.entries.indexOf(entry), found = findingsByEntry().get(index) || [], left = found.filter(finding => !findingIsDone(finding)).length;
  const open = listView.open.has(index) && found.length, { result } = zoteroRow('reference', index);
  return `<tr class="${entry.cites.length ? '' : 'warn-row'}" data-row="${index}" tabindex="-1"${result ? ` data-zotero-status="${result.status}"` : ''}>
      <td data-label="Cited as"><span class="ref-key">${escHtml(entry.key)}</span></td>
      <td data-label="Entry" class="ref-text">${renderTextWithBold(entry.body, entry.boldSpans)}</td>
      <td data-label="Cited" class="cite-count">${entry.cites.length ? `<button type="button" class="sr-link" data-cited="${index}">${entry.cites.length.toLocaleString('en')}</button><div class="cite-pages">${whereCited(entry.cites)}</div><div class="sr-tags">${sourceBadges(entry.cites)}</div>` : `never${entry.suggestedFor?.length ? `<div class="cite-pages">Cited as ${escHtml(entry.suggestedFor.join(', '))}?</div>` : ''}`}</td>
      <td data-label="Findings">${found.length ? `<button type="button" class="sr-link" data-places="${index}" aria-expanded="${Boolean(open)}">${left ? plural(left, 'finding') : 'Ticked off'}</button>` : ''}</td>
      ${zoteroCellHtml('reference', index, `Look for ${entry.key} in Zotero`)}
    </tr>
    <tr class="sr-places"${open ? '' : ' hidden'}><td colspan="5">${open ? entryFindingsHtml(index) : ''}</td></tr>
    ${zoteroDetailRowHtml('reference', index, 5)}`;
}

function buildListPane() {
  const pane = $('pane-list');
  pane.innerHTML = `<div class="sr-toolbar">
      <div class="sr-filters">
        <input type="search" id="list-search" placeholder="Search the reference list" aria-label="Search the reference list" autocomplete="off" spellcheck="false">
        <div id="list-zotero"></div>
        <button type="button" class="sr-btn small secondary" id="list-copy">Copy the list in order</button>
      </div>
      <span class="kvot-info-slot" data-info-key="tab:list"></span>
    </div>
    <div class="sr-chips" id="list-chips" role="group" aria-label="Which entries"></div>
    <div class="sr-scroll" id="list-table"></div>`;
  KvotInfo.mount(pane);
  wireList(pane, listView, 'list', drawList);
  $('list-copy').addEventListener('click', event => copyListInOrder(event.currentTarget));
  pane.addEventListener('click', event => {
    const cited = event.target.closest('[data-cited]');
    if (cited) showCitation(analysis.entries[Number(cited.dataset.cited)].cites[0].key);
  });
}

function drawList() {
  const pane = $('pane-list');
  if (!analysis) { emptyPane(pane, 'The report’s reference list is shown here, entry by entry, with where each is cited. Open a report first.'); return; }
  if (!$('list-table')) buildListPane();
  const view = listView, words = view.search.toLowerCase().split(/\s+/).filter(Boolean);
  const passes = ENTRY_FILTERS.find(([name]) => name === view.filter)?.[2] || (() => true);
  const list = analysis.entries.filter(entry => passes(entry) && words.every(word => `${entry.key} ${entry.body}`.toLowerCase().includes(word)));
  if (document.activeElement !== $('list-search')) $('list-search').value = view.search;
  $('list-copy').hidden = !analysis.entries.length;
  drawListChips();
  $('list-table').innerHTML = !analysis.entries.length ? `<p class="sr-empty">${analysis.refListStart < 0
    ? 'No reference list was found. The page looks for a heading that says References, Referenser, Referenslista, Litteratur or Bibliography, with the entries after it. A chapter saved by itself often has none.'
    : 'A heading of a reference list was found, and no entries under it.'}</p>`
    : !list.length ? '<p class="sr-empty">No entry passes this filter and search.</p>'
    : `<table class="ref-table ref-list-table"><colgroup><col class="col-key"><col><col class="col-cited"><col class="col-found"><col class="col-zotero"></colgroup><thead><tr><th scope="col">Cited as</th><th scope="col">Entry</th><th scope="col">Cited</th><th scope="col">Findings</th><th scope="col">Zotero</th></tr></thead><tbody>${list.slice(0, view.limit).map(entryRow).join('')}</tbody></table>${moreRowsHtml(list.length, view.limit)}`;
}

function drawListChips() {
  $('list-chips').innerHTML = analysis.entries.length ? chipsHtml(ENTRY_FILTERS, analysis.entries, listView.filter) : '';
  if (!$('list-zotero').querySelector('.searching')) $('list-zotero').innerHTML = zoteroBulkBarHtml('reference');
  updateZoteroBulkBars();
}

/* A check has come to its end: the filters' numbers are counted again. */
function zoteroChecked(kind) {
  if (!analysis) return;
  if (kind === 'reference' && $('list-table')) drawListChips();
  if (kind === 'citation' && $('citations-table')) drawCitationChips();
}

/*
  The list in the order the guide gives it, each of its parts by itself, with
  the opening of an entry in bold as the guide has it: the entry's own bold
  where it has any, else its names and year.
*/
function listInOrder() {
  const parts = groupBy(analysis.entries, entry => entry.listPart);
  return [...parts.values()].flatMap(entries => entries.some(entry => entry.num !== null) ? entries : [...entries].sort(compareReferenceEntries)).map(entry => {
    const opening = readEntryOpening(entry.body);
    const bold = entry.boldSpans.length ? entry.boldSpans : opening ? [{ start: 0, end: opening.end }] : [];
    return { plain: entry.body, html: renderTextWithBold(entry.body, bold) };
  });
}

async function copyListInOrder(button) {
  const list = listInOrder();
  if (await copyText(list.map(entry => entry.plain).join('\n'), list.map(entry => `<p>${entry.html}</p>`).join(''))) flashButton(button, 'Copied');
}

/* ── From elsewhere on the page ───────────────────────────────────────────── */

/* A row brought into view, marked for a moment. */
function pointAt(row) {
  if (!row) return;
  row.scrollIntoView({ block: 'center' });
  row.focus({ preventScroll: true });
  lightUp(row);
}

/* A cited source, with its places open; check looks for it in Zotero too. */
function showCitation(name, { check = false } = {}) {
  const key = normaliseKey(name), sources = citedSources(), source = sources.find(item => item.key === key);
  if (!source) return;
  Object.assign(citationsView, { filter: 'all', search: '', sort: 'text', limit: Math.max(ROWS_AT_A_TIME, sources.indexOf(source) + 20) });
  citationsView.open.add(key);
  viewsChanged('citations');
  showTab('citations');
  pointAt($('citations-table').querySelector(`[data-source="${CSS.escape(key)}"]`));
  if (check && source.check >= 0) runZoteroCheck('citation', source.check);
}

/* An entry of the list, by its place in it. */
function showEntry(index) {
  Object.assign(listView, { filter: 'all', search: '', limit: Math.max(ROWS_AT_A_TIME, index + 20) });
  viewsChanged('list');
  showTab('list');
  pointAt($('list-table').querySelector(`[data-row="${index}"]`));
}

VIEWS.citations = drawCitations;
VIEWS.list = drawList;
