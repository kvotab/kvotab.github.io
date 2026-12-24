/* ==========================================================================
   SKB QC SUMMARY: the views

   The heading with what was read, the tabs, and four of the views under them:
   the overview, the parameters, the data points and the files. A name filters
   what is shown, a number opens the parameters it counts, and an ID opens the
   parameter itself. (The calculation cases and the comparison have files of
   their own.)
   ========================================================================== */
'use strict';
/* eslint-disable no-unused-vars */

/* The tables hold a window over the matching rows rather than all of them:
   93 416 rows is 841 000 DOM nodes and near a second per render, and the way
   to a row is to filter, not to scroll past ninety thousand. */
const PAGE_SIZE = 500;
let tableLimit = PAGE_SIZE, activeTab = 'overview', filesPart = 'books', matrixBy = 'reviewer';
/* Counts the changes of what is shown, for the lists that are not in sight; and the parameter that was open when a view was left. */
let listTurn = 0, cardSeen = {};
const expanded = { book: new Set(), set: new Set() };
const sortBy = { params: { key: 'place', dir: 1 }, books: { key: 'path', dir: 1 }, sets: { key: 'state', dir: 1 } };

/* ---- The frame ---------------------------------------------------------------------------------- */
/* Any change to what is being shown starts the window, and every list, again at the top. */
function fromTheTop() { tableLimit = PAGE_SIZE; listTurn++; invalidate(); }
function rerender() { fromTheTop(); render(); }
const openLists = () => document.querySelectorAll('.qc-view:not([hidden]) .table-wrap');
/* The open list alone, in another order or of other lines. */
function listAnew() {
  tableLimit = PAGE_SIZE;
  render();
  for (const box of openLists()) box.scrollTop = 0;
}
function render() {
  if (!model) return;
  const st = filterState(), space = $('workspace').classList;
  /* The Folder column, and its filter, only once some workbook came with its folder. */
  space.toggle('no-folders', !rows.some((r) => r.folder));
  space.toggle('no-cases', !cases?.list.length);
  renderHead();
  renderFilterBar();
  renderTabCounts(st);
  VIEWS[activeTab].draw(st);
  renderCard(st);
  fitBarLabels();
  fitTables();
  for (const box of openLists()) if (box.turn !== listTurn) { box.turn = listTurn; box.scrollTop = 0; }
  noteView();
}
/* A view shows only once there is something for it: rows for the overview, the
   parameters and the data points, rows or exports for the files, TOML files
   for the cases, and two of anything for a comparison. */
const VIEWS = {
  overview: { there: () => rows.length > 0, draw: (st) => renderOverview(st) },
  params: { there: () => rows.length > 0, draw: (st) => renderParams(st) },
  rows: { there: () => rows.length > 0, draw: (st) => renderRows(st) },
  files: { there: () => rows.length > 0 || exportFiles.length > 0, draw: (st) => renderFiles(st) },
  cases: { there: () => !!cases, draw: (st) => renderCases(st) },
  compare: { there: () => rows.length > 0 || exportFiles.length > 1 || cases?.list.length > 1, draw: (st) => renderCompare(st) },
};
function showTab(name) {
  if (!Object.hasOwn(VIEWS, name) || (model && !VIEWS[name].there())) name = ['overview', 'files', 'cases'].find((k) => VIEWS[k].there()) || 'overview';
  /* A list keeps its place while another view is looked at; a parameter opened there is brought into sight in it. */
  const other = name !== activeTab && cardSeen[name] !== openCard;
  if (name !== activeTab) { tableLimit = PAGE_SIZE; cardSeen[activeTab] = openCard; }
  activeTab = name;
  for (const key of Object.keys(VIEWS)) {
    const on = key === name;
    $(`tab-btn-${key}`).setAttribute('aria-selected', String(on));
    $(`tab-btn-${key}`).tabIndex = on ? 0 : -1;
    $(`tab-${key}`).hidden = !on;
  }
  const tabs = $('tabs'), tab = $(`tab-btn-${name}`);
  if (tabs.scrollWidth > tabs.clientWidth) tabs.scrollLeft = tab.offsetLeft - (tabs.clientWidth - tab.offsetWidth) / 2;
  render();
  if (other) showLine();
}
/* Filters set, and a view of what they leave. */
function showWith(name, change = {}) {
  for (const [key, values] of Object.entries(change)) filters[key] = new Set(values);
  fromTheTop();
  showTab(name);
}
/* Files have been read: the workspace, and at first the view there is something for, or the one a link asked for. */
function showWorkspace(first) {
  /* The buttons of the start page go, and the keyboard with them: it goes on from the open tab. */
  const at = document.activeElement, lost = first && (!at || at === document.body || $('dropzone').contains(at));
  $('workspace').classList.add('show');
  $('app').classList.add('loaded');
  invalidate();
  if (linkedView) { const v = linkedView; linkedView = null; showView(v); }
  else {
    if (first && !rows.length) { activeTab = exportFiles.length ? 'files' : 'cases'; filesPart = 'sets'; }
    showTab(activeTab);
  }
  if (lost) $(`tab-btn-${activeTab}`).focus({ preventScroll: true });
}

