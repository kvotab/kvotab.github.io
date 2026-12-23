/* ==========================================================================
   SKB REFERENCE CHECKER — findings view

   The second tab: the rules that were broken at the left, and the places
   that break the one chosen at its right, each to be ticked off, shown in
   the document or copied for Word's search.

   One of the skbref-*.js classic scripts, which share one global scope
   (README-skbref.md has the load order).
   ========================================================================== */
'use strict';

const FINDINGS_AT_A_TIME = 40;
const EVERY_FINDING = Object.freeze({ topic: 'all', level: 'all', chapter: 'all', search: '', show: 'open' });

/*
  What is looked at: the filters, by 'rule' or by 'chapter', the group chosen
  and the finding stood at. ticked holds what was ticked off since a filter
  was last changed: those stay on the page, to be taken back.
*/
const findingsView = { ...EVERY_FINDING, by: 'rule', group: null, current: null, limit: FINDINGS_AT_A_TIME, ticked: new Set(), inGroup: false };

/* ── Which findings ───────────────────────────────────────────────────────── */

function findingText(finding) {
  return `${finding.match} ${finding.ruleName} ${finding.description} ${finding.fullContext || finding.context || ''} ${finding.place.heading}`.toLowerCase();
}

/* Whether a finding is one of those looked at, the filter named left out. */
function isLookedAt(finding, without = '') {
  const view = findingsView, done = findingIsDone(finding);
  if (without !== 'topic' && view.topic !== 'all' && finding.topic !== view.topic) return false;
  if (view.level === 'judge+' ? finding.level === 'fix' : view.level !== 'all' && finding.level !== view.level) return false;
  if (view.chapter !== 'all' && finding.place.chapter !== view.chapter) return false;
  if (view.show === 'open' && done && !view.ticked.has(finding.mark)) return false;
  if (view.show === 'done' && !done && !view.ticked.has(finding.mark)) return false;
  if (view.show === 'new' && !analysis.changed?.fresh.has(finding.mark)) return false;
  return !view.search || view.search.toLowerCase().split(/\s+/).every(word => findingText(finding).includes(word));
}

/* The findings looked at, under the rule they break or, in the document's
   order, under the chapter they are in. */
function findingGroups() {
  const findings = analysis.findings.filter(finding => isLookedAt(finding));
  const groups = findingsView.by === 'rule' ? findingsByRule(findings)
    : [...groupBy(findings, finding => finding.place.chapter)].map(([key, list]) => ({ key, first: list[0], findings: list }));
  for (const group of groups) group.left = group.findings.filter(finding => !findingIsDone(finding)).length;
  return groups;
}

/* The number beside a rule or a kind: of those not ticked off, how many are
   left, so that it goes down with each that is. */
function countLookedAt(findings) {
  const counted = findingsView.show === 'open' ? findings.filter(finding => !findingIsDone(finding)) : findings;
  return `<span class="sr-count">${counted.length.toLocaleString('en')}</span>`;
}

/* ── A finding's words and place ──────────────────────────────────────────── */

/* Text with what cannot be seen made visible: a hard space underlined. */
function visibleText(text) {
  return escHtml(text).replace(/\u00a0/g, '<span class="sr-nbsp">\u00a0</span>').replace(/\t/g, '<span class="sr-nbsp">\u2003</span>');
}

/* The words around start..end with those between them marked, cut to radius
   characters at either side at a space where there is one. */
function markedText(text, start, end, radius = Infinity) {
  if (!(start >= 0 && end > start && end <= text.length)) return escHtml(truncate(text, radius * 2));
  let from = Math.max(0, start - radius), to = Math.min(text.length, end + radius);
  if (from) from = Math.min(start, (text.indexOf(' ', from) + 1 || from));
  if (to < text.length) to = Math.max(end, text.lastIndexOf(' ', to) > end ? text.lastIndexOf(' ', to) : to);
  return `${from ? '… ' : ''}${escHtml(text.slice(from, start))}<mark>${visibleText(text.slice(start, end))}</mark>${escHtml(text.slice(end, to))}${to < text.length ? ' …' : ''}`;
}

