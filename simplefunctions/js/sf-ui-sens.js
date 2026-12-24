/* ==========================================================================
   SIMPLEFUNCTIONS.HTML: THE SENSITIVITY TAB

   What the solubilities follow. For one element, how strongly it goes with
   each constant that was sampled and each property of the water that was
   drawn, and the realisations over any of them. For all the elements at once,
   the properties of the water and the strongest constants of each. And how
   the elements go with one another, which a transport calculation that draws
   them apart would lose.
   ========================================================================== */
/* global SFResults, SFChem, registerActions, reportFailure */
(function (ui) {
  'use strict';

  const { $, state, esc, count, many, signed, status } = ui;

  /* ---------------------------------------------------------------------
     The correlations, kept with the run they are of
     --------------------------------------------------------------------- */
  const ones = new WeakMap();
  function oneOf(R, e) {
    if (!ones.has(R)) ones.set(R, new Map());
    const have = ones.get(R);
    if (!have.has(e)) have.set(e, SFResults.sensitivity(R, e));
    return have.get(e);
  }

  const alls = new WeakMap();
  /** Those of all elements: worked out a slice at a time, the tab drawn again when they are there. */
  function allOf(R) {
    let o = alls.get(R);
    if (o) return o;
    const work = SFResults.overview(R);
    o = { result: null, share: 0, ready: null };
    alls.set(R, o);
    const seen = () => state.tab === 'sens' && state.result === R;
    o.ready = new Promise((resolve, reject) => {
      const channel = new MessageChannel();
      const over = (f, x) => { channel.port1.close(); f(x); };
      channel.port1.onmessage = () => {
        // Another run has taken this one's place: there is no more to look at.
        if (state.result !== R) { alls.delete(R); over(reject, new Error('stopped')); return; }
        let done;
        try { done = work.step(24); } catch (e) { alls.delete(R); over(reject, e); return; }
        o.share = work.done / work.total;
        if (done) { o.result = work.result(); over(resolve, o.result); if (seen()) ui.draw(); return; }
        if (seen()) sayHowFar(o);
        channel.port2.postMessage(0);
      };
      channel.port2.postMessage(0);
    });
    o.ready.catch((e) => {
      if (e.message === 'stopped') return;
      if (typeof reportFailure === 'function') reportFailure('sf:overview', e);
      status(`The correlations could not be worked out: ${e.message}`, 'error');
    });
    return o;
  }
  function sayHowFar(o) {
    const line = $('sfSensHowFar');
    if (line) line.textContent = `${Math.round(100 * o.share)} %`;
  }

  /* ---------------------------------------------------------------------
     What an input is called
     --------------------------------------------------------------------- */
  const nameOf = (x) => (x.kind === 'water' ? ui.wordOf(x.property) : SFChem.html(x.name));
  const plainOf = (x) => (x.kind === 'water' ? ui.WORDS[x.property][1] : x.name);
  const kindOf = (x) => (x.kind === 'water' ? 'of the water' : x.group === 'Major ions' ? 'log K°, major ions' : `log K°, ${x.group}`);

  /** Over how many realisations, and how much of a correlation may be chance. */
  function sayOver(R, n) {
    const all = n + (R.res.diag.failed || 0) >= R.res.n;
    return `over ${all ? many(n, 'realisation') : `the first ${count(n)} of ${many(R.res.n, 'realisation')}, those whose constants are kept`}. Within ±${(2 / Math.sqrt(Math.max(4, n))).toFixed(2)} it may be chance.`;
  }

  /* ---------------------------------------------------------------------
     One element: the inputs in order, and the realisations over one of them
     --------------------------------------------------------------------- */
  function drawOne(R, e) {
    const view = state.view.sens;
    const E = R.plan.elements[e];
    const got = oneOf(R, e);
    const most = view.top === 'all' ? Infinity : Number(view.top);
    const rows = got.rows.slice(0, most);
    $('sfScatter').hidden = !rows.length;
    if (!rows.length) {
      $('sfSensLine').textContent = 'Nothing that this element hangs on varied in this run.';
      $('sfSensTable').innerHTML = '';
      ui.noChart('sfChartScatter');
      return;
    }
    $('sfSensLine').innerHTML = `Spearman’s rank correlation ρ of log S of <b>${esc(E.el)}</b> with each thing that varied, ${sayOver(R, got.n)}`;
    const at = Math.max(0, rows.findIndex((x) => x.key === view.input));
    const least = 2 / Math.sqrt(Math.max(4, got.n));
    const c = ui.colours();
    $('sfSensTable').innerHTML = `<table class="sf-table sf-inputs"><thead><tr><th scope="col" class="text">Input</th><th scope="col">ρ</th><th scope="col" class="rho"><span class="sf-axis" aria-hidden="true"><span style="left:0">−1</span><span style="left:50%">0</span><span style="left:100%">1</span></span></th></tr></thead><tbody>${rows.map((x, i) => {
      const from = x.rho < 0 ? 50 + 50 * x.rho : 50;
      return `<tr class="${i === at ? 'selected' : ''}${Math.abs(x.rho) < least ? ' dim' : ''}"><th scope="row" class="text"><button type="button" class="sf-link" data-on-click="sf:sensInput" data-input="${esc(x.key)}" data-key="input:${esc(x.key)}" aria-pressed="${i === at}">${nameOf(x)}</button><small>${esc(kindOf(x))}</small></th>
        <td>${signed(x.rho)}</td><td class="rho" aria-hidden="true"><span class="sf-rho"><i style="left:${from.toFixed(1)}%;width:${(50 * Math.abs(x.rho)).toFixed(1)}%;background:${x.kind === 'water' ? c.water : c.constants}"></i></span></td></tr>`;
    }).join('')}</tbody></table>
      <p class="sf-muted">${ui.swatch(c.constants)}a constant&ensp;${ui.swatch(c.water)}a property of the water.${got.rows.length > rows.length ? ` ${many(got.rows.length - rows.length, 'weaker one')} not shown.` : ''}</p>`;
    const x = rows[at];
    $('sfScatterHead').innerHTML = `log S of ${esc(E.el)} against ${x.kind === 'water' ? '' : 'log K° of '}${nameOf(x)}, ρ ${signed(x.rho)}`;
    scatter(R, e, { of: x.column, title: x.kind === 'water' ? ui.axisOf(x.property) : `log K° of ${SFChem.label(x.name)}, as sampled` }, `simplefunctions_${E.el}_scatter`, `log10 S of ${E.name} against ${plainOf(x)}, a point to a realisation, rank correlation ${signed(x.rho)}`);
  }

  /* ---------------------------------------------------------------------
     The realisations as points, no more than can be told apart
     --------------------------------------------------------------------- */
  const POINTS = 3000;
  function scatter(R, e, across, name, label) {
    const E = R.plan.elements[e];
    const every = SFResults.rowsFor(R);
    const rows = every.length <= POINTS ? every : Array.from({ length: POINTS }, (_, k) => every[Math.floor(k * every.length / POINTS)]);
    const up = ui.shift();
    const x = across.of(rows);
    const y = rows.map((i) => Math.log10(R.res.S[e][i]) + up);
    const solids = E.solids.map((s, k) => ({ s, k, at: [] }));
    rows.forEach((i, j) => solids[R.res.control[e][i]].at.push(j));
    const there = solids.filter((s) => s.at.length);
    const host = ui.chart('sfChartScatter', (c, forFile) => ({
      data: there.map((s) => ({
        type: 'scatter', mode: 'markers', name: SFChem.label(s.s.id), x: s.at.map((j) => x[j]), y: s.at.map((j) => y[j]), customdata: s.at.map((j) => rows[j]),
        marker: { color: ui.solidColour(s.k, c), size: rows.length > 1000 ? 4 : 6, opacity: rows.length > 300 ? 0.6 : 0.9 }, hovertemplate: '%{x:.4g}, %{y:.3f}<extra></extra>',
      })),
      layout: { xaxis: { title: across.title }, yaxis: { title: `log<sub>10</sub> S of ${esc(E.el)}, ${ui.unitText()}` }, hovermode: 'closest', showlegend: !!forFile && there.length > 1, margin: { l: 58, r: 16, t: forFile ? 40 : 12, b: 46 } },
    }), { label, name });
    $('sfScatterLegend').innerHTML = there.map((s) => `<span>${ui.swatch(ui.solidColour(s.k))}${SFChem.html(s.s.id)}</span>`).join('')
      + `<span class="sf-muted">${rows.length < every.length ? `${count(rows.length)} of the realisations. ` : ''}${host ? 'Press a point to see its water and constants.' : ''}</span>`;
    if (host && !host.sfClick) {
      host.sfClick = true;
      host.on('plotly_click', (ev) => ui.lookAtRealisation(ev.points[0].customdata));
    }
  }

  /* ---------------------------------------------------------------------
     All elements, and between them: tables of coloured cells
     --------------------------------------------------------------------- */
  const cell = (rho, c, more = '') => {
    if (!Number.isFinite(rho)) return '<td class="heat none">–</td>';
    const h = ui.heat(rho, c);
    return `<td class="heat" style="background:${h.back};color:${h.ink}">${more ? `<button type="button" ${more}>${signed(rho)}</button>` : signed(rho)}</td>`;
  };

  function drawAll(R, o) {
    const got = o.result;
    const c = ui.colours();
    $('sfSensLine').innerHTML = `Spearman’s rank correlation ρ of log S with the properties of the water and, of the constants, with the strongest four, ${sayOver(R, got.n)}`;
    $('sfSensTable').innerHTML = `<table class="sf-table sf-heat"><thead><tr><th scope="col" class="text">Element</th>${got.properties.map((p) => `<th scope="col">${ui.wordOf(p.property).replace(' total', '')}</th>`).join('')}<th scope="col" class="text">The strongest constants</th></tr></thead><tbody>${got.elements.map((el, e) => `<tr><th scope="row" class="el"><button type="button" class="sf-link" data-on-click="sf:sensElement" data-el="${esc(el)}" data-key="el:${esc(el)}" title="${esc(R.plan.elements[e].name)}: every input">${esc(el)}</button></th>${got.properties.map((p, k) => cell(got.water[e][k], c)).join('')}
      <td class="text"><span class="sf-solids">${got.constants[e].filter((x) => Math.abs(x.rho) >= 2 / Math.sqrt(Math.max(4, got.n))).map((x) => `<span>${SFChem.html(x.name)} <b>${signed(x.rho)}</b></span>`).join('') || '–'}</span></td></tr>`).join('')}</tbody></table>
      <p class="sf-muted">Red where S rises with it, blue where S falls${got.water.some((r) => r.some(Number.isNaN)) ? ', and – where one of the two was the same in every realisation' : ''}. Magnetite, Goethite, HCO<sub>3</sub><sup>−</sup> and the other constants of the water itself count for every element.</p>`;
    ui.charts.set('sfSensTable', { name: 'simplefunctions_sensitivity', build: (k) => mapOf(got.water, got.properties.map((p) => ui.wordOf(p.property).replace(' total', '')), got.elements, k) });
  }

  function drawBetween(R, o) {
    const got = o.result;
    const c = ui.colours();
    const names = got.elements;
    const [a, b] = pairOf(names);
    $('sfSensLine').innerHTML = `Spearman’s rank correlation ρ between the solubilities of the elements, ${sayOver(R, got.n)}`;
    $('sfSensTable').innerHTML = `<table class="sf-table sf-heat sf-between"><thead><tr><th></th>${names.map((el) => `<th scope="col">${esc(el)}</th>`).join('')}</tr></thead><tbody>${names.map((el, i) => `<tr><th scope="row" class="el">${esc(el)}</th>${names.map((other, j) => (i === j ? '<td class="same"></td>'
      : cell(got.between[i][j], c, `data-on-click="sf:sensPair" data-pair="${esc(el)} ${esc(other)}" data-key="pair:${i},${j}" aria-label="${esc(el)} and ${esc(other)}: ${signed(got.between[i][j])}"${el === b && other === a ? ' aria-pressed="true"' : ''}`))).join('')}</tr>`).join('')}</tbody></table>
      <p class="sf-muted">Elements go together where they hang on the same water or the same constants. A transport calculation that draws each element by itself loses this; one that takes the realisations whole, a row of the Samples to a realisation, keeps it. Press a pair to see its realisations.</p>`;
    ui.charts.set('sfSensTable', { name: 'simplefunctions_between', build: (k) => mapOf(got.between, names, names, k) });
    const ea = names.indexOf(a), eb = names.indexOf(b);
    const A = R.plan.elements[ea], B = R.plan.elements[eb];
    $('sfScatterHead').textContent = `log S of ${b} against that of ${a}, ρ ${signed(got.between[eb][ea])}`;
    scatter(R, eb, { of: (rows) => rows.map((i) => Math.log10(R.res.S[ea][i]) + ui.shift()), title: `log<sub>10</sub> S of ${esc(a)}, ${ui.unitText()}` }, `simplefunctions_${a}_${b}`, `log10 S of ${B.name} against that of ${A.name}, a point to a realisation`);
  }
  /** The two elements whose realisations are drawn: those pressed, or the one looked at and its nearest. */
  function pairOf(names) {
    const [row, column] = state.view.sens.pair.split(' ');
    if (names.includes(row) && names.includes(column) && row !== column) return [column, row];
    const e = Math.max(0, names.indexOf(state.el));
    const r = allOf(state.result).result.between[e].map((x, j) => (j === e ? -1 : Math.abs(x) || 0));
    return [names[r.indexOf(Math.max(...r))], names[e]];
  }

  /** Such a table as a picture, for a file. */
  function mapOf(z, across, down, c) {
    return {
      data: [{ type: 'heatmap', z, x: across, y: down, zmin: -1, zmax: 1, colorscale: [[0, c.water], [0.5, c.middle], [1, c.red]], xgap: 1, ygap: 1, text: z.map((r) => r.map((x) => signed(x))), texttemplate: '%{text}', textfont: { size: 9 }, colorbar: { title: { text: 'ρ' }, thickness: 10, outlinewidth: 0 } }],
      layout: { xaxis: { type: 'category', side: 'top', showgrid: false }, yaxis: { type: 'category', autorange: 'reversed', showgrid: false }, margin: { l: 40, r: 10, t: 70, b: 16 } },
    };
  }

  /* ---------------------------------------------------------------------
     The tab
     --------------------------------------------------------------------- */
  function draw() {
    const R = state.result;
    const { show } = state.view.sens;
    const e = ui.fillElements($('sfSensEl'), R.plan.elements);
    $('sfSensElWrap').hidden = show !== 'one';
    $('sfSensTopWrap').hidden = show !== 'one';
    $('sfSensOut').classList.toggle('stacked', show !== 'one');
    ui.charts.delete('sfSensTable');
    if (show === 'one') { drawOne(R, e); return; }
    const o = allOf(R);
    $('sfScatter').hidden = show !== 'between' || !o.result;
    if (!o.result) {
      $('sfSensLine').innerHTML = `Working out how every element goes with every input: <span id="sfSensHowFar">${Math.round(100 * o.share)} %</span>`;
      $('sfSensTable').innerHTML = '';
      return;
    }
    if (show === 'all') drawAll(R, o); else drawBetween(R, o);
  }
  ui.TABS.sens = { draw, needsRun: true };

  /* ---------------------------------------------------------------------
     Files
     --------------------------------------------------------------------- */
  const oneRows = (R, e) => [['Input', 'Kind', 'Group', `Spearman rank correlation with log S of ${R.plan.elements[e].el}`],
    ...oneOf(R, e).rows.map((x) => [plainOf(x), x.kind === 'water' ? 'property of the water' : 'log K', x.kind === 'water' ? '' : x.group, x.rho])];
  const allRows = (got) => [['Element', ...got.properties.map((p) => ui.WORDS[p.property][1]), ...got.constants[0].map((x, i) => [`constant ${i + 1}`, `rho ${i + 1}`]).flat()],
    ...got.elements.map((el, e) => [el, ...got.water[e], ...got.constants[e].flatMap((x) => [x.name, x.rho])])];
  const betweenRows = (got) => [['Element', ...got.elements], ...got.elements.map((el, i) => [el, ...got.between[i]])];

  const run = () => { if (!state.result) throw new Error('there is no run'); return state.result; };
  async function rowsShown() {
    const R = run();
    const { show } = state.view.sens;
    if (show === 'one') return oneRows(R, Math.max(0, R.plan.elements.findIndex((E) => E.el === state.el)));
    const got = await allOf(R).ready;
    return show === 'all' ? allRows(got) : betweenRows(got);
  }
  const fileName = () => `simplefunctions_${state.view.sens.show === 'one' ? `${state.el}_sensitivity` : state.view.sens.show === 'all' ? 'sensitivity' : 'between'}`;

  registerActions({
    'sf:sensInput': (ev, el) => { state.view.sens.input = el.dataset.input; ui.saveState(); ui.draw(); },
    'sf:sensPair': (ev, el) => { state.view.sens.pair = el.dataset.pair; ui.saveState(); ui.draw(); },
    'sf:sensElement': (ev, el) => { state.el = el.dataset.el; ui.setView('sens.show', 'one'); },
  });

  ui.atStart(() => ui.exports('sens', [
    { label: 'CSV', hint: 'the table as it is seen, whole', run: async () => ui.saveCsv(`${fileName()}.csv`, await rowsShown()) },
    { label: 'Excel', hint: 'this element, all, between them', run: async () => {
      const R = run();
      const got = await allOf(R).ready;
      const e = Math.max(0, R.plan.elements.findIndex((E) => E.el === state.el));
      await ui.saveExcel('simplefunctions_sensitivity.xlsx', [
        { name: 'Settings', rows: ui.settingsRows(R), widths: [30, 80] },
        { name: R.plan.elements[e].el, rows: oneRows(R, e), widths: [26, 22, 14, 40] },
        { name: 'All elements', rows: allRows(got), widths: [10], freezeColumns: 1 },
        { name: 'Between elements', rows: betweenRows(got), widths: [10], freezeColumns: 1 },
      ]);
    } },
    { label: 'Copy for a spreadsheet', hint: 'the table as it is seen, whole', run: () => ui.copyRows(rowsShown()) },
    ...ui.figures(() => (state.view.sens.show === 'one' ? 'sfChartScatter' : 'sfSensTable')),
  ]));
  Object.assign(ui, { sensitivityRows: oneRows });
}(window.SFUI));