/* The heading: what was read, each with where it is, and whether it has changed since. */
function renderHead() {
  const sourcePaths = new Set(rows.map((r) => r.path)), exportPaths = new Set(exportFiles.map((e) => e.path));
  const others = new Set(loadedFiles.filter((p) => !sourcePaths.has(p) && !exportPaths.has(p))).size, stale = exportFiles.filter((e) => e.stale).length;
  const pill = (n, what, go) => `<button type="button" class="qc-pill" data-go="${go}"><b>${fmt(n)}</b> ${what}${n === 1 ? '' : 's'}</button>`;
  redraw($('file-info'), (sourcePaths.size ? pill(sourcePaths.size, 'source workbook', 'files:books') : '')
    + (exportFiles.length ? pill(exportFiles.length, 'input-set export', 'files:sets') : '')
    + (tomlFiles.length ? pill(tomlFiles.length, 'TOML file', 'cases') : '')
    + (others ? `<button type="button" class="qc-pill more" id="notes-btn" popovertarget="notes-pop"><b>${fmt(others)}</b> workbook${others === 1 ? '' : 's'} without QC columns</button>` : ''));
  const again = $('again-btn'), news = diskNews.length;
  again.hidden = !model || isExample();
  again.classList.toggle('news', news > 0);
  again.textContent = news ? `Read again: ${plural(news, 'file')} changed` : canReadAgain() ? 'Read again' : 'Read again…';
  again.title = news ? `Changed since ${news === 1 ? 'it was' : 'they were'} read: ${some(diskNews.map(nameOf), 8)}`
    : canReadAgain() ? 'Look in the same folders again, and read what has changed' : 'Choose the same folder again; what has changed is read';
}
function renderTabCounts(st) {
  for (const name of Object.keys(VIEWS)) $(`tab-btn-${name}`).hidden = !VIEWS[name].there();
  $('params-count').textContent = fmt(st.params.length);
  $('files-count').textContent = fmt(new Set(st.list.map((r) => r.path)).size + visibleExports(st).length);
  $('rows-count').textContent = fmt(st.list.length);
  $('cases-count').textContent = cases ? fmt(cases.list.length) : '';
  const changed = snapshot ? currentChanges().lines.length : 0;
  $('compare-count').textContent = changed ? fmt(changed) : '';
}

/* ---- Overview ------------------------------------------------------------------------------------- */
function renderOverview(st) {
  const { params } = st, approved = approvedIn(params), counts = statusCounts(params), review = counts.find(([k]) => k === 'In review')?.[1] || 0;
  $('ok-percent').textContent = pct(approved, params.length);
  $('status-note').innerHTML = params.length
    ? `${fmt(approved)} of ${plural(params.length, 'parameter')} approved (OK-PSAR, OK-UPSAR or OK-FSAR), ${fmt(review)} in review.`
    : 'No parameter matches the filters. <button type="button" class="link-btn" data-clear>Clear them</button>';
  $('status-bar').innerHTML = segBar(counts, { tall: true, label: 'QC status of the parameters' });
  redraw($('status-legend'), counts.map(([k, n]) => `<li><button type="button" data-list-status="${esc(k)}" data-tip="Show the parameters: ${esc(k)}">${swatch(k)}${esc(k)} <span class="lg-n">${fmt(n)}</span></button></li>`).join(''));

  const books = new Set(st.list.map((r) => r.path)).size, sheets = new Set(st.list.map((r) => r.sheetKey)).size;
  const reviewers = new Set(st.list.map((r) => r.who));
  reviewers.delete(BLANK);
  const { bits } = checksOf(), flagged = params.filter((e) => bits[e.p] & ATTENTION_BITS).length;
  $('count-ids').textContent = fmt(params.length);
  $('count-rows-sub').textContent = plural(st.list.length, 'row');
  $('count-books').textContent = fmt(books);
  $('count-sheets-sub').textContent = plural(sheets, 'sheet');
  $('count-reviewers').textContent = fmt(reviewers.size);
  $('count-comments-sub').textContent = `${plural(st.list.filter((r) => !isBlank(r.comment)).length, 'row')} with a comment`;
  $('count-flagged').textContent = fmt(flagged);
  $('tile-flagged').classList.toggle('flagged', flagged > 0);
  $('tile-flagged').disabled = !flagged;
  $('count-flagged-sub').textContent = flagged ? 'status or reviewer unclear' : 'each has one status and reviewer';
  $('tile-sets').hidden = !exportFiles.length;
  if (exportFiles.length) {
    const vis = visibleExports(st), stale = vis.filter((x) => x.e.stale).length;
    $('count-sets').textContent = fmt(vis.length);
    $('tile-sets').classList.toggle('flagged', stale > 0);
    $('count-sets-sub').textContent = stale ? `${fmt(stale)} out of date` : 'all agree with the workbooks';
  }
  renderMatrix(st);
  renderLooks(st);
  renderMovement();
}