/* A finding's sentence with its words marked. */
function findingContext(finding, radius) {
  const text = String(finding.fullContext || finding.context || finding.match || '');
  let { matchStart: start, matchEnd: end } = finding;
  if (!finding.fullContext || !Number.isFinite(start)) {
    start = finding.match ? text.indexOf(finding.match) : -1;
    end = start + String(finding.match || '').length;
  }
  return markedText(text, start, end, radius);
}

function placeHtml(place) {
  return `<span class="sr-place">${escHtml(place.heading || place.detail || place.chapter)}</span>${place.heading && place.detail ? `<span>${escHtml(place.detail)}</span>` : ''}`;
}

/*
  Words to look for the finding by in Word: its own, with as many of its
  neighbours as make them the only ones of their kind in the document. Word's
  search takes 255 characters, and ^ is a sign of its own there.
*/
function searchWords(finding) {
  const text = String(finding.fullContext || finding.context || ''), whole = documentText();
  if (!Number.isFinite(finding.matchStart) || !text) return wordSearch(finding.match);
  let { matchStart: from, matchEnd: to } = finding;
  const once = words => { const at = whole.indexOf(words); return at >= 0 && whole.indexOf(words, at + 1) < 0; };
  for (let step = 0; step < 12 && to - from < 120 && !once(text.slice(from, to).trim()); step++) {
    from = Math.max(0, text.lastIndexOf(' ', Math.max(0, from - 2)) + 1 || 0);
    const next = text.indexOf(' ', to + 1);
    to = next < 0 ? text.length : next;
  }
  return wordSearch(text.slice(from, to).trim());
}
function wordSearch(words) { return words.slice(0, 200).replace(/\^/g, '^^').replace(/\t/g, '^t'); }

/* The whole text, a paragraph a line, made once for each reading. */
function documentText() {
  analysis.text ||= analysis.all.map(paragraph => paragraph.text || '').join('\n');
  return analysis.text;
}

/* ── A finding as a card ──────────────────────────────────────────────────── */

/* What a finding about a source has besides its sentence: the entry that is
   nearest, others by the same name, the other places it is cited at. */
function findingMore(finding) {
  const parts = [];
  if (finding.repeats) parts.push(`<p>The same in ${plural(finding.repeats, 'more place', 'more places')} of this table.</p>`);
  const entryLine = entry => `<li><button type="button" class="sr-link" data-entry="${analysis.entries.indexOf(entry)}">${escHtml(entry.key)}</button> ${escHtml(truncate(entry.body, 180))}</li>`;
  if (finding.nearest) parts.push(`<p>${finding.ruleId === CODED_CHECKS.citedOtherwise.id ? 'In the list' : 'The nearest in the list'}:</p><ul>${entryLine(finding.nearest)}</ul>`);
  if (finding.sameName?.length) parts.push(`<p>Others in the list by the same name:</p><ul>${finding.sameName.map(entryLine).join('')}</ul>`);
  if (finding.alike) parts.push(`<ul>${finding.alike.map(entryLine).join('')}</ul>`);
  if (finding.citations?.length > 1) {
    const [, ...others] = finding.citations;
    parts.push(`<details class="sr-more"><summary>Cited at ${plural(others.length, 'more place', 'more places')}</summary><ul>${others.slice(0, 60).map(citation =>
      `<li>${placeHtml(citationWhere(citation))} ${markedText(citation.paraText, citation.matchStart ?? -1, citation.matchEnd ?? -1, 70)}</li>`).join('')}${others.length > 60 ? `<li>and ${others.length - 60} more</li>` : ''}</ul></details>`);
  }
  return parts.length ? `<div class="sr-finding-more">${parts.join('')}</div>` : '';
}

