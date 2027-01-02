/* ==========================================================================
   ZOTERIFY.HTML, THE PAGE: WHAT EVERY PART OF IT USES

   The page is the zoterify-ui files, loaded in this order (zoterify.html):

     zoterify-ui-core     the state, the settings kept for the next visit, the
                          status line, the keyboard handed on, and where each
                          reference stands
     zoterify-ui-out      files and text handed over to the user
     zoterify-ui-cards    how an item, an entry and a reference to decide are
                          drawn, and the search of the library in a card
     zoterify-ui-review   To review: the groups, the keys, the decisions made
                          and taken back
     zoterify-ui-views    Document, Resolved, All citations, Reference list
     zoterify-ui-files    opening the two files, reading them again, the
                          start of a visit
     zoterify-ui-kept     what the browser keeps, and the decisions as a file
     zoterify-ui-run      the analysis, and the decisions kept from before
     zoterify-ui-save     the document written, checked and saved, with its
                          comments, and Saved, which says what came of it
     zoterify-ui-export   the Export menu: tables, the report, what is missing
     zoterify-ui-topics   what the (i) panels say
     zoterify-ui          the tabs, the keys that work everywhere, the panel's
                          width, and the page started

   What a file is, is zoterify-file.js; finding citations zoterify-parse.js
   and, for numbers, zoterify-numbers.js; matching them zoterify-match.js;
   the library zoterify-zotero.js; the document zoterify-docx.js, and what
   was saved of it looked over zoterify-check.js; an entry made an item
   zoterify-entry.js; what a decision means zoterify-choices.js; and what
   the browser keeps zoterify-keep.js. These files are the page.

   A decision is made for a reference -- "Smith & Jones 2020" -- and holds
   for every place the document cites it (the parser's ref.key). Such a
   reference is a "work" here: state.run.works has one for each key, with
   the places it is cited (indexes into run.parsed.refs) and what the
   matcher made of it.

   One global, ZFUi, which these files share and nothing else reads. Each
   file is one function, given ZFUi as `ui`:

     - what it uses of the files before it, it takes from ui by name at its top;
     - what the files after it use of it, it gives ui at its end;
     - what it uses of a file after it, it reads as ui.name where it is used --
       never while the files load, when that name is not there yet;
     - what changes and is read by more than one file is a field of `state`;
     - its own data-on-* actions it registers itself.

   zoterify/tests/test-ui-files.js checks that the files keep to this.
   ========================================================================== */
