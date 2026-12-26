/* ==========================================================================
   ENSDF.HTML, THE PAGE: THE RADIATION TAB

   What the state selected gives off as it decays: its lines drawn
   (ensdf-spectrum.js) and listed, data set by data set, or drawn and listed
   together with those of the shorter-lived daughters that follow it
   (ensdf-lines.js). A data set that concerns the state and is not of it by
   itself -- two isomers measured together, a level that is not listed --
   is shown in place of the state's own, by a button over them. A line
   picked in the chart is said in words under it, with the lines that come
   in one decay with it and a way on to the other nuclides that have a line
   there. The map of the page's files is in ensdf-ui-core.js.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // ensdf-ui-core.js
    $, esc, state, saveState, nameHtml, nucLink, supHtml, showTip, hideTip, badField, switchHtml, setSwitch, redraw,
    // ensdf-ui-save.js
    saves, showSaves, releaseId,
    // ensdf-ui-panel.js
    valUnc, tableValue, emptyHtml, noRadiation, leadOnHtml, detailFor, notLoadedHtml, figuresHtml,
  } = ui;

  const C = KVOT_ENSDF_CORE;
  const P = KVOT_ENSDF;
  const DOM = KVOT_ENSDF_DOM;
  const INV = KVOT_ENSDF_INVENTORY;
  const LINES = KVOT_ENSDF_LINES;
  const SCH = KVOT_ENSDF_SCHEME;
  const UNITS = KVOT_ENSDF_UNITS;

  /* How many lines of one kind a table lists before it asks. */
  const LINE_PAGE = 80;
  /* So many nuclides have a colour of their own in the chart; the weaker ones share a grey. */
  const HUES = 7;
  /* The half-lives under which daughters can be taken along: those a chain can be asked for, from a minute up. */
  const UNDER = C.LIFE_OPTIONS.filter((o) => o.life >= 60);
  const PARTICLE = { N: 'n', P: 'p', A: 'α', D: 'd', T: 't' };
  /* The width of the chart in a saved picture, whatever the panel's is. */
  const PICTURE = 720;

  let job = 0;
  let chart = null;        // ensdf-spectrum's, in the pane on show
  /* What is on show: {sel, src, own, others, other, who, list, options, opt, kind, sets, has, series, lost}. own the state's data
     sets; others those that concern it and are not of it by itself, other the one of them on show in place of its own, and who
     what that is of, in words; list the data sets on show; lost the mass numbers whose file did not come. */
  let now = null;
  let picked = { of: '', i: -1 };   // which of the others is on show, a place among them or -1 for the state's own; of: for which state of which database
  let held = new Set();    // the kinds of line the legend holds picked out

  const num = (s) => { const v = P.num(s === undefined || s === null ? '' : String(s)); return Number.isFinite(v) ? v : NaN; };
  const plural = (n, one, many) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;
  const keyOf = (s) => `${s.z},${s.a},${s.k}`;
  const nameOf = (s) => C.plainName(s.z, s.a, s.k, state.idx.get(s.z, s.a));
  const nucOf = (z, a) => state.idx.get(z, a);
  const stateOf = (s) => { const nuc = nucOf(s.z, s.a); return nuc && nuc.s[s.k]; };
  /* The decay a data set of a state is of, as the page names it: "ε" for one of electron capture and positrons. */
  const modeOf = (rad, s) => (now.other ? now.other.mode : SCH.modeOf(rad, stateOf(s)));
  /* What the lines on show are of: the state, or what the data set in its place is of; and the one a line is given off by. */
  const whoName = () => (now.who ? now.who.full : nameOf(now.sel));
  const fromName = (l) => (now.who ? now.who.full : nameOf(l.from));
  /* An intensity worked out here, four figures; a power of ten below a thousandth. */
  const iText = (v) => (v >= 1e-3 ? String(+v.toPrecision(4)) : INV.numText(v));

  /* ---------------------------------------------------------------------
     The daughters taken along
     --------------------------------------------------------------------- */
  /*
    What the state can be drawn with: itself alone, or with the daughters
    that live less than a half-life, down to the first that lives as long --
    each half-life that takes more of them along than the one before -- and
    last every one that lives shorter than the state does. {id, carried,
    from, text}: from is the least half-life that takes just these.
  */
  function choicesOf(sel) {
    const out = [{ id: '', carried: [], from: 0, text: 'by itself' }];
    const st = stateOf(sel);
    if (!st || st.st || !(st.ts > 0)) return out;
    const carriedAt = (life) => (C.buildChain(state.idx, sel.z, sel.a, sel.k, { minHalfLifeS: life, maxNodes: 1 }).root.carried || []).filter((c) => c.f > 0);
    /* Those that matter: 226Ra comes to 212Pb too, by a carbon-14 nucleus in three decays of a hundred thousand million. */
    const sign = (list) => list.filter((c) => c.f >= 1e-6).map((c) => c.key).sort().join(' ');
    const all = carriedAt(st.ts);
    const whole = sign(all);
    if (!whole) return out;
    let last = '', from = 0;
    for (const o of UNDER) {
      if (o.life >= st.ts) break;
      const carried = carriedAt(o.life), s = sign(carried);
      if (s === whole) { from = o.life; break; }
      if (!s || s === last) continue;
      last = s;
      out.push({ id: o.id, carried, from: o.life, text: `with daughters under ${o.span}` });
    }
    const n = whole.split(' ').length;
    out.push({ id: 'all', carried: all, from: from || st.ts, text: `with shorter-lived daughter${n === 1 ? '' : 's'}` });
    return out;
  }

  /* The choice the reader made, or as much of it as this state has: it goes with them from nuclide to nuclide. */
  function choiceOf(options) {
    const want = state.rad.with;
    if (!want) return options[0];
    if (want === 'all') return options[options.length - 1];
    const o = UNDER.find((x) => x.id === want);
    return o ? options.filter((x) => x.from <= o.life).pop() : options[0];
  }

  /* ---------------------------------------------------------------------
     The tab
     --------------------------------------------------------------------- */
  /*
    What the state's file has of it: its own data sets, those of its fission
    last, and the others, with the one of them on show in place of its own --
    the one the reader picked, or, for a state that has none of its own, the
    first of those it was measured in, unless it is to be shown with its
    daughters. It is kept while the state is on show.
  */
  function dataOf(sel, src, opt) {
    const d = detailOf(sel.a), det = d && d.nuc[sel.z];
    const own = ((det && det.rad) || []).filter((r) => r.s === sel.k && r.mode !== 'SF').concat(SCH.fissionOf(det, sel.k));
    const others = SCH.othersOf(det, sel.k, stateOf(sel));
    const of = `${src.key}|${keyOf(sel)}`;
    if (picked.of !== of) picked = { of, i: !own.length && !opt.carried.length && others.length && others[0].here ? 0 : -1 };
    return { own, others, other: others[picked.i] || null };
  }

  /* The mass numbers whose details a state's radiation is told from: its own, its daughters' for
     where a gamma ray ends, and those of the daughters taken along; or, with another data set in
     place of its own, that one's daughter. */
  function massesOf(sel, src, opt) {
    const other = state.details.has(sel.a) ? dataOf(sel, src, opt).other : null;
    if (other) return [sel.a, other.rad.under[1]];
    const st = stateOf(sel);
    const out = new Set([sel.a]);
    for (const b of (st && st.br) || []) if (b[0] !== 'SF') for (const t of b[2]) out.add(t[1]);
    for (const c of opt.carried) out.add(c.a);
    return [...out];
  }

  function renderRadiation() {
    const pane = $('nzPaneRadiation');
    if (!state.sel || !state.idx) { now = null; pane.innerHTML = emptyHtml('radiation'); return; }
    const my = ++job;
    const sel = { ...state.sel }, src = state.source;
    const options = choicesOf(sel), opt = choiceOf(options);
    const lost = new Set();
    const go = () => {
      if (my !== job || state.source !== src || state.tab !== 'radiation') return;
      const missing = massesOf(sel, src, opt).filter((a) => !state.details.has(a) && !lost.has(a));
      if (!missing.length) { show(sel, src, options, opt, lost); return; }
      /* Of the same nuclide what is there stays until the rest has come. */
      if (!now || now.src !== src || keyOf(now.sel) !== keyOf(sel)) { now = null; pane.innerHTML = '<p class="nz-dim">Loading…</p>'; }
      /* Without a daughter's file the tab has less in it, and says so: what the state's own file gives is there. What that has may ask for one more. */
      Promise.all(missing.map((a) => detailFor(a).catch((e) => { if (a === sel.a) throw e; lost.add(a); ignoreFailure('ensdf:radiation', e); }))).then(go).catch((e) => {
        /* Of one that is not on show any longer there is nothing to tell. */
        if (my !== job || state.source !== src) { ignoreFailure('ensdf:detail', e); return; }
        now = null;
        pane.innerHTML = notLoadedHtml();
        showSaves();
        reportFailure('ensdf:detail', e, { userMessage: 'The detailed data could not be loaded.' });
      });
    };
    go();
  }

  const detailOf = (a) => state.details.get(a) || null;

  function show(sel, src, options, chosen, lost) {
    const pane = $('nzPaneRadiation');
    const again = !!now && now.src === src && keyOf(now.sel) === keyOf(sel) && !!$('nzRadTables');
    const { own, others, other } = dataOf(sel, src, chosen);
    const opt = other ? options[0] : chosen, set = other ? other.rad : undefined;
    const sets = { g: LINES.spectrum(sel, opt.carried, detailOf, 'g', set), a: LINES.spectrum(sel, opt.carried, detailOf, 'a', set) };
    const has = ['g', 'a'].filter((k) => sets[k].lines.length);
    const kind = has.includes(state.rad.kind) ? state.rad.kind : has[0] || 'g';
    now = { sel, src, own, others, other, who: other ? SCH.whose(set, sel, nucOf) : null, list: other ? [set] : own, options, opt, kind, sets, has, lost };
    now.series = seriesOf(sel, opt, sets[kind].lines);
    if (!again) held = new Set();
    /* The frame is made once for a nuclide, so that the menus in it are not drawn again under the hand. */
    if (!again) {
      const empty = !own.length && !others.length && options.length === 1;
      pane.innerHTML = empty ? `<h3 class="nz-sr">Radiation</h3><p>${noRadiation(sel, others)}</p>${leadOnHtml(sel)}` : `<h3 class="nz-sr">Radiation</h3>
        <p id="nzRadNone" hidden></p>
        <div class="nz-decays nz-rad-sets" id="nzRadSets" role="group" aria-label="Whose radiation is shown" hidden></div>
        <p class="nz-rad-whose" id="nzRadWhose" role="status" hidden></p>
        <div class="nz-rad-bar">
          <select id="nzRadKind" data-on-change="nz:radKind" aria-label="Which radiation is drawn"><option value="g">γ rays</option><option value="a">α particles</option></select>
          <select id="nzRadWith" data-on-change="nz:radWith" aria-label="By itself, or with the daughters that follow it"></select>
          <span id="nzRadScale">${switchHtml('Scale', 'nz:radLog', [['log', 'log'], ['linear', 'linear']], state.rad.log ? 'log' : 'linear')}</span>
        </div>
        <p class="nz-rad-lost" id="nzRadLost" role="status" hidden></p>
        <div class="nz-rad-chart" id="nzRadChart"></div>
        <div class="nz-rad-keys" id="nzRadKeys" role="group" aria-label="What the colours are"></div>
        <p class="nz-rad-line" id="nzRadLine" role="status" aria-live="polite"></p>
        <div class="nz-rad-range" id="nzRadRange"><label>From <input type="text" id="nzRadFrom" inputmode="decimal" autocomplete="off" data-on-change="nz:radRange" data-on-keydown="nz:radRangeKey" /></label> <label>to <input type="text" id="nzRadTo" inputmode="decimal" autocomplete="off" data-on-change="nz:radRange" data-on-keydown="nz:radRangeKey" /></label> keV <button type="button" class="nz-link" id="nzRadWhole" data-on-click="nz:radWhole">All of them</button><span class="nz-bad" id="nzRadBad" role="alert" hidden></span></div>
        <div class="nz-rad-sort" id="nzRadSort">${switchHtml('Sort by', 'nz:radSort', [['energy', 'energy'], ['intensity', 'intensity']], state.radSort)}</div>
        <div id="nzRadTables"></div>`;
      chart = null;
      if (empty) { showSaves(); return; }
      $('nzRadWith').innerHTML = options.map((o) => `<option value="${esc(o.id)}">${esc(o.text)}</option>`).join('');
      watchKeys();
    }
    if (!$('nzRadTables')) return;
    drawTools();
    drawSets();
    drawLost();
    drawSpectrum();
    drawTables();
    showSaves();
  }

  /* Whose radiation is on show, where there is a choice: a button for the state itself -- its data sets, or its
     daughters' where it has none -- and one for each of the others. Under them, what the one on show is of. */
  function drawSets() {
    const { sel, own, others, other, who, options } = now;
    const box = $('nzRadSets'), none = $('nzRadNone'), says = $('nzRadWhose');
    const itself = own.length > 0 || options.length > 1;
    none.hidden = own.length > 0 || !!other;
    if (!none.hidden) none.innerHTML = `${noRadiation(sel, others)}${others.length && !itself ? ' The database also has:' : ''}`;
    box.hidden = !others.length || (!itself && others.length === 1 && others[0].here);
    if (!box.hidden && !box.children.length) {
      const button = (i, html) => `<button type="button" class="nz-decay" data-on-click="nz:radSet" data-i="${i}">${html}</button>`;
      box.innerHTML = (itself ? button(-1, nameHtml(sel.z, sel.a, sel.k, nucOf(sel.z, sel.a))) : '')
        + others.map((o, i) => button(i, `<b>${supHtml(C.modeText(o.mode))}</b> ${supHtml(SCH.whose(o.rad, sel, nucOf).tag)}`)).join('');
    }
    for (const b of box.children) b.setAttribute('aria-pressed', String(+b.dataset.i === picked.i));
    says.hidden = !who;
    says.innerHTML = who ? supHtml(who.text) : '';
  }

  /* The daughters taken along whose lines are not here, as their file did not come. */
  const without = () => now.opt.carried.filter((c) => now.lost.has(c.a) && c.f >= 1e-6);

  /* That, said over the chart, with a way to ask for the file again. */
  function drawLost() {
    const box = $('nzRadLost'), names = without().map((c) => nameHtml(c.z, c.a, c.k, state.idx.get(c.z, c.a)));
    box.hidden = !now.lost.size;
    box.innerHTML = box.hidden ? '' : `${names.length ? `The lines of ${names.join(', ')} are not here: their data could not be loaded.` : 'The levels of the daughter could not be loaded, so a few γ rays may lack the level they end in.'} <button type="button" class="nz-link" data-on-click="nz:paneAgain">Try again</button>`;
  }

  /* The bar as the choices are: what there is only one of is not a choice. */
  function drawTools() {
    if (!$('nzRadTables')) return;
    const any = !!now.has.length, alone = now.options.length < 2 || !!now.other;
    $('nzRadKind').hidden = now.has.length < 2;
    $('nzRadKind').value = now.kind;
    $('nzRadWith').hidden = alone;
    $('nzRadWith').value = now.opt.id;
    $('nzRadScale').hidden = !any;
    setSwitch($('nzRadScale'), state.rad.log ? 'log' : 'linear');
    $('nzRadScale').closest('.nz-rad-bar').hidden = !any && alone;
    setSwitch($('nzRadSort'), state.radSort);
  }

  /* ---------------------------------------------------------------------
     The chart
     --------------------------------------------------------------------- */
  /*
    What the colours are. By itself, a state's lines go by the way of decay
    that gives them, in the colours the chart of nuclides has for them; with
    daughters, by the nuclide: the state itself and those with the strongest
    lines each have a colour, handed out in the order of the chain, and the
    rest are grey.
    {of(line): key, all: [{key, color, label}]}.
  */
  function seriesOf(sel, opt, lines) {
    const theme = DOM.theme(), ground = DOM.cssVar('--bg-surface', '#f8f9fb');
    if (!opt.carried.length) {
      const modeHere = (l) => modeOf(l.rad, sel);
      const modes = [...new Set(lines.map(modeHere))];
      /* A line is a stroke, and has to stand out from its ground more than a cell of the chart does. */
      const color = (m) => { const c = C.PALETTE[theme].mode[C.primaryMode({ br: [[m, 100]] })] || C.PALETTE[theme].mode.other; return C.edgeOn(c, ground) || c; };
      return { of: modeHere, all: modes.map((m) => ({ key: m, color: color(m), label: `after ${C.modeText(m)}` })) };
    }
    const most = new Map();
    for (const l of lines) { const k = keyOf(l.from); most.set(k, Math.max(most.get(k) || 0, l.i)); }
    const order = [sel, ...opt.carried].filter((m) => most.has(keyOf(m)));
    /* Not one whose strongest line is a hundred thousand times weaker than the strongest of all. */
    const top = Math.max(...most.values()), own = keyOf(sel);
    const strong = new Set([...most].filter(([, i]) => i > 1e-5 * top).sort((p, q) => (q[0] === own) - (p[0] === own) || q[1] - p[1]).slice(0, order.length <= HUES + 1 ? HUES + 1 : HUES).map(([k]) => k));
    const all = [];
    for (const m of order) if (strong.has(keyOf(m))) all.push({ key: keyOf(m), color: INV.lineStyle(all.length, theme, ground).color, label: nameOf(m) });
    const rest = order.length - all.length;
    if (rest) all.push({ key: 'rest', color: DOM.cssVar('--text-muted', '#5d6773'), label: plural(rest, 'other', 'others') });
    return { of: (l) => (strong.has(keyOf(l.from)) ? keyOf(l.from) : 'rest'), all };
  }

  /* What an intensity is, and one said with it: "85.1 2 per 100 decays of ¹³⁷Cs", "relative intensity 34 3". */
  const unitText = () => { const s = now.sets[now.kind]; return s.shares ? 'relative to the others from the same level' : s.relative ? 'relative' : `per 100 decays of ${whoName()}`; };
  const strengthText = (v) => { const s = now.sets[now.kind]; return s.shares ? `intensity ${v} ${unitText()}` : s.relative ? `relative intensity ${v}` : `${v} ${unitText()}`; };
  /* What is on the chart, named: "¹³⁷Cs with shorter-lived daughters", "¹⁰⁸In + ¹⁰⁸ᵐIn". */
  const chartOf = () => (now.who ? whoName() : `${nameOf(now.sel)} ${now.opt.text}`);
  const kindText = () => (now.kind === 'a' ? 'α particles' : 'γ rays');

  /* What the chart is drawn of; with other colours, for a picture. */
  function drawingOf(series) {
    const set = now.sets[now.kind], n = set.lines.length;
    const lines = set.lines.map((l) => ({ e: l.e, i: l.i, made: l.made, key: series.of(l), line: l }));
    const top = lines.reduce((p, q) => (q.i > p.i ? q : p));
    return {
      lines, log: state.rad.log, close: now.kind === 'a', kinds: series.all.filter((s) => lines.some((l) => l.key === s.key)),
      xTitle: `${now.kind === 'a' ? 'α' : 'γ'} energy (keV)`, yTitle: set.relative && !set.shares ? 'Relative intensity' : `Intensity, ${unitText()}`,
      what: [now.src.key, keyOf(now.sel), picked.i, now.opt.id, now.kind].join('|'),
      label: C.asciiText(`The ${kindText()} of ${chartOf()}: ${plural(n, 'line', 'lines')} from ${+set.lines[0].e.toPrecision(5)} to ${+set.lines[n - 1].e.toPrecision(5)} keV, the strongest at ${+top.e.toPrecision(6)} keV, ${strengthText(iText(top.i))}. The arrow keys go from line to line, and the tables below list them.`),
    };
  }

  function drawSpectrum() {
    const host = $('nzRadChart');
    const n = now.sets[now.kind].lines.length;
    host.hidden = !n;
    $('nzRadLine').hidden = !n;
    $('nzRadRange').hidden = !n;
    if (!n) { chart = null; host.replaceChildren(); $('nzRadKeys').replaceChildren(); return; }
    if (!chart) {
      host.replaceChildren();
      chart = KVOT_ENSDF_SPECTRUM.createSpectrum(host, {
        onPoint: (l, ev) => { if (l) showTip(lineTip(l.line), ev.clientX, ev.clientY); else hideTip(); },
        onPick: () => drawLine(),
        onRange: () => { hideTip(); drawKeys(); drawLine(); },
      });
    }
    const drawing = drawingOf(now.series);
    chart.render(drawing);
    held = new Set([...held].filter((k) => drawing.lines.some((l) => l.key === k)));
    drawKeys();
    drawLine();
  }

  /* What the colours are, each a button: pointed at, its lines are picked out; pressed, they stay so. */
  function drawKeys() {
    /* The colours there are to see, and those held: the weakest nuclides of a chain may have no line that shows. */
    const kinds = now.series.all.filter((s) => held.has(s.key) || chart.kinds.includes(s.key));
    const swatch = (s) => `<span class="nz-spec-sw" style="background:${esc(s.color)}"></span>`;
    redraw($('nzRadKeys'), () => { $('nzRadKeys').innerHTML = kinds.length < 2 ? '' : kinds.map((s) => `<button type="button" class="nz-spec-key" data-on-click="nz:radHold" data-key="${esc(s.key)}" aria-pressed="${held.has(s.key)}">${swatch(s)}<span>${supHtml(s.label)}</span></button>`).join(''); });
    chart.setOnly(held);
  }

  function watchKeys() {
    const box = $('nzRadKeys');
    const only = (key) => { if (chart) chart.setOnly(key ? new Set([...held, key]) : held); };
    box.addEventListener('pointerover', (ev) => { if (ev.pointerType === 'touch') return; const b = ev.target.closest('[data-key]'); only(b && b.dataset.key); });
    box.addEventListener('pointerleave', () => only(null));
  }

  /* Where a line of a data set stands among the levels: "1332.508 → 0.0". */
  const ends = new WeakMap();   // data set -> where each of its gamma rays ends
  function endOf(l) {
    if (l.made) return '';
    if (now.kind === 'a') return l.row[4] || '';
    if (!ends.has(l.rad)) ends.set(l.rad, finalsOf(l.rad));
    return ends.get(l.rad)[l.rad.g.indexOf(l.row)] || '';
  }
  /* Where the gamma rays of a data set end (ensdf-scheme.js). The daughter's file may not have come: then by their energies alone. */
  function finalsOf(rad) {
    if (rad.mode === 'SF') return [];
    const d = detailOf(rad.under[1]);
    return SCH.finals(rad, d && d.nuc[rad.under[0]]);
  }

  const withUnc = (v, u) => { const p = C.valueParts(v, u); return `${p.q ? `${p.q} ` : ''}${p.value}${p.unc ? ` ${p.unc}` : p.plus ? ` +${p.plus}−${p.minus}` : ''}`; };
  const energyOf = (l) => (l.made ? '511.0' : withUnc(DOM.energyText(l.row[0], l.row[1]), l.row[1]));
  /* The intensity as the file has it where it is the state's own, and worked out where it is a daughter's at its share. */
  const strengthOf = (l) => (l.made || l.f !== 1 ? `${signOf(l)}${iText(l.i)}` : withUnc(l.row[2], l.row[3]));
  /* What an intensity worked out is, by what the file says of it and of the share: at least, about. */
  const signOf = (l) => { const s = LINES.signOf(l); return s && `${s} `; };
  const byText = (l) => (l.made ? `annihilation of the positrons of ${fromName(l)}` : `${fromName(l)}, ${C.modeText(modeOf(l.rad, l.from))} decay`);

  function lineTip(l) {
    const box = document.createElement('div');
    const line = (text, cls) => { const d = document.createElement('div'); if (cls) d.className = cls; d.appendChild(DOM.supNodes(text)); box.appendChild(d); };
    line(`${now.kind === 'a' ? 'α' : l.made ? 'annihilation' : 'γ'} ${energyOf(l)} keV`, 'nz-tip-head');
    line(strengthText(strengthOf(l)));
    line(byText(l));
    if (!l.made) {
      const to = endOf(l);
      if (now.kind === 'a') { if (to) line(`to the level at ${DOM.energyText(to)} keV`, 'nz-tip-dim'); } else if (l.row[5]) line(`${DOM.energyText(l.row[5])} → ${DOM.energyText(to) || '?'} keV${l.row[4] ? `, ${l.row[4]}` : ''}`, 'nz-tip-dim');
    }
    return box;
  }

  /* The gamma rays that come in one decay with one of a data set, the strongest first: none for one whose place among the
     levels is not known, or that is not a gamma ray. */
  const schemes = new WeakMap();   // data set -> its levels and rays (ensdf-scheme.js)
  function withIt(l) {
    if (now.kind !== 'g' || l.made || l.rad.mode === 'SF') return [];
    if (!schemes.has(l.rad)) { const d = detailOf(l.rad.under[1]); schemes.set(l.rad, SCH.scheme(l.rad, d && d.nuc[l.rad.under[0]])); }
    const s = schemes.get(l.rad), i = s.rays.findIndex((r) => r.row === l.row);
    if (i < 0) return [];
    const c = SCH.cascade(s, i);
    return [...c.before, ...c.after].map((j) => s.rays[j]).sort((p, q) => (q.i || 0) - (p.i || 0));
  }

  /* The line under the chart: the line picked, or the part shown, or what can be done. */
  function drawLine() {
    const box = $('nzRadLine');
    if (!chart || !box) return;
    const out = [];
    const p = chart.picked && chart.picked.line;
    if (p) {
      const rays = withIt(p);
      out.push(`<b>${supHtml(energyOf(p))} keV</b>, ${supHtml(strengthText(strengthOf(p)))}: ${supHtml(byText(p))}.${rays.length ? ` In one decay with ${rays.slice(0, 5).map((r) => esc(DOM.energyText(r.row[0]))).join(', ')}${rays.length > 5 ? ` and ${rays.length - 5} more` : ''}.` : ''} <button type="button" class="nz-link" data-on-click="nz:radFind" data-e="${p.e}">Which nuclides have a line here?</button>`);
    }
    const { seen, drawn } = chart.counts;
    if (chart.range) out.push(`${plural(seen, 'line', 'lines')} in the part shown.`);
    else if (!p) out.push('<span class="nz-dim">Click a line to look it up. Drag across the chart to see a part of it.</span>');
    if (seen > drawn) out.push(`<span class="nz-dim">${plural(seen - drawn, 'line is', 'lines are')} too weak to show beside the strongest.</span>`);
    redraw(box, () => { box.innerHTML = out.join(' '); }, () => chart.svg);
    drawRange();
  }

  /* The part shown, in the fields under the chart: as typed, or as dragged. Not while one is typed in. */
  function drawRange() {
    const [from, to] = [$('nzRadFrom'), $('nzRadTo')];
    $('nzRadWhole').hidden = !chart.range;
    if (document.activeElement === from || document.activeElement === to) return;
    const text = (v) => String(+v.toPrecision(5));
    from.value = chart.range ? text(chart.range[0]) : '';
    to.value = chart.range ? text(chart.range[1]) : '';
    from.placeholder = '0';
    to.placeholder = String(Math.ceil(now.sets[now.kind].lines[now.sets[now.kind].lines.length - 1].e));
    for (const f of [from, to]) badField(f, '', $('nzRadBad'));
  }
  function takeRange() {
    if (!chart) return;
    const [from, to] = [$('nzRadFrom'), $('nzRadTo')], [a, b] = [from, to].map((f) => UNITS.number(f.value));
    const all = now.sets[now.kind].lines, last = all[all.length - 1].e;
    badField(from, '', $('nzRadBad'));
    badField(to, '', $('nzRadBad'));
    const bad = [[from, a], [to, b]].find(([, v]) => v !== null && !(v >= 0));
    if (bad) { badField(bad[0], 'An energy is a number of keV.', $('nzRadBad')); return; }
    if (a === null && b === null) { if (chart.range) chart.setRange(null); return; }
    const part = [a ?? 0, b ?? Math.max(last * 1.04, (a ?? 0) + 1)];
    if (!(part[1] > part[0])) { badField(to, 'The second energy is to be the higher.', $('nzRadBad')); return; }
    if (!all.some((l) => l.e >= part[0] && l.e <= part[1])) { badField(to, 'There is no line between these.', $('nzRadBad')); return; }
    if (!chart.range || chart.range[0] !== part[0] || chart.range[1] !== part[1]) chart.setRange(part);
  }

  /* ---------------------------------------------------------------------
     The tables
     --------------------------------------------------------------------- */
  /* Rows in the order asked for: the strongest first, or the lowest energy. Branches
     without an energy of their own go by the level they feed, the highest first: the
     higher the level, the less energy is left for what feeds it. */
  function ordered(rows, iE, iI, iLevel) {
    const key = new Map();
    const by = (f, down) => { for (const r of rows) { const v = f(r); key.set(r, Number.isFinite(v) ? (down ? -v : v) : Infinity); } return rows.slice().sort((p, q) => key.get(p) - key.get(q) || 0); };
    if (state.radSort === 'intensity') return by((r) => num(r[iI]), true);
    const level = (r) => { const l = SCH.levelEnergy(r[iLevel]); return l ? l.e : NaN; };
    if (iE !== null && rows.every((r) => Number.isFinite(num(r[iE])))) return by((r) => num(r[iE]), false);
    return by(level, true);
  }

  /* head: the headings, [text, whether the column has text in it]. */
  function table(label, count, head, sorted, cellsOf) {
    const n = state.radAll ? sorted.length : Math.min(sorted.length, LINE_PAGE);
    const rest = sorted.length - n;
    return `<div class="nz-table-wrap"><table class="nz-table"><caption>${label} <span class="nz-dim">(${count})</span></caption><thead><tr>${head.map(([t, isText]) => `<th scope="col"${isText ? ' class="text"' : ''}>${t}</th>`).join('')}</tr></thead><tbody>${
      sorted.slice(0, n).map((x) => `<tr>${cellsOf(x)}</tr>`).join('')}</tbody></table></div>${
      rest ? `<p class="nz-note">${rest.toLocaleString('en')} more: <button type="button" class="nz-link" data-on-click="nz:radAll" data-rest="not listed.">show all</button></p>` : ''}`;
  }

  function drawTables() {
    const together = !!now.opt.carried.length;
    $('nzRadSort').hidden = !(together ? now.has.length : now.list.length);
    redraw($('nzRadTables'), () => {
      $('nzRadTables').innerHTML = together || now.list.length ? (together ? togetherHtml() : ownHtml()) + figuresHtml(examples()) + `<ul class="nz-note nz-rad-notes">${notes().map((n) => `<li>${n}</li>`).join('')}</ul>` : '';
    }, () => $('nzRadSort').querySelector('[aria-pressed="true"]'));
  }

  /* Values to tell the small figures by: the strongest line's energy, then those of any other. */
  function examples() {
    const strong = now.sets[now.kind].lines.filter((l) => !l.made).sort((p, q) => q.i - p.i).slice(0, 20).map((l) => [l.row[0], l.row[1], 'keV']);
    return strong.concat(now.list.slice(0, 5).map((r) => [r.qp, r.dqp, 'keV']));
  }

  /* What a decay to a level has left for its particles, keV: the energy there is less the level fed, and less another part. '' where nothing is known. */
  function leftFor(r, level, less = 0) {
    const l = SCH.levelEnergy(level);
    const e = l && !l.off ? SCH.energyOf(r, now.sel.k, stateOf(now.sel)) - l.e - less : NaN;
    return e > 0 ? String(+e.toPrecision(6)) : '';
  }
  /* An end point, keV: the file's, or where it gives none, what there is left. */
  const endPoint = (r, x) => (x[0] ? { v: x[0], u: x[1], given: true } : { v: leftFor(r, x[5]), u: '', given: false });
  /* That of positrons, which the file does not give: the energy of such a branch there is that of electron capture, and a pair of
     electrons more. */
  const PAIR = 1021.998;

  /* What is said of γ rays whose intensities are not per 100 decays; shares: they are relative only to the others from their level. */
  const relativeText = (shares) => (shares
    ? 'The data set gives each γ ray relative to the others from the same level, and not to the decays: those from different levels cannot be compared.'
    : 'The data set gives no normalisation for its γ rays, so their intensities are relative.');

  /* The data sets on show, a table for each kind of radiation in each. */
  function ownHtml() {
    const { list, sel } = now;
    const html = [];
    /* Spontaneous fission is filed fragment by fragment: one data set per
       fission product, each with that fragment's gamma rays. They are
       folded into one group so the rest of the radiation stays in view. */
    const sf = list.filter((r) => r.mode === 'SF');
    const others = list.filter((r) => r.mode !== 'SF');
    const vu = tableValue;
    const lv = (text) => esc(DOM.energyText(text));
    for (const r of others.concat(sf)) {
      if (r === sf[0]) html.push(`<details class="nz-sf"><summary>Spontaneous fission: γ rays of ${plural(sf.length, 'fission fragment', 'fission fragments')}</summary>`);
      const under = nameHtml(r.under[0], r.under[1], 0, state.idx.get(r.under[0], r.under[1]));
      html.push(`<section class="nz-rad"><h4>${r.mode === 'SF' ? `The fragment ${under}` : `${supHtml(C.modeText(modeOf(r, sel)))} decay to ${under}`}</h4><div class="nz-sub">data set <span class="nz-raw">${esc(r.dsid)}</span>${r.br ? ` · branching ${vu(r.br, r.dbr)}` : ''}${r.qp ? ` · Q = ${valUnc(r.qp, r.dqp, 'keV')}` : ''}</div>`);
      /* What it is of, where that is not plain: the one in place of the state's own has said so over the chart. */
      const w = now.other ? null : SCH.whose(r, sel, nucOf);
      if (w) html.push(`<p class="nz-note">${supHtml(w.text)}</p>`);
      const block = (label, head, rows, [iE, iI, iLevel], cellsOf) => { if (rows && rows.length) html.push(table(label, rows.length, head, ordered(rows, iE, iI, iLevel), cellsOf)); };
      const to = (r.g || []).length ? finalsOf(r) : [];
      block('γ rays', [['E<sub>γ</sub> (keV)'], [`I<sub>γ</sub> (${r.grel === 2 ? 'in its level' : r.grel ? 'relative' : '% per decay'})`], ['Mult.', true], ['From → to level (keV)']], r.g, [0, 2, 5],
        (g) => `<td>${vu(DOM.energyText(g[0], g[1]), g[1])}</td><td>${vu(g[2], g[3])}</td><td class="text">${esc(g[4] || '')}</td><td>${lv(g[5])}${to.length && g[5] ? ` → ${lv(to[r.g.indexOf(g)]) || '?'}` : ''}</td>`);
      block('α particles', [['E<sub>α</sub> (keV)'], ['I<sub>α</sub> (% per decay)'], ['To level (keV)'], ['HF']], r.al, [0, 2, 4],
        (x) => `<td>${vu(x[0], x[1])}</td><td>${vu(x[2], x[3])}</td><td>${lv(x[4])}</td><td>${vu(x[5])}</td>`);
      block('β<sup>−</sup> branches', [['E<sub>max</sub> (keV)'], ['E<sub>mean</sub> (keV)'], ['I<sub>β</sub> (% per decay)'], ['To level (keV)'], ['log ft']], r.b, [null, 3, 5],
        (x) => { const e = endPoint(r, x); return `<td>${vu(e.v, e.u)}${e.v && !e.given ? '*' : ''}</td><td>${vu(x[2])}</td><td>${vu(x[3], x[4])}</td><td>${lv(x[5])}</td><td>${vu(x[6])}</td>`; });
      block('ε and β<sup>+</sup> branches', [['I<sub>β+</sub> (%)'], ['I<sub>ε</sub> (%)'], ['E<sub>mean</sub>(β<sup>+</sup>) (keV)'], ['To level (keV)'], ['log ft']], r.ec, [null, 3, 6],
        (x) => `<td>${vu(x[1], x[2])}</td><td>${vu(x[3], x[4])}</td><td>${vu(x[5])}</td><td>${lv(x[6])}</td><td>${vu(x[7])}</td>`);
      block('Particles', [['Particle', true], ['E (keV)'], ['I'], ['To level (keV)']], r.p, [1, 3, 5],
        (x) => `<td class="text">${esc(PARTICLE[x[0]] || x[0])}</td><td>${vu(x[1], x[2])}</td><td>${vu(x[3], x[4])}</td><td>${lv(x[5])}</td>`);
      if (r.grel) html.push(`<p class="nz-note">${relativeText(r.grel === 2)}</p>`);
      html.push('</section>');
    }
    if (sf.length) html.push('</details>');
    return html.join('');
  }

  /* The lines on the chart, of the state and its daughters together. */
  function togetherHtml() {
    const lines = now.sets[now.kind].lines;
    if (!lines.length) return `<p class="nz-dim">None of them has a γ ray or an α particle with an intensity in this database.</p>`;
    const sorted = state.radSort === 'intensity' ? lines.slice().sort((p, q) => q.i - p.i) : lines;
    const s = now.kind === 'a' ? 'α' : 'γ';
    return table(`${now.kind === 'a' ? 'α particles' : 'γ rays'} per 100 decays of ${supHtml(nameOf(now.sel))}`, lines.length,
      [[`E<sub>${s}</sub> (keV)`], [`I<sub>${s}</sub> (%)`], ['Given off by', true], ['Decay', true]], sorted,
      (l) => `<td>${l.made ? '511.0' : tableValue(DOM.energyText(l.row[0], l.row[1]), l.row[1])}</td><td>${signOf(l)}${supHtml(iText(l.i))}</td><td class="text">${nucLink(l.from.z, l.from.a, l.from.k)}</td><td class="text">${l.made ? '<span class="nz-dim">annihilation</span>' : supHtml(C.modeText(modeOf(l.rad, l.from)))}</td>`);
  }

  function notes() {
    const out = [];
    const { opt, sel, list, sets, kind } = now;
    const who = nameHtml(sel.z, sel.a, sel.k, state.idx.get(sel.z, sel.a));
    if (opt.carried.length) {
      const parts = opt.carried.filter((c) => c.f >= 1e-6).map((c) => `${nucLink(c.z, c.a, c.k)}${c.f > 0.9995 && c.f < 1.0005 ? '' : ` ${c.more ? '≥ ' : ''}${supHtml(C.pctText(c.f * 100))}`}`);
      out.push(`Taken along: ${parts.join(', ')}. Each line is at the share of the decays of ${who} that passes through the nuclide that gives it off: what is counted once the daughters decay as fast as they are made. The tables of each nuclide’s own data sets are on its own Radiation tab.`);
    }
    const made = sets.g.lines.filter((l) => l.made);
    if (made.length && kind === 'g') {
      const { i, over } = made[0], alone = !opt.carried.length;
      out.push(`The annihilation line at 511.0 keV${alone ? `, ${supHtml(iText(i))} per 100 decays,` : ''} is worked out here, two photons for each positron: ENSDF has no record of it.${alone && over ? ` The positrons in the data set add up to ${String(+over.toPrecision(4))} per 100 decays; one is counted for each decay.` : ''}`);
    }
    /* A decay that two data sets tell of (ensdf-lines.js once()). */
    if (now.has.length) for (const t of sets[kind].twice) out.push(`The ${supHtml(C.modeText(modeOf(t.rad, t.from)))} decay of ${nameHtml(t.from.z, t.from.a, t.from.k, state.idx.get(t.from.z, t.from.a))} is in the database twice over. The chart has the lines of the data set <span class="nz-raw">${esc(t.by.dsid)}</span>${opt.carried.length ? '' : ', and the tables have those of both'}.`);
    const { limit, none, relative } = sets[kind].left;
    const less = [limit ? `${limit} given only as an upper limit` : '', none ? `${none} with no intensity in the file` : '', relative ? `${relative} of a data set with relative intensities only` : ''].filter(Boolean);
    if (now.has.length && less.length) out.push(`Not on the chart: ${less.join(', ')}.`);
    if (!opt.carried.length && list.some((r) => (r.b || []).some((x) => !x[0] && endPoint(r, x).v))) out.push('An end point E<sub>max</sub> with an asterisk is worked out, the Q-value less the level fed: ENSDF gives one only where it was measured.');
    out.push('X-rays and conversion electrons are not records in ENSDF and are not listed.');
    return out;
  }

  /* ---------------------------------------------------------------------
     The tab saved
     --------------------------------------------------------------------- */
  const asciiName = (z, a, k) => C.name(z, a, k, state.idx.get(z, a)).text;
  /* "ensdf-260901-60Co-radiation", a picture "ensdf-260901-60Co-gamma". */
  const fileName = (how) => `ensdf-${releaseId()}-${C.name(now.sel.z, now.sel.a, now.sel.k, state.idx.get(now.sel.z, now.sel.a)).key}${now.who ? SCH.tagForFile(now.who) : ''}-${how === 'png' || how === 'svg' ? (now.kind === 'a' ? 'alpha' : 'gamma') : 'radiation'}${now.opt.carried.length ? '-with-daughters' : ''}`;

  /* The chart drawn once more by itself, in the colours of the theme that is on just then, as wide as a page. */
  function picture() {
    if (!now || !chart) return null;
    const series = seriesOf(now.sel, now.opt, now.sets[now.kind].lines);
    const made = KVOT_ENSDF_SPECTRUM.createSpectrum(document.createElement('div'), { width: PICTURE });
    const drawing = drawingOf(series);
    made.render(drawing);
    if (chart.range) made.setRange(chart.range);
    made.setOnly(held);
    const less = without().map(nameOf);
    const shown = drawing.kinds.filter((k) => made.kinds.includes(k.key));
    return {
      title: `The ${kindText()} of ${chartOf()}`,
      lines: less.length ? [`Without the lines of ${less.join(', ')}, whose data could not be loaded.`] : [],
      drawing: made.svg,
      keys: shown.length > 1 ? shown.map((k) => ({ text: k.label, colour: k.color, line: { width: 3 } })) : [],
    };
  }

  saves('radiation', {
    what: 'the radiation',
    any: () => !!now && state.tab === 'radiation' && (now.list.length > 0 || now.has.length > 0),
    title: () => (now.opt.carried.length ? `The lines of ${asciiName(now.sel.z, now.sel.a, now.sel.k)} with its daughters` : `The radiation of ${now.who ? C.asciiText(now.who.full) : asciiName(now.sel.z, now.sel.a, now.sel.k)}`),
    name: fileName,
    picture,
    about: () => {
      if (!now.opt.carried.length) return [];
      return [['daughters', now.opt.id === 'all' ? `every one that lives shorter than ${asciiName(now.sel.z, now.sel.a, now.sel.k)}, down to the first that does not` : now.opt.text],
        ...(without().length ? [['not in this file', `the lines of ${without().map((c) => asciiName(c.z, c.a, c.k)).join(', ')}, whose data could not be loaded`]] : [])];
    },
    tables: () => [now.opt.carried.length ? togetherTable() : ownTable()],
  });
  const T = (name, width) => ({ name, width, text: true });

  function ownTable() {
    const columns = [T('decay'), T('data set', 28), T('filed under'), T('radiation', 16), 'energy (keV)', T('unc'), 'intensity', T('unc'), T('intensity is', 16), 'mean energy (keV)',
      { name: 'level (keV): a gamma ray leaves it, the others feed it', width: 18 }, T('multipolarity'), T('log ft'), T('hindrance factor'), 'final level (keV) of a gamma ray', T('energy is'), T('the data set is of')];
    const rows = [];
    const particle = { N: 'neutron', P: 'proton', A: 'alpha', D: 'deuteron', T: 'triton' };
    const WORKED = 'worked out from Q and the level';
    for (const r of now.list) {
      const lead = [r.mode, r.dsid, state.idx.get(r.under[0], r.under[1]) ? asciiName(r.under[0], r.under[1], 0) : r.under.join(',')];
      const w = SCH.whose(r, now.sel, nucOf), of = w ? C.asciiText(w.full) : asciiName(now.sel.z, now.sel.a, now.sel.k);
      const put = (...cells) => { const row = [...lead, ...cells]; while (row.length < columns.length - 1) row.push(''); rows.push([...row, of]); };
      const pct = '% per decay';
      const to = finalsOf(r);
      (r.g || []).forEach((x, i) => put('gamma', x[0], x[1], x[2], x[3], r.grel === 2 ? 'relative to the others from the same level' : r.grel ? 'relative' : pct, '', x[5], x[4], '', '', to[i] || ''));
      for (const x of r.al || []) put('alpha', x[0], x[1], x[2], x[3], pct, '', x[4], '', '', x[5]);
      for (const x of r.b || []) {
        const e = endPoint(r, x);
        put('beta-, end point', e.v, e.u, x[3], x[4], pct, x[2], x[5], '', x[6], '', '', e.v && !e.given ? WORKED : '');
      }
      for (const x of r.ec || []) {
        const end = x[1] ? leftFor(r, x[6], PAIR) : '';
        if (x[1]) put('beta+, end point', end, '', x[1], x[2], pct, x[5], x[6], '', x[7], '', '', end ? WORKED : '');
        if (x[3] || x[0]) put('electron capture', x[0], '', x[3], x[4], x[3] ? pct : '', '', x[6], '', x[7]);
      }
      for (const x of r.p || []) put(particle[x[0]] || x[0], x[1], x[2], x[3], x[4], '', '', x[5]);
    }
    return { name: 'Radiation', columns, rows };
  }

  function togetherTable() {
    const { sel, sets } = now;
    const who = asciiName(sel.z, sel.a, sel.k), rows = [];
    for (const [k, word] of [['g', 'gamma'], ['a', 'alpha']]) {
      for (const l of sets[k].lines) {
        rows.push([l.made ? 'annihilation of positrons' : word, l.made ? '511.0' : l.row[0], l.made ? '' : l.row[1], +l.i.toPrecision(6), { '≥': 'at least', '>': 'more than', '≈': 'about' }[signOf(l).trim()] || '', asciiName(l.from.z, l.from.a, l.from.k), l.mode, +l.f.toPrecision(6), l.made ? '' : l.rad.dsid]);
      }
    }
    return { name: 'Radiation', columns: [T('radiation', 16), 'energy (keV)', T('unc'), { name: `intensity (% of the decays of ${who})`, width: 20 }, T('intensity is'), T('given off by'), T('decay'), { name: `share of the decays of ${who} through it`, width: 20 }, T('data set', 30)], rows };
  }

  /* Set up once as the page starts. The chart is drawn to the width of its pane, in the next frame, as the Inventory tab's is. */
  function setupRadiation() {
    KvotInfo.add({ radiation: TOPIC });
    let width = 0, fit = 0;
    new ResizeObserver(() => {
      if (fit) return;
      fit = requestAnimationFrame(() => {
        fit = 0;
        const w = $('nzPaneRadiation').clientWidth;
        if (state.tab !== 'radiation' || !chart || !w || Math.abs(w - width) < 6) return;
        width = w;
        chart.resize();
        drawLine();
      });
    }).observe($('nzPaneRadiation'));
  }

  /* Names are written with a hyphen here: the panel is plain text, which has no superscripts. */
  const TOPIC = {
    kicker: 'Radiation',
    title: 'What a nuclide gives off',
    lead: 'Each stick is one γ ray or one α particle, at its energy and as high as the number given off in 100 decays. The tables under the chart have the same lines, with the β branches, data set by data set.',
    sections: [
      { heading: 'The chart', list: [
        'Point at a stick for what it is. A click picks it, and the line under the chart then has a way to the other nuclides with a line at that energy.',
        'Drag across the chart to see a part of it by itself, or type where it is to begin and end; **All of them** brings the rest back.',
        'A **log** scale gives weak lines room beside strong ones; a **linear** one shows how much stronger the strong ones are.',
        'On the keyboard the arrow keys go from line to line, and those up and down to the next stronger and weaker; + and − show a part, and 0 all of it.',
        'Where the lines have several colours, point at one of the names under the chart to pick its lines out, or press it to keep them so.',
        'Over the chart stands what the intensities are. Where a data set does not give them for 100 decays, they are relative to one another, and in a few only to the other γ rays from the same level: those from different levels cannot then be compared.',
      ] },
      { heading: 'Measured together, or on another level', text: [
        'Some decay data sets are not of one of the states listed here by itself: two isomers were measured together, as In-108 and In-108m were, or what decayed was a level that is not among the states. Each has a button over the chart, beside the nuclide’s own, and says under it what it is of. A press shows it in place of the nuclide’s own data sets, and another brings those back.',
        'Where a data set has the nuclide at another energy than the adopted levels do, it is matched by its half-life, and by its spin if that agrees. A line over its tables says so.',
      ] },
      { heading: 'With its daughters', text: [
        'A sample seldom has a radionuclide by itself: its short-lived daughters are there too, and often give off most of what is seen. The second menu takes them along, down to the first that lives as long as the half-life chosen, or down to the first that outlives the nuclide itself.',
        'Every line is then per 100 decays of the nuclide, at the share of them that passes through the daughter: with the daughters that live less than a year, Ra-226 has the 609 keV line of Bi-214 at 45 %. That is what is there once the daughters decay as fast as they are made. A sample separated a short while ago has less of them: the Inventory tab follows how they grow in.',
      ] },
      { heading: 'Worked out, not read', list: [
        'The annihilation line at 511 keV: two photons for each positron. ENSDF has no record of it. Its stick is dashed.',
        'The end point of a β branch that has an asterisk: the Q-value less the level fed.',
        'The level a γ ray ends in: from its energy, or from the same γ ray in the daughter’s adopted data.',
      ] },
      { heading: 'Not there', list: [
        'X-rays and conversion electrons, which are not records in ENSDF.',
        'On the chart, a line given only as an upper limit, or without an intensity. The tables have it.',
      ] },
    ],
    more: { label: 'Levels, radiation and data sets', id: 'nzHelpRadiation' },
  };

  registerActions({
    'nz:radKind': (ev, el) => {
      state.rad.kind = el.value === 'a' ? 'a' : 'g';
      now.kind = state.rad.kind;
      now.series = seriesOf(now.sel, now.opt, now.sets[now.kind].lines);
      drawSpectrum();
      drawTables();
      saveState();
    },
    'nz:radWith': (ev, el) => { state.rad.with = el.value; renderRadiation(); saveState(); },
    /* A data set to show in place of the state's own; pressed again, those are back. */
    'nz:radSet': (ev, el) => { const i = +el.dataset.i; picked.i = i === picked.i ? -1 : i; state.radAll = false; renderRadiation(); },
    'nz:radLog': (ev, el) => { state.rad.log = el.dataset.value === 'log'; drawTools(); drawSpectrum(); saveState(); },
    'nz:radSort': (ev, el) => { state.radSort = el.dataset.value; drawTools(); drawTables(); saveState(); },
    'nz:radAll': () => { state.radAll = true; drawTables(); },
    'nz:radHold': (ev, el) => {
      const k = el.dataset.key;
      if (held.has(k)) held.delete(k); else held.add(k);
      el.setAttribute('aria-pressed', String(held.has(k)));
      if (chart) chart.setOnly(held);
    },
    'nz:radWhole': () => { if (chart) { chart.setRange(null); chart.svg.focus(); } },
    'nz:radRange': () => takeRange(),
    'nz:radRangeKey': (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); takeRange(); } },
    'nz:radFind': (ev, el) => ui.lookUp(now.kind, +el.dataset.e),
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    renderRadiation, setupRadiation, relativeText,
  });
}(EnsdfUI));
