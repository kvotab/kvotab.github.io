/* ==========================================================================
   SKB QC SUMMARY: one parameter

   The panel beside the lists: all that the workbooks say of the parameter
   chosen, and all that the page has found out about it - its value or time
   series, its distribution, the review of its rows, its reference, the same ID
   in other workbooks, and the input sets and cases that use it.
   ========================================================================== */
'use strict';
/* eslint-disable no-unused-vars */

/* The key of the parameter that is open, the row it was opened at, and where the keyboard goes when it is shut. */
let openCard = null, openRow = -1, cardOpener = null;
/* All points of a long series listed, and the chart's scale: logarithmic, or null for whichever suits. */
let cardAll = false, cardLog = null;
const POINTS_SHOWN = 10;
/* A list is drawn as far as the open parameter by itself, up to this many lines; to go on is for "Show all". */
const LIST_REACH = 5000;
const cardOver = () => matchMedia('(max-width: 1099px)').matches;

function openParam(p, { at = -1, opener = false, keyboard = false, walking = false } = {}) {
  const e = model.params[p], line = () => lineOf(p, at);
  if (!e) return;
  if (openCard !== e.key) { cardAll = false; cardLog = null; $('card').scrollTop = 0; }
  openCard = e.key; openRow = at;
  if (cardOver()) showCard(walking); else holdStill(line, () => showCard(walking));
  /* The line that was pressed stays where it was, with all of it in sight; that of one opened from the panel itself is looked up. */
  if (opener) intoSight(line()); else showLine();
  if (opener || line()) cardOpener = { p, at };
  /* Over the page, or by the keyboard, it takes over; beside the list the line has the keyboard, for its arrows. */
  if (keyboard || cardOver()) $('card-title')?.focus({ preventScroll: true });
  else if (!walking) (line()?.querySelector('.id-btn') ?? (opener ? null : $('card-title')))?.focus({ preventScroll: true });
}
function closeCard() {
  /* Safari gives a pressed button no focus, and takes it from what had it: then nothing has it. */
  const active = document.activeElement, inside = !active || active === document.body || $('card').contains(active), from = cardOpener;
  const line = () => (from ? lineOf(from.p, from.at) ?? lineOf(from.p, -1) : null);
  openCard = null;
  holdStill(line, showCard);
  if (inside && from) (line()?.querySelector('.id-btn') || document.querySelector(`#tab-${activeTab} [data-param="${from.p}"]`) || $(`tab-btn-${activeTab}`)).focus({ preventScroll: true });
}
/* The line of the open list that a parameter, or one of its rows, is on. */
const lineOf = (p, at) => document.querySelector(`#tab-${activeTab} .id-btn[data-param="${p}"]${at >= 0 ? `[data-at="${at}"]` : ''}`)?.closest('tr') ?? null;
/* Where a parameter's line is in the open list, drawn or not, or −1. */
function lineAt(e) {
  const st = filterState(), now = activeTab !== 'compare' ? null : comparing.kind === 'earlier' ? currentChanges() : comparison();
  return activeTab === 'params' ? sortedParams(st).indexOf(e) : activeTab === 'rows' ? st.list.findIndex((r) => r.key === e.key) : now ? comparedLines(st, now).list.findIndex((x) => lineParam(x) === e.p) : -1;
}
/* The open list drawn as far as a line of it. */
function drawTo(at) {
  if (at < tableLimit || at >= LIST_REACH) return;
  tableLimit = Math.ceil((at + 1) / PAGE_SIZE) * PAGE_SIZE;
  VIEWS[activeTab].draw(filterState());
}
/* The open parameter's line in sight, where the view has one. */
function showLine() {
  const e = openCard ? model.whole.get(openCard) : null;
  if (!e) return;
  drawTo(lineAt(e));
  intoSight(lineOf(e.p, -1), true);
}
/* The panel alone, and the line of the list it belongs to: what is behind it has not changed. */
function showCard(walking = false) {
  renderCard(filterState());
  const p = openCard ? model.whole.get(openCard)?.p : -1;
  for (const tr of document.querySelectorAll('.qc-view:not([hidden]) tr:has(.id-btn)')) tr.classList.toggle('is-open', +tr.querySelector('.id-btn').dataset.param === p);
  fitBarLabels();
  fitTables();
  noteView(walking);
}
/* The list the panel goes through with its arrows: the parameters in the order they are shown in. */
const cardList = (st) => (activeTab === 'params' ? sortedParams(st) : activeTab === 'compare' && currentChanges() && comparing.kind === 'earlier' ? comparedLines(st, currentChanges()).list.map((x) => x.e).filter(Boolean) : st.params);
function stepCard(by) {
  const list = cardList(filterState()), at = list.findIndex((e) => e.key === openCard), next = list[at + by];
  if (!next) return;
  drawTo(lineAt(next));
  openParam(next.p, { opener: true, walking: true });
  $(by > 0 ? 'card-next' : 'card-prev')?.focus({ preventScroll: true });
}

