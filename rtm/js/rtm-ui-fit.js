/* ==========================================================================
   RTM.HTML, THE PAGE: THE FIT TAB

   The Fit tab: its settings, the fit asked of the worker, what came back in
   numbers and drawn, and the fitted values written into the text.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // rtm-ui-core.js
    $, Plotly, esc, redraw, ownNumber, state, TABS, CHARTS, saveState, request, infoRefresh, setStatus, setProgress, fmtTime, fmtNumber,
    fit4, typedNumber, timeTitle, showT,
    // rtm-ui-solver.js
    solverPayload,
    // rtm-ui-charts.js
    labelOf, axisLabelOf, axisOf, quantityPending, quantitySeries, fetchQuantities, besideRun, runHas, runQuantity,
    PLOT_CONFIG, themeColors, baseLayout, stretchOf, unheldNote,
    // rtm-ui-diagrams.js
    dgLabel,
    // rtm-ui-sweeps.js
    tuneOptions, tuneChoices, nextChoice, swVary, swVaryLabel, swCurrent,
  } = ui;

  /* ---------------------------------------------------------------------
     Fit: the numbers moved until the run is as near as it can be to what
     <DATA> measured, as PhreePlot's and Gibbs Studio's fits do

     The worker (rtmFit in rtm-worker.js) runs the text with the numbers put
     in (RtmModel.withValue) and moves them by Levenberg and Marquardt; back
     come the best numbers, their standard errors and correlations, each
     point's residual and the best run where it was measured.
     --------------------------------------------------------------------- */
  state.fitResult = null;
  let fitTableNow = null;
  TABS.fit = { show: () => { renderFit(); renderFitResult(); drawFit(); } };
  CHARTS.fit = { plot: 'rtmChartFit', note: 'rtmFitNote', name: 'fit', table: () => fitTableNow };
  state.fitBusy = false;
  const FIT_MAX = 4;

  /** The columns <DATA> measures, in the order its tables give them. */
  function fitColumns() {
    const data = (state.compiled && state.compiled.data) || [];
    return [...new Set(data.flatMap((tab) => tab.columns.filter((c) => !/^sd\(.+\)$/.test(c))))];
  }

  function renderFit() {
    const f = state.fit;
    const groups = tuneChoices();
    const all = groups.flatMap((g) => g.items.map((it) => it.value));
    const first = all.find((v) => v.startsWith('parameter:')) || all.find((v) => v.startsWith('rate:'))
      || all.find((v) => v.startsWith('logK:')) || all[0] || '';
    if (!f.params.length) f.params.push({ what: first, start: '' });
    for (const p of f.params) {
      // With no model to say what it has, what is chosen stays.
      if (all.length && !all.includes(p.what)) { p.what = first; p.start = ''; }
      if (p.start === '' && p.what) { const c = swCurrent(p.what); if (c !== null) p.start = fmtNumber(c); }
    }
    const opts = (chosen) => tuneOptions(groups, chosen);
    redraw($('rtmFitParams'), f.params.map((p, i) => `<span class="rtm-fit-row">${i ? 'and' : 'Fit'} `
      + `<select data-row="${i}" data-of="${ownNumber(p)}" aria-label="what to fit" data-on-change="rtm:fitSettings">${opts(p.what)}</select> from `
      + `<input type="text" class="rtm-dg-num" data-row="${i}" aria-label="where to start" value="${esc(p.start)}" data-on-change="rtm:fitSettings">`
      + `${f.params.length > 1 ? ` <button type="button" class="rtm-btn secondary small rtm-fit-x" data-row="${i}" `
        + 'data-on-click="rtm:fitRemove" aria-label="Leave it out">×</button>' : ''}</span>`).join(''));
    $('rtmFitAdd').hidden = f.params.length >= FIT_MAX;
    const cols = fitColumns();
    redraw($('rtmFitCols'), cols.map((c) => `<label><input type="checkbox" value="${esc(c)}"${f.off.includes(c) ? '' : ' checked'} `
      + `data-on-change="rtm:fitSettings">${esc(labelOf(c))}</label>`).join(''));
    $('rtmFitColsWrap').hidden = !cols.length;
    $('rtmFitGo').disabled = state.fitBusy || !cols.length;
  }

  /** The rows and ticks into state.fit; a choice changed starts from the value the text gives it. */
  function readFit() {
    const f = state.fit;
    document.querySelectorAll('#rtmFitParams select').forEach((sel) => {
      const p = f.params[Number(sel.dataset.row)];
      if (!p) return;
      const input = document.querySelector(`#rtmFitParams input[data-row="${sel.dataset.row}"]`);
      if (sel.value !== p.what) {
        p.what = sel.value;
        const c = swCurrent(p.what);
        p.start = c !== null ? fmtNumber(c) : '';
      } else p.start = input.value.trim();
    });
    const cols = [...document.querySelectorAll('#rtmFitCols input')];
    if (cols.length) f.off = cols.filter((el) => !el.checked).map((el) => el.value);
  }

  async function fitGo() {
    if (state.fitBusy || state.running) return;
    if (!state.compiled) { setStatus('The model does not compile: there is nothing to fit.', 'error'); return; }
    const f = state.fit;
    const params = f.params.map((p) => ({ ...swVary(p.what), start: typedNumber(p.start) }));
    if (params.some((p) => !p.kind)) { setStatus('Choose what to fit.', 'error'); return; }
    if (new Set(f.params.map((p) => p.what)).size < params.length) { setStatus('The same number is named twice: name each once.', 'error'); return; }
    const bad = params.find((p) => !Number.isFinite(p.start) || p.start === null);
    if (bad || f.params.some((p) => p.start === '')) {
      setStatus(`${swVaryLabel(bad || params[0])}: give it a number to start from.`, 'error');
      return;
    }
    const columns = fitColumns().filter((c) => !f.off.includes(c));
    if (!columns.length) { setStatus('Tick a column of <DATA> to fit to.', 'error'); return; }
    let solver;
    try { solver = solverPayload(); } catch (e) { setStatus(e.message, 'error'); return; }
    state.fitBusy = true;
    state.running = true;
    $('rtmRun').disabled = true;
    $('rtmStop').disabled = false;
    $('rtmFitGo').disabled = true;
    setProgress(0);
    setStatus('Fitting…');
    try {
      const reply = await request({ type: 'fit', text: state.text, solver, params, columns }, (p) => {
        setProgress(p.frac);
        setStatus(`Fitting: ${p.runs.toLocaleString()} runs, the misfit ${p.ssr.toPrecision(4)} after ${p.iteration} `
          + `step${p.iteration === 1 ? '' : 's'}…`);
      });
      // After the first fit the run at the fitted numbers, the run against what was measured, before and after, a choice
      // away; after another whatever was being looked at.
      const first = !state.fitResult;
      state.fitResult = reply;
      renderFitShow();
      if (first) $('rtmFitShow').value = 'data';
      setProgress(null);
      // The fit's runs whose amounts part from what is shown: the one furthest by the numbers it was run at.
      const uh = reply.unheld;
      const unheld = uh ? unheldNote(uh.worst, { off: uh.off, of: uh.of, among: uh.fitted ? ', the fitted run among them' : '',
        lead: uh.off === uh.of ? `In all ${uh.of.toLocaleString()} runs the fit made`
          : `In ${uh.off.toLocaleString()} of the ${uh.of.toLocaleString()} runs the fit made`,
        runName: `the run at ${reply.params.map((p, i) => `${swVaryLabel(p)} = ${fmtNumber(uh.worst.values[i])}`).join(', ')}` })
        : '';
      setStatus(`Fitted in ${reply.seconds.toFixed(2)} s, ${reply.runs} runs: ${reply.why}. The misfit went from `
        + `${reply.ssr0.toPrecision(4)} to ${reply.ssr.toPrecision(4)}.${unheld}`, unheld ? 'warn' : 'ok');
      renderFitResult();
      drawFit();
      ui.renderUn();
    } catch (e) {
      setProgress(null);
      setStatus(`The fit could not be made: ${e.message}`, 'error');
    } finally {
      state.fitBusy = false;
      state.running = false;
      $('rtmRun').disabled = false;
      $('rtmStop').disabled = true;
      $('rtmFitGo').disabled = false;
    }
  }

  /**
   * What the fit came to, as a table: each number from where it started to
   * where it ended, its standard error and a range of about 95 % -- times and
   * over 10 to the 1.96 standard errors for one fitted in its logarithm, plus
   * and minus 1.96 of them for a log K -- then the misfit and, for two or
   * more, their correlations.
   */
  function renderFitResult() {
    const box = $('rtmFitResult');
    const r = state.fitResult;
    box.hidden = !r;
    renderFitShow();
    if (!r) return;
    const rows = r.params.map((p) => {
      const se = p.se;
      let err = 'not determined';
      let range = '';
      if (se !== null && Number.isFinite(se)) {
        if (p.logged) {
          const fac = 10 ** se;
          err = `× or ÷ ${fac.toPrecision(4)}`;
          range = `${fit4(p.value / 10 ** (1.96 * se))} to ${fit4(p.value * 10 ** (1.96 * se))}`;
        } else {
          err = `± ${fit4(se)}`;
          range = `${fit4(p.value - 1.96 * se)} to ${fit4(p.value + 1.96 * se)}`;
        }
      }
      return `<tr><td>${esc(swVaryLabel(p))}</td><td>${esc(fit4(p.start))}</td><td><strong>${esc(fit4(p.value))}</strong></td>`
        + `<td>${esc(err)}</td><td>${esc(range)}</td></tr>`;
    }).join('');
    const corr = r.corr && r.params.length > 1
      ? `<p>Correlations: ${r.params.flatMap((p, a) => r.params.slice(a + 1).map((q, b) => `${esc(swVaryLabel(p))} with `
        + `${esc(swVaryLabel(q))} ${r.corr[a][a + 1 + b].toFixed(3)}`)).join('; ')}.</p>` : '';
    const runs = `in ${r.runs} runs, ${esc(r.why)}${r.skipped ? `; ${r.skipped} amount${r.skipped === 1 ? '' : 's'} at or below zero left out` : ''}`;
    /*
      Weighted, each residual over the standard deviation <DATA> gives it: the
      misfit is chi-square on n - np degrees of freedom, near 1 a degree where
      the model and the deviations both hold, and the standard errors are the
      deviations' own. Unweighted, the residuals' scatter stands in for them.
    */
    const misfit = r.weighted
      ? `<p>The misfit, each residual over its standard deviation: χ² ${r.chi2.toPrecision(4)} on ${r.dof} degree${r.dof === 1 ? '' : 's'} `
        + `of freedom (${r.n} point${r.n === 1 ? '' : 's'}, ${r.np} number${r.np === 1 ? '' : 's'})`
        + `${r.dof > 0 ? `, ${(r.chi2 / r.dof).toPrecision(3)} a degree; a χ² this large or larger by the deviations alone has a chance of `
          + `${r.pChi2 < 1e-4 ? r.pChi2.toExponential(1) : r.pChi2.toFixed(3)}` : ''}. From ${r.ssr0.toPrecision(4)} to `
        + `${r.chi2.toPrecision(4)} ${runs}. The standard errors are the standard deviations' own, not the residuals' scatter.</p>`
      : `<p>The misfit: the residuals' standard deviation ${r.sd !== null ? r.sd.toPrecision(3) : 'not known (as many numbers as points)'}`
        + ` over ${r.n} point${r.n === 1 ? '' : 's'} and ${r.np} number${r.np === 1 ? '' : 's'}; the sum of their squares from `
        + `${r.ssr0.toPrecision(4)} to ${r.ssr.toPrecision(4)} ${runs}.</p>`;
    box.innerHTML = '<table><thead><tr><th>Fitted</th><th>from</th><th>to</th><th>standard error</th><th>about 95 %</th></tr></thead>'
      + `<tbody>${rows}</tbody></table>${misfit}${corr}`;
  }

  /** A fitted point's place, for a legend or a hover: the column, and its cell and time or its distance and time. */
  const fitWhere = (p) => {
    const stride = (state.compiled && state.compiled.stride) || 1;
    // A table's own water, Zn+2 = 1e-4: the species it starts as the table says; and the pH it holds, pH = 6.5.
    if (p.kind === 'speciation') {
      const own = [...(p.water || []).map(([nm, v]) => `${nm} = ${fmtNumber(v)}`),
        ...(p.pH !== null && p.pH !== undefined ? [`pH = ${fmtNumber(p.pH)}`] : [])];
      return `the water of cell ${Math.floor(p.cell / stride)}${own.length ? `, ${own.join(', ')}` : ''}`;
    }
    if (p.kind === 'depth') return `the rock behind cell ${Math.floor(p.cell / stride)} at ${fmtTime(p.t)}`;
    return p.kind === 'time' ? `cell ${Math.floor(p.cell / stride)}${p.cell % stride ? `, rock layer ${p.cell % stride}` : ''}`
      : `at ${fmtTime(p.t)}`;
  };
  // What a table of a water is against, as its first column names it: pH, pe, Eh, or an element in the system, sys(Zn).
  const fitHeldName = (p) => (p.axis === 'tot' ? `sys(${p.species})` : p.axis);
  // Where along its table a point is: a time, a distance, or the pH, pe, Eh or total its water is held at.
  const fitAlong = (p) => (p.kind === 'time' ? fmtTime(p.t) : p.kind === 'speciation' ? `${fitHeldName(p)} ${fmtNumber(p.x)}`
    : p.kind === 'depth' ? `${fmtNumber(p.x)} m into the rock` : `${fmtNumber(p.x)} m`);

  /*
    The Show bar: after a fit, all four; before one, the run against what
    was measured alone, where there is a run and <DATA> has measured
    something; with neither, no bar.
  */
  function renderFitShow() {
    const sel = $('rtmFitShow');
    const canMatch = !!state.result && matchPoints().points.length > 0;
    for (const o of sel.options) o.disabled = o.value === 'match' ? !canMatch : !state.fitResult;
    if (sel.selectedOptions[0] && sel.selectedOptions[0].disabled) sel.value = state.fitResult ? 'data' : 'match';
    $('rtmFitShowBar').hidden = !state.fitResult && !canMatch;
    $('rtmFitApply').hidden = !state.fitResult;
  }

  /*
    The one-to-one chart's panels are square, which Plotly keeps them by
    narrowing their axes; and it puts the width an axis began with -- under
    half the chart, where there are two panels -- back into whatever is drawn
    next in the same chart, whose own layout says nothing of it. What follows
    a one-to-one chart is therefore drawn afresh.
  */
  let squares = false;
  function drawFit() {
    if (typeof Plotly === 'undefined') return;
    const plot = $('rtmChartFit');
    const empty = $('rtmFitEmpty');
    const note = $('rtmFitNote');
    fitTableNow = null;
    if (!fitEmptyText) fitEmptyText = empty.textContent;
    renderFitShow();
    const show = $('rtmFitShow').value;
    $('rtmFitAgainstWrap').hidden = true;
    $('rtmFitMatch').hidden = true;
    if (show === 'match' && !$('rtmFitShowBar').hidden) { drawMatch(plot, empty, note); return; }
    if (!state.fitResult) {
      Plotly.purge(plot);
      plot.hidden = true;
      empty.hidden = false;
      empty.textContent = fitEmptyText;
      note.textContent = '';
      return;
    }
    empty.hidden = true;
    plot.hidden = false;
    if (squares) { Plotly.purge(plot); squares = false; }
    const r = state.fitResult;
    /*
      What the run and the measurements are drawn against: time, distance,
      or what a water was held at -- pH, pe, Eh, an element in the system --
      each its own; the first the fit has, in that order, unless another is
      chosen in against, which is there where the fit has more than one.
    */
    const groupOf = (c) => (c.kind === 'speciation' ? `held:${fitHeldName(c)}` : c.kind);
    const groupRank = (g) => ['time', 'held:pH', 'held:pe', 'held:Eh'].indexOf(g) + 1 || (g === 'distance' ? 9 : g === 'depth' ? 10 : 5);
    const groups = [...new Set(r.curves.map(groupOf))].sort((a, b) => groupRank(a) - groupRank(b));
    const againstSel = $('rtmFitAgainst');
    const against = groups.includes(againstSel.value) ? againstSel.value : groups[0];
    if ([...againstSel.options].map((o) => o.value).join() !== groups.join()) {
      againstSel.replaceChildren(...groups.map((g) => {
        const o = document.createElement('option');
        o.value = g;
        const c = r.curves.find((cv) => groupOf(cv) === g);
        o.textContent = g === 'time' ? 'time' : g === 'distance' ? 'distance along the column' : g === 'depth' ? 'depth into the rock'
          : c.axis === 'tot' ? `the ${c.species} in the cell, ${fitHeldName(c)}` : c.axis;
        return o;
      }));
    }
    againstSel.value = against;
    $('rtmFitAgainstWrap').hidden = show !== 'data' || groups.length < 2;
    $('rtmFitLogTWrap').hidden = show !== 'data' || against !== 'time';
    $('rtmFitLogYWrap').hidden = show !== 'data';
    const layout = baseLayout();
    layout.hovermode = 'closest';
    const palette = ['#1f77b4', '#ff7f0e', '#2ca02c', '#d62728', '#9467bd', '#8c564b', '#e377c2', '#7f7f7f', '#bcbd22', '#17becf'];
    // A column for each thing a water was held at, where a table is against one -- its pH, pe, Eh or total of an element,
    // sys(Zn) -- and the pH one is held at, pH = 6.5 on its table's line, in the pH's column.
    const held = r.points.filter((p) => p.kind === 'speciation');
    const heldRank = (nm) => { const i = ['pH', 'pe', 'Eh'].indexOf(nm); return i < 0 ? 9 : i; };
    const heldAxes = [...new Set([...held.map(fitHeldName), ...(held.some((p) => p.pH !== null && p.pH !== undefined) ? ['pH'] : [])])]
      .sort((a, b) => heldRank(a) - heldRank(b));
    const heldValue = (p, name) => (p.kind !== 'speciation' ? null : fitHeldName(p) === name ? p.x
      : name === 'pH' && p.pH !== null && p.pH !== undefined ? p.pH : null);
    // The band, about 95 % for the run, at each point measured; every curve with its band on a sheet of its own.
    const bandAt = r.points.some((p) => p.band);
    const curveWhere = (c) => fitWhere(c.kind === 'speciation' ? c : c.kind === 'time' ? { kind: 'time', cell: c.cell }
      : c.kind === 'depth' ? { kind: 'depth', cell: c.cell, t: c.t } : { kind: 'distance', t: c.t });
    const curveAlong = (c) => (c.kind === 'time' ? timeTitle() : c.kind === 'distance' ? 'distance (m)'
      : c.kind === 'depth' ? 'depth into the rock (m)' : c.axis === 'tot' ? `${fitHeldName(c)} (mol/kgw)` : fitHeldName(c));
    const anyDepth = r.points.some((p) => p.kind === 'depth');
    const pointsTable = () => ({ head: ['column', 'where', timeTitle(), anyDepth ? 'distance, or depth into the rock (m)' : 'distance (m)',
      ...heldAxes.map((name) => (/^sys\(/.test(name) ? `${name} (mol/kgw)` : name)), 'measured', ...(r.weighted ? ['sd'] : []),
      'the run', ...(bandAt ? ['about 95 % from', 'about 95 % to'] : []), 'residual', ...(r.weighted ? ['residual over its sd'] : [])],
    name: 'rtm_fit',
    rows: r.points.map((p) => {
      const run = p.index ? p.value + p.residual : p.value * 10 ** p.residual;
      return [labelOf(p.key), fitWhere(p), showT(p.t), p.kind === 'speciation' ? null : p.x,
        ...heldAxes.map((name) => heldValue(p, name)), p.value, ...(r.weighted ? [p.sd] : []), run,
        ...(bandAt ? (p.band || [null, null]) : []), p.residual, ...(r.weighted ? [p.normalized] : [])];
    }),
    extra: [{ name: 'curves', head: ['column', 'where', 'against', 'at', 'the run', 'about 95 % from', 'about 95 % to'],
      rows: r.curves.flatMap((c) => c.x.map((x, i) => [labelOf(c.key), curveWhere(c), curveAlong(c), c.kind === 'time' ? showT(x) : x, c.y[i],
        c.band ? c.band.lo[i] : null, c.band ? c.band.hi[i] : null])) }] });
    if (show === 'history') {
      Plotly.react(plot, [{ type: 'scatter', mode: 'lines+markers', name: 'the misfit', x: r.history.map((h) => h.iteration),
        y: r.history.map((h) => h.ssr), line: { color: palette[0] }, marker: { size: 6 },
        hovertemplate: 'step %{x}: %{y:.4g}<extra></extra>' }], {
        ...layout, xaxis: { ...layout.xaxis, title: { text: 'step of the fit', font: { size: 11 } }, dtick: 1 },
        yaxis: { ...layout.yaxis, type: 'log', title: { text: 'the sum of the squared residuals', font: { size: 11 } } } }, PLOT_CONFIG);
      fitTableNow = { head: ['step', 'misfit', 'runs'], rows: r.history.map((h) => [h.iteration, h.ssr, h.runs]), name: 'rtm_fit_misfit' };
      note.textContent = `${r.history.length - 1} step${r.history.length === 2 ? '' : 's'} taken, ${r.runs} runs`;
      return;
    }
    if (show === 'residuals') {
      const keys = [...new Set(r.points.map((p) => p.key))];
      const traces = keys.map((key, q) => {
        const pts = r.points.map((p, i) => [p, i]).filter(([p]) => p.key === key);
        return { type: 'scatter', mode: 'markers', name: labelOf(key), x: pts.map(([, i]) => i + 1),
          y: pts.map(([p]) => (r.weighted ? p.normalized : p.residual)),
          marker: { size: 8, color: palette[q % palette.length] },
          text: pts.map(([p]) => `${esc(labelOf(p.key))}, ${esc(fitWhere(p))}, ${esc(fitAlong(p))}`),
          hovertemplate: '%{text}: %{y:.4g}<extra></extra>' };
      });
      layout.xaxis.title = { text: 'the point measured, in the order of <DATA>', font: { size: 11 } };
      layout.yaxis.title = { text: r.weighted ? 'residual over its standard deviation'
        : 'residual: log₁₀(run / measured), or run − measured for pH, SI and the like', font: { size: 11 } };
      // Weighted, a residual within its standard deviation is inside the band of ±1.
      if (r.weighted) {
        layout.shapes = [{ type: 'rect', xref: 'paper', x0: 0, x1: 1, y0: -1, y1: 1, line: { width: 0 }, fillcolor: 'rgba(128,128,128,0.12)' }];
      }
      layout.shapes = [...(layout.shapes || []),
        { type: 'line', xref: 'paper', x0: 0, x1: 1, y0: 0, y1: 0, line: { color: themeColors().text, width: 1, dash: 'dot' } }];
      Plotly.react(plot, traces, layout, PLOT_CONFIG);
      fitTableNow = pointsTable();
      note.textContent = `${r.n} points${r.weighted ? ', each over its standard deviation; the band is one either way' : ''}`;
      return;
    }
    // The run at the fitted numbers where it was measured, and the measurements: along the run at a cell where the tables
    // are in time, along the column at a time where they are in distance; a water held at each pH, pe or Eh where they
    // are against one, a sorption edge.
    const logT = $('rtmFitLogT').checked;
    const logY = $('rtmFitLogY').checked;
    const curves = r.curves.filter((c) => groupOf(c) === against);
    const along = against === 'time' || against === 'distance' || against === 'depth' ? against : 'speciation';
    // An element in the system over decades: on a log axis.
    const totAxis = along === 'speciation' && curves[0].axis === 'tot';
    const tableOf = (c) => (along === 'time' ? c.cell : along === 'speciation' ? c.table : along === 'depth' ? `${c.cell}|${c.t}` : c.t);
    const several = new Set(curves.map(tableOf)).size > 1;
    // Only pH, SI, a share and the like: on the left, as they are, and no log axis to choose.
    const allIndex = curves.every((c) => c.index);
    $('rtmFitLogYWrap').hidden = show !== 'data' || allIndex;
    const traces = [];
    let right = false;
    let banded = false;
    // A colour of the palette, see-through: a band's.
    const tint = (hex, a) => {
      const v = parseInt(hex.slice(1), 16);
      return `rgba(${(v >> 16) & 255}, ${(v >> 8) & 255}, ${v & 255}, ${a})`;
    };
    curves.forEach((c, q) => {
      const color = palette[q % palette.length];
      // A water of its own, or one held at a pH of the table's, is named by it even alone.
      const ownWater = along === 'speciation' && ((c.water && c.water.length) || (c.pH !== null && c.pH !== undefined));
      const where = several || ownWater ? `, ${fitWhere(along === 'time' ? { kind: 'time', cell: c.cell }
        : along === 'speciation' ? { kind: 'speciation', cell: c.cell, water: c.water, pH: c.pH }
          : along === 'depth' ? { kind: 'depth', cell: c.cell, t: c.t } : { kind: 'distance', t: c.t })}` : '';
      const name = `${labelOf(c.key)}${where}`;
      const onRight = c.index && !allIndex;
      right = right || onRight;
      const keep = c.x.map((x, i) => (along !== 'time' || !logT || x > 0) && Number.isFinite(c.y[i])
        && (c.index || !logY || c.y[i] > 0));
      // The band, about 95 % for the curve: its lower edge, then its upper filled down to it, under the line.
      if (c.band) {
        const bx = c.x.filter((_, i) => keep[i]).map((x) => (along === 'time' ? showT(x) : x));
        const side = onRight ? { yaxis: 'y2' } : {};
        traces.push({ type: 'scatter', mode: 'lines', name: 'about 95 % for the curve, from', x: bx, y: c.band.lo.filter((_, i) => keep[i]),
          line: { width: 0, color }, hoverinfo: 'skip', showlegend: false, legendgroup: 'band', ...side });
        traces.push({ type: 'scatter', mode: 'lines', name: 'about 95 % for the curve', x: bx, y: c.band.hi.filter((_, i) => keep[i]),
          line: { width: 0, color }, fill: 'tonexty', fillcolor: tint(color, 0.16), hoverinfo: 'skip', showlegend: !banded,
          legendgroup: 'band', ...side });
        banded = true;
      }
      traces.push({ type: 'scatter', mode: 'lines', name, x: c.x.filter((_, i) => keep[i]).map((x) => (along === 'time' ? showT(x) : x)),
        y: c.y.filter((_, i) => keep[i]),
        line: { color, width: 1.8 }, ...(onRight ? { yaxis: 'y2' } : {}) });
      const pts = r.points.filter((p) => p.kind === along && p.key === c.key && (along === 'time' ? p.cell === c.cell
        : along === 'speciation' ? p.table === c.table : along === 'depth' ? p.cell === c.cell && p.t === c.t : p.t === c.t));
      traces.push({ type: 'scatter', mode: 'markers', name: `${name}, measured`, x: pts.map((p) => (along === 'time' ? showT(p.t) : p.x)),
        y: pts.map((p) => p.value), marker: { size: 8, symbol: 'circle-open', color, line: { width: 1.6 } },
        ...(r.weighted ? { error_y: { type: 'data', array: pts.map((p) => p.sd), visible: true, color, thickness: 1.2, width: 4 } } : {}),
        ...(onRight ? { yaxis: 'y2' } : {}) });
    });
    layout.xaxis.type = (along === 'time' && logT) || totAxis ? 'log' : 'linear';
    // A total in mol/kgw in powers of ten, as the amounts are: 10⁻⁶, not 1µ.
    if (totAxis) layout.xaxis.exponentformat = 'power';
    layout.xaxis.title = { text: along === 'time' ? timeTitle()
      : totAxis ? `${curves[0].species} in the cell, dissolved, sorbed and as minerals (mol/kgw)`
        : along === 'speciation' ? dgLabel({ kind: curves[0].axis }) : along === 'depth' ? 'depth into the rock (m)'
          : 'distance from the left-hand face (m)', font: { size: 11 } };
    layout.xaxis.uirevision = stretchOf(layout.xaxis.title.text, Math.max(...curves.map((c) => c.x[c.x.length - 1])));
    layout.yaxis.type = logY && !allIndex ? 'log' : 'linear';
    layout.yaxis.title = { text: allIndex ? [...new Set(curves.map((cv) => axisLabelOf(cv.key)))].join(', ')
      : 'concentration, or an amount of <OUTPUT>', font: { size: 11 } };
    if (right) {
      const c = themeColors();
      layout.yaxis2 = { overlaying: 'y', side: 'right', gridcolor: c.grid, zeroline: false, linecolor: c.grid, showgrid: false,
        automargin: true, title: { text: [...new Set(curves.filter((cv) => cv.index).map((cv) => axisLabelOf(cv.key)))].join(', '), font: { size: 11 } } };
      layout.margin.r = 64;
    }
    Plotly.react(plot, traces, layout, PLOT_CONFIG);
    fitTableNow = pointsTable();
    note.textContent = `${along !== 'speciation' ? 'the run at the fitted numbers'
      : totAxis ? `the water at the fitted numbers, with each total of ${curves[0].species} in the cell`
        : `the water at the fitted numbers, held at each ${curves[0].axis}`}`
      + `${banded ? '; shaded, about 95 % for the curve, from the fitted numbers\' standard errors and correlations' : ''}`;
  }

  /*
    THE RUN AGAINST WHAT WAS MEASURED, one to one (Show on the Fit tab, with
    a fit or without one): each value <DATA> measured set against the run's
    there, and for each column how far off -- the mean residual, its root
    mean square and the worst point -- with the residual the Fit takes: an
    amount's the log10 of the run's value over the one measured, pH, SI and
    the like the run's less the one measured. The run on show is read between
    its stored points, and along the column between the cells either side,
    as the Fit reads a table in distance; the fitted run's values are the
    fit's own, at the times measured; a run kept beside is read as the run on
    show is. An amount measured at or below zero has no logarithm and is left
    out, as the Fit leaves it out.
  */
  /** Each value <DATA> measured, where it is and what kind of residual it has; and how many amounts at or below zero were left out. */
  function matchPoints() {
    const m = state.compiled;
    const stride = (m && m.stride) || 1;
    const points = [];
    let skipped = 0;
    ((m && m.data) || []).forEach((tab, table) => tab.kind !== 'speciation' && tab.columns.forEach((key, j) => {
      if (/^sd\(.+\)$/.test(key)) return;
      const index = axisOf(key) === 'index';
      for (const row of tab.rows) {
        const value = row[j + 1];
        if (value === null) continue;
        if (!index && !(value > 0)) { skipped++; continue; }
        const layer = Math.min(tab.layer || 0, stride - 1);
        points.push(tab.kind === 'time'
          ? { table, key, index, value, kind: 'time', t: row[0], x: null, cell: tab.cell || 0, layer }
          : tab.kind === 'depth' ? { table, key, index, value, kind: 'depth', t: tab.at, x: row[0], cell: tab.cell || 0, layer: 0 }
            : { table, key, index, value, kind: 'distance', t: tab.at, x: row[0], cell: null, layer });
      }
    }));
    return { points, skipped };
  }
  // A point's name, the same for the Fit's own points and the page's: its table, its column, its time or its distance.
  const matchId = (p) => `${p.table}|${p.key}|${p.kind === 'time' ? `t${p.t}` : `x${p.x}`}`;
  /** Where t falls among run r's stored times: [i, w], (1 - w) of point i and w of point i + 1; null outside the run. */
  function bracketTime(r, t) {
    const T = r.t;
    const n = r.n;
    const tol = 1e-12 * Math.max(Math.abs(T[n - 1]), 1e-300);
    if (!(t >= T[0] - tol && t <= T[n - 1] + tol)) return null;
    if (t >= T[n - 1]) return [n - 1, 0];
    let lo = 0;
    let hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (T[mid] <= t) lo = mid; else hi = mid;
    }
    const gap = T[hi] - T[lo];
    return [lo, gap > 0 && t > T[lo] ? (t - T[lo]) / gap : 0];
  }
  /** Run r's `key` in model cell mc at stored point i: a number, undefined while a quantity is being worked out, NaN where it failed. */
  function matchValueIn(r, key, mc, i) {
    if (runQuantity(r, key)) {
      const s = quantitySeries(key, mc, r);
      return s ? s[i] : quantityPending(key, mc, r) ? undefined : NaN;
    }
    return r.states[i * r.width + mc * r.model.nspecies + r.model.species.indexOf(key)];
  }
  /**
   * Run r at each point measured: { v, res } for each, null where it has no value there, undefined while a quantity
   * is still to come; what is to be worked out (key -> model cells), and why some have none.
   */
  function matchRun(r, points) {
    const m = r.model;
    const stride = m.stride || 1;
    const nf = m.fracture || 1;
    const pending = new Map();
    const lacks = new Set();
    let after = 0;
    const out = points.map((p) => {
      if (p.layer > 0 && !(p.layer < stride)) { lacks.add(`no rock layer ${p.layer}`); return null; }
      if (!runHas(r, p.key)) { lacks.add(`no ${labelOf(p.key)}`); return null; }
      if (p.kind === 'time' && !(p.cell < nf)) { lacks.add(`no cell ${p.cell}`); return null; }
      const b = bracketTime(r, p.t === null ? r.t[r.n - 1] : p.t);
      if (!b) { after++; return null; }
      const [i, w] = b;
      let waiting = false;
      const at = (mc) => {
        const a = matchValueIn(r, p.key, mc, i);
        const c = w > 0 ? matchValueIn(r, p.key, mc, i + 1) : a;
        if (a === undefined || c === undefined) {
          waiting = true;
          if (!pending.has(p.key)) pending.set(p.key, new Set());
          pending.get(p.key).add(mc);
          return NaN;
        }
        return w > 0 ? a + (c - a) * w : a;
      };
      let v;
      if (p.kind === 'time') v = at(p.cell * stride + p.layer);
      else if (p.kind === 'depth') {
        // Into the rock behind the cell: its fracture water at nought, each layer at its centre, a straight line between.
        const ys = (m.matrix && m.matrix.depth) || [];
        const base = p.cell * stride;
        if (!(p.cell < nf)) { lacks.add(`no cell ${p.cell}`); return null; }
        if (!ys.length || p.x <= 0) v = at(base);
        else if (p.x >= ys[ys.length - 1]) v = at(base + ys.length);
        else {
          let j = 0;
          let lo = 0;
          while (j < ys.length && ys[j] < p.x) { lo = ys[j]; j++; }
          const f = (p.x - lo) / (ys[j] - lo);
          v = at(base + j) * (1 - f) + at(base + j + 1) * f;
        }
      } else {
        // Along the fracture: between the two cells either side, as a straight line; past the ends, the end cell.
        const xs = m.centres;
        if (nf === 1 || p.x <= xs[0]) v = at(p.layer);
        else if (p.x >= xs[nf - 1]) v = at((nf - 1) * stride + p.layer);
        else {
          let c = 0;
          while (c < nf - 2 && xs[c + 1] < p.x) c++;
          const f = (p.x - xs[c]) / (xs[c + 1] - xs[c]);
          v = at(c * stride + p.layer) * (1 - f) + at((c + 1) * stride + p.layer) * f;
        }
      }
      if (waiting) return undefined;
      if (!Number.isFinite(v)) return null;
      return { v, res: p.index ? v - p.value : Math.log10(Math.max(v, 1e-300) / p.value) };
    });
    return { out, pending, lacks, after };
  }
  /** How far off a run is, column by column and all together: points, mean residual, root mean square, sum of squares, the worst. */
  function matchStats(points, rows) {
    // sse, m1, m2: for the Nash-Sutcliffe efficiency of a column, on the values themselves rather than the residuals.
    const blank = () => ({ n: 0, sum: 0, ss: 0, worst: null, sse: 0, m1: 0, m2: 0 });
    const by = new Map();
    const all = blank();
    rows.forEach((row, j) => {
      if (!row) return;
      const p = points[j];
      if (!by.has(p.key)) by.set(p.key, blank());
      for (const s of [by.get(p.key), all]) {
        s.n++;
        s.sum += row.res;
        s.ss += row.res * row.res;
        if (!s.worst || Math.abs(row.res) > Math.abs(s.worst.res)) s.worst = { res: row.res, p };
        s.sse += (row.v - p.value) ** 2;
        s.m1 += p.value;
        s.m2 += p.value * p.value;
      }
    });
    /*
      NSE = 1 - sum (run - measured)^2 / sum (measured - their mean)^2: one where
      the run is what was measured, nought where it does no better than their
      mean. Of a column alone, its values all of one kind; none where they do
      not vary.
    */
    const nseOf = (s) => {
      const spread = s.m2 - (s.m1 * s.m1) / s.n;
      return s.n > 1 && spread > 1e-300 * Math.max(1, s.m2) ? 1 - s.sse / spread : NaN;
    };
    const done = (s) => ({ ...s, bias: s.n ? s.sum / s.n : NaN, rms: s.n ? Math.sqrt(s.ss / s.n) : NaN, nse: nseOf(s) });
    return { by: new Map([...by].map(([k, s]) => [k, done(s)])), all: { ...done(all), nse: NaN } };
  }
  // A point's place for a person: its cell and time, or its distance and time.
  function matchWhere(p, r) {
    const stride = (state.compiled && state.compiled.stride) || 1;
    if (p.kind === 'time') return `cell ${p.cell}${p.layer && stride > 1 ? `, rock layer ${p.layer}` : ''}, ${fmtTime(p.t)}`;
    if (p.kind === 'depth') return `${fmtNumber(p.x)} m into the rock behind cell ${p.cell} at ${fmtTime(p.t === null ? r.t[r.n - 1] : p.t)}`;
    return `${fmtNumber(p.x)} m at ${fmtTime(p.t === null ? r.t[r.n - 1] : p.t)}`;
  }
  // A residual for a person: an amount's as the factor the run is of what was measured, pH and the like as the difference.
  const matchRes = (res, index) => (index ? `${res < 0 ? '−' : '+'}${fit4(Math.abs(res))}`
    : `${res < 0 ? '−' : '+'}${Math.abs(res).toFixed(3)} (× ${fit4(10 ** res)})`);

  let fitEmptyText = '';
  function drawMatch(plot, empty, note) {
    const r = state.result;
    const { points, skipped } = matchPoints();
    const box = $('rtmFitMatch');
    const nothing = (text) => {
      Plotly.purge(plot);
      plot.hidden = true;
      empty.hidden = false;
      empty.textContent = text;
      note.textContent = '';
    };
    if (!r || !points.length) { nothing('Run the model: each value <DATA> measured is then set against the run\'s.'); return; }
    // The runs set against what was measured: the run on show, the fitted run, the run kept beside.
    const mine = matchRun(r, points);
    const runs = [{ label: 'this run', suffix: '', symbol: 'circle', rows: mine.out, how: mine, r }];
    // The fitted run where the fit was made against these very measurements: each of its points one of these, the same value.
    const here = new Map(points.map((p) => [matchId(p), p]));
    const staleFit = !!state.fitResult && !state.fitResult.points.every((fp) => { const p = here.get(matchId(fp)); return p && p.value === fp.value; });
    if (state.fitResult && !staleFit) {
      const fitted = new Map(state.fitResult.points.map((fp) => [matchId(fp), fp]));
      runs.push({ label: 'the fitted run', suffix: ', fitted', symbol: 'diamond', how: null, r: null, rows: points.map((p) => {
        const fp = fitted.get(matchId(p));
        return fp ? { v: fp.index ? fp.value + fp.residual : fp.value * 10 ** fp.residual, res: fp.residual } : null;
      }) });
    }
    const bk = besideRun();
    if (bk) {
      const theirs = matchRun(bk.r, points);
      runs.push({ label: bk.label, suffix: `, ${bk.label}`, symbol: 'circle-open', rows: theirs.out, how: theirs, r: bk.r });
    }
    // What is still to be worked out: asked for, and drawn when it comes.
    const coming = new Set();
    for (const run of runs) {
      if (!run.how) continue;
      for (const [key, cells] of run.how.pending) { coming.add(labelOf(key)); fetchQuantities([key], [...cells], run.r); }
    }
    if (coming.size) { nothing(`Working out ${[...coming].join(', ')} where it was measured…`); return; }
    // A kept run without any of the columns is left out of the table and the chart; the note says what it has not got.
    const keptHow = bk ? runs[runs.length - 1].how : null;
    for (let q = runs.length - 1; q > 0; q--) if (!runs[q].rows.some(Boolean)) runs.splice(q, 1);
    empty.hidden = true;
    plot.hidden = false;
    const keys = [...new Set(points.map((p) => p.key))];
    const palette = ['#1f77b4', '#ff7f0e', '#2ca02c', '#d62728', '#9467bd', '#8c564b', '#e377c2', '#7f7f7f', '#bcbd22', '#17becf'];
    const both = points.some((p) => p.index) && points.some((p) => !p.index);
    const span = { amount: [Infinity, -Infinity], index: [Infinity, -Infinity] };
    const widen = (kind, v) => {
      if (!Number.isFinite(v) || (kind === 'amount' && !(v > 0))) return;
      span[kind][0] = Math.min(span[kind][0], v);
      span[kind][1] = Math.max(span[kind][1], v);
    };
    const traces = [];
    for (const run of runs) {
      for (const key of keys) {
        const js = points.map((_, j) => j).filter((j) => points[j].key === key && run.rows[j]);
        if (!js.length) continue;
        const index = points[js[0]].index;
        const kind = index ? 'index' : 'amount';
        const color = palette[keys.indexOf(key) % palette.length];
        js.forEach((j) => { widen(kind, points[j].value); widen(kind, run.rows[j].v); });
        traces.push({ type: 'scatter', mode: 'markers', name: `${labelOf(key)}${run.suffix}`,
          x: js.map((j) => points[j].value), y: js.map((j) => run.rows[j].v),
          marker: { size: run.symbol === 'diamond' ? 9 : 8, symbol: run.symbol, color, line: { width: 1.6, color } },
          text: js.map((j) => `${esc(labelOf(key))}, ${esc(matchWhere(points[j], r))}, ${esc(run.label)}: measured `
            + `${fit4(points[j].value)}, the run ${fit4(run.rows[j].v)}, ${matchRes(run.rows[j].res, index)}`),
          hovertemplate: '%{text}<extra></extra>', ...(both && index ? { xaxis: 'x2', yaxis: 'y2' } : {}) });
      }
    }
    // Each panel square on equal axes, the line of one to one through it; for amounts, twice and half as much dashed.
    const c = themeColors();
    const layout = baseLayout();
    layout.hovermode = 'closest';
    const guides = [];
    const panel = (kind, xa, ya, domain) => {
      const [lo, hi] = span[kind];
      if (!(hi >= lo)) return;
      const log = kind === 'amount';
      const a = log ? Math.log10(lo) : lo;
      const b = log ? Math.log10(hi) : hi;
      const pad = Math.max(0.05 * (b - a), log ? 0.15 : 0.05 * Math.max(Math.abs(a), Math.abs(b), 1e-300));
      const range = [a - pad, b + pad];
      const from = log ? 10 ** range[0] : range[0];
      const to = log ? 10 ** range[1] : range[1];
      const axisOn = (text, anchor) => ({ title: { text, font: { size: 11 } }, type: log ? 'log' : 'linear', range, gridcolor: c.grid,
        zeroline: false, linecolor: c.grid, exponentformat: 'power', anchor, constrain: 'domain', ...(domain ? { domain } : {}),
        uirevision: `${text}, ${kind}` });
      layout[xa === 'x' ? 'xaxis' : 'xaxis2'] = axisOn(`measured${both ? (log ? ', amounts' : ', pH, SI and the like') : ''}`,
        ya === 'y' ? 'y' : 'y2');
      layout[ya === 'y' ? 'yaxis' : 'yaxis2'] = { ...axisOn('the run', xa === 'x' ? 'x' : 'x2'), scaleanchor: xa, scaleratio: 1,
        ...(domain ? { domain: [0, 1] } : {}) };
      const line = (k, dash, name) => guides.push({ type: 'scatter', mode: 'lines', x: [from, to], y: [from * k, to * k],
        line: { color: c.text, width: dash ? 1 : 1.2, dash: dash || 'solid' }, hoverinfo: 'skip', showlegend: false, name,
        ...(xa === 'x' ? {} : { xaxis: 'x2', yaxis: 'y2' }) });
      line(1, '', 'one to one');
      if (log) { line(2, 'dash', 'twice'); line(0.5, 'dash', 'half'); }
    };
    if (both) {
      panel('amount', 'x', 'y', [0, 0.45]);
      panel('index', 'x2', 'y2', [0.55, 1]);
    } else panel(points[0].index ? 'index' : 'amount', 'x', 'y', null);
    Plotly.react(plot, [...guides, ...traces], layout, PLOT_CONFIG);
    squares = true;
    // The table: each column, each run; then each run all together, its sum of squares the Fit's misfit.
    const stats = runs.map((run) => matchStats(points, run.rows));
    const rows = [];
    const html = [];
    // kind: 'amount', 'index', or 'all' -- the columns together, whose residuals are of both kinds: no bias, no factor.
    const line = (col, run, s, kind) => {
      const worst = s.worst ? `${matchRes(s.worst.res, s.worst.p.index)}, ${kind === 'all' ? `${labelOf(s.worst.p.key)}, ` : ''}`
        + `${matchWhere(s.worst.p, r)}` : '';
      const spread = !s.n ? '' : kind === 'amount' ? `${s.rms.toFixed(3)} (× ${fit4(10 ** s.rms)})` : fit4(s.rms);
      rows.push([col, run.label, s.n, kind === 'all' ? null : s.bias, s.rms, s.ss, Number.isFinite(s.nse) ? s.nse : null,
        s.worst ? s.worst.res : null, s.worst ? `${labelOf(s.worst.p.key)}, ${matchWhere(s.worst.p, r)}` : '']);
      html.push(`<tr><td>${esc(col)}</td><td>${esc(run.label)}</td><td>${s.n}</td>`
        + `<td>${kind === 'all' || !s.n ? '' : esc(matchRes(s.bias, kind === 'index'))}</td><td>${esc(spread)}</td>`
        + `<td>${s.n ? esc(fit4(s.ss)) : ''}</td><td>${Number.isFinite(s.nse) ? esc(s.nse.toFixed(4)) : ''}</td>`
        + `<td>${esc(worst)}</td></tr>`);
    };
    for (const key of keys) {
      const kind = points.find((p) => p.key === key).index ? 'index' : 'amount';
      runs.forEach((run, q) => { const s = stats[q].by.get(key); if (s) line(labelOf(key), run, s, kind); });
    }
    runs.forEach((run, q) => line('all together, as the Fit sums them', run, stats[q].all, 'all'));
    box.innerHTML = '<table><thead><tr><th>Column</th><th>Run</th><th>points</th><th>bias, the mean residual</th>'
      + '<th>spread, its root mean square</th><th>sum of squares</th><th>Nash–Sutcliffe</th><th>the worst</th></tr></thead>'
      + `<tbody>${html.join('')}</tbody></table>`
      + '<p>A residual is log₁₀ of the run over what was measured for an amount, shown as the factor the run is of it, '
      + 'and the run less what was measured for pH, SI and the like. The Nash–Sutcliffe efficiency is of the values '
      + 'themselves: 1 less the sum of the squares of the run less what was measured over the sum of the squares of what was '
      + 'measured less its mean — one where they are the same, nought where the run does no better than that mean, below '
      + 'nought where it does worse; of a column alone, none where its values do not vary.</p>';
    box.hidden = false;
    fitTableNow = { head: ['column', 'where', timeTitle(), 'distance (m)', 'measured', ...runs.flatMap((run) => [run.label, `residual, ${run.label}`])],
      name: 'rtm_against_measured',
      rows: points.map((p, j) => [labelOf(p.key), p.kind === 'time' ? `cell ${p.cell}` : 'along the column',
        showT(p.t === null ? r.t[r.n - 1] : p.t), p.x, p.value, ...runs.flatMap((run) => (run.rows[j] ? [run.rows[j].v, run.rows[j].res] : [null, null]))]),
      extra: [{ name: 'how far off', head: ['column', 'run', 'points', 'bias', 'spread (root mean square)', 'sum of squares',
        'Nash-Sutcliffe efficiency', 'worst residual', 'where'], rows }] };
    const kept = bk ? runs.find((run) => run.r === bk.r) : null;
    const left = [skipped ? `${skipped} amount${skipped === 1 ? '' : 's'} at or below zero left out` : '',
      mine.after ? `${mine.after} after the run's end` : '', mine.lacks.size ? `this run has ${[...mine.lacks].join(', ')}` : '',
      keptHow && keptHow.lacks.size ? `${bk.label} has ${[...keptHow.lacks].join(', ')}` : '',
      keptHow && keptHow.after ? `${keptHow.after} after the end of ${bk.label}` : '',
      staleFit ? 'the fit was made against other measurements: <DATA> has changed since' : ''];
    note.textContent = [`${points.length} value${points.length === 1 ? '' : 's'} measured, each column in its own unit`,
      'this run read between its stored points and cells, linearly',
      runs.some((run) => run.symbol === 'diamond') ? 'the fitted run at the times measured, as the fit ran it' : '',
      kept ? `${bk.label} hollow` : '', ...left].filter(Boolean).join('; ');
  }

  /** The fitted numbers into the model text, to six figures, each where withValue puts it. */
  function fitApply() {
    if (!state.fitResult) return;
    let text = state.text;
    try {
      for (const p of state.fitResult.params) text = RtmModel.withValue(text, p, Number(p.value.toPrecision(6)));
    } catch (e) { setStatus(`The fitted values could not be put in: ${e.message}`, 'error'); return; }
    const kept = ui.putAside(text);
    state.text = text;
    $('rtmText').value = text;
    ui.renderHighlight();
    ui.showAside(kept);
    state.fit.params.forEach((row, i) => { if (state.fitResult.params[i]) row.start = fmtNumber(Number(state.fitResult.params[i].value.toPrecision(6))); });
    saveState();
    ui.compile().then(() => setStatus(`The fitted values are in the model text: ${state.fitResult.params.map((p) => `${swVaryLabel(p)} = `
      + `${Number(p.value.toPrecision(6))}`).join(', ')}.`, 'ok'));
  }

  /* ---------------------------------------------------------------------
     Actions
     --------------------------------------------------------------------- */
  registerActions({
    'rtm:fitSettings': () => { readFit(); saveState(); renderFit(); infoRefresh(); },
    'rtm:fitAdd': () => {
      readFit();
      if (state.fit.params.length < FIT_MAX) state.fit.params.push({ what: '', start: '' });
      // A new row takes the first choice not fitted already.
      const taken = new Set(state.fit.params.map((p) => p.what));
      const next = nextChoice(taken);
      const row = state.fit.params[state.fit.params.length - 1];
      if (!row.what && next) row.what = next;
      saveState();
      renderFit();
    },
    'rtm:fitRemove': (ev, el) => {
      readFit();
      state.fit.params.splice(Number(el.dataset.row), 1);
      saveState();
      renderFit();
      // The × gone with its row, the keyboard goes on from what adds one.
      if (!ev.detail && document.activeElement === document.body) $('rtmFitAdd').focus({ preventScroll: true });
    },
    'rtm:fitGo': () => { readFit(); saveState(); renderFit(); fitGo(); },
    'rtm:fitRedraw': () => { drawFit(); },
    'rtm:fitApply': () => fitApply(),
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    renderFit, fitGo, renderFitShow, drawFit,
  });
}(RtmUI));