function findingCard(finding, { rule = false, radius = 170 } = {}) {
  const done = findingIsDone(finding), known = ruleCatalogue().get(finding.ruleId);
  const own = finding.description && finding.description !== known?.description ? finding.description : '';
  const words = rule ? own || known?.description || finding.description : own;
  const atPlace = finding.paragraphIndex !== null && finding.paragraphIndex !== undefined;
  const source = finding.topic === 'match' && finding.citationKey && finding.nearest === null;
  return `<article class="sr-finding ${finding.level}${done ? ' done' : ''}${finding.id === findingsView.current ? ' current' : ''}" data-finding="${finding.id}" tabindex="-1">
    <div class="sr-finding-head">${placeHtml(finding.place)}${analysis.changed?.fresh.has(finding.mark) ? '<span class="sr-new">new</span>' : ''}</div>
    ${words ? `<p class="sr-finding-words">${escHtml(words)}</p>` : ''}
    <p class="sr-finding-text">${findingContext(finding, radius)}</p>
    ${findingMore(finding)}
    <div class="sr-finding-actions">
      <button type="button" class="sr-btn tiny secondary" data-act="done" aria-pressed="${done}">${done ? 'Ticked off · take back' : 'Tick off'}</button>
      ${atPlace ? '<button type="button" class="sr-link" data-act="open">In the document</button>' : ''}
      <button type="button" class="sr-link" data-act="copy">Copy the words</button>
      ${finding.citationKey ? '<button type="button" class="sr-link" data-act="citation">Under Citations</button>' : ''}
      ${source && usingLocalZoteroDatabase() ? '<button type="button" class="sr-link" data-act="zotero">Look in Zotero</button>' : ''}
    </div>
  </article>`;
}

/* ── The page ─────────────────────────────────────────────────────────────── */

function buildFindingsPane() {
  $('pane-findings').innerHTML = `<div class="sr-toolbar">
      <div class="sr-filters">
        <input type="search" id="findings-search" placeholder="Search what was found" aria-label="Search what was found" autocomplete="off" spellcheck="false">
        <select id="findings-level" aria-label="How much a finding weighs">
          <option value="all">To correct and to judge</option><option value="fix">To correct</option><option value="judge+">To judge, and minor</option><option value="judge">To judge</option><option value="minor">Minor</option>
        </select>
        <select id="findings-show" aria-label="Which of them"><option value="open">Not ticked off</option><option value="all">All</option><option value="new">New since the last reading</option><option value="done">Ticked off</option></select>
        <select id="findings-chapter" aria-label="In which chapter"></select>
        <select id="findings-by" aria-label="In what order"><option value="rule">Rule by rule</option><option value="chapter">Chapter by chapter</option></select>
      </div>
      <span class="kvot-info-slot" data-info-key="tab:findings"></span>
    </div>
    <div class="sr-chips" id="findings-topics" role="group" aria-label="Kind of finding"></div>
    <div class="sr-split" id="findings-split">
      <nav class="sr-groups" id="findings-groups" aria-label="Rules or chapters with findings"></nav>
      <div class="sr-scroll" id="findings-list"></div>
    </div>`;
  KvotInfo.mount($('pane-findings'));

  const filter = change => { Object.assign(findingsView, change, { limit: FINDINGS_AT_A_TIME, ticked: new Set() }); drawFindings(); };
  let waiting = 0;
  $('findings-search').addEventListener('input', event => {
    clearTimeout(waiting);
    waiting = setTimeout(() => filter({ search: event.target.value.trim() }), 160);
  });
  $('findings-level').addEventListener('change', event => filter({ level: event.target.value }));
  $('findings-show').addEventListener('change', event => filter({ show: event.target.value }));
  $('findings-chapter').addEventListener('change', event => filter({ chapter: event.target.value }));
  $('findings-by').addEventListener('change', event => { keepWrite('by', event.target.value); filter({ by: event.target.value, group: null }); });
  $('findings-topics').addEventListener('click', event => { const chip = event.target.closest('[data-topic]'); if (chip) filter({ topic: chip.dataset.topic, group: null }); });
  $('findings-groups').addEventListener('click', event => {
    const group = event.target.closest('[data-group]');
    if (group) { Object.assign(findingsView, { group: group.dataset.group, current: null, limit: FINDINGS_AT_A_TIME, inGroup: true }); drawFindings(); $('findings-list').scrollTop = 0; $('findings-list').querySelector('h3')?.focus({ preventScroll: true }); }
  });
  $('findings-list').addEventListener('click', followFinding);
  findingsView.by = keepRead('by', 'rule') === 'chapter' ? 'chapter' : 'rule';
}

