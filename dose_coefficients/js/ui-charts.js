/*
  dose_coefficients.html: the Retention tab, and what its charts share with
  the Model tab's.

  The activity retained, the daily excretion and how the dose builds up
  after the intake (Plotly), with the page's own box for the values at the
  pointer. What the tab says in numbers over them is ui-reading.js's.
*/
import { $, h, refill, state, part, drawTab, settle, sci, percent, timeText, external } from './ui-base.js';
import { renderNumbers, retentionTables } from './ui-reading.js';
import { byFinger, onTap } from './ui-touch.js';
import { regionName } from './region-names.js';
import { whenReached } from './retention.js';
import { AGE_LABEL } from './tissues.js';

export function plotTheme() {
  const css = getComputedStyle(document.documentElement);
  const v = (n, d) => css.getPropertyValue(n).trim() || d;
  return { text: v('--text-primary', '#161b22'), muted: v('--text-muted', '#5d6773'), grid: v('--border-color', '#dbe0e6'), bg: v('--bg-primary', '#fff') };
}
/* The colours come from the theme when the chart is drawn, so a theme change
   redraws the charts (kvot-theme-change, in ui.js). The
   backgrounds are the pane's colour, not transparent: Plotly lays a band of
   the background under the line that follows the pointer, and makes it white
   when the backgrounds are transparent, which shows in the dark theme. */
export function layout(title, ytitle, xtitle = 'Time after intake (days)') {
  const t = plotTheme();
  return {
    title: { text: title, font: { size: 13, color: t.text } }, paper_bgcolor: t.bg, plot_bgcolor: t.bg,
    font: { family: '"IBM Plex Sans", verdana, sans-serif', size: 11, color: t.text },
    xaxis: { type: 'log', title: xtitle, gridcolor: t.grid, zerolinecolor: t.grid, linecolor: t.grid, exponentformat: 'power', spikecolor: t.muted, spikethickness: 1 },
    yaxis: { type: 'log', title: ytitle, gridcolor: t.grid, zerolinecolor: t.grid, linecolor: t.grid, exponentformat: 'power' },
    margin: { l: 70, r: 16, t: 36, b: 48 }, legend: { orientation: 'h', y: -0.22 },
    hovermode: 'x unified', hoverdistance: -1, // (the nearest time calculated, however far: on a linear axis they lie far apart)
    modebar: { bgcolor: 'rgba(0,0,0,0)', color: t.muted, activecolor: t.text },
  };
}
/* The values at the pointer, largest first. Plotly's own box for 'x unified'
   lists the traces in their order, always; so it is hidden (the stylesheet:
   with hoverinfo 'none' Plotly would leave out the line at the pointer too)
   and this box, in the page's tooltip style, takes its place. */
let plotTip = null;
let tapped = null; // the chart a finger tapped, with the line at the values