const ZFUi = {};
(function (ui) {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const esc = (s) => kvotEscapeHtml(s);
  const STORAGE_KEY = 'kvot-zf-v2';
  const TABS = ['review', 'doc', 'linked', 'all', 'refs', 'saved', 'help'];
  const LEVEL_NAMES = ['lenient', 'balanced', 'strict'];
  const NAMES_MAX = 50000; // characters of the list of abbreviated names

  const state = {
    doc: null,        // { name, bytes, inventory, handle, stamp, changed, example }
    db: null,         // { name, bytes, walName, walBytes, sqldb, info, items, walFrames, walNote, walMode, folder, stamp }
    pendingWal: null, // a -wal file opened before its database
    run: null,        // the last analysis (zoterify-ui-run.js says what is in it)
    book: ZFChoices.createBook(), // the decisions
    changed: '',      // what was changed since the analysis, and is not in it
    bookOf: null,     // the document they are about: { name, example }
    waiting: null,    // decisions opened from a file before the analysis: { entries, from }
    unkept: new Set(), // the documents with decisions that are nowhere but in this window: not kept by the browser, and nothing saved since
    remembered: {},   // the files of the last visit the browser has handles to: { library, document }
    saved: null,      // the document written last, and what came of it (zoterify-ui-save.js)
    busy: false,      // while a file is opened, an analysis made or a document saved (inTurn)
    tab: 'review',    // the tab in view: a visit starts at the first, where its steps are
    group: '',        // the group shown under To review; '' for all there is to go through
    filters: { linked: { text: '', state: '' }, all: { text: '', state: '', work: '' } }, // work: the key of the one whose places alone are shown
    sort: { linked: { by: '', down: false }, all: { by: '', down: false } }, // the tables' order: '' is the document's
    drawn: new Set(), // the tabs that show things as they are now
    settings: {
      author: 'Zoterify', track: true, keepTracking: true, recodeOther: true, recodeZotero: false, comment: true, summary: true,
      names: '', boldNames: true, keep: true, numbers: 'auto',
      // the name of the library an item in several is taken from; the sections folded or unfolded by hand
      prefer: '', v: 3, level: 1, yearTolerance: 1, sideWidth: null, sections: {},
    },
  };

  /* ---------------------------------------------------------------------
     Settings, remembered in this browser

     Those with a control: the key in state.settings (which holds the
     defaults), the control, and its kind -- the property that holds its
     value, how that value is read, and which stored values are taken:
     those the control could have given.
     --------------------------------------------------------------------- */
  const CHECK = { prop: 'checked', read: (v) => v, valid: (v) => typeof v === 'boolean' };
  const STEP = { prop: 'value', read: Number, valid: (v) => [0, 1, 2].includes(v) }; // a slider of three steps
  const AUTHOR = { prop: 'value', read: (v) => cut(v.trim(), 80) || 'Zoterify', valid: (v) => typeof v === 'string' && !!v.trim() };
  const NAMES = { prop: 'value', read: (v) => cut(v, NAMES_MAX), valid: (v) => typeof v === 'string' };
  const NUMBERS = { prop: 'value', read: (v) => v, valid: (v) => ['auto', 'square', 'raised', 'round', 'none'].includes(v) };
  // The comment options were off by default before version 2 of these
  // settings: an "off" stored then was the old default, not a choice.
  const CHECK_SINCE_V2 = Object.assign({}, CHECK, { since: 2 });
  const CONTROLS = [
    ['author', 'zfAuthor', AUTHOR], ['track', 'zfTrack', CHECK], ['keepTracking', 'zfKeepTracking', CHECK],
    ['recodeOther', 'zfRecodeOther', CHECK], ['recodeZotero', 'zfRecodeZotero', CHECK],
    ['comment', 'zfComment', CHECK_SINCE_V2], ['summary', 'zfSummaryComment', CHECK_SINCE_V2],
    ['names', 'zfNames', NAMES], ['boldNames', 'zfBoldNames', CHECK], ['keep', 'zfKeep', CHECK],
    ['level', 'zfLevel', STEP], ['yearTolerance', 'zfYearTolerance', STEP], ['numbers', 'zfNumbers', NUMBERS],
  ];
  // The sections of the column that a first visit finds unfolded: what is needed to begin.
  const UNFOLDED = new Set(['sec-doc', 'sec-db', 'sec-match']);

  let refused = ''; // what the browser's storage for settings is, where it does not take them

  function saveSettings() {
    const was = refused;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state.settings)); refused = ''; } catch (e) { refused = e.name === 'QuotaExceededError' ? 'full' : 'closed to this page'; }
    if (refused !== was) ui.renderKept();
  }
  const storageRefused = () => refused;
  /** The setting For the next visit, as a window of this browser saved it last. */
  const keepAsSaved = () => { try { return JSON.parse(localStorage.getItem(STORAGE_KEY)).keep !== false; } catch (e) { return state.settings.keep; } };

  function loadSettings() {
    try {
      const s = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (!s || typeof s !== 'object') return;
      const t = state.settings;
      for (const [key, , kind] of CONTROLS) {
        if ((!kind.since || s.v >= kind.since) && kind.valid(s[key])) t[key] = kind.read(s[key]);
      }
      if (Number.isFinite(s.sideWidth)) t.sideWidth = s.sideWidth;
      if (typeof s.prefer === 'string') t.prefer = s.prefer;
      // Before version 3 every section was written down as it stood, and all but one stood unfolded: then
      // "unfolded" was the page's doing, and only "folded" somebody's.
      if (s.sections && typeof s.sections === 'object') {
        for (const [id, open] of Object.entries(s.sections)) if (typeof open === 'boolean' && (s.v >= 3 || !open)) t.sections[id] = open;
      }
    } catch (e) { /* a corrupt entry: start fresh */ }
  }

  function writeControls() {
    for (const [key, id, kind] of CONTROLS) $(id)[kind.prop] = state.settings[key];
    greyAuthor();
    renderNames();
    renderFolded();
  }

  function readControls() {
    for (const [key, id, kind] of CONTROLS) state.settings[key] = kind.read($(id)[kind.prop]);
    greyAuthor();
    renderFolded();
  }

  /** What each section says of itself while it is folded, beside its title. */
  function renderFolded() {
    const t = state.settings;
    const names = ZFParse.readNameList(t.names).names.length;
    const said = {
      doc: state.doc ? state.doc.name : 'none open',
      db: state.db && state.db.items ? plural(state.db.items.length, 'item') : 'none open',
      match: LEVEL_NAMES[t.level],
      names: names ? plural(names, 'name') : 'none',
      fields: [t.recodeOther ? '' : 'EndNote and Mendeley kept', t.recodeZotero ? 'Zotero matched again' : ''].filter(Boolean).join(', '),
      track: t.track ? `on, by ${t.author}` : 'off',
      comments: { 0: 'none', 1: t.comment ? 'where text is left' : 'a summary', 2: 'on' }[Number(t.comment) + Number(t.summary)],
      keep: !t.keep ? 'nothing kept' : ZFKeep.trouble() ? 'not possible' : state.unkept.size ? 'not all kept' : 'kept',
    };
    for (const [id, text] of Object.entries(said)) document.querySelector(`#sec-${id} .zf-sec-state`).textContent = text;
  }

  /** Nothing carries the author's name when no change is tracked and no comment written. */
  function greyAuthor() {
    const t = state.settings;
    $('zfAuthor').disabled = !t.track && !t.comment && !t.summary;
  }

  const recodeOptions = () => ({
    endnote: state.settings.recodeOther, mendeley: state.settings.recodeOther, zotero: state.settings.recodeZotero,
  });

  /** A control changed: keep it; one the analysis uses (`what`) counts from the next Analyse. */
  function settingChanged(what) {
    readControls();
    saveSettings();
    whenLetGo(KvotInfo.refresh);
    if (!state.run) return;
    if (what) {
      state.changed = what;
      updateButtons();
      setStatus(`Press Analyse again to use the changed ${what}. Your decisions are kept.`, 'warn');
    }
    state.drawn.delete('saved'); // (it says whether the copy is still what one would get)
    whenLetGo(ui.renderTab);
  }

  /* ---------------------------------------------------------------------
     The list of abbreviated names
     --------------------------------------------------------------------- */
  const TARGET = {
    report: (t) => `report number ${t.report}`, designation: (t) => `designation ${t.designation}`,
    key: (t) => `Zotero item ${t.key}`, author: (t) => t.text, words: (t) => `items with the words “${t.text}”`,
  };

  /** How each line of the list is read, under the box, as it is typed. */
  function renderNames() {
    const box = $('zfNamesInfo');
    const read = ZFParse.readNameList($('zfNames').value);
    const rows = read.problems.slice(0, 10).map((p) => `<li class="zf-names-problem">Line ${p.line}: ${esc(p.reason)}.</li>`);
    for (const n of read.names.slice(0, 100)) rows.push(`<li><b>${esc(n.name)}</b> → ${esc(TARGET[n.target.kind](n.target))}</li>`);
    if (read.names.length > 100) rows.push(`<li>and ${read.names.length - 100} more</li>`);
    box.innerHTML = rows.length ? `<ul>${rows.join('')}</ul>` : '';
    box.hidden = !rows.length;
  }

  /** The entries under "References with abbreviated names" in the analysed
      document whose names are not in the list yet, and can be added. */
  function namesNotListed() {
    if (!state.run) return [];
    const have = new Set(ZFParse.readNameList(state.settings.names).names.map((n) => ZFParse.fold(n.name)));
    const entries = state.run.parsed.lists.flatMap((l) => l.entries);
    return entries.filter((e) => e.abbrev && !have.has(ZFParse.fold(e.abbrev)) && ZFParse.nameLine(e));
  }

  function renderNamesToAdd() {
    const box = $('zfNamesAdd');
    const missing = namesNotListed();
    box.hidden = !missing.length;
    box.innerHTML = missing.length
      ? `${esc(`The reference list has ${plural(missing.length, 'abbreviated name')} not in this list: ${clip(missing.map((e) => e.abbrev).join(', '), 140)}.`)}`
        + ` <button type="button" class="zf-btn tiny secondary" data-on-click="zf:addNames">Add ${missing.length === 1 ? 'it' : 'them'}</button>`
      : '';
  }

  /** Lines put in after those of the list. */
  function appendNames(lines) {
    const box = $('zfNames');
    const before = box.value.replace(/\s+$/u, '');
    box.value = `${before}${before ? '\n' : ''}${lines.join('\n')}\n`;
    settingChanged('list');
    renderNames();
    whenLetGo(renderNamesToAdd);
  }

  function addListedNames() {
    const lines = namesNotListed().map(ZFParse.nameLine);
    if (!lines.length) return;
    appendNames(lines);
    setStatus(`${plural(lines.length, 'name')} added from the reference list. Press Analyse again to use ${lines.length === 1 ? 'it' : 'them'}.`, 'warn');
  }

  /* ---------------------------------------------------------------------
     Status, progress, small helpers
     --------------------------------------------------------------------- */
  /** The line under the buttons. `button`, { action, label }: what can be done about it. */
  function setStatus(text, tone, button) {
    const el = $('zfStatus');
    el.textContent = text;
    el.className = `zf-status${tone ? ` ${tone}` : ''}`;
    el.scrollTop = 0;
    if (button) el.insertAdjacentHTML('beforeend', ` <button type="button" class="zf-btn tiny secondary" data-on-click="${esc(button.action)}">${esc(button.label)}</button>`);
  }

  function setProgress(fraction) {
    const track = $('zfProgressTrack');
    track.hidden = fraction === null;
    if (fraction === null) return;
    const done = Math.round(Math.max(0, Math.min(1, fraction)) * 100);
    track.setAttribute('aria-valuenow', String(done));
    $('zfProgress').style.width = `${done}%`;
  }

  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

  /** What draws a part of the page of itself -- as a box is left for the press of a button, a file is found to have changed,
      the browser's storage answers -- waits while something is held down: a button drawn anew under the hand is not pressed.
      And if it draws away what had the keyboard, that is handed on. */
  let held = false;
  const toDraw = new Set();
  const whenLetGo = (draw) => { if (held) toDraw.add(draw); else { draw(); handOn(); } };
  function letGo() {
    held = false;
    setTimeout(() => { const all = [...toDraw]; toDraw.clear(); all.forEach(whenLetGo); }); // (after the press has been told)
  }
  for (const type of ['pointerdown', 'mousedown']) window.addEventListener(type, () => { held = true; }, true); // (a finger's tap has the second alone when the box is left)
  for (const type of ['pointerup', 'mouseup', 'pointercancel']) window.addEventListener(type, letGo, true);

  /** The keyboard, when what had it is gone by its own press, or was shut while the page was at work: it goes to that
      again where it is back, else to the nearest thing to press in what stood around it, and to a card before the rest. */
  const STOPS = 'button:not(.info-btn), a[href], summary, select, input[type="checkbox"], [tabindex]';
  let around = []; // what had the keyboard last, and what that stands in, from the inside out; empty when it was let go of
  let behind = []; // the same for what opened the box that is over the page
  const inView = (e) => e.isConnected && e.getClientRects().length > 0 && !e.disabled;
  function handOn() {
    const now = document.activeElement;
    if (state.busy || (now !== document.body && inView(now))) return;
    if (around.some((e) => e.matches('dialog:not([open])'))) around = behind;
    for (const box of around.filter(inView)) {
      const to = [...box.querySelectorAll('.zf-item[tabindex="0"]'), box, ...box.querySelectorAll(STOPS)].find((e) => e.matches(STOPS) && inView(e));
      if (to) { to.focus({ preventScroll: true }); return; }
    }
  }
  window.addEventListener('mousedown', ({ target }) => { if (!target.closest('dialog') && around.length && !around[0].contains(target)) around = []; }, true);
  window.addEventListener('focusin', ({ target }) => {
    const box = target.closest('dialog');
    if (box && !around.includes(box)) behind = around;
    around = [];
    for (let e = target; e !== document.body && e; e = e.parentElement) around.push(e);
  });
  for (const box of document.querySelectorAll('dialog')) box.addEventListener('close', handOn);

  /** One thing at a time: a file opened, an analysis and a save each wait
      for those begun before them, so that no file is changed for another in
      the middle of what is made of it. */
  let turn = Promise.resolve();
  function inTurn(work) {
    const done = turn.then(async () => {
      state.busy = true;
      updateButtons();
      try { return await work(); } finally { state.busy = false; updateButtons(); handOn(); }
    });
    turn = done.catch(() => {});
    return done;
  }

  const plural = (n, one, many) => `${n.toLocaleString('en')} ${n === 1 ? one : (many || `${one}s`)}`;
  /** The first n characters of a text, without half of one that takes two, as 𝛼 does. */
  function cut(s, n) { return s.slice(0, s.length > n && /[\ud800-\udbff]/u.test(s[n - 1]) ? n - 1 : n); }
  const clip = (s, n) => (s.length > n ? `${cut(s, n - 1)}…` : s);

  /** A citation as it stands in the document: numbers that are raised there, raised. In plain text by the raised figures there are. */
  const RAISED = '⁰¹²³⁴⁵⁶⁷⁸⁹';
  const citeHtml = (group) => (group.style === 'raised' && /\d/u.test(group.text) ? `<sup>${esc(group.text)}</sup>` : esc(group.text)); // (one typed as "³" is raised already)
  const citeText = (group) => (group.style === 'raised' ? group.text.replace(/\d/gu, (d) => RAISED[Number(d)]) : group.text);
  const pct = (x) => `${Math.round(x * 100)}%`;

  /** The page's version, "2026-12-26": the day its files are stamped with where the page names them. */
  const version = () => (/zoterify-ui\.js\?v=(\d{4})(\d\d)(\d\d)/u.exec([...document.scripts].map((s) => s.src).join(' ')) || []).slice(1).join('-');

  /** The document's name without .docx or .docm, for the files saved from it. */
  const fileStem = () => state.doc.name.replace(/\.(docx|docm)$/i, '');

  /** The buttons: what can be pressed, and the one to press next in the page's colour. */
  function updateButtons() {
    const [analyse, save, menu] = ['zfAnalyse', 'zfSave', 'zfExport'].map($);
    const ready = !!(state.doc && state.db && state.db.sqldb);
    analyse.disabled = state.busy || !ready;
    save.disabled = state.busy || !state.run;
    menu.disabled = state.busy || !state.run;
    if (!state.run) ui.closeMenu(); // (all that it offers is of the analysis)
    analyse.textContent = state.run ? 'Analyse again' : 'Analyse';
    analyse.classList.toggle('secondary', !!state.run && !state.changed);
    save.classList.toggle('secondary', !state.run || !!state.changed || !state.run.works.size);
  }

  /* ---------------------------------------------------------------------
     Where a reference stands
     --------------------------------------------------------------------- */
  // The words for each state, and its tone.
  const STATUS = {
    matched: ['matched', 'ok'], chosen: ['chosen', 'ok'], picked: ['picked by hand', 'ok'],
    ambiguous: ['choose', 'amb'], year: ['year differs', 'sug'], possible: ['possible', 'sug'],
    none: ['not found', 'none'], dismissed: ['none of those', 'none'], unlinked: ['unlinked', 'none'],
    left: ['left as text', 'stays'],
  };
  // The ways in which numbers cite.
  const NUMBER_STYLES = { square: '[3] in square brackets', raised: 'raised numbers', round: '(3) in round brackets' };
  const RESOLVED = new Set(['matched', 'chosen', 'picked']);
  const TO_DECIDE = new Set(['ambiguous', 'year', 'possible']);

  /** A work's state after the decisions: { status, item, lost, again }. */
  const stand = (work) => ZFChoices.settle(work.result, state.book.of(work.key), state.run.byUri);
  const workOf = (i) => state.run.works.get(state.run.parsed.refs[i].key);
  const worksInOrder = () => [...state.run.works.values()];

  /** By references (each once) and by citations, how far the document has come. */
  function counts() {
    const n = { resolved: 0, review: 0, missing: 0, left: 0, citations: 0, converted: 0 };
    const linked = new Set();
    for (const w of worksInOrder()) {
      const s = stand(w).status;
      if (RESOLVED.has(s)) { n.resolved++; linked.add(w.key); } else if (TO_DECIDE.has(s)) n.review++;
      else if (s === 'left') n.left++;
      else n.missing++;
    }
    for (const g of state.run.parsed.groups) {
      n.citations++;
      if (!g.problem && g.refs.every((r) => linked.has(r.key))) n.converted++;
    }
    return n;
  }

  registerActions({
    'zf:optionChanged': () => settingChanged('setting'),
    'zf:trackChanged': () => settingChanged(null),
    'zf:namesTyped': () => { renderNames(); KvotInfo.refresh(); },
    'zf:namesChanged': () => { settingChanged('list'); whenLetGo(renderNamesToAdd); },
    'zf:addNames': () => addListedNames(),
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    $, esc, TABS, LEVEL_NAMES, NAMES_MAX, UNFOLDED, state, saveSettings, storageRefused, keepAsSaved, loadSettings, writeControls, readControls,
    renderFolded, settingChanged, recodeOptions,
    TARGET, renderNamesToAdd, appendNames, setStatus, setProgress, tick, whenLetGo, handOn, inTurn, plural, cut, clip, pct, citeHtml, citeText, version, fileStem, updateButtons,
    STATUS, NUMBER_STYLES, RESOLVED, TO_DECIDE, stand, workOf, worksInOrder, counts,
  });
}(ZFUi));
