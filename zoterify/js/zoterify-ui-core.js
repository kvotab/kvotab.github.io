/* ==========================================================================
   ZOTERIFY.HTML, THE PAGE: WHAT EVERY PART OF IT USES

   The page is the zoterify-ui files, loaded in this order (zoterify.html):

     zoterify-ui-core     the state, the settings kept for the next visit, the
                          status line, and where each reference stands
     zoterify-ui-cards    how an item, an entry and a reference to decide are
                          drawn, and the search of the library in a card
     zoterify-ui-review   To review: the groups, the keys, the decisions made
                          and taken back
     zoterify-ui-views    Document, Resolved, All citations, Reference list
     zoterify-ui-files    opening the two files, reading them again, the
                          start of a visit
     zoterify-ui-run      the analysis, and the decisions kept from before
     zoterify-ui-save     the document saved, its comments, the exports
     zoterify-ui-topics   what the (i) panels say
     zoterify-ui          the tabs, the panel's width, and the page started

   Finding citations is zoterify-parse.js, matching them zoterify-match.js,
   the library zoterify-zotero.js, the document zoterify-docx.js, an entry
   made an item zoterify-entry.js, what a decision means zoterify-choices.js
   and what the browser keeps zoterify-keep.js. These files are the page.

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
  const TABS = ['review', 'doc', 'linked', 'all', 'refs', 'help'];
  const LEVEL_NAMES = ['lenient', 'balanced', 'strict'];
  const NAMES_MAX = 50000; // characters of the list of abbreviated names

  const state = {
    doc: null,        // { name, bytes, inventory, handle, stamp }
    db: null,         // { name, bytes, walName, walBytes, sqldb, info, items, walFrames, walNote, walMode, folder, stamp }
    pendingWal: null, // a -wal file opened before its database
    run: null,        // the last analysis (zoterify-ui-run.js says what is in it)
    book: ZFChoices.createBook(), // the decisions
    changed: '',      // what was changed since the analysis, and is not in it
    report: null,     // what the last save did
    lastSaved: null,
    busy: false,      // while a file is opened, an analysis made or a document saved (inTurn)
    tab: 'review',    // the tab in view: a visit starts at the first, where its steps are
    group: '',        // the group shown under To review; '' for all there is to go through
    filters: { linked: { text: '', state: '' }, all: { text: '', state: '' } },
    drawn: new Set(), // the tabs that show things as they are now
    settings: {
      author: 'Zoterify', track: true, keepTracking: true, recodeOther: true, recodeZotero: false, comment: true, summary: true,
      names: '', boldNames: true, keep: true,
      v: 2, level: 1, yearTolerance: 1, sideWidth: null, sections: {},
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
  const AUTHOR = { prop: 'value', read: (v) => v.trim().slice(0, 80) || 'Zoterify', valid: (v) => typeof v === 'string' && !!v.trim() };
  const NAMES = { prop: 'value', read: (v) => v.slice(0, NAMES_MAX), valid: (v) => typeof v === 'string' };
  // The comment options were off by default before version 2 of these
  // settings: an "off" stored then was the old default, not a choice.
  const CHECK_SINCE_V2 = Object.assign({}, CHECK, { since: 2 });
  const CONTROLS = [
    ['author', 'zfAuthor', AUTHOR], ['track', 'zfTrack', CHECK], ['keepTracking', 'zfKeepTracking', CHECK],
    ['recodeOther', 'zfRecodeOther', CHECK], ['recodeZotero', 'zfRecodeZotero', CHECK],
    ['comment', 'zfComment', CHECK_SINCE_V2], ['summary', 'zfSummaryComment', CHECK_SINCE_V2],
    ['names', 'zfNames', NAMES], ['boldNames', 'zfBoldNames', CHECK], ['keep', 'zfKeep', CHECK],
    ['level', 'zfLevel', STEP], ['yearTolerance', 'zfYearTolerance', STEP],
  ];

  function saveSettings() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state.settings)); } catch (e) { /* storage unavailable */ }
  }

  function loadSettings() {
    try {
      const s = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (!s || typeof s !== 'object') return;
      const t = state.settings;
      for (const [key, , kind] of CONTROLS) {
        if ((!kind.since || s.v >= kind.since) && kind.valid(s[key])) t[key] = kind.read(s[key]);
      }
      if (Number.isFinite(s.sideWidth)) t.sideWidth = s.sideWidth;
      if (s.sections && typeof s.sections === 'object') t.sections = s.sections;
    } catch (e) { /* a corrupt entry: start fresh */ }
  }

  function writeControls() {
    for (const [key, id, kind] of CONTROLS) $(id)[kind.prop] = state.settings[key];
    greyAuthor();
    renderNames();
  }

  function readControls() {
    for (const [key, id, kind] of CONTROLS) state.settings[key] = kind.read($(id)[kind.prop]);
    greyAuthor();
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
    KvotInfo.refresh();
    if (!what || !state.run) return;
    state.changed = what;
    updateButtons();
    setStatus(`Press Analyse again to use the changed ${what}. Your decisions are kept.`, 'warn');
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

  function addListedNames() {
    const lines = namesNotListed().map(ZFParse.nameLine);
    if (!lines.length) return;
    const box = $('zfNames');
    const before = box.value.replace(/\s+$/u, '');
    box.value = `${before}${before ? '\n' : ''}${lines.join('\n')}\n`;
    settingChanged('list');
    renderNames();
    renderNamesToAdd();
    setStatus(`${plural(lines.length, 'name')} added from the reference list. Press Analyse again to use ${lines.length === 1 ? 'it' : 'them'}.`, 'warn');
  }

  /* ---------------------------------------------------------------------
     Status, progress, small helpers
     --------------------------------------------------------------------- */
  function setStatus(text, tone) {
    const el = $('zfStatus');
    el.textContent = text;
    el.className = `zf-status${tone ? ` ${tone}` : ''}`;
  }

  function setProgress(fraction) {
    const track = $('zfProgressTrack');
    if (fraction === null) { track.hidden = true; return; }
    track.hidden = false;
    $('zfProgress').style.width = `${Math.round(Math.max(0, Math.min(1, fraction)) * 100)}%`;
  }

  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

  /** One thing at a time: a file opened, an analysis and a save each wait
      for those begun before them, so that no file is changed for another in
      the middle of what is made of it. */
  let turn = Promise.resolve();
  function inTurn(work) {
    const done = turn.then(async () => {
      state.busy = true;
      updateButtons();
      try { return await work(); } finally { state.busy = false; updateButtons(); }
    });
    turn = done.catch(() => {});
    return done;
  }

  const plural = (n, one, many) => `${n.toLocaleString('en')} ${n === 1 ? one : (many || `${one}s`)}`;
  const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
  const pct = (x) => `${Math.round(x * 100)}%`;

  /** The document's name without .docx or .docm, for the files saved from it. */
  const fileStem = () => state.doc.name.replace(/\.(docx|docm)$/i, '');

  /** The buttons: what can be pressed, and the one to press next in the page's colour. */
  function updateButtons() {
    const [analyse, save, menu] = ['zfAnalyse', 'zfSave', 'zfExport'].map($);
    const ready = !!(state.doc && state.db && state.db.sqldb);
    analyse.disabled = state.busy || !ready;
    save.disabled = state.busy || !state.run;
    menu.disabled = state.busy || !state.run;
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
    'zf:namesChanged': () => { settingChanged('list'); renderNamesToAdd(); },
    'zf:addNames': () => addListedNames(),
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    $, esc, TABS, LEVEL_NAMES, NAMES_MAX, state, saveSettings, loadSettings, writeControls, readControls, recodeOptions,
    TARGET, renderNamesToAdd, setStatus, setProgress, tick, inTurn, plural, clip, pct, fileStem, updateButtons,
    STATUS, RESOLVED, TO_DECIDE, stand, workOf, worksInOrder, counts,
  });
}(ZFUi));
