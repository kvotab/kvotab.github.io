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
    $, Plotly, esc, listOf, howMany, state, TABS, CHARTS, saveState, infoRefresh, setStatus, setProgress, timesOf, fmtTime, fmtNumber,
    typedNumber, timeTitle, showT,
    // rtm-ui-solver.js
    solverPayload,
    // rtm-ui-lanes.js
    manyRuns, cameOf, whyFewer, runsSaid,
    // rtm-ui-charts.js
    speciesNames, quantityOf, isQuantity, labelOf, axisOf, pickerOptions, inFigures, underPointer, cellPlace, placeOf, placeSaid, asCompiled, unitOf, ownUnit, titleOf,
    cellOptions, PLOT_CONFIG, chartTheme, themeColors, hue, curveLine, colourBar, hueNumbers, boxHeight, baseLayout, stretchOf,
    chartTable, inLength, firstChange, beginAxis, unheldNote, unheldRuns,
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
  // What is drawn as a table, and as `file` what a file of it is of.
  let swTableNow = null;
  TABS.sweep = { show: () => { renderSw(); renderSwShow(); drawSw(); } };
  CHARTS.sweep = { plot: 'rtmChartSw', draw: () => drawSw(), note: 'rtmSwNote', name: 'sweeps', table: () => swTableNow,
    file: () => ['sweep', ...(swTableNow ? swTableNow.file : [])],
    asked: () => (state.swResult ? { asked: state.swResult.asked, said: 'These runs were made', again: ['Run them again', 'rtm:swGo'],
      textIs: 'the model text the runs were made from', about: 'about the runs', rows: () => swRecord(state.swResult) } : null) };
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
    // The temperature too, where the text gives it as a number: one that goes with the cell or the clock is no single number to
    // vary, and nor is a porosity that goes with the cell.
    // One that does nothing in a model of this kind only where the text gives it: a stirred water has no cells.
    const own = new Set(RtmTune.numbersIn(state.text, RtmModel).filter((x) => x.kind === 'setting').map((x) => x.name));
    const settings = Object.entries(kinds).filter(([name, spec]) => ((['number', 'int', 'time'].includes(spec.kind) && typeof m.settings[name] !== 'string')
      || (spec.kind === 'temperature' && typeof m.settings[name] === 'number')) && RtmTune.doesSomething(name, m, own.has(name)))
      .map(([name]) => ({ value: `setting:${name}`, label: `${name}${typeof m.settings[name] === 'number' ? ` (${fmtNumber(m.settings[name])})` : ''}` }));
    groups.push({ label: 'Settings', items: settings });
    // Each label says what it is, as the closed menu shows the label alone, and the number the text gives it.
    const given = (kind, name) => {
      const v = typeof RtmModel !== 'undefined' && RtmModel.valueIn ? RtmModel.valueIn(state.text, { kind, name }) : null;
      return v === null ? '' : ` (${fmtNumber(v)})`;
    };
    if (m.parameters && m.parameters.length) {
      // One given on several lines, a layer or a stretch of cells each, line by line; and all of them at once, which makes them alike.
      const lines = typeof RtmModel !== 'undefined' && RtmModel.parameterLines ? RtmModel.parameterLines(state.text) : [];
      groups.push({ label: 'Parameters', items: m.parameters.flatMap((p) => {
        const own = lines.filter((x) => x.of === p && x.name !== p);
        return [...own.filter((x) => x.value !== null).map((x) => ({ value: `parameter:${x.name}`, label: `${x.name} (${fmtNumber(x.value)})` })),
          { value: `parameter:${p}`, label: own.length ? `${p}, one number on all its lines` : `${p}${given('parameter', p)}` }];
      }) });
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
   * log K, a species' start or what flows in, and a setting last.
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

  /** The most runs of one sweep. */
  const SW_MOST = 400;
  /**
   * The values to run: a list, "0.5, 1, 2" or "0,5; 1; 2", or a range, "1e-6 to 1e-4 in 5", spaced evenly or with "log" after
   * it in the logarithm: { values }, or { why }, what is wrong with it.
   */
  function swValues(text) {
    const t = String(text).trim();
    const range = /^(\S+)\s+to\s+(\S+)\s+in\s+(\d+)(\s*,?\s*log)?$/i.exec(t);
    if (range) {
      const a = typedNumber(range[1]);
      const b = typedNumber(range[2]);
      const n = Number(range[3]);
      if (!Number.isFinite(a) || !Number.isFinite(b)) return { why: `${Number.isFinite(a) ? range[2] : range[1]} is not a number` };
      if (n < 2) return { why: 'a range has two values or more in it' };
      if (range[4]) {
        if (!(a > 0 && b > 0)) return { why: 'a range spaced in the logarithm goes from one number above nought to another' };
        return { values: Array.from({ length: n }, (_, i) => Number((a * (b / a) ** (i / (n - 1))).toPrecision(12))) };
      }
      return { values: Array.from({ length: n }, (_, i) => Number((a + ((b - a) * i) / (n - 1)).toPrecision(12))) };
    }
    const { words, why } = RtmNotation.listed(t);
    if (why) return { why };
    if (!words.length) return { why: 'there are no values yet: a list, 0.5, 1, 2, or a range, 1e-6 to 1e-4 in 5; with log after it there is the same factor between them' };
    const wrong = words.find((w) => !Number.isFinite(Number(w)));
    if (wrong !== undefined) return { why: `${wrong} is not a number: a list is written 0.5, 1, 2, and a range 1e-6 to 1e-4 in 5, or in 5 log for the same factor between them` };
    return { values: words.map(Number) };
  }

  /** How many runs what is typed makes, and over what, said before they are asked for; or what is wrong with it. */
  function swCount() {
    const w = state.sw;
    if (!state.compiled || isEach(w.what)) return '';
    const lists = [swValues(w.values), ...(w.what2 ? [swValues(w.values2)] : [])];
    const wrong = lists.find((l) => l.why);
    if (wrong) return `${wrong.why[0].toUpperCase()}${wrong.why.slice(1)}.`;
    const n = lists.reduce((sum, l) => sum * l.values.length, 1);
    if (n > SW_MOST) return `${n} runs: ${SW_MOST} are the most there may be.`;
    const some = (v) => (v.length > 5 ? `${v.slice(0, 3).map(fmtNumber).join(', ')} … ${fmtNumber(v[v.length - 1])}` : v.map(fmtNumber).join(', '));
    return `${howMany(n, 'run')}: ${lists.map((l) => some(l.values)).join('; each with ')}.`;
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
        w.values = startValues(w.what);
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
    const count = swCount();
    $('rtmSwCount').textContent = count;
    $('rtmSwCount').hidden = !count;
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

  /** What a new choice starts from: half, the value and twice it, where the model has one; a log K a unit either side. */
  function startValues(value) {
    const c = swCurrent(value);
    if (!c) return '';
    return value.startsWith('logK:') ? `${fmtNumber(c - 1)}, ${fmtNumber(c)}, ${fmtNumber(c + 1)}`
      : `${fmtNumber(c / 2)}, ${fmtNumber(c)}, ${fmtNumber(c * 2)}`;
  }

  function readSw() {
    const w = state.sw;
    const what = $('rtmSwWhat').value;
    const what2 = $('rtmSwWhat2').value;
    w.values = what !== w.what ? startValues(what) : $('rtmSwValues').value;
    w.values2 = what2 !== w.what2 ? startValues(what2) : $('rtmSwValues2').value;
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
    const read = [swValues(w.values), ...(w.what2 ? [swValues(w.values2)] : [])];
    const wrong = read.find((l) => l.why);
    if (wrong) { setStatus(`Not run: ${wrong.why}.`, 'error'); return; }
    const lists = read.map((l) => l.values);
    if (vary.length === 2 && vary[0].kind === vary[1].kind && vary[0].name === vary[1].name) {
      setStatus('The two things varied are the same thing: give the second another, or nothing.', 'error');
      return;
    }
    const nruns = lists.reduce((n, l) => n * l.length, 1);
    if (nruns > SW_MOST) { setStatus(`Not run: that is ${nruns} runs, and ${SW_MOST} are the most there may be.`, 'error'); return; }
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
    const of = asCompiled();
    const { cell } = w;
    const asked = ui.askedNow(text, { solver, m: of.model, cell });
    try {
      // Every value of the one, or every pair of the two, the first the fastest.
      const combos = lists.length === 2 ? lists[1].flatMap((b) => lists[0].map((a) => [a, b])) : lists[0].map((a) => [a]);
      const reply = await manyRuns({ total: nruns, m: of.model, points: solver.maxPoints,
        message: (list) => ({ type: 'sweep', text, solver, vary, combos: list.map((i) => combos[i]), cell }), is: (i) => ({ values: combos[i] }) });
      setProgress(null);
      if (!reply.runs.length) return;
      state.swResult = { reply, vary, lists, text, of, asked };
      const uh = unheldRuns(reply.runs);
      const unheld = uh.worst ? unheldNote(uh.worst.unheld, { off: uh.off, of: uh.of, runName: swRunName(uh.worst) }) : '';
      setStatus(...cameOf(reply, { failedSaid: (run) => `${swRunName(run)} failed: ${run.error}`, unheld: `${unheld}${alikeNote(reply.runs, vary)}` }));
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
      ui.tellRun();
    }
  }

  /**
   * What is said where every run came out the same, or '': what was varied has no part in the model, and where the text's own
   * list says why -- a velocity with no advection -- that too.
   */
  function alikeNote(runs, vary) {
    const [first, ...rest] = runs.filter((r) => r.ok);
    const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
    if (!rest.length || !rest.every((r) => r.steps === first.steps && same(r.endStates, first.endStates) && same(r.cellStates, first.cellStates))) return '';
    const names = vary.map((v) => v.name);
    const why = state.problems.find((p) => names.some((name) => p.said.startsWith(`${name} is given, but`)));
    return ` Every run came out the same: ${listOf(vary.map(swVaryLabel))} ${vary.length > 1 ? 'have' : 'has'} no part in what this model works out.${why ? ` ${why.said}` : ''}`;
  }

  /** Which place a tab's own runs have followed, for the record of them: '' in a stirred water. */
  const followed = (m, cell) => (m && m.fracture > 1 ? cellPlace(m, cell) : '');
  /** What was run, as the files saved of it have it: [[what, value]]. */
  function swRecord(s) {
    const each = s.kind === 'each';
    return [
      ['What was varied', each ? `${s.targets.map((t) => t.label).join('; ')}: each raised by 1 % and lowered by 1 %, one at a time`
        : s.vary.map((v, d) => `${swVaryLabel(v)}: ${s.lists[d].map(fmtNumber).join(', ')}`).join('; and ')],
      ['Left out', each ? s.left.join('; ') : ''],
      ['Runs', runsSaid(s.reply)],
      ['Followed through each run', followed(s.of.model, s.asked.cell)],
    ];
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
    // One number wherever the text gives it one, which a run would set to another.
    const sameEverywhere = (vary, base) => RtmModel.valuesIn(text, vary).every((v) => v === base);
    for (const { name: p } of RtmModel.parameterLines(text)) {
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
    const of = asCompiled();
    const { cell } = w;
    const asked = ui.askedNow(text, { solver, m: of.model, cell });
    // Every run read at the same times, through the run: a hundred spread evenly and a hundred in the logarithm.
    const tend = solver.tend > 0 ? solver.tend : state.compiled.settings.TEND;
    const times = [...new Set([...Array.from({ length: 100 }, (_, i) => (tend * (i + 1)) / 100),
      ...Array.from({ length: 100 }, (_, i) => tend * 10 ** (-6 + (6 * i) / 99))])].sort((a, b) => a - b);
    try {
      // The model as written, and then each raised and lowered.
      const jobs = [{ target: -1, factor: 1 },
        ...targets.flatMap((_, j) => [{ target: j, factor: 1 + EACH_DELTA }, { target: j, factor: 1 - EACH_DELTA }])];
      const moved = targets.map((t) => ({ vary: t.vary, base: t.base, ...(t.k ? { up: t.up, down: t.down } : {}) }));
      const reply = await manyRuns({ total: nruns, m: of.model, points: solver.maxPoints,
        message: (list) => ({ type: 'each', text, solver, targets: moved, jobs: list.map((i) => jobs[i]), delta: EACH_DELTA, cell, ...(tend > 0 ? { times } : {}) }),
        is: (i) => jobs[i] });
      setProgress(null);
      // Stopped before the model as written was run: nothing to set another against.
      if (!reply.runs.some((r) => r.target < 0)) return;
      state.swResult = { kind: 'each', what, reply, targets, left, text, of, asked };
      w.show = 'ranked';
      const uh = unheldRuns(reply.runs);
      const unheld = uh.worst ? unheldNote(uh.worst.unheld, { off: uh.off, of: uh.of, runName: eachRunName(uh.worst) }) : '';
      setStatus(...cameOf(reply, { failedSaid: (run) => `${eachRunName(run)} failed: ${run.error}`, unheld }));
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
      ui.tellRun();
    }
  }

  /** What a sweep's charts call the key drawn, with its unit: in the model's own, as the runs came out. */
  const swTitle = (key) => titleOf(state.swResult.of, key, ownUnit(state.swResult.of));
  /** The cell its runs were kept at. */
  const swPlace = () => placeOf(state.swResult.of.model, state.swResult.reply.cell);
  // The same in what a chart shows, in words: nothing in a batch, which is one cell.
  const swAt = () => placeSaid(state.swResult.of.model, state.swResult.reply.cell);
  // What a constant moves it by is a share of it, which has no unit; or, of a pH and the like, a difference, in its own.
  const movedTitle = (key) => (axisOf(key) === 'index' ? `change in ${swTitle(key)}` : `% change in ${labelOf(key)}`);
  /** What a column of its tables is headed, of the key drawn: the thing, its unit, the cell the runs were kept at, and when. */
  const swUnit = (key) => unitOf(state.swResult.of, key, ownUnit(state.swResult.of));
  const swHead = (thing, unit, when = '') => RtmNames.head(thing, unit, placeOf(state.swResult.of.model, state.swResult.reply.cell), when);
  // The same of how much 1 % more of a constant moves it, of a log K 1 % more of its K.
  const movedHead = (key, what, when) => swHead(`change in ${labelOf(key)} for 1 % more of ${what}`, axisOf(key) === 'index' ? swUnit(key) : '%', when);
  /** What is varied, as a column of it is headed: a concentration at the start or flowing in with its unit. */
  const variedHead = (v) => RtmNames.withUnit(swVaryLabel(v), v.kind === 'initial' || v.kind === 'left' ? swUnit(v.name) : '');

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
    const per = `${movedTitle(key)}, ${ofText}, ${ofEach}`;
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
    layout.meta = { says: `How much each constant moves ${labelOf(key)}${swAt()}, ${ofText}` };
    Plotly.react(plot, [{ type: 'bar', orientation: 'h', x: shown.map((r) => r.s), y: shown.map((r) => r.t.label),
      marker: { color: shown.map((r) => hue(r.s >= 0 ? RtmLook.ROLES.plus : RtmLook.ROLES.minus)) },
      text: shown.map((r) => fmt(r.s)), textposition: 'outside', cliponaxis: false,
      hovertemplate: `%{y}<br>%{x:${RtmLook.FIGURES.amount}}<extra></extra>`, showlegend: false }], layout, PLOT_CONFIG);
    const strong = rows.filter((r) => r.s !== null && Math.abs(r.s) > (index ? 1e-3 : 0.1));
    const top = rows[0] && rows[0].s !== null ? rows[0] : null;
    const unit = swUnit(key);
    note.textContent = [`${labelOf(key)}, ${ofText}${swAt()}, ${inFigures(key, y0)}${unit ? ` ${unit}` : ''} as written`,
      `${[nc ? howMany(nc, 'constant') : '', nk ? `${nk} log K${nk === 1 ? '' : "'s"}` : ''].filter(Boolean).join(' and ')}, `
        + `${howMany(rp.runs.length, 'run')}${failed ? `, ${failed} failed` : ''}`,
      whyFewer(rp, rp.asked - rp.runs.length),
      `${strong.length} move${strong.length === 1 ? 's' : ''} it by more than ${index ? '0.001' : '0.1 %'} for 1 % more`
        + `${top ? `, the most ${top.t.label}, ${fmt(top.s)}` : ''}`,
      rows.length > shown.length ? `the ${shown.length} that move it most drawn` : '',
      state.swResult.left.length ? `left out: ${state.swResult.left.join('; ')}` : '']
      .filter(Boolean).join('; ');
    const when = of === 'end' ? 'the end of the run' : '';
    const value = (how) => swHead([labelOf(key), of === 'end' ? '' : ofText, how].filter(Boolean).join(', '), unit, when);
    swTableNow = { head: ['constant', 'as the text gives it', value('as written'), value('with 1 % more of the constant'), value('with 1 % less of it'),
      movedHead(key, 'it', when)],
    file: ['each', !nk ? 'constant' : !nc ? 'logK' : 'constant and logK', key, of],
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
    const keys = rp.seriesKeys || [];
    const k = keys.indexOf(key);
    const base = rp.runs.find((r) => r.target === -1);
    if (!base || !base.ok || k < 0) {
      Plotly.purge(plot);
      plot.hidden = true;
      $('rtmSwEmpty').hidden = false;
      $('rtmSwEmpty').textContent = !base || !base.ok ? 'The model as written did not run: nothing to set the others against.'
        : `${labelOf(key)} is kept at the end of each run only: a reaction's rate and extent are too many in a network to keep through it.`;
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
    layout.yaxis.title = { text: `${movedTitle(key)}${swAt()},<br>${ofEach}`, font: { size: 11 } };
    layout.yaxis.zeroline = true;
    layout.meta = { says: `How much each constant moves ${labelOf(key)}${swAt()} through the run` };
    Plotly.react(plot, shown.map((x, q2) => ({ type: 'scatter', mode: 'lines', name: x.t.label, x: ts.filter((_, i) => keep[i]).map(showT),
      y: x.e.filter((_, i) => keep[i]), line: { ...curveLine(q2), width: 1.8 } })), layout, PLOT_CONFIG);
    const fmt = (v) => (Math.abs(v) >= 1e-3 && Math.abs(v) < 1e4 ? String(Number(v.toPrecision(3))) : v.toExponential(2));
    const top = shown[0];
    note.textContent = [`${labelOf(key)}${swAt()} through the run, at ${howMany(ts.length, 'time')}`,
      `${howMany(state.swResult.targets.length, 'constant')}, ${howMany(rp.runs.length, 'run')}`,
      whyFewer(rp, rp.asked - rp.runs.length),
      shown.length < curves.length ? `the ${shown.length} that move it most drawn` : '',
      top ? `the most ${top.t.label}, ${fmt(top.e[top.when])} at ${fmtTime(ts[top.when])}` : '',
      state.swResult.left.length ? `left out: ${state.swResult.left.join('; ')}` : '']
      .filter(Boolean).join('; ');
    swTableNow = { head: [timeTitle(), ...curves.map((x) => movedHead(key, x.t.label.replace(/^log K/, 'K')))],
      file: ['each', !nkK ? 'constant' : !ncC ? 'logK' : 'constant and logK', key, 'through the run'],
      rows: ts.map((x, i) => [showT(x), ...curves.map((c) => (c.e ? c.e[i] : null))]) };
  }

  /** What of the runs is drawn, w.key, in its select: among what the text has now -- as it was where the text has no model. */
  function renderRunsKey(w, select) {
    if (!state.compiled) return;
    if (!speciesNames().includes(w.key) && !(quantityOf(w.key) && !quantityOf(w.key).of)) w.key = speciesNames()[0] || '';
    select.innerHTML = pickerOptions(w.key, false);
  }

  /** Whether the runs of reply rp have no such key, the text being another since: then nothing is drawn, and the note says why. */
  function runsLack(rp, key, plot, note) {
    if (!rp.species.length || rp.species.includes(key) || rp.keys.includes(key)) return false;
    Plotly.purge(plot);
    plot.hidden = true;
    note.textContent = `${labelOf(key)} is not among what these runs kept: they are of the text before it was changed.`;
    return true;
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
      renderRunsKey(w, $('rtmSwKey'));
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
    renderRunsKey(w, $('rtmSwKey'));
    $('rtmSwOf').value = w.of;
    $('rtmSwLogT').checked = w.logT;
    $('rtmSwOfWrap').hidden = w.show === 'time' || w.show === 'profile';
    $('rtmSwLogTWrap').hidden = w.show !== 'time';
    // pH, SI and the like are drawn as they are: log is for an amount.
    $('rtmSwLogWrap').hidden = isQuantity(w.key) && quantityOf(w.key).axis === 'index';
  }

  // A run's colour, along the scale by its place in the sweep.
  const swColour = (i, n) => RtmLook.along(n > 1 ? i / (n - 1) : 1, chartTheme());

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
    return state.sw.of === 'max' ? fin.reduce((a, b) => Math.max(a, b)) : state.sw.of === 'min' ? fin.reduce((a, b) => Math.min(a, b))
      : y[y.length - 1];
  }

  function drawSw() {
    if (!Plotly.there) return;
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
    timesOf(state.swResult.of.model, () => (state.swResult.kind === 'each' ? drawEach(plot, note) : drawRuns(plot, note)));
  }

  /** The runs of a sweep, as the bar over the chart asks for them. */
  function drawRuns(plot, note) {
    const w = state.sw;
    const rp = state.swResult.reply;
    const runs = rp.runs;
    const ok = runs.filter((r) => r.ok);
    const key = w.key;
    if (runsLack(rp, key, plot, note)) return;
    const q = isQuantity(key) ? quantityOf(key) : null;
    const logY = $('rtmSwLog').checked && (!q || q.axis === 'conc');
    const yTitle = swTitle(key);
    const ofText = { end: 'at the end', max: 'its largest', min: 'its smallest' }[w.of];
    const layout = baseLayout();
    layout.hovermode = 'closest';
    const [v1, v2] = state.swResult.vary;
    // What is varied, in words.
    const varied = [v1, v2].filter(Boolean).map((v) => RtmFigure.unitless(swVaryLabel(v)));
    const logX = (vals) => vals.every((v) => v > 0) && Math.max(...vals) / Math.min(...vals) >= 100;
    const bits = [`${howMany(ok.length, 'run')}${ok.length < runs.length ? ` of ${runs.length}, ${runs.length - ok.length} failed` : ''}`,
      whyFewer(rp, rp.asked - runs.length)].filter(Boolean);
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
          line: { color: swColour(runs.indexOf(run), runs.length), width: 1.6 }, ...underPointer(key),
          meta: { head: w.show === 'time' ? swHead(`${labelOf(key)}, ${swRunName(run)}`, swUnit(key))
            : RtmNames.head(`${labelOf(key)}, ${swRunName(run)}`, swUnit(key), '', 'the end of the run') } };
      });
      layout.xaxis.type = onLog ? 'log' : 'linear';
      if (onLog) beginAxis(layout.xaxis, traces);
      layout.xaxis.title = { text: w.show === 'time' ? timeTitle() : RtmColumn.title(rp.column), font: { size: 11 } };
      layout.xaxis.uirevision = stretchOf(layout.xaxis.title.text, Math.max(...ok.map((run) => (w.show === 'time' ? run.t : run.centres)).map((xs) => xs[xs.length - 1])));
      layout.yaxis.type = logY ? 'log' : 'linear';
      layout.yaxis.title = { text: yTitle, font: { size: 11 } };
      // Where the material changes along the column, a thin line, in a sweep that leaves it where it is.
      const turns = w.show === 'time' ? [] : RtmColumn.shared(ok.map((run) => run.changes));
      layout.shapes = RtmColumn.lines(turns, themeColors().text);
      layout.meta = { says: `${labelOf(key)} ${w.show === 'time' ? `against time${swAt()}` : 'along the column at the end'}, for each ${listOf(varied)}` };
      // (The longest of them, where it is the length that is varied.)
      if (w.show === 'profile') inLength(traces, layout, Math.max(RtmColumn.at(rp.column, rp.column.length), ...ok.map((run) => run.centres[run.centres.length - 1])));
      Plotly.react(plot, traces, layout, PLOT_CONFIG);
      swTableNow = { ...chartTable(plot), file: [key, w.show === 'time' ? 'time' : 'distance'] };
      bits.push(...[w.show === 'time' ? swPlace() : 'the end of each run'].filter(Boolean));
      if (turns.length) bits.push(RtmColumn.lined(turns, rp.column));
      note.textContent = bits.join('; ');
      return;
    }
    // What a column of what each run comes to is headed, and what a file of them is of.
    const heading = (how = '') => swHead([labelOf(key), w.of === 'end' ? '' : ofText, how].filter(Boolean).join(', '), swUnit(key), w.of === 'end' ? 'the end of the run' : '');
    const ofFile = [key, w.of, 'by', ...[v1, v2].filter(Boolean).map((v) => v.name)];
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
          line: { color: b === null ? hue(hueNumbers([key])(key)) : swColour(j, seconds.length), width: 1.6 }, marker: { size: 7 }, ...underPointer(key) };
      });
      layout.xaxis.type = logX(firsts) ? 'log' : 'linear';
      layout.xaxis.title = { text: swVaryLabel(v1), font: { size: 11 } };
      layout.xaxis.uirevision = stretchOf(swVaryLabel(v1), firsts[firsts.length - 1], firsts[0]);
      layout.yaxis.type = logY ? 'log' : 'linear';
      layout.yaxis.title = { text: `${yTitle}, ${ofText}${swAt()}`, font: { size: 11 } };
      layout.meta = { says: `${labelOf(key)}${swAt()}, ${ofText}, against ${varied.join(', for each ')}` };
      Plotly.react(plot, traces, layout, PLOT_CONFIG);
      swTableNow = { head: [variedHead(v1), ...seconds.map((b) => heading(b === null ? '' : `${swVaryLabel(v2)} = ${fmtNumber(b)}`))], file: ofFile,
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
    const xt = `${lx ? 'log₁₀ ' : ''}${swVaryLabel(v1)}`;
    const yt = `${ly ? 'log₁₀ ' : ''}${swVaryLabel(v2)}`;
    const figures = `:${RtmLook.FIGURES.amount}`;
    const trace = { type: w.show === 'surface' ? 'surface' : 'contour', x: lx ? xs.map(Math.log10) : xs, y: ly ? ys.map(Math.log10) : ys, z,
      colorscale: 'Viridis', connectgaps: false, hovertemplate: `${esc(xt)} %{x${figures}}<br>${esc(yt)} %{y${figures}}<br>${esc(title)} %{z${figures}}<extra></extra>`,
      colorbar: colourBar(title),
      ...(w.show === 'contour' ? { contours: { coloring: 'heatmap', showlabels: true, labelfont: { size: 10 } }, line: { width: 0.6 } } : {}) };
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
    layout.meta = { says: `${labelOf(key)}${swAt()}, ${ofText}, by ${listOf(varied)}` };
    Plotly.react(plot, [trace], layout, PLOT_CONFIG);
    swTableNow = { head: [RtmNames.corner(`${logY ? 'log₁₀ ' : ''}${heading()}`, variedHead(v2), variedHead(v1)), ...xs], file: ofFile,
      rows: ys.map((b, j) => [b, ...z[j]]) };
    bits.push(`${title}${swAt()}`);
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
    tuneOptions, tuneChoices, nextChoice, swVary, swVaryLabel, renderSw, swCurrent, swGo, runSeries, renderRunsKey, runsLack, followed,
  });
}(RtmUI));