/* What the matrix can be by: the lists of the filters. */
const MATRICES = [
  { key: 'reviewer', label: 'QC reviewer' },
  { key: 'comment', label: 'QC comment' },
  { key: 'folder', label: 'folder' },
  { key: 'file', label: 'workbook' },
  { key: 'set', label: 'input set' },
  { key: 'case', label: 'calculation case' },
];
/*
  The parameters under each value of a list: [{ value, label, sub, params }].
  They are counted as the list's own filter counts them, so that a number
  opens exactly what it counts. A parameter with two reviewers is under both:
  the question is what is on each person's plate, and it is on both of theirs.
*/
function matrixRows(st, by) {
  const under = paramsByValue(by, st.mask);
  const list = facetOptions(by).filter((o) => under.has(o.value) && isChosen(by, o.value)).map((o) => ({ ...o, sub: by === 'file' ? o.sub : '', params: [...under.get(o.value)].map((p) => model.params[p]) }));
  return by === 'reviewer' || by === 'comment' ? list.sort((a, b) => b.params.length - a.params.length || PLAIN.compare(a.label, b.label)) : list;
}
function renderMatrix(st) {
  const there = MATRICES.filter((m) => facetShown(m.key));
  if (!there.some((m) => m.key === matrixBy)) matrixBy = 'reviewer';
  const pick = $('matrix-by');
  pick.innerHTML = there.map((m) => `<option value="${m.key}"${m.key === matrixBy ? ' selected' : ''}>By ${esc(m.label)}</option>`).join('');
  const list = (st.matrix ??= {})[matrixBy] ??= matrixRows(st, matrixBy);
  if (!list.length) { $('matrix').innerHTML = '<div class="empty">Nothing to show.</div>'; return; }
  const counts = list.map((x) => new Map(statusCounts(x.params))), present = new Set(counts.flatMap((c) => [...c.keys()])), columns = [...present].sort(byStatus);
  const head = `<tr><th scope="col">${esc(there.find((m) => m.key === matrixBy).label.replace(/^./, (c) => c.toUpperCase()))}</th>${columns.map((c) => `<th scope="col">${swatch(c)}${esc(c)}</th>`).join('')}<th scope="col">Total</th><th scope="col" class="share">Approved</th></tr>`;
  redraw($('matrix'), `<div class="matrix-wrap"><table class="matrix"><thead>${head}</thead><tbody>${list.map((x, i) => {
    const cell = (n, status) => (n ? `<td><button type="button" class="cell" data-cell="${esc(x.value)}" data-cell-status="${esc(status)}" aria-label="${esc(`${x.label}, ${status || 'all'}: ${fmt(n)}`)}">${fmt(n)}</button></td>` : '<td class="zero">0</td>');
    return `<tr><th scope="row"${x.depth ? ` style="padding-left:${8 + 14 * x.depth}px"` : ''}><button type="button" class="name" data-only="${esc(x.value)}" data-tip="Filter to ${esc(x.label)}">${breakable(x.label)}</button>${x.sub ? `<span class="matrix-sub">${esc(x.sub)}</span>` : ''}</th>${columns.map((c) => cell(counts[i].get(c) || 0, c)).join('')}${cell(x.params.length, '')}<td class="share">${shareBar(approvedIn(x.params), x.params.length)}</td></tr>`;
  }).join('')}</tbody></table></div>`);
}
/* The parameters worth a second look: how many are under each check, then the first of those needing attention. */
function renderLooks(st) {
  const { bits } = checksOf(), counts = CHECKS.filter((c) => isChosen('check', c.key)).map((c) => [c, st.params.filter((e) => bits[e.p] & CHECK_BIT[c.key]).length]);
  const group = (level, title) => { const list = counts.filter(([c, n]) => c.level === level && n); return list.length ? `<h3>${title}</h3>${list.map(([c, n]) => `<button type="button" class="look" data-check="${c.key}"><span>${esc(c.label)}</span><span class="look-n">${fmt(n)}</span></button>`).join('')}` : ''; };
  const flagged = st.params.filter((e) => bits[e.p] & ATTENTION_BITS), rank = (e) => (bits[e.p] & CHECK_BIT.disagree ? 0 : bits[e.p] & (CHECK_BIT.nostatus | CHECK_BIT.unknown) ? 1 : 2);
  const list = [...flagged].sort((a, b) => rank(a) - rank(b) || b.rows - a.rows || byName(a.id, b.id)).slice(0, 100);
  const groups = group(1, 'Needing attention') + group(2, 'Worth a look');
  redraw($('looks'), groups ? `${flagged.length ? '' : '<p class="look-ok">Every parameter has one status and one reviewer.</p>'}<div class="look-groups">${groups}</div>${list.length ? `<ul class="flag-list">${list.map((e) => `<li><button type="button" class="flag-item" data-param="${e.p}"><span class="flag-id">${esc(e.id)}</span><span class="flag-why">${esc(e.why.join(' · '))}</span><span class="flag-where">${esc(e.path)}</span></button></li>`).join('')}</ul>${list.length < flagged.length ? `<p class="note">The first ${list.length} of ${fmt(flagged.length)} that need attention.</p>` : ''}` : ''}`
    : `<div class="empty">${st.params.length ? 'Every parameter has one status and one reviewer, and there is nothing else to look at.' : 'Nothing to show.'}</div>`);
}
/* What has moved since the state chosen, in a line or two; all of it is under Compare. */
function renderMovement() {
  $('movement').hidden = !snapshot;
  if (!snapshot) return;
  const now = currentChanges(), n = (key) => now.lines.filter(CHANGES.find((c) => c.key === key).is).length, gone = now.lines.filter((x) => x.only === 'a').length, moves = statusMoves(now.lines);
  $('movement-title').textContent = `Since ${stateName(snapshot)}`;
  const was = [...snapshot.params.values()], ok = was.filter((f) => f.approved).length, parts = [[n('status'), 'changed status'], [n('content'), 'changed value, distribution or unit'], [n('new'), 'new'], [gone, 'gone']].filter(([k]) => k);
  redraw($('movement-body'), `<p>${parts.length ? parts.map(([k, w]) => `<b>${fmt(k)}</b> ${w}`).join(', ') + '.' : now.lines.length ? `${plural(now.lines.length, 'parameter')} changed reviewer, comment or reference.` : 'Nothing has changed.'}${snapshot.kind === 'snapshot' && ok !== approvedIn(model.params) ? ` Approved then ${fmt(ok)}, now ${fmt(approvedIn(model.params))}.` : ''}</p>`
    + (moves.length ? `<ul class="moves">${moves.slice(0, 6).map(([from, to, k]) => `<li>${badge(from)} → ${badge(to)} <b>${fmt(k)}</b></li>`).join('')}</ul>` : '')
    + (now.lines.length ? '<button type="button" class="link-btn" data-go="compare">See them all</button>' : ''));
}

