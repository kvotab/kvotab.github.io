/* ==========================================================================
   FACSIMILE.HTML: THE MODEL TEXT'S EDITING AIDS

   The numbers beside the lines, the sections to go to, Find and Replace,
   lines commented out and given back, the keys the page answers to, and the
   texts that Open and Reset replaced, put aside.

   What Find, Replace and the commenting do to a text is rtm-edit.js's, which
   has no page in it and which rtm.html's editor uses too; the edit it answers
   with is made here, in the text box, so that undo takes it back.
   ========================================================================== */
/* global registerActions, RtmEdit, FACSIMILE_DEFAULT_MODEL */
(function (ui) {
  'use strict';

  const { $, esc, state, on } = ui;
  const text = () => $('facModelText');

  /** Where each line of a text begins. */
  function lineStarts(s) {
    const starts = [0];
    for (let i = s.indexOf('\n'); i >= 0; i = s.indexOf('\n', i + 1)) starts.push(i + 1);
    return starts;
  }
  /** The line a character is on, counted from 0. */
  function lineOf(starts, pos) {
    let lo = 0, hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= pos) lo = mid; else hi = mid - 1;
    }
    return lo;
  }

  /* ---------------------------------------------------------------------
     The numbers beside the lines
     --------------------------------------------------------------------- */
  /*
    A column of its own beside the text, one number a line, moved up as far as
    the text is scrolled. The line the compiler refuses is marked, unless it
    is the one being written. Drawn again only when the count or the mark
    changes.
  */
  let drawn = '';
  function renderLineNumbers() {
    const inner = $('facLineNos').firstElementChild;
    if (!state.view.lines) return;
    const ta = text();
    let n = 1;
    for (let i = ta.value.indexOf('\n'); i >= 0; i = ta.value.indexOf('\n', i + 1)) n += 1;
    const bad = ta.classList.contains('error') && state.compileError ? state.compileError.line : 0;
    if (`${n}|${bad}` !== drawn) {
      drawn = `${n}|${bad}`;
      inner.innerHTML = Array.from({ length: n }, (_, i) => (i + 1 === bad ? `<span class="error">${bad}</span>` : String(i + 1))).join('\n');
    }
    inner.style.transform = `translateY(${-ta.scrollTop}px)`;
  }
  function applyLineNumbers() {
    $('facLines').checked = state.view.lines;
    $('facCodeBox').classList.toggle('no-lines', !state.view.lines);
    renderLineNumbers();
  }

  /* ---------------------------------------------------------------------
     The sections to go to
     --------------------------------------------------------------------- */
  /*
    The list says which section the cursor is in, in an entry of its own that
    is not among those to choose. The one it names can then be chosen as well:
    its heading may be far from the cursor, or the text scrolled away from
    both, and a browser says nothing of a choice that is made already.
  */
  let sections = [];       // [{ line, name }] of the text as it was last read, lines counted from 1; the first is the text's top
  function readSections() {
    sections = [];
    text().value.split('\n').forEach((raw, i) => {
      if (raw.includes('<') && ui.sectionName(raw)) sections.push({ line: i + 1, name: raw.replace(/^\s*<|>\s*$/g, '').trim() });
    });
    if (!sections.length || sections[0].line > 1) sections.unshift({ line: 1, name: 'top of the text' });
    const pick = $('facSection');
    const html = `<option value="" disabled hidden></option>${sections.map((s, k) => `<option value="${k}">${esc(s.name)}</option>`).join('')}`;
    if (pick.dataset.html !== html) { pick.innerHTML = html; pick.dataset.html = html; }
    sectionNow();
  }
  function sectionNow() {
    const ta = text();
    const line = lineOf(lineStarts(ta.value), ta.selectionStart) + 1;
    let at = 0;
    while (at + 1 < sections.length && sections[at + 1].line <= line) at += 1;
    const pick = $('facSection');
    pick.options[0].textContent = sections[at].name;
    pick.selectedIndex = 0;
  }

  /* ---------------------------------------------------------------------
     An edit made as if typed
     --------------------------------------------------------------------- */
  /*
    TWO WAYS, AND ONE STEP BACK EITHER WAY. An edit of a few lines is typed
    by the browser's own insertText (delete, where nothing is put in): one
    step of its undo. The browser is slow at typing many lines -- the time
    grows with the square of them (RtmEdit.TYPED_BREAKS) -- and Replace all
    reaches from the first place to the last, so that is set by the page,
    which keeps the way back itself (RtmEdit.history): Ctrl+Z in the text,
    with the text as the edit left it, takes it back, and Ctrl+Shift+Z or
    Ctrl+Y does it again (ownStep). What was typed before such an edit the
    browser's undo no longer reaches; the Help says so.

    Either way the text box gets an input event, at which the page reads the
    text again as after any typing.
  */
  const own = RtmEdit.history();

  /** Set by the page, the cursor at the end of it or where `sel` has it by the time the page is told. */
  function setOver(from, to, insert, sel = null) {
    const ta = text();
    ta.setRangeText(insert, from, to, 'end');
    if (sel) ta.setSelectionRange(...sel);
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  }

  /** Characters from to to replaced by `insert`, the keyboard left where it was. `label` is what the edit is called when it is taken back. */
  function typeOver(from, to, insert, label = '') {
    const ta = text();
    if (!label && RtmEdit.breaksIn(insert, RtmEdit.TYPED_BREAKS) <= RtmEdit.TYPED_BREAKS) {
      const was = document.activeElement;
      ta.focus({ preventScroll: true });
      ta.setSelectionRange(from, to);
      const typed = insert === '' ? from === to || document.execCommand('delete') : document.execCommand('insertText', false, insert);
      if (was && was !== ta && was.focus) was.focus({ preventScroll: true });
      if (typed) return;
    }
    own.did(ta.value, from, to, insert, { label: label || 'The edit', sel: [ta.selectionStart, ta.selectionEnd] });
    setOver(from, to, insert);
  }

  /** The page's own step back, or again, for the text as it stands: whether there was one. Any other is the browser's. */
  function ownStep(back) {
    const ta = text();
    const e = back ? own.undoFor(ta.value) : own.redoFor(ta.value);
    if (!e) return false;
    state.textNote = back ? `${e.tag.label} was taken back. Redo in the model text does it again.` : `${e.tag.label} was done again.`;
    setOver(e.from, e.to, e.insert, back ? e.tag.sel : [e.from, e.from]);
    inSight(ta.selectionStart, ta.selectionEnd);
    return true;
  }

  /* ---------------------------------------------------------------------
     Find and Replace
     --------------------------------------------------------------------- */
  /*
    THE BAR OVER THE TEXT. What is typed in it is looked for at once, and every
    match is marked on the copy under the text (the CSS Custom Highlight API),
    which is drawn for it while the bar is open, coloured or not. The match the
    search stands at is marked more strongly and selected in the text, so that
    closing the bar leaves the cursor on it.

    The search starts at the cursor and stays there while more is typed: H,
    H2, H2O go to the first of each from where it began. A text that changes
    under the bar is looked through again, and the search then stands at a
    match only if the selection is one.
  */
  const MARK = 'fac-find', MARK_AT = 'fac-find-at';
  const find = {
    ranges: [], total: 0,   // the matches marked and stepped through, and how many there are in all
    at: -1,                 // which of them the search stands at
    anchor: 0,              // where in the text it began
    note: '', noteText: '', // what the bar says after Replace all, and the text it says it of
  };
  const options = () => ({ matchCase: !!set.matchCase, wholeWord: !!set.wholeWord });
  const set = { matchCase: false, wholeWord: false };

  /**
   * Characters of the text as a range over the copy under it; null where the
   * copy has no such line. A static one: the marks are made anew after every
   * change, and a Range, which the browser keeps right as the page changes, it
   * goes through again for every line the copy is given -- Safari for minutes,
   * at a Replace all of six thousand places.
   */
  function copyRange(starts, from, to) {
    const line = lineOf(starts, from);
    const el = $('facHighlight').firstElementChild.children[line];
    if (!el) return null;
    const a = from - starts[line], b = to - starts[line];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let pos = 0, first = null;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const end = pos + node.data.length;
      if (!first && a < end) first = { startContainer: node, startOffset: a - pos };
      if (first && b <= end) return new StaticRange({ ...first, endContainer: node, endOffset: b - pos });
      pos = end;
    }
    return null;
  }

  function mark() {
    if (typeof Highlight !== 'function' || !window.CSS || !CSS.highlights) return;
    const all = new Highlight(), here = new Highlight();
    if (state.findOpen && find.ranges.length) {
      const starts = lineStarts(text().value);
      find.ranges.forEach(([a, b], i) => {
        const r = copyRange(starts, a, b);
        if (r) (i === find.at ? here : all).add(r);
      });
    }
    here.priority = 1;
    if (all.size) CSS.highlights.set(MARK, all); else CSS.highlights.delete(MARK);
    if (here.size) CSS.highlights.set(MARK_AT, here); else CSS.highlights.delete(MARK_AT);
  }

  /** What the bar says of the search: 3 of 17, 17 found, None; its buttons are grey with nothing found. */
  function say() {
    const what = $('facFindWhat').value;
    const n = find.total;
    if (find.note && find.noteText !== text().value) find.note = '';
    let said = '';
    if (find.note) said = find.note;
    else if (what && !n) said = 'None';
    else if (what) {
      said = find.at >= 0 ? `${(find.at + 1).toLocaleString()} of ${n.toLocaleString()}` : `${n.toLocaleString()} found`;
      if (n > find.ranges.length) said += `, the first ${find.ranges.length.toLocaleString()} marked`;
    }
    $('facFindCount').textContent = said;
    $('facFindWhat').classList.toggle('none', !!what && !n && !find.note);
    for (const id of ['facFindPrev', 'facFindNext', 'facFindReplace', 'facFindAll']) $(id).disabled = !n;
  }

  /** Characters of the text brought into sight, the box moved no further than it takes. */
  function inSight(from, to) {
    const ta = text();
    const css = getComputedStyle(ta);
    const starts = lineStarts(ta.value);
    const high = parseFloat(css.lineHeight) || 17;
    const top = (parseFloat(css.paddingTop) || 0) + lineOf(starts, from) * high;
    if (top < ta.scrollTop + 4 || top + high > ta.scrollTop + ta.clientHeight - 4) ta.scrollTop = Math.max(0, top - ta.clientHeight / 3);
    // Sideways by where the copy has it, which is the text to the pixel.
    const pre = $('facHighlight');
    const at = copyRange(starts, from, to);
    if (at) {
      const r = document.createRange();
      r.setStart(at.startContainer, at.startOffset);
      r.setEnd(at.endContainer, at.endOffset);
      const x = pre.getBoundingClientRect().left - pre.scrollLeft;
      const { left, right } = r.getBoundingClientRect();
      if (left - x < ta.scrollLeft + 12 || right - x > ta.scrollLeft + ta.clientWidth - 12) {
        ta.scrollLeft = right - x < ta.clientWidth - 40 ? 0 : Math.max(0, left - x - ta.clientWidth / 3);
      }
    }
    pre.scrollTop = ta.scrollTop;
    pre.scrollLeft = ta.scrollLeft;
  }
  function show() {
    text().setSelectionRange(...find.ranges[find.at]);
    inSight(...find.ranges[find.at]);
    sectionNow();
  }

  /**
   * The text looked through for what the bar holds. With `seek` the search
   * goes to the first match from where it began, round the end of the text;
   * without, it stands at a match only where the selection is one.
   */
  function look(seek) {
    const ta = text();
    const res = RtmEdit.findAll(ta.value, $('facFindWhat').value, options());
    find.ranges = res.ranges;
    find.total = res.total;
    if (seek) {
      find.at = res.ranges.length ? Math.max(res.ranges.findIndex((r) => r[0] >= find.anchor), 0) : -1;
      if (find.at >= 0) show();
    } else find.at = res.ranges.findIndex((r) => r[0] === ta.selectionStart && r[1] === ta.selectionEnd);
    say();
    mark();
  }

  /** To the next match (by 1) or the one before (by -1), round the ends of the text; from the cursor where the search stands at none. */
  function step(by) {
    const n = find.ranges.length;
    if (!n) return;
    const ta = text();
    // The cursor moved off the match since: the step is from where it is.
    const cur = find.ranges[find.at];
    if (cur && (ta.selectionStart !== cur[0] || ta.selectionEnd !== cur[1])) find.at = -1;
    if (find.at >= 0) find.at = (find.at + by + n) % n;
    else if (by > 0) find.at = Math.max(find.ranges.findIndex((r) => r[0] >= ta.selectionEnd), 0);
    else {
      let before = -1;
      while (before + 1 < n && find.ranges[before + 1][1] <= ta.selectionStart) before += 1;
      find.at = before < 0 ? n - 1 : before;
    }
    find.anchor = find.ranges[find.at][0];
    find.note = '';
    show();
    say();
    mark();
  }

  /** The bar shown, looking for what is selected in the text where the keyboard is there; the keyboard in its box. */
  function openFind() {
    const ta = text();
    const box = $('facFindWhat');
    const picked = document.activeElement === ta ? ta.value.slice(ta.selectionStart, ta.selectionEnd) : '';
    if (picked && !picked.includes('\n') && picked.length <= 200) box.value = picked;
    find.anchor = ta.selectionStart;
    find.note = '';
    if (!state.findOpen) {
      state.findOpen = true;
      $('facFind').hidden = false;
      $('facFindToggle').setAttribute('aria-expanded', 'true');
      $('facFindCase').checked = set.matchCase;
      $('facFindWord').checked = set.wholeWord;
      ui.applySyntaxMode();
    }
    look(true);
    box.focus({ preventScroll: true });
    box.select();
  }

  /**
   * The bar put away and its marks with it. The keyboard goes to the text, at
   * the match, where it was in the bar -- or `back` says that it is to: Safari
   * takes it out of the bar at a press on one of its buttons.
   */
  function closeFind(back = false) {
    if (!state.findOpen) return;
    const within = back || $('facFind').contains(document.activeElement);
    state.findOpen = false;
    $('facFind').hidden = true;
    $('facFindToggle').setAttribute('aria-expanded', 'false');
    mark();
    ui.applySyntaxMode();
    if (within) text().focus({ preventScroll: true });
  }

  /** The match the search stands at replaced, and on to the next; where it stands at none, to the next first. */
  function replaceOne() {
    const ta = text();
    const cur = find.ranges[find.at];
    if (!cur || ta.selectionStart !== cur[0] || ta.selectionEnd !== cur[1]) { step(1); return; }
    const by = $('facFindBy').value;
    typeOver(cur[0], cur[1], by);
    // On from the end of what was put in, so that it is not itself looked through.
    ta.setSelectionRange(cur[0] + by.length, cur[0] + by.length);
    if (find.ranges.length) step(1); else { say(); mark(); }
  }

  /** Every match replaced, as one edit; the bar and the status line say how many. */
  function replaceAll() {
    const ta = text();
    const what = $('facFindWhat').value, by = $('facFindBy').value;
    const edit = RtmEdit.replaceAllEdit(ta.value, RtmEdit.findAll(ta.value, what, { ...options(), most: Infinity }).ranges, by);
    const n = edit.count.toLocaleString();
    state.textNote = `Replace all: “${what}” ${by ? `is “${by}”` : 'was taken out'} at ${n} place${edit.count === 1 ? '' : 's'}. Undo in the model text takes it back.`;
    typeOver(edit.from, edit.to, edit.insert, 'Replace all');
    find.note = `${n} replaced`;
    find.noteText = ta.value;
    say();
  }

  /* ---------------------------------------------------------------------
     Lines commented out, and given back
     --------------------------------------------------------------------- */
  function commentLines() {
    const ta = text();
    const edit = RtmEdit.commentEdit(ta.value, ta.selectionStart, ta.selectionEnd);
    if (!edit) return;
    typeOver(edit.from, edit.to, edit.insert);
    ta.setSelectionRange(edit.selStart, edit.selEnd);
  }

  /* ---------------------------------------------------------------------
     Texts put aside
     --------------------------------------------------------------------- */
  /*
    Open and Reset replace the model text, and what the page sets the
    browser's undo does not take back. So the text that goes is put aside, if
    it is more than a scenario as it comes: with a model edited, or settings
    of one's own. The last few are kept between visits under a key of their
    own, and a list in the panel brings one back -- the text there then being
    put aside in turn. Reset puts the solver's settings back as well, and a
    text it replaced comes back with its own. Forget takes them all out of the
    browser at once; until the page is left, or another text is put aside,
    they can be had back.
  */
  const ASIDE_KEY = 'kvot-facsimile-aside-v1';
  const ASIDE_MOST = 5;
  let aside = [];          // [{ text, title, at, source, basedOn, solver }], the latest first
  let forgotten = [];      // those Forget took away, while they can still be had back

  function loadAside() {
    try {
      const kept = JSON.parse(localStorage.getItem(ASIDE_KEY) || '[]');
      aside = kept.filter((x) => x && typeof x.text === 'string' && typeof x.title === 'string' && Number.isFinite(x.at));
    } catch (e) { aside = []; }
  }
  /** As many as the browser will keep, the oldest let go first; all of them for this visit. */
  function saveAside() {
    for (let n = aside.length; n >= 0; n--) {
      try {
        if (n) localStorage.setItem(ASIDE_KEY, JSON.stringify(aside.slice(0, n))); else localStorage.removeItem(ASIDE_KEY);
        return;
      } catch (e) { /* more than the browser keeps: one fewer */ }
    }
  }
  const worthKeeping = () => !!state.text.trim() && state.text !== FACSIMILE_DEFAULT_MODEL && (ui.bodyEdited(state.text) || !state.presetId);

  /** The text there now put aside before another replaces it, and what the status line says of that. */
  function putAside(withSolver) {
    if (!worthKeeping()) return;
    const title = ui.nameNow();
    const now = { text: state.text, title, at: Date.now(), source: state.source, basedOn: state.basedOn, solver: withSolver ? { ...state.solver } : null };
    aside = [now, ...aside.filter((x) => x.text !== now.text)].slice(0, ASIDE_MOST);
    forgotten = [];
    saveAside();
    renderAside();
    state.textNote = `The text there was, “${title}”, was put aside: Model file in the panel brings it back.`;
  }

  /** When it was: the time today, the day and the time before. */
  function when(at) {
    const d = new Date(at), now = new Date();
    const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    if (d.toDateString() === now.toDateString()) return `today ${time}`;
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return `${day} ${time}`;
  }
  function renderAside() {
    $('facAsideGone').hidden = !forgotten.length;
    $('facAsideGone').firstElementChild.textContent = forgotten.length === 1 ? 'The earlier text is forgotten.' : `The ${forgotten.length} earlier texts are forgotten.`;
    $('facAsideWrap').hidden = !aside.length;
    $('facAside').innerHTML = `<option value="">an earlier text…</option>${aside.map((x, i) => `<option value="${i}">${esc(`${x.title}, ${when(x.at)}`)}</option>`).join('')}`;
  }

  /**
   * All of them out of the browser, with what the tabs were set to for them;
   * or the texts back. The keyboard goes to what took the pressed button's place.
   */
  function forgetAside() {
    forgotten = aside;
    aside = [];
    saveAside();
    ui.forgetNames();
    renderAside();
    $('facAsideUndo').focus();
  }
  function undoForget() {
    aside = forgotten;
    forgotten = [];
    saveAside();
    renderAside();
    $('facAside').focus();
  }

  function bringBack(i) {
    const entry = aside[i];
    if (!entry) return;
    aside.splice(i, 1);
    putAside(!!entry.solver);
    saveAside();
    renderAside();
    if (entry.solver) { Object.assign(state.solver, entry.solver); ui.writeSolverControls(); }
    state.source = entry.source || '';
    state.basedOn = entry.basedOn || state.basedOn;
    state.textNote = `“${entry.title}” is back.`;
    ui.setModelText(entry.text);
    if (state.running) ui.scheduleCompile(); else ui.compile({ reveal: true });
  }

  /* ---------------------------------------------------------------------
     The keys
     --------------------------------------------------------------------- */
  /*
    Ctrl, or the Command key of a Mac, with Enter runs the model from wherever
    the keyboard is, and with S saves its text; with F, where the keyboard is
    in the model text, or on the Model tab in no field, opens Find -- in
    Find's own box the browser's Find is let through, so that it is never out
    of reach; with / comments lines out. F3 steps Find; Esc closes it from the
    text; and /, on the Help tab with the keyboard in no field, goes to the
    Help's search. With Z, in the text, it is the page's own step back where
    there is one (ownStep). AltGr, which a keyboard reports as Ctrl with Alt,
    is none of these.
  */
  const inField = (el) => !!el && (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable
    || (el.tagName === 'INPUT' && !['checkbox', 'radio', 'button', 'range', 'file'].includes(el.type)));

  function onKey(ev) {
    if (ev.defaultPrevented || ev.isComposing) return;
    const mod = (ev.ctrlKey || ev.metaKey) && !ev.altKey;
    const at = document.activeElement;
    const inText = at === text();
    const inBar = $('facFind').contains(at);
    const key = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
    if (mod && key === 'Enter') {
      ev.preventDefault();
      // As a press on Run, and so not while Run is grey.
      if (!$('facRun').disabled) ui.run();
    } else if (mod && !ev.shiftKey && key === 's') {
      ev.preventDefault();
      ui.saveFile();
    } else if (mod && !ev.shiftKey && key === 'f') {
      if (at === $('facFindWhat')) return;
      if (inText || inBar || (!$('pane-model').hidden && !inField(at))) { ev.preventDefault(); openFind(); }
    } else if (mod && inText && (key === 'z' || (key === 'y' && !ev.shiftKey))) {
      if (ownStep(key === 'z' && !ev.shiftKey)) ev.preventDefault();
    } else if (mod && inText && key === '/') {
      ev.preventDefault();
      commentLines();
    } else if (key === 'F3' && state.findOpen && (inText || inBar) && !mod && !ev.altKey) {
      ev.preventDefault();
      step(ev.shiftKey ? -1 : 1);
    } else if (key === 'Escape' && state.findOpen && inText) {
      ev.preventDefault();
      closeFind();
    } else if (key === '/' && !mod && !ev.altKey && !$('pane-help').hidden && !inField(at) && ui.helpFocus) {
      ev.preventDefault();
      ui.helpFocus();
    }
  }

  /* ---------------------------------------------------------------------
     Actions
     --------------------------------------------------------------------- */
  registerActions({
    'fac:goSection': (ev, el) => { const s = sections[el.value]; if (s) { ui.markLine(s.line); sectionNow(); } },
    'fac:linesToggle': (ev, el) => { state.view.lines = el.checked; applyLineNumbers(); ui.saveState(); },
    'fac:findToggle': () => { if (state.findOpen) closeFind(); else openFind(); },
    'fac:findClose': () => closeFind(true),
    'fac:findTyped': () => { find.note = ''; look(true); },
    'fac:findOption': () => {
      set.matchCase = $('facFindCase').checked;
      set.wholeWord = $('facFindWord').checked;
      find.note = '';
      look(true);
      ui.saveState();
    },
    'fac:findStep': (ev, el) => step(Number(el.dataset.by)),
    'fac:findReplace': () => replaceOne(),
    'fac:findAll': () => replaceAll(),
    // In the bar: Enter steps from the box looked for and replaces from the box replaced with; Esc closes it.
    'fac:findKey': (ev) => {
      if (ev.key === 'Escape') { ev.preventDefault(); closeFind(); return; }
      if (ev.key !== 'Enter' || ev.isComposing || ev.ctrlKey || ev.metaKey) return;
      if (ev.target === $('facFindWhat')) { ev.preventDefault(); step(ev.shiftKey ? -1 : 1); }
      if (ev.target === $('facFindBy')) { ev.preventDefault(); replaceOne(); }
    },
    'fac:bringBack': (ev, el) => { if (el.value) bringBack(Number(el.value)); },
    'fac:forgetAside': forgetAside,
    'fac:undoForget': undoForget,
  });

  // What was typed or set, drawn: the numbers, the sections, and what Find is looking for.
  on.painted.push(() => { renderLineNumbers(); readSections(); if (state.findOpen) look(false); });
  on.marked.push(renderLineNumbers);
  on.caret.push(sectionNow);
  on.replace.push(({ solver }) => putAside(solver));
  on.save.push(() => { state.kept.edit = { ...set }; });

  ui.addTopics({
    'model:find': () => ({
      kicker: 'Model', title: 'Find and replace',
      lead: 'What is typed is looked for in the model text, and every place that has it is marked.',
      sections: [
        { heading: 'Going from match to match', text: 'Enter goes to the next match and Shift+Enter to the one before, round the ends of the text; F3 and Shift+F3 do the same with the keyboard in the text. The match gone to is selected.' },
        { choices: [
          ['match case', '`h2o` is not `H2O`. Names in a model are told apart by their capitals.', set.matchCase],
          ['whole words', '`H2` is found where it stands alone and not in `H2O2`: with this, Replace all changes a name everywhere without touching the longer ones.', set.wholeWord],
        ] },
        { heading: 'Replace', text: '**Replace** changes the match gone to and goes on to the next; **Replace all** changes every one at once. Undo in the text takes back either. A species with a line in `<THERMO>` has a name in the equations as well, `DG` before its own, for its Gibbs energy: to give the species another name, change both.' },
      ],
      more: ui.more('Finding and replacing', 'help-find'),
    }),
  });

  ui.atStart(() => {
    const kept = state.kept.edit;
    if (kept && typeof kept === 'object') for (const k of Object.keys(set)) if (typeof kept[k] === 'boolean') set[k] = kept[k];
    loadAside();
    renderAside();
    applyLineNumbers();
    readSections();
    document.addEventListener('keydown', onKey);
    text().addEventListener('scroll', () => { if (state.view.lines) $('facLineNos').firstElementChild.style.transform = `translateY(${-text().scrollTop}px)`; }, { passive: true });
    // Undo and Redo asked for otherwise than by the keys -- the browser's Edit menu -- where the browser has a step to offer.
    text().addEventListener('beforeinput', (ev) => {
      if (ev.inputType !== 'historyUndo' && ev.inputType !== 'historyRedo') return;
      if (ownStep(ev.inputType === 'historyUndo')) ev.preventDefault();
    });
  });
}(window.FacsimileUI));
