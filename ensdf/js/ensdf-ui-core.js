/* ==========================================================================
   ENSDF.HTML, THE PAGE: WHAT EVERY PART OF IT USES

   The page is the ensdf-ui files, loaded in this order (ensdf.html):

     ensdf-ui-core        the state and what is kept of it for the next visit,
                          names and values as markup, the hover card, and what
                          every part does alike: a field that cannot be read,
                          the keyboard's place when a part is drawn anew, an
                          Undo, what is said to a screen reader
     ensdf-ui-save        what is saved and copied: pictures, tables and
                          workbooks, the Save menus, and the page on paper
     ensdf-ui-panel       the panel: its tabs, the nuclide selected, its
                          levels and its data sets
     ensdf-ui-radiation   the Radiation tab: the lines of the state selected,
                          by itself or with its daughters, drawn and listed
     ensdf-ui-zoom        a drawing in its view, for the two below: whole in
                          it as it opens, zoomed and dragged
     ensdf-ui-chain       the decay-chain view: the drawing and its notes, the
                          settings it is built by, its table and its files
     ensdf-ui-pairs       the table under a decay scheme: which of its gamma
                          rays come in one decay, and how often
     ensdf-ui-scheme      the decay-scheme view: how the state selected decays,
                          level by level
     ensdf-ui-inventory   the Inventory tab: what a chain, or a mixture of
                          nuclides, comes to over time
     ensdf-ui-trends      the Trends tab: how a quantity goes along the
                          isotopes, the isotones or the isobars of the
                          nuclide selected
     ensdf-ui-find        finding a nuclide: the search field and what it
                          offers while a name is typed, and the Find
                          nuclides view, first of all by the energy of a
                          line
     ensdf-ui-peaks       that view's answer to a whole spectrum
     ensdf-ui-lists       its lists by half-life and decay, and by what
                          differs from another source
     ensdf-ui-own         its list of the reader's own nuclides, side by side,
                          and the library of their lines
     ensdf-ui-help        the Help: its subjects, its search, and the (i)
                          panels' texts that belong to no one view
     ensdf-ui-start       what the panel has before a nuclide is chosen
     ensdf-ui-chart       the chart of nuclides: its tools, its legend, what is
                          picked out on it, its hover card and its files
     ensdf-ui-place       the nuclide selected, the way back to the places
                          before, and the page's addresses and links
     ensdf-ui-db          the databases: loaded, opened, kept and forgotten
     ensdf-ui             the page put together and started: the views, the
                          panel's width, the full window, the keys

   The reading is ensdf-parse.js, the shared logic ensdf-core.js, the chart
   ensdf-chart.js, the chain drawing ensdf-chain.js, a decay's levels
   ensdf-scheme.js, the gamma rays of one that come together
   ensdf-coincidence.js and their drawing ensdf-scheme-svg.js, a nuclide's
   lines as a chart ensdf-spectrum.js, and the inventory chart
   ensdf-inventory.js, with what those draw by alike in ensdf-dom.js; the
   databases come from ensdf-sources.js and their menu from ensdf-menu.js;
   what a name being typed may come to is ensdf-suggest.js, the lines of a
   database and the nuclides that have them ensdf-lines.js, the nuclides
   behind a whole spectrum ensdf-peaks.js, a list of nuclides side by side
   and the library of their lines ensdf-library.js, the nuclides by
   half-life, decay and difference ensdf-select.js, what follows from a
   database's values ensdf-derive.js, those of a line of the chart
   ensdf-trends.js and their drawing ensdf-trends-svg.js, and how an
   evaluation is cited ensdf-cite.js. Amounts and dates as typed are ensdf-units.js, what
   becomes of several nuclides together ensdf-amounts.js, and the settings,
   what is kept of them and the page's addresses ensdf-settings.js. These
   files keep the state, load and switch databases, and fill the panel and
   the views.

   One global, EnsdfUI, which these files share and nothing else reads. Each
   file is one function, given EnsdfUI as `ui`:

     - what it uses of the files before it, it takes from ui by name at its top;
     - what the files after it use of it, it gives ui at its end;
     - what it uses of a file after it, it reads as ui.name where it is used --
       never while the files load, when that name is not there yet;
     - what changes and is read by more than one file is a field of `state`,
       since a name taken from ui is the value it had when the file loaded;
     - its own data-on-* actions it registers itself, at its end.

   One more global, ENSDFPage (ensdf-ui.js), is for the browser tests: the
   state and the chart to read, a nuclide to select and files to open.

   ensdf/tests/test-ui-files.js checks that the files keep to this.
   ========================================================================== */