function showPlotTip(ev) {
  const near = (ev.points || []).filter((p) => Number.isFinite(p.y) && Number.isFinite(p.x));
  if (!near.length) { hidePlotTip(); return; }
  // A trace without a value at this time offers its nearest one: left out.
  const x = near[0].x;
  const rows = near.filter((p) => p.x === x).sort((a, b) => b.y - a.y || a.curveNumber - b.curveNumber);
  if (!plotTip) {
    plotTip = h('div', { class: 'dc-tip dc-plot-tip', role: 'tooltip' });
    document.body.append(plotTip);
    window.addEventListener('scroll', hidePlotTip, true);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hidePlotTip(); });
    // (Plotly lays a cover over the window while a chart is pressed; in Safari it is not told of a mouse that leaves the chart right after)
    document.addEventListener('pointermove', (e) => { if (!byFinger(e) && !e.target.closest?.('.js-plotly-plot, .dragcover')) hidePlotTip(); });
  }
  // A curve that is a part of a total carries its share of it, per point
  // (sharesOf): shown dimmed, in brackets.
  const shares = rows.some((p) => Number.isFinite(p.customdata));
  const table = h('table');
  for (const p of rows) {
    const key = h('span', { class: 'dc-plot-key' });
    key.style.background = p.fullData?.line?.color || '';
    table.append(h('tr', {}, h('td', {}, key), h('td', {}, p.data.name), h('td', { class: 'num' }, sci(p.y, 3)),
      shares ? h('td', { class: 'pct' }, Number.isFinite(p.customdata) ? `(${percent(p.customdata)})` : '') : null));
  }
  plotTip.replaceChildren(h('div', { class: 'dc-plot-tip-time' }, `${timeText(x)} after intake`), table);
  plotTip.classList.add('on');
  // Beside the pointer, on the side with room, and inside the window; where neither side has it (a phone), under the curves or over them.
  const e = ev.event, r = plotTip.getBoundingClientRect();
  const chart = e?.target?.closest?.('.js-plotly-plot'), box = chart?.getBoundingClientRect();
  const cx = Number.isFinite(e?.clientX) ? e.clientX : (box ? box.left + box.width / 2 : 0);
  const cy = Number.isFinite(e?.clientY) ? e.clientY : (box ? box.top + box.height / 2 : 0);
  let left = cx + 16, top = cy - r.height / 2;
  if (left + r.width > innerWidth - 8) left = cx - 16 - r.width;
  const curves = left < 8 && chart?.querySelector('.nsewdrag')?.getBoundingClientRect();
  if (curves) {
    left = Math.min(cx - r.width / 2, innerWidth - r.width - 8);
    top = curves.bottom + 20; // (the times under the axis stay in sight)
    if (top + r.height > innerHeight - 8 && curves.top - r.height - 6 >= 8) top = curves.top - r.height - 6;
  }
  top = Math.min(top, innerHeight - r.height - 8);
  plotTip.style.left = `${Math.round(Math.max(8, left))}px`;
  plotTip.style.top = `${Math.round(Math.max(8, top))}px`;
}
export function hidePlotTip() {
  plotTip?.classList.remove('on');
  if (tapped) Plotly.Fx.unhover(tapped);
  tapped = null;
}
/** A chart that is tapped keeps the values and the line at them until the next tap (Plotly has a tap for a click, and for no pointing). */
export const readByTap = (el) => { el.on('plotly_click', () => { tapped = el; }); };
onTap(hidePlotTip);

/** Each value of a part as a percentage of the total at the same time, for the hover box. */
const sharesOf = (ys, total) => ys.map((y, i) => (total[i] > 0 && y > 0 ? 100 * y / total[i] : null));
/** A drawn chart is one picture with a name to who hears the page, and what Plotly made is kept from them: the ticks of the axes one by one, buttons without names, and what it measures texts in. The numbers are in what the tab saves and copies. */
export function asImage(el, name) {
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', name);
  for (const made of [el.querySelector('.plot-container'), document.getElementById('js-plotly-tester')]) made?.setAttribute('aria-hidden', 'true');
}
/* A chart as high as it has to be at its width: the title on as many lines as
   it asks for, the curves' own height always the same, and the legend in as
   many rows as it takes, under the axis and its title. */
const pen = document.createElement('canvas').getContext('2d');
const widthOf = (text, size) => { pen.font = `${size}px "IBM Plex Sans", verdana, sans-serif`; return pen.measureText(text).width; };
export function fit(lay, traces, el) {
  const width = el.clientWidth || 800, room = Math.max(160, width - 24), lines = [''];
  for (const word of lay.title.text.split(' ')) {
    const longer = lines[lines.length - 1] ? `${lines[lines.length - 1]} ${word}` : word;
    if (widthOf(longer, 13) <= room || !lines[lines.length - 1]) lines[lines.length - 1] = longer; else lines.push(word);
  }
  lay.title.text = lines.join('<br>');
  lay.margin.t += 17 * (lines.length - 1);
  // The legend: in one row where its items fit in it, else in columns as wide as the widest (Plotly's way).
  const across = width - lay.margin.l - lay.margin.r, items = traces.map((t) => widthOf(t.name, 11) + 46);
  const rows = items.reduce((a, x) => a + x, 0) <= across ? 1 : Math.ceil(items.length / Math.max(1, Math.floor(across / Math.max(...items))));
  const curves = width < 560 ? 220 : 284, under = 52;
  lay.margin.b = under + 8 + 19 * rows;
  Object.assign(lay.legend, { x: 0, y: -under / curves, yanchor: 'top' });
  // Where there is no mouse Plotly's buttons are always there: a row of their own, over the title.
  const buttons = matchMedia('(hover: none)').matches ? 26 : 0;
  lay.margin.t += buttons;
  // Said, both of them: Plotly measures its place only the first time and when the window changes, not when the settings are dragged wider or the page is put on paper.
  if (el.clientWidth) lay.width = el.clientWidth;
  lay.height = lay.margin.t + curves + lay.margin.b;
  if (buttons) Object.assign(lay.title, { yref: 'container', yanchor: 'top', y: 1 - (buttons + 6 + 8.5 * (lines.length - 1)) / lay.height }); // Plotly hangs the middle of several lines there
  el.style.height = `${lay.height}px`;
  return lay;
}
const hooked = new WeakSet();
function plotWithTip(id, traces, lay, cfg) {
  const el = $(id), name = lay.title.text; // (before its lines are broken)
  fit(lay, traces, el);
  Plotly.react(el, traces, lay, cfg);
  asImage(el, name);
  if (hooked.has(el)) return; // Plotly keeps an element's handlers from one react to the next
  hooked.add(el);
  el.on('plotly_hover', showPlotTip);
  el.on('plotly_unhover', hidePlotTip);
  el.on('plotly_click', showPlotTip);
  readByTap(el);
}
const positive = (ys) => ys.map((y) => (y > 1e-30 ? y : null));
/* A log axis from six decades under the highest value to just above it. */
export function logRange(traces, decades = 6) {
  let top = 0;
  for (const t of traces) for (const y of t.y) if (y > top) top = y;
  if (!(top > 0)) return undefined;
  const hi = Math.log10(top) + 0.15;
  return [hi - decades - 0.15, hi];
}
const atAge = (age) => (age >= 7300 ? 'as an adult' : `at ${AGE_LABEL[age].toLowerCase()}`);
/* The axes as the tab's lists have them. A linear axis of values starts at
   nought; a linear axis of time ends when 99 % of the dose has been received:
   what a nuclide does in its first weeks would be a line at the edge of fifty
   years. A double-click on a chart shows all of it. */
