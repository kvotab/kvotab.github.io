/* ==========================================================================
   ENSDF.HTML, THE PAGE: THE PANEL

   The panel beside the views: its tabs, and four of them -- the nuclide
   selected (its states, decay, daughters and parents, Q-values and
   evaluation), its adopted levels, the radiation of its decay and its data
   sets, the last three from the detail file of its mass number, each saved
   as a CSV file by the button in its heading. The
   Inventory tab is ensdf-ui-inventory.js; the About tab is the page's own.
   The map of the page's files is in ensdf-ui-core.js.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // ensdf-ui-core.js
    $, esc, state, saveState, nameHtml, nucLink, supHtml, statedModes, fmtDate, download, cell,
  } = ui;

  const C = KVOT_ENSDF_CORE;
  const INV = KVOT_ENSDF_INVENTORY;
  const P = KVOT_ENSDF;
  /* How many levels, and lines of one kind of radiation, a tab lists before it asks. */
  const LEVEL_PAGE = 150;
  const LINE_PAGE = 80;

  /* ---------------------------------------------------------------------
     The panel
     --------------------------------------------------------------------- */
  function renderPanel() {
    document.querySelectorAll('.nz-tabs button').forEach((b) => {
      const on = b.dataset.tab === state.tab;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    document.querySelectorAll('.nz-pane').forEach((p) => { p.hidden = p.dataset.pane !== state.tab; });
    if (state.tab === 'nuclide') renderNuclide();
    else if (state.tab === 'levels') renderLevels();
    else if (state.tab === 'radiation') renderRadiation();
    else if (state.tab === 'datasets') renderDatasets();
    else if (state.tab === 'inventory') ui.renderInventory();
    if (state.tab !== 'inventory') { ui.invStop(); ui.invBuckets(); }
  }

  function welcomeHtml() {
    const r = state.source ? state.source.summary.release : null;
    return `<div class="nz-welcome">
      <h2>Chart of nuclides</h2>
      <p>Every nuclide in the Evaluated Nuclear Structure Data File, placed by its neutron number <i>N</i> and proton number <i>Z</i> and coloured by half-life. Click one — or type its name above — for its states, decay modes, Q-values and evaluation, its level scheme and radiation, and the whole decay chain that follows from it, or every parent that leads to it.</p>
      ${r ? `<p class="nz-dim">${esc(state.source.label)}: ${r.nuclides.toLocaleString('en')} nuclides with adopted data${r.unobserved ? ` (and ${r.unobserved} searched for but not observed, which are not drawn)` : ''}, ${r.states.toLocaleString('en')} ground states and isomers, ${r.datasets.toLocaleString('en')} data sets; newest evaluation ${esc(fmtDate(r.newest))}.</p>` : ''}
      <p class="nz-dim">Drag to pan, scroll or pinch to zoom, arrow keys to step from one nuclide to the next. The notch in a cell’s corner marks a nuclide with isomers.</p>
    </div>`;
  }

  function renderNuclide() {
    const pane = $('nzPaneNuclide');
    if (!state.sel || !state.idx) { pane.innerHTML = welcomeHtml(); return; }
    const { z, a, k } = state.sel;
    const nuc = state.idx.get(z, a);
    const st = nuc.s[k];
    const nm = C.name(z, a, k, nuc);
    const html = [];
    html.push(`<div class="nz-head">
      <div class="nz-title"><span class="nz-big">${nameHtml(z, a, k, nuc)}</span><span class="nz-long">${esc(nm.long)}</span></div>
      <div class="nz-zna">Z ${z} · N ${a - z} · A ${a}</div>
    </div>`);
    html.push(chainHereHtml(z, a, k, st));
    const aq = nuc.aq || '';
    if (/OBSERVED/.test(aq)) {
      html.push('<p class="nz-inferred">Searched for and not observed: the adopted data set is marked “' + esc(aq.toLowerCase()) + '”, so the nuclide is not drawn on the chart.</p>');
    } else if (aq) {
      html.push(`<p class="nz-inferred">The adopted data set is marked “${esc(aq.toLowerCase())}”: ${aq === 'TENTATIVE' ? 'the identification of this nuclide is not yet firm' : aq === 'INFERRED' ? 'the nuclide is inferred rather than observed directly' : 'see the data set for what that means'}.</p>`);
    }
    if (!st) {
      html.push(`<p class="nz-dim">${nuc.x ? 'This nuclide appears in ENSDF only in data sets other than an adopted one, so there is no evaluated ground state to show.' : 'The adopted data set has no levels.'}</p>`);
      pane.innerHTML = html.join('');
      return;
    }
    if (nuc.s.length > 1) {
      html.push('<div class="nz-states" role="tablist" aria-label="States">');
      nuc.s.forEach((s, i) => {
        const label = i === 0 ? 'ground state' : `${esc(C.isomerLabel(nuc, i))} · ${esc(s.e)} keV`;
        html.push(`<button type="button" role="tab" class="${i === k ? 'active' : ''}" aria-selected="${i === k}" data-on-click="nz:state" data-k="${i}">${label}<span>${supHtml(s.st ? 'stable' : C.halfLifeShort(s) || '—')}</span></button>`);
      });
      html.push('</div>');
    }
    html.push('<dl class="nz-facts">');
    html.push(`<dt>Half-life</dt><dd>${halfLifeHtml(st)}</dd>`);
    /* Decays a second in a gram: the mass number stands for the molar mass, as on the Inventory tab. */
    if (!st.st && st.ts > 0) html.push(`<dt>Specific activity</dt><dd>${supHtml(INV.numText(((Math.LN2 / st.ts) * C.AVOGADRO) / a))} Bq/g</dd>`);
    if (k > 0) html.push(`<dt>Level energy</dt><dd>${valUnc(st.e, st.de, 'keV')}</dd>`);
    html.push(`<dt>Spin and parity</dt><dd>${st.j ? esc(st.j) : '<span class="nz-dim">not assigned</span>'}</dd>`);
    const inferred = (st.br || []).filter((b) => b[3]);
    if ((st.dm && st.dm.length) || inferred.length) {
      const items = (st.dm || []).map((dm) => `<li>${modeStatedHtml(dm)}</li>`);
      for (const b of inferred) {
        items.push(`<li><span class="nz-mode">${supHtml(C.modeText(b[0]))}</span> ${supHtml(C.pctText(b[1]))} <span class="nz-inferred" title="${b[0] === 'IT' ? 'ENSDF gives no decay mode for this excited state. One with none decays by gamma emission, which is how ENSDF means it.' : 'ENSDF gives no percentage for this mode. It is taken from the Q-values: this is the only beta or electron-capture branch that is energetically open.'}">${b[0] === 'IT' ? 'assumed: an excited state with no decay given decays by gamma emission' : 'inferred from the Q-values; not stated in ENSDF'}</span></li>`);
      }
      html.push(`<dt>Decay</dt><dd><ul class="nz-modes">${items.join('')}</ul></dd>`);
    } else if (!st.st) {
      html.push('<dt>Decay</dt><dd><span class="nz-dim">no decay mode in this database</span></dd>');
    }
    const daughters = [];
    for (const b of st.br || []) {
      if (!b[2].length) { daughters.push(`<li><span class="nz-mode">${supHtml(C.modeText(b[0]))}</span> → fission fragments</li>`); continue; }
      const parts = b[2].map(([dz, da, dk, f]) => {
        const share = b[1] === null ? '' : ` <span class="nz-dim">${supHtml(C.sharePct(b[1] * f, C.isLimit(b[4]) ? b[4] : ''))}</span>`;
        return dk < 0 ? `<span class="nz-missing" title="Not in this database">${nameHtml(dz, da, 0, null)}</span>${share}` : `${nucLink(dz, da, dk)}${share}`;
      });
      daughters.push(`<li><span class="nz-mode">${supHtml(C.modeText(b[0]))}</span> → ${parts.join(', ')}</li>`);
    }
    if (daughters.length) html.push(`<dt>Daughters</dt><dd><ul class="nz-modes">${daughters.join('')}</ul></dd>`);
    html.push(`<dt>Parents</dt><dd>${parentsHtml(z, a, k)}</dd>`);
    html.push(emittedHtml(st));
    if (st.mu) html.push(`<dt>Magnetic moment</dt><dd>${esc(st.mu.replace(/\s*\(.*\)$/, ''))} μ<sub>N</sub></dd>`);
    if (st.qm) html.push(`<dt>Quadrupole moment</dt><dd>${esc(st.qm.replace(/\s*\(.*\)$/, ''))} b</dd>`);
    html.push('</dl>');

    if (nuc.s.length > 1) {
      html.push('<h3>States</h3><div class="nz-table-wrap"><table class="nz-table"><thead><tr><th class="text">State</th><th>E (keV)</th><th class="text">Jπ</th><th class="text">T½</th><th class="text">Decay</th></tr></thead><tbody>');
      nuc.s.forEach((s, i) => {
        const modes = statedModes(s).join(', ');
        html.push(`<tr class="${i === k ? 'current' : ''}"><td class="text"><a href="#${esc(C.name(z, a, i, nuc).key)}" data-on-click="nz:state" data-k="${i}">${nameHtml(z, a, i, nuc)}</a></td><td>${esc(s.e)}</td><td class="text">${esc(s.j || '')}</td><td class="text">${supHtml(C.halfLifeText(s, true))}</td><td class="text">${supHtml(modes || (s.st ? '' : i > 0 ? 'IT' : ''))}</td></tr>`);
      });
      html.push('</tbody></table></div>');
      html.push('<p class="nz-note">States are the ground state and every level the evaluators flag as metastable or that lives at least 1 µs.</p>');
    }

    if (nuc.q) {
      const [qb, dqb, sn, dsn, sp, dsp, qa, dqa, qref] = nuc.q;
      const lower = state.idx.get(z - 1, a);
      const qecRow = lower && lower.q && lower.q[0] && Number.isFinite(P.num(lower.q[0]))
        ? `<tr><th>Q(ε)</th><td>${valUnc(String(-P.num(lower.q[0])).replace(/^--/, ''), lower.q[1], 'keV')}</td><td class="nz-dim">minus Q(β⁻) of ${nameHtml(z - 1, a, 0, lower)}</td></tr>` : '';
      html.push(`<h3>Q-values and separation energies</h3>
        <table class="nz-kv"><tbody>
          <tr><th>Q(β⁻)</th><td>${valUnc(qb, dqb, 'keV')}</td><td class="nz-dim">beta-minus decay of the ground state</td></tr>
          ${qecRow}
          <tr><th>Q(α)</th><td>${valUnc(qa, dqa, 'keV')}</td><td class="nz-dim">alpha decay</td></tr>
          <tr><th>S(n)</th><td>${valUnc(sn, dsn, 'keV')}</td><td class="nz-dim">neutron separation energy</td></tr>
          <tr><th>S(p)</th><td>${valUnc(sp, dsp, 'keV')}</td><td class="nz-dim">proton separation energy</td></tr>
        </tbody></table>
        ${qref ? `<p class="nz-note">Source: ${esc(qref)}${/WA\d\d/i.test(qref) ? ' (Atomic Mass Evaluation)' : ''}.</p>` : ''}`);
    }

    if (nuc.ev) {
      const [pub, date, typ, aut, cit, cut] = nuc.ev;
      html.push(`<h3>Evaluation</h3><dl class="nz-facts nz-small">
        ${cit ? `<dt>Published</dt><dd>${esc(cit)}${fmtPub(pub) ? ` <span class="nz-dim">· ${esc(fmtPub(pub))}</span>` : ''}</dd>` : (pub ? `<dt>Published</dt><dd>${esc(fmtPub(pub))}</dd>` : '')}
        ${aut ? `<dt>Evaluators</dt><dd>${esc(aut)}</dd>` : ''}
        ${cut ? `<dt>Literature cut-off</dt><dd>${esc(cut)}</dd>` : ''}
        ${date ? `<dt>In ENSDF since</dt><dd>${esc(fmtDate(date))}${typ ? ` <span class="nz-dim">(${esc({ FUL: 'full evaluation', UPD: 'update', MOD: 'modified', ERR: 'erratum', FMT: 'format change', EXP: 'experimental data' }[typ] || typ)})</span>` : ''}</dd>` : ''}
        <dt>Adopted data</dt><dd>${(nuc.nl || 0).toLocaleString('en')} levels, ${(nuc.ng || 0).toLocaleString('en')} γ rays, from ${(nuc.nd || 0).toLocaleString('en')} data sets</dd>
      </dl>`);
    }
    pane.innerHTML = html.join('');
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
    return `<dt>Energy per decay</dt><dd>${parts.map(([label, v]) => `${label} ${supHtml(INV.numText(v))}`).join(' · ')} MeV${notes.length ? ` <span class="nz-dim">(${notes.join('; ')})</span>` : ''}</dd>`;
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
    const here = C.plainName(z, a, k, state.idx.get(z, a));
    const now = C.plainName(r.z, r.a, r.k, state.idx.get(r.z, r.a));
    const title = up ? `The parents of ${here}, in place of those of ${now}` : `The decay chain from ${here}, in place of the one from ${now}`;
    return `<div class="nz-chainhere"><button type="button" class="nz-btn secondary small" data-on-click="nz:chainHere" title="${esc(C.asciiText(title))}">${up ? 'End the chain here' : 'Start the chain here'}</button></div>`;
  }

  /*
    The states that decay straight to this one, by mode, each with the share
    of its decays that lands here -- the file's own branches, as Daughters
    gives them on the parent. The longest-lived come first, mode by mode:
    they are the parents that matter in the long run (230Th before 226Fr).
    Their own parents are in the chain, set to run up.
  */
  function parentsHtml(z, a, k) {
    const list = C.parentsOf(state.idx, z, a, k).map((p) => ({ ...p, st: state.idx.get(p.z, p.a).s[p.k] }));
    if (!list.length) return '<span class="nz-dim">none: nothing in this database decays to it</span>';
    /* A stable one (136Ce, by a double electron capture never seen) goes last. */
    const life = (p) => (p.st.st ? -2 : p.st.ts > 0 ? p.st.ts : -1);
    list.sort((p, q) => (life(q) - life(p)) || (p.a - q.a) || (p.z - q.z) || (p.k - q.k));
    const byMode = new Map();
    for (const p of list) {
      if (!byMode.has(p.mode)) byMode.set(p.mode, []);
      byMode.get(p.mode).push(p);
    }
    const items = [...byMode].map(([m, ps]) => {
      const parts = ps.map((p) => {
        const pct = p.pct === null ? '?' : C.sharePct(p.pct * p.f, C.isLimit(p.op) ? p.op : '');
        const why = p.inferred ? (m === 'IT' ? ' Assumed: an excited state with no decay given decays by gamma emission.' : ' Inferred from the Q-values; not stated in ENSDF.') : '';
        const title = `${C.plainName(p.z, p.a, p.k, state.idx.get(p.z, p.a))}: ${p.st.st ? 'stable' : `T½ ${C.halfLifeText(p.st)}`}; ${p.pct === null ? 'a share not given' : pct} of its decays come here.${why}`;
        return `${nucLink(p.z, p.a, p.k)} <span class="nz-dim" title="${esc(C.asciiText(title))}">${supHtml(pct)}${p.inferred ? '*' : ''}${p.st.st ? ' (stable)' : ''}</span>`;
      });
      return `<li><span class="nz-mode">${supHtml(C.modeText(m))}</span> ← ${parts.join(', ')}</li>`;
    });
    return `<ul class="nz-modes">${items.join('')}</ul>`;
  }

  /* ---------------------------------------------------------------------
     Values as markup
     --------------------------------------------------------------------- */
  /** A value with its uncertainty the NDS way: 2822.81 <small>21</small>. */
  function valUnc(value, unc, unit) {
    if (!value) return '<span class="nz-dim">—</span>';
    const p = C.valueParts(value, unc);
    const title = C.uncertaintyText(value, unc);
    let u = '';
    if (p.unc) u = `<span class="nz-unc">${esc(p.unc)}</span>`;
    else if (p.plus) u = `<span class="nz-unc nz-asym"><sup>+${esc(p.plus)}</sup><sub>−${esc(p.minus)}</sub></span>`;
    const q = p.q ? `${esc(p.q)} ` : '';
    const note = p.note ? ` <span class="nz-dim">(${esc(p.note)})</span>` : '';
    /* The unit goes before the uncertainty, as the Nuclear Data Sheets set it: 1925.28 d 14. */
    return `<span class="nz-val"${title ? ` title="${esc(title)}${unit ? ' ' + esc(unit) : ''}"` : ''}>${q}${supHtml(p.value)}${unit ? ' ' + esc(unit) : ''}${u ? ' ' + u : ''}</span>${note}`;
  }

  function halfLifeHtml(st) {
    if (!st) return '<span class="nz-dim">—</span>';
    if (st.st) return '<b>stable</b>';
    const p = C.halfLifeParts(st);
    if (p.unknown) return p.value ? esc(p.value) : '<span class="nz-dim">not known</span>';
    const num = String(st.t).trim().split(/\s+/)[0].replace(/^[<>~]/, '');
    let html = valUnc(num, st.dt, p.unit);
    if (p.q && !/^(<|>|≈)/.test(C.valueParts(num, st.dt).q)) html = `${esc(p.q)} ${html}`;
    if (p.doubtful) html += ' <span class="nz-dim" title="The evaluator marks the assignment as uncertain">?</span>';
    const alt = C.halfLifeAlt(st);
    if (alt && !(p.unit === 'y' && /\by$/.test(alt) && !st.w)) html += ` <span class="nz-alt">= ${esc(alt)}</span>`;
    if (st.w) html += ' <span class="nz-dim">(given as a level width)</span>';
    return html;
  }

  function modeStatedHtml(dm) {
    const m = C.modeStated(dm);
    const meaning = C.modeMeaning(dm[0]);
    const val = m.value === '?' ? '<span class="nz-dim">percentage not known</span>'
      : `${m.rel ? esc(m.rel) + ' ' : ''}${supHtml(m.value)} %${m.unc ? ` <span class="nz-unc">${esc(m.unc)}</span>` : ''}`;
    return `<span class="nz-mode"${meaning ? ` title="${esc(meaning)}"` : ''}>${supHtml(m.mode)}</span> ${val}`;
  }

  function fmtPub(pub) {
    const m = /^(\d{2})(NDS|NP)\b(.*)$/i.exec(pub || '');
    if (!m) return pub || '';
    const year = (+m[1] > 50 ? '19' : '20') + m[1];
    return `${m[2].toUpperCase() === 'NDS' ? 'Nuclear Data Sheets' : 'Nuclear Physics A'} (${year})${m[3] ? ' ' + m[3].replace(/^,/, '').trim() : ''}`;
  }

  /* ---------------------------------------------------------------------
     The tabs read from the detail file: levels, radiation, data sets
     --------------------------------------------------------------------- */
  /** The detail file for the selected mass number, from cache or loaded. */
  async function detailFor(a) {
    if (state.details.has(a)) return state.details.get(a);
    const src = state.source;
    const d = await src.detail(a);
    if (state.source === src) state.details.set(a, d);
    return d;
  }

  function withDetail(pane, render) {
    if (!state.sel) { pane.innerHTML = welcomeHtml(); return; }
    const { z, a } = state.sel;
    const cached = state.details.get(a);
    if (cached !== undefined) { render(cached && cached.nuc[z]); return; }
    pane.innerHTML = '<p class="nz-dim">Loading…</p>';
    const want = { ...state.sel };
    detailFor(a).then((d) => {
      if (!state.sel || state.sel.z !== want.z || state.sel.a !== want.a) return;
      render(d && d.nuc[z]);
    }).catch((e) => {
      pane.innerHTML = '<p class="nz-dim">The detailed data could not be loaded.</p>';
      reportFailure('ensdf:detail', e);
    });
  }

  function renderLevels() {
    const pane = $('nzPaneLevels');
    withDetail(pane, (det) => {
      if (!det || !det.lv) { pane.innerHTML = '<p class="nz-dim">No adopted levels for this nuclide.</p>'; return; }
      const { z, a } = state.sel;
      const nuc = state.idx.get(z, a);
      const gam = new Map();
      for (const g of det.gm || []) {
        if (!gam.has(g[0])) gam.set(g[0], []);
        gam.get(g[0]).push(g);
      }
      const rows = det.lv;
      const show = state.levelsAll ? rows.length : Math.min(rows.length, LEVEL_PAGE);
      const html = [`<div class="nz-pane-head"><h3>Adopted levels of ${nameHtml(z, a, 0, nuc)}</h3><span class="nz-pane-tools"><span class="nz-dim">${rows.length.toLocaleString('en')} levels, ${(det.gm || []).length.toLocaleString('en')} γ rays</span>${csvButton('levels', 'every level, and the γ rays leaving each')}</span></div>`];
      html.push('<div class="nz-table-wrap"><table class="nz-table nz-levels"><thead><tr><th>E (keV)</th><th class="text">Jπ</th><th class="text">T½</th></tr></thead><tbody>');
      for (let i = 0; i < show; i++) {
        const [e, de, j, t, dt, ms, q, modes, k] = rows[i];
        const isState = k !== undefined && k !== '' && k >= 0;
        const stateMark = isState ? ` <a class="nz-state-mark" href="#${esc(C.name(z, a, k, nuc).key)}" data-on-click="nz:state" data-k="${k}" title="One of the states on the Nuclide tab">${k === 0 ? 'g.s.' : esc(C.isomerLabel(nuc, k))}</a>` : '';
        const tt = t ? `${supHtml(C.halfLifeText({ t, dt }, true))}` : '';
        const dec = Array.isArray(modes) ? modes.map((m) => modeStatedHtml(m)).join(', ') : '';
        const gs = (gam.get(i) || []).map((g) => {
          const [, ge, gde, ri, dri, mult, , , , , lf] = g;
          const fin = lf !== undefined && lf !== '' && lf >= 0 && rows[lf] ? rows[lf][0] : '?';
          return `<span class="nz-gamma" title="γ ray of ${esc(ge)} keV to the level at ${esc(fin)} keV">γ ${esc(ge)}${gde ? `<span class="nz-unc">${esc(gde)}</span>` : ''}${ri ? ` <span class="nz-dim">(${esc(ri)}${dri ? ' ' + esc(dri) : ''})</span>` : ''}${mult ? ` ${esc(mult)}` : ''} → ${esc(fin)}</span>`;
        });
        html.push(`<tr class="nz-level${isState ? ' nz-isomer-row' : ''}"><td>${esc(e)}${de ? `<span class="nz-unc">${esc(de)}</span>` : ''}${q === '?' ? ' <span class="nz-dim" title="Uncertain level">?</span>' : ''}${stateMark}</td><td class="text">${esc(j || '')}</td><td class="text">${tt}${ms ? ` <span class="nz-dim" title="Metastable flag">${esc(ms)}</span>` : ''}</td></tr>`);
        if (dec || gs.length) html.push(`<tr class="nz-level-out"><td colspan="3" class="text">${dec ? `<div class="nz-level-dec">${dec}</div>` : ''}${gs.join(' ')}</td></tr>`);
      }
      html.push('</tbody></table></div>');
      if (show < rows.length) html.push(`<button type="button" class="nz-btn secondary" data-on-click="nz:levelsAll">Show all ${rows.length.toLocaleString('en')} levels</button>`);
      pane.innerHTML = html.join('');
    });
  }

  function renderRadiation() {
    const pane = $('nzPaneRadiation');
    withDetail(pane, (det) => {
      const { z, a, k } = state.sel;
      const nuc = state.idx.get(z, a);
      const list = ((det && det.rad) || []).filter((r) => r.s === k);
      const title = `<div class="nz-pane-head"><h3>Radiation from the decay of ${nameHtml(z, a, k, nuc)}</h3>
        <span class="nz-pane-tools"><span class="nz-sort">Sort <button type="button" class="${state.radSort === 'energy' ? 'active' : ''}" data-on-click="nz:radSort" data-sort="energy">by energy</button><button type="button" class="${state.radSort === 'intensity' ? 'active' : ''}" data-on-click="nz:radSort" data-sort="intensity">by intensity</button></span>${list.length ? csvButton('radiation', 'every line of every decay data set of this state') : ''}</span></div>`;
      if (!list.length) {
        pane.innerHTML = title + `<p class="nz-dim">${nuc.s[k] && nuc.s[k].st ? 'A stable state does not decay.' : 'This database has no decay data set with this state as its parent.'}</p>`;
        return;
      }
      const html = [title];
      const numOf = (s) => { const v = P.num(s); return Number.isFinite(v) ? v : -1; };
      const sortRows = (rows, iCol) => (state.radSort === 'intensity' ? rows.slice().sort((p, q) => numOf(q[iCol]) - numOf(p[iCol])) : rows);
      const unit = (r) => (r.grel ? 'relative' : '% per decay');
      /* Spontaneous fission is filed fragment by fragment: one data set per
         fission product, each with that fragment's gamma rays. They are
         folded into one group so the rest of the radiation stays in view. */
      const sf = list.filter((r) => r.mode === 'SF');
      const others = list.filter((r) => r.mode !== 'SF');
      let sfOpen = false;
      for (const r of others.concat(sf)) {
        if (r.mode === 'SF' && !sfOpen) {
          sfOpen = true;
          html.push(`<details class="nz-sf"><summary>Spontaneous fission: γ rays of ${sf.length} fission fragment${sf.length > 1 ? 's' : ''}</summary>`);
        }
        const under = state.idx.get(r.under[0], r.under[1]);
        html.push(`<section class="nz-rad"><h4>${supHtml(C.modeText(r.mode))} decay <span class="nz-dim">· data set “${esc(r.dsid)}”, under ${under ? nameHtml(r.under[0], r.under[1], 0, under) : esc(r.under.join(','))}${r.br ? ` · branching ${esc(r.br)}${r.dbr ? ' ' + esc(r.dbr) : ''}` : ''}${r.qp ? ` · Q = ${esc(r.qp)}${r.dqp ? ' ' + esc(r.dqp) : ''} keV` : ''}</span></h4>`);
        const block = (label, head, rows, iCol, cellsOf) => {
          if (!rows || !rows.length) return;
          const sorted = sortRows(rows, iCol);
          const n = state.radAll ? sorted.length : Math.min(sorted.length, LINE_PAGE);
          html.push(`<div class="nz-table-wrap"><table class="nz-table"><caption>${label} <span class="nz-dim">(${rows.length})</span></caption><thead><tr>${head}</tr></thead><tbody>`);
          for (let i = 0; i < n; i++) html.push(`<tr>${cellsOf(sorted[i])}</tr>`);
          html.push('</tbody></table></div>');
          if (n < sorted.length) html.push(`<p class="nz-note">${sorted.length - n} more — <button type="button" class="nz-link" data-on-click="nz:radAll">show all</button></p>`);
        };
        const vu = (v, u) => `${supHtml(C.expText(v || ''))}${u ? `<span class="nz-unc">${esc(u)}</span>` : ''}`;
        block('γ rays', `<th>E<sub>γ</sub> (keV)</th><th>I<sub>γ</sub> (${unit(r)})</th><th class="text">Mult.</th><th>From level (keV)</th>`, r.g, 2,
          (g) => `<td>${vu(g[0], g[1])}</td><td>${vu(g[2], g[3])}</td><td class="text">${esc(g[4] || '')}</td><td>${esc(g[5] || '')}</td>`);
        block('α particles', '<th>E<sub>α</sub> (keV)</th><th>I<sub>α</sub> (% per decay)</th><th>To level (keV)</th><th>HF</th>', r.al, 2,
          (x) => `<td>${vu(x[0], x[1])}</td><td>${vu(x[2], x[3])}</td><td>${esc(x[4] || '')}</td><td>${esc(x[5] || '')}</td>`);
        block('β⁻ branches', '<th>E<sub>max</sub> (keV)</th><th>E<sub>mean</sub> (keV)</th><th>I<sub>β</sub> (% per decay)</th><th>To level (keV)</th><th>log ft</th>', r.b, 3,
          (x) => `<td>${vu(x[0], x[1])}</td><td>${esc(x[2] || '')}</td><td>${vu(x[3], x[4])}</td><td>${esc(x[5] || '')}</td><td>${esc(x[6] || '')}</td>`);
        block('ε and β⁺ branches', '<th>I<sub>β⁺</sub> (%)</th><th>I<sub>ε</sub> (%)</th><th>E<sub>mean</sub>(β⁺) (keV)</th><th>To level (keV)</th><th>log ft</th>', r.ec, 3,
          (x) => `<td>${vu(x[1], x[2])}</td><td>${vu(x[3], x[4])}</td><td>${esc(x[5] || '')}</td><td>${esc(x[6] || '')}</td><td>${esc(x[7] || '')}</td>`);
        block('Particles', '<th class="text">Particle</th><th>E (keV)</th><th>I</th><th>To level (keV)</th>', r.p, 3,
          (x) => `<td class="text">${esc({ N: 'n', P: 'p', A: 'α', D: 'd', T: 't' }[x[0]] || x[0])}</td><td>${vu(x[1], x[2])}</td><td>${vu(x[3], x[4])}</td><td>${esc(x[5] || '')}</td>`);
        if (r.grel) html.push('<p class="nz-note">The data set gives no normalisation for its γ rays, so their intensities are relative.</p>');
        html.push('</section>');
      }
      if (sfOpen) html.push('</details>');
      html.push('<p class="nz-note">Per 100 decays of the parent where the data set’s normalisation allows it. X-rays and conversion electrons are not in ENSDF as records and are not listed.</p>');
      pane.innerHTML = html.join('');
    });
  }

  function renderDatasets() {
    const pane = $('nzPaneDatasets');
    withDetail(pane, (det) => {
      const { z, a } = state.sel;
      const nuc = state.idx.get(z, a);
      if (!det) { pane.innerHTML = '<p class="nz-dim">No data sets.</p>'; return; }
      const kinds = { adopted: 'adopted', decay: 'decay', reaction: 'reaction', comments: 'comments', references: 'references' };
      const html = [`<div class="nz-pane-head"><h3>Data sets for ${nameHtml(z, a, 0, nuc)}</h3><span class="nz-pane-tools"><span class="nz-dim">${det.ds.length}</span>${csvButton('datasets', 'the data sets filed under this nuclide')}</span></div>`];
      html.push('<div class="nz-table-wrap"><table class="nz-table"><thead><tr><th class="text">Kind</th><th class="text">Data set</th><th class="text">References</th><th class="text">Publication</th><th class="text">Entered</th></tr></thead><tbody>');
      for (const [kind, dsid, ref, pub, date] of det.ds) {
        html.push(`<tr><td class="text"><span class="nz-kind nz-kind-${esc(kinds[kind] || 'reaction')}">${esc(kinds[kind] || kind)}</span></td><td class="text">${esc(dsid)}</td><td class="text nz-dim">${esc(ref || '')}</td><td class="text">${esc(pub || '')}</td><td class="text">${esc(fmtDate(date || ''))}</td></tr>`);
      }
      html.push('</tbody></table></div>');
      if (det.hist && det.hist.length) {
        html.push('<h3>History of the adopted data set</h3><ul class="nz-hist">');
        for (const [typ, aut, cit, cut, dat, com] of det.hist) {
          html.push(`<li><b>${esc({ FUL: 'Full evaluation', UPD: 'Update', MOD: 'Modification', ERR: 'Erratum', FMT: 'Format change', EXP: 'Experimental' }[typ] || typ || 'Entry')}</b>${aut ? ` by ${esc(aut)}` : ''}${cit ? `, ${esc(cit)}` : ''}${cut ? `; literature cut-off ${esc(cut)}` : ''}${dat ? `; ${esc(dat)}` : ''}${com ? ` <span class="nz-dim">— ${esc(com)}</span>` : ''}</li>`);
        }
        html.push('</ul>');
      }
      pane.innerHTML = html.join('');
    });
  }

  /* ---------------------------------------------------------------------
     The three tabs saved
     --------------------------------------------------------------------- */
  /* All of what a tab lists, not only the rows it shows before it asks. */
  /* What it saves is its name to a screen reader, and in Help: no tooltip, which a touch screen and a keyboard never see. */
  const csvButton = (what, saves) => `<button type="button" class="nz-btn secondary small" data-on-click="nz:paneCsv" data-what="${what}" aria-label="Save as a CSV file: ${esc(saves)}">CSV</button>`;
  const modesText = (modes) => (Array.isArray(modes) ? modes.map((d) => `${d[0]}${d[1] === '=' ? '=' : ' ' + d[1] + ' '}${d[2]}${d[3] ? ' ' + d[3] : ''}`).join('; ') : '');

  function paneCsv(what) {
    if (!state.sel || !state.idx) return;
    const { z, a, k } = state.sel;
    const nuc = state.idx.get(z, a);
    const all = state.details.get(a);
    const det = all && all.nuc[z];
    if (!det) return;
    let rows = null;
    let who = C.name(z, a, 0, nuc);
    if (what === 'levels' && det.lv) {
      const gam = new Map();
      for (const g of det.gm || []) {
        if (!gam.has(g[0])) gam.set(g[0], []);
        gam.get(g[0]).push(g);
      }
      rows = [['level (keV)', 'unc', 'uncertain', 'J pi', 'half-life', 'unc', 'metastable flag', 'state', 'decay modes',
        'gamma ray (keV)', 'unc', 'relative intensity', 'unc', 'multipolarity', 'mixing ratio', 'unc', 'conversion coefficient', 'total intensity', 'final level (keV)']];
      det.lv.forEach((lv, i) => {
        const [e, de, j, t, dt, ms, q, modes, sk] = lv;
        const isState = sk !== undefined && sk !== '' && sk >= 0;
        rows.push([e, de, q, j, t, dt, ms, isState ? (sk === 0 ? 'ground state' : C.isomerLabel(nuc, sk)) : '', modesText(modes)]);
        /* A γ ray is a row of its own under its level, the level's energy said again. */
        for (const g of gam.get(i) || []) {
          const lf = g[10];
          rows.push([e, '', '', '', '', '', '', '', '', g[1], g[2], g[3], g[4], g[5], g[6], g[7], g[8], g[9], lf !== undefined && lf !== '' && lf >= 0 && det.lv[lf] ? det.lv[lf][0] : '']);
        }
      });
    } else if (what === 'radiation') {
      const list = (det.rad || []).filter((r) => r.s === k);
      if (!list.length) return;
      who = C.name(z, a, k, nuc);
      rows = [['decay', 'data set', 'filed under', 'radiation', 'energy (keV)', 'unc', 'intensity', 'unc', 'intensity is', 'mean energy (keV)',
        'level (keV): a gamma ray leaves it, the others feed it', 'multipolarity', 'log ft', 'hindrance factor']];
      const particle = { N: 'neutron', P: 'proton', A: 'alpha', D: 'deuteron', T: 'triton' };
      for (const r of list) {
        const under = state.idx.get(r.under[0], r.under[1]);
        const lead = [r.mode, r.dsid, under ? C.name(r.under[0], r.under[1], 0, under).text : r.under.join(',')];
        const pct = '% per decay';
        for (const x of r.g || []) rows.push([...lead, 'gamma', x[0], x[1], x[2], x[3], r.grel ? 'relative' : pct, '', x[5], x[4]]);
        for (const x of r.al || []) rows.push([...lead, 'alpha', x[0], x[1], x[2], x[3], pct, '', x[4], '', '', x[5]]);
        for (const x of r.b || []) rows.push([...lead, 'beta-, end point', x[0], x[1], x[3], x[4], pct, x[2], x[5], '', x[6]]);
        for (const x of r.ec || []) {
          if (x[1]) rows.push([...lead, 'beta+, end point', x[0], '', x[1], x[2], pct, x[5], x[6], '', x[7]]);
          if (x[3]) rows.push([...lead, 'electron capture', x[0], '', x[3], x[4], pct, '', x[6], '', x[7]]);
        }
        for (const x of r.p || []) rows.push([...lead, particle[x[0]] || x[0], x[1], x[2], x[3], x[4], '', '', x[5]]);
      }
    } else if (what === 'datasets') {
      rows = [['kind', 'data set', 'references', 'publication', 'entered (YYYYMM)']];
      for (const d of det.ds) rows.push([d[0], d[1], d[2], d[3], d[4]]);
    }
    if (!rows) return;
    const rel = state.source ? state.source.summary.release.id || 'ensdf' : 'ensdf';
    download(`ensdf-${rel}-${who.key}-${what}.csv`, String.fromCharCode(0xFEFF) + rows.map((r) => r.map(cell).join(',')).join('\r\n'), 'text/csv');
  }

  registerActions({
    'nz:paneCsv': (ev, el) => paneCsv(el.dataset.what),
    'nz:tab': (ev, el) => { state.tab = el.dataset.tab; renderPanel(); ui.remember('tab'); saveState(); },
    'nz:state': (ev, el) => { ev.preventDefault(); if (state.sel) ui.select({ z: state.sel.z, a: state.sel.a, k: +el.dataset.k }, { from: 'panel' }); },
    'nz:chainHere': () => { if (state.sel) ui.select(state.sel, { from: 'panel' }); },
    'nz:levelsAll': () => { state.levelsAll = true; renderLevels(); },
    'nz:radSort': (ev, el) => { state.radSort = el.dataset.sort; renderRadiation(); saveState(); },
    'nz:radAll': () => { state.radAll = true; renderRadiation(); },
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    renderPanel,
  });
}(EnsdfUI));