const EnsdfUI = {};
(function (ui) {
  'use strict';

  const C = KVOT_ENSDF_CORE;
  const SETTINGS = KVOT_ENSDF_SETTINGS;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => kvotEscapeHtml(s);
  const STORAGE_KEY = 'kvot-ensdf-v1', AMOUNTS_KEY = 'kvot-ensdf-amounts-v1';
  /* The panel's tabs, as the page has them, and the main area's views. */
  const { TABS, VIEWS } = SETTINGS;

  /* ---------------------------------------------------------------------
     State
     --------------------------------------------------------------------- */
  /* The settings, each with what it is from the start and the values it may have, are in ensdf-settings.js; here is what
     the page keeps besides them, for as long as it is open. */
  const state = {
    ...SETTINGS.fresh(),
    releases: [],          // built-in, newest first
    stored: [],            // remembered opened databases: {key, label, names, size, opened}
    transient: [],         // those opened in this visit that the browser would not keep: {key, label, src, rec} (ensdf-menu.js)
    archive: null,         // the NNDC archive: {page, base, releases: [{id, label, files, parts?, missing?}]}
    source: null,          // {key, label, kind, summary, detail(a)}
    idx: null,
    details: new Map(),    // a -> detail, for the current source
    root: null,            // start of the chain on show
    chain: null,
    asked: null,           // the nuclide asked for that this database does not have: {text}, or {sel, text} for one it had before
    amounts: new Map(),    // what was typed into inventories: chain key -> {t, e: {member key: [value, unit, energy of an isomer's level]}, d: the day they are of}
    pick: null,            // nuclides picked out on the chart, the rest drawn faint: {ids: Set of z * 1000 + a, text}
    levelsAll: false,
    levels: { find: '' },  // what the Levels tab's list is narrowed by
    radAll: false,
    linked: false,         // whether the address that opened the page named a release: its settings are then for this visit
    borrowed: new Map(),   // settings that an address brought: their place in the state -> their value as text
    busy: null,            // what is being loaded or read: {text, stop?}, or null
  };
  state.legend.held = [];                              // the classes held picked out
  Object.assign(state.inv, { cursor: null, at: null, atText: '', on: '' });   // cursor: the drawn time the table shows; at: a time typed in its place, in the span's unit, and as it was typed; on: a day in place of that

  /* ---------------------------------------------------------------------
     What is kept for the next visit
     --------------------------------------------------------------------- */
  const kept = (key) => { try { return localStorage.getItem(key); } catch (e) { return null; } };
  const keptSettings = () => { try { return JSON.parse(kept(STORAGE_KEY) || 'null'); } catch (e) { return null; } };
  /* Each setting as this tab last knew it kept: two tabs of the page are two readers, and neither puts back what the
     other has changed (ensdf-settings.js). */
  let known = SETTINGS.known(state);

  function saveState() {
    const before = { ...known };
    try {
      const out = SETTINGS.changed(state, known, keptSettings);
      if (!out) return;
      /* What the reader changes is theirs from then on, whoever brought it, and so is what goes together with it. */
      for (const path of [...state.borrowed.keys()]) if (SETTINGS.together(path).some((p) => known[p] !== before[p])) state.borrowed.delete(path);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(out));
    } catch (e) { known = before; /* storage unavailable or full: for this visit only */ }
  }

  function loadState() {
    const settings = keptSettings();
    SETTINGS.take(state, settings);
    known = SETTINGS.known(state);
    let amounts = kept(AMOUNTS_KEY);
    /* The amounts of an earlier form of the page, once. */
    if (amounts === null && settings && settings.inventories) {
      for (const [key, one] of SETTINGS.amountsBefore(settings)) amounts = SETTINGS.amountsOut(amounts, key, one);
      try { if (amounts !== null) localStorage.setItem(AMOUNTS_KEY, amounts); } catch (e) { /* storage unavailable */ }
    }
    state.amounts = SETTINGS.amountsIn(amounts);
    return settings;
  }

  /* What is kept of a setting, whatever an address has put in its place for this visit. */
  function keptOf(path) {
    const own = SETTINGS.fresh();
    SETTINGS.take(own, keptSettings());
    return SETTINGS.get(own, path);
  }

  /* A setting of the reader's own changed where it is kept, while an address has another in its place for this visit. */
  function keepBehind(path, value) {
    const own = SETTINGS.fresh();
    SETTINGS.take(own, keptSettings());
    const before = SETTINGS.known(own);
    SETTINGS.put(own, path, value);
    try {
      const out = SETTINGS.changed(own, before, keptSettings);
      if (out) localStorage.setItem(STORAGE_KEY, JSON.stringify(out));
    } catch (e) { /* storage unavailable or full */ }
  }

  /* Settings that an address brought: for this visit, and not kept until the reader changes them. */
  function borrow(list) {
    for (const [path, value] of list) {
      SETTINGS.put(state, path, value);
      const text = JSON.stringify(value === undefined ? null : value);
      if (known[path] !== text) state.borrowed.set(path, text);
      known[path] = text;
    }
  }

  /* A setting that an address brought, made the reader's own as it stands. */
  function keep(path) {
    state.borrowed.delete(path);
    delete known[path];
    saveState();
  }

  /* The amounts of one chain, kept: beside those that another tab has kept meanwhile. */
  function keepAmounts(key) {
    const one = state.amounts.get(key);
    if (one) one.t = Date.now();
    try { localStorage.setItem(AMOUNTS_KEY, SETTINGS.amountsOut(kept(AMOUNTS_KEY), key, one || null)); } catch (e) { /* storage unavailable: for this visit only */ }
  }
  /* What another tab typed is here as well, but for the chain that is being typed into: `busy` says which. */
  function followAmounts(busy, changed) {
    window.addEventListener('storage', (ev) => {
      if (ev.key !== AMOUNTS_KEY) return;
      const now = SETTINGS.amountsIn(ev.newValue), mine = busy();
      const own = state.amounts.get(mine);
      state.amounts = now;
      if (mine && own) now.set(mine, own);
      changed();
    });
  }

  /* ---------------------------------------------------------------------
     Names and values as markup
     --------------------------------------------------------------------- */
  function nameHtml(z, a, k, nuc) {
    const n = C.name(z, a, k, nuc);
    return (n.mass ? `<sup>${esc(n.mass)}</sup>` : '') + esc(n.sym + n.tail);
  }

  function nucLink(z, a, k) {
    const nuc = state.idx.get(z, a);
    if (!nuc) return `<span class="nz-missing">${nameHtml(z, a, 0, null)}<span class="nz-sr"> (not in this database)</span></span>`;
    return `<a href="#${esc(C.name(z, a, k, nuc).key)}" class="nz-nuc" data-on-click="nz:go" data-z="${z}" data-a="${a}" data-k="${k}">${nameHtml(z, a, k, nuc)}</a>`;
  }

  /* A link pressed together with a key is the browser's to open, in another tab or window: what its press does here is not done. */
  const otherTab = (ev, el) => el.tagName === 'A' && (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey);

  /*
    Superscript characters (β⁻, ×10⁻⁵, ¹⁴C) come from ensdf-core as Unicode
    so they work on a canvas and in a title. In markup they are set as <sup>
    (why, ensdf-core.js's supRuns() says); in what is built without markup,
    by KVOT_ENSDF_DOM.supNodes().
  */
  const supHtml = (text) => C.supRuns(text).map((r) => (r.sup ? `<sup>${esc(r.t)}</sup>` : esc(r.t))).join('');
  /* A state's branches the adopted level does not state: those its own decay
     data set gives, and those the reader assumed. */
  const ownBranches = (st) => (st.br || []).filter((b) => b[3] === 2);
  const assumedBranches = (st) => (st.br || []).filter((b) => b[3] === 1);
  /* A state's decay modes as the file states them, on the adopted level or on
     its decay data set: "α 100 %", "β⁻ ≈ 0.1 %", "ε ?". */
  const statedModes = (st) => (st.dm || []).map((dm) => { const m = C.modeStated(dm); return `${m.mode} ${m.value === '?' ? '?' : (m.rel ? m.rel + ' ' : '') + m.value + ' %'}`; })
    .concat(ownBranches(st).map((b) => `${C.modeText(b[0])} ${C.sharePct(b[1], b[4])}`));

  /* A member of a chain by name, as C.name() gives it: its key, its text. */
  const nameOf = (n) => C.name(n.z, n.a, n.k, n.nuc);

  function fmtDate(yyyymm) {
    if (!/^\d{6}$/.test(yyyymm || '')) return yyyymm || '';
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const m = +yyyymm.slice(4, 6);
    return m >= 1 && m <= 12 ? `${months[m - 1]} ${yyyymm.slice(0, 4)}` : yyyymm.slice(0, 4);
  }

  /* ---------------------------------------------------------------------
     The chain: the setting it is built by, and its members
     --------------------------------------------------------------------- */
  /* How long a member must live to be drawn in a chain: one of the settings
     ensdf-core.js keeps for every page that draws one, as chosen here. */
  function lifeOption() {
    return C.LIFE_OPTIONS.find((o) => o.id === state.chainOpt.life) || C.LIFE_OPTIONS.find((o) => o.id === C.DEFAULT_LIFE);
  }

  /* The members of a chain in the order its tables list them: nearest the start first, then heaviest. */
  function chainRows(ch) {
    return ch.nodes.filter((n) => n.kind !== 'fission').sort((p, q) => (p.depth - q.depth) || (q.a - p.a) || (q.z - p.z));
  }

  /* ---------------------------------------------------------------------
     The hover card
     --------------------------------------------------------------------- */
  const tip = () => $('nzTip');
  let tipPut = '';         // the words of a card that Escape has put away: it stays away until there is another
  function showTip(content, x, y) {
    const t = tip();
    if (tipPut && content.textContent === tipPut) return;
    tipPut = '';
    t.replaceChildren(content);
    t.hidden = false;
    const r = t.getBoundingClientRect();
    let left = x + 14, top = y + 16;
    if (left + r.width > window.innerWidth - 8) left = x - r.width - 14;
    if (top + r.height > window.innerHeight - 8) top = y - r.height - 12;
    t.style.left = `${Math.max(8, left)}px`;
    t.style.top = `${Math.max(8, top)}px`;
  }
  function hideTip() { tip().hidden = true; tipPut = ''; }
  /* Escape puts the card away, for whoever cannot take the pointer from under it: that, and nothing else that time. */
  document.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape' || !tip() || tip().hidden) return;
    tipPut = tip().textContent;
    tip().hidden = true;
    ev.preventDefault();
    ev.stopImmediatePropagation();
  }, true);

  /* ---------------------------------------------------------------------
     Said to a screen reader
     --------------------------------------------------------------------- */
  let sayTimer = 0;
  /* Said a moment after the last of a run of steps, so that ten steps over the chart are one sentence. */
  function say(text) {
    clearTimeout(sayTimer);
    sayTimer = setTimeout(() => {
      const el = $('nzSay');
      /* The same again is a change too: "no nuclide further right", twice. */
      el.textContent = el.textContent === text ? `${text}\u00A0` : text;
    }, 150);
  }

  /* ---------------------------------------------------------------------
     A field that cannot be read
     --------------------------------------------------------------------- */
  /**
   * What a reader has typed cannot be read: the field says so, and a line
   * beside it says why and what is used in its place. The text stays as it
   * was typed.
   *
   * @param {HTMLElement} field
   * @param {string} why - '' for a field that can be read
   * @param {HTMLElement} [line] - where it is said; without one, only the field is marked
   */
  function badField(field, why, line) {
    if (why) {
      field.setAttribute('aria-invalid', 'true');
      if (line && line.id) field.setAttribute('aria-describedby', line.id);
    } else {
      field.removeAttribute('aria-invalid');
      if (line && line.id && field.getAttribute('aria-describedby') === line.id) field.removeAttribute('aria-describedby');
    }
    if (line) {
      if (line.textContent !== why) line.textContent = why;
      line.hidden = !why;
    }
  }

  /* ---------------------------------------------------------------------
     A choice between two or three, all of them seen
     --------------------------------------------------------------------- */
  /**
   * "Scale: log | linear", as buttons side by side with the one in use marked.
   *
   * @param {string} label - what is chosen, over a screen reader the group's name
   * @param {string} action - what a press does; the button has the choice in data-value
   * @param {Array<[string, string]>} options - each choice, and its text as markup
   * @param {string} value - the one in use
   */
  const switchHtml = (label, action, options, value) => `<span class="nz-switch" role="group" aria-label="${esc(label)}"><span aria-hidden="true">${esc(label)}</span>${options.map(([id, text]) => `<button type="button" data-on-click="${action}" data-value="${esc(id)}" aria-pressed="${id === value}">${text}</button>`).join('')}</span>`;
  /* What the chart's cells can be coloured by and a line of them followed in, by what the values are of: every mode of ensdf-core.js's
     COLOUR_MODES is here once. The options of a menu of those among `ids`. */
  const GROUPS = [
    ['', ['halflife', 'mode']],
    ['Energy released', ['qb', 'qe', 'qa', 'q2b', 'qbn']],
    ['Energy to remove', ['sn', 'sp', 's2n', 's2p']],
    ['Other', ['e2', 'year']],
  ];
  function quantityMenu(ids) {
    const option = (id) => `<option value="${id}">${esc(C.COLOUR_MODES[id].label)}${id === 'e2' ? ', even-even' : ''}</option>`;
    return GROUPS.map(([name, all]) => [name, all.filter((id) => ids.includes(id)).map(option).join('')]).map(([name, html]) => (name && html ? `<optgroup label="${name}">${html}</optgroup>` : html)).join('');
  }

  /* The one in use marked, in a switch that is there already. */
  function setSwitch(box, value) { for (const b of box.querySelectorAll('.nz-switch button')) b.setAttribute('aria-pressed', String(b.dataset.value === value)); }

  /* ---------------------------------------------------------------------
     The keyboard's place, kept when a part is drawn anew
     --------------------------------------------------------------------- */
  /* What tells a control from the others of its part: its id, or what it does and to what. */
  function markOf(el) {
    if (el.id) return `#${el.id}`;
    return [el.tagName, ...[...el.attributes].filter((a) => a.name.startsWith('data-') || a.name === 'href' || a.name === 'name').map((a) => `${a.name}=${a.value}`).sort()].join('|');
  }

  /**
   * A part of the page drawn anew, with the keyboard left where it was: on
   * the control that does the same to the same, or, where there is none any
   * longer, on what `or` says. A tab stays as far down as it was: where a
   * drawing and a table change at the same time Safari has it at its top.
   *
   * @param {HTMLElement} box - what holds all that is drawn anew
   * @param {function()} draw
   * @param {function(): HTMLElement} [or]
   */
  function redraw(box, draw, or) {
    const pane = box.closest('.nz-pane'), top = pane ? pane.scrollTop : 0;
    keyboardKept(box, draw, or);
    if (top && pane.scrollTop !== top) pane.scrollTop = top;
  }
  function keyboardKept(box, draw, or) {
    const el = document.activeElement;
    if (!el || el === box || !box.contains(el)) { draw(); return; }
    const mark = markOf(el), alike = [...box.querySelectorAll(el.tagName)].filter((x) => markOf(x) === mark);
    const nth = Math.max(0, alike.indexOf(el));
    const at = typeof el.selectionStart === 'number' ? [el.selectionStart, el.selectionEnd] : null;
    draw();
    if (box.contains(el) && document.activeElement === el) return;
    const now = [...box.querySelectorAll(el.tagName)].filter((x) => markOf(x) === mark && !x.disabled);
    const to = now[Math.min(nth, now.length - 1)] || (or && or());
    if (!to) return;
    to.focus({ preventScroll: true });
    if (at && to.tagName === el.tagName) try { to.setSelectionRange(at[0], at[1]); } catch (e) { /* a field without a caret */ }
  }

  /**
   * The keyboard to where the reader has been taken, when what they pressed
   * is gone, or has been put away with the part of the page it stood in. On
   * something that is still seen it stays.
   *
   * @param {HTMLElement} to
   */
  function lead(to) {
    const el = document.activeElement;
    if (el && el !== document.body && el.getClientRects().length) return;
    to.focus({ preventScroll: true });
  }

  /* ---------------------------------------------------------------------
     Undo
     --------------------------------------------------------------------- */
  let undo = null, undoTimer = 0;
  function closeUndo() {
    clearTimeout(undoTimer);
    undo = null;
    const box = $('nzUndo'), dialog = box.closest('dialog');
    const had = box.contains(document.activeElement);
    box.hidden = true;
    if (had) (dialog ? dialog.querySelector('button') : $('nzSearch')).focus();
  }
  /**
   * What the reader has just taken away, with a way to have it back: a line
   * at the foot of the page, for as long as it is read or pointed at.
   *
   * @param {string} text - what was done: "ENSDF 2025-06-01 is forgotten."
   * @param {function()} back
   */
  function offerUndo(text, back) {
    undo = back;
    /* Outside an open dialog nothing can be pressed: the line is in it, for as long as the dialog is open. */
    (document.querySelector('dialog[open]') || $('nz')).append($('nzUndo'));
    $('nzUndoText').textContent = text;
    $('nzUndo').hidden = false;
    lateUndo();
  }
  document.addEventListener('close', (ev) => { if (ev.target.contains($('nzUndo'))) $('nz').append($('nzUndo')); }, true);
  function lateUndo() {
    clearTimeout(undoTimer);
    undoTimer = setTimeout(() => {
      const box = $('nzUndo');
      if (box.matches(':hover') || box.contains(document.activeElement)) lateUndo(); else closeUndo();
    }, 20000);
  }

  /* ---------------------------------------------------------------------
     Menus that open under a button
     --------------------------------------------------------------------- */
  /*
    A button with a menu or a box of settings under it. One is open at a time,
    and it is shut by its button, by Escape, by a press anywhere else, a menu
    by its choice and a box when the keyboard leaves it. The press is seen
    before the page has it, since a drawing stops what is pressed on it.

    While it is open it stands at the end of the page, in #nzPops: where it
    was made, a part of the page that is measured by itself (container-type,
    ensdf.css) would be what its place is reckoned from, and would cut it off.
  */
  let openPop = null;      // {button, box, menu, home: a mark where the box was}
  const itemsOf = (box) => [...box.querySelectorAll('[role="menuitem"]')].filter((x) => !x.disabled && !x.hidden);
  const fieldsOf = (box) => [...box.querySelectorAll('select, input, button, a[href], [tabindex="0"]')].filter((x) => !x.disabled && x.getClientRects().length);
  function closePop(back) {
    if (!openPop) return;
    const { button, box, menu, home } = openPop;
    const had = box.contains(document.activeElement);
    openPop = null;
    if (menu) box.hidden = true;
    box.classList.remove('nz-pop-open');
    for (const p of ['left', 'top', 'maxHeight']) box.style[p] = '';
    /* Back to where it was; or away with it, where that has been drawn anew. */
    if (home.isConnected) home.replaceWith(box); else box.remove();
    if (!button.isConnected) return;
    button.setAttribute('aria-expanded', 'false');
    if (back || had) button.focus({ preventScroll: true });
  }
  function togglePop(button, box, { last = false } = {}) {
    if (openPop && openPop.box === box) { closePop(true); return; }
    closePop();
    const menu = box.getAttribute('role') === 'menu', home = document.createComment('');
    openPop = { button, box, menu, home };
    box.replaceWith(home);
    $('nzPops').append(box);
    box.hidden = false;
    box.classList.add('nz-pop-open');
    button.setAttribute('aria-expanded', 'true');
    placePop();
    const all = menu ? itemsOf(box) : fieldsOf(box);
    const first = all[last ? all.length - 1 : 0];
    if (first) first.focus({ preventScroll: true });
  }
  /* Under its button, inside the window: to the left where there is no room to the right, and above where there is none below. */
  function placePop() {
    if (!openPop) return;
    const { button, box } = openPop;
    if (!button.isConnected || !button.getClientRects().length) { closePop(); return; }
    box.style.maxHeight = '';
    const b = button.getBoundingClientRect(), r = box.getBoundingClientRect(), gap = 4, edge = 8;
    const below = window.innerHeight - b.bottom - gap - edge, above = b.top - gap - edge;
    const up = r.height > below && above > below;
    const h = Math.min(r.height, Math.max(120, up ? above : below));
    box.style.maxHeight = `${Math.max(120, up ? above : below)}px`;
    box.style.left = `${Math.max(edge, Math.min(b.left, window.innerWidth - r.width - edge))}px`;
    box.style.top = `${Math.max(edge, up ? b.top - gap - h : b.bottom + gap)}px`;
  }
  const outside = (el) => !!openPop && !openPop.box.contains(el) && !openPop.button.contains(el);
  document.addEventListener('pointerdown', (ev) => { if (outside(ev.target)) closePop(); }, true);
  document.addEventListener('focusin', (ev) => { if (outside(ev.target)) closePop(); });
  window.addEventListener('resize', placePop);
  /* What a menu hangs by has moved: it goes with it, and is not shut, for a focus alone may scroll. */
  window.addEventListener('scroll', (ev) => { if (openPop && !openPop.box.contains(ev.target)) placePop(); }, true);
  document.addEventListener('keydown', (ev) => {
    if (!openPop) {
      const b = ev.key === 'ArrowDown' || ev.key === 'ArrowUp' ? ev.target.closest && ev.target.closest('[aria-haspopup="menu"][aria-controls]') : null;
      if (b) { ev.preventDefault(); togglePop(b, $(b.getAttribute('aria-controls')), { last: ev.key === 'ArrowUp' }); }
      return;
    }
    const { box, menu } = openPop;
    if (ev.key === 'Escape') { ev.preventDefault(); ev.stopImmediatePropagation(); closePop(true); return; }
    if (!box.contains(ev.target)) return;
    if (!menu) {
      /* The box stands at the end of the page: past its first or last field the keyboard is back at its button. */
      const all = fieldsOf(box);
      if (ev.key === 'Tab' && ev.target === all[ev.shiftKey ? 0 : all.length - 1]) { if (ev.shiftKey) ev.preventDefault(); closePop(true); }
      return;
    }
    if (ev.key === 'Tab') { closePop(true); return; }
    const items = itemsOf(box), at = items.indexOf(document.activeElement);
    const to = { ArrowDown: (at + 1) % items.length, ArrowUp: (at - 1 + items.length) % items.length, Home: 0, End: items.length - 1 }[ev.key];
    if (to === undefined) return;
    ev.preventDefault();
    items[to].focus();
  }, true);

  // The next lines are what this file's buttons do.
  registerActions({
    'nz:undo': () => { const back = undo; closeUndo(); if (back) back(); },
    'nz:undoClose': () => closeUndo(),
    'nz:pop': (ev, el) => togglePop(el, $(el.getAttribute('aria-controls'))),
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    $, esc, state, TABS, VIEWS, saveState, loadState, keptOf, keepBehind, borrow, keep, keepAmounts, followAmounts, nameHtml,
    nucLink, otherTab, supHtml, statedModes, ownBranches, assumedBranches, nameOf, fmtDate, lifeOption, chainRows,
    showTip, hideTip, say, badField, switchHtml, setSwitch, quantityMenu, redraw, lead, offerUndo, closePop,
  });
}(EnsdfUI));
