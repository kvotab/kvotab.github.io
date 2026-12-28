/* ==========================================================================
   RTM.HTML, THE PAGE: THE UNCERTAINTY TAB

   The Uncertainty tab: its settings, the draws, the runs asked of the worker as
   a sweep, and what they give drawn.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // rtm-ui-core.js
    $, Plotly, esc, howMany, quantile, redraw, ownNumber, state, TABS, CHARTS, saveState, infoRefresh, setStatus, setProgress,
    timesOf, fmtNumber, typedNumber, timeTitle, showT,
    // rtm-ui-libs.js
    loadModule,
    // rtm-ui-solver.js
    solverPayload,
    // rtm-ui-lanes.js
    manyRuns, cameOf, whyFewer, runsSaid,
    // rtm-ui-charts.js
    quantityOf, isQuantity, labelOf, inFigures, underPointer, placeOf, placeSaid, asCompiled, unitOf, ownUnit, titleOf, cellOptions,
    measured, PLOT_CONFIG, chartTheme, themeColors, hue, hueNumbers, baseLayout, stretchOf, inLength, firstChange, unheldNote, unheldRuns,
    // rtm-ui-sweeps.js
    tuneOptions, tuneChoices, nextChoice, swVary, swVaryLabel, swCurrent, runSeries, renderRunsKey, runsLack, followed,
  } = ui;

  /* ---------------------------------------------------------------------
     Uncertainty: the model run for draws of what is uncertain, and the runs
     drawn as bands, as Gibbs Studio's Monte Carlo

     Each number given a distribution is drawn by distributions.html's own
     engine (distributions/js/, loaded when first needed), each
     from a stream of its own, by Latin hypercube, Sobol or simple random;
     numbers from a fit are drawn together with its correlations, through a
     Gaussian copula. The worker runs the draws as a sweep (rtmSweep, the
     draws given), each run read at the same times so that the bands are
     taken across runs at each of them.
     --------------------------------------------------------------------- */
  state.unResult = null;
  // What is drawn as a table, and as `file` what a file of it is of.
  let unTableNow = null;
  TABS.uncertainty = { show: () => { renderUn(); renderUnShow(); unAgain(); drawUn(); } };
  CHARTS.uncertainty = { plot: 'rtmChartUn', draw: () => drawUn(), note: 'rtmUnNote', name: 'uncertainty', table: () => unTableNow,
    file: () => ['uncertainty', ...(unTableNow ? unTableNow.file : [])],
    asked: () => (state.unResult ? { asked: state.unResult.asked, said: 'These runs were made', again: ['Run them again', 'rtm:unGo'],
      textIs: 'the model text the runs were made from', about: 'about the runs', rows: () => unRecord(state.unResult) } : null) };
  state.unBusy = false;
  const UN_MAX = 8;
  // The families offered, and what each row's three fields are for them.
  const UN_FAMILIES = {
    normal: { label: 'normal', fields: ['mean', 'SD'] },
    lognormal: { label: 'lognormal', fields: ['median', '× or ÷'] },
    uniform: { label: 'uniform', fields: ['from', 'to'] },
    loguniform: { label: 'log-uniform', fields: ['from', 'to'] },
    triangular: { label: 'triangular', fields: ['from', 'most likely', 'to'] },
  };

  /** distributions.html's engine, loaded once: the distributions and the sampling schemes. */
  let unEngine = null;
  async function distributionsEngine() {
    if (!unEngine) {
      const what = 'the distributions to draw from';
      unEngine = Promise.all([loadModule('distributions/js/dist.js', what), loadModule('distributions/js/sampling.js', what)])
        .then(([dist, sampling]) => ({ makeDistribution: dist.makeDistribution, uniforms: sampling.uniforms }))
        .catch((e) => { unEngine = null; throw e; });
    }
    return unEngine;
  }

  /** A row's distribution as distributions.html specifies one. */
  function unSpec(row) {
    const [a, b, c] = [row.a, row.b, row.c].map((v) => typedNumber(v));
    if (row.family === 'normal') return { family: 'normal', params: { mu: a, sigma: b } };
    if (row.family === 'lognormal') {
      if (!(a > 0)) throw new Error('a lognormal\'s median is above zero');
      if (!(b > 1)) throw new Error('a lognormal\'s factor, its median times or over at one standard deviation, is above 1');
      return { family: 'lognormal', params: { mu: Math.log(a), sigma: Math.log(b) } };
    }
    if (row.family === 'uniform') return { family: 'uniform', params: { a, b } };
    if (row.family === 'loguniform') return { family: 'loguniform', params: { a, b } };
    return { family: 'triangular', params: { a, c: b, b: c } };
  }

  /** A new row's distribution about the value the text gives: a log K normal by 0.2, a number above zero lognormal ×/÷ 2. */
  function unDefault(what) {
    const c = swCurrent(what);
    if (what.startsWith('logK:')) return { family: 'normal', a: fmtNumber(c === null ? 0 : c), b: '0.2', c: '' };
    if (c !== null && c > 0) return { family: 'lognormal', a: fmtNumber(c), b: '2', c: '' };
    return { family: 'normal', a: fmtNumber(c === null ? 0 : c), b: fmtNumber(Math.max(Math.abs(c || 0) * 0.1, 1e-12)), c: '' };
  }

  function renderUn() {
    const u = state.unc;
    const m = state.compiled;
    const groups = tuneChoices();
    const all = groups.flatMap((g) => g.items.map((it) => it.value));
    const first = all.find((v) => v.startsWith('parameter:')) || all.find((v) => v.startsWith('rate:'))
      || all.find((v) => v.startsWith('logK:')) || all[0] || '';
    if (!u.rows.length && first) u.rows.push({ what: first, ...unDefault(first) });
    // With no model to say what it has, what is chosen stays.
    for (const row of u.rows) if (all.length && !all.includes(row.what)) Object.assign(row, { what: first, ...unDefault(first) });
    const opts = (chosen) => tuneOptions(groups, chosen);
    redraw($('rtmUnRows'), u.rows.map((row, i) => {
      const fam = UN_FAMILIES[row.family] || UN_FAMILIES.normal;
      const fields = fam.fields.map((label, j) => `${esc(label)} <input type="text" class="rtm-dg-num" data-row="${i}" `
        + `data-field="${'abc'[j]}" aria-label="${esc(label)}" value="${esc(row['abc'[j]])}" data-on-change="rtm:unSettings">`).join(' ');
      return `<span class="rtm-fit-row">${i ? 'and' : 'Draw'} <select data-row="${i}" data-of="${ownNumber(row)}" data-field="what" aria-label="what is uncertain" `
        + `data-on-change="rtm:unSettings">${opts(row.what)}</select> from a <select data-row="${i}" data-field="family" `
        + `aria-label="its distribution" data-on-change="rtm:unSettings">${Object.entries(UN_FAMILIES).map(([id, f]) => `<option `
        + `value="${id}"${id === row.family ? ' selected' : ''}>${f.label}</option>`).join('')}</select> ${fields}`
        + `${u.rows.length > 1 ? ` <button type="button" class="rtm-btn secondary small rtm-fit-x" data-row="${i}" data-on-click="rtm:unRemove" `
          + 'aria-label="Leave it out">×</button>' : ''}</span>`;
    }).join(''));
    $('rtmUnAdd').hidden = u.rows.length >= UN_MAX;
    $('rtmUnFromFit').disabled = !state.fitResult;
    $('rtmUnN').value = u.n;
    $('rtmUnScheme').value = u.scheme;
    $('rtmUnSeed').value = u.seed;
    if (m && !(u.cell < m.fracture)) u.cell = m.fracture - 1;
    $('rtmUnCell').innerHTML = cellOptions(m, u.cell);
    $('rtmUnCellWrap').hidden = !m || m.fracture < 2;
    // The fit's correlations go with its numbers as it gave them, in its order: changed, they no longer apply.
    $('rtmUnCorrWrap').hidden = !unCorrApplies() || u.rows.length < 2;
    $('rtmUnCorr').checked = u.useCorr;
    $('rtmUnGo').disabled = state.unBusy;
  }

  /** Whether the rows are the last fit's numbers, in its order, so that its correlations apply. */
  function unCorrApplies(u = state.unc) {
    const c = u.corr;
    return !!(c && c.whats.length === u.rows.length && c.whats.every((w, i) => u.rows[i].what === w));
  }

  function readUn() {
    const u = state.unc;
    document.querySelectorAll('#rtmUnRows [data-row]').forEach((el) => {
      const row = u.rows[Number(el.dataset.row)];
      const f = el.dataset.field;
      if (!row || !f) return;
      if (f === 'what') {
        if (el.value !== row.what) Object.assign(row, { what: el.value, ...unDefault(el.value) });
      } else if (f === 'family') {
        if (el.value !== row.family) {
          // A new family about the old centre: its middle where it has one, and a spread like the old one.
          const centre = typedNumber(row.family === 'uniform' || row.family === 'loguniform' ? row.a : row.family === 'triangular' ? row.b : row.a);
          const c = Number.isFinite(centre) ? centre : (swCurrent(row.what) || 0);
          row.family = el.value;
          if (el.value === 'normal') Object.assign(row, { a: fmtNumber(c), b: fmtNumber(Math.max(Math.abs(c) * 0.1, 1e-12)), c: '' });
          else if (el.value === 'lognormal') Object.assign(row, { a: fmtNumber(c > 0 ? c : 1), b: '2', c: '' });
          else if (el.value === 'triangular') Object.assign(row, { a: fmtNumber(c > 0 ? c / 2 : c - 1), b: fmtNumber(c), c: fmtNumber(c > 0 ? c * 2 : c + 1) });
          else Object.assign(row, { a: fmtNumber(c > 0 ? c / 2 : c - 1), b: fmtNumber(c > 0 ? c * 2 : c + 1), c: '' });
        }
      } else row[f] = el.value.trim();
    });
    u.n = $('rtmUnN').value.trim();
    u.scheme = $('rtmUnScheme').value;
    u.seed = $('rtmUnSeed').value.trim();
    u.cell = Number($('rtmUnCell').value) || 0;
    u.useCorr = $('rtmUnCorr').checked;
  }

  /** The last fit's numbers as rows, each about its fitted value by its standard error, and its correlations with them. */
  function unFromFit() {
    if (!state.fitResult) return;
    const rows = state.fitResult.params.filter((p) => p.se !== null && Number.isFinite(p.se));
    if (!rows.length) { setStatus('The last fit gave no standard errors to draw from.', 'error'); return; }
    state.unc.rows = rows.map((p) => ({ what: `${p.kind}:${p.name}`, family: p.logged ? 'lognormal' : 'normal',
      a: String(Number(p.value.toPrecision(6))), b: String(Number((p.logged ? 10 ** p.se : p.se).toPrecision(6))), c: '' }));
    const idx = rows.map((p) => state.fitResult.params.indexOf(p));
    state.unc.corr = state.fitResult.corr ? { whats: state.unc.rows.map((r) => r.what), m: idx.map((a) => idx.map((b) => state.fitResult.corr[a][b])) } : null;
    state.unc.useCorr = true;
    saveState();
    renderUn();
  }

  /** The lower triangle L of a symmetric positive definite C = L L^T, or null. */
  function cholesky(C) {
    const n = C.length;
    const L = Array.from({ length: n }, () => new Float64Array(n));
    for (let i = 0; i < n; i++) {
      for (let j = 0; j <= i; j++) {
        let v = C[i][j];
        for (let k = 0; k < j; k++) v -= L[i][k] * L[j][k];
        if (i === j) { if (!(v > 0)) return null; L[i][i] = Math.sqrt(v); } else L[i][j] = v / L[j][j];
      }
    }
    return L;
  }

  /** The draws: a value of each row of u, the settings, to a run, by the scheme, from the seed, each row a stream of its own. */
  async function unDraws(u) {
    const n = Math.round(Number(u.n));
    if (!(n >= 2 && n <= 2000)) throw new Error('Runs: from 2 to 2000.');
    const seed = Math.round(Number(u.seed));
    if (!Number.isFinite(seed)) throw new Error('The seed is a whole number.');
    const E = await distributionsEngine();
    const letters = 'ABCDEFGHIJKLMNOP';
    const D = u.rows.map((row) => {
      try { return E.makeDistribution(unSpec(row)); } catch (e) { throw new Error(`${swVaryLabel(swVary(row.what))}: ${e.message}`); }
    });
    const us = u.rows.map((row, j) => E.uniforms(u.scheme, n, seed, letters[j]));
    // Drawn together: the uniforms made normal, correlated by the fit's matrix, and made uniform again.
    if (u.useCorr && unCorrApplies(u) && u.rows.length > 1) {
      const L = cholesky(u.corr.m);
      if (!L) throw new Error('The fit\'s correlations make no correlation matrix: draw the numbers apart.');
      const N = E.makeDistribution({ family: 'normal', params: { mu: 0, sigma: 1 } });
      for (let i = 0; i < n; i++) {
        const z = us.map((w) => N.at(w.u[i], w.uc[i]));
        us.forEach((w, j) => {
          let v = 0;
          for (let k = 0; k <= j; k++) v += L[j][k] * z[k];
          w.u[i] = N.cdf(v);
          w.uc[i] = N.sf(v);
        });
      }
    }
    return Array.from({ length: n }, (_, i) => D.map((d, j) => d.at(us[j].u[i], us[j].uc[i])));
  }

  /** What was drawn and how, as the files saved of it have it: [[what, value]]. */
  function unRecord(r) {
    const scheme = { lhs: 'a Latin hypercube', sobol: 'Sobol’s sequence' }[r.scheme] || 'simple random draws';
    return [
      ['What was drawn', r.rows.map((row) => { const f = UN_FAMILIES[row.family] || UN_FAMILIES.normal;
        return `${swVaryLabel(swVary(row.what))}: ${f.label}, ${f.fields.map((name, i) => `${name} ${[row.a, row.b, row.c][i]}`).join(', ')}`; }).join('; ')],
      ['How', `${r.n} draws by ${scheme}, seed ${r.seed}${r.corr ? ', with the correlations that the fit found' : ''}${r.withBase ? '; and the model as it is written' : ''}`],
      ['Runs', runsSaid(r.reply)],
      ['Followed through each run', followed(r.of.model, r.asked.cell)],
    ];
  }

  /** What was not run, where every draw was. */
  const unLacks = 'the model as it is written';

  async function unGo() {
    if (state.unBusy || state.running) return;
    if (!state.compiled) { setStatus('The model does not compile: there is nothing to run.', 'error'); return; }
    // As they were asked for: the rows, the scheme and the seed can be changed for the next while these are drawn and run.
    const u = { ...state.unc, rows: state.unc.rows.map((r) => ({ ...r })) };
    const { text, modelNumber } = state;
    const vary = u.rows.map((row) => swVary(row.what));
    if (new Set(u.rows.map((r) => r.what)).size < vary.length) { setStatus('The same number is drawn twice: name each once.', 'error'); return; }
    let solver;
    try { solver = solverPayload(); } catch (e) { setStatus(e.message, 'error'); return; }
    // The model as it is written runs first, for reference, where the text gives each number.
    const base = vary.map((v) => swCurrent(`${v.kind}:${v.name}`));
    const withBase = base.every((v) => v !== null);
    const tend = solver.tend > 0 ? solver.tend : state.compiled.settings.TEND;
    // Under way from the press: what draws may have to be fetched first, and a second press meanwhile asks for nothing more.
    state.unBusy = true;
    setStatus('Drawing the values…');
    let draws;
    try { draws = await unDraws(u); } catch (e) {
      state.unBusy = false;
      setStatus(`The draws could not be made: ${e.message}`, 'error');
      return;
    }
    // Another model since, or a run of this one begun.
    if (state.modelNumber !== modelNumber || state.running) { state.unBusy = false; return; }
    // Every run read at the same times: evenly over the run, and evenly in the logarithm over its last six decades.
    const times = [...new Set([...Array.from({ length: 101 }, (_, i) => (tend * i) / 100),
      ...Array.from({ length: 81 }, (_, i) => tend * 10 ** (-6 + (6 * i) / 80))].map((x) => Number(x.toPrecision(12))))].sort((a, b) => a - b);
    state.running = true;
    $('rtmRun').disabled = true;
    $('rtmStop').disabled = false;
    $('rtmUnGo').disabled = true;
    setProgress(0);
    const combos = withBase ? [base, ...draws] : draws;
    const of = asCompiled();
    const asked = ui.askedNow(text, { solver, m: of.model, cell: u.cell });
    setStatus(`Running ${combos.length} times…`);
    try {
      // (Read at the times asked for, a run keeps few points of its own: RTM's worker, rtmSweep.)
      const reply = await manyRuns({ total: combos.length, m: of.model, points: 1000 + times.length,
        message: (list) => ({ type: 'sweep', text, solver, vary, combos: list.map((i) => combos[i]), times, cell: u.cell }), is: (i) => ({ values: combos[i] }) });
      setProgress(null);
      // Stopped, it may have ended before the model as written, or a single draw, was run.
      const first = withBase && !!reply.runs.length && !reply.runs[0].nth;
      const runs = reply.runs.slice(first ? 1 : 0);
      if (!runs.length) return;
      state.unResult = { reply, of, vary, withBase: first, rows: u.rows, n: draws.length, scheme: u.scheme, seed: u.seed,
        corr: u.useCorr && unCorrApplies(u) && u.rows.length > 1, asked };
      // A run of the uncertainty by its name: the model as written, or its draw.
      const uh = unheldRuns(reply.runs);
      const unheld = uh.worst ? unheldNote(uh.worst.unheld, { off: uh.off, of: uh.of,
        runName: first && uh.at === 0 ? 'the model as written' : `draw ${uh.worst.nth + (withBase ? 0 : 1)}` }) : '';
      setStatus(...cameOf(reply, { runs, asked: draws.length, failedSaid: (run) => `the first that failed: ${run.error}`, unheld, lacks: unLacks }));
      renderUnShow();
      drawUn();
    } catch (e) {
      setProgress(null);
      setStatus(`The runs could not be made: ${e.message}`, 'error');
    } finally {
      state.unBusy = false;
      state.running = false;
      $('rtmRun').disabled = false;
      $('rtmStop').disabled = true;
      $('rtmUnGo').disabled = false;
      ui.tellRun();
    }
  }

  function renderUnShow() {
    $('rtmUnShowBar').hidden = !state.unResult;
    if (!state.unResult) return;
    const u = state.unc;
    const column = state.unResult.reply.runs.some((r) => r.ok && r.nf > 1);
    if (u.show === 'profile' && !column) u.show = 'time';
    $('rtmUnShow').querySelector('option[value="profile"]').hidden = !column;
    $('rtmUnShow').value = u.show;
    renderRunsKey(u, $('rtmUnKey'));
    $('rtmUnOf').value = u.of;
    $('rtmUnOfWrap').hidden = u.show === 'time' || u.show === 'profile';
    $('rtmUnLogTWrap').hidden = u.show !== 'time';
    $('rtmUnLogYWrap').hidden = u.show === 'matters' || u.show === 'indices' || (isQuantity(u.key) && quantityOf(u.key).axis === 'index');
  }

  /** The type-7 percentile p (0 to 100) of sorted values. */
  function percentile(sorted, p) {
    return sorted.length ? quantile(sorted, p / 100) : null;
  }

  /** Spearman's rank correlation of two lists: Pearson's of their ranks, ties given the mean of their ranks. */
  function spearman(x, y) {
    const rank = (v) => {
      const idx = v.map((_, i) => i).sort((a, b) => v[a] - v[b]);
      const r = new Array(v.length);
      for (let i = 0; i < idx.length;) {
        let j = i;
        while (j + 1 < idx.length && v[idx[j + 1]] === v[idx[i]]) j++;
        for (let k = i; k <= j; k++) r[idx[k]] = (i + j) / 2;
        i = j + 1;
      }
      return r;
    };
    const rx = rank(x);
    const ry = rank(y);
    const n = x.length;
    const mx = rx.reduce((a, b) => a + b, 0) / n;
    const my = ry.reduce((a, b) => a + b, 0) / n;
    let sxy = 0;
    let sxx = 0;
    let syy = 0;
    for (let i = 0; i < n; i++) { sxy += (rx[i] - mx) * (ry[i] - my); sxx += (rx[i] - mx) ** 2; syy += (ry[i] - my) ** 2; }
    return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : 0;
  }

  const UN_P = [5, 25, 50, 75, 95];

  /*
    Sensitivity indices of one value of the runs, worked out in the page from
    the runs as they are (rtm/js/rtm-gsa/indices.js, loaded when first
    needed): each number drawn, and a dummy drawn beside them that no run
    used -- the size chance alone gives an index with this many runs. The
    bootstrap's resamples and the dummy's draws come from the tab's seed.
  */
  const GSA_URL = 'rtm/js/rtm-gsa/indices.js?v=20261110b';
  let unIndicesBusy = null;
  /** Indices that wait for a part of the page which did not come: asked for again as the tab is opened, or when there is a connection. */
  function unAgain() {
    const all = state.unResult && state.unResult.indices;
    for (const [sig, got] of all || []) if (got.missing) all.delete(sig);
  }
  window.addEventListener('online', () => { unAgain(); if (state.tab === 'uncertainty' && state.unResult) drawUn(); });
  async function unIndicesAsk(sig, ok) {
    const res = state.unResult;
    if (!res || unIndicesBusy) return;
    if (!res.indices) res.indices = new Map();
    const y = ok.map(([, v]) => v);
    if (ok.length < 20) {
      res.indices.set(sig, { error: `${ok.length} runs: sensitivity indices need 20 at the least, and are rough below a few hundred.` });
      drawUn();
      return;
    }
    if (Math.max(...y) === Math.min(...y)) {
      res.indices.set(sig, { error: 'the value is the same in every run: nothing drawn moves it.' });
      drawUn();
      return;
    }
    unIndicesBusy = sig;
    res.indices.set(sig, { busy: true });
    const seed = Number(state.unc.seed) || 1;
    try {
      const I = await loadModule(GSA_URL, 'what works them out');
      // The dummy's draws, a stream of their own apart from the bootstrap's.
      const next = I.seeded(seed + 7919);
      const xs = [...res.vary.map((_, j) => ok.map(([r]) => r.values[j])), ok.map(() => next())];
      const out = await I.indicesOf(xs, y, { boots: 100, seed, pause: async (j, of) => {
        setStatus(`Working out the sensitivity indices: ${j + 1} of ${of} numbers…`);
        await new Promise((r) => setTimeout(r, 0));
      } });
      res.indices.set(sig, out);
      setStatus(`Sensitivity indices worked out from ${ok.length} runs, each with a 95 % interval from ${out.boots} bootstrap resamples.`,
        'ok');
    } catch (e) {
      res.indices.set(sig, { error: `the sensitivity indices could not be worked out: ${e.message}`, missing: !!e.missing });
    } finally {
      unIndicesBusy = null;
      if (state.unResult === res && state.tab === 'uncertainty') drawUn();
    }
  }

  function drawUn() {
    if (!Plotly.there) return;
    const plot = $('rtmChartUn');
    const empty = $('rtmUnEmpty');
    const note = $('rtmUnNote');
    unTableNow = null;
    if (!state.unResult) {
      Plotly.purge(plot);
      plot.hidden = true;
      empty.hidden = false;
      note.textContent = '';
      return;
    }
    empty.hidden = true;
    plot.hidden = false;
    timesOf(state.unResult.of.model, () => drawSpread(plot, note));
  }

  /** The spread of the runs, as the bar over the chart asks for it. */
  function drawSpread(plot, note) {
    const u = state.unc;
    const rp = state.unResult.reply;
    const base = state.unResult.withBase && rp.runs[0].ok ? rp.runs[0] : null;
    const runs = rp.runs.slice(state.unResult.withBase ? 1 : 0).filter((r) => r.ok);
    const key = u.key;
    if (runsLack(rp, key, plot, note)) return;
    const q = isQuantity(key) ? quantityOf(key) : null;
    const index = !!(q && q.axis === 'index');
    const logY = $('rtmUnLogY').checked && !index;
    // In the model's own unit, as the runs came out; and the cell they were kept at.
    const ofModel = state.unResult.of;
    const yTitle = titleOf(ofModel, key, ownUnit(ofModel));
    const unit = unitOf(ofModel, key, ownUnit(ofModel));
    // A column of it: the thing, its unit, the cell the runs were kept at, and when.
    const headed = (how, when = '', where = placeOf(ofModel.model, rp.cell)) => RtmNames.head([labelOf(key), how].filter(Boolean).join(', '), unit, where, when);
    const place = placeOf(ofModel.model, rp.cell);
    const at = placeSaid(ofModel.model, rp.cell);
    const said = `${labelOf(key)}${at}`;
    const layout = baseLayout();
    layout.hovermode = 'closest';
    const c = themeColors();
    // The runs in the colour of what is drawn; on them, in another shade of it or in the text's, what is to be seen through them.
    const own = hue(hueNumbers([key])(key));
    const failedNote = rp.runs.length - (state.unResult.withBase ? 1 : 0) > runs.length
      ? `; ${rp.runs.length - (state.unResult.withBase ? 1 : 0) - runs.length} failed and are left out` : '';
    const fewerNote = whyFewer(rp, state.unResult.n - rp.runs.length + (state.unResult.withBase ? 1 : 0), unLacks);
    const what = `${howMany(runs.length, 'run')}, drawn by ${{ lhs: 'Latin hypercube', sobol: 'Sobol', random: 'simple random' }[state.unResult.scheme]}`
      + `${state.unResult.corr ? ' with the fit\'s correlations' : ''}${failedNote}${fewerNote ? `; ${fewerNote}` : ''}`;
    if (u.show === 'time' || u.show === 'profile') {
      const where = u.show === 'time' ? 'cell' : 'end';
      const series = runs.map((r) => runSeries(rp, r, key, where));
      const xs = u.show === 'time' ? Array.from(runs[0].t) : Array.from(runs[0].centres);
      const bands = UN_P.map((p) => xs.map((_, i) => {
        const vals = series.map((s) => s[i]).filter((v) => Number.isFinite(v) && (!logY || v > 0)).sort((a, b) => a - b);
        return percentile(vals, p);
      }));
      const logT = u.show === 'time' && $('rtmUnLogT').checked;
      // A log axis from before the first of the runs begins to move (firstChange).
      const from = logT ? firstChange(xs, series.map((s) => (i) => s[i])) : 0;
      const keep = xs.map((x) => !logT || (x > 0 && x >= from));
      const X = xs.filter((_, i) => keep[i]).map((x) => (u.show === 'time' ? showT(x) : x));
      const B = bands.map((b) => b.filter((_, i) => keep[i]));
      const hover = (words) => `${words}: %{y:${underPointer(key).yhoverformat}}<extra></extra>`;
      const traces = [
        { type: 'scatter', mode: 'lines', x: X, y: B[0], line: { width: 0 }, hoverinfo: 'skip', showlegend: false },
        { type: 'scatter', mode: 'lines', name: '5 to 95 %', x: X, y: B[4], line: { width: 0 }, fill: 'tonexty',
          fillcolor: RtmLook.tint(own, 0.18), hovertemplate: hover('95 %') },
        { type: 'scatter', mode: 'lines', x: X, y: B[1], line: { width: 0 }, hoverinfo: 'skip', showlegend: false },
        { type: 'scatter', mode: 'lines', name: '25 to 75 %', x: X, y: B[3], line: { width: 0 }, fill: 'tonexty',
          fillcolor: RtmLook.tint(own, 0.35), hovertemplate: hover('75 %') },
        { type: 'scatter', mode: 'lines', name: 'the median', x: X, y: B[2], line: { color: RtmLook.shades(own, 2, chartTheme())[1], width: 2 },
          hovertemplate: hover('median') },
      ];
      if (base) {
        const y = runSeries(rp, base, key, where).filter((_, i) => keep[i]);
        traces.push({ type: 'scatter', mode: 'lines', name: 'the model as written', x: X, y, line: { color: c.text, width: 1.2, dash: 'dash' }, ...underPointer(key) });
      }
      // What <DATA> measured there: at the cell kept, or along the column at the end of the run.
      if (u.show === 'time') {
        for (const d of measured('time', key)) {
          if ((d.tab.cell || 0) !== u.cell || (d.tab.layer || 0) !== 0) continue;
          traces.push({ type: 'scatter', mode: 'markers', name: 'measured', x: d.x.map(showT), y: d.y,
            marker: { size: 8, symbol: 'circle-open', color: c.text, line: { width: 1.6 } }, ...underPointer(key) });
        }
      }
      layout.xaxis.type = logT ? 'log' : 'linear';
      layout.xaxis.title = { text: u.show === 'time' ? timeTitle() : RtmColumn.title(rp.column), font: { size: 11 } };
      layout.xaxis.uirevision = stretchOf(layout.xaxis.title.text, xs[xs.length - 1]);
      layout.yaxis.type = logY ? 'log' : 'linear';
      layout.yaxis.title = { text: yTitle, font: { size: 11 } };
      // Where the material changes along the column, a thin line.
      const turns = u.show === 'time' ? [] : RtmColumn.shared(runs.map((r) => r.changes));
      layout.shapes = RtmColumn.lines(turns, c.text);
      layout.meta = { says: u.show === 'time' ? `The spread of ${said} against time, over ${howMany(runs.length, 'run')}`
        : `The spread of ${labelOf(key)} along the column at the end, over ${howMany(runs.length, 'run')}` };
      if (u.show !== 'time') inLength(traces, layout, RtmColumn.at(rp.column, rp.column.length));
      Plotly.react(plot, traces, layout, PLOT_CONFIG);
      const ofBand = (how) => (u.show === 'time' ? headed(how) : headed(how, 'the end of the run', ''));
      unTableNow = { head: [u.show === 'time' ? timeTitle() : RtmColumn.title(rp.column), ...UN_P.map((p) => ofBand(`${p} % of the runs below it`)),
        ...(base ? [ofBand('the model as written')] : [])], file: [key, u.show === 'time' ? 'time' : 'distance'],
      rows: xs.map((x, i) => [u.show === 'time' ? showT(x) : x, ...bands.map((b) => b[i]), ...(base ? [runSeries(rp, base, key, where)[i]] : [])]), ...(u.show === 'time' ? {} : { lengths: [0] }) };
      note.textContent = [what, u.show === 'time' ? place : 'the end of each run', turns.length ? RtmColumn.lined(turns, rp.column) : '']
        .filter(Boolean).join('; ');
      return;
    }
    // One value of each run: its value at the end at the cell, its largest or its smallest.
    const summary = (r) => {
      const y = runSeries(rp, r, key, 'cell').filter(Number.isFinite);
      if (!y.length) return null;
      return u.of === 'max' ? y.reduce((a, b) => Math.max(a, b)) : u.of === 'min' ? y.reduce((a, b) => Math.min(a, b))
        : y[y.length - 1];
    };
    const vals = runs.map(summary);
    const ok = runs.map((r, i) => [r, vals[i]]).filter(([, v]) => v !== null && Number.isFinite(v));
    const ofText = { end: 'at the end', max: 'its largest', min: 'its smallest' }[u.of];
    const labels = state.unResult.vary.map(swVaryLabel);
    unTableNow = { head: ['run', ...labels, u.of === 'end' ? headed('', 'the end of the run') : headed(ofText)],
      file: [key, u.of, { spread: 'spread', matters: 'what matters' }[u.show] || 'runs'],
      rows: ok.map(([r, v], i) => [i + 1, ...r.values, v]) };
    if (u.show === 'spread') {
      const sorted = ok.map(([, v]) => v).sort((a, b) => a - b);
      const useLog = logY && sorted[0] > 0;
      const shown = useLog ? sorted.map(Math.log10) : sorted;
      const marks = [5, 50, 95].map((p) => percentile(sorted, p));
      const traces = [{ type: 'histogram', x: shown, marker: { color: RtmLook.tint(own, 0.6), line: { color: own, width: 1 } },
        name: 'the runs', nbinsx: Math.min(40, Math.max(8, Math.round(Math.sqrt(sorted.length) * 2))), hovertemplate: '%{x}: %{y} runs<extra></extra>' }];
      layout.shapes = marks.map((v, i) => ({ type: 'line', xref: 'x', yref: 'paper', x0: useLog ? Math.log10(v) : v, x1: useLog ? Math.log10(v) : v,
        y0: 0, y1: 1, line: { color: own, width: i === 1 ? 2 : 1, dash: i === 1 ? 'solid' : 'dot' } }));
      if (base) {
        const bv = summary(base);
        if (bv !== null && Number.isFinite(bv) && (!useLog || bv > 0)) {
          layout.shapes.push({ type: 'line', xref: 'x', yref: 'paper', x0: useLog ? Math.log10(bv) : bv, x1: useLog ? Math.log10(bv) : bv,
            y0: 0, y1: 1, line: { color: c.text, width: 1.2, dash: 'dash' } });
        }
      }
      layout.xaxis.title = { text: `${useLog ? 'log₁₀ ' : ''}${yTitle}, ${ofText}${at}`, font: { size: 11 } };
      layout.yaxis.title = { text: 'runs', font: { size: 11 } };
      layout.yaxis.uirevision = layout.xaxis.title.text;
      layout.bargap = 0.04;
      layout.meta = { says: `The spread of ${said}, ${ofText}, over ${howMany(sorted.length, 'run')}` };
      Plotly.react(plot, traces, layout, PLOT_CONFIG);
      const [low, mid, high] = marks.map((v) => `${inFigures(key, v)}${unit ? ` ${unit}` : ''}`);
      note.textContent = `${what}; 5 % ${low}, the median ${mid}, 95 % ${high}`
        + `${base ? '; the dashed line the model as written' : ''}`;
      return;
    }
    if (u.show === 'indices') {
      // The sensitivity indices of the value, worked out once for each value asked of these runs.
      const sig = `${key}|${u.of}|${rp.cell}`;
      const got = state.unResult.indices && state.unResult.indices.get(sig);
      if (!got || got.busy) {
        if (!got) unIndicesAsk(sig, ok);
        Plotly.purge(plot);
        note.textContent = `${what}; working out the sensitivity indices of ${labelOf(key)}, ${ofText}${at}…`;
        return;
      }
      if (got.error) {
        Plotly.purge(plot);
        note.textContent = `${what}; ${got.error}`;
        return;
      }
      const names = [...labels, 'a dummy: drawn, never used'];
      const kinds = [['s1', 'first-order Sobol\' index (EASI)', hue(0)], ['delta', 'Borgonovo\'s δ', hue(1)],
        ['pawn', 'PAWN, the median KS distance', hue(2)]];
      const traces = kinds.map(([k, name, col]) => ({
        type: 'bar', orientation: 'h', name, y: names, x: got.inputs.map((r) => r[k]), marker: { color: col },
        error_x: { type: 'data', symmetric: false, array: got.inputs.map((r) => r[`${k}High`] - r[k]),
          arrayminus: got.inputs.map((r) => r[k] - r[`${k}Low`]), color: c.text, thickness: 1, width: 3 },
        hovertemplate: `%{y}: %{x:.3f}<extra>${esc(name)}</extra>` }));
      const ends = got.inputs.flatMap((r) => [r.s1Low, r.s1High, r.deltaLow, r.deltaHigh, r.pawnLow, r.pawnHigh]).filter(Number.isFinite);
      Plotly.react(plot, traces, {
        ...layout, barmode: 'group', bargap: 0.25, hovermode: 'closest', meta: { says: `What ${said}, ${ofText}, is sensitive to` },
        margin: { ...layout.margin, l: Math.min(320, 40 + 7 * Math.max(...names.map((nm) => nm.length))) },
        xaxis: { ...layout.xaxis, range: [Math.min(0, ...ends) - 0.02, Math.max(1, ...ends) + 0.02], uirevision: sig,
          title: { text: `sensitivity of ${labelOf(key)}, ${ofText}, with 95 % intervals`, font: { size: 11 } } },
        yaxis: { ...layout.yaxis, automargin: true, autorange: 'reversed' } }, PLOT_CONFIG);
      unTableNow = { head: ['the number drawn', 'first-order Sobol\' index (EASI)', 'its 95 % interval from', 'to', 'Borgonovo\'s δ',
        'from', 'to', 'PAWN, the median KS distance', 'from', 'to'], file: [key, u.of, 'indices'],
      rows: names.map((nm, j) => {
        const r = got.inputs[j];
        return [nm, r.s1, r.s1Low, r.s1High, r.delta, r.deltaLow, r.deltaHigh, r.pawn, r.pawnLow, r.pawnHigh];
      }),
      extra: [{ name: 'runs', head: unTableNow.head, rows: unTableNow.rows }] };
      const dummy = got.inputs[got.inputs.length - 1];
      note.textContent = `${what}; with ${labelOf(key)}, ${ofText}${at}, from ${got.boots} bootstrap resamples: `
        + `${labels.map((l, j) => `${l} S1 ${got.inputs[j].s1.toFixed(3)}, δ ${got.inputs[j].delta.toFixed(3)}`).join('; ')}; `
        + `the dummy, how large chance alone makes them, S1 ${dummy.s1.toFixed(3)}, δ ${dummy.delta.toFixed(3)}, PAWN ${dummy.pawn.toFixed(3)}`;
      return;
    }
    // What matters: Spearman's rank correlation of each number drawn with the value.
    const rho = state.unResult.vary.map((_, j) => spearman(ok.map(([r]) => r.values[j]), ok.map(([, v]) => v)));
    Plotly.react(plot, [{ type: 'bar', orientation: 'h', x: rho, y: labels, marker: { color: rho.map((v) => hue(v < 0 ? RtmLook.ROLES.minus : RtmLook.ROLES.plus)) },
      hovertemplate: '%{y}: %{x:.3f}<extra></extra>' }], {
      ...layout, margin: { ...layout.margin, l: Math.min(320, 40 + 7 * Math.max(...labels.map((s) => s.length))) },
      meta: { says: `What ${said}, ${ofText}, goes with` },
      xaxis: { ...layout.xaxis, range: [-1, 1], title: { text: `Spearman's rank correlation with ${labelOf(key)}, ${ofText}`, font: { size: 11 } } },
      yaxis: { ...layout.yaxis, automargin: true } }, PLOT_CONFIG);
    unTableNow = { ...unTableNow, head: [...unTableNow.head], rows: unTableNow.rows };
    note.textContent = `${what}; with ${labelOf(key)}, ${ofText}${at}: ${labels.map((l, j) => `${l} ${rho[j].toFixed(3)}`).join(', ')}`;
  }

  /* ---------------------------------------------------------------------
     Actions
     --------------------------------------------------------------------- */
  registerActions({
    'rtm:unSettings': () => { readUn(); saveState(); renderUn(); infoRefresh(); },
    'rtm:unAdd': () => {
      readUn();
      const taken = new Set(state.unc.rows.map((r) => r.what));
      const next = nextChoice(taken);
      if (next && state.unc.rows.length < UN_MAX) state.unc.rows.push({ what: next, ...unDefault(next) });
      saveState();
      renderUn();
    },
    'rtm:unRemove': (ev, el) => {
      readUn();
      state.unc.rows.splice(Number(el.dataset.row), 1);
      saveState();
      renderUn();
      if (!ev.detail && document.activeElement === document.body) $('rtmUnAdd').focus({ preventScroll: true });
    },
    'rtm:unFromFit': () => unFromFit(),
    'rtm:unGo': () => { readUn(); saveState(); renderUn(); unGo(); },
    'rtm:unRedraw': () => {
      const u = state.unc;
      u.show = $('rtmUnShow').value;
      u.key = $('rtmUnKey').value;
      u.of = $('rtmUnOf').value;
      saveState();
      renderUnShow();
      drawUn();
      infoRefresh();
    },
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    UN_FAMILIES, renderUn, unGo,
  });
}(RtmUI));
