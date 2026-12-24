/* ==========================================================================
   EROSION_CORROSION.HTML: WHAT THE PAGE'S PARTS HAVE IN COMMON

   The page's state and its place in the browser's store, elements, tables
   that sort, menus, the message at the foot of the window, copying and
   saving files, scripts fetched when they are first needed, and the colours.

   The parts are ec-ui-*.js, one per piece of the page; each adds what the
   others use of it to the one object they share, EC. ec-ui.js, the last of
   them, starts the page. The rules they rest on have no page in them:
   ec-model, ec-hydro, ec-hsdata, ec-case, ec-results, ec-vary, ec-workbook,
   ec-example.
   ========================================================================== */
(function (root) {
  'use strict';

  const T = root.ECText;
  const C = root.ECCase;
  const $ = (id) => document.getElementById(id);
  const STORE = 'kvot-ec-v2';
  const OLD_STORE = 'kvot-ec-v1';
  const MOST_KEPT = 40;

  /* ----------------------------------------------------------------------
     State
     ---------------------------------------------------------------------- */

  /** How things are shown, each with what it is at first. */
  const VIEW = Object.freeze({
    changedOnly: false, showNames: false,
    failReal: 'all',
    timeLogX: true, timeEach: true, timeAt: '',
    distWhich: 'tAdv', distReal: 'all', distExceed: false, distLogY: false,
    holesAs: 'table', holeFilter: 'all', holeReal: '0', mapBy: 'fate', mapPlane: 'xy', copperLog: false,
    cmpAs: 'numbers', cmpOut: 'meanFailedCorrected', cmpSort: false, cmpLog: false, cmpLogX: true,
    varOut: 'meanFailedCorrected', varLogX: false, varLogY: false,
  });
  /** The choices of the failure histogram, and what they can be. */
  const HIST = Object.freeze({ count: 'corrected', by: 'hs', divisions: '5', pcts: 'tail', pctText: '95 99', scale: 'log', bins: 'medium', real: 'all' });
  const HIST_CHOICES = Object.freeze({
    count: ['corrected', 'uncorrected', 'rows'], by: ['hs', 'hsq', 'hsp', 'canister', 'none'], scale: ['log', 'linear'],
    bins: ['coarse', 'medium', 'fine'], divisions: ['2', '3', '4', '5'], pcts: ['tail', 'upper', 'quintiles', 'quartiles', 'custom'],
  });
  const OUTPUT_KEYS = root.ECVary.OUTPUTS.map((o) => o.key);
  /* What each of the choices among them can be: a store may hold anything. */
  const CHOICES = {
    distWhich: root.ECResults.DISTRIBUTIONS.map((d) => d[0]), holesAs: ['table', 'map', 'one'], holeFilter: Object.keys(root.ECResults.HOLE_FILTERS),
    mapBy: ['fate', ...root.ECResults.COLOURINGS.map((c) => c.id)], mapPlane: ['xy', 'xz', 'yz'], cmpAs: ['numbers', 'time'], cmpOut: OUTPUT_KEYS, varOut: OUTPUT_KEYS,
  };

  const state = {
    kase: C.fresh(),          // what the settings column says; its hydroFiles stay empty, the data are `hydro`
    hydro: [],                // the realisations: [{ id, name, table }]
    series: [],               // sulphide series read from a file: [{ name, from, unit, said, values }]
    notes: null,              // what is to be known of a case that was opened: { about, what, list, hydro, undone }
    run: null,                // the run shown: see ec-results.js, and { key, ms }
    stale: false,             // the case or the data have been changed since
    auto: true,               // run as the case changes
    tab: 'summary',
    view: { ...VIEW },
    hist: { ...HIST },
    sort: { failures: { key: 'index', asc: true }, holes: { key: 'id', asc: true }, canisters: { key: 'corrected', asc: false }, compare: null, vary: null },
    find: { holes: '', failures: '' },
    hole: null,               // the hole looked at: { real, id }
    sideWidth: null,
    sections: {},
    kept: [],                 // runs kept to compare: see ec-ui-compare.js
    full: false,              // the browser has no room for all of them
    plan: null,               // what the Variations tab is set to
    study: null,              // and what came of it
  };

  function save() {
    const series = [];           // the sulphide values of the runs kept, those of one series once
    const doc = {
      kase: C.forJson({ ...state.kase, hydroFiles: [] }), auto: state.auto, tab: state.tab, view: state.view, hist: state.hist,
      sideWidth: state.sideWidth, sections: state.sections, plan: state.plan, kept: state.kept.map((r) => root.EC.keptForJson(r, series)), series,
    };
    const put = (less) => { try { localStorage.setItem(STORE, JSON.stringify({ ...doc, ...less })); return true; } catch (e) { return false; } };
    // where there is not room for all of it, the case comes before what is beside it
    state.full = !put({});
    if (state.full && !put({ kept: [], series: [] })) put({ kept: [], series: [], plan: null, kase: C.forJson({ ...state.kase, hydroFiles: [], inflow: null, hs: { ...state.kase.hs, file: null, customText: '' } }) });
  }

  const isMap = (o) => !!o && typeof o === 'object' && !Array.isArray(o);

  /** What the store has, put into the state. */
  function load() {
    let s = null;
    try {
      s = JSON.parse(localStorage.getItem(STORE) || 'null');
      if (!s) {                              // the page's earlier store, once
        const old = JSON.parse(localStorage.getItem(OLD_STORE) || 'null');
        if (isMap(old)) s = { kase: { params: old.params, hs: old.hs, totalHoles: old.totalHoles }, auto: old.autoRun, tab: old.tab, hist: old.hist, sideWidth: old.sideWidth, sections: old.sections };
        localStorage.removeItem(OLD_STORE);
      }
    } catch (e) { s = null; }
    if (!isMap(s)) return;
    state.kase = C.clean(s.kase).kase;
    state.kase.hydroFiles = [];
    if (typeof s.auto === 'boolean') state.auto = s.auto;
    if (typeof s.tab === 'string') state.tab = s.tab;
    if (Number.isFinite(s.sideWidth)) state.sideWidth = s.sideWidth;
    if (isMap(s.sections)) state.sections = s.sections;
    if (isMap(s.view)) for (const key of Object.keys(VIEW)) if (typeof s.view[key] === typeof VIEW[key] && (!CHOICES[key] || CHOICES[key].includes(s.view[key]))) state.view[key] = s.view[key];
    if (isMap(s.hist)) {
      for (const [k, allowed] of Object.entries(HIST_CHOICES)) if (allowed.includes(s.hist[k])) state.hist[k] = s.hist[k];
      if (typeof s.hist.pctText === 'string') state.hist.pctText = s.hist.pctText.slice(0, 80);
    }
    if (Array.isArray(s.kept)) state.kept = s.kept.slice(0, MOST_KEPT).map((r) => root.EC.keptFromJson(r, s.series)).filter(Boolean);
    if (isMap(s.plan)) state.plan = s.plan;       // ec-ui-vary.js looks through it
  }

  let ids = 0;
  const nextId = () => ++ids;

  /* ----------------------------------------------------------------------
     Elements
     ---------------------------------------------------------------------- */

  /**
   * An element. `props` are its attributes, but for `text`, its text, `value`
   * and `checked`, a field's, and `on`, its listeners; one that is null,
   * undefined or false is left out. The rest is what is in it, texts as text.
   */
  function el(tag, props, ...children) {
    const node = document.createElement(tag);
    let value;
    for (const [key, v] of Object.entries(props || {})) {
      if (key === 'checked') { node.checked = !!v; continue; }
      if (v === undefined || v === null || v === false) continue;
      if (key === 'text') node.textContent = v;
      else if (key === 'value') value = v;
      else if (key === 'on') for (const [type, handler] of Object.entries(v)) node.addEventListener(type, handler);
      else node.setAttribute(key, v === true ? '' : v);
    }
    node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
    if (value !== undefined) node.value = value;   // after a select has its options
    return node;
  }

  /** Options for a select: [[value, text], ...], or [[value, text, group], ...] with the groups in the order they come. */
  function options(list) {
    const out = [];
    let group = null;
    for (const [value, text, under] of list) {
      const o = el('option', { value, text });
      if (!under) { out.push(o); group = null; continue; }
      if (!group || group.label !== under) out.push(group = el('optgroup', { label: under }));
      group.append(o);
    }
    return out;
  }

  /** The options of a select put there when they are others than it has, and its value set. */
  function fillSelect(select, list, value) {
    const now = JSON.stringify(list);
    if (select.dataset.list !== now) { select.dataset.list = now; select.replaceChildren(...options(list)); }
    if (select.value !== value) select.value = value;
  }

  /** A swatch of a line: its colour, and its dashes where it has any. */
  function key(color, dash) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    const line = document.createElementNS(ns, 'line');
    svg.setAttribute('viewBox', '0 0 22 8'); svg.setAttribute('class', 'ec-key-line'); svg.setAttribute('aria-hidden', 'true');
    for (const [a, v] of [['x1', 1], ['x2', 21], ['y1', 4], ['y2', 4], ['stroke', color], ['stroke-width', 2.4]]) line.setAttribute(a, v);
    const pattern = { dash: '6 3', dot: '1.8 2.6', dashdot: '6 2.5 1.8 2.5', longdash: '9 3' }[dash];
    if (pattern) line.setAttribute('stroke-dasharray', pattern);
    svg.append(line);
    return svg;
  }

  /** A piece of a bar's colour; or, by `mark`, of a point's: 'round', 'diamond' or 'cross'. */
  function keyFill(color, mark) {
    const box = document.createElement('span');
    box.className = `ec-key-fill${mark ? ` ${mark}` : ''}`;
    if (mark === 'cross') box.style.color = color; else box.style.background = color;
    return box;
  }

  /**
   * A table. Cells are texts, numbers or elements.
   * @param {Array<string|{text, cls}>} head
   * @param {Array<Array|{cells: Array, cls: string}>} rows
   * @param {{caption: ?string, text: ?number[], words: ?number[], cls: ?string}} [o]
   *   `text` the columns set to the left, `words` those of them with
   *   sentences, which take more than one line when there is no room
   */
  function table(head, rows, { caption, text = [0], words = [], cls = '' } = {}) {
    const left = (q) => (words.includes(q) ? 'text words' : text.includes(q) ? 'text' : null);
    return el('div', { class: 'ec-table-wrap' }, el('table', { class: `ec-table ${cls}`.trim() },
      caption && el('caption', { class: 'ec-off', text: caption }),
      el('thead', {}, el('tr', {}, head.map((h, q) => (typeof h === 'object' && !(h instanceof Node)
        ? el('th', { scope: 'col', class: [left(q), h.cls].filter(Boolean).join(' ') || null, text: h.text }) : el('th', { scope: 'col', class: left(q) }, h))))),
      el('tbody', {}, rows.map((r) => {
        const cells = Array.isArray(r) ? r : r.cells;
        return el('tr', { class: r.cls || null }, cells.map((c, q) => (q === 0 ? el('th', { scope: 'row', class: left(q) }, c instanceof Node ? c : String(c)) : el('td', { class: left(q) }, c instanceof Node ? c : String(c)))));
      }))));
  }

  const esc = root.kvotEscapeHtml;

  /**
   * A long table whose headings sort it, written as text: some thousand rows
   * of two dozen cells are drawn in the time a press takes.
   *
   * @param {Element} box  where it goes
   * @param {object} o
   *   columns  { key, label, unit, about, f, text, cls }: f makes a row's
   *            value a text, `text` sets it to the left, `about` says more
   *            of the column to a screen reader
   *   rows     as they are to be shown
   *   sort     { key, asc }, which a press on a heading changes
   *   again    what draws the table after that
   *   caption  what it is, for a screen reader
   *   swatch   a row's colour, or nothing
   *   press    what a press on a row's first text column does, given the row
   *   foot     the cells of a last row
   */
  function grid(box, { columns, rows, sort, again, caption, swatch, press, foot, cls = '' }) {
    const had = box.contains(document.activeElement) ? document.activeElement.dataset.key : null;
    const aria = (c) => (sort.key !== c.key ? 'none' : sort.asc ? 'ascending' : 'descending');
    const key0 = columns.find((c) => c.text) || columns[0];
    const head = columns.map((c) => `<th scope="col"${c.text ? ' class="text"' : ''} aria-sort="${aria(c)}"><button type="button" data-key="${esc(c.key)}">${esc(c.label)}${c.unit ? ` <small>${esc(c.unit)}</small>` : ''}${c.about ? `<span class="ec-off">: ${esc(c.about)}</span>` : ''}</button></th>`).join('');
    const cell = (c, r, q) => {
      const s = esc(c.f(r[c.key]));
      const tag = q === 0 ? 'th scope="row"' : 'td';
      const names = [c.text && 'text', c.cls].filter(Boolean).join(' ');
      return `<${tag}${names ? ` class="${names}"` : ''}>${press && c === key0 ? `<button type="button" class="ec-link">${s}</button>` : s}</${tag.slice(0, 2)}>`;
    };
    const body = rows.map((r) => `<tr>${swatch ? `<td class="swatch">${swatch(r) ? `<span class="ec-key-fill round" style="background:${swatch(r)}"></span>` : ''}</td>` : ''}${columns.map((c, q) => cell(c, r, q)).join('')}</tr>`).join('');
    box.innerHTML = `<div class="ec-table-wrap"><table class="ec-table ec-grid ${cls}"><caption class="ec-off">${esc(caption)}</caption><thead><tr>${swatch ? '<td class="swatch"></td>' : ''}${head}</tr></thead><tbody>${body}</tbody>`
      + `${foot ? `<tfoot><tr>${swatch ? '<td class="swatch"></td>' : ''}${foot.map((f, q) => `<td${columns[q].text ? ' class="text"' : ''}>${esc(f)}</td>`).join('')}</tr></tfoot>` : ''}</table></div>`;
    box.querySelector('thead').addEventListener('click', (ev) => {
      const b = ev.target.closest('button');
      if (!b) return;
      if (sort.key === b.dataset.key) sort.asc = !sort.asc; else { sort.key = b.dataset.key; sort.asc = true; }
      again();
    });
    if (press) box.querySelector('tbody').addEventListener('click', (ev) => { const b = ev.target.closest('.ec-link'); if (b) press(rows[b.closest('tr').sectionRowIndex]); });
    if (had) { const b = box.querySelector(`thead button[data-key="${CSS.escape(had)}"]`); if (b) b.focus({ preventScroll: true }); }
  }

  /** A row of buttons of which one is on: [[value, text], ...]. */
  function segments(box, label, list, value, choose) {
    if (!box.children.length) {
      box.className = 'ec-seg';
      box.setAttribute('role', 'radiogroup');
      box.setAttribute('aria-label', label);
      box.append(...list.map(([v, text]) => el('button', { type: 'button', role: 'radio', 'data-value': v, text, on: { click: () => box.choose(v) } })));
      box.addEventListener('keydown', (ev) => {
        const all = [...box.children];
        const q = all.indexOf(document.activeElement);
        const to = { ArrowRight: q + 1, ArrowDown: q + 1, ArrowLeft: q - 1, ArrowUp: q - 1 }[ev.key];
        if (to === undefined || q < 0) return;
        ev.preventDefault();
        const b = all[(to + all.length) % all.length];
        box.choose(b.dataset.value);
        b.focus({ preventScroll: true });
      });
    }
    box.choose = choose;
    for (const b of box.children) { const on = b.dataset.value === value; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; }
  }

  /** `go` makes what is in `box` anew: the keyboard stays where it was among its controls, and the caret in its text. */
  function anew(box, go) {
    const all = () => [...box.querySelectorAll('select, input, button')];
    const was = document.activeElement;
    const at = all().indexOf(was);
    const caret = [was.selectionStart, was.selectionEnd];
    go();
    const now = all()[at];
    if (!now) return;
    now.focus({ preventScroll: true });
    if (now.type === 'text') now.setSelectionRange(...caret);
  }

  /* ----------------------------------------------------------------------
     A press
     ---------------------------------------------------------------------- */

  /* Nothing is drawn while a button is held down. A press is also what makes
     a field be left, and what was typed there is reckoned with at once; were
     it drawn at once too, what is being pressed would be gone, or elsewhere,
     when it is let go, and such a press does nothing. The same goes for a run
     that ends just then, and for files that have been read. So the drawing is
     owed until the press is over, and that is with its click, which for a
     finger comes a moment after it is up. */
  let down = null;            // what is being pressed
  let ending = 0;
  const owed = new Map();     // by what is to be drawn: what draws it, the last there was
  function over() {
    down = null;
    for (const [what, go] of [...owed]) if (owed.delete(what)) go();
  }
  const overIn = (ms) => { clearTimeout(ending); ending = setTimeout(over, ms); };
  const begins = (what) => { clearTimeout(ending); down = what; };      // another press can come before the one before it is over
  const acts = () => { if (down) { down = null; overIn(0); } };     // what the press does draws at once; what is still owed comes after it
  const HANDS = {
    pointerdown: (ev) => { if (ev.isPrimary && ev.button === 0) begins(ev.target); },
    pointerup: (ev) => {
      if (!down) return;
      if (down.closest('.js-plotly-plot')) document.activeElement.blur();      // Plotly keeps the keyboard where it was, and what was typed there would wait
      overIn(ev.pointerType === 'mouse' ? 0 : 400);
    },
    pointercancel: () => over(),
    click: () => acts(),
    keydown: (ev) => {
      if (ev.key === 'Tab') { begins(document.body); overIn(0); }      // it leaves a field too, for the next control: that has to be there still
      else if (ev.key === ' ' && ev.target.matches('button, summary, input[type="checkbox"]')) begins(ev.target);
      else if (down) over();
    },
    keyup: () => { if (down) overIn(0); },
    // not every release is told: not that of a list that hung open, nor that of a scroll bar
    change: (ev) => { if (down === ev.target) acts(); },
    pointermove: (ev) => { if (down && !ev.buttons) over(); },
  };
  // on the document, not on the page's own part of it: while a chart is held, Plotly has a sheet over the whole window, and it is there that the button comes up
  for (const [type, handler] of Object.entries(HANDS)) document.addEventListener(type, handler, true);

  /** `go` draws `what`: now, or as soon as no button is held. */
  function paint(what, go) { owed.delete(what); if (down) owed.set(what, go); else go(); }
  /** Comes when no button is held. */
  const released = () => new Promise((go) => { paint(go, go); });

  /* ----------------------------------------------------------------------
     A field
     ---------------------------------------------------------------------- */

  let notes = 0;
  /**
   * Say why a field cannot be read, or take that away again.
   * @returns {boolean} whether there is something wrong
   */
  function fieldError(input, text) {
    const id = input.dataset.error || (input.dataset.error = `ecError${++notes}`);
    for (const [name, is] of [['aria-invalid', 'true'], ['aria-describedby', id]]) if (text) input.setAttribute(name, is); else input.removeAttribute(name);
    paint(id, () => {
      let note = $(id);
      if (!text) { if (note) note.remove(); return; }
      if (!note) {
        note = el('p', { class: 'ec-field-error', id });
        (input.closest('.ec-row, .ec-tool') || input.parentElement).append(note);
      }
      if (note.textContent !== text) note.textContent = text;
    });
    return !!text;
  }

  /** Write a field: not one that is being typed in, nor one whose text could
      not be read, unless `force`: another case, or a step back. */
  function putField(input, text, force) {
    if (force) fieldError(input, '');
    else if (input.getAttribute('aria-invalid') === 'true' || (input === document.activeElement && input.value !== input.dataset.was)) return;
    if (input.value !== text) input.value = text;
    input.dataset.was = input.value;
  }
  /**
   * What is typed in a field has been read, or it could not be, for the reason `why`.
   * @returns {boolean} whether it was read: then the field may be written again
   */
  function taken(input, why) {
    if (fieldError(input, why)) return false;
    input.dataset.was = input.value;
    return true;
  }

  /* ----------------------------------------------------------------------
     A menu under a button
     ---------------------------------------------------------------------- */

  let menus = 0;

  /**
   * Fill the place `box` with a button that opens a menu.
   *
   * @param {Element} box
   * @param {string} label  the button's text and the menu's name
   * @param {function(): Array<string|{text, hint, run, off}>} items
   *   asked for each time it opens; '-' is a line between
   */
  function menu(box, label, items) {
    const list = el('div', { id: `ecMenu${++menus}`, class: 'ec-menu', popover: 'auto', role: 'menu', 'aria-label': label });
    const button = el('button', { type: 'button', class: 'ec-btn secondary small ec-menu-btn', popovertarget: list.id, 'aria-haspopup': 'menu', text: label });
    let at = 0;
    const fill = () => list.replaceChildren(...items().map((item) => {
      if (item === '-') return el('div', { class: 'ec-menu-line', role: 'separator' });
      return el('button', { type: 'button', class: 'ec-menu-item', role: 'menuitem', disabled: !!item.off, on: { click: () => { list.hidePopover(); item.run(); } } },
        el('span', { text: item.text }), item.hint && el('small', { text: item.hint }));
    }));
    const live = () => [...list.querySelectorAll('.ec-menu-item:not(:disabled)')];
    list.addEventListener('beforetoggle', (ev) => {
      if (ev.newState !== 'open') return;
      fill();
      const r = button.getBoundingClientRect();
      at = r.top;
      list.style.visibility = 'hidden';   // until its height is known, and whether there is room for it below
      list.style.left = '';
      list.style.top = `${Math.round(r.bottom + 4)}px`;
      list.style.right = `${Math.max(4, Math.round(document.documentElement.clientWidth - r.right))}px`;
    });
    list.addEventListener('toggle', (ev) => {
      if (ev.newState !== 'open') return;
      if (list.getBoundingClientRect().left < 4) { list.style.right = 'auto'; list.style.left = '4px'; }   // first: with more room it is not as high
      const b = list.getBoundingClientRect();
      if (b.bottom > window.innerHeight - 4) list.style.top = `${Math.max(4, Math.round(button.getBoundingClientRect().top - 4 - b.height))}px`;
      list.style.visibility = '';
      const [first] = live();
      if (first) first.focus({ preventScroll: true });
    });
    list.addEventListener('keydown', (ev) => {
      // back to the button, which Safari does not give the keyboard by a press
      if (ev.key === 'Escape') { ev.preventDefault(); list.hidePopover(); button.focus({ preventScroll: true }); return; }
      const all = live();
      const q = all.indexOf(document.activeElement);
      const to = { ArrowDown: q + 1, ArrowUp: q - 1, Home: 0, End: all.length - 1 }[ev.key];
      if (to === undefined || !all.length) return;
      ev.preventDefault();
      all[(to + all.length) % all.length].focus();
    });
    list.moved = () => Math.abs(button.getBoundingClientRect().top - at) > 1;
    list.opener = button;
    box.replaceChildren(button, list);
    return button;
  }

  /* A page scrolled under an open menu leaves it behind, so it is shut; and
     a press on a chart shuts it, which Plotly's cover over the page keeps
     from the browser. */
  const openMenu = () => document.querySelector('.ec-menu:popover-open');
  document.addEventListener('scroll', () => { const m = openMenu(); if (m && m.moved()) m.hidePopover(); }, true);
  document.addEventListener('pointerdown', (ev) => { const m = openMenu(); if (m && !m.contains(ev.target) && !m.opener.contains(ev.target)) m.hidePopover(); }, true);

  /* ----------------------------------------------------------------------
     The message at the foot of the window, and the line under Run
     ---------------------------------------------------------------------- */

  let sayTimer = 0;
  let leadsTo = null;
  function hush() { clearTimeout(sayTimer); $('ecMessage').replaceChildren(); }
  /** It goes by itself, but not from under the pointer or the keyboard: its button may be about to be pressed. */
  function fade() {
    const box = $('ecMessage');
    if (down || box.querySelector(':hover') || box.contains(document.activeElement)) sayTimer = setTimeout(fade, 1000); else hush();
  }

  /** Say something for a few seconds; with something to do about it, a
      little longer. One whose button leads to a tab (`action.tab`) goes when
      that is opened. */
  function say(text, action) {
    clearTimeout(sayTimer);
    leadsTo = action ? action.tab : null;
    $('ecMessage').replaceChildren(el('div', { class: 'ec-message-box' }, el('span', { text }),
      action && el('button', { type: 'button', class: 'ec-btn secondary small', text: action.label, on: { click: () => { hush(); action.run(); } } }),
      el('button', { type: 'button', class: 'ec-icon', 'aria-label': 'Close', text: '×', on: { click: hush } })));
    sayTimer = setTimeout(fade, action ? 12000 : 6000);
  }

  const opened = (tab) => { if (leadsTo === tab) hush(); };

  /** The line under Run: how the calculation stands. */
  function status(text, tone) {
    paint('status', () => {
      const node = $('ecStatus');
      if (node.textContent !== text) node.textContent = text;
      node.className = `ec-status${tone ? ` ${tone}` : ''}`;
    });
  }

  /* ----------------------------------------------------------------------
     Copying, saving, and scripts fetched when needed
     ---------------------------------------------------------------------- */

  async function copy(text, what) {
    let done = false;
    try { await navigator.clipboard.writeText(text); done = true; } catch (e) {
      const back = document.activeElement;
      const area = el('textarea', { readonly: true, class: 'ec-off', 'aria-hidden': 'true', value: text });
      document.body.append(area);
      area.select();
      try { done = document.execCommand('copy'); } catch (e2) { /* and so it is not */ }
      area.remove();
      if (back && back.focus) back.focus({ preventScroll: true });
    }
    say(done ? `Copied: ${what}.` : 'The browser did not let the page copy.');
    return done;
  }

  /** Hand the visitor a file. A Blob is of the type it says itself, unless another is given. */
  function saveFile(name, content, type) {
    const blob = !(content instanceof Blob) ? new Blob([content], { type: `${type || 'text/plain'};charset=utf-8` }) : type ? content.slice(0, content.size, type) : content;
    const url = URL.createObjectURL(blob);
    const a = el('a', { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);   // the browser may not have read it yet
  }

  /** Rows as comma-separated text, numbers in full. */
  const csvCell = (x) => { const v = root.ECResults.cell(x); return v === '' || typeof v === 'number' ? String(v) : root.kvotCsvCell(v); };
  const saveCsv = (name, rows) => saveFile(name, `${rows.map((r) => r.map(csvCell).join(',')).join('\n')}\n`, 'text/csv');

  const scripts = new Map();
  /** A script that is not needed until something is asked for. */
  function script(src, integrity) {
    if (!scripts.has(src)) {
      scripts.set(src, new Promise((resolve, reject) => {
        const s = el('script', { src, integrity, crossorigin: integrity ? 'anonymous' : null });
        s.onload = resolve;
        s.onerror = () => { scripts.delete(src); s.remove(); reject(new Error(`${src} did not load`)); };
        document.head.append(s);
      }));
    }
    return scripts.get(src);
  }
  /** What reads and writes zip files, which a workbook is too. */
  async function needZip() {
    if (!root.JSZip) {
      try { await script('https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js', 'sha384-+mbV2IY1Zk/X1p/nWllGySJSUN8uMs+gUAN10Or95UBH0fpj6GfKgPmgC5EXieXG'); } catch (e) { throw new Error('the script that unpacks Excel and zip files did not load. CSV files need none.'); }
    }
  }

  /** Save sheets, [[name, rows], ...] with the first row of each its heading, as an Excel workbook. */
  async function saveExcel(name, sheets) {
    try {
      await needZip();
      if (!root.XlsxWriter) await script('./resources/js/xlsxwrite.js?v=20261223');
    } catch (e) { say('Excel files need a script that did not load. The CSV files have the same numbers.'); return false; }
    // to the writer NaN is an empty cell, but a text that begins with = is a formula
    const book = new root.XlsxWriter(name);
    const cell = (c) => (typeof c === 'string' && c.startsWith('=') ? `'${c}` : c);
    for (const [sheet, rows] of sheets) book.writeData(rows.slice(1).map((r) => r.map(cell)), sheet, { header: rows[0].map(cell) });
    saveFile(name, await book.save(), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    return true;
  }

  /* ----------------------------------------------------------------------
     Colours

     Eight for things of different kinds, in this order and never another:
     neighbours are told apart by every eye, on the page's own ground, in
     both themes (the six checks of a categorical palette, 2026-12-24). A
     ninth has the first colour again and long dashes. The ramp is one hue
     from light to dark, for what has an order.
     ---------------------------------------------------------------------- */

  const PALETTE = { light: ['#b14d39', '#0292b0', '#b97f00', '#8a5dcf', '#019a76', '#1c65c8', '#4a6203', '#c153a6'], dark: ['#df7660', '#0e8fab', '#9b6a00', '#a87cf1', '#0a8969', '#5097ff', '#628108', '#d969bc'] };
  const RAMP = { light: ['#dd9482', '#c9735f', '#b14d39', '#8a3727', '#5a1c10'], dark: ['#8a4433', '#b35d49', '#df7660', '#eb9f8e', '#f7c9bb'] };
  let paper = false;   // a picture is being made: light, whatever the page is
  const isDark = () => !paper && document.documentElement.getAttribute('data-theme') === 'dark';
  const color = (i) => PALETTE[isDark() ? 'dark' : 'light'][i % 8];
  const beyond = (i) => i >= 8;   // the colours have come round

  /** The k-th of n colours along the ramp. */
  function ramp(k, n) {
    const stops = RAMP[isDark() ? 'dark' : 'light'];
    if (n < 2) return stops[2];
    const x = (k / (n - 1)) * (stops.length - 1);
    const q = Math.min(stops.length - 2, Math.floor(x));
    const f = x - q;
    const part = (c, i) => parseInt(c.slice(1 + 2 * i, 3 + 2 * i), 16);
    return `#${[0, 1, 2].map((i) => Math.round(part(stops[q], i) * (1 - f) + part(stops[q + 1], i) * f).toString(16).padStart(2, '0')).join('')}`;
  }

  /* kvot.css's light theme, for the pictures */
  const PAPER = { '--text-primary': '#161b22', '--text-secondary': '#454e59', '--text-muted': '#5d6773', '--border-color': '#dbe0e6', '--bg-primary': '#ffffff', '--bg-surface': '#f8f9fb', '--color-kvot-accent': '#b4533f' };
  const ink = (name) => (paper ? PAPER[name] : getComputedStyle(document.documentElement).getPropertyValue(name).trim());
  /** What `make` returns, made in the colours of the light theme. */
  function onPaper(make) { paper = true; try { return make(); } finally { paper = false; } }

  const wideEnough = window.matchMedia('(min-width: 761px)');

  root.EC = {
    $, T, C, M: root.ECModel, HS: root.ECHS, H: root.ECHydro, R: root.ECResults, V: root.ECVary, W: root.ECWorkbook, X: root.ECExample,
    BUILD: '2026-12-24', MOST_KEPT, HIST, HIST_CHOICES, state, save, load, nextId, isMap,
    el, options, fillSelect, key, keyFill, table, grid, segments, anew, paint, released, fieldError, putField, taken, menu, say, opened, status,
    copy, saveFile, saveCsv, script, needZip, saveExcel,
    color, beyond, ramp, ink, onPaper, isDark, forPaper: () => paper,
    fmt: T.fmt, fmtYears: T.fmtYears, count: T.count, numberText: T.numberText,
    phone: () => !wideEnough.matches, wideEnough,
  };
}(window));
