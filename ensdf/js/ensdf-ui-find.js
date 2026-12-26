/* ==========================================================================
   ENSDF.HTML, THE PAGE: FINDING A NUCLIDE

   By its name: the search field, which reads a whole name (ensdf-core's
   findState) and, while one is being typed, lists under it what it may come
   to (ensdf-suggest.js). An energy typed there is looked up in the Find
   nuclides view.

   That view has several ways to look, each in its own file, which gives it
   here by finder(): by a whole spectrum (ensdf-ui-peaks.js), by half-life
   and decay and by what differs from another source (ensdf-ui-lists.js), and
   the reader's own list (ensdf-ui-own.js). Which of them is on show, and
   what they do alike, is here: the line over what was found, the list, the
   notes under it, and its place on the chart and in the Save menu.

   So is the first of them, by the energy of a line: it takes the energies
   of gamma rays or alpha particles and lists the nuclides that have a line
   at each of them (ensdf-lines.js), from the lines of the database on show
   -- a file of its own for a release on the site, gathered from the per-mass
   details for one that was opened. The map of the page's files is in
   ensdf-ui-core.js.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // ensdf-ui-core.js
    $, esc, state, saveState, supHtml, otherTab, badField, redraw, lead,
    // ensdf-ui-save.js
    saves, showSaves, releaseName,
    // ensdf-ui-panel.js
    loadDetail,
  } = ui;

  const C = KVOT_ENSDF_CORE;
  const INV = KVOT_ENSDF_INVENTORY;
  const LINES = KVOT_ENSDF_LINES;
  const SRC = KVOT_ENSDF_SOURCES;
  const SUGGEST = KVOT_ENSDF_SUGGEST;
  const UNITS = KVOT_ENSDF_UNITS;

  const count = (n) => n.toLocaleString('en');
  const plural = (n, one, many) => `${count(n)} ${n === 1 ? one : many}`;
  /* "A, B and C". */
  const series = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);
  const eText = (v) => String(+v.toPrecision(7));

  /* ---------------------------------------------------------------------
     The search field, and what is offered under it
     --------------------------------------------------------------------- */
  const SUGGESTIONS = 8;
  let offered = [];        // what the list holds: ensdf-suggest's rows, or what energies may be looked up as, {find, text, name, long}
  let offeredAt = -1;      // the one the arrow keys are on, or -1 for the field's own text

  const searchBad = (why) => badField($('nzSearch'), why, $('nzSearchBad'));

  function offersFor(text) {
    if (!state.idx) return [];
    const asked = LINES.typed(text);
    return asked ? energyOffers(asked) : SUGGEST.suggest(state.idx, text, SUGGESTIONS);
  }
  /* One energy is a line's; a few, a nuclide's that has them all, or the peaks of a spectrum that several made; and many are peaks. */
  function energyOffers({ list, kinds }) {
    const text = list.map(eText).join(' '), at = list.length < 4 ? `${series(list.map(eText))} keV` : `${list.length} energies`;
    const lines = list.length > LINES.MAX_ENERGIES ? [] : kinds.map((k) => ({ find: k, text, name: LINES.KINDS[k].names, long: `at ${list.length > 1 && list.length < 4 ? 'each of ' : ''}${at}` }));
    return list.length > 1 ? [...lines, { find: 'peaks', text, name: 'a spectrum', long: `with peaks at ${at}` }] : lines;
  }

  function drawOffered() {
    const box = $('nzSuggest'), input = $('nzSearch');
    const open = offered.length > 0;
    box.hidden = !open;
    input.setAttribute('aria-expanded', String(open));
    if (offeredAt >= 0 && open) input.setAttribute('aria-activedescendant', `nzSug${offeredAt}`);
    else input.removeAttribute('aria-activedescendant');
    box.innerHTML = offered.map((s, i) => `<li role="option" id="nzSug${i}" data-i="${i}" aria-selected="${i === offeredAt}"${i === offeredAt ? ' class="active"' : ''}>`
      + `<span class="nz-sug-name">${supHtml(s.name)}</span><span class="nz-sug-long">${esc(s.long)}</span><span class="nz-sug-life">${supHtml(s.life || '')}</span></li>`).join('');
  }

  function offer() {
    offered = offersFor($('nzSearch').value);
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
    offerNothing();
    searchBad('');
    if (s.find) { lookUp(s.find, s.text); return; }
    $('nzSearch').value = s.key;
    foundIt({ z: s.z, a: s.a, k: s.k });
  }
  /* The nuclide searched for, on show. The chart has the keyboard then, whose arrow keys go on from there; in another
     view the field keeps it, but on a touch screen, where the keys on the screen would cover what was found. */
  function foundIt(sel) {
    ui.select(sel, { from: 'search' });
    if (state.view === 'chart') ui.chart.focus();
    else if (matchMedia('(pointer: coarse)').matches) $('nzSearch').blur();
  }

  /* The field as it stands: a whole name is that nuclide, and an energy that energy; a name only begun is the first of
     what would be offered for it. */
  function runSearch() {
    const q = $('nzSearch').value;
    const p = ui.pickFromQuery(q);
    if (p) { offerNothing(); searchBad(''); foundIt(p); return; }
    const [first] = offersFor(q);
    if (first) { take(first); return; }
    offerNothing();
    $('nzSearch').focus();
    if (q.trim()) searchBad(whyNot(q.trim()));
  }

  /* Why there is nothing by that name. */
  function whyNot(text) {
    if (!state.idx) return 'The database is still on its way.';
    const p = C.parseQuery(text), db = releaseName();
    if (p && p.a !== undefined) {
      const name = C.name(p.z, p.a, 0, null).text, el = C.ELEMENTS[p.z];
      if (p.iso && state.idx.get(p.z, p.a)) return `${name} has no isomer ${p.iso} in ${db}.`;
      const masses = state.idx.shown.filter((n) => n.z === p.z).map((n) => n.a);
      if (el && masses.length) return `${name} is not in ${db}, which has ${el[1]} from A = ${Math.min(...masses)} to ${Math.max(...masses)}.`;
    }
    return `There is no nuclide called “${text.length > 40 ? `${text.slice(0, 40)}…` : text}” in ${db}. Write 60Co, Co-60, cobalt-60 or 99mTc, or an energy such as 661.7 keV.`;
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
    } else if (ev.key === 'Escape' && (n || !$('nzSearchBad').hidden)) {
      /* The list goes, and what was typed stays. */
      ev.preventDefault();
      ev.stopImmediatePropagation();
      offerNothing();
      searchBad('');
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
    input.addEventListener('blur', () => { offerNothing(); searchBad(''); });
    /* "/" from anywhere but a field goes to the search. */
    document.addEventListener('keydown', (ev) => {
      if (ev.key !== '/' || !state.oneKey || ev.ctrlKey || ev.metaKey || ev.altKey || ev.defaultPrevented) return;
      const t = ev.target;
      if (document.querySelector('dialog[open]') || (t && t.closest && t.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]'))) return;
      ev.preventDefault();
      input.focus();
      input.select();
    });
  }

  /* ---------------------------------------------------------------------
     The Find nuclides view: its ways to look, and what they do alike
     --------------------------------------------------------------------- */
  /*
    A way to look, by its id in state.finder:
      setup()    its menus filled, once as the page starts
      controls() its settings, as the state has them, in the bar
      draw()     what is asked for looked up, and shown by found()
      leave()    what is under way stopped: another way, or another view, is on show
      topic      the text of its (i)
  */
  const WAYS = new Map();
  const finder = (id, way) => WAYS.set(id, way);
  const wayNow = () => WAYS.get(state.finder);
  const viewOpen = (...ids) => state.view === 'lines' && ids.includes(state.finder);

  let answer = null;       // what is on show: found()'s
  let sumHad = '';         // the line over the list, as it was last written: the same again is not said again

  /**
   * What a way to look has come to.
   *
   * @param {{sum?: string, table?: string, notes?: string[], empty?: string, chart?: {ids: Set, text: string}, save?: Object}} next
   *   as markup: sum the line over the list, table the list, notes what is
   *   said under it, empty what stands there while nothing is asked for;
   *   chart: the nuclides to pick out on the chart, and what they are; save:
   *   {title, name, tables(how), about} for ensdf-ui-save.js
   */
  function found(next) {
    answer = next;
    const empty = $('nzLinesEmpty'), pressed = ledOn();
    empty.hidden = !next.empty;
    if (next.empty && empty.dataset.had !== next.empty) { empty.innerHTML = next.empty; empty.dataset.had = next.empty; }
    if (sumHad !== (next.sum || '')) { sumHad = next.sum || ''; $('nzLinesSum').innerHTML = sumHad; }
    redraw($('nzLinesTable'), () => { $('nzLinesTable').innerHTML = next.table || ''; }, () => $('nzLinesKind'));
    $('nzLinesNote').innerHTML = next.notes && next.notes.length ? `<ul class="nz-note">${next.notes.map((n) => `<li>${n}</li>`).join('')}</ul>` : '';
    $('nzFoundOnChart').hidden = !(next.chart && next.chart.ids.size);
    showSaves();
    if (pressed) lead($('nzLinesKind'));
  }
  /* An example that was pressed, or what led on from an answer, is gone with it: the menu of ways to look has the keyboard then. */
  const ledOn = () => ['nzLinesEmpty', 'nzLinesSum', 'nzLinesNote'].some((id) => $(id).contains(document.activeElement));
  /* A line in place of an answer, while what it takes is read. */
  function progress(text) {
    const pressed = ledOn();
    sumHad = null;
    $('nzLinesSum').textContent = text;
    if (pressed) lead($('nzLinesKind'));
  }

  /**
   * The fields of the bar that cannot be read, each marked, and why, on one
   * line under them.
   * @param {Array<[HTMLElement, string]>} fields - each with why, '' for one that can be read
   */
  function badFields(fields) {
    const line = $('nzFindBad'), why = fields.map(([, w]) => w).filter(Boolean).join(' ');
    for (const [field, w] of fields) {
      badField(field, w);
      if (w) field.setAttribute('aria-describedby', line.id); else field.removeAttribute('aria-describedby');
    }
    if (line.textContent !== why) line.textContent = why;
    line.hidden = !why;
  }

  /* A heading that a press orders a list by; pressed again, it turns the order round. down: the largest is first. */
  const orderHead = (label, { by, now, down, action, cls = '' }) => `<th scope="col"${cls ? ` class="${cls}"` : ''}${by === now ? ` aria-sort="${down ? 'descending' : 'ascending'}"` : ''}><button type="button" class="nz-th" data-on-click="${action}" data-by="${esc(by)}">${label}</button></th>`;
  /* A nuclide of a list: a press shows it in the panel, on the tab that has what the list is about, and leaves the list as it is. */
  const linkTo = (z, a, k, tab) => { const nuc = state.idx.get(z, a); return `<a href="#${esc(C.name(z, a, k, nuc).key)}" class="nz-nuc" data-on-click="nz:foundGo" data-z="${z}" data-a="${a}" data-k="${k}" data-tab="${tab}">${supHtml(C.plainName(z, a, k, nuc))}</a>`; };
  const nameOf = (z, a, k) => C.name(z, a, k, state.idx.get(z, a)).text;

  /* The parts of the bar, and of the row under it, that belong to the way chosen. */
  function showFinder() {
    for (const el of document.querySelectorAll('.nz-linesview [data-find]')) el.hidden = !el.dataset.find.split(' ').includes(state.finder);
    $('nzLinesKind').value = state.finder === 'lines' ? state.lines.kind : state.finder;
    badFields([...document.querySelectorAll('.nz-linesview [aria-invalid]')].map((f) => [f, '']));
    wayNow().controls();
  }

  /* The view shown, the way chosen, or the database changed under it. */
  function renderFind() {
    /* A search still under way was for what is no longer on show. */
    for (const way of WAYS.values()) way.leave();
    if (state.view !== 'lines') return;
    showFinder();
    wayNow().draw();
  }

  /* A setting of the view changed by the reader: kept, and in the page's address. */
  function settled() { saveState(); ui.remember('setting'); }

  /* Text on its way to something: what it asks for is looked up shortly after the last keystroke. */
  let soon = 0;
  function whenTyped(run) {
    clearTimeout(soon);
    soon = setTimeout(() => { run(); settled(); }, 200);
  }
  /* The text has gone on to something that cannot be read: what it was a moment ago is not looked up. */
  const notNow = () => clearTimeout(soon);

  saves('found', {
    what: 'what was found',
    any: () => state.view === 'lines' && !!(answer && answer.save),
    title: () => answer.save.title,
    name: () => answer.save.name,
    tables: (how) => answer.save.tables(how),
    about: () => answer.save.about || [],
  });

  /**
   * Energies looked up from another part of the page: the view opened with
   * them in its field.
   * @param {string} kind - 'g', 'a' or 'peaks'
   * @param {number|string} what - an energy in keV, or several as text
   */
  function lookUp(kind, what) {
    const text = typeof what === 'number' ? eText(what) : what;
    if (kind === 'peaks') state.peaks.text = text; else { state.lines.kind = kind === 'a' ? 'a' : 'g'; state.lines.text = text; }
    openFinder(kind === 'peaks' ? 'peaks' : 'lines');
  }
  /* The view, with one of its ways to look. */
  function openFinder(id) {
    state.finder = id;
    if (state.view === 'lines') { renderFind(); settled(); } else { saveState(); ui.setView('lines'); }
  }

  /* ---------------------------------------------------------------------
     The lines of the database on show
     --------------------------------------------------------------------- */
  /* The half-lives a chain's members can be asked to have (ensdf-core.js), from a second up. */
  const LIVES = [{ id: 'any', s: 0, text: 'any', span: '' }].concat(C.LIFE_OPTIONS.filter((o) => o.life >= 1).map((o) => ({ id: o.id, s: o.life, text: `≥ ${o.span}`, span: o.span })));
  const lifeOf = (id) => LIVES.find((o) => o.id === id) || LIVES[0];
  const livesHtml = LIVES.map((o) => `<option value="${esc(o.id)}">${esc(o.text)}</option>`).join('');

  /* A database's lines, ready to be searched: read once for each, whoever asks. `gathered`: from its per-mass files,
     though the site has a list of them, which did not come. */
  const READY = new WeakMap();
  function linesOf(src, gathered) {
    let p = READY.get(src);
    if (!p) {
      const id = src.key.slice(2);
      const lines = src.kind === 'builtin' && !gathered
        ? SRC.loadScriptData(id, 'lines', `${SRC.DATA_DIR}${id}/lines.js`).catch((e) => { throw Object.assign(new Error('its list of lines did not arrive'), { list: true, cause: e }); })
        : gather(src);
      p = lines.then((l) => LINES.ready(l));
      p.catch(() => READY.delete(src));
      READY.set(src, p);
    }
    return p;
  }
  const massesOf = (src) => [...new Set(src.summary.nuclides.map((n) => n.a))].sort((p, q) => p - q);

  /* The lines of a database that has no file of them: from its per-mass
     details, a few at a time, as ensdf/scripts/gen-ensdf.mjs makes the file. */
  async function gather(src) {
    const masses = massesOf(src);
    const total = masses.length;
    const details = [];
    let done = 0;
    /* A release's file that does not arrive (its source answers with nothing, having asked
       twice) is asked for twice more. Without it the list would be short of that mass number's lines and say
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
        if (src === state.source && viewOpen('lines', 'peaks') && !(done % 10)) progress(`Reading the lines of ${src.label}: ${done} of ${total} mass numbers…`);
      }
    };
    await Promise.all([one(), one(), one(), one(), one(), one()]);
    return LINES.collect(details);
  }

  /**
   * The lines of the database on show, for a way to look that needs them:
   * read if they are not here, which the view then says, and null where they
   * cannot be had, which it says as well.
   * @param {function(): boolean} wanted - whether they are still asked for once they are here
   */
  async function linesNow(wanted) {
    const src = state.source;
    try {
      if (!READY.has(src)) found({ sum: `Reading the lines of ${esc(src.label)}…` });
      const rd = await linesOf(src);
      return wanted() && src === state.source ? rd : null;
    } catch (e) {
      if (wanted()) {
        const again = '<button type="button" class="nz-link" data-on-click="nz:linesAgain">Try again</button>';
        found({ sum: `The lines of ${esc(src.label)} could not be read: ${esc(e && e.message ? e.message : 'they did not arrive')}. ${again}${e && e.list ? `, or <button type="button" class="nz-link" data-on-click="nz:linesGather">read the ${count(massesOf(src).length)} files they are taken from</button>, which takes longer` : ''}` });
      }
      ignoreFailure('ensdf:lines', e);
      return null;
    }
  }

  /* ---------------------------------------------------------------------
     By the energy of a line
     --------------------------------------------------------------------- */
  /* How many nuclides the list shows before it asks, and how many lines of one nuclide at one energy. */
  const GROUP_PAGE = 60;
  const PER_ENERGY = 3;
  const MIN_I = [[0, 'any'], [0.01, '≥ 0.01 %'], [0.1, '≥ 0.1 %'], [1, '≥ 1 %'], [10, '≥ 10 %']];
  const minIHtml = MIN_I.map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join('');

  const tolText = (v) => String(+v.toPrecision(4));
  /* An intensity, per cent of decays: four figures, a power of ten below a thousandth. */
  const iHtml = (v) => (v >= 1e-3 ? esc(String(+v.toPrecision(4))) : supHtml(INV.numText(v)));
  const dText = (de) => { const t = Math.abs(de).toFixed(2); return `${+t === 0 ? '' : de > 0 ? '+' : '−'}${t}`; };
  const TOL_BAD = 'How far off a line may be is a number of keV.';

  let last = null;         // the last search: {res, opt, life, src, asked, groups}, groups in the order on show
  let showAll = false;
  let job = 0;

  /* The view as the settings and the field have it: looked up again. */
  async function runLines() {
    const my = ++job;
    const L = state.lines;
    const asked = LINES.energies(L.text);
    badFields([
      [$('nzLinesE'), asked.bad.length ? `Not read as an energy: ${asked.bad.join(' ')}. Energies are in keV, or have MeV after them, with a blank between.` : ''],
      [$('nzLinesTol'), $('nzLinesTol').getAttribute('aria-invalid') ? TOL_BAD : ''],
    ]);
    last = null;
    if (!state.source || !state.idx || !asked.list.length) { found({ empty: asked.bad.length ? '' : emptyHtml() }); return; }
    const src = state.source;
    const rd = await linesNow(() => my === job);
    if (!rd) return;
    const life = lifeOf(L.life);
    const opt = { kind: L.kind === 'a' ? 'a' : 'g', energies: asked.list, tol: L.tol, minI: L.minI, minLifeS: life.s };
    const res = LINES.find(rd, state.idx, opt);
    last = { res, opt, life, src, asked, groups: LINES.sorted(res.groups, L.by, L.rev) };
    showAll = false;
    drawLines();
  }

  const example = (text, attrs = '', shown = text) => `<button type="button" class="nz-link" data-on-click="nz:linesExample" data-text="${esc(text)}"${attrs}>${esc(shown)}</button>`;
  const emptyHtml = () => (state.lines.kind === 'a'
    ? `<h2>Which nuclide gives off this α particle?</h2><p>Type its energy, in keV, and the nuclides that have one there are listed, the strongest line first. Type several, and those that have them all are.</p><p class="nz-dim">Try ${example('5485.6', ' data-kind="a"')}, ${example('5156.6 5144.3', ' data-kind="a"')} or ${example('7687', ' data-kind="a" data-life="1y"', '7687 with a half-life of a year or more')}.</p>`
    : `<h2>Which nuclide has a line here?</h2><p>Type the energy of a γ ray, in keV, and the nuclides that give one off are listed, the strongest line first. Type several, and those that have them all are. For the peaks of a mixture, choose a whole spectrum.</p><p class="nz-dim">Try ${example('661.7')}, ${example('1173.2 1332.5')}, or ${example('609.3 351.9', ' data-life="1y"', '609.3 351.9 with a half-life of a year or more')}.</p>`);

  /* What was asked for, in words: "a γ ray within 1 keV of 661.7 keV". */
  function askedText(opt) {
    const k = LINES.KINDS[opt.kind];
    const es = opt.energies.map(eText);
    const tol = `within ${tolText(opt.tol)} keV`;
    return es.length === 1 ? `${opt.kind === 'a' ? 'an' : 'a'} ${k.name} ${tol} of ${es[0]} keV` : `${k.names} ${tol} of ${series(es)} keV`;
  }

  function sumHtml() {
    const { res, opt, life, asked } = last;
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
    if (asked.more) out.push(`<span class="nz-dim">The first ${LINES.MAX_ENERGIES} energies are looked for.</span>`);
    /* Peaks that no nuclide has all of may be those of several. */
    if (opt.kind === 'g' && several) out.push(`<button type="button" class="nz-link" data-on-click="nz:linesAsPeaks">Look for a mixture that has them</button>`);
    if (!n && !several && !asks.length) out.push(`<span class="nz-dim">${esc(last.src.label)} lists ${opt.kind === 'a' ? 'α particles' : 'γ rays'} of decay data sets that give absolute intensities.</span>`);
    return out.join(' ');
  }

  /* ΔE's order is how far the lines are from the energies asked for, the nearest first, which is why it is that heading
     and not the energy's: with several energies asked for a list has no one order of energy. */
  const head = (by, label, cls) => orderHead(label, { by, now: state.lines.by, down: (by === 'intensity' || by === 'life') !== !!state.lines.rev, action: 'nz:linesSort', cls });

  function drawLines() {
    const { opt, groups } = last;
    if (!groups.length) { found({ sum: sumHtml(), notes: notesOf() }); return; }
    const shown = showAll ? groups : groups.slice(0, GROUP_PAGE);
    const html = [`<table class="nz-table nz-lines-table"><caption class="nz-sr">Nuclides with ${esc(C.spoken(askedText(opt)))}</caption><thead><tr>${head('name', 'Nuclide', 'text')}${head('life', 'T½', 'text')}<th scope="col" class="text">Decay</th><th scope="col">E (keV)</th>${head('energy', 'ΔE')}${head('intensity', 'I (%)')}</tr></thead>`];
    for (const g of shown) {
      const rows = [];
      opt.energies.forEach((_, ai) => {
        const ls = g.lines.filter((l) => l.ask === ai);
        ls.slice(0, PER_ENERGY).forEach((l) => rows.push(l));
        if (ls.length > PER_ENERGY) rows.push({ rest: ls.length - PER_ENERGY });
      });
      const over = rows.length > 1 ? ` rowspan="${rows.length}"` : '';
      html.push(`<tbody data-key="${esc(C.name(g.z, g.a, g.k, state.idx.get(g.z, g.a)).key)}">`);
      rows.forEach((l, i) => {
        const lead = i ? '' : `<th scope="rowgroup" class="text nz-lines-nuc"${over}>${linkTo(g.z, g.a, g.k, 'radiation')}</th><td class="text"${over}>${supHtml(g.st.st ? 'stable' : C.halfLifeShort(g.st) || '?')}</td>`;
        if (l.rest) { html.push(`<tr>${lead}<td class="text nz-dim" colspan="4">and ${plural(l.rest, 'weaker line', 'weaker lines')} within the ±</td></tr>`); return; }
        const own = l.from.z === g.z && l.from.a === g.a && l.from.k === g.k;
        const mode = supHtml(C.modeText(l.mode));
        html.push(`<tr>${lead}<td class="text">${own ? mode : `<span class="nz-dim">via</span> ${linkTo(l.from.z, l.from.a, l.from.k, 'radiation')} ${mode}`}</td><td>${esc(eText(l.e))}</td><td class="nz-dim">${esc(dText(l.de))}</td><td>${l.more ? '≥ ' : ''}${iHtml(l.i)}</td></tr>`);
      });
      html.push('</tbody>');
    }
    html.push('</table>');
    if (shown.length < groups.length) html.push(`<p><button type="button" class="nz-btn secondary" data-on-click="nz:linesAll" data-rest="The first ${count(shown.length)} of ${count(groups.length)} nuclides.">Show all ${count(groups.length)} nuclides</button></p>`);
    const ids = new Set(groups.map((g) => g.z * 1000 + g.a));
    /* The chart has one cell for a nuclide and its isomers, which the list counts apart. */
    const fewer = ids.size < groups.length ? ', an isomer counted with its nuclide' : '';
    found({
      sum: sumHtml(), table: html.join(''), notes: notesOf(),
      chart: { ids, text: `${plural(ids.size, 'nuclide', 'nuclides')} with ${askedText(opt)}${fewer}` },
      save: { title: 'Nuclides by the energy of a line', name: `ensdf-${opt.kind === 'a' ? 'alpha' : 'gamma'}-${opt.energies.map(eText).join('-')}-keV`, about: linesAbout(), tables: linesTables },
    });
  }

  /* Under the list: what the numbers are, and what is not there. */
  function notesOf() {
    const { opt, life } = last;
    const notes = [];
    notes.push('An intensity is in per cent of the decays of the nuclide it is listed under; ΔE is the line’s energy less the one asked for. A press on a nuclide opens its Radiation tab.');
    if (life.s) notes.push(`With a half-life asked for, a nuclide has the lines of the shorter-lived nuclides that follow it in its decay chain as well, down to the next that lives at least ${esc(life.span)}: they decay as fast as it makes them (secular equilibrium). A line marked “via” is one of theirs, at the share of the nuclide’s decays that passes through them.`);
    else notes.push('With any half-life, every nuclide and isomer stands for itself. Ask for a half-life, and a nuclide is listed with the lines of the short-lived nuclides that follow it in its decay chain: <sup>226</sup>Ra with those of <sup>214</sup>Bi.');
    notes.push(opt.kind === 'a'
      ? 'Not listed: an α particle whose intensity the data set gives only as an upper limit.'
      : 'Not listed: X-rays and annihilation radiation, which are not records in ENSDF; the γ rays of a data set that gives only relative intensities, or of spontaneous fission; and a line whose intensity is given only as an upper limit.');
    return notes;
  }

  function linesAbout() {
    const { opt, life } = last;
    return [
      ['Radiation', opt.kind === 'a' ? 'alpha particles' : 'gamma rays'],
      ['Energies asked for (keV)', opt.energies.map(eText).join(' ')],
      ['Tolerance (keV)', tolText(opt.tol)],
      ['Intensity at least (% of decays)', opt.minI || 'any'],
      ['Half-life at least', life.span || 'any'],
    ];
  }
  const T = (name, width) => ({ name, width, text: true });
  function linesTables() {
    const { opt, groups } = last;
    const rows = [];
    for (const g of groups) {
      for (const l of g.lines) {
        rows.push([nameOf(g.z, g.a, g.k), g.z, g.a, g.st.st ? 'stable' : g.st.t || '', g.st.st ? 'Infinity' : g.st.ts ?? '', eText(opt.energies[l.ask]), l.e, +l.de.toFixed(4), +l.i.toPrecision(6), l.more ? 'yes' : '',
          nameOf(l.from.z, l.from.a, l.from.k), l.mode, +l.f.toPrecision(6)]);
      }
    }
    return [{
      name: 'Lines',
      columns: [T('nuclide'), 'Z', 'A', T('half-life'), 'half-life (s)', 'energy asked for (keV)', `${opt.kind === 'a' ? 'alpha' : 'gamma'} energy (keV)`, 'difference (keV)', { name: 'intensity (% of the nuclide’s decays)', width: 18 }, T('at least'), T('given off by'), T('decay'), { name: 'share of the nuclide’s decays through it', width: 18 }],
      rows,
    }];
  }

  /* The field's example follows the radiation looked for. */
  function lineControls() {
    const L = state.lines;
    if (!MIN_I.some(([v]) => v === L.minI)) L.minI = 0;
    if ($('nzLinesE').value !== L.text) $('nzLinesE').value = L.text;
    $('nzLinesE').placeholder = L.kind === 'a' ? '5485.6' : '661.7, or 1173.2 1332.5';
    $('nzLinesTol').value = tolText(L.tol);
    $('nzLinesMinI').value = String(L.minI);
    $('nzLinesLife').value = lifeOf(L.life).id;
  }

  /* Names are written with a hyphen here: the panel is plain text, which has no superscripts. */
  const LINES_TOPIC = {
    kicker: 'Find nuclides',
    title: 'Nuclides by the energy of a line',
    lead: 'Type the energy of a γ ray or of an α particle, in keV, and the nuclides that give one off within the ± are listed, the strongest line first. It is the question a peak asks: which nuclide is it?',
    sections: [
      { heading: 'Energies', list: [
        'One energy, or up to six: `1173.2 1332.5`. With several, a nuclide is listed only if it has a line at every one of them. For the peaks of a mixture, choose **a whole spectrum** in the menu.',
        'A blank or a semicolon sets energies apart. A comma is the decimal mark, `661,7`; where an energy has a point, a comma sets energies apart too.',
        'Energies in MeV have the unit after them: `1.17 1.33 MeV`.',
        '**±** is how far a line may be from the energy typed, in keV.',
        'An energy can be typed in the search field at the top as well: `661.7 keV`.',
      ] },
      { heading: 'Intensity', text: 'A line’s intensity is in per cent of the decays of the nuclide it is listed under. **Intensity** leaves out the lines weaker than the one chosen. A press on a heading of the list puts it in that column’s order, and again turns it round: the strongest first, the longest lived first, or under **ΔE** the nearest to the energy typed first.' },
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
      { heading: 'Show on chart, and Save', text: '**Show on chart** picks the nuclides found out on the chart of nuclides, the others drawn faint, until **Show all** in the box over the legend. **Save** has every line found, with the nuclide that gives it off, as a workbook or a CSV file.' },
    ],
    more: { label: 'Finding nuclides', id: 'nzHelpLines' },
  };

  finder('lines', {
    setup: () => { $('nzLinesMinI').innerHTML = minIHtml; $('nzLinesLife').innerHTML = livesHtml; },
    controls: lineControls,
    draw: runLines,
    leave: () => { job += 1; notNow(); },
    topic: ['lines', LINES_TOPIC],
  });

  /* Set up once as the page starts, when every way is here. */
  function setupFind() {
    for (const way of WAYS.values()) { way.setup(); KvotInfo.add({ [way.topic[0]]: way.topic[1] }); }
    showFinder();
  }

  registerActions({
    'nz:searchKey': (ev) => searchKey(ev),
    'nz:searchInput': () => { searchBad(''); offer(); },
    'nz:search': () => runSearch(),
    /* γ rays and α particles are two choices of one way; each of the others is one of its own. */
    'nz:linesKind': (ev, el) => {
      const lines = el.value === 'g' || el.value === 'a';
      state.finder = lines ? 'lines' : el.value;
      if (lines) state.lines.kind = el.value;
      renderFind();
      settled();
    },
    'nz:linesText': (ev, el) => { state.lines.text = el.value.slice(0, 200); whenTyped(runLines); },
    'nz:linesTol': (ev, el) => {
      /* Text on its way to a number leaves the ± as it was. */
      const v = UNITS.number(el.value);
      if (v === null || !(v >= 0)) return;
      badFields([[el, '']]);
      state.lines.tol = v;
      whenTyped(runLines);
    },
    'nz:linesTolDone': (ev, el) => { const v = UNITS.number(el.value); if (v === null || !(v >= 0)) badFields([[el, TOL_BAD]]); },
    'nz:linesMinI': (ev, el) => { state.lines.minI = +el.value || 0; runLines(); settled(); },
    'nz:linesLife': (ev, el) => { state.lines.life = el.value; runLines(); settled(); },
    'nz:linesSort': (ev, el) => {
      const L = state.lines;
      if (L.by === el.dataset.by) L.rev = !L.rev; else { L.by = el.dataset.by; L.rev = false; }
      if (last) { last.groups = LINES.sorted(last.res.groups, L.by, L.rev); drawLines(); }
      settled();
    },
    'nz:linesAll': () => { showAll = true; if (last) drawLines(); },
    'nz:linesExample': (ev, el) => {
      const L = state.lines;
      if (el.dataset.life) L.life = el.dataset.life;
      lookUp(el.dataset.kind === 'a' ? 'a' : 'g', el.dataset.text);
    },
    'nz:linesAsPeaks': () => lookUp('peaks', state.lines.text),
    'nz:findOpen': (ev, el) => openFinder(el.dataset.way),
    'nz:linesAgain': () => renderFind(),
    'nz:linesGather': () => {
      linesOf(state.source, true).catch(() => { /* said by the view, which asks for them too */ });
      renderFind();
      progress(`Reading the lines of ${state.source.label}…`);
    },
    /* A nuclide of a list, with what the list is about: the view stays, for the next one. */
    'nz:foundGo': (ev, el) => {
      if (otherTab(ev, el)) return;
      ev.preventDefault();
      state.tab = el.dataset.tab;
      ui.select({ z: +el.dataset.z, a: +el.dataset.a, k: +el.dataset.k }, { from: 'panel' });
    },
    /* The button is left behind with its view, and the chart has the keyboard. */
    'nz:foundOnChart': () => { if (answer && answer.chart) { ui.pickOnChart(answer.chart); ui.chart.focus(); } },
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    setupSearch, whyNot, setupFind, renderFind, lookUp, finder, found, progress, badFields, orderHead, linkTo, settled,
    whenTyped, notNow, viewOpen, linesNow, lifeOf, livesHtml, minIHtml, iHtml, eText, count, plural, series,
  });
}(EnsdfUI));