/* ---- Parameters -------------------------------------------------------------------------------------- */
const hasColumn = (e, name) => e.at.some((i) => model.sheetOf[i].has.has(name));
/* A parameter's value in a list: { text, more }: one value, or what a time series runs over. */
function valueOf(e) {
  const s = summaryOf(e), n = s.n > 1 || s.series ? plural(s.n, s.series ? 'time point' : 'row') : '';
  if (isBlank(s.value) && s.lo === null) return { text: '', more: n };
  if (s.same) return { text: brief(s.value), more: n };
  return s.lo !== null ? { text: `${brief(s.lo)} … ${brief(s.hi)}`, more: n } : { text: `${brief(s.value)} …`, more: n };
}
/* Which input sets use each parameter, worked out when it is first asked for. */
function setsOfParams() {
  if (model.setsOf) return model.setsOf;
  const out = new Map();
  for (const s of knownSets()) {
    const seen = new Set();
    for (const i of setMembers(s.key)) { const p = model.paramOf[i]; if (p < 0 || seen.has(p)) continue; seen.add(p); if (out.has(p)) out.get(p).push(s); else out.set(p, [s]); }
  }
  return (model.setsOf = out);
}
const distOf = (e) => { const s = summaryOf(e); return s.dist || (s.type && typeKey(s.type) !== 'const') ? usedDistText(s.type, s.dist) : ''; };
const joined = (list) => list.join('; ');
/* The columns of the list: what each shows, what it sorts by, and what an export writes. */
const PARAM_COLUMNS = [
  /* The mark is a phone's, where the statuses lie out of sight to the right. */
  { key: 'id', label: 'ID', always: true, of: (e) => e.id, html: (e) => `${swatch(e.status)}<button type="button" class="id-btn" data-param="${e.p}">${breakId(e.id)}</button>` },
  { key: 'value', label: 'Value', num: true, on: true, of: sortValue, html: (e) => { const v = valueOf(e); return `${esc(v.text)}${v.more ? `<span class="under">${esc(v.more)}</span>` : ''}`; } },
  { key: 'unit', label: 'Unit', on: true, of: (e) => summaryOf(e).unit },
  { key: 'dist', label: 'Distribution', of: distOf },
  { key: 'status', label: 'QC status', on: true, of: (e) => e.status, rank: (e) => statusRank(e.status), html: (e) => badge(e.status) },
  { key: 'reviewer', label: 'QC reviewer', on: true, of: (e) => [...e.reviewers].join(', ') },
  { key: 'comment', label: 'QC comment', of: (e) => joined(wordsOf(e, 'comment')) },
  { key: 'remarks', label: 'To look at', on: true, of: (e) => joined(remarksOf(e)), html: (e) => { const r = remarksOf(e); return r.length ? `<span class="remark${e.flagged ? ' warn' : ''}">${esc(joined(r))}</span>` : ''; } },
  { key: 'reference', label: 'Reference', of: (e) => joined(wordsOf(e, 'reference')) },
  { key: 'information', label: 'Information', of: (e) => joined(wordsOf(e, 'information')) },
  { key: 'points', label: 'Rows', num: true, of: (e) => e.rows, html: (e) => fmt(e.rows) },
  { key: 'sets', label: 'Input sets', num: true, of: (e) => setsOfParams().get(e.p)?.length || 0, html: (e) => fmt(setsOfParams().get(e.p)?.length || 0), there: () => facetShown('set') },
  { key: 'file', label: 'Workbook', on: true, of: (e) => e.file, html: (e) => breakable(e.file) },
  { key: 'sheet', label: 'Sheet', of: (e) => [...e.sheets].join(', ') },
  { key: 'folder', label: 'Folder', of: (e) => e.folder, html: (e) => (e.folder ? breakable(e.folder) : NO_FOLDER), there: () => facetShown('folder') },
];
let columnsOn = null;
const columnThere = (c) => !c.there || c.there();
const columnIsOn = (c) => c.always || (columnsOn ??= new Set(settings.get('columns', PARAM_COLUMNS.filter((x) => x.on).map((x) => x.key)))).has(c.key);
const shownColumns = () => PARAM_COLUMNS.filter((c) => columnThere(c) && columnIsOn(c));
/*
  The parameters in the order asked for; without one, that of their
  workbooks. Texts are ranked once each, since a list of twenty thousand has
  far fewer of them, and what has nothing to sort by comes last either way.
*/
function sortedParams(st) {
  const { key, dir } = sortBy.params, tag = `${key}:${dir}`, c = PARAM_COLUMNS.find((x) => x.key === key);
  if (!c) return st.params;
  if (st.sorted?.tag === tag) return st.sorted.list;
  let of = c.rank || c.of;
  if (!c.rank && !c.num) {
    const texts = new Set(st.params.map(c.of)), rank = new Map([...texts].sort(byName).map((t, i) => [t, t === '' ? NaN : i]));
    of = (e) => rank.get(c.of(e));
  }
  const keyed = st.params.map((e, i) => [of(e), i, e]);
  keyed.sort((a, b) => (Number.isNaN(a[0]) ? (Number.isNaN(b[0]) ? 0 : 1) : Number.isNaN(b[0]) ? -1 : dir * (a[0] - b[0])) || a[1] - b[1]);
  st.sorted = { tag, list: keyed.map((x) => x[2]) };
  return st.sorted.list;
}
function sortHead(table, key, label, cls = '') {
  const by = sortBy[table], sorted = by.key === key ? (by.dir > 0 ? 'ascending' : 'descending') : 'none';
  /* data-head is for paper, where a button is left out of a heading that is repeated. */
  return `<th scope="col" class="${cls}" aria-sort="${sorted}" data-head="${esc(label)}"><button type="button" class="sort" data-sort="${table}:${key}">${esc(label)}</button></th>`;
}
/* A press on a heading sorts by it, one more turns the order, and a third gives the workbooks' own order back. */
function sortPressed(table, key) {
  const by = sortBy[table], text = table === 'params' ? !PARAM_COLUMNS.find((c) => c.key === key).num : key === 'path' || key === 'name' || key === 'state', first = text ? 1 : -1;
  if (by.key !== key) Object.assign(by, { key, dir: first });
  else if (by.dir === first) by.dir = -first;
  else if (table === 'params') Object.assign(by, { key: 'place', dir: 1 });
  else by.dir = first;
  listAnew();
}
function renderParams(st) {
  const columns = shownColumns(), list = sortedParams(st), shown = Math.min(tableLimit, list.length);
  redraw($('params-head'), `<tr>${columns.map((c) => sortHead('params', c.key, c.label, c.num ? 'num' : '')).join('')}</tr>`);
  redraw($('params-body'), list.slice(0, shown).map((e) => `<tr data-param-row="${e.p}"${openCard === e.key ? ' class="is-open"' : ''}>${columns.map((c) => `<td class="c-${c.key}${c.num ? ' num' : ''}">${c.html ? c.html(e) : esc(c.of(e))}</td>`).join('')}</tr>`).join(''));
  $('params-empty').hidden = list.length > 0;
  tableFoot('params', shown, list.length, 'parameter');
}
function tableFoot(id, shown, all, what) {
  $(`${id}-shown`).textContent = all ? (shown < all ? `The first ${fmt(shown)} of ${plural(all, what)}: narrow the filters, or show more.` : plural(all, what)) : '';
  $(`${id}-more`).hidden = shown >= all;
  $(`${id}-all`).hidden = shown >= all;
}

