/* ==========================================================================
   RTM.HTML, THE PAGE: THE DIAGRAMS TAB

   What the Diagrams tab asks of the worker, and each way of drawing what comes
   back.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // rtm-ui-core.js
    $, Plotly, esc, state, TABS, CHARTS, saveState, askAboutRun, infoRefresh, setStatus, setProgress, typedNumber,
    // rtm-ui-charts.js
    speciesNames, quantityList, quantityOf, isQuantity, labelOf, pickerOptions, cellOptions, PLOT_CONFIG, themeColors, baseLayout, stretchOf,
    // rtm-ui-composition.js
    WHERE_LABELS,
  } = ui;

  /* ---------------------------------------------------------------------
     Diagrams: the model's own chemistry, as PhreePlot draws PHREEQC's

     The water of one cell held at each point of a range of pH, pe or Eh, a
     species' activity or an element's total -- or of two ranges -- and
     speciated there by the model's relations, in the worker (rtmDiagram in
     rtm-worker.js). What comes back is every point's concentrations and
     every quantity, so each way of drawing it is drawn here without asking
     again.
     --------------------------------------------------------------------- */
  // Where each kind of axis starts and ends unless it is given, and what it is called.
  // A held pH is one number, not a range: the neutral water's.
  const DG_RANGES = { pH: ['2', '12'], pe: ['-12', '16'], Eh: ['-0.8', '1.2'], la: ['-10', '-2'], ratio: ['0', '10'],
    tot: ['-8', '-2'], pHheld: ['7', ''] };
  // H+ to the power of the cation's charge: none written for one.
  const powerOf = (z) => (z === 1 ? '' : ({ 2: '²', 3: '³', 4: '⁴' })[z] || `^${z}`);
  const dgLabel = (ax) => (ax.kind === 'pH' ? 'pH' : ax.kind === 'pe' ? 'pe' : ax.kind === 'Eh' ? 'Eh (V)'
    : ax.kind === 'la' ? `log a(${ax.species})`
    : ax.kind === 'ratio' ? `log a(${ax.species})/a(H+)${powerOf(RtmModel.chargeOf(ax.species))}`
    : `log total ${ax.species} in the cell (mol/kgw)`);
  state.dgResult = null;
  let dgTableNow = null;
  TABS.diagram = { show: () => { renderDg(); renderDgShow(); drawDg(); } };
  CHARTS.diagram = { plot: 'rtmChartDg', note: 'rtmDgNote', name: 'diagram', table: () => dgTableNow };
  state.dgBusy = false;
  // The map whose boundaries the worker is finding, { res, sig }: one at a time; and the ladder whose couples it is placing.
  state.dgBoundsAsked = null;
  state.dgLadderAsked = null;

  /** The species an activity can be held of, the solutes; the elements a total can be given of. */
  function dgChoices(kind) {
    const m = state.compiled;
    if (!m) return [];
    if (kind === 'la') return (m.solutes || []).filter((nm) => nm !== 'H2O');
    // A ratio is a cation's activity over that of H+ to the power of its charge.
    if (kind === 'ratio') return (m.solutes || []).filter((nm) => nm !== 'H+' && RtmModel.chargeOf(nm) > 0);
    if (kind === 'tot') return ((m.composition && m.composition.elements) || []).map((e) => e.el);
    return [];
  }

  /** The Diagrams tab's controls, from state.dg and the model compiled; with none to hold the choices to, as they are. */
  function renderDg() {
    const m = state.compiled;
    const d = state.dg;
    if (m && !(d.cell < m.fracture)) d.cell = 0;
    $('rtmDgCell').innerHTML = cellOptions(m, d.cell);
    $('rtmDgAt').value = d.at;
    for (const [axis, key] of [['X', 'x'], ['Y', 'y']]) {
      const ax = d[key];
      $(`rtmDg${axis}Kind`).value = ax.kind;
      const choices = m ? dgChoices(ax.kind) : [ax.sp].filter(Boolean);
      if (choices.length && !choices.includes(ax.sp)) ax.sp = choices[0];
      const sel = $(`rtmDg${axis}Sp`);
      sel.innerHTML = choices.map((c) => `<option value="${esc(c)}"${c === ax.sp ? ' selected' : ''}>${esc(c)}</option>`).join('');
      sel.hidden = !choices.length;
      $(`rtmDg${axis}From`).value = ax.from;
      $(`rtmDg${axis}To`).value = ax.to;
      $(`rtmDg${axis}N`).value = ax.n;
    }
    $('rtmDgYMore').hidden = !d.y.kind || d.y.kind === 'sat';
    // At saturation: the phases, each by name, an index after one held at other than 0.
    $('rtmDgYSat').hidden = d.y.kind !== 'sat';
    $('rtmDgYPhases').value = d.y.phases || '';
    // The pH held: one number, no range.
    const held = d.y.kind === 'pHheld';
    $('rtmDgYFromWord').hidden = held;
    $('rtmDgYRange').hidden = held;
    $('rtmDgYFrom').setAttribute('aria-label', held ? 'the pH' : 'from');
    $('rtmDgGo').disabled = state.dgBusy;
  }

  /** The show menu for what was worked out: a range of one thing, or a grid of two. */
  function renderDgShow() {
    const bar = $('rtmDgShowBar');
    bar.hidden = !state.dgResult;
    if (!state.dgResult) return;
    const two = !!state.dgResult.reply.y;
    // A ladder of the couples: along pe or Eh, the pH held, where the model has a couple.
    const ladder = !two && (state.dgResult.axes[0].kind === 'pe' || state.dgResult.axes[0].kind === 'Eh') && state.dgResult.pHAt !== null
      && !!(state.dgResult.composition && state.dgResult.composition.couples && state.dgResult.composition.couples.length);
    // The couples' lines: over pH and pe or Eh, where the model has a couple.
    const kinds = state.dgResult.axes.map((ax) => ax.kind);
    const lines = two && kinds.includes('pH') && (kinds.includes('pe') || kinds.includes('Eh'))
      && !!(state.dgResult.composition && state.dgResult.composition.couples && state.dgResult.composition.couples.length);
    const opts = two
      ? [['predominance', 'the species that holds most of an element'], ['mixed', 'the species or the phase that holds most of an element'],
        ['phase', 'the phase furthest over saturation, or at it'],
        ['stable', 'the phases of an element, the most stable per mole of it'],
        ...(lines ? [['couples', 'the redox couples, as lines']] : []), ['contour', 'a species or a quantity, as contours']]
      : [...(state.dgResult.reply.sat ? [['solubility', 'what dissolves: the total at saturation']] : []),
        ...(ladder && !state.dgResult.reply.sat ? [['ladder', 'the redox couples, as a ladder']] : []),
        ['shares', 'the species of an element, as shares'], ['logc', 'the species of an element, as log concentrations'],
        ['si', 'the saturation indices'], ['quantity', 'a species or a quantity']];
    const d = state.dg;
    if (!opts.some(([v]) => v === d.show)) d.show = opts[0][0];
    $('rtmDgShow').innerHTML = opts.map(([v, t]) => `<option value="${v}"${v === d.show ? ' selected' : ''}>${esc(t)}</option>`).join('');
    // Of a saturation with several phases, the views of one water are of the phase chosen.
    const sats = state.dgResult.reply.sat || [];
    if (!(d.satAt < sats.length)) d.satAt = 0;
    $('rtmDgSatWrap').hidden = !(sats.length > 1 && d.show !== 'solubility');
    $('rtmDgSat').innerHTML = sats.map((x, j) => `<option value="${j}"${j === d.satAt ? ' selected' : ''}>${esc(dgSatName(x))}</option>`).join('');
    const C = state.dgResult.composition;
    // For the most stable phase, the elements two phases or more are made of; else those two species or more hold.
    const els = d.show === 'stable' ? dgStableElements()
      : C ? C.elements.filter((e) => (d.in === 'all' ? e.terms : e.terms.filter((tm) => tm[2] === 'water')).length > 1)
        .map((e) => e.el) : [];
    if (els.length && !els.includes(d.el)) d.el = els[0];
    $('rtmDgEl').innerHTML = els.length ? els.map((e) => `<option value="${esc(e)}"${e === d.el ? ' selected' : ''}>${esc(e)}</option>`).join('')
      : '<option value="">none</option>';
    $('rtmDgIn').value = d.in;
    const byEl = ['shares', 'logc', 'predominance', 'mixed', 'stable'].includes(d.show);
    $('rtmDgElWrap').hidden = !byEl;
    // Species and phases: the species in the water, the phases beside them.
    $('rtmDgInWrap').hidden = !(byEl || d.show === 'ladder' || d.show === 'couples') || d.show === 'stable' || d.show === 'mixed';
    $('rtmDgQWrap').hidden = !(d.show === 'quantity' || d.show === 'contour');
    if (!speciesNames().includes(d.q) && !(quantityOf(d.q) && !quantityOf(d.q).of)) d.q = quantityOf('pH') ? 'pH' : (speciesNames()[0] || '');
    $('rtmDgQ').innerHTML = pickerOptions(d.q, false);
  }

  /** The elements two phases or more are made of, aluminium first where it is one: what a stability diagram weighs by. */
  function dgStableElements() {
    const count = new Map();
    for (const q of quantityList()) {
      if (!q.key.startsWith('SI(') || !q.makeup) continue;
      for (const el of Object.keys(q.makeup)) count.set(el, (count.get(el) || 0) + 1);
    }
    const els = [...count].filter(([, n]) => n > 1).map(([el]) => el).sort();
    return els.includes('Al') ? ['Al', ...els.filter((el) => el !== 'Al')] : els;
  }

  /** Reads the calculation's controls into state.dg; a kind changed starts its range afresh. */
  function readDg() {
    const d = state.dg;
    d.cell = Number($('rtmDgCell').value) || 0;
    d.at = $('rtmDgAt').value === 'end' ? 'end' : 'start';
    for (const [axis, key] of [['X', 'x'], ['Y', 'y']]) {
      const ax = d[key];
      const kind = $(`rtmDg${axis}Kind`).value;
      if (kind !== ax.kind) {
        ax.kind = kind;
        if (DG_RANGES[kind]) [ax.from, ax.to] = DG_RANGES[kind];
        ax.sp = '';
        continue;
      }
      ax.sp = $(`rtmDg${axis}Sp`).value;
      ax.from = $(`rtmDg${axis}From`).value.trim();
      ax.to = $(`rtmDg${axis}To`).value.trim();
      ax.n = $(`rtmDg${axis}N`).value.trim();
    }
    d.y.phases = $('rtmDgYPhases').value.trim();
  }

  async function dgGo() {
    if (state.dgBusy) return;
    if (!state.compiled) { setStatus('The model does not compile: there is nothing to work out a diagram of.', 'error'); return; }
    const d = state.dg;
    const axis = (ax) => ({ kind: ax.kind, species: ax.sp, from: typedNumber(ax.from), to: typedNumber(ax.to), n: Math.round(Number(ax.n)) });
    // The pH held at a number, where nothing varied is the pH: the water speciated at it at every point.
    const held = d.y.kind === 'pHheld';
    // At saturation with each phase named, or with every phase of the model: against the one thing varied.
    const atSat = d.y.kind === 'sat';
    const axes = [axis(d.x), ...(d.y.kind && !held && !atSat ? [axis(d.y)] : [])];
    const bad = axes.find((ax) => !Number.isFinite(ax.from) || !Number.isFinite(ax.to) || !(ax.n >= 2 && ax.n <= 400));
    if (bad) { setStatus('Each axis needs a from, a to and from 2 to 400 points.', 'error'); return; }
    let sat = null;
    if (atSat) {
      if (d.x.kind === 'tot') {
        setStatus('A total varied cannot be set by a saturation as well: vary the pH, the pe, an Eh or an activity.', 'error');
        return;
      }
      const named = d.y.phases.split(/[,;]/).map((x) => x.trim()).filter(Boolean);
      const items = named.length ? named : quantityList().filter((q) => q.key.startsWith('SI(')).map((q) => q.key.slice(3, -1));
      if (!items.length) { setStatus('The model has no phase to hold the water at saturation with: give one in <PHASES>.', 'error'); return; }
      sat = [];
      for (const item of items) {
        const m = /^(\S+)(?:\s+([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?))?$/.exec(item);
        if (!m) {
          setStatus(`"${item}": a phase's name, and after it the saturation index to hold it at where that is not 0: CO2(g) -3.5.`, 'error');
          return;
        }
        sat.push({ phase: m[1], si: m[2] === undefined ? 0 : Number(m[2]) });
      }
    }
    const pHAt = held ? typedNumber(String(d.y.from).trim() || NaN) : null;
    if (held && !Number.isFinite(pHAt)) { setStatus('The pH to hold the water at is a number: 7, say.', 'error'); return; }
    if (held && d.x.kind === 'pH') { setStatus('The pH is what is varied: it cannot be held as well.', 'error'); return; }
    const r = state.result;
    if (d.at === 'end' && !r) { setStatus('Run the model first: the water as it ends the run is what the run leaves.', 'error'); return; }
    const text = d.at === 'end' ? ((state.ran && state.ran.text) || state.text) : state.text;
    const stride = (state.compiled && state.compiled.stride) || 1;
    // As it was asked for: the text and the cell can be changed while it is worked out.
    const { composition } = state.compiled;
    const { at, cell } = d;
    state.dgBusy = true;
    $('rtmDgGo').disabled = true;
    $('rtmStop').disabled = false;
    const started = Date.now();
    setStatus(`Working out the diagram: ${(axes.reduce((n, ax) => n * ax.n, 1) * (sat ? sat.length : 1)).toLocaleString()} points…`);
    try {
      const reply = await askAboutRun(r, { type: 'diagram', text, at, cell: cell * stride, axes,
        ...(held ? { pHAt } : {}), ...(sat ? { sat } : {}), ...(at === 'end' ? { runKey: r.runKey } : {}) },
      (p) => { setProgress(p.frac); setStatus(`Working out the diagram: ${p.done.toLocaleString()} of ${p.npts.toLocaleString()} points…`); });
      const said = `Diagram worked out in ${((Date.now() - started) / 1000).toFixed(2)} s: `
        + `${(reply.n1 * reply.n2 * (reply.sat ? reply.sat.length : 1)).toLocaleString()} points`
        + `${reply.failed ? `, ${reply.failed.toLocaleString()} of which did not settle and are left blank` : ''}.`;
      // What the boundaries of a map are worked out from, and each map's once they are: null where they could not be.
      state.dgResult = { reply, axes, composition, at, cell, text, cellIndex: cell * stride,
        runKey: at === 'end' ? r.runKey : null, said, saidKind: reply.failed ? 'warn' : 'ok', bounds: new Map(), pHAt,
        ladders: new Map(), couples: new Map() };
      // A saturation opens on what dissolves, its element's species ready for the other views.
      if (reply.sat) { d.show = 'solubility'; d.el = reply.sat[0].el; d.satAt = 0; }
      setProgress(null);
      setStatus(said, state.dgResult.saidKind);
      renderDgShow();
      drawDg();
    } catch (e) {
      setProgress(null);
      setStatus(`The diagram could not be worked out: ${e.message}`, 'error');
    } finally {
      state.dgBusy = false;
      $('rtmDgGo').disabled = false;
      // The boundaries of the map drawn may be on their way already.
      $('rtmStop').disabled = !state.running && !state.dgBoundsAsked && !state.dgLadderAsked;
    }
  }

  /** The phase a saturation's views are of, by name and, where it is not 0, its index. */
  const dgSatName = (s) => `${s.phase}${s.si ? `, SI ${s.si}` : ''}`;

  /** The worked-out waters as the views read them: of a saturation, those at saturation with the phase chosen. */
  function dgReply() {
    const rp = state.dgResult.reply;
    if (!rp.sat) return rp;
    const s = rp.sat[Math.min(Math.max(0, state.dg.satAt | 0), rp.sat.length - 1)];
    return { ...rp, states: s.states, quant: s.quant, failed: s.failed, satOf: s };
  }

  /** A value of a point: a species' concentration, or a quantity. */
  function dgValue(key, p) {
    const rp = dgReply();
    const k = rp.species.indexOf(key);
    if (k >= 0 && !isQuantity(key)) return rp.states[p * rp.ns + k];
    const q = rp.keys.indexOf(key);
    return q >= 0 ? rp.quant[p * rp.nq + q] : NaN;
  }

  /** The terms of an element the chart draws: in the water, or the whole cell. */
  function dgTerms(el) {
    const C = state.dgResult.composition;
    const e = C && C.elements.find((x) => x.el === el);
    if (!e) return [];
    return state.dg.in === 'all' ? e.terms : e.terms.filter((tm) => tm[2] === 'water');
  }

  const DG_PALETTE = ['#1f77b4', '#ff7f0e', '#2ca02c', '#d62728', '#9467bd', '#8c564b', '#e377c2', '#7f7f7f', '#bcbd22', '#17becf',
    '#aec7e8', '#ffbb78', '#98df8a', '#ff9896', '#c5b0d5', '#c49c94', '#f7b6d2', '#c7c7c7', '#dbdb8d', '#9edae5'];

  /** What an axis of a diagram is of (WHAT AN AXIS IS OF, rtm-ui-charts.js): what is varied, from where to where. */
  const dgStretch = (axis, at) => stretchOf(dgLabel(axis), at[at.length - 1], at[0]);

  function drawDg() {
    if (typeof Plotly === 'undefined') return;
    const plot = $('rtmChartDg');
    const empty = $('rtmDgEmpty');
    const note = $('rtmDgNote');
    dgTableNow = null;
    const fail = (text) => { Plotly.purge(plot); plot.hidden = true; empty.hidden = false; empty.textContent = text; note.textContent = ''; };
    if (!state.dgResult) { fail('Choose what to vary and work it out: the water of a cell held at each value and speciated by the model\'s '
      + 'own relations, as PhreePlot does with PHREEQC\'s.'); return; }
    empty.hidden = true;
    plot.hidden = false;
    const rp = dgReply();
    const d = state.dg;
    const [ax, ay] = state.dgResult.axes;
    const sats = state.dgResult.reply.sat || null;
    const where = `cell ${state.dgResult.cell} as it ${state.dgResult.at === 'end' ? 'ends the run' : 'starts'}`
      + `${rp.pHHeld !== null && rp.pHHeld !== undefined ? `, its pH held at ${rp.pHHeld.toFixed(3)}` : ''}`
      + `${rp.satOf && d.show !== 'solubility' ? `, at saturation with ${dgSatName(rp.satOf)}` : ''}`;
    const names = rp.species;
    const layout = baseLayout();
    layout.hovermode = 'closest';
    layout.xaxis.title = { text: dgLabel(ax), font: { size: 11 } };
    const xs = Array.from(rp.x);
    layout.xaxis.uirevision = dgStretch(ax, xs);
    if (!rp.y && d.show === 'ladder') { drawDgLadder(plot, note, fail, where); return; }
    if (!rp.y) {
      const traces = [];
      const cols = [];
      if (d.show === 'solubility' && sats) {
        /*
          What dissolves: at each point, each phase's element at the total
          that holds the phase at saturation, its log; with one phase, each
          species of the element beside it, what it holds of it -- 2 for
          Al2(OH)2+4 -- so that the species add up to the total.
        */
        const C = state.dgResult.composition;
        const waterTerms = (el) => {
          const e = C && C.elements.find((x) => x.el === el);
          return e ? e.terms.filter((tm) => tm[2] === 'water') : [];
        };
        const logOf = (v) => (Number.isFinite(v) && v > 0 ? Math.log10(v) : null);
        for (const sx of sats) {
          const terms = waterTerms(sx.el);
          cols.push([`${sx.el} dissolved, at saturation with ${dgSatName(sx)}`, xs.map((_, p) => logOf(terms.reduce(
            (acc, [k, n]) => acc + n * sx.states[p * rp.ns + k], 0))), { width: 2.6 }]);
        }
        if (sats.length === 1) {
          for (const [k, n] of waterTerms(sats[0].el)) {
            cols.push([`${n === 1 ? '' : `${n} `}${names[k]}`, xs.map((_, p) => logOf(n * sats[0].states[p * rp.ns + k])),
              { width: 1.2, dash: 'dot' }]);
          }
        }
        layout.yaxis.title = { text: 'log concentration (mol/kgw)', font: { size: 11 } };
      } else if (d.show === 'shares' || d.show === 'logc') {
        const terms = dgTerms(d.el);
        if (terms.length < 2) { fail(`No two species hold ${d.el || 'an element'} ${d.in === 'all' ? 'in the cell' : 'in the water'}.`); return; }
        const totals = xs.map((_, p) => terms.reduce((s, [k, n]) => s + n * Math.max(0, rp.states[p * rp.ns + k]), 0));
        for (const [k, n, wh] of terms) {
          const label = wh === 'water' ? names[k] : `${names[k]}, ${WHERE_LABELS[wh]}`;
          const y = xs.map((_, p) => {
            const c = rp.states[p * rp.ns + k];
            if (!Number.isFinite(c)) return null;
            return d.show === 'shares' ? (totals[p] > 0 ? (100 * n * Math.max(0, c)) / totals[p] : null) : (c > 0 ? Math.log10(c) : null);
          });
          // A species never 1 % of the element is left off the shares; every one is on the logs.
          if (d.show === 'shares' && !y.some((v) => v !== null && v >= 1)) continue;
          cols.push([label, y]);
        }
        layout.yaxis.title = { text: d.show === 'shares' ? `share of the ${d.el} ${d.in === 'all' ? 'in the cell' : 'dissolved'} (%)`
          : 'log concentration (mol/kgw)', font: { size: 11 } };
        if (d.show === 'shares') layout.yaxis.range = [0, 102];
      } else if (d.show === 'si') {
        const keys = rp.keys.filter((key) => key.startsWith('SI('));
        if (!keys.length) { fail('The model has no phase to give a saturation index of: <PHASES>, or a mineral in <EQUILIBRIUM>.'); return; }
        for (const key of keys) cols.push([key, xs.map((_, p) => { const v = dgValue(key, p); return Number.isFinite(v) ? v : null; })]);
        layout.yaxis.title = { text: 'saturation index', font: { size: 11 } };
        layout.shapes = [{ type: 'line', xref: 'paper', x0: 0, x1: 1, y0: 0, y1: 0, line: { color: themeColors().text, width: 1, dash: 'dot' } }];
      } else {
        const key = d.q;
        const q = isQuantity(key) ? quantityOf(key) : null;
        const logged = !q || q.axis === 'conc';
        cols.push([labelOf(key), xs.map((_, p) => { const v = dgValue(key, p); return Number.isFinite(v) && (!logged || v > 0) ? v : null; })]);
        layout.yaxis.type = logged ? 'log' : 'linear';
        layout.yaxis.title = { text: q ? `${q.label}${q.unit && !q.label.includes(q.unit) ? ` (${q.unit})` : ''}` : `${key} (mol/kgw)`,
          font: { size: 11 } };
      }
      // (A log concentration is one whichever element's it is.)
      layout.yaxis.uirevision = [d.show, d.el, d.in, d.q].join('|');
      cols.forEach(([label, y, style], q) => traces.push({ type: 'scatter', mode: 'lines', name: label, x: xs, y,
        line: { color: DG_PALETTE[q % DG_PALETTE.length], width: 1.8, ...(style || {}) },
        hovertemplate: `${esc(label)}: %{y:.4g}<extra></extra>` }));
      // What <DATA> measured of the quantity drawn, in a table against the same thing in the same cell's water: its points.
      let measured = 0;
      let ownWater = 0;
      if (d.show === 'quantity' && !sats) {
        for (const tab of (state.compiled && state.compiled.data) || []) {
          const j = tab.kind === 'speciation' && tab.axis === ax.kind && (ax.kind !== 'tot' || tab.species === ax.species)
            && (tab.cell || 0) === state.dgResult.cell ? tab.columns.indexOf(d.q) : -1;
          if (j < 0) continue;
          // A water of the table's own, Zn+2 = 1e-4, or held at a pH other than the one drawn's, is not the one drawn: its
          // measurements are the Fit's to draw.
          const tabPH = tab.pH !== null && tab.pH !== undefined ? tab.pH : null;
          const drawnPH = state.dgResult.pHAt !== null && state.dgResult.pHAt !== undefined ? state.dgResult.pHAt : null;
          if ((tab.water && tab.water.length) || tabPH !== drawnPH) { ownWater++; continue; }
          const rows = tab.rows.filter((row) => row[j + 1] !== null);
          measured += rows.length;
          // A total, measured in mol/kgw, where the diagram's axis is its log.
          traces.push({ type: 'scatter', mode: 'markers', name: `${labelOf(d.q)}, measured`,
            x: rows.map((row) => (ax.kind === 'tot' ? Math.log10(row[0]) : row[0])),
            y: rows.map((row) => row[j + 1]), marker: { size: 8, symbol: 'circle-open', color: DG_PALETTE[0], line: { width: 1.6 } },
            hovertemplate: `${esc(labelOf(d.q))}, measured: %{y:.4g}<extra></extra>` });
        }
      }
      Plotly.react(plot, traces, layout, PLOT_CONFIG);
      dgTableNow = { head: [dgLabel(ax), ...cols.map(([label]) => label)], rows: xs.map((x, p) => [x, ...cols.map(([, y]) => y[p])]),
        name: d.show === 'solubility' ? `rtm_solubility_${ax.kind}` : `rtm_diagram_${ax.kind}` };
      if (d.show === 'solubility' && sats) {
        const blank = sats.reduce((acc, sx) => acc + sx.failed, 0);
        note.textContent = `${where}; ${xs.length} points, at each ${sats.map((sx) => `the ${sx.el} set by ${dgSatName(sx)}`).join(', ')}`
          + `${blank ? `; ${blank} left blank: they did not settle` : ''}`;
      } else {
        note.textContent = `${where}; ${xs.length} points${rp.failed ? `, ${rp.failed} left blank: they did not settle` : ''}`
          + `${measured ? `; ${measured} measured, from <DATA>` : ''}`
          + `${ownWater ? `; ${ownWater} table${ownWater === 1 ? '' : 's'} of a water of ${ownWater === 1 ? 'its' : 'their'} own left to the Fit tab` : ''}`;
      }
      return;
    }
    // Two axes: a grid, y outer and x inner.
    if (d.show === 'couples') { drawDgCouples(plot, note, fail, where); return; }
    const ys = Array.from(rp.y);
    const n1 = rp.n1;
    const n2 = rp.n2;
    layout.yaxis.title = { text: dgLabel(ay), font: { size: 11 } };
    layout.yaxis.uirevision = dgStretch(ay, ys);
    layout.margin.r = 30;
    const shapes = [];
    if (d.show === 'contour') {
      const key = d.q;
      const q = isQuantity(key) ? quantityOf(key) : null;
      const logged = !q || q.axis === 'conc';
      // To 1e-9: a saturation index held at zero is zero to the rounding either side, which contours would draw as a maze.
      const z = ys.map((_, j) => xs.map((_, i) => {
        const v = dgValue(key, j * n1 + i);
        if (!Number.isFinite(v)) return null;
        const u = logged ? (v > 0 ? Math.log10(v) : null) : v;
        return u === null ? null : Math.round(u * 1e9) / 1e9 + 0;
      }));
      const title = `${logged ? 'log₁₀ ' : ''}${labelOf(key)}`;
      Plotly.react(plot, [{ type: 'contour', x: xs, y: ys, z, colorscale: 'Viridis', connectgaps: false,
        contours: { coloring: 'heatmap', showlabels: true, labelfont: { size: 10 } }, line: { width: 0.6 },
        colorbar: { title: { text: title, side: 'right', font: { size: 11 } }, thickness: 14, outlinewidth: 0, tickfont: { size: 10 } },
        hovertemplate: `${esc(dgLabel(ax))} %{x:.3g}<br>${esc(dgLabel(ay))} %{y:.3g}<br>${esc(title)} %{z:.4g}<extra></extra>` },
      ...dgWaterLines(ax, ay, xs, ys)], { ...layout, shapes }, PLOT_CONFIG);
      dgTableNow = { head: [`${dgLabel(ay)} \\ ${dgLabel(ax)}: ${title}`, ...xs], rows: ys.map((y, j) => [y, ...z[j]]),
        name: `rtm_diagram_${ax.kind}_${ay.kind}` };
      note.textContent = `${where}; ${n1} × ${n2} points${rp.failed ? `, ${rp.failed} left blank: they did not settle` : ''}`;
      return;
    }
    // A map of names: at each point, the species holding most of the element, or the phase furthest over saturation.
    const names2 = [];
    const at = new Array(n1 * n2).fill(-1);
    const share = new Array(n1 * n2).fill(null);
    let criterion;
    let nameOf;
    let satKeys = [];
    // Of species and phases, which fields are phases: their points read as an index per mole, the rest as a share.
    let solidNames = null;
    if (d.show === 'predominance') {
      const terms = dgTerms(d.el);
      if (terms.length < 2) { fail(`No two species hold ${d.el || 'an element'} ${d.in === 'all' ? 'in the cell' : 'in the water'}.`); return; }
      const termName = ([k, , wh]) => (wh === 'water' ? names[k] : `${names[k]} (${WHERE_LABELS[wh]})`);
      for (let p = 0; p < n1 * n2; p++) {
        let best = -1;
        let most = -Infinity;
        let sum = 0;
        for (let q = 0; q < terms.length; q++) {
          const [k, n] = terms[q];
          const v = n * rp.states[p * rp.ns + k];
          if (!Number.isFinite(v)) { best = -2; break; }
          sum += Math.max(0, v);
          if (v > most) { most = v; best = q; }
        }
        if (best < 0) continue;
        const label = termName(terms[best]);
        let c = names2.indexOf(label);
        if (c < 0) { c = names2.length; names2.push(label); }
        at[p] = c;
        share[p] = sum > 0 ? (100 * most) / sum : null;
      }
      criterion = { kind: 'predominance', terms: terms.map(([k, n]) => [k, n]) };
      nameOf = (lab) => termName(terms[lab]);
    } else if (d.show === 'mixed') {
      /*
        The species or the phase that holds most of the element: where the
        phase made of it most stable per mole of it -- its saturation index
        over its count of the element, a mineral of the model's there taken
        as at saturation -- is at saturation or over, that phase, the
        element held in a solid there; elsewhere the species dissolved
        holding most of it. A Pourbaix diagram with its solids, the element
        dissolved at the water's total, as the worker's boundaries take it.
      */
      const C = state.dgResult.composition;
      const e = C && C.elements.find((x) => x.el === d.el);
      const terms = e ? e.terms.filter((tm) => tm[2] === 'water') : [];
      const made = rp.keys.filter((key) => key.startsWith('SI(')).map((key) => {
        const q = quantityOf(key);
        return { key, n: (q && q.makeup && q.makeup[d.el]) || 0, q: rp.keys.indexOf(key), k: names.indexOf(key.slice(3, -1)) };
      }).filter((x) => x.n > 0);
      if (!terms.length) { fail(`No species dissolved holds ${d.el || 'an element'}.`); return; }
      if (!made.length) {
        fail(`No phase is made of ${d.el}: give one in <PHASES>, or draw the species that holds most of it.`);
        return;
      }
      const nt = terms.length;
      for (let p = 0; p < n1 * n2; p++) {
        let best = -1;
        let most = -Infinity;
        for (let j = 0; j < made.length; j++) {
          const x = made[j];
          let v = rp.quant[p * rp.nq + x.q];
          if (x.k >= 0 && rp.states[p * rp.ns + x.k] > 0) v = Math.max(0, v);
          v /= x.n;
          if (Number.isFinite(v) && v > most) { most = v; best = j; }
        }
        let label;
        if (best >= 0 && most >= 0) {
          label = made[best].key.slice(3, -1);
          share[p] = most;
        } else {
          let held = -1;
          let amount = -Infinity;
          let sum = 0;
          for (let q = 0; q < nt; q++) {
            const v = terms[q][1] * rp.states[p * rp.ns + terms[q][0]];
            if (!Number.isFinite(v)) { held = -2; break; }
            sum += Math.max(0, v);
            if (v > amount) { amount = v; held = q; }
          }
          if (held < 0) continue;
          label = names[terms[held][0]];
          share[p] = sum > 0 ? (100 * amount) / sum : null;
        }
        let c = names2.indexOf(label);
        if (c < 0) { c = names2.length; names2.push(label); }
        at[p] = c;
      }
      criterion = { kind: 'mixed', terms: terms.map(([k, n]) => [k, n]), keys: made.map((x) => x.key), per: made.map((x) => x.n) };
      nameOf = (lab) => (lab < nt ? names[terms[lab][0]] : made[lab - nt].key.slice(3, -1));
      solidNames = new Set(made.map((x) => x.key.slice(3, -1)));
    } else if (d.show === 'stable') {
      /*
        Each phase of the element weighed per mole of it: its saturation index
        over its count of the element, the largest the phase the rest would
        turn into with the element kept in the solids -- whatever is dissolved
        of it, which the weighing cancels -- as Garrels and Christ draw them.
      */
      const made = rp.keys.filter((key) => key.startsWith('SI(')).map((key) => {
        const q = quantityOf(key);
        return { key, n: (q && q.makeup && q.makeup[d.el]) || 0 };
      });
      const mine = made.filter((x) => x.n > 0);
      if (mine.length < 2) { fail(`No two phases are made of ${d.el || 'an element'}: <PHASES>, or minerals in <EQUILIBRIUM>.`); return; }
      for (let p = 0; p < n1 * n2; p++) {
        let best = null;
        let most = -Infinity;
        for (const { key, n } of mine) {
          const v = rp.quant[p * rp.nq + rp.keys.indexOf(key)] / n;
          if (Number.isFinite(v) && v > most) { most = v; best = key; }
        }
        if (best === null) continue;
        const label = best.slice(3, -1);
        let c = names2.indexOf(label);
        if (c < 0) { c = names2.length; names2.push(label); }
        at[p] = c;
        share[p] = most;
      }
      criterion = { kind: 'phase', keys: mine.map((x) => x.key), per: mine.map((x) => x.n) };
      nameOf = (lab) => mine[lab].key.slice(3, -1);
      // A phase without it that comes to saturation on the map -- quartz, say -- is a line across it where it does.
      satKeys = made.filter((x) => x.n === 0).map((x) => x.key).filter((key) => {
        const v = Array.from({ length: n1 * n2 }, (_, p) => rp.quant[p * rp.nq + rp.keys.indexOf(key)]).filter(Number.isFinite);
        return v.some((u) => u > 0) && v.some((u) => u < 0);
      });
    } else {
      const keys = rp.keys.filter((key) => key.startsWith('SI('));
      if (!keys.length) { fail('The model has no phase to give a saturation index of: <PHASES>, or a mineral in <EQUILIBRIUM>.'); return; }
      for (let p = 0; p < n1 * n2; p++) {
        let best = null;
        let most = -Infinity;
        for (const key of keys) {
          const v = rp.quant[p * rp.nq + rp.keys.indexOf(key)];
          if (Number.isFinite(v) && v > most) { most = v; best = key; }
        }
        if (best === null) continue;
        // A mineral present is held at saturation, its SI zero to the rounding either side: that is it, not none.
        const label = most >= -1e-6 ? best.slice(3, -1) : 'none over saturation';
        let c = names2.indexOf(label);
        if (c < 0) { c = names2.length; names2.push(label); }
        at[p] = c;
        share[p] = most;
      }
      criterion = { kind: 'phase', keys };
      nameOf = (lab) => (lab === keys.length ? 'none over saturation' : keys[lab].slice(3, -1));
    }
    // The boundaries between the fields, found by the worker once the map is drawn: until they come, the map is its points.
    const sig = JSON.stringify(criterion);
    const bounds = state.dgResult.bounds.get(sig) || null;
    if (!state.dgResult.bounds.has(sig)) dgAskBounds(sig, criterion);
    // A saturation line is where the phase's index is zero: the boundary of its own map with none, asked for after the fields.
    const satAsk = satKeys.map((key) => { const cr = { kind: 'phase', keys: [key] }; return { key, sig: JSON.stringify(cr), cr }; });
    if (bounds) {
      const next = satAsk.find((x) => !state.dgResult.bounds.has(x.sig));
      if (next) dgAskBounds(next.sig, next.cr);
    }
    // A field found only between the points has a colour of its own too.
    if (bounds) for (const f of bounds.fields) if (!names2.includes(nameOf(f.label))) names2.push(nameOf(f.label));
    const m = names2.length;
    const colors = names2.map((nm, c) => (nm === 'none over saturation' ? themeColors().grid : DG_PALETTE[c % DG_PALETTE.length]));
    const scale = m === 1 ? [[0, colors[0]], [1, colors[0]]] : colors.flatMap((col, c) => [[c / m, col], [(c + 1) / m, col]]);
    const z = ys.map((_, j) => xs.map((_, i) => (at[j * n1 + i] >= 0 ? at[j * n1 + i] : null)));
    const text = ys.map((_, j) => xs.map((_, i) => {
      const p = j * n1 + i;
      if (at[p] < 0) return 'did not settle';
      if (d.show === 'stable' || (solidNames && solidNames.has(names2[at[p]]))) return `${names2[at[p]]}, SI over its ${d.el} ${(share[p] + 0).toFixed(2)}`;
      if (d.show === 'mixed') return `${names2[at[p]]}: ${share[p] === null ? '' : `${share[p].toFixed(1)} % of the ${d.el} dissolved`}`;
      return d.show === 'predominance' ? `${names2[at[p]]}: ${share[p] === null ? '' : `${share[p].toFixed(1)} %`}`
        : `${names2[at[p]]}${names2[at[p]] === 'none over saturation' ? `, the nearest SI ${share[p].toFixed(2)}` : `, SI ${(share[p] + 0).toFixed(2)}`}`;
    }));
    // Each field's name where it is: inside its outline, or else at the point of it nearest its middle.
    const gridSpot = (c) => {
      let si = 0;
      let sj = 0;
      let cnt = 0;
      for (let p = 0; p < n1 * n2; p++) if (at[p] === c) { si += p % n1; sj += Math.floor(p / n1); cnt++; }
      if (!cnt) return null;
      const ci = si / cnt;
      const cj = sj / cnt;
      let bestP = -1;
      let gap = Infinity;
      for (let p = 0; p < n1 * n2; p++) {
        if (at[p] !== c) continue;
        const g = (p % n1 - ci) ** 2 + (Math.floor(p / n1) - cj) ** 2;
        if (g < gap) { gap = g; bestP = p; }
      }
      return [xs[bestP % n1], ys[Math.floor(bestP / n1)]];
    };
    const spots = names2.map((nm, c) => {
      const f = bounds && bounds.fields.find((fd) => nameOf(fd.label) === nm);
      return (f && dgFieldSpot(f)) || gridSpot(c);
    });
    layout.annotations = names2.map((nm, c) => (spots[c] ? { x: spots[c][0], y: spots[c][1], text: esc(nm), showarrow: false,
      font: { size: 11, color: '#111' }, bgcolor: 'rgba(255,255,255,0.7)', borderpad: 2 } : null)).filter(Boolean);
    const traces = [{ type: 'heatmap', x: xs, y: ys, z, text, zmin: -0.5, zmax: m - 0.5, colorscale: scale, showscale: false,
      hovertemplate: `${esc(dgLabel(ax))} %{x:.3g}<br>${esc(dgLabel(ay))} %{y:.3g}<br>%{text}<extra></extra>` }];
    if (bounds) {
      // Each field the shape its outlines bound, the largest first so that a field inside another is drawn over it; the
      // boundaries over them all. The points under them still answer the pointer.
      for (const f of [...bounds.fields].sort((p, q) => q.gross - p.gross)) {
        const col = colors[names2.indexOf(nameOf(f.label))];
        const x = [];
        const y = [];
        f.loops.forEach((lp, q) => {
          if (q) { x.push(null); y.push(null); }
          x.push(...lp.x, lp.x[0]);
          y.push(...lp.y, lp.y[0]);
        });
        traces.push({ type: 'scatter', mode: 'lines', name: nameOf(f.label), x, y, fill: 'toself', fillcolor: col,
          line: { color: col, width: 0.5 }, hoverinfo: 'skip', showlegend: false });
      }
      const bx = [];
      const by = [];
      bounds.lines.forEach((ln, q) => {
        if (q) { bx.push(null); by.push(null); }
        bx.push(...ln.x);
        by.push(...ln.y);
      });
      traces.push({ type: 'scatter', mode: 'lines', name: 'boundaries', x: bx, y: by, line: { color: themeColors().text, width: 1.2 },
        hoverinfo: 'skip', showlegend: false });
      layout.xaxis.range = [Math.min(...xs), Math.max(...xs)];
      layout.yaxis.range = [Math.min(...ys), Math.max(...ys)];
    }
    // The saturation lines, dotted, each named where it leaves the map at the top.
    const lined = [];
    for (const { key, sig: lsig } of satAsk) {
      const lb = state.dgResult.bounds.get(lsig);
      if (!lb || !lb.lines.length) continue;
      const lx = [];
      const lyy = [];
      lb.lines.forEach((ln, q) => {
        if (q) { lx.push(null); lyy.push(null); }
        lx.push(...ln.x);
        lyy.push(...ln.y);
      });
      const nm = key.slice(3, -1);
      traces.push({ type: 'scatter', mode: 'lines', name: `${nm} at saturation`, x: lx, y: lyy, showlegend: false,
        line: { color: themeColors().text, width: 1.2, dash: 'dot' }, hovertemplate: `${esc(nm)} at saturation<extra></extra>` });
      let top = 0;
      lyy.forEach((v, q) => { if (v !== null && v > lyy[top]) top = q; });
      layout.annotations.push({ x: lx[top], y: lyy[top], text: esc(nm), showarrow: false, yanchor: 'top', xanchor: 'left',
        xshift: 3, font: { size: 10, color: themeColors().text } });
      lined.push(nm);
    }
    Plotly.react(plot, [...traces, ...dgWaterLines(ax, ay, xs, ys)], layout, PLOT_CONFIG);
    const counts = names2.map((nm, c) => [nm, at.filter((v) => v === c).length]).filter(([, k]) => k > 0);
    dgTableNow = { head: [dgLabel(ax), dgLabel(ay), d.show === 'predominance' ? `the species holding most of the ${d.el}`
      : d.show === 'mixed' ? `the species or the phase holding most of the ${d.el}`
        : d.show === 'stable' ? `the phase most stable per mole of ${d.el}` : 'the phase furthest over saturation, or at it',
    d.show === 'predominance' ? 'its share (%)' : d.show === 'mixed' ? `a species' share of the ${d.el} dissolved (%), or a phase's SI over its ${d.el}`
      : d.show === 'stable' ? `its SI over its ${d.el}` : 'its SI'],
    rows: at.map((c, p) => [xs[p % n1], ys[Math.floor(p / n1)], c >= 0 ? names2[c] : null, share[p]]),
    name: `rtm_diagram_${d.show}` };
    if (bounds) {
      // The Excel workbook's second sheet: each boundary's points, and where three fields meet.
      const rows = [];
      bounds.lines.forEach((ln, q) => ln.x.forEach((x, i) => rows.push([q + 1, nameOf(ln.a), nameOf(ln.b), x, ln.y[i]])));
      bounds.junctions.filter((jn) => jn.solved).forEach((jn) => rows.push(['where three meet', ...jn.labels.map(nameOf), jn.x, jn.y]));
      dgTableNow.extra = [{ name: 'boundaries', head: ['boundary', 'between', 'and', dgLabel(ax), dgLabel(ay)], rows }];
    }
    const meet = bounds ? bounds.junctions.filter((jn) => jn.solved).length : 0;
    note.textContent = `${where}; ${n1} × ${n2} points: ${counts.map(([nm, k]) => `${nm} ${k}`).join(', ')}`
      + `${rp.failed ? `; ${rp.failed} left blank: they did not settle` : ''}`
      + (bounds ? `; the boundaries between them found to 1e-10${meet ? `, and ${meet} point${meet === 1 ? '' : 's'} where three fields meet` : ''}`
        : state.dgBoundsAsked && state.dgBoundsAsked.res === state.dgResult && state.dgBoundsAsked.sig === sig ? '; finding the boundaries between them…' : '')
      + (lined.length ? `; dotted, where ${lined.join(' and ')} ${lined.length === 1 ? 'is' : 'are'} at saturation` : '');
  }

  /**
   * Where a field's name goes: the middle of its largest outline, if that is
   * inside the field -- inside an odd number of its outlines, a field within
   * it being a hole -- or null.
   */
  function dgFieldSpot(f) {
    let big = null;
    let most = 0;
    for (const lp of f.loops) {
      let a = 0;
      let cx = 0;
      let cy = 0;
      for (let q = 0; q < lp.x.length; q++) {
        const r = (q + 1) % lp.x.length;
        const cr = lp.x[q] * lp.y[r] - lp.x[r] * lp.y[q];
        a += cr;
        cx += (lp.x[q] + lp.x[r]) * cr;
        cy += (lp.y[q] + lp.y[r]) * cr;
      }
      if (Math.abs(a) > most) { most = Math.abs(a); big = [cx / (3 * a), cy / (3 * a)]; }
    }
    if (!big) return null;
    const [px, py] = big;
    let inside = false;
    for (const lp of f.loops) {
      const n = lp.x.length;
      for (let q = 0, r = n - 1; q < n; r = q++) {
        if ((lp.y[q] > py) !== (lp.y[r] > py) && px < ((lp.x[r] - lp.x[q]) * (py - lp.y[q])) / (lp.y[r] - lp.y[q]) + lp.x[q]) inside = !inside;
      }
    }
    return inside ? big : null;
  }

  /**
   * What the worker finds between the points of diagram `res` (`type`, with
   * `more` of its own), the status saying how far it has come in `doing`'s
   * words. The water the diagram held is held again between its points, so a
   * diagram of the water as a run left it needs that run still: the run on
   * show goes with the question where the worker has let it go.
   */
  function dgFind(res, type, more, doing, of = '') {
    return askAboutRun(state.result, { type, text: res.text, at: res.at, cell: res.cellIndex, axes: res.axes,
      grid: res.reply.states, ...more, ...(res.at === 'end' ? { runKey: res.runKey } : {}) },
    (p) => {
      setProgress(p.frac);
      setStatus(`${doing}: ${p.done.toLocaleString()} of ${p.npts.toLocaleString()}${of}…`);
    });
  }

  /**
   * Asks the worker for the boundaries of the map on show (rtmDiagramBounds
   * in rtm-worker.js), one map at a time: when they come the chart is drawn
   * again, and asks for whatever it shows then.
   */
  async function dgAskBounds(sig, criterion) {
    const res = state.dgResult;
    if (!res || state.dgBoundsAsked) return;
    if (res.at === 'end' && !(state.result && state.result.runKey === res.runKey)) return;
    state.dgBoundsAsked = { res, sig };
    const started = Date.now();
    $('rtmStop').disabled = false;
    try {
      const reply = await dgFind(res, 'diagramBounds', { criterion }, "Finding the diagram's boundaries", ' edges between its points');
      res.bounds.set(sig, reply);
      if (state.dgResult === res) {
        const meet = reply.junctions.filter((jn) => jn.solved).length;
        const found = `found in ${((Date.now() - started) / 1000).toFixed(2)} s`
          + `${meet ? `, with ${meet} point${meet === 1 ? '' : 's'} where three fields meet` : ''}`;
        // The first after the diagram goes with what was said of it.
        if (!res.boundsSaid) setStatus(`${res.said.replace(/\.$/, '')}; its boundaries ${found}.`, res.saidKind);
        else setStatus(`The diagram's boundaries ${found}.`, 'ok');
        res.boundsSaid = true;
      }
    } catch (e) {
      res.bounds.set(sig, null);
      if (state.dgResult === res) setStatus(`The diagram's boundaries could not be found: ${e.message}`, 'warn');
    } finally {
      setProgress(null);
      if (state.dgBoundsAsked && state.dgBoundsAsked.res === res) state.dgBoundsAsked = null;
      $('rtmStop').disabled = !state.running;
      if (state.dgResult) drawDg();
    }
  }

  /**
   * The redox couples as a ladder, as the textbooks draw one: each where it
   * turns over at the pH held -- the pe, or the Eh, at which the water holds
   * as much of the element in the couple's oxidised state as in its reduced
   * one, found by the worker between the diagram's points (rtmDiagramLadder)
   * -- a rung across, its oxidised species on the left and its reduced on
   * the right; where water gives way at 25 C, O2 and H2 at 1 atm, dashed;
   * and the water's own pe, dotted. A couple that does not turn over in the
   * range, or whose element the water has none of, is said in the note.
   */
  function drawDgLadder(plot, note, fail, where) {
    const res = state.dgResult;
    const rp = res.reply;
    const d = state.dg;
    const ax = res.axes[0];
    const C = res.composition;
    const inCell = d.in === 'all';
    const sig = `ladder|${d.in}`;
    const names = rp.species;
    const items = dgCoupleItems(C, inCell, names);
    const asked = items.filter((it) => !it.untold.length && it.hi.length && it.lo.length);
    if (!res.ladders.has(sig)) {
      Plotly.purge(plot);
      note.textContent = `${where}; finding where each couple turns over…`;
      dgAskCouples(sig, asked, false);
      return;
    }
    const lad = res.ladders.get(sig);
    if (!lad) { fail('Where the couples turn over could not be found: work the diagram out again.'); return; }
    const L = lad.reply;
    const isEh = ax.kind === 'Eh';
    const xs = Array.from(rp.x);
    const lo = Math.min(...xs);
    const hi = Math.max(...xs);
    const peOf = (v) => (isEh ? v / L.ehPe : v);
    const ehOf = (v) => (isEh ? v : v * L.ehPe);
    const said = (v) => (isEh ? `Eh ${v.toFixed(3)} V` : `pe ${v.toFixed(2)}`);
    const nameOf = (cp) => `${cp.ox.join(' + ')}/${cp.red.join(' + ')}`;
    const stateName = (el, v) => `${el}(${Number(v.toFixed(3))})`;
    const els = [...new Set(C.couples.map((cp) => cp.el))];
    const colourOf = (el) => DG_PALETTE[els.indexOf(el) % DG_PALETTE.length];
    const rungs = [];
    const above = [];
    const below = [];
    const none = [];
    lad.asked.forEach((it, q) => {
      const r = L.rungs[q];
      if (r.roots.length) for (const v of r.roots) rungs.push({ it, v });
      else if (r.first === null) none.push(it);
      // Reduced all the way up, it turns over above; oxidised all the way down, below.
      else if (r.first < 0 && r.last < 0) above.push(it);
      else if (r.first > 0 && r.last > 0) below.push(it);
      else none.push(it);
    });
    rungs.sort((a, b) => a.v - b.v);
    // The labels a line apart at least, pushed up from the lowest, then down from the top where they run past it.
    const gap = (hi - lo) * 0.045;
    const pos = rungs.map((r) => r.v);
    for (let i = 1; i < pos.length; i++) if (pos[i] - pos[i - 1] < gap) pos[i] = pos[i - 1] + gap;
    if (pos.length && pos[pos.length - 1] > hi - gap / 2) {
      pos[pos.length - 1] = hi - gap / 2;
      for (let i = pos.length - 2; i >= 0; i--) if (pos[i + 1] - pos[i] < gap) pos[i] = pos[i + 1] - gap;
    }
    const c = themeColors();
    const traces = [];
    const annotations = [];
    const label = (x, y, text, anchor, color) => annotations.push({ x, y, xref: 'x', yref: 'y', text: esc(text), showarrow: false,
      xanchor: anchor, yanchor: 'middle', font: { size: 11, color } });
    rungs.forEach(({ it, v }, i) => {
      const col = colourOf(it.cp.el);
      const hover = `${esc(nameOf(it.cp))}: ${stateName(it.cp.el, it.cp.hi)} over ${stateName(it.cp.el, it.cp.lo)}<br>`
        + `pe ${peOf(v).toFixed(4)}, Eh ${ehOf(v).toFixed(4)} V, at pH ${L.pHHeld}<extra></extra>`;
      traces.push({ type: 'scatter', mode: 'lines', x: [0.3, 0.7], y: [v, v], showlegend: false, line: { color: col, width: 2.4 },
        hovertemplate: hover });
      // Where a label was moved off its rung, a short line from the rung to it.
      if (Math.abs(pos[i] - v) > 1e-12) {
        for (const [a, z] of [[0.3, 0.27], [0.7, 0.73]]) {
          traces.push({ type: 'scatter', mode: 'lines', x: [a, z], y: [v, pos[i]], showlegend: false, hoverinfo: 'skip',
            line: { color: col, width: 0.8 } });
        }
      }
      const off = Math.abs(pos[i] - v) > 1e-12 ? 0.03 : 0;
      label(0.29 - off, pos[i], it.cp.ox.join(' + '), 'right', col);
      label(0.71 + off, pos[i], `${it.cp.red.join(' + ')}   ${said(v)}`, 'left', col);
    });
    // Where water gives way at 25 C, at the pH held: O2 above, H2 below, at 1 atm.
    const per25 = isEh ? RtmModel.ehPerPe(298.15) : 1;
    for (const [sum, text] of [[20.78, 'O₂ at 1 atm, 25 °C'], [0, 'H₂ at 1 atm, 25 °C']]) {
      const v = per25 * (sum - L.pHHeld);
      if (!(v >= lo && v <= hi)) continue;
      traces.push({ type: 'scatter', mode: 'lines', x: [0, 1], y: [v, v], showlegend: false, line: { color: c.text, width: 1.2, dash: 'dash' },
        hovertemplate: `water gives way: ${text}, ${said(v)}<extra></extra>` });
      annotations.push({ x: 1, y: v, xref: 'x', yref: 'y', text: `water and ${text}`, showarrow: false, xanchor: 'right',
        yanchor: sum ? 'bottom' : 'top', font: { size: 10, color: c.text } });
    }
    // The water itself, at its own pH.
    if (L.waterPe !== null && L.waterPe !== undefined) {
      const v = isEh ? L.waterPe * L.ehPe : L.waterPe;
      if (v >= lo && v <= hi) {
        const its = `this water, ${said(v)}${L.waterPH !== null ? ` at its own pH, ${L.waterPH.toFixed(2)}` : ''}`;
        traces.push({ type: 'scatter', mode: 'lines', x: [0, 1], y: [v, v], showlegend: false, line: { color: c.text, width: 1, dash: 'dot' },
          hovertemplate: `${esc(its)}<extra></extra>` });
        annotations.push({ x: 0, y: v, xref: 'x', yref: 'y', text: esc(its), showarrow: false, xanchor: 'left', yanchor: 'bottom',
          font: { size: 10, color: c.text } });
      }
    }
    const layout = baseLayout();
    layout.hovermode = 'closest';
    layout.xaxis = { visible: false, range: [0, 1], fixedrange: true };
    layout.yaxis = { ...layout.yaxis, title: { text: dgLabel(ax), font: { size: 11 } }, range: [lo, hi], zeroline: false };
    layout.annotations = annotations;
    Plotly.react(plot, traces, layout, PLOT_CONFIG);
    dgTableNow = { head: ['couple', 'oxidised', 'reduced', 'pe', 'Eh (V)'],
      rows: rungs.slice().reverse().map(({ it, v }) => [nameOf(it.cp), stateName(it.cp.el, it.cp.hi), stateName(it.cp.el, it.cp.lo),
        peOf(v), ehOf(v)]), name: `rtm_ladder_pH_${L.pHHeld}` };
    const parts = [`${where}; ${rungs.length} couple${rungs.length === 1 ? '' : 's'} turn${rungs.length === 1 ? 's' : ''} over here`];
    if (rungs.length === 1) parts[0] += `: ${nameOf(rungs[0].it.cp)} at ${said(rungs[0].v)}`;
    else if (rungs.length) parts[0] += `, from ${nameOf(rungs[rungs.length - 1].it.cp)} at ${said(rungs[rungs.length - 1].v)} down to `
      + `${nameOf(rungs[0].it.cp)} at ${said(rungs[0].v)}`;
    if (above.length) parts.push(`above ${said(hi)}: ${above.map((it) => nameOf(it.cp)).join(', ')}`);
    if (below.length) parts.push(`below ${said(lo)}: ${below.map((it) => nameOf(it.cp)).join(', ')}`);
    if (none.length) parts.push(`none of the element ${inCell ? 'in the cell' : 'in the water'}: ${none.map((it) => nameOf(it.cp)).join(', ')}`);
    const missing = items.filter((it) => !it.untold.length && !(it.hi.length && it.lo.length));
    if (missing.length) {
      parts.push(missing.map((it) => `${nameOf(it.cp)}, ${stateName(it.cp.el, it.hi.length ? it.cp.lo : it.cp.hi)} not `
        + `${inCell ? 'in the cell' : 'in the water'}`).join('; '));
    }
    const untold = items.filter((it) => it.untold.length);
    if (untold.length) parts.push(`what state the ${untold.map((it) => it.cp.el).join(', ')} of ${[...new Set(untold.flatMap((it) => it.untold))].join(', ')} `
      + 'is in is not told by a name or a relation');
    if (L.unsolved) parts.push(`${L.unsolved} not found exactly: the water did not settle between two points`);
    note.textContent = parts.join('; ');
  }

  /** Each couple's two states, in the water or the whole cell, and any species of its element whose state is untold. */
  function dgCoupleItems(C, inCell, names) {
    return C.couples.map((cp) => {
      const e = C.elements.find((x) => x.el === cp.el);
      const terms = e ? e.terms.filter((tm) => inCell || tm[2] === 'water') : [];
      return { cp, hi: terms.filter((tm) => tm[3] === cp.hi).map(([k, n]) => [k, n]),
        lo: terms.filter((tm) => tm[3] === cp.lo).map(([k, n]) => [k, n]),
        untold: terms.filter((tm) => tm[3] === null).map(([k]) => names[k]) };
    });
  }

  /**
   * The redox couples across a map of pH and pe or Eh, as the textbooks draw a
   * water's couples: each couple's line, where the water holds as much of its
   * element in the oxidised state as in the reduced one -- the redox ladder's
   * rung at every pH -- found by the worker as a map's boundaries are
   * (rtmDiagramCouples); a colour to each element, a dash to each of its
   * couples; where water gives way, dashed; and the water itself, marked.
   */
  function drawDgCouples(plot, note, fail, where) {
    const res = state.dgResult;
    const rp = res.reply;
    const d = state.dg;
    const [ax, ay] = res.axes;
    const C = res.composition;
    const inCell = d.in === 'all';
    const sig = `couples|${d.in}`;
    const items = dgCoupleItems(C, inCell, rp.species);
    const asked = items.filter((it) => !it.untold.length && it.hi.length && it.lo.length);
    if (!res.couples.has(sig)) {
      Plotly.purge(plot);
      note.textContent = `${where}; finding where each couple turns over across the map…`;
      dgAskCouples(sig, asked, true);
      return;
    }
    const got = res.couples.get(sig);
    if (!got) { fail('Where the couples turn over could not be found: work the diagram out again.'); return; }
    const R = got.reply;
    const xs = Array.from(rp.x);
    const ys = Array.from(rp.y);
    const nameOf = (cp) => `${cp.ox.join(' + ')}/${cp.red.join(' + ')}`;
    const els = [...new Set(C.couples.map((cp) => cp.el))];
    const colourOf = (el) => DG_PALETTE[els.indexOf(el) % DG_PALETTE.length];
    const DASHES = ['solid', 'dash', 'dot', 'dashdot', 'longdash'];
    const seen = new Map();
    const traces = [];
    const rows = [];
    const across = [];
    const whole = [];
    got.asked.forEach((it, q) => {
      const c = R.couples[q];
      const el = it.cp.el;
      const nth = seen.get(el) || 0;
      seen.set(el, nth + 1);
      const name = nameOf(it.cp);
      const states = `${el}(${Number(it.cp.hi.toFixed(3))})/${el}(${Number(it.cp.lo.toFixed(3))})`;
      if (!c.lines.length) {
        whole.push(`${name}, ${c.states.length ? (c.states[0] === 0 ? 'oxidised' : 'reduced') : 'none of it'} all over`);
        return;
      }
      across.push(name);
      c.lines.forEach((ln, j) => {
        traces.push({ type: 'scatter', mode: 'lines', x: ln.x, y: ln.y, name, legendgroup: name, showlegend: j === 0,
          line: { color: colourOf(el), width: 2, dash: DASHES[nth % DASHES.length] },
          hovertemplate: `${esc(name)}, ${states}: as much in each<br>${esc(dgLabel(ax))} %{x:.4g}, ${esc(dgLabel(ay))} %{y:.4g}<extra></extra>` });
        ln.x.forEach((x, i) => rows.push([name, x, ln.y[i]]));
      });
    });
    traces.push(...dgWaterLines(ax, ay, xs, ys));
    // The water itself, at its own pH and pe, its Eh at its own temperature.
    if (R.waterPH !== null && R.waterPe !== null) {
      const at = (kind) => (kind === 'pH' ? R.waterPH : kind === 'pe' ? R.waterPe : R.waterPe * R.ehPe);
      const wx = at(ax.kind);
      const wy = at(ay.kind);
      const inside = (v, list) => v >= Math.min(...list) && v <= Math.max(...list);
      if (inside(wx, xs) && inside(wy, ys)) {
        traces.push({ type: 'scatter', mode: 'markers', x: [wx], y: [wy], name: 'this water',
          marker: { size: 10, symbol: 'circle-open', color: themeColors().text, line: { width: 2 } },
          hovertemplate: `this water: pH ${R.waterPH.toFixed(2)}, pe ${R.waterPe.toFixed(2)}<extra></extra>` });
      }
    }
    const layout = baseLayout();
    layout.hovermode = 'closest';
    layout.xaxis = { ...layout.xaxis, title: { text: dgLabel(ax), font: { size: 11 } }, range: [Math.min(...xs), Math.max(...xs)], uirevision: dgStretch(ax, xs) };
    layout.yaxis = { ...layout.yaxis, title: { text: dgLabel(ay), font: { size: 11 } }, range: [Math.min(...ys), Math.max(...ys)], uirevision: dgStretch(ay, ys) };
    layout.legend = { font: { size: 10 } };
    Plotly.react(plot, traces, layout, PLOT_CONFIG);
    dgTableNow = { head: ['couple', dgLabel(ax), dgLabel(ay)], rows, name: `rtm_couples_${ax.kind}_${ay.kind}` };
    const parts = [`${where}; ${across.length} couple${across.length === 1 ? '' : 's'} turn${across.length === 1 ? 's' : ''} over on `
      + `this map, each where the water holds as much of its element in either state`];
    if (whole.length) parts.push(`not on it: ${whole.join('; ')}`);
    const missing = items.filter((it) => !it.untold.length && !(it.hi.length && it.lo.length));
    if (missing.length) {
      parts.push(missing.map((it) => `${nameOf(it.cp)}, ${it.cp.el}(${Number((it.hi.length ? it.cp.lo : it.cp.hi).toFixed(3))}) not `
        + `${inCell ? 'in the cell' : 'in the water'}`).join('; '));
    }
    const untold = items.filter((it) => it.untold.length);
    if (untold.length) parts.push(`what state the ${untold.map((it) => it.cp.el).join(', ')} of ${[...new Set(untold.flatMap((it) => it.untold))].join(', ')} `
      + 'is in is not told by a name or a relation');
    const unsolved = R.couples.reduce((n, c) => n + c.unsolved, 0);
    if (unsolved) parts.push(`${unsolved} point${unsolved === 1 ? '' : 's'} of a line not found exactly: the water did not settle there`);
    note.textContent = parts.join('; ');
  }

  /**
   * Where each couple turns over, found by the worker from the diagram's
   * points, one diagram at a time: across a map (`across`) each couple's
   * line, else on a ladder each couple's rung at the pH held.
   */
  async function dgAskCouples(sig, asked, across) {
    const res = state.dgResult;
    if (!res || state.dgLadderAsked) return;
    if (res.at === 'end' && !(state.result && state.result.runKey === res.runKey)) return;
    // Where the answer is kept, and where Stop writes that there is none (stop).
    const kept = across ? res.couples : res.ladders;
    state.dgLadderAsked = { res, sig, kept };
    const started = Date.now();
    $('rtmStop').disabled = false;
    try {
      const reply = await dgFind(res, across ? 'diagramCouples' : 'diagramLadder',
        { ...(across ? {} : { pHAt: res.pHAt }), couples: asked.map((it) => ({ hi: it.hi, lo: it.lo })) },
        `Finding where the couples turn over${across ? ' across the map' : ''}`);
      kept.set(sig, { reply, asked });
      if (state.dgResult === res) {
        setStatus(`${res.said.replace(/\.$/, '')}; ${across ? "its couples' lines" : 'where its couples turn over'} found in `
          + `${((Date.now() - started) / 1000).toFixed(2)} s.`, res.saidKind);
      }
    } catch (e) {
      kept.set(sig, null);
      if (state.dgResult === res) setStatus(`Where the couples turn over could not be found: ${e.message}`, 'warn');
    } finally {
      setProgress(null);
      if (state.dgLadderAsked && state.dgLadderAsked.res === res) state.dgLadderAsked = null;
      $('rtmStop').disabled = !state.running && !state.dgBoundsAsked;
      if (state.dgResult) drawDg();
    }
  }

  /**
   * On a pe-pH or an Eh-pH diagram, either way round, where water itself
   * gives way, at 25 C and one atmosphere: above pe + pH = 20.78 it gives off
   * oxygen (O2 + 4H+ + 4e- = 2H2O, log K 83.12), below pe + pH = 0 hydrogen;
   * in volts, Eh = 0.059156 (20.78 - pH) and -0.059156 pH, the volts of a
   * pe at 25 C (RtmModel.ehPerPe).
   */
  function dgWaterLines(ax, ay, xs, ys) {
    const redox = (kind) => kind === 'pe' || kind === 'Eh';
    if (!((ax.kind === 'pH' && redox(ay.kind)) || (ay.kind === 'pH' && redox(ax.kind)))) return [];
    // pH across or up, and the redox axis the other way, in volts or pe.
    const across = ax.kind === 'pH';
    const per = (across ? ay : ax).kind === 'Eh' ? RtmModel.ehPerPe(298.15) : 1;
    const range = (v) => [Math.min(...v), Math.max(...v)];
    const [pLo, pHi] = range(across ? xs : ys);
    const [rLo, rHi] = range(across ? ys : xs);
    const c = themeColors();
    return [[20.78, 'water and O₂ at 1 atm, 25 °C'], [0, 'water and H₂ at 1 atm']].flatMap(([sum, name]) => {
      // The line, per (sum - pH), over the pH where it is inside the redox axis.
      const pa = Math.max(pLo, sum - rHi / per);
      const pb = Math.min(pHi, sum - rLo / per);
      if (!(pa < pb)) return [];
      const ps = [pa, pb];
      const rs = ps.map((p) => per * (sum - p));
      return [{ type: 'scatter', mode: 'lines', x: across ? ps : rs, y: across ? rs : ps, showlegend: false,
        line: { color: c.text, width: 1.2, dash: 'dash' }, hovertemplate: `${name}<extra></extra>` }];
    });
  }

  /* ---------------------------------------------------------------------
     Actions
     --------------------------------------------------------------------- */
  registerActions({
    'rtm:dgSettings': () => { readDg(); saveState(); renderDg(); infoRefresh(); },
    'rtm:dgGo': () => { readDg(); saveState(); renderDg(); dgGo(); },
    'rtm:dgRedraw': () => {
      const d = state.dg;
      d.show = $('rtmDgShow').value;
      d.el = $('rtmDgEl').value;
      d.in = $('rtmDgIn').value;
      d.q = $('rtmDgQ').value;
      d.satAt = Number($('rtmDgSat').value) || 0;
      saveState();
      renderDgShow();
      drawDg();
      infoRefresh();
    },
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    dgLabel, renderDg, dgGo, DG_PALETTE, dgCoupleItems,
  });
}(RtmUI));
