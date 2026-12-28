/* ==========================================================================
   RTM.HTML, THE PAGE: THE COMPOSITION TAB

   Where an element is, the water as PHREEQC lists it, what became of an element
   or a species over the run, where the fronts are, and the water's major ions
   as hydrochemistry draws them: Piper, Durov, Schoeller, Stiff, the salinity
   diagrams and principal components.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // rtm-ui-core.js
    $, Plotly, esc, listOf, redraw, state, TABS, CHARTS, saveState, askAboutRun, infoRefresh, setStatus, timeUnit, dataNow,
    howMany, fmtTime, fmtNumber, fit4, parseTimes, nearestIndex, shownTime, timeTitle, showT, poreTime,
    // rtm-ui-pq.js
    pq, pqDatabase, pqRequest,
    // rtm-ui-charts.js
    quantityOf, labelOf, textOfRun, askedOnce, quantityPending, quantitySeries, fetchQuantities, besideRun, runHas,
    runQuantity, besideTimes, besideNote, besideSays, markEnd, cellPlace, placeOf, placeSaid, waterOf, cellPart, rockPart, modelCell, cellOptions, layerOptions, PLOT_CONFIG,
    chartTheme, themeColors, hue, curveLine, barFill, markScale, colourBar, hueNumbers, boxHeight, roomOf, baseLayout, stretchOf, inLength, withUnit, ownUnit,
    shownUnit, shownAs, firstChange, typedFrom, ONLY_START, drawTime, runPlayer,
  } = ui;

  /* ---------------------------------------------------------------------
     Composition: where an element is, and the water's major ions as the
     Piper, Schoeller and Stiff diagrams draw them

     All of it from the stored concentrations and what each species is made
     of (compositionOf in rtm-model.js): sums, no chemistry, so nothing is
     asked of the worker.
     --------------------------------------------------------------------- */
  /** What each species is made of, as the model compiled says, or null. */
  const compositionOf = (m) => (m && m.composition) || null;
  const WHERE_LABELS = { water: 'dissolved', exchange: 'on the exchanger', surface: 'on the surface', mineral: 'mineral',
    gas: 'gas' };

  /** The elements a chart of where an element is can show: those two species or more hold, in the water or anywhere. */
  function compElements(m, scope) {
    const C = compositionOf(m);
    if (!C) return [];
    return C.elements.map((e) => ({ el: e.el, terms: scope === 'all' ? e.terms : e.terms.filter((tm) => tm[2] === 'water') }))
      .filter((e) => e.terms.length > 1);
  }

  /*
    The six poles of the water's major ions, in equivalents: Ca and Mg twice
    their totals, Na and K together, Cl, the sulfate twice its sulfur, and the
    carbonate's alkalinity, HCO3- one and CO3-2 two (compositionOf). A total
    is everything dissolved: CaHCO3+ counts in Ca and in the carbonate.
  */
  const POLES = [
    { key: 'Ca', label: 'Ca', cation: true }, { key: 'Mg', label: 'Mg', cation: true },
    { key: 'NaK', label: 'Na + K', cation: true }, { key: 'Cl', label: 'Cl' }, { key: 'SO4', label: 'SO₄' },
    { key: 'HCO3', label: 'HCO₃ + CO₃' },
  ];
  const CATIONS = POLES.filter((p) => p.cation);
  const ANIONS = POLES.filter((p) => !p.cation);

  /** Each pole of the model's water as [[species, equivalents to one of it]]. */
  function poleTerms(C) {
    const dissolved = (el, z) => ((C.elements.find((e) => e.el === el) || { terms: [] }).terms)
      .filter((tm) => tm[2] === 'water').map(([k, n]) => [k, n * z]);
    return { Ca: dissolved('Ca', 2), Mg: dissolved('Mg', 2), NaK: [...dissolved('Na', 1), ...dissolved('K', 1)],
      Cl: dissolved('Cl', 1), SO4: C.sulfate.map(([k, s]) => [k, 2 * s]), HCO3: C.carbonate.map(([k, q]) => [k, q]) };
  }

  /**
   * What the poles are counted in: meq/kgw where an activity model says the
   * concentrations are mol/kgw, else the concentrations' own unit times the
   * charge.
   */
  const poleUnit = (m) => (m && m.activity ? { scale: 1000, text: 'meq/kgw' }
    : { scale: 1, text: 'equivalents: concentration × charge' });

  /** A water's six poles at stored point i in model cell mc. */
  function waterAt(r, terms, scale, i, mc) {
    const ns = r.model.nspecies;
    const base = i * r.width + mc * ns;
    const w = {};
    for (const p of POLES) {
      let s = 0;
      for (const [k, q] of terms[p.key]) s += q * Math.max(0, r.states[base + k]);
      w[p.key] = s * scale;
    }
    return w;
  }

  /**
   * The waters <DATA> measured where the chart is looking -- a table in time
   * at its cell and layer, every table in distance -- each row with any of
   * the major ions a water: a column read by the name the model gives it,
   * tot(Ca) or Ca+2, alk(CO3) or HCO3- and CO3-2; one the table has not got
   * counts as none.
   */
  function measuredWaters(along, cell, layer, scale) {
    const r = state.result;
    const out = [];
    for (const tab of dataNow()) {
      if (tab.kind !== along) continue;
      if (along === 'time' && ((tab.cell || 0) !== cell || (tab.layer || 0) !== layer)) continue;
      const col = (row, keys, z) => {
        for (const key of keys) {
          const j = tab.columns.indexOf(key);
          if (j >= 0) return row[j + 1] === null ? 0 : row[j + 1] * z;
        }
        return 0;
      };
      if (!['tot(Ca)', 'Ca+2', 'tot(Mg)', 'Mg+2', 'tot(Na)', 'Na+', 'tot(K)', 'K+', 'tot(Cl)', 'Cl-', 'tot(SO4)', 'tot(S)',
        'SO4-2', 'alk(CO3)', 'HCO3-', 'CO3-2'].some((key) => tab.columns.includes(key))) continue;
      const at = tab.kind === 'distance' ? (tab.at !== null ? tab.at : r.t[r.n - 1]) : null;
      for (const row of tab.rows) {
        const w = {
          Ca: col(row, ['tot(Ca)', 'Ca+2'], 2), Mg: col(row, ['tot(Mg)', 'Mg+2'], 2),
          NaK: col(row, ['tot(Na)', 'Na+'], 1) + col(row, ['tot(K)', 'K+'], 1), Cl: col(row, ['tot(Cl)', 'Cl-'], 1),
          SO4: col(row, ['tot(SO4)', 'tot(S)', 'SO4-2'], 2),
          HCO3: tab.columns.includes('alk(CO3)') ? col(row, ['alk(CO3)'], 1) : col(row, ['HCO3-'], 1) + col(row, ['CO3-2'], 2),
        };
        for (const p of POLES) w[p.key] *= scale;
        if (!(CATIONS.some((p) => w[p.key] > 0) && ANIONS.some((p) => w[p.key] > 0))) continue;
        const x = along === 'distance' ? RtmColumn.at(r.model, row[0]) : null;
        out.push({ w, measured: true, t: along === 'time' ? row[0] : at, x,
          cell: along === 'time' ? (tab.cell || 0) : null,
          label: along === 'time' ? `measured, ${fmtTime(row[0])}` : `measured, ${measuredAt(r.model, row[0])}` });
      }
    }
    return out;
  }

  /** The shares of a water's cations and of its anions, each summing to one; null where either has none. */
  function poleShares(w) {
    const cs = CATIONS.reduce((s, p) => s + w[p.key], 0);
    const as = ANIONS.reduce((s, p) => s + w[p.key], 0);
    if (!(cs > 0 && as > 0)) return null;
    const f = {};
    for (const p of CATIONS) f[p.key] = w[p.key] / cs;
    for (const p of ANIONS) f[p.key] = w[p.key] / as;
    return f;
  }

  /**
   * A water's type, its hydrochemical facies, the usual way: the cation and
   * the anion that are half or more of theirs, or the two largest where none
   * is -- Ca–HCO₃, Na–Cl, Ca–Na–HCO₃–Cl.
   */
  function faciesOf(f) {
    const side = (poles) => {
      const sorted = poles.map((p) => [p.key === 'NaK' ? 'Na' : p.label.replace(' + CO₃', ''), f[p.key]]).sort((a, b) => b[1] - a[1]);
      // Half, give or take the rounding: three of six is 0.49999999999999994.
      return sorted[0][1] >= 0.5 - 1e-12 ? [sorted[0][0]] : sorted.slice(0, 2).filter(([, v]) => v > 0).map(([nm]) => nm);
    };
    return [...side(CATIONS), ...side(ANIONS)].join('–');
  }

  // The Piper diagram's geometry: triangles of side 1, the gap between them, and the diamond above.
  const PIPER_H = Math.sqrt(3) / 2;
  const PIPER_GAP = 0.2;
  /** A water's three points: in the cations' triangle, in the anions' and in the diamond. */
  function piperXY(f) {
    const H = PIPER_H;
    const g = PIPER_GAP;
    // The diamond from its lowest corner: Ca + Mg up to the left, SO4 + Cl up to the right.
    const p = f.Ca + f.Mg;
    const q = f.Cl + f.SO4;
    return {
      cat: [f.NaK + 0.5 * f.Mg, H * f.Mg],
      an: [1 + g + f.Cl + 0.5 * f.SO4, H * f.SO4],
      dia: [1 + g / 2 - 0.5 * p + 0.5 * q, g * H + H * (p + q)],
    };
  }

  /** The Piper diagram's frame and its grid every 20 %, as traces and labels. */
  function piperFrame(c) {
    const H = PIPER_H;
    const g = PIPER_GAP;
    const xs = [];
    const ys = [];
    const seg = (a, b) => { xs.push(a[0], b[0], null); ys.push(a[1], b[1], null); };
    const tri = (x0) => {
      for (const f of [0.2, 0.4, 0.6, 0.8]) {
        seg([x0 + 0.5 * f, H * f], [x0 + 1 - 0.5 * f, H * f]);
        seg([x0 + 1 - f, 0], [x0 + 0.5 * (1 - f), H * (1 - f)]);
        seg([x0 + f, 0], [x0 + f + 0.5 * (1 - f), H * (1 - f)]);
      }
    };
    tri(0);
    tri(1 + g);
    const B = [1 + g / 2, g * H];
    const at = (p, q) => [B[0] - 0.5 * p + 0.5 * q, B[1] + H * (p + q)];
    for (const f of [0.2, 0.4, 0.6, 0.8]) { seg(at(f, 0), at(f, 1)); seg(at(0, f), at(1, f)); }
    const outline = (pts) => ({ type: 'scatter', mode: 'lines', x: [...pts.map((pt) => pt[0]), pts[0][0]],
      y: [...pts.map((pt) => pt[1]), pts[0][1]], line: { color: c.text, width: 1 }, hoverinfo: 'skip', showlegend: false });
    const traces = [
      { type: 'scatter', mode: 'lines', x: xs, y: ys, line: { color: c.grid, width: 0.7 }, hoverinfo: 'skip', showlegend: false },
      outline([[0, 0], [1, 0], [0.5, H]]),
      outline([[1 + g, 0], [2 + g, 0], [1.5 + g, H]]),
      outline([at(0, 0), at(1, 0), at(1, 1), at(0, 1)]),
    ];
    const label = (x, y, text, extra = {}) => ({ x, y, xref: 'x', yref: 'y', text, showarrow: false, font: { size: 11, color: c.text },
      ...extra });
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const ul = mid(at(1, 0), at(1, 1));
    const ur = mid(at(0, 1), at(1, 1));
    const annotations = [
      // The corners at the gap read away from it, so that Na + K and HCO3 + CO3 do not run into each other.
      label(0, -0.035, 'Ca', { yanchor: 'top' }), label(1, -0.035, 'Na + K', { yanchor: 'top', xanchor: 'right' }),
      label(0.5 - 0.03, H, 'Mg', { xanchor: 'right' }),
      label(1 + g, -0.035, 'HCO₃ + CO₃', { yanchor: 'top', xanchor: 'left' }), label(2 + g, -0.035, 'Cl', { yanchor: 'top' }),
      label(1.5 + g + 0.03, H, 'SO₄', { xanchor: 'left' }),
      // Along the diamond's upper edges, each pole the way it grows.
      label(ul[0] - 0.05 * H, ul[1] + 0.025, 'SO₄ + Cl', { textangle: -60 }),
      label(ur[0] + 0.05 * H, ur[1] + 0.025, 'Ca + Mg', { textangle: 60 }),
    ];
    return { traces, annotations };
  }

  // Waters coloured by where along the column they are: cell k's place, and what the colour bar is headed, in the unit of all that
  // is along it; and what a measured one is called by, x its distance from the left-hand face.
  const colourAt = (m, k) => m.centres[k] * RtmColumn.measure(m)[0];
  const colourOf = (m) => RtmColumn.head(m, RtmColumn.measure(m)[1]);
  const measuredAt = (m, x) => RtmColumn.place(m, RtmColumn.at(m, x));

  /** What the composition chart drew, as a table for CSV and Excel, and as `file` what a file of it is of: kept as it is drawn. */
  let compTableNow = null;
  TABS.composition = { show: () => { renderComp(); drawComp(); } };
  CHARTS.composition = { plot: 'rtmChartComp', draw: () => drawComp(), note: 'rtmCompNote', name: 'composition', ofRun: true, table: () => compTableNow,
    file: () => ['composition', ...(compTableNow ? compTableNow.file : [])],
    // The water as PHREEQC lists it, as text, where one is listed.
    text: () => compTextNow };

  /**
   * The composition tab's controls, for the run or the model compiled: the pickers filled, what does not apply hidden. With
   * neither to hold them to -- a text that does not compile, or has not yet -- the choices stay, and are all the pickers hold.
   */
  function renderComp() {
    const m = (state.result && state.result.model) || state.compiled;
    const view = state.compView;
    const column = !!(m && m.transport && m.fracture > 1);
    const along = column ? state.compAlong : 'time';
    const list = m ? compElements(m, state.compIn) : [{ el: state.compElement }].filter((e) => e.el);
    if (list.length && !list.some((e) => e.el === state.compElement)) state.compElement = list[0].el;
    $('rtmCompElement').innerHTML = list.length ? list.map((e) => `<option value="${esc(e.el)}"`
      + `${e.el === state.compElement ? ' selected' : ''}>${esc(e.el)}</option>`).join('') : '<option value="">none</option>';
    $('rtmCompView').value = view;
    $('rtmCompIn').value = state.compIn;
    $('rtmCompAs').value = state.compAs;
    $('rtmCompAlong').value = along;
    document.querySelectorAll('[data-comp-for]').forEach((el) => { el.hidden = el.dataset.compFor !== view; });
    // The water as PHREEQC lists it: one cell at one time, and no picture to save.
    const listing = view === 'listing';
    // A budget: of the whole column, along the run; of an element, or of one species.
    const budget = view === 'budget';
    {
      const { els, sp } = budgetChoices(m);
      if (m && !((state.compBudgetOf.startsWith('element:') && els.includes(state.compBudgetOf.slice(8)))
        || (state.compBudgetOf.startsWith('species:') && sp.includes(state.compBudgetOf.slice(8)))
        || (state.compBudgetOf === BUDGET_ALL && els.length))) {
        state.compBudgetOf = els.length ? `element:${els[0]}` : sp.length ? `species:${sp[0]}` : '';
      }
      const opt = (v, label) => `<option value="${esc(v)}"${v === state.compBudgetOf ? ' selected' : ''}>${esc(label)}</option>`;
      $('rtmCompBudgetOf').innerHTML = !m ? opt(state.compBudgetOf, state.compBudgetOf === BUDGET_ALL ? 'every element'
        : state.compBudgetOf.replace(/^(element|species):/, '')) : (els.length ? `<optgroup label="Elements">${opt(BUDGET_ALL, 'every element')}`
        + `${els.map((e) => opt(`element:${e}`, e)).join('')}</optgroup>` : '')
        + (sp.length ? `<optgroup label="Species">${sp.map((x) => opt(`species:${x}`, x)).join('')}</optgroup>` : '');
    }
    document.querySelectorAll('[data-comp-hide]').forEach((el) => { el.hidden = el.dataset.compHide === view; });
    // By each reaction, where the model has <REACTIONS> lines: over the whole column, or at one of its cells. Where it goes,
    // of an element: from species to species over the run.
    {
      const hasLines = !!(m && (m.quantities || []).some((q) => q.group === 'reactions'));
      const every = state.compBudgetOf === BUDGET_ALL;
      const ofElement = state.compBudgetOf.startsWith('element:');
      const offered = (v) => !m || v === 'where' || (v === 'lines' && hasLines) || (v === 'flows' && ofElement);
      for (const o of $('rtmCompBudgetBy').options) {
        o.disabled = !offered(o.value);
        if (o.value === 'flows') o.textContent = ofElement ? 'where it goes' : 'where it goes, of an element';
      }
      const by = offered(state.compBudgetBy) ? state.compBudgetBy : 'where';
      const byLines = budget && by === 'lines' && !every;
      $('rtmCompBudgetBy').value = by;
      $('rtmCompBudgetByWrap').hidden = !budget || every || (!hasLines && !ofElement);
      if (m && state.compBudgetAt !== 'column' && !(state.compBudgetAt >= 0 && state.compBudgetAt < m.fracture)) state.compBudgetAt = 'column';
      $('rtmCompBudgetAt').innerHTML = `<option value="column"${state.compBudgetAt === 'column' ? ' selected' : ''}>the whole column</option>`
        + (column || (!m && state.compBudgetAt !== 'column') ? cellOptions(m, state.compBudgetAt, 'cell ') : '');
      $('rtmCompBudgetAtWrap').hidden = !(byLines && column);
    }
    // The minerals' fronts: along the whole column, through the whole run.
    const fronts = view === 'fronts';
    $('rtmCompAlongWrap').hidden = !column || listing || budget || fronts;
    if (m && !(state.compCell < m.fracture)) state.compCell = 0;
    $('rtmCompCell').innerHTML = cellOptions(m, state.compCell);
    $('rtmCompCellWrap').hidden = (along !== 'time' && !listing) || !m || m.fracture < 2 || budget || fronts;
    const nm = m && m.matrix ? m.matrix.n : 0;
    if (m && state.compLayer > nm) state.compLayer = 0;
    $('rtmCompLayer').innerHTML = layerOptions(state.compLayer);
    $('rtmCompLayerWrap').hidden = nm === 0;
    // Along the run, the times are those the water is drawn at (where an element is needs none); across the column, one time.
    $('rtmCompTimesWrap').hidden = (along === 'time' && ['where', 'ussl', 'wilcox', 'pca'].includes(view) && !listing) || budget || fronts;
    $('rtmCompPcaVars').value = state.compPcaVars;
    $('rtmCompPcaLog').checked = state.compPcaLog;
    $('rtmCompBeside').checked = state.compBeside;
    $('rtmCompTimesLabel').textContent = along === 'time' && !listing ? 'Times' : 'At';
    $('rtmCompTimes').placeholder = along === 'time' && !listing ? 'spread over the run' : 'the end of the run';
    $('rtmCompTimes').value = state.compTimes;
    // Every element at once has no time axis to draw, nor has where an element goes, over the whole run.
    $('rtmCompLogTWrap').hidden = ((along !== 'time' || view === 'schoeller' || view === 'stiff') && !budget) || listing || fronts
      || (budget && state.compBudgetOf === BUDGET_ALL)
      || (budget && state.compBudgetBy === 'flows' && state.compBudgetOf.startsWith('element:'));
    $('rtmCompTMinWrap').hidden = $('rtmCompLogTWrap').hidden;
    $('rtmCompTMin').value = state.compTMin;
    $('rtmCompTMinUnit').textContent = shownTime().sym;
  }

  /** What an axis of time here is of, and what the values of a budget are (WHAT AN AXIS IS OF, rtm-ui-charts.js). */
  const overTime = (r) => stretchOf(timeTitle(), showT(r.t[r.n - 1]), state.compTMin);
  const ofBudget = () => [state.compBudgetOf, state.compBudgetBy, state.compBudgetAt].join('|');

  function drawComp() {
    if (!Plotly.there) return;
    const plot = $('rtmChartComp');
    const empty = $('rtmCompEmpty');
    const note = $('rtmCompNote');
    const r = state.result;
    compTableNow = null;
    compTextNow = '';
    boxHeight(plot);
    $('rtmCompListing').hidden = true;
    $('rtmCompLines').hidden = true;
    const fail = (text) => {
      Plotly.purge(plot);
      plot.hidden = true;
      $('rtmCompListing').hidden = true;
      $('rtmCompLines').hidden = true;
      empty.hidden = false;
      empty.textContent = text;
      note.textContent = '';
    };
    // A Piper diagram is one whichever water is in it and however far its axes reach (rtm-view.js).
    plot.dataset.about = state.compView;
    if (!r) { fail('Run the model to see what its water is made of.'); return; }
    if (!compositionOf(r.model)) { fail('Run the model again: this run was made before the page could read what its species are made of.'); return; }
    const column = r.model.transport && r.model.fracture > 1;
    const along = column ? state.compAlong : 'time';
    const stride = r.model.stride || 1;
    const layer = Math.min(state.compLayer, stride - 1);
    const cell = Math.min(state.compCell, r.model.fracture - 1);
    // Across the column, one time: the slider's, or the first asked for, or the end of the run.
    const asked = parseTimes(state.compTimes, shownTime());
    const still = compSliding(r) && state.compAt !== null;
    const atIndex = still ? nearestIndex(r.t, state.compAt) : asked.times.length ? nearestIndex(r.t, asked.times[0]) : r.n - 1;
    renderCompPlay(r, atIndex);
    const ctx = { r, plot, along, layer, cell, asked, atIndex, column, fail, note, still };
    empty.hidden = true;
    plot.hidden = false;
    if (state.compView === 'where') drawWhere(ctx);
    else if (state.compView === 'listing') drawListing(ctx);
    else if (state.compView === 'budget') drawBudget(ctx);
    else if (state.compView === 'fronts') drawFronts(ctx);
    else if (state.compView === 'ussl') drawUssl(ctx);
    else if (state.compView === 'wilcox') drawWilcox(ctx);
    else if (state.compView === 'pca') drawPca(ctx);
    else drawWaters(ctx);
    if (still && !plot.hidden && note.textContent) note.textContent += '; on the slider, the axes over the whole run';
    // Of a "from" that is passed over, where the view has a log time axis.
    const said = $('rtmCompLogTWrap').hidden || !$('rtmCompLogT').checked ? '' : compTyped(r).said;
    if (said && !plot.hidden) note.textContent = [note.textContent, said].filter(Boolean).join('; ');
  }

  /*
    ONE TIME AT A TIME, ON THE COMPOSITION TAB: the column at the slider's
    stored point -- its waters on the diagram chosen, or an element along
    it -- and play, which moves it on through the run at the Pace chosen,
    as on Against distance. The axes hold still: the triangles and the
    diamond are still of themselves, and the rest are drawn to what every
    stored point of every cell of the run comes to -- the Schoeller's and
    the Stiff's scales, the Durov's pH and dissolved solids, the USSL's
    conductance and SAR, the Wilcox's cations, an element's amounts; the
    principal components are the whole run's waters', each time's put on
    them. Back to At draws the time At gives again, and so does typing it.
  */
  const COMP_PLAYABLE = ['where', 'piper', 'durov', 'schoeller', 'stiff', 'ussl', 'wilcox', 'pca'];
  function compSliding(r) {
    return !!(r && r.model.transport && r.model.fracture > 1 && r.n > 1) && state.compAlong === 'distance'
      && COMP_PLAYABLE.includes(state.compView);
  }
  const compPlayer = runPlayer({ at: 'compAt', pace: 'compPace', button: 'rtmCompPlay', can: (r) => compSliding(r), draw: () => drawComp() });
  // The slider's row: under a view of the column at one time, its thumb at the time drawn, At's where the slider is not in use.
  function renderCompPlay(r, atIndex) {
    const ok = compSliding(r);
    $('rtmCompPlayRow').hidden = !ok;
    if (!ok) { compPlayer.stop(); return; }
    const at = $('rtmCompAt');
    at.max = String(r.n - 1);
    at.value = String(atIndex);
    $('rtmCompAtLabel').textContent = state.compAt === null ? 'drag or play' : fmtTime(r.t[atIndex]);
    $('rtmCompPace').value = state.compPace;
    $('rtmCompAll').disabled = state.compAt === null;
    redraw($('rtmCompPlay'), [compPlayer.playing ? 'pause' : 'play']);
  }
  /*
    What every stored point of every cell of the column comes to, folded
    into one value by `step` from `start` -- an axis's least and greatest --
    kept for the run under `key`, which does not change.
  */
  const compStillCache = new Map();
  function overRun(key, r, layer, start, step) {
    if (compStillCache.has(key)) return compStillCache.get(key);
    const stride = r.model.stride || 1;
    let acc = start;
    for (let i = 0; i < r.n; i++) for (let k = 0; k < r.model.fracture; k++) acc = step(acc, i, k * stride + layer);
    if (compStillCache.size > 200) compStillCache.clear();
    compStillCache.set(key, acc);
    return acc;
  }

  /*
    THE WATER, AS PHREEQC LISTS IT: one cell at one stored point, from the
    model's own speciation, in PHREEQC's blocks and order -- the solution's
    composition, element by element; its description, the pH, pe, Eh,
    temperature, ionic strength, water's activity and charge balance as
    PHREEQC's percent error; the distribution of species, the water's own
    first, then each element, in each valence state where the model tells
    them, every species of it by its molality, activity and activity
    coefficient; the saturation indices, each phase's log IAP and log K at
    the water's temperature beside them; and the minerals, what is on an
    exchanger or a surface, and the gases. The worker works out the activity
    coefficients, the quantities and the phases' constants
    (model.listingAt); the page puts them together.
  */
  const listingCache = new Map();
  let compTextNow = '';
  async function fetchListing(r, index, mc, key) {
    if (listingCache.has(key)) return;
    listingCache.set(key, null);
    try {
      const reply = await askAboutRun(r, { type: 'listing', runKey: r.runKey, index, cell: mc }, undefined, textOfRun(r));
      listingCache.set(key, reply);
      if (state.result === r && state.compView === 'listing') drawComp();
    } catch (e) {
      listingCache.delete(key);
      setStatus(`Could not list the water: ${e.message}`, 'error');
    }
  }

  /*
    BESIDE PHREEQC: the same water given to PHREEQC as the PHREEQC tab gives
    a run's -- its element totals, the pH walked onto its [H+], its pe --
    through the database chosen there, and PHREEQC's numbers set beside the
    model's: each species' molality and log gamma, each phase's SI, the
    water's. One stored point goes to the PHREEQC worker, not the run.
  */
  const pqListingCache = new Map();
  async function fetchPqListing(r, atIndex, cell, layer, mc, key) {
    if (pqListingCache.has(key)) return;
    pqListingCache.set(key, null);
    const ns = r.model.nspecies;
    const at = atIndex * r.width;
    const run = { t: Float64Array.of(r.t[atIndex]), states: r.states.slice(at, at + r.width), n: 1, width: r.width, model: r.model,
      temps: r.temps ? r.temps.slice(atIndex * r.model.cells, (atIndex + 1) * r.model.cells) : null };
    const one = layer ? { state: Array.from(r.states.subarray(at + mc * ns, at + (mc + 1) * ns)), label: 'the water' }
      : { cell, k: 0, label: 'the water' };
    try {
      const reply = await pqRequest({ type: 'listing', database: pqDatabase(), run, options: { only: [one] },
        water: pq.fill && pq.water.trim() ? { name: 'The water', text: pq.water } : null,
        modelText: (state.ran && state.ran.text) || state.text });
      pqListingCache.set(key, reply);
    } catch (e) {
      // What PHREEQC has against the water stands; where it was stopped, broke down or did not come, it is asked again.
      pqListingCache.set(key, { error: e.message, stopped: !!e.stopped, again: !!(e.stopped || e.lost || e.missing) });
    }
    if (state.result === r && state.compView === 'listing' && state.compBeside) drawComp();
  }

  /** PHREEQC's numbers for the listing's own, by the model's names, and how far apart the two are. */
  function besidePhreeqc(p, L) {
    const asOf = new Map(L.counted.map((x) => [x.name, x.as]));
    const pqSp = new Map(L.species.map(([n, , m, lg]) => [n, [m, lg]]));
    const sp = new Map();
    const worst = { lm: [0, ''], lg: [0, ''], si: [0, ''] };
    const note = (key, d, what) => { if (Number.isFinite(d) && Math.abs(d) > Math.abs(worst[key][0])) worst[key] = [d, what]; };
    for (const [name, , mol, , lm, , lg] of p.species) {
      const v = asOf.has(name) ? pqSp.get(asOf.get(name)) : null;
      if (!v) continue;
      sp.set(name, v);
      if (mol > 0 && v[0] > 0) note('lm', lm - Math.log10(v[0]), name);
      note('lg', lg - v[1], name);
    }
    const counted = new Set(L.counted.map((x) => x.as));
    const only = L.species.filter(([n, , m]) => !counted.has(n) && n !== 'H2O' && n !== 'e-' && m > 0)
      .sort((a, b) => b[2] - a[2]).map(([n, , m, lg]) => [n, m, lg]);
    const si = new Map();
    for (const [name, s] of p.si) {
      const hit = L.phases.find(([n, page]) => n === name || page === name);
      if (!hit) continue;
      si.set(name, hit[2]);
      note('si', s - hit[2], name);
    }
    const desc = new Map([['pH', L.pH], ['pe', L.pe], ['Temperature', L.tc], ['Ionic strength', L.mu], ['Activity of water', L.aw],
      ['Percent error, 100*(Cat-|An|)/(Cat+|An|)', L.percent]].filter(([, v]) => Number.isFinite(v)));
    // What is dissolved and the database has no species for; a mineral, an exchanger or a surface is never the water's.
    const left = [...L.unmapped];
    return { db: L.database, version: L.version, sp, only, si, desc, worst, left };
  }

  /** The listing's parts, from the run and what the worker worked out: each a head and its rows, numbers as they are. */
  function listingParts(r, got, atIndex, mc) {
    const m = r.model;
    const C = compositionOf(m);
    const ns = m.nspecies;
    const base = atIndex * r.width + mc * ns;
    const conc = (k) => r.states[base + k];
    const qv = (key) => { const i = m.quantities.findIndex((x) => x.key === key); return i >= 0 ? got.values[i] : null; };
    const solutes = (m.solutes || []).map((nm) => m.species.indexOf(nm)).filter((k) => k >= 0);
    const row = (k, group) => {
      const mol = conc(k);
      const lg = got.lnG[k] / Math.LN10;
      return [m.species[k], group, mol, mol * 10 ** lg, mol > 0 ? Math.log10(mol) : null, mol > 0 ? Math.log10(mol) + lg : null, lg];
    };
    const byMolality = (a, b) => conc(b) - conc(a);
    // The water's own, made of H and O alone: H+ and OH- first, as PHREEQC lists them; H2 and O2 as H(0) and O(0).
    const madeOf = (k) => {
      const made = typeof RtmModel !== 'undefined' && RtmModel.elementsOf ? RtmModel.elementsOf(m.species[k]) : null;
      return made ? [...made] : null;
    };
    const groups = [];
    const own = [];
    const inGroups = new Set();
    for (const k of solutes) {
      const made = madeOf(k);
      if (!made || !made.every(([el]) => el === 'H' || el === 'O')) continue;
      inGroups.add(k);
      if (made.length === 1 && !/[+-]/.test(m.species[k])) {
        const [el, n] = made[0];
        groups.push({ name: `${el}(0)`, total: n * conc(k), ks: [k] });
      } else own.push(k);
    }
    // Each element dissolved, in each of its valence states where the model tells two or more of them.
    for (const e of C.elements) {
      const water = e.terms.filter((tm) => tm[2] === 'water');
      if (!water.length) continue;
      const states = [...new Set(water.map((tm) => tm[3]))];
      const split = states.length > 1 && states.every((v) => v !== null && v !== undefined);
      const parts = split ? [...states].sort((a, b) => a - b).map((v) => [`${e.el}(${Number(v.toFixed(3))})`, water.filter((tm) => tm[3] === v)])
        : [[e.el, water]];
      for (const [name, terms] of parts) {
        let total = 0;
        for (const [k, n] of terms) total += n * conc(k);
        const ks = [...new Set(terms.map((tm) => tm[0]))];
        ks.forEach((k) => inGroups.add(k));
        groups.push({ name, total, ks });
      }
    }
    groups.sort((a, b) => a.name.localeCompare(b.name, 'en'));
    const others = solutes.filter((k) => !inGroups.has(k));
    const species = [...own.sort(byMolality).map((k) => row(k, '')),
      ...groups.flatMap((g) => g.ks.sort(byMolality).map((k) => row(k, g.name))),
      ...others.sort(byMolality).map((k) => row(k, 'other'))];
    const composition = C.elements.map((e) => {
      let total = 0;
      for (const [k, n, where] of e.terms) if (where === 'water') total += n * conc(k);
      return [e.el, total];
    }).filter(([, v]) => v > 0).sort((a, b) => a[0].localeCompare(b[0], 'en'));
    // PHREEQC's words for them, and the figures it prints them to.
    const description = [
      ['pH', qv('pH'), ''], ['pe', qv('pe'), ''], ['Eh', qv('Eh'), 'V'], ['Temperature', got.tc, '°C'],
      ['Ionic strength', qv('I'), 'mol/kgw'], ['Activity of water', qv('a(H2O)'), ''], ['Carbonate alkalinity', qv('alk(CO3)'), 'eq/kgw'],
      ['Specific conductance', qv('SC'), 'µS/cm'], ['Density', qv('rho'), 'kg/L'], ['Viscosity', qv('viscos'), 'mPa s'],
      ['Percent error, 100*(Cat-|An|)/(Cat+|An|)', qv('charge'), ''],
    ].filter(([, v]) => v !== null && Number.isFinite(v));
    const si = got.phases.map((p) => [p.name, p.logIAP - p.logK, p.logIAP, p.logK]).sort((a, b) => a[0].localeCompare(b[0], 'en'));
    const siOf = new Map(si.map((x) => [x[0], x[1]]));
    const where = (kind) => [...new Set(C.elements.flatMap((e) => e.terms.filter((tm) => tm[2] === kind).map((tm) => tm[0])))];
    const minerals = where('mineral').map((k) => [m.species[k], conc(k), siOf.has(m.species[k]) ? siOf.get(m.species[k]) : null])
      .sort((a, b) => a[0].localeCompare(b[0], 'en'));
    const shareRows = (kind) => where(kind).sort(byMolality).map((k) => [m.species[k], conc(k), qv(`share(${m.species[k]})`)]);
    const gases = m.quantities.filter((x) => /^p\(/.test(x.key)).map((x) => [x.key.slice(2, -1), qv(x.key)]);
    return { species, composition, description, si, minerals, exchange: shareRows('exchange'), surface: shareRows('surface'), gases,
      groupTotals: new Map(groups.map((g) => [g.name, g.total])) };
  }

  // PHREEQC's way with a block's title: centred in a line of dashes.
  const listingBar = (title) => {
    const left = Math.floor((79 - title.length) / 2);
    return `${'-'.repeat(left)}${title}${'-'.repeat(79 - left - title.length)}`;
  };
  // As PHREEQC prints its numbers: 1.234e-05, two figures to the exponent; and fixed.
  const lsE = (v) => (v === null || !Number.isFinite(v) ? '' : v.toExponential(3).replace(/e([+-])(\d)$/, 'e$10$2'));
  const lsF = (v, d = 3) => (v === null || !Number.isFinite(v) ? '' : v.toFixed(d));
  const LISTING_FIGURES = { Temperature: 2, 'Specific conductance': 0, Density: 5, Viscosity: 4, 'Percent error, 100*(Cat-|An|)/(Cat+|An|)': 2,
    'Ionic strength': 'e', 'Carbonate alkalinity': 'e', Eh: 4 };
  const lsDesc = (label, v) => {
    const f = LISTING_FIGURES[label];
    return f === 'e' ? lsE(v) : lsF(v, f === undefined ? 3 : f);
  };

  /** The listing as PHREEQC prints it, to compare line by line. */
  function listingText(title, p) {
    const out = [title, ''];
    // In a unit chosen, a column after PHREEQC's own (listingUnit).
    const U = p.unit || null;
    out.push(listingBar('Solution composition'), '', `\t${'Elements'.padEnd(15)}${'Molality'.padStart(12)}${U ? U.head.padStart(16) : ''}`, '');
    for (const [el, v] of p.composition) out.push(`\t${el.padEnd(15)}${lsE(v).padStart(12)}${U ? lsE(U.el(el, v)).padStart(16) : ''}`);
    out.push('', listingBar('Description of solution'), '');
    const B = p.pq;
    for (const [label, v, unit] of p.description) {
      const theirs = B && B.desc.has(label) ? `${''.padStart(4)}PHREEQC ${lsDesc(label, B.desc.get(label))}` : '';
      out.push(`${`${label}${unit ? ` (${unit})` : ''}`.padStart(45)}  =  ${lsDesc(label, v).padEnd(10)}${theirs}`.trimEnd());
    }
    out.push('', listingBar('Distribution of species'), '',
      `${''.padEnd(43)}${'Log'.padStart(10)}${'Log'.padStart(10)}${'Log'.padStart(10)}`,
      `   ${'Species'.padEnd(15)}${'Molality'.padStart(12)}${'Activity'.padStart(12)}${'Molality'.padStart(10)}${'Activity'.padStart(10)}${'Gamma'.padStart(10)}`
        + (U ? U.head.padStart(16) : '')
        + (B ? `${'PHREEQC m'.padStart(12)}${'PHREEQC lg'.padStart(11)}${'d log m'.padStart(10)}` : ''), '');
    let group = null;
    for (const [sp, g, mol, a, lm, la, lg] of p.species) {
      if (g !== group) {
        group = g;
        if (g) {
          const tot = p.groupTotals.get(g);
          out.push(`${g.padEnd(14)}${tot === undefined ? '' : lsE(tot)}${U && tot !== undefined && g !== 'other' ? `  ${lsE(U.el(g, tot))}` : ''}`);
        }
      }
      const v = B ? B.sp.get(sp) : null;
      out.push(`   ${sp.padEnd(15)}${lsE(mol).padStart(12)}${lsE(a).padStart(12)}${lsF(lm).padStart(10)}${lsF(la).padStart(10)}${lsF(lg).padStart(10)}`
        + (U ? lsE(U.sp(sp, mol)).padStart(16) : '')
        + (B ? (v ? `${lsE(v[0]).padStart(12)}${lsF(v[1]).padStart(11)}${lsE(mol > 0 && v[0] > 0 ? lm - Math.log10(v[0]) : null).padStart(10)}`
          : `${'not given'.padStart(12)}`) : ''));
    }
    if (p.si.length) {
      out.push('', listingBar('Saturation indices'), '', `  ${'Phase'.padEnd(18)}${'SI'.padStart(7)}${'log IAP'.padStart(10)}${'log K'.padStart(9)}`
        + (B ? `${'PHREEQC SI'.padStart(12)}${'d SI'.padStart(10)}` : ''), '');
      for (const [ph, s, iap, k] of p.si) {
        const v = B && B.si.has(ph) ? B.si.get(ph) : null;
        out.push(`  ${ph.padEnd(18)}${lsF(s, 2).padStart(7)}${lsF(iap, 2).padStart(10)}${lsF(k, 2).padStart(9)}`
          + (B ? (v === null ? `${'none'.padStart(12)}` : `${lsF(v, 2).padStart(12)}${lsE(s - v).padStart(10)}`) : ''));
      }
    }
    if (p.minerals.length) {
      out.push('', listingBar('Minerals'), '', `  ${'Mineral'.padEnd(18)}${'Amount'.padStart(12)}${'SI'.padStart(8)}`, '');
      for (const [mn, v, s] of p.minerals) out.push(`  ${mn.padEnd(18)}${lsE(v).padStart(12)}${lsF(s, 2).padStart(8)}`);
    }
    for (const [title2, rows, third] of [['Exchange composition', p.exchange, 'Equiv. fraction'], ['Surface composition', p.surface, 'Share of sites']]) {
      if (!rows.length) continue;
      out.push('', listingBar(title2), '', `  ${'Species'.padEnd(18)}${'Amount'.padStart(12)}${third.padStart(17)}`, '');
      for (const [sp, v, sh] of rows) out.push(`  ${sp.padEnd(18)}${lsE(v).padStart(12)}${lsE(sh).padStart(17)}`);
    }
    if (p.gases.length) {
      out.push('', listingBar('Gases'), '', `  ${'Gas'.padEnd(18)}${'Pressure (atm)'.padStart(16)}`, '');
      for (const [g, v] of p.gases) out.push(`  ${g.padEnd(18)}${lsE(v).padStart(16)}`);
    }
    if (B && B.only.length) {
      out.push('', listingBar("Only in PHREEQC's speciation"), '', `   ${'Species'.padEnd(15)}${'Molality'.padStart(12)}${'Log Gamma'.padStart(11)}`, '');
      for (const [sp, m2, lg2] of B.only) out.push(`   ${sp.padEnd(15)}${lsE(m2).padStart(12)}${lsF(lg2).padStart(11)}`);
    }
    return `${out.join('\n')}\n`;
  }

  function drawListing({ r, plot, cell, layer, atIndex, fail, note }) {
    Plotly.purge(plot);
    plot.hidden = true;
    const box = $('rtmCompListing');
    const mc = modelCell(cell, layer);
    const key = `${r.runKey}|${atIndex}|${mc}`;
    const got = listingCache.get(key);
    if (!got) {
      fetchListing(r, atIndex, mc, key);
      fail(`Working out ${waterOf(r.model, cell, layer)} at ${fmtTime(r.t[atIndex])}…`);
      return;
    }
    const m = r.model;
    const p = listingParts(r, got, atIndex, mc);
    const u = shownUnit(r);
    p.unit = listingUnit(r, u);
    const U = p.unit;
    // Beside PHREEQC: its numbers once it has them, through the database the PHREEQC tab has chosen.
    let pqSaid = '';
    if (state.compBeside) {
      const db = pqDatabase();
      const key2 = `${key}|${db ? db.said : 'phreeqc.dat'}|${pq.fill && pq.water.trim() ? 'fill' : ''}`;
      const L = pqListingCache.get(key2);
      if (L && L.stopped) pqSaid = 'PHREEQC was stopped before it had worked out the same water: clear “beside PHREEQC” and tick it again to ask it once more';
      else if (L && L.error) pqSaid = `PHREEQC could not take this water: ${L.error}`;
      else if (L) {
        p.pq = besidePhreeqc(p, L);
        const w = p.pq.worst;
        pqSaid = `beside PHREEQC (${L.database}, ${L.version}): the species within ${Math.abs(w.lm[0]).toExponential(1)} in log molality`
          + `${w.lm[1] ? ` (${w.lm[1]})` : ''} and ${Math.abs(w.lg[0]).toExponential(1)} in log gamma${w.lg[1] ? ` (${w.lg[1]})` : ''}`
          + `${p.si.length ? `, the SI within ${Math.abs(w.si[0]).toExponential(1)}${w.si[1] ? ` (${w.si[1]})` : ''}` : ''}`
          + `${p.pq.left.length ? `; not given to PHREEQC, which has no such species: ${p.pq.left.join(', ')}` : ''}`;
      } else {
        fetchPqListing(r, atIndex, cell, layer, mc, key2);
        pqSaid = 'PHREEQC is working out the same water…';
      }
    }
    const B = p.pq || null;
    const title = `T${waterOf(m, cell, layer).slice(1)} at ${fmtTime(r.t[atIndex])}`;
    const td = (v, kind) => `<td>${esc(kind === 'e' ? lsE(v) : kind === '2' ? lsF(v, 2) : kind === 't' ? String(v) : lsF(v))}</td>`;
    const table = (head, rows, kinds) => `<table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>`
      + rows.map((rw) => `<tr>${rw.map((v, i) => td(v, kinds[i])).join('')}</tr>`).join('') + '</tbody></table>';
    let html = `<h4 class="rtm-listing-title">${esc(title)}</h4>`;
    html += '<h4>Solution composition</h4>' + table(['Element', 'Molality', ...(U ? [U.head] : [])],
      U ? p.composition.map(([el, v]) => [el, v, U.el(el, v)]) : p.composition, ['t', 'e', 'e']);
    html += '<h4>Description of solution</h4>' + table(['', 'Value', 'Unit', ...(B ? ['PHREEQC'] : [])],
      p.description.map(([label, v, unit]) => [label, lsDesc(label, v), unit,
        ...(B ? [B.desc.has(label) ? lsDesc(label, B.desc.get(label)) : ''] : [])]), ['t', 't', 't', 't']);
    let body = '';
    let group = null;
    for (const [sp, g, mol, a, lm, la, lg] of p.species) {
      if (g !== group) {
        group = g;
        if (g) {
          body += `<tr class="rtm-listing-group"><td>${esc(g)}</td><td>${esc(g === 'other' ? '' : lsE(p.groupTotals.get(g)))}</td>`
            + `${'<td></td>'.repeat(4)}${U ? `<td>${esc(g === 'other' ? '' : lsE(U.el(g, p.groupTotals.get(g))))}</td>` : ''}`
            + `${B ? '<td></td>'.repeat(3) : ''}</tr>`;
        }
      }
      const v = B ? B.sp.get(sp) : null;
      body += `<tr><td class="rtm-listing-sp">${esc(sp)}</td>${td(mol, 'e')}${td(a, 'e')}${td(lm)}${td(la)}${td(lg)}`
        + (U ? td(U.sp(sp, mol), 'e') : '')
        + (B ? (v ? `${td(v[0], 'e')}${td(v[1])}${td(mol > 0 && v[0] > 0 ? lm - Math.log10(v[0]) : null, 'e')}`
          : '<td>not given</td><td></td><td></td>') : '') + '</tr>';
    }
    html += '<h4>Distribution of species</h4><table><thead><tr><th>Species</th><th>Molality</th><th>Activity</th><th>Log molality</th>'
      + `<th>Log activity</th><th>Log gamma</th>${U ? `<th>${esc(U.head)}</th>` : ''}`
      + `${B ? '<th>PHREEQC molality</th><th>PHREEQC log gamma</th><th>Δ log molality</th>' : ''}`
      + `</tr></thead><tbody>${body}</tbody></table>`;
    const siRows = p.si.map(([ph, s, iap, k]) => [ph, s, iap, k, ...(B ? (B.si.has(ph) ? [B.si.get(ph), s - B.si.get(ph)] : [null, null]) : [])]);
    if (p.si.length) {
      html += '<h4>Saturation indices</h4>' + table(['Phase', 'SI', 'log IAP', 'log K', ...(B ? ['PHREEQC SI', 'Δ SI'] : [])], siRows,
        ['t', '2', '2', '2', '2', 'e']);
    }
    if (p.minerals.length) html += '<h4>Minerals</h4>' + table(['Mineral', 'Amount', 'SI'], p.minerals, ['t', 'e', '2']);
    if (p.exchange.length) html += '<h4>Exchange composition</h4>' + table(['Species', 'Amount', 'Equivalent fraction'], p.exchange, ['t', 'e', 'e']);
    if (p.surface.length) html += '<h4>Surface composition</h4>' + table(['Species', 'Amount', 'Share of its sites'], p.surface, ['t', 'e', 'e']);
    if (p.gases.length) html += '<h4>Gases</h4>' + table(['Gas', 'Partial pressure (atm)'], p.gases, ['t', 'e']);
    if (B && B.only.length) {
      html += '<h4>Only in PHREEQC\'s speciation</h4>' + table(['Species', 'Molality', 'Log gamma'], B.only, ['t', 'e', 'f']);
    }
    box.innerHTML = html;
    box.hidden = false;
    $('rtmCompEmpty').hidden = true;
    // Each number's column with where and when it is of, as every table's.
    const here = (thing, unit = '') => RtmNames.head(thing, unit, placeOf(m, cell, layer), fmtTime(r.t[atIndex]));
    const inU = U ? [here('concentration', U.head)] : [];
    const withPq = (rw) => {
      const v = B ? B.sp.get(rw[0]) : null;
      return [...rw, ...(U ? [U.sp(rw[0], rw[2])] : []),
        ...(B ? (v ? [v[0], v[1], rw[2] > 0 && v[0] > 0 ? rw[4] - Math.log10(v[0]) : null] : [null, null, null]) : [])];
    };
    compTableNow = { head: ['species', 'in', here('molality', 'mol/kgw'), ...['activity', 'log molality', 'log activity', 'log gamma'].map((what) => here(what)), ...inU,
      ...(B ? [here('molality by PHREEQC', 'mol/kgw'), here('log gamma by PHREEQC'), here('log molality, the model less PHREEQC')] : [])],
      file: ['water', cellPart(cell), rockPart(layer)],
      // For a report, which has the list as tables: what is listed, and what the headings end in, said there once.
      listed: { says: `${title}, as PHREEQC lists it`, end: here('') },
      rows: p.species.map((rw) => withPq(rw.map((v) => (v === undefined ? null : v)))),
      extra: [
        { name: 'composition', head: ['element', here('molality', 'mol/kgw'), ...inU],
          rows: U ? p.composition.map(([el, v]) => [el, v, U.el(el, v)]) : p.composition },
        { name: 'description', head: ['what', here('value'), 'unit', ...(B ? [here('value by PHREEQC')] : [])],
          rows: p.description.map(([label, v, unit]) => [label, v, unit, ...(B ? [B.desc.has(label) ? B.desc.get(label) : null] : [])]) },
        ...(p.si.length ? [{ name: 'saturation indices', head: ['phase', ...['SI', 'log IAP', 'log K',
          ...(B ? ['SI by PHREEQC', 'SI, the model less PHREEQC'] : [])].map((what) => here(what))], rows: siRows }] : []),
        ...(B && B.only.length ? [{ name: 'only in PHREEQC', head: ['species', here('molality', 'mol/kgw'), here('log gamma')], rows: B.only }] : []),
        ...(p.minerals.length ? [{ name: 'minerals', head: ['mineral', here('amount', 'mol/kgw'), here('SI')], rows: p.minerals }] : []),
        ...(p.exchange.length ? [{ name: 'exchange', head: ['species', here('amount', 'mol/kgw'), here('equivalent fraction')], rows: p.exchange }] : []),
        ...(p.surface.length ? [{ name: 'surface', head: ['species', here('amount', 'mol/kgw'), here('share of its sites')], rows: p.surface }] : []),
        ...(p.gases.length ? [{ name: 'gases', head: ['gas', here('partial pressure', 'atm')], rows: p.gases }] : []),
      ] };
    compTextNow = listingText(title, p);
    note.textContent = `${title}; ${p.species.length} lines of species, ${p.si.length} phases${U && U.none.length
      ? `; no ${U.head}: ${U.none.join(', ')}, no formula mass` : ''}${u.why ? `; ${u.why}` : ''}${pqSaid ? `; ${pqSaid}` : ''}`;
  }

  /**
   * The listing's column in the unit chosen (shownUnit), or null in the
   * model's own: { head, el(name, v), sp(name, v), none } -- an element's
   * total, or a valence state's, by the element's atomic weight, a species
   * by its formula mass; none the species that have none, blank.
   */
  function listingUnit(r, u) {
    if (!u.id) return null;
    const none = [];
    const head = u.bare ? `Molality ${u.text}` : u.text;
    const times = (v, f) => (f === null || v === null || v === undefined || !Number.isFinite(v) ? null : v * f);
    const el = (name, v) => {
      if (!u.mass) return times(v, u.scale);
      const w = RtmModel.ATOMIC_WEIGHTS[String(name).replace(/\(.*$/, '')];
      return times(v, w ? u.scale * w : null);
    };
    const sp = (name, v) => {
      const sh = shownAs(r, name, u);
      if (!(sh && sh.f)) { if (!none.includes(name)) none.push(name); return null; }
      return times(v, sh.f);
    };
    return { head, el, sp, none };
  }

  /*
    A BUDGET OVER THE RUN, of an element or of one species: what the column
    holds of it at each stored time, in the water, on an exchanger or a
    surface, in each mineral and in the rock, stacked, with what has gone
    out at the right-hand end on top; beside it, dashed, what was there at
    the start with what has come in at the left -- the gap between them what
    the reactions made of it, drawn dotted on its own. The worker weighs and
    sums it (rtmBudget); a run whose element no reaction makes or takes
    closes to the solver's tolerance and the summing over the stored points.
  */
  const budgetCache = new Map();
  /** What an amount of a budget of the whole run is in, as a heading has it: mol/kgw, and in a column mol/kgw · m, as it is counted there. */
  const amountUnit = (r) => (!r.model.transport ? ownUnit(r).text : `${ownUnit(r).text || 'concentration'} · ${RtmColumn.unit(r.model)}`);
  /**
   * What holding put in, of a budget the worker kept (rtmBudget): { put, names } -- put at each stored point since the
   * start, names the held species it was of, those it made up for most first; null where it put in nothing.
   */
  function holdingOf(got) {
    if (!got || !got.byHolding || !got.byHolding.some((v) => v !== 0)) return null;
    const by = got.heldBy || [];
    const some = by.filter((h) => h.put !== 0);
    const names = (some.length ? some : by).map((h) => labelOf(h.name));
    return { put: got.byHolding, names: listOf(names) };
  }
  /** A budget of run r, kept in budgetCache under `key` (fetchKept). */
  async function fetchBudget(r, of, key) {
    if (budgetCache.has(key)) return;
    await fetchKept(budgetCache, r, { type: 'budget', of }, key);
    // What has come out of the column, under Against time, where it is shown; else when its tab is.
    if (state.btc && state.tab === 'time') drawTime();
  }

  /*
    THE RUN'S BALANCE, EVERY ELEMENT AT ONCE: of each element the budget
    keeps (rtmBudget, one each) what the column held at the start, what came
    in and went out, what it holds at the end and what the reactions made of
    it, and how far its balance is from closing -- the most the reactions
    made of it at any stored point, as a share of the most the column held or
    was given -- the budget's own measure. Below 1e-4 it closes, to the
    solver's tolerance and the summing over the stored points; above, a
    reaction makes or takes it: a decay, a source. Drawn as a bar each, on a
    log axis.
  */
  const BUDGET_ALL = 'all:';
  function drawBudgetAll({ r, plot, fail, note }, els) {
    const keys = els.map((el) => `${r.runKey}|element|${el}`);
    const got = keys.map((key) => budgetCache.get(key));
    const coming = [];
    got.forEach((g, q) => { if (g === undefined || g === null) { coming.push(els[q]); if (g === undefined) fetchBudget(r, { kind: 'element', name: els[q] }, keys[q]); } });
    if (coming.length) { fail(`Working out the budget of every element: ${els.length - coming.length} of ${els.length}…`); return; }
    const bad = got.find((g) => g.error);
    if (bad) { fail(`A budget could not be kept: ${bad.error}`); return; }
    const last = r.n - 1;
    const rows = els.map((el, q) => {
      const g = got[q];
      // What holding put in, beside what came in: given to the column all the same.
      const hold = holdingOf(g);
      let scale = 0;
      let off = 0;
      for (let i = 0; i <= last; i++) {
        scale = Math.max(scale, Math.abs(g.total[i]), Math.abs(g.total[0] + g.cumIn[i] + (hold ? hold.put[i] : 0)));
        off = Math.max(off, Math.abs(g.byReactions[i]));
      }
      const rel = scale > 0 ? off / scale : 0;
      return { el, start: g.total[0], cin: g.cumIn[last], gone: g.cumOut[last], end: g.total[last], made: g.byReactions[last], rel,
        held: hold ? hold.put[last] : null, heldBy: hold ? hold.names : '', closes: rel < 1e-4, transport: g.transport };
    });
    const transport = rows.some((x) => x.transport);
    const anyHeld = rows.some((x) => x.held !== null);
    const c = themeColors();
    const layout = baseLayout();
    layout.hovermode = 'closest';
    layout.xaxis.type = 'log';
    layout.xaxis.title = { text: 'the most the reactions made or took of it, as a share of the most the column held or was given', font: { size: 11 } };
    layout.yaxis.type = 'category';
    layout.yaxis.autorange = 'reversed';
    layout.yaxis.automargin = true;
    boxHeight(plot, Math.max(260, 26 * rows.length + 110));
    // A balance that closes to the last digit has nothing to draw on a log axis: drawn at the floor, 1e-17.
    const floor = 1e-17;
    Plotly.react(plot, [{ type: 'bar', orientation: 'h', y: rows.map((x) => x.el), x: rows.map((x) => Math.max(x.rel, floor)),
      marker: { color: rows.map((x) => hue(x.closes ? RtmLook.ROLES.plus : RtmLook.ROLES.minus)) }, showlegend: false,
      text: rows.map((x) => (x.rel > 0 ? x.rel.toExponential(1) : '0')), textposition: 'outside', cliponaxis: false,
      hovertemplate: '%{y}: %{text}<extra></extra>' }], {
      ...layout, meta: { says: 'How far each element is off its balance over the run' },
      shapes: [{ type: 'line', xref: 'x', yref: 'paper', x0: 1e-4, x1: 1e-4, y0: 0, y1: 1, line: { color: c.text, width: 1, dash: 'dot' } }],
    }, PLOT_CONFIG);
    const num = (v) => (v === null || v === undefined || !Number.isFinite(v) ? '' : esc(v === 0 ? '0' : fit4(v)));
    const td = (v, text = num(v)) => `<td${v === null || v === undefined || !Number.isFinite(v) ? '' : ` data-v="${v}"`}>${text}</td>`;
    const box = $('rtmCompLines');
    const ends = transport ? RtmColumn.crossings(r.model, rows.map((x) => x.cin), rows.map((x) => x.gone)) : [];
    box.innerHTML = `<table><thead><tr><th>Every element</th><th>there at the start</th>${ends.map((x) => `<th>${esc(x.head)}</th>`).join('')}`
      + `<th>there at the end</th><th>made by reactions, net</th>${anyHeld ? '<th>put in by holding</th>' : ''}`
      + '<th>off its balance</th><th></th></tr></thead><tbody>'
      + rows.map((x, i) => `<tr><td>${esc(x.el)}</td>${td(x.start)}${ends.map((e) => td(e.values[i])).join('')}${td(x.end)}${td(x.made)}`
        + `${anyHeld ? td(x.held) : ''}`
        + `${td(x.rel, x.rel > 0 ? esc(x.rel.toExponential(1)) : '0')}<td>${x.closes ? 'closes' : 'made or taken by reactions'}</td></tr>`).join('')
      + '</tbody></table>'
      + `<p>Amounts ${transport ? `${esc(r.model.shape.counted.per)}, concentration × ${esc(r.model.shape.counted.times)}`
        : state.compiled && state.compiled.evaporation ? 'per kg of the water there was at the start, the water going as it evaporates'
          : 'per kg of water'}. Off its balance: the most the `
      + 'reactions made or took of it at any stored time, as a share of the most the column held or was given. Below 1e-4 the '
      + 'balance closes, to the solver\'s tolerance and the summing of the ends\' fluxes over the stored points; above, a reaction '
      + 'makes or takes it — a decay, a source.'
      + (anyHeld ? ' Put in by holding: what the reactions took of a species held, less what they made of it, made up for to keep it '
        + 'where it is, the reactions\' own part counted apart.' : '') + '</p>';
    box.hidden = false;
    const made = rows.filter((x) => !x.closes);
    const worst = rows.filter((x) => x.closes).reduce((b, x) => (b === null || x.rel > b.rel ? x : b), null);
    const heldRows = rows.filter((x) => x.held !== null && x.held !== 0);
    note.textContent = [`${rows.length} element${rows.length === 1 ? '' : 's'}`,
      worst ? `${rows.length - made.length} close, the worst ${worst.el} at ${worst.rel > 0 ? worst.rel.toExponential(1) : '0'}` : '',
      made.length ? `made or taken by reactions: ${made.map((x) => `${x.el} (${fmtNumber(x.made)})`).join(', ')}` : 'no reaction makes or takes any',
      heldRows.length ? `put in by holding: ${heldRows.map((x) => `${x.el} (${fmtNumber(x.held)}, by holding ${x.heldBy})`).join(', ')}` : '']
      .filter(Boolean).join('; ');
    compTableNow = { head: ['element', ...['there at the start', ...ends.map((x) => x.head),
      'there at the end', 'made by reactions, net', ...(anyHeld ? ['put in by holding'] : [])].map((what) => RtmNames.head(what, amountUnit(r))),
    'off its balance', 'closes'],
    file: ['budget', 'every element'],
    rows: rows.map((x, i) => [x.el, x.start, ...ends.map((e) => e.values[i]), x.end, x.made, ...(anyHeld ? [x.held] : []), x.rel,
      x.closes ? 'yes' : 'no']) };
  }

  /** What a budget can be of: every element a species holds, then every species. */
  function budgetChoices(m) {
    const C = compositionOf(m);
    const els = C ? C.elements.filter((e) => e.terms.length).map((e) => e.el) : [];
    const sp = ((m && m.species) || []).filter((nm) => nm !== 'e-');
    return { els, sp };
  }

  function drawBudget({ r, plot, fail, note }) {
    const { els, sp } = budgetChoices(r.model);
    if (state.compBudgetOf === BUDGET_ALL && els.length) { drawBudgetAll({ r, plot, fail, note }, els); return; }
    let chosen = state.compBudgetOf;
    if (!chosen || !(els.includes(chosen.replace(/^element:/, '')) && chosen.startsWith('element:')
      || sp.includes(chosen.replace(/^species:/, '')) && chosen.startsWith('species:'))) {
      chosen = els.length ? `element:${els[0]}` : `species:${sp[0]}`;
    }
    const kind = chosen.startsWith('species:') ? 'species' : 'element';
    const name = chosen.slice(kind.length + 1);
    const key = `${r.runKey}|${kind}|${name}`;
    // Where an element goes, from species to species over the run.
    if (state.compBudgetBy === 'flows' && kind === 'element') {
      drawBudgetFlows({ r, plot, fail, note }, name);
      return;
    }
    // By each reaction: each <REACTIONS> line's part of what the reactions made of it.
    if (state.compBudgetBy === 'lines' && (r.model.quantities || []).some((q) => q.group === 'reactions')) {
      drawBudgetLines({ r, plot, fail, note }, kind, name, key);
      return;
    }
    const got = budgetCache.get(key);
    if (got === undefined || got === null) {
      fetchBudget(r, { kind, name }, key);
      fail(`Working out the budget of ${name}…`);
      return;
    }
    if (got.error) { fail(`The budget of ${name} could not be kept: ${got.error}`); return; }
    const pick = compTimeIndices(r, [...got.bands.map((b) => (i) => b.values[i]), (i) => got.cumOut[i]]);
    const idx = pick.idx;
    if (!idx.length) { fail(ONLY_START); return; }
    const c = themeColors();
    const { rest } = RtmLook.ROLES;
    const numberOf = hueNumbers(got.bands.map((b) => b.name), [rest]);
    const xs = idx.map((i) => showT(r.t[i]));
    const traces = got.bands.map((b) => ({ type: 'scatter', mode: 'lines', name: b.name, x: xs, y: idx.map((i) => b.values[i]),
      stackgroup: 'held', line: { width: 0.6, color: barFill(numberOf(b.name)) } }));
    const n = r.n;
    const ends = got.transport ? endsOf(r.model, got) : [];
    // What is no longer there, in the colour of what is set aside, the two ends in two shades of it.
    const gone = ends.filter((x) => x.out);
    const greys = gone.length > 1 ? RtmLook.shades(hue(rest), gone.length, chartTheme()) : [hue(rest)];
    gone.forEach((e, q) => {
      traces.push({ type: 'scatter', mode: 'lines', name: `gone out at ${e.long}`, x: xs, y: idx.map((i) => e.out[i]),
        stackgroup: 'held', line: { width: 0.6, color: greys[q] } });
    });
    const supplied = Float64Array.from({ length: n }, (_, i) => ends.reduce((sum, e) => (e.come ? sum + e.come[i] : sum), got.total[0]));
    const from = ends.filter((x) => x.come).map((x) => x.name);
    traces.push({ type: 'scatter', mode: 'lines', name: `there at the start${from.length ? `, and come in at ${listOf(from)}` : ''}`,
      x: xs, y: idx.map((i) => supplied[i]), line: { color: c.text, dash: 'dash', width: 1.6 } });
    traces.push({ type: 'scatter', mode: 'lines', name: 'made by reactions, net', x: xs, y: idx.map((i) => got.byReactions[i]),
      line: { color: c.text, dash: 'dot', width: 1.6 } });
    // What holding put in, a species held being kept where it is whatever the reactions take or make of it.
    const hold = holdingOf(got);
    if (hold) {
      traces.push({ type: 'scatter', mode: 'lines', name: `put in by holding ${hold.names}`, x: xs, y: idx.map((i) => hold.put[i]),
        line: { color: c.text, dash: 'dashdot', width: 1.6 } });
    }
    const layout = baseLayout();
    layout.xaxis.type = pick.logT ? 'log' : 'linear';
    layout.xaxis.title = { text: timeTitle(), font: { size: 11 } };
    layout.xaxis.uirevision = overTime(r);
    layout.yaxis.title = { text: got.transport ? `amount, ${RtmColumn.per(r.model)}` : 'amount per kg of water',
      font: { size: 11 } };
    layout.yaxis.uirevision = ofBudget();
    markEnd(layout, r.ended, xs[xs.length - 1]);
    layout.meta = { says: `The budget of ${name}${kind === 'species' ? '' : ', all of it,'} over the run` };
    Plotly.react(plot, traces, layout, PLOT_CONFIG);
    // What the note says: where it is at the end, what crossed the ends, and what the reactions made of it.
    const last = n - 1;
    const fmt = (v) => fmtNumber(v);
    const where = got.bands.filter((b) => b.values[last] !== 0)
      .map((b) => `${fmt(b.values[last])} ${b.name}${got.total[last] > 0 ? ` (${(100 * b.values[last] / got.total[last]).toFixed(1)} %)` : ''}`);
    let scale = 0;
    for (let i = 0; i < n; i++) scale = Math.max(scale, Math.abs(supplied[i] + (hold ? hold.put[i] : 0)), Math.abs(got.total[i]));
    let off = 0;
    for (let i = 0; i < n; i++) off = Math.max(off, Math.abs(got.byReactions[i]));
    const rel = scale > 0 ? off / scale : 0;
    const heldPut = hold ? hold.put[last] : 0;
    note.textContent = `${name}${kind === 'species' ? '' : ', all of it'} at the end: ${where.join(', ') || 'none in the column'}`
      + `${got.transport ? `; ${listOf(RtmColumn.crossings(r.model, [got.cumIn[last]], [got.cumOut[last]]).map((e) => `${fmt(e.values[0])} ${e.head}`))}` : ''}`
      + (hold ? `; ${heldPut >= 0 ? 'put in' : 'taken out'} by holding ${hold.names}, ${fmt(Math.abs(heldPut))} by the end` : '')
      + (rel < 1e-4 ? `; no reaction makes or takes any to speak of: what is left over, at most ${off.toExponential(1)}, ${rel.toExponential(1)}`
        + ` of what was there${hold ? ', came in and was put in' : ' and came in'}, is the solver's and the summing over the stored points'`
        : `; made by reactions, net, ${fmt(got.byReactions[last])} by the end`);
    const crossed = [...ends.filter((e) => e.out).map((e) => [`gone out at ${e.long}`, e.out]), ...ends.filter((e) => e.come).map((e) => [`come in at ${e.long}`, e.come])];
    compTableNow = { head: [timeTitle(), ...[...got.bands.map((b) => b.name), ...crossed.map(([head]) => head), 'made by reactions, net',
      ...(hold ? [`put in by holding ${hold.names}`] : []), r.model.transport ? 'in the column, all of it' : 'all of it'].map((what) => RtmNames.head(`${name}, ${what}`, amountUnit(r)))],
    file: ['budget', name],
    rows: Array.from({ length: n }, (_, i) => [showT(r.t[i]), ...got.bands.map((b) => b.values[i]), ...crossed.map(([, v]) => v[i]),
      got.byReactions[i], ...(hold ? [hold.put[i]] : []), got.total[i]]) };
  }
  /**
   * What has crossed each end of the column by each stored point, net, by the way it went: [{ side, name, long, come, out }],
   * `come` what came in there and `out` what went out, a number a point, or null where nothing did. The left is there as what
   * came in, and the right as what went out, where next to nothing crossed them; a solid cylinder or sphere has no left.
   */
  function endsOf(m, got) {
    const most = [got.total, got.cumIn, got.cumOut].reduce((s, vs) => vs.reduce((a, v) => Math.max(a, Math.abs(v)), s), 0);
    const least = 1e-6 * most;
    const one = (side, inwards, usual) => {
      const into = inwards.some((v) => v > least);
      const out = inwards.some((v) => v < -least);
      const both = into && out;
      const way = (sign) => (both ? Float64Array.from(inwards, (v) => Math.max(0, sign * v)) : Float64Array.from(inwards, (v) => 0 + sign * v));
      const comes = into || (!out && usual > 0);
      const goes = out || (!into && usual < 0 && inwards.some((v) => v !== 0));
      return { side, name: RtmColumn.end(m, side, `the ${side}`), long: RtmColumn.end(m, side, `the ${side}-hand end`), come: comes ? way(1) : null, out: goes ? way(-1) : null };
    };
    return [...(RtmColumn.solid(m) ? [] : [one('left', got.cumIn, 1)]), one('right', Array.from(got.cumOut, (v) => 0 - v), -1)];
  }

  /*
    A BUDGET BY EACH REACTION: what the reactions made of it, line by line.
    Each <REACTIONS> line's rate of making it and of taking it at each
    stored point, over the whole column or in one cell -- the worker works
    each out as the derivative does (rtmLines) -- stacked, what the lines
    make above nought and what they take below, the lines that move most of
    it named and the rest together, and made less taken by every line
    dotted. Under the chart, over the run, what each line made and took, its
    rate summed over the stored points. Over the whole column, what no line
    accounts for -- what the budget counts the reactions as having made less
    what the lines did -- relation by relation where the model has relations
    (rtmRelations): each one's part, read off the balance of a species of its
    own, and what is left the summing's error.
  */
  const linesCache = new Map();
  const LINES_NAMED = 8;
  /** A reply of the worker's for run r, kept in `cache` under `key`: asked for once, and asked again with the run if it has another. */
  async function fetchKept(cache, r, message, key) {
    if (cache.has(key)) return;
    cache.set(key, null);
    try {
      cache.set(key, await askAboutRun(r, { ...message, runKey: r.runKey }, undefined, textOfRun(r)));
    } catch (e) {
      cache.set(key, { error: e.message });
    }
    if (state.result === r && state.compView === 'budget') drawComp();
  }

  function drawBudgetLines({ r, plot, fail, note }, kind, name, key) {
    const m = r.model;
    const column = !!(m.transport && m.fracture > 1);
    const stride = m.stride || 1;
    const layer = Math.min(state.compLayer, stride - 1);
    const cellAt = column && state.compBudgetAt !== 'column' && state.compBudgetAt < m.fracture ? state.compBudgetAt : null;
    const whole = cellAt === null;
    const at = whole ? 'column' : cellAt * stride + layer;
    const what = `${name}${kind === 'element' ? ', all of it' : ''}`;
    const hasRelations = (m.nequilibria || 0) > 0;
    // What the lines made and took; over the whole column the budget too, and what the relations moved.
    const want = [[linesCache, { type: 'lines', of: { kind, name }, at }, `${key}|${at}`]];
    if (whole) want.push([budgetCache, null, key]);
    if (whole && hasRelations) want.push([linesCache, { type: 'relations', of: { kind, name } }, `${key}|relations`]);
    const [got, bud, rel] = want.map(([cache, message, k]) => {
      const v = cache.get(k);
      if (v === undefined || v === null) {
        if (message) fetchKept(cache, r, message, k);
        else fetchBudget(r, { kind, name }, k);
      }
      return v;
    });
    if (want.some(([cache, , k]) => { const v = cache.get(k); return v === undefined || v === null; })) {
      fail(`Working out what each reaction made and took of ${name}…`);
      return;
    }
    if (got.error) { fail(`What each reaction made and took of ${name} could not be worked out: ${got.error}`); return; }
    if (whole && bud.error) { fail(`The budget of ${name} could not be kept: ${bud.error}`); return; }
    if (rel && rel.error) { fail(`What the relations moved of ${name} could not be worked out: ${rel.error}`); return; }
    const n = r.n;
    const last = n - 1;
    const fmt = (v) => fmtNumber(v);
    const made = whole ? bud.byReactions[last] : null;
    // What holding put in of it, over the whole column: the budget's, beside what the reactions made.
    const hold = whole ? holdingOf(bud) : null;
    const place = whole ? (m.transport ? ' over the whole column' : '')
      : placeSaid(m, cellAt, layer);
    const sym = timeUnit().symbol;
    const per = !whole ? `per kg of ${waterOf(m, cellAt, layer)}`
      : m.transport ? RtmColumn.per(m) : 'per kg of water';
    // The lines by how much of it they move over the run, made and taken together.
    const ranked = got.lines.map((l) => ({ l, made: l.madeCum[last], taken: l.takenCum[last], gross: l.madeCum[last] - l.takenCum[last] }))
      .sort((a, b) => b.gross - a.gross || a.l.index - b.l.index);
    // The relations, each with its part over the run, the most first.
    const relRows = rel && rel.determined ? rel.relations.map((x) => ({ x, part: x.part[last] }))
      .sort((a, b) => Math.abs(b.part) - Math.abs(a.part) || a.x.index - b.x.index) : [];
    if (!ranked.length && !relRows.length && !(rel && !rel.determined)) {
      fail(`No <REACTIONS> line makes or takes any ${what}${place}`
        + (whole ? `: what the budget counts the reactions as having made of it, ${fmt(made)} by the end, is the summing's error, ${
          hasRelations ? 'the relations only moving an element between its species' : 'the model having no relations'}.` : '.'));
      return;
    }
    const pick = compTimeIndices(r, ranked.slice(0, LINES_NAMED).flatMap(({ l }) => [(i) => l.made[i], (i) => l.taken[i]]));
    const idx = pick.idx;
    if (!idx.length) { fail(ONLY_START); return; }
    if (ranked.length) {
      const named = ranked.slice(0, LINES_NAMED);
      const rest = ranked.slice(LINES_NAMED);
      const c = themeColors();
      const xs = idx.map((i) => showT(r.t[i]));
      const traces = [];
      const add = (label, color, mk, tk, group) => {
        const anyMade = mk.some((v) => v > 0);
        const anyTaken = tk.some((v) => v < 0);
        if (anyMade) {
          traces.push({ type: 'scatter', mode: 'lines', name: label, legendgroup: group, x: xs, y: idx.map((i) => mk[i]),
            stackgroup: 'made', line: { width: 0.6, color } });
        }
        if (anyTaken) {
          traces.push({ type: 'scatter', mode: 'lines', name: label, legendgroup: group, showlegend: !anyMade, x: xs,
            y: idx.map((i) => tk[i]), stackgroup: 'taken', line: { width: 0.6, color } });
        }
      };
      named.forEach(({ l }, q) => add(l.name, hue(q < RtmLook.ROLES.rest ? q : q + 1), l.made, l.taken, `line${l.index}`));
      if (rest.length) {
        const mk = new Float64Array(n);
        const tk = new Float64Array(n);
        for (const { l } of rest) for (let i = 0; i < n; i++) { mk[i] += l.made[i]; tk[i] += l.taken[i]; }
        add(`the other ${rest.length} reaction${rest.length === 1 ? '' : 's'}`, hue(RtmLook.ROLES.rest), mk, tk, 'rest');
      }
      const net = new Float64Array(n);
      for (const { l } of ranked) for (let i = 0; i < n; i++) net[i] += l.made[i] + l.taken[i];
      traces.push({ type: 'scatter', mode: 'lines', name: 'made less taken, every reaction', x: xs, y: idx.map((i) => net[i]),
        line: { color: c.text, dash: 'dot', width: 1.6 } });
      const layout = baseLayout();
      layout.xaxis.type = pick.logT ? 'log' : 'linear';
      layout.xaxis.title = { text: timeTitle(), font: { size: 11 } };
      layout.xaxis.uirevision = overTime(r);
      layout.yaxis.title = { text: `made (+) and taken (−) per ${sym}<br>${per}`, font: { size: 11 } };
      layout.yaxis.uirevision = ofBudget();
      layout.margin.l = 86;
      markEnd(layout, r.ended, xs[xs.length - 1]);
      layout.meta = { says: `What each reaction makes and takes of ${name}${kind === 'species' ? '' : ', all of it,'}${
        whole ? ' over the run' : placeSaid(m, cellAt, layer)}` };
      Plotly.react(plot, traces, layout, PLOT_CONFIG);
    } else {
      fail(`No <REACTIONS> line makes or takes any ${what}${place}: what the reactions made of it, ${fmt(made)} by the end, is what the `
        + 'relations moved, in the table.');
    }
    // Over the run: what each line made and took, the lines together; over the whole column each relation's part, all of
    // them, and the summing's error -- or, where the relations cannot be told apart, what they moved together.
    const sumMade = ranked.reduce((s, x) => s + x.made, 0);
    const sumTaken = ranked.reduce((s, x) => s + x.taken, 0);
    const netLines = sumMade + sumTaken;
    const leftover = whole ? made - netLines : null;
    const relSum = relRows.reduce((s, x) => s + x.part, 0);
    const together = !!(rel && !rel.determined);
    const error = whole && !together ? leftover - relSum : null;
    const moved = sumMade - sumTaken + relRows.reduce((s, x) => s + Math.abs(x.part), 0);
    const errRel = error !== null && moved > 0 ? Math.abs(error) / moved : null;
    const errText = errRel === null ? '' : errRel < 0.01 ? errRel.toExponential(1) : RtmLook.percent(errRel);
    const share = (v, of) => (of !== 0 && v !== 0 ? v / of : null);
    const num = (v) => (v === null || v === undefined ? '' : esc(v === 0 ? '0' : fit4(v)));
    const td = (v, text = num(v)) => `<td${v === null || v === undefined ? '' : ` data-v="${v}"`}>${text}</td>`;
    const pctTd = (v) => td(v, v === null ? '' : esc(RtmLook.percent(v)));
    const blank = '<td></td>';
    const netRow = (label, v, line = '') => `<tr><td>${esc(label)}</td><td>${line}</td>${blank}${blank}${td(v)}${blank}${blank}</tr>`;
    const lineRows = ranked.map(({ l, made: mk, taken: tk }) => `<tr><td>${esc(l.name)}</td><td>${l.lines.join(', ')}</td>${td(mk)}${td(tk)}`
      + `${td(mk + tk)}${pctTd(share(mk, sumMade))}${pctTd(share(tk, sumTaken))}</tr>`).join('');
    const relHtml = relRows.length
      ? `<tr><th>Each relation, over the run</th><th>line</th>${blank}${blank}<th>net</th>${blank}${blank}</tr>`
        + relRows.map(({ x, part }) => netRow(x.name, part, x.line)).join('') + netRow('every relation', relSum) : '';
    const restIs = together ? 'what the relations moved, together, with the summing\'s error: they cannot be told apart one by one'
      : !hasRelations ? 'the summing\'s error, the model having no relations'
        : kind === 'element' && !relRows.length ? 'the summing\'s error, the relations only moving an element between its species'
          : 'the summing\'s error over the stored points, each species\' own';
    const box = $('rtmCompLines');
    box.innerHTML = `<table><thead><tr><th>Each reaction, over the run: ${esc(what)}${esc(place)}</th><th>line</th><th>made</th>`
      + '<th>taken</th><th>net</th><th>of what was made</th><th>of what was taken</th></tr></thead>'
      + `<tbody>${lineRows}<tr><td>every reaction</td>${blank}${td(sumMade)}${td(sumTaken)}${td(netLines)}${blank}${blank}</tr>`
      + (whole ? relHtml + (together ? netRow('the relations, together, with the summing\'s error', leftover) : netRow('the summing\'s error', error))
        + netRow('made by reactions, net, as the budget has it', made)
        + (hold ? netRow(`put in by holding ${hold.names}`, hold.put[last]) : '') : '')
      + '</tbody></table>'
      + `<p>Each reaction's rate of making it and of taking it summed over the stored points by the trapezoidal rule, ${esc(per)}; `
      + 'a line and one written apart that undoes it are one reaction, both lines given. '
      + (whole ? `${relRows.length ? 'Each relation\'s part is its extent, read off the balance of a species of its own, times what it '
        + 'makes of this. ' : ''}What none of them accounts for is ${restIs}.`
        + (hold ? ' A species held is kept where it is: what the reactions took of it, less what they made, was put in to keep it there, '
          + 'and each line counts what it took or made of it all the same.' : '')
        : 'At a cell the water carries it in and out besides, which only the budget of the whole column weighs.') + '</p>';
    box.hidden = false;
    const makers = ranked.filter((x) => x.made > 0);
    const takers = ranked.filter((x) => x.taken < 0);
    const topMaker = makers.length ? makers.reduce((b, x) => (x.made > b.made ? x : b)) : null;
    const topTaker = takers.length ? takers.reduce((b, x) => (x.taken < b.taken ? x : b)) : null;
    const topRel = relRows.length ? relRows[0] : null;
    note.textContent = [`${what}${place}: ${makers.length ? `made by ${makers.length} reaction${makers.length === 1 ? '' : 's'}, `
      + `${fmt(sumMade)}, the most by ${topMaker.l.name} (${RtmLook.percent(topMaker.made / sumMade)})` : 'made by no reaction'}`,
    takers.length ? `taken by ${takers.length}, ${fmt(-sumTaken)}, the most by ${topTaker.l.name} `
      + `(${RtmLook.percent(topTaker.taken / sumTaken)})` : 'taken by none',
    topRel ? `the relations ${relSum >= 0 ? 'made' : 'took'} ${fmt(Math.abs(relSum))} net, ${relRows.length} of them, the most by `
      + `${topRel.x.name} (${fmt(topRel.part)})` : '',
    whole ? (together ? `what no line accounts for, ${fmt(leftover)}, is what the relations moved together: they cannot be told apart`
      : `the summing's error ${fmt(error)}, ${errText} of what was made and taken`) : '',
    hold ? `${hold.put[last] >= 0 ? 'put in' : 'taken out'} by holding ${hold.names}, ${fmt(Math.abs(hold.put[last]))}` : '']
      .filter(Boolean).join('; ');
    // Saved: each line's rates and its sum at every stored point, each relation's part; in Excel, the table on a sheet of its own.
    // In a cell an amount is to each kilogram of its water, over the whole column as a budget's.
    const unit = whole ? amountUnit(r) : ownUnit(r).text;
    const at0 = whole ? '' : placeOf(m, cellAt, layer);
    const rate = (what) => RtmNames.head(`${name} ${what}`, unit ? `${unit}/${sym}` : `per ${sym}`, at0);
    const net = (what) => RtmNames.head(`${name}, net since the start, ${what}`, unit, at0);
    const head = [timeTitle()];
    for (const { l } of ranked) {
      const who = `${l.name}, line${l.lines.length > 1 ? 's' : ''} ${l.lines.join(' and ')}`;
      head.push(rate(`made by ${who}`), rate(`taken by ${who}`), net(`by ${who}`));
    }
    head.push(net('by every reaction'));
    if (whole) {
      for (const { x } of relRows) head.push(net(`by ${x.name}, line ${x.line}`));
      if (relRows.length) head.push(net('by every relation'));
      head.push(net(together ? "by the relations, together, with the summing's error" : "the summing's error"), net('by reactions, as the budget has it'));
      if (hold) head.push(net(`put in by holding ${hold.names}`));
    }
    compTableNow = {
      head,
      file: ['budget', name, 'by reaction', ...(whole ? [] : [cellPart(cellAt), rockPart(layer)])],
      rows: Array.from({ length: n }, (_, i) => {
        const row = [showT(r.t[i])];
        let all = 0;
        for (const { l } of ranked) { row.push(l.made[i], l.taken[i], l.madeCum[i] + l.takenCum[i]); all += l.madeCum[i] + l.takenCum[i]; }
        row.push(all);
        if (whole) {
          let rs = 0;
          for (const { x } of relRows) { row.push(x.part[i]); rs += x.part[i]; }
          if (relRows.length) row.push(rs);
          row.push(bud.byReactions[i] - all - rs, bud.byReactions[i]);
          if (hold) row.push(hold.put[i]);
        }
        return row;
      }),
      extra: [{ name: 'over the run', head: ['reaction or relation', 'line', ...['made', 'taken', 'net'].map((what) => RtmNames.head(`${name} ${what}`, unit, at0)),
        'share of what was made', 'share of what was taken'],
        rows: [...ranked.map(({ l, made: mk, taken: tk }) => [l.name, l.lines.join(', '), mk, tk, mk + tk, share(mk, sumMade), share(tk, sumTaken)]),
          ['every reaction', null, sumMade, sumTaken, netLines, null, null],
          ...(whole ? [...relRows.map(({ x, part }) => [x.name, String(x.line), null, null, part, null, null]),
            ...(relRows.length ? [['every relation', null, null, null, relSum, null, null]] : []),
            [together ? "the relations, together, with the summing's error" : "the summing's error", null, null, null, together ? leftover : error, null, null],
            ['made by reactions, net, as the budget has it', null, null, null, made, null, null],
            ...(hold ? [[`put in by holding ${hold.names}`, null, null, null, hold.put[last], null, null]] : [])] : [])] }],
    };
  }

  /*
    WHERE AN ELEMENT GOES over the run, over the whole column: a flow
    diagram of its species and the ends of its account -- what holding put
    in or took out, what came in and went out at the ends, what reactions
    made from nowhere or lost, what was drawn from what was there at the
    start and what built up by the end -- each band as wide as what went
    from one to the other, net (rtmFlows). Hovering on a band names the
    lines that carried it, and those that carried some of it back. Under the
    chart the same as a table, every flow, and the bands under 1e-4 of the
    largest, which the chart leaves out, said. Asked for once a run and an
    element, kept with the run itself.
  */
  const flowsAsked = new WeakMap();
  const FLOWS_SHOWN = 1e-4;
  function flowsOf(r, name) {
    return askedOnce(flowsAsked, r, name, { type: 'flows', of: { kind: 'element', name } },
      () => { if (state.result === r && state.compView === 'budget') drawComp(); });
  }

  function drawBudgetFlows({ r, plot, fail, note }, name) {
    const got = flowsOf(r, name);
    if (!got) { fail(`Working out where ${name} goes…`); return; }
    if (got.error) { fail(`Where ${name} goes could not be worked out: ${got.error}`); return; }
    if (!got.links.length) { fail(`Nothing moves any ${name} over the run: it stays in the species it starts in.`); return; }
    const m = r.model;
    const held = got.held.map(labelOf);
    const heldNames = listOf(held);
    const ENDS = {
      '#heldIn': `put in by holding ${heldNames}`, '#heldOut': `taken out by holding ${heldNames}`,
      '#inLeft': `came in at ${RtmColumn.end(m, 'left', 'the left')}`, '#outLeft': `went out at ${RtmColumn.end(m, 'left', 'the left')}`,
      '#inRight': `came in at ${RtmColumn.end(m, 'right', 'the right')}`, '#outRight': `went out at ${RtmColumn.end(m, 'right', 'the right')}`,
      '#made': 'made by reactions', '#lost': 'lost by reactions',
      '#drawn': 'drawn from what was there at the start', '#builtUp': 'built up over the run',
    };
    const label = (key) => ENDS[key] || labelOf(key);
    const top = got.links[0].value;
    const shown = got.links.filter((x) => x.value >= FLOWS_SHOWN * top);
    const keys = [...new Set(shown.flatMap((x) => [x.from, x.to]))];
    const kindOf = new Map(got.nodes.map((x) => [x.key, x.kind]));
    const { plus, minus, source, rest } = RtmLook.ROLES;
    const colorOf = (key) => hue(key === '#lost' ? minus : kindOf.get(key) === 'source' ? source : kindOf.get(key) === 'sink' ? rest : plus);
    const fmt = (v) => fmtNumber(v);
    const linesText = (list) => list.slice(0, 3).map(([line, nm, amt]) => (line === null ? `${nm}, ${fmt(amt)}`
      : `${nm} (line${String(line).includes(',') ? 's' : ''} ${line}), ${fmt(amt)}`)).join('; ') + (list.length > 3 ? `; and ${list.length - 3} more` : '');
    const hover = (x) => [x.by.length ? `by ${esc(linesText(x.by))}` : '', x.back.length ? `back by ${esc(linesText(x.back))}` : '']
      .filter(Boolean).join('<br>');
    const c = themeColors();
    const layout = baseLayout();
    boxHeight(plot, Math.max(360, 30 * keys.length + 80));
    layout.margin = { l: 10, r: 10, t: 10, b: 10 };
    Plotly.react(plot, [{
      type: 'sankey', orientation: 'h', arrangement: 'snap', valueformat: '.4~g',
      node: { label: keys.map(label), color: keys.map(colorOf), pad: 16, thickness: 14, line: { width: 0 },
        hovertemplate: '%{label}<extra></extra>' },
      link: { source: shown.map((x) => keys.indexOf(x.from)), target: shown.map((x) => keys.indexOf(x.to)), value: shown.map((x) => x.value),
        color: shown.map((x) => (x.to === '#lost' ? RtmLook.tint(hue(minus), 0.45) : x.from === '#heldIn' ? RtmLook.tint(hue(source), 0.35)
          : RtmLook.tint(hue(rest), 0.32))),
        customdata: shown.map(hover), hovertemplate: '%{source.label} → %{target.label}: %{value}<br>%{customdata}<extra></extra>' },
    }], { ...layout, font: { ...layout.font, color: c.text }, meta: { says: `Where ${name} goes over the run` } }, PLOT_CONFIG);
    const per = m.transport ? RtmColumn.per(m) : 'per kg of water';
    const lost = got.links.filter((x) => x.to === '#lost').reduce((s, x) => s + x.value, 0);
    const made = got.links.filter((x) => x.from === '#made').reduce((s, x) => s + x.value, 0);
    const putIn = got.links.filter((x) => x.from === '#heldIn').reduce((s, x) => s + x.value, 0);
    const biggest = got.links.find((x) => kindOf.get(x.from) === 'species' && kindOf.get(x.to) === 'species');
    const hidden = got.links.length - shown.length;
    note.textContent = [`${name}, all of it, over the run${m.transport ? ' and the whole column' : ''}: ${got.links.length} `
      + `flow${got.links.length === 1 ? '' : 's'}`,
    putIn ? `put in by holding ${heldNames}, ${fmt(putIn)}` : '',
    biggest ? `the most from one species to another, ${labelOf(biggest.from)} to ${labelOf(biggest.to)}, ${fmt(biggest.value)}` : '',
    lost ? `lost by reactions, ${fmt(lost)}` : '', made ? `made by reactions, ${fmt(made)}` : '',
    hidden ? `${hidden} under ${FLOWS_SHOWN} of the largest, in the table only` : ''].filter(Boolean).join('; ');
    const num = (v) => esc(v === 0 ? '0' : fit4(v));
    const rows = got.links.map((x) => `<tr><td>${esc(label(x.from))}</td><td>${esc(label(x.to))}</td><td data-v="${x.value}">${num(x.value)}</td>`
      + `<td>${esc(linesText(x.by))}</td><td>${esc(linesText(x.back))}</td></tr>`).join('');
    const box = $('rtmCompLines');
    box.innerHTML = `<table><thead><tr><th>Where ${esc(name)} goes, over the run: from</th><th>to</th><th>net</th><th>carried by</th>`
      + `<th>carried back by</th></tr></thead><tbody>${rows}</tbody></table>`
      + `<p>Amounts ${esc(per)}, net over the run. What each <code>&lt;REACTIONS&gt;</code> line took of ${esc(name)}'s species is sent to `
      + 'what it gave, in proportion; what it took and gave nowhere is lost by reactions, and what it gave from nowhere made. Beside them, '
      + 'what holding put in or took out, what came in or went out at the ends, what the relations moved, together, and what each species '
      + 'built up by the end or was drawn from what was there at the start. A pair of species both ways is set against itself: a reaction '
      + 'and its reverse can move far more than ever stays, and the table names both. A line with a coefficient on more than one species '
      + 'of it is shared out among them in proportion, which is a reading of the line, not something the run itself says.</p>';
    box.hidden = false;
    compTableNow = { head: ['from', 'to', RtmNames.head(`${name}, net over the run`, amountUnit(r)), 'carried by', 'carried back by'], file: ['where', name, 'goes'],
      rows: got.links.map((x) => [label(x.from), label(x.to), x.value, linesText(x.by), linesText(x.back)]) };
  }

  /*
    WHERE THE MINERALS' FRONTS ARE: along the column, from the inlet, at each
    stored time. A mineral the column holds at the start: how far the column
    has been cleared of it, each cell counting its volume -- in a plane its
    width -- times the share of its first amount gone: for a sharp front from
    the inlet where the front is, the front cell's share placing it inside the
    cell, and for a spread one the middle of the spread. A mineral it holds none of at the
    start: the zone it has formed in, its edges the first and the last cell
    from the inlet holding any -- more than a millionth of its most -- at
    their centres. Each front's speed is the slope of its place against time
    over the second half of the run, by least squares at 200 even times, its
    place read between the stored points either side; set against the
    water's own speed, the column's length over the time it takes the water
    to cross it -- or, where the water does not go at one speed all along, in
    a cylinder, a sphere or through layers of another porosity, the water
    behind the front against the water that has come in. Even times, not the
    stored points: the solver stores where
    it steps, and a run that crept through its last fifth stored nine tenths
    of its points there, the slope of that fifth alone -- a halite front at
    0.104 of the water's speed where it moves at 0.111.
  */
  function drawFronts({ r, plot, layer, fail, note }) {
    const m = r.model;
    if (!(m.transport && m.fracture > 1)) { fail('A front moves along a column: this run is not one.'); return; }
    const C = compositionOf(m);
    const ks = [...new Set(C.elements.flatMap((e) => e.terms.filter((tm) => tm[2] === 'mineral').map((tm) => tm[0])))];
    if (!ks.length) { fail('The model has no mineral: there is no front to follow.'); return; }
    const nf = m.fracture;
    const stride = m.stride || 1;
    const ns = m.nspecies;
    const n = r.n;
    const L = m.length;
    const leftward = !!(m.settings && m.settings.ADVECTION && m.settings.VELOCITY < 0);
    const order = Array.from({ length: nf }, (_, j) => (leftward ? nf - 1 - j : j));
    const [first, end] = [RtmColumn.at(m, 0), RtmColumn.at(m, L)];
    const fromInlet = (x) => (leftward ? end - x : x - first);
    // Distances from the inlet, in the unit of those along the column.
    const unit = RtmColumn.unitTo(L);
    const written = (x) => RtmColumn.written(x, L);
    const at = (i, cell, k) => r.states[i * r.width + (cell * stride + layer) * ns + k];
    const sym = timeUnit().symbol;
    const lines = [];
    const events = [];
    for (const k of ks) {
      const name = m.species[k];
      let most = 0;
      for (let i = 0; i < n; i++) for (const cell of order) most = Math.max(most, at(i, cell, k));
      if (!(most > 0)) continue;
      const start = order.map((cell) => at(0, cell, k));
      if (start.some((v) => v > 0)) {
        const pos = new Float64Array(n);
        for (let i = 0; i < n; i++) {
          let s = 0;
          order.forEach((cell, j) => { if (start[j] > 0) s += m.shape.volume[cell] * Math.max(0, 1 - at(i, cell, k) / start[j]); });
          pos[i] = RtmColumn.cleared(m, s, leftward);
        }
        if (pos[n - 1] > 0) lines.push({ name, label: `${name}, cleared to`, pos, dash: 'solid' });
        const inlet = Array.from({ length: n }, (_, i) => i).find((i) => start[0] > 0 && !(at(i, order[0], k) > 0));
        if (inlet !== undefined) events.push([`${name} gone at the inlet`, r.t[inlet]]);
        const all = Array.from({ length: n }, (_, i) => i).find((i) => order.every((cell) => !(at(i, cell, k) > 0)));
        if (all !== undefined) events.push([`${name} gone from the column`, r.t[all]]);
      } else {
        const up = new Float64Array(n).fill(NaN);
        const down = new Float64Array(n).fill(NaN);
        let formed = -1;
        for (let i = 0; i < n; i++) {
          let a = -1;
          let b = -1;
          order.forEach((cell, j) => { if (at(i, cell, k) > 1e-6 * most) { if (a < 0) a = j; b = j; } });
          if (a < 0) continue;
          if (formed < 0) { formed = i; events.push([`${name} first formed, ${written(fromInlet(m.centres[order[a]]))} from the inlet`, r.t[i]]); }
          up[i] = fromInlet(m.centres[order[a]]);
          down[i] = fromInlet(m.centres[order[b]]);
        }
        lines.push({ name, label: `${name}, formed from`, pos: up, dash: 'dash' }, { name, label: `${name}, formed to`, pos: down, dash: 'dot' });
      }
    }
    if (!lines.length) { fail('No mineral moved: none dissolved where it was, and none formed where it was not.'); return; }
    // Each front's speed over the second half of the run, at even times, and the water's.
    const half = r.t[n - 1] / 2;
    const speed = (pos) => {
      let cnt = 0; let sx = 0; let sy = 0; let sxx = 0; let sxy = 0;
      // Counted from its first place, so that a front that stands has a speed of 0 and not of what rounding leaves.
      let from = NaN;
      const K = 200;
      let i = 0;
      for (let q = 0; q <= K; q++) {
        const t = half + (q / K) * (r.t[n - 1] - half);
        while (i < n - 2 && r.t[i + 1] < t) i++;
        // Its place at t, between the stored points either side; where either has none, no place.
        const t0 = r.t[i];
        const t1 = r.t[Math.min(i + 1, n - 1)];
        const p0 = pos[i];
        const p1 = pos[Math.min(i + 1, n - 1)];
        if (!Number.isFinite(p0) || !Number.isFinite(p1)) continue;
        const y = t1 > t0 ? p0 + ((Math.min(Math.max(t, t0), t1) - t0) / (t1 - t0)) * (p1 - p0) : p1;
        if (Number.isNaN(from)) from = y;
        cnt++; sx += t; sy += y - from; sxx += t * t; sxy += t * (y - from);
      }
      const d = cnt * sxx - sx * sx;
      return cnt > 1 && d > 0 ? (cnt * sxy - sx * sy) / d : null;
    };
    const water = poreTime(r) > 0 ? L / poreTime(r) : null;
    // The share of the column's water a front has behind it, where the water's speed is not the same all along.
    const behind = (pos) => Float64Array.from(pos, (d) => (Number.isFinite(d) ? RtmColumn.crossed(m, leftward ? end - d : first + d, leftward) : NaN));
    const rows = lines.map((x) => {
      const v = speed(x.pos);
      return { ...x, end: x.pos[n - 1], v, share: v === null || !water ? null : m.shape.plain ? v / water : speed(behind(x.pos)) * poreTime(r) };
    });
    const numberOf = hueNumbers(rows.map((x) => x.name));
    const tShown = shownTime();
    const xs = Array.from(r.t, (t) => t * tShown.per);
    const traces = rows.map((x) => ({ type: 'scatter', mode: 'lines', name: x.label, x: xs, y: Array.from(x.pos, (v) => (Number.isFinite(v) ? v : null)),
      line: { color: hue(numberOf(x.name)), width: 1.8, dash: x.dash }, connectgaps: false }));
    const layout = baseLayout();
    layout.xaxis.title = { text: timeTitle(), font: { size: 11 } };
    layout.xaxis.uirevision = overTime(r);
    layout.yaxis.title = { text: `distance from the inlet (m)${stride > 1 && layer ? `, rock layer ${layer}` : ''}`, font: { size: 11 } };
    layout.yaxis.uirevision = stretchOf('distance', L);
    layout.yaxis.range = [0, L];
    // Where the material changes, a thin line across, as far from the inlet as the fronts are drawn.
    const turns = RtmColumn.changes(m).map(fromInlet).sort((a, b) => a - b);
    layout.shapes = RtmColumn.lines(turns, themeColors().text, { across: true });
    markEnd(layout, r.ended, xs[n - 1]);
    // One front is named as well: its line does not say of which mineral it is.
    layout.showlegend = true;
    const of = [...new Set(rows.map((x) => x.name))];
    layout.meta = { says: `The front${of.length > 1 ? 's' : ''} of ${listOf(of)} along the column against time${layer ? `, rock layer ${layer}` : ''}` };
    inLength(traces, layout, L, 'y');
    Plotly.react(plot, traces, layout, PLOT_CONFIG);
    // What a file of it has, in metres; on the page its speeds are in the unit of the chart.
    const speeds = { name: 'speeds', head: ['front', 'at the end (m)', `speed (m/${sym})`, "of the water's speed"],
      rows: rows.map((x) => [x.label, x.end, x.v, x.share]), lengths: [1, 2] };
    const num = (v) => (v === null || v === undefined || !Number.isFinite(v) ? '' : esc(v === 0 ? '0' : fit4(v)));
    const td = (v, text = num(v)) => `<td${v === null || v === undefined || !Number.isFinite(v) ? '' : ` data-v="${v}"`}>${text}</td>`;
    const box = $('rtmCompLines');
    const shown = RtmColumn.tabled(speeds, unit);
    box.innerHTML = `<table><thead><tr><th>Each front, from the inlet</th>${shown.head.slice(1).map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>`
      + shown.rows.map(([label, ...own]) => `<tr><td>${esc(label)}</td>${own.map((v) => td(v)).join('')}</tr>`).join('') + '</tbody></table>'
      + (events.length ? `<table><thead><tr><th>When</th><th>${esc(timeTitle())}</th></tr></thead><tbody>${events.sort((a, b) => a[1] - b[1])
        .map(([what, t]) => `<tr><td>${esc(what)}</td>${td(t * tShown.per)}</tr>`).join('')}</tbody></table>` : '')
      + `<p>A mineral the column holds at the start: ${RtmColumn.round(m) ? 'how far the column is cleared of it, each cell its volume'
        : 'the length of column cleared of it, each cell its width'} times the share of `
      + `its first amount gone. One it holds none of: the first and the last cell holding any. A speed is over the second half, at even times, `
      + `of the run${water ? `; the water's, ${esc(`${fmtNumber(water * unit[0])} ${unit[1]}/${sym}`)}, the column's length over the time it takes the water to cross it${
        m.shape.plain ? '' : ', which it does not do at one speed: a front\'s share of it is the water behind the front against the water that has come in'}` : ''}.</p>`;
    box.hidden = false;
    const lead = rows.filter((x) => x.v !== null).sort((a, b) => Math.abs(b.v) - Math.abs(a.v))[0];
    note.textContent = [`${rows.length} front${rows.length === 1 ? '' : 's'} over ${written(L)}`,
      lead ? `the fastest ${lead.label} ${written(lead.end)} by the end, at ${fit4(lead.v * unit[0])} ${unit[1]}/${sym}`
        + `${lead.share !== null ? `, ${fit4(lead.share)} of the water's speed` : ''}` : '',
      RtmColumn.lined(turns, m, turns, true)]
      .filter(Boolean).join('; ');
    compTableNow = {
      head: [timeTitle(), ...rows.map((x) => `${x.label} (m)`)],
      file: ['fronts', rockPart(layer)],
      rows: Array.from({ length: n }, (_, i) => [r.t[i] * tShown.per, ...rows.map((x) => (Number.isFinite(x.pos[i]) ? x.pos[i] : null))]),
      lengths: rows.map((_, j) => j + 1),
      extra: [speeds,
      ...(events.length ? [{ name: 'when', head: ['what', timeTitle()], rows: events.map(([what, t]) => [what, t * tShown.per]) }] : [])],
    };
  }

  /** What the water of a cell is made of, along the run: each species that holds an element, as a function of the stored point. */
  function waterCurves(r, mc) {
    const C = compositionOf(r.model);
    const held = new Set((C ? C.elements : []).flatMap((e) => e.terms.filter((tm) => tm[2] === 'water').map((tm) => tm[0])));
    return [...held].map((k) => (i) => r.states[i * r.width + mc * r.model.nspecies + k]);
  }

  /** The "from" of run r here, typed in the unit times are shown in (typedFrom). */
  const compTyped = (r) => typedFrom(state.compTMin, showT(r.t[r.n - 1]), shownTime());

  /**
   * Where a log time axis starts here, in the model's unit: the "from" as typed; left blank, before what is drawn begins to
   * move (firstChange) -- `curves`, each a function of the stored point, or, where a chart gives none, the water of the cell
   * drawn.
   */
  function compFrom(curves) {
    const r = state.result;
    if (!r || !$('rtmCompLogT').checked) return 0;
    const { from } = compTyped(r);
    if (from !== null) return from / shownTime().per;
    const cell = Math.min(state.compCell, r.model.fracture - 1);
    return firstChange(r.t, curves || waterCurves(r, modelCell(cell, Math.min(state.compLayer, (r.model.stride || 1) - 1))));
  }

  /** The stored points along the run a chart in time draws: after "from" on a log axis (compFrom). */
  function compTimeIndices(r, curves) {
    const logT = $('rtmCompLogT').checked;
    const tmin = compFrom(curves);
    const out = [];
    for (let i = 0; i < r.n; i++) if (!logT || (r.t[i] > 0 && r.t[i] >= tmin)) out.push(i);
    return { idx: out, logT };
  }

  /**
   * Where an element is: each species with any of it, as its share of all
   * there is in the water or the whole cell, stacked, or as its amount --
   * along the run at one cell, or along the column at one time. A species
   * that never comes to 1 % is drawn with the others like it, as one band.
   */
  function drawWhere({ r, plot, along, layer, cell, atIndex, fail, note, still }) {
    const list = compElements(r.model, state.compIn);
    if (!list.length) {
      fail(state.compIn === 'water' ? 'No element is dissolved in two species or more here: try the whole cell.'
        : 'No element is in two species or more here.');
      return;
    }
    const E = list.find((e) => e.el === state.compElement) || list[0];
    const ns = r.model.nspecies;
    const stride = r.model.stride || 1;
    const names = r.model.species;
    let xs;
    let valueAt;
    let idx = null;
    if (along === 'time') {
      const mc = modelCell(cell, layer);
      const pick = compTimeIndices(r, E.terms.map(([k]) => (i) => r.states[i * r.width + mc * ns + k]));
      idx = pick.idx;
      if (!idx.length) { fail(ONLY_START); return; }
      xs = idx.map((i) => showT(r.t[i]));
      valueAt = (j, k) => r.states[idx[j] * r.width + mc * ns + k];
    } else {
      xs = RtmColumn.along(r.model);
      valueAt = (j, k) => r.states[atIndex * r.width + (j * stride + layer) * ns + k];
    }
    const npts = xs.length;
    const bands = E.terms.map(([k, n, where]) => ({ key: names[k], name: where === 'water' ? names[k] : `${names[k]}, ${WHERE_LABELS[where]}`,
      y: Float64Array.from({ length: npts }, (_, j) => n * Math.max(0, valueAt(j, k))) }));
    const total = new Float64Array(npts);
    for (const b of bands) for (let j = 0; j < npts; j++) total[j] += b.y[j];
    for (const b of bands) {
      let most = 0;
      let sum = 0;
      for (let j = 0; j < npts; j++) {
        const f = total[j] > 0 ? b.y[j] / total[j] : 0;
        most = Math.max(most, f);
        sum += f;
      }
      b.most = most;
      b.mean = sum / npts;
    }
    /*
      On the slider, which species are bands of their own, and in what order, by the whole run -- each one's largest and
      mean share over every stored point of every cell -- so that the bands and their colours stay from one time to the
      next; and amounts on an axis to the most the run holds anywhere.
    */
    const sliding = still && along !== 'time';
    let runTop = 0;
    if (sliding) {
      const run = overRun(`${r.runKey}|where|${E.el}|${state.compIn}|${layer}`, r, layer,
        { most: new Float64Array(E.terms.length), sum: new Float64Array(E.terms.length), n: 0, top: 0 }, (a, i, mc) => {
          const v = E.terms.map(([k, n]) => n * Math.max(0, r.states[i * r.width + mc * ns + k]));
          let tot = 0;
          for (const x of v) tot += x;
          if (tot > 0) v.forEach((x, q) => { const f = x / tot; if (f > a.most[q]) a.most[q] = f; a.sum[q] += f; });
          a.n++;
          if (tot > a.top) a.top = tot;
          return a;
        });
      bands.forEach((b, q) => { b.most = run.most[q]; b.mean = run.sum[q] / Math.max(1, run.n); });
      runTop = run.top;
    }
    // The largest at the bottom; a species never 1 % of the total, with the rest like it.
    bands.sort((a, b) => b.mean - a.mean);
    const kept = bands.filter((b) => b.most >= 0.01);
    const small = bands.filter((b) => b.most < 0.01);
    if (small.length) {
      const y = new Float64Array(npts);
      for (const b of small) for (let j = 0; j < npts; j++) y[j] += b.y[j];
      kept.push({ ...(small.length === 1 ? { key: small[0].key, name: small[0].name } : { name: `${small.length} more, each under 1 %` }), y, rest: small });
    }
    const percent = state.compAs === 'percent';
    const unit = ownUnit(r).text;
    const shown = kept.map((b) => Array.from(b.y, (v, j) => (percent ? (total[j] > 0 ? (100 * v) / total[j] : null) : v)));
    // Each species its own colour; those drawn as one band, that of all the rest.
    const { rest } = RtmLook.ROLES;
    const numberOf = hueNumbers(kept.filter((b) => b.key).map((b) => b.key), [rest]);
    const traces = kept.map((b, q) => ({
      type: 'scatter', mode: 'lines', name: b.name, x: xs, y: shown[q], stackgroup: 'one',
      line: { width: 0.6, color: b.key ? barFill(numberOf(b.key)) : hue(rest) },
      hovertemplate: `${esc(b.name)}: %{y:${RtmLook.FIGURES.amount}}${percent ? ' %' : unit ? ` ${unit}` : ''}<extra></extra>`,
    }));
    const layout = baseLayout();
    const where = state.compIn === 'water' ? 'dissolved' : 'in the cell';
    layout.xaxis.type = along === 'time' && $('rtmCompLogT').checked ? 'log' : 'linear';
    layout.xaxis.title = { text: along === 'time' ? timeTitle() : RtmColumn.title(r.model),
      font: { size: 11 } };
    layout.xaxis.uirevision = along === 'time' ? overTime(r) : stretchOf(RtmColumn.title(r.model), xs[npts - 1]);
    layout.yaxis.title = { text: percent ? `share of the ${E.el} ${where} (%)`
      : withUnit(`${E.el} ${where}`, unit || 'concentration × count'),
      font: { size: 11 } };
    if (percent) layout.yaxis.range = [0, 100];
    else if (sliding && runTop > 0) layout.yaxis.range = [0, 1.05 * runTop];
    // Where the material changes along the column, a thin line.
    const turns = along === 'time' ? [] : RtmColumn.changes(r.model);
    layout.shapes = RtmColumn.lines(turns, themeColors().text);
    if (along === 'time') markEnd(layout, r.ended, xs[npts - 1]);
    layout.meta = { says: `What holds the ${E.el} ${where}${along === 'time' ? `, against time${placeSaid(r.model, cell, layer)}`
      : ` along the column${layer ? `, rock layer ${layer},` : ''} at ${fmtTime(r.t[atIndex])}`}` };
    if (along !== 'time') inLength(traces, layout, RtmColumn.at(r.model, r.model.length));
    Plotly.react(plot, traces, layout, PLOT_CONFIG);
    // Each species at the cell, or at the time; what it holds of the element, or its share of that.
    const [place, when] = along === 'time' ? [placeOf(r.model, cell, layer), ''] : [layer ? `rock layer ${layer}` : '', fmtTime(r.t[atIndex])];
    const headOf = (thing, inWhat) => RtmNames.head(thing, inWhat, place, when);
    compTableNow = { head: [along === 'time' ? timeTitle() : RtmColumn.title(r.model),
      ...kept.map((b) => headOf(percent ? `${b.name}, share of the ${E.el} ${where}` : `${E.el} in ${b.name}`, percent ? '%' : unit)), headOf(`${E.el} ${where}, all of it`, unit)],
      rows: xs.map((x, j) => [x, ...shown.map((col) => col[j]), total[j]]), ...(along === 'time' ? {} : { lengths: [0] }),
      file: [E.el, along === 'time' ? cellPart(cell) : 'column', rockPart(layer)] };
    const bits = [along === 'time' ? [placeOf(r.model, cell, layer), howMany(npts, 'stored point')].filter(Boolean).join(', ')
      : `${howMany(npts, 'cell')} at ${fmtTime(r.t[atIndex])}${layer ? `, rock layer ${layer}` : ''}`,
    `${E.terms.length} species hold ${E.el} ${where}`];
    if (small.length > 1) bits.push(`${small.length} never come to 1 %, drawn as one band`);
    if (turns.length) bits.push(RtmColumn.lined(turns, r.model));
    const bk = besideRun();
    if (bk) bits.push(besideNote(bk, 'bands that stack take no second run; the other views draw it'));
    if (along === 'distance' && !sliding && state.compTimes.trim() && Math.abs(r.t[atIndex] - parseTimes(state.compTimes, shownTime()).times[0])
      > 0.01 * Math.abs(r.t[atIndex] || 1)) bits.push('the nearest stored time');
    note.textContent = bits.join('; ');
  }

  /*
    The kept run's waters for the waters drawn: on a Piper diagram its own
    path -- every stored point at the cell, or every cell at its time
    nearest -- and on the Schoeller and Stiff diagrams, beside each water,
    the kept run's at the same cell at its time nearest, or at the same cell
    of the column; null where it has none there. Its own species make its
    poles; Schoeller and Stiff need its unit to be this run's.
  */
  function besideWaters({ r, view, along, layer, cell, atIndex, drawable }) {
    const k = besideRun();
    if (!k) return {};
    const kr = k.r;
    const km = kr.model;
    const C = compositionOf(km);
    const unit = poleUnit(km);
    const why = !C ? 'it was made before the page could read what its species are made of'
      : !['piper', 'durov'].includes(view) && unit.text !== poleUnit(r.model).text ? `its ions are in ${unit.text}, these in ${poleUnit(r.model).text}`
        : along === 'time' && !(cell < (km.fracture || 1)) ? `it has ${km.fracture || 1} cells`
          : along !== 'time' && !(km.transport && km.fracture > 1) ? 'it was a batch'
            : layer > 0 && !(layer < (km.stride || 1)) ? 'it has no rock matrix' : '';
    if (why) return { said: besideNote(k, why) };
    const terms = poleTerms(C);
    const kStride = km.stride || 1;
    const kt = besideTimes(k);
    const at = (i, mc, label, extra) => ({ w: waterAt(kr, terms, unit.scale, i, mc), label, i, mc, ...extra });
    let waters;
    if (along === 'time') {
      const mc = modelCell(cell, layer, kr);
      if (view === 'piper' || view === 'durov') {
        const logT = $('rtmCompLogT').checked;
        const tmin = compFrom();
        const idx = [];
        for (let i = 0; i < kr.n; i++) if (!logT || (kt[i] > 0 && kt[i] >= tmin)) idx.push(i);
        const step = Math.max(1, Math.ceil(idx.length / 300));
        waters = idx.filter((_, j) => j % step === 0 || j === idx.length - 1).map((i) => at(i, mc, fmtTime(kt[i])));
      } else {
        waters = drawable.map((wt) => (wt.t > kt[kr.n - 1] * 1.000001 ? null : at(nearestIndex(kt, wt.t), mc, fmtTime(wt.t))));
      }
    } else {
      const j = nearestIndex(kt, r.t[atIndex]);
      const cells = view === 'piper' || view === 'durov' ? Array.from({ length: km.fracture }, (_, c) => c) : drawable.map((wt) => wt.cell);
      waters = cells.map((c) => (c < km.fracture ? at(j, c * kStride + layer, cellPlace(km, c)) : null));
    }
    const drawn = waters.filter(Boolean).length;
    return { waters, label: k.label, said: drawn ? besideNote(k) : besideNote(k, 'none of its waters is at these times or cells') };
  }

  /** Which waters a diagram draws, for its note: those of one cell along the run -- of a batch, the water --, or of the column at one time. */
  const drawnWhere = (r, along, cell, layer, atIndex) => (along === 'time' ? placeOf(r.model, cell, layer) || 'the water'
    : `the column at ${fmtTime(r.t[atIndex])}${layer ? `, rock layer ${layer}` : ''}`);

  /** What a file of a diagram of waters is of: which diagram, and the cell, or the column. */
  const watersFile = (kind, along, cell, layer) => [kind, along === 'time' ? cellPart(cell) : 'column', rockPart(layer)];

  /** What a diagram of waters shows, in words: "A Piper diagram of the water of cell 19 (0.195 m) over the run". */
  const watersSaid = (kind, r, along, cell, layer, atIndex, bk) => ({ says: `${kind} of ${along === 'time' ? `${waterOf(r.model, cell, layer)} over the run`
    : `the waters of ${drawnWhere(r, along, cell, layer, atIndex)}`}${besideSays(bk)}` });

  /**
   * When the first water of a path through the run was there, for its caption: at the start, as a path is drawn from before
   * the water begins to move; from a later "from" that is typed, its time t.
   */
  const pathFrom = (r, t) => (compTyped(r).from === null || t <= r.t[Math.min(2, r.n - 1)] ? 'the start' : fmtTime(t));

  /**
   * The water's major ions, from the model and from <DATA>: as a Piper
   * diagram, a path through the run or along the column; as a Schoeller
   * diagram, a line per water; or as Stiff diagrams, one per water.
   */
  function drawWaters({ r, plot, along, layer, cell, asked, atIndex, fail, note, still }) {
    const C = compositionOf(r.model);
    const terms = poleTerms(C);
    const unit = poleUnit(r.model);
    const missing = POLES.filter((p) => !terms[p.key].length).map((p) => p.label);
    if (missing.length === POLES.length) { fail('The model has none of the major ions: Ca, Mg, Na, K, Cl, sulfate or carbonate.'); return; }
    const stride = r.model.stride || 1;
    const view = state.compView;
    const c = themeColors();
    const waters = [];
    let colorTitle = '';
    if (along === 'time') {
      const mc = modelCell(cell, layer);
      if (view === 'piper' || view === 'durov') {
        // The path through the run: every stored point after "from", a few hundred at most.
        const { idx, logT } = compTimeIndices(r);
        const step = Math.max(1, Math.ceil(idx.length / 300));
        const take = idx.filter((_, j) => j % step === 0 || j === idx.length - 1);
        for (const i of take) {
          waters.push({ w: waterAt(r, terms, unit.scale, i, mc), t: r.t[i], cell, label: fmtTime(r.t[i]),
            color: logT ? Math.log10(showT(r.t[i])) : showT(r.t[i]), i, mc });
        }
        colorTitle = logT ? `log₁₀ ${timeTitle()}` : timeTitle();
      } else {
        // The times asked for, or six spread over the run.
        const picks = asked.times.length ? [...new Set(asked.times.map((tt) => nearestIndex(r.t, tt)))]
          : [...new Set(Array.from({ length: 6 }, (_, k) => Math.round(((k + 1) / 6) * (r.n - 1))))];
        if (!asked.times.length && r.t[0] === 0) picks.unshift(0);
        for (const i of [...new Set(picks)]) waters.push({ w: waterAt(r, terms, unit.scale, i, mc), t: r.t[i], cell, label: fmtTime(r.t[i]), i, mc });
      }
    } else {
      const nf = r.model.fracture;
      const cells = view === 'piper' || view === 'durov' ? Array.from({ length: nf }, (_, k) => k)
        : [...new Set(Array.from({ length: Math.min(6, nf) }, (_, k) => Math.round((k * (nf - 1)) / Math.max(1, Math.min(6, nf) - 1))))];
      for (const k of cells) {
        waters.push({ w: waterAt(r, terms, unit.scale, atIndex, k * stride + layer), t: r.t[atIndex], cell: k,
          x: r.model.centres[k], label: cellPlace(r.model, k), color: colourAt(r.model, k),
          i: atIndex, mc: k * stride + layer });
      }
      colorTitle = colourOf(r.model);
    }
    const measuredHere = measuredWaters(along, cell, layer, unit.scale);
    const all = [...waters, ...measuredHere];
    for (const wt of all) { wt.f = poleShares(wt.w); }
    const drawable = waters.filter((wt) => wt.f);
    if (!drawable.length) { fail('No water here has both cations and anions among the major ions to draw.'); return; }
    const kept = besideWaters({ r, view, along, layer, cell, atIndex, drawable });
    if (kept.waters) for (const wt of kept.waters) if (wt) wt.f = poleShares(wt.w);
    let durovSaid = '';
    if (view === 'durov') {
      // The pH of each water, as the worker works it out, and the solids dissolved in it; the kept run's from its own.
      const runs = [[r, drawable], ...(kept.waters ? [[besideRun().r, kept.waters.filter(Boolean)]] : [])];
      for (const [run, ws] of runs) {
        if (!runHas(run, 'pH')) continue;
        const cells = [...new Set(ws.map((wt) => wt.mc))];
        if (cells.some((mc) => quantityPending('pH', mc, run))) {
          fetchQuantities(['pH'], cells, run);
          if (run === r) { fail('Working out the pH…'); return; }
        }
      }
      for (const [run, ws] of runs) {
        for (const wt of ws) {
          const ph = runHas(run, 'pH') ? quantitySeries('pH', wt.mc, run) : null;
          wt.ph = ph ? ph[wt.i] : null;
          wt.tds = tdsAt(run, wt.i, wt.mc);
        }
      }
      const T = tdsTerms(r);
      if (!runHas(r, 'pH')) durovSaid = 'no pH: the model has no H+';
      if (!T) durovSaid = [durovSaid, 'no TDS: the concentrations are not mol/kgw, which an ACTIVITY makes them'].filter(Boolean).join('; ');
      else if (T.without.length) durovSaid = [durovSaid, `the TDS leaves out ${T.without.join(', ')}, which have no formula`].filter(Boolean).join('; ');
    }
    /*
      On the slider, the axes over the whole run: the ions' least and greatest, and the Durov's pH and dissolved solids, at
      every stored point of every cell, the kept run's beside it too -- a pH still to be worked out is left for the next
      drawing rather than kept short.
    */
    let axes = null;
    if (still && along !== 'time') {
      axes = { lo: Infinity, hi: -Infinity, phLo: Infinity, phHi: -Infinity, tds: 0 };
      const bk = kept.waters ? besideRun() : null;
      const runs = [[r, terms, unit.scale]];
      if (bk && compositionOf(bk.r.model)) runs.push([bk.r, poleTerms(compositionOf(bk.r.model)), poleUnit(bk.r.model).scale]);
      for (const [run, tms, sc] of runs) {
        const ions = overRun(`${run.runKey}|ions|${layer}|${sc}`, run, layer, { lo: Infinity, hi: -Infinity }, (a, i, mc) => {
          const w = waterAt(run, tms, sc, i, mc);
          for (const p of POLES) {
            const v = w[p.key];
            if (v > 0) { if (v < a.lo) a.lo = v; if (v > a.hi) a.hi = v; }
          }
          return a;
        });
        axes.lo = Math.min(axes.lo, ions.lo);
        axes.hi = Math.max(axes.hi, ions.hi);
        if (view !== 'durov') continue;
        const rs = run.model.stride || 1;
        const all = Array.from({ length: run.model.fracture }, (_, k) => k * rs + layer);
        if (runHas(run, 'pH') && all.some((mc) => quantityPending('pH', mc, run))) continue;
        const d = overRun(`${run.runKey}|durov|${layer}`, run, layer, { phLo: Infinity, phHi: -Infinity, tds: 0 }, (a, i, mc) => {
          const ph = runHas(run, 'pH') ? quantitySeries('pH', mc, run) : null;
          if (ph && Number.isFinite(ph[i])) { a.phLo = Math.min(a.phLo, ph[i]); a.phHi = Math.max(a.phHi, ph[i]); }
          const tds = tdsAt(run, i, mc);
          if (Number.isFinite(tds)) a.tds = Math.max(a.tds, tds);
          return a;
        });
        axes.phLo = Math.min(axes.phLo, d.phLo);
        axes.phHi = Math.max(axes.phHi, d.phHi);
        axes.tds = Math.max(axes.tds, d.tds);
      }
    }
    const xHead = [timeTitle(), 'cell', RtmColumn.head(r.model)];
    compTableNow = {
      head: ['water', ...xHead, ...POLES.map((p) => `${p.label} (${unit.text})`), ...POLES.map((p) => `${p.label} (% of the ${p.cation ? 'cations' : 'anions'})`), 'type',
        ...(view === 'durov' ? ['pH', 'TDS (mg/kgw)'] : [])],
      rows: all.map((wt) => [wt.measured ? wt.label : `model, ${wt.label}`, showT(wt.t), wt.cell, wt.x !== undefined ? wt.x : null,
        ...POLES.map((p) => wt.w[p.key]), ...POLES.map((p) => (wt.f ? 100 * wt.f[p.key] : null)), wt.f ? faciesOf(wt.f) : null,
        ...(view === 'durov' ? [Number.isFinite(wt.ph) ? wt.ph : null, Number.isFinite(wt.tds) ? wt.tds : null] : [])]),
      file: watersFile(view, along, cell, layer), lengths: [3],
    };
    const where = drawnWhere(r, along, cell, layer, atIndex);
    const meta = watersSaid({ piper: 'A Piper diagram', durov: 'A Durov diagram', schoeller: 'A Schoeller diagram', stiff: 'Stiff diagrams' }[view],
      r, along, cell, layer, atIndex, (kept.waters || []).some(Boolean) ? besideRun() : null);
    const bits = [];
    if (view === 'piper' || view === 'durov') {
      if (view === 'durov') drawDurov(plot, drawable, measuredHere.filter((wt) => wt.f), colorTitle, c, kept, axes, meta);
      else drawPiper(plot, drawable, measuredHere.filter((wt) => wt.f), colorTitle, c, kept, meta);
      const first = drawable[0];
      const last = drawable[drawable.length - 1];
      bits.push(along === 'time'
        ? `${where}: ${faciesOf(first.f)} at ${pathFrom(r, first.t)}`
          + `${drawable.length > 1 ? `, ${faciesOf(last.f)} at ${fmtTime(last.t)}` : ''}`
        : `${where}: ${faciesOf(first.f)} in cell ${first.cell}${drawable.length > 1 ? `, ${faciesOf(last.f)} in cell ${last.cell}` : ''}`);
    } else if (view === 'schoeller') {
      drawSchoeller(plot, drawable, measuredHere.filter((wt) => wt.f), unit, c, kept, axes, meta);
      bits.push(`${where}: ${drawable.length} water${drawable.length === 1 ? '' : 's'}`);
    } else {
      drawStiff(plot, drawable, measuredHere.filter((wt) => wt.f), unit, c, kept, axes, meta);
      bits.push(`${where}: ${drawable.length} water${drawable.length === 1 ? '' : 's'}`);
    }
    if (measuredHere.length) bits.push(`${measuredHere.length} measured`);
    if (kept.said) bits.push(kept.said);
    if (durovSaid) bits.push(durovSaid);
    if (missing.length) bits.push(`the model has no ${missing.join(', ')}`);
    if (asked.bad.length) bits.push(`could not read ${asked.bad.join(', ')}`);
    note.textContent = bits.join('; ');
  }

  /*
    A Composition chart's points of the kept run: along the run at the cell,
    every stored point after "from", a few hundred at most, or along the
    column at its stored time nearest -- each pointAt(kr, i, mc) of it, or
    null. The quantities it reads (needs) are asked of the worker first,
    where they are still to come.
  */
  function besidePoints({ r, along, layer, cell, atIndex }, { needs = [], why: own = '', pointAt }) {
    const k = besideRun();
    if (!k) return {};
    const kr = k.r;
    const km = kr.model;
    const lack = needs.filter((key) => !runHas(kr, key));
    const why = own || (lack.length ? `it has no ${lack.map(labelOf).join(' or ')}`
      : along === 'time' && !(cell < (km.fracture || 1)) ? `it has ${km.fracture || 1} cells`
        : along !== 'time' && !(km.transport && km.fracture > 1) ? 'it was a batch'
          : layer > 0 && !(layer < (km.stride || 1)) ? 'it has no rock matrix' : '');
    if (why) return { said: besideNote(k, why) };
    const kStride = km.stride || 1;
    const cells = along === 'time' ? [modelCell(cell, layer, kr)] : Array.from({ length: km.fracture }, (_, c) => c * kStride + layer);
    const qk = needs.filter((key) => runQuantity(kr, key));
    if (cells.some((mc) => qk.some((key) => quantityPending(key, mc, kr)))) {
      fetchQuantities(qk, cells, kr);
      return { said: `working out ${qk.map(labelOf).join(', ')} for ${RtmBeside.called(k)}…` };
    }
    const kt = besideTimes(k);
    const pts = [];
    if (along === 'time') {
      const logT = $('rtmCompLogT').checked;
      const tmin = compFrom();
      const idx = [];
      for (let i = 0; i < kr.n; i++) if (!logT || (kt[i] > 0 && kt[i] >= tmin)) idx.push(i);
      const step = Math.max(1, Math.ceil(idx.length / 300));
      for (const i of idx.filter((_, j) => j % step === 0 || j === idx.length - 1)) {
        const pt = pointAt(kr, i, cells[0]);
        if (pt) pts.push({ ...pt, label: fmtTime(kt[i]), t: kt[i], cell });
      }
    } else {
      const j = nearestIndex(kt, r.t[atIndex]);
      cells.forEach((mc, c) => {
        const pt = pointAt(kr, j, mc);
        if (pt) pts.push({ ...pt, label: cellPlace(km, c), t: kt[j], cell: c, x: RtmColumn.along(km, r.model)[c] });
      });
    }
    return { pts, label: k.label, said: pts.length ? besideNote(k) : besideNote(k, 'none of its waters has these') };
  }

  /** The kept run's points as a dashed path of open diamonds. */
  const besideTrace = (kept, x, y, text, c, extra = {}) => ({ type: 'scatter', mode: kept.pts.length > 1 ? 'lines+markers' : 'markers',
    name: kept.label, x, y, line: { color: c.text, width: 1, dash: 'dash' },
    marker: { size: 7, symbol: 'diamond-open', color: c.text, line: { width: 1.4 } }, text, hovertemplate: '%{text}<extra></extra>', ...extra });

  /*
    THE USSL DIAGRAM of irrigation water (Richards 1954, USDA Handbook 60;
    Wilcox 1955, USDA Circular 969, fig. 2): the specific conductance across,
    on a log scale, its salinity classes split at 250, 750 and 2,250 uS/cm,
    and the sodium adsorption ratio up, its sodium classes split by lines that
    fall with the conductance -- SAR = a - b log10 EC, through 10, 18 and 26 at
    100 uS/cm; S1/S2 and S2/S3 through SAR 9 at 168 and 2,250 uS/cm, as the
    Circular's own example has them.
  */
  const USSL_C = [250, 750, 2250];
  const USSL_S = [[18.87, 4.44], [31.31, 6.66], [43.75, 8.87]];
  /** A water's class, C1-S1 to C4-S4, from its conductance, uS/cm, and its SAR. */
  function usslClass(sc, sar) {
    const c = 1 + USSL_C.filter((x) => sc >= x).length;
    const lg = Math.log10(sc);
    const s = 1 + USSL_S.filter(([a, b]) => sar >= a - b * lg).length;
    return `C${c}-S${s}`;
  }

  /**
   * The waters on a USSL diagram: the run's at the cell, every stored point
   * after "from", or along the column at one time, each its conductance and
   * its SAR as the model works them out (the quantities SC and SAR), and
   * what <DATA> measured there -- an SC column and a SAR one, or the SAR from
   * Na, Ca and Mg as the model names them.
   */
  function drawUssl({ r, plot, along, layer, cell, atIndex, fail, note, still }) {
    const keys = ['SC', 'SAR'];
    const lack = keys.filter((k) => !quantityOf(k));
    if (lack.length) {
      fail(lack.includes('SC') ? 'A USSL diagram needs the water\'s specific conductance, which a model has with <CONDUCTANCE>: a water '
        + 'from PHREEQC whose database gives -dw has it.' : 'A USSL diagram needs the sodium adsorption ratio, and the model has no '
        + 'Na, or no Ca and Mg.');
      return;
    }
    const stride = r.model.stride || 1;
    const cells = along === 'time' ? [modelCell(cell, layer)] : Array.from({ length: r.model.fracture }, (_, k) => k * stride + layer);
    const pending = cells.filter((mc) => keys.some((k) => quantityPending(k, mc)));
    if (pending.length) {
      fetchQuantities(keys, cells);
      fail('Working out the conductance and the SAR…');
      return;
    }
    const pts = [];
    let colorTitle;
    if (along === 'time') {
      const mc = cells[0];
      const sc = quantitySeries('SC', mc);
      const sar = quantitySeries('SAR', mc);
      const { idx, logT } = compTimeIndices(r);
      const step = Math.max(1, Math.ceil(idx.length / 300));
      for (const i of idx.filter((_, j) => j % step === 0 || j === idx.length - 1)) {
        if (sc && sar && sc[i] > 0 && Number.isFinite(sar[i])) {
          pts.push({ sc: sc[i], sar: sar[i], color: logT ? Math.log10(showT(r.t[i])) : showT(r.t[i]), label: fmtTime(r.t[i]), t: r.t[i], cell });
        }
      }
      colorTitle = logT ? `log₁₀ ${timeTitle()}` : timeTitle();
    } else {
      cells.forEach((mc, k) => {
        const sc = quantitySeries('SC', mc);
        const sar = quantitySeries('SAR', mc);
        if (sc && sar && sc[atIndex] > 0 && Number.isFinite(sar[atIndex])) {
          pts.push({ sc: sc[atIndex], sar: sar[atIndex], color: colourAt(r.model, k), label: cellPlace(r.model, k), t: r.t[atIndex], cell: k,
            x: r.model.centres[k] });
        }
      });
      colorTitle = colourOf(r.model);
    }
    if (!pts.length) { fail('No water here has a conductance and a SAR to draw.'); return; }
    // What <DATA> measured: SC, and SAR or Na, Ca and Mg by the model's names for them, in mol/kgw.
    const data = dataNow();
    const measuredPts = [];
    for (const tab of data) {
      if (tab.kind !== along || !tab.columns.includes('SC')) continue;
      if (along === 'time' && ((tab.cell || 0) !== cell || (tab.layer || 0) !== layer)) continue;
      const col = (row, names) => {
        for (const nm of names) { const j = tab.columns.indexOf(nm); if (j >= 0 && row[j + 1] !== null) return row[j + 1]; }
        return null;
      };
      for (const row of tab.rows) {
        const sc = col(row, ['SC']);
        let sar = col(row, ['SAR']);
        if (sar === null) {
          const na = col(row, ['tot(Na)', 'Na+']);
          const camg = (col(row, ['tot(Ca)', 'Ca+2']) || 0) + (col(row, ['tot(Mg)', 'Mg+2']) || 0);
          sar = na !== null && camg > 0 ? (1000 * na) / Math.sqrt(1000 * camg) : null;
        }
        if (sc > 0 && sar !== null) {
          measuredPts.push({ sc, sar, label: along === 'time' ? `measured, ${fmtTime(row[0])}` : `measured, ${measuredAt(r.model, row[0])}` });
        }
      }
    }
    // The kept run beside it: its own conductance and SAR.
    const kept = besidePoints({ r, along, layer, cell, atIndex }, { needs: ['SC', 'SAR'], pointAt: (kr, i, mc) => {
      const sc = (quantitySeries('SC', mc, kr) || [])[i];
      const sar = (quantitySeries('SAR', mc, kr) || [])[i];
      return sc > 0 && Number.isFinite(sar) ? { sc, sar } : null;
    } });
    const keptPts = kept.pts || [];
    // On the slider, the conductance and SAR every stored point of every cell comes to, the kept run's too: still axes.
    const span = [];
    if (still && along !== 'time') {
      const bk = keptPts.length ? besideRun() : null;
      for (const run of bk ? [r, bk.r] : [r]) {
        const e = overRun(`${run.runKey}|ussl|${layer}`, run, layer, { lo: Infinity, hi: 0, top: 0 }, (a, i, mc) => {
          const sc = (quantitySeries('SC', mc, run) || [])[i];
          const sar = (quantitySeries('SAR', mc, run) || [])[i];
          if (sc > 0 && Number.isFinite(sar)) { a.lo = Math.min(a.lo, sc); a.hi = Math.max(a.hi, sc); a.top = Math.max(a.top, sar); }
          return a;
        });
        if (e.hi > 0) span.push({ sc: e.lo, sar: 0 }, { sc: e.hi, sar: e.top });
      }
    }
    const all = [...pts, ...measuredPts, ...keptPts, ...span];
    const lo = Math.min(100, ...all.map((p) => p.sc * 0.8));
    const hi = Math.max(5000, ...all.map((p) => p.sc * 1.25));
    const top = Math.max(32, ...all.map((p) => p.sar * 1.1));
    const c = themeColors();
    const traces = [];
    // The sodium lines, falling with the conductance, cut at SAR 0.
    for (const [a, bb] of USSL_S) {
      const x1 = Math.min(hi, 10 ** (a / bb));
      traces.push({ type: 'scatter', mode: 'lines', x: [lo, x1], y: [a - bb * Math.log10(lo), Math.max(0, a - bb * Math.log10(x1))],
        line: { color: c.text, width: 1 }, hoverinfo: 'skip', showlegend: false });
    }
    const hover = (p) => `${esc(p.label)}<br>${usslClass(p.sc, p.sar)}: SC ${fit4(p.sc)} µS/cm, SAR ${fit4(p.sar)}`;
    traces.push({ type: 'scatter', mode: pts.length > 1 ? 'lines+markers' : 'markers', name: 'the model', x: pts.map((p) => p.sc),
      y: pts.map((p) => p.sar), line: { color: c.grid, width: 1 },
      marker: { size: 7, color: pts.length > 1 ? pts.map((p) => p.color) : hue(0), colorscale: markScale(), showscale: pts.length > 1,
        colorbar: pts.length > 1 ? colourBar(colorTitle, { len: 0.7 }) : undefined },
      text: pts.map(hover), hovertemplate: '%{text}<extra></extra>' });
    if (keptPts.length) traces.push(besideTrace(kept, keptPts.map((p) => p.sc), keptPts.map((p) => p.sar), keptPts.map(hover), c));
    if (measuredPts.length) {
      traces.push({ type: 'scatter', mode: 'markers', name: 'measured', x: measuredPts.map((p) => p.sc), y: measuredPts.map((p) => p.sar),
        marker: { size: 9, symbol: 'circle-open', color: c.text, line: { width: 1.6 } }, text: measuredPts.map(hover),
        hovertemplate: '%{text}<extra></extra>' });
    }
    const layout = baseLayout();
    layout.hovermode = 'closest';
    layout.xaxis.type = 'log';
    layout.xaxis.range = [Math.log10(lo), Math.log10(hi)];
    layout.xaxis.title = { text: 'specific conductance, SC (µS/cm at the water\'s temperature)', font: { size: 11 } };
    layout.yaxis.range = [0, top];
    layout.yaxis.title = { text: 'sodium adsorption ratio, SAR (from meq/kgw)', font: { size: 11 } };
    layout.shapes = USSL_C.map((x) => ({ type: 'line', xref: 'x', yref: 'paper', x0: x, x1: x, y0: 0, y1: 1,
      line: { color: c.text, width: 1, dash: 'dot' } }));
    // The classes' names: C1 to C4 along the top, S1 to S4 at the left between the lines.
    const edges = [lo, ...USSL_C, hi].map(Math.log10);
    layout.annotations = [
      ...[1, 2, 3, 4].map((k) => ({ x: (edges[k - 1] + edges[k]) / 2, xref: 'x', y: 1, yref: 'paper', yanchor: 'bottom', showarrow: false,
        text: `C${k}`, font: { size: 11, color: c.text } })),
      ...[0, 1, 2, 3].map((k) => {
        const lg = Math.log10(lo);
        const below = k ? USSL_S[k - 1][0] - USSL_S[k - 1][1] * lg : 0;
        const above = k < 3 ? USSL_S[k][0] - USSL_S[k][1] * lg : top;
        return { x: Math.log10(lo * 1.08), xref: 'x', y: (below + Math.min(above, top)) / 2, yref: 'y', xanchor: 'left', showarrow: false,
          text: `S${k + 1}`, font: { size: 11, color: c.text } };
      }),
    ];
    layout.meta = watersSaid('A USSL diagram', r, along, cell, layer, atIndex, keptPts.length ? besideRun() : null);
    // Log axes take their annotations' x in log10.
    Plotly.react(plot, traces, layout, PLOT_CONFIG);
    compTableNow = { head: ['water', timeTitle(), 'cell', RtmColumn.head(r.model), 'SC (µS/cm)', 'SAR', 'class'], file: watersFile('ussl', along, cell, layer), lengths: [3],
      rows: [...pts.map((p) => [`model, ${p.label}`, showT(p.t), p.cell, p.x === undefined ? null : p.x, p.sc, p.sar, usslClass(p.sc, p.sar)]),
        ...measuredPts.map((p) => [p.label, null, null, null, p.sc, p.sar, usslClass(p.sc, p.sar)])] };
    const first = pts[0];
    const last = pts[pts.length - 1];
    const where = drawnWhere(r, along, cell, layer, atIndex);
    note.textContent = `${where}: ${usslClass(first.sc, first.sar)} ${along === 'time' ? `at ${pathFrom(r, first.t)}` : `in cell ${first.cell}`}`
      + `${pts.length > 1 ? `, ${usslClass(last.sc, last.sar)} ${along === 'time' ? `at ${fmtTime(last.t)}` : `in cell ${last.cell}`}` : ''}`
      + `${measuredPts.length ? `; ${measuredPts.length} measured` : ''}${kept.said ? `; ${kept.said}` : ''}`;
  }

  /*
    WILCOX'S DIAGRAM (1948, USDA Technical Bulletin 962, figure 1): total
    concentration across, in e.p.m. -- the cations in milliequivalents, here
    meq/kgw -- and percent sodium up, Na x 100 over Ca + Mg + Na + K. Wilcox
    gives the class lines at 7.5, 20 and 30 e.p.m. as numbers and draws the
    three curves that close the classes from above, each from 100 % through
    open circles. The circles here are traced from the bulletin's scan: each
    centred on its white hole, x set by the frame (the class lines fall at
    7.52, 19.95 and 30.00), y by the ticks every 5 % (to 0.14 %). Between them
    a monotone cubic, which lies on the drawn lines to 0.4 % (95 % of their
    ink within 3 pixels of it, 0.6 % at worst); Wilcox's Yuma dot is on the
    scan at 11.95 e.p.m. and 38.92 % for the 12.06 and 39 % he gives it.
  */
  const WILCOX_CURVES = [
    // Below it, excellent to good under 7.5 e.p.m. and good to permissible to 20.
    [[0, 100], [0.81, 90.88], [2.45, 81.3], [4.9, 71.37], [7.45, 64.7], [9.93, 59.76], [12.35, 55.84], [14.84, 52.87],
      [17.41, 50.33], [19.94, 48.12]],
    // Below it, to 20 e.p.m.: permissible to doubtful.
    [[0, 100], [0.72, 98.24], [2.23, 95.71], [4.79, 91.73], [7.31, 88.61], [9.95, 85.79], [12.29, 82.84], [14.83, 80.66],
      [17.26, 78.73], [19.71, 76.62]],
    // Below it, to 30 e.p.m.: doubtful to unsuitable. Above it, or past 30: unsuitable.
    [[0, 100], [0.71, 99.78], [2.22, 99.48], [4.76, 98.7], [7.31, 97.96], [9.84, 97.36], [12.3, 96.73], [14.78, 96.05],
      [17.19, 95.41], [19.79, 94.79], [24.88, 93.66], [29.87, 92.39]],
  ];

  /**
   * A curve through points as a monotone cubic (Fritsch and Carlson's, the
   * ends by the three-point rule kept to the side): it neither overshoots
   * nor turns between the points. Past the last point, its last piece goes on.
   */
  function monotoneCubic(pts) {
    const n = pts.length;
    const xs = pts.map((pt) => pt[0]);
    const ys = pts.map((pt) => pt[1]);
    const h = [];
    const d = [];
    for (let i = 0; i < n - 1; i++) {
      h.push(xs[i + 1] - xs[i]);
      d.push((ys[i + 1] - ys[i]) / h[i]);
    }
    const m = new Array(n).fill(0);
    for (let i = 1; i < n - 1; i++) {
      if (d[i - 1] * d[i] > 0) {
        const w1 = 2 * h[i] + h[i - 1];
        const w2 = h[i] + 2 * h[i - 1];
        m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
      }
    }
    const end = (h0, h1, d0, d1) => {
      const e = ((2 * h0 + h1) * d0 - h0 * d1) / (h0 + h1);
      if (Math.sign(e) !== Math.sign(d0)) return 0;
      if (Math.sign(d0) !== Math.sign(d1) && Math.abs(e) > Math.abs(3 * d0)) return 3 * d0;
      return e;
    };
    m[0] = end(h[0], h[1], d[0], d[1]);
    m[n - 1] = end(h[n - 2], h[n - 3], d[n - 2], d[n - 3]);
    return (x) => {
      let i = 0;
      while (i < n - 2 && x > xs[i + 1]) i++;
      const t = (x - xs[i]) / h[i];
      const t2 = t * t;
      const t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h[i] * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h[i] * m[i + 1];
    };
  }
  const WILCOX_AT = WILCOX_CURVES.map(monotoneCubic);

  /** A water's class on Wilcox's diagram, from its cations in meq/kgw and its percent sodium. */
  function wilcoxClass(epm, pctNa) {
    if (epm >= 30 || pctNa >= WILCOX_AT[2](epm)) return 'unsuitable';
    if (epm >= 20 || pctNa >= WILCOX_AT[1](epm)) return 'doubtful to unsuitable';
    if (pctNa >= WILCOX_AT[0](epm)) return 'permissible to doubtful';
    return epm < 7.5 ? 'excellent to good' : 'good to permissible';
  }

  function drawWilcox({ r, plot, along, layer, cell, atIndex, fail, note, still }) {
    if (poleUnit(r.model).scale !== 1000) {
      fail('A Wilcox diagram needs the concentrations in mol/kgw, which a model with ACTIVITY has: its classes are set by the '
        + 'cations\' total in milliequivalents.');
      return;
    }
    const C = compositionOf(r.model);
    const termsOf = (el) => {
      const e = C.elements.find((x) => x.el === el);
      return e ? e.terms.filter((tm) => tm[2] === 'water') : [];
    };
    const terms = { Ca: termsOf('Ca'), Mg: termsOf('Mg'), Na: termsOf('Na'), K: termsOf('K') };
    if (!terms.Na.length) { fail('A Wilcox diagram needs sodium, and the model has none in its water.'); return; }
    const charge = { Ca: 2, Mg: 2, Na: 1, K: 1 };
    const ns = r.model.nspecies;
    // A water's point: its cations in meq/kgw, and the sodium's share of them.
    const pointOf = (c) => {
      const total = c.Ca + c.Mg + c.Na + c.K;
      return total > 0 ? { epm: total, na: (100 * c.Na) / total } : null;
    };
    const waterAt = (i, mc) => {
      const base = i * r.width + mc * ns;
      const c = {};
      for (const el of ['Ca', 'Mg', 'Na', 'K']) {
        let sum = 0;
        for (const [k, n] of terms[el]) sum += n * Math.max(0, r.states[base + k]);
        c[el] = 1000 * charge[el] * sum;
      }
      return pointOf(c);
    };
    const stride = r.model.stride || 1;
    const pts = [];
    let colorTitle;
    if (along === 'time') {
      const mc = modelCell(cell, layer);
      const { idx, logT } = compTimeIndices(r);
      const step = Math.max(1, Math.ceil(idx.length / 300));
      for (const i of idx.filter((_, j) => j % step === 0 || j === idx.length - 1)) {
        const pt = waterAt(i, mc);
        if (pt) pts.push({ ...pt, color: logT ? Math.log10(showT(r.t[i])) : showT(r.t[i]), label: fmtTime(r.t[i]), t: r.t[i], cell });
      }
      colorTitle = logT ? `log₁₀ ${timeTitle()}` : timeTitle();
    } else {
      for (let k = 0; k < r.model.fracture; k++) {
        const pt = waterAt(atIndex, k * stride + layer);
        if (pt) pts.push({ ...pt, color: colourAt(r.model, k), label: cellPlace(r.model, k), t: r.t[atIndex], cell: k, x: r.model.centres[k] });
      }
      colorTitle = colourOf(r.model);
    }
    if (!pts.length) { fail('No water here has any of the cations to draw.'); return; }
    // What <DATA> measured: the cations by the model's names for them, in mol/kgw; one without a column counts as none.
    const data = dataNow();
    const measuredPts = [];
    for (const tab of data) {
      if (tab.kind !== along || !['tot(Na)', 'Na+'].some((k) => tab.columns.includes(k))) continue;
      if (along === 'time' && ((tab.cell || 0) !== cell || (tab.layer || 0) !== layer)) continue;
      const col = (row, names) => {
        for (const nm of names) { const j = tab.columns.indexOf(nm); if (j >= 0) return row[j + 1] === null ? 0 : row[j + 1]; }
        return 0;
      };
      for (const row of tab.rows) {
        const pt = pointOf({ Ca: 2000 * col(row, ['tot(Ca)', 'Ca+2']), Mg: 2000 * col(row, ['tot(Mg)', 'Mg+2']),
          Na: 1000 * col(row, ['tot(Na)', 'Na+']), K: 1000 * col(row, ['tot(K)', 'K+']) });
        if (pt) measuredPts.push({ ...pt, label: along === 'time' ? `measured, ${fmtTime(row[0])}` : `measured, ${measuredAt(r.model, row[0])}` });
      }
    }
    // The kept run beside it: its own cations, from what its species are made of, where it too is in mol/kgw.
    const bk = besideRun();
    let kTerms = null;
    const keptPoint = (kr, i, mc) => {
      if (!kTerms) {
        const KC = compositionOf(kr.model);
        const of = (el) => { const e = KC && KC.elements.find((x) => x.el === el); return e ? e.terms.filter((tm) => tm[2] === 'water') : []; };
        kTerms = { Ca: of('Ca'), Mg: of('Mg'), Na: of('Na'), K: of('K') };
      }
      const base = i * kr.width + mc * kr.model.nspecies;
      const cw = {};
      for (const el of ['Ca', 'Mg', 'Na', 'K']) {
        let sum = 0;
        for (const [k, n] of kTerms[el]) sum += n * Math.max(0, kr.states[base + k]);
        cw[el] = 1000 * charge[el] * sum;
      }
      return pointOf(cw);
    };
    const kept = besidePoints({ r, along, layer, cell, atIndex }, {
      why: bk && poleUnit(bk.r.model).scale !== 1000 ? 'its concentrations are not in mol/kgw' : '', pointAt: keptPoint });
    const keptPts = kept.pts || [];
    // On the slider, the most cations every stored point of every cell comes to, the kept run's too: a still axis.
    const span = [];
    if (still && along !== 'time') {
      const most = (run, at) => overRun(`${run.runKey}|wilcox|${layer}`, run, layer, { hi: 0 }, (a, i, mc) => {
        const pt = at(i, mc);
        if (pt) a.hi = Math.max(a.hi, pt.epm);
        return a;
      }).hi;
      span.push({ epm: most(r, waterAt) });
      if (keptPts.length) span.push({ epm: most(bk.r, (i, mc) => keptPoint(bk.r, i, mc)) });
    }
    const all = [...pts, ...measuredPts, ...keptPts, ...span];
    const right = Math.max(35, ...all.map((p) => p.epm * 1.05));
    const c = themeColors();
    const traces = [];
    // The three curves, each to where its class line rises to meet it, and the lines.
    [20, 20, 30].forEach((to, q) => {
      const xs = Array.from({ length: 241 }, (_, j) => (to * j) / 240);
      traces.push({ type: 'scatter', mode: 'lines', x: xs, y: xs.map(WILCOX_AT[q]), line: { color: c.text, width: 1 }, hoverinfo: 'skip',
        showlegend: false });
    });
    [[7.5, 0], [20, 1], [30, 2]].forEach(([x, q]) => traces.push({ type: 'scatter', mode: 'lines', x: [x, x], y: [0, WILCOX_AT[q](x)],
      line: { color: c.text, width: 1 }, hoverinfo: 'skip', showlegend: false }));
    const hover = (p) => `${esc(p.label)}<br>${wilcoxClass(p.epm, p.na)}: ${fit4(p.epm)} meq/kgw, ${fit4(p.na)} % sodium`;
    traces.push({ type: 'scatter', mode: pts.length > 1 ? 'lines+markers' : 'markers', name: 'the model', x: pts.map((p) => p.epm),
      y: pts.map((p) => p.na), line: { color: c.grid, width: 1 },
      marker: { size: 7, color: pts.length > 1 ? pts.map((p) => p.color) : hue(0), colorscale: markScale(), showscale: pts.length > 1,
        colorbar: pts.length > 1 ? colourBar(colorTitle, { len: 0.7 }) : undefined },
      text: pts.map(hover), hovertemplate: '%{text}<extra></extra>' });
    if (keptPts.length) traces.push(besideTrace(kept, keptPts.map((p) => p.epm), keptPts.map((p) => p.na), keptPts.map(hover), c));
    if (measuredPts.length) {
      traces.push({ type: 'scatter', mode: 'markers', name: 'measured', x: measuredPts.map((p) => p.epm), y: measuredPts.map((p) => p.na),
        marker: { size: 9, symbol: 'circle-open', color: c.text, line: { width: 1.6 } }, text: measuredPts.map(hover),
        hovertemplate: '%{text}<extra></extra>' });
    }
    // Wilcox's own scale along the top: the conductance, about a hundred times the e.p.m.
    traces.push({ type: 'scatter', mode: 'lines', x: [0, right * 100], y: [null, null], xaxis: 'x2', hoverinfo: 'skip', showlegend: false });
    const layout = baseLayout();
    layout.hovermode = 'closest';
    layout.xaxis.range = [0, right];
    layout.xaxis.title = { text: 'total concentration: the cations, meq/kgw (Wilcox\'s e.p.m.)', font: { size: 11 } };
    layout.xaxis2 = { overlaying: 'x', side: 'top', range: [0, right * 100], showgrid: false, zeroline: false,
      linecolor: c.grid, tickfont: { size: 10, color: c.text },
      title: { text: 'conductance, about 100 × the e.p.m. (µS/cm, as Wilcox took it)', font: { size: 11 } } };
    layout.yaxis.range = [0, 100];
    layout.yaxis.title = { text: 'percent sodium, Na over Ca + Mg + Na + K (%)', font: { size: 11 } };
    layout.margin = { ...layout.margin, t: 56 };
    const label = (x, y, text) => ({ x, y, xref: 'x', yref: 'y', showarrow: false, text, font: { size: 10, color: c.text } });
    layout.annotations = [label(3.75, 8, 'excellent<br>to good'), label(13.75, 8, 'good to<br>permissible'),
      label(25, 8, 'doubtful to<br>unsuitable'), label((30 + right) / 2, 8, 'unsuitable'), label(11, 70, 'permissible<br>to doubtful'),
      label(11, 90.5, 'doubtful to unsuitable'), label(25, 97.6, 'unsuitable')];
    layout.meta = watersSaid('A Wilcox diagram', r, along, cell, layer, atIndex, keptPts.length ? besideRun() : null);
    Plotly.react(plot, traces, layout, PLOT_CONFIG);
    compTableNow = { head: ['water', timeTitle(), 'cell', RtmColumn.head(r.model), 'cations (meq/kgw)', 'percent sodium (%)', 'class'],
      file: watersFile('wilcox', along, cell, layer), lengths: [3],
      rows: [...pts.map((p) => [`model, ${p.label}`, showT(p.t), p.cell, p.x === undefined ? null : p.x, p.epm, p.na, wilcoxClass(p.epm, p.na)]),
        ...measuredPts.map((p) => [p.label, null, null, null, p.epm, p.na, wilcoxClass(p.epm, p.na)])] };
    const first = pts[0];
    const last = pts[pts.length - 1];
    const where = drawnWhere(r, along, cell, layer, atIndex);
    note.textContent = `${where}: ${wilcoxClass(first.epm, first.na)} ${along === 'time' ? `at ${pathFrom(r, first.t)}` : `in cell ${first.cell}`}`
      + `${pts.length > 1 ? `, ${wilcoxClass(last.epm, last.na)} ${along === 'time' ? `at ${fmtTime(last.t)}` : `in cell ${last.cell}`}` : ''}`
      + `${measuredPts.length ? `; ${measuredPts.length} measured` : ''}`
      + `${kept.said ? `; ${kept.said}${keptPts.length ? `, ${wilcoxClass(keptPts[keptPts.length - 1].epm, keptPts[keptPts.length - 1].na)} `
        + `${along === 'time' ? `at ${fmtTime(keptPts[keptPts.length - 1].t)}` : `in cell ${keptPts[keptPts.length - 1].cell}`}` : ''}` : ''}`;
  }

  /** The variables of a principal component analysis: as named, or the pH and each element dissolved. */
  function pcaKeys(r) {
    const given = state.compPcaVars.split(/[,;]/).map((x) => x.trim()).filter(Boolean);
    if (given.length) return given;
    const keys = quantityOf('pH') ? ['pH'] : [];
    for (const e of compositionOf(r.model).elements) {
      if (e.el === 'H' || e.el === 'O') continue;
      const water = e.terms.filter((tm) => tm[2] === 'water');
      if (quantityOf(`tot(${e.el})`)) keys.push(`tot(${e.el})`);
      else if (water.length === 1) keys.push(r.model.species[water[0][0]]);
    }
    return keys;
  }

  /**
   * Principal components of the waters (RtmModel.pca), as Gibbs Studio gives
   * them: every stored point along the run at a cell, or each cell along the
   * column at a time, a row of the variables named, an amount as its log
   * unless asked not to. The waters at their scores on the first two
   * components, each variable an arrow to its correlation with them, drawn to
   * the waters' scale, and the waters <DATA> measured of every variable put
   * on the same components.
   */
  const pcaRunCache = new Map();
  function drawPca({ r, plot, along, layer, cell, atIndex, fail, note, still }) {
    const keys = pcaKeys(r);
    const names = r.model.species;
    const unknown = keys.filter((k) => !names.includes(k) && !quantityOf(k));
    if (unknown.length) {
      fail(`${unknown.map((k) => `"${k}"`).join(', ')}: no species or quantity of the model. Name them as the time chart does: `
        + 'pH, tot(Ca), Na+, SI(Calcite).');
      return;
    }
    if (keys.length < 2) { fail('Principal components need two variables or more: name them under Of, as pH, tot(Ca), Na+.'); return; }
    const stride = r.model.stride || 1;
    const cells = along === 'time' ? [modelCell(cell, layer)] : Array.from({ length: r.model.fracture }, (_, k) => k * stride + layer);
    const qkeys = keys.filter((k) => !names.includes(k));
    if (cells.some((mc) => qkeys.some((k) => quantityPending(k, mc)))) {
      fetchQuantities(qkeys, cells);
      fail(`Working out ${qkeys.join(', ')}…`);
      return;
    }
    const ns = r.model.nspecies;
    const valueOf = (k, i, mc) => {
      const si = names.indexOf(k);
      if (si >= 0) return r.states[i * r.width + mc * ns + si];
      const series = quantitySeries(k, mc);
      return series ? series[i] : NaN;
    };
    const waters = [];
    let colorTitle;
    if (along === 'time') {
      const mc = cells[0];
      const { idx, logT } = compTimeIndices(r);
      const step = Math.max(1, Math.ceil(idx.length / 400));
      for (const i of idx.filter((_, j) => j % step === 0 || j === idx.length - 1)) {
        waters.push({ row: keys.map((k) => valueOf(k, i, mc)), t: r.t[i], cell, label: fmtTime(r.t[i]),
          color: logT ? Math.log10(showT(r.t[i])) : showT(r.t[i]) });
      }
      colorTitle = logT ? `log₁₀ ${timeTitle()}` : timeTitle();
    } else {
      cells.forEach((mc, k) => waters.push({ row: keys.map((key) => valueOf(key, atIndex, mc)), t: r.t[atIndex], cell: k,
        x: r.model.centres[k], label: cellPlace(r.model, k), color: colourAt(r.model, k) }));
      colorTitle = colourOf(r.model);
    }
    let usable = waters.filter((w) => w.row.every(Number.isFinite));
    /*
      On the slider, the components are the whole run's: every cell's waters at the stored points (a few thousand at
      most), worked out once a run, and each time's waters put on them -- the axes and the arrows hold still while the
      waters move. Otherwise those drawn.
    */
    const sliding = still && along !== 'time';
    let fitRows = usable.map((w) => w.row);
    if (sliding) {
      const step = Math.max(1, Math.ceil((r.n * cells.length) / 4000));
      fitRows = [];
      for (let i = 0; i < r.n; i += step) for (const mc of cells) fitRows.push(keys.map((k) => valueOf(k, i, mc)));
      fitRows = fitRows.filter((row) => row.every(Number.isFinite));
    }
    // An amount as its log, where every water has some of it -- on the slider every water of the run, so that it is the
    // same from one time to the next, a water then without any of one left off that time.
    const amount = (k) => names.includes(k) || quantityOf(k).axis === 'conc';
    const logged = keys.map((k, j) => state.compPcaLog && amount(k) && fitRows.length > 0 && fitRows.every((row) => row[j] > 0)
      && (sliding || usable.every((w) => w.row[j] > 0)));
    if (sliding) usable = usable.filter((w) => w.row.every((v, j) => !logged[j] || v > 0));
    const shape = (row) => row.map((v, j) => (logged[j] ? Math.log10(v) : v));
    let res;
    const runKey = `${r.runKey}|${keys.join(',')}|${layer}|${logged.join(',')}`;
    try {
      if (sliding && pcaRunCache.has(runKey)) res = pcaRunCache.get(runKey);
      else {
        res = RtmModel.pca(fitRows.map(shape), { names: keys });
        if (sliding) { if (pcaRunCache.size > 20) pcaRunCache.clear(); pcaRunCache.set(runKey, res); }
      }
    } catch (e) {
      fail(e.message);
      return;
    }
    // The waters drawn, on the components: their own scores, or on the slider each put on the run's.
    const scores = sliding ? usable.map((w) => res.project(shape(w.row))) : res.scores;
    const q = res.kept.length;
    const dropped = keys.filter((_, j) => !res.kept.includes(j));
    // What <DATA> measured of every variable, here: put on the model's components.
    const data = dataNow();
    const measuredPts = [];
    for (const tab of data) {
      if (tab.kind !== along || !keys.every((k) => tab.columns.includes(k))) continue;
      if (along === 'time' && ((tab.cell || 0) !== cell || (tab.layer || 0) !== layer)) continue;
      for (const row of tab.rows) {
        const vals = keys.map((k) => row[tab.columns.indexOf(k) + 1]);
        if (vals.some((v, j) => v === null || !Number.isFinite(v) || (logged[j] && !(v > 0)))) continue;
        measuredPts.push({ s: res.project(shape(vals)), x0: row[0],
          label: along === 'time' ? `measured, ${fmtTime(row[0])}` : `measured, ${measuredAt(r.model, row[0])}` });
      }
    }
    // The kept run beside it: its waters, every variable of them, put on these components as the measured ones are.
    const kept = besidePoints({ r, along, layer, cell, atIndex }, { needs: keys, pointAt: (kr, i, mc) => {
      const row = keys.map((key) => {
        const si = kr.model.species.indexOf(key);
        return si >= 0 ? kr.states[i * kr.width + mc * kr.model.nspecies + si] : (quantitySeries(key, mc, kr) || [])[i];
      });
      return row.every((v, j) => Number.isFinite(v) && (!logged[j] || v > 0)) ? { s: res.project(shape(row)) } : null;
    } });
    const keptPts = kept.pts || [];
    const c = themeColors();
    const X = scores.map((sc) => sc[0]);
    const Y = scores.map((sc) => sc[1]);
    const hover = (label, sc) => `${esc(label)}<br>PC1 ${sc[0].toFixed(3)}, PC2 ${sc[1].toFixed(3)}`;
    const traces = [{ type: 'scatter', mode: usable.length > 1 ? 'lines+markers' : 'markers', name: 'the model', x: X, y: Y,
      line: { color: c.grid, width: 1 },
      marker: { size: 7, color: usable.map((w) => w.color), colorscale: markScale(), showscale: true,
        colorbar: colourBar(colorTitle, { len: 0.7 }) },
      text: usable.map((w, i) => hover(w.label, scores[i])), hovertemplate: '%{text}<extra></extra>' }];
    if (keptPts.length) {
      traces.push(besideTrace(kept, keptPts.map((p) => p.s[0]), keptPts.map((p) => p.s[1]),
        keptPts.map((p) => hover(`${p.label}, ${kept.label}`, p.s)), c));
    }
    if (measuredPts.length) {
      traces.push({ type: 'scatter', mode: 'markers', name: 'measured', x: measuredPts.map((p) => p.s[0]), y: measuredPts.map((p) => p.s[1]),
        marker: { size: 9, symbol: 'circle-open', color: c.text, line: { width: 1.6 } },
        text: measuredPts.map((p) => hover(p.label, p.s)), hovertemplate: '%{text}<extra></extra>' });
    }
    // Each variable an arrow to its correlations with the two components, drawn to the scores' reach.
    const corr = res.kept.map((j, k) => [res.vectors[k][0] * Math.sqrt(res.values[0]), res.vectors[k][1] * Math.sqrt(res.values[1])]);
    // On the slider, the whole run's waters as well as those drawn: the arrows' reach and the axes hold still.
    const whole = sliding ? res.scores : [];
    const reach = Math.max(...X.map(Math.abs), ...Y.map(Math.abs), ...measuredPts.flatMap((p) => [Math.abs(p.s[0]), Math.abs(p.s[1])]),
      ...keptPts.flatMap((p) => [Math.abs(p.s[0]), Math.abs(p.s[1])]), ...whole.flatMap((sc) => [Math.abs(sc[0]), Math.abs(sc[1])]));
    const longest = Math.max(...corr.map(([a, b]) => Math.hypot(a, b)));
    const f = longest > 0 && reach > 0 ? (0.85 * reach) / longest : 1;
    const pct = (j) => (100 * res.explained[j]).toFixed(1);
    const layout = baseLayout();
    layout.hovermode = 'closest';
    layout.xaxis.title = { text: `PC1, ${pct(0)} % of the variance`, font: { size: 11 } };
    layout.yaxis.title = { text: `PC2, ${pct(1)} %`, font: { size: 11 } };
    layout.xaxis.zeroline = true;
    layout.yaxis.zeroline = true;
    if (sliding) {
      const extent = (j) => {
        const v = [...whole.map((sc) => sc[j]), ...scores.map((sc) => sc[j]), ...measuredPts.map((p) => p.s[j]), ...keptPts.map((p) => p.s[j])];
        const lo = Math.min(...v, -0.85 * reach);
        const hi = Math.max(...v, 0.85 * reach);
        const pad = 0.08 * (hi - lo || 1);
        return [lo - pad, hi + pad];
      };
      layout.xaxis.range = extent(0);
      layout.yaxis.range = extent(1);
    }
    layout.annotations = corr.flatMap(([a, b], k) => [
      { x: a * f, y: b * f, xref: 'x', yref: 'y', ax: 0, ay: 0, axref: 'x', ayref: 'y', text: '', showarrow: true, arrowhead: 2,
        arrowsize: 1, arrowwidth: 1.2, arrowcolor: c.text },
      { x: a * f * 1.08, y: b * f * 1.08, xref: 'x', yref: 'y', showarrow: false, xanchor: a >= 0 ? 'left' : 'right',
        text: esc(`${logged[res.kept[k]] ? 'log ' : ''}${keys[res.kept[k]]}`), font: { size: 11, color: c.text } },
    ]);
    layout.meta = { ...watersSaid('The principal components', r, along, cell, layer, atIndex, keptPts.length ? besideRun() : null), names: true };
    Plotly.react(plot, traces, layout, PLOT_CONFIG);
    const pcs = Array.from({ length: q }, (_, j) => `PC${j + 1}`);
    let sum = 0;
    compTableNow = {
      head: ['water', timeTitle(), 'cell', RtmColumn.head(r.model), ...pcs], file: watersFile('pca', along, cell, layer), lengths: [3],
      rows: [...usable.map((w, i) => [`model, ${w.label}`, showT(w.t), w.cell, w.x === undefined ? null : w.x, ...scores[i]]),
        ...measuredPts.map((p) => [p.label, null, null, null, ...p.s])],
      extra: [
        { name: 'loadings', head: ['variable', 'as', 'mean', 'standard deviation', ...pcs],
          rows: res.kept.map((j, k) => [keys[j], logged[j] ? 'log10' : 'as it is', res.mean[k], res.sd[k], ...res.vectors[k]]) },
        { name: 'variance', head: ['component', 'eigenvalue', 'of the variance (%)', 'cumulative (%)'],
          rows: res.values.map((v, j) => { sum += res.explained[j]; return [`PC${j + 1}`, v, 100 * res.explained[j], 100 * sum]; }) },
      ],
    };
    const where = drawnWhere(r, along, cell, layer, atIndex);
    note.textContent = `${where}: ${usable.length} waters, ${q} variables${dropped.length ? ` (${dropped.join(', ')} the same in every `
      + 'water, left out)' : ''}; PC1 ${pct(0)} % of the variance, PC2 ${pct(1)} %${q > 2 ? `, PC3 ${pct(2)} %` : ''}`
      + `${usable.length < waters.length ? `; ${waters.length - usable.length} waters without every variable left out` : ''}`
      + `${measuredPts.length ? `; ${measuredPts.length} measured, put on them` : ''}`
      + `${kept.said ? `; ${kept.said}${keptPts.length ? ', put on these components' : ''}` : ''}`;
  }

  /**
   * A species' formula mass, g/mol, for the Durov diagram's total dissolved solids: from its name by the standard atomic
   * weights, the model's rule (formulaMass in rtm-model.js); null where it has no formula, or an element without a weight.
   */
  const formulaMass = (name) => RtmModel.formulaMass(name);

  /**
   * What the total dissolved solids of run r are made of: every species
   * dissolved but the water, [[index, g/mol]], and those that have no
   * formula, which it leaves out. A run whose concentrations are not mol/kgw
   * -- no ACTIVITY -- has none.
   */
  function tdsTerms(r) {
    if (poleUnit(r.model).scale !== 1000) return null;
    if (r.tdsTerms) return r.tdsTerms;
    const terms = [];
    const without = [];
    for (const nm of r.model.solutes || []) {
      if (nm === 'H2O') continue;
      const k = r.model.species.indexOf(nm);
      const M = formulaMass(nm);
      if (k < 0) continue;
      if (M === null) without.push(nm); else terms.push([k, M]);
    }
    r.tdsTerms = { terms, without };
    return r.tdsTerms;
  }

  /** The total dissolved solids, mg/kgw, of run r at stored point i in model cell mc. */
  function tdsAt(r, i, mc) {
    const T = tdsTerms(r);
    if (!T) return null;
    const base = i * r.width + mc * r.model.nspecies;
    let s = 0;
    for (const [k, M] of T.terms) s += Math.max(0, r.states[base + k]) * M;
    return 1000 * s;
  }

  /*
    THE DUROV DIAGRAM (S. A. Durov 1948, Doklady Akademii Nauk SSSR 59,
    87-90), as it is drawn: the cations' shares in a triangle on the left
    side of a square -- Na + K at its foot, Ca at its head, Mg at the apex
    -- and the anions' in a triangle on its top side -- Cl to the left,
    HCO3 + CO3 to the right, SO4 at the apex -- and the water in the square
    where the two meet, each triangle's point carried straight into it along
    the axis of its third ion: HCO3 + SO4/2 across and Ca + Mg/2 up, Na-Cl
    waters at the square's foot on the left and Ca-HCO3 at its head on the
    right. Extended, as the programs that draw it extend it (Grapher,
    RockWorks; WQChartPy, Yang et al. 2022, Groundwater 60, 555): the pH in
    a panel under the square at the water's place across, its lowest at the
    top, and the total dissolved solids in a panel to its right at the
    water's place up.
  */
  const DUROV_H = Math.sqrt(3) / 2;
  const DUROV_PANEL = 0.62;
  function durovXY(f) {
    const across = f.HCO3 + f.SO4 / 2;
    const up = f.Ca + f.Mg / 2;
    return { cat: [-DUROV_H * f.Mg, up], an: [across, 1 + DUROV_H * f.SO4], sq: [across, up] };
  }

  /** A round number at or above v, 1, 2 or 5 times a power of ten. */
  function niceAbove(v) {
    if (!(v > 0)) return 1;
    const p = 10 ** Math.floor(Math.log10(v));
    return [1, 2, 5, 10].map((m) => m * p).find((x) => x >= v * (1 - 1e-12));
  }

  /**
   * The Durov diagram of waters (each with its shares f, and its ph and tds
   * where there are), the measured ones and the kept run's.
   */
  /**
   * The waters of a diagram of several panels, Piper's and Durov's, as traces: the model's a path coloured along
   * it, the kept run's a dashed path of open diamonds, the measured open circles, each kind once in the legend.
   * `place` gives a water's point in each panel by the panel's name; `panels` are those the model's and the kept
   * run's waters are drawn in, `measuredIn` those the measured are.
   */
  function watersInPanels({ waters, kept, keptLabel, measured }, place, hover, { panels, measuredIn = panels, colorTitle, c }) {
    const traces = [];
    const across = (list, into, look) => {
      const pts = list.map(place);
      into.forEach((panel, q) => traces.push({ type: 'scatter', ...look(q === 0), showlegend: q === 0,
        x: pts.map((pt) => pt[panel][0]), y: pts.map((pt) => pt[panel][1]), text: list.map(hover), hovertemplate: '%{text}<extra></extra>' }));
    };
    const colored = waters.length > 1;
    across(waters, panels, (first) => ({ mode: colored ? 'lines+markers' : 'markers', name: 'the model', legendgroup: 'model',
      line: { color: c.grid, width: 1 },
      marker: { size: 7, color: colored ? waters.map((wt) => wt.color) : hue(0), colorscale: markScale(), showscale: colored && first,
        colorbar: colored && first ? colourBar(colorTitle, { len: 0.7 }) : undefined } }));
    if (kept.length) {
      across(kept, panels, () => ({ mode: kept.length > 1 ? 'lines+markers' : 'markers', name: keptLabel, legendgroup: 'beside',
        line: { color: c.text, width: 1, dash: 'dash' }, marker: { size: 7, symbol: 'diamond-open', color: c.text, line: { width: 1.4 } } }));
    }
    if (measured.length) {
      across(measured, measuredIn, () => ({ mode: 'markers', name: 'measured', legendgroup: 'measured',
        marker: { size: 9, symbol: 'circle-open', color: c.text, line: { width: 1.6 } } }));
    }
    return traces;
  }

  function drawDurov(plot, waters, measured, colorTitle, c, kept, axes, meta) {
    const H = DUROV_H;
    const P = DUROV_PANEL;
    const kw = (kept.waters || []).filter((wt) => wt && wt.f);
    const all = [...waters, ...kw];
    const withPh = all.filter((wt) => Number.isFinite(wt.ph));
    const withTds = all.filter((wt) => Number.isFinite(wt.tds));
    const hasPh = waters.some((wt) => Number.isFinite(wt.ph));
    const hasTds = waters.some((wt) => Number.isFinite(wt.tds));
    // On the slider, the run's least and greatest pH and its most dissolved solids anywhere: panels that hold still.
    const runPh = axes && Number.isFinite(axes.phLo) ? [axes.phLo, axes.phHi] : [];
    const runTds = axes && axes.tds > 0 ? [axes.tds] : [];
    // The pH from a half unit below the lowest to a half above the highest, a unit at least; the TDS from nothing.
    let phLo = 0;
    let phHi = 1;
    if (hasPh) {
      const v = [...withPh.map((wt) => wt.ph), ...runPh];
      phLo = Math.floor(2 * (Math.min(...v) - 0.25)) / 2;
      phHi = Math.ceil(2 * (Math.max(...v) + 0.25)) / 2;
      if (phHi - phLo < 1) phHi = phLo + 1;
    }
    const tdsTop = hasTds ? niceAbove(1.05 * Math.max(...withTds.map((wt) => wt.tds), ...runTds)) : 1;
    const phY = (ph) => (-P * (ph - phLo)) / (phHi - phLo);
    const tdsX = (tds) => 1 + (P * tds) / tdsTop;
    const traces = [];
    const line = (x, y, color = c.text, width = 1, dash) => traces.push({ type: 'scatter', mode: 'lines', x, y,
      line: { color, width, ...(dash ? { dash } : {}) }, hoverinfo: 'skip', showlegend: false });
    // Every 20 % in both triangles and across the square; the halves of the square dotted.
    for (let k = 1; k < 5; k++) {
      const v = k / 5;
      line([-H * v, -H * v], [v / 2, 1 - v / 2], c.grid, 0.6);
      line([0, -H * (1 - v)], [v, v + (1 - v) / 2], c.grid, 0.6);
      line([0, -H * (1 - v)], [1 - v, (1 - v) / 2], c.grid, 0.6);
      line([v / 2, 1 - v / 2], [1 + H * v, 1 + H * v], c.grid, 0.6);
      line([v, v + (1 - v) / 2], [1, 1 + H * (1 - v)], c.grid, 0.6);
      line([1 - v, (1 - v) / 2], [1, 1 + H * (1 - v)], c.grid, 0.6);
      line([v, v], [0, 1], c.grid, 0.6);
      line([0, 1], [v, v], c.grid, 0.6);
    }
    line([0.5, 0.5], [0, 1], c.text, 0.8, 'dot');
    line([0, 1], [0.5, 0.5], c.text, 0.8, 'dot');
    line([0, 1, 1, 0, 0], [0, 0, 1, 1, 0]);
    line([0, -H, 0], [0, 0.5, 1]);
    line([0, 0.5, 1], [1, 1 + H, 1]);
    if (hasPh) line([0, 1, 1, 0, 0], [0, 0, -P, -P, 0]);
    if (hasTds) line([1, 1 + P, 1 + P, 1, 1], [0, 0, 1, 1, 0]);
    const annotations = [];
    const note = (x, y, text, extra = {}) => annotations.push({ x, y, xref: 'x', yref: 'y', text, showarrow: false,
      font: { size: 11, color: c.text }, ...extra });
    // Na + K just above the corner it shares with the pH's panel, whose first value hangs just below it.
    note(-0.03, 0.01, 'Na + K', { xanchor: 'right', yanchor: 'bottom' });
    note(-0.03, 1, 'Ca', { xanchor: 'right' });
    note(-H - 0.03, 0.5, 'Mg', { xanchor: 'right' });
    note(0, 1.03, 'Cl', { xanchor: 'right', yanchor: 'bottom' });
    note(1.02, 1.03, 'HCO₃ + CO₃', { xanchor: 'left', yanchor: 'bottom' });
    note(0.5, 1 + H + 0.03, 'SO₄', { yanchor: 'bottom' });
    const corner = (x, y, text, xanchor, yanchor) => note(x, y, text, { xanchor, yanchor, font: { size: 10, color: c.text }, opacity: 0.7 });
    corner(0.02, 0.02, 'Na–Cl', 'left', 'bottom');
    corner(0.98, 0.02, 'Na–HCO₃', 'right', 'bottom');
    corner(0.02, 0.98, 'Ca–Cl', 'left', 'top');
    corner(0.98, 0.98, 'Ca–HCO₃', 'right', 'top');
    // The pH's scale on the panel's left; the TDS's under its own panel, at its ends and middle.
    if (hasPh) {
      for (let ph = phLo; ph <= phHi + 1e-9; ph += phHi - phLo > 4 ? 1 : 0.5) {
        line([0, 0.025], [phY(ph), phY(ph)]);
        note(-0.02, phY(ph), String(ph), { xanchor: 'right', yanchor: ph === phLo ? 'top' : 'middle', font: { size: 10, color: c.text } });
      }
      // The titles stand off the scales by what the numbers take, whatever size the diagram has.
      note(-0.02, -P / 2, 'pH', { textangle: -90, xanchor: 'right', xshift: -25 });
    }
    if (hasTds) {
      for (let q = 0; q <= 2; q++) {
        const v = (q * tdsTop) / 2;
        line([tdsX(v), tdsX(v)], [0, 0.025]);
        note(tdsX(v), -0.02, fmtNumber(Number(v.toPrecision(6))), { yanchor: 'top', font: { size: 10, color: c.text } });
      }
      note(1 + P / 2, -0.02, 'TDS (mg/kgw)', { yanchor: 'top', yshift: -14 });
    }
    // Where a water is in each panel: the triangles and the square always, pH and TDS where it has them.
    const placeOf = (wt) => {
      const xy = durovXY(wt.f);
      return { ...xy, ph: Number.isFinite(wt.ph) ? [xy.sq[0], phY(wt.ph)] : [null, null],
        tds: Number.isFinite(wt.tds) ? [tdsX(wt.tds), xy.sq[1]] : [null, null] };
    };
    const panels = ['cat', 'an', 'sq', ...(hasPh ? ['ph'] : []), ...(hasTds ? ['tds'] : [])];
    const hover = (wt) => `${esc(wt.label)}<br>${faciesOf(wt.f)}<br>`
      + `${CATIONS.map((p) => `${p.label} ${(100 * wt.f[p.key]).toFixed(1)} %`).join(', ')}<br>`
      + `${ANIONS.map((p) => `${p.label} ${(100 * wt.f[p.key]).toFixed(1)} %`).join(', ')}`
      + `${Number.isFinite(wt.ph) ? `<br>pH ${RtmLook.inLogs(wt.ph)}` : ''}${Number.isFinite(wt.tds) ? `, TDS ${fit4(wt.tds)} mg/kgw` : ''}`;
    // The measured are drawn in the triangles and the square only.
    traces.push(...watersInPanels({ waters, kept: kw, keptLabel: kept.label, measured }, placeOf, hover,
      { panels, measuredIn: ['cat', 'an', 'sq'], colorTitle, c }));
    const layout = baseLayout();
    layout.hovermode = 'closest';
    layout.margin = { l: 20, r: 20, t: 14, b: 20 };
    layout.legend = { x: 1, y: 1, xanchor: 'right', yanchor: 'top', font: { size: 10 } };
    layout.xaxis = { visible: false, range: [-H - 0.24, (hasTds ? 1 + P : 1) + 0.14] };
    layout.yaxis = { visible: false, range: [(hasPh ? -P : 0) - (hasTds ? 0.2 : 0.1), 1 + H + 0.12], scaleanchor: 'x', scaleratio: 1 };
    layout.annotations = annotations;
    layout.meta = meta;
    Plotly.react(plot, traces, layout, PLOT_CONFIG);
  }

  function drawPiper(plot, waters, measured, colorTitle, c, kept, meta) {
    const frame = piperFrame(c);
    const traces = [...frame.traces];
    const hover = (wt) => `${esc(wt.label)}<br>${faciesOf(wt.f)}<br>`
      + `${CATIONS.map((p) => `${p.label} ${(100 * wt.f[p.key]).toFixed(1)} %`).join(', ')}<br>`
      + `${ANIONS.map((p) => `${p.label} ${(100 * wt.f[p.key]).toFixed(1)} %`).join(', ')}`;
    const kw = (kept.waters || []).filter((wt) => wt && wt.f);
    traces.push(...watersInPanels({ waters, kept: kw, keptLabel: kept.label, measured }, (wt) => piperXY(wt.f), hover,
      { panels: ['cat', 'an', 'dia'], colorTitle, c }));
    const H = PIPER_H;
    const layout = baseLayout();
    layout.hovermode = 'closest';
    layout.margin = { l: 20, r: 20, t: 14, b: 20 };
    layout.legend = { x: 0, y: 1, xanchor: 'left', yanchor: 'top', font: { size: 10 } };
    layout.xaxis = { visible: false, range: [-0.12, 2 + PIPER_GAP + 0.12] };
    layout.yaxis = { visible: false, range: [-0.12, 2 * H + PIPER_GAP * H + 0.06], scaleanchor: 'x', scaleratio: 1 };
    layout.annotations = frame.annotations;
    layout.meta = meta;
    Plotly.react(plot, traces, layout, PLOT_CONFIG);
  }

  function drawSchoeller(plot, waters, measured, unit, c, kept, axes, meta) {
    const labels = POLES.map((p) => p.label);
    // On a log axis a pole the water has none of is a gap.
    const ys = (wt) => POLES.map((p) => (wt.w[p.key] > 0 ? wt.w[p.key] : null));
    const traces = waters.map((wt, q) => ({ type: 'scatter', mode: 'lines+markers', name: wt.label, x: labels, y: ys(wt),
      line: { ...curveLine(q), width: 1.6 }, marker: { size: 6 },
      hovertemplate: `${esc(wt.label)}: %{x} %{y:${RtmLook.FIGURES.amount}} ${esc(unit.text)}<extra></extra>` }));
    // The kept run's water at each one's time or cell, dashed in its colour.
    (kept.waters || []).forEach((wt, q) => {
      if (!wt || q >= waters.length) return;
      traces.push({ type: 'scatter', mode: 'lines+markers', name: `${wt.label}, ${kept.label}`, x: labels, y: ys(wt),
        line: { ...curveLine(q, true), width: 1.4 }, marker: { size: 6, symbol: 'diamond-open' },
        hovertemplate: `${esc(wt.label)}, ${esc(kept.label)}: %{x} %{y:${RtmLook.FIGURES.amount}} ${esc(unit.text)}<extra></extra>` });
    });
    for (const wt of measured) {
      traces.push({ type: 'scatter', mode: 'lines+markers', name: wt.label, x: labels, y: ys(wt),
        line: { color: c.text, width: 1.2, dash: 'dot' }, marker: { size: 8, symbol: 'circle-open', color: c.text },
        hovertemplate: `${esc(wt.label)}: %{x} %{y:${RtmLook.FIGURES.amount}} ${esc(unit.text)}<extra></extra>` });
    }
    const layout = baseLayout();
    layout.hovermode = 'closest';
    layout.xaxis.type = 'category';
    layout.xaxis.title = { text: 'cations, then anions', font: { size: 11 } };
    layout.yaxis.type = 'log';
    layout.yaxis.title = { text: unit.text, font: { size: 11 } };
    // On the slider, from the least the run's ions come to anywhere to the greatest, what was measured too: a still axis.
    if (axes && axes.hi > 0) {
      let lo = axes.lo;
      let hi = axes.hi;
      for (const wt of measured) for (const p of POLES) if (wt.w[p.key] > 0) { lo = Math.min(lo, wt.w[p.key]); hi = Math.max(hi, wt.w[p.key]); }
      const a = Math.log10(lo);
      const b = Math.log10(hi);
      const pad = Math.max(0.05, 0.04 * (b - a));
      layout.yaxis.range = [a - pad, b + pad];
    }
    // A line between the cations and the anions.
    layout.shapes = [{ type: 'line', xref: 'x', yref: 'paper', x0: 2.5, x1: 2.5, y0: 0, y1: 1, line: { color: c.grid, width: 1, dash: 'dot' } }];
    layout.meta = meta;
    Plotly.react(plot, traces, layout, PLOT_CONFIG);
  }

  // The room that one Stiff diagram takes with the names of its six ions on it, in px.
  const STIFF_WIDE = 150;
  /**
   * Stiff diagrams, one per water, on one scale so that their sizes compare:
   * the cations to the left of zero -- Na + K, Ca, Mg from the top -- and
   * the anions to the right -- Cl, HCO3 + CO3, SO4 -- the points joined.
   */
  function drawStiff(plot, waters, measured, unit, c, kept, axes, meta) {
    const all = [...waters, ...measured].slice(0, 12);
    const n = all.length;
    // As many beside each other as leave each the room for its names.
    const cols = Math.min(n <= 3 ? n : n <= 4 ? 2 : n <= 6 ? 3 : 4, Math.max(1, Math.floor(roomOf(plot) / STIFF_WIDE)));
    const rows = Math.ceil(n / cols);
    // One scale for them all; on the slider, the greatest the run's ions come to anywhere.
    let most = axes && axes.hi > 0 ? axes.hi : 0;
    for (const wt of all) for (const p of POLES) most = Math.max(most, wt.w[p.key]);
    for (const wt of kept.waters || []) if (wt) for (const p of POLES) most = Math.max(most, wt.w[p.key]);
    const span = (most || 1) * 1.45;
    const layout = baseLayout();
    layout.hovermode = 'closest';
    layout.showlegend = false;
    layout.margin = { l: 20, r: 20, t: 24, b: 36 };
    layout.annotations = [];
    const traces = [];
    const gapX = 0.06;
    // Between two rows, the scale under the one and the name over the other.
    const gapY = 0.42 / rows;
    all.forEach((wt, q) => {
      const col = q % cols;
      const row = Math.floor(q / cols);
      const ax = q === 0 ? '' : String(q + 1);
      const x0 = col / cols + (col ? gapX / 2 : 0);
      const x1 = (col + 1) / cols - (col < cols - 1 ? gapX / 2 : 0);
      const y1 = 1 - row / rows - (row ? gapY / 2 : 0);
      const y0 = 1 - (row + 1) / rows + (row < rows - 1 ? gapY / 2 : 0);
      layout[`xaxis${ax}`] = { domain: [x0, x1], range: [-span, span], anchor: `y${ax}`, zeroline: true, zerolinecolor: c.text,
        gridcolor: c.grid, tickfont: { size: 9 }, exponentformat: 'power', nticks: 5 };
      layout[`yaxis${ax}`] = { domain: [y0, y1], range: [0.4, 3.6], anchor: `x${ax}`, visible: false };
      const w = wt.w;
      const color = hue(wt.measured ? 1 : 0);
      traces.push({ type: 'scatter', mode: 'lines+markers', xaxis: `x${ax}`, yaxis: `y${ax}`, fill: 'toself',
        x: [-w.NaK, w.Cl, w.HCO3, w.SO4, -w.Mg, -w.Ca, -w.NaK], y: [3, 3, 2, 1, 1, 2, 3],
        line: { color, width: 1.4 }, marker: { size: 4, color }, fillcolor: RtmLook.tint(color, 0.25),
        text: ['Na + K', 'Cl', 'HCO₃ + CO₃', 'SO₄', 'Mg', 'Ca', 'Na + K'].map((nm, j) => `${esc(wt.label)}<br>${nm} `
          + `${fit4([w.NaK, w.Cl, w.HCO3, w.SO4, w.Mg, w.Ca, w.NaK][j])} ${esc(unit.text)}`),
        hovertemplate: '%{text}<extra></extra>' });
      // The kept run's water at the same time or cell: its outline, dashed.
      const kw = !wt.measured && kept.waters ? kept.waters[q] : null;
      if (kw) {
        const k = kw.w;
        traces.push({ type: 'scatter', mode: 'lines', xaxis: `x${ax}`, yaxis: `y${ax}`,
          x: [-k.NaK, k.Cl, k.HCO3, k.SO4, -k.Mg, -k.Ca, -k.NaK], y: [3, 3, 2, 1, 1, 2, 3], line: { color: c.text, width: 1.2, dash: 'dash' },
          text: ['Na + K', 'Cl', 'HCO₃ + CO₃', 'SO₄', 'Mg', 'Ca', 'Na + K'].map((nm, j) => `${esc(kw.label)}, ${esc(kept.label)}<br>${nm} `
            + `${fit4([k.NaK, k.Cl, k.HCO3, k.SO4, k.Mg, k.Ca, k.NaK][j])} ${esc(unit.text)}`),
          hovertemplate: '%{text}<extra></extra>' });
      }
      const ref = (side) => ({ xref: `x${ax} domain`, yref: `y${ax}`, showarrow: false, font: { size: 9, color: c.text },
        x: side ? 1 : 0, xanchor: side ? 'right' : 'left' });
      [['Na + K', 3], ['Ca', 2], ['Mg', 1]].forEach(([t, y]) => layout.annotations.push({ ...ref(0), y, text: t }));
      [['Cl', 3], ['HCO₃ + CO₃', 2], ['SO₄', 1]].forEach(([t, y]) => layout.annotations.push({ ...ref(1), y, text: t }));
      layout.annotations.push({ xref: `x${ax} domain`, yref: `y${ax} domain`, x: 0.5, y: 1, yanchor: 'bottom', showarrow: false,
        text: esc(wt.label), font: { size: 10, color: c.text } });
    });
    layout.annotations.push({ xref: 'paper', yref: 'paper', x: 0.5, y: 0, yshift: -30, showarrow: false,
      text: `${unit.text}: cations to the left, anions to the right`, font: { size: 11, color: c.text } });
    layout.meta = { ...meta, byWidth: true };
    Plotly.react(plot, traces, layout, PLOT_CONFIG);
  }

  /* ---------------------------------------------------------------------
     Actions
     --------------------------------------------------------------------- */
  registerActions({
    'rtm:redrawComp': () => {
      state.compView = $('rtmCompView').value;
      state.compElement = $('rtmCompElement').value;
      state.compIn = $('rtmCompIn').value;
      state.compAs = $('rtmCompAs').value;
      state.compAlong = $('rtmCompAlong').value;
      state.compCell = Number($('rtmCompCell').value) || 0;
      state.compLayer = Number($('rtmCompLayer').value) || 0;
      // At typed: At again, not the slider's.
      if ($('rtmCompTimes').value !== state.compTimes) { compPlayer.stop(); state.compAt = null; }
      state.compTimes = $('rtmCompTimes').value;
      state.compTMin = $('rtmCompTMin').value;
      state.compPcaVars = $('rtmCompPcaVars').value.trim();
      state.compPcaLog = $('rtmCompPcaLog').checked;
      state.compBeside = $('rtmCompBeside').checked;
      for (const [key, L] of pqListingCache) if (L && L.again) pqListingCache.delete(key);
      state.compBudgetOf = $('rtmCompBudgetOf').value;
      state.compBudgetBy = ['lines', 'flows'].includes($('rtmCompBudgetBy').value) ? $('rtmCompBudgetBy').value : 'where';
      { const at = $('rtmCompBudgetAt').value; state.compBudgetAt = at === '' || at === 'column' ? 'column' : Number(at); }
      saveState();
      renderComp();
      drawComp();
      infoRefresh();
    },
    // The Composition tab at the slider's one time; play moves it on through the run.
    'rtm:compAt': (ev, el) => compPlayer.to(el.value),
    'rtm:compAtDone': () => saveState(),
    'rtm:compPlay': () => compPlayer.play(),
    'rtm:compPace': (ev, el) => compPlayer.setPace(el.value),
    'rtm:compAll': () => compPlayer.away(),
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    compositionOf, WHERE_LABELS, renderComp, drawComp, compPlayer, budgetCache, amountUnit, holdingOf, fetchBudget,
  });
}(RtmUI));
