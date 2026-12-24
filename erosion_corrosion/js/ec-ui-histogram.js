/* ==========================================================================
   EROSION_CORROSION.HTML: THE FAILURE HISTOGRAM

   Three panels on one time axis: the bars, every canister's failure time
   against [HS⁻] under them, and the sulphide table beside the curves. A
   colour, and an entry of the legend, is one sulphide decade or one canister
   in all three. Under the chart, the groups and the canisters in tables. The
   arithmetic is ECModel.failureHistogram.
   ========================================================================== */
(function (F) {
  'use strict';

  const { $, M, HS, R, state, fmt, fmtYears, count, table } = F;
  const esc = window.kvotEscapeHtml;

  // Dots for the rows of the failure table on the curves: for a table of
  // values short enough that they stand apart, and not too many to draw.
  const MOST_VALUES = 200;
  const MOST_DOTS = 5000;

  const NEUTRAL = { light: '#a39b93', dark: '#7b7269' };
  const neutral = () => NEUTRAL[F.isDark() ? 'dark' : 'light'];

  const { conc, bandLabel, intervalLabel, pctLabel } = F.T;
  const pct = (x) => `${fmt(100 * x, 3)} %`;

  /* ----------------------------------------------------------------------
     The histogram of what is chosen
     ---------------------------------------------------------------------- */

  /** The cuts of the Percentiles choice; see ECModel.percentileSplit. */
  const PCT_PRESETS = { tail: [50, 90, 99, 99.9], upper: [90, 95, 99, 99.9], quintiles: [20, 40, 60, 80], quartiles: [25, 50, 75] };
  const percentilesNow = () => (state.hist.pcts === 'custom' ? HS.percentiles(state.hist.pctText) || [95, 99] : PCT_PRESETS[state.hist.pcts]);

  let last = { key: '', view: null };

  /** The histogram as the controls have it, { h, numbers, many, chosen }: worked out once for the chart, the tables and the files. */
  function view() {
    const { results } = state.run.out;
    const real = F.realOf(state.hist.real, true);
    const key = JSON.stringify([state.run.key, state.hist]);
    if (last.key === key && last.run === state.run) return last.view;
    const chosen = real === 'all' ? results : [results[Number(real)]];
    const h = M.failureHistogram(chosen, { scale: state.hist.scale, bins: state.hist.bins, count: state.hist.count, by: state.hist.by, divisions: Number(state.hist.divisions), percentiles: percentilesNow() });
    last = { key, run: state.run, view: { h, numbers: real === 'all' ? results.map((_, i) => i + 1) : [Number(real) + 1], many: chosen.length > 1, chosen } };
    return last.view;
  }

  /** A canister's name: its hole ID, after its realisation when several are shown. Escaped. */
  const canisterName = (can, v) => `${v.many ? `r${v.numbers[can.real]} · ` : ''}${esc(String(can.id))}`;

  const COUNT_TEXT = { corrected: 'failed canisters, corrected', uncorrected: 'failed canisters', rows: 'rows' };

  /** The colour of the g-th of n sulphide groups, the highest first: the ramp ends at the highest. */
  const sulphideColor = (g, n) => F.ramp(n - 1 - g, n);

  /** The bin widths of the choice, for the axis in use. */
  function binChoices() {
    const tLim = state.run ? state.run.out.results[0].key.tLim : state.kase.params.tFailFilteringLim;
    const of = M.HIST_BINS[state.hist.scale];
    return F.HIST_CHOICES.bins.map((k) => [k, state.hist.scale === 'linear' ? `${fmtYears(tLim / of[k])} years` : `1/${of[k]} decade`]);
  }

  /* ----------------------------------------------------------------------
     The figure
     ---------------------------------------------------------------------- */

  const roomFor = () => $('ecPane-histogram').clientWidth;
  const isWide = () => F.forPaper() || roomFor() >= 640;

  function histogramFigure() {
    const none = F.nothing('the failure times as a histogram');
    if (none) return { empty: none };
    const v = view();
    const { h } = v;
    if (!h.nRows) return { empty: 'No canister fails within the assessment time with these settings.' };
    const wide = isWide();
    const c = { bg: F.ink('--bg-primary'), text: F.ink('--text-primary'), muted: F.ink('--text-muted'), grid: F.ink('--border-color') };
    const hsDesc = v.chosen[0].hs;
    const nHs = hsDesc.length;
    const hsLowest = hsDesc[nHs - 1];
    const log = h.scale === 'log';
    const X = log ? (t) => Math.log10(t) : (t) => t;
    // The sulphide groups the colours stand for, highest first, as cuts on
    // the [HS⁻] axis: the decades, the groups of equal shares or the
    // percentiles, the lowest group taking in everything under it. A group
    // of percentiles that holds no value takes no point (its cut is never met).
    const bySulphide = h.by === 'hs' || h.by === 'hsq' || h.by === 'hsp';
    const hsCuts = h.by === 'hsq' || h.by === 'hsp'
      ? h.intervals.map((iv, i) => ({ lo: i === h.intervals.length - 1 ? 0 : (iv.n ? iv.lo : Infinity) }))
      : h.bands;
    const hsEdges = hsCuts.map((b) => b.lo);
    // The gap between the two lower panels holds the last time label and the first share label.
    const main = wide ? [0, 0.75] : [0, 0.68];
    const side = wide ? [0.82, 1] : [0.78, 1];
    const lim = h.tLim.toLocaleString('en');
    const countText = COUNT_TEXT[h.count];
    const traces = [];

    // Each group: its colour, its entry in the legend, and the label and
    // heading its curves, dots and bars show on hover. The curves and dots of
    // a colour join its legend group. An entry gives the colour's share of
    // the bars, which is what the eye compares the legend with; what lies
    // behind the colour -- the share of the sulphide values in a decade, the
    // share that fails a canister -- is in the tables under the chart and on
    // hover, where it cannot be taken for a part of the bars.
    const share = (g) => pct(g.total / h.total);
    const styles = h.groups.map((g, gi) => {
      if (g.kind === 'band' || g.kind === 'interval') {
        const label = g.kind === 'band' ? bandLabel(g.band) : intervalLabel(g.interval);
        const n = g.kind === 'band' ? g.band.n : g.interval.n;
        return { color: sulphideColor(gi, hsCuts.length), label, head: `${label}, which holds ${pct(n / nHs)} of the values`, name: `${label}: ${share(g)}` };
      }
      if (g.kind === 'percentile') {
        // Its percentiles and share, and under them, smaller, the [HS⁻] they
        // hold: the colour stands for the place in the table, not the value.
        const iv = g.interval;
        const range = iv.n ? intervalLabel(iv) : 'no values';
        const label = `${pctLabel(iv)} (${range})`;
        return { color: sulphideColor(gi, hsCuts.length), label, head: `${pctLabel(iv)}, ${range}, which holds ${pct(iv.n / nHs)} of the values`,
          name: `${pctLabel(iv)}: ${share(g)}<br><span style="font-size:10px;color:${c.muted}">${range}</span>` };
      }
      if (g.kind === 'canister') {
        const label = canisterName(g.canister, v);
        return { color: F.color(gi), label, head: `${label}, which fails for ${pct(g.canister.share)} of the values`, name: `${label}: ${share(g)}` };
      }
      if (g.kind === 'other') {
        const label = `${g.canisters} other canisters`;
        return { color: neutral(), label, head: label, name: `${label}: ${share(g)}` };
      }
      return { color: F.color(0), label: 'all canisters', head: 'all canisters', name: 'all canisters' };
    });
    const legendTitle = h.count === 'rows' ? 'Share of the rows' : 'Share of the failures';
    const groupOfCanister = new Map();
    if (h.by === 'canister') {
      h.canisters.forEach((can) => {
        const gi = h.groups.findIndex((g) => g.kind === 'canister' && g.canister.key === can.key);
        groupOfCanister.set(can.key, gi >= 0 ? gi : h.groups.length - 1);
      });
    }
    // A legend whenever the colours stand for something, also when there is
    // one of them: it names the sulphide range or the canister.
    const showLegend = h.by !== 'none';

    // ---- the bars
    const nb = h.edges.length - 1;
    const centres = [];
    const widths = [];
    const binText = [];
    for (let j = 0; j < nb; j++) {
      const a = h.edges[j];
      const b = h.edges[j + 1];
      centres.push((X(a) + X(b)) / 2);
      widths.push(X(b) - X(a));
      binText.push(`${fmtYears(a)} to ${fmtYears(b)} years`);
    }
    // The first group on top of the stacks: the highest decade, or the
    // canister with the largest part, as it is first in the legend, at the
    // top of the curves' [HS⁻] axis and in the tables. Plotly stacks in the
    // order of the traces, so they go in last first, and legendrank puts
    // the legend back in the order of the groups.
    h.groups.slice().reverse().forEach((g) => {
      const gi = h.groups.indexOf(g);
      if (g.kind === 'percentile' && !g.interval.n) return;
      traces.push({
        type: 'bar', xaxis: 'x', yaxis: 'y2', x: centres, width: widths, y: Array.from(g.values, (x) => (x > 0 ? x : null)),
        name: styles[gi].name, legendgroup: g.key, legendrank: gi, showlegend: showLegend, marker: { color: styles[gi].color, line: { color: c.bg, width: 1 } },
        customdata: Array.from(g.values, (x, j) => `${showLegend ? `${styles[gi].head}<br>` : ''}${binText[j]}: ${fmt(x)} ${countText}`), hovertemplate: '%{customdata}<extra></extra>',
      });
    });

    // ---- the curves, one per canister, split at the decades in 'hs'
    const nGroups = h.groups.length;
    const lines = Array.from({ length: nGroups }, () => ({ x: [], y: [], text: [] }));
    for (const can of h.canisters) {
      const curve = M.failureCurve(can, hsDesc[0], Math.max(can.hsMin, hsLowest), 40, hsEdges);
      const about = `${canisterName(can, v)} fails in time for ${pct(can.share)} of the values (${can.rows.toLocaleString('en')} of ${nHs.toLocaleString('en')})`;
      const put = (gi, from, to) => {
        const l = lines[gi];
        if (l.x.length) { l.x.push(null); l.y.push(null); l.text.push(null); }
        for (let j = from; j <= to; j++) {
          l.x.push(X(curve.t[j]));
          l.y.push(Math.log10(curve.hs[j]));
          l.text.push(`${about}<br>at ${fmt(curve.hs[j], 3)} M it fails at ${fmtYears(curve.t[j])} years`);
        }
      };
      if (bySulphide) {
        // The points of one group are consecutive, the curve running down in
        // [HS⁻], and the groups' edges are among them: a group's stretch ends
        // on the edge, where the next one starts, so the curve is unbroken.
        let from = 0;
        let band = M.bandIndex(hsCuts, curve.hs[0]);
        for (let j = 1; j < curve.hs.length; j++) {
          const next = M.bandIndex(hsCuts, curve.hs[j]);
          if (next === band) continue;
          put(band, from, j - 1);
          from = j - 1;
          band = next;
        }
        put(band, from, curve.hs.length - 1);
      } else put(h.by === 'canister' ? groupOfCanister.get(can.key) : 0, 0, curve.hs.length - 1);
    }
    const inGroup = (gi) => ({ name: styles[gi].label, legendgroup: h.groups[gi].key, legendrank: gi, showlegend: false, hovertemplate: '%{text}<extra></extra>' });
    lines.forEach((l, gi) => {
      if (l.x.length) traces.push({ type: 'scatter', mode: 'lines', xaxis: 'x', yaxis: 'y', x: l.x, y: l.y, text: l.text, connectgaps: false, line: { color: styles[gi].color, width: 1.5, simplify: false }, ...inGroup(gi) });
    });

    // ---- dots for the rows, on the curves
    const dot = (gi) => ({ color: styles[gi].color, size: 8, line: { color: c.bg, width: 1.5 } });
    if (nHs <= MOST_VALUES && h.nRows <= MOST_DOTS) {
      const byKey = new Map(h.canisters.map((can) => [can.key, can]));
      const dots = Array.from({ length: nGroups }, () => ({ x: [], y: [], text: [] }));
      v.chosen.forEach((r, ri) => {
        for (const f of r.failures) {
          const can = byKey.get(`${ri}:${f.hole}`);
          const gi = bySulphide ? M.bandIndex(hsCuts, f.hs) : (h.by === 'canister' ? groupOfCanister.get(can.key) : 0);
          dots[gi].x.push(X(f.tFail));
          dots[gi].y.push(Math.log10(f.hs));
          dots[gi].text.push(`${canisterName(can, v)}: row of value ${f.hsIndex} of ${nHs}, ${fmt(f.hs, 4)} M<br>fails at ${fmtYears(f.tFail)} years`);
        }
      });
      dots.forEach((d, gi) => { if (d.x.length) traces.push({ type: 'scatter', mode: 'markers', xaxis: 'x', yaxis: 'y', x: d.x, y: d.y, text: d.text, marker: dot(gi), ...inGroup(gi) }); });
    }

    // ---- beside the curves, the sulphide table: the share of its values at
    // or above each concentration. A canister's dot sits where its curve
    // meets the assessment time, at its HSmin: the share there is its chance
    // of failing in time.
    const ex = M.hsExceedance(hsDesc);
    traces.push({
      type: 'scatter', mode: 'lines', xaxis: 'x2', yaxis: 'y', x: ex.share.map((s) => 100 * s), y: ex.hs.map((x) => Math.log10(x)),
      text: ex.share.map((s, j) => `${pct(s)} of the values at or above ${fmt(ex.hs[j], 3)} M`), name: 'sulphide values', legendgroup: 'hs-table', showlegend: false,
      line: { color: neutral(), width: 2, shape: 'vh', simplify: false }, hovertemplate: '%{text}<extra></extra>',
    });
    const feet = Array.from({ length: nGroups }, () => ({ x: [], y: [], text: [] }));
    for (const can of h.canisters) {
      // Its colour is that of the lowest value that fails it, the last row of the canister.
      const gi = bySulphide ? M.bandIndex(hsCuts, hsDesc[can.rows - 1]) : (h.by === 'canister' ? groupOfCanister.get(can.key) : 0);
      feet[gi].x.push(100 * can.share);
      feet[gi].y.push(Math.log10(Math.max(can.hsMin, hsLowest)));
      feet[gi].text.push(`${canisterName(can, v)} fails in time for [HS⁻] above ${fmt(can.hsMin, 3)} M:<br>${pct(can.share)} of the values (${can.rows.toLocaleString('en')} of ${nHs.toLocaleString('en')})`);
    }
    feet.forEach((d, gi) => { if (d.x.length) traces.push({ type: 'scatter', mode: 'markers', xaxis: 'x2', yaxis: 'y', x: d.x, y: d.y, text: d.text, marker: dot(gi), ...inGroup(gi) }); });

    // ---- axes and words
    const tLo = h.edges[0];
    const xLo = X(tLo);
    const xHi = X(h.tLim);
    const yLo = Math.log10(hsLowest) - 0.1;
    const yHi = Math.log10(hsDesc[0]) + 0.1;
    const sLo = Math.log10(100 * ex.share[0]) - 0.15;
    // Every decade of the share, or on a narrow chart every second one down from 100 %.
    const shareTicks = [100, 10, 1, 0.1, 0.01, 0.001, 0.0001].filter((x, i) => Math.log10(x) >= sLo && (wide || i % 2 === 0));
    const over = v.many ? `, mean over ${v.chosen.length} realisations` : '';
    const sum = {
      corrected: `The bars add up to ${fmt(h.total, 4)}, the corrected mean at ${lim} years${over}`,
      uncorrected: `The bars add up to ${fmt(h.total, 4)}, the mean number of failed canisters at ${lim} years${over}`,
      rows: `The bars count the ${fmt(h.total)} rows of the failure table`,
    }[h.count];
    const note = (x, y, text, extra) => ({ x, y, xref: 'paper', yref: 'paper', text, showarrow: false, xanchor: 'left', yanchor: 'bottom', yshift: 4, font: { size: 12, color: c.text }, ...extra });
    // A narrow chart keeps the titles short, and the axis titles name the side panel.
    const annotations = wide ? [
      note(0, 1, sum),
      note(0, 0.5, `Failure time against [HS⁻]: ${count(h.canisters.length, 'canister')}`),
      note(side[0], 0.5, '[HS⁻] values'),
      { x: xHi, y: 0.5, xref: 'x', yref: 'paper', text: 'assessment time', showarrow: false, xanchor: 'right', yanchor: 'bottom', xshift: -3, yshift: 4, font: { size: 11, color: c.muted } },
    ] : [
      note(0, 1, `The bars add up to ${fmt(h.total)}`),
      note(0, 0.5, 'Failure time against [HS⁻]'),
    ];
    const fixed = (vals, texts) => ({ tickmode: 'array', tickvals: vals, ticktext: texts });
    const extra = {
      margin: { l: wide ? 70 : 58, r: 12, t: 30, b: wide ? 52 : 110 }, barmode: 'stack', bargap: 0, hovermode: 'closest', showlegend: showLegend, annotations,
      legend: wide
        ? { x: side[0], xanchor: 'left', y: 1, yanchor: 'top', orientation: 'v', font: { size: 11 }, tracegroupgap: 3, bgcolor: 'rgba(0,0,0,0)', title: { text: legendTitle, side: 'top', font: { size: 11, color: c.muted } } }
        : { x: 0, xanchor: 'left', y: -0.09, yanchor: 'top', orientation: 'h', font: { size: 11 }, tracegroupgap: 3, title: { text: legendTitle, side: 'top', font: { size: 11, color: c.muted } } },
      yaxis2: F.axis(countText, false, null, { domain: [0.6, 1], anchor: 'x', rangemode: 'tozero' }),
      xaxis2: F.axis(wide ? 'share at or above (%)' : '% at or above', false, null, { domain: side, anchor: 'y', type: 'log', autorange: false, range: [sLo, 2.05], ...fixed(shareTicks, shareTicks.map((x) => x.toLocaleString('en', { maximumFractionDigits: 4 }))) }),
      shapes: [{ type: 'line', xref: 'x', yref: 'paper', x0: xHi, x1: xHi, y0: 0, y1: 1, line: { color: c.muted, width: 1, dash: 'dot' } }],
    };
    const xr = [xLo, xHi + 0.03 * (xHi - xLo)];
    const layout = F.layout({
      x: F.axis('failure time (years)', log ? 'tens' : false, xr, { domain: main, anchor: 'y', automargin: false, ...(log ? {} : { tickformat: ',d' }) }),
      y: F.axis('[HS⁻] (mol/L)', 'tens', [yLo, yHi], { domain: [0, 0.5], anchor: 'x' }),
      keep: `h|${h.scale}`, extra,
    });
    return { traces, layout, own: ['xaxis2'], tens: log ? ['xaxis', 'yaxis'] : ['yaxis'] };
  }

  /** One group of the legend alone, or all of them again when it is alone already: the sulphide table stays, which has no entry to press. */
  function isolate(ev) {
    const box = $('ecChartHist');
    const group = box.data[ev.curveNumber].legendgroup;
    const kept = (t) => t.legendgroup === 'hs-table';
    const mine = (t) => t.legendgroup === group;
    const alone = box.data.every((t) => kept(t) || (mine(t) ? t.visible !== 'legendonly' : t.visible === 'legendonly'));
    window.Plotly.restyle(box, { visible: box.data.map((t) => (kept(t) || alone || mine(t) ? true : 'legendonly')) });
    return false;
  }

  /* ----------------------------------------------------------------------
     The tables under it
     ---------------------------------------------------------------------- */

  /** Chart markup, which has nothing in it but numbers and <sup>, as an element. */
  function words(markup) { const e = document.createElement('span'); e.innerHTML = markup; return e; }

  /**
   * The sulphide values in groups, highest first: how much of the table each
   * group holds beside how much of the failures its values give -- the part
   * of the distribution the failures come from, in numbers. The groups are
   * the decades, or with Colour by set to equal shares those groups, and
   * then the values under them, which fail no canister.
   */
  function drawGroups(v) {
    const { h } = v;
    const equal = h.by === 'hsq';
    const byPct = h.by === 'hsp';
    const groups = equal || byPct
      ? h.intervals.map((iv, i) => ({ label: iv.n ? intervalLabel(iv) : 'no values', n: iv.n, st: h.intervalStats[i], pct: byPct ? pctLabel(iv) : null }))
      : h.bands.map((b, i) => ({ label: bandLabel(b), n: b.n, st: h.bandStats[i], pct: null }));
    const nHs = h.bands.reduce((s, b) => s + b.n, 0);
    const coloured = h.by === 'hs' || equal || byPct;
    const corrected = groups.reduce((s, g) => s + g.st.corrected, 0);
    const row = (color, g) => {
      const name = F.el('span', { class: 'ec-key' }, coloured ? (color ? F.keyFill(color) : F.el('span', { class: 'ec-key-fill' })) : null, words(byPct ? g.pct || '' : g.label));
      return [name, ...(byPct ? [words(g.label)] : []), fmt(g.n), pct(g.n / nHs), pct(g.st.corrected / corrected), fmt(g.st.corrected, 4), fmt(g.st.rows), fmt(g.st.canisters)];
    };
    const rows = groups.map((g, i) => row(coloured && g.n ? sulphideColor(i, groups.length) : '', g));
    if (equal && h.below && h.below.n) rows.push(row('', { label: `below ${conc(h.intervals[h.intervals.length - 1].lo)} M, failing no canister`, n: h.below.n, st: { corrected: 0, rows: 0, canisters: 0 } }));
    rows.push({ cls: 'total', cells: ['All', ...(byPct ? [''] : []), fmt(nHs), '100 %', '100 %', fmt(corrected, 4), fmt(h.nRows), fmt(h.canisters.length)] });
    $('ecDecadeTable').replaceChildren(table([...(byPct ? ['Percentiles'] : []), '[HS⁻]', 'values', 'share of the values', 'share of the failures', 'failed, corrected', 'rows', 'canisters'], rows, { caption: 'The sulphide values behind the failures', text: byPct ? [0, 1] : [0] }));

    let note = 'The share of the sulphide values in each decade, beside the share of the failures they give.';
    if (equal) {
      const k = h.divisions;
      const got = h.intervals.length;
      note = got === k
        ? `The values that fail a canister, in ${k} groups of about ${pct(1 / k)} of the failures each, and the values under them, which fail none.`
        : `The values that fail a canister, in ${count(got, 'group')}, not ${k}: a group cannot split a sulphide value, and single values give more than ${pct(1 / k)} of the failures. The shares are those of the groups as made.`;
    } else if (byPct) {
      const cuts = h.intervals.slice(0, -1).map((iv) => iv.pLo).reverse();
      note = `The sulphide values cut at their ${cuts.join(', ')} percentiles, a value’s percentile being the share of the table below it: the share of the values in each group, beside the share of the failures they give.`;
      const empty = h.intervals.filter((iv) => !iv.n).length;
      if (empty) note += ` ${empty} of the groups hold${empty === 1 ? 's' : ''} no value: with ${fmt(nHs)} values the highest lies at P${fmt(100 * (nHs - 1) / nHs, 3)}, and the table cannot fill groups narrower than one value.`;
    }
    $('ecDecadeHead').textContent = equal ? 'The sulphide in equal shares of the failures' : byPct ? 'The sulphide by percentiles' : 'The sulphide by decade';
    $('ecDecadeNote').textContent = note;
  }

  const CANISTER_COLUMNS = [
    { key: 'real', label: 'Real.', f: (x) => `r${x}`, many: true, about: 'Realisation' },
    { key: 'id', label: 'ID', f: String, text: true },
    { key: 'share', label: 'Share of [HS⁻] values', f: pct },
    { key: 'corrected', label: 'Failed, corrected', f: (x) => fmt(x, 4) },
    { key: 'rows', label: 'Rows', f: fmt },
    { key: 'earliest', label: 'Earliest failure', unit: 'yr', f: fmtYears },
    { key: 'latest', label: 'Latest failure', unit: 'yr', f: fmtYears },
    { key: 'hsMin', label: 'HSmin', unit: 'M', f: (x) => fmt(x, 3) },
    { key: 'tAdv', label: 'tAdv', unit: 'yr', f: fmtYears },
    { key: 'qeq', label: 'Qeq', unit: 'm³/yr', f: (x) => fmt(x, 4) },
    { key: 'edge', label: 'Edge', f: (x) => (x ? 'yes' : '') },
  ];

  let shown = F.FIRST;
  let of = '';

  /** The canisters behind the bars, one row each, sorted as asked. */
  function canisterRows(v) {
    const { key, asc } = state.sort.canisters;
    return R.sorted(v.h.canisters.map((can) => ({ ...can, real: v.numbers[can.real] })), key, asc);
  }

  function drawCanisters(v) {
    const { h } = v;
    const colors = new Map();
    if (h.by === 'canister') h.groups.forEach((g, gi) => { if (g.kind === 'canister') colors.set(g.canister.key, F.color(gi)); });
    const cols = CANISTER_COLUMNS.filter((c) => !c.many || v.many);
    const all = canisterRows(v);
    const as = JSON.stringify([state.run.key, state.hist, state.sort.canisters]);
    if (as !== of) { of = as; shown = F.FIRST; }
    const totals = { corrected: h.canisters.reduce((s, can) => s + can.corrected, 0), rows: h.canisters.reduce((s, can) => s + can.rows, 0) };
    const box = $('ecCanisterTable');
    F.grid(box, {
      columns: cols, rows: all.slice(0, shown), sort: state.sort.canisters, again: () => { F.save(); drawCanisters(v); }, caption: 'The canisters that fail, one row each',
      swatch: h.by === 'canister' ? (r) => colors.get(r.key) || '' : null, press: (r) => F.lookAt(r.real - 1, r.id),
      foot: cols.map((c, i) => (i === 0 ? count(h.canisters.length, 'canister') : c.key in totals ? c.f(totals[c.key]) : '')),
    });
    const more = F.el('div', { class: 'ec-more' });
    F.moreLine(more, all, shown, () => { shown += F.MORE; drawCanisters(v); });
    if (!more.hidden) box.append(more);
    $('ecCanisterNote').textContent = `One row for each canister that fails before ${h.tLim.toLocaleString('en')} years, however many sulphide values fail it: ${count(h.canisters.length, 'canister')}, ${count(h.nRows, 'row')} of the failure table${v.many ? ` of ${v.chosen.length} realisations` : ''}.`;
  }

  /* ----------------------------------------------------------------------
     The tab
     ---------------------------------------------------------------------- */

  let wasWide = null;

  function drawHistogram() {
    const h = state.hist;
    for (const c of document.querySelectorAll('[data-hist]')) if (c.dataset.hist !== 'bins' && c.dataset.hist !== 'real') c.value = h[c.dataset.hist];
    F.fillSelect($('ecHistBins'), binChoices(), h.bins);
    $('ecHistLog').checked = h.scale === 'log';
    $('ecHistDiv').hidden = h.by !== 'hsq';
    $('ecHistPctBox').hidden = h.by !== 'hsp';
    $('ecHistPctTextBox').hidden = h.by !== 'hsp' || h.pcts !== 'custom';
    F.putField($('ecHistPctText'), h.pctText);
    if (state.run) F.realChoice($('ecHistReal'), F.realOf(h.real, true), h.count === 'rows' ? 'all of them together' : 'all, the mean over them');
    wasWide = isWide();
    const figure = histogramFigure();
    const some = !figure.empty;
    $('ecHistTables').hidden = !some;
    if (some) { drawGroups(view()); drawCanisters(view()); }
    F.show('ecChartHist', figure, { plotly_legenddoubleclick: isolate });
  }

  // the chart is laid out otherwise where there is less room for it
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => requestAnimationFrame(() => { if (state.tab === 'histogram' && state.run && wasWide !== null && !F.forPaper() && isWide() !== wasWide) drawHistogram(); })).observe($('ecPane-histogram'));

  /** The percentiles typed under "cut at". */
  function histPct(input) {
    if (!F.taken(input, HS.percentiles(input.value) ? '' : 'One to four percentiles between 0 and 100, such as 95 99')) return;
    state.hist.pctText = input.value.trim();
    F.save();
    F.draw();
  }

  /** The bins, for a file: their edges and a column for each colour. */
  function histogramTable() {
    const v = view();
    const { h } = v;
    const name = (g) => {
      if (g.kind === 'band') return `[HS-] ${bandLabel(g.band, true)}`;
      if (g.kind === 'interval') return `[HS-] ${intervalLabel(g.interval, true)}`;
      if (g.kind === 'percentile') return `[HS-] P${g.interval.pLo} to P${g.interval.pHi} (${g.interval.n ? intervalLabel(g.interval, true) : 'no values'})`;
      if (g.kind === 'canister') return `${v.many ? `r${v.numbers[g.canister.real]} ` : ''}canister ${g.canister.id}`;
      if (g.kind === 'other') return `other canisters (${g.canisters})`;
      return 'all canisters';
    };
    const rows = [['From (yr)', 'To (yr)', ...h.groups.map(name), `Total (${COUNT_TEXT[h.count]})`]];
    for (let j = 0; j < h.edges.length - 1; j++) {
      const vals = h.groups.map((g) => g.values[j]);
      rows.push([h.edges[j], h.edges[j + 1], ...vals, vals.reduce((s, x) => s + x, 0)]);
    }
    return rows;
  }

  /** The canisters, for a file, sorted as they are shown. */
  const canisterTable = () => [['Realisation', 'ID', 'Rows', 'Share', 'FailedCorrected', 'EarliestFailure', 'LatestFailure', 'HSmin', 'tAdv', 'Qeq', 'Edge'],
    ...canisterRows(view()).map((r) => [r.real, r.id, r.rows, r.share, r.corrected, r.earliest, r.latest, r.hsMin, r.tAdv, r.qeq, r.edge ? 1 : 0])];
  const histogramHas = () => !!state.run && view().h.nRows > 0;

  Object.assign(F, { drawHistogram, histogramFigure, histogramView: view, histPct, histogramTable, canisterTable, histogramHas, percentilesNow, neutral });
}(window.EC));
