/* ==========================================================================
   ENSDF.HTML, THE PAGE: THE PANEL

   The panel beside the views: its tabs, and three of them -- the nuclide
   selected (its states, decay, daughters and parents, Q-values and
   evaluation, with how it is cited and where else the nuclide is), its
   adopted levels and its data sets, the last two from the detail file of its
   mass number, each saved as a CSV file by the button in its heading. The
   Radiation tab is ensdf-ui-radiation.js and the Inventory tab
   ensdf-ui-inventory.js; the About tab is the page's own. The map of the
   page's files is in ensdf-ui-core.js.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // ensdf-ui-core.js
    $, esc, state, saveState, nameHtml, nucLink, supHtml, statedModes, ownBranches, assumedBranches, fmtDate, download, cell,
  } = ui;

  const C = KVOT_ENSDF_CORE;
  const DOM = KVOT_ENSDF_DOM;
  const SCH = KVOT_ENSDF_SCHEME;
  const CITE = KVOT_ENSDF_CITE;
  const SELECT = KVOT_ENSDF_SELECT;
  const INV = KVOT_ENSDF_INVENTORY;
  const P = KVOT_ENSDF;
  const NNDC = 'https://www.nndc.bnl.gov/';
  /* How many levels the Levels tab lists before it asks. */
  const LEVEL_PAGE = 150;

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
    else if (state.tab === 'radiation') ui.renderRadiation();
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
        const label = i === 0 ? 'ground state' : `${esc(C.isomerLabel(nuc, i))} · ${esc(DOM.energyText(s.e))} keV`;
        html.push(`<button type="button" role="tab" class="${i === k ? 'active' : ''}" aria-selected="${i === k}" data-on-click="nz:state" data-k="${i}">${label}<span>${supHtml(s.st ? 'stable' : C.halfLifeText(s))}</span></button>`);
      });
      html.push('</div>');
    }
    html.push('<dl class="nz-facts">');
    html.push(`<dt>Half-life</dt><dd>${halfLifeHtml(st)}</dd>`);
    /* Decays a second in a gram: the mass number stands for the molar mass, as on the Inventory tab. */
    if (!st.st && st.ts > 0) html.push(`<dt>Specific activity</dt><dd>${supHtml(INV.numText(((Math.LN2 / st.ts) * C.AVOGADRO) / a))} Bq/g</dd>`);
    if (k > 0) html.push(`<dt>Level energy</dt><dd>${valUnc(DOM.energyText(st.e, st.de), st.de, 'keV')}</dd>`);
    html.push(`<dt>Spin and parity</dt><dd>${st.j ? esc(st.j) : '<span class="nz-dim">not assigned</span>'}</dd>`);
    /* What the adopted level states, then what it does not: the way, its share, and in a few words where it is from. */
    const modes = (st.dm || []).map((dm) => `<li>${modeStatedHtml(dm)}</li>`);
    const further = (b, title, text) => modes.push(`<li><span class="nz-mode">${supHtml(C.modeText(b[0]))}</span> ${supHtml(C.sharePct(b[1], b[4]))} <span class="nz-inferred" title="${title}">${text}</span></li>`);
    for (const b of ownBranches(st)) further(b, 'The adopted level gives no share for this mode. This is what the state’s own decay data set says.', 'by its decay data set');
    for (const b of assumedBranches(st)) {
      if (b[0] === 'IT') further(b, 'ENSDF gives no decay mode for this excited state. One with none decays by gamma emission, which is how ENSDF means it.', 'assumed: an excited state with no decay given decays by gamma emission');
      else further(b, 'ENSDF gives no percentage for this mode. It is taken from the Q-values: this is the only beta or electron-capture branch that is energetically open.', 'inferred from the Q-values; not stated in ENSDF');
    }
    if (modes.length) {
      html.push(`<dt>Decay</dt><dd><ul class="nz-modes">${modes.join('')}</ul></dd>`);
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
    if (st.mu) html.push(`<dt>Magnetic moment</dt><dd>${momentHtml(st.mu, 'μ<sub>N</sub>')}</dd>`);
    if (st.qm) html.push(`<dt>Quadrupole moment</dt><dd>${momentHtml(st.qm, 'b')}</dd>`);
    html.push('</dl>');

    if (nuc.s.length > 1) {
      html.push('<h3>States</h3><div class="nz-table-wrap"><table class="nz-table"><thead><tr><th class="text">State</th><th>E (keV)</th><th class="text">Jπ</th><th class="text">T½</th><th class="text">Decay</th></tr></thead><tbody>');
      nuc.s.forEach((s, i) => {
        const modes = statedModes(s).join(', ');
        html.push(`<tr class="${i === k ? 'current' : ''}"><td class="text"><a href="#${esc(C.name(z, a, i, nuc).key)}" data-on-click="nz:state" data-k="${i}">${nameHtml(z, a, i, nuc)}</a></td><td>${esc(DOM.energyText(s.e))}</td><td class="text">${esc(s.j || '')}</td><td class="text">${supHtml(C.halfLifeText(s, true))}</td><td class="text">${supHtml(modes || (s.st ? '' : i > 0 ? 'IT' : ''))}</td></tr>`);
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
        ${cit || pub ? `<dt>Published</dt><dd>${cit === 'ENSDF' || (!cit && pub === 'ENSDF') ? 'in ENSDF only' : esc(cit || pubText(pub))}</dd>` : ''}
        ${aut ? `<dt>Evaluators</dt><dd>${esc(aut)}</dd>` : ''}
        ${cut ? `<dt>Literature cut-off</dt><dd>${esc(cut)}</dd>` : ''}
        ${date ? `<dt>In ENSDF since</dt><dd>${esc(fmtDate(date))}${typ ? ` <span class="nz-dim">(${esc({ FUL: 'full evaluation', UPD: 'update', MOD: 'modified', ERR: 'erratum', FMT: 'format change', EXP: 'experimental data' }[typ] || typ)})</span>` : ''}</dd>` : ''}
        <dt>Adopted data</dt><dd>${(nuc.nl || 0).toLocaleString('en')} levels, ${(nuc.ng || 0).toLocaleString('en')} γ rays, from ${(nuc.nd || 0).toLocaleString('en')} data sets</dd>
        ${citeHtml(aut, cit)}
      </dl>`);
    }
    html.push(elsewhereHtml(z, a, k, nuc, st));
    pane.innerHTML = html.join('');
  }

  /*
    How the data are cited, as NNDC asks (ensdf-cite.js): the evaluation, and
    the release for more nuclides than ten or for an evaluation never printed.
  */
  function citeHtml(authors, cit) {
    const one = CITE.evaluation({ authors, cit }), all = CITE.database(state.source.summary.release);
    const copy = (text, what) => `<button type="button" class="nz-link nz-copy" data-on-click="nz:copy" data-text="${esc(text)}" aria-label="Copy: ${what}">Copy</button>`;
    return `<dt>To cite</dt><dd class="nz-cite">${one ? `${esc(one)} ${copy(one, 'how the evaluation is cited')}<div class="nz-cite-all"><span class="nz-dim">For the data of more than ten nuclides:</span> ` : '<div>'}${esc(all)} ${copy(all, 'how the database is cited')}</div></dd>`;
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
    return `<span class="nz-val"${title ? ` title="${esc(title)}${unit ? ' ' + esc(unit) : ''}"` : ''}>${q}${supHtml(p.value.replace(/^-/, '−'))}${unit ? ' ' + esc(unit) : ''}${u ? ' ' + u : ''}</span>${note}`;
  }

  /** The same in a cell of a table, close up: "≈ 0.5", "< 2×10⁻⁵", "1332.492 4", "1200 syst."; nothing for none. */
  function tableValue(value, unc) {
    if (!value) return '';
    const p = C.valueParts(value, unc);
    const u = p.unc ? `<span class="nz-unc">${esc(p.unc)}</span>` : p.plus ? `<span class="nz-unc nz-asym"><sup>+${esc(p.plus)}</sup><sub>−${esc(p.minus)}</sub></span>` : '';
    return `${p.q ? `${esc(p.q)} ` : ''}${supHtml(p.value.replace(/^-/, '−'))}${u}${p.note ? ` <span class="nz-dim">${p.note === 'calculated' ? 'calc.' : 'syst.'}</span>` : ''}`;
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
    const p = C.valueParts(m[3], m[4]);
    const sign = { LT: '< ', GT: '> ', LE: '≤ ', GE: '≥ ', AP: '≈ ' }[(m[1] || '').toUpperCase()] || (m[1] ? `${m[1]} ` : '');
    const u = p.unc ? ` <span class="nz-unc">${esc(p.unc)}</span>` : p.plus ? ` <span class="nz-unc nz-asym"><sup>+${esc(p.plus)}</sup><sub>−${esc(p.minus)}</sub></span>` : '';
    return `${esc(sign)}${esc((m[2] || '').replace('-', '−'))}${supHtml(p.value)} ${unit}${u}`;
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
  const notLoadedHtml = () => '<p class="nz-dim">The detailed data could not be loaded.</p><p><button type="button" class="nz-btn secondary small" data-on-click="nz:paneAgain">Try again</button></p>';

  function withDetail(pane, render) {
    if (!state.sel) { pane.innerHTML = welcomeHtml(); return; }
    const { z, a } = state.sel;
    const cached = state.details.get(a);
    if (cached !== undefined) { render(cached && cached.nuc[z]); return; }
    pane.innerHTML = '<p class="nz-dim">Loading…</p>';
    const still = () => !!state.sel && state.sel.z === z && state.sel.a === a;
    detailFor(a).then((d) => { if (still()) render(d && d.nuc[z]); }).catch((e) => {
      if (still()) pane.innerHTML = notLoadedHtml();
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
          const fin = lf !== undefined && lf !== '' && lf >= 0 && rows[lf] ? DOM.energyText(rows[lf][0]) : '?';
          return `<span class="nz-gamma" title="γ ray of ${esc(DOM.energyText(ge))} keV to the level at ${esc(fin)} keV">γ ${tableValue(DOM.energyText(ge, gde), gde)}${ri ? ` <span class="nz-dim">(${tableValue(ri, dri)})</span>` : ''}${mult ? ` ${esc(mult)}` : ''} → ${esc(fin)}</span>`;
        });
        html.push(`<tr class="nz-level${isState ? ' nz-isomer-row' : ''}"><td>${tableValue(DOM.energyText(e, de), de)}${q === '?' ? ' <span class="nz-dim" title="Uncertain level">?</span>' : ''}${stateMark}</td><td class="text">${esc(j || '')}</td><td class="text">${tt}${ms ? ` <span class="nz-dim" title="Metastable flag">${esc(ms)}</span>` : ''}</td></tr>`);
        if (dec || gs.length) html.push(`<tr class="nz-level-out"><td colspan="3" class="text">${dec ? `<div class="nz-level-dec">${dec}</div>` : ''}${gs.join(' ')}</td></tr>`);
      }
      html.push('</tbody></table></div>');
      if (show < rows.length) html.push(`<button type="button" class="nz-btn secondary" data-on-click="nz:levelsAll">Show all ${rows.length.toLocaleString('en')} levels</button>`);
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
      /* Three columns, two lines to a row: beside the chart the panel is no wider than that. */
      html.push('<div class="nz-table-wrap"><table class="nz-table nz-sets"><thead><tr><th class="text">Kind</th><th class="text">Data set, references</th><th class="text">Published, entered</th></tr></thead><tbody>');
      let drawn = false, referred = false;
      for (const [kind, dsid, ref, pub, date] of det.ds) {
        const from = kind === 'decay' && !/\bSF DECAY/.test(dsid) ? decaysFrom(dsid) : null;
        const keys = String(ref || '').split(',').map((r) => r.trim()).filter(Boolean).map(refHtml);
        drawn = drawn || !!from;
        referred = referred || keys.length > 0;
        html.push(`<tr><td class="text"><span class="nz-kind nz-kind-${esc(kinds[kind] || 'reaction')}">${esc(kinds[kind] || kind)}</span></td>`
          + `<td class="text">${from ? `<button type="button" class="nz-link" data-on-click="nz:setGo" data-z="${from.z}" data-a="${from.a}" data-dsid="${esc(dsid)}">${esc(dsid)}</button>` : esc(dsid)}${keys.length ? `<div class="nz-sub">${keys.join(', ')}</div>` : ''}</td>`
          + `<td class="text">${esc(pubText(pub)) || '—'}${date ? `<div class="nz-sub">${esc(fmtDate(date))}</div>` : ''}</td></tr>`);
      }
      html.push('</tbody></table></div>');
      const says = [drawn ? 'A decay data set opens the decay it is of, drawn level by level.' : '', referred ? 'A reference opens in NNDC’s Nuclear Science References.' : ''].filter(Boolean);
      if (says.length) html.push(`<p class="nz-note">${says.join(' ')}</p>`);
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
     The tabs saved
     --------------------------------------------------------------------- */
  /* All of what a tab lists, not only the rows it shows before it asks. */
  /* What it saves is its name to a screen reader, and in Help: no tooltip, which a touch screen and a keyboard never see. */
  const csvButton = (what, saves) => `<button type="button" class="nz-btn secondary small" data-on-click="nz:paneCsv" data-what="${what}" aria-label="Save as a CSV file: ${esc(saves)}">CSV</button>`;
  const modesText = (modes) => (Array.isArray(modes) ? modes.map((d) => `${d[0]}${d[1] === '=' ? '=' : ' ' + d[1] + ' '}${d[2]}${d[3] ? ' ' + d[3] : ''}`).join('; ') : '');

  function paneCsv(what) {
    if (what === 'radiation') { ui.radiationCsv(); return; }
    if (!state.sel || !state.idx) return;
    const { z, a } = state.sel;
    const nuc = state.idx.get(z, a);
    const all = state.details.get(a);
    const det = all && all.nuc[z];
    if (!det) return;
    let rows = null;
    const who = C.name(z, a, 0, nuc);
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
    } else if (what === 'datasets') {
      rows = [['kind', 'data set', 'references', 'publication', 'entered (YYYYMM)']];
      for (const d of det.ds) rows.push([d[0], d[1], d[2], d[3], d[4]]);
    }
    if (!rows) return;
    const rel = state.source ? state.source.summary.release.id || 'ensdf' : 'ensdf';
    download(`ensdf-${rel}-${who.key}-${what}.csv`, String.fromCharCode(0xFEFF) + rows.map((r) => r.map(cell).join(',')).join('\r\n'), 'text/csv');
  }

  /* What is said of a state that no data set gives the radiation of; others: those that concern it all the same (othersOf() in ensdf-scheme.js). */
  function noRadiation({ z, a, k }, others) {
    const nuc = state.idx.get(z, a), st = nuc.s[k], who = nameHtml(z, a, k, nuc);
    if (st && st.st) return 'A stable state does not decay.';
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
  function copyText(el) {
    let done;
    try { done = navigator.clipboard.writeText(el.dataset.text); } catch (e) { done = Promise.reject(e); }
    done.then(() => {
      el.textContent = 'Copied';
      setTimeout(() => { el.textContent = 'Copy'; }, 2000);
    }, () => notifyUser('The browser would not copy it: select the text instead.'));
  }

  registerActions({
    'nz:setGo': (ev, el) => showSet(el.dataset),
    'nz:copy': (ev, el) => copyText(el),
    'nz:paneAgain': () => renderPanel(),
    'nz:paneCsv': (ev, el) => paneCsv(el.dataset.what),
    'nz:tab': (ev, el) => { state.tab = el.dataset.tab; renderPanel(); ui.remember('tab'); saveState(); },
    'nz:state': (ev, el) => { ev.preventDefault(); if (state.sel) ui.select({ z: state.sel.z, a: state.sel.a, k: +el.dataset.k }, { from: 'panel' }); },
    'nz:chainHere': () => { if (state.sel) ui.select(state.sel, { from: 'panel' }); },
    'nz:levelsAll': () => { state.levelsAll = true; renderLevels(); },
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    renderPanel, loadDetail, detailFor, notLoadedHtml, welcomeHtml, noRadiation, valUnc, tableValue, csvButton,
  });
}(EnsdfUI));
