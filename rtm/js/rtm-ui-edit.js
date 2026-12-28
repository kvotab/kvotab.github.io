/* ==========================================================================
   RTM.HTML, THE PAGE: THE MODEL TEXT'S EDITING AIDS

   Find and Replace in the model text, a name changed everywhere it stands,
   lines commented out and given back, and the keys the page answers to.
   What each does to a text is rtm-edit.js's, which has no page in it; here
   the edit it answers with is made in the text box as if it were typed, so
   that the browser's own undo takes it back, and what is found is marked.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // rtm-ui-core.js
    $, listOf, howMany, keyboardWas, state, saveState, setStatus,
    // rtm-ui-panel.js
    showTab,
    // rtm-ui-text.js
    applySyntaxMode, saveFile,
    // rtm-ui-run.js
    run, scheduleUses, textRange,
    // rtm-ui-help.js
    helpFocus,
  } = ui;

  /* ---------------------------------------------------------------------
     An edit made as if typed
     --------------------------------------------------------------------- */
  /*
    TWO WAYS, AND ONE STEP BACK EITHER WAY. An edit of a few lines is typed
    by the browser's own insertText (or delete, where nothing is put in):
    one step of its undo, with all that was typed before still to be taken
    back after it. An edit of many lines cannot be: the browser types a line
    at a time and is slow at it past a few (RtmEdit.TYPED_BREAKS has the
    measurements), and a name changed everywhere, or Replace all, reaches
    from the first place to the last. Those the page sets itself, at once,
    and keeps the way back itself (RtmEdit.history): Ctrl+Z in the text,
    with the text as the edit left it, takes the edit back in one step, and
    Ctrl+Shift+Z or Ctrl+Y does it again (ownStep). The browser's own undo
    has no step for such an edit, and the steps it had from before it do
    nothing after it: what was typed before a renaming is not taken back by
    undo once the renaming is.

    Either way the text box gets an input event, at which the page reads the
    text again as after any typing.
  */
  const own = RtmEdit.history();

  /** Characters from to to of the model text set to `insert`, by the page; the text box told. */
  function setOver(from, to, insert) {
    const ta = $('rtmText');
    ta.setRangeText(insert, from, to, 'end');
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  }

  /**
   * Characters from to to of the model text replaced by `insert`: typed,
   * where it is a few lines and `byPage` does not ask otherwise, and else
   * set by the page, which keeps the way back with `tag` -- { label, the
   * words the status line says it by; renames, the species it gave another
   * name, [{ from, to }] }. The page sets it too where the text is on a tab that is
   * not shown: there the browser types nothing, or types it into whatever
   * has the keyboard. The keyboard is left where it was, or where the press
   * of a button has just taken it from.
   */
  function typeOver(from, to, insert, { byPage = false, tag = null } = {}) {
    const ta = $('rtmText');
    const sel = [ta.selectionStart, ta.selectionEnd];
    if (!byPage && ta.offsetParent && RtmEdit.breaksIn(insert, RtmEdit.TYPED_BREAKS) <= RtmEdit.TYPED_BREAKS) {
      const was = document.activeElement === document.body && keyboardWas() ? keyboardWas() : document.activeElement;
      ta.focus({ preventScroll: true });
      ta.setSelectionRange(from, to);
      const typed = insert === '' ? (from === to || document.execCommand('delete'))
        : document.execCommand('insertText', false, insert);
      if (was !== ta) {
        ta.blur();
        if (was && typeof was.focus === 'function') was.focus({ preventScroll: true });
      }
      if (typed) return;
    }
    own.did(ta.value, from, to, insert, { ...tag, sel });
    setOver(from, to, insert);
  }

  /**
   * The page's own step back (back: true) or again, for the text as it
   * stands: the last edit the page set itself taken back, where the text is
   * what that edit left, or done again, where the text is what taking it
   * back left. Whether there was such a step; where there was none, undo is
   * the browser's.
   */
  function ownStep(back) {
    const ta = $('rtmText');
    const e = back ? own.undoFor(ta.value) : own.redoFor(ta.value);
    if (!e) return false;
    const tag = e.tag || {};
    const label = tag.label || 'The edit';
    // Said with what the page says of the text when it has compiled it again (rtm-ui-run.js compile).
    state.textNote = back ? `${label} was taken back. Redo in the model text does it again.` : `${label} was done again.`;
    setOver(e.from, e.to, e.insert);
    if (tag.renames) renamePicks(tag.renames, back);
    // Back: the cursor where it was before the edit. Again: at the start of what the edit changed.
    if (back && tag.sel) ta.setSelectionRange(tag.sel[0], tag.sel[1]); else ta.setSelectionRange(e.from, e.from);
    lineSeen(lineOf(lineStarts(ta.value), ta.selectionStart));
    scheduleUses();
    return true;
  }

  /** Where each line of a text begins. */
  function lineStarts(text) {
    const starts = [0];
    for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) starts.push(i + 1);
    return starts;
  }

  /** The line a character is on, counted from 0. */
  function lineOf(starts, pos) {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= pos) lo = mid; else hi = mid - 1;
    }
    return lo;
  }

  /** Line n of the text (from 0) brought into sight where it is out of it: a third of the way down the box. */
  function lineSeen(n) {
    const ta = $('rtmText');
    const lh = parseFloat(getComputedStyle(ta).lineHeight) || 18;
    const pad = parseFloat(getComputedStyle(ta).paddingTop) || 0;
    const top = pad + n * lh;
    if (top < ta.scrollTop || top + lh > ta.scrollTop + ta.clientHeight) {
      ta.scrollTop = Math.max(0, n * lh - ta.clientHeight / 3);
    }
  }

  /* ---------------------------------------------------------------------
     Find and Replace
     --------------------------------------------------------------------- */
  /*
    THE BAR OVER THE TEXT. What is typed in it is looked for at once, in the
    text as it stands, and every match is marked on the copy under the text
    (the CSS Custom Highlight API, as the name the cursor is on is marked):
    the copy is drawn for it while the bar is open, coloured or not
    (state.findOpen, read by rtm-ui-text.js). The match the search stands at
    is marked more strongly, and selected in the text, so that closing the
    bar leaves the cursor on it.

    The search starts at the cursor and stays there while more is typed:
    H, H2, H2O go to the first of each from where the search began, not on
    from match to match. Only what is typed in the bar and its steps move
    the cursor. A text that changes under the bar is looked through again,
    and the search then stands at a match only if the selection is one.
  */
  const FIND_MARK = 'rtm-find';
  const FIND_AT = 'rtm-find-at';
  const find = {
    ranges: [],             // the matches marked and stepped through: [[from, to], ...]
    total: 0,               // how many there are in all
    at: -1,                 // which of them the search stands at
    anchor: 0,              // where in the text the search began
    note: '',               // what the bar says in the count's place after Replace all
    noteText: null,         // and the text it says it of
  };

  const findOptions = () => ({ matchCase: !!state.findCase, wholeWord: !!state.findWord });

  /** A match as a range over the copy under the text; null where the copy has no such line. */
  function copyRange(code, starts, from, to) {
    const line = lineOf(starts, from);
    const el = code.children[line];
    return el ? textRange(el, from - starts[line], to - starts[line]) : null;
  }

  /** Where such a range is on the screen: measured by a live one made for it, since a StaticRange has no measures. */
  function rangeBox(r) {
    const live = document.createRange();
    live.setStart(r.startContainer, r.startOffset);
    live.setEnd(r.endContainer, r.endOffset);
    return live.getBoundingClientRect();
  }

  /** The matches marked on the copy under the text, the one the search stands at apart; none with the bar shut. */
  function findMark() {
    if (typeof Highlight !== 'function' || typeof CSS === 'undefined' || !CSS.highlights) return;
    const all = new Highlight();
    const here = new Highlight();
    const code = $('rtmHighlight').firstElementChild;
    if (state.findOpen && find.ranges.length && code) {
      const starts = lineStarts($('rtmText').value);
      find.ranges.forEach(([a, b], i) => {
        const r = copyRange(code, starts, a, b);
        if (r) (i === find.at ? here : all).add(r);
      });
    }
    all.priority = 1;
    here.priority = 2;
    if (all.size) CSS.highlights.set(FIND_MARK, all); else CSS.highlights.delete(FIND_MARK);
    if (here.size) CSS.highlights.set(FIND_AT, here); else CSS.highlights.delete(FIND_AT);
  }

  /** What the bar says of the search: 3 of 17, 17 found, None, 3 of 6,000 (5,000 marked); and its buttons, grey with nothing found. */
  function findSay() {
    const what = $('rtmFindWhat').value;
    const n = find.total;
    if (find.note && find.noteText !== $('rtmText').value) find.note = '';
    let said = '';
    if (find.note) said = find.note;
    else if (!what) said = '';
    else if (!n) said = 'None';
    else {
      said = find.at >= 0 ? `${(find.at + 1).toLocaleString('en')} of ${n.toLocaleString('en')}` : `${n.toLocaleString('en')} found`;
      if (n > find.ranges.length) said += ` (${find.ranges.length.toLocaleString('en')} marked)`;
    }
    $('rtmFindCount').textContent = said;
    // Marked as not found, but not while the bar says what Replace all did: nothing is left to find because it worked.
    $('rtmFindWhat').classList.toggle('none', !!what && !n && !find.note);
    for (const id of ['rtmFindPrev', 'rtmFindNext', 'rtmFindReplace', 'rtmFindReplaceAll']) $(id).disabled = !n;
  }

  /** The match the search stands at, selected in the text and brought into sight, moved no further than it takes. */
  function findShow() {
    const ta = $('rtmText');
    const [a, b] = find.ranges[find.at];
    ta.setSelectionRange(a, b);
    // By where the match is on the copy under the text, which is the text to the pixel.
    const pre = $('rtmHighlight');
    const r = copyRange(pre.firstElementChild, lineStarts(ta.value), a, b);
    if (r) {
      const box = pre.getBoundingClientRect();
      const m = rangeBox(r);
      const top = m.top - box.top + pre.scrollTop;
      const bottom = m.bottom - box.top + pre.scrollTop;
      const left = m.left - box.left + pre.scrollLeft;
      const right = m.right - box.left + pre.scrollLeft;
      if (top < ta.scrollTop + 4 || bottom > ta.scrollTop + ta.clientHeight - 4) {
        ta.scrollTop = Math.max(0, top - ta.clientHeight / 3);
      }
      if (left < ta.scrollLeft + 12 || right > ta.scrollLeft + ta.clientWidth - 12) {
        ta.scrollLeft = right < ta.clientWidth - 40 ? 0 : Math.max(0, left - ta.clientWidth / 3);
      }
      pre.scrollTop = ta.scrollTop;
      pre.scrollLeft = ta.scrollLeft;
    }
    scheduleUses();
  }

  /**
   * The text looked through for what the bar holds. With `seek`, the search
   * goes to the first match at or after where it began, round the end of
   * the text; without, it stands at a match only where the selection is one.
   */
  function findRun(seek) {
    const ta = $('rtmText');
    const res = RtmEdit.findAll(ta.value, $('rtmFindWhat').value, findOptions());
    find.ranges = res.ranges;
    find.total = res.total;
    if (seek) {
      const i = res.ranges.findIndex((r) => r[0] >= find.anchor);
      find.at = res.ranges.length ? Math.max(i, 0) : -1;
      if (find.at >= 0) findShow();
    } else {
      find.at = res.ranges.findIndex((r) => r[0] === ta.selectionStart && r[1] === ta.selectionEnd);
    }
    findSay();
    findMark();
  }

  /** The text has been drawn again (rtm-ui-text.js renderHighlight): what the bar looks for, looked for in it. */
  function findRefresh() {
    if (state.findOpen) findRun(false);
  }

  /** To the next match (by 1) or the one before (by -1), round the ends of the text; from the cursor where the search stands at none. */
  function findStep(by) {
    const n = find.ranges.length;
    if (!n) return;
    const ta = $('rtmText');
    // The cursor moved off the match since: the step is from where it is.
    const cur = find.at >= 0 ? find.ranges[find.at] : null;
    if (cur && (ta.selectionStart !== cur[0] || ta.selectionEnd !== cur[1])) find.at = -1;
    if (find.at >= 0) find.at = (find.at + by + n) % n;
    else if (by > 0) find.at = Math.max(find.ranges.findIndex((r) => r[0] >= ta.selectionEnd), 0);
    else {
      // The last match that ends at or before the cursor; where there is none, the last of all, round the start of the text.
      let before = -1;
      for (let i = 0; i < n && find.ranges[i][1] <= ta.selectionStart; i += 1) before = i;
      find.at = before < 0 ? n - 1 : before;
    }
    find.anchor = find.ranges[find.at][0];
    find.note = '';
    findShow();
    findSay();
    findMark();
  }

  /** The bar shown, looking for what is selected in the text where the keyboard was there; the keyboard in its box. */
  function findOpen() {
    const ta = $('rtmText');
    const box = $('rtmFindWhat');
    if (state.tab !== 'model') showTab('model');
    const sel = keyboardWas() === ta ? ta.value.slice(ta.selectionStart, ta.selectionEnd) : '';
    if (sel && !sel.includes('\n') && sel.length <= 200) box.value = sel;
    find.anchor = Math.min(ta.selectionStart, ta.selectionEnd);
    find.note = '';
    if (!state.findOpen) {
      state.findOpen = true;
      $('rtmFind').hidden = false;
      $('rtmFindToggle').setAttribute('aria-expanded', 'true');
      $('rtmFindCase').checked = !!state.findCase;
      $('rtmFindWord').checked = !!state.findWord;
      // The copy under the text drawn for the marks, coloured or not.
      applySyntaxMode();
    }
    findRun(true);
    box.focus({ preventScroll: true });
    box.select();
  }

  /** The bar put away and its marks with it; the keyboard in the text, at the match, where it was in the bar. */
  function findClose(toText = false) {
    if (!state.findOpen) return;
    const within = toText || $('rtmFind').contains(document.activeElement);
    state.findOpen = false;
    $('rtmFind').hidden = true;
    $('rtmFindToggle').setAttribute('aria-expanded', 'false');
    find.ranges = [];
    find.total = 0;
    find.at = -1;
    find.note = '';
    findMark();
    applySyntaxMode();
    if (within) $('rtmText').focus({ preventScroll: true });
  }

  /** The match the search stands at replaced, and on to the next; where it stands at none, to the next first. */
  function findReplace() {
    const ta = $('rtmText');
    if (!find.ranges.length) return;
    const cur = find.at >= 0 ? find.ranges[find.at] : null;
    if (!cur || ta.selectionStart !== cur[0] || ta.selectionEnd !== cur[1]) { findStep(1); return; }
    const by = $('rtmFindBy').value;
    typeOver(cur[0], cur[1], by);
    // On from the end of what was put in, so that it is not itself looked through.
    ta.setSelectionRange(cur[0] + by.length, cur[0] + by.length);
    if (find.ranges.length) findStep(1);
    else { findSay(); findMark(); }
  }

  /** Every match replaced, as one edit; the bar says how many. */
  function findReplaceAll() {
    const ta = $('rtmText');
    const what = $('rtmFindWhat').value;
    const by = $('rtmFindBy').value;
    const all = RtmEdit.findAll(ta.value, what, { ...findOptions(), most: Infinity });
    const edit = RtmEdit.replaceAllEdit(ta.value, all.ranges, by);
    if (!edit) return;
    // Said with what the page says of the text when it has compiled it again (rtm-ui-run.js compile).
    state.textNote = `Replace all: “${what}” ${by ? `is “${by}”` : 'was taken out'} at ${edit.count.toLocaleString('en')} `
      + `place${edit.count === 1 ? '' : 's'}. Undo in the model text takes it back.`;
    typeOver(edit.from, edit.to, edit.insert, { byPage: true, tag: { label: 'Replace all' } });
    find.note = `${edit.count.toLocaleString('en')} replaced`;
    find.noteText = ta.value;
    findSay();
  }

  /* ---------------------------------------------------------------------
     A name changed everywhere
     --------------------------------------------------------------------- */
  /*
    THE NAME THE CURSOR IS ON -- a species, a parameter, a table -- changed
    at every place RtmModel.usesOf finds it, which is every place the line
    under the text counts: as one edit, from the first place to the last.
    The new name is asked for in that line's place, with no window over the
    page, and refused in words where it will not do (RtmEdit.nameProblem):
    not a name the compiler reads, or a name the text already has.

    What the page draws by a species' name follows it, and follows it back
    when the renaming is taken back: the species ticked on Against time, and
    the one chosen on Against distance, on Gradient and for a budget
    (renamePicks).
  */
  let renaming = null;        // { name, kind, caret }: the name the form is open on, and where the cursor was

  function renameClose(toText) {
    renaming = null;
    $('rtmRename').hidden = true;
    $('rtmUses').hidden = false;
    if (toText) $('rtmText').focus({ preventScroll: true });
  }

  function renameOpen() {
    const ta = $('rtmText');
    if (typeof RtmModel === 'undefined' || !RtmModel.usesOf) return;
    const text = ta.value;
    const name = RtmModel.nameAt(text, ta.selectionStart, ta.selectionEnd, RtmModel.namesOf(text));
    if (!name) {
      setStatus('To rename a name, put the cursor on it in the model text first: a species, a parameter or a table.', 'warn');
      return;
    }
    if (state.tab !== 'model') showTab('model');
    const uses = RtmModel.usesOf(text, name.name, name.kind);
    const places = uses.places.length;
    const lines = new Set(uses.places.map((p) => p.line)).size;
    renaming = { name: name.name, kind: name.kind, caret: ta.selectionStart };
    const strong = document.createElement('strong');
    strong.textContent = name.name;
    $('rtmRenameSaid').replaceChildren(`Rename the ${name.kind} `, strong,
      `, at ${places} place${places === 1 ? '' : 's'} on ${lines} line${lines === 1 ? '' : 's'}, to`);
    $('rtmRenameWhy').textContent = '';
    $('rtmUses').hidden = true;
    $('rtmRename').hidden = false;
    const box = $('rtmRenameTo');
    box.value = name.name;
    box.focus({ preventScroll: true });
    box.select();
  }

  /** What the page draws by the species of `names`, [{ from, to }], drawn by their other names; `back`, by those they had. */
  function renamePicks(names, back = false) {
    const other = new Map(names.map(({ from, to }) => (back ? [to, from] : [from, to])));
    const now = (key) => (other.has(key) ? other.get(key) : key);
    state.picked = state.picked.map(now);
    state.profileSpecies = now(state.profileSpecies);
    state.gradSpecies = now(state.gradSpecies);
    const budget = /^species:(.*)$/.exec(state.compBudgetOf);
    if (budget) state.compBudgetOf = `species:${now(budget[1])}`;
    saveState();
  }

  function renameGo() {
    if (!renaming) return;
    const ta = $('rtmText');
    const text = ta.value;
    const { name, kind, caret } = renaming;
    const to = $('rtmRenameTo').value.trim();
    const uses = RtmModel.usesOf(text, name, kind);
    const why = RtmEdit.nameProblem(RtmModel, text, kind, name, to)
      || (uses.places.length ? '' : `${name} is not in the text any more.`);
    if (why) {
      $('rtmRenameWhy').textContent = why;
      $('rtmRenameTo').focus({ preventScroll: true });
      return;
    }
    const edit = RtmEdit.renameEdit(text, uses.places, to);
    // The place the cursor was on, among the places in their order: the cursor is put on the name there afterwards.
    const starts = lineStarts(text);
    const at = uses.places.map((p) => starts[p.line - 1] + p.start).sort((a, b) => a - b);
    const k = Math.max(at.findIndex((a) => caret >= a && caret <= a + name.length), 0);
    renameClose(false);
    renamed([{ from: name, to }], kind, edit);
    const now = at[k] + k * (to.length - name.length);
    showChanged(now, now + to.length);
  }

  /** Names changed wherever they stand, [{ from, to }], by RtmEdit.renameEdit's one edit, and what the charts show of a species with them. */
  function renamed(names, kind, edit) {
    state.textNote = `${listOf(names.map(({ from, to }) => `${from} is ${to}`))}${names.length > 1 ? ',' : ''} at ${
      howMany(edit.count, 'place')} on ${howMany(edit.lines, 'line')}. Undo in the model text takes it back.`;
    typeOver(edit.from, edit.to, edit.insert, { byPage: true,
      tag: { label: `The renaming of ${listOf(names.map((n) => n.from))}`, renames: kind === 'species' ? names : null } });
    if (kind === 'species') renamePicks(names);
  }

  /** What an edit has put into the text, selected and in sight, the keyboard in it. */
  function showChanged(from, to) {
    const ta = $('rtmText');
    ta.focus({ preventScroll: true });
    ta.setSelectionRange(from, to);
    lineSeen(lineOf(lineStarts(ta.value), from));
    scheduleUses();
  }

  /* ---------------------------------------------------------------------
     Lines commented out, and given back
     --------------------------------------------------------------------- */
  function commentLines() {
    const ta = $('rtmText');
    const edit = RtmEdit.commentEdit(ta.value, ta.selectionStart, ta.selectionEnd);
    if (!edit) return;
    typeOver(edit.from, edit.to, edit.insert);
    ta.setSelectionRange(edit.selStart, edit.selEnd);
  }

  /* ---------------------------------------------------------------------
     The keys
     --------------------------------------------------------------------- */
  /*
    THE KEYS THE PAGE ANSWERS TO, wherever they are pressed (the Help lists
    them under The keys): Ctrl, or the Command key of a Mac, with Enter runs
    the model and with S saves its text; with F, where the keyboard is in
    the model text or on the Model tab in no field, opens Find -- in Find's
    own box the browser's Find is let through, so that it is never out of
    reach; with / comments lines of the text out; F2 renames the name the
    cursor is on; F3 steps Find; F8 goes to the next thing said of the text
    (rtm-ui-problems.js); Esc closes Find from the text; and /, on the Help
    tab with the keyboard in no field, goes to the Help's search.
    With Z, in the model text, it is the page's own step back where the
    text is as an edit the page set itself left it (ownStep), and with
    Shift and Z, or with Y, that edit again; any other undo is the
    browser's. AltGr, which a keyboard reports as Ctrl with Alt, is none of
    these.
  */
  const inField = (el) => !!el && (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable
    || (el.tagName === 'INPUT' && !['checkbox', 'radio', 'button', 'range', 'file'].includes(el.type)));

  function onKey(ev) {
    if (ev.defaultPrevented || ev.isComposing) return;
    // A window over the page has the keyboard.
    if (document.querySelector('dialog[open]')) return;
    const mod = (ev.ctrlKey || ev.metaKey) && !ev.altKey;
    const on = document.activeElement;
    const ta = $('rtmText');
    const inText = on === ta;
    const inFind = $('rtmFind').contains(on);
    const key = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
    if (mod && key === 'Enter') {
      ev.preventDefault();
      // As a press on Run, and so not while Run is grey.
      if (!$('rtmRun').disabled) run();
    } else if (mod && !ev.shiftKey && key === 's') {
      ev.preventDefault();
      saveFile();
    } else if (mod && !ev.shiftKey && key === 'f') {
      if (on === $('rtmFindWhat')) return;
      if (inText || inFind || (state.tab === 'model' && !inField(on))) {
        ev.preventDefault();
        findOpen();
      }
    } else if (mod && inText && (key === 'z' || (key === 'y' && !ev.shiftKey))) {
      if (ownStep(key === 'z' && !ev.shiftKey)) ev.preventDefault();
    } else if (mod && key === '/' && inText) {
      ev.preventDefault();
      commentLines();
    } else if (key === 'F2' && inText && !mod && !ev.altKey && !ev.shiftKey) {
      ev.preventDefault();
      renameOpen();
    } else if (key === 'F3' && state.findOpen && (inText || inFind) && !mod && !ev.altKey) {
      ev.preventDefault();
      findStep(ev.shiftKey ? -1 : 1);
    } else if (key === 'F8' && !mod && !ev.altKey) {
      if (ui.stepProblem(ev.shiftKey ? -1 : 1)) ev.preventDefault();
    } else if (key === 'Escape' && state.findOpen && inText) {
      ev.preventDefault();
      findClose();
    } else if (key === '/' && !mod && !ev.altKey && state.tab === 'help' && !inField(on)) {
      ev.preventDefault();
      helpFocus();
    }
  }

  function initKeys() {
    document.addEventListener('keydown', onKey);
    // Undo and Redo asked for by other means than the keys -- the browser's Edit menu -- where the browser has a step to offer.
    $('rtmText').addEventListener('beforeinput', (ev) => {
      if (ev.inputType !== 'historyUndo' && ev.inputType !== 'historyRedo') return;
      if (ownStep(ev.inputType === 'historyUndo')) ev.preventDefault();
    });
  }

  /* ---------------------------------------------------------------------
     Actions
     --------------------------------------------------------------------- */
  registerActions({
    'rtm:findToggle': () => { if (state.findOpen) findClose(); else findOpen(); },
    // By the mouse the keyboard goes to the text whatever had it; a finger's screen has it come up over the page.
    'rtm:findClose': () => findClose(window.matchMedia('(pointer: fine)').matches),
    'rtm:findTyped': () => { find.note = ''; findRun(true); },
    'rtm:findOption': () => {
      state.findCase = $('rtmFindCase').checked;
      state.findWord = $('rtmFindWord').checked;
      saveState();
      find.note = '';
      findRun(true);
    },
    'rtm:findStep': (ev, el) => findStep(Number(el.dataset.by)),
    'rtm:findReplace': () => findReplace(),
    'rtm:findReplaceAll': () => findReplaceAll(),
    // In the bar: Enter steps from the box looked for and replaces from the box replaced with; Esc closes it.
    'rtm:findKey': (ev) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        findClose();
      } else if (ev.key === 'Enter' && ev.target === $('rtmFindWhat')) {
        ev.preventDefault();
        findStep(ev.shiftKey ? -1 : 1);
      } else if (ev.key === 'Enter' && ev.target === $('rtmFindBy')) {
        ev.preventDefault();
        findReplace();
      }
    },
    'rtm:rename': () => renameOpen(),
    'rtm:renameGo': () => renameGo(),
    'rtm:renameCancel': () => renameClose(true),
    'rtm:renameTyped': () => { $('rtmRenameWhy').textContent = ''; },
    'rtm:renameKey': (ev) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        renameClose(true);
      } else if (ev.key === 'Enter' && ev.target === $('rtmRenameTo')) {
        ev.preventDefault();
        renameGo();
      }
    },
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    typeOver, renamed, showChanged, findRefresh, initKeys,
  });
}(RtmUI));
