/* ==========================================================================
   RTM.HTML, THE PAGE: THE SWEEPS TAB

   The Sweeps tab: its settings, the runs asked of the worker, and each way of
   drawing them. What a sweep can vary (tuneChoices) is what a fit can fit and
   what the uncertainty runs can draw: the Fit and Uncertainty tabs read it
   from here.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // rtm-ui-core.js
    $, Plotly, esc, state, TABS, CHARTS, saveState, request, infoRefresh, setStatus, setProgress, fmtTime, fmtNumber,
    shownTime, timeTitle, showT,
    // rtm-ui-solver.js
    solverPayload,
    // rtm-ui-charts.js
    speciesNames, quantityOf, isQuantity, pickerOptions, cellOptions, PLOT_CONFIG, themeColors, boxHeight, baseLayout, stretchOf, chartTable,
    firstChange, beginAxis, unheldNote, unheldRuns,
  } = ui;

  /* ---------------------------------------------------------------------
     Sweeps: the model run again for each value of what is varied, as Gibbs
     Studio's parametric runs

     The worker (rtmSweep in rtm-worker.js) puts each value into the text,
     runs it with the panel's solver settings and keeps every species and
     quantity at one cell along the run and along the column at its end;
     each way of drawing them is drawn here without running again.
     --------------------------------------------------------------------- */
  state.swResult = null;
  let swTableNow = null;
  TABS.sweep = { show: () => { renderSw(); renderSwShow(); drawSw(); } };
  CHARTS.sweep = { plot: 'rtmChartSw', note: 'rtmSwNote', name: 'sweeps', table: () => swTableNow };
  state.swBusy = false;

  /** tuneChoices' groups as a select's options, `chosen` selected; with no model to choose from, the one chosen. */
  function tuneOptions(groups, chosen) {
    if (!groups.length) return chosen ? `<option value="${esc(chosen)}" selected>${esc(swVaryLabel(swVary(chosen)))}</option>` : '';
    return groups.map((g) => `<optgroup label="${esc(g.label)}">${g.items.map((it) => `<option value="${esc(it.value)}"`
      + `${it.value === chosen ? ' selected' : ''}>${esc(it.label)}</option>`).join('')}</optgroup>`).join('');
  }

  /**
   * What a sweep can vary and a fit can fit, as <optgroup>s: the numeric
   * settings, the parameters, each species' start, what flows in, each
   * relation's and phase's log K, and each number a reaction's line names.
   */
  function tuneChoices() {
    const m = state.compiled;
    if (!m) return [];
    const kinds = (typeof RtmModel !== 'undefined' && RtmModel.SETTINGS) || {};
    const groups = [];
    // The temperature too, where the text gives it as a number: one that goes with the cell or the clock is no single number to vary.
    const settings = Object.entries(kinds).filter(([name, spec]) => ['number', 'int', 'time'].includes(spec.kind)
      || (spec.kind === 'temperature' && typeof m.settings[name] === 'number'))
      .map(([name]) => ({ value: `setting:${name}`, label: `${name}${typeof m.settings[name] === 'number' ? ` (${fmtNumber(m.settings[name])})` : ''}` }));
    groups.push({ label: 'Settings', items: settings });
    // Each label says what it is, as the closed menu shows the label alone, and the number the text gives it.
    const given = (kind, name) => {
      const v = typeof RtmModel !== 'undefined' && RtmModel.valueIn ? RtmModel.valueIn(state.text, { kind, name }) : null;
      return v === null ? '' : ` (${fmtNumber(v)})`;
    };
    if (m.parameters && m.parameters.length) {
      groups.push({ label: 'Parameters', items: m.parameters.map((p) => ({ value: `parameter:${p}`, label: `${p}${given('parameter', p)}` })) });
    }
    groups.push({ label: 'A species at the start', items: m.species.map((sp) => ({ value: `initial:${sp}`,
      label: `${sp} at the start${given('initial', sp)}` })) });
    if (m.transport) {
      groups.push({ label: 'A species flowing in', items: m.species.map((sp) => ({ value: `left:${sp}`,
        label: `${sp} flowing in${given('left', sp)}` })) });
    }
    const tunable = typeof RtmModel !== 'undefined' && RtmModel.tunables ? RtmModel.tunables(state.text) : [];
    const logKs = tunable.filter((x) => x.kind === 'logK');
    if (logKs.length) {
      groups.push({ label: 'A relation\'s log K', items: logKs.map((x) => ({ value: `logK:${x.name}`,
        label: `${swVaryLabel(x)} (${fmtNumber(x.value)})` })) });
    }
    const consts = tunable.filter((x) => x.kind === 'rate');
    if (consts.length) {
      groups.push({ label: 'A reaction\'s constant', items: consts.map((x) => ({ value: `rate:${x.name}`,
        label: `${swVaryLabel(x)} (${fmtNumber(x.value)})` })) });
    }
    return groups;
  }

  /**
   * The first of what can be varied that `taken` has not got, the likeliest first: a parameter, a reaction's constant, a
   * log K, a species' start or what flows in, and a setting last -- a batch model has CELLS, which changes nothing.
   */
  function nextChoice(taken) {
    const all = tuneChoices().flatMap((g) => g.items.map((it) => it.value)).filter((v) => !taken.has(v));
    for (const kind of ['parameter:', 'rate:', 'logK:', 'initial:', 'left:', 'setting:']) {
      const v = all.find((x) => x.startsWith(kind));
      if (v) return v;
    }
    return all[0];
  }

  /** What a sweep varies, from a choice's value: { kind, name }. */
  const swVary = (value) => {
    const i = String(value).indexOf(':');
    return i < 0 ? null : { kind: value.slice(0, i), name: value.slice(i + 1) };
  };
  const swVaryLabel = (v) => (v.kind === 'initial' ? `${v.name} at the start` : v.kind === 'left' ? `${v.name} flowing in`
    : v.kind === 'logK' ? `log K of ${v.name}` : v.kind === 'rate'
      ? `${v.name.slice(v.name.lastIndexOf(' | ') + 3)} of ${v.name.slice(0, v.name.lastIndexOf(' | '))}` : v.name);

  /**
   * The values to run: a list, "0.5, 1, 2", or a range, "1e-6 to 1e-4 in 5",
   * spaced evenly or with "log" after it in the logarithm.
   */
  function swValues(text) {
    const t = String(text).trim();
    const range = /^(\S+)\s+to\s+(\S+)\s+in\s+(\d+)(\s+log)?$/i.exec(t);
    if (range) {
      const a = Number(range[1]);
      const b = Number(range[2]);
      const n = Number(range[3]);
      if (!Number.isFinite(a) || !Number.isFinite(b) || !(n >= 2)) return null;
      if (range[4]) {
        if (!(a > 0 && b > 0)) return null;
        return Array.from({ length: n }, (_, i) => Number((a * (b / a) ** (i / (n - 1))).toPrecision(12)));
      }
      return Array.from({ length: n }, (_, i) => Number((a + ((b - a) * i) / (n - 1)).toPrecision(12)));
    }
    const list = t.split(/[\s,;]+/).filter(Boolean).map(Number);
    return list.length && list.every(Number.isFinite) ? list : null;
  }

  function renderSw() {
    const m = state.compiled;
    const w = state.sw;
    const groups = tuneChoices();
    // Each constant in turn, where the model has any.
    const eachOffered = m ? eachChoices(eachTargets()) : Object.entries(EACH_SAID).filter(([v]) => v === w.what);
    // What this model has not gives way to what it has. With no model to say -- a text that does not compile, or has not
    // yet -- what is chosen stays, and is all the menus hold.
    if (m) {
      const all = groups.flatMap((g) => g.items.map((it) => it.value));
      if (!all.includes(w.what) && !eachOffered.some(([v]) => v === w.what)) {
        w.what = (all.find((v) => v === 'setting:VELOCITY' && m.transport)
          || all.find((v) => v.startsWith('parameter:')) || all.find((v) => v.startsWith('initial:')) || all[0]);
      }
      if (w.what2 && !all.includes(w.what2)) w.what2 = '';
      if (!(w.cell < m.fracture)) w.cell = m.fracture - 1;
    }
    const opts = (chosen) => (isEach(chosen) ? tuneOptions(groups, '') : tuneOptions(groups, chosen));
    const eachOpt = eachOffered.length ? `<optgroup label="Each in turn">${eachOffered.map(([v, label]) => `<option value="${v}"`
      + `${w.what === v ? ' selected' : ''}>${esc(label)}</option>`).join('')}</optgroup>` : '';
    $('rtmSwWhat').innerHTML = eachOpt + opts(w.what);
    $('rtmSwWhat2').innerHTML = `<option value=""${w.what2 ? '' : ' selected'}>nothing else</option>${opts(w.what2)}`;
    $('rtmSwValues').value = w.values;
    $('rtmSwValues2').value = w.values2;
    $('rtmSwMore2').hidden = !w.what2;
    $('rtmSwOverWrap').hidden = isEach(w.what);
    $('rtmSwAndWrap').hidden = isEach(w.what);
    $('rtmSwCell').innerHTML = cellOptions(m, w.cell);
    $('rtmSwCellWrap').hidden = !m || m.fracture < 2;
    $('rtmSwGo').disabled = state.swBusy;
  }

  /** The value of a choice as the model has it, to start a list from. */
  function swCurrent(value) {
    const m = state.compiled;
    const v = swVary(value);
    if (!m || !v) return null;
    if (v.kind === 'setting') return typeof m.settings[v.name] === 'number' ? m.settings[v.name] : null;
    // The rest as the text gives it, which is what a sweep changes: an exchanger's capacity, not what it holds at the start.
    const given = typeof RtmModel !== 'undefined' && RtmModel.valueIn ? RtmModel.valueIn(state.text, v) : null;
    return given ? given : null;
  }

  function readSw() {
    const w = state.sw;
    const what = $('rtmSwWhat').value;
    const what2 = $('rtmSwWhat2').value;
    // A new choice starts from half, the value and twice it, where the model has one.
    // A log K a unit either side.
    const start = (value) => {
      const c = swCurrent(value);
      if (!c) return '';
      return value.startsWith('logK:') ? `${fmtNumber(c - 1)}, ${fmtNumber(c)}, ${fmtNumber(c + 1)}`
        : `${fmtNumber(c / 2)}, ${fmtNumber(c)}, ${fmtNumber(c * 2)}`;
    };
    w.values = what !== w.what ? start(what) : $('rtmSwValues').value;
    w.values2 = what2 !== w.what2 ? start(what2) : $('rtmSwValues2').value;
    w.what = what;
    w.what2 = what2;
    w.cell = Number($('rtmSwCell').value) || 0;
  }

  async function swGo() {
    if (state.swBusy || state.running) return;
    if (!state.compiled) { setStatus('The model does not compile: there is nothing to run.', 'error'); return; }
    const w = state.sw;
    if (isEach(w.what)) { await eachGo(w.what); return; }
    const vary = [swVary(w.what), ...(w.what2 ? [swVary(w.what2)] : [])];
    const lists = [swValues(w.values), ...(w.what2 ? [swValues(w.values2)] : [])];
    if (lists.some((l) => !l)) { setStatus('Give the values: a list, 0.5, 1, 2, or a range, 1e-6 to 1e-4 in 5, with log after it to space them in the logarithm.', 'error'); return; }
    if (vary.length === 2 && vary[0].kind === vary[1].kind && vary[0].name === vary[1].name) {
      setStatus('The two things varied are the same thing: give the second another, or nothing.', 'error');
      return;
    }
    const nruns = lists.reduce((n, l) => n * l.length, 1);
    if (nruns > 400) { setStatus(`${nruns} runs: 400 at most.`, 'error'); return; }
    let solver;
    try { solver = solverPayload(); } catch (e) { setStatus(e.message, 'error'); return; }
    state.swBusy = true;
    state.running = true;
    $('rtmRun').disabled = true;
    $('rtmStop').disabled = false;
    $('rtmSwGo').disabled = true;
    setProgress(0);
    setStatus(`Running ${nruns} times…`);
    const text = state.text;
    try {
      const reply = await request({ type: 'sweep', text, solver, vary, values: lists, cell: w.cell }, (p) => {
        setProgress(p.frac);
        setStatus(`Running ${p.run + 1} of ${p.runs}: ${fmtTime(p.t)} of ${fmtTime(p.tend)}, ${p.nsteps.toLocaleString()} steps`);
      });
      state.swResult = { reply, vary, lists, text };
      const failed = reply.runs.filter((r) => !r.ok);
      const uh = unheldRuns(reply.runs);
      const unheld = uh.worst ? unheldNote(uh.worst.unheld, { off: uh.off, of: uh.of, runName: swRunName(uh.worst) }) : '';
      setProgress(null);
      setStatus(`${reply.runs.length - failed.length} of ${reply.runs.length} runs done in ${reply.seconds.toFixed(2)} s`
        + `${failed.length ? `; ${swRunName(failed[0])} failed: ${failed[0].error}` : '.'}${unheld}`,
      failed.length || unheld ? 'warn' : 'ok');
      renderSwShow();
      drawSw();
    } catch (e) {
      setProgress(null);
      setStatus(`The runs could not be made: ${e.message}`, 'error');
    } finally {
      state.swBusy = false;
      state.running = false;
      $('rtmRun').disabled = false;
      $('rtmStop').disabled = true;
      $('rtmSwGo').disabled = false;
    }
  }

  /** A run's name: what was varied, and its value. */
  function swRunName(run) {
    return state.swResult.vary.map((v, d) => `${swVaryLabel(v)} = ${fmtNumber(run.values[d])}`).join(', ');
  }

  /*
    EACH CONSTANT IN TURN: every number a reaction's line names and every
    parameter given one value throughout, each raised by 1 % of itself and
    lowered by as much, one at a time, with the model as written besides --
    the worker runs them (rtmEach) and keeps every species and quantity at
    the cell, at the end and at its largest and smallest. How much each moves
    what is drawn is the change in its logarithm over the change in theirs,
    between the two runs: the per cent it changes for 1 % more of the
    constant -- for pH, an SI and the like, how much it changes. A constant
    one value put in for all would move by more than 1 % is left out, and
    the note says why: two lines with the same equation and different
    constants, a parameter with a value for each cell; and an expression or
    nought, which 1 % does not move. Each log K in turn, the same for every
    relation's and phase's log K, moved by log10 1.01 either way so that its
    K is 1 % more and 1 % less: how much a result moves is the change in its
    logarithm over the change in K's, on the same scale as the constants.
  */
  const SW_EACH = '*each';
  const SW_EACH_K = '*eachK';
  const SW_EACH_ALL = '*eachAll';
  // Each, said with no model to count them in.
  const EACH_SAID = { [SW_EACH]: 'each of its constants', [SW_EACH_K]: 'each of its log K\'s',
    [SW_EACH_ALL]: 'each of its constants and log K\'s' };
  const isEach = (v) => v === SW_EACH || v === SW_EACH_K || v === SW_EACH_ALL;
  const EACH_DELTA = 0.01;
  const EACH_LK = Math.log10(1.01);
  /** What each in turn offers, [value, label]: the constants, the log K's, and both where the model has both. */
  function eachChoices(each) {
    const nc = each.targets.length;
    const nk = each.logKs.length;
    const out = [];
    if (nc) out.push([SW_EACH, `${nc === 1 ? 'its one constant' : `each of its ${nc} constants`}, 1 % either way (${2 * nc + 1} runs)`]);
    if (nk) out.push([SW_EACH_K, `${nk === 1 ? 'its one log K' : `each of its ${nk} log K's`}, K 1 % either way (${2 * nk + 1} runs)`]);
    if (nc && nk) out.push([SW_EACH_ALL, `each of its ${nc} constant${nc === 1 ? '' : 's'} and ${nk} log K${nk === 1 ? '' : "'s"} `
      + `(${2 * (nc + nk) + 1} runs)`]);
    return out;
  }
  /**
   * The constants each in turn runs, { vary, base, label }, the log K's, { vary, base, up, down, label, k }, and those
   * left out, with why.
   */
  function eachTargets() {
    const out = [];
    const logKs = [];
    const left = [];
    const m = state.compiled;
    if (!m || typeof RtmModel === 'undefined' || !RtmModel.tunables) return { targets: out, logKs, left };
    const text = state.text;
    // Lines the text has once changed, each with the number it had: the same number put back changes nothing.
    const sameEverywhere = (vary, base) => {
      let back;
      try { back = RtmModel.withValue(text, vary, base); } catch (e) { return false; }
      if (back === text) return true;
      const a = text.split(/\r?\n/);
      const b = back.split(/\r?\n/);
      if (a.length !== b.length) return false;
      return a.every((line, i) => {
        if (line === b[i]) return true;
        const x = line.trim().split(/[\s,=]+/);
        const y = b[i].trim().split(/[\s,=]+/);
        return x.length === y.length && x.every((tok, j) => tok === y[j] || (Number.isFinite(Number(tok)) && Number(tok) === Number(y[j])));
      });
    };
    for (const p of m.parameters || []) {
      const vary = { kind: 'parameter', name: p };
      const given = RtmModel.valueIn(text, vary);
      const base = given === null ? NaN : Number(given);
      if (!Number.isFinite(base)) { left.push(`${p}, an expression`); continue; }
      if (base === 0) { left.push(`${p}, nought`); continue; }
      if (!sameEverywhere(vary, base)) { left.push(`${p}, a value for each cell`); continue; }
      out.push({ vary, base, label: p });
    }
    const consts = RtmModel.tunables(text).filter((x) => x.kind === 'rate');
    const byName = new Map();
    for (const x of consts) { if (!byName.has(x.name)) byName.set(x.name, []); byName.get(x.name).push(x.value); }
    for (const [name, values] of byName) {
      const vary = { kind: 'rate', name };
      const label = swVaryLabel(vary);
      if (values.some((v) => v !== values[0])) { left.push(`${label}, lines alike with other values`); continue; }
      if (values[0] === 0) { left.push(`${label}, nought`); continue; }
      out.push({ vary, base: values[0], label });
    }
    // Each relation's and phase's log K, a value of the text's own; moved by as much either way, K by 1 %.
    const byEq = new Map();
    for (const x of RtmModel.tunables(text).filter((y) => y.kind === 'logK')) {
      if (!byEq.has(x.name)) byEq.set(x.name, []);
      byEq.get(x.name).push(x.value);
    }
    for (const [name, values] of byEq) {
      const vary = { kind: 'logK', name };
      const label = swVaryLabel(vary);
      if (values.some((v) => v !== values[0])) { left.push(`${label}, lines alike with other values`); continue; }
      logKs.push({ vary, base: values[0], up: values[0] + EACH_LK, down: values[0] - EACH_LK, label, k: true });
    }
    return { targets: out, logKs, left };
  }

  async function eachGo(what) {
    const w = state.sw;
    const each = eachTargets();
    const targets = what === SW_EACH_K ? each.logKs : what === SW_EACH_ALL ? [...each.targets, ...each.logKs] : each.targets;
    const left = each.left.filter((x) => (what === SW_EACH_K ? x.startsWith('log K of ') : what === SW_EACH ? !x.startsWith('log K of ') : true));
    if (!targets.length) { setStatus('The model has nothing of that to move: no number a reaction\'s line names, no parameter, no log K.', 'error'); return; }
    let solver;
    try { solver = solverPayload(); } catch (e) { setStatus(e.message, 'error'); return; }
    const nruns = 2 * targets.length + 1;
    state.swBusy = true;
    state.running = true;
    $('rtmRun').disabled = true;
    $('rtmStop').disabled = false;
    $('rtmSwGo').disabled = true;
    setProgress(0);
    setStatus(`Running ${nruns} times…`);
    const text = state.text;
    // Every run read at the same times, through the run: a hundred spread evenly and a hundred in the logarithm.
    const tend = solver.tend > 0 ? solver.tend : state.compiled.settings.TEND;
    const times = [...new Set([...Array.from({ length: 100 }, (_, i) => (tend * (i + 1)) / 100),
      ...Array.from({ length: 100 }, (_, i) => tend * 10 ** (-6 + (6 * i) / 99))])].sort((a, b) => a - b);
    try {
      const reply = await request({ type: 'each', text, solver, targets: targets.map((t) => ({ vary: t.vary, base: t.base,
        ...(t.k ? { up: t.up, down: t.down } : {}) })),
        delta: EACH_DELTA, cell: w.cell, ...(tend > 0 ? { times } : {}) }, (p) => {
        setProgress(p.frac);
        setStatus(`Running ${p.run + 1} of ${p.runs}: ${fmtTime(p.t)} of ${fmtTime(p.tend)}, ${p.nsteps.toLocaleString()} steps`);
      });
      state.swResult = { kind: 'each', what, reply, targets, left, text };
      w.show = 'ranked';
      const failed = reply.runs.filter((r) => !r.ok);
      const uh = unheldRuns(reply.runs);
      const unheld = uh.worst ? unheldNote(uh.worst.unheld, { off: uh.off, of: uh.of, runName: eachRunName(uh.worst) }) : '';
      setProgress(null);
      setStatus(`${reply.runs.length - failed.length} of ${reply.runs.length} runs done in ${reply.seconds.toFixed(2)} s`
        + `${failed.length ? `; ${eachRunName(failed[0])} failed: ${failed[0].error}` : '.'}${unheld}`,
      failed.length || unheld ? 'warn' : 'ok');
      renderSwShow();
      drawSw();
    } catch (e) {
      setProgress(null);
      setStatus(`The runs could not be made: ${e.message}`, 'error');
    } finally {
      state.swBusy = false;
      state.running = false;
      $('rtmRun').disabled = false;
      $('rtmStop').disabled = true;
      $('rtmSwGo').disabled = false;
    }
  }

  /** A run of each in turn by its name: the model as written, or a constant raised or lowered. */
  const eachRunName = (run) => (run.target < 0 ? 'the model as written'
    : `${state.swResult.targets[run.target].label} ${run.factor > 1 ? 'raised' : 'lowered'}${state.swResult.targets[run.target].k ? ', K' : ''} 1 %`);

  function drawEach(plot, note) {
    const w = state.sw;
    if (w.show === 'through' && state.swResult.reply.times) { drawEachTime(plot, note); return; }
    const rp = state.swResult.reply;
    const key = w.key;
    const q = isQuantity(key) ? quantityOf(key) : null;
    const index = !!(q && q.axis === 'index');
    const k = !q ? rp.species.indexOf(key) : (rp.keys.indexOf(key) >= 0 ? rp.species.length + rp.keys.indexOf(key) : -1);
    const of = w.of === 'max' || w.of === 'min' ? w.of : 'end';
    const ofText = { end: 'at the end', max: 'its largest', min: 'its smallest' }[of];
    const yTitle = q ? `${q.label}${q.unit && !q.label.includes(q.unit) ? ` (${q.unit})` : ''}` : key;
    const base = rp.runs.find((r) => r.target === -1);
    const failed = rp.runs.filter((r) => !r.ok).length;
    if (!base || !base.ok || k < 0) {
      Plotly.purge(plot);
      plot.hidden = true;
      $('rtmSwEmpty').hidden = false;
      $('rtmSwEmpty').textContent = !base || !base.ok ? 'The model as written did not run: nothing to set the others against.'
        : `${key} is not among what these runs kept.`;
      note.textContent = '';
      return;
    }
    const y0 = base[of][k];
    const rows = state.swResult.targets.map((t, j) => {
      const up = rp.runs.find((r) => r.target === j && r.factor > 1);
      const dn = rp.runs.find((r) => r.target === j && r.factor < 1);
      if (!up || !dn || !up.ok || !dn.ok) return { t, s: null, up: null, dn: null };
      const a = up[of][k];
      const b = dn[of][k];
      // A constant moved 1 % of itself either way, a log K so that K is 1 % more and 1 % less: what it moved by.
      const den = t.k ? 2 * Math.log(1.01) : 2 * rp.delta;
      let s = null;
      if (index) s = (a - b) / 2;
      else if (a > 0 && b > 0) s = (Math.log(a) - Math.log(b)) / den;
      else if (y0 !== 0 && Number.isFinite(y0)) s = (a - b) / (den * y0);
      return { t, s: Number.isFinite(s) ? s : null, up: a, dn: b };
    }).sort((x, z) => (z.s === null ? -1 : x.s === null ? 1 : Math.abs(z.s) - Math.abs(x.s)));
    const shown = rows.filter((r) => r.s !== null).slice(0, 25);
    const nk = state.swResult.targets.filter((t) => t.k).length;
    const nc = state.swResult.targets.length - nk;
    const ofEach = `for 1 % more of each${!nc ? ' K' : nk ? ' constant or K' : ''}`;
    const per = `${index ? 'change' : '% change'} in ${yTitle}, ${ofText}, ${ofEach}`;
    const c = themeColors();
    const layout = baseLayout();
    layout.hovermode = 'closest';
    boxHeight(plot, Math.max(320, 24 * shown.length + 110));
    layout.xaxis.title = { text: per, font: { size: 11 } };
    layout.xaxis.zeroline = true;
    layout.xaxis.zerolinecolor = c.text;
    layout.yaxis.automargin = true;
    layout.yaxis.autorange = 'reversed';
    layout.yaxis.type = 'category';
    layout.margin.l = 20;
    const fmt = (v) => (Math.abs(v) >= 1e-3 && Math.abs(v) < 1e4 ? String(Number(v.toPrecision(3))) : v.toExponential(2));
    Plotly.react(plot, [{ type: 'bar', orientation: 'h', x: shown.map((r) => r.s), y: shown.map((r) => r.t.label),
      marker: { color: shown.map((r) => (r.s >= 0 ? '#3b82c4' : '#e0663e')) },
      text: shown.map((r) => fmt(r.s)), textposition: 'outside', cliponaxis: false,
      hovertemplate: '%{y}<br>%{x:.4g}<extra></extra>', showlegend: false }], layout, PLOT_CONFIG);
    const strong = rows.filter((r) => r.s !== null && Math.abs(r.s) > (index ? 1e-3 : 0.1));
    const top = rows[0] && rows[0].s !== null ? rows[0] : null;
    note.textContent = [`${yTitle}, ${ofText} at cell ${rp.cell}, ${fmtNumber(y0)} as written`,
      `${[nc ? `${nc} constant${nc === 1 ? '' : 's'}` : '', nk ? `${nk} log K${nk === 1 ? '' : "'s"}` : ''].filter(Boolean).join(' and ')}, `
        + `${rp.runs.length} runs${failed ? `, ${failed} failed` : ''}`,
      `${strong.length} move${strong.length === 1 ? 's' : ''} it by more than ${index ? '0.001' : '0.1 %'} for 1 % more`
        + `${top ? `, the most ${top.t.label}, ${fmt(top.s)}` : ''}`,
      rows.length > shown.length ? `the ${shown.length} that move it most drawn` : '',
      state.swResult.left.length ? `left out: ${state.swResult.left.join('; ')}` : '']
      .filter(Boolean).join('; ');
    swTableNow = { head: ['constant', 'as the text gives it', `${key} ${ofText}, as written`, 'with 1 % more of it', 'with 1 % less',
      index ? 'change for 1 % more' : '% change for 1 % more'],
    name: `rtm_each_${!nk ? 'constant' : !nc ? 'logK' : 'constant_and_logK'}_${key.replace(/[^\w.-]+/g, '_')}_${of}`,
    rows: rows.map((r) => [r.t.label, r.t.base, y0, r.up, r.dn, r.s]) };
  }

  /*
    EACH CONSTANT IN TURN, THROUGH THE RUN: every run read at the same times
    by the solver itself, a hundred spread evenly and a hundred in the
    logarithm, and at each how much each constant moves what is drawn, as
    the ranking has it: the change in its logarithm over the change in the
    constant's, between the run raised and the run lowered. The eight that
    move it most anywhere in the run drawn, a curve each. A reaction's rate
    or extent is kept at the end only, too many in a network to keep
    through the run.
  */
  function drawEachTime(plot, note) {
    const w = state.sw;
    const rp = state.swResult.reply;
    const key = w.key;
    const q = isQuantity(key) ? quantityOf(key) : null;
    const index = !!(q && q.axis === 'index');
    const yTitle = q ? `${q.label}${q.unit && !q.label.includes(q.unit) ? ` (${q.unit})` : ''}` : key;
    const keys = rp.seriesKeys || [];
    const k = keys.indexOf(key);
    const base = rp.runs.find((r) => r.target === -1);
    if (!base || !base.ok || k < 0) {
      Plotly.purge(plot);
      plot.hidden = true;
      $('rtmSwEmpty').hidden = false;
      $('rtmSwEmpty').textContent = !base || !base.ok ? 'The model as written did not run: nothing to set the others against.'
        : `${yTitle} is kept at the end of each run only: a reaction's rate and extent are too many in a network to keep through it.`;
      note.textContent = '';
      return;
    }
    const nk = keys.length;
    const ts = rp.times;
    const at = (run, i) => run.series[i * nk + k];
    const curves = state.swResult.targets.map((t, j) => {
      const up = rp.runs.find((r) => r.target === j && r.factor > 1);
      const dn = rp.runs.find((r) => r.target === j && r.factor < 1);
      if (!up || !dn || !up.ok || !dn.ok || !up.series || !dn.series) return { t, e: null, most: -1 };
      const den = t.k ? 2 * Math.log(1.01) : 2 * rp.delta;
      const e = ts.map((_, i) => {
        const a = at(up, i);
        const b = at(dn, i);
        const y0 = at(base, i);
        let v = null;
        if (index) v = (a - b) / 2;
        else if (a > 0 && b > 0) v = (Math.log(a) - Math.log(b)) / den;
        else if (y0 !== 0 && Number.isFinite(y0)) v = (a - b) / (den * y0);
        return Number.isFinite(v) ? v : null;
      });
      let most = 0;
      let when = null;
      e.forEach((v, i) => { if (v !== null && Math.abs(v) > most) { most = Math.abs(v); when = i; } });
      return { t, e, most, when };
    }).sort((x, z) => z.most - x.most);
    const shown = curves.filter((x) => x.e && x.most > 0).slice(0, 8);
    const palette = ['#1f77b4', '#ff7f0e', '#2ca02c', '#d62728', '#9467bd', '#8c564b', '#e377c2', '#17becf'];
    const logT = $('rtmSwLogT').checked;
    // A log axis from before the first of them begins to move (firstChange).
    const from = logT ? firstChange(ts, shown.map((x) => (i) => x.e[i])) : 0;
    const keep = ts.map((x) => !logT || (x > 0 && x >= from));
    const layout = baseLayout();
    layout.xaxis.type = logT ? 'log' : 'linear';
    layout.xaxis.title = { text: timeTitle(), font: { size: 11 } };
    layout.xaxis.uirevision = stretchOf(timeTitle(), showT(ts[ts.length - 1]));
    const nkK = state.swResult.targets.filter((t) => t.k).length;
    const ncC = state.swResult.targets.length - nkK;
    const ofEach = `for 1 % more of each${!ncC ? ' K' : nkK ? ' constant or K' : ''}`;
    layout.yaxis.title = { text: `${index ? 'change' : '% change'} in ${yTitle} at cell ${rp.cell}, ${ofEach}`, font: { size: 11 } };
    layout.yaxis.zeroline = true;
    Plotly.react(plot, shown.map((x, q2) => ({ type: 'scatter', mode: 'lines', name: x.t.label, x: ts.filter((_, i) => keep[i]).map(showT),
      y: x.e.filter((_, i) => keep[i]), line: { color: palette[q2], width: 1.8 } })), layout, PLOT_CONFIG);
    const fmt = (v) => (Math.abs(v) >= 1e-3 && Math.abs(v) < 1e4 ? String(Number(v.toPrecision(3))) : v.toExponential(2));
    const top = shown[0];
    note.textContent = [`${yTitle} at cell ${rp.cell} through the run, at ${ts.length} times`,
      `${state.swResult.targets.length} constant${state.swResult.targets.length === 1 ? '' : 's'}, ${rp.runs.length} runs`,
      shown.length < curves.length ? `the ${shown.length} that move it most drawn` : '',
      top ? `the most ${top.t.label}, ${fmt(top.e[top.when])} at ${fmtTime(ts[top.when])}` : '',
      state.swResult.left.length ? `left out: ${state.swResult.left.join('; ')}` : '']
      .filter(Boolean).join('; ');
    swTableNow = { head: [`t (${shownTime().sym})`, ...curves.map((x) => x.t.label)],
      name: `rtm_each_through_the_run_${key.replace(/[^\w.-]+/g, '_')}`,
      rows: ts.map((x, i) => [showT(x), ...curves.map((c) => (c.e ? c.e[i] : null))]) };
  }

  function renderSwShow() {
    $('rtmSwShowBar').hidden = !state.swResult;
    if (!state.swResult) return;
    const w = state.sw;
    if (state.swResult.kind === 'each') {
      const ks = state.swResult.targets.every((t) => t.k);
      const opts = [['ranked', `each ${ks ? 'log K' : 'constant'}, by how much it moves it`],
        ...(state.swResult.reply.times ? [['through', 'through the run, the eight that move it most']] : [])];
      if (!opts.some(([v]) => v === w.show)) w.show = 'ranked';
      $('rtmSwShow').innerHTML = opts.map(([v, t]) => `<option value="${v}"${v === w.show ? ' selected' : ''}>${esc(t)}</option>`).join('');
      if (!speciesNames().includes(w.key) && !(quantityOf(w.key) && !quantityOf(w.key).of)) w.key = speciesNames()[0] || '';
      $('rtmSwKey').innerHTML = pickerOptions(w.key, false);
      $('rtmSwOf').value = w.of;
      $('rtmSwOfWrap').hidden = w.show !== 'ranked';
      $('rtmSwLogT').checked = w.logT;
      $('rtmSwLogTWrap').hidden = w.show !== 'through';
      $('rtmSwLogWrap').hidden = true;
      return;
    }
    const two = state.swResult.vary.length === 2;
    const column = state.swResult.reply.runs.some((r) => r.ok && r.nf > 1);
    const opts = [
      ...(two ? [['lines', 'against the first varied, a curve for each of the second'], ['contour', 'over the two, as contours'],
        ['surface', 'over the two, as a surface']] : [['summary', 'against what was varied']]),
      ['time', 'against time, a curve per run'], ...(column ? [['profile', 'along the column at the end, a curve per run']] : []),
    ];
    if (!opts.some(([v]) => v === w.show)) w.show = opts[0][0];
    $('rtmSwShow').innerHTML = opts.map(([v, t]) => `<option value="${v}"${v === w.show ? ' selected' : ''}>${esc(t)}</option>`).join('');
    if (!speciesNames().includes(w.key) && !(quantityOf(w.key) && !quantityOf(w.key).of)) w.key = speciesNames()[0] || '';
    $('rtmSwKey').innerHTML = pickerOptions(w.key, false);
    $('rtmSwOf').value = w.of;
    $('rtmSwLogT').checked = w.logT;
    $('rtmSwOfWrap').hidden = w.show === 'time' || w.show === 'profile';
    $('rtmSwLogTWrap').hidden = w.show !== 'time';
    // pH, SI and the like are drawn as they are: log is for an amount.
    $('rtmSwLogWrap').hidden = isQuantity(w.key) && quantityOf(w.key).axis === 'index';
  }

  // A run's colour, along viridis by its place in the sweep.
  const VIRIDIS = ['#440154', '#482878', '#3e4989', '#31688e', '#26828e', '#1f9e89', '#35b779', '#6ece58', '#b5de2b', '#fde725'];
  const swColour = (i, n) => VIRIDIS[Math.round((n > 1 ? i / (n - 1) : 0) * (VIRIDIS.length - 1))];

  /** A key's values in a run of the sweep, at the cell along the run or along the column at the end. */
  const swSeries = (run, key, where) => runSeries(state.swResult.reply, run, key, where);

  /** A key's values in a run of a sweep's reply rp, at the cell along the run or along the column at the end. */
  function runSeries(rp, run, key, where) {
    const k = rp.species.indexOf(key);
    const isQ = !(k >= 0 && !isQuantity(key));
    const q = isQ ? rp.keys.indexOf(key) : -1;
    if (!isQ && k < 0) return null;
    if (isQ && q < 0) return null;
    const ns = rp.species.length;
    const nq = rp.keys.length;
    const n = where === 'end' ? run.nf : run.m;
    const src = where === 'end' ? (isQ ? run.endQuant : run.endStates) : (isQ ? run.cellQuant : run.cellStates);
    return Array.from({ length: n }, (_, i) => src[i * (isQ ? nq : ns) + (isQ ? q : k)]);
  }

  /** What a run comes to for the summary: the key's value at the end, its largest or its smallest, at the cell. */
  function swSummary(run, key) {
    const y = swSeries(run, key, 'cell');
    if (!y) return null;
    const fin = y.filter(Number.isFinite);
    if (!fin.length) return null;
    return state.sw.of === 'max' ? Math.max(...fin) : state.sw.of === 'min' ? Math.min(...fin) : y[y.length - 1];
  }

  function drawSw() {
    if (typeof Plotly === 'undefined') return;
    const plot = $('rtmChartSw');
    const empty = $('rtmSwEmpty');
    const note = $('rtmSwNote');
    swTableNow = null;
    boxHeight(plot);
    if (!state.swResult) {
      Plotly.purge(plot);
      plot.hidden = true;
      empty.hidden = false;
      note.textContent = '';
      return;
    }
    empty.hidden = true;
    plot.hidden = false;
    if (state.swResult.kind === 'each') { drawEach(plot, note); return; }
    const w = state.sw;
    const rp = state.swResult.reply;
    const runs = rp.runs;
    const ok = runs.filter((r) => r.ok);
    const key = w.key;
    const q = isQuantity(key) ? quantityOf(key) : null;
    const logY = $('rtmSwLog').checked && (!q || q.axis === 'conc');
    const yTitle = q ? `${q.label}${q.unit && !q.label.includes(q.unit) ? ` (${q.unit})` : ''}` : `${key} concentration`;
    const ofText = { end: 'at the end', max: 'its largest', min: 'its smallest' }[w.of];
    const layout = baseLayout();
    layout.hovermode = 'closest';
    const [v1, v2] = state.swResult.vary;
    const logX = (vals) => vals.every((v) => v > 0) && Math.max(...vals) / Math.min(...vals) >= 100;
    const where = `cell ${rp.cell}`;
    const bits = [`${ok.length} run${ok.length === 1 ? '' : 's'}${ok.length < runs.length ? ` of ${runs.length}, ${runs.length - ok.length} failed` : ''}`];
    if (w.show === 'time' || w.show === 'profile') {
      const ys = ok.map((run) => swSeries(run, key, w.show === 'time' ? 'cell' : 'end'));
      const onLog = w.show === 'time' && w.logT;
      // A log axis from before the first of the runs begins to move (firstChange).
      const from = onLog ? Math.min(...ok.map((run, j) => firstChange(Array.from(run.t, showT), [(i) => ys[j][i]]))) : 0;
      const traces = ok.map((run, j) => {
        const y = ys[j];
        const x = w.show === 'time' ? Array.from(run.t, showT) : Array.from(run.centres);
        const keep = x.map((xx, i) => (!onLog || (xx > 0 && xx >= from)) && Number.isFinite(y[i]) && (!logY || y[i] > 0));
        return { type: 'scatter', mode: 'lines', name: swRunName(run), x: x.filter((_, i) => keep[i]), y: y.filter((_, i) => keep[i]),
          line: { color: swColour(runs.indexOf(run), runs.length), width: 1.6 } };
      });
      layout.xaxis.type = onLog ? 'log' : 'linear';
      if (onLog) beginAxis(layout.xaxis, traces);
      layout.xaxis.title = { text: w.show === 'time' ? timeTitle() : 'distance from the left-hand face (m)', font: { size: 11 } };
      layout.xaxis.uirevision = stretchOf(layout.xaxis.title.text, Math.max(...ok.map((run) => (w.show === 'time' ? run.t : run.centres)).map((xs) => xs[xs.length - 1])));
      layout.yaxis.type = logY ? 'log' : 'linear';
      layout.yaxis.title = { text: yTitle, font: { size: 11 } };
      Plotly.react(plot, traces, layout, PLOT_CONFIG);
      swTableNow = chartTable(plot, `rtm_sweep_${w.show}`);
      bits.push(w.show === 'time' ? where : 'the end of each run');
      note.textContent = bits.join('; ');
      return;
    }
    if (state.swResult.vary.length === 1 || w.show === 'lines') {
      const firsts = state.swResult.lists[0];
      const seconds = state.swResult.vary.length === 2 ? state.swResult.lists[1] : [null];
      const traces = seconds.map((b, j) => {
        const pts = firsts.map((a) => {
          const run = runs.find((r) => r.values[0] === a && (b === null || r.values[1] === b));
          return [a, run && run.ok ? swSummary(run, key) : null];
        });
        return { type: 'scatter', mode: 'lines+markers', name: b === null ? `${yTitle}, ${ofText}` : `${swVaryLabel(v2)} = ${fmtNumber(b)}`,
          x: pts.map(([a]) => a), y: pts.map(([, y]) => (y !== null && (!logY || y > 0) ? y : null)),
          line: { color: b === null ? '#1f77b4' : swColour(j, seconds.length), width: 1.6 }, marker: { size: 7 } };
      });
      layout.xaxis.type = logX(firsts) ? 'log' : 'linear';
      layout.xaxis.title = { text: swVaryLabel(v1), font: { size: 11 } };
      layout.xaxis.uirevision = stretchOf(swVaryLabel(v1), firsts[firsts.length - 1], firsts[0]);
      layout.yaxis.type = logY ? 'log' : 'linear';
      layout.yaxis.title = { text: `${yTitle}, ${ofText} at ${where}`, font: { size: 11 } };
      Plotly.react(plot, traces, layout, PLOT_CONFIG);
      swTableNow = { head: [swVaryLabel(v1), ...traces.map((tr) => tr.name)], name: `rtm_sweep_${w.of}`,
        rows: firsts.map((a, i) => [a, ...traces.map((tr) => tr.y[i])]) };
      note.textContent = bits.join('; ');
      return;
    }
    // Over the two: a grid, the second up and the first across.
    const [xs, ys] = state.swResult.lists;
    const z = ys.map((b) => xs.map((a) => {
      const run = runs.find((r) => r.values[0] === a && r.values[1] === b);
      const v = run && run.ok ? swSummary(run, key) : null;
      if (v === null || !Number.isFinite(v)) return null;
      return logY ? (v > 0 ? Math.log10(v) : null) : v;
    }));
    const title = `${logY ? 'log₁₀ ' : ''}${yTitle}, ${ofText}`;
    const lx = logX(xs);
    const ly = logX(ys);
    const trace = { type: w.show === 'surface' ? 'surface' : 'contour', x: lx ? xs.map(Math.log10) : xs, y: ly ? ys.map(Math.log10) : ys, z,
      colorscale: 'Viridis', connectgaps: false,
      colorbar: { title: { text: title, side: 'right', font: { size: 11 } }, thickness: 14, outlinewidth: 0, tickfont: { size: 10 } },
      ...(w.show === 'contour' ? { contours: { coloring: 'heatmap', showlabels: true, labelfont: { size: 10 } }, line: { width: 0.6 } } : {}) };
    const xt = `${lx ? 'log₁₀ ' : ''}${swVaryLabel(v1)}`;
    const yt = `${ly ? 'log₁₀ ' : ''}${swVaryLabel(v2)}`;
    if (w.show === 'surface') {
      const c = themeColors();
      const ax = (text) => ({ title: { text, font: { size: 11 } }, gridcolor: c.grid, color: c.text });
      layout.scene = { xaxis: ax(xt), yaxis: ax(yt), zaxis: ax(title), camera: { eye: { x: -1.6, y: -1.6, z: 1.0 } } };
      layout.margin = { l: 0, r: 0, t: 10, b: 0 };
    } else {
      layout.xaxis.title = { text: xt, font: { size: 11 } };
      layout.xaxis.uirevision = stretchOf(xt, xs[xs.length - 1], xs[0]);
      layout.yaxis.title = { text: yt, font: { size: 11 } };
      layout.yaxis.uirevision = stretchOf(yt, ys[ys.length - 1], ys[0]);
    }
    Plotly.react(plot, [trace], layout, PLOT_CONFIG);
    swTableNow = { head: [`${swVaryLabel(v2)} \\ ${swVaryLabel(v1)}: ${title}`, ...xs], name: `rtm_sweep_${w.of}`,
      rows: ys.map((b, j) => [b, ...z[j]]) };
    bits.push(`${title} at ${where}`);
    note.textContent = bits.join('; ');
  }

  /* ---------------------------------------------------------------------
     Actions
     --------------------------------------------------------------------- */
  registerActions({
    'rtm:swSettings': () => { readSw(); saveState(); renderSw(); infoRefresh(); },
    'rtm:swGo': () => { readSw(); saveState(); renderSw(); swGo(); },
    'rtm:swRedraw': () => {
      const w = state.sw;
      w.show = $('rtmSwShow').value;
      w.key = $('rtmSwKey').value;
      w.of = $('rtmSwOf').value;
      w.logT = $('rtmSwLogT').checked;
      saveState();
      renderSwShow();
      drawSw();
      infoRefresh();
    },
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    tuneOptions, tuneChoices, nextChoice, swVary, swVaryLabel, renderSw, swCurrent, swGo, runSeries,
  });
}(RtmUI));
