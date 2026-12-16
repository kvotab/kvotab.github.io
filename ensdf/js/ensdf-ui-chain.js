/* ==========================================================================
   ENSDF.HTML, THE PAGE: THE DECAY-CHAIN VIEW

   The chain of the nuclide selected, or its parents, drawn (ensdf-chain.js)
   with the notes under it and the table of its members; fitted to the view,
   zoomed and dragged; the settings it is built and drawn by; and saved as
   SVG, PNG and CSV. The map of the page's files is in ensdf-ui-core.js.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // ensdf-ui-core.js
    $, esc, state, saveState, nameHtml, nucLink, supHtml, nameOf, lifeOption, chainRows, showTip, hideTip, download, cell, savePng,
    // ensdf-ui-panel.js
    renderPanel,
  } = ui;

  const C = KVOT_ENSDF_CORE;
  const CH = KVOT_ENSDF_CHAIN;
  const DOM = KVOT_ENSDF_DOM;

  /* ---------------------------------------------------------------------
     The decay-chain view
     --------------------------------------------------------------------- */
  function renderChainView() {
    const nameEl = $('nzChainTabName');
    const up = state.chainOpt.dir === 'up';
    $('nzChainTabLabel').textContent = up ? 'Parents of' : 'Decay chain';
    $('nzChainStateLabel').textContent = up ? 'Parents of' : 'Start from';
    if (!state.root || !state.idx || !state.chain) {
      nameEl.textContent = '';
      if (state.view === 'chain') {
        $('nzChainSvg').replaceChildren();
        $('nzChainTable').innerHTML = '';
        $('nzChainNote').innerHTML = `<p class="nz-dim">Choose a nuclide on the chart to see its ${up ? 'parents' : 'decay chain'}.</p>`;
        $('nzChainState').innerHTML = '';
      }
      return;
    }
    const r = state.root;
    const nuc = state.idx.get(r.z, r.a);
    nameEl.replaceChildren(DOM.supNodes(C.plainName(r.z, r.a, r.k, nuc)));
    if (state.view !== 'chain') return;
    const ch = state.chain;
    /* Which state of the first nuclide the chain starts from. */
    const stSel = $('nzChainState');
    if (nuc.s.length > 1) {
      /* An option cannot hold markup, so no superscripts at all: 234mPa, 4.5E9 y. */
      stSel.innerHTML = nuc.s.map((s, i) => `<option value="${i}">${esc(C.name(r.z, r.a, i, nuc).text)}${i ? ` (${esc(s.e)} keV)` : ''} · ${esc(C.asciiText(s.st ? 'stable' : C.halfLifeShort(s)))}</option>`).join('');
      stSel.value = String(r.k);
      stSel.closest('label').hidden = false;
    } else {
      stSel.innerHTML = '';
      stSel.closest('label').hidden = true;
    }
    const svg = $('nzChainSvg');
    const sel = state.sel ? `${state.sel.z},${state.sel.a},${state.sel.k}` : '';
    const series = state.chainOpt.style === 'series';
    svg.setAttribute('aria-label', `${up ? 'Parents' : 'Decay chain'}: ${series ? 'alpha decay straight down, beta decay across' : 'atomic number across, mass number down'}`);
    /* A series runs to the view's edges, on the view's own colour (ensdf.css). */
    svg.parentElement.dataset.style = state.chainOpt.style;
    const size = CH.render(svg, ch, {
      style: state.chainOpt.style,
      bg: series ? backdrop(svg.parentElement) : undefined,
      selected: sel,
      onPick: (n) => { if (n.kind === 'state') ui.select({ z: n.z, a: n.a, k: n.k }, { from: 'chain' }); },
      onHover: (n, ev) => {
        if (n) showTip(chainTip(n), ev.clientX, ev.clientY); else hideTip();
        ui.invPointAt(n ? n.key : null);
      },
    });
    fitChain(size, ch);
    ui.invBuckets();
    const notes = [];
    const rootName = supHtml(C.plainName(r.z, r.a, r.k, nuc));
    if (ch.up) {
      if (ch.nodes.length === 1) notes.push(`Nothing in this database decays to ${rootName}${state.chainOpt.minBranch ? ' by a branch as large as the setting keeps' : ''}.`);
      else notes.push(`Every nuclide and state whose decays come to ${rootName}, directly or through others. Only the branches that lead to it are drawn: the share on an arrow is of the decays of the nuclide it leaves, and the table gives the share of each member’s decays that reaches ${rootName}.`);
    } else if (nuc.s[r.k] && nuc.s[r.k].st) notes.push(`${rootName} is stable: there is no chain to follow.`);
    if (ch.truncated) notes.push(ch.up ? 'There are more parents than the drawing allows; the farthest have been cut off.' : 'The chain is larger than the drawing allows; it has been cut off.');
    if (ch.edges.some((e) => e.inferred)) notes.push('A dashed arrow marked * is a branch ENSDF does not state: an excited state assumed to decay by gamma emission, or a beta or electron-capture branch inferred from the Q-values.');
    if (ch.edges.some((e) => e.pct === null)) notes.push('A dashed arrow marked ? is a mode the evaluators list without a percentage.');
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
    $('nzChainNote').innerHTML = notes.length ? `<ul>${notes.map((n) => `<li>${n}</li>`).join('')}</ul>` : '';
    renderChainTable(ch);
  }

  /* The colour a drawing stands on: the first background, going out from
     it, that is not transparent. A series takes it for its own, so that it
     has no edge in the chain view. */
  function backdrop(el) {
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      const c = getComputedStyle(e).backgroundColor;
      if (c && c !== 'transparent' && !/^rgba\(.*,\s*0\)$/.test(c)) return c;
    }
    return '';
  }

  /* A chain opens with the whole of it in view, as ⤢ shows it, and stays
     so as the view changes size -- until the reader zooms it (zoomChain()),
     and then it keeps that scale while the same chain is drawn again: a box
     clicked, the theme switched, the window resized. Another start, the
     other way or the other layout opens whole again. */
  let fittedFor = '';
  let chainScale = null;   // the scale zoomed to, or null while the whole chain is in view
  function fitChain(size, ch) {
    const svg = $('nzChainSvg');
    const draw = svg.parentElement;
    if (!size || !(draw.clientWidth > 2)) return;
    const sig = ch ? `${ch.up ? 'up' : 'down'}|${ch.root.key}|${state.chainOpt.style}` : '';
    const fresh = !!(size.root && ch && sig !== fittedFor);
    if (fresh) chainScale = null;
    const scale = chainScale || wholeChainScale(size);
    svg.setAttribute('width', Math.round(size.width * scale));
    svg.setAttribute('height', Math.round(size.height * scale));
    /* A chain that is new -- not each time a box in it is clicked -- opens
       from its top left. */
    if (!fresh) return;
    fittedFor = sig;
    draw.scrollLeft = 0;
    document.querySelector('.nz-chain-scroll').scrollTop = 0;
  }

  /* Zooming the chain, as the chart zooms: by the buttons on the chain's
     bar, + and − and 0, or a pinch (the wheel with Ctrl, as browsers report
     a pinch) about the pointer. A step is a quarter; the drawing goes from
     a quarter of its size, or less where that is what shows all of it, to
     four times. */
  const CHAIN_ZOOM = 1.25;
  const CHAIN_MAX = 4;

  /* The scale at which the whole drawing -- of `size`, or as drawn -- is in
     view, at most 125 %, where a small chain would be larger. The room is
     the drawing's own box across (inside the scroll box's padding, or, for a
     series, out to its edges) and the view under its top down. */
  function wholeChainScale(size) {
    const svg = $('nzChainSvg');
    size = size || CH.drawnSize(svg);
    if (!size) return 1;
    const box = document.querySelector('.nz-chain-scroll');
    const top = svg.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    return Math.max(0.01, Math.min(1.25, (svg.parentElement.clientWidth - 2) / size.width, (box.clientHeight - top - 2) / size.height));
  }

  function setChainScale(scale) {
    const svg = $('nzChainSvg');
    const size = CH.drawnSize(svg);
    chainScale = scale;
    svg.setAttribute('width', Math.round(size.width * scale));
    svg.setAttribute('height', Math.round(size.height * scale));
  }

  /*
    Zoom the drawing by `factor`, keeping the point under (x, y) -- client
    coordinates; by default the middle of what is in view -- where it is.
    The drawing scrolls across in its own box and down with the view, so
    the two scroll positions are set apart.
  */
  function zoomChain(factor, x, y) {
    const svg = $('nzChainSvg');
    const size = CH.drawnSize(svg);
    if (!size || !svg.firstChild || state.view !== 'chain') return;
    const box = document.querySelector('.nz-chain-scroll');
    const draw = svg.parentElement;
    const r = svg.getBoundingClientRect(), b = box.getBoundingClientRect(), d = draw.getBoundingClientRect();
    const cur = r.width / size.width;
    if (!(cur > 0)) return;
    if (x === undefined) {
      x = (Math.max(r.left, d.left) + Math.min(r.right, d.right)) / 2;
      y = (Math.max(r.top, b.top) + Math.min(r.bottom, b.bottom)) / 2;
    }
    const u = (x - r.left) / cur, v = (y - r.top) / cur;
    const top = r.top - b.top + box.scrollTop;
    setChainScale(Math.max(Math.min(0.25, wholeChainScale()), Math.min(CHAIN_MAX, (chainScale || cur) * factor)));
    const now = +svg.getAttribute('width') / size.width;
    draw.scrollLeft = u * now - (x - d.left);
    box.scrollTop = top + v * now - (y - b.top);
  }

  /* The whole chain in view, from its top left, as it opened: it follows
     the view's size again until the next zoom. */
  function showWholeChain() {
    const svg = $('nzChainSvg');
    if (!svg.firstChild || state.view !== 'chain') return;
    setChainScale(wholeChainScale());
    chainScale = null;
    svg.parentElement.scrollLeft = 0;
    document.querySelector('.nz-chain-scroll').scrollTop = 0;
  }

  /* A drag moves the drawing, as on the chart: across in its own box and
     down with the view, as the scroll bars move it. It takes the left
     button pressed on the drawing, not on a scroll bar, and a move of a few
     pixels, so that a click still picks a box; the click that ends a drag
     picks none. A finger scrolls the boxes by itself. */
  function setupChainDrag() {
    const svg = $('nzChainSvg');
    const draw = svg.parentElement;
    const box = document.querySelector('.nz-chain-scroll');
    let drag = null;
    let dragged = false;
    draw.addEventListener('pointerdown', (ev) => {
      if (ev.pointerType !== 'mouse' || ev.button !== 0 || !svg.contains(ev.target)) return;
      drag = { x: ev.clientX, y: ev.clientY, left: draw.scrollLeft, top: box.scrollTop, moved: false };
    });
    const end = () => {
      if (!drag) return;
      if (drag.moved) {
        draw.classList.remove('panning');
        dragged = true;
        setTimeout(() => { dragged = false; });
      }
      drag = null;
    };
    draw.addEventListener('pointermove', (ev) => {
      if (!drag) return;
      /* The button was let go where the drawing did not hear it. */
      if (!(ev.buttons & 1)) { end(); return; }
      const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
      if (!drag.moved) {
        if (Math.hypot(dx, dy) <= 4) return;
        drag.moved = true;
        draw.setPointerCapture(ev.pointerId);
        draw.classList.add('panning');
        hideTip();
      }
      draw.scrollLeft = drag.left - dx;
      box.scrollTop = drag.top - dy;
    });
    draw.addEventListener('pointerup', end);
    draw.addEventListener('pointercancel', end);
    draw.addEventListener('click', (ev) => { if (dragged) ev.stopPropagation(); }, true);
  }


  /* The view's own ways of moving the drawing, set up once as the page
     starts: refitted to the view, zoomed by keys and by a pinch, and
     dragged. */
  function setupChainView() {
    /* Refit the chain when its container changes width. The scroll box is
       observed, not the drawing's own box, whose size follows the drawing
       and would set off a resize loop. */
    let refit = 0;
    new ResizeObserver(() => {
      if (refit) return;
      refit = requestAnimationFrame(() => {
        refit = 0;
        if (state.view !== 'chain' || !state.chain) return;
        const size = CH.drawnSize($('nzChainSvg'));
        if (size) fitChain(size);
      });
    }).observe(document.querySelector('.nz-chain-scroll'));
    /* + and − zoom the chain and 0 shows all of it, as on the chart, from
       anywhere in the chain view or from nowhere in particular -- not from a
       field, and not with Ctrl or Cmd, which zoom the page. */
    document.addEventListener('keydown', (ev) => {
      if (state.view !== 'chain' || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      const t = ev.target;
      if (t !== document.body && !(t.closest && t.closest('.nz-chainview'))) return;
      if (t.matches && t.matches('input, select, textarea, [contenteditable]')) return;
      const k = ev.key;
      if (k === '+' || k === '=') zoomChain(CHAIN_ZOOM);
      else if (k === '-' || k === '_') zoomChain(1 / CHAIN_ZOOM);
      else if (k === '0') showWholeChain();
      else return;
      ev.preventDefault();
    });
    /* A pinch zooms the drawing about the pointer; the wheel alone scrolls. */
    $('nzChainSvg').parentElement.addEventListener('wheel', (ev) => {
      if (!ev.ctrlKey) return;
      ev.preventDefault();
      const dy = ev.deltaMode === 1 ? ev.deltaY * 16 : ev.deltaY;
      zoomChain(Math.exp(-dy * 0.01), ev.clientX, ev.clientY);
    }, { passive: false });
    setupChainDrag();
  }

  /* The chain settings sit beside the view tabs, and serve both views;
     whether the chart draws the chain is on the chart's own toolbar. */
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
  }

  /* How the chain is drawn, from the menu on the chain view's bar: on the
     grid, Z across and A down, or as a series, the way Radionuclide Decay
     Chains draws it. The chain itself does not change, nor the table; the
     panel follows (the Inventory tab's words for it). */
  function setChainStyle(style) {
    if (style !== 'grid' && style !== 'series') return;
    state.chainOpt.style = style;
    $('nzChainStyle').value = style;
    renderChainView();
    renderPanel();
    saveState();
  }

  /* Which way the chain runs, from the setting beside the view tabs: the
     drawing, the chart, the table and the inventory all follow. */
  function setChainDir(dir) {
    if (dir !== 'up' && dir !== 'down') return;
    state.chainOpt.dir = dir;
    $('nzChainDir').value = dir;
    rebuildChain();
    ui.remember('dir');
    saveState();
  }

  /* A setting the chain is built by has changed: the chain built again,
     and what shows it drawn again. */
  function rebuildChain() {
    ui.computeChain();
    renderChainView();
    renderPanel();
  }

  function chainTip(n) {
    const box = document.createElement('div');
    const head = document.createElement('div');
    head.className = 'nz-tip-head';
    head.appendChild(DOM.supNodes(CH.nodeName(n)));
    box.appendChild(head);
    const line = (text) => { const d = document.createElement('div'); d.appendChild(DOM.supNodes(text)); box.appendChild(d); };
    if (n.kind === 'fission') line('Spontaneous fission');
    else if (n.kind === 'missing') line('Not in this database');
    else {
      line(n.st.st ? 'stable' : `T½ ${C.halfLifeText(n.st, true)}`);
      if (n.k > 0) line(`${n.st.e} keV`);
    }
    if (n !== state.chain.root) {
      line(state.chain.up ? `${CH.cumText(n)} of its decays reach ${CH.nodeName(state.chain.root)}` : `${CH.cumText(n)} of the decays pass through here`);
    }
    for (const e of n.out) line(`${C.modeText(e.mode)} ${CH.shareText(e)} → ${CH.nodeName(e.to)}${viaSuffix(e)}`);
    return box;
  }

  /* After an arrow in words: "via 234mPa" for one of its own, "(94.7 % via
     137mBa)" for the part of an ordinary one that went through an isomer's IT. */
  function viaSuffix(e) {
    const v = CH.viaText(e);
    return !v ? '' : e.via.length ? ` ${v}` : ` (${v})`;
  }

  function renderChainTable(ch) {
    /* Going up, a member's row has only its branches toward the start, and
       the last column the share of its decays that gets there. */
    const start = nameHtml(ch.root.z, ch.root.a, ch.root.k, ch.root.nuc);
    const heads = ch.up ? [`Decays toward ${start} by`, `Reaches ${start} (% of its decays)`] : ['Decays by', 'Reached by (% of the first nuclide’s decays)'];
    const html = [`<table class="nz-table nz-chain-tab"><thead><tr><th class="text">Member</th><th class="text">T½</th><th class="text">${heads[0]}</th><th>${heads[1]}</th></tr></thead><tbody>`];
    for (const n of chainRows(ch)) {
      const who = n.kind === 'missing' ? `${nameHtml(n.z, n.a, 0, null)} <span class="nz-dim">not in ENSDF</span>` : nucLink(n.z, n.a, n.k);
      const life = n.kind === 'missing' ? '' : supHtml(C.halfLifeText(n.st, true));
      const outs = n.out.map((e) => `${supHtml(C.modeText(e.mode))} ${supHtml(CH.shareText(e))}${e.inferred ? '*' : ''} → ${e.to.kind === 'fission' ? 'fission' : e.to.kind === 'missing' ? nameHtml(e.to.z, e.to.a, 0, null) : nameHtml(e.to.z, e.to.a, e.to.k, e.to.nuc)}${viaSuffix(e) ? ` <span class="nz-dim" title="${esc(C.asciiText(CH.edgeAbout(e)))}">${supHtml(viaSuffix(e).trim())}</span>` : ''}`).join('<br>');
      const reached = n === ch.root ? (ch.up ? '—' : '100 %') : CH.cumText(n) + (n.bounded ? ' †' : '');
      const none = n.st && n.st.st && !ch.up ? '<span class="nz-dim">stable</span>' : '<span class="nz-dim">—</span>';
      html.push(`<tr class="${n === ch.root ? 'current' : ''}"><td class="text">${who}</td><td class="text">${life}</td><td class="text">${outs || none}</td><td>${supHtml(reached)}</td></tr>`);
    }
    html.push('</tbody></table>');
    if (ch.nodes.some((n) => n.bounded)) html.push('<p class="nz-note">† Reached through a branch the evaluators give only as a limit (&lt;, ≤, &gt;, ≥); the share uses the limit’s value.</p>');
    $('nzChainTable').innerHTML = html.join('');
  }

  /* ---------------------------------------------------------------------
     The chain saved
     --------------------------------------------------------------------- */
  /* What the chain's files are called: decay-chain-238U, or parents-238U for one built going up. */
  const chainFileName = (ch, ext) => `${ch.up ? 'parents' : 'decay-chain'}-${nameOf(ch.root).key}.${ext}`;

  function chainCsv() {
    const ch = state.chain;
    if (!ch) return;
    const start = nameOf(ch.root).text;
    const heads = ch.up ? [`decay toward ${start}`, `reaches ${start} (% of its decays)`] : ['decay', 'reached (% of first nuclide decays)'];
    const rows = [['member', 'Z', 'A', 'state', 'level energy keV', 'half-life', 'half-life (s)', ...heads].map(cell).join(',')];
    for (const n of chainRows(ch)) {
      const outs = n.out.map((e) => `${e.mode} ${e.limit || (e.more ? '>=' : '')}${e.pct === null ? '?' : e.pct}% -> ${e.to.kind === 'fission' ? 'fission' : nameOf(e.to).text}${C.asciiText(viaSuffix(e))}${e.inferred ? ' (inferred)' : ''}`).join('; ');
      const reached = n === ch.root ? (ch.up ? '' : 100) : (n.cumUnknown && !n.cum ? '' : +(n.cum * 100).toPrecision(8));
      rows.push([n.kind === 'missing' ? `${n.a}${C.ELEMENTS[n.z] ? C.ELEMENTS[n.z][0] : n.z}` : nameOf(n).text, n.z, n.a, n.k, n.st ? n.st.e : '', n.st ? (n.st.st ? 'stable' : n.st.t) : '', n.st && n.st.ts !== undefined ? n.st.ts : '', outs, reached].map(cell).join(','));
    }
    download(chainFileName(ch, 'csv'), rows.join('\r\n'), 'text/csv');
  }

  function chainSvg() {
    const svg = $('nzChainSvg');
    if (!state.chain || !svg.firstChild) return;
    download(chainFileName(state.chain, 'svg'), CH.svgFile(svg), 'image/svg+xml');
  }

  function chainPng() {
    const svg = $('nzChainSvg');
    if (!state.chain || !svg.firstChild) return;
    /* The drawing's own size, however it is zoomed on screen (svgFile() writes the same). */
    const size = CH.drawnSize(svg);
    savePng(CH.svgFile(svg), Math.ceil(size.width), Math.ceil(size.height), chainFileName(state.chain, 'png'), 'ensdf:chainPng', 'drawing');
  }

  registerActions({
    'nz:chainState': (ev, el) => { if (state.root) ui.select({ z: state.root.z, a: state.root.a, k: +el.value }, { from: 'panel' }); },
    'nz:minBranch': (ev, el) => { state.chainOpt.minBranch = +el.value; rebuildChain(); saveState(); },
    'nz:minLife': (ev, el) => { state.chainOpt.life = el.value; rebuildChain(); saveState(); },
    'nz:chainDir': (ev, el) => setChainDir(el.value),
    'nz:chainStyle': (ev, el) => setChainStyle(el.value),
    'nz:chainZoomIn': () => zoomChain(CHAIN_ZOOM),
    'nz:chainZoomOut': () => zoomChain(1 / CHAIN_ZOOM),
    'nz:chainWhole': () => showWholeChain(),
    'nz:chainSvg': () => chainSvg(),
    'nz:chainPng': () => chainPng(),
    'nz:chainCsv': () => chainCsv(),
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    renderChainView, renderChainControls, setupChainView,
  });
}(EnsdfUI));
