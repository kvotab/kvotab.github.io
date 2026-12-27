/* ==========================================================================
   ENSDF.HTML, THE PAGE: THE INVENTORY TAB

   What amounts of the members of a chain, or of several nuclides put
   together, come to over time: each member's activity, amount, mass or
   emitted energy, worked by ensdf-core.js's decayAt() on the chain as it is
   drawn, or on the chains of the nuclides entered as one
   (ensdf-amounts.js's mixture()). The half-life setting counts: a member
   left out decays as fast as it is made, and what it gives off is counted
   with the member it is carried by (secular equilibrium).

   The chain drawing fills each box, as a bucket, to its share of the whole
   at the time under the cursor, and pointing at a line, a box or a row of
   the table picks out the same member in all three. The table gives each
   member's value at the cursor's time, one of the times drawn; or at a time
   typed, or on a day, which is worked for that time alone; its foot has the
   total. Below it the page works the other way: when a value is reached,
   and when it is greatest.

   Amounts are read with their units (ensdf-units.js), and kept by chain
   (ensdf-settings.js's amountsOut()). The chart is ensdf-inventory.js. The
   map of the page's files is in ensdf-ui-core.js.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // ensdf-ui-core.js
    $, esc, state, saveState, borrow, keepAmounts, followAmounts, nameHtml, nucLink, supHtml, nameOf, lifeOption, chainRows, badField, switchHtml, redraw, offerUndo,
    // ensdf-ui-save.js
    saves, showSaves,
    // ensdf-ui-panel.js
    leadOnHtml, lifeHtml, emptyHtml,
  } = ui;

  const C = KVOT_ENSDF_CORE;
  const CH = KVOT_ENSDF_CHAIN;
  const DOM = KVOT_ENSDF_DOM;
  const U = KVOT_ENSDF_UNITS;
  const INV = KVOT_ENSDF_INVENTORY;
  const DERIVE = KVOT_ENSDF_DERIVE;
  const AM = KVOT_ENSDF_AMOUNTS;

  /* ---------------------------------------------------------------------
     What can be shown
     --------------------------------------------------------------------- */
  /*
    unit: the setting with the unit it is shown in, of the kind of ensdf-units.js's UNITS;
    e: which energy per decay, for the quantities that are energies given off;
    sum: the name and the unit of that energy integrated over time.
  */
  const QUANTITIES = [
    { id: 'Bq', text: 'Activity', kind: 'activity', unit: 'inBq' },
    { id: 'mol', text: 'Amount', kind: 'amount', unit: 'inMol' },
    { id: 'g', text: 'Mass', kind: 'mass', unit: 'inG' },
    { id: 'alpha', text: 'Alpha energy', in: 'MeV/s', e: 0, sum: ['Alpha energy, integrated', 'MeV'] },
    { id: 'electron', text: 'Electron energy, beta included', in: 'MeV/s', e: 1, sum: ['Electron energy, beta included, integrated', 'MeV'] },
    { id: 'photon', text: 'Photon energy', in: 'MeV/s', e: 2, sum: ['Photon energy, integrated', 'MeV'] },
    { id: 'total', text: 'Total emitted energy', in: 'MeV/s', e: 3, sum: ['Total emitted energy, integrated', 'MeV'] },
    { id: 'W', text: 'Total emitted power', in: 'W', e: 3, scale: DERIVE.MEV, sum: ['Total emitted energy, integrated', 'J'] },
    { id: 'ratio', text: 'Activity relative to' },
  ];
  const unitsOf = (kind) => U.UNITS.find((g) => g.kind === kind).units;

  /* The quantity shown, with its unit: {id, text, in: the unit as it is written, label, f: how much of the base unit one of it is, …}.
     The activity relative to that of the start is of a chain that runs down. */
  function quantity(ch) {
    let q = QUANTITIES.find((x) => x.id === state.inv.qty) || QUANTITIES[0];
    if (q.id === 'ratio') {
      if (!isMix() && ch && !ch.up && decaysAway(ch.root)) return { ...q, ratio: true, in: '', f: 1, label: `Activity relative to ${CH.nodeName(ch.root)}` };
      q = QUANTITIES[0];
    }
    if (q.kind) {
      const all = unitsOf(q.kind), id = all.includes(state.inv[q.unit]) ? state.inv[q.unit] : q.id;
      return { ...q, unitId: id, in: U.unitText(id), f: U.factor(id), label: `${q.text} (${U.unitText(id)})` };
    }
    /* An energy integrated over time: each member's decays since the start times what it gives off per decay. */
    const summed = state.inv.sum, [text, unit] = summed ? q.sum : [q.text, q.in];
    return { ...q, text, in: unit, f: 1, summed, label: `${text} (${unit})` };
  }

  /* A number for an input: plain, or with an exponent when it is long. */
  const inputNum = (v) => {
    if (!(v > 0)) return '';
    /* Rounded before it is written, either way: 100 × 1e-6 is 9.999999999999999e-5 in a computer. */
    const r = +v.toPrecision(10);
    return r >= 1e5 || r < 1e-3 ? r.toExponential().replace(/\.?0+e/, 'e').replace('e+', 'e') : String(r);
  };
  const decaysAway = (nd) => !!(nd && nd.kind === 'state' && nd.st && !nd.st.st && nd.st.ts > 0);
  const nameOfNode = (nd) => nameHtml(nd.z, nd.a, nd.k, nd.nuc);
  const plainOf = (nd) => C.asciiText(CH.nodeName(nd));

  const INV_POINTS = 240;
  /* So many lines of a mixture are drawn: those that are the greatest part of the whole at some time. */
  const MOST_LINES = 24;
  let invChart = null;
  let inv = null;          // the last calculation: for the chart, the buckets, the table and the files
  let invFrame = 0;        // requestAnimationFrame id while running through the times
  let invHotKey = null;    // the member picked out, by node key

  /* ---------------------------------------------------------------------
     The amounts
     --------------------------------------------------------------------- */
  const isMix = () => state.inv.of === 'mix';
  /* What the amounts are of: the chain on show by its start, with 'up:' before it for the parents, or the mixture. */
  const invKey = () => (isMix() ? 'mix' : state.root ? `${state.chainOpt.dir === 'up' ? 'up:' : ''}${state.root.z},${state.root.a},${state.root.k}` : '');
  const lent = new Set();  // the amounts that an address brought, by the same key: for this visit, until the reader changes them

  /* An isomer is kept with the energy of its level, and is the one of that energy in another database, where its number may be another's. */
  function keyNow(member, v) {
    const [z, a, k] = member.split(',').map(Number);
    const s = k && v[2] !== undefined ? ui.stateIn({ z, a, k, e: v[2] }) : null;
    return s ? `${s.z},${s.a},${s.k}` : member;
  }
  /*
    The amounts of what is on show, or of another chain by its key, {e:
    {member: [value, unit]}, d: the day they are of}. Going down, a chain's
    start holds 1 Bq until something is set; going up, nothing does until the
    reader gives one of the parents an amount.
  */
  function amounts(key = invKey()) {
    const one = state.amounts.get(key);
    if (one) return { e: Object.fromEntries(Object.entries(one.e).map(([member, v]) => [keyNow(member, v), v])), d: one.d || '' };
    const r = key === invKey() && !isMix() && state.chain && !state.chain.up ? state.chain.root : null;
    return { e: r ? { [r.key]: [1, decaysAway(r) ? 'Bq' : 'mol'] } : {}, d: '' };
  }
  /* The amounts changed by fn, which is given {e, d}, and kept. */
  function setAmounts(fn, key = invKey()) {
    const now = amounts(key);
    fn(now);
    state.amounts.set(key, { t: 0, e: now.e, ...(now.d ? { d: now.d } : {}) });
    lent.delete(key);
    keepAmounts(key);
  }
  function setAmount(nd, v, unit) {
    setAmounts((now) => {
      if (v > 0 || isMix() || nd.key === (state.chain && state.chain.root.key)) now.e[nd.key] = nd.k > 0 && nd.st ? [v || 0, unit, String(nd.st.e)] : [v || 0, unit];
      else delete now.e[nd.key];
    });
  }
  /*
    What the reader took out of a chain's amounts, or of the mixture, put back
    where it was: into the amounts it came from, whatever is on show by now,
    each in its old place among them. What has been given an amount since then
    keeps it, and so does everything that was not taken out.
  */
  function putBack(key, was, taken) {
    setAmounts((now) => {
      const e = {};
      for (const [member, v] of Object.entries(was)) {
        const at = keyNow(member, v), own = now.e[at];
        if (taken.includes(member) && !(own && own[0] > 0)) e[at] = v; else if (own) e[at] = own;
      }
      now.e = { ...e, ...Object.fromEntries(Object.entries(now.e).filter(([member]) => !(member in e))) };
    }, key);
    if (key === invKey()) changed(); else notifyUser('What was taken out is back where it was.');
  }
  /* An amount as it is written: "2.5 GBq". */
  const amountText = (v) => (v && v[0] > 0 ? `${inputNum(v[0])} ${U.unitText(v[1])}` : 'nothing');

  /* The nuclides entered as a mixture that this database has, each as [z, a, k], in the order they were entered. */
  function entered() {
    return Object.keys(amounts().e).map((key) => key.split(',').map(Number)).filter(([z, a, k]) => { const n = state.idx.get(z, a); return !!(n && n.s[k]); });
  }
  /* The chain, or the chains of the mixture as one, kept while what they are built from is the same. */
  let mixFor = null;
  function chainNow() {
    if (!isMix()) return state.chain;
    const starts = entered(), life = lifeOption();
    if (!starts.length) return null;
    const sig = `${starts.join('|')} ${state.chainOpt.minBranch} ${life.id}`;
    if (!mixFor || mixFor.idx !== state.idx || mixFor.sig !== sig) mixFor = { idx: state.idx, sig, chain: AM.mixture(state.idx, starts, { minBranch: state.chainOpt.minBranch, minHalfLifeS: life.life, minIsomerS: life.iso }) };
    return mixFor.chain;
  }

  /* ---------------------------------------------------------------------
     The calculation
     --------------------------------------------------------------------- */
  /* The span a new chain opens with, as rdc.html chooses it: a power of ten
     past ten half-lives of its start, in the largest unit it is one of. */
  function defaultSpan(ch) {
    const lives = (list) => Math.max(0, ...list.map((nd) => (nd.st && nd.st.ts > 0 ? nd.st.ts : 0)));
    const e = amounts().e;
    /* Of a mixture, its longest-lived; of a stable start of the parents, the time its own parents take. */
    const ts = isMix() ? lives(ch.nodes.filter((nd) => e[nd.key])) : (ch.root.st && ch.root.st.ts) || (ch.up ? lives(ch.root.in.map((x) => x.from)) : 0);
    if (!(ts > 0)) return { from: 0, end: 1, unit: 'y' };
    const [unit, , f] = [...AM.TIMES].reverse().find((u) => ts >= u[2]) || AM.TIMES[0];
    return { from: 0, end: Math.pow(10, 1 + Math.ceil(Math.log10(ts / f))), unit };
  }
  const spans = new Map();   // the spans of the chains seen in this visit, by what the amounts are of
  function spanFor(ch) {
    const key = invKey(), { from, end, unit } = state.inv;
    if (state.inv.for === key && end > 0) return;
    if (state.inv.for && end > 0) spans.set(state.inv.for, { from, end, unit });
    Object.assign(state.inv, spans.get(key) || defaultSpan(ch), { for: key, cursor: null, at: null, atText: '' });
  }

  function compute() {
    inv = null;
    const ch = state.idx && chainNow();
    if (!ch) return;
    spanFor(ch);
    const sys = C.decaySystem(ch), { e, d } = amounts();
    const n0 = new Float64Array(sys.members.length);
    let any = false;
    sys.members.forEach((nd, i) => {
      const one = e[nd.key];
      if (!one || nd.kind !== 'state' || !nd.st) return;
      const n = U.atoms(one[0], one[1], { a: nd.a, ts: decaysAway(nd) ? nd.st.ts : 0 });
      if (n > 0 && Number.isFinite(n)) { n0[i] = n; any = true; }
    });
    const unit = AM.timeUnit(state.inv.unit);
    const end = (state.inv.end > 0 ? state.inv.end : 1) * unit[2];
    /* A log axis starts where it is told to, or six decades before the end. */
    let from = state.inv.from > 0 ? state.inv.from * unit[2] : end * 1e-6;
    if (!(from < end)) from = end * 1e-6;
    const times = [0];
    if (state.inv.xLog) for (let i = 0; i < INV_POINTS; i++) times.push(from * Math.pow(end / from, i / (INV_POINTS - 1)));
    else for (let i = 1; i <= INV_POINTS; i++) times.push((end * i) / INV_POINTS);
    const q = quantity(ch);
    /* Each value is to be right by itself, down to the last of what there was: the table and the files give it with its figures. */
    const res = any ? C.decayAt(sys, n0, times, { decays: !!q.summed, fine: true }) : null;
    const em = sys.members.map((nd) => (nd.kind === 'state' && nd.st && !nd.st.st ? C.chainEmission(state.idx, nd) : null));
    /* What each member gives off per decay of the energy shown, and what the quantity shown is of the member i at the time
       t of what decayAt() gives. */
    const per = em.map((x) => (x ? (q.e === 3 ? x.v[0] + x.v[1] + x.v[2] : x.v[q.e]) : 0));
    const start = q.ratio ? sys.members.indexOf(ch.root) : -1;
    const valueOf = ({ A, N, D }, t, i) => (q.ratio ? (A[t][start] > 0 ? A[t][i] / A[t][start] : NaN)
      : q.id === 'Bq' ? A[t][i] / q.f : q.id === 'mol' ? (q.unitId === 'atoms' ? N[t][i] : N[t][i] / C.AVOGADRO / q.f) : q.id === 'g' ? ((N[t][i] / C.AVOGADRO) * sys.members[i].a) / q.f
        : (q.summed ? D : A)[t][i] * per[i] * (q.scale || 1));
    const theme = DOM.theme(), ground = DOM.cssVar('--bg-surface', '#f8f9fb');
    const series = [];
    let slot = 0;
    sys.members.forEach((nd, i) => {
      if (nd.kind === 'fission') return;
      const values = new Float64Array(times.length);
      let peak = 0;
      if (res) {
        for (let t = 0; t < times.length; t++) {
          const v = valueOf(res, t, i);
          values[t] = v;
          if (v > peak) peak = v;
        }
      }
      /* Every drawn member keeps its colour whatever is shown: its place in the chain. */
      series.push({ i, nd, key: nd.key, label: CH.nodeName(nd), values, peak, slot: slot++ });
    });
    const shown = series.filter((x) => x.peak > 0);
    const total = new Float64Array(times.length);
    for (const x of shown) for (let t = 0; t < times.length; t++) total[t] += x.values[t];
    /* Of a mixture's many, those that matter most have the lines, and the first of the palette's colours. */
    let drawn = shown;
    if (isMix()) {
      const part = (x) => { let best = 0; for (let t = 0; t < times.length; t++) if (total[t] > 0) best = Math.max(best, x.values[t] / total[t]); return best; };
      const parts = new Map(shown.map((x) => [x, part(x)]));
      drawn = [...shown].sort((p, r) => parts.get(r) - parts.get(p)).slice(0, MOST_LINES);
      drawn.forEach((x, i) => { x.slot = i; });
    }
    for (const x of drawn) Object.assign(x, INV.lineStyle(x.slot, theme, ground));
    inv = { key: invKey(), mix: isMix(), ch, sys, times, res, q, unit, series, shown, drawn, total, em, any, n0, valueOf, start, d, exact: null };
  }

  /* The time the table rests at: that of the day, or the one typed, in seconds; null where the cursor says. */
  function typedTime() {
    if (!inv || !inv.any) return null;
    if (state.inv.on && inv.d) return U.between(inv.d, state.inv.on);
    return state.inv.at === null ? null : state.inv.at * inv.unit[2];
  }

  /* The values at the time typed, worked for that time alone and not read
     off the times drawn: {t, values: member key -> value, total}, or null
     with no time typed. Before the time the amounts are of, NaN for what
     cannot be told. */
  function invExact() {
    const t = typedTime();
    if (t === null || !Number.isFinite(t)) return null;
    if (inv.exact && inv.exact.t === t) return inv.exact;
    const n = t < 0 ? AM.before(inv.sys, inv.n0, -t) : null;
    const res = n ? { N: [n], A: [n.map((x, i) => (inv.sys.lambda[i] > 0 ? x * inv.sys.lambda[i] : 0))] } : C.decayAt(inv.sys, inv.n0, [t], { decays: !!inv.q.summed, fine: true });
    const values = new Map();
    let total = 0;
    for (const x of inv.series) {
      const v = n && (inv.q.summed || inv.q.ratio) ? NaN : inv.valueOf(res, 0, x.i);
      values.set(x.key, v);
      total += v;
    }
    inv.exact = { t, values, total };
    return inv.exact;
  }

  /* The time drawn that is nearest a time, as its number among them, or null for one outside the span. */
  function invNearest(t) {
    const ts = inv.times;
    if (!(t >= 0 && t <= ts[ts.length - 1])) return null;
    let i = 1;
    while (i < ts.length - 1 && ts[i] < t) i++;
    return t - ts[i - 1] < ts[i] - t ? i - 1 : i;
  }

  /* The time the table and the boxes show when no time is typed and no cursor is set: the start,
     or for an integrated energy, which is nothing at the start, the end. */
  const invRestTime = () => state.inv.cursor ?? (inv && inv.q.summed ? inv.times.length - 1 : 0);

  /* ---------------------------------------------------------------------
     The tab
     --------------------------------------------------------------------- */
  const opened = { dates: false, ask: false };    // the parts that are folded until they are wanted
  const ask = { of: 'total', text: '' };          // what the page is asked to find the time of
  let draft = '';                                 // the lines typed for a mixture and not yet added

  function renderInventory() {
    const pane = $('nzPaneInventory');
    invStop();
    redraw(pane, () => { draw(pane); });
    showSaves();
  }

  function draw(pane) {
    const ch = state.chain, r = state.root, chain = !!(ch && r && state.idx);
    invChart = null;
    inv = null;
    if (!state.idx) { pane.innerHTML = emptyHtml('inventory'); invBuckets(); return; }
    const head = `<h3 class="nz-sr">Inventory</h3>${switchHtml('Inventory of', 'nz:invOf', [['chain', chain ? (ch.up ? `the parents of ${nameOfNode(ch.root)}` : `the ${nameOfNode(ch.root)} chain`) : 'one chain'], ['mix', 'several nuclides']], state.inv.of)}`;
    if (isMix()) {
      compute();
      const none = () => { const lost = notCounted(); return lost ? `<p>${lost}</p>${clearHtml(true)}` : '<p class="nz-dim">What is entered is followed with all that it decays to: the total and each member, over time.</p>'; };
      pane.innerHTML = `<div class="nz-inv-of">${head}</div>${addHtml()}${inv ? bodyHtml() : none()}`;
    } else {
      let none = '';
      if (!chain) none = emptyHtml('inventory');
      else if (!ch.up && ch.root.st && ch.root.st.st) none = `<p>${nameOfNode(ch.root)} is stable: it has no decay chain to follow.</p>${leadOnHtml(r)}`;
      else if (!ch.up && !ch.root.st) none = `<p>This database has no adopted data for ${nameOfNode(ch.root)}: there is nothing to follow.</p>`;
      else if (ch.up && ch.nodes.length === 1) none = `<p>Nothing in this database decays to ${nameOfNode(ch.root)}: it has no parents to follow.</p>`;
      if (none) { pane.innerHTML = `<div class="nz-inv-of">${head}</div>${none}`; invBuckets(); return; }
      compute();
      /* What a member is drawn as: a box on the grid, a circle in the series. */
      const shape = shapes();
      pane.innerHTML = `<div class="nz-inv-of">${head}</div>
        <p class="nz-dim nz-inv-lead">${ch.up ? `Give any of the parents an amount below, and follow how ${nameOfNode(ch.root)} and every member between grow in from it.` : 'Give any member an amount below, and follow each one over time.'} An amount may have its unit with it: 37 kBq, 2.5 g. Point at a line, a ${shape[0]} in the chain or a row to find a member in all three.</p>${bodyHtml()}`;
    }
    if (!inv) { invBuckets(); return; }
    for (const tr of pane.querySelectorAll('.nz-inv-table tbody tr[data-key]')) {
      tr.addEventListener('pointerenter', () => invPointAt(tr.dataset.key));
      tr.addEventListener('pointerleave', () => invPointAt(null));
    }
    for (const [id, key] of [['nzInvDates', 'dates'], ['nzInvAsk', 'ask']]) {
      const part = $(id);
      /* The browser tells of it a little later, when the part may have been drawn anew. */
      part.addEventListener('toggle', () => { if (!part.isConnected) return; opened[key] = part.open; if (key === 'ask') answer(); });
    }
    invChart = INV.createInventoryChart($('nzInvChart'), { onHover: invHover, onPick: invPick, saying });
    invFill();
  }
  const shapes = () => (state.chainOpt.style === 'series' ? ['circle', 'circles'] : ['box', 'boxes']);

  /* The field that takes a list, for a mixture. */
  const addHtml = () => `<div class="nz-inv-add">
      <label for="nzInvList">Nuclides and their amounts, one on each line</label>
      <textarea id="nzInvList" rows="3" spellcheck="false" autocapitalize="off" autocomplete="off" placeholder="Cs-137 5 MBq&#10;Co-60 200 kBq" data-on-input="nz:invDraft">${esc(draft)}</textarea>
      <div class="nz-inv-addend"><button type="button" class="nz-btn small" data-on-click="nz:invAdd">Add</button> <span class="nz-dim" id="nzInvAdded" role="status"></span></div>
      <div class="nz-bad" id="nzInvListBad" role="alert" hidden></div>
    </div>`;

  /* From the settings of the chart to the notes: all that there is once there is a chain. */
  function bodyHtml() {
    const { ch, q, mix } = inv, words = inv.unit[1];
    const option = (value, text, on) => `<option value="${value}"${on ? ' selected' : ''}>${esc(text)}</option>`;
    const quantities = QUANTITIES.filter((x) => x.id !== 'ratio' || (!mix && !ch.up && decaysAway(ch.root)))
      .map((x) => option(x.id, x.id === 'ratio' ? `Activity relative to ${plainOf(ch.root)}` : x.in ? `${x.text} (${x.in})` : x.text, x.id === q.id)).join('');
    const from = state.inv.from > 0 && state.inv.from < state.inv.end ? state.inv.from : state.inv.end * 1e-6;
    const field = (id, value, what) => `<input type="text" inputmode="decimal" autocomplete="off" id="${id}" value="${esc(inputNum(value))}" data-on-change="nz:invSpan" aria-label="${what}">`;
    return `<div class="nz-inv-bar">
        <label class="nz-field">Show <select id="nzInvQty" data-on-change="nz:invQty">${quantities}</select></label>
        ${q.kind ? `<label class="nz-field">in <select id="nzInvIn" data-on-change="nz:invIn" aria-label="Unit it is shown in">${unitsOf(q.kind).map((u) => option(u, U.unitText(u), u === q.unitId)).join('')}</select></label>` : ''}
        ${q.sum ? `<label class="nz-check"><input type="checkbox" id="nzInvSum" data-on-change="nz:invSum"${q.summed ? ' checked' : ''}> integrated over time</label>` : ''}
        <span class="nz-field">${state.inv.xLog ? `from ${field('nzInvFrom', from, 'Start of the time span')} to` : 'up to'} ${field('nzInvEnd', state.inv.end, 'End of the time span')} <select id="nzInvUnit" data-on-change="nz:invUnit" aria-label="Unit of the time span">${AM.TIMES.map(([id, text]) => option(id, text, id === state.inv.unit)).join('')}</select></span>
      </div>
      <p class="nz-bad" id="nzInvSpanBad" role="alert" hidden></p>
      <div class="nz-inv-tools">
        <button type="button" class="nz-btn secondary small" id="nzInvPlay" data-on-click="nz:invPlay">Run through</button>
        ${switchHtml('Time', 'nz:invAxis', [['xlog', 'log'], ['xlin', 'linear']], state.inv.xLog ? 'xlog' : 'xlin')}
        ${switchHtml('Values', 'nz:invAxis', [['ylog', 'log'], ['ylin', 'linear']], state.inv.yLog ? 'ylog' : 'ylin')}
      </div>
      <div class="nz-inv-chart" id="nzInvChart"></div>
      <div class="nz-inv-when">
        <p class="nz-inv-at" id="nzInvAt"></p>
        <label class="nz-field nz-inv-time">Values at <input type="text" inputmode="text" id="nzInvTime" spellcheck="false" autocapitalize="off" autocomplete="off" value="${esc(state.inv.at === null ? '' : state.inv.atText || inputNum(state.inv.at) || '0')}" placeholder="a time" data-on-input="nz:invTime" data-on-change="nz:invTimeDone" aria-label="A time to give every member’s value at, in ${words} or with its own unit"> ${words}</label>
        <p class="nz-bad" id="nzInvTimeBad" role="alert" hidden></p>
      </div>
      ${datesHtml()}
      ${tableHtml()}
      ${clearHtml(mix)}
      ${askHtml()}
      <div id="nzInvNotes"></div>`;
  }

  const clearHtml = (mix) => `<p><button type="button" class="nz-btn secondary small" data-on-click="nz:invClear">${mix ? 'Take every nuclide out' : 'Clear every amount'}</button></p>`;

  /* The days that the amounts and the values are of: a day by itself is noon of it. */
  function datesHtml() {
    const day = (id, what, text) => { const [date, time] = text ? text.split('T') : ['', '']; return `<span class="nz-inv-day"><input type="date" id="${id}" value="${esc(date)}" max="9999-12-31" data-on-input="nz:invDay" data-on-change="nz:invDay" aria-label="${what}: day"> <input type="time" id="${id}At" value="${esc(time || '12:00')}" data-on-input="nz:invDay" data-on-change="nz:invDay" aria-label="${what}: time of day"></span>`; };
    return `<details class="nz-inv-more" id="nzInvDates"${opened.dates || inv.d ? ' open' : ''}><summary>By dates</summary>
        <div class="nz-inv-dates"><span>The amounts are of</span>${day('nzInvDay', 'The amounts are of', inv.d)}
        <span>Values on</span>${day('nzInvOn', 'Values on', state.inv.on)}
        <button type="button" class="nz-btn secondary small" data-on-click="nz:invToday">Now</button></div>
        <p class="nz-dim" id="nzInvDateSay">${dateSay()}</p>
      </details>`;
  }
  const dateSay = () => (!inv.d ? 'With the day that the amounts are of, as a certificate has it, the table gives the values on any other day.' : !state.inv.on ? 'Choose the day to have the values on.' : 'By this computer’s own clock, summer time counted.');

  /* The table: the member with its amount at the start, which is typed there, and its value at the time over the table.
     Of a mixture, the nuclides entered come first, and then what they decay to. In a narrow panel the half-life has no
     column of its own and stands under the name (ensdf.css). */
  function tableHtml() {
    const { ch, q, mix } = inv, { e } = amounts();
    const states = chainRows(ch).filter((n) => n.kind === 'state');
    const rank = new Map(Object.keys(e).map((key, i) => [key, i]));
    const list = mix ? [...states.filter((n) => rank.has(n.key)).sort((p, r) => rank.get(p.key) - rank.get(r.key)), ...states.filter((n) => !rank.has(n.key))] : states;
    const rows = list.map((n) => {
      const one = e[n.key], plain = esc(plainOf(n)), own = !mix || !!one;
      const units = U.UNITS.filter((g) => g.kind !== 'activity' || decaysAway(n));
      /* An activity of what has none in this database is not shown as another amount: the notes have it. */
      const has = !!one && units.includes(groupOf(one[1])), u = has ? one[1] : decaysAway(n) ? 'Bq' : 'mol';
      const opts = units.map((g) => `<optgroup label="${g.text}">${(g === groupOf(u) && !g.units.includes(u) ? [...g.units, u] : g.units).map((x) => `<option value="${x}"${x === u ? ' selected' : ''}>${esc(U.unitText(x))}</option>`).join('')}</optgroup>`).join('');
      return `<tr data-key="${n.key}"${!mix && n === ch.root ? ' class="current"' : ''}>
        <td class="nz-inv-swcell"><span class="nz-inv-sw" data-key="${n.key}"></span></td>
        <th scope="row" class="text">${nucLink(n.z, n.a, n.k)}${mix && own ? ` <button type="button" class="nz-link nz-inv-out" data-on-click="nz:invOut" data-key="${n.key}" aria-label="Take ${plain} out">×</button>` : ''}<span class="nz-inv-under">${lifeHtml(n.st)}</span></th>
        <td class="text nz-dim nz-inv-life">${lifeHtml(n.st)}</td>
        <td class="text nz-inv-in">${own ? `<input type="text" inputmode="text" spellcheck="false" autocapitalize="off" autocomplete="off" value="${has && one[0] ? esc(inputNum(one[0])) : ''}" placeholder="0" data-on-input="nz:invValue" data-on-change="nz:invValueDone" data-key="${n.key}" aria-label="Initial amount of ${plain}"><select data-on-change="nz:invValueUnit" data-key="${n.key}" aria-label="Unit of the initial amount of ${plain}">${opts}</select>` : ''}</td>
        <td class="nz-inv-now" data-key="${n.key}"></td>
      </tr>`;
    }).join('');
    const foot = (id, text) => `<tr><td></td><th scope="row" class="text" colspan="2">${text}</th><td class="nz-inv-life"></td><td class="nz-inv-now" id="${id}"></td></tr>`;
    return `<div class="nz-table-wrap"><table class="nz-table nz-inv-table"><caption class="nz-sr">${mix ? 'The nuclides entered and what they decay to' : 'The members of the chain'}, with the amount of each at the start and its value at the time given over the table</caption>
        <colgroup><col class="nz-inv-c-sw"><col><col class="nz-inv-c-life"><col class="nz-inv-c-in"><col class="nz-inv-c-now"></colgroup>
        <thead><tr><th scope="col"><span class="nz-sr">Line in the chart</span></th><th scope="col" class="text">Member</th><th scope="col" class="text nz-inv-life">T½</th><th scope="col" class="text">Initial amount</th><th scope="col">${headHtml(q)}</th></tr></thead>
        <tbody>${rows}</tbody>
        <tfoot id="nzInvFoot" hidden>${foot('nzInvTotal', 'Total')}${mix ? foot('nzInvEntered', 'Of the nuclides entered') : ''}</tfoot>
      </table></div>`;
  }
  /* The part of a menu of units that a unit belongs in. The menu offers those that are most used; another that is typed,
     5 dpm or 2 t, is put into it. */
  const groupOf = (id) => { const kind = U.kindOf(id); return U.UNITS.find((g) => g.kind === (kind === 'atoms' ? 'amount' : kind)); };
  function pickUnit(select, id) {
    if (![...select.options].some((o) => o.value === id)) {
      const more = document.createElement('option');
      more.value = id;
      more.textContent = U.unitText(id);
      select.querySelector(`optgroup[label="${groupOf(id).text}"]`).append(more);
    }
    select.value = id;
  }
  /* The value's own heading: what it is, in a few words, and its unit. */
  const SHORT = { alpha: 'α energy', electron: 'Electron energy', photon: 'Photon energy', total: 'Emitted energy', W: 'Emitted power' };
  const headHtml = (q) => (q.ratio ? `Relative to ${nameOfNode(inv.ch.root)}` : `${esc(q.summed && q.id === 'W' ? 'Emitted energy' : SHORT[q.id] || q.text)} (${esc(q.in)})`);

  /* What the amounts change: the swatches, the notes, the chart and the
     values. The fields are left as they are, so a recalculation while the
     reader types leaves the text alone. */
  function invFill() {
    for (const sw of $('nzPaneInventory').querySelectorAll('.nz-inv-sw')) {
      const x = inv.drawn.find((y) => y.key === sw.dataset.key);
      sw.classList.toggle('none', !x);
      sw.style.borderTopColor = x ? x.color : '';
      sw.style.borderTopStyle = x ? (x.dash ? 'dashed' : 'solid') : '';
    }
    $('nzInvNotes').innerHTML = invNotes();
    $('nzInvDateSay').textContent = dateSay();
    drawInvChart();
    answer();
    showSaves();
  }

  /* What the chart draws: `lines` are the series, as it colours them. */
  const chartData = (lines) => ({
    times: inv.times, tScale: { factor: inv.unit[2], unit: inv.unit[0] },
    series: lines.map((x) => ({ label: x.label, values: x.values, color: x.color, dash: x.dash })),
    total: inv.shown.length > 1 ? inv.total : null, yTitle: inv.q.label, xLog: state.inv.xLog, yLog: state.inv.yLog,
  });
  /* Why there is nothing to draw, in words. */
  function nothingText() {
    if (inv.any) return inv.q.ratio ? `${CH.nodeName(inv.ch.root)} has no amount, so nothing can be relative to it.` : `Nothing in ${inv.mix ? 'this mixture' : 'this chain'} has ${inv.q.id === 'Bq' ? 'an activity' : 'emitted energy'} to draw.`;
    return `Nothing to follow: give ${inv.ch.up ? 'one of the parents' : inv.mix ? 'a nuclide' : 'a member'} an amount below.`;
  }
  function drawInvChart() {
    if (!invChart || !inv) return;
    if (!inv.any || !inv.shown.length) invChart.render(null, nothingText());
    else {
      invChart.render(chartData(inv.drawn));
      invCursor();
    }
    invShowRest();
  }

  /* The chart's cursor: at the time typed, where the span holds it, or where a click left it. */
  function invCursor() {
    const ex = invExact();
    const at = ex ? invNearest(ex.t) : state.inv.cursor;
    if (at === null || at >= inv.times.length) invChart.setCursor();
    else invChart.setCursor(at, ex ? ex.t / inv.unit[2] : undefined);
  }

  /* A time drawn, in words, with the total and the three greatest: for whoever does not see the chart. */
  function saying(i) {
    const list = inv.shown.map((x) => [x.label, x.values[i]]).filter((x) => x[1] > 0).sort((p, r) => r[1] - p[1]);
    const num = (v) => `${INV.numText(v)} ${inv.q.in}`.trim();
    return C.spoken([`${INV.numText(inv.times[i] / inv.unit[2])} ${inv.unit[1]}`, inv.shown.length > 1 ? `total ${num(inv.total[i])}` : '', ...list.slice(0, 3).map(([name, v]) => `${name} ${num(v)}`)].filter(Boolean).join(', '));
  }

  /* ---------------------------------------------------------------------
     The notes under the table
     --------------------------------------------------------------------- */
  const listed = (nds, most = 12) => `${nds.slice(0, most).map(nameOfNode).join(', ')}${nds.length > most ? ` and ${nds.length - most} more` : ''}`;
  const percent = (p) => supHtml(C.pctText(+p.toPrecision(3)));
  /* The amounts entered that nothing is worked out of, and why: never left out in silence. */
  function notCounted() {
    const at = new Map(inv ? inv.sys.members.map((nd, i) => [nd.key, i]) : []);
    const lost = Object.entries(amounts().e).filter(([key, v]) => v[0] > 0 && !(at.has(key) && inv.n0[at.get(key)] > 0)).map(([key, v]) => {
      const [z, a, k] = key.split(',').map(Number), n = state.idx.get(z, a), known = !!(n && n.s[k]);
      const why = !known ? 'not in this database' : at.has(key) ? 'without an activity in this database' : inv && !inv.mix ? 'left out by the settings of the chain, or not in this one' : '';
      return `${supHtml(amountText(v)).replace(/ /, '&nbsp;')} of ${nameHtml(z, a, known ? k : 0, known ? n : null)}${why ? ` (${why})` : ''}`;
    });
    return lost.length ? `<b>Not counted:</b> ${lost.join(', ')}.` : '';
  }
  /* How the energies are got, what is carried, what is not known. */
  function invNotes() {
    const notes = [], { sys, q, em, ch } = inv, { e } = amounts();
    const lost = notCounted();
    if (lost) notes.push(lost);
    if (ch.truncated) notes.push('There are more members than can be followed at once: the last ones are left out, and what decays to them stops there.');
    if (inv.drawn.length < inv.shown.length) notes.push(`The lines are those of the ${inv.drawn.length} members that make up the most of the whole at some time; the table and the total have all ${inv.shown.length}.`);
    const carried = sys.members.filter((nd) => nd.carried && nd.carried.length && nd.st && !nd.st.st);
    if (carried.length) {
      const list = carried.slice(0, 8).map((nd) => `${nameOfNode(nd)} (${nd.carried.slice(0, 5).map((c) => supHtml(C.plainName(c.z, c.a, c.k, state.idx.get(c.z, c.a)))).join(', ')}${nd.carried.length > 5 ? ', …' : ''})`);
      notes.push(`Members left out by the half-life setting decay as fast as they are made, in secular equilibrium with the member that feeds them: what they give off is counted with it — ${list.join('; ')}${carried.length > 8 ? '; …' : ''}. Their own activity is not drawn, and is not in the total.`);
    }
    if (q.summed) notes.push('Integrated over time, each value is the energy given off from the start (t = 0) up to that time: each member’s decays are counted as the chain decays, by the same calculation, so the sum is exact and does not depend on the points drawn.');
    if (q.ratio) notes.push(`Each member’s activity over that of ${nameOfNode(ch.root)} at the same time.`);
    /* What is there at some time, and how much of its decays the chain has. Up to the parents, only what leads to the start is followed. */
    const there = sys.members.map((nd, i) => ({ nd, kept: sys.kept[i], i })).filter((x) => !ch.up && decaysAway(x.nd) && inv.res && inv.res.N.some((N) => N[x.i] > 0));
    const some = (list, text, most = 8) => `${list.slice(0, most).map(text).join(', ')}${list.length > most ? ', …' : ''}`;
    const part = there.filter((x) => x.kept < 0.995);
    if (part.length) notes.push(`Not every decay of these is followed, since the database gives no percentage for some of their ways, or the settings of the chain leave them out: ${some(part, (x) => `${nameOfNode(x.nd)} (${x.kept > 0 ? `${percent(100 * x.kept)} is` : 'none is'})`)}. What the rest becomes is not in the table.`);
    const counted = there.map((x) => ({ nd: x.nd, ways: C.countedAs(x.nd.st).filter((w) => Math.abs(w.counts - (w.stated || 0)) >= 0.5) })).filter((x) => x.ways.length);
    if (counted.length) notes.push(`A way of decay that the database has only a limit for, or no percentage, counts as far as the others leave room: ${some(counted, (x) => `${nameOfNode(x.nd)} (${x.ways.map((w) => `${supHtml(C.modeText(w.mode))} as ${percent(w.counts)}`).join(', ')})`)}.`);
    const split = there.filter((x) => DERIVE.fissionShare(x.nd.st) >= 0.1);
    if (split.length && q.e === undefined) notes.push(`What a fission makes is not followed: ${some(split, (x) => `${percent(DERIVE.fissionShare(x.nd.st))} of the decays of ${nameOfNode(x.nd)}`)} are fissions.`);
    if (q.e !== undefined) {
      notes.push('Energy per decay is worked out from the ENSDF decay data sets: alpha particles with the recoil of the nucleus, the mean beta and positron energies, gamma rays, annihilation radiation, and the de-excitation energy the gamma rays do not carry (conversion electrons, with the X-rays and Auger electrons that follow them). X-rays and Auger electrons after electron capture, which ENSDF does not list, are estimated from the K-shell binding energy. Neutrinos are not counted.');
      const those = (test) => sys.members.filter((nd, i) => decaysAway(nd) && em[i] && test(nd, em[i]));
      const fission = those((nd) => DERIVE.fission(nd.st) > 0);
      if (fission.length) notes.push(`Fission is not counted, though it is a large part of the energy here: ${some(fission, (nd) => `${supHtml(C.pctText(DERIVE.fission(nd.st)))} of the decays of ${nameOfNode(nd)}`, 6)} are fissions, of some ${DERIVE.FISSION} MeV each.`);
      const unknown = those((nd, x) => !x.known), est = those((nd, x) => x.estimated);
      if (unknown.length) notes.push(`Not all of what these give off is known — for some of their decays the database has no data set, or one that does not say where they go, or no percentage: ${listed(unknown)}.`);
      if (est.length) notes.push(`Estimated in part (from a Q-value, from gamma intensities the data set gives only relative to each other, or from feedings of the daughter’s levels that it leaves out, or that add up to more than all decays): ${listed(est)}.`);
    }
    if (q.id === 'g' || Object.values(e).some((v) => U.kindOf(v[1]) === 'mass')) notes.push('A mass is converted with the mass number as the molar mass (g/mol), which is right to within 0.1 % above A = 20.');
    const states = sys.members.filter((nd) => nd.kind === 'state' && nd.st && !nd.st.st);
    const noLife = states.filter((nd) => !(nd.st.ts > 0));
    if (noLife.length) notes.push(`With no half-life in the database these are held, not decayed: ${listed(noLife)}.`);
    const bound = states.filter((nd) => nd.st.ts > 0 && /^(GT|LT|GE|LE)$/i.test(String(nd.st.dt || '').trim()));
    if (bound.length) notes.push(`The database has only a limit of the half-life of these, and it is taken as it stands: ${bound.slice(0, 8).map((nd) => `${nameOfNode(nd)} (${lifeHtml(nd.st)})`).join(', ')}${bound.length > 8 ? ', …' : ''}.`);
    notes.push('Worked by the Chebyshev rational approximation of the matrix exponential (CRAM, order 16), in steps short enough that each value has at least eight right figures, however little is left. On a logarithmic axis, what is more than twelve decades below the largest value is not drawn.');
    return `<ul class="nz-note"><li id="nzInvUnc" hidden></li>${notes.map((n) => `<li>${n}</li>`).join('')}</ul>`;
  }

  /* What the half-lives' own uncertainty does to the amounts at the time typed, of the nuclides that nothing feeds. One given as
     an activity and shown as an amount, or the other way about, has it from the start. */
  function uncText() {
    const t = typedTime(), { e } = amounts();
    if (t === null || !inv.q.kind) return '';
    const active = (kind) => kind === 'activity', turn = (nd) => active(U.kindOf(e[nd.key][1])) - active(inv.q.kind);
    const list = inv.sys.members.map((nd, i) => ({ nd, x: inv.n0[i] > 0 && decaysAway(nd) && !inv.sys.rows[i].length ? 100 * AM.lifeError(nd.st, t, turn(nd)) : NaN })).filter((p) => p.x >= 0.001 && p.x < 100).sort((p, r) => r.x - p.x).slice(0, 3);
    return list.length ? `${t ? 'By then the' : 'The'} uncertainty of its half-life makes ${list.map((p) => `${supHtml(INV.numText(+p.x.toPrecision(2)))} % of ${nameOfNode(p.nd)}`).join(', ')}, besides that of its amount.` : '';
  }

  /* ---------------------------------------------------------------------
     The values at a time
     --------------------------------------------------------------------- */
  /* Shares of the whole by member key: at time index t, or at the time typed. */
  function invLevels(t, ex) {
    if (!inv || !inv.any || !inv.shown.length) return null;
    const tot = ex ? ex.total : inv.total[t];
    const out = new Map();
    for (const x of inv.shown) { const v = ex ? ex.values.get(x.key) : x.values[t]; out.set(x.key, tot > 0 && v > 0 ? v / tot : 0); }
    return out;
  }
  /* Whether the chain on show is what the tab has worked out. */
  const levelled = () => state.tab === 'inventory' && !!inv && !inv.mix && inv.key === invKey();

  /* The boxes of the chain drawing as buckets, while the Inventory tab is open. */
  function invBuckets(t) {
    const svg = $('nzChainSvg');
    if (!svg || !svg.firstChild) return;
    const on = levelled();
    /* With no time given, the time the table rests at: the one typed, or the cursor's. */
    const ex = on && t === undefined ? invExact() : null;
    CH.setLevels(svg, on ? invLevels(t ?? invRestTime(), ex) : null);
    CH.setHot(svg, state.tab === 'inventory' && inv ? invHotKey : null);
  }
  /* The same for a picture of the chain: the shares, and what they are of in words. Null while the boxes have none. */
  function chainLevels() {
    if (!levelled()) return null;
    const ex = invExact(), shares = invLevels(invRestTime(), ex);
    if (!shares) return null;
    const what = inv.q.ratio ? 'activity' : inv.q.text.toLowerCase();
    return { shares, text: `filled to each member’s share of the ${what} ${whenText(ex ? ex.t : inv.times[invRestTime()], !!ex)}` };
  }

  /* Whether the time was typed with a unit of its own: 3.8 d, and not a number of the axis' unit. */
  const unitTyped = () => /[a-zµ]\s*$/i.test(state.inv.atText);

  /* When the values are of, in words: "at 30 years", "at the start", "on 2026-12-26 12:00, 7.822 y after the day the amounts are of". */
  function whenText(t, typed) {
    const span = (x) => { const v = typed ? inputNum(x) || '0' : INV.numText(x); return `${v} ${v === '1' ? inv.unit[1].replace(/s$/, '') : inv.unit[1]}`; };
    if (typed && state.inv.on && inv.d) return `on ${state.inv.on.replace('T', ' ')}, ${AM.timeText(Math.abs(t))} ${t < 0 ? 'before' : 'after'} the day the amounts are of`;
    if (!t) return 'at the start';
    const text = typed && unitTyped() ? AM.timeText(t) : span(t / inv.unit[2]);
    return `${inv.q.summed ? 'in the first' : 'at'} ${text}`;
  }
  const capital = (t) => t.replace(/^./, (c) => c.toUpperCase());

  /* The time shown, one of those drawn: the table's last column, its total and the boxes. */
  function invShowTime(t) {
    if (!inv) return;
    invValues(whenText(inv.times[t], false), (x) => x.values[t], inv.total[t]);
    invBuckets(t);
  }

  /* What the table and the boxes show while nothing points at the chart:
     the time typed, to the number of figures it was typed with, or the cursor's. */
  function invShowRest() {
    const ex = invExact();
    if (!ex) { invShowTime(invRestTime()); return; }
    invValues(whenText(ex.t, true), (x) => ex.values.get(x.key), ex.total, ex.t < 0);
    invBuckets();
  }

  /* The table's last column, by what gives each member's value, with the line over it and the totals at its foot. */
  function invValues(when, valueOf, total, back) {
    const pane = $('nzPaneInventory');
    const at = $('nzInvAt');
    if (at) at.innerHTML = `${supHtml(capital(when))}:${back ? ' <span class="nz-dim">what a daughter was before that day cannot be told, nor an amount more than thirty half-lives back.</span>' : ''}`;
    const num = (v) => (Number.isNaN(v) ? '—' : supHtml(INV.numText(v)));
    const { e } = amounts();
    let own = 0;
    for (const td of pane.querySelectorAll('tbody .nz-inv-now')) {
      const x = inv.series.find((y) => y.key === td.dataset.key);
      const v = x && inv.any ? valueOf(x) : null;
      td.innerHTML = v === null ? '' : num(v);
      if (v !== null && e[td.dataset.key]) own += v;
    }
    const unc = $('nzInvUnc'), text = typedTime() === null ? '' : uncText();
    if (unc) { unc.innerHTML = text; unc.hidden = !text; }
    const foot = $('nzInvFoot');
    if (!foot) return;
    foot.hidden = !(inv.any && inv.shown.length > 1);
    $('nzInvTotal').innerHTML = foot.hidden ? '' : num(total);
    if ($('nzInvEntered')) $('nzInvEntered').innerHTML = foot.hidden ? '' : num(own);
  }

  /* No time typed any more: the field is emptied, and the table follows the cursor again. */
  function invNoTime() {
    state.inv.at = null;
    state.inv.atText = '';
    state.inv.on = '';
    const f = $('nzInvTime');
    if (f) { f.value = ''; badField(f, '', $('nzInvTimeBad')); }
    if ($('nzInvOn')) { $('nzInvOn').value = ''; $('nzInvDateSay').textContent = dateSay(); }
  }

  /* A member picked out from anywhere: its line, its box and its row. */
  function invPointAt(key) {
    if (state.tab !== 'inventory' || !inv) return;
    const line = key ? inv.drawn.findIndex((x) => x.key === key) : -1;
    if (invChart) invChart.setHot(line < 0 ? null : line);
    markHot(key);
  }

  /* A member picked out on the chart, which marks its own line. */
  function invHover(k, t) {
    markHot(k === null || k === undefined ? null : inv.drawn[k].key);
    if (t === null || t === undefined) invShowRest(); else invShowTime(t);
  }

  /* The member picked out, or none: its box in the chain drawing and its row. */
  function markHot(key) {
    invHotKey = key;
    const svg = $('nzChainSvg');
    if (svg && svg.firstChild) CH.setHot(svg, key);
    for (const tr of $('nzPaneInventory').querySelectorAll('.nz-inv-table tbody tr')) tr.classList.toggle('hot', !!key && tr.dataset.key === key);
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

  /* ---------------------------------------------------------------------
     When a value is reached
     --------------------------------------------------------------------- */
  function askHtml() {
    const { q, sys } = inv;
    const list = sys.members.filter((nd) => nd.kind === 'state' && nd.st);
    if (ask.of !== 'total' && !list.some((nd) => nd.key === ask.of)) ask.of = 'total';
    const options = [`<option value="total">the total</option>`, ...list.map((nd) => `<option value="${nd.key}"${nd.key === ask.of ? ' selected' : ''}>${esc(plainOf(nd))}</option>`)];
    return `<details class="nz-inv-more" id="nzInvAsk"${opened.ask ? ' open' : ''}><summary>When is a value reached?</summary>
        <div class="nz-inv-asks"><label class="nz-field">When is <select id="nzInvAskOf" data-on-change="nz:invAsk">${options.join('')}</select></label>
        <label class="nz-field">at <input type="text" inputmode="text" id="nzInvAskValue" spellcheck="false" autocapitalize="off" autocomplete="off" value="${esc(ask.text)}" placeholder="a value" data-on-input="nz:invAsk" aria-label="The value it is to reach${q.in ? `, in ${esc(q.in)}` : ''}"> ${esc(q.in)}</label></div>
        <p class="nz-bad" id="nzInvAskBad" role="alert" hidden></p>
        <p id="nzInvAnswer" role="status"></p>
      </details>`;
  }

  /* A value as the reader gives it, in the unit shown: {v}, {empty} or {why}. */
  function askedValue() {
    const { q } = inv;
    if (!q.kind) { const v = U.number(ask.text); return v === null ? { empty: true } : v >= 0 ? { v } : { why: `Type a number${q.in ? ` of ${q.in}` : ''}.` }; }
    const r = U.amount(ask.text, q.unitId);
    if (r.empty || r.why) return r;
    const same = (k) => (k === 'atoms' ? 'amount' : k);
    if (same(U.kindOf(r.unit)) !== q.kind) return { why: `The ${q.text.toLowerCase()} is what is shown: give a value of that, or choose another quantity over the chart.` };
    return { v: r.unit === q.unitId ? r.v : (r.v * U.factor(r.unit) * (r.unit === 'atoms' ? 1 / C.AVOGADRO : 1)) / (q.unitId === 'atoms' ? 1 / C.AVOGADRO : q.f) };
  }

  /* After so long, with the day where the amounts have one: "after 399.7 y (2425-11-02)". */
  function afterText(t) {
    if (!t) return 'at the start';
    const ms = inv.d ? U.date(inv.d) + t * 1000 : NaN, day = U.dateText(ms);
    return `after ${AM.timeText(t)}${day ? ` (${t < 5 * 86400 ? day : day.slice(0, 10)})` : ''}`;
  }

  function answer() {
    const out = $('nzInvAnswer');
    if (!out || !$('nzInvAsk').open || !inv) return;
    const asked = askedValue();
    badField($('nzInvAskValue'), asked.why || '', $('nzInvAskBad'));
    const lives = [...inv.sys.lambda].filter((l) => l > 0).map((l) => Math.LN2 / l);
    if (asked.why || !inv.any || !lives.length) { out.textContent = !asked.why && !inv.any ? 'There is no amount to follow yet.' : ''; return; }
    const { q } = inv, one = ask.of === 'total' ? null : inv.series.find((x) => x.key === ask.of);
    const list = one ? [one] : inv.series;
    const over = (ts) => {
      const res = C.decayAt(inv.sys, inv.n0, ts, { decays: !!q.summed, fine: true });
      return ts.map((t, k) => list.reduce((sum, x) => { const v = inv.valueOf(res, k, x.i); return v > 0 ? sum + v : sum; }, 0));
    };
    /* What is relative to the start can be followed for as long as there is any of that. */
    const f = AM.follow(over, { shortest: Math.min(...lives), longest: Math.max(...lives), ...(q.ratio ? { until: (0.9 * AM.FOLLOWED * Math.LN2) / inv.sys.lambda[inv.start] } : {}) }, asked.v);
    const who = one ? nameOfNode(one.nd) : 'The total', num = (v) => supHtml(`${INV.numText(v)} ${q.in}`.trim());
    const { t, v, how } = f.greatest, about = (figures) => supHtml(AM.timeText(t, figures));
    /* How it goes, by its name or as "It" after a sentence that has the name. */
    const goes = (it) => (!(v > 0) ? `${it} is nothing at any time.`
      : f.ends === 'same' ? `${it} is ${num(v)} all the time.`
        : f.ends === 'toward' ? `${it} goes on growing, toward ${num(v)}.`
          : f.ends === 'growing' ? `${it} goes on growing${q.ratio ? ` for as long as any ${nameOfNode(inv.ch.root)} is left` : ''}.`
            : how === 'from' ? `${it} is as good as greatest from about ${about(2)} on: ${num(v)}.`
              : `${it} is greatest ${how === 'about' ? `after about ${about(2)}` : supHtml(afterText(t))}: ${num(v)}.`);
    if (asked.empty || !(v > 0)) { out.innerHTML = goes(who); return; }
    const value = num(asked.v), near = Math.abs(asked.v / v - 1) < 1e-9;
    if (!asked.v) out.innerHTML = `${!f.start ? `${who} is nothing at the start, and never again.` : f.ends ? `${who} is never nothing.` : 'Nothing that decays is ever quite gone.'} ${goes(f.start && !f.ends ? who : 'It')}`;
    else if (f.small) out.innerHTML = `${who} would be ${value} only long after the last atom is gone. ${goes('It')}`;
    else if (f.ends === 'same' && near) out.innerHTML = goes(who);
    else if (!f.times.length) out.innerHTML = `${who} is never ${near ? 'quite ' : ''}${value}. ${goes('It')}`;
    else {
      const many = f.times.length > 1, last = f.times[f.times.length - 1];
      const when = f.times.map((x) => `<b>${supHtml(afterText(x.t))}</b>${many ? (x.rising === null ? ', where it turns' : `, on its way ${x.rising ? 'up' : 'down'}`) : ''}`).join(', and ');
      /* Of what is left, an activity may be asked for that not one atom has. */
      const few = one && last.rising === false && C.decayAt(inv.sys, inv.n0, [last.t], { fine: true }).N[0][one.i] < 1;
      out.innerHTML = `${who} is ${value} ${when}${near && !many ? ', when it is greatest.' : `. ${few ? 'That is less than one atom of it. ' : ''}${goes('It')}`}`;
    }
  }
  let askTimer = 0;

  /* ---------------------------------------------------------------------
     A recalculation
     --------------------------------------------------------------------- */
  /* Shortly after the last keystroke. The table stays as it is: drawn again,
     a field would show its amount as the page writes it ("6." as 6,
     "6.21E1" as 62.1), and the next keystroke would go on from that. */
  let invTimer = 0;
  function invRecalc() {
    clearTimeout(invTimer);
    const key = invKey();
    invTimer = setTimeout(() => {
      if (state.tab !== 'inventory' || key !== invKey()) return;
      invStop();
      const rows = inv && inv.sys.members.length;
      compute();
      if (inv && $('nzInvChart') && rows === inv.sys.members.length) {
        invFill();
        /* Drawn again, the chart has lost the member the row and the chain still pick out. */
        if (invHotKey) invPointAt(invHotKey);
      } else renderInventory();
      ui.remember('setting');
      saveState();
    }, 250);
  }
  /* A setting of the tab changed: all of it drawn again. */
  function changed() {
    renderInventory();
    ui.remember('setting');
    saveState();
  }

  /* ---------------------------------------------------------------------
     An address with amounts
     --------------------------------------------------------------------- */
  /** The amounts on show for an address: [["amounts", "238U:37kBq,234U:1g"], ["day", "2019-03-01T12:00"]]; nothing for those the page puts there itself. */
  function amountsText() {
    const one = state.amounts.get(invKey());
    if (!one) return [];
    const list = Object.entries(amounts().e).map(([key, v]) => {
      const [z, a, k] = key.split(',').map(Number), n = state.idx && state.idx.get(z, a);
      return n && n.s[k] ? `${C.name(z, a, k, n).key}:${String(v[0]).replace('e+', 'e')}${v[1]}` : '';
    }).filter(Boolean);
    return [['amounts', list.join(',')], ...(one.d ? [['day', one.d]] : [])];
  }

  /**
   * The amounts an address brings, for this visit: they are not the reader's
   * own, and are not kept until the reader changes them. The span that the
   * address has is that of its chain.
   *
   * @param {Map<string, string>} parts - parse()'s of ensdf-settings.js
   * @param {function(string): {z, a, k}|null} pick - the nuclide a name is
   */
  function takeAmounts(parts, pick) {
    const key = invKey();
    if (!key) return;
    if (parts.has('until') || parts.has('unit') || parts.has('since')) borrow([['inv.for', key]]);
    if (!parts.has('amounts')) return;
    const e = {}, bad = [];
    for (const text of parts.get('amounts').split(',').filter(Boolean)) {
      const [name, value] = text.split(':'), s = pick(name), n = s && state.idx.get(s.z, s.a), st = n && n.s[s.k];
      const r = U.amount(value || '', 'Bq', { stable: !!(st && st.st) });
      if (!s || r.empty || r.why) { bad.push(text); continue; }
      e[`${s.z},${s.a},${s.k}`] = [r.v, r.unit];
    }
    const day = parts.get('day') || '';
    state.amounts.set(key, { t: 0, e, ...(Number.isFinite(U.date(day)) && /T/.test(day) ? { d: day } : {}) });
    lent.add(key);
    if (bad.length) notifyUser(`The address has amounts that could not be read: ${bad.slice(0, 5).join(', ')}.`);
  }

  /* ---------------------------------------------------------------------
     The inventory saved
     --------------------------------------------------------------------- */
  const ready = () => state.tab === 'inventory' && !!inv && inv.any && inv.shown.length > 0;
  const ofText = () => (inv.mix ? 'several nuclides' : `${inv.ch.up ? 'the parents of ' : ''}${CH.nodeName(inv.ch.root)}${inv.ch.up ? '' : ' and its daughters'}`);
  function initialText() {
    const { e } = amounts();
    return inv.sys.members.filter((nd, i) => inv.n0[i] > 0).map((nd) => `${CH.nodeName(nd)} ${amountText(e[nd.key])}`);
  }
  const values8 = (v) => (Number.isFinite(v) ? +v.toPrecision(8) : '');
  /* Each member's value at the times drawn, the time typed among them. */
  function overTime() {
    const { q, unit, shown, times, total } = inv, many = shown.length > 1;
    const heads = [`time (${unit[0]})`, ...shown.map((x) => `${C.asciiText(x.label)} ${C.asciiText(q.label)}`), ...(many ? [`total ${C.asciiText(q.label)}`] : [])];
    const row = (t, valueOf, sum) => [+(t / unit[2]).toPrecision(8), ...shown.map((x) => values8(valueOf(x))), ...(many ? [values8(sum)] : [])];
    const rows = times.map((t, i) => row(t, (x) => x.values[i], total[i]));
    const ex = invExact();
    if (ex && !times.includes(ex.t)) {
      const at = times.findIndex((t) => t > ex.t);
      rows.splice(at < 0 ? rows.length : at, 0, row(ex.t, (x) => ex.values.get(x.key), shown.reduce((sum, x) => sum + ex.values.get(x.key), 0)));
    }
    return { name: 'Over time', columns: heads, rows };
  }
  /* The table on show. */
  function membersNow() {
    const ex = invExact(), t = invRestTime(), { e } = amounts();
    const head = `${C.asciiText(inv.q.label)} ${C.asciiText(whenText(ex ? ex.t : inv.times[t], !!ex))}`;
    const rows = inv.series.filter((x) => x.nd.kind === 'state').map((x) => {
      const one = e[x.key];
      return [plainOf(x.nd), x.nd.st.st ? 'stable' : C.asciiText(C.halfLifeShort(x.nd.st)), one && one[0] > 0 ? one[0] : '', one && one[0] > 0 ? U.unitText(one[1]) : '', values8(ex ? ex.values.get(x.key) : x.values[t])];
    });
    return { name: 'Members', columns: ['member', { name: 'half-life', text: true }, 'initial amount', 'unit', { name: head, width: 34 }], rows: [...rows, ['Total', '', '', '', values8(ex ? ex.total : inv.total[t])]] };
  }

  saves('inventory', {
    what: 'the inventory',
    title: () => (inv.mix ? 'Inventory of several nuclides' : 'ENSDF decay chain inventory'),
    name: () => `inventory-${inv.mix ? 'mixture' : `${inv.ch.up ? 'parents-' : ''}${nameOf(inv.ch.root).key}`}-${inv.q.unitId || inv.q.id}${inv.q.summed ? '-integrated' : ''}`,
    any: ready,
    picture: () => {
      if (!ready()) return null;
      const ground = DOM.cssVar('--nz-chart-bg', '#ffffff');
      const lines = inv.drawn.map((x) => ({ ...x, ...INV.lineStyle(x.slot, DOM.theme(), ground) }));
      const chart = INV.createInventoryChart(null, { width: 760, ground });
      chart.render(chartData(lines));
      const first = initialText();
      return {
        title: `Inventory of ${ofText()}`,
        lines: [`At the start${inv.d ? `, ${inv.d.replace('T', ' ')}` : ''}: ${first.slice(0, 12).join(', ')}${first.length > 12 ? ` and ${first.length - 12} more` : ''}.`],
        drawing: chart.svg,
        keys: [...lines.map((x) => ({ text: x.label, colour: x.color, line: { width: 2, dash: x.dash } })), ...(inv.shown.length > 1 ? [{ text: 'total', colour: DOM.cssVar('--text-primary', '#161b22'), line: { width: 1.5, dash: '1.5 3' } }] : [])],
      };
    },
    about: () => [
      ['Of', C.asciiText(ofText())],
      ...(inv.mix ? [] : [['Chain start', nameOf(inv.ch.root).text], ['Chain runs', inv.ch.up ? 'up, to the parents' : 'down, to the daughters']]),
      ['Branches', state.chainOpt.minBranch ? `from ${state.chainOpt.minBranch} %` : 'all'],
      ['Isomer and half-life setting', lifeOption().text],
      ['Initial amounts', C.asciiText(initialText().join(', '))],
      ...(inv.d ? [['The amounts are of', inv.d.replace('T', ' ')]] : []),
    ],
    /* A file has the values over time, a workbook also the table on show, which is what is copied. */
    tables: (how) => (how === 'copy' ? [membersNow()] : how === 'xlsx' ? [overTime(), membersNow()] : [overTime()]),
  });

  /* ---------------------------------------------------------------------
     Set up once as the page starts
     --------------------------------------------------------------------- */
  function setupInventory() {
    const pane = $('nzPaneInventory');
    /* The inventory chart is drawn to the width of its pane, in the next
       frame: its height follows its width, and a pane that changed size
       inside the observer's own call would set off a resize loop. */
    let invWidth = 0, invFit = 0;
    new ResizeObserver(() => {
      if (invFit) return;
      invFit = requestAnimationFrame(() => {
        invFit = 0;
        const w = pane.clientWidth;
        if (state.tab !== 'inventory' || !w || Math.abs(w - invWidth) < 8) return;
        invWidth = w;
        drawInvChart();
      });
    }).observe(pane);
    pane.addEventListener('focusin', (ev) => { const el = ev.target.closest('.nz-inv-in input'); if (el) held = { key: el.dataset.key, value: amounts().e[el.dataset.key] }; });
    /* What another tab types is here as well; not into the chain that the reader is typing into, nor over what a link brought. */
    followAmounts(() => { const key = invKey(); return lent.has(key) || pane.contains(document.activeElement) ? key : ''; },
      () => { if (state.tab === 'inventory' && !pane.contains(document.activeElement)) renderInventory(); });
  }

  /* ---------------------------------------------------------------------
     What is typed
     --------------------------------------------------------------------- */
  const memberOf = (key) => (inv ? inv.sys.members.find((nd) => nd.key === key) : null);
  let held = null;         // the amount that a field had as the keyboard came to it: {key, value}
  /* What a field says, as an amount of a member. */
  function readAmount(el, nd) {
    const r = U.amount(el.value, el.parentNode.querySelector('select').value, { stable: !!(nd.st && nd.st.st) });
    if (!r.empty && !r.why && U.kindOf(r.unit) === 'activity' && !decaysAway(nd)) return { why: 'Its half-life is not known, so it has no activity here: give it in mol, atoms or g' };
    return r;
  }
  /* The line under a member's row that says why its amount cannot be read: made when it is needed. */
  function badRow(el, why) {
    const tr = el.closest('tr'), id = `nzInvBad-${el.dataset.key.replace(/,/g, '-')}`;
    let line = document.getElementById(id);
    if (!line && why) {
      const row = document.createElement('tr');
      row.className = 'nz-inv-badrow';
      row.innerHTML = `<td></td><td colspan="4" class="text"><span class="nz-bad" id="${id}" role="alert"></span></td>`;
      tr.after(row);
      line = document.getElementById(id);
    }
    badField(el, why, line || undefined);
    if (line && !why) line.closest('tr').remove();
  }

  /* The nuclides of the list put into the mixture: one that is there already has the new amount added to its own. */
  function addList() {
    const box = $('nzInvList');
    const { list, bad } = AM.readList(box.value, state.idx, '');
    const more = [];
    if (list.length) {
      setAmounts((now) => {
        for (const x of list) {
          const key = `${x.z},${x.a},${x.k}`, st = state.idx.get(x.z, x.a).s[x.k], had = now.e[key];
          let v = [x.v, x.unit];
          if (had && had[0] > 0) {
            const of = { a: x.a, ts: st.st ? 0 : st.ts };
            const sum = U.fromAtoms(U.atoms(had[0], had[1], of) + U.atoms(x.v, x.unit, of), had[1], of);
            if (sum > 0) { v = [+sum.toPrecision(10), had[1]]; more.push(C.plainName(x.z, x.a, x.k, state.idx.get(x.z, x.a))); }
          }
          now.e[key] = x.k > 0 ? [...v, String(st.e)] : v;
        }
      });
      renderInventory();
      ui.remember('setting');
      saveState();
    }
    const field = $('nzInvList');
    field.value = draft = bad.map((b) => b.line).join('\n');
    const lines = bad.length ? `<p>${list.length ? 'These lines could not be read, and are not counted:' : bad.length === 1 ? 'The line could not be read:' : 'The lines could not be read:'}</p><ul>${bad.slice(0, 12).map((b) => `<li><b>${esc(b.line)}</b> — ${esc(b.why)}</li>`).join('')}${bad.length > 12 ? `<li>and ${bad.length - 12} more</li>` : ''}</ul>` : '';
    $('nzInvListBad').innerHTML = lines;
    $('nzInvListBad').hidden = !bad.length;
    if (bad.length) field.setAttribute('aria-invalid', 'true'); else field.removeAttribute('aria-invalid');
    if (bad.length) field.setAttribute('aria-describedby', 'nzInvListBad'); else field.removeAttribute('aria-describedby');
    $('nzInvAdded').innerHTML = !list.length ? (bad.length ? '' : 'Write a nuclide and its amount first.')
      : `${list.length === 1 ? 'One nuclide' : `${list.length} nuclides`} added.${more.length ? ` ${supHtml([...new Set(more)].join(', '))} ${new Set(more).size === 1 ? 'was' : 'were'} there already: the amounts are added together.` : ''}`;
    field.focus();
  }

  /* The span in another unit, the same as it was. */
  function spanIn(id) {
    const f = AM.timeUnit(state.inv.unit)[2] / AM.timeUnit(id)[2], as = (v) => +(v * f).toPrecision(8);
    state.inv.end = as(state.inv.end);
    if (state.inv.from > 0) state.inv.from = as(state.inv.from);
    if (state.inv.at !== null) state.inv.at = as(state.inv.at);
    /* A number typed was of the unit there was: the field has the same time in the new one. */
    if (!unitTyped()) state.inv.atText = '';
    state.inv.unit = id;
  }

  registerActions({
    'nz:invOf': (ev, el) => { state.inv.of = el.dataset.value; changed(); },
    'nz:invAdd': () => addList(),
    'nz:invDraft': (ev, el) => { draft = el.value; },
    'nz:invOut': (ev, el) => {
      const nd = memberOf(el.dataset.key), key = invKey(), was = amounts().e, member = el.dataset.key;
      setAmounts((now) => { delete now.e[member]; });
      changed();
      offerUndo(`${nd ? plainOf(nd) : 'The nuclide'} is taken out of the mixture.`, () => putBack(key, was, [member]));
    },
    'nz:invValue': (ev, el) => {
      const nd = memberOf(el.dataset.key);
      if (!nd) return;
      const r = readAmount(el, nd), select = el.parentNode.querySelector('select');
      if (r.why) {
        /* A number on its way to its unit, as "37 k" is to "37 kBq": the amount is what it was before the field was
           entered, never the figures typed so far. With no number in it, it is what it was. */
        if (/^[-+.,\d]/.test(el.value.trim()) && held && held.key === nd.key) { const v = held.value || [0, select.value]; setAmount(nd, v[0], v[1]); invRecalc(); }
        return;
      }
      badRow(el, '');
      if (!r.empty) pickUnit(select, r.unit);
      setAmount(nd, r.empty ? 0 : r.v, r.empty ? select.value : r.unit);
      invRecalc();
    },
    'nz:invValueDone': (ev, el) => {
      const nd = memberOf(el.dataset.key);
      if (!nd) return;
      const r = readAmount(el, nd);
      if (r.why) { badRow(el, `${r.why}. It is still ${amountText(amounts().e[nd.key])}.`); return; }
      /* The unit is in the menu beside it. */
      if (!r.empty) el.value = inputNum(r.v) || '0';
      held = { key: nd.key, value: amounts().e[nd.key] };
    },
    'nz:invValueUnit': (ev, el) => {
      const nd = memberOf(el.dataset.key), field = el.parentNode.querySelector('input');
      if (!nd) return;
      const v = U.number(field.value);
      /* A unit picked before the amount is typed waits for it: nothing to work out yet. */
      if (!(v > 0)) return;
      badRow(field, '');
      setAmount(nd, v, el.value);
      invRecalc();
    },
    'nz:invSpan': (ev, el) => {
      const r = AM.readTime(el.value, state.inv.unit), end = el.id === 'nzInvEnd';
      if (r.why || (!r.empty && !(r.s > 0))) { badField(el, `${r.why || 'A span ends after more than nothing'}. The chart is still as it was.`, $('nzInvSpanBad')); return; }
      badField(el, '', $('nzInvSpanBad'));
      if (r.empty) Object.assign(state.inv, end ? defaultSpan(inv.ch) : { from: 0 });
      else {
        if (r.unit !== state.inv.unit) spanIn(r.unit);
        state.inv[end ? 'end' : 'from'] = r.v;
      }
      /* The other way about, it is the same span: on a logarithmic axis, for a linear one has no start to be typed. */
      const { from, end: to, xLog } = state.inv;
      if (from > 0 && from >= to) Object.assign(state.inv, from === to || !xLog ? { from: 0 } : { from: to, end: from });
      state.inv.cursor = null;
      changed();
    },
    'nz:invUnit': (ev, el) => { spanIn(el.value); state.inv.cursor = null; changed(); },
    'nz:invQty': (ev, el) => { state.inv.qty = el.value; changed(); },
    'nz:invIn': (ev, el) => { state.inv[inv.q.unit] = el.value; changed(); },
    'nz:invSum': (ev, el) => { state.inv.sum = el.checked; changed(); },
    'nz:invAxis': (ev, el) => {
      const [axis, log] = [el.dataset.value[0], el.dataset.value.endsWith('log')];
      if (axis === 'x') { state.inv.xLog = log; state.inv.cursor = null; } else state.inv.yLog = log;
      changed();
    },
    'nz:invTime': (ev, el) => {
      /* Emptied, the table follows the cursor again; text on its way to a number leaves the time as it was. */
      const r = AM.readTime(el.value, state.inv.unit);
      if (r.why) return;
      badField(el, '', $('nzInvTimeBad'));
      state.inv.at = r.empty ? null : r.s / AM.timeUnit(state.inv.unit)[2];
      state.inv.atText = r.empty ? '' : el.value.trim();
      if (state.inv.on) { state.inv.on = ''; $('nzInvOn').value = ''; $('nzInvDateSay').textContent = dateSay(); }
      if (!inv || !inv.any) return;
      invStop();
      if (invChart && inv.shown.length) invCursor();
      invShowRest();
    },
    'nz:invTimeDone': (ev, el) => {
      const r = AM.readTime(el.value, state.inv.unit);
      if (r.why) badField(el, `${r.why}. The values are as they were.`, $('nzInvTimeBad'));
    },
    /* A day is taken once it is whole; its time of day is noon until another is chosen. The fields are left alone: typed at
       the keyboard, a date is a whole one, of the year 2, long before it is the one that is meant. (Safari tells of a change
       first when the field is left, and of what is typed at once; the others tell of both, so the second finds nothing new.) */
    'nz:invDay': () => {
      const read = (id) => { const day = $(id).value, time = $(`${id}At`).value; return day && Number.isFinite(U.date(day)) ? `${day}T${/^\d\d:\d\d/.test(time) ? time.slice(0, 5) : '12:00'}` : ''; };
      const d = read('nzInvDay'), on = read('nzInvOn');
      if (d === amounts().d && on === state.inv.on) return;
      if (d !== amounts().d) setAmounts((now) => { now.d = d; });
      if (on !== state.inv.on) {
        state.inv.on = on;
        if (on) { state.inv.at = null; state.inv.atText = ''; $('nzInvTime').value = ''; badField($('nzInvTime'), '', $('nzInvTimeBad')); }
      }
      opened.dates = true;
      invRecalc();
    },
    'nz:invToday': () => { state.inv.on = U.dateText(Date.now(), true); state.inv.at = null; state.inv.atText = ''; opened.dates = true; changed(); },
    'nz:invAsk': () => {
      ask.of = $('nzInvAskOf').value;
      ask.text = $('nzInvAskValue').value;
      clearTimeout(askTimer);
      askTimer = setTimeout(answer, 250);
    },
    'nz:invPlay': () => invPlayToggle(),
    'nz:invClear': () => {
      const key = invKey(), was = amounts().e, root = !isMix() && inv && !inv.ch.up ? inv.ch.root : null;
      const what = isMix() ? 'Every nuclide is taken out of the mixture.' : `Every amount of the ${inv.ch.up ? `parents of ${plainOf(inv.ch.root)}` : `${plainOf(inv.ch.root)} chain`} is cleared.`;
      /* A chain's start would have its 1 Bq again if nothing were kept of it. */
      setAmounts((now) => { now.e = root ? { [root.key]: [0, decaysAway(root) ? 'Bq' : 'mol'] } : {}; });
      state.inv.cursor = null;
      changed();
      offerUndo(what, () => putBack(key, was, Object.keys(was)));
    },
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    renderInventory, setupInventory, invStop, invBuckets, invPointAt, chainLevels, amountsText, takeAmounts,
  });
}(EnsdfUI));
