/*
  dose_coefficients.html: the Retention and dose tab, and what its charts
  share with the Model tab's.

  The activity retained, the daily excretion and how the dose builds up
  after the intake (Plotly), with the page's own box for the values at the
  pointer.
*/
import { $, h, refill, state, part, sci, percent, timeText, external } from './ui-base.js';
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
    margin: { l: 70, r: 16, t: 36, b: 48 }, legend: { orientation: 'h', y: -0.22 }, hovermode: 'x unified',
    modebar: { bgcolor: 'rgba(0,0,0,0)', color: t.muted, activecolor: t.text },
  };
}
/* The values at the pointer, largest first. Plotly's own box for 'x unified'
   lists the traces in their order, always; so it is hidden (the stylesheet:
   with hoverinfo 'none' Plotly would leave out the line at the pointer too)
   and this box, in the page's tooltip style, takes its place. */
let plotTip = null;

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
  // Beside the pointer, on the side with room, and inside the window.
  const e = ev.event, r = plotTip.getBoundingClientRect();
  const box = e?.target?.closest?.('.js-plotly-plot')?.getBoundingClientRect();
  const cx = Number.isFinite(e?.clientX) ? e.clientX : (box ? box.left + box.width / 2 : 0);
  const cy = Number.isFinite(e?.clientY) ? e.clientY : (box ? box.top + box.height / 2 : 0);
  let left = cx + 16;
  if (left + r.width > innerWidth - 8) left = cx - 16 - r.width;
  const top = Math.min(cy - r.height / 2, innerHeight - r.height - 8);
  plotTip.style.left = `${Math.round(Math.max(8, left))}px`;
  plotTip.style.top = `${Math.round(Math.max(8, top))}px`;
}
export function hidePlotTip() { plotTip?.classList.remove('on'); }

/** Each value of a part as a percentage of the total at the same time, for the hover box. */
const sharesOf = (ys, total) => ys.map((y, i) => (total[i] > 0 && y > 0 ? 100 * y / total[i] : null));
const hooked = new WeakSet();
function plotWithTip(id, traces, lay, cfg) {
  const el = $(id);
  Plotly.react(el, traces, lay, cfg);
  if (hooked.has(el)) return; // Plotly keeps an element's handlers from one react to the next
  hooked.add(el);
  el.on('plotly_hover', showPlotTip);
  el.on('plotly_unhover', hidePlotTip);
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
    traces = top.map(([k, ys]) => ({ x: t, y: positive(ys), name: k, mode: 'lines', customdata: sharesOf(ys, s.byMember[m]) }));
    title = `Activity of ${name} in its source regions after an intake of 1 Bq of ${parent} ${when}`;
  } else {
    const g = s.byGroup[m] || {};
    const total = t.map((_, i) => Object.values(g).reduce((a, ys) => a + ys[i], 0));
    traces = shown(Object.entries(g)).map(([k, ys]) => ({ x: t, y: positive(ys), name: k, mode: 'lines', customdata: sharesOf(ys, total) }));
    traces.unshift({ x: t, y: positive(total), name: 'Whole body', mode: 'lines', line: { width: 3 } });
    title = `Activity of ${name} in the body after an intake of 1 Bq of ${parent} ${when}`;
  }
  const cfg = { responsive: true, displaylogo: false };
  const withRange = (lay, tr, dec) => { lay.yaxis.range = logRange(tr, dec); return lay; };
  plotWithTip('dcPlotRet', traces, withRange(layout(title, 'Bq per Bq taken in'), traces, 6), cfg);
  const excreted = t.map((_, i) => s.urine[m][i] + s.faeces[m][i]);
  const exc = [
    { x: t, y: positive(s.urine[m]), name: 'Urine', mode: 'lines', customdata: sharesOf(s.urine[m], excreted) },
    { x: t, y: positive(s.faeces[m]), name: 'Faeces', mode: 'lines', customdata: sharesOf(s.faeces[m], excreted) },
  ];
  plotWithTip('dcPlotExc', exc, withRange(layout(`Daily excretion of ${name} after an intake of 1 Bq of ${parent}`, 'Bq per day per Bq taken in'), exc, 7), cfg);
  // The effective dose and the curves it is the sum of: the twelve largest
  // (as committed) and the rest together.
  const split = $('dcRetSplit').value;
  const eT = [{ x: t, y: positive(s.E), name: 'e(t), all', mode: 'lines', line: { width: 3 } }];
  const parts = split === 'none' ? null : s.dose?.[split];
  if (parts) {
    const last = (ys) => ys[ys.length - 1];
    const ranked = shown(Object.entries(parts)).sort((a, b) => last(b[1]) - last(a[1]));
    for (const [k, ys] of ranked.slice(0, 12)) eT.push({ x: t, y: positive(ys), name: k, mode: 'lines', customdata: sharesOf(ys, s.E) });
    const rest = ranked.slice(12);
    if (rest.length) {
      const ys = t.map((_, i) => rest.reduce((a, [, v]) => a + v[i], 0));
      eT.push({ x: t, y: positive(ys), name: `${rest.length} more together`, mode: 'lines', line: { dash: 'dot' }, customdata: sharesOf(ys, s.E) });
    }
  }
  const by = { region: 'body region of the activity', source: 'source region of the activity', member: 'chain member', tissue: 'tissue receiving it' }[split];
  plotWithTip('dcPlotDose', eT, withRange(layout(`Committed effective dose received up to each time${parts ? `, and its parts by ${by}` : ''}`, 'Sv per Bq'), eT, 5), cfg);
}
export function resizePlots() {
  if (typeof Plotly === 'undefined' || $('pane-retention').hidden) return;
  for (const id of ['dcPlotRet', 'dcPlotExc', 'dcPlotDose']) { const el = $(id); if (el?.data) Plotly.Plots.resize(el); }
}

part({ tab: 'retention', draw: renderRetention });
