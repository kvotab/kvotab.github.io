/* ==========================================================================
   RTM.HTML, THE PAGE: THE RUN DRAWN

   What is drawn and where: the species picker, what the worker works out of a
   run when asked, the runs kept beside, the cells and the layers, the units.
   Then the tabs that draw the run itself: Against time, with its numbers
   beneath and the run checked by a more careful one; Against distance, with
   the slider that plays through the run; and Gradient.
   ========================================================================== */
/* global rtmFaceConstant */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // rtm-ui-core.js
    $, Plotly, esc, listOf, howMany, redraw, state, TABS, CHARTS, PLAY_PACES, saveState, askAboutRun, worksInline, inlineWarning,
    repaint, infoRefresh, setStatus, setProgress, timeUnit, dataNow, fmtTime, fit4, parseTimes, typedNumber, nearestIndex,
    SHOW_UNITS, shownTime, poreTime, timeAxis, axisTimes, fmtOnAxis, fmtAxisNumber, renderTimeIn, retypeTimes, retypeShown,
    // rtm-ui-libs.js
    loadPart,
    // rtm-ui-solver.js
    readSolverControls, updateSolverOptions,
    // rtm-ui-pq.js
    PHREEQC_DAT_SRC, pq,
  } = ui;
  // A text with a unit after it, Eh (V), or the number it is times, × 10³: as a column's heading has it, so has a title.
  const { withUnit } = RtmNames;

  /* ---------------------------------------------------------------------
     The species picker
     --------------------------------------------------------------------- */
  function speciesNames() {
    return (state.compiled && state.compiled.species) || [];
  }

  /*
    QUANTITIES: what the run can be read as besides its species -- the
    water's pH, pe, Eh and ionic strength, element totals, saturation indices,
    log activities, gases, what is on an exchanger or a surface, and the
    text's <OUTPUT> -- as the model lists them (compile's QUANTITIES). Each
    has a key, which the charts pick by and <DATA> names a column by, a
    label, a group and an axis: 'conc' for an amount, on the left with the
    species, 'index' for the rest, on the right.
  */
  const quantityList = () => (state.compiled && state.compiled.quantities) || [];
  const quantityOf = (key) => quantityList().find((q) => q.key === key) || null;
  /** Whether a key is one of the model's quantities rather than a species. */
  const isQuantity = (key) => !speciesNames().includes(key) && !!quantityOf(key);
  const GROUP_ORDER = ['water', 'totals', 'saturation', 'minerals', 'gases', 'exchange', 'surface', 'outputs', 'reactions', 'activities'];
  const GROUP_LABELS = { species: 'Species', water: 'The water', totals: 'Totals in the water', saturation: 'Saturation indices',
    minerals: 'The minerals', gases: 'Gases', exchange: 'On the exchanger', surface: 'On the surface', outputs: 'From <OUTPUT>',
    reactions: 'What each reaction does', activities: 'Log activities' };
  // Shut until opened: the log activities, one a solute; and what each reaction does in a network of more than six lines,
  // two entries a line.
  const GROUP_SHUT = new Set(['activities']);
  const REACTIONS_OPEN_MOST = 12;
  /** A key as the charts and their legends name it: a species its name, a quantity its label. */
  const labelOf = (key) => (isQuantity(key) ? quantityOf(key).label : key);
  /** The same where the numbers beside it say what they are in: an output's label has its unit in it. */
  const bareLabel = (key) => (isQuantity(key) ? RtmNames.bare(quantityOf(key).label, quantityOf(key).unit) : key);
  /** What the numbers of a key are, for how many figures they have: a logarithm -- pH, pe, an SI -- a potential, or an amount. */
  const figuresOf = (key) => (!isQuantity(key) ? 'amount' : /^(pH|pe|SI\(.+|la\(.+)$/.test(key) ? 'log' : key === 'Eh' ? 'volt' : 'amount');
  /** A number of a key in words: a pH 7.06, an Eh 0.231, an amount 1.234e-5. */
  const inFigures = (key, v) => ({ log: () => RtmLook.inLogs(v), volt: () => RtmLook.inLogs(v, 3), amount: () => (v === 0 ? '0' : fit4(v)) }[figuresOf(key)]());
  /** The same under the pointer, for a curve of a key. */
  const underPointer = (key) => ({ yhoverformat: RtmLook.FIGURES[figuresOf(key)] });
  /** Which axis a key goes on: the left for a species and an amount, the right for the rest. */
  const axisOf = (key) => (isQuantity(key) && quantityOf(key).axis === 'index' ? 'index' : 'conc');

  /**
   * The groups a picker offers, in order: the species, then each group of quantities that has any. `sums` false leaves out
   * what is a sum over the run, a reaction's extent: Diagrams, Sweeps and Uncertainty read a quantity point by point.
   */
  function pickerGroups(sums = true) {
    const groups = [{ id: 'species', items: speciesNames().map((nm) => ({ key: nm, label: nm })) }];
    for (const g of GROUP_ORDER) {
      const items = quantityList().filter((q) => q.group === g && (sums || !q.of)).map((q) => ({ key: q.key, label: q.label }));
      if (items.length) groups.push({ id: g, items });
    }
    return groups;
  }

  /** <optgroup>s of every key a one-quantity chart can show, `chosen` selected; `sums` as pickerGroups has it. */
  function pickerOptions(chosen, sums = true) {
    return pickerGroups(sums).map((g) => `<optgroup label="${esc(GROUP_LABELS[g.id])}">${g.items.map((it) => `<option value="`
      + `${esc(it.key)}"${it.key === chosen ? ' selected' : ''}>${esc(it.label)}</option>`).join('')}</optgroup>`).join('');
  }

  function renderSeriesList() {
    const box = $('rtmSeries');
    const picked = new Set(state.picked);
    const groups = pickerGroups();
    // The title is the name alone, for one too long for its cell. Which
    // species do not move is in the (i) of this tab, pane:time. With
    // quantities beside the species, each group has a heading across the grid,
    // and the long groups (the log activities, a network's reactions) are shut until opened.
    redraw(box, groups.map((g) => {
      const shut = groups.length > 1 && (state.sections[`series:${g.id}`] === undefined
        ? GROUP_SHUT.has(g.id) || (g.id === 'reactions' && g.items.length > REACTIONS_OPEN_MOST) : !state.sections[`series:${g.id}`]);
      const head = groups.length > 1
        ? `<button type="button" class="rtm-series-head" data-group="${g.id}" aria-expanded="${!shut}" `
          + `data-on-click="rtm:toggleGroup">${esc(GROUP_LABELS[g.id])} <span class="rtm-muted">${g.items.length}</span></button>`
        : '';
      return head + g.items.map((it) => {
        const on = picked.has(it.key);
        return `<label class="rtm-item${on ? ' on' : ''}" title="${esc(it.label)}"${shut && !on ? ' hidden' : ''} data-group="${g.id}">`
          + `<input type="checkbox" value="${esc(it.key)}"${on ? ' checked' : ''} data-on-change="rtm:pick">`
          + `<span>${esc(it.label)}</span></label>`;
      }).join('');
    }).join(''));
  }

  /*
    The quantities of a run, worked out in the worker from the model and the
    stored concentrations it kept, and kept here: key|cell -> the value at
    every stored point, cell counted as the model counts its cells, rock
    layers included. The run on show has its own, and each run kept to draw
    beside the next (keptRuns) its own: the worker keeps only the run it
    made last, and works a kept run's out again from its numbers, sent with
    the question.
  */
  const current = { r: null, cache: new Map(), asked: new Map(), failed: new Set() };
  /** Where a run's quantities are kept: the run on show's, a kept run's, or null. */
  function holderOf(r) {
    if (r && r === state.result) {
      if (current.r !== r) { current.r = r; current.cache = new Map(); current.asked = new Map(); current.failed = new Set(); }
      return current;
    }
    return state.keptRuns.find((k) => k.r === r) || null;
  }
  /** The text run r was made with: the run on show's, or a kept run's own. */
  function textOfRun(r) {
    const h = holderOf(r);
    return h && h !== current ? h.text : ((state.ran && state.ran.text) || state.text);
  }

  /**
   * What the worker says of run r to `message`, asked for once under `key`
   * and kept in `asked` with the run itself: null until it comes, when `then`
   * is called, and { error } where it could not be had.
   */
  function askedOnce(asked, r, key, message, then) {
    let byKey = asked.get(r);
    if (!byKey) { byKey = new Map(); asked.set(r, byKey); }
    if (byKey.has(key)) return byKey.get(key);
    byKey.set(key, null);
    const text = textOfRun(r);
    (async () => {
      let got;
      try { got = await askAboutRun(r, { ...message, runKey: r.runKey }, undefined, text); } catch (e) { got = { error: e.message }; }
      byKey.set(key, got);
      then();
    })();
    return null;
  }
  /** Whether a quantity in a model cell of run r is still to come: neither kept nor given up on. */
  const quantityPending = (key, cell, r = state.result) => {
    const h = holderOf(r);
    return !!h && !h.cache.has(`${key}|${cell}`) && !h.failed.has(`${key}|${cell}`);
  };

  /** A quantity's values in model cell `cell` of run r, or null until worked out (fetchQuantities). */
  function quantitySeries(key, cell, r = state.result) {
    const h = holderOf(r);
    return (h && h.cache.get(`${key}|${cell}`)) || null;
  }

  /**
   * Has the worker work out the quantities `keys` in model cells `cells` at
   * every stored point of run r, unless they are kept or asked for already,
   * and draws the charts again once they come: over once all of them are
   * there, those another has asked for too. A worker that has made a run
   * since -- or been started again -- has let it go, and the run is sent
   * with the question. One that fails is not asked again for this run: the
   * status says why.
   */
  async function fetchQuantities(keys, cells, r = state.result) {
    const h = r && holderOf(r);
    if (!h || !keys.length || !cells.length) return;
    const want = [];
    const coming = new Set();
    for (const k of keys) {
      for (const c of cells) {
        const id = `${k}|${c}`;
        if (h.cache.has(id)) continue;
        if (h.asked.has(id)) coming.add(h.asked.get(id)); else want.push([k, c]);
      }
    }
    if (want.length) {
      const asked = askQuantities(h, want, r);
      want.forEach(([k, c]) => h.asked.set(`${k}|${c}`, asked));
      coming.add(asked);
    }
    await Promise.all(coming);
  }
  async function askQuantities(h, want, r) {
    const { cache, failed } = h;
    const wk = [...new Set(want.map(([k]) => k))];
    const wc = [...new Set(want.map(([, c]) => c))];
    try {
      const reply = await askAboutRun(r, { type: 'quantities', runKey: r.runKey, keys: wk, cells: wc }, undefined, textOfRun(r));
      if (holderOf(r) !== h) return;
      const nc = reply.cells.length;
      reply.keys.forEach((k, q) => reply.cells.forEach((c, j) => {
        cache.set(`${k}|${c}`, reply.values.subarray((q * nc + j) * reply.n, (q * nc + j + 1) * reply.n));
      }));
      drawRun();
      if (state.tab === 'fit') ui.drawFit();
    } catch (e) {
      want.forEach(([k, c]) => failed.add(`${k}|${c}`));
      setStatus(`Could not work out ${wk.map(labelOf).join(', ')}${h === current ? '' : ` for ${RtmBeside.called(h)}`}: ${e.message}`, 'error');
    }
  }

  /*
    THE RUNS KEPT to draw beside the next (Keep this run, rtm-ui-beside.js),
    as Kompartment keeps its runs: up to four, each with the text it was made
    with, its numbers and its summary -- its own species, cells and time unit
    -- and its quantities as they are worked out for it. The one chosen is
    drawn beside the run on show, dashed in the same colours, on Against
    time, Against distance, Gradient and Composition, wherever it has the
    same species or quantity and the cell; the notes say where it has not,
    and what was done differently in it. A run kept outlives the model it was
    made with: comparing two models is what it is for.

    Each is { key, label, r, text, column }: what it is known by, what the
    charts call it, and what it was asked with (askedOf, rtm-ui-account.js).
  */
  /** One more of them, with room for what is worked out for it; in its place by when it was kept. */
  function holdKept(k) {
    Object.assign(k, { cache: new Map(current.r === k.r ? current.cache : []), asked: new Map(), failed: new Set() });
    state.keptRuns.push(k);
    state.keptRuns.sort((a, b) => a.at - b.at);
    return k;
  }
  /** The kept run drawn beside the run on show, or null: none chosen, or the run on show itself. */
  function besideRun() {
    const k = state.keptRuns.find((x) => x.key === state.beside) || null;
    return k && k.r !== state.result ? k : null;
  }
  /** Whether run r has species or quantity `name`. */
  const runHas = (r, name) => r.model.species.includes(name) || (r.model.quantities || []).some((q) => q.key === name);
  const runQuantity = (r, name) => !r.model.species.includes(name) && (r.model.quantities || []).some((q) => q.key === name);
  /** Run r's stored times in the unit of the run on show. */
  function besideTimes(k) {
    const own = (k.r.model.timeUnit && k.r.model.timeUnit.seconds) || 1;
    const here = timeUnit().seconds || 1;
    if (!k.times || k.timesIn !== here) { k.times = Float64Array.from(k.r.t, (t) => (t * own) / here); k.timesIn = here; }
    return k.times;
  }
  /** The kept run k's stored times on the time axis ax (timeAxis): in this run's unit, scaled, or in its own pore volumes; null where it has none. */
  function besideAxis(k, ax) {
    if (ax.pv) {
      const tw = poreTime(k.r);
      return tw > 0 ? axisTimes(k.r, { per: 1 / tw }) : null;
    }
    const t = besideTimes(k);
    if (ax.per === 1) return t;
    if (!k.shown || k.shown.per !== ax.per || k.shown.of !== t) k.shown = { per: ax.per, of: t, x: Float64Array.from(t, (v) => v * ax.per) };
    return k.shown.x;
  }
  // Why a kept run is not beside a chart in pore volumes.
  const BESIDE_NO_PV = 'its water does not flow: it has no pore volumes';
  // What a chart in pore volumes says of the kept run's own, where one of them is not as long as one of this run's.
  function besidePoreNote(k, ax) {
    if (!ax.pv) return '';
    const own = (k.r.model.timeUnit && k.r.model.timeUnit.seconds) || 1;
    const tw = (poreTime(k.r) * own) / (timeUnit().seconds || 1);
    return Math.abs(tw - ax.tw) > 1e-9 * ax.tw ? ` in its own pore volumes, ${fmtTime(tw)} each` : '';
  }

  /*
    THE RUN AS IT WAS, while a number of the model is moved (rtm-ui-tune.js):
    one more kept run, besides the four, drawn beside as they are. When it is
    let go, what was beside before it is beside again.
  */
  const BEFORE = 'before';
  let besideBefore = '';
  /** Whether the run kept as it was is of this text. */
  const hasBefore = (text) => state.keptRuns.some((k) => k.before && k.text === text);
  /** Run r, of `text`, kept as it was, in place of one kept so already; beside, unless another was chosen meanwhile. */
  function keepBefore(r, text) {
    const old = state.keptRuns.find((k) => k.before);
    if (old) state.keptRuns.splice(state.keptRuns.indexOf(old), 1);
    else besideBefore = state.beside;
    holdKept({ key: BEFORE, before: true, label: 'as it was', r, text, of: '', at: Infinity });
    if (!old) state.beside = BEFORE;
    renderBeside();
  }
  /** The run as it was let go. Whether it was on the charts. */
  function dropBefore() {
    const k = state.keptRuns.find((x) => x.before);
    if (!k) return false;
    state.keptRuns.splice(state.keptRuns.indexOf(k), 1);
    const shown = state.beside === BEFORE;
    if (shown) state.beside = besideBefore;
    renderBeside();
    return shown;
  }

  /** Keep this run, which kept run is beside, and the way to all of them. (Of the visit before there may be one chosen that is still being read.) */
  function renderBeside() {
    $('rtmKeep').disabled = !state.result;
    $('rtmBesideWrap').hidden = !state.keptRuns.length;
    $('rtmKeptRunsOpen').hidden = !state.keptRuns.some((k) => !k.before);
    $('rtmBeside').innerHTML = `<option value="">nothing</option>${state.keptRuns.map((k) => `<option value="${esc(k.key)}"`
      + `${k.key === state.beside ? ' selected' : ''}>${esc([k.label, k.of].filter(Boolean).join(', '))}</option>`).join('')}`;
    ui.drawKeptRuns();
  }

  /**
   * What run r knows `name` of the run on show by: itself, but a reaction's rate and extent, which go by where the reaction
   * stands in its text, by the reaction; '' where it has no such thing.
   */
  function keyIn(r, name) {
    const [ours, theirs] = [state.result, r].map((run) => (run ? quantityIn(run, name) : null));
    const reaction = (q) => !!q && q.group === 'reactions';
    if (!reaction(ours)) return runHas(r, name) && !reaction(theirs) ? name : '';
    const same = (r.model.quantities || []).find((q) => reaction(q) && q.label === ours.label);
    return same ? same.key : '';
  }
  /**
   * What the kept run k has of `name` as it goes on a chart of the run on show, in the unit u: { key, f, unit, other }, what
   * that run knows it by, what its numbers are times, the unit they are in then, and that unit again where it is only nearly
   * this run's, mol/L beside mol/kgw; or { why } where there is nothing of it to draw. What goes by time, a rate or what
   * crosses an end, is per the unit of time of the run on show, as the axis has it.
   */
  function besideOf(k, name, u, face = false) {
    const [r, kr] = [state.result, k.r];
    const key = keyIn(kr, name);
    if (!key) return { why: `it has no ${bareLabel(name)}` };
    const shown = shownAs(kr, key, u);
    if (shown && shown.why) return { why: besideUnitWhy(u, bareLabel(name), shown.why) };
    const [ours, theirs] = [r, kr].map(({ model: m }) => ({ seconds: (m.timeUnit && m.timeUnit.seconds) || 1, per: m.shape ? m.shape.counted.per : '' }));
    if (face && ours.per !== theirs.per) return { why: `what crosses its ends is counted ${theirs.per}` };
    const q = quantityIn(kr, key);
    const rate = !!q && q.group === 'reactions' && !q.of;
    const f = (shown ? shown.f : 1) * (rate || face ? ours.seconds / theirs.seconds : 1);
    if (rate) return { key, f, unit: unitOf(r, name, u) };
    const unit = unitOf(kr, key, u);
    const here = runHas(r, name) ? unitOf(r, name, u) : unit;
    if (!unit || !here || unit === here) return { key, f, unit };
    const [a, b] = [unit, here].map((x) => x.replace(/\/(L|kgw)$/, '/…'));
    return a === b ? { key, f, unit, other: unit } : { why: `its ${bareLabel(name)} is in ${unit}` };
  }
  /** Why the kept run k has nothing at a chart's cell and layer, or '' where it has. */
  function besidePlace(k, cell, layer) {
    const m = k.r.model;
    if (isFace(cell)) return m.faces && m.faces[cell] ? '' : `it has no ${cell} end`;
    const cells = m.fracture || 1;
    if (!(cell < cells)) return `it has ${cells} cell${cells === 1 ? '' : 's'}`;
    if (layer > 0 && !(layer < (m.stride || 1))) return 'it has no rock matrix';
    return '';
  }

  /**
   * The kept run k in a sentence that says it is on the chart, and in brackets what was done differently in it: the run kept
   * at 14:32 (k = 0.5, here 2). Worked out once for each run on show. The run as it was differs by what is on the slider.
   */
  function besideTold(k) {
    const { ran, result } = state;
    if (k.before || !ran || !result) return RtmBeside.called(k);
    if (!k.apart || k.apart.of !== ran) k.apart = { of: ran, said: RtmBeside.inShort(RtmBeside.parting(k, ui.askedOf(ran, result.model))) };
    return `${RtmBeside.called(k)} (${k.apart.said})`;
  }
  /** What a chart's note says of the run beside: what of it is drawn, or why not. */
  function besideNote(k, why) {
    return why ? `${RtmBeside.called(k)} is not beside it: ${why}` : `dashed, ${besideTold(k)}`;
  }
  /**
   * The same of one drawn on a chart with a legend, its concentrations in the units `others`. Of the run as it was,
   * nothing but its own pore volumes: the legend names it, and a line that
   * came as the slider is taken hold of would move the chart from under it.
   */
  function besideDrawnNote(k, ax, others = []) {
    const pv = besidePoreNote(k, ax);
    const units = [...new Set(others.filter(Boolean))];
    return k.before && !pv ? '' : besideNote(k) + pv + (units.length ? `, its concentrations in ${listOf(units)}` : '');
  }

  /** Where a cell is, for a note or a heading: 'cell 19 (0.195 m)', 'cell 19 (0.195 m), rock layer 2'; 'cell 0' alone in a batch. */
  function cellPlace(m, cell, layer = 0) {
    const at = m && m.centres && m.fracture > 1 && cell < m.fracture ? ` (${RtmColumn.place(m, m.centres[cell])})` : '';
    return `cell ${cell}${at}${layer && m && m.matrix ? `, rock layer ${layer}` : ''}`;
  }

  /** The model cell a chart's cell and layer are: the fracture cell, then its rock layers. */
  const modelCell = (cell, layer, r = state.result) => {
    const stride = (r && r.model.stride) || 1;
    return cell * stride + Math.min(layer, stride - 1);
  };

  /** What <DATA> measured of `key` in tables of `kind` ('time', 'distance' or 'depth'), at the places of the run's own column. */
  function measured(kind, key) {
    const column = state.result ? state.result.model : state.compiled;
    return dataNow().filter((tab) => tab.kind === kind && tab.columns.includes(key)).map((tab) => {
      const j = tab.columns.indexOf(key) + 1;
      const rows = tab.rows.filter((row) => row[j] !== null);
      return { tab, x: rows.map((row) => (kind === 'distance' ? RtmColumn.at(column, row[0]) : row[0])), y: rows.map((row) => row[j]) };
    }).filter((d) => d.x.length);
  }

  /** Whether the time chart's place is an end of the column rather than a cell. */
  const isFace = (c) => c === 'left' || c === 'right';

  function renderCells() {
    const sel = $('rtmCell');
    const m = state.compiled;
    const cells = m ? m.fracture : 1;
    // A column's two ends come after its cells: what crosses them, which at
    // an outlet is the release.
    // A solid cylinder or sphere has the one.
    const ends = m && m.transport && m.faces ? (RtmColumn.solid(m) ? ['right'] : ['left', 'right']) : [];
    if (m && (isFace(state.cell) ? !ends.includes(state.cell) : !(state.cell < cells))) state.cell = 0;
    sel.innerHTML = cellOptions(m, state.cell) + ends.map((side) => `<option value="${side}"`
      + `${state.cell === side ? ' selected' : ''}>flux through ${RtmColumn.end(m, side, `the ${side} end`)}</option>`).join('');
    sel.parentElement.hidden = cells === 1;
    $('rtmCellsWrap').hidden = cells === 1;
    $('rtmCells').value = state.cells;
    // Breakthrough numbers are a column's: a batch has none.
    $('rtmBtcWrap').hidden = cells === 1;
    $('rtmBtc').checked = state.btc;
    $('rtmEvery').checked = state.every;
    renderLayerPickers();
  }

  /*
    AGAINST TIME AT SEVERAL CELLS: the list typed in Cells -- cell numbers,
    and end for the last -- each ticked series at each of them, in its own
    colour in steps of lightness down the column, faintest at the cell
    nearest the inlet (RtmLook.shades). Six at most: more steps of one colour
    than that cannot be told apart. Empty, the one cell Cell chooses, or an
    end of the column.
  */
  const CELLS_MOST = 6;
  function cellsAsked(r = state.result) {
    const m = r ? r.model : state.compiled;
    const n = m ? m.fracture || 1 : 1;
    const cells = [];
    const bad = [];
    for (const tok of String(state.cells).split(/[\s,;]+/).filter(Boolean)) {
      const c = /^end$/i.test(tok) ? n - 1 : /^\d+$/.test(tok) ? Number(tok) : NaN;
      if (!(c >= 0 && c < n)) bad.push(tok);
      else if (!cells.includes(c)) cells.push(c);
    }
    const more = cells.length > CELLS_MOST ? cells.splice(CELLS_MOST) : [];
    return { cells: n > 1 ? cells : [], bad, more, n };
  }
  /** Where the time chart is: the cells listed in Cells, or the one Cell chooses -- a cell or an end of the column. */
  function timeCells(r = state.result) {
    const asked = cellsAsked(r);
    return { ...asked, several: asked.cells.length > 0, at: asked.cells.length ? asked.cells : [state.cell] };
  }

  /**
   * A model's cells as a select's options (of very many, some), `chosen` selected, each `named` before its number where it is
   * to be. With no model to say which there are -- a text that does not compile, or has not yet -- the one chosen, so that it is
   * what is read back.
   */
  function cellOptions(m, chosen, named = '') {
    const cells = m ? RtmColumn.offered(m.fracture, [chosen]) : [chosen];
    return cells.map((i) => `<option value="${i}"${i === chosen ? ' selected' : ''}>${named}${i}`
      + `${m && m.centres && m.fracture > 1 ? ` (${RtmColumn.place(m, m.centres[i])})` : ''}</option>`).join('');
  }

  /** The layer selects, one per chart: the fracture, then each matrix layer by depth; with no model, the one chosen. */
  function layerOptions(chosen) {
    const m = state.compiled;
    const nm = m && m.matrix ? m.matrix.n : 0;
    const opts = [`<option value="0"${chosen === 0 ? ' selected' : ''}>fracture</option>`];
    for (let j = 1; j <= nm; j++) {
      opts.push(`<option value="${j}"${chosen === j ? ' selected' : ''}>rock ${j} (${RtmColumn.into(m, m.matrix.depth[j - 1])} in)</option>`);
    }
    if (!m && chosen > 0) opts.push(`<option value="${chosen}" selected>rock ${chosen}</option>`);
    return opts.join('');
  }

  function renderLayerPickers() {
    const m = state.compiled;
    const nm = m && m.matrix ? m.matrix.n : 0;
    // Across the rock, the profile's picker chooses the fracture cell instead of the layer.
    const across = nm > 0 && state.profileAxis === 'matrix';
    if (m) {
      if (state.layer > nm) state.layer = 0;
      if (state.profileLayer > (across ? m.fracture - 1 : nm)) state.profileLayer = 0;
      if (state.gradLayer > nm) state.gradLayer = 0;
    }
    $('rtmLayer').innerHTML = layerOptions(state.layer);
    $('rtmProfileLayer').innerHTML = layerOptions(state.profileLayer);
    $('rtmGradLayer').innerHTML = layerOptions(state.gradLayer);
    // An end of the column has no rock behind it; the cells listed in Cells have.
    $('rtmLayerWrap').hidden = nm === 0 || (isFace(state.cell) && !cellsAsked().cells.length);
    $('rtmGradLayerWrap').hidden = nm === 0;
    $('rtmProfileAxisWrap').hidden = nm === 0;
    $('rtmProfileAxis').value = state.profileAxis;
    $('rtmProfileLayerWrap').hidden = nm === 0;
    $('rtmProfileLayerLabel').textContent = across ? 'At cell' : 'Layer';
    if (across) $('rtmProfileLayer').innerHTML = cellOptions(m, state.profileLayer);
  }

  // The distance and gradient charts' pickers: every species, then every quantity, grouped; the distance
  // chart's first, those ticked against time, together at one time (drawProfileTicked).
  const PROFILE_TICKED = '*ticked';

  TABS.time = { show: () => drawTime() };
  TABS.profile = { show: () => drawProfile() };
  TABS.gradient = { show: () => drawGradient() };
  CHARTS.time = { plot: 'rtmChartTime', draw: () => drawTime(), note: 'rtmTimeNote', name: 'against time', ofRun: true,
    file: () => timeFile(), table: () => timeTable() };
  CHARTS.profile = { plot: 'rtmChartProfile', draw: () => drawProfile(), note: 'rtmProfileNote', name: 'against distance', ofRun: true,
    file: () => profileFile(), table: (shown) => chartTable($('rtmChartProfile'), shown) };
  CHARTS.gradient = { plot: 'rtmChartGradient', draw: () => drawGradient(), note: 'rtmGradNote', name: 'gradient', ofRun: true,
    file: () => gradientFile(), table: (shown) => chartTable($('rtmChartGradient'), shown) };

  /** A place as a part of a file's name: cell0, or cell0_4_9 of several; '' where the model is one cell. And a layer of the rock. */
  const cellPart = (cells, r = state.result) => (r && r.model.fracture > 1 ? `cell${[].concat(cells).join('_')}` : '');
  const rockPart = (layer, r = state.result) => (layer > 0 && r && r.model.matrix ? `rock${layer}` : '');
  /** What a file of the time chart is of: its cells, or the end of the column that things cross. */
  function timeFile() {
    const tc = timeCells();
    if (!tc.several && isFace(state.cell)) {
      return ['time', RtmColumn.end(state.result.model, state.cell, `the ${state.cell} end`).replace(/^the /, '')];
    }
    return ['time', cellPart(tc.at), rockPart(state.layer)];
  }
  /** What a file of the distance chart is of: the key drawn, or those ticked, and where its line goes. */
  const profileFile = () => ['distance', state.profileSpecies === PROFILE_TICKED ? 'ticked' : state.profileSpecies,
    ...(state.profileAxis === 'matrix' && rockPart(1) ? ['into rock', cellPart(state.profileLayer)] : [rockPart(state.profileLayer)])];
  /** What a file of the Gradient is of: the way it is drawn -- the map, contours, a surface; zones are a map always -- and what is. */
  const gradientFile = () => [...(state.gradSpecies === GRAD_ZONES ? ['map', 'redox zones']
    : [{ contour: 'contours' }[state.gradView] || state.gradView || 'map', state.gradSpecies]), rockPart(state.gradLayer)];

  /*
    A RUN DRAWS SOMETHING: where nothing ticked is in the model that was
    run -- a first visit, a file just opened -- the species whose amounts
    change most are ticked, TICK_FIRST of them at the most: how far each
    gets from where it starts, at the cell shown, or anywhere in the column
    where nothing moves there. A large amount that changes by less than
    TICK_PART of itself is a flat line on the chart, and is ticked only
    where every line would be flat. The electron and a surface's potential
    are no amounts, and what is held does not move. A text that has
    measured something in the course of time, <DATA>, is about that: its
    columns are ticked, whatever moves most, and the chart starts at the
    first cell they were measured in where none was at the first. A list the
    reader has emptied stays empty (state.unticked) until another model is
    loaded; the note says when the ticks are the page's.
  */
  const TICK_FIRST = 5;
  const TICK_MEASURED = 8;
  const TICK_PART = 0.05;
  state.unticked = false;
  state.ticked = null;        // the ticks put in for the reader, said to be so while state.picked is still that list
  state.tickedAs = '';        // ...and what they are
  /** The tables of <DATA> over time, and the columns of them that are no standard deviation, each once. */
  function measuredInTime(m) {
    const tables = (m.data || []).filter((tab) => tab.kind === 'time' && tab.rows.length);
    return { tables, keys: [...new Set(tables.flatMap((tab) => tab.columns))].filter((key) => !/^sd\(/.test(key)) };
  }
  function tickMoving(r) {
    if (state.unticked || state.picked.some((k) => runHas(r, k))) return;
    const m = r.model;
    const { tables, keys } = measuredInTime(state.compiled || m);
    const known = keys.filter((key) => runHas(r, key)).slice(0, TICK_MEASURED);
    if (known.length) {
      if (state.cell === 0 && !state.cells && !tables.some((tab) => !tab.cell)) state.cell = tables[0].cell;
      state.picked = known;
      state.ticked = known;
      state.tickedAs = known.length === 1 ? 'the one that <DATA> has measured' : `the ${known.length} that <DATA> has measured`;
      return;
    }
    const names = movingOf(m);
    const stride = m.stride || 1;
    const far = (nm, cells) => {
      const k = m.species.indexOf(nm);
      let d = 0;
      let part = 0;
      for (const mc of cells) {
        const at = mc * m.nspecies + k;
        const y0 = r.states[at];
        let gone = 0;
        let top = Math.abs(y0);
        for (let i = 1; i < r.n; i++) {
          const y = r.states[i * r.width + at];
          gone = Math.max(gone, Math.abs(y - y0));
          top = Math.max(top, Math.abs(y));
        }
        if (!(gone > TREMBLE * Math.abs(y0))) continue;
        d = Math.max(d, gone);
        part = Math.max(part, gone / top);
      }
      return { nm, d, part };
    };
    const most = (cells) => {
      const all = names.map((nm) => far(nm, cells)).filter((x) => x.d > 0).sort((a, b) => b.d - a.d);
      const seen = all.filter((x) => x.part >= TICK_PART);
      return (seen.length ? seen : all).slice(0, TICK_FIRST);
    };
    const here = isFace(state.cell) ? (state.cell === 'right' ? m.fracture - 1 : 0) : Math.min(state.cell, (m.fracture || 1) - 1);
    let picks = most([here * stride]);
    if (!picks.length && m.fracture > 1) picks = most(Array.from({ length: m.fracture }, (_, c) => c * stride));
    if (!picks.length) return;
    // In the model's own order, as its text and the list beside the chart have them.
    const on = new Set(picks.map((x) => x.nm));
    state.picked = m.species.filter((nm) => on.has(nm));
    state.ticked = state.picked;
    state.tickedAs = on.size === 1 ? 'the one species that changed' : `the ${on.size} species that changed most`;
  }

  /** What the note says of ticks put in for the reader: the same of that run and of each after it, so that nothing below it moves. */
  function tickedNote() {
    if (!state.ticked || state.ticked !== state.picked) return '';
    return `ticked for you at the first run: ${state.tickedAs}`;
  }

  /*
    THE RUN DRAWN: the chart of it on the tab in sight. The other tabs' are
    drawn when their tabs are shown (TABS), so that nothing is drawn behind
    another tab -- a map of a long run takes a while -- or laid out at a
    width that is not its box's.
  */
  function drawRun() {
    const draw = { time: drawTime, profile: drawProfile, gradient: drawGradient, composition: ui.drawComp }[state.tab];
    if (draw) draw();
  }

  /*
    WHAT THE CHARTS ALONG THE COLUMN OPEN ON: at the first run of a model,
    where neither the reader nor the model's example has said, what <DATA>
    has measured along the column, else a species that is not the same all
    along it (RtmColumn.telling) -- a species held fixed is one flat line
    against distance and one colour as a gradient, and so is the acid of a
    buffered water. What a run has opened on stays, whatever the next run of
    that model comes to; with another model, what the reader chose stays, and
    what the page chose (state.opensOn) is chosen again.
  */
  const drawable = (key) => speciesNames().includes(key) || !!quantityOf(key);
  const profileChosen = () => state.profileSpecies === PROFILE_TICKED || drawable(state.profileSpecies);
  const gradChosen = () => (state.gradSpecies === GRAD_ZONES ? zoneItems(state.compiled).length > 0 : drawable(state.gradSpecies));
  /** Those of a model's species a chart can open on: neither held fixed, nor the electron or a surface's potential, which are no amounts. */
  function movingOf(m) {
    const none = new Set([...(m.redox ? [m.redox.name] : []), ...((m.surface && m.surface.potentials) || []).map((p) => p.name)]);
    return m.species.filter((nm, k) => !(m.fixed && m.fixed[k]) && !none.has(nm));
  }
  function openAlong(r) {
    const m = r.model;
    const open = [...(profileChosen() ? [] : ['profileSpecies']), ...(gradChosen() ? [] : ['gradSpecies'])];
    if (!open.length || !m.transport || m.fracture < 2) return;
    const known = (m.data || []).filter((tab) => tab.kind === 'distance' && tab.rows.length).flatMap((tab) => tab.columns)
      .find((key) => !/^sd\(/.test(key) && runHas(r, key));
    const names = movingOf(m);
    const on = known || RtmColumn.telling(m, r, names) || names[0] || m.species[0];
    for (const key of open) { state[key] = on; state.opensOn[key] = on; }
  }

  // In a stirred water, which has nothing along it to choose by, the pickers show the first that is not held fixed, and nothing is chosen.
  const firstOf = (m) => (m ? movingOf(m)[0] || m.species[0] : '');
  function renderProfileSpecies() {
    const now = profileChosen() || !state.compiled ? state.profileSpecies : firstOf(state.compiled);
    $('rtmProfileSpecies').innerHTML = `<option value="${PROFILE_TICKED}"${now === PROFILE_TICKED ? ' selected' : ''}>`
      + 'Those ticked against time, at one time</option>' + pickerOptions(now);
  }

  function renderGradSpecies() {
    const zones = zoneItems(state.compiled).length > 0;
    const now = gradChosen() || !state.compiled ? state.gradSpecies : firstOf(state.compiled);
    $('rtmGradSpecies').innerHTML = (zones ? `<option value="${GRAD_ZONES}"${now === GRAD_ZONES ? ' selected' : ''}>`
      + 'The redox zones: the couple holding the pe</option>' : '') + pickerOptions(now);
  }

  /* ---------------------------------------------------------------------
     Charts
     --------------------------------------------------------------------- */
  // The buttons Plotly has over a chart, for a page saved from one. A camera on a chart here makes the picture that Export >
  // PNG makes, at the size chosen in Figure…, not Plotly's, which is of the chart as it is on the screen.
  const PAGE_CONFIG = { displaylogo: false, responsive: true, modeBarButtonsToRemove: ['select2d', 'lasso2d', 'autoScale2d'] };
  const CAMERA = { name: 'png', title: 'Save as PNG', icon: { width: 24, height: 24,
    path: 'M2 7H7L9 4H15L17 7H22V20H2ZM12 8.5a4.5 4.5 0 1 0 0 9a4.5 4.5 0 1 0 0-9ZM12 10.5a2.5 2.5 0 1 1 0 5a2.5 2.5 0 1 1 0-5Z' },
  click: (gd) => ui.savePicture(Object.keys(CHARTS).find((pane) => CHARTS[pane].plot === gd.id), 'png') };
  // (Plotly's own tips lie over the tab's buttons for some seconds. What they say, the button Whole chart does and the (i) tells;
  // a page saved from a chart has neither, and keeps them.)
  const PLOT_CONFIG = { ...PAGE_CONFIG, showTips: false, modeBarButtonsToRemove: ['toImage', ...PAGE_CONFIG.modeBarButtonsToRemove],
    modeBarButtonsToAdd: [CAMERA] };

  /*
    THE THEME AND THE COLOURS of a chart. What draws one asks here for them
    each time, never for a colour of its own: the inks by themeColors, a
    curve's colour by its number, which rtm-look.js makes a colour, or a line,
    of in the theme the chart is drawn in. That is the page's, or the one
    in state.drawnIn while a chart is drawn for another place; which is
    state.drawnWide px wide, as many of the page's own as go by the size of
    its type (roomOf).
  */
  state.drawnIn = null;
  state.drawnWide = null;
  /** How wide the place is that a chart is being drawn for: the box on its tab, or a figure; without end where neither is known. */
  const roomOf = (plot) => state.drawnWide || plot.clientWidth || Infinity;
  /** The theme the charts are being drawn in: 'light' or 'dark'. */
  const chartTheme = () => state.drawnIn || (document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');
  function themeColors() {
    const inks = RtmLook.INKS[chartTheme()];
    if (state.drawnIn) return inks;
    const cs = getComputedStyle(document.documentElement);
    const ofSite = (name, own) => cs.getPropertyValue(name).trim() || own;
    return {
      text: ofSite('--text-primary', inks.text),
      muted: ofSite('--text-muted', inks.muted),
      grid: ofSite('--border-color', inks.grid),
      surface: ofSite('--bg-surface', inks.surface),
    };
  }
  /** Colour number k, counted from 0, of the charts' ten. */
  const hue = (k) => RtmLook.colour(k, chartTheme());
  /** The line of curve number k: { color, dash }; dashed where it is of a run kept beside. */
  const curveLine = (k, kept = false) => RtmLook.line(k, chartTheme(), kept);
  /** The mark of what was measured of curve number k, in its colour or in another shade of it. */
  const measuredMark = (k, color = hue(k)) => ({ size: 8, symbol: RtmLook.symbol(k), color, line: { width: 1.6 } });
  /** The colour of a bar or a band number k. */
  const barFill = (k) => RtmLook.fill(k, chartTheme());
  /** The colour scale of marks that go from early to late, or from the inlet on. */
  const markScale = () => RtmLook.ramp(chartTheme());
  /** A colour bar, its title up its side; `more`, what one chart's has besides. */
  const colourBar = (title, more = {}) => ({ title: { text: title, side: 'right', font: { size: 11 } }, thickness: 14, outlinewidth: 0,
    tickfont: { size: 10 }, exponentformat: 'power', minexponent: 5, separatethousands: true, ...more });
  /**
   * Gives the number of each of `names`, keys of species and quantities or names of other things, on the chart being drawn: the
   * one it has on every other (RtmLook.share, state.hues), until another model is opened. `spared`, the numbers that mean
   * something else on this one, the rest of them all together or what adds and what takes away (RtmLook.ROLES).
   */
  function hueNumbers(names, spared = []) {
    const h = state.hues;
    if (h.model !== state.modelNumber) Object.assign(h, { model: state.modelNumber, homes: [] });
    // What is ticked on Against time and drawn there: a tick outlives the model it was made in.
    const r = state.result;
    const bk = besideRun();
    const there = (nm) => (r ? runHas(r, nm) : speciesNames().includes(nm) || !!quantityOf(nm)) || (!!bk && runHas(bk.r, nm));
    const { of, homes } = RtmLook.share(h.homes, state.picked.filter(there), names, spared);
    h.homes = homes;
    return (nm) => of.get(nm);
  }

  /*
    FORMULAS AS PRINT HAS THEM, on every chart: Ca+2 with its charge raised
    and CO3-2 with its 3 lowered, in the names of the curves, the titles, the
    notes and what the pointer says (RtmLook.formula). The page asks for its
    charts by the names the model writes, and the words are gone over as
    each is drawn (Plotly in rtm-ui-core.js): a table saved, a list to choose
    from and the notes in words have the names as they are typed. A choice
    of the reader's, state.formulas, on until it is put off, and kept in the
    browser under a key of its own.
  */
  const FORMULAS_KEY = 'kvot.rtm.formulas';
  function formulasKept() {
    try { return localStorage.getItem(FORMULAS_KEY) !== 'off'; } catch (e) { return true; }
  }
  state.formulas = formulasKept();
  /** Sets the formulas as print has them, or leaves them as they are typed, on the chart in sight and on every other when it is drawn. */
  function setFormulas(on) {
    state.formulas = on;
    try { localStorage.setItem(FORMULAS_KEY, on ? 'on' : 'off'); } catch (e) { /* for this visit, then */ }
    ui.drawAgain();
  }
  /** The names that may stand on a chart and be formulas: the species of every model on show, what their quantities are of -- a phase, a solute -- and PHREEQC's phases. */
  function formulaNames() {
    const models = [state.compiled, ...[state.result, ...state.keptRuns.map((k) => k.r)].map((r) => r && r.model)].filter(Boolean);
    const names = new Set(['H2O']);
    for (const m of new Set(models)) {
      for (const nm of m.species) names.add(nm);
      for (const q of m.quantities || []) { const of = /^\w+\((.+)\)$/.exec(q.key); if (of) names.add(of[1]); }
    }
    for (const nm of [...(pq.view ? pq.view.phases : []), ...(pq.invResult ? pq.invResult.phases.map((ph) => ph.name) : [])]) names.add(nm);
    return names;
  }
  /** What sets the formulas in a text; null where they are to stay as they are typed. */
  const formulaSetter = () => (state.formulas ? RtmLook.typesetter(formulaNames()) : null);
  /**
   * A chart, { data, layout }, as it is to be drawn in `plot`: what it shows says where its run stopped, if it did not reach its
   * end (A RUN THAT CAME NO FURTHER), and its words have their formulas set. A batch's are the headings of its table, which are
   * not the model's names: they stay as the table has them.
   */
  function asPrinted(chart, plot) {
    const of = Object.values(CHARTS).find((c) => c.plot === plot.id);
    const ended = endedOf(of);
    const set = of && of.ofBatch ? null : formulaSetter();
    const said = !ended || !chart.layout.meta ? chart : { ...chart, layout: { ...chart.layout, meta: { ...chart.layout.meta,
      says: chart.layout.meta.says.replace(/(?=; )|$/, `; the run stopped ${stoppedAt(ended)}`) } } };
    return set ? RtmLook.printed(said, set) : said;
  }
  /** The same of one text, for words that a chart has too many of to be gone over one by one. */
  function printedText(text) {
    const set = formulaSetter();
    return set ? set(text) : text;
  }

  /*
    WHAT A CHART SHOWS, in words that stand without the page round it: each
    drawing writes them down with its chart, as layout.meta.says, and a
    figure's title, a page saved of it and a printed sheet have them
    (RtmFigure.said). What is drawn comes first, by name, then against what,
    then where and when, and last the run beside.
  */
  /** The species and quantities drawn, by name: "Mg+2, Na+ and Cl-"; how many, where their names would fill the line. */
  function keysSaid(r, keys) {
    const names = [...new Set(keys)];
    if (names.length <= 6) return listOf(names.map(labelOf));
    const species = names.filter((k) => r.model.species.includes(k)).length;
    return `${names.length} ${species === names.length ? 'species' : species ? 'species and quantities' : 'quantities'}`;
  }
  /** Where in a column: "cell 19 (0.195 m)"; '' in a batch, which has no cells to tell apart, and where a text gives no model. And as a sentence goes on: " at cell 19 (0.195 m)". */
  const placeOf = (m, cell, layer = 0) => (!m ? '' : m.fracture > 1 ? cellPlace(m, cell, layer) : layer && m.matrix ? `rock layer ${layer}` : '');
  const placeSaid = (m, cell, layer = 0) => { const at = placeOf(m, cell, layer); return at ? ` at ${at}` : ''; };
  /** Whose water: "the water of cell 19 (0.195 m)", or in a batch "the water". */
  const waterOf = (m, cell, layer = 0) => { const at = placeOf(m, cell, layer); return at ? `the water of ${at}` : 'the water'; };
  /** The run beside: "; dashed, the run kept at 14:05", or where it is drawn instead: "; below, the run kept at 14:05". */
  const besideSays = (k, where = 'dashed') => (k ? `; ${where}, ${besideTold(k)}${k.r.ended ? `, which stopped ${stoppedAt(k.r.ended)}` : ''}` : '');

  /*
    A RUN THAT CAME NO FURTHER is drawn as far as it came, and no chart of it
    passes for one of the whole run. Over time a thin line stands where it
    stopped, and up its far side, where nothing is drawn, a few words: Plotly
    gives the axis the room they take. What a chart shows says it too
    (asPrinted), and so does the name of every file of it (rtm-ui-export.js).
    How it ended is the run's own `ended`, from rtm-worker.js: { reached,
    asked, why }, times in the model's unit.
  */
  /** How the run that a chart of CHARTS is of ended, where it did not reach its end; else null. */
  const endedOf = (chart) => (chart && (chart.ofRun ? state.result && state.result.ended : chart.ended && chart.ended())) || null;
  /** "at 1.00 s of 10.0 s". */
  const stoppedAt = (ended) => `at ${fmtTime(ended.reached)} of ${fmtTime(ended.asked)}`;
  /**
   * That line and its words, on a chart with time across; nothing where the run reached its end. `x` is the time it came to as
   * the axis has it; `axes`, which of the chart's they are on where it has two pictures, ['x2', 'y2'], or ['x', ''] for all its
   * height; `traces`, what may be drawn past it too, measured later or by a run beside that went on: the words are at the foot
   * of the line where more of that is by its head.
   */
  function markEnd(layout, ended, x, { axes: [across, up] = ['x', 'y'], traces = [] } = {}) {
    if (!ended) return;
    const color = themeColors().text;
    const yref = up ? `${up} domain` : 'paper';
    const axis = layout[`xaxis${across.slice(1)}`];
    const on = (ax, v) => (ax && ax.type === 'log' ? Math.log10(v) : v);
    const at = on(axis, x);
    const xs = traces.flatMap((t) => [t.x[0], t.x[t.x.length - 1]]).map((v) => on(axis, v)).filter(Number.isFinite);
    const strip = 0.04 * (Math.max(at, ...xs) - Math.min(at, ...xs));
    let low = 0;
    for (const [name, those] of Object.entries({ yaxis: traces.filter((t) => !t.yaxis), yaxis2: traces.filter((t) => t.yaxis) })) {
      const points = those.flatMap((t) => Array.from(t.x, (v, i) => [on(axis, v) - at, on(layout[name], t.y[i]), t.mode === 'markers' ? 9 : 1]))
        .filter(([, v]) => Number.isFinite(v));
      const [lo, hi] = points.reduce(([a, b], [, v]) => [Math.min(a, v), Math.max(b, v)], [Infinity, -Infinity]);
      for (const [past, v, weight] of points) if (past > 0 && past < strip) low += v > (lo + hi) / 2 ? weight : -weight;
    }
    layout.shapes = [...(layout.shapes || []), { type: 'line', layer: 'above', line: { color, width: 1 }, xref: across, x0: x, x1: x, yref, y0: 0, y1: 1 }];
    layout.annotations = [...(layout.annotations || []), { text: `stopped here, ${stoppedAt(ended)}`, textangle: -90, showarrow: false, font: { size: 11, color },
      bgcolor: RtmLook.tint(RtmLook.GROUNDS[chartTheme()][0], 0.8), xref: across, x: at, xanchor: 'left', yref, ...(low > 0 ? { y: 0, yanchor: 'bottom' } : { y: 1, yanchor: 'top' }) }];
    // An axis that is given its two ends is given that room as well.
    if (axis.range) axis.range = [axis.range[0], Math.max(axis.range[1], at + 0.05 * (at - axis.range[0]))];
  }

  /** A chart's box as tall as the rows drawn in it need; with nothing given, as tall as its tab has room for (rtm.css). */
  function boxHeight(plot, px = 0) {
    plot.classList.toggle('by-rows', px > 0);
    if (px > 0) plot.style.setProperty('--plot-height', `${Math.round(px)}px`);
    else plot.style.removeProperty('--plot-height');
  }

  /** What an axis along the run, along the column or over what is varied is of (WHAT AN AXIS IS OF): the thing, how far it goes, and from where. */
  const stretchOf = (thing, to, from = '') => [thing, from, to].join('|');

  /*
    ALONG THE COLUMN, IN THE UNIT THAT READS BEST (RtmColumn.unitTo). A chart
    is made in metres, as the run has it, and this is the last thing done to
    it: what is on its x axis -- or, `way` 'y', on that of a map or of the
    fronts -- in the lines and the points, in the thin lines where the
    material changes and in a range given it, and the unit in its title. Each
    trace keeps its metres (meta.metres) and the layout what the axis is
    called with them, for the table that is saved (chartTable). Nothing is
    done where they are metres.
  */
  const AXES_OF = { x: /^xaxis\d*$/, y: /^yaxis\d*$/ };
  function inLength(traces, layout, far, way = 'x') {
    const unit = RtmColumn.unitTo(far);
    const [f, sign] = unit;
    if (f === 1) return;
    const as = (v) => (typeof v === 'number' ? Number((v * f).toPrecision(12)) : v);
    for (const t of traces) {
      t.meta = { ...t.meta, metres: Array.from(t[way]) };
      t[way] = t.meta.metres.map(as);
    }
    const [from, to] = [`${way}0`, `${way}1`];
    for (const s of layout.shapes || []) if (/^[xy]\d*$/.test(s[`${way}ref`])) Object.assign(s, { [from]: as(s[from]), [to]: as(s[to]) });
    const scenes = Object.keys(layout).filter((k) => /^scene\d*$/.test(k)).map((k) => layout[k]);
    let called = '';
    for (const on of [layout, ...scenes]) {
      for (const k of Object.keys(on)) {
        if (!AXES_OF[way].test(k)) continue;
        const { title, range } = on[k];
        const text = (title && title.text) || '';
        called = called || text;
        on[k] = { ...on[k], ...(range && on[k].type !== 'log' ? { range: range.map(as) } : {}),
          ...(text ? { title: { ...title, text: text.replace(/\(m\)/, `(${sign})`) } } : {}) };
      }
    }
    layout.meta = { ...layout.meta, metres: called, unit };
  }
  /** What is on a trace's x or y, distances in metres. */
  const metresOf = (t, way) => (t.meta && t.meta.metres) || t[way] || [];
  /** The species and quantities ticked that are drawn on the right-hand axis, pH, SI and the like, or those on the left. */
  const tickedOn = (right) => state.picked.filter((nm) => (axisOf(nm) === 'index') === right);

  function baseLayout() {
    const c = themeColors();
    return {
      margin: { l: 70, r: 20, t: 14, b: 48 },
      paper_bgcolor: 'rgba(0,0,0,0)',
      plot_bgcolor: 'rgba(0,0,0,0)',
      font: { color: c.text, size: 11 },
      legend: { orientation: 'h', y: -0.18, font: { size: 10 } },
      // Powers of ten where a number is too small or too large to write out, never the 10f and 1p of Plotly's own way.
      xaxis: { gridcolor: c.grid, zeroline: false, linecolor: c.grid, exponentformat: 'power', minexponent: 5, separatethousands: true,
        hoverformat: RtmLook.FIGURES.along },
      // automargin: a tick label as long as 2.824×10⁻⁷ is wider than the 70 px
      // margin, and ran under the axis title; the margin now grows to take
      // the labels, and the title stands off beyond them -- 8 px, from the
      // template, which every y axis takes, whose title a chart sets anew.
      yaxis: { gridcolor: c.grid, zeroline: false, linecolor: c.grid, exponentformat: 'power', separatethousands: true,
        hoverformat: RtmLook.FIGURES.amount, automargin: true },
      template: { layout: { yaxis: { title: { standoff: 8 } } } },
      hovermode: 'x unified',
      // Said explicitly: Plotly's default hover box is near-white whatever the
      // page is, which on the dark theme is light text on a light background.
      hoverlabel: { bgcolor: c.surface, bordercolor: c.grid, font: { color: c.text, size: 11 }, namelength: 60 },
      // Plotly's own buttons, which may stand over the chart: on the page's ground rather than on a grey of theirs.
      modebar: { bgcolor: RtmLook.tint(RtmLook.GROUNDS[chartTheme()][0], 0.75), color: c.muted, activecolor: c.text },
    };
  }

  /** The right-hand axis of a chart whose layout has its left one: linear, its grid left to the left one, `text` its title. */
  const rightAxis = (layout, text) => ({ ...layout.yaxis, type: 'linear', range: undefined, overlaying: 'y', side: 'right', showgrid: false,
    title: { text, font: { size: 11 } }, uirevision: tickedOn(true) });

  /**
   * What a chart draws, as a table. Lines and points: the x of all of them
   * in order, then each trace's value there, headed by what the trace says
   * it is of (meta.head, by RtmNames.head) or else by its name. A map,
   * contours or a surface: a row per distance, a column per time. The middle
   * of a cell as it is reckoned, 0.42500000000000004, and the same place as
   * it was typed for what was measured there are one row, as it was typed.
   * Distances are in metres whatever the chart has them in, and `lengths`
   * says which column they are.
   */
  function chartTable(plot, shown = Plotly.asked(plot)) {
    const { data, layout } = shown || { data: [] };
    if (!data.length) return null;
    const grid = data.find((tr) => ['heatmap', 'contour', 'surface'].includes(tr.type));
    if (grid) {
      const title = (grid.meta && grid.meta.head) || (grid.colorbar && grid.colorbar.title && grid.colorbar.title.text) || 'value';
      // A map of categories, the redox zones: each by its name.
      const cat = grid.meta && grid.meta.categories;
      const at = grid.meta && grid.meta.at ? ` at ${grid.meta.at}` : '';
      return { head: [RtmNames.corner(`${title}${at}`, state.result ? RtmColumn.head(state.result.model) : 'distance (m)', timeAxis().title), ...grid.x],
        rows: metresOf(grid, 'y').map((y, j) => [y, ...grid.z[j].map((v) => (v === null || v === undefined ? null : cat ? cat[v] : v))]), lengths: [0] };
    }
    const xs = [];
    const rowOf = new Map();
    for (const x of [...new Set(data.flatMap((tr) => Array.from(metresOf(tr, 'x'))))].sort((a, b) => a - b)) {
      const last = xs[xs.length - 1];
      const same = xs.length > 0 && Math.abs(x - last) <= 1e-12 * Math.abs(x);
      if (!same) xs.push(x); else if (String(x).length < String(last).length) xs[xs.length - 1] = x;
      rowOf.set(x, xs.length - 1);
    }
    const inMetres = layout.meta && layout.meta.metres;
    const xTitle = inMetres || (layout.xaxis && layout.xaxis.title && layout.xaxis.title.text) || 'x';
    const cols = data.map((tr) => {
      const m = new Map();
      Array.from(metresOf(tr, 'x')).forEach((x, i) => m.set(rowOf.get(x), tr.y[i]));
      return m;
    });
    return { head: [xTitle, ...data.map((tr) => (tr.meta && tr.meta.head) || withUnit(tr.name, tr.meta && tr.meta.unit))],
      rows: xs.map((x, i) => [x, ...cols.map((m) => (m.has(i) ? m.get(i) : null))]), ...(inMetres ? { lengths: [0] } : {}) };
  }

  /**
   * The value of one species in one cell at every stored time -- or, at an
   * end of the column, what crosses it: the model's own sum over the states
   * beside that end, worked out at each stored point.
   */
  function series(name, cell, layer = state.layer, r = state.result) {
    // A quantity: as the worker worked it out, or null until it has (fetchQuantities). An end has none.
    if (runQuantity(r, name)) return isFace(cell) ? null : quantitySeries(name, modelCell(cell, layer, r), r);
    const ns = r.model.nspecies;
    const si = r.model.species.indexOf(name);
    if (si < 0) return null;
    if (isFace(cell)) {
      const f = r.model.faces && r.model.faces[cell] ? r.model.faces[cell][si] : null;
      if (!f) return null;
      const flux = new Float64Array(r.n);
      // What crosses it besides: the pull of the ions on one another, and a diffusion down the activities (rtmBesides).
      const more = r.besides ? r.besides[cell] : null;
      for (let i = 0; i < r.n; i++) {
        // The face's constant at that time, where <INFLOW> changes the water at the left end: the worker's own
        // reading of it (rtm-worker.js, which the page loads too).
        let v = rtmFaceConstant(f, r.t[i]);
        for (const [idx, w] of f.terms) v += w * r.states[i * r.width + idx];
        flux[i] = more ? v + more[i * ns + si] : v;
      }
      return flux;
    }
    const stride = r.model.stride || 1;
    const col = (cell * stride + Math.min(layer, stride - 1)) * ns + si;
    const out = new Float64Array(r.n);
    for (let i = 0; i < r.n; i++) out[i] = r.states[i * r.width + col];
    return out;
  }

  /*
    THE UNIT A CONCENTRATION IS SHOWN IN, on Against time, Against distance
    and Gradient and in the water's listing: the model's own, or -- under
    ACTIVITY, whose concentrations are mol/kgw -- mmol, µmol or nmol per
    kgw, or mg or µg per kgw by the formula mass: a species by its own
    (formulaMassesOf in rtm-model.js), a mineral by what its relation makes
    it, an element's total or a valence state's by the element's atomic
    weight, the sulfate's as SO4. A model without ACTIVITY that names its
    unit, CONC_UNIT = mol/L (or mol/kgw), is shown the same way in that unit
    -- mmol/L, mg/L. The axes and the headings say the unit wherever it is
    known, the model's own too. A model that names none is in whatever unit
    the text means, and the axes claim none: shown times 10^3, 10^6 or 10^9,
    and never weighed. pH, pe, an SI and the like are shown as they are. What has no
    such unit -- a pressure, an alkalinity in mg, a species with no formula
    in mg -- is left off a chart of several, which the note says, and a
    chart of one draws it as the model has it.
  */
  const CONC_UNITS = {
    mmol: { scale: 1e3, unit: 'mmol', bare: '× 10³' },
    umol: { scale: 1e6, unit: 'µmol', bare: '× 10⁶' },
    nmol: { scale: 1e9, unit: 'nmol', bare: '× 10⁹' },
    mg: { scale: 1e3, mass: true, unit: 'mg' },
    ug: { scale: 1e6, mass: true, unit: 'µg' },
  };
  /** The unit a model's concentrations are in: mol/kgw under ACTIVITY, else its CONC_UNIT -- mol/L or mol/kgw -- else '', as the model has them. */
  const concBase = (m) => (m && m.activity ? 'mol/kgw' : (m && m.settings && m.settings.CONC_UNIT) || '');
  /** The model as it was last compiled, to be asked of its species and quantities as a run is; one with nothing in it where the text does not compile. */
  const asCompiled = () => ({ model: state.compiled || { species: [], quantities: [] } });
  /** The model's own unit, as shownUnit gives one. */
  const ownUnit = (r) => ({ id: '', scale: 1, mass: false, text: concBase(r && r.model), bare: !concBase(r && r.model), why: '' });
  /** A unit of the table over a model's: mmol/L, mg/kgw. */
  const unitOver = (x, base) => `${x.unit}/${base.split('/')[1]}`;
  /**
   * The unit chosen, as run r can show it: { id, scale, mass, text, bare, why } -- id '' the model's own; text what an
   * axis says, '' where the model names no unit, and '× 10³' where it is scaled then (bare); why the note's words where
   * a mass is the model's own for want of a unit to weigh.
   */
  function shownUnit(r = state.result) {
    const base = concBase(r && r.model);
    const u = CONC_UNITS[state.concUnit];
    const own = ownUnit(r);
    if (!u) return own;
    if (u.mass && !base) {
      return { ...own, why: `in the model's own unit: ${u.unit} needs the unit the concentrations are in, ACTIVITY's mol/kgw or a CONC_UNIT` };
    }
    return { id: state.concUnit, scale: u.scale, mass: !!u.mass, text: base ? unitOver(u, base) : u.bare, bare: !base, why: '' };
  }
  // The electron's state is its activity, a potential's exp(-F psi/RT): neither an amount.
  const noAmount = (m, key) => (m.redox && m.redox.name === key) || !!(m.surface && (m.surface.potentials || []).some((p) => p.name === key));
  /** What run r has of the quantity `key`: { key, label, group, unit, axis }, or null for a species. */
  const quantityIn = (r, key) => (r.model.species.includes(key) ? null : (r.model.quantities || []).find((q) => q.key === key) || null);
  /**
   * How run r shows `key` in the unit u (shownUnit): { f }, its values times f; { why }, why it cannot be -- a pressure,
   * a species with no formula in mg; or null, no concentration (pH, an SI and the like), shown as it is.
   */
  function shownAs(r, key, u) {
    const m = r.model;
    const k = m.species.indexOf(key);
    const q = quantityIn(r, key);
    if (k < 0 && (!q || q.axis === 'index')) return null;
    if (!u.id) return { f: 1 };
    const base = concBase(m);
    if (u.mass && !base) return { why: 'no unit named' };
    if (k >= 0) {
      if (noAmount(m, key)) return { why: 'no amount' };
      if (!u.mass) return { f: u.scale };
      const M = m.masses ? m.masses[k] : null;
      return M > 0 ? { f: u.scale * M } : { why: 'no formula mass' };
    }
    // The model's totals are in its unit, or in mol/kgw where it names none, as they always were.
    const qBase = base || 'mol/kgw';
    const qEq = qBase.replace(/^mol/, 'eq');
    if (q.unit === qEq && !u.mass) return { f: u.scale };
    if (q.unit !== qBase) return { why: q.unit === qEq ? 'in equivalents' : `in ${q.unit || 'a unit of its own'}` };
    if (!u.mass) return { f: u.scale };
    const M = q.group === 'totals' ? totalMass(key) : null;
    return M > 0 ? { f: u.scale * M } : { why: 'no formula mass' };
  }
  /** The unit run r shows `key` in, the unit u chosen: mg/kgw, meq/kgw, V, × 10³; '' where it has none, or the model names none for it. */
  function unitOf(r, key, u) {
    const base = concBase(r.model);
    const q = quantityIn(r, key);
    const own = q ? q.unit || '' : noAmount(r.model, key) ? '' : base;
    const shown = u.id ? shownAs(r, key, u) : null;
    if (shown && shown.f) return /^eq\//.test(own) ? u.text.replace(/mol/, 'eq') : u.text;
    // The model's totals say mol/kgw where it names no unit: no axis claims that.
    return q && q.axis === 'conc' && !base && /^(mol|eq)\/kgw$/.test(own) ? '' : own;
  }

  /*
    WHAT AN AXIS IS TITLED, of the keys on it: each kind of thing once, in
    the order they come, with its unit where one is known -- 'concentration
    (mol/kgw)' of species and elements' totals, 'saturation index', 'log
    activity' -- and what is alone on the axis by its own name, since a chart
    of one curve has no legend to say it.
  */
  const KIND_NAMES = { totals: 'concentration', gases: 'partial pressure', saturation: 'saturation index', activities: 'log activity',
    exchange: 'share of the exchanger', surface: 'share of the surface sites' };
  function kindOf(r, key) {
    const q = quantityIn(r, key);
    if (!q) return noAmount(r.model, key) ? `activity of ${key}` : 'concentration';
    if (q.group === 'reactions') return q.of ? 'extent of reaction' : 'rate of reaction';
    return key === 'alk(CO3)' ? q.label : KIND_NAMES[q.group] || q.label;
  }
  /** What a chart of one key calls it: a species' concentration, a quantity by its label; with its unit. */
  function titleOf(r, key, u) {
    const q = quantityIn(r, key);
    return withUnit(q ? q.label : noAmount(r.model, key) ? kindOf(r, key) : `${key} concentration`, unitOf(r, key, u));
  }
  function axisTitle(r, keys, u) {
    const here = [...new Set(keys)];
    if (here.length === 1) return titleOf(r, here[0], u);
    // One of its kind among others by its own name, too: pH, SI(Calcite).
    const kinds = new Map();
    for (const key of here) {
      const id = `${kindOf(r, key)}|${unitOf(r, key, u)}`;
      kinds.set(id, [...(kinds.get(id) || []), key]);
    }
    const said = [...kinds.values()].map((of) => (of.length === 1 && kindOf(r, of[0]) !== 'concentration' ? titleOf(r, of[0], u)
      : withUnit(kindOf(r, of[0]), unitOf(r, of[0], u))));
    // A title longer than an axis is high goes on two lines, parted where the longer of the two is the shortest.
    if (said.length < 2 || said.join(', ').length <= TITLE_LINE) return said.join(', ');
    const longer = (two) => Math.max(...two.map((x) => x.length));
    return said.slice(1).map((_, i) => [said.slice(0, i + 1).join(', '), said.slice(i + 1).join(', ')])
      .reduce((best, two) => (longer(two) < longer(best) ? two : best)).join(',<br>');
  }
  const TITLE_LINE = 52;

  /** What one mole of a total weighs, g/mol: an element's, or a valence state's, its atomic weight; the sulfate's SO4's. */
  function totalMass(key) {
    if (key === 'tot(SO4)') return RtmModel.formulaMass('SO4');
    const el = /^tot\(([A-Z][a-z]?)(?:\(-?[\d.]+\))?\)$/.exec(key);
    return el ? RtmModel.ATOMIC_WEIGHTS[el[1]] || null : null;
  }
  /** What a chart's note says of the keys left off in the unit shown: [[label, why]]. */
  function unitNote(u, left) {
    if (!left.length) return '';
    const by = new Map();
    for (const [label, why] of left) {
      if (!by.has(why)) by.set(why, []);
      if (!by.get(why).includes(label)) by.get(why).push(label);
    }
    return `left off${u.bare ? '' : `, not in ${u.text}`}: ${[...by].map(([why, ls]) => `${ls.join(', ')} (${why})`).join(', ')}`;
  }
  /** What a chart of one key says where it draws it as the model has it, not in the unit chosen. */
  const ownUnitNote = (u, label, why) => `${label} as the model has it${u.bare ? '' : `, not in ${u.text}`}: ${why}`;
  /** Why the kept run's `label` is not drawn beside: it cannot be shown in the unit chosen. */
  const besideUnitWhy = (u, label, why) => `its ${label} cannot be ${u.bare ? 'scaled' : `shown in ${u.text}`} (${why})`;

  // The unit selects, one on each chart's bar and on the listing's, as one: what the model on show can be shown in.
  const UNIT_SELECTS = ['rtmUnitTime', 'rtmUnitProfile', 'rtmUnitGrad', 'rtmUnitComp'];
  function renderUnits() {
    const r = state.result || (state.compiled ? { model: state.compiled } : null);
    const base = concBase(r && r.model);
    const opts = [['', base || 'as the model has them', false],
      ...Object.entries(CONC_UNITS).map(([id, x]) => [id, base ? unitOver(x, base) : x.mass ? `${x.unit}, with ACTIVITY or a CONC_UNIT` : x.bare,
        !base && !!x.mass])];
    const html = opts.map(([id, label, off]) => `<option value="${id}"${off ? ' disabled' : ''}>${esc(label)}</option>`).join('');
    const now = shownUnit(r).id;
    for (const id of UNIT_SELECTS) {
      const sel = $(id);
      if (!sel) continue;
      sel.innerHTML = html;
      sel.value = now;
    }
  }

  /*
    WHERE A LOG TIME AXIS STARTS, its "from" left blank: a little before the
    first of what is drawn begins to move. A stiff run's first steps are
    femtoseconds, and along a far-field path nothing happens for a hundred
    years: a start written for one model leaves most of another's axis to
    nothing. It is the first stored time at which a curve has gone a
    hundredth of the way it goes, half of that, and down from there to a
    round power of ten; never before the first stored time, and never past a
    hundredth of the run, so that two decades at the least are on it. A
    curve that only trembles, by less than a millionth of its size, starts
    nothing.
  */
  const FIRST_PART = 0.01;
  const TREMBLE = 1e-6;
  /** x, the times on the axis; curves, each a function of the stored point that gives the curve's value there. */
  function firstChange(x, curves) {
    const n = x.length;
    const end = n ? x[n - 1] : 0;
    if (!(end > 0)) return 0;
    let at = n;
    for (const y of curves) {
      let i0 = 0;
      while (i0 < n && !Number.isFinite(y(i0))) i0++;
      if (i0 >= n) continue;
      const y0 = y(i0);
      let far = 0;
      let big = Math.abs(y0);
      for (let i = i0 + 1; i < n; i++) {
        const v = y(i);
        if (!Number.isFinite(v)) continue;
        far = Math.max(far, Math.abs(v - y0));
        big = Math.max(big, Math.abs(v));
      }
      if (!(far > TREMBLE * big)) continue;
      for (let i = i0 + 1; i < at; i++) if (Math.abs(y(i) - y0) >= FIRST_PART * far) { at = i; break; }
    }
    let first = 0;
    while (first < n && !(x[first] > 0)) first++;
    const t = at < n && x[at] > 0 ? x[at] / 2 : end / 1e4;
    return Math.max(x[first], Math.min(10 ** Math.floor(Math.log10(t) + 1e-9), end / 100));
  }
  /**
   * Where the "from" box has a log time axis start: { from, said }. `from` is null where the axis starts itself (firstChange):
   * the box blank, or holding no number, or a time -- left from a longer run -- that this one, its last at `end` on the axis
   * ax, has nothing after; `said` is then what the chart's note says of it.
   */
  function typedFrom(text, end, ax) {
    const t = String(text || '').trim();
    if (!t) return { from: null, said: '' };
    const from = typedNumber(t);
    if (!Number.isFinite(from)) return { from: null, said: `could not read "${t}" as where the time axis starts` };
    if (from >= end) return { from: null, said: `the run has nothing after the "from" of ${fmtAxisNumber(ax, from)}: the time axis starts by itself` };
    return { from, said: '' };
  }
  // A log time axis has no place for t = 0, which is all that a run stopped at once has stored.
  const ONLY_START = 'The run has nothing stored after its start, which a log time axis has no place for.';
  /**
   * A log time axis of curves begins at the power of ten just before the first of them, where that is near enough to leave no
   * gap to speak of, and has that number at its end: a point is seldom stored at the very time the axis starts at. (Plotly's
   * own way of having a number on an axis, autorangeoptions, drew the stretch before the curves and none of them.)
   */
  function beginAxis(axis, traces) {
    if (!traces.length || traces.some((t) => t.mode !== 'lines' || !t.x.length)) return;
    const first = Math.log10(Math.min(...traces.map((t) => t.x[0])));
    const last = Math.log10(Math.max(...traces.map((t) => t.x[t.x.length - 1])));
    const ten = Math.floor(first + 1e-9);
    if (last > first && first - ten <= 0.03 * (last - ten)) axis.range = [ten, last];
  }

  /*
    THE FLOOR OF A LOG CONCENTRATION AXIS: the least concentration it shows,
    typed after its box; empty, the axis reaches the least drawn, as Plotly
    ranges it, but follows no curve further down than twelve powers of ten
    below its highest (RtmLook.footOf). A redox run's species span 150
    decades -- methane at 1e-144 where the water is oxic -- and that range
    squeezed every curve that matters into the top few millimetres. What lies
    below drops out of view, which the chart's note says; the data drawn, and
    so what is saved, are every value still.
  */
  function logFloor(text) {
    const t = String(text || '').trim();
    if (!t) return { lo: null, at: null, bad: '' };
    const v = typedNumber(t);
    return Number.isFinite(v) && v > 0 ? { lo: Math.log10(v), at: v, bad: '' } : { lo: null, at: null, bad: t };
  }
  /** The floor typed, or else the one that the curves ask for: of each its `hi` and its `pos` (spanOver). */
  function floorOver(text, spans) {
    const f = logFloor(text);
    const lo = f.lo === null ? RtmLook.footOf(spans) : null;
    return lo === null ? f : { ...f, lo, at: Number(`1e${lo}`), own: true };
  }
  // The log axis from the floor to a little above the largest value drawn on it.
  function floorRange(lo, arrays) {
    let top = -Infinity;
    for (const ys of arrays) for (const v of ys) if (v > 0 && Number.isFinite(v)) top = Math.max(top, Math.log10(v));
    return top > lo ? [lo, top + Math.max(0.05, 0.04 * (top - lo))] : [lo, lo + 1];
  }
  const NOT_ALL = 'on down: a smaller number after "from" shows more';
  // What a chart's note says of its floor: where the axis starts, in the unit shown, and which curves lie wholly below it, or what was not read.
  function floorNote(f, curves, unit = '') {
    if (f.bad) return `could not read "${f.bad}" as where the log axis starts`;
    if (f.lo === null) return '';
    const from = `the log axis from ${f.at.toExponential()}${unit && !/^×/.test(unit) ? ` ${unit}` : ''}`;
    const named = (low) => [...new Set(curves.filter((cv) => low(Array.from(cv.y || []))).map((cv) => cv.name))];
    // Its own floor cuts off the foot of a curve, and none that lies below it all through.
    if (f.own) {
      const on = named((y) => y.some((v) => v > 0 && v < f.at));
      return !on.length ? from : `${from}, though ${on.length > 3 ? 'some of the curves go' : `${listOf(on)} ${on.length > 1 ? 'go' : 'goes'}`} ${NOT_ALL}`;
    }
    const under = named((y) => !y.some((v) => v >= f.at));
    return `${from}${under.length ? `, below it all through: ${under.join(', ')}` : ''}`;
  }

  /*
    WHAT AN AXIS IS OF, where its title and its range are no measure of it
    (its uirevision): a part of it zoomed in on stays while that is the same
    (rtm-view.js). An axis of time or of distance is of the stretch it is
    over, one of values of what is drawn on it, and either of the "from" typed
    for it.
  */
  function drawTime() {
    // Nothing to draw with: the numbers of the run, or what to start from, all the same.
    if (!Plotly.there) {
      $('rtmTimeEmpty').hidden = true;
      ui.showStart(!state.result);
      drawEvery(state.result);
      return;
    }
    const plot = $('rtmChartTime');
    const empty = $('rtmTimeEmpty');
    const r = state.result;
    // Cell stands aside while Cells lists some.
    const tc = timeCells(r);
    const several = tc.several;
    $('rtmCell').disabled = several;
    if (!r || !state.picked.length) {
      drawBtc(null);
      // Every species in numbers is of the run, whatever is ticked.
      drawEvery(r);
      Plotly.purge(plot);
      plot.hidden = true;
      // Nothing ticked, or nothing run: then some of the examples to start from (rtm-ui-gallery.js).
      empty.hidden = !r;
      ui.showStart(!r);
      return;
    }
    empty.hidden = true;
    ui.showStart(false);
    plot.hidden = false;
    // Where: the cells listed in Cells, or the one Cell chooses -- a cell, or an end of the column.
    const face = !several && isFace(state.cell);
    // The quantities picked that the worker has still to work out: asked for, and drawn when they come.
    const mcs = face ? [] : tc.at.map((c) => modelCell(c, state.layer));
    const missing = face ? [] : state.picked.filter((k) => isQuantity(k) && mcs.some((mc) => quantityPending(k, mc)));
    if (missing.length) fetchQuantities(missing, mcs);
    const logT = $('rtmLogT').checked;
    const logY = $('rtmLogY').checked;
    // The time axis: the model's unit, or pore volumes where the water flows; the "from" is read on it.
    const ax = timeAxis(r);
    const xr = axisTimes(r, ax);
    const traces = [];
    const skipped = [];
    // Each key its colour, its measured points the same.
    const numberOf = hueNumbers(state.picked);
    // At several cells, each in steps of lightness of it down the column from the inlet, and named by where it is.
    const leftward = !!(r.model.settings && r.model.settings.ADVECTION && r.model.settings.VELOCITY < 0);
    const fromInlet = tc.at.slice().sort((a, b) => (leftward ? b - a : a - b));
    // The unit the concentrations are shown in, and what has none in it: left off, and the note says so.
    const u = shownUnit(r);
    const unitLeft = [];
    // The kept run beside it: the same keys at the same cells, dashed in the same colours, at its times on this axis.
    const bk = besideRun();
    const kt = bk ? besideAxis(bk, ax) : null;
    const besideLeft = [];
    const besideComing = [];
    const besideTraces = [];
    const besideUnits = [];
    // Where a log axis starts: as typed, or before the first curve drawn begins to move, the kept run's among them.
    const typed = typedFrom($('rtmTMin').value, xr[r.n - 1], ax);
    const curvesOf = (run) => {
      const at = run === r ? tc.at : tc.at.filter((c) => !besidePlace(bk, c, state.layer));
      return state.picked.map((nm) => keyIn(run, nm)).filter(Boolean).flatMap((key) => at.map((c) => series(key, c, state.layer, run)))
        .filter(Boolean).map((y) => (i) => y[i]);
    };
    const tmin = !logT ? 0 : typed.from !== null ? typed.from
      : Math.min(firstChange(xr, curvesOf(r)), ...(kt ? [firstChange(kt, curvesOf(bk.r))] : []));
    for (const nm of state.picked) {
      const number = numberOf(nm);
      const own = curveLine(number);
      const shades = several ? RtmLook.shades(own.color, tc.at.length, chartTheme()) : [own.color];
      const shown = runHas(r, nm) ? shownAs(r, nm, u) : null;
      if (shown && shown.why) { unitLeft.push([labelOf(nm), shown.why]); continue; }
      const f = shown ? shown.f : 1;
      // An amount goes on the left with the species, log or not; pH, SI and the like on the right, linear.
      const onRight = axisOf(nm) === 'index';
      for (const cell of tc.at) {
        const color = several ? shades[fromInlet.indexOf(cell)] : own.color;
        const name = several ? `${labelOf(nm)} at ${RtmColumn.place(r.model, r.model.centres[cell])}` : labelOf(nm);
        // Which axis it goes on, what of, and how the pointer says its numbers.
        const onAxis = { ...(onRight ? { yaxis: 'y2' } : {}), ...underPointer(nm), meta: { key: nm } };
        if (bk) {
          const of = besideOf(bk, nm, u, face);
          const why = !kt ? BESIDE_NO_PV : of.why || besidePlace(bk, cell, state.layer);
          const mcK = face ? null : modelCell(cell, state.layer, bk.r);
          // What the kept run has not is worth saying only of what this run draws: a tick left from another model is neither's.
          if (why) { if (runHas(r, nm)) besideLeft.push(why); }
          else if (runQuantity(bk.r, of.key) && !face && quantityPending(of.key, mcK, bk.r)) {
            fetchQuantities([of.key], [mcK], bk.r);
            besideComing.push(labelOf(nm));
          } else {
            const ky = series(of.key, cell, state.layer, bk.r);
            const kx = [];
            const kv = [];
            for (let i = 0; ky && i < bk.r.n; i++) {
              if (logT && !(kt[i] >= tmin && kt[i] > 0)) continue;
              const v = ky[i] * of.f;
              if (!Number.isFinite(v) || (logY && !onRight && !(v > 0))) continue;
              kx.push(kt[i]);
              kv.push(v);
            }
            if (kx.length) {
              besideUnits.push(of.other);
              besideTraces.push({ name: `${name}, ${bk.label}`, x: kx, y: kv, mode: 'lines', type: 'scatter',
                line: { ...curveLine(number, true), color, width: 1.6 }, ...onAxis });
            }
          }
        }
        const y = series(nm, cell);
        if (!y) { if (face && isQuantity(nm)) skipped.push(labelOf(nm)); continue; }
        const xs = [];
        const ys = [];
        for (let i = 0; i < r.n; i++) {
          const x = xr[i];
          if (logT && !(x >= tmin && x > 0)) continue;
          const v = y[i] * f;
          if (!Number.isFinite(v) || (logY && !onRight && !(v > 0))) continue;
          xs.push(x);
          ys.push(v);
        }
        if (xs.length) traces.push({ name, x: xs, y: ys, mode: 'lines', type: 'scatter', line: { ...own, color }, ...onAxis });
        // What <DATA> measured of it, at this cell and layer: points, in the unit shown, at their times on the axis.
        if (!face) {
          for (const d of measured('time', nm)) {
            if ((d.tab.cell || 0) !== cell || (d.tab.layer || 0) !== state.layer) continue;
            traces.push({ name: `${name}, measured`, x: ax.per === 1 ? d.x : d.x.map((t) => t * ax.per), y: f === 1 ? d.y : d.y.map((v) => v * f),
              mode: 'markers', type: 'scatter', marker: measuredMark(number, color), ...onAxis });
          }
        }
      }
    }
    traces.push(...besideTraces);
    const besideDrawn = besideTraces.length;
    const layout = baseLayout();
    layout.xaxis.type = logT ? 'log' : 'linear';
    if (logT) beginAxis(layout.xaxis, traces);
    layout.xaxis.title = { text: ax.title, font: { size: 11 } };
    layout.xaxis.uirevision = stretchOf(ax.title, xr[r.n - 1], $('rtmTMin').value);
    layout.yaxis.type = logY ? 'log' : 'linear';
    // Where the log axis starts: the curves on the left, and the kept run's and what was measured with them.
    $('rtmYFrom').disabled = !logY;
    const onLeft = traces.filter((t) => !t.yaxis);
    const floor = logY ? floorOver(state.yFrom, onLeft.map((t) => spanOf(t.y))) : logFloor('');
    const onRight = traces.filter((t) => t.yaxis);
    if (floor.lo !== null) layout.yaxis.range = floorRange(floor.lo, onLeft.map((t) => t.y));
    // An end's flux is per m2 of the water's cross-section -- of the column, per metre of a cylinder, or for a whole sphere --
    // positive to the right.
    const endNamed = face ? RtmColumn.end(r.model, state.cell, `the ${state.cell} end`) : '';
    const flux = face ? `${u.text && !u.bare ? u.text : 'concentration'} · ${RtmColumn.unit(r.model)}/${timeUnit().symbol}` : '';
    const titled = (on) => axisTitle(r, on.map((t) => t.meta.key), u);
    layout.yaxis.title = { text: face ? withUnit(`flux through ${endNamed} (${flux})`, u.bare ? u.text : '') : titled(onLeft),
      font: { size: 11 } };
    layout.yaxis.uirevision = [`${face ? state.cell : 'cell'} in ${u.text} from ${state.yFrom}`, ...tickedOn(false)];
    if (onRight.length) {
      layout.yaxis2 = rightAxis(layout, titled(onRight));
      layout.margin.r = 64;
    }
    markEnd(layout, r.ended, xr[r.n - 1], { traces });
    const drawn = keysSaid(r, traces.map((t) => t.meta.key));
    const placed = !several || tc.at.length < 2 ? placeSaid(r.model, tc.at[0], state.layer)
      : ` at cells ${listOf(tc.at)}${state.layer && r.model.matrix ? `, rock layer ${state.layer}` : ''}`;
    layout.meta = { says: `${face ? `The flux of ${drawn} through ${endNamed} against time` : `${drawn} against time${placed}`}${
      besideDrawn ? besideSays(bk) : ''}` };
    // Where it is of: the one cell and its place, or the cells listed, whose places the legend says.
    const at = face || !(r.model.fracture > 1) ? '' : several && tc.at.length > 1 ? `at cells ${tc.at.join(', ')}, faintest nearest the inlet`
      : `at ${cellPlace(r.model, tc.at[0], state.layer)}`;
    $('rtmTimeNote').textContent = [tickedNote(), at,
      tc.bad.length ? `could not read ${tc.bad.join(', ')} as a cell: ${tc.n} cells, 0 to ${tc.n - 1}` : '',
      tc.more.length ? `${CELLS_MOST} cells at most: ${tc.more.join(', ')} left off` : '',
      face && !r.model.shape.plain ? `${r.model.shape.counted.per}, positive ${RtmColumn.round(r.model) ? 'outwards' : 'to the right'}` : '',
      ax.pv ? `a pore volume ${fmtTime(ax.tw)}` : '', ax.why, logT ? typed.said : '',
      missing.length ? `working out ${missing.map(labelOf).join(', ')}…` : '',
      skipped.length ? `${skipped.join(', ')}: a quantity of the water, which an end has none of` : '',
      u.why, unitNote(u, unitLeft),
      bk && besideDrawn ? besideDrawnNote(bk, ax, besideUnits) : '',
      bk && besideComing.length ? `working out ${besideComing.join(', ')} for ${RtmBeside.called(bk)}…` : '',
      bk && besideLeft.length ? besideNote(bk, [...new Set(besideLeft)].join('; ')) : '', floorNote(floor, onLeft, u.text)]
      .filter(Boolean).join('; ');
    // What stands round the chart first: it takes the room that is left, and would lie over the tables until it was fitted to it.
    drawBtc(r, tc, u, bk);
    drawEvery(r);
    Plotly.react(plot, traces, layout, PLOT_CONFIG);
  }

  /*
    BREAKTHROUGH NUMBERS, under Against time: of each curve drawn, where it
    starts, the farthest it gets from there and when, and when it is
    half-way from the one to the other -- the first time, between stored
    points linearly -- read off every stored point, whatever the axes leave
    out; where the water flows, that time in pore volumes, and the
    retardation it implies: those pore volumes over the share of the column
    the water has crossed to get there, 1 for what moves with the water.
    The half-way is a front's median, not its mean: where a front spreads
    much, even what moves with the water reads a little off 1, so a species
    is best set against a tracer in the same run. And of each species and
    each element's total, what has come out of the column: its budget over
    the run, as the Composition tab keeps it -- what the column held at the
    start, what came in at the left, what went out at the right, what it
    holds at the end and what reactions made or took -- and the share gone
    out of what was there and came in.
  */
  /** Where a curve starts, the farthest it gets from there and when, and when it is first half-way; null where it has no number. */
  function halfWay(t, y) {
    const n = y.length;
    if (!n || Array.prototype.some.call(y, (v) => !Number.isFinite(v))) return null;
    const y0 = y[0];
    let far = 0;
    let iFar = 0;
    for (let i = 1; i < n; i++) {
      const d = Math.abs(y[i] - y0);
      if (d > far) { far = d; iFar = i; }
    }
    if (!(far > 1e-12 * Math.max(Math.abs(y0), Math.abs(y[iFar])))) return { moves: false, start: y0 };
    const half = y0 + (y[iFar] - y0) / 2;
    let tHalf = t[iFar];
    for (let i = 1; i <= iFar; i++) {
      const a = y[i - 1] - half;
      const b = y[i] - half;
      if (a === 0) { tHalf = t[i - 1]; break; }
      if (a * b < 0 || b === 0) { tHalf = t[i - 1] + ((t[i] - t[i - 1]) * (half - y[i - 1])) / (y[i] - y[i - 1]); break; }
    }
    // When it gets there: the first time within 1e-4 of the farthest -- a plateau's last wiggle is no time -- and at the
    // end of the run only where it is still going then.
    let iReach = iFar;
    for (let i = 0; i <= iFar; i++) if (Math.abs(y[i] - y0) >= far * (1 - 1e-4)) { iReach = i; break; }
    return { moves: true, start: y0, far: y[iFar], tFar: t[iReach], atEnd: iReach === n - 1, half, tHalf };
  }
  /** What a budget can be kept of for a key: a species, or an element's total in the water; null for anything else. */
  function budgetFor(key, r) {
    if (r.model.species.includes(key)) return key === 'e-' ? null : { kind: 'species', name: key };
    const el = /^tot\(([A-Z][a-z]?)\)$/.exec(key);
    const C = el ? ui.compositionOf(r.model) : null;
    return C && C.elements.some((e) => e.el === el[1] && e.terms.length) ? { kind: 'element', name: el[1] } : null;
  }
  let btcNow = null;
  function drawBtc(r, tc, u, bk) {
    const box = $('rtmTimeNumbers');
    btcNow = null;
    if (!state.btc || !r || !r.model.transport || !(r.model.fracture > 1)) { box.hidden = true; box.innerHTML = ''; return; }
    const here = timeUnit().seconds || 1;
    // The runs: this one, and the one kept beside, its times in this run's unit and its own pore volume.
    const runs = [{ r, suffix: '', label: 'this run', t: r.t, tw: poreTime(r) }];
    if (bk) {
      const own = (bk.r.model.timeUnit && bk.r.model.timeUnit.seconds) || 1;
      runs.push({ r: bk.r, suffix: `, ${bk.label}`, label: bk.label, t: besideTimes(bk), tw: (poreTime(bk.r) * own) / here, kept: true });
    }
    const half = [];
    const out = [];
    const coming = new Set();
    for (const run of runs) {
      const m = run.r.model;
      const leftward = !!(m.settings && m.settings.ADVECTION && m.settings.VELOCITY < 0);
      // How much of the column's water lies between the inlet and a cell, or an end.
      const crossed = (cell) => (cell === 'left' ? (leftward ? 1 : 0) : cell === 'right' ? (leftward ? 0 : 1)
        : RtmColumn.crossed(m, m.centres[cell], leftward));
      for (const nm of state.picked) {
        const { key: by, f, unit, why } = run.kept ? besideOf(bk, nm, u, isFace(tc.at[0]))
          : runHas(r, nm) ? { key: nm, f: 1, unit: unitOf(r, nm, u), ...shownAs(r, nm, u) } : { why: 'it has none' };
        if (why) continue;
        for (const cell of tc.at) {
          if (run.kept && besidePlace(bk, cell, state.layer)) continue;
          const y = series(by, cell, state.layer, run.r);
          if (!y) continue;
          const h = halfWay(run.t, f === 1 ? y : Float64Array.from(y, (v) => v * f));
          if (!h) continue;
          const name = `${tc.several ? `${labelOf(nm)} at ${RtmColumn.place(m, m.centres[cell])}` : labelOf(nm)}${run.suffix}`;
          const pv = h.moves && run.tw > 0 ? h.tHalf / run.tw : null;
          const d = crossed(cell);
          const head = RtmNames.head(labelOf(nm), unit, placeOf(m, cell, state.layer), run.kept ? bk.label : '');
          half.push({ name, head, h, pv, R: pv !== null && d > 0 ? pv / d : null });
        }
        // What has come out of the column: the budget of a species, or of an element's total.
        const of = budgetFor(nm, run.r);
        if (!of) continue;
        const key = `${run.r.runKey}|${of.kind}|${of.name}`;
        const got = ui.budgetCache.get(key);
        if (got === undefined || got === null) { coming.add(labelOf(nm)); ui.fetchBudget(run.r, of, key); continue; }
        if (got.error) continue;
        const n = got.total.length;
        const start = got.total[0];
        const cin = got.cumIn[n - 1];
        const gone = got.cumOut[n - 1];
        // What holding put in is given to the column as what came in is.
        const hold = ui.holdingOf(got);
        const held = hold ? hold.put[n - 1] : null;
        // What came in and what went out, by either end.
        const given = start + Math.max(cin, 0) + Math.max(-gone, 0) + Math.max(held || 0, 0);
        out.push({ name: `${of.kind === 'element' ? `${of.name}, all of it` : labelOf(nm)}`, run: run.label, start, cin, gone, m: run.r.model,
          unit: ui.amountUnit(run.r),
          end: got.total[n - 1], made: got.byReactions[n - 1], held, share: given > 0 ? (Math.max(gone, 0) + Math.max(-cin, 0)) / given : null });
      }
    }
    // Each number to four figures, the whole of it in data-v for whoever reads the page by machine.
    const num = (v) => (v === null || v === undefined ? '' : esc(v === 0 ? '0' : fit4(v)));
    const td = (v, text = num(v)) => `<td${v === null || v === undefined ? '' : ` data-v="${v}"`}>${text}</td>`;
    const halfHtml = half.map(({ name, h, pv, R }) => (h.moves
      ? `<tr><td>${esc(name)}</td>${td(h.start)}`
        + `${td(h.far, `${num(h.far)} ${h.atEnd ? 'at the end of the run' : `at ${esc(fmtTime(h.tFar))}`}`)}`
        + `${td(h.tHalf, `${num(h.half)} at ${esc(fmtTime(h.tHalf))}`)}${td(pv, pv === null ? '' : esc(RtmLook.three(pv)))}`
        + `${td(R, R === null ? '' : esc(RtmLook.three(R)))}</tr>`
      : `<tr><td>${esc(name)}</td>${td(h.start)}<td colspan="4">does not move</td></tr>`)).join('');
    const anyHeld = out.some((o) => o.held !== null);
    // What crossed the ends, each by the way it went; with a run beside of another shape, as the one of them with two ends has it.
    const ends = out.length ? RtmColumn.crossings((out.find((o) => !RtmColumn.solid(o.m)) || out[0]).m, out.map((o) => o.cin), out.map((o) => o.gone)) : [];
    const outHtml = out.map((o, i) => `<tr><td>${esc(o.name)}</td><td>${esc(o.run)}</td>${td(o.start)}${ends.map((e) => td(e.values[i])).join('')}`
      + `${td(o.end)}${td(o.made)}${anyHeld ? td(o.held) : ''}${td(o.share, o.share === null ? '' : esc(RtmLook.percent(o.share)))}</tr>`).join('');
    const unitText = u.text && !u.bare ? ` (${u.text})` : '';
    box.innerHTML = (half.length ? `<table><thead><tr><th>Where each curve is half-way${esc(unitText)}</th><th>it starts at</th>`
      + '<th>the farthest it gets</th><th>half-way</th><th>in pore volumes</th><th>retardation</th></tr></thead>'
      + `<tbody>${halfHtml}</tbody></table>` : '')
      + (out.length ? '<table><thead><tr><th>What has come out of the column</th><th>run</th><th>there at the start</th>'
        + `${ends.map((e) => `<th>${esc(e.head)}</th>`).join('')}<th>there at the end</th><th>made by reactions, net</th>`
        + `${anyHeld ? '<th>put in by holding</th><th>gone out of what was there, came in and was put in</th>'
          : '<th>gone out of what was there and came in</th>'}</tr></thead><tbody>${outHtml}</tbody></table>` : '')
      + `<p>${[half.length ? 'Half-way from where a curve starts to the farthest it gets, the first time, between stored points; the '
        + `retardation the pore volumes then over the share of the column${r.model.shape.plain ? '' : '\u2019s water'} the water has crossed to get there, 1 for what moves `
        + 'with the water, a median that a front spreading much moves a little' : '',
      out.length ? `Amounts as the budget on the Composition tab keeps them, ${esc([...new Set(out.map((o) => RtmColumn.per(o.m)))].join('; of the run beside, '))}`
        : '', coming.size ? `working out the budget of ${[...coming].join(', ')}…` : '']
      .filter(Boolean).join('. ')}.</p>`;
    box.hidden = !half.length && !out.length && !coming.size;
    // As sheets of the workbook: each curve headed as its column is; the amounts in their unit, where the runs count them alike.
    const units = [...new Set(out.map((o) => o.unit))];
    const amount = (what) => RtmNames.head(what, units.length === 1 ? units[0] : '');
    const clock = timeUnit().symbol;
    btcNow = {
      half: { name: 'half-way', head: ['curve', 'where it starts', 'the farthest it gets', `when it gets there (${clock})`, 'half-way', `when it is half-way (${clock})`,
        'pore volumes half-way', 'retardation'],
      rows: half.map(({ head, h, pv, R }) => (h.moves ? [head, h.start, h.far, h.tFar, h.half, h.tHalf, pv, R] : [head, h.start, null, null, null, null, null, null])) },
      out: { name: 'out of the column', head: ['of', 'run', ...['there at the start', ...ends.map((e) => e.head), 'there at the end',
        'made by reactions, net', ...(anyHeld ? ['put in by holding'] : [])].map(amount),
      `share gone out of what was there${anyHeld ? ', came in and was put in' : ' and came in'}`],
      rows: out.map((o, i) => [o.name, o.run, o.start, ...ends.map((e) => e.values[i]), o.end, o.made, ...(anyHeld ? [o.held] : []), o.share]) },
    };
  }

  /*
    EVERY SPECIES IN NUMBERS, under Against time: of each species at the cell
    shown -- the first of Cells where it lists several -- where it starts and
    where it ends, its highest and when it first gets there (within 1e-4 of
    it, so that a plateau's last wiggle is no time), and when it settles: from
    when it stays within 1 % of where it ends -- or within a billionth of its
    highest, for one that ends at nought -- where that leaves a tenth of the
    run at least; else it is still changing at the end. Read off every stored
    point, whatever the axes leave out, in the unit chosen, the times as Time
    in shows them. A click on a species ticks it, or unticks it; Copy the
    table puts it on the clipboard, and Excel has it on a sheet of its own.
  */
  const EVERY_BAND = 0.01;
  let everyNow = null;
  /** What a species does over a run: { start, end, high, tHigh, atStart, atEnd, settled } or { start, end, flat } where it does nothing. */
  function speciesOver(t, y) {
    const n = y.length;
    if (!n) return null;
    let peak = 0;
    let hi = 0;
    for (let i = 0; i < n; i++) {
      if (!Number.isFinite(y[i])) return null;
      peak = Math.max(peak, Math.abs(y[i]));
      if (y[i] > y[hi]) hi = i;
    }
    const start = y[0];
    const end = y[n - 1];
    if (peak === 0) return { start, end, flat: 'nought throughout' };
    if (!Array.prototype.some.call(y, (v) => Math.abs(v - start) > 1e-12 * peak)) return { start, end, flat: 'does not change' };
    const top = y[hi];
    let iTop = hi;
    for (let i = 0; i <= hi; i++) if (y[i] >= top - 1e-4 * Math.abs(top)) { iTop = i; break; }
    const band = Math.max(EVERY_BAND * Math.abs(end), 1e-9 * peak);
    let k = n - 1;
    while (k > 0 && Math.abs(y[k - 1] - end) <= band) k -= 1;
    const settled = t[k] <= t[0] + 0.9 * (t[n - 1] - t[0]) ? t[k] : null;
    return { start, end, high: top, tHigh: t[iTop], atStart: iTop === 0, atEnd: iTop === n - 1, settled, fromStart: k === 0 };
  }

  function drawEvery(r) {
    const box = $('rtmTimeEvery');
    everyNow = null;
    if (!box) return;
    if (!state.every || !r) { box.hidden = true; box.innerHTML = ''; return; }
    const tc = timeCells(r);
    const cell = tc.at[0];
    if (isFace(cell)) {
      box.innerHTML = '<p>Every species in numbers is of a cell: <em>Cell</em> shows what crosses an end.</p>';
      box.hidden = false;
      return;
    }
    const u = shownUnit(r);
    const m = r.model;
    const column = (m.fracture || 1) > 1;
    const layered = (m.stride || 1) > 1;
    const where = [column ? `at cell ${cell} (${RtmColumn.place(m, m.centres[cell])})` : '',
      layered ? (state.layer ? `rock ${state.layer}` : 'the fracture') : '',
      tc.several && tc.at.length > 1 ? 'the first of those listed' : ''].filter(Boolean).join(', ');
    const left = [];
    const rows = [];
    // Once the run is checked: how far each species moved at this cell when it was solved more carefully.
    const ck = checkOf(r);
    const mc = modelCell(cell, state.layer, r);
    // Held here: fixed on its line, or in this cell by <INITIAL>.
    const heldHere = (nm) => !!((m.fixed && m.fixed[m.species.indexOf(nm)])
      || (m.held || []).some((h) => h.species === nm && h.cells.includes(mc)));
    for (const nm of m.species) {
      const shown = shownAs(r, nm, u);
      if (shown && shown.why) { left.push([labelOf(nm), shown.why]); continue; }
      const f = shown ? shown.f : 1;
      const y = series(nm, cell, state.layer, r);
      if (!y) continue;
      const s = speciesOver(r.t, f === 1 ? y : Float64Array.from(y, (v) => v * f));
      if (s) rows.push({ nm, s, f, held: heldHere(nm), moved: ck ? ck.moved[mc * m.nspecies + m.species.indexOf(nm)] : null });
    }
    const num = (v) => (v === 0 ? '0' : fit4(v));
    // What holding put in or took out of each species held here, once the worker has said (rtmHeld).
    const hr = rows.some((x) => x.held) ? heldAt(r, mc) : null;
    const heldOf = (nm) => (hr && hr.held ? hr.held.find((h) => h.name === nm) || null : null);
    const putOf = (x) => { const h = x.held ? heldOf(x.nm) : null; return h && h.whole && h.put ? h.put * x.f : null; };
    const heldText = (x) => { const v = putOf(x); return v === null ? 'held' : `held; ${num(Math.abs(v))} ${v > 0 ? 'put in' : 'taken out'} over the run`; };
    const highText = (s) => `${num(s.high)} ${s.atStart ? 'at the start' : s.atEnd ? 'at the end of the run' : `at ${fmtTime(s.tHigh)}`}`;
    const settleText = (x) => (x.held ? heldText(x) : x.s.flat ? x.s.flat : x.s.settled === null ? 'still changing at the end'
      : x.s.fromStart ? 'from the start' : `by ${fmtTime(x.s.settled)}`);
    const td = (v, text) => `<td${v === null || v === undefined ? '' : ` data-v="${v}"`}>${esc(text)}</td>`;
    const movedTd = (v) => `<td data-v="${v}"${v >= CHECK_HOLDS ? ' class="rtm-moved"' : ''}>${esc(movedText(v))}</td>`;
    const unitText = withUnit('', u.text);
    const html = rows.map((x) => {
      const { nm, s, moved } = x;
      const on = state.picked.includes(nm);
      return `<tr${on ? ' class="on"' : ''}><td><button type="button" class="rtm-every-name" data-on-click="rtm:everyPick" `
        + `data-key="${esc(nm)}" aria-pressed="${on}">${esc(labelOf(nm))}</button></td>${td(s.start, num(s.start))}${td(s.end, num(s.end))}`
        + `${s.flat ? '<td></td>' : `<td data-v="${s.high}" data-t="${s.tHigh}">${esc(highText(s))}</td>`}`
        + `${td(x.held ? putOf(x) : s.flat ? null : s.settled, settleText(x))}${ck ? movedTd(moved) : ''}</tr>`;
    }).join('');
    // Check the run, while the run is one it can check and has not checked; Checking… while it does.
    const checking = state.checkBusy && state.checkBusy === r;
    const checkBtn = checking ? ' <button type="button" class="rtm-more" disabled>Checking…</button>'
      : !state.checkNow || state.checkNow.r !== r ? (canCheck(r) ? ' <button type="button" class="rtm-more" id="rtmCheckRun" '
        + 'data-on-click="rtm:checkRun">Check the run</button>' : '') : '';
    const verdict = state.checkNow && state.checkNow.r === r ? checkVerdict(state.checkNow, r, u) : null;
    const gas = gasLine(r, cell, mc);
    redraw(box, `<table><thead><tr><th>Every species${where ? ` ${esc(where)}` : ''}${esc(unitText)}</th><th>starts at</th>`
      + `<th>ends at</th><th>highest</th><th>settles</th>${ck ? '<th>moved when solved more carefully</th>' : ''}</tr></thead>`
      + `<tbody>${html}</tbody></table>`
      + (verdict ? `<p class="rtm-every-check ${verdict.holds ? 'ok' : 'warn'}" id="rtmCheckLine">${verdict.html}</p>` : '')
      + (gas ? `<p class="rtm-every-gas${gas.over ? ' warn' : ''}" id="rtmGasLine">${gas.html}</p>` : '')
      + `<p>${esc(['Read off every stored point of the run; a species settles from when it stays within 1 % of where it ends, '
        + 'where that leaves a tenth of the run at least. A click on a species draws it, or takes it off the chart',
      ck ? 'Moved: the largest difference through the run, as a share of the most the species reaches here' : '',
      rows.some((x) => putOf(x) !== null) ? 'Held: kept where it is; what the reactions took of it, less what they made, was put in '
        + 'to keep it there, or taken out where they made more' : '',
      unitNote(u, left), u.why].filter(Boolean).join('. '))}. <button type="button" class="rtm-more" data-on-click="rtm:everyCopy">`
      + `Copy the table</button>${checkBtn}</p>`);
    box.hidden = false;
    const sym = timeUnit().symbol;
    const movedHead = 'moved when solved more carefully';
    everyNow = {
      name: 'every species',
      head: ['species', ...['where it starts', 'where it ends', 'its highest'].map((what) => RtmNames.head(what, u.text, placeOf(m, cell, state.layer))),
        `when it is highest (${sym})`, `when it settles (${sym})`, 'note',
        ...(ck ? [`${movedHead} (% of its highest)`] : [])],
      rows: rows.map((x) => [labelOf(x.nm), x.s.start, x.s.end, x.s.flat ? null : x.s.high, x.s.flat ? null : x.s.tHigh,
        x.s.flat ? null : x.s.settled, x.held ? heldText(x) : x.s.flat || (x.s.settled === null ? 'still changing at the end' : ''),
        ...(ck ? [Number.isFinite(x.moved) ? 100 * x.moved : null] : [])]),
      text: [['species', 'starts at', 'ends at', 'highest', 'settles', ...(ck ? [movedHead] : [])],
        ...rows.map((x) => [labelOf(x.nm), num(x.s.start), num(x.s.end), x.s.flat ? '' : highText(x.s), settleText(x),
          ...(ck ? [movedText(x.moved)] : [])])],
      title: `Every species${where ? ` ${where}` : ''}${unitText}`,
    };
  }

  /*
    What holding put in or took out, at one cell of a run, of each species
    held there (rtmHeld): asked for once a cell, kept with the run itself
    (askedOnce), and the table drawn again when it comes. Null until then.
  */
  const heldAsked = new WeakMap();
  function heldAt(r, mc) {
    return askedOnce(heldAsked, r, mc, { type: 'held', at: mc }, () => { if (state.result === r) drawEvery(r); });
  }

  /*
    THE PRESSURE EACH DISSOLVED GAS WOULD NEED, under the table of every
    species: of each species the model has that phreeqc.dat dissolves from a
    gas -- a phase X(g) whose reaction gives that one species, CO2(g) = CO2,
    O2, H2, N2, CH4, NH3, water's vapour aside -- the pressure of the gas
    that would hold as much of it in the water as the run has at its highest
    at the cell shown: that concentration over the phase's K at the
    temperature there (the analytic expression, else log_k with delta_h),
    a litre taken as a kilogram of water and the activity coefficient as 1.
    Of a model that names no unit, only that it needs one. phreeqc.dat is
    the page's own copy, the PHREEQC tab's, loaded the first time it is
    wanted and the table drawn again.
  */
  let gasPhases = null;
  /** Of a database's text, its gas phases that dissolve to one species: Map(species -> { phase, logK, dH, analytic }). */
  function readGasPhases(text) {
    const out = new Map();
    let inPhases = false;
    let cur = null;
    const done = () => {
      if (cur && cur.species && cur.phase.endsWith('(g)') && cur.species !== 'H2O' && Number.isFinite(cur.logK)) out.set(cur.species, cur);
      cur = null;
    };
    for (const raw of String(text).split(/\r?\n/)) {
      const line = raw.replace(/#.*$/, '');
      if (!line.trim()) continue;
      if (/^[A-Z][A-Z_]{2,}\s*$/.test(line)) { done(); inPhases = line.trim() === 'PHASES'; continue; }
      if (!inPhases) continue;
      if (!/^\s/.test(line)) { done(); cur = { phase: line.trim().split(/\s+/)[0], species: null, reacted: false, logK: NaN, dH: null, analytic: null }; continue; }
      if (!cur) continue;
      for (const part of line.split(';').map((x) => x.trim()).filter(Boolean)) {
        let m;
        if ((m = /^-?log_?k\s+(\S+)/i.exec(part))) cur.logK = Number(m[1]);
        else if ((m = /^-?delta_?h\s+(\S+)\s*(\S*)/i.exec(part))) cur.dH = Number(m[1]) * (/kcal/i.test(m[2]) ? 4.184 : 1);
        else if ((m = /^-?(?:analytic(?:al_expression)?|a_e|ae)\s+(.+)/i.exec(part))) cur.analytic = m[1].trim().split(/\s+/).map(Number);
        else if (!part.startsWith('-') && !cur.reacted && /=/.test(part)) {
          cur.reacted = true;
          const [lhs, rhs] = part.split('=').map((x) => x.trim());
          // The gas to one species of the same formula: CO2 = CO2; not H2S = H+ + HS-.
          if (rhs && !/\s\+\s/.test(rhs) && rhs === lhs) cur.species = rhs;
        }
      }
    }
    done();
    return out;
  }
  /** A gas phase's log K at t °C: its analytic expression, else log_k moved by delta_h (kJ/mol). */
  function gasLogK(g, t) {
    const T = t + 273.15;
    if (g.analytic && g.analytic.some((v) => v)) {
      const [a1 = 0, a2 = 0, a3 = 0, a4 = 0, a5 = 0, a6 = 0] = g.analytic;
      return a1 + a2 * T + a3 / T + a4 * Math.log10(T) + a5 / (T * T) + a6 * T * T;
    }
    if (g.dH) return g.logK - (g.dH * 1000 / (8.314462618 * Math.LN10)) * (1 / T - 1 / 298.15);
    return g.logK;
  }
  /** The gas phases, once read; null while phreeqc.dat is on its way, the table drawn again when it comes. */
  function gasPhasesNow() {
    if (gasPhases && gasPhases !== 'loading') return gasPhases;
    if (gasPhases === 'loading') return null;
    if (self.PHREEQC_DAT) { gasPhases = readGasPhases(self.PHREEQC_DAT); return gasPhases; }
    gasPhases = 'loading';
    loadPart(PHREEQC_DAT_SRC, 'PHREEQC\'s database phreeqc.dat', () => self.PHREEQC_DAT).then((dat) => { gasPhases = readGasPhases(dat); })
      .catch((e) => { gasPhases = { error: e.message }; })
      .finally(() => { if (state.result) drawEvery(state.result); });
    return null;
  }
  window.addEventListener('online', () => {
    if (!gasPhases || !gasPhases.error) return;
    gasPhases = null;
    if (state.result) drawEvery(state.result);
  });
  /** What is a gas in water, by the names it mostly goes by: looked for where phreeqc.dat, which knows, did not come. */
  const GASES = /^(?:CO2|O2|H2|N2|CH4|H2S|NH3)(?:\(aq\))?$/;
  /** The line under the table of each dissolved gas's pressure at its highest at model cell mc of run r: { over, html }, or null. */
  function gasLine(r, cell, mc) {
    const gases = gasPhasesNow();
    const m = r.model;
    if (!gases) return null;
    if (gases.error) {
      const some = m.species.filter((nm) => GASES.test(nm));
      return some.length ? { over: false, html: esc(`The pressure of the dissolved gas${some.length === 1 ? '' : 'es'} ${listOf(some.map(labelOf))} is not worked out: ${gases.error}`) } : null;
    }
    const found = m.species.map((nm) => [nm, gases.get(nm.replace(/\(aq\)$/, ''))]).filter(([, g]) => g);
    if (!found.length) return null;
    const names = found.map(([nm]) => labelOf(nm));
    if (!concBase(m)) {
      return { over: false, html: esc(`Dissolved gases, ${listOf(names)}: the pressure each would need to stay in the water takes the unit the `
        + 'concentrations are in, an ACTIVITY\'s mol/kgw or a CONC_UNIT.') };
    }
    const fixedT = typeof m.settings.TEMPERATURE === 'number' ? m.settings.TEMPERATURE : 25;
    const temps = new Set();
    const parts = [];
    let over = false;
    for (const [nm, g] of found) {
      const y = series(nm, cell, state.layer, r);
      if (!y) continue;
      let hi = 0;
      for (let i = 1; i < y.length; i++) if (y[i] > y[hi]) hi = i;
      const t = r.temps ? r.temps[hi * m.cells + mc] : fixedT;
      temps.add(Math.round(t * 10) / 10);
      const atm = Math.max(0, y[hi]) / 10 ** gasLogK(g, t);
      const text = `${labelOf(nm)} ${atm >= 1e-3 && atm < 1e5 ? String(Number(atm.toPrecision(3))) : atm.toExponential(2)} atm`;
      if (atm > 1) over = true;
      parts.push(atm > 1 ? `<strong>${esc(text)}</strong>` : esc(text));
    }
    if (!parts.length) return null;
    const at = temps.size === 1 ? `at ${[...temps][0]} °C` : 'at the temperature where each is highest';
    return { over, html: `Dissolved gases, the pressure of each gas that would hold as much in the water as it has at its highest here: `
      + `${parts.join(', ')}; by phreeqc.dat ${esc(at)}, a litre taken as a kilogram of water. At the surface the most is 1 atm; `
      + 'underground the water\'s own pressure is higher, about 50 atm at 500 m.' };
  }

  /** The table as it stands, on the clipboard: tab-separated for a sheet, and as a table for a document. */
  async function copyEvery() {
    if (!everyNow) return;
    const rows = everyNow.text;
    const tsv = [[everyNow.title, ...rows[0].slice(1)], ...rows.slice(1)].map((row) => row.join('\t')).join('\n');
    const html = `<table><thead><tr>${[everyNow.title, ...rows[0].slice(1)].map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead>`
      + `<tbody>${rows.slice(1).map((row) => `<tr>${row.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    let copied = false;
    try {
      if (typeof ClipboardItem === 'function' && navigator.clipboard.write) {
        await navigator.clipboard.write([new ClipboardItem({
          'text/plain': new Blob([tsv], { type: 'text/plain' }), 'text/html': new Blob([html], { type: 'text/html' }) })]);
      } else await navigator.clipboard.writeText(tsv);
      copied = true;
    } catch (e) {
      try { await navigator.clipboard.writeText(tsv); copied = true; } catch (err) { copied = false; }
    }
    setStatus(copied ? `The table is on the clipboard: ${rows.length - 1} species.`
      : 'The table could not be put on the clipboard: the browser would not allow it.', copied ? 'ok' : 'warn');
  }

  /*
    HOW FAR THE RUN HOLDS: Check the run, under every species in numbers,
    solves the run on show again a hundred times more carefully -- its
    tolerances a hundred times tighter, its method and other settings as
    they were, the step budget ten times as large -- and the worker sets the
    two against each other at every stored point (rtmCheck): of each species
    in each cell, the largest difference through the run as a share of the
    most it reaches there. The table gains a column of it at the cell shown,
    and a line under the table says that the run holds -- no species moved
    by 0.1 % of its highest -- nearly holds, none by 1 %, or does not; and
    where it does not quite hold, names the one that moved most, when and
    where, what it is in each run, and offers to run with the careful
    setting. A species smaller than the absolute tolerance over the
    relative is judged against that size. A check belongs to the run it
    checked and goes with it.
  */
  const CHECK_TIGHTER = 100;
  const CHECK_RTOL_FLOOR = 1e-12;
  // Under 0.1 % of its highest every species holds; under 1 % the run nearly holds; past that it does not.
  const CHECK_HOLDS = 1e-3;
  const CHECK_NEARLY = 1e-2;
  state.checkNow = null;     // the last check: { r, factor, floor, solver, ...the worker's reply }
  state.checkBusy = null;    // the run being checked
  /** The check of run r where it compared anything, or null. */
  const checkOf = (r) => (state.checkNow && state.checkNow.r === r && state.checkNow.moved ? state.checkNow : null);
  /** Whether run r can be checked: the run on show, run to its end, whose text and settings are known. */
  const canCheck = (r) => !!(r && r === state.result && r.type === 'result' && state.ran && r.model && r.model.nspecies);
  /** A share moved, as the table says it: 0, under 0.0001 %, 0.0021 %, 4.1 %. */
  const movedText = (v) => (v === 0 ? '0' : !Number.isFinite(v) ? 'no number' : v * 100 < 1e-4 ? 'under 0.0001 %'
    : `${Number((v * 100).toPrecision(2))} %`);
  /** A tolerance as the solver panel takes it: 1e-8, 2.5e-9, 5e-3. */
  const fmtTol = (x) => (Number(x) === 0 ? '0' : Number(Number(x).toPrecision(6)).toExponential());
  /** How many times more carefully, in words. */
  const timesWord = (f) => (Math.abs(f - 100) < 1e-6 ? 'a hundred times' : Math.abs(f - 10) < 1e-6 ? 'ten times'
    : `${Number(f.toPrecision(2))} times`);

  /** The settings run r is checked under: its own, the tolerances tighter; null where none can be tighter. */
  function carefulSolver(ran) {
    const s = ran.solver;
    const rtol = Number(Math.max(s.rtol / CHECK_TIGHTER, CHECK_RTOL_FLOOR).toPrecision(6));
    const factor = Number((s.rtol / rtol).toPrecision(6));
    if (!(factor >= 2)) return null;
    const atol = Number((s.atol / factor).toPrecision(6));
    // Where the absolute tolerance takes over from the relative one: a species never as large is judged against it.
    return { factor, floor: s.atol / s.rtol, solver: { ...s, rtol, atol, maxSteps: s.maxSteps * 10, maxPoints: 1000 } };
  }

  /** Where model cell mc of run r is, in words: '' in a batch. */
  function cellWords(r, mc) {
    const m = r.model;
    const stride = m.stride || 1;
    if ((m.fracture || 1) <= 1 && stride <= 1) return '';
    const fc = Math.floor(mc / stride);
    const layer = mc % stride;
    const rock = stride > 1 ? (layer ? `, rock ${layer}` : ', the fracture') : '';
    if (fc < m.fracture) return `at cell ${fc} (${RtmColumn.place(m, m.centres[fc])})${rock}`;
    if (m.extra && fc < m.fracture + m.extra.n) return `past ${RtmColumn.end(m, 'right', 'the right-hand end')}, at ${RtmColumn.place(m, m.extra.centres[fc - m.fracture])}${rock}`;
    return 'in a reservoir at an end';
  }

  /** A value of `nm` in run r as the table shows it, in its unit where it says one; else as the model has it. */
  function valueWords(r, nm, v, u) {
    const shown = shownAs(r, nm, u);
    const num = (x) => (x === 0 ? '0' : fit4(x));
    if (!Number.isFinite(v)) return 'no number';
    const unit = concBase(r.model) ? (shown && shown.f ? u.text : concBase(r.model)) : '';
    return `${num(shown && shown.f && unit ? v * shown.f : v)}${unit ? ` ${unit}` : ''}`;
  }

  /**
   * The line under the table once run r is checked: { holds, word, said, html } -- word what the run does, 'holds', 'nearly
   * holds' or 'does not hold', by the most any species moved: under 0.1 % of its highest, under 1 %, or more.
   */
  function checkVerdict(ck, r, u) {
    const how = `solved again ${timesWord(ck.factor)} more carefully, at a relative tolerance of ${fmtTol(ck.solver.rtol)} `
      + `and an absolute one of ${fmtTol(ck.solver.atol)}`;
    if (!ck.moved) {
      const said = `The run could not be checked: ${how}, it failed at the start${ck.failed ? `: ${ck.failed}` : ''}.`;
      return { holds: false, word: '', said, html: esc(said) };
    }
    const m = r.model;
    const ns = m.nspecies;
    // The most each species moved, in any cell; and the most of all, where.
    const most = new Float64Array(ns);
    let worst = 0;
    for (let j = 0; j < ck.moved.length; j++) {
      if (ck.moved[j] > ck.moved[worst]) worst = j;
      if (ck.moved[j] > most[j % ns]) most[j % ns] = ck.moved[j];
    }
    const share = ck.moved[worst];
    const k = worst % ns;
    const nm = m.species[k];
    const where = cellWords(r, Math.floor(worst / ns));
    const i = ck.at[worst];
    const holds = share < CHECK_HOLDS;
    const word = holds ? 'holds' : share < CHECK_NEARLY ? 'nearly holds' : 'does not hold';
    const upTo = ck.failed ? `The careful run stopped at ${fmtTime(ck.failedAt)} (${ck.failed}); up to there, ` : '';
    let say;
    if (holds) {
      say = `${upTo ? `${upTo}the run holds` : 'The run holds'}: ${how}, `
        + (share === 0 ? 'no species moved at all.'
          : share * 100 < 1e-4 ? 'no species moved by as much as 0.0001 % of its highest.'
            : `no species moved by more than ${movedText(share)} of its highest; the most was ${labelOf(nm)}`
            + `${where ? ` ${where}` : ''}${i >= 0 ? `, at ${fmtTime(r.t[i])}` : ''}.`);
    } else {
      const was = i >= 0 ? r.states[i * r.width + worst] : NaN;
      // The others that moved by 0.1 % or more, the most first: named, up to three.
      const others = Array.from(most, (v, s) => [s, v]).filter(([s, v]) => s !== k && v >= CHECK_HOLDS).sort((a, b) => b[1] - a[1]);
      const named = others.slice(0, 3);
      say = `${upTo ? `${upTo}the run ${word}` : `The run ${word}`}: ${how}, ${labelOf(nm)}${where ? ` ${where}` : ''} `
        + `moved by ${movedText(share)} of its highest`
        + (i >= 0 ? `: at ${fmtTime(r.t[i])} it is ${valueWords(r, nm, was, u)} in this run and `
          + `${valueWords(r, nm, ck.there[worst], u)} in the careful one.` : '.')
        + (!others.length ? '' : others.length <= 3
          ? ` ${listOf(named.map(([s]) => labelOf(m.species[s])))} moved too, by ${listOf(named.map(([, v]) => movedText(v)))}.`
          : ` ${others.length} more species moved by 0.1 % or more, the most of them ${labelOf(m.species[named[0][0]])}, `
            + `by ${movedText(named[0][1])}.`);
    }
    const use = holds ? '' : ` <button type="button" class="rtm-more" id="rtmCheckUse" data-on-click="rtm:checkUse">Run with the careful setting</button>`;
    return { holds, word, said: say, html: `${esc(say)}${use}` };
  }

  /** Check the run: the run on show solved again more carefully, and set against it (see above). */
  async function checkRun() {
    const r = state.result;
    if (!canCheck(r) || state.running || state.checkBusy) return;
    const careful = carefulSolver(state.ran);
    if (!careful) {
      setStatus(`The run's relative tolerance is ${fmtTol(state.ran.solver.rtol)} already: there is none tighter to check it against.`, 'warn');
      return;
    }
    const text = state.ran.text;
    state.checkBusy = r;
    state.running = true;
    $('rtmRun').disabled = true;
    $('rtmStop').disabled = false;
    drawEvery(r);
    setProgress(0);
    const doing = `Solving again ${timesWord(careful.factor)} more carefully`;
    setStatus(`${doing}…${inlineWarning()}`);
    if (worksInline()) await repaint();
    try {
      const reply = await askAboutRun(r, { type: 'check', runKey: r.runKey, solver: careful.solver, floor: careful.floor }, (p) => {
        setProgress(p.frac);
        setStatus(`${doing}: ${fmtTime(p.t)} of ${fmtTime(p.tend)}, ${RtmLook.count(p.nsteps)} steps`);
      }, text);
      if (state.result !== r) return;
      state.checkNow = { ...reply, r, factor: careful.factor, floor: careful.floor, solver: careful.solver };
      setProgress(null);
      const v = checkVerdict(state.checkNow, r, shownUnit(r));
      const took = `${reply.seconds.toFixed(2)} s${reply.steps ? `, ${RtmLook.count(reply.steps)} steps` : ''}`;
      // The careful run's own amounts against what is shown of it, as of any run.
      const unheld = reply.moved ? unheldNote(reply.unheld, { lead: 'In the careful run' }) : '';
      setStatus(!reply.moved ? `The run could not be checked: ${reply.failed || 'the careful run failed at the start'}.`
        : `Checked, solved again ${timesWord(careful.factor)} more carefully in ${took}: `
        + `the run ${v.word}${reply.failed ? ` as far as the careful run got, ${fmtTime(reply.failedAt)}` : ''}. `
        + `The line under the table says more.${unheld}`, !reply.moved ? 'error' : v.holds && !reply.failed && !unheld ? 'ok' : 'warn');
    } catch (e) {
      setProgress(null);
      setStatus(`The run could not be checked: ${e.message}`, 'error');
    } finally {
      if (state.checkBusy === r) {
        state.checkBusy = null;
        state.running = false;
        $('rtmRun').disabled = false;
        $('rtmStop').disabled = true;
      }
      drawEvery(state.result);
    }
  }

  /** Run with the careful setting: the tolerances the check solved under, in the panel, and the model run again. */
  function checkUse() {
    const ck = state.checkNow;
    if (!ck || !ck.solver || state.running) return;
    $('rtmRtol').value = fmtTol(ck.solver.rtol);
    $('rtmAtol').value = fmtTol(ck.solver.atol);
    readSolverControls();
    updateSolverOptions();
    saveState();
    infoRefresh();
    ui.run();
  }

  /*
    A SLIDER THROUGH A RUN'S STORED POINTS, AND ITS PLAY: Against distance
    and the Composition tab have one each. `at` and `pace` name the two
    fields of state it keeps -- the time drawn, null while the slider is not
    in use, and how fast play goes -- `button` is its play button, `can(r)`
    says whether run r has anything to play and `draw` draws the tab again.
    Play moves the slider on through the run evenly in time, the whole run
    in 5, 10 or 30 seconds, or a stored point a frame, which is slower where
    the solver stored more; it ends at the run's end, or when another run
    is on show.
  */
  function runPlayer({ at, pace, button, can, draw }) {
    let playing = null;
    const stop = () => {
      if (!playing) return;
      cancelAnimationFrame(playing.raf);
      playing = null;
      redraw($(button), ['play']);
    };
    const play = () => {
      if (playing) { stop(); saveState(); return; }
      const r = state.result;
      if (!can(r)) return;
      // From where the slider is, or from the start where it is at the end or not yet used.
      let i0 = state[at] === null ? 0 : nearestIndex(r.t, state[at]);
      if (i0 >= r.n - 1) i0 = 0;
      const p = { i0, wall0: performance.now(), last: -1, raf: 0 };
      playing = p;
      redraw($(button), ['pause']);
      const frame = (now) => {
        if (playing !== p) return;
        if (state.result !== r) { stop(); return; }
        // (`now` is when the browser began this frame, which may be before the press: the play does not go back for that.)
        const ms = Math.max(0, now - p.wall0);
        let i;
        if (state[pace] === 'points') i = Math.min(r.n - 1, p.i0 + Math.floor((ms * 30) / 1000));
        else {
          const t = r.t[p.i0] + (ms / (Number(state[pace]) * 1000)) * (r.t[r.n - 1] - r.t[0]);
          i = t >= r.t[r.n - 1] ? r.n - 1 : nearestIndex(r.t, t);
        }
        if (i !== p.last) {
          p.last = i;
          state[at] = r.t[i];
          draw();
        }
        if (i >= r.n - 1) { stop(); saveState(); return; }
        p.raf = requestAnimationFrame(frame);
      };
      p.raf = requestAnimationFrame(frame);
    };
    return {
      stop,
      play,
      get playing() { return !!playing; },
      /** The slider moved to a stored point: that one time drawn. */
      to(index) {
        const r = state.result;
        if (!r) return;
        stop();
        state[at] = r.t[Math.max(0, Math.min(r.n - 1, Math.round(Number(index)) || 0))];
        draw();
      },
      /** Another pace: kept, and play goes on at it from where it is. */
      setPace(value) {
        state[pace] = PLAY_PACES.includes(value) ? value : '10';
        saveState();
        if (playing) { stop(); play(); }
      },
      /** The slider put away: what the tab draws without it. */
      away() {
        stop();
        state[at] = null;
        saveState();
        draw();
      },
    };
  }

  /*
    ONE TIME AT A TIME, ON AGAINST DISTANCE: a slider through the stored
    points, and play, which moves it on through the run -- evenly in time,
    the whole run in 5, 10 or 30 seconds, or a stored point a frame, which
    is slower where the solver stored more. On the slider the chart draws
    what it shows at that one time on axes that span the whole run, so that
    a front moves across a still frame; Back to Times draws the Times again.
  */
  const profilePlayer = runPlayer({ at: 'profileAt', pace: 'profilePace', button: 'rtmProfilePlay',
    can: (r) => !!r && r.n > 1, draw: () => drawProfile() });
  // The slider's row: under a run along a column, its thumb at the time drawn, or at the end under the Times.
  function renderProfilePlay(r) {
    const ok = !!(r && r.model.transport && r.model.fracture > 1 && r.n > 1);
    $('rtmProfilePlayRow').hidden = !ok;
    if (!ok) { profilePlayer.stop(); return; }
    const i = state.profileAt === null ? r.n - 1 : nearestIndex(r.t, state.profileAt);
    const at = $('rtmProfileAt');
    at.max = String(r.n - 1);
    at.value = String(i);
    $('rtmProfileAtLabel').textContent = state.profileAt === null ? 'drag or play' : fmtOnAxis(timeAxis(r), r.t[i]);
    $('rtmProfilePace').value = state.profilePace;
    $('rtmProfileAll').disabled = state.profileAt === null;
    redraw($('rtmProfilePlay'), [profilePlayer.playing ? 'pause' : 'play']);
  }
  /*
    What a profile's values come to over every stored point of a run -- the
    least, the greatest and the least above zero -- for an axis that holds
    still on the slider; kept for the run, which does not change.
  */
  const spanCache = new Map();
  function spanOver(key, n, npts, at) {
    if (key !== null && spanCache.has(key)) return spanCache.get(key);
    const s = { lo: Infinity, hi: -Infinity, pos: Infinity };
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < npts; k++) {
        const v = at(i, k);
        if (!Number.isFinite(v)) continue;
        if (v < s.lo) s.lo = v;
        if (v > s.hi) s.hi = v;
        if (v > 0 && v < s.pos) s.pos = v;
      }
    }
    if (key === null) return s;
    if (spanCache.size > 400) spanCache.clear();
    spanCache.set(key, s);
    return s;
  }
  // The same of a few values, kept nowhere: what was measured.
  const spanOf = (ys) => spanOver(null, 1, ys.length, (i, k) => ys[k]);
  // An axis's range over those spans: log from the floor, or from the least above zero, to the greatest; linear a little wider.
  function stillRange(spans, log, floor) {
    const lo = Math.min(...spans.map((s) => s.lo));
    const hi = Math.max(...spans.map((s) => s.hi));
    const pos = Math.min(...spans.map((s) => s.pos));
    if (log) {
      const top = hi > 0 ? Math.log10(hi) : NaN;
      const bottom = floor.lo !== null ? floor.lo : Math.log10(pos);
      if (!Number.isFinite(top) || !Number.isFinite(bottom)) return null;
      const pad = Math.max(0.05, 0.04 * (top - bottom));
      return top > bottom ? [floor.lo !== null ? bottom : bottom - pad, top + pad] : [bottom - 1, bottom + 1];
    }
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) return null;
    const pad = 0.05 * (hi - lo) || 0.05 * Math.abs(hi) || 1;
    return [lo - pad, hi + pad];
  }

  /** Where the material of a run kept beside changes, on this run's axis; undefined with none beside, or a batch. */
  const turnsBeside = (bk, r) => (bk && bk.r.model.transport ? RtmColumn.changes(bk.r.model, r.model) : undefined);

  function drawProfile() {
    if (!Plotly.there) return;
    const plot = $('rtmChartProfile');
    const empty = $('rtmProfileEmpty');
    const r = state.result;
    renderProfilePlay(r);
    if (!r || !r.model.transport || r.model.fracture < 2) {
      Plotly.purge(plot);
      plot.hidden = true;
      empty.hidden = false;
      empty.textContent = r ? 'This run was a batch: there is no distance to plot against.'
        : 'A profile needs a run in transport mode.';
      $('rtmProfileNote').textContent = '';
      return;
    }
    empty.hidden = true;
    plot.hidden = false;
    const name = state.profileSpecies || r.model.species[0];
    const ns = r.model.nspecies;
    const si = r.model.species.indexOf(name);
    const stride = r.model.stride || 1;
    const nm = r.model.matrix ? r.model.matrix.n : 0;
    const across = nm > 0 && state.profileAxis === 'matrix';
    // Along the fracture the points are the fracture cells at one layer; into
    // the rock they are the layers behind one cell, the fracture first at
    // depth zero.
    const layer = across ? 0 : Math.min(state.profileLayer, nm);
    const atCell = across ? Math.min(state.profileLayer, r.model.fracture - 1) : 0;
    const x = across ? [0, ...r.model.matrix.depth] : RtmColumn.along(r.model);
    const npts = across ? nm + 1 : r.model.fracture;
    const cellAt = (k) => (across ? (atCell * stride + k) : (k * stride + layer));
    // How far the axis goes, which says what its distances are written in.
    const far = across ? r.model.matrix.total : RtmColumn.at(r.model, r.model.length);
    if (name === PROFILE_TICKED) {
      drawProfileTicked({ r, plot, empty, across, layer, atCell, x, npts, cellAt, far, where: profileSaid(r.model, across, layer) });
      return;
    }
    const stateIndex = (k) => cellAt(k) * ns + si;
    // A quantity: every point's, from the worker; asked for, and drawn when it comes.
    const quantity = isQuantity(name);
    const cellsHere = Array.from({ length: npts }, (_, k) => cellAt(k));
    if (quantity && cellsHere.some((c) => quantityPending(name, c))) {
      fetchQuantities([name], cellsHere);
      Plotly.purge(plot);
      plot.hidden = true;
      empty.hidden = false;
      empty.textContent = `Working out ${labelOf(name)} in every cell…`;
      $('rtmProfileNote').textContent = '';
      return;
    }
    /*
      In the unit shown, the kept run's and what was measured by the same;
      a key that has none in it -- no formula to weigh -- as the model has
      it, and the note says so.
    */
    const u = shownUnit(r);
    const shown = shownAs(r, name, u);
    const own = !!(shown && shown.why);
    const f = shown && shown.f ? shown.f : 1;
    const unitHere = own ? ownUnit(r) : u;
    // Of each curve: how the pointer says its numbers, its unit, and what its column in a table is headed.
    const place = across ? cellPlace(r.model, atCell) : layer ? `rock layer ${layer}` : '';
    const ofCurve = (when, thing = labelOf(name)) => {
      const unit = unitOf(r, name, unitHere);
      return { ...underPointer(name), meta: { unit, head: RtmNames.head(thing, unit, place, when) } };
    };
    const valueAt = (i, k) => {
      const v = quantity ? (quantitySeries(name, cellAt(k)) || [])[i] : r.states[i * r.width + stateIndex(k)];
      return v === undefined ? v : v * f;
    };
    // The slider's one time; or the times the reader asked for, or eight
    // spread over the run: a profile is only readable with a handful of
    // curves on it. Each named on the time axis, in pore volumes where they
    // are chosen, and the Times' bare numbers read in them.
    const ax = timeAxis(r);
    const slider = state.profileAt !== null;
    const asked = slider ? { times: [], bad: [] } : parseTimes(state.profileTimes, ax);
    // Those past the run's end are not drawn; where all of them are -- left from a longer run -- the eight are, as with none.
    const isPast = (want) => want > r.t[r.n - 1] * 1.000001;
    const past = asked.times.filter(isPast);
    const within = asked.times.filter((want) => !isPast(want));
    const picks = [];
    if (slider) picks.push(nearestIndex(r.t, state.profileAt));
    else if (within.length) {
      for (const want of within) {
        const idx = nearestIndex(r.t, want);
        if (!picks.includes(idx)) picks.push(idx);
      }
    } else {
      const want = 8;
      for (let k = 0; k < want; k++) {
        const frac = (k + 1) / want;
        const idx = Math.round(frac * (r.n - 1));
        if (picks.includes(idx)) continue;
        picks.push(idx);
      }
    }
    // Each time its colour, so that the kept run's profile at it is drawn in the same.
    const traces = picks.map((i, q) => {
      const y = [];
      for (let k = 0; k < npts; k++) y.push(valueAt(i, k));
      return { name: fmtOnAxis(ax, r.t[i]), x, y, mode: across ? 'lines+markers' : 'lines', type: 'scatter', line: curveLine(q),
        ...ofCurve(fmtOnAxis(ax, r.t[i])) };
    });
    /*
      The kept run beside it: at each time drawn, its stored time nearest --
      in pore volumes, its own nearest the same pore volume -- along its own
      cells, or into the rock behind its cell, dashed in the same colour; a
      time past its end is not drawn.
    */
    const bk = besideRun();
    let besideSaid = '';
    // On the slider, what the kept run's values come to over its run: the axis holds them too.
    const spans = [];
    if (bk) {
      const kr = bk.r;
      const km = kr.model;
      const kStride = km.stride || 1;
      const { key: by, f: kf, other, why: none } = besideOf(bk, name, own ? ownUnit(r) : u);
      const why = !km.transport || !(km.fracture > 1) ? 'it was a batch' : none || (across && !(km.matrix && km.matrix.n) ? 'it has no rock matrix'
        : !across && layer > 0 && !(layer < kStride) ? `it has no rock layer ${layer}` : ax.pv && !poreTime(kr) ? BESIDE_NO_PV : '');
      if (why) besideSaid = besideNote(bk, why);
      else {
        const kAtCell = across ? Math.min(state.profileLayer, km.fracture - 1) : 0;
        const kx = across ? [0, ...km.matrix.depth] : RtmColumn.along(km, r.model);
        const kn = across ? km.matrix.n + 1 : km.fracture;
        const kCellAt = (k) => (across ? kAtCell * kStride + k : k * kStride + layer);
        const kQuantity = runQuantity(kr, by);
        const kCells = Array.from({ length: kn }, (_, k) => kCellAt(k));
        const ksi = km.species.indexOf(by);
        if (kQuantity && kCells.some((c) => quantityPending(by, c, kr))) {
          fetchQuantities([by], kCells, kr);
          besideSaid = `working out ${labelOf(name)} for ${RtmBeside.called(bk)}…`;
        } else {
          const kt = besideAxis(bk, ax);
          const xr = axisTimes(r, ax);
          const pastIt = [];
          const kValue = (j, k) => {
            const v = kQuantity ? (quantitySeries(by, kCellAt(k), kr) || [])[j] : kr.states[j * kr.width + kCellAt(k) * km.nspecies + ksi];
            return v === undefined ? v : v * kf;
          };
          if (slider) spans.push(spanOver(`${kr.runKey}|${name}|${across}|${layer}|${kAtCell}|${kf}`, kr.n, kn, kValue));
          picks.forEach((i, q) => {
            if (xr[i] > kt[kr.n - 1] * 1.000001) { pastIt.push(fmtOnAxis(ax, r.t[i])); return; }
            const j = nearestIndex(kt, xr[i]);
            const y = [];
            for (let k = 0; k < kn; k++) y.push(kValue(j, k));
            const when = `${fmtOnAxis(ax, r.t[i])}, ${bk.label}`;
            traces.push({ name: when, x: kx, y, mode: across ? 'lines+markers' : 'lines', type: 'scatter',
              line: { ...curveLine(q, true), width: 1.6 }, ...ofCurve(when) });
          });
          besideSaid = [besideDrawnNote(bk, ax, [other]), across ? '' : RtmColumn.beside(km, r.model), pastIt.length ? `${pastIt.join(', ')} past its end` : ''].filter(Boolean).join(', ');
        }
      }
    }
    const besideDrawn = traces.length > picks.length;
    // What <DATA> measured of it along the column -- into the rock, behind the cell shown, where the chart is across it:
    // points, at the time each table says, the end of the run unless it says; on the slider faint but at the stored time
    // nearest its own. With Times, a table at a time shown in that line's colour, and one at a time not shown faint and
    // out of the legend -- PHREEQC's own column beside the run has ten.
    {
      const tables = across ? measured('depth', name).filter((d) => (d.tab.cell || 0) === atCell) : measured('distance', name);
      for (const d of tables) {
        const at = d.tab.at !== null ? d.tab.at : r.t[r.n - 1];
        const ys = f === 1 ? d.y : d.y.map((v) => v * f);
        if (slider) spans.push(spanOf(ys));
        const near = nearestIndex(r.t, at);
        const q = slider ? -1 : picks.indexOf(near);
        const faint = slider ? near !== picks[0] : q < 0 && picks.length > 0;
        traces.push({ name: `measured, ${fmtOnAxis(ax, at)}`, x: d.x, y: ys, mode: 'markers', type: 'scatter',
          marker: { ...(q >= 0 ? measuredMark(q) : measuredMark(0, themeColors().text)), opacity: faint ? (slider ? 0.3 : 0.25) : 1 },
          ...(faint && !slider ? { showlegend: false } : {}), ...ofCurve(fmtOnAxis(ax, at), `${labelOf(name)}, measured`) });
      }
    }
    const layout = baseLayout();
    layout.xaxis.title = { text: across ? `depth into the rock behind cell ${atCell} (m)`
      : RtmColumn.title(r.model), font: { size: 11 } };
    // (The same depths behind whichever cell.)
    layout.xaxis.uirevision = stretchOf(across ? 'depth' : RtmColumn.title(r.model), x[npts - 1]);
    // pH, SI and the like are drawn as they are; an amount log or not, as the box says.
    const index = quantity && axisOf(name) === 'index';
    const logAxis = $('rtmProfileLog').checked && !index;
    layout.yaxis.type = logAxis ? 'log' : 'linear';
    $('rtmProfileYFrom').disabled = !$('rtmProfileLog').checked;
    // On the slider the axis spans the whole run, the kept one's and what was measured too: a front moves across a still frame.
    if (slider) spans.push(spanOver(`${r.runKey}|${name}|${across}|${layer}|${atCell}|${f}`, r.n, npts, valueAt));
    const floor = logAxis ? floorOver(state.profileYFrom, slider ? spans : traces.map((t) => spanOf(t.y))) : logFloor('');
    if (floor.lo !== null) layout.yaxis.range = floorRange(floor.lo, traces.map((t) => t.y));
    if (slider) {
      const still = stillRange(spans, logAxis, floor);
      if (still) layout.yaxis.range = still;
    }
    layout.yaxis.title = { text: titleOf(r, name, unitHere), font: { size: 11 } };
    layout.yaxis.uirevision = `${layout.yaxis.title.text} from ${state.profileYFrom}`;
    // Where the material changes along the column, a thin line.
    const turns = across ? [] : RtmColumn.changes(r.model);
    layout.shapes = RtmColumn.lines(turns, themeColors().text);
    layout.meta = { says: `${labelOf(name)} ${alongSaid(r.model, across, atCell, layer)}${
      picks.length === 1 ? ` at ${fmtOnAxis(ax, r.t[picks[0]])}` : ''}${besideDrawn ? besideSays(bk) : ''}` };
    inLength(traces, layout, far);
    Plotly.react(plot, traces, layout, PLOT_CONFIG);
    /*
      The run is stored thinned, so a wanted time lands on the nearest point
      that was kept. The legend shows the time drawn rather than the time
      asked for, and this says so when the two are not the same.
    */
    const bits = [profileSaid(r.model, across, layer)];
    if (slider) bits.push(`at ${fmtOnAxis(ax, r.t[picks[0]])} on the slider, the axis over the whole run`);
    if (ax.pv) bits.push(`a pore volume ${fmtTime(ax.tw)}`);
    if (ax.why) bits.push(ax.why);
    if (asked.bad.length) bits.push(`could not read ${asked.bad.join(', ')}`);
    if (past.length) {
      bits.push(`${past.map((t) => fmtOnAxis(ax, t)).join(', ')} past the end of the run${within.length ? '' : ': times spread over it drawn instead'}`);
    }
    const off = within.filter((w) => Math.abs(r.t[nearestIndex(r.t, w)] - w) > 0.01 * Math.max(w, 1e-300));
    if (off.length) bits.push(`nearest stored time used for ${off.map((t) => fmtOnAxis(ax, t)).join(', ')}`);
    if (u.why) bits.push(u.why);
    if (own) bits.push(ownUnitNote(u, labelOf(name), shown.why));
    if (besideSaid) bits.push(besideSaid);
    if (turns.length) bits.push(RtmColumn.lined(turns, r.model, turnsBeside(bk, r)));
    // (Each curve here is the one species at a time of its own.)
    const same = floor.own ? traces.map((t) => ({ y: t.y, name: labelOf(name) })) : traces;
    if (floorNote(floor, same)) bits.push(floorNote(floor, same, unitOf(r, name, unitHere)));
    $('rtmProfileNote').textContent = bits.join('; ');
  }

  /*
    THOSE TICKED AGAINST TIME, AT ONE TIME: each along the column -- or into
    the rock -- at the first of Times, or at the end of the run, a curve each
    in its colour on the time chart: a plume's zones side by side, as
    PHREEQC's transport graphs draw them. pH, pe, a saturation index and the
    like go on the right as they are, the rest on the left, log or not as the
    box says. The kept run beside it at its stored time nearest, dashed in
    the same colours; what <DATA> measured along the column as points.
  */
  /** What a profile's points are, for its note: the cells of the column, or the layers of the rock behind one. */
  const profileSaid = (m, across, layer) => (across ? `${m.matrix.n} layers to ${RtmColumn.into(m, m.matrix.total)}, the fracture at depth 0`
    : `${howMany(m.fracture, 'cell')} over ${RtmColumn.span(m)}${m.matrix && layer ? `, rock layer ${layer}` : ''}`);
  /** Which way a profile goes: "along the column", or "into the rock behind cell 4 (0.045 m)". */
  const alongSaid = (m, across, atCell, layer) => (across ? `into the rock behind ${cellPlace(m, atCell)}`
    : `along the column${layer ? `, rock layer ${layer},` : ''}`);
  function drawProfileTicked(g) {
    const { r, plot, empty, across, layer, x, npts, cellAt } = g;
    const keys = state.picked.filter((k) => runHas(r, k));
    const cells = Array.from({ length: npts }, (_, k) => cellAt(k));
    const pending = keys.filter((k) => runQuantity(r, k) && cells.some((c) => quantityPending(k, c)));
    if (!keys.length || pending.length) {
      if (pending.length) fetchQuantities(pending, cells);
      Plotly.purge(plot);
      plot.hidden = true;
      empty.hidden = false;
      empty.textContent = pending.length ? `Working out ${pending.map(labelOf).join(', ')} in every cell…`
        : 'Tick species or quantities against time to draw them here.';
      $('rtmProfileNote').textContent = '';
      return;
    }
    // The slider's time; or the first of Times, or the end of the run; on the time axis, in pore volumes where they are chosen.
    const ax = timeAxis(r);
    const slider = state.profileAt !== null;
    const asked = slider ? { times: [], bad: [] } : parseTimes(state.profileTimes, ax);
    const end = r.t[r.n - 1];
    const want = slider ? state.profileAt : asked.times.length ? asked.times[0] : end;
    const past = !slider && want > end * 1.000001;
    const i = past ? r.n - 1 : nearestIndex(r.t, want);
    const log = $('rtmProfileLog').checked;
    // On the slider, what each curve comes to over the run, on the left and on the right: axes that hold still.
    const spansL = [];
    const spansR = [];
    const numberOf = hueNumbers(keys);
    const traces = [];
    const bk = besideRun();
    const kt = bk ? besideAxis(bk, ax) : null;
    const xi = axisTimes(r, ax)[i];
    const kI = kt && !(xi > kt[bk.r.n - 1] * 1.000001) ? nearestIndex(kt, xi) : -1;
    const besideTraces = [];
    const besideLeft = [];
    const besideComing = [];
    const besideUnits = [];
    // The unit the concentrations are shown in, and what has none in it: left off, and the note says so.
    const u = shownUnit(r);
    const unitLeft = [];
    const place = across ? cellPlace(r.model, g.atCell) : layer ? `rock layer ${layer}` : '';
    for (const key of keys) {
      const number = numberOf(key);
      const onRight = axisOf(key) === 'index';
      const shown = shownAs(r, key, u);
      if (shown && shown.why) { unitLeft.push([labelOf(key), shown.why]); continue; }
      const f = shown ? shown.f : 1;
      // Which axis it goes on, what of and in what, how the pointer says its numbers, and what its column in a table is headed.
      const unit = unitOf(r, key, u);
      const onAxis = (when, thing = labelOf(key)) => ({ ...(onRight ? { yaxis: 'y2' } : {}), ...underPointer(key),
        meta: { key, unit, head: RtmNames.head(thing, unit, place, when) } });
      // Every value as it is, none at all on a log axis too: Plotly leaves it out there, and what is saved keeps it.
      const keep = (v) => (Number.isFinite(v) ? v * f : null);
      const quantity = runQuantity(r, key);
      const si = r.model.species.indexOf(key);
      const valueAt = (j, k) => keep(quantity ? (quantitySeries(key, cellAt(k)) || [])[j] : r.states[j * r.width + cellAt(k) * r.model.nspecies + si]);
      const y = Array.from({ length: npts }, (_, k) => valueAt(i, k));
      if (slider) (onRight ? spansR : spansL).push(spanOver(`${r.runKey}|${key}|${g.across}|${layer}|${g.atCell}|${f}`, r.n, npts, valueAt));
      traces.push({ name: labelOf(key), x, y, mode: across ? 'lines+markers' : 'lines', type: 'scatter', line: curveLine(number),
        ...onAxis(fmtOnAxis(ax, r.t[i])) });
      if (bk) {
        const kr = bk.r;
        const km = kr.model;
        const kStride = km.stride || 1;
        const { key: by, f: kf, other, why: none } = besideOf(bk, key, u);
        const why = !km.transport || !(km.fracture > 1) ? 'it was a batch' : none || (across && !(km.matrix && km.matrix.n) ? 'it has no rock matrix'
          : !across && layer > 0 && !(layer < kStride) ? `it has no rock layer ${layer}`
            : !kt ? BESIDE_NO_PV : kI < 0 ? `${fmtOnAxis(ax, r.t[i])} is past its end` : '');
        if (why) besideLeft.push(why);
        else {
          const kAtCell = across ? Math.min(state.profileLayer, km.fracture - 1) : 0;
          const kx = across ? [0, ...km.matrix.depth] : RtmColumn.along(km, r.model);
          const kn = across ? km.matrix.n + 1 : km.fracture;
          const kCellAt = (k) => (across ? kAtCell * kStride + k : k * kStride + layer);
          const kCells = Array.from({ length: kn }, (_, k) => kCellAt(k));
          const kQuantity = runQuantity(kr, by);
          if (kQuantity && kCells.some((c) => quantityPending(by, c, kr))) {
            fetchQuantities([by], kCells, kr);
            besideComing.push(labelOf(key));
          } else {
            besideUnits.push(other);
            const ksi = km.species.indexOf(by);
            const kKeep = (v) => (Number.isFinite(v) ? v * kf : null);
            const kValue = (j, k) => kKeep(kQuantity ? (quantitySeries(by, kCellAt(k), kr) || [])[j]
              : kr.states[j * kr.width + kCellAt(k) * km.nspecies + ksi]);
            const ky = Array.from({ length: kn }, (_, k) => kValue(kI, k));
            if (slider) (onRight ? spansR : spansL).push(spanOver(`${kr.runKey}|${key}|${across}|${layer}|${kAtCell}|${kf}`, kr.n, kn, kValue));
            besideTraces.push({ name: `${labelOf(key)}, ${bk.label}`, x: kx, y: ky, mode: across ? 'lines+markers' : 'lines',
              type: 'scatter', line: { ...curveLine(number, true), width: 1.6 }, ...onAxis(`${fmtOnAxis(ax, r.t[i])}, ${bk.label}`) });
          }
        }
      }
      // What <DATA> measured of it along the column, or into the rock behind the cell shown: points, at the time each table
      // says, the end of the run unless it says.
      {
        const tables = across ? measured('depth', key).filter((d) => (d.tab.cell || 0) === g.atCell) : measured('distance', key);
        for (const d of tables) {
          const at = d.tab.at !== null ? d.tab.at : end;
          const ys = f === 1 ? d.y : d.y.map((v) => v * f);
          if (slider) (onRight ? spansR : spansL).push(spanOf(ys));
          traces.push({ name: `${labelOf(key)}, measured, ${fmtOnAxis(ax, at)}`, x: d.x, y: ys, mode: 'markers',
            type: 'scatter', marker: { ...measuredMark(number), opacity: slider && nearestIndex(r.t, at) !== i ? 0.3 : 1 },
            ...onAxis(fmtOnAxis(ax, at), `${labelOf(key)}, measured`) });
        }
      }
    }
    traces.push(...besideTraces);
    const layout = baseLayout();
    layout.xaxis.title = { text: across ? `depth into the rock behind cell ${g.atCell} (m)`
      : RtmColumn.title(r.model), font: { size: 11 } };
    layout.xaxis.uirevision = stretchOf(across ? 'depth' : RtmColumn.title(r.model), x[npts - 1]);
    layout.yaxis.type = log ? 'log' : 'linear';
    $('rtmProfileYFrom').disabled = !log;
    const onLeft = traces.filter((t) => !t.yaxis);
    const floor = log ? floorOver(state.profileYFrom, slider && spansL.length ? spansL : onLeft.map((t) => spanOf(t.y))) : logFloor('');
    const onRight = traces.filter((t) => t.yaxis);
    const titled = (on) => axisTitle(r, on.map((t) => t.meta.key), u);
    layout.yaxis.title = { text: titled(onLeft), font: { size: 11 } };
    layout.yaxis.uirevision = [`in ${u.text} from ${state.profileYFrom}`, ...tickedOn(false)];
    if (floor.lo !== null) layout.yaxis.range = floorRange(floor.lo, onLeft.map((t) => t.y));
    if (slider && spansL.length) {
      const still = stillRange(spansL, log, floor);
      if (still) layout.yaxis.range = still;
    }
    if (onRight.length) {
      layout.yaxis2 = rightAxis(layout, titled(onRight));
      if (slider && spansR.length) {
        const still = stillRange(spansR, false, logFloor(''));
        if (still) layout.yaxis2.range = still;
      }
      layout.margin.r = 64;
    }
    const bits = [g.where, `at ${fmtOnAxis(ax, r.t[i])}${slider ? ' on the slider, the axes over the whole run'
      : asked.times.length && !past ? '' : ', the end of the run'}`];
    if (ax.pv) bits.push(`a pore volume ${fmtTime(ax.tw)}`);
    if (ax.why) bits.push(ax.why);
    if (asked.bad.length) bits.push(`could not read ${asked.bad.join(', ')}`);
    if (past) bits.push(`${fmtOnAxis(ax, want)} is past it`);
    else if (asked.times.length && Math.abs(r.t[i] - want) > 0.01 * Math.max(want, 1e-300)) {
      bits.push(`the nearest stored time to ${fmtOnAxis(ax, want)}`);
    }
    if (asked.times.length > 1) bits.push('the first of Times alone');
    if (u.why) bits.push(u.why);
    if (unitLeft.length) bits.push(unitNote(u, unitLeft));
    const besideIs = bk && besideTraces.length ? [besideDrawnNote(bk, ax, besideUnits), across ? '' : RtmColumn.beside(bk.r.model, r.model)].filter(Boolean).join(', ') : '';
    if (besideIs) bits.push(besideIs);
    // Where the material changes along the column, a thin line.
    const turns = across ? [] : RtmColumn.changes(r.model);
    layout.shapes = RtmColumn.lines(turns, themeColors().text);
    if (turns.length) bits.push(RtmColumn.lined(turns, r.model, turnsBeside(bk, r)));
    if (bk && besideComing.length) bits.push(`working out ${besideComing.join(', ')} for ${RtmBeside.called(bk)}…`);
    if (bk && besideLeft.length) bits.push(besideNote(bk, [...new Set(besideLeft)].join('; ')));
    if (floorNote(floor, onLeft)) bits.push(floorNote(floor, onLeft, u.text));
    layout.meta = { says: `${keysSaid(r, traces.map((t) => t.meta.key))} ${alongSaid(r.model, across, g.atCell, layer)} at ${fmtOnAxis(ax, r.t[i])}${
      besideTraces.length ? besideSays(bk) : ''}` };
    inLength(traces, layout, g.far);
    // The note first: a longer one moves the chart down, and Plotly places its legend for where the chart is when drawn.
    $('rtmProfileNote').textContent = bits.join('; ');
    Plotly.react(plot, traces, layout, PLOT_CONFIG);
  }

  /** What the thin lines on the Gradient's map are, and on the kept run's under it where that one changes elsewhere. */
  function turnsNote(turns, below, r) {
    const [own, theirs] = [turns, below].map((places) => RtmColumn.lined(places, r.model));
    return [own, theirs && theirs !== own ? `on the map below, ${theirs}` : ''].filter(Boolean).join('; ');
  }

  /*
    THE REDOX ZONES, ON GRADIENT: each cell at each stored time coloured by
    the redox couple that holds its pe -- the one with the most poising
    capacity there, the electrons it takes or gives for a change in pe:
    n Tox Tred/(Tox + Tred), n the electrons between its two states (the
    couples of compositionOf, as the redox ladder has them) and T what the
    cell holds in each, minerals and all; the water's own O2 2 Tox to each O
    of it, and H2 Tred to each H, the water the other state of each. The
    zones in the order the couples turn over, each read off the run where
    its two states come nearest even -- pe less log10(Tox/Tred)/n there --
    oxic first and down the ladder. A model without the electron has none.
  */
  const GRAD_ZONES = '*zones';
  /** The couples a run's zones can be: [{ name, n, hi: [[k, n]] or null, lo: likewise, top, bottom }], or [] without the electron. */
  function zoneItems(m) {
    const C = m && m.composition;
    if (!m || !m.redox || !C) return [];
    const items = ui.dgCoupleItems(C, true, m.species).filter((it) => it.hi.length && it.lo.length)
      .map((it) => ({ name: `${it.cp.ox.join(' + ')}/${it.cp.red.join(' + ')}`, n: it.cp.hi - it.cp.lo, hi: it.hi, lo: it.lo }));
    // The water's own: a species made of O alone, or of H alone, with no charge -- O2 and H2.
    const own = (el) => m.species.map((nm, k) => {
      const made = /[+-]/.test(nm) ? null : RtmModel.elementsOf(nm);
      return made && made.size === 1 && made.has(el) ? [k, made.get(el)] : null;
    }).filter(Boolean);
    const o = own('O');
    const h = own('H');
    if (o.length) items.unshift({ name: `${o.map(([k]) => m.species[k]).join(' + ')}/H2O`, n: 2, hi: o, lo: null, top: true });
    if (h.length) items.push({ name: `H2O/${h.map(([k]) => m.species[k]).join(' + ')}`, n: 1, hi: null, lo: h, bottom: true });
    return items;
  }
  /**
   * Run r's zones at a layer: { items, zone: each model cell along the column by stored point the item holding the pe
   * (-1: none), pe likewise, rung: each item's pe of turning over, read off the run, count: how many waters each holds }.
   */
  const zoneCache = new Map();
  function zonesOf(r, layer) {
    const key = `${r.runKey}|${layer}`;
    if (zoneCache.has(key)) return zoneCache.get(key);
    const m = r.model;
    const items = zoneItems(m);
    const ns = m.nspecies;
    const stride = m.stride || 1;
    const e = m.redox ? m.species.indexOf(m.redox.name) : -1;
    const cells = m.fracture;
    const zone = new Int16Array(cells * r.n).fill(-1);
    const pe = new Float64Array(cells * r.n);
    const near = items.map(() => Infinity);
    const rung = items.map((it) => (it.top ? Infinity : it.bottom ? -Infinity : NaN));
    const count = items.map(() => 0);
    const sum = (terms, b) => { let s = 0; for (const [k, c] of terms) s += c * Math.max(0, r.states[b + k]); return s; };
    for (let c = 0; c < cells; c++) {
      for (let i = 0; i < r.n; i++) {
        const b = i * r.width + (c * stride + Math.min(layer, stride - 1)) * ns;
        const p = e >= 0 ? -Math.log10(r.states[b + e]) : NaN;
        pe[c * r.n + i] = p;
        let most = 0;
        let z = -1;
        items.forEach((it, q) => {
          const ox = it.hi ? sum(it.hi, b) : Infinity;
          const red = it.lo ? sum(it.lo, b) : Infinity;
          const beta = it.n * (it.hi && it.lo ? (ox + red > 0 ? (ox * red) / (ox + red) : 0) : it.hi ? ox : red);
          if (beta > most) { most = beta; z = q; }
          if (it.hi && it.lo && ox > 0 && red > 0 && Number.isFinite(p)) {
            const d = Math.log10(ox / red) / it.n;
            if (Math.abs(d) < near[q]) { near[q] = Math.abs(d); rung[q] = p - d; }
          }
        });
        zone[c * r.n + i] = z;
        if (z >= 0) count[z]++;
      }
    }
    const out = { items, zone, pe, rung, count };
    if (zoneCache.size > 20) zoneCache.clear();
    zoneCache.set(key, out);
    return out;
  }
  /** Where and when the pointer is on a map of the run, for its hover box: 16 h, 0.0155 m. */
  const pointAt = (ax, m) => `%{x:${RtmLook.FIGURES.amount}} ${esc(ax.sym)}, ${RtmColumn.round(m) ? 'r = ' : ''}%{y:${RtmLook.FIGURES.amount}} ${RtmColumn.measure(m)[1]}`;

  /*
    The zones as a map: the run's, and the kept run's under it, on one list
    of zones in the order the couples turn over -- the zones either holds
    somewhere -- each its colour. A map of categories only: the As of
    contours or a surface, log concentration and smooth do not apply to it.
  */
  function drawGradZones(r, plot, gl, logT) {
    const empty = $('rtmGradEmpty');
    const cells = r.model.fracture;
    const Z = zonesOf(r, gl);
    if (!Z.items.length) {
      Plotly.purge(plot);
      plot.hidden = true;
      empty.hidden = false;
      empty.textContent = 'This model has no redox zones: they need the electron and a couple of an element\'s valence states.';
      $('rtmGradNote').textContent = '';
      return;
    }
    // Time across, in the model's unit or in pore volumes; the "from" read on it.
    const ax = timeAxis(r);
    const xr = axisTimes(r, ax);
    // Left blank, from before the first cell's pe begins to move.
    const typed = typedFrom($('rtmGradTMin').value, xr[r.n - 1], ax);
    const tmin = !logT ? 0 : typed.from !== null ? typed.from
      : firstChange(xr, Array.from({ length: cells }, (_, c) => (i) => Z.pe[c * r.n + i]));
    const cols = [];
    for (let i = 0; i < r.n; i++) if (!logT || (xr[i] > 0 && xr[i] >= tmin)) cols.push(i);
    if (!cols.length) {
      Plotly.purge(plot);
      plot.hidden = true;
      empty.hidden = false;
      empty.textContent = ONLY_START;
      $('rtmGradNote').textContent = '';
      return;
    }
    // The kept run beside it: its own zones, of its own couples, where it has the column and the layer.
    const bk = besideRun();
    const kr = bk ? bk.r : null;
    const kWhy = !bk ? '' : !kr.model.transport || !(kr.model.fracture > 1) ? 'it was a batch'
      : gl > 0 && !(gl < (kr.model.stride || 1)) ? `it has no rock layer ${gl}` : !zoneItems(kr.model).length ? 'it has no redox zones'
        : ax.pv && !poreTime(kr) ? BESIDE_NO_PV : '';
    const KZ = bk && !kWhy ? zonesOf(kr, gl) : null;
    // One list, by name: the zones either run holds, in the order they turn over, the run's own reading first.
    const rungOf = new Map();
    for (const z of KZ ? [Z, KZ] : [Z]) {
      z.items.forEach((it, q) => { if (z.count[q] && !rungOf.has(it.name)) rungOf.set(it.name, z.rung[q]); });
    }
    const names = [...rungOf.keys()].sort((a, b) => {
      const ra = rungOf.get(a);
      const rb = rungOf.get(b);
      return (Number.isNaN(rb) ? -Infinity : rb) - (Number.isNaN(ra) ? -Infinity : ra);
    });
    const K = names.length;
    if (!K) {
      Plotly.purge(plot);
      plot.hidden = true;
      empty.hidden = false;
      empty.textContent = 'No couple holds the pe anywhere in this run: none of them has both its states in any cell.';
      $('rtmGradNote').textContent = '';
      return;
    }
    const colours = RtmLook.zones(K, state.gradScale, chartTheme());
    const colorscale = [];
    colours.forEach((col, j) => { colorscale.push([j / K, col], [(j + 1) / K, col]); });
    const view = state.gradView || 'map';
    const at = pointAt(ax, r.model);
    const big = cells * cols.length > 400000;
    // Each zone as the chart's words have it: there are too many of them for the chart to be gone over by asPrinted.
    const inWords = Object.fromEntries(names.map((nm) => [nm, printedText(nm)]));
    const mapOf = (z, run, cs, ncells) => {
      const at = z.items.map((it) => names.indexOf(it.name));
      const zz = [];
      const text = [];
      for (let c = 0; c < ncells; c++) {
        const row = [];
        const words = [];
        for (const i of cs) {
          const q = z.zone[c * run.n + i];
          row.push(q >= 0 && at[q] >= 0 ? at[q] : null);
          if (!big) words.push(q >= 0 ? `${inWords[z.items[q].name]}, pe ${RtmLook.inLogs(z.pe[c * run.n + i])}` : 'no couple holds it');
        }
        zz.push(row);
        text.push(words);
      }
      return { zz, text };
    };
    const own = mapOf(Z, r, cols, cells);
    const trace = {
      type: 'heatmap', x: cols.map((i) => xr[i]), y: RtmColumn.along(r.model), z: own.zz, zmin: -0.5, zmax: K - 0.5, zauto: false,
      colorscale, connectgaps: false, zsmooth: false, meta: { categories: names, at: gl ? `rock layer ${gl}` : '' },
      ...(big ? { hovertemplate: `${at}<extra></extra>` } : { text: own.text, hovertemplate: `${at}<br>%{text}<extra></extra>` }),
      colorbar: colourBar('the couple holding the pe', { tickvals: names.map((_, j) => j), ticktext: names.map((nm) => esc(nm)) }),
    };
    const layout = baseLayout();
    layout.hovermode = 'closest';
    layout.margin.l = 92;
    layout.xaxis.type = logT ? 'log' : 'linear';
    layout.xaxis.title = { text: ax.title, font: { size: 11 } };
    layout.xaxis.uirevision = stretchOf(ax.title, xr[r.n - 1], $('rtmGradTMin').value);
    layout.yaxis.title = { text: RtmColumn.title(r.model), font: { size: 11 } };
    layout.yaxis.uirevision = stretchOf(RtmColumn.title(r.model), r.model.centres[cells - 1]);
    const traces = [trace];
    // Where the material changes, a thin line across: the run's own, and the kept run's on its own map.
    const turns = RtmColumn.changes(r.model);
    layout.shapes = RtmColumn.lines(turns, '', { across: true, map: true });
    let besideSaid = bk && kWhy ? besideNote(bk, kWhy) : '';
    if (KZ) {
      layout.shapes.push(...RtmColumn.lines(turnsBeside(bk, r), '', { across: true, map: true, axes: ['x2', 'y2'] }));
      const kt = besideAxis(bk, ax);
      const kcols = [];
      for (let i = 0; i < kr.n; i++) if (!logT || (kt[i] > 0 && kt[i] >= tmin)) kcols.push(i);
      const theirs = mapOf(KZ, kr, kcols, kr.model.fracture);
      traces.push({ ...trace, x: kcols.map((i) => kt[i]), y: RtmColumn.along(kr.model, r.model), z: theirs.zz, showscale: false,
        ...(big ? {} : { text: theirs.text }), xaxis: 'x2', yaxis: 'y2',
        hovertemplate: trace.hovertemplate.replace('<extra></extra>', `<extra>${esc(bk.label)}</extra>`) });
      const over = (text, axis) => ({ text: esc(text), xref: 'paper', yref: `${axis} domain`, x: 0, y: 1, xanchor: 'left', yanchor: 'bottom',
        showarrow: false, font: { size: 11, color: themeColors().text } });
      layout.yaxis.domain = [0.54, 1];
      layout.xaxis.anchor = 'y';
      layout.xaxis2 = { ...layout.xaxis, anchor: 'y2', matches: 'x' };
      layout.yaxis2 = { ...layout.yaxis, domain: [0, 0.44], anchor: 'x2' };
      layout.xaxis.title = undefined;
      layout.margin.t = 24;
      layout.annotations = [over('this run', 'y'), over(bk.label, 'y2')];
      markEnd(layout, kr.ended, kt[kr.n - 1], { axes: ['x2', 'y2'] });
      besideSaid = `${besideTold(bk)} beside it${besidePoreNote(bk, ax)}, its own zones below, in the same colours`;
    }
    markEnd(layout, r.ended, xr[r.n - 1]);
    layout.meta = { says: `The redox zones along the column over time${gl ? `, rock layer ${gl}` : ''}${KZ ? besideSays(bk, 'below') : ''}` };
    inLength(traces, layout, RtmColumn.at(r.model, r.model.length), 'y');
    Plotly.react(plot, traces, layout, PLOT_CONFIG);
    // What share of the map each zone holds, in order; the couples that hold the pe nowhere in it.
    const total = Z.count.reduce((a, b) => a + b, 0);
    const shares = names.map((nm) => {
      const q = Z.items.findIndex((it) => it.name === nm);
      return q >= 0 && Z.count[q] ? `${nm} ${((100 * Z.count[q]) / Math.max(1, total)).toFixed(1)} %` : '';
    }).filter(Boolean);
    const never = Z.items.filter((it, q) => !Z.count[q]).map((it) => it.name);
    const bits = [`${howMany(cells, 'cell')} × ${howMany(cols.length, 'stored time')}${gl ? `, rock layer ${gl}` : ''}`,
      `the redox zones by the couple holding the pe, oxidised first: ${shares.join(', ')} of the waters`];
    if (ax.pv) bits.push(`a pore volume ${fmtTime(ax.tw)}`);
    if (ax.why) bits.push(ax.why);
    if (logT && typed.said) bits.push(typed.said);
    if (never.length) bits.push(`never holding it: ${never.join(', ')}`);
    if (logT && cols.length < r.n) bits.push(`${howMany(r.n - cols.length, 'earlier point')} left off (t = 0 cannot go on a log axis)`);
    if (view !== 'map') bits.push('drawn as a map: zones are no amount to draw contours of or raise into a surface');
    if (besideSaid) bits.push(besideSaid);
    const theirTurns = KZ ? turnsBeside(bk, r) : [];
    if (turns.length || theirTurns.length) bits.push(turnsNote(turns, theirTurns, r));
    $('rtmGradNote').textContent = bits.join('; ');
  }

  /**
   * The whole run as one picture: time across, distance down, concentration as
   * colour. What a stack of profiles says one curve at a time, this says at
   * once -- where a front is, when it arrives, how far it gets.
   *
   * Time runs along x and distance up y, which is the transpose of the way the
   * skbrtm examples draw it.
   */
  function drawGradient() {
    if (!Plotly.there) return;
    const plot = $('rtmChartGradient');
    const empty = $('rtmGradEmpty');
    const r = state.result;
    if (!r || !r.model.transport || r.model.fracture < 2) {
      Plotly.purge(plot);
      plot.hidden = true;
      empty.hidden = false;
      empty.textContent = r ? 'This run was a batch: there is no distance to plot against.'
        : 'A gradient needs a run in transport mode.';
      $('rtmGradNote').textContent = '';
      return;
    }
    empty.hidden = true;
    plot.hidden = false;
    const name = state.gradSpecies || r.model.species[0];
    const si = r.model.species.indexOf(name);
    const ns = r.model.nspecies;
    const cells = r.model.fracture;
    const stride = r.model.stride || 1;
    const gl = Math.min(state.gradLayer, stride - 1);
    const logT = $('rtmGradLogT').checked;
    // The redox zones are categories: no log of them, no from, no smoothing between them.
    const zones = name === GRAD_ZONES;
    $('rtmGradLogC').disabled = zones;
    $('rtmGradSmooth').disabled = zones;
    if (zones) {
      $('rtmGradCFrom').disabled = true;
      drawGradZones(r, plot, gl, logT);
      return;
    }
    // A quantity: every cell's, from the worker; pH, SI and the like are on a scale of their own, never logged again.
    const quantity = isQuantity(name);
    const q = quantity ? quantityOf(name) : null;
    const logC = $('rtmGradLogC').checked && !(q && q.axis === 'index');
    const cellsHere = Array.from({ length: cells }, (_, c) => c * stride + gl);
    if (quantity && cellsHere.some((c) => quantityPending(name, c))) {
      fetchQuantities([name], cellsHere);
      Plotly.purge(plot);
      plot.hidden = true;
      empty.hidden = false;
      empty.textContent = `Working out ${labelOf(name)} in every cell…`;
      $('rtmGradNote').textContent = '';
      return;
    }
    // In the unit shown; a key that has none in it -- no formula to weigh -- as the model has it, and the note says so.
    const u = shownUnit(r);
    const shown = shownAs(r, name, u);
    const own = !!(shown && shown.why);
    const f = shown && shown.f ? shown.f : 1;
    const unit = unitOf(r, name, own ? ownUnit(r) : u);
    const title = titleOf(r, name, own ? ownUnit(r) : u);
    const valueAt = (i, c) => (quantity ? (quantitySeries(name, c * stride + gl) || [])[i]
      : r.states[i * r.width + (c * stride + gl) * ns + si]) * f;

    /*
      A log time axis cannot show t = 0, and a stiff run's first steps are
      femtoseconds -- fifteen decades in which nothing has happened yet. So the
      same "from" the time chart has, and the note says what it left out.
    */
    // Time across, in the model's unit or in pore volumes; the "from" read on it. Left blank, from before the first cell
    // begins to move.
    const ax = timeAxis(r);
    const xr = axisTimes(r, ax);
    const typed = typedFrom($('rtmGradTMin').value, xr[r.n - 1], ax);
    const tmin = !logT ? 0 : typed.from !== null ? typed.from : firstChange(xr, Array.from({ length: cells }, (_, c) => (i) => valueAt(i, c)));
    const cols = [];
    for (let i = 0; i < r.n; i++) if (!logT || (xr[i] > 0 && xr[i] >= tmin)) cols.push(i);
    if (!cols.length) {
      Plotly.purge(plot);
      plot.hidden = true;
      empty.hidden = false;
      empty.textContent = ONLY_START;
      $('rtmGradNote').textContent = '';
      return;
    }

    // z is row-major over y: one row per cell, one column per stored time.
    const z = [];
    let lo = Infinity;
    let hi = -Infinity;
    let nonPositive = 0;
    for (let c = 0; c < cells; c++) {
      const row = new Array(cols.length);
      for (let k = 0; k < cols.length; k++) {
        const v = valueAt(cols[k], c);
        if (logC) {
          if (v > 0) { row[k] = Math.log10(v); } else { row[k] = null; nonPositive++; }
        } else row[k] = Number.isFinite(v) ? v : null;
        if (row[k] !== null) { lo = Math.min(lo, row[k]); hi = Math.max(hi, row[k]); }
      }
      z.push(row);
    }
    const layout = baseLayout();
    layout.hovermode = 'closest';
    // The distances run to 1e-4, so the ticks are wide: the default margin
    // puts the axis title through them.
    layout.margin.l = 92;
    layout.xaxis.type = logT ? 'log' : 'linear';
    layout.xaxis.title = { text: ax.title, font: { size: 11 } };
    layout.xaxis.uirevision = stretchOf(ax.title, xr[r.n - 1], $('rtmGradTMin').value);
    layout.yaxis.title = { text: RtmColumn.title(r.model), font: { size: 11 } };
    layout.yaxis.uirevision = stretchOf(RtmColumn.title(r.model), r.model.centres[cells - 1]);
    // Distance up the page from zero at the origin, the ordinary way round.
    // As a map, as contours of it, or as a surface over time and distance.
    const view = state.gradView || 'map';
    const at = pointAt(ax, r.model);
    const value = logC ? `log₁₀ ${title} %{z:.2f}` : `${title} %{z:${RtmLook.FIGURES[figuresOf(name)]}}`;
    const trace = {
      type: view === 'contour' ? 'contour' : view === 'surface' ? 'surface' : 'heatmap',
      x: cols.map((i) => xr[i]),
      y: RtmColumn.along(r.model),
      z,
      colorscale: state.gradScale,
      reversescale: state.gradScale === 'YlOrRd',
      ...(view === 'contour' ? { contours: { coloring: 'heatmap', showlabels: true, labelfont: { size: 10 } }, line: { width: 0.6 } } : {}),
      connectgaps: false,
      /*
        Off by default: with twenty cells the bands ARE the cells, and a
        smoothed picture shows a resolution the run does not have. On, it
        matches the way the skbrtm examples are drawn.
      */
      zsmooth: $('rtmGradSmooth').checked ? 'best' : false,
      hovertemplate: `${at}<br>${esc(value)}<extra></extra>`,
      colorbar: colourBar(logC ? `log₁₀ ${title}` : title),
      meta: { at: gl ? `rock layer ${gl}` : '', head: `${logC ? 'log₁₀ ' : ''}${withUnit(labelOf(name), unit)}` },
    };
    if (view === 'surface') {
      // A surface in three dimensions: the same axes, with the value up.
      delete trace.zsmooth;
      delete trace.connectgaps;
      const c = themeColors();
      const axis3 = (text, type) => ({ title: { text, font: { size: 11 } }, type, gridcolor: c.grid, color: c.text });
      layout.scene = { xaxis: axis3(ax.title, logT ? 'log' : 'linear'), yaxis: axis3(RtmColumn.head(r.model), 'linear'),
        zaxis: axis3(logC ? `log₁₀ ${title}` : title, 'linear'), camera: { eye: { x: -1.6, y: -1.6, z: 1.0 } } };
      layout.margin = { l: 0, r: 0, t: 10, b: 0 };
    }
    // Where the material changes, a thin line across the map: the run's own, and the kept run's on its own.
    const turns = view === 'surface' ? [] : RtmColumn.changes(r.model);
    let besideTurns = [];
    layout.shapes = RtmColumn.lines(turns, '', { across: true, map: true });
    /*
      The kept run beside it: its own map, its cells and its stored times --
      in this run's unit -- under this run's, or beside it as a second
      surface, on one colour scale from the lowest of the two to the
      highest.
    */
    const bk = besideRun();
    const traces = [trace];
    let besideSaid = '';
    if (bk) {
      const kr = bk.r;
      const km = kr.model;
      const kStride = km.stride || 1;
      const { key: by, f: kf, other, why: none } = besideOf(bk, name, own ? ownUnit(r) : u);
      const why = !km.transport || !(km.fracture > 1) ? 'it was a batch' : none || (gl > 0 && !(gl < kStride) ? `it has no rock layer ${gl}`
        : ax.pv && !poreTime(kr) ? BESIDE_NO_PV : '');
      const kCells = why ? [] : Array.from({ length: km.fracture }, (_, c) => c * kStride + gl);
      const kQuantity = !why && runQuantity(kr, by);
      if (why) besideSaid = besideNote(bk, why);
      else if (kQuantity && kCells.some((c) => quantityPending(by, c, kr))) {
        fetchQuantities([by], kCells, kr);
        besideSaid = `working out ${labelOf(name)} for ${RtmBeside.called(bk)}…`;
      } else {
        const kt = besideAxis(bk, ax);
        const ksi = km.species.indexOf(by);
        const kcols = [];
        for (let i = 0; i < kr.n; i++) if (!logT || (kt[i] > 0 && kt[i] >= tmin)) kcols.push(i);
        const kz = [];
        for (let c = 0; c < km.fracture; c++) {
          kz.push(kcols.map((i) => {
            const v = (kQuantity ? (quantitySeries(by, kCells[c], kr) || [])[i] : kr.states[i * kr.width + kCells[c] * km.nspecies + ksi]) * kf;
            const u = logC ? (v > 0 ? Math.log10(v) : null) : (Number.isFinite(v) ? v : null);
            if (u !== null) { lo = Math.min(lo, u); hi = Math.max(hi, u); }
            return u;
          }));
        }
        const second = { ...trace, x: kcols.map((i) => kt[i]), y: RtmColumn.along(km, r.model), z: kz, showscale: false,
          hovertemplate: trace.hovertemplate.replace('<extra></extra>', `<extra>${esc(bk.label)}</extra>`) };
        const range = Number.isFinite(lo) ? { [view === 'surface' ? 'cmin' : 'zmin']: lo, [view === 'surface' ? 'cmax' : 'zmax']: hi } : {};
        Object.assign(trace, range);
        Object.assign(second, range);
        const note = (text, x, y, yref = 'paper') => ({ text: esc(text), xref: 'paper', yref, x, y, xanchor: 'left', yanchor: 'bottom',
          showarrow: false, font: { size: 11, color: themeColors().text } });
        if (view === 'surface') {
          layout.scene.domain = { x: [0, 0.49], y: [0, 1] };
          layout.scene2 = { ...layout.scene, domain: { x: [0.51, 1], y: [0, 1] } };
          second.scene = 'scene2';
          layout.annotations = [note('this run', 0.02, 0.95), note(bk.label, 0.53, 0.95)];
        } else {
          layout.yaxis.domain = [0.54, 1];
          layout.xaxis.anchor = 'y';
          layout.xaxis2 = { ...layout.xaxis, anchor: 'y2', matches: 'x' };
          layout.yaxis2 = { ...layout.yaxis, domain: [0, 0.44], anchor: 'x2' };
          layout.xaxis.title = undefined;
          layout.margin.t = 24;
          second.xaxis = 'x2';
          second.yaxis = 'y2';
          layout.annotations = [note('this run', 0, 1, 'y domain'), note(bk.label, 0, 1, 'y2 domain')];
          besideTurns = turnsBeside(bk, r);
          layout.shapes.push(...RtmColumn.lines(besideTurns, '', { across: true, map: true, axes: ['x2', 'y2'] }));
          markEnd(layout, kr.ended, kt[kr.n - 1], { axes: ['x2', 'y2'] });
        }
        traces.push(second);
        besideSaid = `${besideTold(bk)} beside it${besidePoreNote(bk, ax)}${other ? `, its concentrations in ${other}` : ''}, its own map${view === 'surface' ? ' to the right' : ' below'}, on one colour scale`;
      }
    }
    /*
      The floor of a log concentration: the colour scale from it, what lies
      below in its colour; a surface's value axis from it, what lies below
      out of the box. The values themselves, and so what is saved, are all
      there still.
    */
    $('rtmGradCFrom').disabled = !$('rtmGradLogC').checked;
    const floor = logC ? floorOver(state.gradCFrom, [{ hi: 10 ** hi, pos: 10 ** lo }]) : logFloor('');
    if (floor.lo !== null && Number.isFinite(hi)) {
      const top = Math.max(hi, floor.lo + 1e-9);
      for (const tr of traces) Object.assign(tr, view === 'surface' ? { cmin: floor.lo, cmax: top } : { zmin: floor.lo, zmax: top, zauto: false });
      if (view === 'surface') {
        const zr = [floor.lo, top + Math.max(0.05, 0.04 * (top - floor.lo))];
        layout.scene.zaxis.range = zr;
        if (layout.scene2) layout.scene2 = { ...layout.scene2, zaxis: { ...layout.scene2.zaxis, range: zr } };
      }
    }
    if (view !== 'surface') markEnd(layout, r.ended, xr[r.n - 1]);
    layout.meta = { says: `${labelOf(name)} along the column over time${gl ? `, rock layer ${gl}` : ''}${
      traces.length > 1 ? besideSays(bk, view === 'surface' ? 'to the right' : 'below') : ''}` };
    inLength(traces, layout, RtmColumn.at(r.model, r.model.length), 'y');
    Plotly.react(plot, traces, layout, PLOT_CONFIG);
    const bits = [`${howMany(cells, 'cell')} × ${howMany(cols.length, 'stored time')}${gl ? `, rock layer ${gl}` : ''}`];
    if (ax.pv) bits.push(`a pore volume ${fmtTime(ax.tw)}`);
    if (ax.why) bits.push(ax.why);
    if (logT && typed.said) bits.push(typed.said);
    if (Number.isFinite(lo)) {
      const [least, most] = [lo, hi].map((v) => inFigures(name, logC ? 10 ** v : v));
      bits.push(`${least} to ${most}${unit && !/^×/.test(unit) ? ` ${unit}` : ''}`);
    } else bits.push('nothing to show: every value is zero or below');
    if (logT && cols.length < r.n) {
      bits.push(`${howMany(r.n - cols.length, 'earlier point')} left off (t = 0 cannot go on a log axis)`);
    }
    if (nonPositive) bits.push(`${howMany(nonPositive, 'value')} at or below zero left blank`);
    if (floor.bad) bits.push(floorNote(floor, []));
    else if (floor.lo !== null && Number.isFinite(lo)) {
      bits.push(`the colour scale from ${floor.at.toExponential()}${unit && !/^×/.test(unit) ? ` ${unit}` : ''}${lo < floor.lo
        ? `, below it ${view === 'surface' ? 'out of the box' : 'in its colour'}${floor.own ? ': a smaller number after "from" shows more' : ''}` : ''}`);
    }
    if (u.why) bits.push(u.why);
    if (own) bits.push(ownUnitNote(u, labelOf(name), shown.why));
    if (besideSaid) bits.push(besideSaid);
    if (turns.length || besideTurns.length) bits.push(turnsNote(turns, besideTurns, r));
    $('rtmGradNote').textContent = bits.join('; ');
  }

  /**
   * The time chart's series as a table, every stored point: the time, then
   * each key picked (every species when none is) at the cell and layer shown,
   * or what crosses the end shown; and `beside`, { label, head, rows }, the same
   * of the kept run that is beside it, which has times of its own. Quantities
   * are worked out first; false where another run has come meanwhile, which is
   * said.
   */
  async function timeTable() {
    const r = state.result;
    const k = besideRun();
    const { cell, layer } = state;
    // What is ticked that this model has: a pick outlives the model it was made in.
    const here = state.picked.filter((key) => r.model.species.includes(key) || isQuantity(key));
    const names = here.length ? here : r.model.species;
    // At the cells listed in Cells, each column saying where; or at the one cell Cell chooses, or an end.
    const tc = timeCells(r);
    const face = !tc.several && isFace(cell);
    const at = face ? [cell] : tc.at;
    const besideAt = k ? at.filter((c) => !besidePlace(k, c, layer)) : [];
    for (const [run, cells] of face ? [] : [[r, at], ...(k ? [[k.r, besideAt]] : [])]) {
      const keys = names.map((n) => keyIn(run, n)).filter((key) => key && runQuantity(run, key));
      if (keys.length) await fetchQuantities(keys, cells.map((c) => modelCell(c, layer, run)), run);
    }
    if (state.result !== r) {
      setStatus('Nothing was saved: another run came while the numbers of the one before it were worked out. Save again, for the run on show.', 'warn');
      return false;
    }
    // At a cell the layer shown, at an end what crosses it.
    const through = face ? ` through ${RtmColumn.end(r.model, cell, `the ${cell} end`)}${r.model.shape.plain ? '' : `, ${r.model.shape.counted.per}`}` : '';
    /*
      In the unit shown, each concentration's header saying it; one that has
      none in it -- no formula to weigh, a pressure -- as the model has it,
      its header saying in what: mol/kgw under ACTIVITY, or the CONC_UNIT.
    */
    const u = shownUnit(r);
    const shown = names.map((n) => shownAs(r, n, u));
    // At an end what crosses it, per m2 of the water's cross-section: the unit times m per the time unit; per metre of a cylinder and of a whole sphere, times m2 and m3.
    const per = face ? ` · ${RtmColumn.unit(r.model)}/${timeUnit().symbol}` : '';
    const headOf = (n, unit, c, m = r.model) => (
      `${RtmNames.head(labelOf(n), unit && !/^×/.test(unit) ? `${unit}${per}` : unit, face ? '' : placeOf(m, c, layer))}${through}`);
    // Each key at each cell, in the order picked; on an axis not the model's own -- pore volumes, another unit -- it comes first, then the time.
    const ax = timeAxis(r);
    const times = [...(ax.fixed ? [ax.title] : []), timeUnit().clock || `time (${timeUnit().symbol})`];
    const rowsOf = (n, cols) => Array.from({ length: n }, (_, i) => cols.map((c) => (c && Number.isFinite(c[i]) ? c[i] : null)));
    const head = [...times];
    const cols = [...(ax.fixed ? [axisTimes(r, ax)] : []), r.t];
    names.forEach((n, j) => {
      const f = shown[j] && shown[j].f ? shown[j].f : 1;
      const unit = unitOf(r, n, shown[j] && shown[j].why ? ownUnit(r) : u);
      for (const c of at) {
        head.push(headOf(n, unit, c));
        const s = series(n, c, layer);
        cols.push(s && f !== 1 ? s.map((v) => v * f) : s);
      }
    });
    const rows = rowsOf(r.n, cols);
    // The kept run's: what the chart can draw of it, in the units of the chart.
    const kt = k ? besideAxis(k, ax) : null;
    const theirs = !kt ? [] : names.map((n) => [n, besideOf(k, n, u, face)]).filter(([, of]) => !of.why)
      .flatMap(([n, { key, f, unit }]) => besideAt.map((c) => ({ head: headOf(n, unit, c, k.r.model), values: Array.from(series(key, c, layer, k.r) || [], (v) => v * f) })));
    const beside = theirs.length ? { label: k.label, head: [...times, ...theirs.map((x) => x.head)],
      rows: rowsOf(k.r.n, [...(ax.fixed ? [kt] : []), besideTimes(k), ...theirs.map((x) => x.values)]) } : null;
    // In Excel, the breakthrough numbers and every species in numbers on sheets of their own where they are shown.
    const extra = [...(state.btc && btcNow ? [btcNow.half, btcNow.out] : []), ...(state.every && everyNow ? [everyNow] : [])]
      .filter((tb) => tb.rows.length);
    return { head, rows, ...(extra.length ? { extra } : {}), ...(beside ? { beside } : {}) };
  }

  /*
    WHAT THE RUN HELD AND WHAT IS SHOWN (asHeld, from the worker). Each
    point shown is its cell's water settled on its own, from the minerals
    the run has there. Where an amount the run held as it is -- a mineral,
    a gas of a bubble, a member of a solid solution -- parts from what is
    shown of it by more than the run's own arithmetic, the water shown is
    not one the run had: the one furthest past what it was allowed is named,
    with where and when the two part most, what the run held there and what
    is shown, and the cells and the time from which they part, and how many
    of the stored waters; any others by name. Nothing is said where every
    one is as the run held it.
  */
  function asHeldWords(r) {
    const off = (r.asHeld || []).filter((x) => x.off > 0).sort((a, b) => b.worst - a.worst);
    if (!off.length) return '';
    const x = off[0];
    const u = shownUnit(r);
    // A rounding error about none is none.
    const amount = (v) => (Math.abs(v) <= 1e-12 * x.peak ? 'none' : valueWords(r, x.name, v, u));
    const what = x.kind === 'gas' ? ', a gas of the bubble,' : x.kind === 'member' ? ', a member of a solid solution,' : '';
    const m = r.model;
    const stride = m.stride || 1;
    const where = cellWords(r, x.cell);
    const [lo, hi] = x.cells.map((c) => Math.floor(c / stride));
    const span = (m.fracture || 1) <= 1 ? '' : lo === hi ? ` at cell ${lo}` : ` in cells ${lo} to ${hi}`;
    const others = off.slice(1).map((o) => labelOf(o.name));
    return `What is shown of ${labelOf(x.name)}${what} is not what the run held: at ${fmtTime(x.at)}${where ? ` ${where}` : ''} `
      + `the water settled on its own holds ${amount(x.shown)} of it where the run held ${amount(x.held)}, and the two part`
      + `${span} from ${fmtTime(x.from)} on, at ${RtmLook.count(x.off)} of the stored waters.`
      + (others.length ? ` ${listOf(others)} ${others.length > 1 ? 'part' : 'parts'} from what the run held too.` : '')
      + (x.kind === 'mineral' && !x.comp ? ' MINERALS = complementarity in <SETTINGS> holds a mineral with no events.' : '');
  }

  /*
    WHAT THE RUNS A TAB MAKES HELD, AGAINST WHAT IS SHOWN of them -- a
    sweep's, the uncertainty's draws, each constant's, a fit's, the careful
    run that checks a run (unheld, from the worker): where in any of them an
    amount the run held as it is parts from what is shown of it by more than
    the run's own arithmetic, how many of the runs, and of the one furthest
    past what it was allowed which run it is (runName), the amount, when
    and where, what is shown and what the run held. '' for none. In the
    unit the table shows, the model's as compiled.
  */
  function unheldNote(x, { off = 1, of = 1, runName = '', lead = '', among = '' } = {}) {
    const r = { model: state.compiled || (state.result && state.result.model) };
    if (!x || !r.model) return '';
    const u = shownUnit(r);
    const amount = (v) => (Math.abs(v) <= 1e-12 * x.peak ? 'none' : valueWords(r, x.name, v, u));
    const p = x.place;
    const where = !p ? '' : ` at cell ${p.cell}${p.x != null ? ` (${p.round ? 'r = ' : ''}${RtmColumn.written(p.x, p.far)})` : ''}`
      + `${p.stride > 1 ? (p.layer ? `, rock ${p.layer}` : ', the fracture') : ''}`;
    const which = lead || (off === of ? `In all ${RtmLook.count(of)} runs`
      : `In ${RtmLook.count(off)} of the ${RtmLook.count(of)} runs`);
    return ` ${which} what is shown of ${labelOf(x.name)} is not what the run held${among}: `
      + `${runName ? `the most in ${runName}, ` : ''}at ${fmtTime(x.at)}${where} the water settled on its own holds `
      + `${amount(x.shown)} of it where the run held ${amount(x.held)}.`;
  }
  /** Of a reply's runs, those whose amounts part from what is shown, and the one furthest: { off, of, worst, at }. */
  function unheldRuns(runs) {
    const ok = runs.filter((r) => r.ok);
    let at = -1;
    runs.forEach((r, i) => { if (r.ok && r.unheld && (at < 0 || r.unheld.worst > runs[at].unheld.worst)) at = i; });
    return { off: ok.filter((r) => r.unheld).length, of: ok.length, worst: at >= 0 ? runs[at] : null, at };
  }

  /** The kept run of that key drawn beside the run on show from now on, or none. */
  function besideIt(key) {
    state.beside = key;
    saveState();
    drawBeside();
  }
  /** What the kept run is drawn on, drawn again. */
  function drawBeside() {
    drawRun();
    if (state.tab === 'fit') ui.drawFit();
  }

  /** The ticks are the reader's own now; none left, none are put in at the next run (tickMoving). */
  function tickedByHand() {
    state.ticked = null;
    state.unticked = !state.picked.length;
  }

  /* ---------------------------------------------------------------------
     Actions
     --------------------------------------------------------------------- */
  registerActions({
    'rtm:whole': (ev, el) => Plotly.whole(el.closest('.plot')),
    'rtm:beside': (ev, el) => besideIt(el.value),
    'rtm:redraw': () => {
      const cell = $('rtmCell').value;
      state.cell = isFace(cell) ? cell : (Number(cell) || 0);
      state.cells = $('rtmCells').value;
      state.layer = Number($('rtmLayer').value) || 0;
      // An end has no layer to pick; the cells listed in Cells have.
      $('rtmLayerWrap').hidden = !(state.compiled && state.compiled.matrix) || (isFace(state.cell) && !cellsAsked().cells.length);
      state.yFrom = $('rtmYFrom').value;
      saveState();
      drawTime();
    },
    // Where each curve is half-way and what has come out of the column, under Against time.
    'rtm:btc': (ev, el) => {
      state.btc = !!el.checked;
      saveState();
      drawTime();
    },
    'rtm:every': (ev, el) => {
      state.every = !!el.checked;
      saveState();
      drawTime();
    },
    // A species in the table ticked, or unticked, as in the list.
    'rtm:everyPick': (ev, el) => {
      const name = el.dataset.key;
      if (state.picked.includes(name)) state.picked = state.picked.filter((x) => x !== name);
      else state.picked.push(name);
      tickedByHand();
      renderSeriesList();
      saveState();
      drawTime();
    },
    'rtm:everyCopy': () => copyEvery(),
    // The run solved again more carefully and set against itself; and run again with that setting.
    'rtm:checkRun': () => { checkRun(); },
    'rtm:checkUse': () => checkUse(),
    // One time axis for Against time, Against distance and Gradient: the three selects as one.
    'rtm:timeIn': (ev, el) => {
      const before = timeAxis();
      const shownBefore = shownTime();
      // The model's own unit is no choice of its own: it follows the model.
      const v = el.value;
      state.timeIn = v === 'pv' || (SHOW_UNITS.some(([sym]) => sym === v) && v !== timeUnit().symbol) ? v : '';
      const after = timeAxis();
      const shownAfter = shownTime();
      // The same picture on the other axis: each "from" and the Times' bare numbers put on it; Composition's too.
      if (before.per !== after.per) retypeTimes(before, after);
      if (shownBefore.per !== shownAfter.per) retypeShown(shownBefore, shownAfter);
      // The panel says how long the run is, and a travel time: in the unit shown, written again.
      if (shownBefore.per !== shownAfter.per) ui.renderFacts();
      renderTimeIn();
      saveState();
      drawRun();
    },
    // Against distance at the slider's one time; play moves it on through the run.
    'rtm:profileAt': (ev, el) => profilePlayer.to(el.value),
    'rtm:profileAtDone': () => saveState(),
    'rtm:profilePlay': () => profilePlayer.play(),
    'rtm:profilePace': (ev, el) => profilePlayer.setPace(el.value),
    'rtm:profileAll': () => profilePlayer.away(),
    // One unit for every chart of concentrations and the listing: the four selects as one.
    'rtm:concUnit': (ev, el) => {
      state.concUnit = CONC_UNITS[el.value] ? el.value : '';
      renderUnits();
      saveState();
      drawRun();
    },
    'rtm:redrawGradient': (ev, el) => {
      // (Before a run the picker shows a species that nobody has chosen.)
      if (el.id === 'rtmGradSpecies' || state.gradSpecies) state.gradSpecies = $('rtmGradSpecies').value;
      state.gradLayer = Number($('rtmGradLayer').value) || 0;
      state.gradScale = $('rtmGradScale').value;
      state.gradView = $('rtmGradView').value;
      state.gradTMin = $('rtmGradTMin').value;
      state.gradCFrom = $('rtmGradCFrom').value;
      saveState();
      drawGradient();
      infoRefresh();
    },
    'rtm:redrawProfile': (ev, el) => {
      if (el.id === 'rtmProfileSpecies' || state.profileSpecies) state.profileSpecies = $('rtmProfileSpecies').value;
      const axis = $('rtmProfileAxis').value;
      // Switching what the picker means resets what it points at.
      if (axis !== state.profileAxis) { state.profileAxis = axis; state.profileLayer = 0; renderLayerPickers(); }
      else state.profileLayer = Number($('rtmProfileLayer').value) || 0;
      // Times typed: the Times again, not the slider's.
      if ($('rtmProfileTimes').value !== state.profileTimes) { profilePlayer.stop(); state.profileAt = null; }
      state.profileTimes = $('rtmProfileTimes').value;
      state.profileYFrom = $('rtmProfileYFrom').value;
      saveState();
      drawProfile();
    },
    'rtm:pick': (ev, el) => {
      const name = el.value;
      if (el.checked) { if (!state.picked.includes(name)) state.picked.push(name); }
      else state.picked = state.picked.filter((x) => x !== name);
      el.closest('.rtm-item').classList.toggle('on', el.checked);
      tickedByHand();
      saveState();
      drawTime();
    },
    'rtm:toggleGroup': (ev, el) => {
      const g = el.dataset.group;
      const open = el.getAttribute('aria-expanded') !== 'true';
      state.sections[`series:${g}`] = open;
      saveState();
      renderSeriesList();
    },
    'rtm:clearSeries': () => {
      state.picked = [];
      tickedByHand();
      renderSeriesList();
      saveState();
      drawTime();
    },
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    speciesNames, quantityList, quantityOf, isQuantity, labelOf, bareLabel, axisOf, pickerOptions, renderSeriesList,
    withUnit, inFigures, underPointer, cellPlace, asCompiled, unitOf, ownUnit, titleOf, axisTitle, rightAxis, asPrinted, printedText, setFormulas,
    isFace, series, placeOf, placeSaid, waterOf, besideSays, besideTold, besidePlace, timeCells, endedOf, markEnd, cellPart, rockPart,
    textOfRun, askedOnce, quantityPending, quantitySeries, fetchQuantities, holdKept, besideRun, besideIt, drawBeside, runHas, keyIn, runQuantity, besideTimes,
    hasBefore, keepBefore, dropBefore, renderBeside, besideNote, modelCell, measured, renderCells, cellOptions, layerOptions, renderProfileSpecies, renderGradSpecies,
    PLOT_CONFIG, PAGE_CONFIG, chartTheme, themeColors, hue, curveLine, measuredMark, barFill, markScale, colourBar, hueNumbers, boxHeight, roomOf, baseLayout, stretchOf, chartTable, CONC_UNITS, shownUnit, shownAs, renderUnits, firstChange, beginAxis, typedFrom, ONLY_START,
    drawTime, drawEvery, tickMoving, openAlong, drawRun, inLength,
    runPlayer, profilePlayer, timeTable, asHeldWords, unheldNote, unheldRuns, valueWords, checkVerdict, canCheck, checkRun, fmtTol,
  });
}(RtmUI));
