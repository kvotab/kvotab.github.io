/* ==========================================================================
   ENSDF.HTML, THE PAGE: THE DECAY SCHEME VIEW

   How the state selected decays, level by level: its decay data sets put
   together (ensdf-scheme.js) and drawn (ensdf-scheme-svg.js), which of them
   and how many of their gamma rays, the ray or level pointed at with what
   comes in one decay with it, and the drawing saved. The map of the page's
   files is in ensdf-ui-core.js.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // ensdf-ui-core.js
    $, esc, state, saveState, nucLink, supHtml, showTip, hideTip, download, savePng,
    // ensdf-ui-zoom.js
    backdrop, drawingZoom,
    // ensdf-ui-panel.js
    detailFor,
  } = ui;

  const C = KVOT_ENSDF_CORE;
  const P = KVOT_ENSDF;
  const DOM = KVOT_ENSDF_DOM;
  const SCH = KVOT_ENSDF_SCHEME;
  const DRAW = KVOT_ENSDF_SCHEME_SVG;

  /* How many gamma rays a drawing takes by itself: of one decay, of each of two, and in a narrow view. */
  const MOST = { one: 28, two: 16, narrow: 14 };
  const MIN = [['', 'the strongest'], ['0', 'all'], ['0.01', '≥ 0.01 %'], ['0.1', '≥ 0.1 %'], ['1', '≥ 1 %'], ['10', '≥ 10 %']];

  const svg = $('nzSchemeSvg');
  const scroll = document.querySelector('.nz-schemeview .nz-chain-scroll');
  const zoom = drawingZoom({ view: 'scheme', pane: document.querySelector('.nz-schemeview'), scroll, svg });

  let job = 0;
  let on = { of: '', list: [], bare: '' };   // which of the state's decays are drawn: places in its list of them; and the data set asked for, where it is not among them
  let decays = [];                 // {rad, mode, pct, side, q, z, a, nuc, scheme}, as decaysOf() orders them
  let fission = false;             // whether the state has data sets of its spontaneous fission, which are not among them
  let before = [];                 // for a state with none of its own, those that decay to it and whose scheme has its levels
  let drawn = null;                // what render() gave: {width, height, mark}
  let blocks = [];                 // the decays in the drawing
  let pinned = null;               // a ray or a level kept picked out by a click
  let wanted = null;               // a decay asked for from another part of the page: {of: the state's, dsid}

  const NBSP = String.fromCharCode(0xA0);
  const plural = (n, one, many) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;
  const keyOf = (s) => `${s.z},${s.a},${s.k}`;
  const nameHere = (z, a, k) => supHtml(C.plainName(z, a, k, state.idx.get(z, a)));
  /* The data set asked for and not there: the parent has those that list radiation and are of one of its states by itself. */
  const bareText = () => `The data set ${esc(on.bare)} is not drawn: it lists no radiation, or none that could be tied to one of the states listed here.`;

  /* The side of its parent a daughter stands on: up in charge to the right, down to the left; the parent's own levels under itself. */
  function sideOf(rad, z, a) {
    const [dz, da] = rad.under;
    return dz === z && da === a ? 'own' : dz < z ? 'left' : 'right';
  }

  /**
   * The state's decays with their daughters' levels, from the details of its
   * mass number and theirs; whether it has data sets of its fission; and for a
   * state with no decays, those that lead to it.
   */
  async function read(sel) {
    const nuc = state.idx.get(sel.z, sel.a);
    const own = await detailFor(sel.a);
    const det = own && own.nuc[sel.z];
    const list = SCH.decaysOf(det, sel.k, nuc.s[sel.k]);
    const masses = [...new Set(list.map((d) => d.rad.under[1]))];
    const kin = new Map(await Promise.all(masses.map(async (m) => [m, await detailFor(m)])));
    const above = sel.k > 0 ? P.num(nuc.s[sel.k].e) : 0;
    return {
      fission: ((det && det.rad) || []).some((r) => r.s === sel.k && r.mode === 'SF'),
      before: list.length ? [] : await leadingTo(sel),
      list: list.map(({ rad, mode, pct }) => {
        const [z, a] = rad.under;
        const d = kin.get(a);
        const side = sideOf(rad, sel.z, sel.a);
        return { rad, mode, pct, side, q: side === 'own' ? NaN : P.num(rad.qp || '') + above, z, a, nuc: state.idx.get(z, a), scheme: SCH.scheme(rad, d && d.nuc[z]) };
      }),
    };
  }

  /* The states that decay to one and have a data set of it, whose scheme so has its levels: the longest lived first.
     One whose file does not arrive is left out: it is not what was asked for. */
  async function leadingTo({ z, a, k }) {
    const st = (p) => state.idx.get(p.z, p.a).s[p.k];
    const life = (p) => (st(p).st ? Infinity : st(p).ts || 0);
    const all = [...new Map(C.parentsOf(state.idx, z, a, k).map((p) => [keyOf(p), p])).values()];
    const files = new Map(await Promise.all([...new Set(all.map((p) => p.a))].map(async (m) => [m, await detailFor(m).catch(() => null)])));
    const leads = (p) => { const d = files.get(p.a); return SCH.decaysOf(d && d.nuc[p.z], p.k, st(p)).some((x) => x.rad.under[0] === z && x.rad.under[1] === a); };
    return all.filter(leads).sort((p, q) => life(q) - life(p));
  }

  /* One decay with the rays and levels the drawing takes of it. */
  function blockOf(d, most) {
    const top = d.side === 'own' ? d.scheme.levels.findIndex((l) => l.k === state.sel.k) : -1;
    return { ...d, view: SCH.shown(d.scheme, { min: state.scheme.min === null ? null : state.scheme.min, most, top: top >= 0 ? top : undefined }) };
  }

  function blocksOf(list, room) {
    const most = room < 560 ? MOST.narrow : list.length > 1 ? MOST.two : MOST.one;
    return list.map((i) => blockOf(decays[i], most));
  }

  /* What is drawn before the reader chooses: the largest decay, and with it
     the largest to the other side where the two have room beside each other. */
  function first(room) {
    const other = decays.findIndex((d, i) => i > 0 && d.side !== 'own' && decays[0].side !== 'own' && d.side !== decays[0].side && d.pct >= 0.1);
    return other > 0 && DRAW.widthOf(blocksOf([0, other], room)) <= room * 1.1 ? [0, other] : [0];
  }

  /* The view drawn: nothing while another is open. */
  async function renderScheme() {
    if (state.view !== 'scheme') return;
    const my = ++job;
    hideTip();
    if (!state.sel || !state.idx) {
      empty('<h2>How does it decay?</h2><p>Choose a nuclide on the chart, or type its name in the search field, and its decay is drawn here: the levels it lands on and the γ rays between them.</p>');
      return;
    }
    const sel = { ...state.sel };
    const src = state.source;
    let got;
    try {
      got = await read(sel);
    } catch (e) {
      if (my === job) empty('<p>The detailed data could not be loaded.</p><p><button type="button" class="nz-btn secondary" data-on-click="nz:schemeAgain">Try again</button></p>');
      reportFailure('ensdf:scheme', e);
      return;
    }
    if (my !== job || state.view !== 'scheme') return;
    decays = got.list;
    fission = got.fission;
    before = got.before;
    const here = `${src.key}|${keyOf(sel)}`;
    const set = wanted && wanted.of === here ? wanted.dsid : '';
    wanted = null;
    /* The places kept are places in this very list: a file opened again may have another. */
    const of = [here, ...decays.map((d) => d.rad.dsid)].join('|');
    const asked = decays.findIndex((d) => d.rad.dsid === set);
    const room = scroll.clientWidth - 24;
    if (asked >= 0) on = { of, list: [asked], bare: '' };
    else if (set || on.of !== of) on = { of, list: decays.length ? first(room) : [], bare: set };
    if (decays.length) draw(sel, room);
    else nothing(sel);
  }

  /** One decay of a state drawn, by its data set: the Data sets tab of the daughter lists it. */
  function showDecay(s, dsid) {
    wanted = { of: `${state.source.key}|${keyOf(s)}`, dsid };
    const now = state.view;
    ui.select(s, { from: 'panel' });
    if (now !== 'scheme') ui.setView('scheme');
  }

  function draw(sel, room) {
    blocks = blocksOf(on.list, room);
    /* The left daughter first, as they stand. */
    blocks.sort((p, q) => (p.side === 'left' ? -1 : 0) - (q.side === 'left' ? -1 : 0));
    pinned = null;
    tools(true);
    drawDecays();
    const nuc = state.idx.get(sel.z, sel.a);
    drawn = DRAW.render(svg, { ...sel, nuc }, blocks, {
      bg: backdrop(svg.parentElement),
      caption: caption(sel, nuc),
      onPick: (s) => { if (state.idx.get(s.z, s.a)) ui.select(s, { from: 'panel' }); },
      onPoint: (what, ev) => {
        if (what) { drawn.mark(what); showTip(what.ray !== undefined ? rayTip(what) : levelTip(what), ev.clientX, ev.clientY); } else { drawn.mark(pinned); hideTip(); }
      },
      onPress: (what, ev) => {
        const same = what && pinned && what.block === pinned.block && what.ray === pinned.ray && what.level === pinned.level;
        pinned = same ? null : what;
        drawn.mark(pinned);
        /* A finger does not point: its tap says what the ray or the level is. */
        if (pinned) showTip(pinned.ray !== undefined ? rayTip(pinned) : levelTip(pinned), ev.clientX, ev.clientY); else hideTip();
      },
    });
    svg.setAttribute('aria-label', C.asciiText(`Decay scheme of ${C.plainName(sel.z, sel.a, sel.k, nuc)}: ${blocks.map((b) => `${C.modeText(b.mode)} to ${plural(b.view.levels.length, 'level', 'levels')} of ${C.plainName(b.z, b.a, 0, b.nuc)}, ${plural(b.view.rays.length, 'gamma ray', 'gamma rays')} drawn`).join('; ')}`));
    zoom.fit(drawn, [state.source.key, keyOf(sel), on.list.join('+'), state.scheme.min].join('|'));
    $('nzSchemeNote').innerHTML = `<ul>${notes(nuc).map((n) => `<li>${n}</li>`).join('')}</ul>`;
  }

  /* What the bar offers, while there is a drawing. */
  function tools(any) {
    $('nzSchemeEmpty').hidden = any;
    svg.parentElement.hidden = !any;
    for (const id of ['nzSchemeSet', 'nzSchemeTools']) $(id).hidden = !any;
    if (!any) $('nzSchemeDecays').innerHTML = '';
  }

  function empty(html) {
    drawn = null;
    decays = [];
    blocks = [];
    pinned = null;
    svg.replaceChildren();
    $('nzSchemeNote').innerHTML = '';
    tools(false);
    $('nzSchemeEmpty').innerHTML = html;
  }

  /* A state with no decay to draw: why, and for a daughter the decays whose schemes have its levels. */
  function nothing({ z, a, k }) {
    const nuc = state.idx.get(z, a), st = nuc.s[k];
    const who = nameHere(z, a, k);
    const html = [], also = on.bare ? ` ${bareText()}` : '';
    if (st && st.st) html.push(`<h2>${who} is stable</h2><p>There is no decay to draw.${also}</p>`);
    else {
      html.push(`<h2>No scheme of the decay of ${who}</h2><p>${fission
        ? `This database gives only its spontaneous fission, fragment by fragment: the Radiation tab has the γ rays of each.${also}`
        : on.bare ? bareText() : 'None of this database’s decay data sets gives radiation that could be tied to this state alone.'}</p>`);
    }
    if (before.length) html.push(`<p>${before.length === 1 ? 'The decay that leads to it, with its levels and γ rays, is that of' : 'The decays that lead to it, with its levels and γ rays, are those of'} ${before.map((p) => nucLink(p.z, p.a, p.k)).join(', ')}.</p>`);
    empty(html.join(''));
  }

  /* The state's decays, on the bar: names to read, and where there are several, to press. */
  function drawDecays() {
    const box = $('nzSchemeDecays');
    const same = (d, i) => decays.filter((x, j) => j < i && x.mode === d.mode && x.z === d.z && x.a === d.a).length;
    const label = (d, i) => {
      const twice = decays.some((x, j) => j !== i && x.mode === d.mode && x.z === d.z && x.a === d.a);
      return `<b>${supHtml(C.modeText(d.mode))}</b>${d.side === 'own' ? '' : ` → ${supHtml(C.plainName(d.z, d.a, 0, d.nuc))}`}${Number.isFinite(d.pct) ? ` ${supHtml(C.pctText(d.pct))}` : ''}${twice ? ` (${same(d, i) + 1})` : ''}`;
    };
    if (decays.length === 1) { box.innerHTML = `<span class="nz-decay">${label(decays[0], 0)}</span>`; return; }
    box.innerHTML = decays.map((d, i) => `<button type="button" class="nz-decay" data-on-click="nz:schemeDecay" data-i="${i}" aria-pressed="${on.list.includes(i)}">${label(d, i)}</button>`).join('');
  }

  /* A decay pressed: drawn too, in place of one on the same side; pressed again it goes, unless it is the only one. */
  function pickDecay(i) {
    const d = decays[i];
    if (!d) return;
    on.bare = '';
    if (on.list.includes(i)) {
      if (on.list.length > 1) on.list = on.list.filter((j) => j !== i);
    } else {
      on.list = d.side === 'own' ? [i] : on.list.filter((j) => decays[j].side !== d.side && decays[j].side !== 'own').concat(i);
    }
    draw(state.sel, scroll.clientWidth - 24);
    /* The buttons are drawn again: the keyboard stays on the one pressed. */
    const again = $('nzSchemeDecays').querySelector(`[data-i="${i}"]`);
    if (again) again.focus();
  }

  /* Said in the drawing itself, so that a saved one says it too. */
  function caption(sel, nuc) {
    const per = blocks.some((b) => b.scheme.relative) ? 'relative γ-ray intensities' : `γ rays per 100 decays of ${C.plainName(sel.z, sel.a, sel.k, nuc)}`;
    return [`Energies in keV, ${per}. Levels are not to scale.`, `${state.source.label}: ${blocks.map((b) => b.rad.dsid).join('; ')}`];
  }

  /* Under the drawing: how much of the decay is in it, and what is not. */
  function notes(nuc) {
    const out = on.bare ? [bareText()] : [];
    const count = (n) => n.toLocaleString('en');
    for (const b of blocks) {
      const s = b.scheme, v = b.view;
      const who = blocks.length > 1 ? `<b>${supHtml(C.modeText(b.mode))}</b>: ` : '';
      const all = s.rays.length, some = v.rays.length;
      if (!all) out.push(`${who}No γ ray is placed in the scheme.`);
      else if (some === all) out.push(`${who}${all === 1 ? 'The only γ ray placed in the scheme is' : `${all === 2 ? 'Both' : `All ${count(all)}`} γ rays placed in the scheme are`} drawn.`);
      else out.push(`${who}${count(some)} of ${count(all)} γ rays and ${count(v.levels.length)} of ${count(s.levels.length)} levels are drawn: the γ rays of ${s.relative ? `a relative intensity of ${v.min}` : supHtml(`${C.pctText(v.min).replace(' ', NBSP)} of the decays`)} or more, and from every level at least the strongest.`);
      const more = [];
      if (s.loose.length) more.push(`${plural(s.loose.length, 'γ ray', 'γ rays')} the data set does not place`);
      if (s.lost) more.push(`${plural(s.lost, 'γ ray', 'γ rays')} whose final level the energy does not settle`);
      if (more.length) out.push(`${who}Not in the scheme: ${more.join(', and ')}. The Radiation tab lists them all.`);
      if (s.relative) out.push(`${who}The data set gives no normalisation for its γ rays, so their intensities are relative.`);
    }
    if (blocks.some((b) => b.view.rays.length > 1)) out.push('A thick arrow is a γ ray of at least a tenth of the strongest, a thin one of less than a hundredth; a dashed one has no intensity in the file.');
    if (fission) out.push('Its spontaneous fission is not drawn: ENSDF files that fragment by fragment, and the Radiation tab has the γ rays of each.');
    else if ((nuc.s[state.sel.k].br || []).some((b) => b[0] === 'SF')) out.push('Its spontaneous fission is not drawn.');
    return out;
  }

  /* ---------------------------------------------------------------------
     The hover card
     --------------------------------------------------------------------- */
  function card(head) {
    const box = document.createElement('div');
    const h = document.createElement('div');
    h.className = 'nz-tip-head';
    h.appendChild(DOM.supNodes(head));
    box.appendChild(h);
    return { box, line: (text, dim) => { const d = document.createElement('div'); if (dim) d.className = 'nz-tip-dim'; d.appendChild(DOM.supNodes(text)); box.appendChild(d); } };
  }
  const withUnc = (v, u) => { const p = C.valueParts(v, u); return `${p.q ? `${p.q} ` : ''}${p.value}${p.unc ? ` ${p.unc}` : p.plus ? ` +${p.plus}−${p.minus}` : ''}`; };
  const levelText = (l) => `${DOM.energyText(l.text)}${l.j ? ` (${l.j})` : ''}`;

  function rayTip(what) {
    const s = blocks[what.block].scheme;
    const r = s.rays[what.ray];
    const [e, de, i, di, mult] = r.row;
    const { box, line } = card(`γ ${withUnc(DOM.energyText(e, de), de)} keV`);
    line(i ? `${withUnc(i, di)} ${s.relative ? '(relative intensity)' : 'per 100 decays'}` : 'no intensity in the file');
    if (mult) line(mult);
    line(`from the level at ${levelText(s.levels[r.from])} to ${levelText(s.levels[r.to])}`);
    const c = SCH.cascade(s, what.ray);
    const with_ = [...c.before, ...c.after].sort((p, q) => (s.rays[q].i || 0) - (s.rays[p].i || 0));
    line(with_.length ? `in one decay with ${with_.slice(0, 5).map((j) => DOM.energyText(s.rays[j].row[0])).join(', ')}${with_.length > 5 ? ` and ${with_.length - 5} more` : ''}` : 'no other γ ray comes in one decay with it', true);
    return box;
  }

  function levelTip(what) {
    const b = blocks[what.block], s = b.scheme;
    const l = s.levels[what.level];
    const st = l.k >= 0 && b.nuc ? b.nuc.s[l.k] : null;
    const { box, line } = card(l.k >= 0 && b.nuc ? `${C.plainName(b.z, b.a, l.k, b.nuc)} ${l.k ? `· ${DOM.energyText(l.text)} keV` : '· ground state'}` : `Level at ${DOM.energyText(l.text)} keV`);
    const life = st ? (st.st ? 'stable' : `T½ ${C.halfLifeText(st, true)}`) : l.t ? `T½ ${C.halfLifeText({ t: l.t, dt: l.dt }, true)}` : '';
    if (l.j || life) line([l.j ? `Jπ ${l.j}` : '', life].filter(Boolean).join(' · '));
    for (const i of l.feeds.slice(0, 3)) {
      const f = s.feeds[i], x = f.row;
      if (f.kind === 'b') line(`β⁻ ${withUnc(x[3], x[4]) || '?'} %${x[2] ? `, mean energy ${x[2]} keV` : ''}${x[6] ? `, log ft ${x[6]}` : ''}`);
      else if (f.kind === 'ec') line(`${[x[1] ? `β⁺ ${withUnc(x[1], x[2])} %` : '', x[3] ? `ε ${withUnc(x[3], x[4])} %` : ''].filter(Boolean).join(', ') || 'ε ?'}${x[7] ? `, log ft ${x[7]}` : ''}`);
      else if (f.kind === 'a') line(`α ${withUnc(x[0], x[1])} keV, ${withUnc(x[2], x[3]) || '?'} %${x[5] ? `, HF ${x[5]}` : ''}`);
      else line(`${{ N: 'n', P: 'p', A: 'α' }[x[0]] || x[0]} ${withUnc(x[1], x[2])} keV${x[3] ? `, ${withUnc(x[3], x[4])}` : ''}`);
    }
    if (l.feeds.length > 3) line(`and ${l.feeds.length - 3} more branches into it`, true);
    line(`${plural(l.out.length, 'γ ray leaves', 'γ rays leave')} it, ${plural(l.in.length, 'comes', 'come')} to it`, true);
    return box;
  }

  /* ---------------------------------------------------------------------
     The scheme saved
     --------------------------------------------------------------------- */
  const fileName = (ext) => `decay-scheme-${C.name(state.sel.z, state.sel.a, state.sel.k, state.idx.get(state.sel.z, state.sel.a)).key}.${ext}`;

  function saveSvg() {
    if (drawn) download(fileName('svg'), DOM.drawingFile(svg), 'image/svg+xml');
  }

  function saveAsPng() {
    if (drawn) savePng(DOM.drawingFile(svg), drawn.width, drawn.height, fileName('png'), 'ensdf:schemePng', 'drawing');
  }

  /* Set up once, as the page starts. */
  function setupScheme() {
    const sel = $('nzSchemeMin');
    sel.innerHTML = MIN.map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join('');
    const has = state.scheme.min === null ? '' : String(state.scheme.min);
    if (!MIN.some(([v]) => v === has)) state.scheme.min = null;
    sel.value = state.scheme.min === null ? '' : has;
    zoom.setup();
    KvotInfo.add({ scheme: TOPIC });
  }

  /* No Greek letter in a heading here: the panel sets them in capitals, and γ would be Γ. */
  const TOPIC = {
    kicker: 'Decay scheme',
    title: 'How a nuclide decays, level by level',
    lead: 'The nuclide that decays stands at the top. An arrow leads from it into every level of the daughter its decays land on, with the share that goes there; from each level the γ rays lead on down, until the daughter’s ground state, or an isomer, is reached.',
    sections: [
      { heading: 'What is written where', list: [
        'By an arrow into a level: the energy of the branch, which for β⁻ decay is its end point, the Q-value less the energy of the level; the share of the decays it takes in per cent; and log ft, which says how much the change of spin and parity holds the decay back (for an α particle its hindrance factor, HF).',
        'ε on the bar is electron capture and positrons together, one decay in ENSDF. The arrows have a column for each: Iβ⁺, the decays that give a positron, and Iε, the captures.',
        'By a level: its spin and parity to the left, its energy in keV and its half-life to the right.',
        'By a γ ray: its energy in keV, then how many are given off in 100 decays.',
      ] },
      { heading: 'Pointing and pressing', list: [
        'Point at a γ ray, and it stays in full with every one that can be given off in the same decay, before it or after it: what is seen in coincidence with it. An isomer on the way breaks the cascade, since what leaves it comes later.',
        'Point at a level, and the γ rays that leave it and come to it stay in full. A click keeps what is picked out, and another lets it go.',
        'A nuclide’s name opens that nuclide.',
      ] },
      { heading: 'Which are drawn', text: [
        'A state may decay in more ways than one. Each is on the bar with its share; two are drawn together where one goes to the left and the other to the right.',
        '**The strongest** draws as many γ rays as can be read, cut at a round intensity that the line under the drawing names. Every level that is reached has its way down drawn, even where that is weaker.',
      ] },
      { heading: 'Where a ray ends', text: 'ENSDF files a γ ray under the level it leaves and seldom says where it ends. That is worked out from its energy, with the recoil of the nucleus, or taken from the same γ ray in the daughter’s adopted data.' },
      { heading: 'Not drawn', text: [
        'X-rays and conversion electrons, which are not records in ENSDF; γ rays the evaluators could not place; and spontaneous fission, which has its own data set for each fragment.',
        'A data set measured on two isomers together, or on a state that is not among those listed here: its radiation cannot be tied to one of them.',
      ] },
    ],
    more: { label: 'The decay scheme', id: 'nzHelpScheme' },
  };

  registerActions({
    'nz:schemeDecay': (ev, el) => pickDecay(+el.dataset.i),
    'nz:schemeMin': (ev, el) => { state.scheme.min = el.value === '' ? null : +el.value; if (decays.length) draw(state.sel, scroll.clientWidth - 24); saveState(); },
    'nz:schemeAgain': () => renderScheme(),
    'nz:schemeZoomIn': () => zoom.zoomIn(),
    'nz:schemeZoomOut': () => zoom.zoomOut(),
    'nz:schemeWhole': () => zoom.whole(),
    'nz:schemeSvg': () => saveSvg(),
    'nz:schemePng': () => saveAsPng(),
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    renderScheme, setupScheme, showDecay,
  });
}(EnsdfUI));
