/* ==========================================================================
   ENSDF.HTML, THE PAGE: THE DECAY-CHAIN VIEW

   The chain of the nuclide selected, or its parents, drawn (ensdf-chain.js)
   with the notes under it and the table of its members; the settings it is
   built and drawn by; and the chain as a picture and as a table. The map of
   the page's files is in ensdf-ui-core.js.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // ensdf-ui-core.js
    $, esc, state, saveState, nameHtml, nucLink, supHtml, nameOf, lifeOption, chainRows, showTip, hideTip, redraw,
    // ensdf-ui-save.js
    saves,
    // ensdf-ui-panel.js
    renderPanel, leadOnHtml, lifeHtml,
    // ensdf-ui-zoom.js
    backdrop, drawingZoom,
  } = ui;

  const C = KVOT_ENSDF_CORE;
  const CH = KVOT_ENSDF_CHAIN;
  const DOM = KVOT_ENSDF_DOM;

  const plain = (s) => C.plainName(s.z, s.a, s.k, state.idx.get(s.z, s.a));
  const isUp = () => state.chainOpt.dir === 'up';

  /* ---------------------------------------------------------------------
     The view
     --------------------------------------------------------------------- */
  let drawn = null;        // the chain as drawn: its size, and where each box is

  function renderChainView() {
    const up = isUp(), r = state.root, on = !!(r && state.idx && state.chain);
    /* The view's tab names the nuclide, whichever view is open. */
    $('nzChainTabLabel').innerHTML = up ? 'Parents<span class="nz-tabof"> of</span>' : 'Decay chain';
    $('nzChainTabName').replaceChildren(...(on ? [DOM.supNodes(plain(r))] : []));
    $('nzTabChain').setAttribute('aria-label', on ? `${up ? 'Parents' : 'Decay chain'} of ${C.name(r.z, r.a, r.k, state.idx.get(r.z, r.a)).long}` : up ? 'Parents' : 'Decay chain');
    if (state.view !== 'chain') return;
    $('nzChainEmpty').hidden = on;
    $('nzChainFull').hidden = !on;
    $('nzChainTools').hidden = !on;
    $('nzChainStateField').hidden = !on || state.idx.get(r.z, r.a).s.length < 2;
    if (!on) {
      drawn = null;
      $('nzChainSvg').replaceChildren();
      $('nzChainEmpty').innerHTML = `<h2>${up ? 'What decays to a nuclide' : 'What a nuclide decays to, and what that decays to'}</h2>
        <p>Choose a nuclide on the chart or in the search field, and ${up ? 'every nuclide that comes to it by its decays is drawn here' : 'its chain is drawn here, down to the stable nuclides it ends in'}.</p>
        <p class="nz-dim">Try ${(up ? ['206Pb', '99Tc', '137Ba'] : ['238U', '235U', '232Th', '99Mo']).map((n) => `<a href="#${n};view=chain" data-on-click="nz:goName" data-name="${n}">${supHtml(n.replace(/^\d+/, (a) => C.sup(a)))}</a>`).join(', ')}.</p>`;
      return;
    }
    renderStart();
    redraw($('nzChainFull'), () => { drawChain(); renderNotes(); renderChainTable(); }, () => $('nzChainSvg').querySelector('.nz-node[tabindex="0"]'));
  }

  /* Which state of the first nuclide the chain starts from. */
  function renderStart() {
    const r = state.root, nuc = state.idx.get(r.z, r.a);
    if (nuc.s.length < 2) return;
    $('nzChainStateLabel').textContent = isUp() ? 'Parents of' : 'Start from';
    /* An option cannot hold markup, so no superscripts at all: 234mPa, 4.5E9 y. */
    $('nzChainState').innerHTML = nuc.s.map((s, i) => `<option value="${i}">${esc(C.name(r.z, r.a, i, nuc).text)}${i ? ` (${esc(DOM.energyText(s.e))} keV)` : ''} · ${esc(C.asciiText(s.st ? 'stable' : C.halfLifeShort(s)))}</option>`).join('');
    $('nzChainState').value = String(r.k);
  }

  function drawChain() {
    const ch = state.chain, svg = $('nzChainSvg'), box = svg.parentElement, style = state.chainOpt.style;
    svg.setAttribute('aria-label', `${ch.up ? 'Parents' : 'Decay chain'} of ${C.name(ch.root.z, ch.root.a, ch.root.k, ch.root.nuc).long}, ${ch.nodes.length} members: ${style === 'series' ? 'alpha decay straight down, beta decay across' : 'atomic number across, mass number down'}`);
    /* A series runs to the view's edges, on the view's own colour; the grid stands on the chart's (ensdf.css). */
    box.dataset.style = style;
    drawn = CH.render(svg, ch, {
      style,
      bg: backdrop(box),
      selected: state.sel ? `${state.sel.z},${state.sel.a},${state.sel.k}` : '',
      onPick: (n) => ui.select({ z: n.z, a: n.a, k: n.k }, { from: 'chain' }),
      onHover: (n, at) => {
        if (n) showTip(chainTip(n), at.clientX, at.clientY); else hideTip();
        ui.invPointAt(n ? n.key : null);
      },
      onEdge: (e, at) => { if (e) showTip(edgeTip(e), at.clientX, at.clientY); else hideTip(); },
    });
    zoom.fit(drawn, `${ch.up ? 'up' : 'down'}|${ch.root.key}|${style}`);
    ui.invBuckets();
  }

  /* The drawing in its view (ensdf-ui-zoom.js): a chain opens with the whole
     of it in view, as ⤢ shows it. Another start, the other way or the other
     layout is another drawing, and opens whole again. Of one so large that
     its names come out too small to read, the bar offers them larger. */
  const zoom = drawingZoom({
    view: 'chain', pane: document.querySelector('.nz-chainview'), scroll: document.querySelector('.nz-chainview .nz-chain-scroll'), svg: $('nzChainSvg'),
    largest: 1.5, type: 10, onSmall: (small) => { $('nzChainRead').hidden = !small; },
  });
  const setupChainView = () => zoom.setup();
  /* Large enough to read, with the box that the panel shows in view, or else the start's. */
  function readable() {
    const b = drawn && ((state.sel && drawn.boxOf(`${state.sel.z},${state.sel.a},${state.sel.k}`)) || drawn.root);
    if (b) zoom.readable({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
  }

  /* ---------------------------------------------------------------------
     The notes under the drawing
     --------------------------------------------------------------------- */
  const MANY = 60;
  function renderNotes() {
    const ch = state.chain, r = state.root, nuc = state.idx.get(r.z, r.a);
    const notes = [];
    const rootName = supHtml(plain(r));
    let lead = '';
    if (ch.up) {
      if (ch.nodes.length === 1) {
        notes.push(`Nothing in this database decays to ${rootName}${state.chainOpt.minBranch ? ' by a branch as large as the setting keeps' : ''}.`);
        if (!nuc.s[r.k].st) lead = '<p><button type="button" class="nz-btn secondary small" data-on-click="nz:chainDir" data-dir="down">Show its decay chain</button></p>';
      } else notes.push(`Every nuclide and state whose decays come to ${rootName}, directly or through others. Only the branches that lead to it are drawn: the share on an arrow is of the decays of the nuclide it leaves, and the table gives the share of each member’s decays that reaches ${rootName}.`);
    } else if (nuc.s[r.k] && nuc.s[r.k].st) {
      notes.push(`${rootName} is stable: there is no chain to follow.`);
      lead = leadOnHtml(r);
    }
    if (ch.truncated) notes.push(ch.up ? 'There are more parents than the drawing allows; the farthest have been cut off.' : 'The chain is larger than the drawing allows; it has been cut off.');
    if (ch.nodes.length > MANY) notes.push(`${ch.nodes.length} members are drawn. <span class="nz-screen">With fewer, each is drawn larger: <button type="button" class="nz-link" data-on-click="nz:chainLife" data-life="1d">only those that live a day or longer</button>.</span>`);
    if (ch.edges.some((e) => e.inferred)) notes.push('A dashed arrow marked * is a branch ENSDF does not state: an excited state assumed to decay by gamma emission, or a beta or electron-capture branch inferred from the Q-values.');
    if (ch.edges.some((e) => e.pct === null)) notes.push('A dashed arrow marked ? is a mode the evaluators list without a percentage.');
    /* What the settings left out: the rare branches, and how to have them back. */
    const least = state.chainOpt.minBranch;
    if (least) {
      const rare = ch.up ? 0 : ch.nodes.reduce((n, nd) => n + C.branchesUnder(nd.st, least), 0);
      const under = `under ${esc(leastText())}`;
      if (ch.up || rare) notes.push(`${ch.up ? `Branches ${under} are left out` : `${rare} ${rare === 1 ? 'branch' : 'branches'} ${under} ${rare === 1 ? 'is' : 'are'} left out`}. <button type="button" class="nz-link" data-on-click="nz:chainRare">Show ${rare === 1 ? 'it' : 'them all'}</button>`);
    }
    /* What the half-life setting left out, heaviest first as the chain runs;
       going up, also those that nothing drawn decays through, and the
       nearest the start first: the lightest, and of one mass number those
       nearest it in Z. */
    const left = new Map();
    for (const e of ch.edges) for (const x of e.skipped) if (!left.has(x.key)) left.set(x.key, x);
    for (const x of ch.leftOut || []) if (!left.has(x.key)) left.set(x.key, x);
    if (left.size) {
      const order = (x) => x.key.split(',').map(Number);
      const near = (z) => Math.abs(z - r.z);
      const names = [...left.values()].sort((p, q) => {
        const [z1, a1, k1] = order(p), [z2, a2, k2] = order(q);
        return (ch.up ? (a1 - a2) || (near(z1) - near(z2)) : a2 - a1) || (z1 - z2) || (k2 - k1);
      }).map((x) => supHtml(x.name));
      const life = lifeOption();
      const how = ch.up
        ? 'The arrows go straight on through them to where they decay, each share the product of the branches on the way: an arrow marked “via” jumps over them, and what went through an isomer’s IT joins the arrow to the same nuclide. One that nothing drawn decays to is not drawn at all.'
        : 'The chain goes straight on to where they decay, each share the product of the branches on the way. An arrow marked “via” jumps over them; what went through an isomer’s IT joins the arrow to the same nuclide.';
      notes.push(`Left out, as ${life.life ? 'members' : 'isomers'} that live less than ${esc(life.span)}: ${names.slice(0, 30).join(', ')}${names.length > 30 ? `, and ${names.length - 30} more` : ''}. ${how}`);
    }
    $('nzChainNote').innerHTML = (notes.length ? `<ul>${notes.map((n) => `<li>${n}</li>`).join('')}</ul>` : '') + lead;
  }

  /* ---------------------------------------------------------------------
     The hover cards
     --------------------------------------------------------------------- */
  function card(head, lines) {
    const box = document.createElement('div');
    const h = document.createElement('div');
    h.className = 'nz-tip-head';
    h.appendChild(DOM.supNodes(head));
    box.appendChild(h);
    for (const text of lines) { const d = document.createElement('div'); d.appendChild(DOM.supNodes(text)); box.appendChild(d); }
    return box;
  }
  function chainTip(n) {
    const lines = [];
    if (n.kind === 'fission') lines.push('Spontaneous fission');
    else if (n.kind === 'missing') lines.push('Not in this database');
    else {
      lines.push(n.st.st ? 'stable' : `T½ ${C.halfLifeText(n.st, true)}`);
      if (n.k > 0) lines.push(`${DOM.energyText(n.st.e)} keV`);
    }
    if (n !== state.chain.root) lines.push(state.chain.up ? `${CH.cumText(n)} of its decays reach ${CH.nodeName(state.chain.root)}` : `${CH.cumText(n)} of the decays pass through here`);
    for (const e of n.out) lines.push(`${C.modeText(e.mode)} ${CH.shareText(e)} → ${CH.nodeName(e.to)}${viaSuffix(e)}`);
    return card(CH.nodeName(n), lines);
  }
  const edgeTip = (e) => card(`${CH.nodeName(e.from)} → ${CH.nodeName(e.to)}`, [CH.edgeAbout(e)]);

  /* After an arrow in words: "via 234mPa" for one of its own, "(94.7 % via
     137mBa)" for the part of an ordinary one that went through an isomer's IT. */
  function viaSuffix(e) {
    const v = CH.viaText(e);
    return !v ? '' : e.via.length ? ` ${v}` : ` (${v})`;
  }

  /* ---------------------------------------------------------------------
     The members, as a table
     --------------------------------------------------------------------- */
  function renderChainTable() {
    const ch = state.chain, r = ch.root, rows = chainRows(ch);
    /* Going up, a member's row has only its branches toward the start, and
       the last column the share of its decays that gets there. */
    const start = nameHtml(r.z, r.a, r.k, r.nuc);
    const count = rows.length === 1 ? 'One member' : `${rows.length} members`;
    const caption = rows.length === 1 ? count : ch.up ? `${count}. Share: how much of each one’s decays reaches ${start}.` : `${count}. Share: how much of the decays of ${start} passes through each.`;
    const html = [`<table class="nz-table nz-chain-tab"><caption>${caption}</caption><thead><tr><th scope="col" class="text">Member</th><th scope="col" class="text">Half-life</th><th scope="col" class="text">${ch.up ? `Decays toward ${start} by` : 'Decays by'}</th><th scope="col">Share</th></tr></thead><tbody>`];
    for (const n of rows) {
      const who = n.kind === 'missing' ? `${nameHtml(n.z, n.a, 0, null)} <span class="nz-dim">not in this database</span>` : nucLink(n.z, n.a, n.k);
      const outs = n.out.map((e) => `<span class="nz-chain-out">${supHtml(C.modeText(e.mode))} ${supHtml(CH.shareText(e))}${e.inferred ? '*' : ''} → ${e.to.kind === 'fission' ? 'fission' : nameHtml(e.to.z, e.to.a, e.to.kind === 'missing' ? 0 : e.to.k, e.to.kind === 'missing' ? null : e.to.nuc)}</span>${viaSuffix(e) ? ` <span class="nz-dim">${supHtml(viaSuffix(e).trim())}</span>` : ''}`);
      const reached = n === r ? (ch.up ? '—' : '100 %') : CH.cumText(n) + (n.bounded ? ' †' : '');
      const none = n.st && n.st.st && !ch.up ? 'stable' : '—';
      html.push(`<tr${n === r ? ' class="current"' : ''}><th scope="row" class="text">${who}</th><td class="text">${n.kind === 'missing' ? '' : lifeHtml(n.st)}</td><td class="text">${outs.length ? outs.map((o) => `<div>${o}</div>`).join('') : `<span class="nz-dim">${none}</span>`}</td><td>${supHtml(reached)}</td></tr>`);
    }
    html.push('</tbody></table>');
    if (ch.nodes.some((n) => n.bounded)) html.push('<p class="nz-note">† Reached through a branch the evaluators give only as a limit (&lt;, ≤, &gt;, ≥); the share uses the limit’s value.</p>');
    $('nzChainTable').innerHTML = html.join('');
  }

  /* ---------------------------------------------------------------------
     The settings
     --------------------------------------------------------------------- */
  const leastText = () => (C.BRANCH_OPTIONS.find((o) => +o.value === state.chainOpt.minBranch) || { text: `${state.chainOpt.minBranch} %` }).text.replace(/^branches ≥ /, '');
  const settingsWords = () => [isUp() ? 'parents' : 'daughters', state.chainOpt.minBranch ? `branches ≥ ${leastText()}` : 'all branches', lifeOption().text];

  /* The settings of the chain serve the chart, the chain's own view and the
     Inventory; whether the chart draws the chain is on the chart's own bar. */
  function renderChainControls() {
    const life = $('nzMinLife');
    if (!life.options.length) life.innerHTML = C.LIFE_OPTIONS.map((o) => `<option value="${o.id}">${esc(o.text)}</option>`).join('');
    state.chainOpt.life = lifeOption().id;
    life.value = state.chainOpt.life;
    const br = $('nzMinBranch');
    if (!br.options.length) br.innerHTML = C.BRANCH_OPTIONS.map((o) => `<option value="${o.value}">${esc(o.text)}</option>`).join('');
    if (![...br.options].some((o) => +o.value === state.chainOpt.minBranch)) state.chainOpt.minBranch = 0;
    br.value = [...br.options].find((o) => +o.value === state.chainOpt.minBranch).value;
    $('nzOverlay').checked = state.chainOpt.overlay;
    $('nzChainDir').value = state.chainOpt.dir;
    $('nzChainStyle').value = state.chainOpt.style;
    $('nzChainSumText').textContent = settingsWords().join(' · ');
  }

  /* How the chain is drawn, from the menu on the chain view's bar: on the
     grid, Z across and A down, or as a series, the way Radionuclide Decay
     Chains draws it. The chain itself does not change, nor the table; the
     panel follows (the Inventory tab's words for it). */
  function setChainStyle(style) {
    if (style !== 'grid' && style !== 'series') return;
    state.chainOpt.style = style;
    renderChainControls();
    renderChainView();
    renderPanel();
    changed();
  }

  /* Which way the chain runs, down to the daughters or up to the parents:
     the drawing, the chart, the table and the inventory all follow. */
  function setChainDir(dir) {
    if (dir !== 'up' && dir !== 'down') return;
    state.chainOpt.dir = dir;
    rebuildChain();
  }

  /* A setting the chain is built by has changed: the chain built again,
     and what shows it drawn again. */
  function rebuildChain() {
    renderChainControls();
    ui.computeChain();
    renderChainView();
    renderPanel();
    changed();
  }
  function changed() { ui.remember('setting'); saveState(); }

  /* ---------------------------------------------------------------------
     The chain saved
     --------------------------------------------------------------------- */
  const headText = (ch) => `${ch.up ? 'Parents' : 'Decay chain'} of ${plain(ch.root)}`;

  /* What the boxes' colours and the arrows' lines mean, for a picture that stands by itself: those that are in it. */
  function pictureKeys(ch, levels) {
    const theme = DOM.theme(), pal = C.PALETTE[theme], keys = [];
    const edge = (colour) => C.edgeOn(colour, DOM.cssVar('--nz-chart-bg', '#ffffff')) || undefined;
    if (state.chainOpt.style !== 'series') {
      const used = new Set(ch.nodes.filter((n) => n.kind === 'state').map((n) => C.halfLifeClass(n.st)));
      const add = (colour, text) => keys.push({ colour, text, edge: edge(colour) });
      if (used.has(-2)) add(pal.stable, 'stable');
      C.HALF_LIFE_CLASSES.forEach((c, i) => { if (used.has(i)) add(pal.halfLife[i], c.label); });
      if (used.has(-1)) add(pal.unknown, 'not known');
    } else if (levels) keys.push({ colour: DOM.cssVar('--nz-bucket', '#fff4a3'), text: levels.text, edge: DOM.cssVar('--text-secondary', '#454e59') });
    const line = { width: 1.2, dash: '4 3' }, colour = DOM.cssVar('--text-secondary', '#454e59');
    if (ch.edges.some((e) => e.inferred)) keys.push({ colour, line, text: '* not stated in ENSDF: assumed' });
    if (ch.edges.some((e) => e.pct === null)) keys.push({ colour, line, text: '? listed without a percentage' });
    return keys;
  }

  saves('chain', {
    what: 'the decay chain',
    title: () => C.asciiText(headText(state.chain)),
    /* decay-chain-238U, or parents-238U for one built going up. */
    name: () => `${state.chain.up ? 'parents' : 'decay-chain'}-${nameOf(state.chain.root).key}`,
    any: () => !!state.chain,
    picture: () => {
      const ch = state.chain;
      if (!ch) return null;
      const svg = DOM.el('svg');
      CH.render(svg, ch, { style: state.chainOpt.style, bg: DOM.cssVar('--nz-chart-bg', '#ffffff'), selected: '', still: true });
      const levels = ui.chainLevels();
      if (levels) CH.setLevels(svg, levels.shares);
      const [, branches, members] = settingsWords();
      const lines = [`${branches[0].toUpperCase()}${branches.slice(1)}, ${members}. An arrow’s share is of the decays of the nuclide it leaves.`];
      if (levels && state.chainOpt.style !== 'series') lines.push(`${levels.text[0].toUpperCase()}${levels.text.slice(1)}.`);
      return { title: headText(ch), lines, drawing: svg, keys: pictureKeys(ch, levels), keysTitle: state.chainOpt.style === 'series' ? '' : 'Half-life' };
    },
    about: () => { const [way, branches, members] = settingsWords(); return [['Chain of', nameOf(state.chain.root).text], ['Runs to', way], ['Branches', branches], ['Members', members]]; },
    tables: () => {
      const ch = state.chain, start = nameOf(ch.root).text;
      const heads = ch.up ? [`decay toward ${start}`, `reaches ${start} (% of its decays)`] : ['decay', 'reached (% of first nuclide decays)'];
      const rows = chainRows(ch).map((n) => {
        const outs = n.out.map((e) => `${e.mode} ${e.limit || (e.more ? '>=' : '')}${e.pct === null ? '?' : e.pct}% -> ${e.to.kind === 'fission' ? 'fission' : nameOf(e.to).text}${C.asciiText(viaSuffix(e))}${e.inferred ? ' (inferred)' : ''}`).join('; ');
        const reached = n === ch.root ? (ch.up ? '' : 100) : (n.cumUnknown && !n.cum ? '' : +(n.cum * 100).toPrecision(8));
        return [n.kind === 'missing' ? `${n.a}${C.ELEMENTS[n.z] ? C.ELEMENTS[n.z][0] : n.z}` : nameOf(n).text, n.z, n.a, n.k, n.st ? n.st.e : '', n.st ? (n.st.st ? 'stable' : n.st.t) : '', n.st && n.st.ts !== undefined ? n.st.ts : '', outs, reached];
      });
      return [{ name: ch.up ? 'Parents' : 'Decay chain', columns: ['member', 'Z', 'A', 'state', 'level energy keV', { name: 'half-life', text: true }, 'half-life (s)', { name: heads[0], width: 60, text: true }, heads[1]], rows }];
    },
  });

  registerActions({
    'nz:chainState': (ev, el) => { if (state.root) ui.select({ z: state.root.z, a: state.root.a, k: +el.value }, { from: 'panel' }); },
    'nz:minBranch': (ev, el) => { state.chainOpt.minBranch = +el.value; rebuildChain(); },
    'nz:minLife': (ev, el) => { state.chainOpt.life = el.value; rebuildChain(); },
    'nz:chainDir': (ev, el) => setChainDir(el.dataset.dir || el.value),
    'nz:chainStyle': (ev, el) => setChainStyle(el.value),
    /* The settings that a note under the drawing offers to change. */
    'nz:chainRare': () => { state.chainOpt.minBranch = 0; rebuildChain(); },
    'nz:chainLife': (ev, el) => { state.chainOpt.life = el.dataset.life; rebuildChain(); },
    'nz:chainRead': () => { readable(); $('nzChainSvg').querySelector('.nz-node[tabindex="0"]').focus({ preventScroll: true }); },
    'nz:chainZoomIn': () => zoom.zoomIn(),
    'nz:chainZoomOut': () => zoom.zoomOut(),
    'nz:chainWhole': () => zoom.whole(),
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    renderChainView, renderChainControls, setupChainView, setChainDir,
  });
}(EnsdfUI));
