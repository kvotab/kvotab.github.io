/* ==========================================================================
   SIMPLEFUNCTIONS.HTML: THE COMPARE TAB

   The run beside another: one that was kept, or a reference from a file --
   solubilities of another program, of a report, of this page. The
   percentiles of both and how far they are from each other, whether the two
   can be the same distribution, and what was set otherwise. The runs that
   are kept, and the reference, are drawn on the Distributions tab too.
   ========================================================================== */
/* global SFModel, SFResults, SFChem, SFCase, SFIO, registerActions */
(function (ui) {
  'use strict';

  const { $, state, esc, count, many, logText, signed, status } = ui;

  /* ---------------------------------------------------------------------
     What can be laid beside the run
     --------------------------------------------------------------------- */
  const SHOWN = 3;                     // so many kept runs have a colour in the charts
  /** A colour that no kept run has, or -1. */
  const freeColour = () => [0, 1, 2].slice(0, SHOWN).find((c) => !state.kept.some((k) => k.colour === c)) ?? -1;

  /** The unit of the reference's numbers: the one chosen, or the one its headings give, or mol/kg. */
  const unitOf = () => (state.refUnits !== 'auto' ? state.refUnits : /m3|m³/.test(state.ref.unit) ? 'molm3' : 'molkg');
  const refLogs = new Map();
  /** log10 of the reference's values of an element, in order, in mol/kg. */
  function logsOf(el) {
    const { ref } = state;
    if (!ref || !ref.data[el]) return null;
    const unit = unitOf();
    if (refLogs.of !== ref || refLogs.unit !== unit) { refLogs.clear(); refLogs.of = ref; refLogs.unit = unit; }
    if (!refLogs.has(el)) refLogs.set(el, SFResults.referenceLogs(ref.data[el], unit === 'molm3' ? 1e-3 : 1));
    return refLogs.get(el);
  }

  /** For the charts: the runs kept that have a colour, and the reference, of one element: [{name, logs, n, colour(palette), dash}]. */
  function others(el) {
    const out = state.kept.filter((k) => k.colour >= 0 && k.elements[el] && k.elements[el].values.length)
      .map((k) => ({ name: k.name, logs: k.elements[el].values, n: k.elements[el].n, colour: (c) => c.kept[k.colour], dash: 'solid' }));
    const r = logsOf(el);
    if (r && r.length) out.push({ name: state.ref.name, logs: r, n: r.length, colour: (c) => c.muted, dash: 'dot' });
    return out;
  }

  /** What the run is laid beside now: {key, name, of(el) → {logs, n, solid}, kept}, or null. */
  function beside() {
    const { other } = state.view.compare;
    const kept = state.kept.find((k) => k.made === other) || (state.ref ? null : state.kept[state.kept.length - 1]);
    if (kept && !(other === 'ref' && state.ref)) {
      return { key: kept.made, name: kept.name, kept, of: (el) => { const x = kept.elements[el]; return x && x.values.length ? { logs: x.values, n: x.n, solid: x.solids[x.counts.indexOf(Math.max(...x.counts))] } : null; } };
    }
    if (!state.ref) return null;
    return { key: 'ref', name: state.ref.name, kept: null, of: (el) => { const logs = logsOf(el); return logs && logs.length ? { logs, n: logs.length, solid: '' } : null; } };
  }

  async function openReference(file) {
    const ref = await SFIO.readReference(file);
    state.ref = ref;
    if (state.refUnits !== 'auto') state.refUnits = 'auto';
    state.view.compare.other = 'ref';
    ui.saveState();
    if (state.tab !== 'dist') ui.showTab('compare'); else ui.draw();
    status(`${ref.name}: solubilities of ${many(ref.elements.length, 'element')}, ${ref.format}.${state.result ? '' : ' Press Run to compare with them.'}`, 'ok');
  }

  /* ---------------------------------------------------------------------
     The comparison
     --------------------------------------------------------------------- */
  const mostly = (R, e) => { const { counts } = R.summary[e]; return R.plan.elements[e].solids[counts.indexOf(Math.max(...counts))].id; };
  /** Two samples in order, a kept run's past 20,001 values by as many quantiles of it: {D, p}. */
  function ks(x, y, n, m) {
    const got = SFModel.ksSorted(x, y);
    if (n === x.length && m === y.length) return got;
    // The distance is that of the quantiles; how likely it is follows from how many values there were.
    const en = Math.sqrt(n * m / (n + m)), lam = (en + 0.12 + 0.11 / en) * got.D;
    let p = 0;
    for (let k = 1; k <= 100; k++) { const t = 2 * (k % 2 ? 1 : -1) * Math.exp(-2 * k * k * lam * lam); p += t; if (Math.abs(t) < 1e-12) return { D: got.D, p: Math.max(0, Math.min(1, p)) }; }
    return { D: got.D, p: 1 };
  }
  const known = new WeakMap();
  /** Element by element: [{el, a, b, d50, D, p, solidA, solidB}], a and b their P5, P50, P95. */
  function comparison(R, B) {
    const key = `${B.key} ${B.kept ? '' : unitOf()}`;
    if (!known.has(R)) known.set(R, new Map());
    const have = known.get(R);
    if (B.kept || have.of === state.ref) { if (have.has(key)) return have.get(key); } else { have.clear(); have.of = state.ref; }
    const three = (s) => [0.05, 0.5, 0.95].map((p) => SFResults.percentile(s, p));
    const rows = [];
    R.summary.forEach(({ el }, e) => {
      const o = B.of(el);
      if (!o) return;
      const s = SFResults.sorted(R.res, e);
      if (!s.length) return;
      const a = three(s), b = three(o.logs);
      rows.push({ el, e, a, b, d50: a[1] - b[1], ...ks(s, o.logs, s.length, o.n), solidA: mostly(R, e), solidB: o.solid });
    });
    have.set(key, rows);
    return rows;
  }

  const thousandths = (x) => (x > 0 && x < 0.001 ? '<0.001' : x.toFixed(3));
  function drawTable(R, B, rows) {
    const up = ui.shift();
    const solids = rows.some((r) => r.solidB && r.solidB !== r.solidA);
    $('sfCmpTable').innerHTML = `<table class="sf-table sf-compare"><thead>
      <tr><th></th><th scope="colgroup" colspan="3" class="group">This run</th><th scope="colgroup" colspan="3" class="group">${esc(B.name)}</th><th scope="colgroup" colspan="${solids ? 4 : 3}" class="group">Apart</th></tr>
      <tr><th scope="col" class="text">Element</th>${'<th scope="col" class="first">P5</th><th scope="col">P50</th><th scope="col">P95</th>'.repeat(2)}<th scope="col" class="first">P50, log units</th><th scope="col">KS distance</th><th scope="col">p</th>${solids ? '<th scope="col" class="text">Controlled mostly by</th>' : ''}</tr></thead><tbody>${rows.map((r) => {
      const cells = (x) => x.map((v, i) => `<td${i ? '' : ' class="first"'}>${logText(v + up)}</td>`).join('');
      return `<tr><th scope="row" class="el"><button type="button" class="sf-link" data-on-click="sf:showElement" data-el="${esc(r.el)}" data-key="el:${esc(r.el)}" title="Both distributions">${esc(r.el)}</button></th>${cells(r.a)}${cells(r.b)}
        <td class="first${Math.abs(r.d50) >= 0.3 ? ' much' : ''}">${signed(r.d50)}</td><td>${r.D === 0 ? '0' : thousandths(r.D)}</td><td>${r.p === 0 ? '<0.001' : thousandths(r.p)}</td>${solids ? `<td class="text">${r.solidB && r.solidB !== r.solidA ? `${SFChem.html(r.solidA)}, there ${SFChem.html(r.solidB)}` : ''}</td>` : ''}</tr>`;
    }).join('')}</tbody></table>
      <p class="sf-muted">log<sub>10</sub> S in ${ui.unitText()}. <em>KS distance</em> is the most the two cumulative curves are apart, and <em>p</em> how often two samples of one distribution would be so far apart by chance: at 0.05 or more they can be the same.</p>`;
  }

  function drawChart(R, B, rows) {
    const up = ui.shift();
    ui.chart('sfChartCmp', (c) => {
      const colour = B.kept ? (B.kept.colour >= 0 ? c.kept[B.kept.colour] : c.both) : c.both;
      const box = (three, quarter, tint, name) => ({
        type: 'box', name, x: rows.map((r) => r.el), q1: quarter.map((q) => q[0] + up), median: three.map((t) => t[1] + up), q3: quarter.map((q) => q[1] + up), lowerfence: three.map((t) => t[0] + up), upperfence: three.map((t) => t[2] + up),
        fillcolor: `${tint}40`, line: { color: tint, width: 1.6 }, whiskerwidth: 0.5, hoverinfo: 'y', offsetgroup: name,
      });
      const quarters = (logs) => [SFResults.percentile(logs, 0.25), SFResults.percentile(logs, 0.75)];
      return {
        data: [box(rows.map((r) => r.a), rows.map((r) => quarters(SFResults.sorted(R.res, r.e))), c.run, 'this run'), box(rows.map((r) => r.b), rows.map((r) => quarters(B.of(r.el).logs)), colour, esc(B.name))],
        layout: { boxmode: 'group', boxgap: 0.25, boxgroupgap: 0.15, showlegend: true, xaxis: { type: 'category', showgrid: false, fixedrange: true }, yaxis: { title: `log<sub>10</sub> S, ${ui.unitText()}` }, margin: { l: 58, r: 16, t: 40, b: 36 } },
      };
    }, { label: `The solubilities of this run beside those of ${B.name}: the boxes P25 to P75, the whiskers P5 and P95, the line P50`, name: 'simplefunctions_compare' });
  }

  /** What the two runs were made with, where it differs. */
  function drawSettings(R, B) {
    if (!B.kept) { $('sfCmpSettings').innerHTML = ''; return; }
    const list = SFResults.differences(R, B.kept);
    $('sfCmpSettings').innerHTML = list.length ? `<h3 class="sf-h">Set otherwise</h3><div class="sf-table-wrap"><table class="sf-table"><thead><tr><th scope="col" class="text">Setting</th><th scope="col" class="text">This run</th><th scope="col" class="text">${esc(B.name)}</th></tr></thead><tbody>${list.map(([k, a, b]) => `<tr><th scope="row" class="text">${SFChem.prose(k)}</th><td class="text">${SFChem.prose(a) || '–'}</td><td class="text">${SFChem.prose(b) || '–'}</td></tr>`).join('')}</tbody></table></div>`
      : '<p class="sf-muted">Both were made with the same settings.</p>';
  }

  /** Where the reference is a thousandfold of the run, its unit may be the other one. */
  function unitDoubt(rows) {
    if (state.refUnits !== 'auto' || state.ref.unit || rows.length < 3) return '';
    const d = rows.map((r) => r.b[1] - r.a[1]).sort((a, b) => a - b)[Math.floor(rows.length / 2)];
    return Math.abs(d - 3) < 0.6 ? ` The reference is some 1000 times the run: it may be in mol/m³. <button type="button" class="sf-btn secondary small" data-on-click="sf:refUnit" data-value="molm3">Read it as mol/m³</button>` : '';
  }

  /* ---------------------------------------------------------------------
     The runs that are kept, and the reference: a line for each
     --------------------------------------------------------------------- */
  let listed = '';
  function drawKept() {
    const { kept, ref } = state;
    const host = $('sfKept');
    // Written anew only where the list is another: a name is being typed in one of its fields, or it is not.
    const now = JSON.stringify([kept.map((k) => [k.made, k.colour]), ref && ref.name, ref && unitOf(), state.refUnits, ui.colours().dark]);
    host.hidden = !kept.length && !ref;
    if (now === listed) {
      host.querySelectorAll('input[data-made]').forEach((f) => { const k = kept.find((x) => x.made === f.dataset.made); if (k && document.activeElement !== f) f.value = k.name; });
      return;
    }
    listed = now;
    const c = ui.colours();
    const free = freeColour() >= 0;
    const at = (x) => { const d = new Date(x); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
    host.innerHTML = kept.map((k) => `<li>${k.colour >= 0 ? ui.swatch(c.kept[k.colour]) : '<span class="sf-swatch"></span>'}
        <input type="text" name="kept" value="${esc(k.name)}" maxlength="60" autocomplete="off" data-made="${esc(k.made)}" data-key="name:${esc(k.made)}" data-on-change="sf:keptName" aria-label="Name of a run that is kept">
        <span class="sf-muted">${many(k.n, 'realisation')}, run at ${at(k.made)}</span>
        <label class="sf-check inline"${k.colour < 0 && !free ? ` title="${SHOWN} at a time: take another out first"` : ''}><input type="checkbox" name="shown" data-made="${esc(k.made)}" data-key="shown:${esc(k.made)}" data-on-change="sf:keptShown"${k.colour >= 0 ? ' checked' : ''}${k.colour < 0 && !free ? ' disabled' : ''}><span>in the charts</span></label>
        <button type="button" class="sf-btn secondary small" data-made="${esc(k.made)}" data-on-click="sf:keptSettings">Take its settings</button>
        <button type="button" class="sf-x" data-made="${esc(k.made)}" data-on-click="sf:keptRemove" aria-label="Remove ${esc(k.name)}">×</button></li>`).join('')
      + (ref ? `<li><span class="sf-swatch dots"></span><b>${esc(ref.name)}</b> <span class="sf-muted">${esc(ref.format)}, ${many(ref.elements.length, 'element')}</span>
        <label>in <select name="refUnits" data-on-change="sf:refUnits" data-key="refUnits"><option value="molkg"${unitOf() === 'molkg' ? ' selected' : ''}>mol/kg</option><option value="molm3"${unitOf() === 'molm3' ? ' selected' : ''}>mol/m³</option></select></label>
        <button type="button" class="sf-x" data-on-click="sf:refRemove" aria-label="Remove the reference">×</button></li>` : '');
  }

  function draw() {
    const R = state.result;
    drawKept();
    const B = beside();
    const list = [...(state.ref ? [['ref', state.ref.name]] : []), ...state.kept.map((k) => [k.made, k.name])];
    $('sfCmpWithWrap').hidden = list.length < 2;
    $('sfCmpWith').innerHTML = list.map(([v, name]) => `<option value="${esc(v)}"${B && v === B.key ? ' selected' : ''}>${esc(name)}</option>`).join('');
    const none = $('sfCmpNone');
    const rows = R && B ? comparison(R, B) : [];
    const there = rows.length > 0;
    $('sfCmpOut').hidden = !there;
    $('sfCmpShow').hidden = !there;
    none.hidden = there;
    if (!there) {
      ui.noChart('sfChartCmp');
      none.innerHTML = !B ? 'Press <em>Keep this run</em>, change something and run again to see what it does. Or open a reference, solubilities by element in a table (.csv, .xlsx), a MATLAB file (.mat, .h5) or a results file of this page.'
        : !R ? `Press <em>Run</em> to lay a run beside ${esc(B.name)}.` : `${esc(B.name)} has none of the elements of this run.`;
      return;
    }
    if (B.kept && B.kept.made === R.made) $('sfCmpLine').innerHTML = `${esc(B.name)} is this run. Change something on the left and run again.`;
    else {
      const far = rows.filter((r) => r.p < 0.05).length;
      const missing = R.summary.length - rows.length;
      $('sfCmpLine').innerHTML = `This run, ${many(R.res.n, 'realisation')}, beside <b>${esc(B.name)}</b>. ${!far ? `All ${many(rows.length, 'element')} can have the same distribution in both.` : `${count(far)} of ${many(rows.length, 'element')} ${far === 1 ? 'has' : 'have'} another distribution there.`}${missing ? ` ${many(missing, 'element')} ${missing === 1 ? 'is' : 'are'} not in it.` : ''}${B.kept ? '' : unitDoubt(rows)}`;
    }
    const chart = state.view.compare.show === 'chart';
    $('sfCmpTable').hidden = chart;
    if (chart) drawChart(R, B, rows); else { ui.noChart('sfChartCmp'); drawTable(R, B, rows); }
    drawSettings(R, B);
  }
  ui.TABS.compare = { draw, ofRun: true };

  const keptOf = (el) => state.kept.find((k) => k.made === el.dataset.made);
  registerActions({
    'sf:compareWith': (ev, el) => { state.view.compare.other = el.value; ui.saveState(); ui.draw(); },
    'sf:refUnits': (ev, el) => { state.refUnits = el.value; ui.saveState(); ui.draw(); },
    'sf:refUnit': (ev, el) => { state.refUnits = el.dataset.value; ui.saveState(); ui.draw(); },
    'sf:refRemove': () => { state.ref = null; ui.saveState(); ui.draw(); },
    'sf:keptName': (ev, el) => { const k = keptOf(el); const name = el.value.trim(); if (k && name) k.name = name; else if (k) el.value = k.name; ui.draw(); },
    'sf:keptShown': (ev, el) => { const k = keptOf(el); if (k) k.colour = el.checked ? freeColour() : -1; ui.draw(); },
    'sf:keptRemove': (ev, el) => { const k = keptOf(el); state.kept = state.kept.filter((x) => x !== k); ui.draw(); },
    'sf:keptSettings': (ev, el) => {
      const k = keptOf(el);
      if (!k) return;
      state.options = SFCase.options(k.case.options);
      state.run = SFCase.run(k.case.run);
      ui.writePanel();
      ui.settingsChanged();
      const left = SFResults.differences(ui.asSet(), k).map(([what]) => what);
      status(`The options and the sampling are those of “${k.name}”.${left.length ? ` Other than there: ${left.slice(0, 4).join(', ')}.` : ' Press Run.'}`, left.length ? 'warn' : 'ok');
    },
  });

  /* ---------------------------------------------------------------------
     Files
     --------------------------------------------------------------------- */
  function rowsShown() {
    const R = state.result, B = beside();
    if (!R || !B) throw new Error('there are no two to compare');
    const up = ui.shift(), unit = `log10 ${ui.unitText()}`;
    return [['Element', ...['P5', 'P50', 'P95'].map((p) => `${p} of this run (${unit})`), ...['P5', 'P50', 'P95'].map((p) => `${p} of ${B.name} (${unit})`), 'P50, this run less the other (log units)', 'Kolmogorov-Smirnov distance', 'p', 'Mostly controlled by', 'in the other'],
      ...comparison(R, B).map((r) => [r.el, ...r.a.map((x) => x + up), ...r.b.map((x) => x + up), r.d50, r.D, r.p, r.solidA, r.solidB])];
  }
  ui.atStart(() => ui.exports('compare', [
    { label: 'CSV', hint: 'the comparison', run: () => ui.saveCsv('simplefunctions_compare.csv', rowsShown()) },
    { label: 'Excel', hint: 'with what was set otherwise', run: () => {
      const rows = rowsShown(), R = state.result, B = beside();
      return ui.saveExcel('simplefunctions_compare.xlsx', [
        { name: 'Comparison', rows, widths: [10], freezeColumns: 1 }, { name: 'This run', rows: ui.settingsRows(R), widths: [30, 80] },
        ...(B.kept ? [{ name: 'Set otherwise', rows: [['Setting', 'This run', B.name], ...SFResults.differences(R, B.kept)], widths: [30, 50, 50] }] : []),
      ]);
    } },
    { label: 'Copy for a spreadsheet', hint: 'the comparison', run: () => ui.copyRows(rowsShown()) },
    ...ui.figures('sfChartCmp'),
  ]));

  Object.assign(ui, { others, openReference, freeColour });
}(window.SFUI));
