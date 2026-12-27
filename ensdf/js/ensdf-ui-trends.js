/* ==========================================================================
   ENSDF.HTML, THE PAGE: THE TRENDS TAB

   How a quantity goes from nuclide to nuclide along a line of the chart that
   the one selected is on: its isotopes, its isotones or its isobars
   (ensdf-trends.js), drawn (ensdf-trends-svg.js) and listed, by itself or
   with the lines next to it. Here is no nuclide of the tab's own: a mark
   pressed, or a step along the line, chooses that nuclide for the whole
   page, and one chosen anywhere else is marked here. The map of the page's
   files is in ensdf-ui-core.js.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // ensdf-ui-core.js
    $, esc, state, saveState, nameHtml, otherTab, supHtml, statedModes, showTip, hideTip, say, redraw, quantityMenu,
    // ensdf-ui-save.js
    saves, showSaves, releaseId,
    // ensdf-ui-panel.js
    emptyHtml, valUnc, tableValue, lifeHtml, sumHtml, doubtText,
  } = ui;

  const C = KVOT_ENSDF_CORE;
  const DOM = KVOT_ENSDF_DOM;
  const DERIVE = KVOT_ENSDF_DERIVE;
  const TRENDS = KVOT_ENSDF_TRENDS;
  const SVG = KVOT_ENSDF_TRENDS_SVG;

  /* The width of the chart in a saved picture, whatever the panel's is. */
  const PICTURE = 720;
  /* What the marks are called in the key under the chart. */
  const KINDS = { stable: 'stable', radioactive: 'radioactive', estimated: 'estimated', limit: 'known only as a limit' };

  let chart = null;        // ensdf-trends-svg's, in the pane on show
  /* What is on show: {src, sel, what, way, no, next, points, lines, axis, here}. no: the number of the line, and next those of the lines
     beside it; points: the nuclides of the line, and lines those of the others, [{no, name, points}], where they are asked for, as
     ensdf-trends.js has them; here: the one selected among the points, or null for one that the chart of nuclides leaves out. */
  let now = null;

  const nucOf = (p) => state.idx.get(p.z, p.a);
  const plainName = (p) => C.plainName(p.z, p.a, 0, nucOf(p));
  const markup = (p) => nameHtml(p.z, p.a, 0, nucOf(p));
  const labelOf = (what) => C.COLOUR_MODES[what].label;
  const minus = (t) => t.replace(/^-/, '−');

  /* What is asked for, of the nuclide selected. A line beside is as long as the one it is beside. */
  function follow() {
    const { z, a } = state.sel, { what, along: way } = state.trend, no = TRENDS.lineOf(way, z, a);
    const points = TRENDS.along(state.idx, way, no, what), first = points.length ? points[0].at : 0, last = points.length ? points[points.length - 1].at : -1;
    const next = TRENDS.beside(state.idx, way, no, what);
    const lines = state.trend.beside ? next.map((m) => ({ no: m, name: TRENDS.tagged(way, m), points: TRENDS.along(state.idx, way, m, what).filter((p) => p.at >= first && p.at <= last) })) : [];
    const values = [points, ...lines.map((l) => l.points)].flat().map((p) => p.value);
    return { src: state.source, sel: { ...state.sel }, what, way, no, next, points, lines, axis: TRENDS.axis(what, values), here: points.find((p) => p.z === z && p.a === a) || null };
  }

  /** Whether a nuclide is on the line on show: then the list stays where it is as that one is chosen. */
  const onLine = (s) => !!now && !!s && now.src === state.source && now.way === state.trend.along && TRENDS.lineOf(now.way, s.z, s.a) === now.no;
  /** What the tab shows, as a heading: "S(2n) along the isotopes of tin (Z = 50)"; '' with no nuclide. */
  const trendTitle = () => (now ? `${labelOf(now.what)} along ${TRENDS.titled(now.way, now.no)}` : '');

  /* ---------------------------------------------------------------------
     A value, written
     --------------------------------------------------------------------- */
  /* One worked out here has its uncertainty after a ±; the file's own has it as the file does, in the last figures. */
  const own = (v) => v.text !== undefined;
  const rounded = (v) => { const r = DERIVE.rounded(v.v, v.u); return { v: minus(r.v), u: r.u }; };
  function valueHtml(v) {
    if (own(v)) return valUnc(v.text, v.unc, 'keV');
    const r = rounded(v);
    return `<span class="nz-val">${esc(r.v)} keV${r.u ? ` ± ${esc(r.u)}` : ''}</span>${v.est ? ' <span class="nz-dim">(estimated)</span>' : ''}`;
  }
  /* The same in the table, whose heading has the unit. */
  function cellHtml(v) {
    if (own(v)) return tableValue(v.text, v.unc);
    const r = rounded(v);
    return `${esc(r.v)}${r.u ? ` ± ${esc(r.u)}` : ''}${v.est ? ' <span class="nz-dim">est.</span>' : ''}`;
  }
  const lifeOf = (p) => { const g = nucOf(p).s[0]; return g ? lifeHtml(g) : ''; };
  /* What is wrong with a value that is not drawn. */
  const doubtOf = (p) => doubtText(p.z, p.a, now.what);

  /** The value of the one selected in words, after what is said of it already: '' for a half-life, which is. */
  function trendInWords() {
    if (!now || !now.here || now.what === 'halflife') return '';
    const v = now.here.value, label = labelOf(now.what);
    if (!v) return `${label} not given`;
    return v.doubt ? `${label}: the value does not agree with its neighbours’` : `${label} ${v.sign ? `${IS[v.sign]} ` : ''}${own(v) ? minus(String(v.v)) : rounded(v).v} keV`;
  }

  /* ---------------------------------------------------------------------
     The tab
     --------------------------------------------------------------------- */
  function renderTrends() {
    const pane = $('nzPaneTrends');
    if (!state.sel || !state.idx) { now = null; chart = null; pane.innerHTML = emptyHtml('trends'); return; }
    now = follow();
    /* The frame is made once, so that the menus in it are not drawn again under the hand. */
    if (!$('nzTrendTable')) {
      chart = null;
      pane.innerHTML = `<h3 class="nz-sr" id="nzTrendTitle"></h3>
        <div class="nz-rad-bar">
          <select id="nzTrendWhat" data-on-change="nz:trendWhat" aria-label="What is followed">${quantityMenu(TRENDS.QUANTITIES)}</select>
          <select id="nzTrendAlong" data-on-change="nz:trendAlong" aria-label="Along which line of the chart">${TRENDS.WAYS.map((w) => `<option value="${w}"></option>`).join('')}</select>
          <label class="nz-check" id="nzTrendBesideBox"><input type="checkbox" id="nzTrendBeside" data-on-change="nz:trendBeside" /> <span id="nzTrendBesideText"></span></label>
        </div>
        <div class="nz-rad-chart" id="nzTrendChart"></div>
        <ul class="nz-trend-keys" id="nzTrendKeys" aria-label="What the marks are"></ul>
        <p class="nz-rad-line" id="nzTrendLine"></p>
        <div id="nzTrendTable"></div>`;
    }
    drawTools();
    drawChart();
    $('nzTrendLine').innerHTML = lineHtml();
    /* One searched for and not observed may be alone on its line. */
    redraw($('nzTrendTable'), () => { $('nzTrendTable').innerHTML = now.points.length ? tableHtml() + notesHtml() : ''; });
    showSaves();
  }

  /* The bar: the three lines that the nuclide is on by their numbers, and which are beside the one on show. */
  function drawTools() {
    const { z, a } = now.sel;
    $('nzTrendTitle').replaceChildren(DOM.supNodes(trendTitle()));
    $('nzTrendWhat').value = now.what;
    const numbers = { isotopes: `Z ${z}`, isotones: `N ${a - z}`, isobars: `A ${a}` };
    for (const o of $('nzTrendAlong').options) { const text = `${o.value}, ${numbers[o.value]}`; if (o.textContent !== text) o.textContent = text; }
    $('nzTrendAlong').value = now.way;
    $('nzTrendBesideBox').hidden = !now.next.length;
    $('nzTrendBeside').checked = state.trend.beside;
    /* "with N 68, 69, 71, 72": the letter once. */
    $('nzTrendBesideText').textContent = `with ${now.next.map((m, i) => (i && now.way !== 'isotopes' ? String(m) : TRENDS.tagged(now.way, m))).join(', ')}`;
  }

  /* What the chart is drawn of. */
  function drawing() {
    const { what, way, no, points, lines, axis, here } = now, some = points.filter((p) => p.value && !p.value.doubt), finite = some.filter((p) => Number.isFinite(p.value.v));
    const [low, high] = [Math.min, Math.max].map((f) => finite.find((p) => p.value.v === f(...finite.map((q) => q.value.v))));
    const said = (p) => (what === 'halflife' ? C.halfLifeText(nucOf(p).s[0]) : `${+p.value.v.toPrecision(5)} keV`);
    return {
      points, lines, axis, here, name: TRENDS.tagged(way, no),
      /* A first 2+ level is of every other nuclide at the most. */
      step: what === 'e2' ? 2 : 1,
      magic: TRENDS.magic(way, points[0].at, points[points.length - 1].at),
      rows: way === 'isotopes' ? [{ name: 'A', of: (p) => String(p.a) }, { name: 'N', of: (p) => String(p.at) }] : [{ name: '', of: (p) => TRENDS.symbol(p.z) }, { name: 'Z', of: (p) => String(p.z) }],
      every: way !== 'isotopes',
      title: `${labelOf(what)}${axis.unit ? ` (${axis.unit})` : ''}`,
      label: C.asciiText(`${trendTitle()}: ${some.length} of ${points.length} nuclides have a value${finite.length > 1 ? `, from ${said(low)} for ${plainName(low)} to ${said(high)} for ${plainName(high)}` : ''}. The arrow keys go from nuclide to nuclide, and the table below lists them.`),
    };
  }

  /* The kinds of mark to be told apart: one alone needs no key. */
  const keyed = (c) => (c.kinds.length > 1 ? c.kinds : []);

  function drawChart() {
    const host = $('nzTrendChart'), keys = $('nzTrendKeys');
    host.hidden = !now.axis;
    if (!now.axis) { chart = null; host.replaceChildren(); keys.replaceChildren(); hideTip(); return; }
    if (!chart) {
      host.replaceChildren();
      chart = SVG.createTrend(host, {
        onPoint: (p, ev) => { if (p) showTip(tipOf(p), ev.clientX, ev.clientY); else hideTip(); },
        /* The chart is drawn again under the pointer, and Safari does not tell of its leaving what is gone. */
        onGo: (p) => { hideTip(); go(p, 'panel'); },
        onStep: step,
      });
    }
    chart.render(drawing());
    keys.innerHTML = keyed(chart).map((k) => `<li>${SVG.keySvg(k)}<span>${KINDS[k]}</span></li>`).join('');
  }

  /* The card of the place pointed at: the nuclide meant there, and those of the other lines at the same place. */
  function tipOf({ at, near }) {
    const box = document.createElement('div');
    const line = (html, cls) => { const d = document.createElement('div'); if (cls) d.className = cls; d.innerHTML = html; box.append(d); };
    const all = [...now.lines.filter((l) => l.no < now.no), { points: now.points }, ...now.lines.filter((l) => l.no > now.no)].map((l) => l.points.find((p) => p.at === at)).filter(Boolean);
    const text = (p) => (now.what === 'halflife' ? lifeOf(p) || 'not known' : !p.value ? 'no value' : p.value.doubt ? esc(doubtOf(p)) : valueHtml(p.value));
    line(`${markup(near)}<span class="nz-tip-long">${esc(C.name(near.z, near.a, 0, nucOf(near)).long)}</span>`, 'nz-tip-head');
    line(now.what === 'halflife' ? text(near) : `${supHtml(labelOf(now.what))} ${text(near)}`);
    if (now.what !== 'halflife') line(near.stable ? 'stable' : `T½ ${lifeOf(near) || 'not known'}`, 'nz-tip-dim');
    if (now.lines.length) for (const p of all) if (p.z !== near.z || p.a !== near.a) line(`${markup(p)} ${text(p)}`, 'nz-tip-dim');
    return box;
  }

  /* The line under the chart: what the nuclide selected has, or why it has no mark. */
  function lineHtml() {
    const { sel, what, here } = now, nuc = state.idx.get(sel.z, sel.a), who = `<b>${nameHtml(sel.z, sel.a, 0, nuc)}</b>`, label = supHtml(labelOf(what)), v = here && here.value;
    const out = [];
    if (what === 'halflife') out.push(!v ? `The half-life of ${who} is not known.` : v.stable ? `${who} is stable.` : `${who} has a half-life of ${lifeHtml(nuc.s[0])}.`);
    else if (!v) out.push(what === 'e2' && (sel.z % 2 || sel.a % 2) ? `${who} has an odd number of protons or of neutrons, and a first 2<sup>+</sup> level is given for nuclides with an even number of both.` : `${who} has no ${label} in this database.`);
    else if (v.doubt) out.push(`${who}: the ${label}${v.of ? '' : ' in the file'}, ${valueHtml(v)}, ${v.of ? `which is ${sumHtml({ of: v.of })} in the file, ` : ''}${esc(doubtOf(here))}. It is not drawn.`);
    else out.push(`${who}: ${label} ${valueHtml(v)}${v.of ? `, which is ${sumHtml({ of: v.of })}` : ''}.`);
    if (sel.k) out.push(`That is the ground state, and not ${nameHtml(sel.z, sel.a, sel.k, nuc)}.`);
    out.push(now.axis ? '<span class="nz-dim">Click a mark to choose that nuclide.</span>' : `None of ${supHtml(TRENDS.titled(now.way, now.no))} has one.`);
    return out.join(' ');
  }

  /* The nuclides of the line, the one selected marked: also those that have no value. */
  function tableHtml() {
    const { what, way, points, here } = now, life = what === 'halflife';
    const count = points.filter((p) => p.value).length;
    const last = (p) => { if (!life) return lifeOf(p); const g = nucOf(p).s[0]; return g ? supHtml(statedModes(g).join(', ')) : ''; };
    const value = (p) => (life ? lifeOf(p) || '<span class="nz-dim">—</span>' : !p.value ? '<span class="nz-dim">—</span>' : `${cellHtml(p.value)}${p.value.doubt ? `<div class="nz-warn">${esc(doubtOf(p))}</div>` : ''}`);
    const rows = points.map((p) => `<tr${p === here ? ' class="current" aria-current="true"' : ''}><th scope="row" class="text"><a href="#${esc(C.name(p.z, p.a, 0, nucOf(p)).key)}" class="nz-nuc" data-on-click="nz:trendGo" data-z="${p.z}" data-a="${p.a}">${markup(p)}</a></th><td>${p.at}</td><td${life ? ' class="text"' : ''}>${value(p)}</td><td class="text">${last(p)}</td></tr>`);
    return `<div class="nz-table-wrap"><table class="nz-table nz-trend-table"><caption>${supHtml(trendTitle())} <span class="nz-dim">(${count === points.length ? count : `${count} of ${points.length}`})</span></caption>
      <thead><tr><th scope="col" class="text">Nuclide</th><th scope="col">${way === 'isotopes' ? 'N' : 'Z'}</th><th scope="col"${life ? ' class="text"' : ''}>${life ? 'T½' : `${supHtml(labelOf(what))} (keV)`}</th><th scope="col" class="text">${life ? 'Decay' : 'T½'}</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
  }

  function notesHtml() {
    const { what, way, points, lines, axis } = now, every = [points, ...lines.map((l) => l.points)].flat(), values = every.map((p) => p.value).filter(Boolean);
    const out = [], { note } = C.COLOUR_MODES[what];
    if (note) out.push(supHtml(note));
    out.push('Each value is of the ground state.');
    if (axis && TRENDS.magic(way, points[0].at, points[points.length - 1].at).length) out.push(`A dashed line stands where a shell of ${way === 'isotopes' ? 'neutrons' : 'protons'} is full.`);
    if (values.some((v) => v.est && !v.doubt)) out.push(`An open mark is an estimate: from systematics or calculated${values.some((v) => v.est && !own(v)) ? ', or worked out from such a value (est.)' : ''}.`);
    if (values.some((v) => /[<≤>≥]/.test(v.sign) && !v.doubt)) out.push('An arrow points the way that a value known only as a limit may lie.');
    const off = every.filter((p) => p.value && p.value.doubt);
    if (off.length) out.push(`Not drawn: ${off.map(markup).join(', ')}, whose ${off.length > 1 ? 'values do' : 'value does'} not agree with those of the neighbouring nuclides.`);
    return `<ul class="nz-note">${out.map((n) => `<li>${n}</li>`).join('')}</ul>`;
  }

  /* ---------------------------------------------------------------------
     Along the line
     --------------------------------------------------------------------- */
  const go = (p, from) => ui.select({ z: p.z, a: p.a, k: 0 }, { from });

  /* An arrow key on the chart: along the line, or at the same place on the one beside it, or, where that has none there, at the nearest. */
  function step(way) {
    /* The card is of what the pointer is on, and the keys have gone on from there. */
    hideTip();
    const { sel, points, no, next } = now, here = TRENDS.placeOf(now.way, sel.z, sel.a);
    if (way === 'over' || way === 'under') {
      const other = way === 'over' ? next.find((m) => m > no) : next.filter((m) => m < no).pop();
      if (other === undefined) { say(`No line further ${way === 'over' ? 'up' : 'down'}.`); return; }
      go(TRENDS.along(state.idx, now.way, other, now.what).reduce((p, q) => (Math.abs(q.at - here) < Math.abs(p.at - here) ? q : p)), 'line');
      return;
    }
    const to = { next: points.find((p) => p.at > here), before: points.filter((p) => p.at < here).pop(), first: points[0], last: points[points.length - 1] }[way];
    if (to && to !== now.here) go(to, 'line');
    else say(`No nuclide further ${way === 'next' || way === 'last' ? 'right' : 'left'}.`);
  }

  /* ---------------------------------------------------------------------
     The tab saved
     --------------------------------------------------------------------- */
  /* "ensdf-260901-Sn-isotopes-S-2n". */
  const IN_FILE = { halflife: 'half-life', qb: 'Q-beta', qe: 'Q-EC', qa: 'Q-alpha', q2b: 'Q-2beta', qbn: 'Q-beta-n', sn: 'S-n', sp: 'S-p', s2n: 'S-2n', s2p: 'S-2p', e2: 'E-2plus' };
  const fileName = () => `ensdf-${releaseId()}-${TRENDS.tagged(now.way, now.no).replace(' ', '')}-${now.way}-${IN_FILE[now.what]}`;

  /* The chart drawn once more by itself, in the colours of the theme that is on just then, as wide as a page. */
  function picture() {
    if (!now || !now.axis) return null;
    const made = SVG.createTrend(document.createElement('div'), { width: PICTURE });
    made.render(drawing());
    const off = [now.points, ...now.lines.map((l) => l.points)].flat().filter((p) => p.value && p.value.doubt);
    return {
      title: trendTitle(),
      lines: off.length ? [`Without ${off.map(plainName).join(', ')}, whose ${off.length > 1 ? 'values do' : 'value does'} not agree with those of the neighbouring nuclides.`] : [],
      drawing: made.svg,
      keys: keyed(made).map((k) => ({ text: KINDS[k], mark: SVG.keyMark(k) })),
    };
  }

  const T = (name, width) => ({ name, width, text: true });
  const IS = { '>': 'more than', '≥': 'at least', '<': 'less than', '≤': 'at most', '≈': 'about' };
  /* Markup as plain text, for a table that a program reads. */
  const asText = (html) => { const d = document.createElement('div'); d.innerHTML = html; return C.asciiText(d.textContent).replace(/−/g, '-'); };

  /* The line on show, and after it those beside it. */
  function trendTable() {
    const { what } = now, life = what === 'halflife';
    const columns = [T('nuclide'), 'Z', 'N', 'A', ...(life ? [] : [`${C.asciiText(labelOf(what))} (keV)`, 'uncertainty (keV)', T('the value is', 24), T('worked out from', 34)]), T('half-life'), T('unc'), 'half-life (s)', ...(life ? [T('decay modes', 30)] : [])];
    const rows = [now.points, ...now.lines.map((l) => l.points)].flat().map((p) => {
      const g = nucOf(p).s[0], v = p.value;
      const value = !v ? ['', '', '', ''] : [own(v) ? v.text : DERIVE.rounded(v.v, v.u).v, v.hi > v.v ? +(v.hi - v.v).toPrecision(3) : '', [IS[v.sign], v.est ? 'estimated' : '', v.doubt ? C.asciiText(doubtOf(p)) : ''].filter(Boolean).join('; '), v.of ? asText(sumHtml({ of: v.of })) : ''];
      return [C.name(p.z, p.a, 0, nucOf(p)).text, p.z, p.a - p.z, p.a, ...(life ? [] : value), ...(g ? [g.st ? 'stable' : g.t, g.dt || '', g.st || g.ts === undefined ? '' : g.ts] : ['', '', '']), ...(life ? [g ? C.asciiText(statedModes(g).join('; ')) : ''] : [])];
    });
    return { name: 'Trend', columns, rows };
  }

  saves('trends', {
    what: 'the trend',
    any: () => !!now && now.points.length > 0,
    title: () => C.asciiText(trendTitle()),
    name: fileName,
    picture,
    about: () => [['of', 'the ground states'], ...(now.lines.length ? [['beside it', now.lines.map((l) => l.name).join(', ')]] : [])],
    tables: () => [trendTable()],
  });

  /* Set up once as the page starts. The chart is drawn to the width of its pane, in the next frame, as the Radiation tab's is. */
  function setupTrends() {
    KvotInfo.add({ trends: TOPIC });
    let width = 0, fit = 0;
    new ResizeObserver(() => {
      if (fit) return;
      fit = requestAnimationFrame(() => {
        fit = 0;
        const w = $('nzPaneTrends').clientWidth;
        if (state.tab !== 'trends' || !chart || !w || Math.abs(w - width) < 6) return;
        width = w;
        chart.resize();
      });
    }).observe($('nzPaneTrends'));
  }

  const TOPIC = {
    kicker: 'Trends',
    title: 'From nuclide to nuclide',
    lead: 'The nuclide you chose is on three lines of the chart: its isotopes, which have as many protons; its isotones, which have as many neutrons; and its isobars, which have the same mass number. The curve follows one quantity along one of them, for the ground states.',
    sections: [
      { heading: 'The chart', list: [
        'A square is a stable nuclide, and a circle a radioactive one. An open mark is an estimate, and an arrow points the way a limit goes.',
        'A dashed line stands where a shell of neutrons or of protons is full: at 2, 8, 20, 28, 50, 82 and 126.',
        'Point at the chart for the values. A click chooses the nuclide, here and on the chart of nuclides.',
        'On the keyboard the arrow keys go along the line, and those up and down to the line beside it.',
        'The box **with** draws the two lines on either side too, thin and grey. Where one steps away from the others, something changes there.',
      ] },
      { heading: 'What to look for', list: [
        'S(2n) along isotopes and S(2p) along isotones sink evenly, and take a step down just past a full shell.',
        'S(n) along isotopes goes up and down: a neutron that has a partner is held harder than one that has none.',
        'E(2⁺₁) is high where a shell is full, and low where nuclei are far from round.',
        'Q(β⁻) along isobars with an odd mass number falls all the way, and is below zero from the stable one on. With an even one the nuclides with an odd Z have more.',
        'Half-lives along isobars are longest at the stable ones, and shrink by about a power of ten for each step away.',
      ] },
      { heading: 'Not drawn', text: 'A value that does not agree with those of the neighbouring nuclides. The table has it, with a word of warning. Where a nuclide has no value, the curve has a gap, and the table a dash.' },
    ],
    more: { label: 'Trends along the chart', id: 'help-trends' },
  };

  registerActions({
    'nz:trendWhat': (ev, el) => { state.trend.what = el.value; renderTrends(); saveState(); ui.remember('setting'); },
    'nz:trendAlong': (ev, el) => { state.trend.along = el.value; renderTrends(); saveState(); ui.remember('setting'); },
    'nz:trendBeside': (ev, el) => { state.trend.beside = el.checked; renderTrends(); saveState(); ui.remember('setting'); },
    'nz:trendGo': (ev, el) => { if (otherTab(ev, el)) return; ev.preventDefault(); go({ z: +el.dataset.z, a: +el.dataset.a }, 'panel'); },
    /* From the Nuclide tab's table of energies: that one, along the line last looked at. */
    'nz:trendOf': (ev, el) => { state.trend.what = el.dataset.what; ui.setTab('trends'); },
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    renderTrends, setupTrends, trendTitle, trendInWords, onLine,
  });
}(EnsdfUI));