function axes(lay, traces, decades, s) {
  if ($('dcRetValues').value === 'linear') {
    let top = 0;
    for (const t of traces) for (const y of t.y) if (y > top) top = y;
    Object.assign(lay.yaxis, { type: 'linear', range: top > 0 ? [0, 1.06 * top] : undefined });
  } else lay.yaxis.range = logRange(traces, decades);
  if ($('dcRetTime').value === 'linear') {
    const end = whenReached(s.times, s.E, 0.99 * s.E[s.E.length - 1]);
    Object.assign(lay.xaxis, { type: 'linear', exponentformat: 'none', separatethousands: true, range: [0, Math.min(end > 0 ? end : Infinity, s.times[s.times.length - 1])] });
  }
  return lay;
}
function renderRetention() {
  const r = state.result;
  const ext = external(r);
  $('dcRetEmpty').textContent = ext
    ? 'External exposure takes nothing into the body: its coefficients are dose rates per unit concentration outside it, with no retention, excretion or commitment period. The Model tab shows the dose per photon and electron that they are made of.'
    : 'Retention, excretion and how the dose builds up after the intake appear here once calculated.';
  $('dcRetEmpty').hidden = !!r && !ext;
  $('dcRet').hidden = !r || ext;
  if (!r || ext || typeof Plotly === 'undefined') return;
  const sel = $('dcRetAge');
  refill(sel, r.out.map((o, k) => h('option', { value: k }, AGE_LABEL[o.age])), String(r.out.length - 1));
  const o = r.out[Number(sel.value)];
  const s = o.series;
  if (!s) return;
  // One nuclide at a time: activities of different nuclides are not added
  // up. All per Bq of the parent taken in.
  const nsel = $('dcRetNuclide');
  refill(nsel, s.members.map((m, k) => h('option', { value: k }, k === 0 ? `${m}, taken in` : m)), '0');
  const m = Number(nsel.value), name = s.members[m], parent = r.entry.name;
  // A model that differs between the sexes (radon): the activities are the male model's.
  const when = `${atAge(o.age)}${s.model === 'male' ? ' (male model)' : ''}`;
  renderNumbers();
  const what = $('dcRetWhat').value;
  const t = s.times;
  const shown = (entries) => entries.filter(([, ys]) => ys.some((y) => y > 1e-30));
  let traces, title;
  if (what === 'members') {
    traces = s.members.map((mm, k) => ({ x: t, y: positive(s.byMember[k]), name: mm, mode: 'lines' }));
    title = `Activity of each chain member in the body after an intake of 1 Bq of ${parent} ${when}`;
  } else if (what === 'regions') {
    // Shares of the nuclide's activity in the whole body, drawn or not.
    const top = shown(Object.entries(s.byRegion[m] || {})).sort((a, b) => Math.max(...b[1]) - Math.max(...a[1])).slice(0, 14);
    traces = top.map(([k, ys]) => ({ x: t, y: positive(ys), name: regionName(k), mode: 'lines', customdata: sharesOf(ys, s.byMember[m]) }));
    title = `Activity of ${name} in its source regions after an intake of 1 Bq of ${parent} ${when}`;
  } else {
    const g = s.byGroup[m] || {};
    const total = t.map((_, i) => Object.values(g).reduce((a, ys) => a + ys[i], 0));
    traces = shown(Object.entries(g)).map(([k, ys]) => ({ x: t, y: positive(ys), name: k, mode: 'lines', customdata: sharesOf(ys, total) }));
    traces.unshift({ x: t, y: positive(total), name: 'Whole body', mode: 'lines', line: { width: 3 } });
    title = `Activity of ${name} in the body after an intake of 1 Bq of ${parent} ${when}`;
  }
  const cfg = { responsive: true, displaylogo: false };
  plotWithTip('dcPlotRet', traces, axes(layout(title, 'Bq per Bq taken in'), traces, 6, s), cfg);
  const excreted = t.map((_, i) => s.urine[m][i] + s.faeces[m][i]);
  const exc = [
    { x: t, y: positive(s.urine[m]), name: 'Urine', mode: 'lines', customdata: sharesOf(s.urine[m], excreted) },
    { x: t, y: positive(s.faeces[m]), name: 'Faeces', mode: 'lines', customdata: sharesOf(s.faeces[m], excreted) },
  ];
  plotWithTip('dcPlotExc', exc, axes(layout(`Daily excretion of ${name} after an intake of 1 Bq of ${parent}`, 'Bq per day per Bq taken in'), exc, 7, s), cfg);
  // The effective dose and the curves it is the sum of: the twelve largest
  // (as committed) and the rest together.
  const split = $('dcRetSplit').value;
  const eT = [{ x: t, y: positive(s.E), name: 'e(t), all', mode: 'lines', line: { width: 3 } }];
  const parts = split === 'none' ? null : s.dose?.[split];
  if (parts) {
    const last = (ys) => ys[ys.length - 1];
    const ranked = shown(Object.entries(parts)).sort((a, b) => last(b[1]) - last(a[1]));
    for (const [k, ys] of ranked.slice(0, 12)) eT.push({ x: t, y: positive(ys), name: split === 'source' ? regionName(k) : k, mode: 'lines', customdata: sharesOf(ys, s.E) });
    const rest = ranked.slice(12);
    if (rest.length) {
      const ys = t.map((_, i) => rest.reduce((a, [, v]) => a + v[i], 0));
      eT.push({ x: t, y: positive(ys), name: `${rest.length} more together`, mode: 'lines', line: { dash: 'dot' }, customdata: sharesOf(ys, s.E) });
    }
  }
  const by = { region: 'body region of the activity', source: 'source region of the activity', member: 'chain member', tissue: 'tissue receiving it' }[split];
  plotWithTip('dcPlotDose', eT, axes(layout(`Committed effective dose received up to each time${parts ? `, and its parts by ${by}` : ''}`, 'Sv per Bq'), eT, 5, s), cfg);
}
/** The open tab's charts drawn again, for another width or another theme, whose colours they hold: the Retention tab's, or the Model tab's of external exposure. */
export function chartsAgain() {
  if (state.tab === 'retention' || (state.tab === 'model' && $('dcPlotMono'))) drawTab(state.tab);
}
/* The open tab's charts follow the width of the pane; once it stays, they are drawn again for it: their titles' lines are of its width. */
let settled = 0;
export function resizePlots() {
  hidePlotTip();
  for (const el of $(`pane-${state.tab}`).querySelectorAll('.js-plotly-plot')) if (el.data) Plotly.Plots.resize(el);
  settle(state.tab);
  clearTimeout(settled);
  settled = setTimeout(chartsAgain, 200);
}

part({
  tab: 'retention', draw: renderRetention, tables: retentionTables,
  saved: () => ({ retTime: $('dcRetTime').value, retValues: $('dcRetValues').value }),
  restore(kept) { for (const [id, v] of [['dcRetTime', kept.retTime], ['dcRetValues', kept.retValues]]) if (v === 'linear') $(id).value = v; },
});