function emptyPane(pane, words) {
  pane.innerHTML = `<div class="sr-scroll"><p class="sr-empty">${words}</p><p><button type="button" class="sr-btn" data-start>Open a report…</button></p></div>`;
  pane.querySelector('[data-start]').addEventListener('click', chooseReport);
}

function drawFindings() {
  const pane = $('pane-findings');
  if (!analysis) { emptyPane(pane, 'What the checks find in a report is listed here, rule by rule. Open a report first.'); return; }
  if (!$('findings-split')) buildFindingsPane();
  const view = findingsView, groups = findingGroups();
  if (!groups.some(({ key }) => key === view.group)) { view.group = groups[0]?.key ?? null; view.inGroup = false; }

  if (document.activeElement !== $('findings-search')) $('findings-search').value = view.search;
  $('findings-level').value = view.level;
  $('findings-by').value = view.by;
  const show = $('findings-show');
  show.querySelector('[value="new"]').disabled = !analysis.changed;
  show.value = view.show;
  const chapters = [...new Set(analysis.findings.map(finding => finding.place.chapter))];
  $('findings-chapter').innerHTML = `<option value="all">The whole document</option>${chapters.map(chapter => `<option value="${escHtml(chapter)}">${escHtml(truncate(chapter, 60))}</option>`).join('')}`;
  $('findings-chapter').value = view.chapter;

  /* How many of each kind, with the other filters as they are. */
  const every = analysis.findings.filter(finding => isLookedAt(finding, 'topic')), among = groupBy(every, finding => finding.topic);
  const chip = (topic, label, findings = []) => findings.length || topic === view.topic ? `<button type="button" class="sr-chip" data-topic="${topic}" aria-pressed="${topic === view.topic}">${escHtml(label)}${countLookedAt(findings)}</button>` : '';
  $('findings-topics').innerHTML = chip('all', 'Everything', every) + Object.entries(RULE_TOPICS).map(([topic, label]) => chip(topic, label, among.get(topic))).join('');

  $('findings-split').classList.toggle('in-group', view.inGroup);
  $('findings-groups').innerHTML = findingGroupsHtml(groups);
  $('findings-list').innerHTML = findingListHtml(groups.find(({ key }) => key === view.group));
}

function findingGroupsHtml(groups) {
  let level = null;
  return groups.map(({ key, first, findings }) => {
    const byRule = findingsView.by === 'rule', heading = byRule && first.level !== level ? `<h3 class="sr-groups-head">${LEVELS[level = first.level].label}</h3>` : '';
    const name = byRule ? ruleHeading(first) : key;
    return `${heading}<button type="button" class="sr-group" data-group="${escHtml(key)}"${key === findingsView.group ? ' aria-current="true"' : ''}><span class="sr-group-name">${escHtml(truncate(name, 110))}</span>${countLookedAt(findings)}</button>`;
  }).join('');
}

