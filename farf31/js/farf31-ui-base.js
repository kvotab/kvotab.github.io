/* ==========================================================================
   FARF31.HTML: WHAT THE PAGE'S PARTS HAVE IN COMMON

   The page's state and its place in the browser's store, elements, menus,
   the message at the foot of the window, copying and saving files, scripts
   fetched when they are first needed, and the colours of the charts.

   The parts are farf31-ui-*.js, one per piece of the page; each adds what the
   others use of it to the one object they share, F31. farf31-ui.js, the last
   of them, starts the page.
   ========================================================================== */
(function (root) {
  'use strict';

  const T = root.Farf31Text, C = root.Farf31Case;
  const $ = (id) => document.getElementById(id);
  const STORE = 'kvot-farf31-v1';

  /* ----------------------------------------------------------------------
     State
     ---------------------------------------------------------------------- */

  const VIEW = Object.freeze({
    units: 'mol', amounts: 'rate', logX: true, logY: true, showInput: false, showRef: true, showPrev: true, sum: false, readAt: '',
    lineMol: '', lineBq: '', lineSv: '',
    rLogX: true, rLogY: true, tableUnits: 'both', tableTimes: '', inLogX: false, seriesUnit: 'mol/a', comma: false,
    cmpOf: '', cmpUnits: 'mol', cmpDraw: 'rate', cmpLogX: true, cmpLogY: true,
    varWhat: 'peak', varOf: '', varUnits: 'mol', varT: '1e5', varLogX: true, varLogY: true,
  });

  /* What each of the choices among them can be: a store may hold anything. */
  const CHOICES = {
    units: ['mol', 'bq', 'sv'], amounts: ['rate', 'released'], tableUnits: ['both', 'mol', 'bq', 'sv', 'all'], seriesUnit: ['mol/a', 'Bq/a', 'g/a'],
    cmpUnits: ['mol', 'bq', 'sv'], cmpDraw: ['rate', 'released', 'ratio'], varWhat: ['peak', 'when', 'at', 'released'], varUnits: ['mol', 'bq', 'sv'],
  };

  const state = {
    kase: null,
    view: { ...VIEW },
    hiddenPairs: {},          // 'U233<Am241': true, a unit response not drawn
    hiddenNuclides: {},       // 'U238': true, a nuclide not drawn on Release
    tab: 'release',
    sideWidth: null,
    sections: {},
    srcSel: null,             // the nuclide whose release series is edited
    auto: true,               // run as the case changes
    files: [],                // what has been read: [{ name, what, notes }]
    refs: [],                 // numbers to compare with: [{ id, name, kind: 'release'|'responses', data | blocks, comparison }]
    kept: [],                 // runs kept: [{ id, name, kase, result, hidden }]
    result: null,             // the last run, with .series, .input, .kase
    previous: null,           // the one before it
    running: null,
    tableLimit: 400,
    full: false,              // the browser has no room for the runs kept
    plan: null,               // the study of the Variations tab (Farf31Vary.plan)
    study: null,              // its runs
  };

  function save() {
    const doc = {
      kase: C.forJson(state.kase), view: state.view, hiddenPairs: state.hiddenPairs, hiddenNuclides: state.hiddenNuclides, tab: state.tab,
      sideWidth: state.sideWidth, sections: state.sections, srcSel: state.srcSel, auto: state.auto, plan: state.plan,
      kept: state.kept.map((r) => ({ name: r.name, kase: C.forJson(r.kase), hidden: !!r.hidden })),
    };
    const put = (less) => { try { localStorage.setItem(STORE, JSON.stringify({ ...doc, ...less })); return true; } catch (e) { return false; } };
    // where there is not room for all of it, the case comes before what is beside it
    const all = put({});
    if (!all && !put({ kept: [] })) put({ kept: [], plan: null });
    state.full = !all && doc.kept.length > 0;
  }

  /** What the store has, put into the state. @returns {boolean} whether it had a case */
  function load() {
    let s;
    try { s = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch (e) { s = null; }
    if (!s) return false;
    const k = C.sanitize(s.kase);
    if (k && k.nuclides.length) state.kase = k;
    const isMap = (o) => o && typeof o === 'object' && !Array.isArray(o);
    if (isMap(s.view)) for (const key of Object.keys(VIEW)) if (typeof s.view[key] === typeof VIEW[key] && (!CHOICES[key] || CHOICES[key].includes(s.view[key]))) state.view[key] = s.view[key];
    if (isMap(s.hiddenPairs)) state.hiddenPairs = s.hiddenPairs;
    if (isMap(s.hiddenNuclides)) state.hiddenNuclides = s.hiddenNuclides;
    if (typeof s.tab === 'string') state.tab = s.tab;
    if (Number.isFinite(s.sideWidth)) state.sideWidth = s.sideWidth;
    if (isMap(s.sections)) state.sections = s.sections;
    if (typeof s.srcSel === 'string') state.srcSel = s.srcSel;
    if (typeof s.auto === 'boolean') state.auto = s.auto;
    if (Array.isArray(s.kept)) {
      for (const r of s.kept.slice(0, 12)) {
        const c = r && C.sanitize(r.kase);
        if (c && c.nuclides.length) state.kept.push({ id: nextId(), name: String(r.name || c.casename).slice(0, 80), kase: c, result: null, hidden: !!r.hidden });
      }
    }
    state.plan = isMap(s.plan) ? root.Farf31Vary.plan(s.plan) : null;
    return !!state.kase;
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

  /** Options for a select: [[value, text], ...]. */
  const options = (list) => list.map(([value, text]) => el('option', { value, text }));

  /** A swatch of a line: its colour, and its dashes where it has any. */
  function key(color, dash) {
    const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), line = document.createElementNS(ns, 'line');
    svg.setAttribute('viewBox', '0 0 22 8'); svg.setAttribute('class', 'f31-key-line'); svg.setAttribute('aria-hidden', 'true');
    for (const [a, v] of [['x1', 1], ['x2', 21], ['y1', 4], ['y2', 4], ['stroke', color], ['stroke-width', 2.4]]) line.setAttribute(a, v);
    const pattern = { dash: '6 3', dot: '1.8 2.6', dashdot: '6 2.5 1.8 2.5', longdash: '9 3', longdashdot: '9 2.5 1.8 2.5' }[dash];
    if (pattern) line.setAttribute('stroke-dasharray', pattern);
    svg.append(line);
    return svg;
  }

  /** A piece of a band's colour. */
  function keyFill(color) {
    const box = document.createElement('span');
    box.className = 'f31-key-fill';
    box.style.background = color;
    return box;
  }

  /**
   * A table. Cells are texts, numbers or elements.
   * @param {Array<string|{text, title, cls}>} head
   * @param {Array<Array|{cells: Array, cls: string}>} rows
   * @param {{caption: ?string, text: ?number[], cls: ?string}} [o]  `text`
   *   the columns set to the left, as words
   */
  function table(head, rows, { caption, text = [0], cls = '' } = {}) {
    const left = (q) => (text.includes(q) ? 'text' : null);
    return el('div', { class: 'f31-table-wrap' }, el('table', { class: `f31-table ${cls}`.trim() },
      caption && el('caption', { class: 'f31-off', text: caption }),
      el('thead', {}, el('tr', {}, head.map((h, q) => (typeof h === 'object' && !(h instanceof Node)
        ? el('th', { scope: 'col', class: [left(q), h.cls].filter(Boolean).join(' ') || null, title: h.title, text: h.text }) : el('th', { scope: 'col', class: left(q) }, h))))),
      el('tbody', {}, rows.map((r) => {
        const cells = Array.isArray(r) ? r : r.cells;
        return el('tr', { class: r.cls || null }, cells.map((c, q) => (q === 0 ? el('th', { scope: 'row', class: left(q) }, c instanceof Node ? c : String(c)) : el('td', { class: left(q) }, c instanceof Node ? c : String(c)))));
      }))));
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
   * @param {function(): Array<string|{text, hint, run, ticked, off}>} items
   *   asked for each time it opens; '-' is a line between, an item with
   *   `ticked` a choice that leaves the menu open
   */
  function menu(box, label, items) {
    const list = el('div', { id: `f31Menu${++menus}`, class: 'f31-menu', popover: 'auto', role: 'menu', 'aria-label': label });
    const button = el('button', { type: 'button', class: 'f31-btn secondary small f31-menu-btn', popovertarget: list.id, 'aria-haspopup': 'menu', text: label });
    let at = 0;
    const fill = () => list.replaceChildren(...items().map((item) => {
      if (item === '-') return el('div', { class: 'f31-menu-line', role: 'separator' });
      const row = el('button', { type: 'button', class: 'f31-menu-item', role: item.ticked === undefined ? 'menuitem' : 'menuitemcheckbox', disabled: !!item.off, 'aria-checked': item.ticked === undefined ? null : String(!!item.ticked) },
        el('span', { text: item.text }), item.hint && el('small', { text: item.hint }));
      row.addEventListener('click', () => {
        if (item.ticked === undefined) list.hidePopover();
        item.run();
        if (item.ticked !== undefined) { const i = [...list.children].indexOf(row); fill(); if (list.children[i]) list.children[i].focus(); }
      });
      return row;
    }));
    const live = () => [...list.querySelectorAll('.f31-menu-item:not(:disabled)')];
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
      const all = live(), q = all.indexOf(document.activeElement), to = { ArrowDown: q + 1, ArrowUp: q - 1, Home: 0, End: all.length - 1 }[ev.key];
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
  const openMenu = () => document.querySelector('.f31-menu:popover-open');
  document.addEventListener('scroll', () => { const m = openMenu(); if (m && m.moved()) m.hidePopover(); }, true);
  document.addEventListener('pointerdown', (ev) => { const m = openMenu(); if (m && !m.contains(ev.target) && !m.opener.contains(ev.target)) m.hidePopover(); }, true);

  /* ----------------------------------------------------------------------
     The message at the foot of the window
     ---------------------------------------------------------------------- */

  let sayTimer = 0, leadsTo = null;
  function hush() { clearTimeout(sayTimer); $('f31Message').replaceChildren(); }

  /** Say something for a few seconds; with something to do about it, a
      little longer. One whose button leads to a tab (`action.tab`) goes when
      that is opened. */
  function say(text, action) {
    clearTimeout(sayTimer);
    leadsTo = action ? action.tab : null;
    $('f31Message').replaceChildren(el('div', { class: 'f31-message-box' }, el('span', { text }),
      action && el('button', { type: 'button', class: 'f31-btn secondary small', text: action.label, on: { click: () => { hush(); action.run(); } } }),
      el('button', { type: 'button', class: 'f31-icon', 'aria-label': 'Close', text: '×', on: { click: hush } })));
    sayTimer = setTimeout(hush, action ? 12000 : 5000);
  }

  const opened = (tab) => { if (leadsTo === tab) hush(); };

  /** The line under Run: how the calculation stands. */
  function status(text, tone) {
    const node = $('f31Status');
    node.textContent = text;
    node.className = `f31-status${tone ? ` ${tone}` : ''}`;
  }

  /* ----------------------------------------------------------------------
     Copying, saving, and scripts fetched when needed
     ---------------------------------------------------------------------- */

  async function copy(text, what) {
    let done = false;
    try { await navigator.clipboard.writeText(text); done = true; } catch (e) {
      const back = document.activeElement, area = el('textarea', { readonly: true, class: 'f31-off', 'aria-hidden': 'true', value: text });
      document.body.append(area);
      area.select();
      try { done = document.execCommand('copy'); } catch (e2) { done = false; }
      area.remove();
      if (back && back.focus) back.focus({ preventScroll: true });
    }
    say(done ? `Copied: ${what}.` : 'The browser did not let the page copy.');
    return done;
  }

  /** Hand the visitor a file. */
  function saveFile(name, content, type = 'text/plain') {
    const blob = content instanceof Blob ? content : new Blob([content], { type: `${type};charset=utf-8` });
    const url = URL.createObjectURL(blob), a = el('a', { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);   // the browser may not have read it yet
  }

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

  /** Save sheets, [{ name, head, rows }], as an Excel workbook. */
  async function saveExcel(name, sheets) {
    try {
      if (!root.JSZip) await script('https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js', 'sha384-+mbV2IY1Zk/X1p/nWllGySJSUN8uMs+gUAN10Or95UBH0fpj6GfKgPmgC5EXieXG');
      if (!root.XlsxWriter) await script('./resources/js/xlsxwrite.js?v=20261223');
    } catch (e) { say('Excel files need a script that did not load. The CSV file has the same numbers.'); return false; }
    // to the writer NaN is an empty cell, but a text that begins with = is a formula
    const book = new root.XlsxWriter(name), cell = (c) => (c === Infinity ? 'inf' : typeof c === 'string' && c.startsWith('=') ? `'${c}` : c);
    for (const s of sheets) book.writeData(s.rows.map((r) => r.map(cell)), s.name, { header: s.head.map(cell) });
    saveFile(name, await book.save(), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    return true;
  }

  /* ----------------------------------------------------------------------
     Colours

     Eight for the nuclides, in this order and never another: neighbours are
     told apart by every eye, on the page's own ground, in both themes (the
     six checks of a categorical palette, 2026-12-23). A ninth nuclide has
     the first colour again and long dashes. The ramp is one hue from light
     to dark, for lines that have an order.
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
    const x = (k / (n - 1)) * (stops.length - 1), q = Math.min(stops.length - 2, Math.floor(x)), f = x - q;
    const part = (c, i) => parseInt(c.slice(1 + 2 * i, 3 + 2 * i), 16);
    return `#${[0, 1, 2].map((i) => Math.round(part(stops[q], i) * (1 - f) + part(stops[q + 1], i) * f).toString(16).padStart(2, '0')).join('')}`;
  }

  /* kvot.css's light theme, for the pictures */
  const PAPER = { '--text-primary': '#161b22', '--text-secondary': '#454e59', '--text-muted': '#5d6773', '--border-color': '#dbe0e6', '--bg-primary': '#ffffff', '--bg-surface': '#f8f9fb', '--color-kvot-accent': '#b4533f' };
  const ink = (name) => (paper ? PAPER[name] : getComputedStyle(document.documentElement).getPropertyValue(name).trim());
  /** What `make` returns, made in the colours of the light theme. */
  function onPaper(make) { paper = true; try { return make(); } finally { paper = false; } }

  const forPaper = () => paper;

  /** A name as part of a file's. */
  const stem = (name) => String(name || 'farf').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9._+-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 60) || 'farf';

  const wideEnough = window.matchMedia('(min-width: 761px)');

  root.F31 = {
    $, T, C, M: root.Farf31Model, IO: root.Farf31IO, D: root.Farf31Data, R: root.Farf31Results, V: root.Farf31Vary,
    BUILD: '2026-12-24', state, save, load, nextId,
    el, options, key, keyFill, table, menu, say, opened, status, copy, saveFile, saveExcel, script, stem,
    color, beyond, ramp, ink, onPaper, forPaper, fmt: T.fmt, numberText: T.numberText,
    phone: () => !wideEnough.matches, wideEnough,
  };
}(window));
