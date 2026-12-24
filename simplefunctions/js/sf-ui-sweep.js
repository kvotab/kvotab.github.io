/* ==========================================================================
   SIMPLEFUNCTIONS.HTML: THE SWEEP TAB

   What becomes of a solubility when one property of the water is given other
   values, everything else in it left as it is: every candidate solid of an
   element and the lowest of them; all the elements at once; the species in
   solution; or a map over two properties, the solid that controls in each
   part of it and lines of equal solubility across it. The water is the one
   on the One water tab, with what was changed in it there, and the constants
   are the nominal ones.
   ========================================================================== */
/* global SFModel, SFResults, SFNumber, SFChem, registerActions */
(function (ui) {
  'use strict';

  const { $, state, esc, count, many, logText, percent, numberIn, put } = ui;

  /* ---------------------------------------------------------------------
     What is swept, and from where to where
     --------------------------------------------------------------------- */
  const keys = (version) => SFResults.propertiesFor(version).map(([k]) => k);
  const nameOf = (k) => (SFResults.isLog(k) ? `log ${ui.WORDS[k][1]}` : ui.WORDS[k][1]);
  const choiceOf = (k) => (SFResults.isLog(k) ? `log ${ui.choiceOf(k)}` : ui.choiceOf(k));
  const ENDS = { v: ['from', 'to'], v2: ['from2', 'to2'] };

  /** The ends of an axis as they were typed, those of the usual range around the water where nothing was. */
  function rangeOf(which, water) {
    const view = state.view.sweep;
    const usual = SFResults.usualRange(view[which], water);
    return ENDS[which].map((end, i) => { const got = SFNumber.read(view[end]); return got.state === 'number' ? got.value : usual[i]; });
  }

  /** The controls as the water and the version have them. */
  function drawControls(it) {
    const view = state.view.sweep;
    const have = keys(it.plan.options.version);
    if (!have.includes(view.v)) { view.v = 'pH'; view.from = view.to = ''; }
    if (!have.includes(view.v2) || view.v2 === view.v) { view.v2 = view.v === 'HCO3' ? 'pH' : 'HCO3'; view.from2 = view.to2 = ''; }
    for (const [id, which, not] of [['sfSweepV', 'v', null], ['sfSweepV2', 'v2', 'v']]) {
      const select = $(id);
      select.innerHTML = have.filter((k) => !not || k !== view[not]).map((k) => `<option value="${k}">${esc(choiceOf(k))}</option>`).join('');
      select.value = view[which];
    }
    for (const [which, ids] of [['v', ['sfSweepFrom', 'sfSweepTo']], ['v2', ['sfSweepFrom2', 'sfSweepTo2']]]) {
      // An end typed for another water can come out on the wrong side of this one's: the usual ones, then.
      const [a, b] = rangeOf(which, it.water);
      if (!(a < b)) ENDS[which].forEach((end) => { view[end] = ''; });
      rangeOf(which, it.water).forEach((x, i) => put($(ids[i]), x));
    }
    $('sfSweepElWrap').hidden = view.show === 'all';
    $('sfSweep2').hidden = view.show !== 'map';
    $('sfSweepBandWrap').hidden = view.show !== 'one';
    $('sfSweepAmountWrap').hidden = view.show !== 'species';
  }

  const POINTS = 201;
  /** What was calculated last of each kind, so that a change of colours or of units does not do it again. */
  const last = new Map();
  function once(kind, key, make) {
    const have = last.get(kind);
    if (have && have.key === key) return have.value;
    const value = make();
    last.set(kind, { key, value });
    return value;
  }
  const waterKey = (it) => JSON.stringify([ui.edits(), ui.modelOptions(), fields(it)]);
  const fields = (it) => keys(it.plan.options.version).map((k) => it.water[k]);

  /** The parts of a line where one solid controls, each with a colour of its own: [{k, from, to}] by places in `control`, neighbours sharing the point between them. */
  function stretches(control) {
    const out = [];
    control.forEach((k, i) => {
      const now = out[out.length - 1];
      if (now && now.k === k) now.to = i; else out.push({ k, from: now ? i - 1 : i, to: i });
    });
    return out;
  }
  const hereLine = (x, c) => ({ type: 'line', xref: 'x', yref: 'paper', x0: x, x1: x, y0: 0, y1: 1, line: { color: c.line, width: 1, dash: 'dot' } });

  /* ---------------------------------------------------------------------
     One element: its solids, and the lowest of them
     --------------------------------------------------------------------- */
  function drawOne(it, e, range) {
    const view = state.view.sweep;
    const E = it.plan.elements[e];
    const [a, b] = range;
    const key = `${waterKey(it)} ${e} ${view.v} ${a} ${b}`;
    const got = once('one', key, () => SFModel.sweep(it.plan, it.water, e, view.v, a, b, POINTS));
    const some = Array.from({ length: 41 }, (_, i) => a + (b - a) * i / 40);
    const band = view.band ? once('band', key, () => ({ x: some, two: SFResults.sigmaAlong(it.plan, it.water, e, view.v, some), mid: SFModel.sweep(it.plan, it.water, e, view.v, a, b, 41).total })) : null;
    if (!got.x.length) { nothing('No water in this range can be calculated.'); return; }
    const up = ui.shift();
    const plus = (ys) => ys.map((y) => (Number.isFinite(y) ? y + up : null));
    const parts = stretches(got.control);
    const [foot, top] = endsOf(got);
    // A solid that is nowhere on the chart is named under it, and has no line that ends out of sight.
    const seen = E.solids.map((s, k) => got.solids[k].some((y) => y <= top));
    ui.chart('sfChartSweep', (c, forFile) => ({
      data: [
        ...(band && band.mid.length === band.x.length ? [
          { type: 'scatter', mode: 'lines', x: band.x, y: band.mid.map((y, i) => y + up - band.two[i]), line: { width: 0 }, hoverinfo: 'skip', showlegend: false },
          { type: 'scatter', mode: 'lines', x: band.x, y: band.mid.map((y, i) => y + up + band.two[i]), line: { width: 0 }, fill: 'tonexty', fillcolor: `${c.both}38`, hoverinfo: 'skip', name: '± 2σ of the constants' }] : []),
        ...E.solids.map((s, k) => ({ type: 'scatter', mode: 'lines', x: got.x, y: plus(got.solids[k]), name: SFChem.label(s.id), line: { color: ui.solidColour(k, c), width: 1.4, dash: s.use ? 'solid' : 'dot' }, opacity: 0.75, hovertemplate: `%{x:.3g}: %{y:.2f}<extra>${SFChem.label(s.id)}</extra>` })).filter((t, k) => seen[k]),
        ...parts.map((p) => ({ type: 'scatter', mode: 'lines', x: got.x.slice(p.from, p.to + 1), y: plus(got.total.slice(p.from, p.to + 1)), line: { color: ui.solidColour(p.k, c), width: 4 }, hoverinfo: 'skip', showlegend: false })),
      ],
      layout: {
        xaxis: { title: ui.axisOf(view.v), range: [a, b] }, hovermode: 'closest', showlegend: !!forFile, shapes: [hereLine(SFResults.propertyOf(it.water, view.v), c)],
        yaxis: { title: `log<sub>10</sub> S of ${esc(E.el)}, ${ui.unitText()}`, range: [foot + up, top + up] }, margin: { l: 58, r: 16, t: forFile ? 40 : 12, b: 48 },
      },
    }), { label: `log10 S of ${E.name} by each of its solids against ${ui.WORDS[view.v][1]} from ${SFNumber.print(a)} to ${SFNumber.print(b)}`, name: `simplefunctions_${E.el}_${view.v}` });
    const c = ui.colours();
    $('sfSweepLegend').innerHTML = E.solids.map((s, k) => (seen[k] ? `<span>${ui.swatch(ui.solidColour(k, c))}${SFChem.html(s.id)}${s.use ? '' : ', not used'}</span>` : '')).join('')
      + `<span class="sf-muted">The thick line is S${seen.filter(Boolean).length > 1 ? ', the lowest of them' : ''}${band ? ', the band ± 2σ of the constants' : ''}.</span>`;
    // Where one solid takes over from another, by the value of the property: that is what a sweep is mostly made for.
    const at = parts.slice(1).map((p) => {
      const x = crossing(it, e, view.v, got.x[p.from], got.x[p.from + 1]);
      return `${SFChem.html(E.solids[parts[parts.indexOf(p) - 1].k].id)} gives way to ${SFChem.html(E.solids[p.k].id)} at ${SFNumber.print(x, 4)}`;
    });
    const above = E.solids.filter((s, k) => !seen[k]);
    $('sfSweepNote').innerHTML = `<p>${at.length ? `With ${ui.axisOf(view.v).replace(/, mol\/kg$/, '')} rising, ${at.join('; ')}.` : `${SFChem.html(E.solids[parts[0].k].id)} controls all the way.`}</p>${above.length ? `<p class="sf-muted">Above the chart all the way: ${above.map((s) => SFChem.html(s.id)).join(', ')}.</p>` : ''}`;
  }
  /**
   * The ends of the upright axis. The solids far above the lowest have no say
   * in anything: it goes up to the highest there is within eight log units of
   * the lowest S, and no further than S itself where nothing else is there. No
   * less than two log units in all, so that a line that hardly moves looks so.
   */
  function endsOf(got) {
    const low = got.total.reduce((m, y) => Math.min(m, y), Infinity), most = got.total.reduce((m, y) => Math.max(m, y), -Infinity);
    const roof = Math.max(low + 8, most);
    let top = most;
    for (const y of got.solids) for (const v of y) if (v <= roof) top = Math.max(top, v);
    const room = Math.max(0.1, 0.04 * (top - low), (2 - (top - low)) / 2);
    return [low - room, top + room];
  }
  /** Where between two values the controlling solid changes, to within a millionth of the way. */
  function crossing(it, e, key, a, b) {
    const k = (x) => SFModel.evaluateWater(it.plan, SFResults.withProperty(it.water, key, x), it.plan.nominal, false, e).elements[e].control;
    let lo = a, hi = b;
    try {
      const first = k(lo);
      for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; if (k(m) === first) lo = m; else hi = m; }
    } catch (err) { /* the middle of the two, then */ }
    return (lo + hi) / 2;
  }

  /* ---------------------------------------------------------------------
     All elements, each small, over the same property
     --------------------------------------------------------------------- */
  function allSweeps(it, range) {
    const view = state.view.sweep;
    return once('all', `${waterKey(it)} ${view.v} ${range}`, () => {
      const x = [], S = it.plan.elements.map(() => []), control = it.plan.elements.map(() => []);
      for (let i = 0; i < POINTS; i++) {
        const v = range[0] + (range[1] - range[0]) * i / (POINTS - 1);
        let r;
        try { r = SFModel.evaluateWater(it.plan, SFResults.withProperty(it.water, view.v, v), it.plan.nominal, false); } catch (e) { continue; }
        x.push(v);
        r.elements.forEach((y, e) => { S[e].push(Math.log10(y.S)); control[e].push(y.control); });
      }
      return { x, S, control };
    });
  }
  /** An axis's end in as few digits as tell it. */
  const short = (x) => SFNumber.print(x, 3);

  function drawAll(it, range) {
    const view = state.view.sweep;
    const got = allSweeps(it, range);
    if (!got.x.length) { nothing('No water in this range can be calculated.'); return; }
    ui.noChart('sfChartSweep');
    const c = ui.colours();
    const up = ui.shift();
    const W = 240, H = 84;
    const [a, b] = range;
    const X = (x) => W * (x - a) / (b - a);
    const here = SFResults.propertyOf(it.water, view.v);
    $('sfSweepAll').hidden = false;
    $('sfSweepAll').innerHTML = `<div class="sf-minis">${it.plan.elements.map((E, e) => {
      const S = got.S[e];
      const lo = Math.min(...S), hi = Math.max(...S);
      // No less than a log unit from foot to top, so that a line that hardly moves looks so.
      const mid = (lo + hi) / 2, half = Math.max(0.5, (hi - lo) / 2);
      const Y = (y) => H - 5 - (H - 10) * (y - (mid - half)) / (2 * half);
      const lines = stretches(got.control[e]).map((p) => `<path d="${got.x.slice(p.from, p.to + 1).map((x, i) => `${i ? 'L' : 'M'}${X(x).toFixed(1)} ${Y(S[p.from + i]).toFixed(1)}`).join('')}" fill="none" stroke="${ui.solidColour(p.k, c)}" stroke-width="2.4"/>`).join('');
      return `<button type="button" class="sf-mini ranged" data-on-click="sf:sweepElement" data-el="${esc(E.el)}" data-key="mini:${esc(E.el)}" aria-label="${esc(E.name)}: log S from ${logText(S[0] + up)} to ${logText(S[S.length - 1] + up)}. Show it large">
        <span class="sf-mini-head"><b>${esc(E.el)}</b><span>${logText(hi - lo)} log units</span></span>
        <span class="sf-mini-y" aria-hidden="true"><span>${logText(mid + half + up, 1)}</span><span>${logText(mid - half + up, 1)}</span></span>
        <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${here >= a && here <= b ? `<path d="M${X(here).toFixed(1)} 0V${H}" class="here"/>` : ''}${lines}</svg>
        <span class="sf-axis" aria-hidden="true"><span style="left:0">${short(a)}</span><span style="left:50%">${short((a + b) / 2)}</span><span style="left:100%">${short(b)}</span></span></button>`;
    }).join('')}</div>`;
    ui.charts.set('sfSweepAll', { name: `simplefunctions_all_${view.v}`, build: (k) => figureOfAll(it, got, range, k) });
    $('sfSweepLegend').innerHTML = `<span class="sf-muted">log<sub>10</sub> S in ${ui.unitText()} against ${ui.axisOf(view.v)}. Each has its own scale upright; beside the name, how far S moves. The line has the colour of the solid that controls${here >= range[0] && here <= range[1] ? ', and the dotted one is the water as it is' : ''}. Press an element to see its solids.</span>`;
    $('sfSweepNote').innerHTML = '';
  }
  function figureOfAll(it, got, range, c) {
    const cols = 4, rows = Math.ceil(it.plan.elements.length / cols);
    const up = ui.shift();
    const data = [], layout = { margin: { l: 34, r: 12, t: 22, b: 34 }, annotations: [] };
    it.plan.elements.forEach((E, e) => {
      const n = e ? String(e + 1) : '';
      const col = e % cols, row = Math.floor(e / cols);
      const lo = Math.min(...got.S[e]), hi = Math.max(...got.S[e]), mid = (lo + hi) / 2, half = Math.max(0.5, (hi - lo) / 2) * 1.1;
      const x0 = col / cols + 0.03, y1 = 1 - row / rows - 0.03;
      layout[`xaxis${n}`] = { domain: [x0, (col + 1) / cols - 0.005], anchor: `y${n}`, range, nticks: 4, tickfont: { size: 9, color: c.muted }, ticklen: 2 };
      layout[`yaxis${n}`] = { domain: [1 - (row + 1) / rows + 0.03, y1], anchor: `x${n}`, range: [mid - half + up, mid + half + up], nticks: 4, tickfont: { size: 9, color: c.muted }, ticklen: 2 };
      layout.annotations.push({ xref: 'paper', yref: 'paper', x: x0, y: y1, xanchor: 'left', yanchor: 'bottom', showarrow: false, text: `<b>${esc(E.el)}</b>`, font: { size: 11, color: c.text } });
      for (const p of stretches(got.control[e])) data.push({ type: 'scatter', mode: 'lines', x: got.x.slice(p.from, p.to + 1), y: got.S[e].slice(p.from, p.to + 1).map((y) => y + up), xaxis: `x${n}`, yaxis: `y${n}`, line: { color: ui.solidColour(p.k, c), width: 2 } });
    });
    return { data, layout };
  }

  /* ---------------------------------------------------------------------
     The species of one element in solution, where its solid holds it
     --------------------------------------------------------------------- */
  const NAMED = 8;
  function drawSpecies(it, e, range) {
    const view = state.view.sweep;
    const E = it.plan.elements[e];
    const [a, b] = range;
    const got = once('species', `${waterKey(it)} ${e} ${view.v} ${a} ${b}`, () => SFResults.speciesSweep(it.plan, it.water, e, view.v, a, b, POINTS));
    if (!got.x.length) { nothing('No water in this range can be calculated.'); return; }
    // The eight that make up most somewhere have a colour; a species keeps the one of its place among them, by the order of the scheme.
    const most = got.species.map((s, i) => ({ s, i, top: Math.max(...s.share) })).sort((x, y) => y.top - x.top);
    const drawn = most.slice(0, NAMED).filter((x) => x.top >= 0.01).sort((x, y) => x.i - y.i);
    const rest = most.filter((x) => !drawn.includes(x));
    const up = ui.shift();
    const share = view.amount === 'share';
    ui.chart('sfChartSweep', (c, forFile) => ({
      data: drawn.map((x, k) => ({ type: 'scatter', mode: 'lines', x: got.x, y: share ? x.s.share.map((v) => 100 * v) : x.s.conc.map((v) => Math.log10(v) + up), name: SFChem.label(x.s.id), line: { color: c.solids[k], width: 2 }, hovertemplate: `%{x:.3g}: %{y:.3g}${share ? ' %' : ''}<extra>${SFChem.label(x.s.id)}</extra>` })),
      layout: {
        xaxis: { title: ui.axisOf(view.v), range: [a, b] }, hovermode: 'closest', showlegend: !!forFile, shapes: [hereLine(SFResults.propertyOf(it.water, view.v), c)],
        yaxis: share ? { title: `% of the dissolved ${esc(E.el)}`, range: [0, 101] } : { title: `log<sub>10</sub> of the concentration, ${ui.unitText()}` }, margin: { l: 58, r: 16, t: forFile ? 40 : 12, b: 48 },
      },
    }), { label: `The species of ${E.name} in solution against ${ui.WORDS[view.v][1]} from ${SFNumber.print(a)} to ${SFNumber.print(b)}`, name: `simplefunctions_${E.el}_species_${view.v}` });
    const c = ui.colours();
    $('sfSweepLegend').innerHTML = drawn.map((x, k) => `<span>${ui.swatch(c.solids[k])}${SFChem.html(x.s.id)} <span class="sf-muted">up to ${percent(x.top)} %</span></span>`).join('');
    const solids = [...new Set(got.control)].map((k) => SFChem.html(E.solids[k].id));
    $('sfSweepNote').innerHTML = `<p class="sf-muted">In equilibrium with the solid that controls: ${solids.join(', then ')}.${rest.length ? ` ${many(rest.length, 'species', 'species')} not drawn, under ${percent(Math.max(...rest.map((x) => x.top)))} % everywhere: ${rest.map((x) => SFChem.html(x.s.id)).join(', ')}.` : ''}</p>`;
  }

  /* ---------------------------------------------------------------------
     A map over two properties
     --------------------------------------------------------------------- */
  const SIDE = 81;
  function drawMap(it, e, rx, ry) {
    const view = state.view.sweep;
    const E = it.plan.elements[e];
    const got = once('map', `${waterKey(it)} ${e} ${view.v} ${view.v2} ${rx} ${ry}`, () => SFResults.grid(it.plan, it.water, e, view.v, view.v2, rx, ry, SIDE, SIDE));
    const solids = [...new Set(got.control.flat())].filter((k) => k >= 0).sort((p, q) => p - q);
    if (!solids.length) { nothing('No water in this range can be calculated.'); return; }
    const up = ui.shift();
    const flat = got.logS.flat().filter(Number.isFinite);
    let lo = Infinity, hi = -Infinity;
    for (const v of flat) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    const step = [0.1, 0.2, 0.5, 1, 2, 5].find((s) => (hi - lo) / s <= 10) || 5;
    const waters = ui.waters();
    const inside = (w) => { const x = SFResults.propertyOf(w, view.v), y = SFResults.propertyOf(w, view.v2); return x >= rx[0] && x <= rx[1] && y >= ry[0] && y <= ry[1]; };
    const dots = waters.length <= 3000 ? waters.filter(inside) : Array.from({ length: 3000 }, (_, i) => waters[Math.floor(i * waters.length / 3000)]).filter(inside);
    ui.chart('sfChartSweep', (c, forFile) => {
      // One colour to a solid, by its place among those that control somewhere.
      const n = solids.length;
      const scale = solids.flatMap((k, i) => [[i / n, ui.solidColour(k, c)], [(i + 1) / n, ui.solidColour(k, c)]]);
      return {
        data: [
          { type: 'heatmap', x: got.x, y: got.y, z: got.control.map((r) => r.map((k) => (k < 0 ? null : solids.indexOf(k)))), zmin: -0.5, zmax: n - 0.5, colorscale: scale, showscale: false, opacity: c.dark ? 0.45 : 0.34, hoverinfo: 'skip' },
          { type: 'contour', x: got.x, y: got.y, z: got.logS.map((r) => r.map((v) => (Number.isFinite(v) ? v + up : null))), contours: { coloring: 'none', showlabels: true, start: Math.ceil((lo + up) / step) * step, end: hi + up, size: step, labelfont: { size: 11, color: c.text } }, line: { color: c.text, width: 1, smoothing: 0 }, showscale: false,
            customdata: got.control.map((r) => r.map((k) => (k < 0 ? '' : SFChem.label(E.solids[k].id)))), hovertemplate: `${esc(ui.WORDS[view.v][1])} %{x:.3g}, ${esc(ui.WORDS[view.v2][1])} %{y:.3g}<br>log S %{z:.2f}<br>%{customdata}<extra></extra>` },
          ...(dots.length > 1 ? [{ type: 'scatter', mode: 'markers', x: dots.map((w) => SFResults.propertyOf(w, view.v)), y: dots.map((w) => SFResults.propertyOf(w, view.v2)), marker: { size: dots.length > 300 ? 3 : 6, color: c.text, opacity: dots.length > 300 ? 0.4 : 0.8 }, hoverinfo: 'skip', name: 'the waters drawn from' }] : []),
          { type: 'scatter', mode: 'markers', x: [SFResults.propertyOf(it.water, view.v)], y: [SFResults.propertyOf(it.water, view.v2)], marker: { symbol: 'circle-open', size: 15, color: c.text, line: { width: 2.5 } }, hoverinfo: 'skip', name: 'this water' },
          ...(forFile ? solids.map((k) => ({ type: 'scatter', mode: 'markers', x: [null], y: [null], name: SFChem.label(E.solids[k].id), showlegend: true, marker: { symbol: 'square', size: 11, color: ui.solidColour(k, c), opacity: 0.5 } })) : []),
        ],
        layout: { xaxis: { title: ui.axisOf(view.v), range: rx, showgrid: false }, yaxis: { title: ui.axisOf(view.v2), range: ry, showgrid: false }, hovermode: 'closest', showlegend: !!forFile, margin: { l: 62, r: 16, t: forFile ? 40 : 12, b: 48 } },
      };
    }, { label: `log10 S of ${E.name} over ${ui.WORDS[view.v][1]} and ${ui.WORDS[view.v2][1]}, from ${logText(lo + up)} to ${logText(hi + up)}`, name: `simplefunctions_${E.el}_map` });
    const c = ui.colours();
    $('sfSweepLegend').innerHTML = `${solids.map((k) => `<span>${ui.swatch(ui.solidColour(k, c))}${SFChem.html(E.solids[k].id)}</span>`).join('')}<span class="sf-muted">The colour is the solid that controls, the lines are of equal log<sub>10</sub> S in ${ui.unitText()}, the ring is this water${dots.length > 1 ? `, the dots ${dots.length < waters.length ? `${count(dots.length)} of the ${count(waters.length)}` : 'the'} waters drawn from` : ''}.</span>`;
    $('sfSweepNote').innerHTML = '';
  }

  /* ---------------------------------------------------------------------
     The tab
     --------------------------------------------------------------------- */
  function nothing(why) {
    ui.noChart('sfChartSweep');
    $('sfSweepAll').hidden = true;
    ui.charts.delete('sfSweepAll');
    $('sfSweepLegend').innerHTML = '';
    $('sfSweepNote').innerHTML = `<p class="sf-none">${SFChem.prose(why)}</p>`;
  }
  /** The water that is swept, as the One water tab has it, with the plan the panel has now. */
  function swept() {
    const it = ui.currentWater();
    return it && { ...it, plan: it.realisation ? it.plan : ui.plan() };
  }

  function draw() {
    const view = state.view.sweep;
    const it = swept();
    $('sfSweepHow').hidden = !it;
    if (!it) { $('sfSweepLine').textContent = ''; nothing(ui.planError() ? `The data have a mistake: ${ui.planError()}. Put it right on the Data tab.` : 'There is no water to start from. Open or paste a groundwater table, or choose a built-in example, on the left.'); return; }
    drawControls(it);
    const e = ui.fillElements($('sfSweepEl'), it.plan.elements);
    $('sfSweepLine').innerHTML = `Water ${count(it.place + 1)}${it.base.id ? `, <b>${esc(it.name)}</b>` : ''}${it.edited ? ', as changed on the One water tab' : ''}, all else in it left as it is. <button type="button" class="sf-link" data-on-click="sf:tab" data-tab="water" data-key="other">Another water</button>`;
    const range = rangeOf('v', it.water);
    if (view.show !== 'all') { $('sfSweepAll').hidden = true; ui.charts.delete('sfSweepAll'); }
    if (view.show === 'one') drawOne(it, e, range);
    else if (view.show === 'all') drawAll(it, range);
    else if (view.show === 'species') drawSpecies(it, e, range);
    else drawMap(it, e, range, rangeOf('v2', it.water));
  }
  ui.TABS.sweep = { draw };

  registerActions({
    'sf:sweepOver': (ev, el) => {
      const which = el.id === 'sfSweepV' ? 'v' : 'v2';
      const view = state.view.sweep;
      view[which] = el.value;
      ENDS[which].forEach((end) => { view[end] = ''; });
      for (const id of which === 'v' ? ['sfSweepFrom', 'sfSweepTo'] : ['sfSweepFrom2', 'sfSweepTo2']) ui.why($(id), '');
      ui.saveState();
      ui.draw();
    },
    'sf:sweepRange': (ev, el) => {
      const view = state.view.sweep;
      const which = /2$/.test(el.id) ? 'v2' : 'v';
      const end = ENDS[which][/From/.test(el.id) ? 0 : 1];
      const it = swept();
      if (!it) return;
      const [least, most] = SFResults.BOUNDS[view[which]];
      const x = numberIn(el, { least, most, empty: NaN });
      if (x === undefined) return;
      const before = view[end];
      view[end] = Number.isNaN(x) ? '' : SFNumber.write(x);
      const [a, b] = rangeOf(which, it.water);
      if (!(a < b)) { view[end] = before; ui.why(el, 'The first number has to be below the second.'); return; }
      // The other end was refused for this one's sake, perhaps: it is right now.
      const ids = which === 'v' ? ['sfSweepFrom', 'sfSweepTo'] : ['sfSweepFrom2', 'sfSweepTo2'];
      ids.forEach((id) => ui.why($(id), ''));
      if (Number.isNaN(x)) el.blur();
      ui.saveState();
      ui.draw();
    },
    'sf:sweepElement': (ev, el) => { state.el = el.dataset.el; ui.setView('sweep.show', 'one'); },
  });

  /* ---------------------------------------------------------------------
     Files
     --------------------------------------------------------------------- */
  /** What is drawn, as numbers. */
  function rowsDrawn() {
    const it = swept();
    if (!it) throw new Error('there is no water');
    const view = state.view.sweep;
    const e = Math.max(0, it.plan.elements.findIndex((E) => E.el === state.el));
    const E = it.plan.elements[e];
    const up = ui.shift();
    const head = (k) => `${nameOf(k)}${ui.WORDS[k][2] ? ` (${ui.WORDS[k][2]})` : ''}`;
    const range = rangeOf('v', it.water);
    const unit = `log10 S (${ui.unitText()})`;
    if (view.show === 'one') {
      const got = SFModel.sweep(it.plan, it.water, e, view.v, ...range, POINTS);
      return [[head(view.v), `${E.el}, ${unit}`, 'Controlling solid', ...E.solids.map((s) => `${s.id}, ${unit}`)], ...got.x.map((x, i) => [x, got.total[i] + up, E.solids[got.control[i]].id, ...got.solids.map((y) => y[i] + up)])];
    }
    if (view.show === 'all') {
      const got = allSweeps(it, range);
      return [[head(view.v), ...it.plan.elements.map((x) => `${x.el}, ${unit}`), ...it.plan.elements.map((x) => `${x.el} solid`)], ...got.x.map((x, i) => [x, ...got.S.map((y) => y[i] + up), ...got.control.map((k, j) => it.plan.elements[j].solids[k[i]].id)])];
    }
    if (view.show === 'species') {
      const got = SFResults.speciesSweep(it.plan, it.water, e, view.v, ...range, POINTS);
      return [[head(view.v), 'Controlling solid', ...got.species.map((s) => `${s.id} (${ui.unitText()})`), ...got.species.map((s) => `${s.id}, share`)], ...got.x.map((x, i) => [x, E.solids[got.control[i]].id, ...got.species.map((s) => s.conc[i] * ui.scale()), ...got.species.map((s) => s.share[i])])];
    }
    const got = SFResults.grid(it.plan, it.water, e, view.v, view.v2, range, rangeOf('v2', it.water), SIDE, SIDE);
    return [[head(view.v), head(view.v2), `${E.el}, ${unit}`, 'Controlling solid'], ...got.y.flatMap((y, j) => got.x.map((x, i) => [x, y, got.logS[j][i] + up, got.control[j][i] < 0 ? '' : E.solids[got.control[j][i]].id]))];
  }
  const fileName = () => `simplefunctions_sweep_${state.view.sweep.show === 'all' ? 'all' : state.el}_${state.view.sweep.show === 'species' ? 'species_' : ''}${state.view.sweep.v}${state.view.sweep.show === 'map' ? `_${state.view.sweep.v2}` : ''}`;
  ui.atStart(() => ui.exports('sweep', [
    { label: 'CSV', hint: 'what is drawn, as numbers', run: () => ui.saveCsv(`${fileName()}.csv`, rowsDrawn()) },
    { label: 'Excel', hint: 'what is drawn, as numbers', run: () => ui.saveExcel(`${fileName()}.xlsx`, [{ name: 'Sweep', rows: rowsDrawn(), widths: [16], freezeColumns: 1 }]) },
    { label: 'Copy for a spreadsheet', hint: 'what is drawn, as numbers', run: () => ui.copyRows(rowsDrawn()) },
    ...ui.figures(() => (state.view.sweep.show === 'all' ? 'sfSweepAll' : 'sfChartSweep')),
  ]));
}(window.SFUI));
