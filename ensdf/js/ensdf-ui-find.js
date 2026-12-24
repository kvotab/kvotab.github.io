/* ==========================================================================
   ENSDF.HTML, THE PAGE: FINDING A NUCLIDE

   By its name: the search field, which reads a whole name (ensdf-core's
   parseQuery) and, while one is being typed, lists under it what the name
   may come to (ensdf-suggest.js). And by what it gives off, the first of
   the ways of the Find nuclides view: it takes the energies of gamma rays
   or alpha particles and lists the nuclides that have a line at each of
   them (ensdf-lines.js), from the lines of the database on show -- a file
   of its own for a release on the site, gathered from the per-mass details
   for one that was opened. The view's other ways are ensdf-ui-lists.js's;
   which of them is on show is kept here. The (i) on the view's bar is the
   site's (kvot-info.js). The map of the page's files is in ensdf-ui-core.js.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // ensdf-ui-core.js
    $, esc, state, saveState, supHtml, download, cell,
    // ensdf-ui-panel.js
    loadDetail,
  } = ui;

  const C = KVOT_ENSDF_CORE;
  const INV = KVOT_ENSDF_INVENTORY;
  const LINES = KVOT_ENSDF_LINES;
  const SRC = KVOT_ENSDF_SOURCES;
  const SUGGEST = KVOT_ENSDF_SUGGEST;

  /* ---------------------------------------------------------------------
     The search field, and what is offered under it
     --------------------------------------------------------------------- */
  const SUGGESTIONS = 8;
  let offered = [];        // what the list holds: ensdf-suggest's rows
  let offeredAt = -1;      // the one the arrow keys are on, or -1 for the field's own text

  function drawOffered() {
    const box = $('nzSuggest'), input = $('nzSearch');
    const open = offered.length > 0;
    box.hidden = !open;
    input.setAttribute('aria-expanded', String(open));
    if (offeredAt >= 0 && open) input.setAttribute('aria-activedescendant', `nzSug${offeredAt}`);
    else input.removeAttribute('aria-activedescendant');
    box.innerHTML = offered.map((s, i) => `<li role="option" id="nzSug${i}" data-i="${i}" aria-selected="${i === offeredAt}"${i === offeredAt ? ' class="active"' : ''}>`
      + `<span class="nz-sug-name">${supHtml(s.name)}</span><span class="nz-sug-long">${esc(s.long)}</span><span class="nz-sug-life">${supHtml(s.life)}</span></li>`).join('');
  }

  function offer() {
    offered = state.idx ? SUGGEST.suggest(state.idx, $('nzSearch').value, SUGGESTIONS) : [];
    offeredAt = -1;
    drawOffered();
  }

  function offerNothing() {
    if (!offered.length && $('nzSuggest').hidden) return;
    offered = [];
    offeredAt = -1;
    drawOffered();
  }

  /* One of those offered, taken: the field says which. */
  function take(s) {
    $('nzSearch').value = s.key;
    offerNothing();
    ui.select({ z: s.z, a: s.a, k: s.k }, { from: 'search' });
  }

  /* The field as it stands: a whole name is that nuclide; a name only begun
     is the first of what would be offered for it. */
  function runSearch() {
    const q = $('nzSearch').value;
    const p = ui.pickFromQuery(q);
    if (p) { offerNothing(); ui.select(p, { from: 'search' }); return; }
    const first = state.idx ? SUGGEST.suggest(state.idx, q, 1)[0] : null;
    if (first) { take(first); return; }
    offerNothing();
    notifyUser(state.idx ? `No nuclide called “${q.trim()}” in ${state.source.label}. Try 60Co, U-238, Tc-99m or an element name.` : 'The database is still loading.');
  }

  function searchKey(ev) {
    const n = offered.length;
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      if (!n) {
        if (ev.key === 'ArrowDown') { offer(); if (offered.length) ev.preventDefault(); }
        return;
      }
      /* Down from the last, and up from the first, is the field's own text again. */
      ev.preventDefault();
      offeredAt = ((offeredAt + 1 + (ev.key === 'ArrowDown' ? 1 : n)) % (n + 1)) - 1;
      drawOffered();
      const at = offeredAt >= 0 ? $(`nzSug${offeredAt}`) : null;
      if (at) at.scrollIntoView({ block: 'nearest' });
    } else if (ev.key === 'Enter') {
      ev.preventDefault();
      if (offeredAt >= 0 && offered[offeredAt]) take(offered[offeredAt]);
      else runSearch();
    } else if (ev.key === 'Escape' && n) {
      /* The list goes, and what was typed stays. */
      ev.preventDefault();
      offerNothing();
    }
  }

  /* Set up once as the page starts. */
  function setupSearch() {
    const box = $('nzSuggest'), input = $('nzSearch');
    /* A press on the list must not take the keyboard from the field, which would close the list before the click. */
    box.addEventListener('pointerdown', (ev) => ev.preventDefault());
    box.addEventListener('click', (ev) => {
      const li = ev.target.closest('li[data-i]');
      if (li && offered[+li.dataset.i]) take(offered[+li.dataset.i]);
    });
    input.addEventListener('blur', offerNothing);
    /* "/" from anywhere but a field goes to the search. */
    document.addEventListener('keydown', (ev) => {
      if (ev.key !== '/' || ev.ctrlKey || ev.metaKey || ev.altKey || ev.defaultPrevented) return;
      const t = ev.target;
      if (t && t.closest && t.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]')) return;
      ev.preventDefault();
      input.focus();
      input.select();
    });
  }

  /* ---------------------------------------------------------------------
     The Find nuclides view: which of its ways is on show
     --------------------------------------------------------------------- */
  /* The parts of the bar, and of the row under it, that belong to the way chosen. */
  function showFinder() {
    document.querySelectorAll('.nz-linesview [data-find]').forEach((el) => { el.hidden = el.dataset.find !== state.finder; });
    $('nzLinesKind').value = state.finder === 'lines' ? state.lines.kind : state.finder;
    /* A list of nuclides that are only in another source has none to pick out, and puts it away. */
    $('nzFoundOnChart').hidden = false;
  }

  /* The view shown, the way chosen, or the database changed under it. */
  function renderFind() {
    /* A search still under way was for what is no longer on show. */
    job += 1;
    clearTimeout(timer);
    if (state.view !== 'lines') { found = null; return; }
    if (state.finder === 'lines') { runLines(); return; }
    found = null;
    ui.renderList();
  }

  /* ---------------------------------------------------------------------
     By the energy of a line: the lines of the database on show
     --------------------------------------------------------------------- */
  /* How many nuclides the list shows before it asks, and how many lines of one nuclide at one energy. */
  const GROUP_PAGE = 60;
  const PER_ENERGY = 3;
  const MIN_I = [[0, 'any'], [0.01, '≥ 0.01 %'], [0.1, '≥ 0.1 %'], [1, '≥ 1 %'], [10, '≥ 10 %']];
  /* The half-lives a chain's members can be asked to have (ensdf-core.js), from a second up. */
  const LIVES = [{ id: 'any', s: 0, text: 'any', span: '' }].concat(C.LIFE_OPTIONS.filter((o) => o.life >= 1).map((o) => ({ id: o.id, s: o.life, text: `≥ ${o.span}`, span: o.span })));
  const lifeOf = () => LIVES.find((o) => o.id === state.lines.life) || LIVES[0];

  /* A database's lines, ready to be searched: read once for each. */
  const READY = new WeakMap();
  function linesOf(src) {
    let p = READY.get(src);
    if (!p) {
      const id = src.key.slice(2);
      const lines = src.kind === 'builtin'
        ? SRC.loadScriptData(id, 'lines', `${SRC.DATA_DIR}${id}/lines.js`).catch(() => gather(src))
        : gather(src);
      p = lines.then((l) => LINES.ready(l));
      p.catch(() => READY.delete(src));
      READY.set(src, p);
    }
    return p;
  }

  /* The lines of a database that has no file of them: from its per-mass
     details, a few at a time, as ensdf/scripts/gen-ensdf.mjs makes the file. */
  async function gather(src) {
    const masses = [...new Set(src.summary.nuclides.map((n) => n.a))].sort((p, q) => p - q);
    const total = masses.length;
    const details = [];
    let done = 0;
    /* A release's file that does not arrive (its source answers with nothing) is asked for
       twice more. Without it the list would be short of that mass number's lines and say
       nothing of it, so then there is no list: the view says the lines could not be read,
       and the next search starts the reading again. A database that was opened has its
       details in hand, and one without a mass number's has none to give. */
    const detailOf = async (a) => {
      for (let asked = 1; ; asked++) {
        const d = await loadDetail(src, a);
        if (d || src.kind !== 'builtin') return d;
        if (asked >= 3) throw new Error(`the file of mass number ${a} did not arrive`);
      }
    };
    /* Six readers share the list. One that cannot have its file stops the rest, which would
       else go on to say how far they have come, over the line that says it could not be read. */
    let stopped = false;
    const one = async () => {
      while (masses.length && !stopped) {
        let d;
        try { d = await detailOf(masses.shift()); } catch (e) { stopped = true; throw e; }
        if (stopped) return;
        details.push(d);
        done += 1;
        if (src === state.source && state.view === 'lines' && state.finder === 'lines' && !(done % 10)) say(esc(`Reading the lines of ${src.label}: ${done} of ${total} mass numbers…`));
      }
    };
    await Promise.all([one(), one(), one(), one(), one(), one()]);
    return LINES.collect(details);
  }

  /* A number typed into the tolerance field, or NaN: a comma is the decimal mark. */
  function readTol(text) {
    const s = String(text).trim().replace(',', '.');
    return /^(\d+\.?\d*|\.\d+)$/.test(s) ? +s : NaN;
  }

  const eText = (v) => String(+v.toPrecision(7));
  const tolText = (v) => String(+v.toPrecision(4));
  /* An intensity, per cent of decays: four figures, a power of ten below a thousandth. */
  const iHtml = (v) => (v >= 1e-3 ? esc(String(+v.toPrecision(4))) : supHtml(INV.numText(v)));
  const dText = (de) => { const t = Math.abs(de).toFixed(2); return `${+t === 0 ? '' : de > 0 ? '+' : '−'}${t}`; };
  const list = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);
  const plural = (n, one, many) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;
  const nucName = (z, a, k) => C.plainName(z, a, k, state.idx.get(z, a));

  let found = null;        // the last search: {res, opt, life, src, groups}, groups in the order on show
  let showAll = false;
  let job = 0;
  let timer = 0;

  function say(html) { $('nzLinesSum').innerHTML = html; }

  /* The view as the settings and the field have it: looked up again. */
  async function runLines() {
    clearTimeout(timer);
    const my = ++job;
    const L = state.lines;
    const src = state.source;
    const asked = LINES.energies(L.text);
    $('nzLinesE').toggleAttribute('aria-invalid', asked.bad.length > 0);
    if (!src || !state.idx || !asked.list.length) { found = null; drawLines(asked); return; }
    let rd;
    try {
      if (!READY.has(src)) { found = null; drawLines(asked, `Reading the lines of ${src.label}…`); }
      rd = await linesOf(src);
    } catch (e) {
      if (my === job) { found = null; drawLines(asked, `The lines of ${src.label} could not be read: ${e && e.message ? e.message : 'they did not arrive'}.`, true); }
      reportFailure('ensdf:lines', e);
      return;
    }
    if (my !== job || src !== state.source) return;
    const life = lifeOf();
    const opt = { kind: L.kind === 'a' ? 'a' : 'g', energies: asked.list, tol: L.tol, minI: L.minI, minLifeS: life.s };
    const res = LINES.find(rd, state.idx, opt);
    found = { res, opt, life, src, asked, groups: LINES.sorted(res.groups, L.by, L.rev) };
    showAll = false;
    drawLines(asked);
  }

  /* A search shortly after the last keystroke. */
  function runSoon() {
    clearTimeout(timer);
    timer = setTimeout(runLines, 180);
  }

  /* What was asked for, in words: "a γ ray within 1 keV of 661.7 keV". */
  function askedText(opt) {
    const k = LINES.KINDS[opt.kind];
    const es = opt.energies.map(eText);
    const tol = `within ${tolText(opt.tol)} keV`;
    return es.length === 1 ? `${opt.kind === 'a' ? 'an' : 'a'} ${k.name} ${tol} of ${es[0]} keV` : `${k.names} ${tol} of ${list(es)} keV`;
  }

  function sumHtml() {
    const { res, opt, life, asked } = found;
    const n = res.groups.length;
    const out = [];
    const several = opt.energies.length > 1;
    if (n) out.push(`<b>${plural(n, 'nuclide has', 'nuclides have')}</b> ${esc(askedText(opt))}${several ? ', each of them' : ''}.`);
    else out.push(`<b>No nuclide has</b> ${esc(askedText(opt))}${several ? ', each of them' : ''}.`);
    if (several) out.push(`${opt.energies.map((e, i) => `${plural(res.per[i], 'has', 'have')} one at ${esc(eText(e))}`).join(', ')}.`);
    const asks = [];
    if (opt.minI > 0) asks.push(`an intensity of at least ${opt.minI} % of decays`);
    if (life.s) asks.push(`a half-life of at least ${life.span}`);
    if (asks.length) out.push(`<span class="nz-dim">Asked for: ${esc(asks.join(', and '))}.</span>`);
    if (!n && (asks.length || opt.tol < 1)) out.push('<span class="nz-dim">A wider ±, a lower intensity or any half-life may find one.</span>');
    if (asked.bad.length) out.push(`<span class="nz-lines-bad">Not read as an energy: ${esc(asked.bad.join(' '))}.</span>`);
    if (asked.more) out.push(`<span class="nz-dim">The first ${LINES.MAX_ENERGIES} energies are looked for.</span>`);
    if (!n && !several && !asks.length) out.push(`<span class="nz-dim">${esc(found.src.label)} lists ${opt.kind === 'a' ? 'α particles' : 'γ rays'} of decay data sets that give absolute intensities.</span>`);
    return out.join(' ');
  }

  /* A heading a click orders the list by: again turns it round. ΔE's order is how far the
     lines are from the energies asked for, the nearest first, which is why it is that heading
     and not the energy's: with several energies asked for a list has no one order of energy. */
  function sortHead(by, label, cls) {
    const on = state.lines.by === by;
    const down = (by === 'intensity' || by === 'life') !== !!state.lines.rev;   // the largest first
    return `<th${cls ? ` class="${cls}"` : ''}${on ? ` aria-sort="${down ? 'descending' : 'ascending'}"` : ''}><button type="button" class="nz-th" data-on-click="nz:linesSort" data-by="${by}">${label}</button></th>`;
  }

  /* busy: a line in place of an answer, while the lines are read; failed: they could not be, and the line has a way to try again. */
  function drawLines(asked, busy, failed) {
    const box = $('nzLinesTable'), note = $('nzLinesNote'), empty = $('nzLinesEmpty');
    $('nzLinesTools').hidden = !(found && found.res.groups.length);
    if (!found) {
      box.innerHTML = '';
      note.innerHTML = '';
      const bad = asked && asked.bad.length ? `<span class="nz-lines-bad">Not read as an energy: ${esc(asked.bad.join(' '))}.</span>` : '';
      say(busy ? `${esc(busy)}${failed ? ' <button type="button" class="nz-link" data-on-click="nz:linesAgain">Try again</button>' : ''}` : bad);
      empty.hidden = !!busy || !!(asked && asked.list.length);
      return;
    }
    empty.hidden = true;
    say(sumHtml());
    const { opt, groups } = found;
    const shown = showAll ? groups : groups.slice(0, GROUP_PAGE);
    if (!groups.length) { box.innerHTML = ''; note.innerHTML = notesHtml(); return; }
    const html = [`<table class="nz-table nz-lines-table"><thead><tr>${sortHead('name', 'Nuclide', 'text')}${sortHead('life', 'T½', 'text')}<th class="text">Decay</th><th>E (keV)</th>${sortHead('energy', 'ΔE')}${sortHead('intensity', 'I (%)')}</tr></thead>`];
    for (const g of shown) {
      const nuc = state.idx.get(g.z, g.a);
      const key = C.name(g.z, g.a, g.k, nuc).key;
      const link = (z, a, k) => `<a href="#${esc(C.name(z, a, k, state.idx.get(z, a)).key)}" class="nz-nuc" data-on-click="nz:linesGo" data-z="${z}" data-a="${a}" data-k="${k}">${supHtml(nucName(z, a, k))}</a>`;
      const rows = [];
      opt.energies.forEach((_, ai) => {
        const ls = g.lines.filter((l) => l.ask === ai);
        ls.slice(0, PER_ENERGY).forEach((l) => rows.push(l));
        if (ls.length > PER_ENERGY) rows.push({ rest: ls.length - PER_ENERGY });
      });
      html.push(`<tbody data-key="${esc(key)}">`);
      rows.forEach((l, i) => {
        const head = i ? '<td class="text"></td><td class="text"></td>' : `<td class="text nz-lines-nuc">${link(g.z, g.a, g.k)}</td><td class="text">${supHtml(g.st.st ? 'stable' : C.halfLifeShort(g.st) || '?')}</td>`;
        if (l.rest) { html.push(`<tr>${head}<td class="text nz-dim" colspan="4">and ${plural(l.rest, 'weaker line', 'weaker lines')} within the ±</td></tr>`); return; }
        const own = l.from.z === g.z && l.from.a === g.a && l.from.k === g.k;
        const mode = supHtml(C.modeText(l.mode));
        html.push(`<tr>${head}<td class="text">${own ? mode : `<span class="nz-dim">via</span> ${link(l.from.z, l.from.a, l.from.k)} ${mode}`}</td><td>${esc(eText(l.e))}</td><td class="nz-dim">${esc(dText(l.de))}</td><td>${l.more ? '≥ ' : ''}${iHtml(l.i)}</td></tr>`);
      });
      html.push('</tbody>');
    }
    html.push('</table>');
    if (shown.length < groups.length) html.push(`<p><button type="button" class="nz-btn secondary" data-on-click="nz:linesAll">Show all ${groups.length.toLocaleString('en')} nuclides</button></p>`);
    box.innerHTML = html.join('');
    note.innerHTML = notesHtml();
  }

  /* Under the list: what the numbers are, and what is not there. */
  function notesHtml() {
    const { opt, life } = found;
    const notes = [];
    notes.push('An intensity is in per cent of the decays of the nuclide it is listed under; ΔE is the line’s energy less the one asked for. A click on a nuclide opens its Radiation tab.');
    if (life.s) notes.push(`With a half-life asked for, a nuclide has the lines of the shorter-lived nuclides that follow it in its decay chain as well, down to the next that lives at least ${esc(life.span)}: they decay as fast as it makes them (secular equilibrium). A line marked “via” is one of theirs, at the share of the nuclide’s decays that passes through them.`);
    else notes.push('With any half-life, every nuclide and isomer stands for itself. Ask for a half-life, and a nuclide is listed with the lines of the short-lived nuclides that follow it in its decay chain: <sup>226</sup>Ra with those of <sup>214</sup>Bi.');
    notes.push(opt.kind === 'a'
      ? 'Not listed: an α particle whose intensity the data set gives only as an upper limit.'
      : 'Not listed: X-rays and annihilation radiation, which are not records in ENSDF; the γ rays of a data set that gives only relative intensities, or of spontaneous fission; and a line whose intensity is given only as an upper limit.');
    return `<ul class="nz-note">${notes.map((n) => `<li>${n}</li>`).join('')}</ul>`;
  }

  function linesCsv() {
    if (!found || !found.groups.length) return;
    const { opt, life, groups, src } = found;
    const ascii = (z, a, kk) => C.name(z, a, kk, state.idx.get(z, a)).text;
    const rows = [
      ['ENSDF: nuclides by the energy of a line'],
      ['release', src.label],
      ['radiation', opt.kind === 'a' ? 'alpha particles' : 'gamma rays'],
      ['energies asked for (keV)', ...opt.energies.map(eText)],
      ['tolerance (keV)', tolText(opt.tol)],
      ['intensity at least (% of decays)', opt.minI || 'any'],
      ['half-life at least', life.span || 'any'],
      [],
      ['nuclide', 'Z', 'A', 'half-life', 'half-life (s)', 'energy asked for (keV)', `${opt.kind === 'a' ? 'alpha' : 'gamma'} energy (keV)`, 'difference (keV)', 'intensity (% of the nuclide’s decays)', 'at least', 'given off by', 'decay', 'share of the nuclide’s decays through it'],
    ];
    for (const g of groups) {
      for (const l of g.lines) {
        rows.push([ascii(g.z, g.a, g.k), g.z, g.a, g.st.st ? 'stable' : g.st.t || '', g.st.st ? 'Infinity' : g.st.ts ?? '', eText(opt.energies[l.ask]), l.e, +l.de.toFixed(4), +l.i.toPrecision(6), l.more ? 'yes' : '',
          ascii(l.from.z, l.from.a, l.from.k), l.mode, +l.f.toPrecision(6)]);
      }
    }
    const name = `ensdf-${opt.kind === 'a' ? 'alpha' : 'gamma'}-${opt.energies.map(eText).join('-')}-keV.csv`;
    download(name, String.fromCharCode(0xFEFF) + rows.map((r) => r.map(cell).join(',')).join('\r\n'), 'text/csv');
  }

  /* The nuclides found, picked out on the chart of nuclides. */
  function linesOnChart() {
    if (!found || !found.groups.length) return;
    const ids = new Set(found.groups.map((g) => g.z * 1000 + g.a));
    /* The chart has one cell for a nuclide and its isomers, which the list counts apart. */
    const fewer = ids.size < found.groups.length ? ', an isomer counted with its nuclide' : '';
    ui.pickOnChart({ ids, text: `${plural(ids.size, 'nuclide', 'nuclides')} with ${askedText(found.opt)}${fewer}` });
  }

  /* The settings as the state has them: once, as the page starts. */
  function setupLines() {
    const L = state.lines;
    showFinder();
    $('nzLinesE').value = L.text;
    $('nzLinesTol').value = tolText(L.tol);
    $('nzLinesMinI').innerHTML = MIN_I.map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join('');
    $('nzLinesMinI').value = String(MIN_I.some(([v]) => v === L.minI) ? L.minI : 0);
    $('nzLinesLife').innerHTML = LIVES.map((o) => `<option value="${esc(o.id)}">${esc(o.text)}</option>`).join('');
    $('nzLinesLife').value = lifeOf().id;
    kindWords();
    KvotInfo.add({ lines: LINES_TOPIC });
  }

  /* An energy looked up from another part of the page: the view opened with it in the field. */
  function lookUp(kind, e) {
    const L = state.lines;
    L.kind = kind === 'a' ? 'a' : 'g';
    L.text = eText(e);
    state.finder = 'lines';
    showFinder();
    $('nzLinesE').value = L.text;
    kindWords();
    ui.setView('lines');
  }

  /* The field's example follows the radiation looked for. */
  function kindWords() {
    $('nzLinesE').placeholder = state.lines.kind === 'a' ? '5485.6' : '661.7, or 1173.2 1332.5';
  }

  /* Names are written with a hyphen here: the panel is plain text, which has no superscripts. */
  const LINES_TOPIC = {
    kicker: 'Find nuclides',
    title: 'Nuclides by the energy of a line',
    lead: 'Type the energy of a γ ray or of an α particle, in keV, and the nuclides that give one off within the ± are listed, the strongest line first. It is the question a measured spectrum asks: which nuclide has a peak here?',
    sections: [
      { heading: 'Energies', list: [
        'One energy, or up to six: `1173.2 1332.5`. With several, a nuclide is listed only if it has a line at every one of them.',
        'A blank or a semicolon sets energies apart. A comma is the decimal mark, `661,7`; where an energy has a point, a comma sets energies apart too.',
        '**±** is how far a line may be from the energy typed, in keV.',
      ] },
      { heading: 'Intensity', text: 'A line’s intensity is in per cent of the decays of the nuclide it is listed under. **Intensity** leaves out the lines weaker than the one chosen. A click on a heading of the list puts it in that column’s order, and again turns it round: the strongest first, the longest lived first, or under **ΔE** the nearest to the energy typed first.' },
      { heading: 'Half-life', text: [
        'With **any**, every nuclide and isomer stands for itself: the 661.657 keV line is listed under Ba-137m, which gives it off, and under Cs-137, whose own data set has it.',
        'With a half-life chosen, only nuclides that live that long are listed, and each has the lines of the shorter-lived nuclides that follow it in its decay chain as well, down to the next that lives that long: they decay as fast as it makes them (secular equilibrium). With a year, Ra-226 has the 609 keV line of Bi-214, marked “via”, at the share of its decays that passes through Bi-214; U-238 does not, with U-234, Th-230 and Ra-226 between. It is what a sample that has stood for a while shows.',
      ] },
      { heading: 'Not listed', list: [
        'X-rays and annihilation radiation, which are not records in ENSDF.',
        'The γ rays of a data set that gives only relative intensities, and those filed under spontaneous fission, which are the γ rays of single fission fragments.',
        'A line whose intensity is given only as an upper limit.',
        'The lines of a data set measured on two isomers together, or on a level that is not among the states listed here. The nuclide’s Radiation tab has them.',
      ] },
      { heading: 'On chart and CSV', text: '**On chart** picks the nuclides found out on the chart of nuclides, the others drawn faint, until **Show all** in the box over the legend. **CSV** saves every line found, with the nuclide that gives it off.' },
    ],
    more: { label: 'Finding nuclides', id: 'nzHelpLines' },
  };

  registerActions({
    'nz:searchKey': (ev) => searchKey(ev),
    'nz:searchInput': () => offer(),
    'nz:search': () => runSearch(),
    /* γ rays and α particles are two choices of one way; each of the others is one of its own. */
    'nz:linesKind': (ev, el) => {
      const lines = el.value === 'g' || el.value === 'a';
      state.finder = lines ? 'lines' : el.value;
      if (lines) { state.lines.kind = el.value; kindWords(); }
      showFinder();
      renderFind();
      saveState();
    },
    'nz:linesText': (ev, el) => { state.lines.text = el.value.slice(0, 200); runSoon(); saveState(); },
    'nz:linesTol': (ev, el) => {
      /* Text on its way to a number leaves the ± as it was. */
      const v = readTol(el.value);
      if (!(v >= 0)) return;
      el.removeAttribute('aria-invalid');
      state.lines.tol = v;
      runSoon();
      saveState();
    },
    'nz:linesTolDone': (ev, el) => { el.toggleAttribute('aria-invalid', !(readTol(el.value) >= 0)); },
    'nz:linesMinI': (ev, el) => { state.lines.minI = +el.value || 0; runLines(); saveState(); },
    'nz:linesLife': (ev, el) => { state.lines.life = el.value; runLines(); saveState(); },
    'nz:linesSort': (ev, el) => {
      const L = state.lines;
      if (L.by === el.dataset.by) L.rev = !L.rev; else { L.by = el.dataset.by; L.rev = false; }
      if (found) { found.groups = LINES.sorted(found.res.groups, L.by, L.rev); drawLines(found.asked); }
      /* Drawn again, the heading pressed is a new button: the keyboard stays on it. */
      const again = document.querySelector(`#nzLinesTable .nz-th[data-by="${L.by}"]`);
      if (again) again.focus();
      saveState();
    },
    'nz:linesAgain': () => runLines(),
    'nz:linesAll': () => { showAll = true; if (found) drawLines(found.asked); },
    'nz:linesExample': (ev, el) => {
      const L = state.lines;
      L.kind = el.dataset.kind === 'a' ? 'a' : 'g';
      L.text = el.dataset.text;
      if (el.dataset.life) L.life = el.dataset.life;
      $('nzLinesKind').value = L.kind;
      $('nzLinesE').value = L.text;
      $('nzLinesLife').value = lifeOf().id;
      kindWords();
      runLines();
      saveState();
    },
    /* A nuclide of the list, with what it gives off: the view stays, for the next one. */
    'nz:linesGo': (ev, el) => {
      ev.preventDefault();
      state.tab = 'radiation';
      ui.select({ z: +el.dataset.z, a: +el.dataset.a, k: +el.dataset.k }, { from: 'panel' });
    },
    'nz:foundOnChart': () => { if (state.finder === 'lines') linesOnChart(); else ui.listOnChart(); },
    'nz:foundCsv': () => { if (state.finder === 'lines') linesCsv(); else ui.listCsv(); },
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    setupSearch, setupLines, renderFind, lookUp, LIVES, plural,
  });
}(EnsdfUI));
