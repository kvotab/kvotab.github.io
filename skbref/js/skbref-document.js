/* ==========================================================================
   SKB REFERENCE CHECKER — document

   The report's text from its first heading to its last footnote, with what
   was found marked in it: an outline at the left, the marks one after the
   other, and what a mark stands for beside it.

   One of the skbref-*.js classic scripts, which share one global scope
   (README-skbref.md has the load order).
   ========================================================================== */
'use strict';

/* marks: which are shown, 'all', a level, 'topic:…', 'citations' or 'none';
   at: the mark stood at, an element; heading: the one pressed in the outline,
   {index, at}, until the text is scrolled away from at. */
const documentView = { marks: 'all', at: null, drawnFor: null, heading: null };

const BLOCKS_IN_A_CHUNK = 50;

/* ── The marks ────────────────────────────────────────────────────────────── */

/*
  What is marked, by paragraph: Map index → [{start, end, tone, id}], where
  start is null for a finding about the paragraph as a whole, and id is the
  finding's or, of a citation, "s" and the source's place in the text's order.
*/
function documentMarks() {
  const marks = new Map(), show = documentView.marks;
  const add = (index, mark) => { if (index !== null && index !== undefined) (marks.get(index) || marks.set(index, []).get(index)).push(mark); };
  const at = (start, end) => Number.isFinite(start) && end > start ? { start, end } : { start: null, end: null };
  if (show === 'none') return marks;
  if (show === 'citations') {
    citedSources().forEach((source, index) => {
      for (const citation of source.citations) add(citation.paraIndex, { ...at(citation.matchStart, citation.matchEnd), tone: SOURCE_STATES[source.state].tone || 'plain', id: `s${index}` });
    });
    return marks;
  }
  for (const finding of analysis.findings) {
    const done = findingIsDone(finding);
    if (done && finding.id !== findingsView.current) continue;
    if (show in LEVELS ? finding.level !== show : show.startsWith('topic:') && finding.topic !== show.slice(6)) continue;
    const mark = { tone: finding.level, id: finding.id, done };
    add(finding.paragraphIndex, { ...at(finding.matchStart, finding.matchEnd), ...mark });
    for (const citation of (finding.citations || []).slice(1)) add(citation.paraIndex, { ...at(citation.matchStart, citation.matchEnd), ...mark });
  }
  return marks;
}

/* A paragraph's text with its marks. Where two overlap the text is cut at
   their ends, and a piece under both leads to both. */
function markedParagraph(text, marks) {
  const ranges = marks.filter(mark => mark.start !== null && mark.start < text.length);
  if (!ranges.length) return escHtml(text);
  const cuts = [...new Set([0, text.length, ...ranges.flatMap(({ start, end }) => [start, Math.min(end, text.length)])])].sort((a, b) => a - b);
  const tones = [...Object.keys(LEVELS), 'plain', 'ok'];
  let html = '';
  for (let index = 0; index < cuts.length - 1; index++) {
    const [from, to] = [cuts[index], cuts[index + 1]];
    const over = ranges.filter(({ start, end }) => start <= from && end >= to);
    const piece = text.slice(from, to);
    if (!over.length) { html += escHtml(piece); continue; }
    const tone = tones.find(name => over.some(mark => mark.tone === name));
    html += `<mark class="${tone}${over.every(mark => mark.done) ? ' done' : ''}" data-marks="${[...new Set(over.map(({ id }) => id))].join(' ')}">${visibleText(piece)}</mark>`;
  }
  return html;
}

/* ── The text ─────────────────────────────────────────────────────────────── */

function paragraphHtml(paragraph, marks) {
  const here = marks.get(paragraph.index) || [], text = paragraph.text || '';
  const whole = here.filter(mark => mark.start === null);
  const level = paragraph.heading?.paragraph === paragraph ? Math.min(6, paragraph.heading.level + 2) : 0;
  const tag = level ? `h${level}` : 'p';
  const number = paragraph.noteNumber || paragraph.number;
  const classes = [paragraph.isReferenceList ? 'entry' : '', whole.length ? `whole ${whole[0].tone}` : ''].filter(Boolean).join(' ');
  return `<${tag} data-paragraph-index="${paragraph.index}"${classes ? ` class="${classes}"` : ''}${whole.length ? ` data-marks="${whole.map(({ id }) => id).join(' ')}"` : ''}>${number ? `<span class="sr-doc-number">${escHtml(String(number))}</span> ` : ''}<span class="sr-doc-text">${markedParagraph(text, here)}</span></${tag}>`;
}

