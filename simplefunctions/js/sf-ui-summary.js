/* ==========================================================================
   SIMPLEFUNCTIONS.HTML: THE SUMMARY TAB

   Every element of a run on a line of its own: its range drawn on one axis
   for them all, the percentiles asked for, the solids that control it and
   how often, and how much of it lies above what a solid can be said to
   limit. Over the table, what is worth knowing of the run before its numbers
   are used. The variability split adds what the groundwater alone and the
   constants alone would give.
   ========================================================================== */
/* global SFResults, SFNumber, SFChem, registerActions */
(function (ui) {
  'use strict';

  const { $, state, esc, many, logText, percent } = ui;

  const PRINTED = { min: 'least', p1: 'P1', p5: 'P5', p25: 'P25', p50: 'P50', p75: 'P75', p95: 'P95', p99: 'P99', max: 'largest', mean: 'mean of log', sd: 'sd of log' };
  const SETS = { 3: ['p5', 'p50', 'p95'], 7: ['p1', 'p5', 'p25', 'p50', 'p75', 'p95', 'p99'], all: ['min', 'p1', 'p5', 'p25', 'p50', 'p75', 'p95', 'p99', 'max', 'mean', 'sd'] };

  /**
   * The percentiles typed, "10, 50, 90" or "2,5; 50; 97,5", or null with
   * nothing usable. Semicolons part them where there are any; if not, commas
   * and blanks do.
   */
  function readPercentiles(text) {
    const s = text.trim();
    const parts = s.includes(';') ? s.split(';') : s.split(/\s*,\s+|\s+/).flatMap((x) => ((x.match(/,/g) || []).length > 1 || (/^\d+,\d+$/.test(x) && !/\s/.test(s)) ? x.split(',') : [x]));
    const out = [];
    for (const p of parts.map((x) => x.trim()).filter(Boolean)) {
      const got = SFNumber.read(p.replace(/^p/i, '').replace(/%$/, ''));
      if (got.state !== 'number' || got.value < 0 || got.value > 100) return null;
      if (!out.includes(got.value)) out.push(got.value);
    }
    return out.length && out.length <= 20 ? out.sort((a, b) => a - b) : null;
  }

  /** The columns of figures chosen: [{key, name, of(stats, element's place), limits(stats, place)}], values as log10 mol/kg. */
  function figuresOf(R) {
    const { set, own } = state.view.summary;
    if (set !== 'own') return SETS[set].map((k) => ({ key: k, name: PRINTED[k], of: (d) => d[k], limits: (d) => d.limits[k], log: k === 'mean' || k === 'sd' }));
    return (readPercentiles(own) || [50]).map((p) => ({
      key: `own${p}`, name: `P${SFNumber.print(p, 5)}`,
      of: (d, e) => SFResults.percentile(SFResults.sorted(R.res, e), p / 100), limits: (d, e) => SFResults.limitsOf(SFResults.sorted(R.res, e), p / 100),
    }));
  }

  /** The elements' places in the order the table has them. */
  function orderOf(R, figures) {
    const { sort, down } = state.view.summary;
    const places = R.summary.map((s, e) => e);
    if (!sort) return places;
    const fig = figures.find((f) => f.key === sort);
    const value = sort === 'el' ? null : sort === 'spread' ? (e) => R.summary[e].stats.p95 - R.summary[e].stats.p5 : sort === 'over' ? (e) => SFResults.shareOver(R.res, e, R.options.limit) : fig ? (e) => fig.of(R.summary[e].stats, e) : null;
    const way = down ? -1 : 1;
    if (sort === 'el') return places.sort((a, b) => way * R.summary[a].el.localeCompare(R.summary[b].el));
    return value ? places.sort((a, b) => way * (value(a) - value(b)) || a - b) : places;
  }

  /* ---------------------------------------------------------------------
     The run in a line, and what is worth knowing of it
     --------------------------------------------------------------------- */
  function runLine(R) {
    const { cfg, options, edits, waters } = R;
    const drawn = { randrep: 'drawn at random, with replacement', randnorep: 'drawn at random, without replacement', inorder: 'taken in table order' }[cfg.draw];
    const parts = [
      `<b>${many(R.res.n, 'realisation')}</b>`,
      cfg.draw === 'fixed' ? `one water, ${esc(ui.waterName(waters[Math.min(cfg.fixedWater, waters.length - 1)], cfg.fixedWater))} of ${esc(R.table)}` : `${many(waters.length, 'water')} of ${esc(R.table)}, ${drawn}`,
      options.version === 'A' ? 'Version A' : 'Version B',
      cfg.varyTD ? (edits.length ? `SR-Site’s constants with ${many(edits.length, 'change')}, sampled` : 'SR-Site’s constants, sampled') : 'the constants not sampled',
      `seed ${cfg.seed}`,
    ];
    return parts.join(' · ');
  }

  /** What lies outside what the tool was built for, or does not add up, each with how often. */
  function notesOf(R) {
    const { res, waters, options } = R;
    const { diag, n } = res;
    const share = (k) => `${percent(k / n)} % of the realisations`;
    const out = [];
    if (diag.failed) out.push(`${share(diag.failed)} have no result: ${diag.firstError}.`);
    if (diag.overI) out.push(`${share(diag.overI)} have a water with an ionic strength above 0.2 mol/kg, which the activity corrections are not meant for.`);
    let pH = 0;
    for (let i = 0; i < n; i++) { const x = waters[res.waterIndex[i]].pH; if (x <= 6 || x >= 11) pH++; }
    if (pH) out.push(`${share(pH)} have a water with a pH outside 6 to 11, the range the scheme was built for.`);
    if (diag.calciteOver) out.push(`${share(diag.calciteOver)} have a water oversaturated with calcite, at the most by ${ui.signed(diag.maxSIcalcite)} log units. Calcite is not let precipitate.`);
    if (options.version === 'B') {
      const Fe = Float64Array.from(diag.Fe).sort();
      const top = Fe[Math.floor(0.95 * (n - 1))];
      if (top > 1e-3) out.push(`[Fe+2] in equilibrium with goethite reaches ${SFNumber.print(top, 2)} mol/kg in one realisation of twenty. A water with that much iron would precipitate siderite; here it does not.`);
    }
    return out;
  }

  /* ---------------------------------------------------------------------
     The table
     --------------------------------------------------------------------- */
  /** The axis the ranges are drawn on: whole log units around all there is. */
  function axisFor(R, sets) {
    let lo = Infinity, hi = -Infinity;
    for (const stats of sets) for (const d of stats) if (d.n) { lo = Math.min(lo, d.min); hi = Math.max(hi, d.max); }
    if (!(hi >= lo)) return { lo: -10, hi: 0, step: 2 };
    lo = Math.floor(lo + ui.shift());
    hi = Math.max(lo + 1, Math.ceil(hi + ui.shift()));
    const step = [1, 2, 5, 10].find((s) => (hi - lo) / s <= 8) || 20;
    lo = Math.floor(lo / step) * step;
    hi = Math.ceil(hi / step) * step;
    return { lo, hi, step };
  }
  function rangeBar(d, axis, cls) {
    if (!d.n) return '<div class="sf-range"></div>';
    const at = (x) => 100 * (x + ui.shift() - axis.lo) / (axis.hi - axis.lo);
    const piece = (k, a, b) => `<i class="${k}" style="left:${at(a).toFixed(2)}%;width:${(at(b) - at(a)).toFixed(2)}%"></i>`;
    return `<div class="sf-range ${cls}" aria-hidden="true">${piece('all', d.min, d.max)}${piece('most', d.p5, d.p95)}${piece('half', d.p25, d.p75)}<i class="mid" style="left:${at(d.p50).toFixed(2)}%"></i></div>`;
  }

  function solidsCell(R, e) {
    const E = R.plan.elements[e];
    const { counts } = R.summary[e];
    const all = counts.reduce((a, b) => a + b, 0) || 1;
    const there = counts.map((n, k) => ({ n, k, share: n / all })).filter((x) => x.n).sort((a, b) => b.n - a.n);
    const named = there.filter((x, i) => i === 0 || x.share >= 0.005);
    const rest = there.length - named.length;
    const colours = ui.colours();
    const bar = there.length > 1 ? `<span class="sf-shares" aria-hidden="true">${there.slice().sort((a, b) => a.k - b.k).map((x) => `<i style="flex-grow:${x.share.toFixed(4)};background:${ui.solidColour(x.k, colours)}"></i>`).join('')}</span>` : '';
    return `${bar}<span class="sf-solids">${named.map((x) => `<span>${ui.swatch(ui.solidColour(x.k, colours))}${SFChem.html(E.solids[x.k].id)}${there.length > 1 ? ` <b>${percent(x.share)} %</b>` : ''}</span>`).join('')}${rest ? `<span>${many(rest, 'other')}, under 0.5 %</span>` : ''}</span>`;
  }

  function tableOf(R, figures) {
    const view = state.view.summary;
    const { split } = R;
    const axis = axisFor(R, [R.summary.map((s) => s.stats), ...(split ? [split.water.map((s) => s.stats), split.constants.map((s) => s.stats)] : [])]);
    const ticks = [];
    for (let x = axis.lo; x <= axis.hi; x += axis.step) ticks.push(x);
    const over = R.summary.map((s, e) => SFResults.shareOver(R.res, e, R.options.limit));
    const anyOver = over.some((x) => x > 0);
    const columns = [
      { key: 'el', html: 'Element', cls: 'text' },
      { html: `<span class="sf-axis" aria-label="log10 S on one axis for all, ${axis.lo} to ${axis.hi}">${ticks.map((x) => `<span style="left:${(100 * (x - axis.lo) / (axis.hi - axis.lo)).toFixed(2)}%">${logText(x, 0)}</span>`).join('')}</span>`, cls: 'range' },
      ...figures.map((f) => ({ key: f.key, html: f.name })),
      ...(split ? [{ key: 'spread', html: 'P95 − P5<small>as run</small>' }, { html: 'P95 − P5<small>the waters</small>' }, { html: 'P95 − P5<small>the constants</small>' }, { html: 'Mostly from', cls: 'text' }] : [{ key: 'spread', html: 'P95 − P5' }]),
      { html: 'Controlling solid', cls: 'text' },
      ...(anyOver ? [{ key: 'over', html: `above ${SFNumber.html(R.options.limit * ui.scale(), 3)}` }] : []),
    ];
    const width = (d) => d.p95 - d.p5;
    const cell = (f, d, e) => {
      const x = f.of(d, e);
      const show = (v) => (f.key === 'sd' ? logText(v, 3) : view.as === 'log' || f.log ? logText(v + (Number.isFinite(v) ? ui.shift() : 0)) : ui.solubility(v));
      let html = show(x);
      const l = view.limits && f.limits(d, e);
      if (l && f.key !== 'min' && f.key !== 'max') html += `<small>${Number.isFinite(l[0]) && Number.isFinite(l[1]) ? `${show(l[0])} to ${show(l[1])}` : 'too few'}</small>`;
      return `<td>${html}</td>`;
    };
    const body = orderOf(R, figures).map((e) => {
      const { el, stats } = R.summary[e];
      let extra = `<td>${logText(width(stats))}</td>`;
      let bars = rangeBar(stats, axis, split ? 'both' : 'run');
      if (split) {
        const w = split.water[e].stats, k = split.constants[e].stats;
        const a = width(w), b = width(k);
        const says = a < 0.005 && b < 0.005 ? '–' : a > 1.25 * b ? `the waters${b > 0.005 ? `, ${SFNumber.print(a / b, 2)} ×` : ''}` : b > 1.25 * a ? `the constants${a > 0.005 ? `, ${SFNumber.print(b / a, 2)} ×` : ''}` : 'both alike';
        extra += `<td>${logText(a)}</td><td>${logText(b)}</td><td class="text">${says}</td>`;
        bars += rangeBar(w, axis, 'water') + rangeBar(k, axis, 'constants');
      }
      return `<tr><th scope="row" class="el"><button type="button" class="sf-link" data-on-click="sf:showElement" data-el="${esc(el)}" data-key="el:${esc(el)}" title="${esc(R.plan.elements[e].name)}: its distribution">${esc(el)}</button></th>
        <td class="range" style="--step:${(100 * axis.step / (axis.hi - axis.lo)).toFixed(4)}%">${bars}</td>${figures.map((f) => cell(f, stats, e)).join('')}${extra}<td class="text solids">${solidsCell(R, e)}</td>${anyOver ? `<td${over[e] ? '' : ' class="dim"'}>${percent(over[e])} %</td>` : ''}</tr>`;
    }).join('');
    return `<table class="sf-table sf-summary-table${split ? ' split' : ''}"><thead>${ui.head(columns, view.sort, view.down, 'sf:summarySort')}</thead><tbody>${body}</tbody></table>`;
  }

  /* ---------------------------------------------------------------------
     The chart: the same ranges, upright and large
     --------------------------------------------------------------------- */
  function drawChart(R, figures) {
    const { split } = R;
    const order = orderOf(R, figures);
    const names = order.map((e) => R.summary[e].el);
    const up = ui.shift();
    ui.chart('sfChartSum', (c, forFile) => {
      const box = (stats, colour, name) => {
        const d = order.map((e) => stats[e].stats);
        return [
          { type: 'box', name, x: names, q1: d.map((s) => s.p25 + up), median: d.map((s) => s.p50 + up), q3: d.map((s) => s.p75 + up), lowerfence: d.map((s) => s.p5 + up), upperfence: d.map((s) => s.p95 + up), fillcolor: `${colour}40`, line: { color: colour, width: 1.6 }, whiskerwidth: 0.5, hoverinfo: 'y', offsetgroup: name },
        ];
      };
      return {
        data: split ? [...box(R.summary, c.both, 'as run'), ...box(split.water, c.water, 'the groundwater alone'), ...box(split.constants, c.constants, `the constants alone, in ${esc(split.name)}`)] : box(R.summary, c.run, 'as run'),
        layout: {
          boxmode: split ? 'group' : 'overlay', boxgap: split ? 0.2 : 0.45, boxgroupgap: 0.15, showlegend: !!split, xaxis: { type: 'category', showgrid: false, fixedrange: true },
          yaxis: { title: `log<sub>10</sub> S, ${ui.unitText()}` }, margin: { l: 58, r: 16, t: split || forFile ? 40 : 12, b: 36 },
        },
      };
    }, { label: `The solubility of each element: the boxes are the middle half of the realisations, the whiskers P5 and P95, the line the middle one${split ? '; as run, with the groundwater alone and with the constants alone' : ''}`, name: 'simplefunctions_ranges' });
  }

  function draw() {
    const R = state.result;
    const view = state.view.summary;
    const chart = view.show === 'chart';
    $('sfRunLine').innerHTML = runLine(R);
    $('sfNotes').innerHTML = notesOf(R).map((x) => `<li>${SFChem.prose(x)}</li>`).join('');
    $('sfSumHow').hidden = chart;
    $('sfSumOwnWrap').hidden = view.set !== 'own';
    if (document.activeElement !== $('sfSumOwn')) $('sfSumOwn').value = view.own;
    const figures = figuresOf(R);
    $('sfSumTable').hidden = chart;
    if (chart) drawChart(R, figures);
    else { ui.noChart('sfChartSum'); $('sfSumTable').innerHTML = tableOf(R, figures); }
    const what = chart ? 'The boxes are P25 to P75, the whiskers P5 and P95, the line in the box P50.' : 'The thick part of a range is P25 to P75, the thinner P5 to P95, the line the least to the largest, the mark P50.';
    // Over the chart stands its legend; the table has its colours named here.
    const key = (colour) => (chart ? '' : ui.swatch(ui.colours()[colour]));
    $('sfSumFoot').innerHTML = `${view.as === 'log' || chart ? `log<sub>10</sub> of S in ${ui.unitText()}` : `S in ${ui.unitText()}`}. ${what}${R.split ? ` The split: ${key('both')}as run, ${key('water')}the groundwater alone, with the constants at their nominal values, ${key('constants')}the constants alone, in ${esc(R.split.name)}.` : ''}`;
    $('sfSplit').hidden = !!R.split || !R.cfg.varyTD || R.cfg.draw === 'fixed' || R.waters.length < 2;
  }
  ui.TABS.summary = { draw, needsRun: true };

  /* ---------------------------------------------------------------------
     Files
     --------------------------------------------------------------------- */
  /** The table as it is seen, in full figures. */
  function rowsShown(R) {
    const figures = figuresOf(R);
    const view = state.view.summary;
    const value = (f, d, e) => { const x = f.of(d, e); return view.as === 'log' || f.log ? (f.key === 'sd' ? x : x + ui.shift()) : 10 ** (x + ui.shift()); };
    const unit = view.as === 'log' ? `log10 ${ui.unitText()}` : ui.unitText();
    return [['Element', ...figures.map((f) => `${f.name} (${unit})`), 'P95 - P5 (log units)', 'Controlling solids'],
      ...orderOf(R, figures).map((e) => {
        const { el, stats, counts } = R.summary[e];
        const all = counts.reduce((a, b) => a + b, 0) || 1;
        const solids = counts.map((n, k) => [n, k]).filter(([n]) => n).sort((a, b) => b[0] - a[0]).map(([n, k]) => `${R.plan.elements[e].solids[k].id} ${percent(n / all)} %`).join('; ');
        return [el, ...figures.map((f) => value(f, stats, e)), stats.p95 - stats.p5, solids];
      })];
  }
  function splitRows(R) {
    return [['Element', 'P95 - P5 as run (log units)', 'the groundwater alone', `the constants alone, in ${R.split.name}`, 'P50 as run (log10 mol/kg)', 'the groundwater alone', 'the constants alone'],
      ...R.summary.map((s, e) => {
        const w = R.split.water[e].stats, k = R.split.constants[e].stats, d = s.stats;
        return [s.el, d.p95 - d.p5, w.p95 - w.p5, k.p95 - k.p5, d.p50, w.p50, k.p50];
      })];
  }
  function sheets(R) {
    return [
      { name: 'Settings', rows: ui.settingsRows(R), widths: [30, 80] },
      { name: 'Percentiles', rows: SFResults.percentileRows(R), widths: [10], freezeColumns: 1 },
      { name: 'Solids', rows: SFResults.solidRows(R), widths: [10, 28, 26, 12] },
      ...(R.split ? [{ name: 'Split', rows: splitRows(R), widths: [10, 28, 24, 34, 26, 24, 24] }] : []),
    ];
  }

  registerActions({
    'sf:summarySort': (ev, el) => { ui.nextSort(state.view.summary, el.dataset.sort, el.dataset.sort !== 'el'); ui.saveState(); ui.draw(); },
    'sf:showElement': (ev, el) => { state.el = el.dataset.el; state.view.dist.show = 'one'; ui.writeViews(); ui.showTab('dist'); },
    'sf:ownPercentiles': (ev, el) => {
      const got = readPercentiles(el.value);
      ui.why(el, got ? '' : 'Type percentiles from 0 to 100, parted by commas or semicolons.');
      if (got) { state.view.summary.own = el.value.trim(); ui.saveState(); ui.draw(); }
    },
  });

  const run = () => { if (!state.result) throw new Error('there is no run'); return state.result; };
  ui.atStart(() => ui.exports('summary', [
    { label: 'CSV', hint: 'the table as it is seen', run: () => ui.saveCsv('simplefunctions_summary.csv', rowsShown(run())) },
    { label: 'Excel', hint: 'settings, percentiles, solids', run: () => ui.saveExcel('simplefunctions_summary.xlsx', sheets(run())) },
    { label: 'Copy for a spreadsheet', hint: 'the table as it is seen', run: () => ui.copyRows(rowsShown(run())) },
    ...ui.figures('sfChartSum'),
  ]));
  Object.assign(ui, { readPercentiles, summarySheets: sheets, runLine });
}(window.SFUI));