/* ---- Data points ------------------------------------------------------------------------------ */
function renderRows(st) {
  const data = st.list, shown = Math.min(tableLimit, data.length), table = $('rows-table').classList, has = (name) => [...model.bySheet.values()].some((s) => s.has.has(name));
  for (const name of ['time', 'value', 'unit', 'reference']) table.toggle(`no-${name}`, !has(name));
  table.toggle('no-comment', !facetShown('comment'));
  /* Only the window is built. filterState() itself costs a few ms; the second
     was all in the HTML for rows nobody had scrolled to. */
  redraw($('data-body'), data.slice(0, shown).map((r) => `<tr${openCard === r.key && r.key ? ' class="is-open"' : ''}><td class="folder path">${r.folder ? breakable(r.folder) : NO_FOLDER}</td><td class="path">${breakable(r.file)}</td><td>${esc(r.sheet)}</td><td class="mono num">${r.row}</td>`
    + `<td>${r.key ? `<button type="button" class="id-btn" data-param="${model.paramOf[r.i]}" data-at="${r.i}">${breakId(r.id)}</button>` : '<span class="muted">—</span>'}</td><td class="num time">${esc(showValue(r.time))}</td><td class="num value">${esc(showValue(r.value))}</td><td class="unit">${esc(r.unit)}</td>`
    + `<td>${esc(r.who)}</td><td>${badge(r.label)}</td><td class="comment">${esc(r.comment)}</td><td class="reference">${esc(r.reference)}</td></tr>`).join(''));
  $('rows-empty').hidden = data.length > 0;
  tableFoot('rows', shown, data.length, 'data point');
}

/* ---- Files ---------------------------------------------------------------------------------------- */
/* The source workbooks with rows that match, each with its parameters' statuses. */
function bookSummaries(st) {
  if (st.books) return st.books;
  const files = new Map();
  for (const r of st.list) {
    let b = files.get(r.path);
    if (!b) { b = { path: r.path, folder: r.folder, file: r.file, rows: 0, sheets: new Map(), params: [] }; files.set(r.path, b); }
    b.rows++;
    let s = b.sheets.get(r.sheet);
    if (!s) b.sheets.set(r.sheet, s = { rows: 0, params: new Set() });
    s.rows++;
    if (model.paramOf[r.i] >= 0) s.params.add(model.params[model.paramOf[r.i]]);
  }
  for (const e of st.params) files.get(e.path)?.params.push(e);
  return (st.books = [...files.values()]);
}
/* The parameters of these rows, of the rows that match, and how many those are. */
function paramsOfRows(members, st = filterState()) {
  const seen = new Set(), params = [];
  let matched = 0;
  for (const i of members) {
    if (!st.mask[i]) continue;
    matched++;
    const p = model.paramOf[i];
    if (p < 0 || seen.has(p)) continue;
    seen.add(p);
    params.push(model.params[p]);
  }
  return { matched, params };
}
/* The input-set exports, each with the matching rows it traces to. */
function exportSummaries(st) { return st.exports ??= exportFiles.map((e) => ({ e, ...paramsOfRows(e.rowIdx, st) })); }
function visibleExports(st) {
  const sets = filters.set, filtering = anyFilter() && rows.length;
  return exportSummaries(st).filter((x) => (!sets.size || sets.has(setKey(x.e.set))) && (!filtering || x.matched > 0));
}
function sortRows(list, by, keyOf) {
  return [...list].sort((a, b) => {
    const x = keyOf(a, by.key), y = keyOf(b, by.key), c = typeof x === 'string' ? comparePaths(x, y) : x - y;
    return by.dir * c || comparePaths(keyOf(a, 'name0'), keyOf(b, 'name0'));
  });
}
function reviewersText(params) {
  const counts = new Map();
  for (const e of params) for (const r of e.reviewers) counts.set(r, (counts.get(r) || 0) + 1);
  const list = [...counts].sort((a, b) => b[1] - a[1] || PLAIN.compare(a[0], b[0])).map(([r]) => r);
  return list.length > 3 ? `${list.slice(0, 2).join(', ')} +${list.length - 2}` : list.join(', ');
}
const statusCell = (params, none) => (params.length ? `${segBar(statusCounts(params), { label: approvedText(params) })}<div class="status-text">${esc(approvedText(params))}</div>` : `<span class="muted">${esc(none)}</span>`);
const notApproved = (params) => params.length - approvedIn(params);

