/* ==========================================================================
   ENSDF.HTML, THE PAGE: THE INVENTORY TAB

   An initial amount for any drawn member of the chain -- an activity, an
   amount in moles or a mass -- and what becomes of the whole inventory:
   each member's activity, amount, mass or emitted energy over a span of
   time, worked by ensdf-core's decayAt() on the chain as it is drawn. The
   half-life setting counts: a member left out decays as fast as it is made,
   and what it gives off is counted with the member it is carried by
   (secular equilibrium). The chain drawing fills each box, as a bucket, to
   its share of the whole at the time under the cursor, and pointing at a
   line, a box or a row of the table picks out the same member in all three.
   The table gives each member's value at the cursor's time, one of the
   times drawn, or at a time typed over it, which is worked for that time
   alone; its foot has the total.
   The chart is ensdf-inventory.js. The map of the page's files is in
   ensdf-ui-core.js.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // ensdf-ui-core.js
    $, esc, state, saveState, nameHtml, nucLink, supHtml, nameOf, lifeOption, chainRows, download, cell, savePng,
  } = ui;

  const C = KVOT_ENSDF_CORE;
  const CH = KVOT_ENSDF_CHAIN;
  const DOM = KVOT_ENSDF_DOM;
  const INV = KVOT_ENSDF_INVENTORY;

  const TIME_UNITS = [['s', 1], ['min', 60], ['h', 3600], ['d', 86400], ['y', C.YEAR_S]];
  const TIME_WORDS = { s: 'seconds', min: 'minutes', h: 'hours', d: 'days', y: 'years' };
  /* A unit of time by its name, as [name, seconds]: years for one not known. */
  const timeUnit = (u) => TIME_UNITS.find((x) => x[0] === u) || TIME_UNITS[4];
  /* e: which energy, for the quantities that are energies given off; sum:
     the label and unit of that energy integrated over time. */
  const QUANTITIES = [
    { id: 'Bq', label: 'Activity (Bq)', unit: 'Bq' },
    { id: 'mol', label: 'Amount (mol)', unit: 'mol' },
    { id: 'g', label: 'Mass (g)', unit: 'g' },
    { id: 'alpha', label: 'Alpha energy (MeV/s)', unit: 'MeV/s', e: 0, sum: ['Alpha energy, integrated (MeV)', 'MeV'] },
    { id: 'electron', label: 'Electron energy, beta included (MeV/s)', unit: 'MeV/s', e: 1, sum: ['Electron energy, beta included, integrated (MeV)', 'MeV'] },
    { id: 'photon', label: 'Photon energy (MeV/s)', unit: 'MeV/s', e: 2, sum: ['Photon energy, integrated (MeV)', 'MeV'] },
    { id: 'total', label: 'Total emitted energy (MeV/s)', unit: 'MeV/s', e: 3, sum: ['Total emitted energy, integrated (MeV)', 'MeV'] },
    { id: 'W', label: 'Total emitted power (W)', unit: 'W', e: 3, scale: 1.602176634e-13, sum: ['Total emitted energy, integrated (J)', 'J'] },
  ];
  /* A number for an input: plain, or with an exponent when it is long. */
  const inputNum = (v) => {
    if (!(v > 0)) return '';
    /* Rounded before it is written, either way: 100 × 1e-6 is 9.999999999999999e-5 in a computer. */
    const r = +v.toPrecision(10);
    return r >= 1e5 || r < 1e-3 ? r.toExponential().replace(/\.?0+e/, 'e').replace('e+', 'e') : String(r);
  };
  /* A number typed into a field, or NaN: 6.21E12, 6,21e12 and 6 210 000 all
     read, a comma being the decimal mark. Not a sign in front, nor hex, Infinity or 1e999. */
  function readNum(text) {
    const s = String(text).replace(/\s+/g, '').replace(',', '.').replace('−', '-');
    const v = /^(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s) ? +s : NaN;
    return Number.isFinite(v) ? v : NaN;
  }
  const INV_POINTS = 240;
  let invChart = null;
  let inv = null;          // the last calculation: for the chart, the buckets, the table and the files
  let invFrame = 0;        // requestAnimationFrame id while running through the times
  let invHotKey = null;    // the member picked out, by node key

  /* The chain on show, for its inventory: its start, with 'up:' before it for the parents. */
  const invRootKey = () => (state.root ? `${state.chainOpt.dir === 'up' ? 'up:' : ''}${state.root.z},${state.root.a},${state.root.k}` : '');
  const decaysAway = (nd) => !!(nd && nd.kind === 'state' && nd.st && !nd.st.st && nd.st.ts > 0);

  /* The initial inventory of the chain on show, member key -> [value, unit].
     Going down, its start holds 1 Bq until something is set; going up,
     nothing does until the reader gives one of the parents an amount. */
  function invEntries() {
    const k = invRootKey();
    if (!k) return {};
    if (!state.inventories[k]) {
      const r = state.chain && state.chain.root;
      state.inventories[k] = !r || state.chain.up ? {} : { [r.key]: decaysAway(r) ? [1, 'Bq'] : [1, 'mol'] };
    }
    return state.inventories[k];
  }

  const invFileName = (ext) => `inventory-${state.chain.up ? 'parents-' : ''}${nameOf(state.chain.root).key}-${inv.q.id}${inv.q.summed ? '-integrated' : ''}.${ext}`;

  /* The time the table and the boxes show when no cursor is set: the start,
     or for an integrated energy, which is nothing at the start, the end. */
  const invRestTime = () => state.inv.cursor ?? (inv && inv.q.summed ? inv.times.length - 1 : 0);

  /* Atoms in an amount given in Bq, mol or g. A mass takes the mass number for
     the molar mass, which is right to 0.1 % above A = 20. */
  function atomsOf(nd, value, unit) {
    const v = +value;
    if (!(v > 0) || !Number.isFinite(v)) return 0;
    if (unit === 'Bq') return decaysAway(nd) ? (v * nd.st.ts) / Math.LN2 : 0;
    if (unit === 'mol') return v * C.AVOGADRO;
    if (unit === 'g') return (v / nd.a) * C.AVOGADRO;
    return 0;
  }

  /* The span a new chain opens with, as rdc.html chooses it: a power of ten
     past ten half-lives of its start, in the largest unit it is one of. */
  function defaultSpan() {
    const ch = state.chain;
    let ts = ch && ch.root.st && ch.root.st.ts;
    /* A stable start of the parents: the time its own parents take. */
    if (!(ts > 0) && ch && ch.up) ts = Math.max(0, ...ch.root.in.map((e) => (e.from.st && e.from.st.ts > 0 ? e.from.st.ts : 0)));
    if (!(ts > 0)) return { end: 1, unit: 'y' };
    for (let i = TIME_UNITS.length - 1; i >= 0; i--) {
      const v = ts / TIME_UNITS[i][1];
      if (v >= 1 || i === 0) return { end: Math.pow(10, 1 + Math.ceil(Math.log10(v))), unit: TIME_UNITS[i][0] };
    }
    return { end: 1, unit: 'y' };
  }

  function computeInventory() {
    inv = null;
    const ch = state.chain;
    if (!ch || !state.idx) return;
    const rk = invRootKey();
    if (state.inv.for !== rk) {
      const d = defaultSpan();
      state.inv.end = d.end;
      state.inv.from = 0;
      state.inv.unit = d.unit;
      state.inv.for = rk;
      state.inv.cursor = null;
      state.inv.at = null;
    }
    const sys = C.decaySystem(ch);
    const entries = invEntries();
    const n0 = new Float64Array(sys.members.length);
    let any = false;
    sys.members.forEach((nd, i) => {
      const e = entries[nd.key];
      if (!e || nd.kind !== 'state') return;
      n0[i] = atomsOf(nd, e[0], e[1]);
      if (n0[i] > 0) any = true;
    });
    const unit = timeUnit(state.inv.unit);
    const end = (state.inv.end > 0 ? state.inv.end : 1) * unit[1];
    /* A log axis starts where it is told to, or six decades before the end. */
    let from = state.inv.from > 0 ? state.inv.from * unit[1] : end * 1e-6;
    if (!(from < end)) from = end * 1e-6;
    const times = [0];
    if (state.inv.xLog) for (let i = 0; i < INV_POINTS; i++) times.push(from * Math.pow(end / from, i / (INV_POINTS - 1)));
    else for (let i = 1; i <= INV_POINTS; i++) times.push((end * i) / INV_POINTS);
    const q0 = QUANTITIES.find((x) => x.id === state.inv.qty) || QUANTITIES[0];
    /* An energy integrated over time: each member's decays since t = 0 times what it gives off per decay. */
    const q = q0.sum && state.inv.sum ? { ...q0, label: q0.sum[0], unit: q0.sum[1], summed: true } : q0;
    const res = any ? C.decayAt(sys, n0, times, { decays: !!q.summed }) : null;
    const em = sys.members.map((nd) => (nd.kind === 'state' && nd.st && !nd.st.st ? C.chainEmission(state.idx, nd) : null));
    /* What each member gives off per decay of the energy shown, and what the
       quantity shown makes of a member's activity A, atoms N and decays so far D. */
    const per = em.map((e) => (e ? (q.e === 3 ? e.v[0] + e.v[1] + e.v[2] : e.v[q.e]) : 0));
    const valueOf = (nd, i, A, N, D) => (q.id === 'Bq' ? A : q.id === 'mol' ? N / C.AVOGADRO : q.id === 'g' ? (N / C.AVOGADRO) * nd.a : (q.summed ? D : A) * per[i] * (q.scale || 1));
    const theme = DOM.theme();
    /* Every drawn member keeps its colour whatever is shown: its place in the chain. */
    const series = [];
    let slot = 0;
    sys.members.forEach((nd, i) => {
      if (nd.kind === 'fission') return;
      const values = new Float64Array(times.length);
      let peak = 0;
      if (res) {
        for (let t = 0; t < times.length; t++) {
          const v = valueOf(nd, i, res.A[t][i], res.N[t][i], q.summed ? res.D[t][i] : 0);
          values[t] = v;
          if (v > peak) peak = v;
        }
      }
      const style = INV.lineStyle(slot++, theme);
      series.push({ i, nd, key: nd.key, label: CH.nodeName(nd), values, peak, color: style.color, dash: style.dash });
    });
    const shown = series.filter((x) => x.peak > 0);
    const total = new Float64Array(times.length);
    for (const x of shown) for (let t = 0; t < times.length; t++) total[t] += x.values[t];
    inv = { sys, times, res, q, unit, series, shown, total, em, any, root: rk, n0, valueOf, exact: null };
  }

  /* The values at the time typed, worked for that time alone and not read
     off the times drawn: {t, values: member key -> value, total}, or null
     with no time typed. */
  function invExact() {
    if (!inv || !inv.any || state.inv.at === null) return null;
    const t = state.inv.at * inv.unit[1];
    if (inv.exact && inv.exact.t === t) return inv.exact;
    const res = C.decayAt(inv.sys, inv.n0, [t], { decays: !!inv.q.summed });
    const values = new Map();
    let total = 0;
    for (const x of inv.series) {
      const v = inv.valueOf(x.nd, x.i, res.A[0][x.i], res.N[0][x.i], inv.q.summed ? res.D[0][x.i] : 0);
      values.set(x.key, v);
      total += v;
    }
    inv.exact = { t, values, total };
    return inv.exact;
  }

  /* The time drawn that is nearest a time, as its number among them, or null for one past the end. */
  function invNearest(t) {
    const ts = inv.times;
    if (!(t <= ts[ts.length - 1])) return null;
    let i = 1;
    while (i < ts.length - 1 && ts[i] < t) i++;
    return t - ts[i - 1] < ts[i] - t ? i - 1 : i;
  }

  function renderInventory() {
    const pane = $('nzPaneInventory');
    invStop();
    if (!state.chain || !state.idx || !state.root) {
      pane.innerHTML = '<p class="nz-dim">Choose a radionuclide on the chart: its decay chain can be given an initial inventory here, and followed over time.</p>';
      invBuckets();
      return;
    }
    const ch = state.chain;
    const r = ch.root;
    if (!ch.up && r.st && r.st.st) {
      pane.innerHTML = `<p class="nz-dim">${nameHtml(r.z, r.a, r.k, r.nuc)} is stable: it has no decay chain to follow.</p>`;
      invBuckets();
      return;
    }
    if (ch.up && ch.nodes.length === 1) {
      pane.innerHTML = `<p class="nz-dim">Nothing in this database decays to ${nameHtml(r.z, r.a, r.k, r.nuc)}: it has no parents to follow.</p>`;
      invBuckets();
      return;
    }
    computeInventory();
    const unitOpts = TIME_UNITS.map(([u]) => `<option value="${u}"${u === state.inv.unit ? ' selected' : ''}>${TIME_WORDS[u]}</option>`).join('');
    const qOpts = QUANTITIES.map((x) => `<option value="${x.id}"${x.id === inv.q.id ? ' selected' : ''}>${esc(x.label)}</option>`).join('');
    const axisBtn = (axis, on) => `<button type="button" class="nz-btn secondary small" data-on-click="nz:invAxis" data-axis="${axis}" aria-pressed="${on}" title="Logarithmic or linear ${axis === 'x' ? 'time' : 'value'} axis">${axis === 'x' ? 'time' : 'value'}: ${on ? 'log' : 'linear'}</button>`;
    const rows = chainRows(ch).filter((n) => n.kind === 'state').map((n) => {
      const e = invEntries()[n.key];
      const units = decaysAway(n) ? ['Bq', 'mol', 'g'] : ['mol', 'g'];
      const u = e && units.includes(e[1]) ? e[1] : units[0];
      const opts = units.map((x) => `<option value="${x}"${x === u ? ' selected' : ''}>${x}</option>`).join('');
      const plain = C.asciiText(CH.nodeName(n));
      return `<tr data-key="${n.key}" class="${n === ch.root ? 'current' : ''}">
        <td class="nz-inv-swcell"><span class="nz-inv-sw" data-key="${n.key}"></span></td>
        <td class="text">${nucLink(n.z, n.a, n.k)}</td>
        <td class="text nz-dim nz-inv-life">${supHtml(n.st.st ? 'stable' : C.halfLifeShort(n.st) || '?')}</td>
        <td class="text nz-inv-in"><input type="text" spellcheck="false" autocapitalize="off" value="${e && e[0] ? esc(inputNum(e[0])) : ''}" placeholder="0" data-on-input="nz:invValue" data-on-change="nz:invValueDone" data-key="${n.key}" aria-label="Initial amount of ${esc(plain)}"><select data-on-change="nz:invValueUnit" data-key="${n.key}" aria-label="Unit of the initial amount of ${esc(plain)}">${opts}</select></td>
        <td class="nz-inv-now" data-key="${n.key}"></td>
      </tr>`;
    }).join('');
    const rName = nameHtml(r.z, r.a, r.k, r.nuc);
    /* What a member is drawn as: a box on the grid, a circle in the series. */
    const shape = state.chainOpt.style === 'series' ? ['circle', 'circles'] : ['box', 'boxes'];
    pane.innerHTML = `
      <div class="nz-pane-head"><h3>${ch.up ? `Inventory of the parents of ${rName}` : `Inventory of the ${rName} chain`}</h3></div>
      <p class="nz-dim nz-inv-lead">${ch.up ? `Give any of the parents an initial amount below, and follow how ${rName} and every member between grow in from it.` : 'Give any member an initial amount below, and follow each one over time.'} Point at a line, a ${shape[0]} in the chain or a row to find a member in all three; the ${shape[1]} fill to their share at the time under the cursor.</p>
      <div class="nz-inv-bar">
        <label class="nz-field">${state.inv.xLog ? 'From' : 'Up to'}${state.inv.xLog ? ` <input type="text" inputmode="decimal" id="nzInvFrom" value="${esc(inputNum(state.inv.from > 0 ? state.inv.from : state.inv.end * 1e-6))}" data-on-change="nz:invFrom" aria-label="Start of the time span"> to` : ''} <input type="text" inputmode="decimal" id="nzInvEnd" value="${esc(inputNum(state.inv.end))}" data-on-change="nz:invEnd" aria-label="End of the time span"> <select id="nzInvUnit" data-on-change="nz:invUnit" aria-label="Unit of the time span">${unitOpts}</select></label>
        <label class="nz-field">Show <select id="nzInvQty" data-on-change="nz:invQty">${qOpts}</select></label>
        ${inv.q.sum ? `<label class="nz-check" title="The energy given off from the start up to each time, instead of the rate at that time"><input type="checkbox" id="nzInvSum" data-on-change="nz:invSum"${inv.q.summed ? ' checked' : ''}> integrated over time</label>` : ''}
      </div>
      <div class="nz-inv-tools">
        <button type="button" class="nz-btn small" id="nzInvPlay" data-on-click="nz:invPlay" title="Move the cursor from the start to the end, filling the ${shape[1]} as it goes">Run through</button>
        ${axisBtn('x', state.inv.xLog)} ${axisBtn('y', state.inv.yLog)}
        <span class="nz-dialog-gap"></span>
        <button type="button" class="nz-btn secondary small" data-on-click="nz:invCsv" title="The values drawn, as a table">CSV</button>
        <button type="button" class="nz-btn secondary small" data-on-click="nz:invSvg">SVG</button>
        <button type="button" class="nz-btn secondary small" data-on-click="nz:invPng">PNG</button>
      </div>
      <div class="nz-inv-chart" id="nzInvChart"></div>
      <div class="nz-inv-when">
        <p class="nz-inv-at" id="nzInvAt"></p>
        <label class="nz-field nz-inv-time">Values at <input type="text" id="nzInvTime" spellcheck="false" autocomplete="off" value="${state.inv.at === null ? '' : esc(inputNum(state.inv.at) || '0')}" placeholder="a time" data-on-input="nz:invTime" data-on-change="nz:invTimeDone" aria-label="A time to give every member’s value at, in ${TIME_WORDS[state.inv.unit]}" aria-describedby="nzInvTimeBad"> ${TIME_WORDS[state.inv.unit]}</label>
        <span class="nz-inv-bad" id="nzInvTimeBad" role="alert" hidden>Not a time, so the values are as they were. Write it as 30, 2.5 or 1e6.</span>
      </div>
      <div class="nz-table-wrap"><table class="nz-table nz-inv-table">
        <colgroup><col class="nz-inv-c-sw"><col><col class="nz-inv-c-life"><col class="nz-inv-c-in"><col class="nz-inv-c-now"></colgroup>
        <thead><tr><th></th><th class="text">Member</th><th class="text">T½</th><th class="text">Initial amount</th><th>${esc(inv.q.unit)}</th></tr></thead>
        <tbody>${rows}</tbody>
        <tfoot id="nzInvFoot" hidden><tr><td></td><td class="text" colspan="3">Total</td><td class="nz-inv-now" id="nzInvTotal"></td></tr></tfoot>
      </table></div>
      <p><button type="button" class="nz-btn secondary small" data-on-click="nz:invClear">Clear every amount</button></p>
      <div id="nzInvNotes"></div>`;
    for (const tr of pane.querySelectorAll('.nz-inv-table tbody tr')) {
      tr.addEventListener('pointerenter', () => invPointAt(tr.dataset.key));
      tr.addEventListener('pointerleave', () => invPointAt(null));
    }
    invChart = INV.createInventoryChart($('nzInvChart'), { onHover: invHover, onPick: invPick });
    invFill();
  }

  /* What the amounts change: the swatches, the notes, the chart and the
     values. The fields are left as they are, so a recalculation while the
     reader types leaves the text alone. */
  function invFill() {
    for (const sw of $('nzPaneInventory').querySelectorAll('.nz-inv-sw')) {
      const x = inv.series.find((y) => y.key === sw.dataset.key);
      const on = !!(x && x.peak > 0);
      sw.classList.toggle('none', !on);
      sw.style.borderTopColor = on ? x.color : '';
      sw.style.borderTopStyle = on ? (x.dash ? 'dashed' : 'solid') : '';
    }
    $('nzInvNotes').innerHTML = invNotes();
    drawInvChart();
  }

  function drawInvChart() {
    if (!invChart || !inv) return;
    if (!inv.any) {
      invChart.render(null, state.chain && state.chain.up ? 'No initial inventory: give one of the parents an amount below.' : 'No initial inventory: give a member an amount below.');
    } else if (!inv.shown.length) {
      invChart.render(null, `Nothing in this chain has ${inv.q.id === 'Bq' ? 'an activity' : 'emitted energy'} to draw.`);
    } else {
      invChart.render({
        times: inv.times, tScale: { factor: inv.unit[1], unit: inv.unit[0] },
        series: inv.shown.map((x) => ({ label: x.label, values: x.values, color: x.color, dash: x.dash })),
        total: inv.shown.length > 1 ? inv.total : null, yTitle: inv.q.label, xLog: state.inv.xLog, yLog: state.inv.yLog,
      });
      invCursor();
    }
    invShowRest();
  }

  /* The chart's cursor: at the time typed, where the span holds it, or where a click left it. */
  function invCursor() {
    const ex = invExact();
    const at = ex ? invNearest(ex.t) : state.inv.cursor;
    if (at === null || at >= inv.times.length) invChart.setCursor();
    else invChart.setCursor(at, ex ? ex.t / inv.unit[1] : undefined);
  }

  /* The notes under the table: how the energies are got, what is carried, what is not known. */
  function invNotes() {
    const notes = [];
    const energy = inv.q.e !== undefined;
    const carried = inv.sys.members.filter((nd) => nd.carried && nd.carried.length && nd.st && !nd.st.st);
    if (carried.length) {
      const list = carried.slice(0, 8).map((nd) => `${nameHtml(nd.z, nd.a, nd.k, nd.nuc)} (${nd.carried.slice(0, 5).map((c) => supHtml(C.plainName(c.z, c.a, c.k, state.idx.get(c.z, c.a)))).join(', ')}${nd.carried.length > 5 ? ', …' : ''})`);
      notes.push(`Members left out by the half-life setting decay as fast as they are made, in secular equilibrium with the member that feeds them: what they give off is counted with it — ${list.join('; ')}${carried.length > 8 ? '; …' : ''}. Their own activity is not drawn.`);
    }
    if (inv.q.summed) notes.push('Integrated over time, each value is the energy given off from the start (t = 0) up to that time: each member’s decays are counted as the chain decays, by the same calculation, so the sum is exact and does not depend on the points drawn.');
    if (energy) {
      notes.push('Energy per decay is worked out from the ENSDF decay data sets: alpha particles with the recoil of the nucleus, the mean beta and positron energies, gamma rays, annihilation radiation, and the de-excitation energy the gamma rays do not carry (conversion electrons, with the X-rays and Auger electrons that follow them). X-rays and Auger electrons after electron capture, which ENSDF does not list, are estimated from the K-shell binding energy. Neutrinos and fission fragments are not counted.');
      const unknown = inv.sys.members.filter((nd, i) => decaysAway(nd) && inv.em[i] && !inv.em[i].known);
      const est = inv.sys.members.filter((nd, i) => decaysAway(nd) && inv.em[i] && inv.em[i].estimated);
      if (unknown.length) notes.push(`Not all of what these give off is known — for some of their decays the database has no data set, or one that does not say where they go, or no percentage: ${unknown.map((nd) => nameHtml(nd.z, nd.a, nd.k, nd.nuc)).join(', ')}.`);
      if (est.length) notes.push(`Estimated in part (from a Q-value, from gamma intensities the data set gives only relative to each other, or from feedings of the daughter’s levels that it leaves out, or that add up to more than all decays): ${est.map((nd) => nameHtml(nd.z, nd.a, nd.k, nd.nuc)).join(', ')}.`);
    }
    if (inv.q.id === 'g' || Object.values(invEntries()).some((e) => e[1] === 'g')) notes.push('A mass is converted with the mass number as the molar mass (g/mol), which is right to within 0.1 % above A = 20.');
    const noLife = inv.sys.members.filter((nd) => nd.kind === 'state' && nd.st && !nd.st.st && !(nd.st.ts > 0));
    if (noLife.length) notes.push(`With no half-life in the database these are held, not decayed: ${noLife.map((nd) => nameHtml(nd.z, nd.a, nd.k, nd.nuc)).join(', ')}.`);
    notes.push('Worked by the Chebyshev rational approximation of the matrix exponential (CRAM, order 16), exact for any span; values more than twelve decades below the largest are not drawn.');
    return `<ul class="nz-note">${notes.map((n) => `<li>${n}</li>`).join('')}</ul>`;
  }

  /* Shares of the whole by member key: at time index t, or at the time typed. */
  function invLevels(t, ex) {
    if (!inv || !inv.any || !inv.shown.length) return null;
    const tot = ex ? ex.total : inv.total[t];
    const out = new Map();
    for (const x of inv.shown) out.set(x.key, tot > 0 ? (ex ? ex.values.get(x.key) : x.values[t]) / tot : 0);
    return out;
  }

  /* The boxes of the chain drawing as buckets, while the Inventory tab is open. */
  function invBuckets(t) {
    const svg = $('nzChainSvg');
    if (!svg || !svg.firstChild) return;
    const on = state.tab === 'inventory' && inv && inv.root === invRootKey();
    /* With no time given, the time the table rests at: the one typed, or the cursor's. */
    const ex = on && t === undefined ? invExact() : null;
    CH.setLevels(svg, on ? invLevels(t ?? invRestTime(), ex) : null);
    CH.setHot(svg, on ? invHotKey : null);
  }

  /* The time shown, one of those drawn: the table's last column, its total and the boxes. */
  function invShowTime(t) {
    if (!inv) return;
    const when = `${supHtml(INV.numText(inv.times[t] / inv.unit[1]))} ${esc(TIME_WORDS[inv.unit[0]])}`;
    invValues(!t ? 'At the start:' : inv.q.summed ? `In the first ${when}:` : `At ${when}:`, (x) => x.values[t], inv.total[t]);
    invBuckets(t);
  }

  /* What the table and the boxes show while nothing points at the chart:
     the time typed, to the number of figures it was typed with, or the cursor's. */
  function invShowRest() {
    const ex = invExact();
    if (!ex) { invShowTime(invRestTime()); return; }
    const when = `${esc(inputNum(state.inv.at) || '0')} ${esc(TIME_WORDS[inv.unit[0]])}`;
    invValues(!ex.t ? 'At the start:' : inv.q.summed ? `In the first ${when}:` : `At ${when}:`, (x) => ex.values.get(x.key), ex.total);
    invBuckets();
  }

  /* The table's last column, by what gives each member's value, with the line over it and the total at its foot. */
  function invValues(caption, valueOf, total) {
    const pane = $('nzPaneInventory');
    const at = $('nzInvAt');
    if (at) at.innerHTML = caption;
    for (const td of pane.querySelectorAll('tbody .nz-inv-now')) {
      const x = inv.series.find((y) => y.key === td.dataset.key);
      td.innerHTML = x && inv.any ? supHtml(INV.numText(valueOf(x))) : '';
    }
    const foot = $('nzInvFoot');
    if (!foot) return;
    foot.hidden = !(inv.any && inv.shown.length > 1);
    $('nzInvTotal').innerHTML = foot.hidden ? '' : supHtml(INV.numText(total));
  }

  /* No time typed any more: the field is emptied, and the table follows the cursor again. */
  function invNoTime() {
    state.inv.at = null;
    const f = $('nzInvTime');
    if (f) { f.value = ''; f.removeAttribute('aria-invalid'); $('nzInvTimeBad').hidden = true; }
  }

  /* A member picked out from anywhere: its line, its box and its row. */
  function invPointAt(key) {
    if (state.tab !== 'inventory' || !inv) return;
    if (invChart) invChart.setHot(key ? inv.shown.findIndex((x) => x.key === key) : null);
    markHot(key);
  }

  /* A member picked out on the chart, which marks its own line. */
  function invHover(k, t) {
    markHot(k === null || k === undefined ? null : inv.shown[k].key);
    if (t === null || t === undefined) invShowRest(); else invShowTime(t);
  }

  /* The member picked out, or none: its box in the chain drawing and its row. */
  function markHot(key) {
    invHotKey = key;
    const svg = $('nzChainSvg');
    if (svg && svg.firstChild) CH.setHot(svg, key);
    for (const tr of $('nzPaneInventory').querySelectorAll('.nz-inv-table tbody tr')) tr.classList.toggle('hot', tr.dataset.key === key);
  }

  /* A click on the chart: the cursor stands there, and it is the cursor's time the table gives. */
  function invPick(t) {
    state.inv.cursor = t;
    invNoTime();
    invShowTime(t);
  }

  /* Run the cursor from the first time to the last, in about seven seconds. */
  function invPlayToggle() {
    if (invFrame) { invStop(); return; }
    if (!inv || !inv.any || !invChart) return;
    const btn = $('nzInvPlay');
    if (btn) btn.textContent = 'Stop';
    invNoTime();
    const n = inv.times.length;
    let start = null;
    const from = state.inv.cursor !== null && state.inv.cursor < n - 1 ? state.inv.cursor : 0;
    const step = (now) => {
      if (start === null) start = now - (from / (n - 1)) * 7000;
      const t = Math.min(n - 1, Math.round(((now - start) / 7000) * (n - 1)));
      state.inv.cursor = t;
      invChart.setCursor(t);
      invShowTime(t);
      if (t >= n - 1) { invStop(); return; }
      invFrame = requestAnimationFrame(step);
    };
    invFrame = requestAnimationFrame(step);
  }

  function invStop() {
    if (invFrame) cancelAnimationFrame(invFrame);
    invFrame = 0;
    const btn = $('nzInvPlay');
    if (btn) btn.textContent = 'Run through';
  }

  /* A recalculation shortly after the last keystroke. The table stays as it
     is: drawn again, a field would show its amount as the page writes it
     ("6." as 6, "6.21E1" as 62.1), and the next keystroke would go on from that. */
  let invTimer = 0;
  function invRecalc() {
    clearTimeout(invTimer);
    invTimer = setTimeout(() => {
      invStop();
      computeInventory();
      if (inv && $('nzInvChart')) {
        invFill();
        /* Drawn again, the chart has lost the member the row and the chain still pick out. */
        if (invHotKey) invPointAt(invHotKey);
      } else renderInventory();
      saveState();
    }, 250);
  }

  function invCsv() {
    if (!inv || !inv.any) return;
    const head = [`time (${inv.unit[0]})`].concat(inv.shown.map((x) => `${C.asciiText(x.label)} ${inv.q.label}`), inv.shown.length > 1 ? [`total ${inv.q.label}`] : []);
    const rows = [
      ['ENSDF decay chain inventory'].map(cell).join(','),
      ['release', state.source ? state.source.label : ''].map(cell).join(','),
      ['chain start', nameOf(state.chain.root).text].map(cell).join(','),
      ['chain runs', state.chain.up ? 'up, to the parents' : 'down, to the daughters'].map(cell).join(','),
      ['isomer and half-life setting', lifeOption().text].map(cell).join(','),
      ['initial amounts', ...Object.entries(invEntries()).filter((e) => +e[1][0] > 0).map(([k, e]) => { const nd = state.chain.nodes.find((n) => n.key === k); return nd ? `${C.asciiText(CH.nodeName(nd))} ${e[0]} ${e[1]}` : ''; })].map(cell).join(','),
      '',
      head.map(cell).join(','),
    ];
    /* The time typed is a row among the times drawn, where it is not one of them. */
    const ex = invExact();
    let typed = ex && !inv.times.includes(ex.t) ? ex : null;
    const row = (t, valueOf, total) => rows.push([+(t / inv.unit[1]).toPrecision(8)].concat(inv.shown.map((x) => +valueOf(x).toPrecision(8)), inv.shown.length > 1 ? [+total.toPrecision(8)] : []).map(cell).join(','));
    const typedRow = () => { row(typed.t, (x) => typed.values.get(x.key), inv.shown.reduce((sum, x) => sum + typed.values.get(x.key), 0)); typed = null; };
    inv.times.forEach((t, i) => {
      if (typed && typed.t < t) typedRow();
      row(t, (x) => x.values[i], inv.total[i]);
    });
    if (typed) typedRow();
    download(invFileName('csv'), '﻿' + rows.join('\r\n'), 'text/csv');
  }

  function invSvg() {
    if (!invChart || !inv || !inv.any) return;
    download(invFileName('svg'), invChart.svgFile(), 'image/svg+xml');
  }

  function invPng() {
    if (!invChart || !inv || !inv.any) return;
    const svg = invChart.svg;
    savePng(invChart.svgFile(), +svg.getAttribute('width'), +svg.getAttribute('height'), invFileName('png'), 'ensdf:invPng', 'chart');
  }

  /* Set up once as the page starts. */
  function setupInventory() {
    /* The inventory chart is drawn to the width of its pane, in the next
       frame: its height follows its width, and a pane that changed size
       inside the observer's own call would set off a resize loop. */
    let invWidth = 0, invFit = 0;
    new ResizeObserver(() => {
      if (invFit) return;
      invFit = requestAnimationFrame(() => {
        invFit = 0;
        const w = $('nzPaneInventory').clientWidth;
        if (state.tab !== 'inventory' || !w || Math.abs(w - invWidth) < 8) return;
        invWidth = w;
        drawInvChart();
      });
    }).observe($('nzPaneInventory'));
  }

  registerActions({
    'nz:invValue': (ev, el) => {
      /* Text on its way to a number, as 6.21E is to 6.21E12, leaves the amount as it was. */
      const text = el.value.trim();
      const v = readNum(text);
      if (text && !(v >= 0)) return;
      el.removeAttribute('aria-invalid');
      el.removeAttribute('title');
      const e = invEntries();
      const unit = el.parentNode.querySelector('select').value;
      if (v > 0) e[el.dataset.key] = [v, unit]; else delete e[el.dataset.key];
      invRecalc();
    },
    'nz:invValueDone': (ev, el) => {
      /* Left as no number: marked, and the amount in use stays. */
      const text = el.value.trim();
      if (!text || readNum(text) >= 0) return;
      el.setAttribute('aria-invalid', 'true');
      el.title = 'Not a number, so the amount was not changed. Write it as 6.21E12 or 6,21e12, for example.';
    },
    'nz:invValueUnit': (ev, el) => {
      const e = invEntries();
      const k = el.dataset.key;
      const v = readNum(el.parentNode.querySelector('input').value.trim());
      /* A unit picked before the amount is typed waits for it: nothing to work out yet. */
      if (v > 0) e[k] = [v, el.value];
      else if (e[k]) e[k] = [e[k][0], el.value];
      else return;
      invRecalc();
    },
    'nz:invEnd': (ev, el) => { const v = readNum(el.value.trim()); if (v > 0) { state.inv.end = v; state.inv.cursor = null; } renderInventory(); saveState(); },
    'nz:invFrom': (ev, el) => { const v = readNum(el.value.trim()); if (v > 0) { state.inv.from = v; state.inv.cursor = null; } renderInventory(); saveState(); },
    'nz:invUnit': (ev, el) => {
      /* The same span in the new unit. */
      const f0 = timeUnit(state.inv.unit)[1], f1 = timeUnit(el.value)[1];
      state.inv.end = +(state.inv.end * f0 / f1).toPrecision(6);
      if (state.inv.from > 0) state.inv.from = +(state.inv.from * f0 / f1).toPrecision(6);
      if (state.inv.at !== null) state.inv.at = +(state.inv.at * f0 / f1).toPrecision(6);
      state.inv.unit = el.value;
      state.inv.cursor = null;
      renderInventory();
      saveState();
    },
    'nz:invQty': (ev, el) => { state.inv.qty = el.value; renderInventory(); saveState(); },
    'nz:invSum': (ev, el) => { state.inv.sum = el.checked; renderInventory(); saveState(); },
    'nz:invAxis': (ev, el) => {
      if (el.dataset.axis === 'x') { state.inv.xLog = !state.inv.xLog; state.inv.cursor = null; } else state.inv.yLog = !state.inv.yLog;
      renderInventory();
      saveState();
    },
    'nz:invTime': (ev, el) => {
      /* Emptied, the table follows the cursor again; text on its way to a number leaves the time as it was. */
      const text = el.value.trim();
      const v = readNum(text);
      if (text && !(v >= 0)) return;
      el.removeAttribute('aria-invalid');
      $('nzInvTimeBad').hidden = true;
      state.inv.at = text ? v : null;
      if (!inv || !inv.any) return;
      invStop();
      if (invChart && inv.shown.length) invCursor();
      invShowRest();
    },
    'nz:invTimeDone': (ev, el) => {
      /* Left as no number: marked, with a line under it that says so, and the time in use stays. */
      const text = el.value.trim();
      if (!text || readNum(text) >= 0) return;
      el.setAttribute('aria-invalid', 'true');
      $('nzInvTimeBad').hidden = false;
    },
    'nz:invPlay': () => invPlayToggle(),
    'nz:invClear': () => { state.inventories[invRootKey()] = {}; state.inv.cursor = null; renderInventory(); saveState(); },
    'nz:invCsv': () => invCsv(),
    'nz:invSvg': () => invSvg(),
    'nz:invPng': () => invPng(),
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    renderInventory, invStop, invBuckets, invPointAt, setupInventory,
  });
}(EnsdfUI));
