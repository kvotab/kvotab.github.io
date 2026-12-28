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
    $, Plotly, esc, listOf, howMany, redraw, ownNumber, state, TABS, CHARTS, saveState, request, infoRefresh, setStatus, setProgress, timesOf, dataNow, fmtTime, fmtNumber,
    fit4, typedNumber, timeTitle, showT,
    // rtm-ui-solver.js
    solverPayload,
    // rtm-ui-charts.js
    labelOf, axisOf, withUnit, underPointer, placeOf, waterOf, unitOf, ownUnit, axisTitle, rightAxis, asCompiled, quantityPending, quantitySeries, fetchQuantities, besideRun, runHas, runQuantity,
    PLOT_CONFIG, themeColors, hue, curveLine, measuredMark, hueNumbers, baseLayout, stretchOf, inLength, unheldNote,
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
  // What is drawn as a table, and as `file` what a file of it is of.
  let fitTableNow = null;
  TABS.fit = { show: () => { renderFit(); renderFitResult(); drawFit(); } };
  CHARTS.fit = { plot: 'rtmChartFit', draw: () => drawFit(), note: 'rtmFitNote', name: 'fit', table: () => fitTableNow,
    file: () => ['fit', ...(fitTableNow ? fitTableNow.file : [])],
    // The run against what was measured is the run on show, with the fitted one beside it.
    get ofRun() { return ofMatch(); },
    asked: () => (state.fitResult && !ofMatch() ? { asked: state.fitResult.asked, said: 'This fit was made', again: ['Fit again', 'rtm:fitGo'],
      textIs: 'the model text the fit started from', about: 'about the fit', rows: () => fitRecord(state.fitResult) } : null) };
  state.fitBusy = false;
  const FIT_MAX = 4;
  // The fits of this visit, the last of them last: to set one kind of reaction beside another, and to go back to the better.
  const FITS_KEPT = 6;
  state.fitsMade = [];
  /** Whether what the tab shows, or would, is the run on show against what was measured. */
  const ofMatch = () => !$('rtmFitShowBar').hidden && $('rtmFitShow').value === 'match';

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
    const { text } = state;
    const asked = ui.askedNow(text, { solver, m: state.compiled, columns });
    try {
      const reply = await request({ type: 'fit', text, solver, params, columns }, (p) => {
        setProgress(p.frac);
        setStatus(`Fitting: ${RtmLook.count(p.runs)} runs, the misfit ${p.ssr.toPrecision(4)} after ${p.iteration} `
          + `step${p.iteration === 1 ? '' : 's'}…`);
      });
      // After the first fit the run at the fitted numbers, the run against what was measured, before and after, a choice
      // away; after another whatever was being looked at.
      const first = !state.fitResult;
      state.fitResult = { ...reply, asked };
      state.fitsMade = [...state.fitsMade, state.fitResult].slice(-FITS_KEPT);
      renderFitShow();
      if (first) $('rtmFitShow').value = 'data';
      setProgress(null);
      // The fit's runs whose amounts part from what is shown: the one furthest by the numbers it was run at.
      const uh = reply.unheld;
      const unheld = uh ? unheldNote(uh.worst, { off: uh.off, of: uh.of, among: uh.fitted ? ', the fitted run among them' : '',
        lead: uh.off === uh.of ? `In all ${RtmLook.count(uh.of)} runs the fit made`
          : `In ${RtmLook.count(uh.off)} of the ${RtmLook.count(uh.of)} runs the fit made`,
        runName: `the run at ${reply.params.map((p, i) => `${swVaryLabel(p)} = ${fmtNumber(uh.worst.values[i])}`).join(', ')}` })
        : '';
      // How near it came, and the gravest thing to know of it; the rest stands under the numbers.
      const [doubt] = doubtsOf(state.fitResult).filter((d) => d.kind !== 'sought');
      setStatus(`Fitted in ${reply.seconds.toFixed(2)} s, ${howMany(reply.runs, 'run')}. ${nearWords(state.fitResult, { brief: true })}${doubt ? ` ${doubt.says}` : ''}${unheld}`,
        doubt || unheld ? 'warn' : 'ok');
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
      ui.tellRun();
    }
  }

  /** How sure a fitted number is: { err, lo, hi }, its standard error in words -- a factor where it was fitted in its logarithm -- and the range of about 95 %. */
  function fittedTo({ se, value, logged }) {
    // A factor of a thousand and more, one standard error of it, is not to know it.
    if (se === null || !Number.isFinite(se) || (logged && se > 3)) return { err: 'not determined', lo: null, hi: null };
    return logged ? { err: `× or ÷ ${(10 ** se).toPrecision(4)}`, lo: value / 10 ** (1.96 * se), hi: value * 10 ** (1.96 * se) }
      : { err: `± ${fit4(se)}`, lo: value - 1.96 * se, hi: value + 1.96 * se };
  }
  /** The numbers fitted, as a sheet of the workbook. */
  const fittedSheet = (r) => ({ name: 'fitted', head: ['number', 'from', 'to', 'standard error', 'about 95 % from', 'about 95 % to'],
    rows: r.params.map((p) => { const { err, lo, hi } = fittedTo(p); return [swVaryLabel(p), p.start, p.value, err, lo, hi]; }) });
  /** The model a fit started from, as the charts take a run. */
  const fitted = (r) => (r.asked.model ? { model: r.asked.model } : asCompiled());
  /** How rtm-near.js is to name what fit r measured: a column, its unit, and where and when a point of it is. */
  const nearTo = (r) => ({ name: (key) => labelOf(key), unit: (key) => unitOf(fitted(r), key, ownUnit(fitted(r))),
    place: (q) => timesOf(r.asked.model, () => [q.kind === 'time' || q.kind === 'speciation' ? fitAlong(q, r.column) : `${fitAlong(q, r.column)} at ${fmtTime(q.t)}`,
      q.kind === 'time' ? fitWhere(q, r) : ''].filter(Boolean).join(', ')) });
  const nearWords = (r, how) => RtmNear.nearSays(RtmNear.nearness(r.points), nearTo(r), how);
  const doubtsOf = (r) => RtmNear.doubts(r, swVaryLabel, (key) => labelOf(key));
  /** How the misfit went, and why the fit ended where it did. */
  const endedWords = (r) => `in ${howMany(r.runs, 'run')}, ${r.why}${r.skipped ? `; ${howMany(r.skipped, 'amount')} at or below zero left out` : ''}`;

  /** What was fitted and how it went, as the files saved of it have it: [[what, value]]. */
  function fitRecord(r) {
    return [
      ['What was fitted', r.params.map((p) => `${swVaryLabel(p)}, from ${fit4(p.start)} to ${fit4(p.value)} (${fittedTo(p).err})`).join('; ')],
      ['Fitted to', `${howMany(r.n, 'point')} of ${listOf(r.asked.columns.map((c) => labelOf(c)))}${r.skipped ? `; ${howMany(r.skipped, 'amount')} at or below zero left out` : ''}`],
      ['How near', nearWords(r)],
      ...doubtsOf(r).map((d) => ['To know of it', d.says]),
      ['The misfit', r.weighted ? `χ² from ${r.ssr0.toPrecision(4)} to ${r.chi2.toPrecision(4)}, on ${howMany(r.dof, 'degree')} of freedom, by the standard deviations of <DATA>`
        : `the sum of the squares of the residuals from ${r.ssr0.toPrecision(4)} to ${r.ssr.toPrecision(4)}`],
      ['Runs', `${r.runs}, in ${r.seconds.toFixed(2)} s: ${r.why}`],
    ];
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
      const { err, lo, hi } = fittedTo(p);
      return `<tr><td>${esc(swVaryLabel(p))}</td><td>${esc(fit4(p.start))}</td><td><strong>${esc(fit4(p.value))}</strong></td>`
        + `<td>${esc(err)}</td><td>${lo === null ? '' : esc(`${fit4(lo)} to ${fit4(hi)}`)}</td></tr>`;
    }).join('');
    const pairs = !r.corr ? [] : r.params.flatMap((p, a) => r.params.slice(a + 1).map((q, b) => [p, q, r.corr[a][a + 1 + b]])).filter(([, , c]) => c !== null);
    const corr = pairs.length ? ` Correlations: ${pairs.map(([p, q, c]) => `${swVaryLabel(p)} with ${swVaryLabel(q)} ${c.toFixed(3).replace('-', '−')}`).join('; ')}.` : '';
    /*
      Weighted, each residual over the standard deviation <DATA> gives it: the
      misfit is chi-square on n - np degrees of freedom, near 1 a degree where
      the model and the deviations both hold, and the standard errors are the
      deviations' own. Unweighted, the residuals' scatter stands in for them.
    */
    const misfit = r.weighted
      ? `The misfit, each residual over its standard deviation: χ² ${r.chi2.toPrecision(4)} on ${howMany(r.dof, 'degree')} `
        + `of freedom (${howMany(r.n, 'point')}, ${howMany(r.np, 'number')})`
        + `${r.dof > 0 ? `, ${(r.chi2 / r.dof).toPrecision(3)} a degree; a χ² this large or larger by the deviations alone has a chance of `
          + `${r.pChi2 < 1e-4 ? r.pChi2.toExponential(1) : r.pChi2.toFixed(3)}` : ''}. From ${r.ssr0.toPrecision(4)} to `
        + `${r.chi2.toPrecision(4)} ${endedWords(r)}. The standard errors are the standard deviations' own, not the residuals' scatter.`
      : `The misfit: the residuals' standard deviation ${r.sd !== null ? r.sd.toPrecision(3) : 'not known (as many numbers as points)'}`
        + ` over ${howMany(r.n, 'point')} and ${howMany(r.np, 'number')}; the sum of their squares from `
        + `${r.ssr0.toPrecision(4)} to ${r.ssr.toPrecision(4)} ${endedWords(r)}.`;
    redraw(box, `<table><thead><tr><th>Fitted</th><th>from</th><th>to</th><th>standard error</th><th>about 95 %</th></tr></thead><tbody>${rows}</tbody></table>`
      + `${nearHtml(r)}${doubtsOf(r).map((d) => `<p class="rtm-notice${d.kind === 'sought' ? '' : ' warn'}">${esc(d.says)}</p>`).join('')}`
      + `<p class="rtm-muted">${esc(misfit)}${esc(corr)}</p>${fitsHtml(r)}`);
  }

  /** How near the fitted run is to each column measured: a sentence where there is one, a table where there are several. */
  function nearHtml(r) {
    const cols = RtmNear.nearness(r.points);
    if (cols.length === 1) return `<p>${esc(nearWords(r))}</p>`;
    const { name, unit, place } = nearTo(r);
    const off = (c, res) => esc(RtmNear.offBy(res, c.index, unit(c.key)));
    return '<table><thead><tr><th>Measured</th><th>points</th><th>typically off the fitted run</th><th>before the fit</th><th>furthest off, the run being</th></tr></thead><tbody>'
      + `${cols.map((c) => `<tr><td>${esc(name(c.key))}</td><td>${c.n}</td><td><strong>${off(c, c.off)}</strong></td><td>${Number.isFinite(c.before) ? off(c, c.before) : ''}</td>`
        + `<td>${esc(`${RtmNear.sideOf(c.worst.residual, c.index, unit(c.key))} (${place(c.worst)})`)}</td></tr>`).join('')}</tbody></table>`;
  }

  /** What the text of another fit has that the text of the one shown has not: its first line that differs, and how many more do. */
  function textDiffers(other, shown) {
    // Comments and blanks are nothing to a fit.
    const bare = (r) => r.asked.text.split('\n').map((l) => l.replace(/(^|\s)#.*$/, '').trim().replace(/\s+/g, ' ')).filter(Boolean).join('\n');
    const lines = RtmModel.lineChanges(bare(shown), bare(other)).flatMap((h) => (h.now.length ? h.now : h.was.map((l) => `without ${l}`)));
    if (!lines.length) return 'the same text';
    const [first] = lines;
    return `${first.length > 60 ? `${first.slice(0, 59)}…` : first}${lines.length > 1 ? `, and ${howMany(lines.length - 1, 'line')} more` : ''}`;
  }

  /** The fits of this visit side by side, once there are two: how near each came, its numbers, and what its text had that this one's has not. */
  function fitsHtml(r) {
    if (state.fitsMade.length < 2) return '';
    const unit = (key) => nearTo(r).unit(key);
    return '<h4>The fits of this visit</h4><table class="rtm-fit-visit"><thead><tr><th>Fitted at</th><th>typically off</th><th>numbers</th><th>its text has</th><th></th></tr></thead><tbody>'
      + `${state.fitsMade.map((f, i) => [f, i]).reverse().map(([f, i]) => `<tr${f === r ? ' aria-current="true"' : ''}><td>${esc(ui.asideWhen(f.asked.at))}</td>`
        + `<td>${RtmNear.nearness(f.points).map((c) => `${esc(labelOf(c.key))} ${esc(RtmNear.offBy(c.off, c.index, unit(c.key)))}`).join('<br>')}</td>`
        + `<td>${f.params.map((p) => `${esc(swVaryLabel(p))}: ${esc(fit4(p.value))}`).join('<br>')}</td><td>${f === r ? '' : esc(textDiffers(f, r))}</td>`
        + `<td>${f === r ? 'shown' : `<button type="button" class="rtm-btn secondary small" data-i="${i}" data-on-click="rtm:fitShow">Show</button>`}</td></tr>`).join('')}</tbody></table>`;
  }

  /** A fitted point's place, for a legend or a hover: the column, and its cell and time or its distance and time; '' in a batch. */
  const fitWhere = (p, r = state.fitResult) => {
    const { model } = fitted(r);
    const stride = model.stride || 1;
    // A table's own water, Zn+2 = 1e-4: the species it starts as the table says; and the pH it holds, pH = 6.5.
    if (p.kind === 'speciation') {
      const own = [...(p.water || []).map(([nm, v]) => `${nm} = ${fmtNumber(v)}`),
        ...(p.pH !== null && p.pH !== undefined ? [`pH = ${fmtNumber(p.pH)}`] : [])];
      return `${waterOf(model, Math.floor(p.cell / stride))}${own.length ? `, ${own.join(', ')}` : ''}`;
    }
    if (p.kind === 'depth') return `the rock behind cell ${Math.floor(p.cell / stride)} at ${fmtTime(p.t)}`;
    return p.kind === 'time' ? placeOf(model, Math.floor(p.cell / stride), p.cell % stride) : `at ${fmtTime(p.t)}`;
  };
  // What a table of a water is against, as its first column names it: pH, pe, Eh, or an element in the system, sys(Zn).
  const fitHeldName = (p) => (p.axis === 'tot' ? `sys(${p.species})` : p.axis);
  // A place along column m -- the one of the text, or the one that was fitted --, as the charts' axis has it: a distance, or a
  // radius in a cylinder and a sphere; a depth into the rock as it is.
  const pointAt = (p, m = state.compiled) => (p.kind === 'distance' ? RtmColumn.at(m, p.x) : p.x);
  const placeWords = (p, m = state.compiled) => RtmColumn.place(m, pointAt(p, m));
  // Where along its table a point is: a time, a distance, or the pH, pe, Eh or total its water is held at.
  const fitAlong = (p, m) => (p.kind === 'time' ? fmtTime(p.t) : p.kind === 'speciation' ? `${fitHeldName(p)} ${fmtNumber(p.x)}`
    : p.kind === 'depth' ? `${RtmColumn.written(p.x)} into the rock` : placeWords(p, m));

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
    if (!Plotly.there) return;
    const plot = $('rtmChartFit');
    const empty = $('rtmFitEmpty');
    const note = $('rtmFitNote');
    fitTableNow = null;
    if (!fitEmptyText) fitEmptyText = empty.textContent;
    renderFitShow();
    const show = $('rtmFitShow').value;
    $('rtmFitAgainstWrap').hidden = true;
    $('rtmFitMatch').hidden = true;
    if (ofMatch()) { drawMatch(plot, empty, note); return; }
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
    timesOf(state.fitResult.asked.model, () => drawFitted(plot, note, show));
  }

  /** A fit, as the bar over the chart asks for it: its curves, its residuals, or how the misfit went. */
  function drawFitted(plot, note, show) {
    const r = state.fitResult;
    // The column that was fitted, whatever the text has become since.
    const { column } = r;
    const place = (p) => pointAt(p, column);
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
    const groupWords = (g) => {
      const c = r.curves.find((cv) => groupOf(cv) === g);
      return g === 'time' ? 'time' : g === 'distance' ? (RtmColumn.round(column) ? 'the radius' : 'distance along the column')
        : g === 'depth' ? 'depth into the rock' : c.axis === 'tot' ? `the ${c.species} in the cell, ${fitHeldName(c)}` : c.axis;
    };
    const menu = groups.map((g) => [g, groupWords(g)]);
    if ([...againstSel.options].map((o) => `${o.value} ${o.textContent}`).join() !== menu.map((x) => x.join(' ')).join()) {
      againstSel.replaceChildren(...menu.map(([g, words]) => {
        const o = document.createElement('option');
        o.value = g;
        o.textContent = words;
        return o;
      }));
    }
    againstSel.value = against;
    $('rtmFitAgainstWrap').hidden = show !== 'data' || groups.length < 2;
    $('rtmFitLogTWrap').hidden = show !== 'data' || against !== 'time';
    $('rtmFitLogYWrap').hidden = show !== 'data';
    const layout = baseLayout();
    layout.hovermode = 'closest';
    // The columns are in the model's own units, whatever the other tabs show theirs in.
    const model = asCompiled();
    const own = ownUnit(model);
    const inCell = (text) => withUnit(text, own.text);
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
    const curveAlong = (c) => (c.kind === 'time' ? timeTitle() : c.kind === 'distance' ? RtmColumn.head(column)
      : c.kind === 'depth' ? 'depth into the rock (m)' : c.axis === 'tot' ? inCell(fitHeldName(c)) : fitHeldName(c));
    const anyDepth = r.points.some((p) => p.kind === 'depth');
    const pointsTable = (file) => ({ head: ['column', 'unit', 'where', timeTitle(), anyDepth ? 'distance, or depth into the rock (m)' : RtmColumn.head(column),
      ...heldAxes.map((name) => (/^sys\(/.test(name) ? inCell(name) : name)), 'measured', ...(r.weighted ? ['sd'] : []),
      'the run', ...(bandAt ? ['about 95 % from', 'about 95 % to'] : []), 'residual', ...(r.weighted ? ['residual over its sd'] : [])],
    file, lengths: [4],
    rows: r.points.map((p) => {
      const run = p.index ? p.value + p.residual : p.value * 10 ** p.residual;
      return [labelOf(p.key), unitOf(model, p.key, own), fitWhere(p) || 'the water', showT(p.t), p.kind === 'speciation' ? null : place(p),
        ...heldAxes.map((name) => heldValue(p, name)), p.value, ...(r.weighted ? [p.sd] : []), run,
        ...(bandAt ? (p.band || [null, null]) : []), p.residual, ...(r.weighted ? [p.normalized] : [])];
    }),
    extra: [fittedSheet(r), { name: 'curves', head: ['column', 'unit', 'where', 'against', 'at', 'the run', 'about 95 % from', 'about 95 % to'],
      rows: r.curves.flatMap((c) => c.x.map((x, i) => [labelOf(c.key), unitOf(model, c.key, own), curveWhere(c) || 'the water', curveAlong(c), c.kind === 'time' ? showT(x) : place({ kind: c.kind, x }), c.y[i],
        c.band ? c.band.lo[i] : null, c.band ? c.band.hi[i] : null])) }] });
    if (show === 'history') {
      Plotly.react(plot, [{ type: 'scatter', mode: 'lines+markers', name: 'the misfit', x: r.history.map((h) => h.iteration),
        y: r.history.map((h) => h.ssr), line: { color: hue(0) }, marker: { size: 6 },
        hovertemplate: `step %{x}: %{y:${RtmLook.FIGURES.amount}}<extra></extra>` }], {
        ...layout, meta: { says: 'The misfit at each step of the fit' },
        xaxis: { ...layout.xaxis, title: { text: 'step of the fit', font: { size: 11 } }, dtick: 1 },
        yaxis: { ...layout.yaxis, type: 'log', title: { text: 'the sum of the squared residuals', font: { size: 11 } } } }, PLOT_CONFIG);
      fitTableNow = { head: ['step', 'misfit', 'runs'], rows: r.history.map((h) => [h.iteration, h.ssr, h.runs]), file: ['misfit'] };
      note.textContent = `${howMany(r.history.length - 1, 'step')} taken, ${howMany(r.runs, 'run')}`;
      return;
    }
    if (show === 'residuals') {
      const keys = [...new Set(r.points.map((p) => p.key))];
      const numberOf = hueNumbers(keys);
      const traces = keys.map((key) => {
        const pts = r.points.map((p, i) => [p, i]).filter(([p]) => p.key === key);
        return { type: 'scatter', mode: 'markers', name: labelOf(key), x: pts.map(([, i]) => i + 1),
          y: pts.map(([p]) => (r.weighted ? p.normalized : p.residual)),
          marker: { ...measuredMark(numberOf(key)), symbol: 'circle' },
          text: pts.map(([p]) => [labelOf(p.key), fitWhere(p), fitAlong(p, column)].filter(Boolean).map(esc).join(', ')),
          hovertemplate: `%{text}: %{y:${RtmLook.FIGURES.amount}}<extra></extra>` };
      });
      layout.xaxis.title = { text: 'the point measured, in the order of <DATA>', font: { size: 11 } };
      layout.yaxis.title = { text: r.weighted ? 'residual over its standard deviation'
        : 'residual: log₁₀(run / measured), or run − measured for pH, SI and the like', font: { size: 11 } };
      // Weighted, a residual within its standard deviation is inside the band of ±1.
      if (r.weighted) {
        layout.shapes = [{ type: 'rect', xref: 'paper', x0: 0, x1: 1, y0: -1, y1: 1, line: { width: 0 }, fillcolor: RtmLook.tint(hue(RtmLook.ROLES.rest), 0.12) }];
      }
      layout.shapes = [...(layout.shapes || []),
        { type: 'line', xref: 'paper', x0: 0, x1: 1, y0: 0, y1: 0, line: { color: themeColors().text, width: 1, dash: 'dot' } }];
      layout.meta = { says: 'What the fit leaves of each point measured' };
      Plotly.react(plot, traces, layout, PLOT_CONFIG);
      fitTableNow = pointsTable(['residuals']);
      note.textContent = `${howMany(r.n, 'point')}${r.weighted ? ', each over its standard deviation; the band is one either way' : ''}`;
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
    // A column its own colour, as on every chart; one that was measured at several places, a colour for each of them.
    const once = new Set(curves.map((c) => c.key)).size === curves.length;
    const numberOf = once ? hueNumbers(curves.map((c) => c.key)) : null;
    curves.forEach((c, q) => {
      const number = once ? numberOf(c.key) : q;
      const color = hue(number);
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
        const bx = c.x.filter((_, i) => keep[i]).map((x) => (along === 'time' ? showT(x) : place({ kind: along, x })));
        const side = onRight ? { yaxis: 'y2' } : {};
        traces.push({ type: 'scatter', mode: 'lines', name: 'about 95 % for the curve, from', x: bx, y: c.band.lo.filter((_, i) => keep[i]),
          line: { width: 0, color }, hoverinfo: 'skip', showlegend: false, legendgroup: 'band', ...side });
        traces.push({ type: 'scatter', mode: 'lines', name: 'about 95 % for the curve', x: bx, y: c.band.hi.filter((_, i) => keep[i]),
          line: { width: 0, color }, fill: 'tonexty', fillcolor: RtmLook.tint(color, 0.16), hoverinfo: 'skip', showlegend: !banded,
          legendgroup: 'band', ...side });
        banded = true;
      }
      traces.push({ type: 'scatter', mode: 'lines', name, x: c.x.filter((_, i) => keep[i]).map((x) => (along === 'time' ? showT(x) : place({ kind: along, x }))),
        y: c.y.filter((_, i) => keep[i]),
        line: { ...curveLine(number), width: 1.8 }, ...underPointer(c.key), ...(onRight ? { yaxis: 'y2' } : {}) });
      const pts = r.points.filter((p) => p.kind === along && p.key === c.key && (along === 'time' ? p.cell === c.cell
        : along === 'speciation' ? p.table === c.table : along === 'depth' ? p.cell === c.cell && p.t === c.t : p.t === c.t));
      traces.push({ type: 'scatter', mode: 'markers', name: `${name}, measured`, x: pts.map((p) => (along === 'time' ? showT(p.t) : place(p))),
        y: pts.map((p) => p.value), marker: measuredMark(number), ...underPointer(c.key),
        ...(r.weighted ? { error_y: { type: 'data', array: pts.map((p) => p.sd), visible: true, color, thickness: 1.2, width: 4 } } : {}),
        ...(onRight ? { yaxis: 'y2' } : {}) });
    });
    layout.xaxis.type = (along === 'time' && logT) || totAxis ? 'log' : 'linear';
    layout.xaxis.title = { text: along === 'time' ? timeTitle()
      : totAxis ? inCell(`${curves[0].species} in the cell, dissolved, sorbed and as minerals`)
        : along === 'speciation' ? dgLabel({ kind: curves[0].axis }) : along === 'depth' ? 'depth into the rock (m)'
          : RtmColumn.title(column), font: { size: 11 } };
    layout.xaxis.uirevision = stretchOf(layout.xaxis.title.text, Math.max(...curves.map((c) => place({ kind: c.kind, x: c.x[c.x.length - 1] }))));
    layout.yaxis.type = logY && !allIndex ? 'log' : 'linear';
    const titled = (on) => axisTitle(model, on.map((cv) => cv.key), own);
    layout.yaxis.title = { text: titled(allIndex ? curves : curves.filter((cv) => !cv.index)), font: { size: 11 } };
    if (right) {
      // (Its title alone says what it is of: it has nothing to do with what is ticked on Against time.)
      layout.yaxis2 = { ...rightAxis(layout, titled(curves.filter((cv) => cv.index))), uirevision: undefined };
      layout.margin.r = 64;
    }
    // Where the material changes along the column, a thin line.
    const turns = along === 'distance' ? RtmColumn.changes(column) : [];
    layout.shapes = RtmColumn.lines(turns, themeColors().text);
    layout.meta = { says: `${listOf([...new Set(curves.map((cv) => labelOf(cv.key)))])} against ${
      RtmFigure.unitless(layout.xaxis.title.text)}: the run at the fitted numbers, and what was measured` };
    if (along === 'distance') inLength(traces, layout, RtmColumn.at(column, column.length));
    if (along === 'depth') inLength(traces, layout, Math.max(...traces.flatMap((t) => t.x)));
    Plotly.react(plot, traces, layout, PLOT_CONFIG);
    fitTableNow = pointsTable([]);
    note.textContent = `${along !== 'speciation' ? 'the run at the fitted numbers'
      : totAxis ? `the water at the fitted numbers, with each total of ${curves[0].species} in the cell`
        : `the water at the fitted numbers, held at each ${curves[0].axis}`}`
      + `${banded ? '; shaded, about 95 % for the curve, from the fitted numbers\' standard errors and correlations' : ''}`
      + `${turns.length ? `; ${RtmColumn.lined(turns, column)}` : ''}`;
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
    dataNow().forEach((tab, table) => tab.kind !== 'speciation' && tab.columns.forEach((key, j) => {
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
        const xs = RtmColumn.along(m, state.compiled);
        const x = pointAt(p);
        if (nf === 1 || x <= xs[0]) v = at(p.layer);
        else if (x >= xs[nf - 1]) v = at((nf - 1) * stride + p.layer);
        else {
          let c = 0;
          while (c < nf - 2 && xs[c + 1] < x) c++;
          const f = (x - xs[c]) / (xs[c + 1] - xs[c]);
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
    if (p.kind === 'time') return [placeOf(state.compiled, p.cell, p.layer), fmtTime(p.t)].filter(Boolean).join(', ');
    if (p.kind === 'depth') return `${RtmColumn.written(p.x)} into the rock behind cell ${p.cell} at ${fmtTime(p.t === null ? r.t[r.n - 1] : p.t)}`;
    return `${placeWords(p)} at ${fmtTime(p.t === null ? r.t[r.n - 1] : p.t)}`;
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
    const numberOf = hueNumbers(keys);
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
        const color = hue(numberOf(key));
        js.forEach((j) => { widen(kind, points[j].value); widen(kind, run.rows[j].v); });
        traces.push({ type: 'scatter', mode: 'markers', name: `${labelOf(key)}${run.suffix}`,
          x: js.map((j) => points[j].value), y: js.map((j) => run.rows[j].v),
          marker: { size: run.symbol === 'diamond' ? 9 : 8, symbol: run.symbol, color, line: { width: 1.6, color } },
          text: js.map((j) => `${esc(labelOf(key))}, ${esc(matchWhere(points[j], r))}, ${esc(run.label)}: measured `
            + `${fit4(points[j].value)}, the run ${fit4(run.rows[j].v)}, ${matchRes(run.rows[j].res, index)}`),
          hovertemplate: '%{text}<extra></extra>', ...(both && index ? { xaxis: 'x2', yaxis: 'y2' } : {}) });
      }
    }
    // Each panel square on equal axes, the line of one to one through it; for amounts, twice and half as much dashed. An
    // axis says the unit where all that is on it is in one.
    const model = asCompiled();
    const inOne = (text, index) => {
      const units = new Set(points.filter((p) => p.index === index).map((p) => unitOf(model, p.key, ownUnit(model))));
      return units.size === 1 ? withUnit(text, [...units][0]) : text;
    };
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
        zeroline: false, linecolor: c.grid, exponentformat: 'power', separatethousands: true, anchor, constrain: 'domain',
        ...(domain ? { domain } : {}), uirevision: `${text}, ${kind}` });
      layout[xa === 'x' ? 'xaxis' : 'xaxis2'] = axisOn(inOne(`measured${both ? (log ? ', amounts' : ', pH, SI and the like') : ''}`, !log),
        ya === 'y' ? 'y' : 'y2');
      layout[ya === 'y' ? 'yaxis' : 'yaxis2'] = { ...axisOn(inOne('the run', !log), xa === 'x' ? 'x' : 'x2'), scaleanchor: xa, scaleratio: 1,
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
    layout.meta = { says: `The run against what was measured of ${listOf(keys.map(labelOf))}` };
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
    fitTableNow = { head: ['column', 'unit', 'where', timeTitle(), RtmColumn.head(state.compiled), 'measured', ...runs.flatMap((run) => [run.label, `residual, ${run.label}`])],
      file: ['one to one'], lengths: [4],
      rows: points.map((p, j) => [labelOf(p.key), unitOf(model, p.key, ownUnit(model)), p.kind !== 'time' ? 'along the column' : state.compiled && state.compiled.fracture > 1 ? `cell ${p.cell}` : 'the water',
        showT(p.t === null ? r.t[r.n - 1] : p.t), pointAt(p), p.value, ...runs.flatMap((run) => (run.rows[j] ? [run.rows[j].v, run.rows[j].res] : [null, null]))]),
      extra: [{ name: 'how far off', head: ['column', 'run', 'points', 'bias', 'spread (root mean square)', 'sum of squares',
        'Nash-Sutcliffe efficiency', 'worst residual', 'where'], rows }] };
    const kept = bk ? runs.find((run) => run.r === bk.r) : null;
    const left = [skipped ? `${howMany(skipped, 'amount')} at or below zero left out` : '',
      mine.after ? `${mine.after} after the run's end` : '', mine.lacks.size ? `this run has ${[...mine.lacks].join(', ')}` : '',
      keptHow && keptHow.lacks.size ? `${bk.label} has ${[...keptHow.lacks].join(', ')}` : '',
      keptHow && keptHow.after ? `${keptHow.after} after the end of ${bk.label}` : '',
      staleFit ? 'the fit was made against other measurements: <DATA> has changed since' : ''];
    note.textContent = [`${howMany(points.length, 'value')} measured, each column in its own unit`,
      'this run read between its stored points and cells, linearly',
      runs.some((run) => run.symbol === 'diamond') ? 'the fitted run at the times measured, as the fit ran it' : '',
      kept ? `${bk.label} hollow` : '', ...left].filter(Boolean).join('; ');
  }

  /** The fitted numbers into the model text, to six figures, each where withValue puts it. */
  function fitApply() {
    if (!state.fitResult) return;
    const { asked } = state.fitResult;
    const fresh = !ui.isStale(asked);
    let text = state.text;
    try {
      for (const p of state.fitResult.params) text = RtmModel.withValue(text, p, Number(p.value.toPrecision(6)));
    } catch (e) { setStatus(`The fitted values could not be put in: ${e.message}`, 'error'); return; }
    const kept = ui.putAside(text);
    state.text = text;
    $('rtmText').value = text;
    // The text that was fitted, with the fit's own numbers in it, is still the one that the fit is of.
    if (fresh) asked.of = text;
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
    'rtm:fitRedraw': () => { drawFit(); ui.tellRun(); },
    'rtm:fitApply': () => fitApply(),
    'rtm:fitShow': (ev, el) => {
      const f = state.fitsMade[Number(el.dataset.i)];
      if (!f) return;
      state.fitResult = f;
      renderFitResult();
      drawFit();
      ui.renderUn();
      ui.tellRun();
      setStatus(`The fit of ${ui.asideWhen(f.asked.at)}. ${nearWords(f, { brief: true })}`, '');
    },
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    renderFit, fitGo, renderFitShow, drawFit,
  });
}(RtmUI));
