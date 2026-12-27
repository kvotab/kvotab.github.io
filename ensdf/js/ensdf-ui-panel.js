/* ==========================================================================
   ENSDF.HTML, THE PAGE: THE PANEL

   The panel beside the views: its heading, which says over every tab which
   nuclide and which of its states it is of, and three of the tabs -- the
   nuclide selected (its decay, heat, daughters and parents, its states, its
   Q-values and evaluation, with how it is cited and where else the nuclide
   is), its adopted levels and its data sets, the last two from the detail
   file of its mass number. The Radiation tab is ensdf-ui-radiation.js, the
   Inventory tab ensdf-ui-inventory.js, the Trends tab ensdf-ui-trends.js and
   the Help ensdf-ui-help.js; what the panel has before a nuclide is chosen is
   ensdf-ui-start.js. The map of the page's files is in ensdf-ui-core.js.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // ensdf-ui-core.js
    $, esc, state, nameHtml, nucLink, otherTab, supHtml, statedModes, ownBranches, assumedBranches, fmtDate, badField, redraw,
    // ensdf-ui-save.js
    saves, showSaves, copyText, releaseId, releaseName,
  } = ui;

  const C = KVOT_ENSDF_CORE;
  const DOM = KVOT_ENSDF_DOM;
  const SCH = KVOT_ENSDF_SCHEME;
  const CITE = KVOT_ENSDF_CITE;
  const SELECT = KVOT_ENSDF_SELECT;
  const DERIVE = KVOT_ENSDF_DERIVE;
  const INV = KVOT_ENSDF_INVENTORY;
  const P = KVOT_ENSDF;
  const NNDC = 'https://www.nndc.bnl.gov/';
  /* How many levels the Levels tab lists before it asks. */
  const LEVEL_PAGE = 150;
  const count = (n) => n.toLocaleString('en');

  /* ---------------------------------------------------------------------
     The panel
     --------------------------------------------------------------------- */
  let shownFor = '';       // the nuclide the tabs were last drawn for: another starts from their top
  let helpTop = 0;         // how far the Help was read: it opens there again

  function renderPanel() {
    $('nz').dataset.tab = state.tab;
    const help = $('nzPaneHelp'), read = !help.hidden;
    if (read) helpTop = help.scrollTop;
    for (const b of $('nzTabs').querySelectorAll('[role="tab"]')) {
      const on = b.dataset.tab === state.tab;
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
    }
    for (const p of document.querySelectorAll('.nz-pane')) p.hidden = p.dataset.pane !== state.tab;
    if (!read && !help.hidden) help.scrollTop = helpTop;
    renderHead();
    const s = state.sel, who = s ? `${s.z},${s.a}` : '';
    if (who !== shownFor) {
      shownFor = who;
      /* A nuclide of the same line in the Trends tab is one further down in the same list. */
      const stays = state.tab === 'trends' && ui.onLine(s);
      for (const p of document.querySelectorAll('.nz-pane')) if (p.dataset.pane !== 'help' && !(stays && p.dataset.pane === 'trends')) p.scrollTop = 0;
      if (state.tab !== 'help' && !stays) ui.panelFromTop();
    }
    if (state.tab === 'nuclide') renderNuclide();
    else if (state.tab === 'levels') renderLevels();
    else if (state.tab === 'radiation') ui.renderRadiation();
    else if (state.tab === 'datasets') renderDatasets();
    else if (state.tab === 'inventory') ui.renderInventory();
    else if (state.tab === 'trends') ui.renderTrends();
    else ui.renderHelp();
    if (state.tab !== 'inventory') { ui.invStop(); ui.invBuckets(); }
    showSaves();
  }

  /* An isomer beside the energy of its level: its label, but for one that has no other than that energy. */
  const stateMark = (nuc, k) => { const label = C.isomerLabel(nuc, k); return label.startsWith('(') ? 'isomer' : label; };

  /* Which nuclide the panel is of, over every tab but the Help: its name, its states to choose among, and what is asked
     for and is not there. */
  function renderHead() {
    const s = state.idx && state.sel;
    /* An inventory of several nuclides is of none in particular, and has its menu and its (i) with none chosen. */
    $('nzPanelHead').hidden = state.tab === 'help' || !(s || (state.idx && state.tab === 'inventory'));
    const asked = askedHtml();
    $('nzAsked').hidden = !asked || state.tab === 'help';
    if ($('nzAsked').dataset.had !== asked) { $('nzAsked').innerHTML = asked; $('nzAsked').dataset.had = asked; }
    for (const el of $('nzPanelHead').querySelectorAll('.kvot-info-slot')) el.hidden = el.dataset.for !== state.tab;
    for (const id of ['nzName', 'nzOwnAdd']) $(id).hidden = !s;
    if (!s) { $('nzStateBox').hidden = true; return; }
    const nuc = state.idx.get(s.z, s.a);
    $('nzWho').innerHTML = `<span class="nz-big">${nameHtml(s.z, s.a, s.k, nuc)}</span> <span class="nz-long">${esc(C.name(s.z, s.a, s.k, nuc).long)}</span>`;
    $('nzZna').textContent = `Z ${s.z} · N ${s.a - s.z} · A ${s.a}`;
    $('nzStateBox').hidden = nuc.s.length < 2;
    const html = nuc.s.map((st, i) => `<option value="${i}">${i ? `${esc(stateMark(nuc, i))} at ${esc(DOM.energyText(st.e))} keV` : 'ground state'}, ${esc(C.halfLifeText(st))}</option>`).join('');
    if ($('nzState').dataset.had !== html) { $('nzState').innerHTML = html; $('nzState').dataset.had = html; }
    $('nzState').value = String(s.k);
    const has = ui.ownHas(s);
    $('nzOwnAdd').setAttribute('aria-pressed', String(has));
    $('nzOwnAdd').textContent = has ? 'In my list' : 'Add to my list';
  }

  /* What was asked for that this database does not have. */
  function askedHtml() {
    const q = state.asked;
    if (!q || !state.source) return '';
    const db = esc(releaseName());
    if (q.ground) return `<b>${esc(q.text)}</b> is not one of the states in ${db}: this is the ground state.`;
    if (q.sel) return `<b>${esc(q.text)}</b> is not in ${db}. Choose another database, and it is shown again.`;
    /* A name that an address has: the search field says the same of one typed in it. */
    return esc(ui.whyNot(q.text));
  }

  /* ---------------------------------------------------------------------
     The Nuclide tab
     --------------------------------------------------------------------- */
  function renderNuclide() {
    const pane = $('nzPaneNuclide');
    if (!state.sel || !state.idx) { redraw(pane, () => { pane.innerHTML = ui.startHtml(); }); return; }
    redraw(pane, () => { pane.innerHTML = nuclideHtml(state.sel); }, () => $('nzWho'));
  }

  function nuclideHtml({ z, a, k }) {
    const nuc = state.idx.get(z, a);
    const st = nuc.s[k];
    const html = [chainHereHtml(z, a, k, st)];
    const aq = nuc.aq || '';
    if (/OBSERVED/.test(aq)) {
      html.push('<p class="nz-inferred">Searched for and not observed: the adopted data set is marked “' + esc(aq.toLowerCase()) + '”, so the nuclide is not drawn on the chart.</p>');
    } else if (aq) {
      html.push(`<p class="nz-inferred">The adopted data set is marked “${esc(aq.toLowerCase())}”: ${aq === 'TENTATIVE' ? 'the identification of this nuclide is not yet firm' : aq === 'INFERRED' ? 'the nuclide is inferred rather than observed directly' : 'see the data set for what that means'}.</p>`);
    }
    if (!st) {
      html.push(`<p class="nz-dim">${nuc.x ? 'This nuclide appears in ENSDF only in data sets other than an adopted one, so there is no evaluated ground state to show.' : 'The adopted data set has no levels.'}</p>`);
      return html.join('');
    }
    const facts = [];
    const fact = (what, value) => { if (value) facts.push(`<dt>${what}</dt><dd>${value}</dd>`); };
    fact('Half-life', halfLifeHtml(st));
    /* Decays a second in a gram: the mass number stands for the molar mass, as on the Inventory tab. */
    const gram = DERIVE.activity(st, a);
    if (gram) fact('Specific activity', `${signedHtml(gram.sign, gram.v)} Bq/g`);
    fact('Decay heat', heatHtml(z, a, k, st));
    if (k > 0) fact('Level energy', valUnc(DOM.energyText(st.e, st.de), st.de, 'keV'));
    fact('Spin and parity', st.j ? esc(st.j) : '<span class="nz-dim">not assigned</span>');
    fact('Decay', decayHtml(st, a));
    fact('Daughters', daughtersHtml(st));
    fact('Parents', parentsHtml(z, a, k));
    fact('Energy per decay', emittedHtml(st));
    if (st.mu) fact('Magnetic moment', momentHtml(st.mu, 'μ<sub>N</sub>'));
    if (st.qm) fact('Quadrupole moment', momentHtml(st.qm, 'b'));
    html.push(`<dl class="nz-facts">${facts.join('')}</dl>`);
    html.push(figuresHtml([lifeFigures(st), ...(nuc.q ? [[nuc.q[0], nuc.q[1], 'keV'], [nuc.q[6], nuc.q[7], 'keV']] : [])]));
    if (nuc.s.length > 1) html.push(statesHtml(z, a, k, nuc));
    if (nuc.q) html.push(energiesHtml(z, a, nuc));
    if (nuc.ev) html.push(evaluationHtml(nuc));
    html.push(elsewhereHtml(z, a, k, nuc, st));
    return html.join('');
  }

  /*
    What the adopted level states, then what it does not: the way, its share,
    what the way is called, and in a few words where it is from. Of a state
    that decays in several ways, also the half-life each would have by
    itself; and of one that fissions, how often a gram of it does. Both by
    the share that is stated: that of β⁻ decay has the delayed neutrons' in
    it.
  */
  function decayHtml(st, a) {
    if (st.st) return '';
    const items = [];
    const under = (...parts) => { const t = parts.filter(Boolean); return t.length ? `<div class="nz-sub">${t.join(' · ')}</div>` : ''; };
    for (const dm of st.dm || []) {
      const [mode, op, value] = dm, share = P.num(value);
      const alone = share < 99.5 ? DERIVE.partial(st, share, op) : null;
      const gram = mode === 'SF' && share > 0 && !C.isLimit(op) ? DERIVE.activity(st, a) : null;
      items.push(`<li>${modeStatedHtml(dm)}${under(esc(C.modeMeaning(mode)), alone ? `partial T½ ${alone.sign ? `${esc(alone.sign)} ` : ''}${supHtml(spanText(alone.s))}` : '',
        gram ? `${signedHtml(DERIVE.product(gram.sign, C.signOf(op)), (gram.v * share) / 100)} fissions a second in a gram` : '')}</li>`);
    }
    const further = (b, text) => items.push(`<li><span class="nz-mode">${supHtml(C.modeText(b[0]))}</span> ${supHtml(C.sharePct(b[1], b[4]))}${under(esc(C.modeMeaning(b[0])), text)}</li>`);
    for (const b of ownBranches(st)) further(b, 'by its decay data set');
    for (const b of assumedBranches(st)) further(b, b[0] === 'IT' ? 'assumed: an excited state with no decay given decays by gamma emission' : 'inferred from the Q-values; not stated in ENSDF');
    return items.length ? `<ul class="nz-modes">${items.join('')}</ul>` : '<span class="nz-dim">no decay mode in this database</span>';
  }
  /* A length of time in the unit it reads best in. */
  const spanText = (s) => (s >= C.YEAR_S ? `${INV.numText(s / C.YEAR_S)} y` : s >= 86400 ? `${INV.numText(s / 86400)} d` : s >= 3600 ? `${INV.numText(s / 3600)} h` : s >= 60 ? `${INV.numText(s / 60)} min` : `${INV.numText(s)} s`);

  function daughtersHtml(st) {
    const items = (st.br || []).map((b) => {
      if (!b[2].length) return `<li><span class="nz-mode">${supHtml(C.modeText(b[0]))}</span> → fission fragments</li>`;
      const parts = b[2].map(([dz, da, dk, f]) => {
        const share = b[1] === null ? '' : ` <span class="nz-dim">${supHtml(C.sharePct(b[1] * f, C.isLimit(b[4]) ? b[4] : ''))}</span>`;
        return dk < 0 ? `<span class="nz-missing">${nameHtml(dz, da, 0, null)}</span>${share} <span class="nz-dim">(not in this database)</span>` : `${nucLink(dz, da, dk)}${share}`;
      });
      return `<li><span class="nz-mode">${supHtml(C.modeText(b[0]))}</span> → ${parts.join(', ')}</li>`;
    });
    return items.length ? `<ul class="nz-modes">${items.join('')}</ul>` : '';
  }

  /*
    The heat of a gram and of a TBq, from the energy given off per decay
    (emittedHtml() below) without the neutrinos'. It is the state's own; and
    where short-lived daughters follow it, also theirs with it, as much of
    them as there is once they decay as fast as they are made: of those that
    live less than a tenth as long as it does, and less than a year. Of one
    whose half-life is not known, a TBq's alone.
  */
  function heatHtml(z, a, k, st) {
    const own = DERIVE.heat(st, a);
    if (!own) return '';
    const byGram = Number.isFinite(own.perG);
    let html = `${byGram ? `${signedHtml(own.gSign, own.perG)} W/g · ` : ''}${signedHtml(own.sign, own.perTBq)} W/TBq`;
    const under = [];
    if (own.photons >= 0.01) under.push(`photons, which leave a small amount of it, are ${supHtml(C.pctText(100 * own.photons))} of that`);
    if (byGram) {
      const chain = C.buildChain(state.idx, z, a, k, { minBranch: 0, minHalfLifeS: Math.min(C.YEAR_S, st.ts / 10), minIsomerS: 0 });
      const e = C.chainEmission(state.idx, chain.root);
      const all = DERIVE.heat(st, a, { mev: e.v[0] + e.v[1] + e.v[2], more: DERIVE.notAll(st, state.idx, e) });
      if (e.parts.length && all.perG > own.perG * 1.005) {
        const names = e.parts.filter((p) => p.f > 1e-4).map((p) => nucLink(p.z, p.a, p.k));
        under.push(`${signedHtml(all.gSign, all.perG)} W/g with ${names.length > 4 ? `its ${names.length} short-lived daughters` : names.join(', ')}`);
      }
    }
    if (under.length) html += `<div class="nz-sub">${under.join('<br>')}</div>`;
    return html;
  }

  /*
    What a radioactive state gives off in one decay, as the reader worked it
    out of the decay data sets and the Inventory tab counts it: alpha
    particles with the recoil, electrons (beta particles, conversion and
    Auger electrons), photons. Nothing where the database has none of it.
  */
  function emittedHtml(st) {
    if (st.st || !st.emit) return '';
    const parts = [['α', st.emit[0]], ['electrons', st.emit[1]], ['photons', st.emit[2]]].filter((p) => p[1] > 0);
    if (!parts.length) return '';
    const notes = [];
    if (st.emitx & 1) notes.push('not all of it is known');
    if (st.emitx & 6) notes.push('estimated in part');
    /* What an isomer it decays to gives off is the isomer's own: 137Cs has next to no photons, 137mBa has them. */
    const feeds = (st.br || []).some((b) => b[2].some(([dz, da, dk]) => { const n = state.idx.get(dz, da); return !!(n && n.s[dk] && !n.s[dk].st); }));
    if (feeds) notes.push('its own, without its daughters’');
    const fission = DERIVE.fission(st);
    return `${parts.map(([label, v]) => `${label} ${supHtml(INV.numText(v))}`).join(' · ')} MeV${notes.length ? ` <span class="nz-dim">(${notes.join('; ')})</span>` : ''}`
      + (fission ? `<div class="nz-sub">${supHtml(C.pctText(fission))} of the decays are fissions, of some ${DERIVE.FISSION} MeV each, which is not counted here</div>` : '');
  }

  /*
    A member opened from the chain -- a box, a row of its table -- leaves the
    chain where it starts (going up, where it ends). This button moves the
    start, or the end, to the member. It is not there for the start itself,
    nor where the new chain would be the state alone: a stable one going
    down, one that nothing decays to going up.
  */
  function chainHereHtml(z, a, k, st) {
    const r = state.root;
    if (!r || !st || (r.z === z && r.a === a && r.k === k)) return '';
    const up = state.chainOpt.dir === 'up';
    if (up ? !C.parentsOf(state.idx, z, a, k).length : !(st.br && st.br.length)) return '';
    const now = nameHtml(r.z, r.a, r.k, state.idx.get(r.z, r.a));
    return `<div class="nz-chainhere"><span class="nz-dim">${up ? `The chain on show ends at ${now}.` : `The chain on show starts from ${now}.`}</span> <button type="button" class="nz-btn secondary small" data-on-click="nz:chainHere">${up ? 'End the chain here' : 'Start the chain here'}</button></div>`;
  }

  /* The states that decay straight to one, the longest lived first: they are the parents that matter in the long run
     (230Th before 226Fr). A stable one (136Ce, by a double electron capture never seen) goes last. */
  function parentsTo(z, a, k) {
    const life = (p) => (p.st.st ? -2 : p.st.ts > 0 ? p.st.ts : -1);
    return C.parentsOf(state.idx, z, a, k).map((p) => ({ ...p, st: state.idx.get(p.z, p.a).s[p.k] }))
      .sort((p, q) => (life(q) - life(p)) || (p.a - q.a) || (p.z - q.z) || (p.k - q.k));
  }

  /*
    Those states by mode, each with the share of its decays that lands here
    -- the file's own branches, as Daughters gives them on the parent. Their
    own parents are in the chain, set to run up.
  */
  function parentsHtml(z, a, k) {
    const list = parentsTo(z, a, k);
    if (!list.length) return '<span class="nz-dim">none: nothing in this database decays to it</span>';
    const byMode = new Map();
    for (const p of list) {
      if (!byMode.has(p.mode)) byMode.set(p.mode, []);
      byMode.get(p.mode).push(p);
    }
    const items = [...byMode].map(([m, ps]) => {
      const parts = ps.map((p) => {
        const pct = p.pct === null ? '?' : C.sharePct(p.pct * p.f, C.isLimit(p.op) ? p.op : '');
        return `${nucLink(p.z, p.a, p.k)} <span class="nz-dim">${supHtml(pct)}${p.inferred ? '*' : ''}${p.st.st ? ' (stable)' : ''}</span>`;
      });
      return `<li><span class="nz-mode">${supHtml(C.modeText(m))}</span> ← ${parts.join(', ')}</li>`;
    });
    return `<ul class="nz-modes">${items.join('')}</ul>${list.some((p) => p.inferred) ? '<div class="nz-sub">* a share that ENSDF does not state: inferred from the Q-values, or assumed for an excited state</div>' : ''}`;
  }

  function statesHtml(z, a, k, nuc) {
    const rows = nuc.s.map((s, i) => {
      const modes = statedModes(s).join(', ');
      return `<tr${i === k ? ' class="current" aria-current="true"' : ''}><th scope="row" class="text"><a href="#${esc(C.name(z, a, i, nuc).key)}" data-on-click="nz:state" data-k="${i}">${nameHtml(z, a, i, nuc)}</a></th><td>${tableValue(DOM.energyText(s.e, s.de), s.de)}</td><td class="text">${esc(s.j || '')}</td><td class="text">${lifeHtml(s)}</td><td class="text">${supHtml(modes || (s.st ? '' : i > 0 ? 'IT' : ''))}</td></tr>`;
    });
    return `<h3>States</h3><div class="nz-table-wrap"><table class="nz-table"><caption class="nz-sr">The states of ${esc(C.name(z, a, 0, nuc).long)}</caption><thead><tr><th scope="col" class="text">State</th><th scope="col">E (keV)</th><th scope="col" class="text">Jπ</th><th scope="col" class="text">T½</th><th scope="col" class="text">Decay</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`
      + '<p class="nz-note">States are the ground state and every level the evaluators flag as metastable or that lives at least 1 µs.</p>';
  }

  /* ---------------------------------------------------------------------
     Its Q-values and separation energies
     --------------------------------------------------------------------- */
  const OWN = [['qb', 'Q(β⁻)', 0, 'beta-minus decay of the ground state'], ['qa', 'Q(α)', 6, 'alpha decay'], ['sn', 'S(n)', 2, 'neutron separation energy'], ['sp', 'S(p)', 4, 'proton separation energy']];
  const WORKED = [['s2n', 'S(2n)'], ['s2p', 'S(2p)'], ['q2b', 'Q(2β⁻)'], ['qbn', 'Q(β⁻n)']];
  const LABEL = Object.fromEntries(OWN.map(([f, label]) => [f, label]));

  /* Why a value is not to be trusted, in words, or '': the file's own stands, and is not put right. */
  function doubtText(z, a, field) {
    const d = DERIVE.doubtful(state.idx, z, a, field);
    if (!d) return '';
    return d.why === 'unbound' ? 'cannot be right: a nuclide that lives this long is bound'
      : d.why === 'isobars' ? `cannot be right: isobars with fewer protons have ${field === 'qe' ? 'more' : 'less'}`
      : `does not agree with the values of the neighbouring nuclides${Number.isFinite(d.about) ? `, which give about ${minus(count(Math.round(d.about)))} keV` : ''}`;
  }
  const doubtHtml = (z, a, field) => { const why = doubtText(z, a, field); return why && `<div class="nz-warn">${why}</div>`; };

  /* The sum a value is, in names: "S(n) of 210Pb + S(n) of 209Pb". */
  const sumHtml = (d) => d.of.map((t, i) => `${t.sign < 0 ? (i ? ' − ' : 'minus ') : i ? ' + ' : ''}${supHtml(LABEL[t.field])} of ${nameHtml(t.z, t.a, 0, state.idx.get(t.z, t.a))}`).join('')
    + (d.est ? ', estimated in part' : '');

  /* A value turned round, figure for figure: "3239.50" is -3239.50, which has the same uncertainty in its last ones. */
  const negated = (t) => (t.startsWith('-') ? t.slice(1) : `-${t.replace(/^\+/, '')}`);

  function energiesHtml(z, a, nuc) {
    /* The name of each opens it in the Trends tab. */
    const row = (f, name, value, what) => `<tr><th scope="row"><button type="button" class="nz-link" data-on-click="nz:trendOf" data-what="${f}">${supHtml(name)}</button></th><td>${value}</td><td class="nz-dim">${what}</td></tr>`;
    const rows = OWN.map(([f, name, at, what]) => [f, row(f, name, valUnc(nuc.q[at], nuc.q[at + 1], 'keV'), what + doubtHtml(z, a, f))]);
    const lower = state.idx.get(z - 1, a), qe = lower && lower.q && Number.isFinite(P.num(lower.q[0])) ? lower.q : null;
    if (qe) rows.splice(1, 0, ['qe', row('qe', 'Q(ε)', valUnc(negated(String(qe[0]).trim()), qe[1], 'keV'), `minus Q(β<sup>−</sup>) of ${nameHtml(z - 1, a, 0, lower)}${doubtHtml(z, a, 'qe')}`)]);
    for (const [f, name] of WORKED) {
      const d = DERIVE.derived(state.idx, z, a, f);
      if (!d) continue;
      const r = DERIVE.rounded(d.v, d.u);
      rows.push([f, row(f, name, `<span class="nz-val">${esc(r.v.replace(/^-/, '−'))} keV${r.u ? ` ± ${esc(r.u)}` : ''}</span>`, sumHtml(d))]);
    }
    const ref = nuc.q[8];
    return `<h3>Q-values and separation energies</h3><div class="nz-table-wrap"><table class="nz-kv"><caption class="nz-sr">Energies of decay and of separation, in keV</caption><tbody>${rows.map(([, r]) => r).join('')}</tbody></table></div>`
      + `<p class="nz-note">${ref ? `Source: ${esc(ref)}${/WA\d\d/i.test(ref) ? ' (Atomic Mass Evaluation)' : ''}. ` : ''}Press the name of one to see how it goes from nuclide to nuclide.</p>`;
  }

  /* ---------------------------------------------------------------------
     Its evaluation, how it is cited, and where else it is
     --------------------------------------------------------------------- */
  const KINDS = { FUL: 'full evaluation', UPD: 'update', MOD: 'modified', ERR: 'erratum', FMT: 'format change', EXP: 'experimental data' };
  function evaluationHtml(nuc) {
    const [pub, date, typ, aut, cit, cut] = nuc.ev;
    const one = CITE.evaluation({ authors: aut, cit }), who = CITE.people(aut);
    const facts = [];
    /* Of one that has been printed, who and where are in how it is cited. */
    if (!one && who.names.length) facts.push(['Evaluated by', esc(`${who.names.join(', ')}${who.more ? ' et al.' : ''}`)]);
    if (!one && (cit || pub)) facts.push(['Published', cit === 'ENSDF' || (!cit && pub === 'ENSDF') ? 'in ENSDF only' : esc(cit || pubText(pub))]);
    facts.push(['To cite', citeHtml(one)]);
    if (cut) facts.push(['Literature cut-off', esc(CITE.day(cut))]);
    if (date) facts.push(['In ENSDF since', `${esc(fmtDate(date))}${typ ? ` <span class="nz-dim">(${esc(KINDS[typ] || typ)})</span>` : ''}`]);
    facts.push(['Adopted data', `${count(nuc.nl || 0)} levels, ${count(nuc.ng || 0)} γ rays, from ${count(nuc.nd || 0)} data sets`]);
    return `<h3>Evaluation</h3><dl class="nz-facts nz-small">${facts.map(([what, value]) => `<dt>${what}</dt><dd>${value}</dd>`).join('')}</dl>`;
  }

  /*
    How the data are cited, as NNDC asks (ensdf-cite.js): the evaluation, and
    the release for more nuclides than ten or for an evaluation never printed.
  */
  function citeHtml(one) {
    const all = CITE.database(state.source.summary.release);
    const copy = (text, what) => `<button type="button" class="nz-link nz-copy" data-on-click="nz:copy" data-text="${esc(text)}" aria-label="Copy: ${what}">Copy</button>`;
    return `<div class="nz-cite">${one ? `${esc(one)} ${copy(one, 'how the evaluation is cited')}<div class="nz-cite-all"><span class="nz-dim">For the data of more than ten nuclides:</span> ` : '<div>'}${esc(all)} ${copy(all, 'how the database is cited')}</div></div>`;
  }

  /*
    The nuclide in other places: the site's own pages that work with it, for
    the site's own release, whose states are known by name there
    (ensdf-select.js's elsewhere()), and NNDC, whose pages have the latest
    release. The two addresses of the site stand whole in the markup: the
    build of the tool's own repository finds them there and sends them to
    kvotab.se.
  */
  function elsewhereHtml(z, a, k, nuc, st) {
    if (!z) return '';
    const sym = C.ELEMENTS[z][0];
    const { chains, dose } = st && state.source.kind === 'builtin' ? SELECT.elsewhere(nuc, k) : {};
    const here = (link, what) => `<li>${link} <span class="nz-dim">${what}</span></li>`;
    const there = (path, text) => `<a href="${esc(NNDC + path)}" target="_blank" rel="noopener noreferrer">${text}</a>`;
    const list = [];
    if (chains) list.push(here(`<a href="./rdc.html#${esc(chains)};db=ensdf-${esc(state.source.key.slice(2))}">Radionuclide Decay Chains</a>`, 'its chain over time, with amounts and doses'));
    if (dose) list.push(here(`<a href="./dose_coefficients.html#nuclide=${esc(dose)}">Dose Coefficients</a>`, 'the dose from an intake of it, or from outside the body'));
    list.push(`<li>NNDC <span class="nz-dim">in its latest release:</span> ${there(`ensnds/${a}/${sym}/adopted.pdf`, 'the adopted data as printed')}, ${there(`nudat3/getdataset.jsp?nucleus=${a}${sym}&unc=NDS`, 'levels')}${st && !st.st ? ` and ${there(`nudat3/decaysearchdirect.jsp?nuc=${a}${sym}&unc=NDS`, 'decay radiation')}` : ''}</li>`);
    return `<h3>Elsewhere</h3><ul class="nz-elsewhere">${list.join('')}</ul>`;
  }

  /* ---------------------------------------------------------------------
     A state that gives nothing off by itself: where to go on from it
     --------------------------------------------------------------------- */
  /**
   * The nuclide's other states that decay, what decays to this one, and its
   * parents as a chain: for a tab or a view that has nothing of its own to
   * show for a state.
   */
  function leadOnHtml({ z, a, k }) {
    const nuc = state.idx.get(z, a), out = [];
    const others = nuc.s.map((st, i) => [st, i]).filter(([st, i]) => i !== k && !st.st);
    if (others.length) out.push(`<p>${nuc.s[k] && nuc.s[k].st && !k ? `It has ${others.length === 1 ? 'an isomer that decays' : 'isomers that decay'}` : 'The nuclide’s other states'}: ${others.map(([st, i]) => `${nucLink(z, a, i)} <span class="nz-dim">(${supHtml(C.halfLifeText(st))})</span>`).join(', ')}.</p>`);
    const from = [...new Map(parentsTo(z, a, k).map((p) => [`${p.z},${p.a},${p.k}`, p])).values()];
    if (from.length) {
      out.push(`<p>What decays to it: ${from.slice(0, 6).map((p) => nucLink(p.z, p.a, p.k)).join(', ')}${from.length > 6 ? ` and ${from.length - 6} more` : ''}.</p>`
        + '<p><button type="button" class="nz-btn secondary small" data-on-click="nz:parents">Show its parents</button></p>');
    }
    return out.join('');
  }

  /* ---------------------------------------------------------------------
     Values as markup
     --------------------------------------------------------------------- */
  /*
    One way of writing a value with its uncertainty, everywhere on the page:
    as the Nuclear Data Sheets do, with the uncertainty in the last figures
    after it, small. The unit goes before it: 1925.28 d 14.
  */
  const minus = (t) => t.replace(/^-/, '−');
  const uncHtml = (p) => (p.unc ? `<span class="nz-unc">${esc(p.unc)}</span>` : p.plus ? `<span class="nz-unc nz-asym"><sup>+${esc(p.plus)}</sup><sub>−${esc(p.minus)}</sub></span>` : '');

  function valUnc(value, unc, unit) {
    if (!value) return '<span class="nz-dim">—</span>';
    const p = C.valueParts(value, unc), u = uncHtml(p);
    return `<span class="nz-val">${p.q ? `${esc(p.q)} ` : ''}${supHtml(minus(p.value))}${unit ? ' ' + esc(unit) : ''}${u ? ' ' + u : ''}</span>${p.note ? ` <span class="nz-dim">(${esc(p.note)})</span>` : ''}`;
  }

  /** A value worked out, with the sign it has where it comes from a limit: "≤ 4.2×10⁻⁶"; nothing for one that is not known. */
  const signedHtml = (sign, v) => (Number.isFinite(v) ? `${sign ? `${esc(sign)} ` : ''}${supHtml(INV.numText(v))}` : '');

  /** The same in a cell of a table, close up: "≈ 0.5", "< 2×10⁻⁵", "1332.492 4", "1200 syst."; nothing for none.
      There is a blank before the uncertainty: a cell that is copied, or read aloud, is not another number. */
  function tableValue(value, unc) {
    if (!value) return '';
    const p = C.valueParts(value, unc), u = uncHtml(p);
    return `${p.q ? `${esc(p.q)} ` : ''}${supHtml(minus(p.value))}${u ? ` ${u}` : ''}${p.note ? ` <span class="nz-dim">${p.note === 'calculated' ? 'calc.' : 'syst.'}</span>` : ''}`;
  }

  /** A half-life in a cell of a table: "30.08 y 9", "stable". */
  function lifeHtml(st) {
    if (/^STABLE/i.test(st.t || '')) return 'stable';
    const p = C.halfLifeParts(st), u = uncHtml(p);
    if (p.stable || p.unknown) return esc(p.value || 'unknown');
    return `${p.q ? `${esc(p.q)} ` : ''}${supHtml(p.value)} ${esc(p.unit)}${p.doubtful ? ' ?' : ''}${u ? ` ${u}` : ''}`;
  }
  /* A state's half-life for figuresHtml(). */
  function lifeFigures(st) {
    const p = st && !st.st ? C.halfLifeParts(st) : null;
    return p && p.unc ? [String(st.t).trim().split(/\s+/)[0].replace(/^[<>~]/, ''), st.dt, p.unit] : ['', '', ''];
  }

  /**
   * What the small figures mean, told with a value that is on show: "30.08 y
   * 9 is 30.08 ± 0.09 y".
   *
   * @param {Array<[string, string, string]>} values - value, uncertainty and
   *   unit: the first that has one in figures is the example
   */
  function figuresHtml(values) {
    for (const [value, unc, unit] of values) {
      const m = /^(\d+)(?:\.(\d+))?(?:E([+-]?\d+))?$/i.exec(String(value || '').trim());
      if (!m || !/^\d+$/.test(String(unc || '').trim())) continue;
      const places = (m[2] || '').length, by = m[3] ? `×10${C.sup(String(+m[3]))}` : '';
      const pair = `${m[1]}${m[2] ? `.${m[2]}` : ''} ± ${(Number(unc) * 10 ** -places).toFixed(places)}`;
      return `<p class="nz-note">The small figures are the uncertainty in the last ones: ${valUnc(value, unc, unit)} is ${supHtml(by ? `(${pair})${by}` : pair)}${unit ? ` ${esc(unit)}` : ''}.</p>`;
    }
    return '';
  }

  /*
    A moment, which the file gives as text: "+3.799 8 (2014StZZ)", a sign
    that is not certain in brackets, "(+)2.156 8", a limit as "LT 0.7". The
    references at its end are left off, its uncertainty is set as any other.
  */
  function momentHtml(text, unit) {
    const t = text.replace(/\s*\([^()]*\d{4}[^()]*\)\s*$/, '').trim();
    const m = /^(?:(<|>|LT|GT|LE|GE|AP)\s*)?(\([+-]\)|[+-])?\s*(\d*\.?\d+(?:E[+-]?\d+)?)(?:\s+(?:\{I)?(\d+|\+\d+-\d+|-\d+\+\d+)\}?)?$/i.exec(t);
    if (!m) return `${esc(t)} ${unit}`;
    const p = C.valueParts(m[3], m[4]), u = uncHtml(p);
    const sign = { LT: '< ', GT: '> ', LE: '≤ ', GE: '≥ ', AP: '≈ ' }[(m[1] || '').toUpperCase()] || (m[1] ? `${m[1]} ` : '');
    return `${esc(sign)}${esc((m[2] || '').replace('-', '−'))}${supHtml(p.value)} ${unit}${u ? ` ${u}` : ''}`;
  }

  /* A half-life as the first of the facts: with what it is in a unit that is easier to compare, where that is another. */
  function halfLifeHtml(st) {
    if (st.st) return '<b>stable</b>';
    const p = C.halfLifeParts(st);
    if (p.unknown) return p.value ? esc(p.value) : '<span class="nz-dim">not known</span>';
    const num = String(st.t).trim().split(/\s+/)[0].replace(/^[<>~]/, '');
    let html = valUnc(num, st.dt, p.unit);
    /* The sign stands in the uncertainty's field, "GE", or before the value, ">52": valUnc() has written the one, not the other. */
    if (p.q && !C.valueParts(num, st.dt).q) html = `${esc(p.q)} ${html}`;
    if (p.doubtful) html += ' <span class="nz-dim">(the evaluators are not certain that it is this state’s)</span>';
    const alt = C.halfLifeAlt(st);
    if (alt && (st.w || !alt.endsWith(` ${p.unit}`))) html += ` <span class="nz-alt">= ${supHtml(alt)}</span>`;
    if (st.w) html += ' <span class="nz-dim">(given as a level width)</span>';
    return html;
  }

  function modeStatedHtml(dm) {
    const m = C.modeStated(dm);
    return `<span class="nz-mode">${supHtml(m.mode)}</span> ${m.value === '?' ? '<span class="nz-dim">percentage not known</span>'
      : `${m.rel ? esc(m.rel) + ' ' : ''}${supHtml(m.value)} %${m.unc ? ` <span class="nz-unc">${esc(m.unc)}</span>` : ''}`}`;
  }

  /* Where a data set was printed, as the file has it in short: "13NDS" is NDS 2013, "201707" Jul 2017. */
  function pubText(pub) {
    const p = String(pub || '');
    const m = /^(\d\d)(NDS|NPA|NP)$/.exec(p) || /^(NDS|NPA|NP)(\d\d)$/.exec(p);
    if (!m) return fmtDate(p);
    const [yy, journal] = /^\d/.test(m[1]) ? [m[1], m[2]] : [m[2], m[1]];
    return `${journal === 'NPA' ? 'NP A' : journal} ${+yy > 50 ? 19 : 20}${yy}`;
  }

  /* A reference by its key number, "2013MA77", with a link to it in Nuclear Science References, which writes it 2013Ma77. */
  function refHtml(key) {
    if (!/^\d{4}[A-Z]{2}[A-Z0-9]{2}$/i.test(key)) return esc(key);
    const nsr = key.slice(0, 4) + key.charAt(4).toUpperCase() + key.charAt(5).toLowerCase() + key.slice(6).toUpperCase();
    return `<a href="${NNDC}nsr/nsrlink.jsp?${nsr}" target="_blank" rel="noopener noreferrer">${nsr}</a>`;
  }

  /* The nuclide a decay data set is the decay of, by the name it begins with, "60CO B- DECAY (1925.28 D)", "1NN" for
     the neutron or "26710" for 267Ds, as the reader has them in columns: null for one this database lacks. */
  function decaysFrom(dsid) {
    const m = /^(\d{1,3})([A-Z]{1,2}|\d\d)\s/.exec(dsid);
    const who = m && P.parseNucid(m[1].padStart(3) + m[2]);
    return who && state.idx.get(who.z, who.a) ? who : null;
  }

  /* ---------------------------------------------------------------------
     The tabs read from the detail file: levels, radiation, data sets
     --------------------------------------------------------------------- */
  /*
    The file of a mass number, loaded. Two parts of the page may ask for the
    same one at the same time -- the decay scheme and the Radiation tab do --
    and then wait for the one load: a second begun beside it would leave the
    first without an answer (loadScriptData() in ensdf-sources.js).
  */
  const COMING = new WeakMap();   // a database -> its files on their way, by mass number
  function loadDetail(src, a) {
    if (!COMING.has(src)) COMING.set(src, new Map());
    const coming = COMING.get(src);
    if (!coming.has(a)) coming.set(a, Promise.resolve(src.detail(a)).finally(() => coming.delete(a)));
    return coming.get(a);
  }

  /**
   * The detail file of a mass number, from cache or loaded. A release of the
   * site has one for each: none is a file that did not arrive, which is not
   * kept, so that it can be asked for again. A database that was opened may
   * lack a mass number, and then has null.
   */
  async function detailFor(a) {
    if (state.details.has(a)) return state.details.get(a);
    const src = state.source;
    const d = await loadDetail(src, a);
    if (!d && src.kind === 'builtin') throw new Error(`the file of mass number ${a} did not arrive`);
    if (state.source === src) state.details.set(a, d);
    return d;
  }

  /* In a tab whose file did not come. */
  const notLoadedHtml = () => '<p>The detailed data could not be loaded.</p><p><button type="button" class="nz-btn secondary small" data-on-click="nz:paneAgain">Try again</button></p>';

  /* A tab of a nuclide before there is one: what it will have. Nothing while the database is on its way that has the
     nuclide to be shown, and nothing to choose while there is none. */
  const EMPTY = {
    levels: ['Levels', 'Every level of the nuclide with its spin, its half-life and the γ rays that leave it.'],
    radiation: ['Radiation', 'The γ rays, α particles and β branches of the nuclide’s decay, drawn and listed, by itself or with its daughters.'],
    datasets: ['Data sets', 'What the evaluators had to go by: every decay and reaction data set, with its references.'],
    inventory: ['Inventory', 'How an amount of the nuclide and all that it decays to change over time: in Bq, mol, grams or watts.'],
    trends: ['Trends', 'How the half-life, a Q-value or a separation energy goes along the isotopes, the isotones or the isobars of the nuclide.'],
  };
  const emptyHtml = (tab) => (state.sel && !state.idx ? '' : `<div class="nz-welcome"><h2>${EMPTY[tab][0]}</h2><p>${EMPTY[tab][1]}</p>${state.idx ? '<p>Choose a nuclide on the chart, or type its name in the search field.</p>' : ''}</div>`);

  function withDetail(pane, render) {
    const { z, a } = state.sel;
    const cached = state.details.get(a);
    if (cached !== undefined) { render(cached && cached.nuc[z]); return; }
    pane.innerHTML = '<p class="nz-dim">Loading…</p>';
    /* What arrives after another nuclide or another database has been chosen is of nobody's asking any longer. */
    const src = state.source;
    const still = () => state.source === src && !!state.sel && state.sel.z === z && state.sel.a === a;
    detailFor(a).then((d) => { if (still()) { render(d && d.nuc[z]); showSaves(); } }).catch((e) => {
      if (!still()) { ignoreFailure('ensdf:detail', e); return; }
      pane.innerHTML = notLoadedHtml();
      reportFailure('ensdf:detail', e, { userMessage: 'The detailed data could not be loaded.' });
    });
  }
  /* The nuclide's own part of the detail file, where it is here. */
  const detailNow = () => { const d = state.sel && state.details.get(state.sel.a); return (d && d.nuc[state.sel.z]) || null; };

  /* ---------------------------------------------------------------------
     Levels
     --------------------------------------------------------------------- */
  function renderLevels() {
    const pane = $('nzPaneLevels');
    if (!state.sel || !state.idx) { pane.innerHTML = emptyHtml('levels'); return; }
    withDetail(pane, (det) => {
      if (!det || !det.lv) { pane.innerHTML = '<p>No adopted levels for this nuclide.</p>'; return; }
      redraw(pane, () => {
        pane.innerHTML = `<div class="nz-pane-head"><h3>Adopted levels</h3><span class="nz-dim" id="nzLevelsCount" role="status"></span></div>
          <div class="nz-narrow"><label for="nzLevelsFind">Find</label><input type="text" id="nzLevelsFind" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="1147, 2+ or 1 ns" value="${esc(state.levels.find)}" data-on-input="nz:levelsFind" /><p class="nz-bad" id="nzLevelsBad" hidden></p></div>
          <p class="nz-note">Under each level are the γ rays that leave it: the energy in keV, the intensity relative to the others from the level in brackets, the multipolarity, and the level reached.</p>
          <div id="nzLevelsList"></div>`;
        drawLevels(det);
      });
    });
  }

  /* The list by itself: the field over it stays as it is while it is typed in. */
  function drawLevels(det) {
    const { z, a } = state.sel, nuc = state.idx.get(z, a);
    const rows = det.lv, rays = det.gm || [];
    const found = SELECT.levels(det, state.levels.find), all = !state.levels.find.trim();
    badField($('nzLevelsFind'), found ? '' : 'Type an energy in keV (1147, or 500-600), a spin (2+) or the shortest half-life (1 ns).', $('nzLevelsBad'));
    const on = found ? [...found.levels].sort((p, q) => p - q) : rows.map((r, i) => i);
    $('nzLevelsCount').textContent = `${all || !found ? '' : `${count(on.length)} of `}${count(rows.length)} levels${all || !found ? `, ${count(rays.length)} γ rays` : ''}`;
    const under = new Map();
    rays.forEach((g, i) => { if (!under.has(g[0])) under.set(g[0], []); under.get(g[0]).push([g, i]); });
    const show = state.levelsAll ? on : on.slice(0, LEVEL_PAGE);
    const energy = (i) => DOM.energyText(rows[i][0]);
    const body = show.map((i) => {
      const [e, de, j, t, dt, , q, modes, k] = rows[i];
      const isState = k !== undefined && k !== '' && k >= 0;
      const mark = isState ? `<a class="nz-state-mark" href="#${esc(C.name(z, a, k, nuc).key)}" data-on-click="nz:state" data-k="${k}" aria-label="${k ? `Isomer ${esc(C.isomerLabel(nuc, k))}` : 'Ground state'}">${k === 0 ? 'g.s.' : esc(stateMark(nuc, k))}</a> ` : '';
      const dec = Array.isArray(modes) ? modes.map((m) => modeStatedHtml(m)).join(', ') : '';
      const gs = (under.get(i) || []).map(([g, n]) => {
        const [, ge, gde, ri, dri, mult, , , , , lf] = g;
        const to = lf !== undefined && lf !== '' && lf >= 0 && rows[lf] ? energy(lf) : '?';
        return `<span class="nz-gamma${found && found.gammas.has(n) ? ' nz-hit' : ''}">γ ${tableValue(DOM.energyText(ge, gde), gde)}${ri ? ` <span class="nz-dim">(${tableValue(ri, dri)})</span>` : ''}${mult ? ` ${esc(mult)}` : ''} → ${esc(to)}</span>`;
      });
      return `<tr class="nz-level${isState ? ' nz-isomer-row' : ''}"><th scope="row">${mark}${tableValue(DOM.energyText(e, de), de)}${q === '?' ? ' <span class="nz-dim">?</span>' : ''}</th><td class="text">${esc(j || '')}</td><td class="text">${t ? lifeHtml({ t, dt }) : ''}</td></tr>`
        + (dec || gs.length ? `<tr class="nz-level-out"><td colspan="3" class="text">${dec ? `<div class="nz-level-dec">${dec}</div>` : ''}${gs.join(' ')}</td></tr>` : '');
    });
    const uncertain = show.some((i) => rows[i][6] === '?');
    $('nzLevelsList').innerHTML = (on.length ? `<div class="nz-table-wrap"><table class="nz-table nz-levels"><caption class="nz-sr">Levels of ${esc(C.name(z, a, 0, nuc).long)}, with the gamma rays that leave each</caption><thead><tr><th scope="col">E (keV)</th><th scope="col" class="text">Jπ</th><th scope="col" class="text">T½</th></tr></thead><tbody>${body.join('')}</tbody></table></div>` : '<p>No level is like that.</p>')
      + (show.length < on.length ? `<p><button type="button" class="nz-btn secondary" data-on-click="nz:levelsAll" data-rest="The first ${count(show.length)} of ${count(on.length)} levels.">Show all ${count(on.length)} levels</button></p>` : '')
      + figuresHtml(show.slice(0, 40).map((i) => [rows[i][0], rows[i][1], 'keV']))
      + (uncertain ? '<p class="nz-note">? after an energy: the evaluators are not certain of the level.</p>' : '');
  }

  /* ---------------------------------------------------------------------
     Data sets
     --------------------------------------------------------------------- */
  const SET_KINDS = { adopted: 'adopted', decay: 'decay', reaction: 'reaction', comments: 'comments', references: 'references' };
  function renderDatasets() {
    const pane = $('nzPaneDatasets');
    if (!state.sel || !state.idx) { pane.innerHTML = emptyHtml('datasets'); return; }
    withDetail(pane, (det) => {
      if (!det) { pane.innerHTML = '<p>No data sets.</p>'; return; }
      const html = [`<div class="nz-pane-head"><h3>Data sets</h3><span class="nz-dim">${count(det.ds.length)}</span></div>`];
      /* Three columns, a few lines to a row: beside the chart the panel is no wider than that. */
      html.push(`<div class="nz-table-wrap"><table class="nz-table nz-sets"><caption class="nz-sr">The data sets filed under ${esc(C.name(state.sel.z, state.sel.a, 0, state.idx.get(state.sel.z, state.sel.a)).long)}</caption><thead><tr><th scope="col" class="text">Kind</th><th scope="col" class="text">Data set, references</th><th scope="col" class="text">Published, entered</th></tr></thead><tbody>`);
      let drawn = false, referred = false;
      for (const [kind, dsid, ref, pub, date] of det.ds) {
        const from = kind === 'decay' && !/\bSF DECAY/.test(dsid) ? decaysFrom(dsid) : null;
        const keys = String(ref || '').split(',').map((r) => r.trim()).filter(Boolean).map(refHtml);
        drawn = drawn || !!from;
        referred = referred || keys.length > 0;
        /* As it reads, and under it as the file has it, which is what is looked up at NNDC. */
        const name = CITE.setName(dsid), raw = name.toLowerCase() === dsid.toLowerCase() ? '' : `<div class="nz-sub nz-raw">${esc(dsid)}</div>`;
        html.push(`<tr><td class="text"><span class="nz-kind nz-kind-${esc(SET_KINDS[kind] || 'reaction')}">${esc(SET_KINDS[kind] || kind)}</span></td>`
          + `<td class="text">${from ? `<button type="button" class="nz-link" data-on-click="nz:setGo" data-z="${from.z}" data-a="${from.a}" data-dsid="${esc(dsid)}">${supHtml(name)}</button>` : supHtml(name)}${raw}${keys.length ? `<div class="nz-sub">${keys.join(', ')}</div>` : ''}</td>`
          + `<td class="text">${esc(pubText(pub)) || '—'}${date ? `<div class="nz-sub">${esc(fmtDate(date))}</div>` : ''}</td></tr>`);
      }
      html.push('</tbody></table></div>');
      const says = [drawn ? 'A decay data set opens the decay it is of, drawn level by level.' : '', referred ? 'A reference opens in NNDC’s Nuclear Science References.' : ''].filter(Boolean);
      if (says.length) html.push(`<p class="nz-note">${says.join(' ')}</p>`);
      if (det.hist && det.hist.length) {
        html.push('<h3>History of the adopted data set</h3><ul class="nz-hist">');
        for (const [typ, aut, cit, cut, dat, com] of det.hist) {
          const who = CITE.people(aut), at = CITE.printed(cit);
          html.push(`<li><b>${esc({ FUL: 'Full evaluation', UPD: 'Update', MOD: 'Modification', ERR: 'Erratum', FMT: 'Format change', EXP: 'Experimental' }[typ] || typ || 'Entry')}</b>${who.names.length ? ` by ${esc(who.names.join(', '))}${who.more ? ' et al.' : ''}` : ''}${cit ? `, ${esc(at ? `${at.journal} ${at.volume}, ${at.page} (${at.year})` : cit === 'ENSDF' ? 'in ENSDF only' : cit)}` : ''}${cut ? `; literature cut-off ${esc(CITE.day(cut))}` : ''}${dat ? `; ${esc(CITE.day(dat))}` : ''}${com ? ` <span class="nz-dim">— ${esc(com)}</span>` : ''}</li>`);
        }
        html.push('</ul>');
      }
      redraw(pane, () => { pane.innerHTML = html.join(''); });
    });
  }

  /* ---------------------------------------------------------------------
     The tabs saved
     --------------------------------------------------------------------- */
  const modesText = (modes) => (Array.isArray(modes) ? modes.map((d) => `${d[0]}${d[1] === '=' ? '=' : ' ' + d[1] + ' '}${d[2]}${d[3] ? ' ' + d[3] : ''}`).join('; ') : '');
  const nucNow = () => state.idx.get(state.sel.z, state.sel.a);
  /* Of the nuclide, whichever state is chosen: "ensdf-260901-60Co-levels". */
  const fileOf = (what) => `ensdf-${releaseId()}-${C.name(state.sel.z, state.sel.a, 0, nucNow()).key}-${what}`;
  const titleOf = (what) => `${what} of ${C.name(state.sel.z, state.sel.a, 0, nucNow()).text}`;
  const T = (name, width) => ({ name, width, text: true });

  function nuclideTables() {
    const { z, a, k } = state.sel, nuc = nucNow(), st = nuc.s[k];
    const rows = [['Z', z, '', '', ''], ['N', a - z, '', '', ''], ['A', a, '', '', '']];
    const plus = (what, value, unc, unit, note = '') => { if (value !== undefined && value !== null && value !== '') rows.push([what, value, unc || '', unit || '', note]); };
    if (st) {
      const [num, , unit] = lifeFigures(st);
      plus('half-life', st.st ? 'stable' : num || C.asciiText(C.halfLifeText(st)), num ? st.dt : '', num ? unit : '');
      const gram = DERIVE.activity(st, a), heat = DERIVE.heat(st, a);
      /* Which way a value is known, and why: "at most: the half-life is known only as a limit". */
      const limit = (sign, ...why) => (sign ? `${C.asciiText(sign)}: ${why.filter(Boolean).join(', and ')}` : '');
      const byLife = gram && gram.sign ? `the half-life is known only as ${gram.sign === '≈' ? 'about so much' : 'a limit'}` : '', partly = DERIVE.notAll(st) ? 'not all of the energy is known' : '';
      if (gram) {
        plus('half-life', st.ts, '', 's', C.asciiText(C.lifeSign(st)));
        plus('specific activity', +gram.v.toPrecision(5), '', 'Bq/g', [limit(gram.sign, byLife), 'with the mass number as the molar mass'].filter(Boolean).join('; '));
      }
      if (heat && Number.isFinite(heat.perG)) plus('decay heat', +heat.perG.toPrecision(5), '', 'W/g', limit(heat.gSign, partly, byLife));
      if (heat) plus('decay heat', +heat.perTBq.toPrecision(5), '', 'W/TBq', limit(heat.sign, partly));
      if (k) plus('level energy', st.e, st.de, 'keV');
      plus('spin and parity', st.j);
      if (st.emit) for (const [i, what] of [[0, 'alpha particles'], [1, 'electrons'], [2, 'photons']]) if (st.emit[i] > 0) plus(`energy per decay, ${what}`, st.emit[i], '', 'MeV', st.emitx & 1 ? 'not all of it is known' : st.emitx & 6 ? 'estimated in part' : '');
    }
    if (nuc.q) {
      for (const [f, name, at] of OWN) plus(C.asciiText(name), nuc.q[at], nuc.q[at + 1], 'keV', C.asciiText(doubtText(z, a, f)).replace('−', '-') || nuc.q[8] || '');
      for (const [f, name] of [['qe', 'Q(ε)'], ...WORKED]) { const d = DERIVE.derived(state.idx, z, a, f), r = d && DERIVE.rounded(d.v, d.u); if (r) plus(C.asciiText(name).replace('ε', 'EC'), r.v, '', 'keV', `worked out${r.u ? `, +- ${r.u} keV` : ''}`); }
    }
    const branches = [];
    nuc.s.forEach((s, i) => {
      for (const b of s.br || []) for (const [dz, da, dk, f] of b[2].length ? b[2] : [[null, null, null, 1]]) {
        branches.push([C.name(z, a, i, nuc).text, b[0], b[1] === null ? '' : b[1] * f, b[4] && C.isLimit(b[4]) ? b[4] : '', dz === null ? 'fission fragments' : C.name(dz, da, Math.max(0, dk), state.idx.get(dz, da)).text, b[3] === 1 ? 'not stated in ENSDF' : b[3] === 2 ? 'from its decay data set' : '']);
      }
    });
    return [
      { name: 'Nuclide', columns: [T('quantity', 30), { name: 'value', width: 16 }, T('uncertainty in the last figures', 16), T('unit', 9), T('note', 44)], rows },
      { name: 'States', columns: [T('state'), 'energy (keV)', T('unc'), T('J pi'), T('half-life'), T('unc'), 'half-life (s)', T('decay modes', 30)], rows: nuc.s.map((s, i) => [C.name(z, a, i, nuc).text, s.e, s.de, s.j, s.st ? 'stable' : s.t, s.dt, s.st ? '' : s.ts, modesText(s.dm)]) },
      ...(branches.length ? [{ name: 'Branches', columns: [T('state'), T('decay mode'), 'share (%)', T('limit'), T('to'), T('note', 30)], rows: branches }] : []),
    ];
  }

  /* All the levels, whatever the list is narrowed to or shows before it asks. */
  function levelTable() {
    const det = detailNow(), nuc = nucNow(), under = new Map();
    for (const g of det.gm || []) {
      if (!under.has(g[0])) under.set(g[0], []);
      under.get(g[0]).push(g);
    }
    const rows = [];
    det.lv.forEach(([e, de, j, t, dt, ms, q, modes, sk], i) => {
      const isState = sk !== undefined && sk !== '' && sk >= 0;
      rows.push([e, de, q, j, t, dt, ms, isState ? (sk === 0 ? 'ground state' : C.isomerLabel(nuc, sk)) : '', modesText(modes)]);
      /* A γ ray is a row of its own under its level, the level's energy said again. */
      for (const g of under.get(i) || []) {
        const lf = g[10];
        rows.push([e, '', '', '', '', '', '', '', '', g[1], g[2], g[3], g[4], g[5], g[6], g[7], g[8], g[9], lf !== undefined && lf !== '' && lf >= 0 && det.lv[lf] ? det.lv[lf][0] : '']);
      }
    });
    return [{
      name: 'Levels',
      columns: ['level (keV)', T('unc'), T('uncertain'), T('J pi'), T('half-life'), T('unc'), T('metastable flag'), T('state'), T('decay modes'),
        'gamma ray (keV)', T('unc'), 'relative intensity', T('unc'), T('multipolarity'), 'mixing ratio', T('unc'), 'conversion coefficient', 'total intensity', 'final level (keV)'],
      rows,
    }];
  }

  saves('nuclide', { what: 'the facts of the nuclide', title: () => titleOf('The facts'), name: () => fileOf('facts'), tables: nuclideTables, any: () => !!state.sel });
  saves('levels', { what: 'the levels', title: () => titleOf('Adopted levels'), name: () => fileOf('levels'), tables: levelTable, any: () => { const d = detailNow(); return !!(d && d.lv); } });
  saves('datasets', {
    what: 'the list of data sets', title: () => titleOf('Data sets'), name: () => fileOf('datasets'), any: () => !!detailNow(),
    tables: () => [{ name: 'Data sets', columns: [T('kind'), T('data set', 36), T('references', 24), T('publication'), T('entered (YYYYMM)')], rows: detailNow().ds.map((d) => [d[0], d[1], d[2], d[3], d[4]]) }],
  });

  /* ---------------------------------------------------------------------
     What a press in the panel does
     --------------------------------------------------------------------- */
  /* What is said of a state that no data set gives the radiation of; others: those that concern it all the same (othersOf() in ensdf-scheme.js). */
  function noRadiation({ z, a, k }, others) {
    const nuc = state.idx.get(z, a), st = nuc.s[k], who = nameHtml(z, a, k, nuc);
    if (st && st.st) return `${who} is stable: it does not decay.`;
    return others.some((o) => o.here) ? `None of this database’s decay data sets gives the radiation of ${who} by itself.` : `None of this database’s decay data sets lists radiation of ${who}.`;
  }

  /* A decay data set pressed: the decay of the state it is of, or of the first of those it was measured on. Which that is,
     the parent's own file says, or the data set's name where it is not among those the parent has: it lists no radiation. */
  async function showSet({ z, a, dsid }) {
    const under = state.sel, src = state.source;
    let d;
    try { d = await detailFor(+a); } catch (e) { reportFailure('ensdf:setGo', e, { userMessage: 'The detailed data could not be loaded.' }); return; }
    if (state.sel !== under || state.source !== src) return;
    const r = ((d && d.nuc[z] && d.nuc[z].rad) || []).find((x) => x.dsid === dsid && x.under[0] === under.z && x.under[1] === under.a);
    ui.showDecay({ z: +z, a: +a, k: r ? SCH.placeOf(r) : SCH.stateNamed(state.idx.get(+z, +a).s, dsid) }, dsid);
  }

  /* The text copied, and the button says so for a moment. */
  function copyFrom(el) {
    copyText(el.dataset.text).then(() => {
      el.textContent = 'Copied';
      setTimeout(() => { el.textContent = 'Copy'; }, 2000);
    }, () => notifyUser('The browser would not copy it: select the text instead.'));
  }

  registerActions({
    'nz:setGo': (ev, el) => showSet(el.dataset),
    'nz:copy': (ev, el) => copyFrom(el),
    'nz:paneAgain': () => renderPanel(),
    'nz:state': (ev, el) => { if (otherTab(ev, el)) return; ev.preventDefault(); if (state.sel) ui.select({ z: state.sel.z, a: state.sel.a, k: +el.dataset.k }, { from: 'panel' }); },
    'nz:statePick': (ev, el) => { if (state.sel) ui.select({ z: state.sel.z, a: state.sel.a, k: +el.value }, { from: 'panel' }); },
    'nz:chainHere': () => { if (state.sel) { ui.select(state.sel, { from: 'panel' }); $('nzWho').focus(); } },
    /* The chain of what decays to it, for one that decays no further. */
    'nz:parents': () => {
      if (!state.sel) return;
      ui.select(state.sel, { from: 'panel' });
      ui.setChainDir('up');
      ui.setView('chain');
    },
    'nz:levelsAll': () => { state.levelsAll = true; redraw($('nzLevelsList'), () => drawLevels(detailNow()), () => $('nzLevelsFind')); },
    'nz:levelsFind': (ev, el) => { state.levels.find = el.value; drawLevels(detailNow()); },
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    renderPanel, renderHead, loadDetail, detailFor, notLoadedHtml, emptyHtml, noRadiation, leadOnHtml, valUnc,
    tableValue, signedHtml, lifeHtml, figuresHtml, sumHtml, doubtText,
  });
}(EnsdfUI));