function findingListHtml(group) {
  const view = findingsView;
  if (!group) {
    const filtered = Object.keys(EVERY_FINDING).some(name => view[name] !== EVERY_FINDING[name]);
    if (!analysis.findings.length) return '<p class="sr-empty">No rule that was used found anything in this document.</p>';
    return filtered ? '<p class="sr-empty">Nothing here with these filters. <button type="button" class="sr-link" data-act="clear">Take the filters away</button></p>'
      : '<p class="sr-empty">Everything is ticked off. <button type="button" class="sr-link" data-act="show-all">Show it all the same</button></p>';
  }
  const { first, findings } = group, byRule = view.by === 'rule', rule = ruleCatalogue().get(first.ruleId);
  const places = findings.reduce((sum, finding) => sum + findingPlaces(finding), 0), ticked = findings.filter(findingIsDone).length;
  const counts = [plural(places, 'place'), ticked ? `${ticked.toLocaleString('en')} ticked off` : ''].filter(Boolean).join(', ');
  return `<div class="sr-rule-head">
      <button type="button" class="sr-btn small secondary sr-back" data-act="back">‹ ${byRule ? 'The rules' : 'The chapters'}</button>
      <h3 tabindex="-1">${escHtml(byRule ? ruleHeading(first) : group.key)}</h3>
      <p class="sr-rule-about">${byRule ? `${LEVELS[first.level].label} · ${escHtml(rule?.guide || first.source || '')} · ` : ''}${counts}</p>
      <div class="sr-rule-actions">
        <button type="button" class="sr-btn small secondary" data-act="all">${ticked === findings.length ? 'Take them all back' : findings.length === 1 ? 'Tick it off' : `Tick all ${findings.length.toLocaleString('en')} off`}</button>
        ${byRule ? '<button type="button" class="sr-btn small secondary" data-act="rule-off">Don’t use this rule</button>' : ''}
      </div>
    </div>
    ${findings.slice(0, view.limit).map(finding => findingCard(finding, { rule: !byRule })).join('')}
    ${findings.length > view.limit ? `<p><button type="button" class="sr-btn small secondary" data-act="more">Show ${Math.min(FINDINGS_AT_A_TIME, findings.length - view.limit)} more of ${(findings.length - view.limit).toLocaleString('en')}</button></p>` : ''}`;
}

/* ── What is pressed ──────────────────────────────────────────────────────── */

function groupLookedAt() { return findingGroups().find(({ key }) => key === findingsView.group); }

/* Tick findings off, or take that back. The document on show is not drawn
   again for it: its marks are dimmed where they stand. */
function tickOff(findings, done) {
  for (const { mark } of findings) findingsView.ticked.add(mark);
  markFindings(findings, done);
  countFindings();
  for (const name of ['overview', 'findings', 'document', 'list']) staleViews.add(name);
  if (shownTab === 'document') { staleViews.delete('document'); dimMarks(findings); } else viewsChanged(shownTab);
}

/* The number beside the tab's name: what is to be corrected and not done. */
function countFindings() {
  setTabCount('findings', analysis ? analysis.findings.filter(finding => !findingIsDone(finding)).length : 0);
}

/* A press in the list of findings, in any view that shows cards. */
function followFinding(event) {
  const entry = event.target.closest('[data-entry]');
  if (entry) { showEntry(Number(entry.dataset.entry)); return; }
  const act = event.target.closest('[data-act]')?.dataset.act;
  const card = event.target.closest('[data-finding]');
  const finding = card && analysis.findings.find(({ id }) => id === card.dataset.finding);
  if (finding) standAt(finding, { scroll: false });
  if (act) actOnFinding(act, finding, event.target.closest('[data-act]'));
}