function renderFiles(st) {
  const both = rows.length > 0 && exportFiles.length > 0;
  if (!both) filesPart = rows.length ? 'books' : 'sets';
  $('files-parts').hidden = !both;
  $('files-title').textContent = both ? 'Files' : filesPart === 'books' ? 'Source workbooks' : 'Input sets';
  for (const b of $('files-parts').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.part === filesPart));
  for (const part of ['books', 'sets']) {
    $(`${part}-section`).hidden = $(`${part}-info`).hidden = filesPart !== part;
    document.querySelector(`#tab-files [data-info-key="${part}"]`).hidden = filesPart !== part;
  }
  renderBooks(st);
  renderSets(st);
}
function renderBooks(st) {
  const keyOf = (b, k) => (k === 'path' || k === 'name0' ? b.path : k === 'params' ? b.params.length : k === 'rows' ? b.rows : notApproved(b.params));
  const books = sortRows(bookSummaries(st), sortBy.books, keyOf), showSets = exportFiles.length > 0, cols = showSets ? 7 : 6;
  $('books-n').textContent = fmt(books.length);
  $('books-info').textContent = anyFilter() ? 'with rows that match' : exportFiles.length ? '' : plural(books.length, 'workbook');
  redraw($('books-head'), `<tr>${sortHead('books', 'path', 'Workbook')}<th scope="col">Sheets</th>${sortHead('books', 'params', 'Parameters', 'num')}${sortHead('books', 'rows', 'Rows', 'num')}${sortHead('books', 'open', 'QC status')}<th scope="col">Reviewers</th>${showSets ? '<th scope="col">Used in</th>' : ''}</tr>`);
  redraw($('books-body'), books.length ? books.map((b) => {
    const open = expanded.book.has(b.path), sheets = [...b.sheets.keys()], used = model.booksUsedBy.get(b.path) || [];
    return `<tr data-book="${esc(b.path)}"><td><button type="button" class="file-name" aria-expanded="${open}" data-open-book="${esc(b.path)}"><span class="fn">${esc(b.file)}</span></button>${b.folder ? `<span class="file-folder">${breakable(b.folder)}</span>` : ''}</td>`
      + `<td>${sheets.length > 2 ? `${esc(sheets.slice(0, 2).join(', '))} +${sheets.length - 2}` : esc(sheets.join(', '))}</td><td class="num">${fmt(b.params.length)}</td><td class="num">${fmt(b.rows)}</td>`
      + `<td class="status-cell">${statusCell(b.params, 'no parameter')}</td><td class="who">${esc(reviewersText(b.params))}</td>`
      + (showSets ? `<td class="who">${used.length ? plural(used.length, 'input set') : '<span class="muted">none read</span>'}</td>` : '') + '</tr>' + (open ? bookDetail(b, used, cols) : '');
  }).join('') : `<tr><td colspan="${cols}" class="empty">No source workbook has rows that match.</td></tr>`);
}
function bookDetail(b, used, cols) {
  const sheets = [...b.sheets].map(([sheet, s]) => `<tr><td>${esc(sheet)}</td><td class="num">${fmt(s.params.size)}</td><td class="num">${fmt(s.rows)}</td><td>${esc(approvedText([...s.params]))}</td></tr>`).join('');
  /* The other sheets with an ID column: one may be a QC sheet whose headings are something else. */
  const others = (otherSheets.get(b.path) || []).map((s) => `<li>${esc(s.name)} <span class="muted">${esc(headingsText(s))}</span></li>`).join('');
  return `<tr class="detail"><td colspan="${cols}"><h3>Sheets</h3><table class="sub-table"><thead><tr><th>Sheet</th><th class="num">Parameters</th><th class="num">Rows</th><th>Approved</th></tr></thead><tbody>${sheets}</tbody></table>`
    + (others ? `<h3>Sheets with an ID column and not the QC columns</h3><ul class="plain">${others}</ul>` : '')
    + (used.length ? `<h3>Input sets that use its rows</h3><div>${used.map((e) => `<button type="button" class="link-btn" data-filter-set="${esc(setKey(e.set))}">${esc(e.set)}</button>`).join(', ')}</div>` : '')
    + `<div class="detail-actions"><button type="button" class="btn small" data-list-book="${esc(b.path)}">Show its parameters</button><button type="button" class="btn small" data-filter-book="${esc(b.path)}">Filter to this workbook</button><button type="button" class="btn small" data-compare-book="${esc(b.path)}">Compare with another</button></div></td></tr>`;
}
const headingsText = (s) => `headed ${some(s.header.filter(Boolean).map((h) => `“${h}”`), 9)}`;

