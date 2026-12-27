/* ==========================================================================
   ENSDF.HTML, THE PAGE: THE DECAY SCHEME VIEW

   How the state selected decays, level by level: its decay data sets put
   together (ensdf-scheme.js) and drawn (ensdf-scheme-svg.js), which of them
   and how many of their gamma rays, the ray or level pointed at with what
   comes in one decay with it, and the drawing with its rays and levels as a
   picture and as tables. The data sets that
   concern the state and are not of it by itself -- of two isomers measured
   together, of a level that is not listed -- stand after its own on the bar
   and are drawn one at a time. The map of the page's files is in
   ensdf-ui-core.js.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // ensdf-ui-core.js
    $, esc, state, saveState, nucLink, supHtml, showTip, hideTip, redraw, lead,
    // ensdf-ui-save.js
    saves, showSaves,
    // ensdf-ui-panel.js
    detailFor, noRadiation,
    // ensdf-ui-radiation.js
    relativeText,
    // ensdf-ui-zoom.js
    backdrop, drawingZoom,
    // ensdf-ui-pairs.js
    renderPairs, pairTable,
  } = ui;

  const C = KVOT_ENSDF_CORE;
  const DOM = KVOT_ENSDF_DOM;
  const SCH = KVOT_ENSDF_SCHEME;
  const DRAW = KVOT_ENSDF_SCHEME_SVG;

  /* How many gamma rays a drawing takes by itself: of one decay, of each of two, and in a narrow view. */
  const MOST = { one: 28, two: 16, narrow: 14 };
  const MIN = [['', 'the strongest'], ['0', 'all'], ['0.01', '≥ 0.01 %'], ['0.1', '≥ 0.1 %'], ['1', '≥ 1 %'], ['10', '≥ 10 %']];

  const svg = $('nzSchemeSvg');
  const scroll = document.querySelector('.nz-schemeview .nz-chain-scroll');
  const pane = document.querySelector('.nz-schemeview');
  const zoom = drawingZoom({ view: 'scheme', pane, scroll, svg, type: 10.5, onSmall: (small) => { $('nzSchemeRead').hidden = !small; } });

  let job = 0;
  let on = { of: '', list: [], bare: '' };   // which of the state's decays are drawn: places in its list of them; and the data set asked for, where it is not among them
  /* {rad, mode, pct, side, q, z, a, nuc, scheme, other, here, who}: the state's own as decaysOf() orders them, then, with `other` set,
     those of othersOf(); here: the state is what was measured, or one of those; who: what whose() has to say of it. */
  let decays = [];
  let fission = false;             // whether the state has data sets of its spontaneous fission, which are not among them
  let before = [];                 // for a state with none of its own, those that decay to it and whose scheme has its levels
  let drawn = null;                // what render() gave: {width, height, mark}
  let blocks = [];                 // the decays in the drawing
  let pinned = null;               // a ray or a level kept picked out by a click
  let wanted = null;               // a decay asked for from another part of the page: {of: the state's, dsid}

  const NBSP = String.fromCharCode(0xA0);
  const plural = (n, one, many) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;
  const keyOf = (s) => `${s.z},${s.a},${s.k}`;
  const nucOf = (z, a) => state.idx.get(z, a);
  const nameHere = (z, a, k) => supHtml(C.plainName(z, a, k, nucOf(z, a)));
  const roomNow = () => scroll.clientWidth - 24;
  /* The data set asked for and not there: the parent has every one that lists radiation. */
  const bareText = () => `The data set ${esc(on.bare)} is not drawn: it lists no radiation.`;
  /* What is drawn in place of the state's own decays, in words; null for those. */
  const otherDrawn = () => (blocks.length && blocks[0].other ? blocks[0].who : null);

  /* The side of its parent a daughter stands on: up in charge to the right, down to the left; the parent's own levels under itself. */
  function sideOf(rad, z, a) {
    const [dz, da] = rad.under;
    return dz === z && da === a ? 'own' : dz < z ? 'left' : 'right';
  }

  /* The data sets of a state's decays, those that are not of it by itself after its own. */
  const setsOf = (det, k, st) => SCH.decaysOf(det, k, st).map((d) => ({ ...d, other: false, here: true })).concat(SCH.othersOf(det, k, st).map((d) => ({ ...d, other: true })));

  /**
   * The state's decays with their daughters' levels, from the details of its
   * mass number and theirs; whether it has data sets of its fission; and for a
   * state with no decays, those that lead to it.
   */
  async function read(sel) {
    const st = nucOf(sel.z, sel.a).s[sel.k];
    const file = await detailFor(sel.a);
    const det = file && file.nuc[sel.z];
    const list = setsOf(det, sel.k, st);
    const masses = [...new Set(list.map((d) => d.rad.under[1]))];
    const kin = new Map(await Promise.all(masses.map(async (m) => [m, await detailFor(m)])));
    return {
      fission: SCH.fissionOf(det, sel.k).length > 0,
      before: list.some((d) => d.here) ? [] : await leadingTo(sel),
      list: list.map((d) => {
        const { rad } = d, [z, a] = rad.under;
        const daughter = kin.get(a);
        const side = sideOf(rad, sel.z, sel.a);
        return { ...d, side, q: side === 'own' ? NaN : SCH.energyOf(rad, sel.k, st), z, a, nuc: nucOf(z, a), scheme: SCH.scheme(rad, daughter && daughter.nuc[z]), who: SCH.whose(rad, sel, nucOf) };
      }),
    };
  }

  /* The states that decay to one and have a data set of it, whose scheme so has its levels: the longest lived first.
     Of the data sets of a state, those it opens with here: its own, or where it has none those it was measured in.
     One whose file does not arrive is left out: it is not what was asked for. */
  async function leadingTo({ z, a, k }) {
    const st = (p) => nucOf(p.z, p.a).s[p.k];
    const life = (p) => (st(p).st ? Infinity : st(p).ts || 0);
    const all = [...new Map(C.parentsOf(state.idx, z, a, k).map((p) => [keyOf(p), p])).values()];
    const files = new Map(await Promise.all([...new Set(all.map((p) => p.a))].map(async (m) => [m, await detailFor(m).catch(() => null)])));
    const leads = (p) => {
      const d = files.get(p.a), sets = setsOf(d && d.nuc[p.z], p.k, st(p)).filter((x) => x.here);
      return sets.some((x) => x.other === sets[0].other && x.rad.under[0] === z && x.rad.under[1] === a);
    };
    return all.filter(leads).sort((p, q) => life(q) - life(p));
  }

  /* One decay with the rays and levels the drawing takes of it. */
  const blockOf = (d, most) => ({ ...d, view: SCH.shown(d.scheme, { min: state.scheme.min, most }) });

  function blocksOf(list, room) {
    const most = room < 560 ? MOST.narrow : list.length > 1 ? MOST.two : MOST.one;
    return list.map((i) => blockOf(decays[i], most));
  }

  /* What is drawn before the reader chooses: the state's largest decay, and with
     it the largest to the other side where the two have room beside each other;
     of a state with none of its own, the first of those it was measured in. */
  function first(room) {
    if (!decays.length || !decays[0].here) return [];
    if (decays[0].other) return [0];
    const beside = decays.findIndex((d, i) => i > 0 && !d.other && d.side !== 'own' && decays[0].side !== 'own' && d.side !== decays[0].side && d.pct >= 0.1);
    return beside > 0 && DRAW.widthOf(blocksOf([0, beside], room)) <= room * 1.1 ? [0, beside] : [0];
  }

  const EXAMPLES = ['60Co', '99Mo', '152Eu', '226Ra'];

  const hereNow = () => `${state.source.key}|${keyOf(state.sel)}`;
  /* Whether the drawing is of the state selected, and not of the one before while this one's file is on its way. */
  const isDrawn = () => !!(drawn && state.sel && state.source && on.of.startsWith(`${hereNow()}|`));
  const LONG = 300;        // ms: a drawing that is not here by then gives way to a line that says so

  /* The view drawn: nothing while another is open, but for the nuclide's name on its tab. */
  async function renderScheme() {
    const named = !!(state.sel && state.idx);
    $('nzSchemeTabName').replaceChildren(...(named ? [DOM.supNodes(C.plainName(state.sel.z, state.sel.a, state.sel.k, nucOf(state.sel.z, state.sel.a)))] : []));
    $('nzTabScheme').setAttribute('aria-label', named ? `Decay scheme of ${C.name(state.sel.z, state.sel.a, state.sel.k, nucOf(state.sel.z, state.sel.a)).long}` : 'Decay scheme');
    if (state.view !== 'scheme') return;
    const my = ++job;
    hideTip();
    if (!named) {
      decays = [];
      empty(`<h2>How does it decay?</h2><p>Choose a nuclide on the chart, or type its name in the search field, and its decay is drawn here: the levels it lands on and the γ rays between them.</p>
        <p class="nz-dim">Try ${EXAMPLES.map((n) => `<a href="#${n};view=scheme" data-on-click="nz:goName" data-name="${n}">${supHtml(n.replace(/^\d+/, (a) => C.sup(a)))}</a>`).join(', ')}.</p>`);
      return;
    }
    const sel = { ...state.sel }, here = hereNow();
    showSaves();
    const late = isDrawn() ? 0 : setTimeout(() => {
      if (my === job && state.view === 'scheme') empty('<p class="nz-dim">Loading…</p>');
    }, LONG);
    let got;
    try {
      got = await read(sel);
    } catch (e) {
      /* Said where the drawing would be, with the way to try again: no banner over the page as well. */
      if (my === job) { decays = []; empty('<p>The detailed data could not be loaded.</p><p><button type="button" class="nz-btn secondary" data-on-click="nz:schemeAgain">Try again</button></p>'); }
      ignoreFailure('ensdf:scheme', e);
      return;
    } finally { clearTimeout(late); }
    if (my !== job || state.view !== 'scheme') return;
    decays = got.list;
    fission = got.fission;
    before = got.before;
    const set = wanted && wanted.of === here ? wanted.dsid : '';
    wanted = null;
    /* The places kept are places in this very list: a file opened again may have another. */
    const of = [here, ...decays.map((d) => d.rad.dsid)].join('|');
    const asked = decays.findIndex((d) => d.rad.dsid === set);
    if (asked >= 0) on = { of, list: [asked], bare: '' };
    else if (set || on.of !== of) on = { of, list: first(roomNow()), bare: set };
    show(sel);
  }

  /* The decays chosen, drawn, or why there is none. */
  function show(sel) {
    if (on.list.length) draw(sel, roomNow()); else nothing(sel);
  }

  /** One decay of a state drawn, by its data set: the Data sets tab of the daughter lists it. */
  function showDecay(s, dsid) {
    wanted = { of: `${state.source.key}|${keyOf(s)}`, dsid };
    const now = state.view;
    ui.select(s, { from: 'panel' });
    if (now !== 'scheme') ui.setView('scheme');
    lead($('nzTabScheme'));
  }

  const samePick = (p, q) => !!p && !!q && p.block === q.block && p.ray === q.ray && p.level === q.level;
  function draw(sel, room) { redraw(svg.parentElement, () => drawNow(sel, room), () => svg.querySelector('[tabindex="0"]')); }
  function drawNow(sel, room) {
    blocks = blocksOf(on.list, room);
    /* The left daughter first, as they stand. */
    blocks.sort((p, q) => (p.side === 'left' ? -1 : 0) - (q.side === 'left' ? -1 : 0));
    pinned = null;
    ledOn(() => { tools(true); drawDecays(); });
    const nuc = nucOf(sel.z, sel.a), other = otherDrawn();
    drawn = DRAW.render(svg, { ...sel, nuc, as: other }, blocks, {
      bg: backdrop(svg.parentElement),
      caption: caption(sel, nuc),
      label: (what) => { const { head, lines } = about(what); return C.spoken([head, ...lines.map(([text]) => text)].join(', ')); },
      onPick: (s) => { if (state.idx.get(s.z, s.a)) ui.select({ z: s.z, a: s.a, k: s.k }, { from: 'panel' }); },
      onPoint: (what, at) => {
        /* A drawing taken away lets go of what the keyboard was on. */
        if (!drawn) return;
        if (what) { drawn.mark(what); showTip(card(about(what)), at.clientX, at.clientY); } else { drawn.mark(pinned); hideTip(); }
      },
      onPress: (what, at) => {
        pin(samePick(what, pinned) ? null : what);
        /* A finger does not point: its tap says what the ray or the level is. */
        if (pinned) showTip(card(about(pinned)), at.clientX, at.clientY); else hideTip();
      },
    });
    svg.setAttribute('aria-label', C.asciiText(`Decay scheme of ${other ? other.full : C.plainName(sel.z, sel.a, sel.k, nuc)}: ${blocks.map((b) => `${C.modeText(b.mode)} to ${plural(b.view.levels.length, 'level', 'levels')} of ${C.plainName(b.z, b.a, 0, b.nuc)}, ${plural(b.view.rays.length, 'gamma ray', 'gamma rays')} drawn`).join('; ')}`));
    zoom.fit(drawn, [state.source.key, keyOf(sel), on.list.join('+'), state.scheme.min].join('|'));
    $('nzSchemeNote').innerHTML = `<ul>${notes(nuc).map((n) => `<li>${n}</li>`).join('')}</ul>`;
    renderPairs(blocks);
    showSaves();
  }

  /* A ray or a level kept picked out, or none. */
  function pin(what) {
    pinned = what;
    drawn.mark(pinned);
    drawn.hold(pinned);
    renderPairs(blocks, pinned);
  }
  /* Escape lets go of what is kept picked out, when nothing else wants it. */
  document.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape' || state.view !== 'scheme' || !pinned || ev.defaultPrevented) return;
    if (ev.target !== document.body && !svg.contains(ev.target)) return;
    ev.preventDefault();
    ev.stopPropagation();
    pin(null);
  }, true);

  /* What had the keyboard in the view may go with what was there: the view's own tab has it then. */
  function ledOn(change) {
    const had = pane.contains(document.activeElement);
    change();
    if (had) lead($('nzTabScheme'));
  }

  /* What the bar offers, while there is a drawing. */
  function tools(any) {
    $('nzSchemeEmpty').hidden = any;
    svg.parentElement.hidden = !any;
    for (const id of ['nzSchemeSet', 'nzSchemeTools']) $(id).hidden = !any;
    if (!any) $('nzSchemeDecays').innerHTML = '';
    showSaves();
  }

  function empty(html) {
    drawn = null;
    blocks = [];
    pinned = null;
    ledOn(() => {
      svg.replaceChildren();
      $('nzSchemeNote').innerHTML = '';
      renderPairs([]);
      tools(false);
      $('nzSchemeEmpty').innerHTML = html;
    });
  }

  /* A state with no decay of its own on show: why, the decays that are not of it by itself, and for a daughter the decays whose schemes have its levels. */
  function nothing({ z, a, k }) {
    const st = nucOf(z, a).s[k];
    const who = nameHere(z, a, k);
    const html = [], also = on.bare ? ` ${bareText()}` : '';
    if (st && st.st) html.push(`<h2>${who} is stable</h2><p>There is no decay to draw.${also}</p>`);
    else {
      html.push(`<h2>No scheme of the decay of ${who}</h2><p>${fission
        ? `This database gives only its spontaneous fission, fragment by fragment: the Radiation tab has the γ rays of each.${also}`
        : on.bare ? bareText() : noRadiation({ z, a, k }, decays)}</p>`);
    }
    if (decays.length) html.push(`<p>The database also has:</p><div class="nz-decays" role="group" aria-label="Decays that are not of this state by itself">${decays.map(decayButton).join('')}</div>`);
    if (before.length) html.push(`<p>${before.length === 1 ? 'The decay that leads to it, with its levels and γ rays, is that of' : 'The decays that lead to it, with its levels and γ rays, are those of'} ${before.map((p) => nucLink(p.z, p.a, p.k)).join(', ')}.</p>`);
    empty(html.join(''));
  }

  /* A decay's name: how, to what, and its share; two alike are numbered. One that is not of the state by itself says of what it is. */
  function decayLabel(d, i) {
    const to = `<b>${supHtml(C.modeText(d.mode))}</b>${d.side === 'own' ? '' : ` → ${supHtml(C.plainName(d.z, d.a, 0, d.nuc))}`}`;
    if (d.other) return `${to} ${supHtml(d.who.tag)}`;
    const alike = decays.filter((x) => !x.other && x.mode === d.mode && x.z === d.z && x.a === d.a);
    return `${to}${Number.isFinite(d.pct) ? ` ${supHtml(C.pctText(d.pct))}` : ''}${alike.length > 1 ? ` (${alike.indexOf(d) + 1})` : ''}`;
  }
  /* Between the state's own and those that are not of it by itself, a gap. */
  const decayButton = (d, i) => `${d.other && i && !decays[i - 1].other ? '<span class="nz-decay-gap"></span>' : ''}<button type="button" class="nz-decay" data-on-click="nz:schemeDecay" data-i="${i}" aria-pressed="${on.list.includes(i)}">${decayLabel(d, i)}</button>`;

  /* The state's decays, on the bar: names to read, and where there is a choice, to press. */
  function drawDecays() {
    $('nzSchemeDecays').innerHTML = decays.length === 1 && decays[0].here ? `<span class="nz-decay">${decayLabel(decays[0], 0)}</span>` : decays.map(decayButton).join('');
  }

  /* A decay pressed: drawn too, in place of one on the same side; pressed again it goes, unless it is the only one. An isomeric
     transition is drawn by itself, and so is a decay that is not of the state by itself: pressed again, the state's own are back. */
  function pickDecay(i) {
    const d = decays[i];
    if (!d) return;
    on.bare = '';
    if (!on.list.includes(i)) {
      on.list = d.other || d.side === 'own' ? [i] : on.list.filter((j) => !decays[j].other && decays[j].side !== d.side && decays[j].side !== 'own').concat(i);
    } else if (d.other) on.list = first(roomNow());
    else if (on.list.length > 1) on.list = on.list.filter((j) => j !== i);
    show(state.sel);
    /* The buttons are drawn again: the keyboard stays on the one pressed. */
    const again = (on.list.length ? $('nzSchemeDecays') : $('nzSchemeEmpty')).querySelector(`button[data-i="${i}"]`);
    if (again) again.focus();
  }

  /* Said in the drawing itself, so that a saved one says it too: of two decays with intensities of two kinds, which is which. */
  function caption(sel, nuc) {
    const other = otherDrawn();
    const per = ({ scheme: s }) => (s.shares ? 'γ rays relative to the others from the same level' : s.relative ? 'relative γ-ray intensities' : `γ rays per 100 decays of ${other ? other.full : C.plainName(sel.z, sel.a, sel.k, nuc)}`);
    const all = blocks.map(per);
    const says = new Set(all).size === 1 ? all[0] : blocks.map((b, i) => `${C.modeText(b.mode)}: ${all[i]}`).join('; ');
    return [`Energies in keV, ${says}. Levels are not to scale.`, `${state.source.label}: ${blocks.map((b) => b.rad.dsid).join('; ')}`];
  }

  /* How much of each decay is in the drawing. */
  const whichOf = (b) => (blocks.length > 1 ? `<b>${supHtml(C.modeText(b.mode))}</b>: ` : '');
  function partText(b) {
    const s = b.scheme, v = b.view, who = whichOf(b), count = (n) => n.toLocaleString('en');
    const all = s.rays.length, some = v.rays.length;
    if (!all) return `${who}No γ ray is placed in the scheme.`;
    if (some === all) return `${who}${all === 1 ? 'The only γ ray placed in the scheme is' : `${all === 2 ? 'Both' : `All ${count(all)}`} γ rays placed in the scheme are`} drawn.`;
    const which = v.low ? 'the lowest levels, with every γ ray that leaves them'
      : `the γ rays of ${s.relative ? `a relative intensity of ${v.min}` : supHtml(`${C.pctText(v.min).replace(' ', NBSP)} of the decays`)} or more, and from every level at least the strongest`;
    return `${who}${count(some)} of ${count(all)} γ rays and ${count(v.levels.length)} of ${count(s.levels.length)} levels are drawn: ${which}.`;
  }
  const drawnText = () => blocks.map(partText);

  /* Under the drawing: how much of the decay is in it, and what is not. */
  function notes(nuc) {
    const out = on.bare ? [bareText()] : [];
    for (const b of blocks) {
      const s = b.scheme, who = whichOf(b);
      if (b.who) out.push(`${who}${supHtml(b.who.text)}`);
      out.push(partText(b));
      const more = [];
      if (s.loose.length) more.push(`${plural(s.loose.length, 'γ ray', 'γ rays')} the data set does not place`);
      if (s.lost) more.push(`${plural(s.lost, 'γ ray', 'γ rays')} whose final level the energy does not settle`);
      if (more.length) out.push(`${who}Not in the scheme: ${more.join(', and ')}. The Radiation tab lists them all.`);
      if (s.relative) out.push(`${who}${relativeText(s.shares)}`);
    }
    if (blocks.some((b) => b.view.rays.length > 1)) out.push('A thick arrow is a γ ray of at least a tenth of the strongest, a thin one of less than a hundredth; a dashed one has no intensity in the file.');
    if (otherDrawn()) return out;
    if (fission) out.push('Its spontaneous fission is not drawn: ENSDF files that fragment by fragment, and the Radiation tab has the γ rays of each.');
    else if ((nuc.s[state.sel.k].br || []).some((b) => b[0] === 'SF')) out.push('Its spontaneous fission is not drawn.');
    return out;
  }

  /* ---------------------------------------------------------------------
     A ray and a level in words: for the hover card, and for a screen reader
     --------------------------------------------------------------------- */
  function card({ head, lines }) {
    const box = document.createElement('div');
    const h = document.createElement('div');
    h.className = 'nz-tip-head';
    h.appendChild(DOM.supNodes(head));
    box.appendChild(h);
    for (const [text, dim] of lines) { const d = document.createElement('div'); if (dim) d.className = 'nz-tip-dim'; d.appendChild(DOM.supNodes(text)); box.appendChild(d); }
    return box;
  }
  const withUnc = (v, u) => { const p = C.valueParts(v, u); return `${p.q ? `${p.q} ` : ''}${p.value}${p.unc ? ` ${p.unc}` : p.plus ? ` +${p.plus}−${p.minus}` : ''}`; };
  const levelText = (l) => `${DOM.energyText(l.text)}${l.j ? ` (${l.j})` : ''}`;

  /* {head, lines: [[text, whether it is said more quietly]]} */
  const about = (what) => (what.ray !== undefined ? rayAbout(what) : levelAbout(what));

  function rayAbout(what) {
    const s = blocks[what.block].scheme;
    const r = s.rays[what.ray];
    const [e, de, i, di, mult] = r.row;
    const lines = [[i ? `${withUnc(i, di)} ${s.shares ? '(relative to the others from the level)' : s.relative ? '(relative intensity)' : 'per 100 decays'}` : 'no intensity in the file']];
    if (mult) lines.push([mult]);
    lines.push([`from the level at ${levelText(s.levels[r.from])} to ${levelText(s.levels[r.to])}`]);
    const c = SCH.cascade(s, what.ray);
    const with_ = [...c.before, ...c.after].sort((p, q) => (s.rays[q].i || 0) - (s.rays[p].i || 0));
    lines.push([with_.length ? `in one decay with ${with_.slice(0, 5).map((j) => DOM.energyText(s.rays[j].row[0])).join(', ')}${with_.length > 5 ? ` and ${with_.length - 5} more` : ''}` : 'no other γ ray comes in one decay with it', true]);
    return { head: `γ ${withUnc(DOM.energyText(e, de), de)} keV`, lines };
  }

  function levelAbout(what) {
    const b = blocks[what.block], s = b.scheme;
    const l = s.levels[what.level];
    const st = l.k >= 0 && b.nuc ? b.nuc.s[l.k] : null;
    const lines = [], line = (text, dim) => lines.push([text, dim]);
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
    return { head: l.k >= 0 && b.nuc ? `${C.plainName(b.z, b.a, l.k, b.nuc)} ${l.k ? `· ${DOM.energyText(l.text)} keV` : '· ground state'}` : `Level at ${DOM.energyText(l.text)} keV`, lines };
  }

  /* ---------------------------------------------------------------------
     The scheme saved
     --------------------------------------------------------------------- */
  const whoText = () => (otherDrawn() ? otherDrawn().full : C.plainName(state.sel.z, state.sel.a, state.sel.k, nucOf(state.sel.z, state.sel.a)));
  const headText = () => `Decay scheme of ${whoText()}`;
  const plain = (html) => { const d = document.createElement('div'); d.innerHTML = html.replace(/<sup>(.*?)<\/sup>/g, (_, t) => C.sup(t)); return d.textContent; };

  saves('scheme', {
    what: 'the decay scheme',
    title: () => C.asciiText(headText()),
    name: () => `decay-scheme-${C.name(state.sel.z, state.sel.a, state.sel.k, nucOf(state.sel.z, state.sel.a)).key}${otherDrawn() ? SCH.tagForFile(otherDrawn()) : ''}`,
    any: isDrawn,
    picture: (onPaper) => {
      if (!drawn) return null;
      const nuc = nucOf(state.sel.z, state.sel.a), to = DOM.el('svg');
      DRAW.render(to, { ...state.sel, nuc, as: otherDrawn() }, blocks, { bg: DOM.cssVar('--nz-chart-bg', '#ffffff'), still: true });
      const [says, sets] = caption(state.sel, nuc);
      /* How many of its rays are drawn, as the note under the drawing says it: that is on the paper as well. */
      return { title: headText(), lines: [says, sets.replace(/^.*?: /, `Data ${blocks.length > 1 ? 'sets' : 'set'}: `), ...(onPaper ? [] : drawnText().map(plain))], drawing: to };
    },
    about: () => [['Data sets', blocks.map((b) => b.rad.dsid).join('; ')], ['Intensities', plain(caption(state.sel, nucOf(state.sel.z, state.sel.a))[0].replace(/^Energies in keV, (.*)\. Levels.*$/, '$1'))]],
    /* Every ray and level that the data sets drawn place, drawn or not, and every pair of rays. */
    tables: () => {
      if (!drawn) return [];
      const way = (b) => `${C.asciiText(C.modeText(b.mode)).trim()} to ${C.name(b.z, b.a, 0, b.nuc).text}`;
      const rays = [], levels = [];
      for (const b of blocks) {
        const s = b.scheme, on_ = new Set(b.view.rays), shown = new Set(b.view.levels);
        for (const [i, r] of s.rays.entries()) {
          const [e, de, v, dv, mult] = r.row, from = s.levels[r.from], to = s.levels[r.to];
          rays.push([way(b), e, de, v, dv, mult, from.text, from.j, to.text, to.j, on_.has(i) ? 'yes' : 'no']);
        }
        for (const [i, l] of s.levels.entries()) {
          const st = l.k >= 0 && b.nuc ? b.nuc.s[l.k] : null;
          const f = l.feeds.map((x) => s.feeds[x]).reduce((p, q) => (!p || (q.i || 0) > (p.i || 0) ? q : p), null);
          levels.push([way(b), l.text, l.j, st ? (st.st ? 'stable' : `${st.t} ${st.dt || ''}`.trim()) : l.t ? `${l.t} ${l.dt || ''}`.trim() : '', f && Number.isFinite(f.i) ? f.i : '', shown.has(i) ? 'yes' : 'no']);
        }
      }
      return [
        { name: 'Gamma rays', columns: [{ name: 'decay', width: 16, text: true }, 'energy keV', { name: 'unc', text: true }, 'intensity', { name: 'unc intensity', text: true }, { name: 'multipolarity', text: true }, 'from level keV', { name: 'J pi of it', text: true }, 'to level keV', { name: 'J pi of that', text: true }, 'drawn'], rows: rays },
        { name: 'Levels', columns: [{ name: 'decay', width: 16, text: true }, 'level keV', { name: 'J pi', text: true }, { name: 'half-life', width: 18, text: true }, 'share of the decays into it %', 'drawn'], rows: levels },
        pairTable(blocks, way),
      ];
    },
  });

  function renderSchemeControls() {
    const has = state.scheme.min === null ? '' : String(state.scheme.min);
    if (!MIN.some(([v]) => v === has)) state.scheme.min = null;
    $('nzSchemeMin').value = state.scheme.min === null ? '' : has;
  }

  /* Set up once, as the page starts. */
  function setupScheme() {
    $('nzSchemeMin').innerHTML = MIN.map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join('');
    renderSchemeControls();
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
        'Point at a γ ray, and it stays in full with every one that can be given off in the same decay, before it or after it: what is seen in coincidence with it. A level that lives a microsecond or more breaks the cascade, since what leaves it comes later.',
        'Point at a level, and the γ rays that leave it and come to it stay in full. A click keeps what is picked out, and another, or `Esc`, lets it go.',
        'By the keyboard: `Tab` comes to the highest level, `↑` and `↓` go from level to level, `←` and `→` from γ ray to γ ray, and from a γ ray `↑` and `↓` go to the level it leaves and the one it ends in. `Enter` keeps it picked out.',
        'A nuclide’s name opens that nuclide.',
      ] },
      { heading: 'In coincidence', text: [
        'The table under the drawing has every two γ rays that one decay gives, drawn or not, and in how many of 100 decays it does. A detector close to the source takes many such pairs for one γ ray of their summed energy: the peak of each is then too small, and there is one at the sum. With a γ ray picked out in the drawing, the table has those that come with it.',
        'The figures are worked out from the intensities of the data set and the conversion coefficients of the daughter’s adopted γ rays, since a transition that gives an electron gives no γ ray. They are those of the decay, not of a detector, whose own efficiency says how many pairs it catches.',
      ] },
      { heading: 'Which are drawn', text: [
        'A state may decay in more ways than one. Each is on the bar with its share; two are drawn together where one goes to the left and the other to the right.',
        'Last on the bar come decays that are not of this state by itself: of two isomers measured together, or of a level that is not among the states listed here. One of them is drawn alone, and the line under the drawing says what it is of. Pressed again, it gives way to the state’s own.',
        '**The strongest** draws as many γ rays as can be read, cut at a round intensity that the line under the drawing names. Every level that is reached has its way down drawn, even where that is weaker.',
        'Some data sets give each γ ray only relative to the others from the same level, which does not say which are the strongest of the decay. Of those the lowest levels are drawn, with every γ ray that leaves them.',
      ] },
      { heading: 'Where a ray ends', text: 'ENSDF files a γ ray under the level it leaves and seldom says where it ends. That is worked out from its energy, with the recoil of the nucleus, or taken from the same γ ray in the daughter’s adopted data.' },
      { heading: 'Not drawn', text: 'X-rays and conversion electrons, which are not records in ENSDF; γ rays the evaluators could not place; and spontaneous fission, which has its own data set for each fragment.' },
    ],
    more: { label: 'The decay scheme', id: 'nzHelpScheme' },
  };

  registerActions({
    'nz:schemeDecay': (ev, el) => pickDecay(+el.dataset.i),
    'nz:schemeMin': (ev, el) => { state.scheme.min = el.value === '' ? null : +el.value; if (drawn) draw(state.sel, roomNow()); ui.remember('setting'); saveState(); },
    'nz:schemeAgain': () => renderScheme(),
    'nz:schemeZoomIn': () => zoom.zoomIn(),
    'nz:schemeZoomOut': () => zoom.zoomOut(),
    'nz:schemeWhole': () => zoom.whole(),
    'nz:schemeRead': () => zoom.readable({ x: drawn.width / 2, y: 0 }),
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    renderScheme, renderSchemeControls, setupScheme, showDecay,
  });
}(EnsdfUI));