const fact = (name, html) => (html ? `<div class="fact"><dt>${esc(name)}</dt><dd>${html}</dd></div>` : '');
const section = (name, html) => (html ? `<section><h3>${esc(name)}</h3>${html}</section>` : '');
/* A text with its addresses and DOIs as links; whatever a link points to goes through the site's own check. */
function linked(text) {
  let out = '', at = 0;
  for (const m of String(text).matchAll(/https?:\/\/[^\s<>"']+|\b10\.\d{4,9}\/[^\s<>"']+/g)) {
    const word = m[0].replace(/[).,;\]]+$/, ''), url = kvotSafeHttpUrl(word.startsWith('10.') ? `https://doi.org/${word}` : word);
    out += esc(text.slice(at, m.index)) + (url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(word)}</a>` : esc(word));
    at = m.index + word.length;
  }
  return out + esc(text.slice(at));
}
const several = (list, how = esc) => (list.length > 1 ? `<ul class="plain">${list.slice(0, 6).map((t) => `<li>${how(t)}</li>`).join('')}${list.length > 6 ? `<li class="muted">and ${list.length - 6} more</li>` : ''}</ul>` : list.length ? how(list[0]) : '');

function renderCard(st) {
  const box = $('card'), e = openCard && model ? model.whole.get(openCard) : null;
  if (!e) openCard = null;
  $('workspace').classList.toggle('with-card', !!e);
  box.hidden = !e;
  if (!e) { box.innerHTML = ''; return; }
  const list = cardList(st), at = list.findIndex((x) => x.key === e.key), top = box.scrollTop;
  redraw(box, `<div class="card-head"><div class="card-tools"><button type="button" class="card-btn" id="card-prev" aria-label="The parameter before"${at > 0 ? '' : ' disabled'}>‹</button><button type="button" class="card-btn" id="card-next" aria-label="The next parameter"${at >= 0 && at < list.length - 1 ? '' : ' disabled'}>›</button>`
    + `<span class="muted">${at >= 0 ? `${fmt(at + 1)} of ${fmt(list.length)}` : 'not among those shown'}</span><button type="button" class="link-btn" id="card-copy">Copy ID</button><button type="button" class="card-btn card-close" id="card-close" aria-label="Close">×</button></div>`
    + `<h2 id="card-title" tabindex="-1">${breakId(e.id)}</h2><div class="card-status">${badge(e.status)}<span class="muted">${esc(e.file)}</span></div></div><div class="card-body">${cardBody(e)}</div>`);
  box.scrollTop = top;
  drawChart(e);
}
function cardBody(e) {
  const s = summaryOf(e), bits = checksOf().bits[e.p], remarks = remarksOf(e);
  return section(s.series ? 'Time series' : 'Value', cardValue(e, s))
    + (remarks.length ? section('To look at', `<ul class="plain remarks${bits & ATTENTION_BITS ? ' warn' : ''}">${remarks.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`) : '')
    + section(`Since ${snapshot ? stateName(snapshot) : ''}`, cardChange(e))
    + section('Review', cardReview(e))
    + section('In the workbook', cardFacts(e))
    + section('The same ID elsewhere', cardElsewhere(e))
    + section('Used by', cardUse(e))
    + `<div class="detail-actions"><button type="button" class="btn small" data-rows-param="${e.p}">Show its data points</button><button type="button" class="btn small" data-filter-book="${esc(e.path)}">Filter to its workbook</button></div>`;
}

/* ---- The value ---------------------------------------------------------------------------------- */
function cardValue(e, s) {
  const unit = s.unit ? ` <span class="unit">${esc(s.unit)}</span>` : '', dist = distOf(e), points = pointsOf(e);
  if (!hasColumn(e, 'value')) return '<p class="muted">The sheet has no Value column.</p>';
  const distLine = dist ? `<p class="dist">${esc(dist)}</p>` : '';
  if (points.length === 1 && !s.series) return `<p class="big">${isBlank(s.value) ? '<span class="muted">(blank)</span>' : esc(showValue(s.value))}${unit}</p>${distLine}`;
  /* The first points, or those around the row it was opened at. */
  const shown = cardAll ? points.length : Math.min(points.length, POINTS_SHOWN), here = e.at.indexOf(openRow), from = here < shown ? 0 : Math.min(here - 4, points.length - shown);
  const labels = e.labels.size > 1, was = changeOf(e)?.diffs.find((d) => d.what === 'value')?.points;
  const then = new Map((was || []).map(([t, v]) => [String(t), v]));
  return `<p class="big small">${esc(valueOf(e).text)}${unit}</p><p class="muted">${s.from !== null ? `${plural(s.n, 'time point')}, ${esc(tickText(s.from))} to ${esc(tickText(s.to))}` : plural(s.n, 'row')}</p>${distLine}<div id="card-chart"></div>`
    + `<div class="points"><table><thead><tr>${s.series ? '<th class="num">Time</th>' : ''}<th class="num">Value</th>${then.size ? '<th class="num">Then</th>' : ''}${labels ? '<th>Status</th>' : ''}<th class="num">Row</th></tr></thead><tbody>${points.slice(from, from + shown).map(([t, v], k) => { const r = rows[e.at[from + k]]; return `<tr${from + k === here ? ' class="is-open"' : ''}>${s.series ? `<td class="num">${esc(showValue(t))}</td>` : ''}<td class="num">${esc(showValue(v))}</td>${then.size ? `<td class="num">${then.has(String(t)) ? esc(then.get(String(t)) === undefined ? '(new)' : showValue(then.get(String(t)))) : ''}</td>` : ''}${labels ? `<td>${badge(r.label)}</td>` : ''}<td class="num muted">${r.row}</td></tr>`; }).join('')}</tbody></table></div>`
    + `<p class="points-foot">${shown < points.length ? `<span class="muted">${from + 1}–${from + shown} of ${fmt(points.length)}</span><button type="button" class="link-btn" id="card-all">Show all</button>` : ''}<button type="button" class="link-btn" id="card-copy-points">Copy the values</button></p>`;
}

/* ---- The chart of a time series ------------------------------------------------------------------- */
const niceStep = (span, n) => { const raw = span / n, p = 10 ** Math.floor(Math.log10(raw)), f = raw / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; };
function ticksOf(lo, hi, n) {
  const step = niceStep(hi - lo, n), out = [];
  for (let k = Math.ceil(lo / step - 1e-9); k * step <= hi + step * 1e-9; k++) out.push(Number((k * step).toPrecision(12)));
  return out;
}
/* A number on an axis: 100,000 and 0.0003, and a power of ten where those are long. */
const tickText = (v) => { const a = Math.abs(v); return a !== 0 && (a >= 1e7 || a < 1e-3) ? v.toExponential(2).replace(/\.?0+e/, 'e').replace('e+', 'e') : v.toLocaleString('en-GB', { maximumSignificantDigits: 6 }); };
/* The points of a series that are numbers, in the order of their times. */
const plotted = (points) => points.map(([t, v]) => [asNumber(t), asNumber(v)]).filter(([t, v]) => Number.isFinite(t) && Number.isFinite(v)).sort((a, b) => a[0] - b[0]);
function drawChart(e) {
  const box = $('card-chart');
  if (!box) return;
  const now = plotted(pointsOf(e)), change = changeOf(e)?.diffs.find((d) => d.what === 'value')?.points;
  /* The series as it was: what is the same now, with the points that differ as they were. */
  const old = change && change.length ? new Map(change.map(([t, v]) => [String(t), v])) : null;
  const was = old ? plotted([...pointsOf(e).map(([t, v]) => [t, old.has(String(t)) ? old.get(String(t)) : v]), ...change.filter(([, , b]) => b === undefined)]) : [];
  if (now.length < 3 || summaryOf(e).same) { box.remove(); return; }
  const all = [...now, ...was], xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
  const x0 = xs.reduce((a, b) => Math.min(a, b)), x1 = xs.reduce((a, b) => Math.max(a, b));
  let y0 = ys.reduce((a, b) => Math.min(a, b)), y1 = ys.reduce((a, b) => Math.max(a, b));
  if (x0 === x1) { box.remove(); return; }
  const canLog = y0 > 0 && y1 / y0 >= 30, log = canLog && (cardLog ?? y1 / y0 >= 1000), W = 400, H = 176, top = 10, bottom = 22;
  if (!log) { if (y0 === y1) { y0 -= Math.abs(y0) || 1; y1 += Math.abs(y1) || 1; } else if (y0 > 0 && y0 < 0.4 * y1) y0 = 0; }
  const f = log ? Math.log10 : (v) => v, a = f(y0), b = f(y1), pad = (b - a) * 0.05, [here] = plotted(pointsOf(e).filter((_, k) => e.at[k] === openRow));
  const ticks = log ? decades(y0, y1) : ticksOf(y0, y1, 4), left = 12 + Math.max(...ticks.map((t) => tickText(t).length)) * 6;
  const X = (t) => left + (W - left - 10) * (t - x0) / (x1 - x0), Y = (v) => H - bottom - (H - bottom - top) * (f(v) - a + pad) / (b - a + 2 * pad);
  const path = (list) => list.map(([t, v], k) => `${k ? 'L' : 'M'}${X(t).toFixed(1)} ${Y(v).toFixed(1)}`).join('');
  const xTicks = ticksOf(x0, x1, 4);
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" tabindex="0" aria-label="${esc(`${e.id} over time: ${plural(now.length, 'point')} from ${tickText(x0)} to ${tickText(x1)}, values ${tickText(Math.min(...now.map((p) => p[1])))} to ${tickText(Math.max(...now.map((p) => p[1])))}. The values are in the table below.`)}">`
    + `<g class="grid">${ticks.map((t) => `<line x1="${left}" x2="${W - 10}" y1="${Y(t).toFixed(1)}" y2="${Y(t).toFixed(1)}"/>`).join('')}</g><g class="tick">${ticks.map((t) => `<text x="${left - 6}" y="${(Y(t) + 3.5).toFixed(1)}" text-anchor="end">${esc(tickText(t))}</text>`).join('')}${xTicks.map((t, k) => `<text x="${X(t).toFixed(1)}" y="${H - 6}" text-anchor="${X(t) > W - 40 ? 'end' : k ? 'middle' : 'start'}">${esc(tickText(t))}</text>`).join('')}</g>`
    + (was.length ? `<path class="was" d="${path(was)}"/>` : '') + `<path class="line" d="${path(now)}"/>${here ? `<circle class="here" cx="${X(here[0]).toFixed(1)}" cy="${Y(here[1]).toFixed(1)}" r="4"/>` : ''}<g class="cross" hidden><line y1="${top}" y2="${H - bottom}"/><circle r="4.5"/></g></svg>`
    + `<div class="chart-foot"><span class="readout" aria-live="polite">${was.length ? '<span class="key"><i></i>now</span><span class="key was"><i></i>then</span>' : 'Value over time'}</span>${canLog ? `<button type="button" class="link-btn" id="card-log" aria-pressed="${log}">${log ? 'Linear scale' : 'Logarithmic scale'}</button>` : ''}</div>`;
  const svg = box.querySelector('svg'), cross = box.querySelector('.cross'), readout = box.querySelector('.readout'), rest = readout.innerHTML;
  let at = -1;
  const show = (k) => {
    at = k;
    const [t, v] = now[k], x = X(t).toFixed(1);
    cross.removeAttribute('hidden');
    cross.firstElementChild.setAttribute('x1', x); cross.firstElementChild.setAttribute('x2', x);
    cross.lastElementChild.setAttribute('cx', x); cross.lastElementChild.setAttribute('cy', Y(v).toFixed(1));
    readout.textContent = `Time ${tickText(t)}: ${showValue(v)}`;
  };
  const hide = () => { at = -1; cross.setAttribute('hidden', ''); readout.innerHTML = rest; };
  svg.addEventListener('pointermove', (ev) => {
    const r = svg.getBoundingClientRect(), x = (ev.clientX - r.left) * W / r.width;
    let best = 0;
    now.forEach(([t], k) => { if (Math.abs(X(t) - x) < Math.abs(X(now[best][0]) - x)) best = k; });
    show(best);
  });
  svg.addEventListener('pointerleave', hide);
  svg.addEventListener('blur', hide);
  svg.addEventListener('keydown', (ev) => {
    const to = { ArrowRight: at + 1, ArrowLeft: at < 0 ? now.length - 1 : at - 1, Home: 0, End: now.length - 1 }[ev.key];
    if (to === undefined) return;
    ev.preventDefault();
    show(Math.max(0, Math.min(now.length - 1, to)));
  });
}
/* The powers of ten between two values, not more than five of them. */
function decades(lo, hi) {
  const from = Math.ceil(Math.log10(lo) - 1e-9), to = Math.floor(Math.log10(hi) + 1e-9), step = Math.max(1, Math.ceil((to - from + 1) / 5)), out = [];
  for (let k = from; k <= to; k += step) out.push(Number(`1e${k}`));
  return out.length ? out : [lo, hi];
}

/* ---- The rest of it ---------------------------------------------------------------------------------- */
const changeOf = (e) => (snapshot ? currentChanges()?.byParam.get(e.p) : null);
function cardChange(e) {
  if (!snapshot) return '';
  const x = changeOf(e);
  if (!x) return snapshot.only && !snapshot.only.has(e.path) ? '' : '<p class="muted">Nothing has changed.</p>';
  if (x.only) return '<p>It was not there then.</p>';
  return (x.slipped ? '<p class="remarks warn">It was approved then and is now, with another value.</p>' : '') + x.diffs.map(diffHtml).join('');
}
/* The review, once where all rows say the same, and else a line for each lot of rows that do. */
function cardReview(e) {
  const lots = new Map();
  for (const i of e.at) { const r = rows[i], k = `${r.label}\u0000${r.who}\u0000${r.comment.trim()}`; if (lots.has(k)) lots.get(k).at.push(i); else lots.set(k, { r, at: [i] }); }
  if (lots.size === 1) { const { r } = [...lots.values()][0]; return `<dl>${fact('QC status', badge(r.label))}${fact('QC reviewer', esc(r.who))}${fact('QC comment', esc(r.comment.trim()))}</dl>`; }
  return `<div class="points"><table><thead><tr><th>Rows</th><th>Status</th><th>Reviewer</th><th>Comment</th></tr></thead><tbody>${[...lots.values()].slice(0, 40).map(({ r, at }) => `<tr><td>${esc(rowsText(at.map((i) => rows[i].row)))}</td><td>${badge(r.label)}</td><td>${esc(r.who)}</td><td>${esc(r.comment)}</td></tr>`).join('')}</tbody></table></div>`;
}
/* 3, 4, 5, 9 → "3–5, 9" */
function rowsText(list) {
  const out = [], sorted = [...list].sort((a, b) => a - b);
  for (const n of sorted) { const last = out[out.length - 1]; if (last && n === last[1] + 1) last[1] = n; else out.push([n, n]); }
  return some(out.map(([a, b]) => (a === b ? String(a) : `${a}–${b}`)), 5);
}
function cardFacts(e) {
  const where = [...e.sheets].map((sheet) => `${esc(sheet)}, row ${esc(rowsText(e.at.filter((i) => rows[i].sheet === sheet).map((i) => rows[i].row)))}`);
  /* The columns the page has no name for, under their own headings. */
  const other = new Map();
  for (const i of e.at) { const r = rows[i]; if (!r.rest) continue; const heads = sheetInfo.get(sheetId(r.path, r.sheet))?.rest || []; r.rest.forEach((v, k) => { if (isBlank(v)) return; const h = heads[k] || `Column ${k + 1}`; if (!other.has(h)) other.set(h, new Set()); other.get(h).add(showValue(v)); }); }
  return `<dl>${fact('Reference', several(wordsOf(e, 'reference'), linked)) || (hasColumn(e, 'reference') ? fact('Reference', '<span class="muted">none given</span>') : '')}${fact('Information', several(wordsOf(e, 'information'), linked))}${fact('Comment', several(wordsOf(e, 'note'), linked))}${fact('Group', several(wordsOf(e, 'group')))}`
    + [...other].map(([h, set]) => fact(h, several([...set], linked))).join('')
    + `${fact('Workbook', `<span class="mono">${breakable(e.path)}</span>`)}${fact('Sheet', where.join('<br>'))}</dl>`;
}
function cardElsewhere(e) {
  const others = (model.byParamId.get(normalize(e.id)) || []).filter((x) => x !== e);
  if (!others.length) return '';
  const mine = pointsOf(e);
  return `<ul class="others">${others.slice(0, 12).map((x) => `<li><button type="button" class="link-btn" data-param="${x.p}">${breakable(x.file)}</button> ${badge(x.status)}<span class="under">${comparePoints(mine, pointsOf(x)) ? `another value: ${esc(valueOf(x).text || '(blank)')}` : 'the same value'}${x.folder ? `, ${esc(x.folder)}` : ''}</span></li>`).join('')}</ul>${others.length > 12 ? `<p class="muted">and ${others.length - 12} more</p>` : ''}`;
}
function cardUse(e) {
  const sets = setsOfParams().get(e.p) || [];
  if (!sets.length) return exportFiles.length || cases ? '<p class="muted">No input set that was read uses it.</p>' : '';
  const by = casesBySet(), names = [...new Set(sets.flatMap((s) => by.get(s.key) || []))].sort(byName);
  /* What an export of it holds that is not what the workbook says now. */
  const old = [];
  for (const s of sets) for (const x of s.exports) for (const t of x.trace.sources) for (const c of t.changes) if (model.paramOf[c.i] === e.p) old.push([x, c]);
  const byExport = new Map();
  for (const [x, c] of old) { if (byExport.has(x)) byExport.get(x).push(c); else byExport.set(x, [c]); }
  return `<p>${plural(sets.length, 'input set')}: ${sets.slice(0, 12).map((s) => `<button type="button" class="link-btn" data-filter-set="${esc(s.key)}">${esc(s.name)}</button>`).join(', ')}${sets.length > 12 ? ` and ${sets.length - 12} more` : ''}</p>`
    + (names.length ? `<p>${plural(names.length, 'calculation case')}: ${esc(some(names, 10))}</p>` : '')
    + (byExport.size ? `<p class="remarks warn">Exported with another value:</p><ul class="plain">${[...byExport].slice(0, 6).map(([x, list]) => { const [from, to] = changeWords(list[0]); return `<li>${esc(x.set)}: ${esc(from)}, now ${esc(to)}${list.length > 1 ? ` <span class="muted">(and ${list.length - 1} more)</span>` : ''}</li>`; }).join('')}${byExport.size > 6 ? `<li class="muted">and ${byExport.size - 6} more input sets</li>` : ''}</ul>` : '');
}

function wireCard() {
  const box = $('card');
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const open = model.whole.get(openCard);
    if (b.id === 'card-close') closeCard();
    else if (b.id === 'card-prev') stepCard(-1);
    else if (b.id === 'card-next') stepCard(1);
    else if (b.id === 'card-copy') copyText(open.id, b);
    else if (b.id === 'card-copy-points') copyText(pointsOf(open).map(([t, v]) => (isSeries(open) ? `${showValue(t)}\t${showValue(v)}` : showValue(v))).join('\n'), b);
    else if (b.id === 'card-all') { cardAll = true; renderCard(filterState()); $('card-copy-points').focus({ preventScroll: true }); }
    else if (b.id === 'card-log') { cardLog = b.getAttribute('aria-pressed') !== 'true'; drawChart(open); $('card-log')?.focus({ preventScroll: true }); }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.defaultPrevented || !openCard || document.querySelector(':popover-open') || document.documentElement.classList.contains('kvot-info-open')) return;
    if (document.activeElement?.matches('input[type=search]') && document.activeElement.value) return;
    closeCard();
  });
}