/* What there is to say of an export: [class, text]. */
function exportFlags(e, linked) {
  const t = e.trace, out = [], its = (n) => (n === 1 ? 'its' : 'their');
  if (t.changed) out.push(['bad', `${plural(t.changed, 'value')} ${t.changed === 1 ? 'differs' : 'differ'} from ${its(t.changed)} workbook`]);
  if (t.missing && rows.length) out.push(['warn', `${fmt(t.missing)} from workbooks not read`]);
  if (t.notFound) out.push(['bad', `${plural(t.notFound, 'row')} not in ${its(t.notFound)} workbook`]);
  if (t.noQc) out.push(['warn', `${fmt(t.noQc)} from sheets without QC columns`]);
  if (t.units) out.push(['warn', `${plural(t.units, 'unit')} ${t.units === 1 ? 'differs' : 'differ'}`]);
  if (t.shifted) out.push(['plain', `${plural(t.shifted, 'value')} moved by a constant`]);
  if (!e.stale && t.traced && !t.noQc) out.push(['ok', 'agrees with the workbooks']);
  if (cases && !linked.has(setKey(e.set))) out.push(['plain', 'not in link.toml']);
  return out;
}
function renderSets(st) {
  if (!exportFiles.length) return;
  /* At first the exports that are up to date, by name, then those that are not. */
  const keyOf = (x, k) => (k === 'name' || k === 'name0' ? x.e.set : k === 'state' ? (x.e.stale ? 1 : 0) : k === 'values' ? x.e.values : k === 'traced' ? share(x.e.trace.traced + x.e.trace.delivered, x.e.values) : k === 'params' ? x.params.length : notApproved(x.params));
  const vis = sortRows(visibleExports(st), sortBy.sets, keyOf), hiddenCount = exportFiles.length - vis.length, stale = vis.filter((x) => x.e.stale).length;
  $('sets-n').textContent = fmt(vis.length);
  $('sets-info').textContent = `${anyFilter() && rows.length ? 'with values that match, ' : ''}${stale ? `${fmt(stale)} of ${plural(vis.length, 'export')} out of date` : `${plural(vis.length, 'export')}`}${rows.length ? '' : ' — add the Excel folder to trace their values to the QC rows'}`;
  const usedBy = casesBySet(), linked = new Set(knownSets().filter((s) => s.link).map((s) => s.key)), cols = cases ? 6 : 5;
  redraw($('sets-head'), `<tr>${sortHead('sets', 'name', 'Input set')}${sortHead('sets', 'values', 'Values', 'num')}${sortHead('sets', 'traced', 'Traced to a QC row')}${sortHead('sets', 'params', 'Parameters', 'num')}${sortHead('sets', 'open', 'QC status')}${cases ? '<th scope="col">Cases</th>' : ''}</tr>`);
  redraw($('sets-body'), vis.length ? vis.map((x) => {
    const { e } = x, t = e.trace, open = expanded.set.has(e.path), names = usedBy.get(setKey(e.set)) || [], done = t.traced + t.delivered;
    const untraced = [[t.raw, 'from raw data without a QC row'], [t.none, 'with no source given'], [t.missing, 'from workbooks not read'], [t.noQc, 'from sheets without QC columns'], [t.notFound, 'not found in their workbook']].filter(([n]) => n).map(([n, w]) => `${fmt(n)} ${w}`);
    return `<tr data-set="${esc(e.path)}"><td><button type="button" class="file-name" aria-expanded="${open}" data-open-set="${esc(e.path)}"><span class="fn">${esc(e.set)}</span></button><span class="file-folder">${breakable(e.path)}</span><div class="flags">${exportFlags(e, linked).map(([c, w]) => `<span class="flag ${c}">${esc(w)}</span>`).join('')}</div></td>`
      + `<td class="num">${fmt(e.values)}</td><td>${fmt(done)} <span class="muted">(${pct(done, e.values)})</span>${t.delivered ? `<div class="trace-line">${fmt(t.delivered)} by the delivery of raw data they are from</div>` : ''}${untraced.length ? `<div class="trace-line">${esc(untraced.join(' · '))}</div>` : ''}</td>`
      + `<td class="num">${fmt(x.params.length)}</td><td class="status-cell">${statusCell(x.params, rows.length ? (done ? 'no value matches' : 'none traced') : 'add the source workbooks')}</td>`
      + (cases ? `<td class="who">${names.length ? esc(names.length > 4 ? `${names.slice(0, 3).join(', ')} +${names.length - 3}` : names.join(', ')) : '<span class="muted">none</span>'}</td>` : '') + '</tr>' + (open ? setDetail(x, cols) : '');
  }).join('') : `<tr><td colspan="${cols}" class="empty">No input set has values that match.</td></tr>`);
  $('sets-hidden').hidden = !hiddenCount;
  $('sets-hidden').textContent = hiddenCount ? `${plural(hiddenCount, 'export')} not listed: ${filters.set.size ? 'not chosen in the Input set filter' : ''}${filters.set.size && anyFilter() ? ', or ' : ''}${anyFilter() ? 'no value that matches the filters' : ''}.` : '';
}
/* What a change of an export's value is, in words: [from, to]. */
function changeWords(c) {
  if (c.what === 'distribution') return [usedDistText(c.from.type, c.from.dist), usedDistText(c.to.type, c.to.dist)];
  const say = (v) => (isBlank(v) ? '(blank)' : showValue(v));
  return c.what === 'time' ? [`time ${say(c.from)}`, `time ${say(c.to)}`] : [say(c.from), say(c.to)];
}
/* Every value of an export that is not what its workbook says now: [{ s, c, r, id }]. */
const exportChanges = (e) => e.trace.sources.flatMap((s) => s.changes.map((c) => ({ s, c, r: rows[c.i], id: e.idTable[s.src.id[c.j]] })));
const CHANGES_SHOWN = 40;
function setDetail(x, cols) {
  const { e } = x, kinds = { missing: 'workbook not read', raw: 'raw data', none: 'no source given' };
  const about = (s) => {
    if (s.kind === 'traced') {
      const say = [`${fmt(s.traced)} traced`];
      if (s.noQc) say.push(`<span class="lvl warning">${fmt(s.noQc)} in sheets without QC columns</span>`);
      if (s.notFound) say.push(`<span class="lvl warning">${fmt(s.notFound)} not found</span>`);
      if (s.changes.length) say.push(`<span class="lvl error">${fmt(new Set(s.changes.map((c) => c.j)).size)} differ</span>`);
      for (const m of s.shifts) say.push(`${fmt(m.n)} with ${m.what === 'time' ? 'their time' : 'their value'} moved by ${showValue(m.by)}`);
      for (const u of s.units) say.push(`${fmt(u.n)} in ${esc(u.from || '(no unit)')} for ${esc(u.to || '(no unit)')}`);
      return say.join(', ');
    }
    if (s.kind === 'missing' || !s.deliveries.length) return kinds[s.kind] + (s.kind === 'raw' && rows.length ? ', no QC row' : '');
    return s.deliveries.map((d) => (d.at ? `${kinds.raw}: ${rowButton(d.at[0], d.id)} ${badge(rows[d.at[0]].label)}` : `${kinds.raw}: <span class="lvl warning">no QC row called ${esc(d.id)}</span>`)).join('<br>');
  };
  const srcs = [...e.trace.sources].sort((a, b) => b.values - a.values).map((s) => `<tr><td class="mono long">${esc(s.workbook || s.file || '(no file recorded)')}</td><td class="num">${fmt(s.values)}</td><td>${about(s)}</td><td>${s.linked.length ? `<span class="muted">${esc(some(s.linked.map(nameOf), 4))}</span>` : ''}</td></tr>`).join('');
  const changes = exportChanges(e);
  const list = changes.slice(0, CHANGES_SHOWN).map(({ c, r, id }) => { const [from, to] = changeWords(c); return `<tr><td>${rowButton(c.i, id)}</td><td class="long">${esc(from)}</td><td class="long">${esc(to)}</td><td class="muted">${esc(`${r.file} › ${r.sheet}, row ${r.row}`)}</td></tr>`; }).join('');
  return `<tr class="detail"><td colspan="${cols}"><h3>Where its values come from</h3><table class="sub-table"><thead><tr><th>Source</th><th class="num">Values</th><th>Traced</th><th>Read as</th></tr></thead><tbody>${srcs}</tbody></table>`
    + (changes.length ? `<h3>Values that are not what their workbook says now</h3><table class="sub-table changes"><thead><tr><th>ID</th><th>In the export</th><th>In the workbook</th><th>Where</th></tr></thead><tbody>${list}</tbody></table>${changes.length > CHANGES_SHOWN ? `<p class="note">The first ${CHANGES_SHOWN} of ${fmt(changes.length)}. All of them are in Export, Values out of date.</p>` : ''}` : '')
    + `<div class="detail-actions">${x.params.length ? `<button type="button" class="btn small" data-list-set="${esc(setKey(e.set))}">Show its parameters</button>` : ''}<button type="button" class="btn small" data-filter-set="${esc(setKey(e.set))}">Filter to this input set</button>${knownSets().length > 1 ? `<button type="button" class="btn small" data-compare-set="${esc(setKey(e.set))}">Compare with another</button>` : ''}</div></td></tr>`;
}
/* An ID that opens its parameter, at the row. */
const rowButton = (i, id) => (model.paramOf[i] >= 0 ? `<button type="button" class="id-btn" data-param="${model.paramOf[i]}" data-at="${i}">${esc(id)}</button>` : esc(id));

/* ---- The workbooks that gave nothing ------------------------------------------------------------------ */
function drawNotes() {
  const sources = new Set(rows.map((r) => r.path)), exportsRead = new Set(exportFiles.map((x) => x.path));
  const list = loadedFiles.filter((p) => !sources.has(p) && !exportsRead.has(p));
  $('notes-pop').innerHTML = `<div class="qc-pop-head"><span class="qc-pop-title">Workbooks without QC columns</span></div><div class="qc-pop-hint">Read, but with no sheet headed ID, QC reviewer, QC comment and QC status, and not an input-set export. An export that takes values from one of them cannot trace those values.</div><ul class="qc-note-list">${list.map((p) => `<li><span class="mono">${esc(p)}</span>${(otherSheets.get(p) || []).map((s) => `<span class="under">Sheet ${esc(s.name)} has an ID column, but is ${esc(headingsText(s))}.</span>`).join('')}</li>`).join('')}</ul>`;
}
