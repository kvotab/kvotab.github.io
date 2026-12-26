/* ==========================================================================
   ENSDF.HTML, THE PAGE: THE CHART OF NUCLIDES

   The chart (ensdf-chart.js) in its view: what its cells are coloured by,
   its legend, what is picked out on it, the decay chain framed on it, its
   hover card, and the chart as a picture and as a table. The map of the
   page's files is in ensdf-ui-core.js.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // ensdf-ui-core.js
    $, esc, state, saveState, supHtml, statedModes, assumedBranches, nameOf, fmtDate, showTip, hideTip, say,
    // ensdf-ui-save.js
    saves, releaseId,
  } = ui;

  const C = KVOT_ENSDF_CORE;
  const DOM = KVOT_ENSDF_DOM;
  const DERIVE = KVOT_ENSDF_DERIVE;

  const chart = KVOT_ENSDF_CHART.createChart($('nzChart'), {
    onSelect: (s) => ui.select(s, { from: s.via === 'key' ? 'keys' : 'chart', centre: s.via !== 'chart' }),
    onHover: (n, x, y) => { if (n) showTip(chartTip(n), x, y); else hideTip(); },
    onEnter: () => ui.toNuclide(),
    onEdge: (way) => say(`No nuclide further ${way}.`),
  });

  /* The size of a cell a nuclide opens at: its name and half-life can be read in it; smaller where the chart is small. */
  function openCell() {
    const r = $('nzChart').getBoundingClientRect();
    return Math.max(30, Math.min(46, Math.min(r.width, r.height) / 7));
  }

  /* ---------------------------------------------------------------------
     What the cells are coloured by
     --------------------------------------------------------------------- */
  /* The menu, by what the values are of. Every mode of ensdf-core.js's is in it once. */
  const GROUPS = [
    ['', ['halflife', 'mode']],
    ['Energy released', ['qb', 'qe', 'qa', 'q2b', 'qbn']],
    ['Energy to remove', ['sn', 'sp', 's2n', 's2p']],
    ['Other', ['e2', 'year']],
  ];
  function setupColours() {
    const option = (id) => `<option value="${id}">${esc(C.COLOUR_MODES[id].label)}${id === 'e2' ? ', even-even' : ''}</option>`;
    $('nzColour').innerHTML = GROUPS.map(([name, ids]) => (name ? `<optgroup label="${name}">${ids.map(option).join('')}</optgroup>` : ids.map(option).join(''))).join('');
    showColour();
  }

  /* The values worked out of a database's (ensdf-derive.js) take a moment, so they are when a colour first asks for them. */
  const worked = new WeakSet();
  function derive() {
    if (!state.idx || worked.has(state.idx)) return;
    DERIVE.attach(state.idx);
    worked.add(state.idx);
  }

  function showColour() {
    if (C.COLOUR_MODES[state.colour].q) derive();
    $('nzColour').value = state.colour;
    chart.setMode(state.colour);
    renderLegend();
    applyHighlight();
  }

  /* The colours of another database: before the chart has it. */
  function chartIndex() {
    if (C.COLOUR_MODES[state.colour].q) derive();
    chart.setIndex(state.idx);
    renderLegend();
  }

  /* ---------------------------------------------------------------------
     The legend
     --------------------------------------------------------------------- */
  /* The legend unfolded: as the reader left it, or by the room the chart has. */
  let chartSmall = false;
  const legendOpen = () => state.legend.open ?? !chartSmall;
  const byClass = () => state.colour === 'halflife' || state.colour === 'mode';

  /* What the colours in use mean: {title, items: [{cls, colour, label}]} for classes, {title, stops, ticks, note} for a scale. */
  function legendOf() {
    const mode = state.colour, spec = C.COLOUR_MODES[mode], theme = DOM.theme(), pal = C.PALETTE[theme];
    if (mode === 'halflife') {
      return {
        title: 'Half-life of the ground state',
        items: [{ cls: '-2', colour: pal.stable, label: 'stable' }, ...C.HALF_LIFE_CLASSES.map((c, i) => ({ cls: String(i), colour: pal.halfLife[i], label: c.label })), { cls: '-1', colour: pal.unknown, label: 'not known' }],
      };
    }
    if (mode === 'mode') return { title: 'Main decay mode', items: C.MODE_LEGEND.map(([k, label]) => ({ cls: k, colour: pal.mode[k], label })) };
    const out = { title: spec.label, unknown: pal.unknown, none: spec.q ? 'no value, or a doubtful one' : 'no value', note: spec.note || '', stops: [], ticks: [] };
    const d = chart.domain;
    if (!d) return out;
    const at = (t) => { const v = d.lo + (d.hi - d.lo) * t; return d.kind === 'log' ? Math.pow(10, v) : v; };
    const fmt = (x) => (mode === 'year' ? String(Math.floor(x)) : Math.abs(x) >= 1000 ? `${String(+(x / 1000).toPrecision(3))} MeV` : `${String(+x.toPrecision(3))} keV`).replace(/^-/, '−');
    for (let i = 0; i <= 12; i++) out.stops.push({ colour: C.scaleColour(d, at(i / 12), theme), text: fmt(at(i / 12)) });
    out.ticks = [fmt(at(0)), ...(d.kind === 'diverging' ? ['0'] : []), `${fmt(at(1))}${mode === 'year' ? '' : ' or more'}`];
    return out;
  }

  function renderLegend() {
    const box = $('nzLegend'), l = legendOf(), open = legendOpen();
    const held = new Set(state.legend.held);
    const sw = (colour) => `<span class="nz-sw" style="background:${esc(colour)}"></span>`;
    /* An entry is a button: a press holds its class picked out on the chart, and another lets it go. The list is one stop
       of the Tab key, and the arrow keys go through it. Its name is in words: a power loses its place in one made of markup. */
    const item = (x, i) => `<li data-cls="${esc(x.cls)}"><button type="button" class="nz-legend-item" data-on-click="nz:legendHold" aria-pressed="${held.has(x.cls)}" aria-label="${esc(C.spoken(x.label))}" tabindex="${i ? -1 : 0}">${sw(x.colour)}<span>${supHtml(x.label)}</span></button></li>`;
    /* The heading folds the legend away and brings it back; "Show all" lets go of every class held. */
    const head = `<div class="nz-legend-head"><button type="button" class="nz-legend-fold" data-on-click="nz:legendFold" aria-expanded="${open}" aria-controls="nzLegendBody"><svg viewBox="0 0 10 10" width="9" height="9" aria-hidden="true"><path d="M2 3.5 5 6.5 8 3.5"/></svg><span>${supHtml(l.title)}</span></button>${l.items ? `<button type="button" class="nz-link nz-legend-clear" data-on-click="nz:legendClear"${held.size ? '' : ' hidden'}>Show all</button>` : ''}</div>`;
    const body = l.items ? `<ul class="nz-legend-list" data-on-keydown="nz:legendKey">${l.items.map(item).join('')}</ul>`
      : !l.stops.length ? '<p class="nz-dim">No values.</p>'
        : `<div class="nz-ramp" style="background:linear-gradient(90deg,${l.stops.map((s) => esc(s.colour)).join(',')})"></div>
        <div class="nz-ramp-ticks">${l.ticks.map((t) => `<span>${esc(t)}</span>`).join('')}</div>
        <ul class="nz-legend-list"><li>${sw(l.unknown)}<span>${esc(l.none)}</span></li></ul>
        <p class="nz-legend-note">${esc(l.note)}</p>`;
    box.classList.toggle('holding', held.size > 0 && byClass());
    box.innerHTML = `${head}<div class="nz-legend-body" id="nzLegendBody"${open ? '' : ' hidden'}>${body}</div>`;
  }

  /* ---------------------------------------------------------------------
     What is picked out on the chart
     --------------------------------------------------------------------- */
  /*
    The chart draws faint whatever is not picked out. Three things pick out:
    the legend's classes that are held, by a press on each; the class under
    the pointer, for as long as it is there; and a set of nuclides found
    elsewhere (the Find nuclides view's). A nuclide is drawn in full where it is
    in every one of those that is in use: of the classes held or pointed at,
    and among the nuclides found.
  */
  let legendPoint = null;   // the class under the pointer
  let legendQuiet = null;   // the class just pressed: the pointer still on it shows nothing more

  function applyHighlight() {
    const classes = byClass() ? new Set(state.legend.held) : new Set();
    if (legendPoint !== null) classes.add(legendPoint);
    const ids = state.pick ? state.pick.ids : null;
    if (!classes.size && !ids) { chart.setHighlight(null); return; }
    chart.setHighlight((n, c) => (!classes.size || classes.has(String(c))) && (!ids || ids.has(n.z * 1000 + n.a)));
  }

  /* The entries as held, without drawing the legend again: the pointer and the keyboard stay on the one pressed. */
  function markLegend() {
    const box = $('nzLegend');
    const held = new Set(state.legend.held);
    box.classList.toggle('holding', held.size > 0);
    for (const li of box.querySelectorAll('li[data-cls]')) li.firstElementChild.setAttribute('aria-pressed', String(held.has(li.dataset.cls)));
    const clear = box.querySelector('.nz-legend-clear');
    if (clear) clear.hidden = !held.size;
  }

  function setupLegend() {
    const box = $('nzLegend');
    box.addEventListener('pointerover', (ev) => {
      /* A finger does not point: its press holds. */
      if (ev.pointerType === 'touch') return;
      const li = ev.target.closest('li[data-cls]');
      const cls = li ? li.dataset.cls : null;
      if (cls !== null && cls === legendQuiet) return;
      legendQuiet = null;
      if (cls === legendPoint) return;
      legendPoint = cls;
      applyHighlight();
    });
    box.addEventListener('pointerleave', () => {
      legendQuiet = null;
      if (legendPoint === null) return;
      legendPoint = null;
      applyHighlight();
    });
    /* Folded by itself where the chart is small, until the reader says otherwise. */
    new ResizeObserver((entries) => {
      const r = entries[0].contentRect;
      if (!r.width || !r.height) return;
      const small = r.width < 520 || r.height < 480;
      if (small === chartSmall) return;
      chartSmall = small;
      if (state.legend.open === null) renderLegend();
    }).observe($('nzChart'));
  }

  /* Nuclides picked out on the chart, {ids, text}, or none: the box over the legend says which, and lets them go. */
  function pickOnChart(pick) {
    state.pick = pick && pick.ids.size ? pick : null;
    $('nzPicked').hidden = !state.pick;
    $('nzPickedText').textContent = state.pick ? `Picked out: ${state.pick.text}.` : '';
    applyHighlight();
    chart.setMarks(state.pick ? state.pick.ids : null);
    /* Shown with all of them in view. */
    if (state.pick) { ui.setView('chart'); chart.frame([...state.pick.ids], 3); }
  }

  /* ---------------------------------------------------------------------
     The decay chain framed on the chart
     --------------------------------------------------------------------- */
  function chainOnChart() {
    if (!state.chain || !state.chainOpt.overlay) { chart.setChain(null); return; }
    const cells = new Set(), arrows = [], drawn = new Set();
    for (const nd of state.chain.nodes) if (nd.kind !== 'fission') cells.add(nd.z * 1000 + nd.a);
    for (const e of state.chain.edges) {
      if (e.to.kind === 'fission' || (e.from.z === e.to.z && e.from.a === e.to.a)) continue;
      /* A direct arrow and one through a left-out isomer join the same two cells. */
      const pair = `${e.from.z},${e.from.a}>${e.to.z},${e.to.a}`;
      if (drawn.has(pair)) continue;
      drawn.add(pair);
      arrows.push({ z0: e.from.z, n0: e.from.a - e.from.z, z1: e.to.z, n1: e.to.a - e.to.z, faint: e.pct === null || e.inferred });
    }
    chart.setChain({ cells, arrows, dim: false });
  }

  /* ---------------------------------------------------------------------
     The chart's hover card
     --------------------------------------------------------------------- */
  const minus = (t) => String(t).replace(/^-/, '−');
  /* The value a nuclide is coloured by, in words: '' for the half-life and the decay mode, which stand by themselves. */
  function colourValue(n) {
    const mode = state.colour, spec = C.COLOUR_MODES[mode];
    if (byClass()) return '';
    if (mode === 'year') return `evaluated ${n.ev && /^\d{6}$/.test(n.ev[1]) ? fmtDate(n.ev[1]) : 'at no date given'}`;
    if (spec.q) derive();
    if (n.off && n.off.has(mode)) return `${spec.label}: the value does not agree with its neighbours’`;
    const own = { qb: 0, sn: 2, sp: 4, qa: 6 }[mode];
    if (own !== undefined) return `${spec.label} ${n.q && n.q[own] ? `${minus(n.q[own])} keV` : 'not given'}`;
    if (mode === 'e2') return `${spec.label} ${n.e2 ? `${n.e2} keV` : 'not given'}`;
    const d = DERIVE.derived(state.idx, n.z, n.a, mode);
    return `${spec.label} ${d ? `${minus(DERIVE.rounded(d.v, d.u).v)} keV` : 'not known'}`;
  }

  function chartTip(n) {
    const box = document.createElement('div');
    const g = n.s && n.s[0];
    const head = document.createElement('div');
    head.className = 'nz-tip-head';
    head.appendChild(DOM.supNodes(C.plainName(n.z, n.a, 0, n)));
    const long = document.createElement('span');
    long.className = 'nz-tip-long';
    long.textContent = C.name(n.z, n.a, 0, n).long;
    head.appendChild(long);
    box.appendChild(head);
    const line = (text, cls) => { const d = document.createElement('div'); if (cls) d.className = cls; d.appendChild(DOM.supNodes(text)); box.appendChild(d); };
    if (!g) { line('no adopted data'); return box; }
    line(g.st ? 'stable' : `T½ ${C.halfLifeText(g, true)}${C.halfLifeAlt(g) && !/ y$/.test(C.halfLifeText(g)) ? ` (${C.halfLifeAlt(g)})` : ''}`);
    const modes = statedModes(g);
    const inf = assumedBranches(g).map((b) => `${C.modeText(b[0])} ${C.pctText(b[1])} (inferred)`);
    if (modes.length || inf.length) line(modes.concat(inf).join(', '));
    const bits = [];
    if (g.j) bits.push(`Jπ ${g.j}`);
    if (n.s.length > 1) bits.push(`${n.s.length - 1} isomer${n.s.length > 2 ? 's' : ''}`);
    if (bits.length) line(bits.join(' · '), 'nz-tip-dim');
    if (n.aq) line(`adopted data set: ${n.aq.toLowerCase()}`, 'nz-tip-dim');
    const value = colourValue(n);
    if (value) line(value, 'nz-tip-dim');
    return box;
  }

  /* ---------------------------------------------------------------------
     The chart saved
     --------------------------------------------------------------------- */
  const Q_FIELDS = [['qb', 'Q(beta-)', 0], ['sn', 'S(n)', 2], ['sp', 'S(p)', 4], ['qa', 'Q(alpha)', 6]];
  const WORKED = [['qe', 'Q(epsilon)'], ['q2b', 'Q(2beta-)'], ['qbn', 'Q(beta-n)'], ['s2n', 'S(2n)'], ['s2p', 'S(2p)']];
  function groundStates() {
    derive();
    const columns = ['Z', 'N', 'A', 'nuclide', 'element', 'half-life', 'half-life unc', 'half-life (s)', 'J pi', 'decay modes', 'Q(beta-) keV', 'dQ', 'S(n) keV', 'dS(n)', 'S(p) keV', 'dS(p)', 'Q(alpha) keV', 'dQ(alpha)', 'E(2+) keV', 'isomers', 'evaluated', 'citation',
      ...WORKED.flatMap(([, name]) => [`${name} keV`, `d${name}`]), 'values that do not agree with their neighbours'];
    const rows = state.idx.list.map((n) => {
      const g = n.s && n.s[0], q = n.q || [];
      const modes = g ? (g.dm || []).map((d) => `${d[0]}${d[1] === '=' ? '=' : ' ' + d[1] + ' '}${d[2]}${d[3] ? ' ' + d[3] : ''}`).join('; ') : '';
      return [n.z, n.a - n.z, n.a, C.name(n.z, n.a, 0, n).text, C.ELEMENTS[n.z] ? C.ELEMENTS[n.z][1] : '', g ? (g.st ? 'stable' : g.t) : '', g ? g.dt || '' : '', g && g.ts !== undefined ? g.ts : (g && g.st ? 'Infinity' : ''), g ? g.j : '', modes,
        q[0], q[1], q[2], q[3], q[4], q[5], q[6], q[7], n.e2 || '', Math.max(0, (n.s || []).length - 1), n.ev ? n.ev[1] : '', n.ev ? n.ev[4] : '',
        ...WORKED.flatMap(([what]) => { const d = DERIVE.derived(state.idx, n.z, n.a, what); const r = d && DERIVE.rounded(d.v, d.u); return r ? [r.v, r.u] : ['', '']; }),
        Q_FIELDS.filter(([f]) => n.off && n.off.has(f)).map(([, name]) => name).join('; ')];
    });
    return [{ name: 'Ground states', columns, rows }];
  }

  saves('chart', {
    what: 'the chart of nuclides',
    title: () => 'Chart of nuclides',
    name: (how) => (how === 'png' || how === 'svg' ? `chart-of-nuclides-${releaseId()}` : `ensdf-${releaseId()}-ground-states`),
    picture: () => {
      const drawing = chart.picture();
      if (!drawing) return null;
      const l = legendOf(), lines = [];
      if (state.pick) lines.push(`Picked out: ${state.pick.text}.`);
      else if (byClass() && state.legend.held.length) lines.push(`Picked out: ${l.items.filter((x) => state.legend.held.includes(x.cls)).map((x) => x.label).join(', ')}.`);
      if (state.chain && state.chainOpt.overlay) lines.push(`Framed: ${state.chain.up ? 'the nuclides that decay to' : 'the decay chain of'} ${C.plainName(state.chain.root.z, state.chain.root.a, state.chain.root.k, state.chain.root.nuc)}.`);
      const edge = (colour) => C.edgeOn(colour, DOM.cssVar('--nz-chart-bg', '#ffffff')) || undefined;
      const keys = l.items ? l.items.map((x) => ({ text: x.label, colour: x.colour, edge: edge(x.colour) }))
        : l.stops.filter((s, i) => i % 2 === 0).map((s) => ({ text: s.text, colour: s.colour, edge: edge(s.colour) })).concat({ text: l.none, colour: l.unknown, edge: edge(l.unknown) });
      return { title: 'Chart of nuclides', lines, drawing, keys, keysTitle: l.title };
    },
    tables: () => (state.idx ? groundStates() : []),
    bare: true,
  });

  registerActions({
    'nz:colour': (ev, el) => {
      /* The classes held were the other colours'. */
      state.colour = el.value;
      state.legend.held = [];
      legendPoint = null;
      showColour();
      saveState();
      ui.remember('setting');
    },
    'nz:legendHold': (ev, el) => {
      const cls = el.closest('li').dataset.cls;
      const held = state.legend.held;
      if (held.includes(cls)) held.splice(held.indexOf(cls), 1); else held.push(cls);
      legendQuiet = cls;
      legendPoint = null;
      stopAt(el);
      markLegend();
      applyHighlight();
    },
    'nz:legendKey': (ev) => {
      const list = [...$('nzLegend').querySelectorAll('.nz-legend-item')], at = list.indexOf(document.activeElement);
      const to = { ArrowDown: at + 1, ArrowRight: at + 1, ArrowUp: at - 1, ArrowLeft: at - 1, Home: 0, End: list.length - 1 }[ev.key];
      if (at < 0 || to === undefined) return;
      ev.preventDefault();
      if (!list[to]) return;
      stopAt(list[to]);
      list[to].focus();
    },
    'nz:legendClear': () => { state.legend.held = []; legendPoint = null; markLegend(); applyHighlight(); $('nzLegend').querySelector('.nz-legend-fold').focus(); },
    'nz:legendFold': () => {
      state.legend.open = !legendOpen();
      renderLegend();
      $('nzLegend').querySelector('.nz-legend-fold').focus();
      saveState();
    },
    'nz:pickClear': () => { pickOnChart(null); chart.focus(); },
    'nz:overlay': (ev, el) => { state.chainOpt.overlay = el.checked; chainOnChart(); saveState(); ui.remember('setting'); },
    'nz:chainFrame': () => {
      if (!state.chain) return;
      /* The chain on the chart: with the chart's Chain box off there would be none to see, so it is ticked. */
      if (!state.chainOpt.overlay) { state.chainOpt.overlay = true; $('nzOverlay').checked = true; chainOnChart(); }
      ui.setView('chart');
      chart.frame([...new Set(state.chain.nodes.filter((n) => n.kind !== 'fission').map((n) => n.z * 1000 + n.a))]);
      chart.focus();
      say(`${nameOf(state.chain.root).text}, with its ${state.chain.up ? 'parents' : 'decay chain'}, on the chart.`);
    },
    'nz:zoomIn': () => chart.zoom(1.5),
    'nz:zoomOut': () => chart.zoom(1 / 1.5),
    'nz:fit': () => chart.fit(),
    'nz:centre': () => { if (state.sel) chart.centreOn(state.sel.z, state.sel.a, openCell()); },
  });
  /* The legend's stop of the Tab key: the entry last on. */
  function stopAt(el) { for (const x of $('nzLegend').querySelectorAll('.nz-legend-item')) x.tabIndex = x === el ? 0 : -1; }

  // What the files after this one use of it.
  Object.assign(ui, {
    chart, openCell, setupColours, showColour, chartIndex, renderLegend, setupLegend, pickOnChart, chainOnChart,
    colourValue,
  });
}(EnsdfUI));
