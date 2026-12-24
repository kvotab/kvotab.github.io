/* ==========================================================================
   ENSDF.HTML, THE PAGE: THE RADIATION TAB

   What the state selected gives off as it decays: its lines drawn
   (ensdf-spectrum.js) and listed, data set by data set, or drawn and listed
   together with those of the shorter-lived daughters that follow it
   (ensdf-lines.js). A line picked in the chart is said in words under it,
   with a way on to the other nuclides that have a line there. The tab is
   saved as CSV, its chart as SVG or PNG. The map of the page's files is in
   ensdf-ui-core.js.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // ensdf-ui-core.js
    $, esc, state, saveState, nameHtml, nucLink, supHtml, showTip, hideTip, download, cell, savePng,
    // ensdf-ui-panel.js
    valUnc, tableValue, csvButton, welcomeHtml, detailFor, notLoadedHtml,
  } = ui;

  const C = KVOT_ENSDF_CORE;
  const P = KVOT_ENSDF;
  const DOM = KVOT_ENSDF_DOM;
  const INV = KVOT_ENSDF_INVENTORY;
  const LINES = KVOT_ENSDF_LINES;
  const SCH = KVOT_ENSDF_SCHEME;

  /* How many lines of one kind a table lists before it asks. */
  const LINE_PAGE = 80;
  /* So many nuclides have a colour of their own in the chart; the weaker ones share a grey. */
  const HUES = 7;
  /* The half-lives under which daughters can be taken along: those a chain can be asked for, from a minute up. */
  const UNDER = C.LIFE_OPTIONS.filter((o) => o.life >= 60);
  const PARTICLE = { N: 'n', P: 'p', A: 'α', D: 'd', T: 't' };

  let job = 0;
  let chart = null;        // ensdf-spectrum's, in the pane on show
  let now = null;          // what is on show: {sel, src, list, options, opt, kind, sets, has, series, lost}, lost the mass numbers whose file did not come
  let held = new Set();    // the kinds of line the legend holds picked out

  const num = (s) => { const v = P.num(s === undefined || s === null ? '' : String(s)); return Number.isFinite(v) ? v : NaN; };
  const plural = (n, one, many) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;
  const keyOf = (s) => `${s.z},${s.a},${s.k}`;
  const nameOf = (s) => C.plainName(s.z, s.a, s.k, state.idx.get(s.z, s.a));
  /* The decay a data set of a state is of, as the page names it: "ε" for one of electron capture and positrons. */
  const modeOf = (rad, s) => { const nuc = state.idx.get(s.z, s.a); return SCH.modeOf(rad, nuc && nuc.s[s.k]); };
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
    const nuc = state.idx.get(sel.z, sel.a);
    const st = nuc && nuc.s[sel.k];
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
  /* The mass numbers whose details a state's radiation is told from: its own, its daughters' for
     where a gamma ray ends, and those of the daughters taken along. */
  function massesOf(sel, opt) {
    const nuc = state.idx.get(sel.z, sel.a), st = nuc && nuc.s[sel.k];
    const out = new Set([sel.a]);
    for (const b of (st && st.br) || []) if (b[0] !== 'SF') for (const t of b[2]) out.add(t[1]);
    for (const c of opt.carried) out.add(c.a);
    return [...out];
  }

  function renderRadiation() {
    const pane = $('nzPaneRadiation');
    if (!state.sel || !state.idx) { now = null; pane.innerHTML = welcomeHtml(); return; }
    const my = ++job;
    const sel = { ...state.sel }, src = state.source;
    const options = choicesOf(sel), opt = choiceOf(options);
    const missing = massesOf(sel, opt).filter((a) => !state.details.has(a));
    const lost = new Set();
    const go = () => { if (my === job && state.source === src && state.tab === 'radiation') show(sel, src, options, opt, lost); };
    if (!missing.length) { go(); return; }
    /* Of the same nuclide what is there stays until the rest has come. */
    if (!now || now.src !== src || keyOf(now.sel) !== keyOf(sel)) { now = null; pane.innerHTML = '<p class="nz-dim">Loading…</p>'; }
    /* Without a daughter's file the tab has less in it, and says so: what the state's own file gives is there. */
    Promise.all(missing.map((a) => detailFor(a).catch((e) => { if (a === sel.a) throw e; lost.add(a); reportFailure('ensdf:radiation', e); }))).then(go).catch((e) => {
      if (my === job) { now = null; pane.innerHTML = notLoadedHtml(); }
      reportFailure('ensdf:detail', e);
    });
  }

  const detailOf = (a) => state.details.get(a) || null;
  const setsOf = (s) => { const d = detailOf(s.a); return ((d && d.nuc[s.z] && d.nuc[s.z].rad) || []).filter((r) => r.s === s.k); };

  function show(sel, src, options, opt, lost) {
    const pane = $('nzPaneRadiation');
    const again = !!now && now.src === src && keyOf(now.sel) === keyOf(sel) && !!$('nzRadTables');
    const nuc = state.idx.get(sel.z, sel.a), st = nuc.s[sel.k];
    const list = setsOf(sel);
    const sets = { g: LINES.spectrum(sel, opt.carried, detailOf, 'g'), a: LINES.spectrum(sel, opt.carried, detailOf, 'a') };
    const has = ['g', 'a'].filter((k) => sets[k].lines.length);
    const kind = has.includes(state.rad.kind) ? state.rad.kind : has[0] || 'g';
    now = { sel, src, list, options, opt, kind, sets, has, series: seriesOf(sel, opt, sets[kind].lines), lost };
    if (!again) held = new Set();
    /* The frame is made once for a nuclide, so that the menus in it are not drawn again under the hand. */
    if (!again) {
      const empty = !list.length && options.length === 1;
      pane.innerHTML = `<div class="nz-pane-head"><h3>Radiation from ${nameHtml(sel.z, sel.a, sel.k, nuc)}</h3>
        <span class="nz-pane-tools" id="nzRadSaves">${list.length ? csvButton('radiation', 'every line of every decay data set of this state, or with its daughters taken along, every line of them all') : ''}<button type="button" class="nz-btn secondary small nz-rad-pic" data-on-click="nz:radSvg" aria-label="Save the chart as an SVG file">SVG</button><button type="button" class="nz-btn secondary small nz-rad-pic" data-on-click="nz:radPng" aria-label="Save the chart as a PNG image">PNG</button><span class="kvot-info-slot" data-info-key="radiation"></span></span></div>
        ${empty ? `<p class="nz-dim">${st && st.st ? 'A stable state does not decay.' : 'None of this database’s decay data sets gives radiation that could be tied to this state alone.'}</p>` : `
        <div class="nz-rad-bar">
          <select id="nzRadKind" data-on-change="nz:radKind" aria-label="Which radiation is drawn"><option value="g">γ rays</option><option value="a">α particles</option></select>
          <select id="nzRadWith" data-on-change="nz:radWith" aria-label="By itself, or with the daughters that follow it"></select>
          <button type="button" class="nz-btn secondary small" id="nzRadLog" data-on-click="nz:radLog"></button>
        </div>
        <p class="nz-rad-lost" id="nzRadLost" role="status" hidden></p>
        <div class="nz-rad-chart" id="nzRadChart"></div>
        <div class="nz-rad-keys" id="nzRadKeys" role="group" aria-label="What the colours are"></div>
        <p class="nz-rad-line" id="nzRadLine" role="status" aria-live="polite"></p>
        <div class="nz-rad-sort" id="nzRadSort"><span class="nz-sort">Sort <button type="button" data-on-click="nz:radSort" data-sort="energy">by energy</button><button type="button" data-on-click="nz:radSort" data-sort="intensity">by intensity</button></span></div>
        <div id="nzRadTables"></div>`}`;
      KvotInfo.mount(pane);
      chart = null;
      if (empty) { drawTools(); return; }
      $('nzRadWith').innerHTML = options.map((o) => `<option value="${esc(o.id)}">${esc(o.text)}</option>`).join('');
      watchKeys();
    }
    if (!$('nzRadTables')) return;
    drawTools();
    drawLost();
    drawSpectrum();
    drawTables();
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
    const any = !!now.has.length;
    for (const b of $('nzRadSaves').querySelectorAll('.nz-rad-pic')) b.hidden = !any;
    if (!$('nzRadTables')) return;
    $('nzRadKind').hidden = now.has.length < 2;
    $('nzRadKind').value = now.kind;
    $('nzRadWith').hidden = now.options.length < 2;
    $('nzRadWith').value = now.opt.id;
    const log = $('nzRadLog');
    log.hidden = !any;
    log.textContent = `scale: ${state.rad.log ? 'log' : 'linear'}`;
    log.setAttribute('aria-pressed', String(state.rad.log));
    log.closest('.nz-rad-bar').hidden = !any && now.options.length < 2;
    for (const b of $('nzRadSort').querySelectorAll('button')) {
      b.classList.toggle('active', b.dataset.sort === state.radSort);
      b.setAttribute('aria-pressed', String(b.dataset.sort === state.radSort));
    }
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
    const theme = DOM.theme();
    if (!opt.carried.length) {
      const modeHere = (l) => modeOf(l.rad, sel);
      const modes = [...new Set(lines.map(modeHere))];
      const color = (m) => C.PALETTE[theme].mode[C.primaryMode({ br: [[m, 100]] })] || C.PALETTE[theme].mode.other;
      return { of: modeHere, all: modes.map((m) => ({ key: m, color: color(m), label: `after ${C.modeText(m)}` })) };
    }
    const most = new Map();
    for (const l of lines) { const k = keyOf(l.from); most.set(k, Math.max(most.get(k) || 0, l.i)); }
    const order = [sel, ...opt.carried].filter((m) => most.has(keyOf(m)));
    /* Not one whose strongest line is a hundred thousand times weaker than the strongest of all. */
    const top = Math.max(...most.values()), own = keyOf(sel);
    const strong = new Set([...most].filter(([, i]) => i > 1e-5 * top).sort((p, q) => (q[0] === own) - (p[0] === own) || q[1] - p[1]).slice(0, order.length <= HUES + 1 ? HUES + 1 : HUES).map(([k]) => k));
    const all = [];
    for (const m of order) if (strong.has(keyOf(m))) all.push({ key: keyOf(m), color: INV.lineStyle(all.length, theme).color, label: nameOf(m) });
    const rest = order.length - all.length;
    if (rest) all.push({ key: 'rest', color: DOM.cssVar('--text-muted', '#5d6773'), label: plural(rest, 'other', 'others') });
    return { of: (l) => (strong.has(keyOf(l.from)) ? keyOf(l.from) : 'rest'), all };
  }

  const unitText = () => (now.sets[now.kind].relative ? 'relative intensity' : `per 100 decays of ${nameOf(now.sel)}`);
  const kindText = () => (now.kind === 'a' ? 'α particles' : 'γ rays');

  function drawSpectrum() {
    const host = $('nzRadChart');
    const set = now.sets[now.kind], n = set.lines.length;
    host.hidden = !n;
    $('nzRadLine').hidden = !n;
    if (!n) { chart = null; host.replaceChildren(); $('nzRadKeys').replaceChildren(); return; }
    if (!chart) {
      host.replaceChildren();
      chart = KVOT_ENSDF_SPECTRUM.createSpectrum(host, {
        onPoint: (l, ev) => { if (l) showTip(lineTip(l.line), ev.clientX, ev.clientY); else hideTip(); },
        onPick: () => drawLine(),
        onRange: () => { hideTip(); drawKeys(); drawLine(); },
      });
    }
    const lines = set.lines.map((l) => ({ e: l.e, i: l.i, made: l.made, key: now.series.of(l), line: l }));
    const top = lines.reduce((p, q) => (q.i > p.i ? q : p));
    chart.render({
      lines, log: state.rad.log, close: now.kind === 'a', kinds: now.series.all.filter((s) => lines.some((l) => l.key === s.key)),
      xTitle: `${now.kind === 'a' ? 'α' : 'γ'} energy (keV)`, yTitle: `Intensity, ${unitText()}`,
      what: [now.src.key, keyOf(now.sel), now.opt.id, now.kind].join('|'),
      label: C.asciiText(`The ${kindText()} of ${nameOf(now.sel)} ${now.opt.text}: ${plural(n, 'line', 'lines')} from ${+set.lines[0].e.toPrecision(5)} to ${+set.lines[n - 1].e.toPrecision(5)} keV, the strongest at ${+top.e.toPrecision(6)} keV, ${iText(top.i)} ${unitText()}. The tables below list them.`),
    });
    held = new Set([...held].filter((k) => lines.some((l) => l.key === k)));
    drawKeys();
    drawLine();
  }

  /* The colours there are to see, and those held: the weakest nuclides of a chain may have no line that shows. */
  const kindsShown = () => now.series.all.filter((s) => held.has(s.key) || chart.kinds.includes(s.key));

  /* What the colours are, each a button: pointed at, its lines are picked out; pressed, they stay so. */
  function drawKeys() {
    const kinds = kindsShown();
    const swatch = (s) => `<span class="nz-spec-sw" style="background:${esc(s.color)}"></span>`;
    $('nzRadKeys').innerHTML = kinds.length < 2 ? '' : kinds.map((s) => `<button type="button" class="nz-spec-key" data-on-click="nz:radHold" data-key="${esc(s.key)}" aria-pressed="${held.has(s.key)}">${swatch(s)}<span>${supHtml(s.label)}</span></button>`).join('');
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
  const signOf = (l) => (l.more ? '≥ ' : l.made ? '' : (({ AP: '≈ ', CA: '≈ ', GT: '> ', GE: '≥ ' })[String(l.row[3] || '').toUpperCase()] || ''));
  const byText = (l) => (l.made ? `annihilation of the positrons of ${nameOf(l.from)}` : `${nameOf(l.from)}, ${C.modeText(modeOf(l.rad, l.from))} decay`);

  function lineTip(l) {
    const box = document.createElement('div');
    const line = (text, cls) => { const d = document.createElement('div'); if (cls) d.className = cls; d.appendChild(DOM.supNodes(text)); box.appendChild(d); };
    line(`${now.kind === 'a' ? 'α' : l.made ? 'annihilation' : 'γ'} ${energyOf(l)} keV`, 'nz-tip-head');
    line(`${strengthOf(l)} ${unitText()}`);
    line(byText(l));
    if (!l.made) {
      const to = endOf(l);
      if (now.kind === 'a') { if (to) line(`to the level at ${DOM.energyText(to)} keV`, 'nz-tip-dim'); } else if (l.row[5]) line(`${DOM.energyText(l.row[5])} → ${DOM.energyText(to) || '?'} keV${l.row[4] ? `, ${l.row[4]}` : ''}`, 'nz-tip-dim');
    }
    return box;
  }

  /* The line under the chart: the line picked, or the part shown, or what can be done. */
  function drawLine() {
    const box = $('nzRadLine');
    if (!chart || !box) return;
    const out = [];
    const p = chart.picked && chart.picked.line;
    if (p) {
      out.push(`<b>${supHtml(energyOf(p))} keV</b>, ${supHtml(`${strengthOf(p)} ${unitText()}`)}: ${supHtml(byText(p))}. <button type="button" class="nz-link" data-on-click="nz:radFind" data-e="${p.e}">Which nuclides have a line here?</button>`);
    }
    const { seen, drawn } = chart.counts;
    if (chart.range) {
      const [a, b] = chart.range;
      out.push(`From ${Math.round(a).toLocaleString('en')} to ${Math.round(b).toLocaleString('en')} keV: ${plural(seen, 'line', 'lines')}. <button type="button" class="nz-link" data-on-click="nz:radWhole">All of them</button>`);
    } else if (!p) out.push('<span class="nz-dim">Click a line to look it up. Drag across the chart to see a part of it.</span>');
    if (seen > drawn) out.push(`<span class="nz-dim">${plural(seen - drawn, 'line is', 'lines are')} too weak to show beside the strongest.</span>`);
    box.innerHTML = out.join(' ');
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

  function table(label, count, head, sorted, cellsOf) {
    const n = state.radAll ? sorted.length : Math.min(sorted.length, LINE_PAGE);
    const rest = sorted.length - n;
    return `<div class="nz-table-wrap"><table class="nz-table"><caption>${label} <span class="nz-dim">(${count})</span></caption><thead><tr>${head}</tr></thead><tbody>${
      sorted.slice(0, n).map((x) => `<tr>${cellsOf(x)}</tr>`).join('')}</tbody></table></div>${
      rest ? `<p class="nz-note">${rest.toLocaleString('en')} more — <button type="button" class="nz-link" data-on-click="nz:radAll">show all</button></p>` : ''}`;
  }

  function drawTables() {
    $('nzRadSort').hidden = !(now.opt.carried.length ? now.has.length : now.list.length);
    $('nzRadTables').innerHTML = (now.opt.carried.length ? togetherHtml() : ownHtml()) + `<ul class="nz-note nz-rad-notes">${notes().map((n) => `<li>${n}</li>`).join('')}</ul>`;
  }

  /* An end point, keV: the file's, or where it gives none the energy there is less the level fed. */
  function endPoint(r, x) {
    if (x[0]) return { v: x[0], u: x[1], given: true };
    const nuc = state.idx.get(now.sel.z, now.sel.a);
    const q = num(r.qp) + (now.sel.k > 0 ? num(nuc.s[now.sel.k].e) : 0), l = SCH.levelEnergy(x[5]);
    const e = l && !l.off ? q - l.e : NaN;
    return { v: e > 0 ? String(+e.toPrecision(6)) : '', u: '', given: false };
  }

  /* The state's own data sets, a table for each kind of radiation in each. */
  function ownHtml() {
    const { list, sel } = now;
    if (!list.length) return `<p class="nz-dim">None of this database’s decay data sets gives radiation that could be tied to ${nameHtml(sel.z, sel.a, sel.k, state.idx.get(sel.z, sel.a))} alone.</p>`;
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
      const under = state.idx.get(r.under[0], r.under[1]);
      html.push(`<section class="nz-rad"><h4>${supHtml(C.modeText(modeOf(r, sel)))} decay <span class="nz-dim">· data set “${esc(r.dsid)}”, under ${under ? nameHtml(r.under[0], r.under[1], 0, under) : esc(r.under.join(','))}${r.br ? ` · branching ${vu(r.br, r.dbr)}` : ''}${r.qp ? ` · Q = ${valUnc(r.qp, r.dqp, 'keV')}` : ''}</span></h4>`);
      const block = (label, head, rows, [iE, iI, iLevel], cellsOf) => { if (rows && rows.length) html.push(table(label, rows.length, head, ordered(rows, iE, iI, iLevel), cellsOf)); };
      const to = (r.g || []).length ? finalsOf(r) : [];
      block('γ rays', `<th>E<sub>γ</sub> (keV)</th><th>I<sub>γ</sub> (${r.grel ? 'relative' : '% per decay'})</th><th class="text">Mult.</th><th>From → to level (keV)</th>`, r.g, [0, 2, 5],
        (g) => `<td>${vu(DOM.energyText(g[0], g[1]), g[1])}</td><td>${vu(g[2], g[3])}</td><td class="text">${esc(g[4] || '')}</td><td>${lv(g[5])}${to.length && g[5] ? ` → ${lv(to[r.g.indexOf(g)]) || '?'}` : ''}</td>`);
      block('α particles', '<th>E<sub>α</sub> (keV)</th><th>I<sub>α</sub> (% per decay)</th><th>To level (keV)</th><th>HF</th>', r.al, [0, 2, 4],
        (x) => `<td>${vu(x[0], x[1])}</td><td>${vu(x[2], x[3])}</td><td>${lv(x[4])}</td><td>${vu(x[5])}</td>`);
      block('β⁻ branches', '<th>E<sub>max</sub> (keV)</th><th>E<sub>mean</sub> (keV)</th><th>I<sub>β</sub> (% per decay)</th><th>To level (keV)</th><th>log ft</th>', r.b, [null, 3, 5],
        (x) => { const e = endPoint(r, x); return `<td>${vu(e.v, e.u)}</td><td>${vu(x[2])}</td><td>${vu(x[3], x[4])}</td><td>${lv(x[5])}</td><td>${vu(x[6])}</td>`; });
      block('ε and β⁺ branches', '<th>I<sub>β⁺</sub> (%)</th><th>I<sub>ε</sub> (%)</th><th>E<sub>mean</sub>(β⁺) (keV)</th><th>To level (keV)</th><th>log ft</th>', r.ec, [null, 3, 6],
        (x) => `<td>${vu(x[1], x[2])}</td><td>${vu(x[3], x[4])}</td><td>${vu(x[5])}</td><td>${lv(x[6])}</td><td>${vu(x[7])}</td>`);
      block('Particles', '<th class="text">Particle</th><th>E (keV)</th><th>I</th><th>To level (keV)</th>', r.p, [1, 3, 5],
        (x) => `<td class="text">${esc(PARTICLE[x[0]] || x[0])}</td><td>${vu(x[1], x[2])}</td><td>${vu(x[3], x[4])}</td><td>${lv(x[5])}</td>`);
      if (r.grel) html.push('<p class="nz-note">The data set gives no normalisation for its γ rays, so their intensities are relative.</p>');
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
      `<th>E<sub>${s}</sub> (keV)</th><th>I<sub>${s}</sub> (%)</th><th class="text">Given off by</th><th class="text">Decay</th>`, sorted,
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
    if (made.length && kind === 'g') out.push(`The annihilation line at 511.0 keV${opt.carried.length ? '' : `, ${supHtml(iText(made[0].i))} per 100 decays,`} is worked out here, two photons for each positron: ENSDF has no record of it.`);
    const { limit, none, relative } = sets[kind].left;
    const less = [limit ? `${limit} given only as an upper limit` : '', none ? `${none} with no intensity in the file` : '', relative ? `${relative} of a data set with relative intensities only` : ''].filter(Boolean);
    if (now.has.length && less.length) out.push(`Not on the chart: ${less.join(', ')}.`);
    if (!opt.carried.length && list.some((r) => (r.b || []).some((x) => !x[0] && endPoint(r, x).v))) out.push('An end point E<sub>max</sub> without an uncertainty is worked out from the Q-value and the level fed: ENSDF gives one only where it was measured.');
    out.push('X-rays and conversion electrons are not records in ENSDF and are not listed.');
    return out;
  }

  /* ---------------------------------------------------------------------
     The tab saved
     --------------------------------------------------------------------- */
  const releaseTag = () => (state.source ? state.source.summary.release.id || 'ensdf' : 'ensdf');
  const asciiName = (z, a, k) => C.name(z, a, k, state.idx.get(z, a)).text;
  const fileName = (what, ext) => `ensdf-${releaseTag()}-${C.name(now.sel.z, now.sel.a, now.sel.k, state.idx.get(now.sel.z, now.sel.a)).key}-${what}${now.opt.carried.length ? '-with-daughters' : ''}.${ext}`;

  function radiationCsv() {
    if (!now || !now.list.length) return;
    const rows = now.opt.carried.length ? togetherRows() : ownRows();
    download(fileName('radiation', 'csv'), String.fromCharCode(0xFEFF) + rows.map((r) => r.map(cell).join(',')).join('\r\n'), 'text/csv');
  }

  function ownRows() {
    const rows = [['decay', 'data set', 'filed under', 'radiation', 'energy (keV)', 'unc', 'intensity', 'unc', 'intensity is', 'mean energy (keV)',
      'level (keV): a gamma ray leaves it, the others feed it', 'multipolarity', 'log ft', 'hindrance factor', 'final level (keV) of a gamma ray', 'energy is']];
    const particle = { N: 'neutron', P: 'proton', A: 'alpha', D: 'deuteron', T: 'triton' };
    for (const r of now.list) {
      const lead = [r.mode, r.dsid, state.idx.get(r.under[0], r.under[1]) ? asciiName(r.under[0], r.under[1], 0) : r.under.join(',')];
      const pct = '% per decay';
      const to = finalsOf(r);
      (r.g || []).forEach((x, i) => rows.push([...lead, 'gamma', x[0], x[1], x[2], x[3], r.grel ? 'relative' : pct, '', x[5], x[4], '', '', to[i] || '']));
      for (const x of r.al || []) rows.push([...lead, 'alpha', x[0], x[1], x[2], x[3], pct, '', x[4], '', '', x[5]]);
      for (const x of r.b || []) {
        const e = endPoint(r, x);
        rows.push([...lead, 'beta-, end point', e.v, e.u, x[3], x[4], pct, x[2], x[5], '', x[6], '', '', e.v && !e.given ? 'worked out from Q and the level' : '']);
      }
      for (const x of r.ec || []) {
        if (x[1]) rows.push([...lead, 'beta+, end point', x[0], '', x[1], x[2], pct, x[5], x[6], '', x[7]]);
        if (x[3]) rows.push([...lead, 'electron capture', x[0], '', x[3], x[4], pct, '', x[6], '', x[7]]);
      }
      for (const x of r.p || []) rows.push([...lead, particle[x[0]] || x[0], x[1], x[2], x[3], x[4], '', '', x[5]]);
    }
    return rows;
  }

  function togetherRows() {
    const { sel, opt, sets } = now;
    const who = asciiName(sel.z, sel.a, sel.k);
    const rows = [
      [`ENSDF: the lines of ${who} with its daughters`],
      ['release', state.source.label],
      ['daughters', opt.id === 'all' ? `every one that lives shorter than ${who}, down to the first that does not` : opt.text],
      ...(without().length ? [['not in this file', `the lines of ${without().map((c) => asciiName(c.z, c.a, c.k)).join(', ')}, whose data could not be loaded`]] : []),
      [],
      ['radiation', 'energy (keV)', 'unc', `intensity (% of the decays of ${who})`, 'intensity is', 'given off by', 'decay', `share of the decays of ${who} through it`, 'data set'],
    ];
    for (const [k, word] of [['g', 'gamma'], ['a', 'alpha']]) {
      for (const l of sets[k].lines) {
        rows.push([l.made ? 'annihilation of positrons' : word, l.made ? '511.0' : l.row[0], l.made ? '' : l.row[1], +l.i.toPrecision(6), { '≥': 'at least', '>': 'more than', '≈': 'about' }[signOf(l).trim()] || '', asciiName(l.from.z, l.from.a, l.from.k), l.mode, +l.f.toPrecision(6), l.made ? '' : l.rad.dsid]);
      }
    }
    return rows;
  }

  /* The chart's file says itself what is in it. */
  function chartFile() {
    const less = without().map(nameOf);
    return chart.file([`The ${kindText()} of ${nameOf(now.sel)} ${now.opt.text}. ${state.source.label}.`, ...(less.length ? [`Without the lines of ${less.join(', ')}, whose data could not be loaded.`] : [])], $('nzRadKeys').children.length ? kindsShown() : []);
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
        'Drag across the chart to see a part of it by itself; **All of them** brings the rest back.',
        '**Scale: log** gives weak lines room beside strong ones; a press makes the intensities linear.',
        'Where the lines have several colours, point at one of the names under the chart to pick its lines out, or press it to keep them so.',
      ] },
      { heading: 'With its daughters', text: [
        'A sample seldom has a radionuclide by itself: its short-lived daughters are there too, and often give off most of what is seen. The second menu takes them along, down to the first that lives as long as the half-life chosen, or down to the first that outlives the nuclide itself.',
        'Every line is then per 100 decays of the nuclide, at the share of them that passes through the daughter: with the daughters that live less than a year, Ra-226 has the 609 keV line of Bi-214 at 45 %. That is what is there once the daughters decay as fast as they are made. A sample separated a short while ago has less of them: the Inventory tab follows how they grow in.',
      ] },
      { heading: 'Worked out, not read', list: [
        'The annihilation line at 511 keV: two photons for each positron. ENSDF has no record of it. Its stick is dashed.',
        'The end point of a β branch without an uncertainty: the Q-value less the level fed.',
        'The level a γ ray ends in: from its energy, or from the same γ ray in the daughter’s adopted data.',
      ] },
      { heading: 'Not there', list: [
        'X-rays and conversion electrons, which are not records in ENSDF.',
        'The lines of a data set measured on two isomers together, or on a state that is not among those listed here. They cannot be tied to one of them: the data set is in the daughter’s Data sets tab only.',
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
    'nz:radLog': () => { state.rad.log = !state.rad.log; drawTools(); drawSpectrum(); saveState(); },
    'nz:radSort': (ev, el) => { state.radSort = el.dataset.sort === 'intensity' ? 'intensity' : 'energy'; drawTools(); drawTables(); saveState(); },
    'nz:radAll': () => { state.radAll = true; drawTables(); },
    'nz:radHold': (ev, el) => {
      const k = el.dataset.key;
      if (held.has(k)) held.delete(k); else held.add(k);
      el.setAttribute('aria-pressed', String(held.has(k)));
      if (chart) chart.setOnly(held);
    },
    'nz:radWhole': () => { if (chart) chart.setRange(null); },
    'nz:radFind': (ev, el) => ui.lookUp(now.kind, +el.dataset.e),
    'nz:radSvg': () => { if (chart) download(fileName(now.kind === 'a' ? 'alpha' : 'gamma', 'svg'), chartFile().text, 'image/svg+xml'); },
    'nz:radPng': () => { if (chart) { const f = chartFile(); savePng(f.text, f.width, f.height, fileName(now.kind === 'a' ? 'alpha' : 'gamma', 'png'), 'ensdf:radPng', 'chart'); } },
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    renderRadiation, radiationCsv, setupRadiation,
  });
}(EnsdfUI));