async function actOnFinding(act, finding, button = null) {
  const group = groupLookedAt();
  switch (act) {
    case 'done': tickOff([finding], !findingIsDone(finding)); break;
    case 'open': showInDocument(finding); break;
    case 'copy': if (await copyText(searchWords(finding))) flashButton(button, 'Copied'); break;
    case 'citation': showCitation(finding.citationKey); break;
    case 'zotero': showCitation(finding.citationKey, { check: true }); break;
    case 'all': tickOff(group.findings, group.left > 0); break;
    case 'more': findingsView.limit += FINDINGS_AT_A_TIME; drawFindings(); break;
    case 'back': findingsView.inGroup = false; $('findings-split').classList.remove('in-group'); $('findings-groups').querySelector('[aria-current]')?.focus(); break;
    case 'clear': showFindings({}); break;
    case 'show-all': showFindings({ show: 'all' }); break;
    case 'rule-off': {
      const rule = ruleCatalogue().get(group.first.ruleId);
      if (!rule) break;
      switchRule(rule.rule, false);
      say(`The rule is off: “${truncate(rule.name, 90)}” It is switched on again under Rules.`, 'ok');
      viewsChanged('rules');
      await checkCurrentDocument();
      break;
    }
  }
}

/* The finding the keys act on: its card is marked, and on the page. */
function standAt(finding, { scroll = true } = {}) {
  findingsView.current = finding?.id || null;
  for (const card of document.querySelectorAll('.sr-finding.current')) card.classList.remove('current');
  const card = finding && $('findings-list')?.querySelector(`[data-finding="${finding.id}"]`);
  if (!card) return;
  card.classList.add('current');
  if (scroll) { card.scrollIntoView({ block: 'nearest' }); card.focus({ preventScroll: true }); }
}

/* The next finding, or the one before: past the end of a rule, the next. */
function stepFinding(by) {
  const groups = findingGroups();
  let at = groups.findIndex(({ key }) => key === findingsView.group);
  if (at < 0) return;
  let index = groups[at].findings.findIndex(({ id }) => id === findingsView.current) + (findingsView.current ? by : by > 0 ? 1 : 0);
  if (index >= groups[at].findings.length || index < 0) {
    at += by;
    if (!groups[at]) return;
    index = by > 0 ? 0 : groups[at].findings.length - 1;
    Object.assign(findingsView, { group: groups[at].key, limit: Math.max(FINDINGS_AT_A_TIME, index + 1), inGroup: true });
  }
  const finding = groups[at].findings[index];
  findingsView.limit = Math.max(findingsView.limit, index + 1);
  findingsView.current = finding.id;
  drawFindings();
  standAt(finding);
}

/* Open the tab on what is asked for: filters, by name, or one finding. */
function showFindings(filters, finding = null) {
  Object.assign(findingsView, EVERY_FINDING, filters, { group: null, current: null, limit: FINDINGS_AT_A_TIME, ticked: new Set(), inGroup: false });
  if (finding) {
    const byRule = findingsView.by === 'rule';
    if (findingIsDone(finding)) findingsView.show = 'all';
    Object.assign(findingsView, { group: byRule ? `${finding.level} ${finding.ruleId}` : finding.place.chapter, current: finding.id, inGroup: true });
    const index = findingGroups().find(({ key }) => key === findingsView.group)?.findings.indexOf(finding) ?? 0;
    findingsView.limit = Math.max(FINDINGS_AT_A_TIME, index + 10);
  }
  viewsChanged('findings');
  showTab('findings', { focus: !finding });
  if (finding) standAt(finding);
}

const currentFinding = () => analysis?.findings.find(({ id }) => id === findingsView.current);
TAB_KEYS.findings = {
  n: () => analysis && stepFinding(1), j: () => analysis && stepFinding(1),
  p: () => analysis && stepFinding(-1), k: () => analysis && stepFinding(-1),
  d: () => { const finding = currentFinding(); if (!finding) return; const done = !findingIsDone(finding); tickOff([finding], done); if (done) stepFinding(1); else standAt(finding); },
  o: () => { const finding = currentFinding(); if (finding) showInDocument(finding); },
  c: () => { const finding = currentFinding(); if (finding) actOnFinding('copy', finding, document.querySelector('.sr-finding.current [data-act="copy"]')); }
};
VIEWS.findings = drawFindings;