/* A table's rows and cells, from the paragraphs that are in it. */
function tableHtml(paragraphs, marks) {
  const rows = groupBy(paragraphs, paragraph => paragraph.table.row);
  return `<div class="sr-doc-table"><table><tbody>${[...rows.values()].map(row => `<tr>${[...groupBy(row, paragraph => paragraph.table.cell).values()].map(cell =>
    `<td>${cell.filter((paragraph, index) => paragraph.text || !index).map(paragraph => paragraphHtml(paragraph, marks)).join('')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

/* Some paragraphs as blocks of HTML: a paragraph, or a table. */
function documentBlocks(paragraphs, marks) {
  const blocks = [];
  let page = null;
  for (let index = 0; index < paragraphs.length; index++) {
    const paragraph = paragraphs[index];
    if (paragraph.pageNumber && paragraph.pageNumber !== page) {
      page = paragraph.pageNumber;
      blocks.push(`<p class="sr-doc-page" id="doc-page-${page}">Page ${page}</p>`);
    }
    if (paragraph.table) {
      let end = index;
      while (paragraphs[end + 1]?.table?.id === paragraph.table.id) end++;
      blocks.push(tableHtml(paragraphs.slice(index, end + 1), marks));
      index = end;
    } else if (paragraph.text) blocks.push(paragraphHtml(paragraph, marks));
  }
  return blocks;
}

/* The document in chunks that the browser lays out as they are scrolled to. */
function documentHtml() {
  const marks = documentMarks(), blocks = documentBlocks(analysis.main, marks);
  const inMain = new Set(analysis.main);
  const parts = groupBy(analysis.all.filter(paragraph => !inMain.has(paragraph) && paragraph.text && (settings.comments || !/comments\.xml$/.test(paragraph.sourcePart))), partName);
  if (currentFormat === 'docx') for (const [part, paragraphs] of parts) blocks.push(`<h3 class="sr-doc-part">${escHtml(part)}</h3>`, ...documentBlocks(paragraphs, marks));
  else if (parts.size) blocks.push('<h3 class="sr-doc-part">Footnotes</h3>', ...documentBlocks([...parts.values()].flat(), marks));
  let html = '';
  for (let from = 0; from < blocks.length; from += BLOCKS_IN_A_CHUNK) html += `<div class="sr-doc-chunk">${blocks.slice(from, from + BLOCKS_IN_A_CHUNK).join('')}</div>`;
  return html;
}

/* The headings, each with how much is left to look at down to the next. */
function outlineHtml() {
  const under = new Map();
  for (const finding of analysis.findings) {
    if (findingIsDone(finding)) continue;
    const heading = analysis.all[finding.paragraphIndex]?.heading;
    if (heading) under.set(heading, (under.get(heading) || 0) + 1);
  }
  const top = Math.min(...analysis.outline.map(({ level }) => level));
  return analysis.outline.map(heading => `<button type="button" class="sr-outline level-${Math.min(4, heading.level - top)}" data-heading="${heading.paragraph.index}"><span class="sr-group-name">${escHtml(truncate(heading.title, 90))}</span>${under.has(heading) ? `<span class="sr-count">${under.get(heading).toLocaleString('en')}</span>` : ''}</button>`).join('')
    || '<p class="sr-about">No headings were found.</p>';
}

/* ── The page ─────────────────────────────────────────────────────────────── */

function buildDocumentPane() {
  const pane = $('pane-document');
  pane.innerHTML = `<div class="sr-toolbar">
      <div class="sr-filters">
        <button type="button" class="sr-btn small secondary sr-back" id="document-outline-btn" aria-expanded="false" aria-controls="document-outline">Contents</button>
        <select id="document-marks" aria-label="What is marked in the text"></select>
        <span class="sr-steps-line"><button type="button" class="sr-btn small secondary" id="document-back" aria-label="The mark before">‹</button><span id="document-at" role="status"></span><button type="button" class="sr-btn small secondary" id="document-on" aria-label="The next mark">›</button></span>
      </div>
      <span class="kvot-info-slot" data-info-key="tab:document"></span>
    </div>
    <div class="sr-split sr-doc-split" id="document-split">
      <nav class="sr-groups" id="document-outline" aria-label="Contents of the report"></nav>
      <div class="sr-scroll" id="document-scroll" tabindex="0" aria-label="The report’s text"><article class="sr-doc" id="document-text"></article></div>
    </div>
    <div class="sr-doc-card" id="document-card" role="region" aria-label="What is marked" hidden></div>`;
  KvotInfo.mount(pane);
  $('document-marks').addEventListener('change', event => { documentView.marks = event.target.value; closeDocumentCard(); drawDocument(); });
  $('document-back').addEventListener('click', () => stepMark(-1));
  $('document-on').addEventListener('click', () => stepMark(1));
  $('document-outline-btn').addEventListener('click', () => {
    const open = $('document-split').classList.toggle('outline-open');
    $('document-outline-btn').setAttribute('aria-expanded', String(open));
  });
  $('document-outline').addEventListener('click', event => {
    const heading = event.target.closest('[data-heading]');
    if (!heading) return;
    $('document-split').classList.remove('outline-open');
    $('document-outline-btn').setAttribute('aria-expanded', 'false');
    goToHeading(Number(heading.dataset.heading));
  });
  $('document-text').addEventListener('click', event => {
    const mark = event.target.closest('[data-marks]');
    if (mark && !String(getSelection())) standAtMark(mark, { scroll: false });
  });
  $('document-card').addEventListener('click', event => {
    if (event.target.closest('[data-close]')) { closeDocumentCard(); return; }
    const list = event.target.closest('[data-in-list]');
    if (list) { showFindings({}, analysis.findings.find(({ id }) => id === list.dataset.inList)); return; }
    const source = event.target.closest('[data-in-citations]');
    if (source) { showCitation(source.dataset.inCitations); return; }
    followFinding(event);
  });
  let waiting = false;
  $('document-scroll').addEventListener('scroll', () => {
    if (waiting) return;
    waiting = true;
    requestAnimationFrame(() => { waiting = false; markOutline(); });
  }, { passive: true });
}

function drawDocument() {
  const pane = $('pane-document');
  if (!analysis) { emptyPane(pane, 'The report’s text is shown here with everything that was found marked in it. Open a report first.'); return; }
  if (!$('document-text')) buildDocumentPane();
  const scroll = $('document-scroll'), again = documentView.drawnFor === analysis.document, top = scroll.scrollTop;
  const left = analysis.findings.filter(finding => !findingIsDone(finding));
  const option = (value, label, count) => `<option value="${value}"${count === 0 ? ' disabled' : ''}>${escHtml(label)}${count === undefined ? '' : ` (${count.toLocaleString('en')})`}</option>`;
  $('document-marks').innerHTML = option('all', 'Everything found', left.length)
    + Object.entries(LEVELS).map(([level, { label }]) => option(level, label, left.filter(finding => finding.level === level).length)).join('')
    + `<optgroup label="One kind">${Object.entries(RULE_TOPICS).map(([topic, label]) => option(`topic:${topic}`, label, left.filter(finding => finding.topic === topic).length)).join('')}</optgroup>`
    + `<optgroup label="Or">${option('citations', 'Every citation')}${option('none', 'Nothing')}</optgroup>`;
  $('document-marks').value = documentView.marks;
  $('document-outline').innerHTML = outlineHtml();
  $('document-text').innerHTML = documentHtml();
  documentView.drawnFor = analysis.document;
  documentView.at = null;
  if (again) scroll.scrollTop = top; else { scroll.scrollTop = 0; documentView.heading = null; closeDocumentCard(); }
  drawMarkCount();
  markOutline();
}

/* Findings ticked off, or not after all, while the text is on show. */
function dimMarks(findings) {
  for (const { id } of findings) {
    for (const mark of $('document-text').querySelectorAll(`[data-marks~="${id}"]`)) {
      mark.classList.toggle('done', mark.dataset.marks.split(' ').every(each => { const finding = analysis.findings.find(item => item.id === each); return finding && findingIsDone(finding); }));
    }
  }
  const card = [...$('document-card').querySelectorAll('[data-finding]')].map(element => element.dataset.finding);
  if (card.length) showDocumentCard(card);
  $('document-outline').innerHTML = outlineHtml();
  markOutline();
}

const documentParagraph = index => $('document-text').querySelector(`[data-paragraph-index="${index}"]`);
const shownMarks = () => [...$('document-text').querySelectorAll('[data-marks]')];

function drawMarkCount() {
  const marks = shownMarks(), at = marks.indexOf(documentView.at);
  $('document-at').textContent = !marks.length ? 'No marks' : at < 0 ? plural(marks.length, 'mark') : `${(at + 1).toLocaleString('en')} of ${marks.length.toLocaleString('en')}`;
  $('document-back').disabled = $('document-on').disabled = !marks.length;
}

/* The chunks above are laid out as they come into view, which moves what is
   below them: the place is looked up again in the next frame. */
function bringIntoView(element, block = 'center') {
  if (!element) return;
  element.scrollIntoView({ block });
  requestAnimationFrame(() => element.scrollIntoView({ block }));
}

/* A heading pressed in the outline. One near the report's end cannot be
   scrolled to the top of the text, so it is lit up where it stands. */
function goToHeading(index) {
  const heading = documentParagraph(index);
  bringIntoView(heading, 'start');
  lightUp(heading);
  requestAnimationFrame(() => {
    documentView.heading = { index, at: $('document-scroll').scrollTop };
    markOutline();
  });
}

/* The heading being read, marked in the outline: the one pressed there, and
   once the text is scrolled the last one above its top. */
function markOutline() {
  const scroll = $('document-scroll'), top = scroll.getBoundingClientRect().top + 60;
  if (documentView.heading && Math.abs(scroll.scrollTop - documentView.heading.at) > 1) documentView.heading = null;
  let now = documentView.heading?.index ?? null;
  for (const heading of now === null ? analysis?.outline || [] : []) {
    const element = documentParagraph(heading.paragraph.index);
    if (!element) continue;
    if (element.getBoundingClientRect().top > top) break;
    now = heading.paragraph.index;
  }
  const outline = $('document-outline'), button = now === null ? null : outline.querySelector(`[data-heading="${now}"]`);
  if (outline.querySelector('[aria-current]') === button) return;
  outline.querySelector('[aria-current]')?.removeAttribute('aria-current');
  if (!button) return;
  button.setAttribute('aria-current', 'true');
  button.scrollIntoView({ block: 'nearest' });
}

/* ── A mark, and what it stands for ───────────────────────────────────────── */

function standAtMark(mark, { scroll = true } = {}) {
  documentView.at?.classList.remove('current');
  documentView.at = mark;
  drawMarkCount();
  if (!mark) return;
  mark.classList.add('current');
  /* The card first: it takes its room from the text. */
  showDocumentCard(mark.dataset.marks.split(' '));
  if (scroll) bringIntoView(mark); else mark.scrollIntoView({ block: 'nearest' });
}

function stepMark(by) {
  const marks = shownMarks();
  if (!marks.length) return;
  let at = marks.indexOf(documentView.at);
  if (at < 0) {
    /* From where the text is being read. */
    const top = $('document-scroll').getBoundingClientRect().top;
    const next = marks.findIndex(mark => mark.getBoundingClientRect().top >= top);
    at = by > 0 ? (next < 0 ? 0 : next) : (next < 0 ? marks.length : next) - 1;
  } else at += by;
  standAtMark(marks[(at + marks.length) % marks.length]);
}

function showDocumentCard(ids) {
  const card = $('document-card');
  card.innerHTML = `<button type="button" class="sr-close" data-close aria-label="Close">×</button>${ids.map(id => {
    if (id[0] === 's') {
      const source = citedSources()[Number(id.slice(1))], { label, tone } = SOURCE_STATES[source.state];
      return `<div class="sr-finding"><h4>${escHtml(source.name)}</h4><p><span class="sr-state ${tone}">${label}</span></p>${source.entries.map(entry => `<p class="sr-finding-text">${renderTextWithBold(entry.body, entry.boldSpans)}</p>`).join('')}
        <div class="sr-finding-actions"><button type="button" class="sr-link" data-in-citations="${escHtml(source.name)}">Under Citations, ${plural(source.citations.length, 'place')}</button></div></div>`;
    }
    const finding = analysis.findings.find(item => item.id === id), rule = ruleCatalogue().get(finding.ruleId), done = findingIsDone(finding);
    return `<div class="sr-finding ${finding.level}${done ? ' done' : ''}" data-finding="${finding.id}">
      <h4>${escHtml(finding.description && finding.description !== '?' ? finding.description : finding.ruleName)}</h4>
      <p class="sr-rule-about">${LEVELS[finding.level].label} · ${escHtml(rule?.guide || finding.source || '')}</p>
      ${findingMore(finding)}
      <div class="sr-finding-actions">
        <button type="button" class="sr-btn tiny secondary" data-act="done" aria-pressed="${done}">${done ? 'Ticked off · take back' : 'Tick off'}</button>
        <button type="button" class="sr-link" data-in-list="${finding.id}">Under Findings</button>
        <button type="button" class="sr-link" data-act="copy">Copy the words</button>
      </div></div>`;
  }).join('')}`;
  card.hidden = false;
}

function closeDocumentCard() {
  if (!$('document-card')) return;
  $('document-card').hidden = true;
  $('document-card').innerHTML = '';
}

/* ── From elsewhere on the page ───────────────────────────────────────────── */

/* A finding at its place in the text. */
function showInDocument(finding) {
  if (finding.paragraphIndex === null || finding.paragraphIndex === undefined) return;
  findingsView.current = finding.id;
  const shown = documentView.marks === 'all' || documentView.marks === finding.level || documentView.marks === `topic:${finding.topic}`;
  if (!shown) documentView.marks = 'all';
  viewsChanged('document');
  showTab('document');
  const paragraph = documentParagraph(finding.paragraphIndex);
  const mark = paragraph?.matches(`[data-marks~="${finding.id}"]`) ? paragraph : paragraph?.querySelector(`[data-marks~="${finding.id}"]`);
  if (mark) standAtMark(mark); else { bringIntoView(paragraph); showDocumentCard([finding.id]); }
}

/* A paragraph, with the words from an offset on shown for a moment. */
function showParagraph(index, from = null) {
  const source = citedSources().findIndex(item => item.citations.some(citation => citation.paraIndex === index && (from === null || citation.matchStart === from)));
  if (source >= 0) documentView.marks = 'citations';
  viewsChanged('document');
  showTab('document');
  const paragraph = documentParagraph(index);
  const mark = source >= 0 && [...paragraph?.querySelectorAll(`[data-marks~="s${source}"]`) || []].find(element => from === null || offsetIn(paragraph, element) >= from);
  if (mark) standAtMark(mark); else { bringIntoView(paragraph); lightUp(paragraph); }
}

/* Where in its paragraph's text an element begins. */
function offsetIn(paragraph, element) {
  const text = paragraph.querySelector('.sr-doc-text'), range = document.createRange();
  range.setStart(text, 0);
  range.setEndBefore(element);
  return range.toString().length;
}

TAB_KEYS.document = {
  n: () => analysis && stepMark(1), j: () => analysis && stepMark(1),
  p: () => analysis && stepMark(-1), k: () => analysis && stepMark(-1),
  d: () => {
    const finding = analysis?.findings.find(({ id }) => id === $('document-card')?.querySelector('[data-finding]')?.dataset.finding);
    if (finding) tickOff([finding], !findingIsDone(finding));
  },
  escape: closeDocumentCard
};
VIEWS.document = drawDocument;
