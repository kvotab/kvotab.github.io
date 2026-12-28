/* ==========================================================================
   RTM.HTML, THE PAGE: COMPILING AND RUNNING

   The text compiled as it is typed, with what the compiler says of it and where
   each name is used; the run, and what is drawn when it is back; the Jacobian
   checked against finite differences, and its pattern drawn.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // rtm-ui-core.js
    $, esc, listOf, howMany, afterPress, redraw, state, TABS, notice, noNotice, stampOf, saveState, request, methodRefusal, worksInline, inlineWarning, endWorker,
    repaint,
    infoRefresh, setStatus, setProgress, timesOf, timeUnit, textUnit, fmtTime, fmtNumber, fmtPe, fmtMv, renderTimeIn,
    // rtm-ui-solver.js
    tendGiven, solverPayload, methodLabel, updateSolverOptions,
    // rtm-ui-lanes.js
    stopMany,
    // rtm-ui-pq.js
    pqStop,
    // rtm-ui-charts.js
    renderSeriesList, renderBeside, renderCells, renderProfileSpecies, renderGradSpecies, renderUnits, drawEvery, tickMoving, openAlong,
    drawRun, profilePlayer, asHeldWords,
    // rtm-ui-composition.js
    renderComp, compPlayer,
    // rtm-ui-diagrams.js
    renderDg,
    // rtm-ui-sweeps.js
    renderSw,
    // rtm-ui-fit.js
    renderFit, renderFitShow, drawFit,
    // rtm-ui-uncertainty.js
    renderUn,
    // rtm-ui-panel.js
    showTab,
    // rtm-ui-text.js
    clockBegins, openExampleView, renderLineNumbers, showChanges, asideWhen,
    // rtm-ui-gallery.js
    mineDrawn,
    // rtm-ui-phreeqc.js
    pqRenderView, pqOffer,
  } = ui;

  /* ---------------------------------------------------------------------
     Compiling
     --------------------------------------------------------------------- */
  let compileTimer = null;
  function scheduleCompile(ms) {
    clearTimeout(compileTimer);
    // The list of what has changed grows with it, and moves what is under the pointer: not while a button is down.
    const due = setTimeout(() => afterPress(() => { if (compileTimer === due) compile(); }), ms);
    compileTimer = due;
  }

  /*
    A COMPILE THAT TAKES ITS TIME -- a column of ten thousand cells -- says so, and can be stopped as a run can. One that
    takes all the memory there is takes the page down with it, and the next visit, which opens on the same text, would go
    the same way. So the text is marked in the browser's storage while a slow compile of it goes on, and a page that finds
    the mark on the text it opens on shows the text and compiles it when it is asked to (rtm-ui.js).
  */
  const COMPILING_KEY = 'kvot-rtm-compiling-v1';
  const SLOW_COMPILE = 700;
  function markCompiling(text) {
    try {
      if (text === null) localStorage.removeItem(COMPILING_KEY);
      else localStorage.setItem(COMPILING_KEY, stampOf(text));
    } catch (e) { ignoreFailure('the mark of a slow compile', e); }
  }
  /** Whether the page went down, or was left, in the middle of a slow compile of the text it now opens on. */
  function leftCompiling() {
    try { return localStorage.getItem(COMPILING_KEY) === stampOf(state.text); } catch (e) { return false; }
  }
  /** A compile begun, and what to do when it is over. */
  function compileBegun(text) {
    // The page does the work itself: nothing it could show would be seen before it is over.
    if (worksInline()) markCompiling(text);
    const due = setTimeout(() => {
      if (state.running) return;
      state.compiling = text;
      markCompiling(text);
      $('rtmStop').disabled = false;
      setStatus('Compiling the model…');
    }, SLOW_COMPILE);
    return () => {
      clearTimeout(due);
      if (state.compiling !== text && !worksInline()) return;
      state.compiling = null;
      markCompiling(null);
      if (!state.running) $('rtmStop').disabled = true;
    };
  }

  let underWay = null;        // { text, done }: the compile that is going on
  /** The text compiled: whether it could be. One that is being compiled already, as where Run is pressed meanwhile, is waited for and not asked for again. */
  function compile() {
    if (underWay && underWay.text === state.text) return underWay.done;
    const one = { text: state.text, done: null };
    underWay = one;
    one.done = compileText().finally(() => { if (underWay === one) underWay = null; });
    return one.done;
  }

  async function compileText() {
    // The one put off a moment after the last keystroke would compile this text again: landing after a run, it replaced
    // "Done in 0.6 s ..." with "Compiled: ...", which reads as though nothing had been run at all.
    clearTimeout(compileTimer);
    compileTimer = null;
    saveState();
    ui.keepTyped();
    noNotice('went');
    // What has changed since the text was opened, as of this text; and whether what is drawn is still of it.
    showChanges();
    ui.tellRun();
    pqOffer();
    const note = state.textNote ? ` ${state.textNote}` : '';
    const tone = state.textNoteTone || 'ok';
    state.textNote = null;
    state.textNoteTone = null;
    // The text this compile is of, noted when all that follows from the answer is on the page (state.compiledText).
    const text = state.text;
    let reply;
    const over = compileBegun(text);
    try { reply = await request({ type: 'compile', text }); } catch (e) { return notCompiled(e, text, note); } finally { over(); }
    // Another text since: what is said of this one says nothing of that, which has a compile of its own coming.
    if (state.text !== text) return true;
    state.compiled = reply.model;
    state.compileError = null;
    drawAll([renderFacts, updateSolverOptions, renderSeriesList, renderCells, renderUnits, renderComp, renderDg, renderSw, renderFit, renderUn, ui.renderTune,
      drawJacobianPattern]);
    const m = reply.model;
    const warn = m.warnings.length ? ` ${m.warnings.length} warning${m.warnings.length > 1 ? 's' : ''}: ${m.warnings[0]}` : '';
    if (!state.running) {
      setStatus(`Compiled: ${m.nspecies} species, ${howMany(m.nreactions, 'reaction')}, ${howMany(m.cells, 'cell')}: ${
        howMany(m.states, 'equation')}. Ready to run.${warn}${note}`, tone);
      linkLines($('rtmStatus'));
    }
    ui.showProblems(m.problems, 'warn');
    renderLineNumbers();
    infoRefresh();
    state.compiledText = text;
    return true;
  }

  /** What follows from a text that was refused; or from a worker that broke down on it, which says nothing of the text. */
  function notCompiled(e, text, note) {
    // Too large for this browser, it may be: it is asked about again before the next worker is given it.
    if (e.broke) state.mostEquations = 0;
    if (state.text !== text) return true;
    state.compiled = null;
    state.compileError = e;
    // Everything wrong with it, each on its line; what the text before this one was warned of is not said of this one.
    ui.showProblems(e.faults || [], 'error', e.whole !== false);
    renderFacts();
    renderLineNumbers();
    infoRefresh();
    if (!state.running) {
      setStatus(`${e.broke ? 'The model could not be compiled' : 'The model does not compile'}: ${e.message}${note}`, 'error');
      linkLines($('rtmStatus'));
    }
    state.compiledText = text;
    return false;
  }

  /**
   * Each of these done, one that fails not keeping the rest from it. A chart or a list that cannot be drawn is a fault
   * of the page's and none of the model's, and is said as that: the numbers are there all the same.
   */
  function drawAll(work) {
    let first = null;
    for (const f of work) {
      try { f(); } catch (e) {
        first = first || e;
        reportFailure('drawing', e);
      }
    }
    if (!first) { noNotice('drawing'); return; }
    notice('drawing', `Something on the page could not be drawn: ${first.message}. The numbers are not touched by it: they can be saved, and the rest goes on.`,
      { tone: 'error', shut: true });
  }

  /*
    A LINE OF THE MODEL TEXT NAMED -- "Line 194: the charges do not balance",
    "<DATA>, the table on line 5" -- in a warning under the text or in what
    the status line says of the compile, a link to it: a click goes to the
    line, scrolled into view a third of the way down the box, the whole line
    selected and the keyboard in it.
  */
  const LINE_NAMED = /\b([Ll]ine) (\d+)\b/g;
  /** `now`: where the lines are of a text that has changed since, which line of the text in the page each is: 0, none. */
  function linkLines(el, now = null) {
    const found = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      LINE_NAMED.lastIndex = 0;
      if (LINE_NAMED.test(node.data) && !node.parentElement.closest('button')) found.push(node);
    }
    for (const node of found) {
      const frag = document.createDocumentFragment();
      let last = 0;
      // matchAll starts where the expression's last test left it.
      LINE_NAMED.lastIndex = 0;
      for (const m of node.data.matchAll(LINE_NAMED)) {
        const at = now ? now(Number(m[2])) : Number(m[2]);
        if (!at) continue;
        frag.append(node.data.slice(last, m.index));
        const link = document.createElement('button');
        link.type = 'button';
        link.className = 'rtm-line-link';
        link.dataset.onClick = 'rtm:goLine';
        link.dataset.line = String(at);
        link.textContent = m[0];
        frag.append(link);
        last = m.index + m[0].length;
      }
      frag.append(node.data.slice(last));
      node.replaceWith(frag);
    }
  }

  /** Line n of the model text: on the Model tab, scrolled to, selected whole, the keyboard in it. */
  function goLine(n) {
    const ta = $('rtmText');
    // Named in a window over the page, that is shut: the line is under it.
    const over = document.querySelector('dialog[open]');
    if (over) over.close();
    const lines = ta.value.split('\n');
    if (!(n >= 1 && n <= lines.length)) return;
    if (state.tab !== 'model') showTab('model');
    let start = 0;
    for (let i = 0; i < n - 1; i += 1) start += lines[i].length + 1;
    ta.focus({ preventScroll: true });
    ta.setSelectionRange(start, start + lines[n - 1].length);
    const lh = parseFloat(getComputedStyle(ta).lineHeight) || 18;
    ta.scrollTop = Math.max(0, (n - 1) * lh - ta.clientHeight / 3);
  }

  /*
    THE LINE UNDER THE TEXT says what the caret is on. On a name -- a
    species, a parameter, a table -- where it is used: every line that names
    it, said in words,
    each line a link that puts the caret on the name there. The lines are
    marked beside the line numbers and, with the colouring on, the name in
    the text itself, through the CSS Custom Highlight API: ranges over the
    coloured copy, so that nothing in it is rewritten and it still lines up
    with the text to the pixel. On a word of the language, what it means
    (rtm-words.js), the other values a setting might have, each to be put in
    by a press, and where the Help says more; on a number, which it is and
    the way to a slider for it (rtm-ui-tune.js). All of it is read from the
    text as it stands, so a text that does not compile is read too.

    The line under the text keeps two lines' height, so that the text box
    stays where it is as the caret goes from name to name: a kind of line
    past USES_MANY lists its first USES_FIRST and "and 16 more", which lists
    them all. A line whose rate reads a species is said only where the line
    does not make it or use it up: every rate in a model like the built-in
    one reads what its line uses up, and saying so would say each line twice.
  */
  const USES_MANY = 6;
  const USES_FIRST = 4;
  const USE_MARK = 'rtm-use';
  /** What a line does with the name, in the order the sentence says it: [role, of one line, of several]. */
  const USE_WORDS = {
    species: [
      ['listed', 'in the list of species on', 'in the list of species on'],
      ['start', 'its starting amount set on', 'its starting amounts set on'],
      ['added', 'added on', 'added on'],
      ['made', 'made on', 'made on'],
      ['usedUp', 'used up on', 'used up on'],
      ['removed', 'removed on', 'removed on'],
      ['both', 'on both sides of', 'on both sides of'],
      ['twoWay', 'in the two-way reaction on', 'in the two-way reactions on'],
      ['read', 'read by the rate on', 'read by the rates on'],
      ['equilibrium', 'in the equilibrium on', 'in the equilibria on'],
      ['phase', 'in the phase on', 'in the phases on'],
      ['output', 'read by the output on', 'read by the outputs on'],
      ['data', 'measured, in the data on', 'measured, in the data on'],
      ['other', 'also on', 'also on'],
    ],
    parameter: [['set', 'set on', 'set on'], ['used', 'used on', 'used on']],
    table: [['table', 'given on', 'given on'], ['used', 'read on', 'read on']],
  };
  // The roles that say a species does something, and what is said where it does none.
  const USE_ACTS = ['added', 'made', 'usedUp', 'removed', 'both', 'twoWay', 'read', 'equilibrium', 'phase', 'output'];
  const USE_IDLE = {
    species: 'no line makes it, uses it up or reads it',
    parameter: 'used on no line',
    table: 'read on no line',
  };
  const USE_TERMS = ['added', 'made', 'usedUp', 'removed', 'both', 'twoWay'];

  let usesNames = { text: null, names: null };   // the text's names, read again when the text changes
  let usesNow = null;                             // what the line under the text shows of a name: RtmModel.usesOf's
  let usesDrawn = null;
  let usesOpen = '';                              // kind|name whose lines are all listed
  let usesFrame = 0;
  state.useLines = new Set();                       // the lines marked beside the line numbers

  /** Once a frame at most: the caret moves many times a frame while a selection is dragged. */
  function scheduleUses() {
    if (usesFrame) return;
    usesFrame = requestAnimationFrame(() => { usesFrame = 0; showUses(); });
  }

  function showUses() {
    const ta = $('rtmText');
    const box = $('rtmUses');
    if (!ta || !box || typeof RtmModel === 'undefined' || !RtmModel.usesOf) return;
    const text = ta.value;
    if (usesNames.text !== text) usesNames = { text, names: RtmModel.namesOf(text) };
    const [from, to] = [ta.selectionStart, ta.selectionEnd];
    const word = RtmWords.wordAt(text, from, to);
    const at = RtmModel.nameAt(text, from, to, usesNames.names);
    usesNow = at ? RtmModel.usesOf(text, at.name, at.kind) : null;
    const number = at || to > from ? null : ui.tuneOffer(text, word && word.valueAt !== undefined ? word.valueAt : from);
    // All of a name's lines stay listed while the caret stays on it.
    if (!usesNow || usesOpen !== `${usesNow.kind}|${usesNow.name}`) usesOpen = '';
    const here = text.slice(0, ta.selectionStart).split('\n').length;
    // A species' name as the page reads it, whose digits and sign say what it is made of and its charge.
    const as = usesNow && usesNow.kind === 'species' ? RtmChecks.readAs(text, usesNow.name) : '';
    const key = usesNow ? `${usesNow.kind}|${usesNow.name}|${as}|${usesOpen === `${usesNow.kind}|${usesNow.name}`}|${here}|`
      + usesNow.places.map((p) => `${p.line}:${p.start}`).join(',') : JSON.stringify([word, number, textUnit().symbol]);
    if (key !== usesDrawn) {
      usesDrawn = key;
      if (usesNow || !(word || number)) drawUses(box, usesNow, here, as);
      else drawWord(box, word, number);
    }
    const lines = new Set(usesNow ? usesNow.places.map((p) => p.line) : []);
    if (lines.size !== state.useLines.size || [...lines].some((l) => !state.useLines.has(l))) {
      state.useLines = lines;
      renderLineNumbers();
    }
    markUses(usesNow);
    ui.markProblems();
  }

  /** The sentence under the text: the name, what it is read as, then what each kind of line does with it, each line a link. */
  function drawUses(box, uses, here, as) {
    box.replaceChildren();
    if (!uses) {
      box.textContent = 'Put the cursor on a name to see where it is used, or on another word to see what it means.';
      return;
    }
    const name = document.createElement('strong');
    name.textContent = uses.name;
    // The name changed at every one of these places (rtm-ui-edit.js renameOpen).
    const rename = document.createElement('button');
    rename.type = 'button';
    rename.className = 'rtm-line-link rtm-rename-link';
    rename.dataset.onClick = 'rtm:rename';
    rename.textContent = 'rename…';
    box.append(name, ' ', rename, ' — ', as);
    const open = usesOpen === `${uses.kind}|${uses.name}`;
    const terms = new Set(USE_TERMS.flatMap((r) => uses.roles[r] || []));
    let said = as ? 1 : 0;
    for (const [role, one, several] of USE_WORDS[uses.kind]) {
      let lines = uses.roles[role] || [];
      if (role === 'read' && uses.kind === 'species') lines = lines.filter((l) => !terms.has(l));
      if (!lines.length) continue;
      if (said) box.append(' · ');
      said += 1;
      box.append(`${lines.length === 1 ? one : several} `);
      if (lines.length === 1) {
        box.append(useLink(lines[0], `line ${lines[0]}`, here));
        continue;
      }
      box.append('lines ');
      const shown = open || lines.length <= USES_MANY ? lines : lines.slice(0, USES_FIRST);
      shown.forEach((l, i) => {
        if (i) box.append(i === shown.length - 1 && shown.length === lines.length ? ' and ' : ', ');
        box.append(useLink(l, String(l), here));
      });
      if (shown.length < lines.length) {
        const more = document.createElement('button');
        more.type = 'button';
        more.className = 'rtm-line-link';
        more.dataset.onClick = 'rtm:usesMore';
        more.textContent = `${lines.length - shown.length} more`;
        box.append(' and ', more);
      }
    }
    const acts = uses.kind === 'species' ? USE_ACTS : ['used'];
    if (!acts.some((r) => (uses.roles[r] || []).length)) box.append(said ? ' · ' : '', USE_IDLE[uses.kind]);
  }

  /** What a word means, and which number the caret is on: the word, its sentence, the value it has and the others it might, the ways on. */
  function drawWord(box, word, number) {
    const u = textUnit();
    const strong = (text) => { const b = document.createElement('strong'); b.textContent = text; return b; };
    const link = (text, data) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'rtm-line-link';
      Object.assign(b.dataset, data);
      b.textContent = text;
      return b;
    };
    const says = (text) => text.replace(/\{unit\}/g, u.symbol).replace(/\{units\}/g, u.plural);
    const parts = [];
    if (word) {
      parts.push([strong(word.name), ` — ${says(word.says)}`]);
      const v = word.value;
      if (v) {
        parts.push([strong(v.word), `: ${says(v.says)}`]);
        const others = v.others.map((o) => {
          const put = link(o, { word: o, from: v.start, to: v.end, name: word.name });
          put.dataset.onClick = 'rtm:putWord';
          return put;
        });
        if (others.length) parts.push(['or ', ...others.flatMap((b, i) => (i ? [', ', b] : [b]))]);
      }
    } else parts.push([strong(number.written), ` — ${number.label}`]);
    if (number) {
      const tune = link('try other numbers…', { what: number.what });
      tune.dataset.onClick = 'rtm:tuneThis';
      parts.push([tune]);
    }
    if (word) {
      const more = link('Help', { help: word.help });
      more.dataset.onClick = 'rtm:wordHelp';
      parts.push([more]);
    }
    box.replaceChildren(...parts.flatMap((p, i) => (i ? [' · ', ...p] : p)));
  }

  /** Another value put in a setting's place, as if typed, and the caret on it. */
  function putWord({ word, from, to, name }) {
    const ta = $('rtmText');
    ui.typeOver(Number(from), Number(to), word, { tag: { label: `The change of ${name}` } });
    ta.focus({ preventScroll: true });
    ta.setSelectionRange(Number(from), Number(from) + word.length);
    scheduleUses();
  }

  /** A line the name is on, as a link that puts the caret on the name there; the caret's own line in bold. */
  function useLink(line, label, here) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = line === here ? 'rtm-line-link here' : 'rtm-line-link';
    b.dataset.onClick = 'rtm:goUse';
    b.dataset.line = String(line);
    b.textContent = label;
    return b;
  }

  /** The name on line n, selected, the keyboard in the text; scrolled to only where the line is out of view. */
  function goUse(n) {
    const ta = $('rtmText');
    const p = usesNow && usesNow.places.find((q) => q.line === n);
    if (!p) { goLine(n); return; }
    const lines = ta.value.split('\n');
    let start = 0;
    for (let i = 0; i < n - 1; i += 1) start += lines[i].length + 1;
    if (state.tab !== 'model') showTab('model');
    ta.focus({ preventScroll: true });
    ta.setSelectionRange(start + p.start, start + p.end);
    const lh = parseFloat(getComputedStyle(ta).lineHeight) || 18;
    const pad = parseFloat(getComputedStyle(ta).paddingTop) || 0;
    const top = pad + (n - 1) * lh;
    if (top < ta.scrollTop || top + lh > ta.scrollTop + ta.clientHeight) {
      ta.scrollTop = Math.max(0, (n - 1) * lh - ta.clientHeight / 3);
    }
    scheduleUses();
  }

  /** The name marked wherever it stands in the coloured copy: none where the colouring is off or the API missing. */
  function markUses(uses) {
    if (typeof Highlight !== 'function' || typeof CSS === 'undefined' || !CSS.highlights) return;
    const code = $('rtmHighlight') && $('rtmHighlight').firstElementChild;
    const ranges = [];
    // On the copy where it is drawn: coloured, or for Find's marks (rtm-ui-text.js).
    if (uses && (state.syntax || state.findOpen) && code) {
      for (const p of uses.places) {
        const el = code.children[p.line - 1];
        const r = el && textRange(el, p.start, p.end);
        if (r) ranges.push(r);
      }
    }
    if (ranges.length) CSS.highlights.set(USE_MARK, new Highlight(...ranges));
    else CSS.highlights.delete(USE_MARK);
  }

  /**
   * A range over characters start to end of an element's text, across the
   * spans the colouring split it into. A StaticRange, which stays as it was
   * made: Find marks thousands, and Safari's engine goes through every live
   * range of the page for each node taken off it.
   */
  function textRange(el, start, end) {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let from = null;
    let pos = 0;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const len = node.data.length;
      if (!from && start < pos + len) from = { startContainer: node, startOffset: start - pos };
      if (from && end <= pos + len) return new StaticRange({ ...from, endContainer: node, endOffset: end - pos });
      pos += len;
    }
    return null;
  }

  /*
    THE MODEL'S OWN DESCRIPTION: the comment its text begins with, before
    anything else in it. Its first line with words, written ## -- as
    MATLAB's %% starts a cell -- is its title, a rule of = or - before it
    left aside. Its lines run together into paragraphs, a line of only #
    between them; a line indented further than the rest -- a table of
    reactions, a formula -- keeps its line and its spacing; a rule of = or -
    alone, which only draws a box, is left out. { title, blocks: [{ pre,
    text }] }, empty where the text does not begin with a comment.
  */
  function modelAbout(text) {
    const raws = [];
    for (const raw of String(text || '').split(/\r?\n/)) {
      if (!raws.length && !raw.trim()) continue;
      if (!/^\s*#/.test(raw)) break;
      raws.push(raw);
    }
    let title = '';
    let words = false;
    const lines = [];
    for (const raw of raws) {
      const [, hashes, rest] = /^\s*(#+)(.*)$/.exec(raw);
      if (!rest.trim() || /^\s*([=\-*_~#+])\1{2,}\s*$/.test(rest)) { lines.push(''); continue; }
      if (!words && hashes.length >= 2) { title = rest.trim(); words = true; continue; }
      words = true;
      lines.push(rest.replace(/\s+$/, ''));
    }
    // The comment's own margin, the least indent of its words: a line indented further is a table's.
    const indents = lines.filter((l) => l.trim()).map((l) => /^ */.exec(l)[0].length);
    const margin = indents.length ? Math.min(...indents) : 0;
    const blocks = [];
    let cur = null;
    for (const l of lines) {
      if (!l.trim()) { cur = null; continue; }
      const body = l.slice(margin);
      const pre = /^\s/.test(body);
      if (!cur || cur.pre !== pre) { cur = { pre, lines: [] }; blocks.push(cur); }
      cur.lines.push(pre ? body : body.trim());
    }
    return {
      title,
      blocks: blocks.map((bl) => {
        if (!bl.pre) return { pre: false, text: bl.lines.join(' ') };
        // A table starts at its own left edge.
        const cut = Math.min(...bl.lines.map((l) => /^ */.exec(l)[0].length));
        return { pre: true, text: bl.lines.map((l) => l.slice(cut)).join('\n') };
      }),
    };
  }

  /*
    A long description is folded after its first paragraph, More opening the
    rest; a first paragraph that is long itself, after its first sentences.
    Long: more than ABOUT_LONG characters, the title aside. Folded, a long
    first paragraph shows its sentences up to ABOUT_LEAD characters, one at
    least -- cut at a word, with an ellipsis, only where that one is longer
    than ABOUT_LONG. Opened, it stays open until another description comes.
  */
  const ABOUT_LONG = 300;
  const ABOUT_LEAD = 200;
  let aboutOpen = false;
  let aboutKey = '';
  function aboutLead(text) {
    const ends = [];
    const re = /[.!?]["')\]]*(?=\s+["'(<A-Z0-9]|$)/g;
    for (let m = re.exec(text); m; m = re.exec(text)) ends.push(m.index + m[0].length);
    const within = ends.filter((e) => e <= ABOUT_LEAD);
    if (within.length) return text.slice(0, within[within.length - 1]);
    if (ends.length && ends[0] <= ABOUT_LONG) return text.slice(0, ends[0]);
    const at = text.lastIndexOf(' ', ABOUT_LEAD);
    return `${text.slice(0, at > 0 ? at : ABOUT_LEAD)}…`;
  }

  function renderAbout() {
    const box = $('rtmAbout');
    const { title, blocks } = modelAbout(state.text);
    const key = [title, ...blocks.map((bl) => bl.text)].join('\n');
    if (key !== aboutKey) { aboutKey = key; aboutOpen = false; }
    const long = blocks.reduce((n, bl) => n + bl.text.length, 0) > ABOUT_LONG;
    const first = blocks[0];
    const shown = !long || aboutOpen ? blocks
      : [first.pre || first.text.length <= ABOUT_LONG ? first : { pre: false, text: aboutLead(first.text) }];
    const els = [];
    if (title) {
      const h = document.createElement('p');
      h.className = 'rtm-about-title';
      h.textContent = title;
      els.push(h);
    }
    for (const bl of shown) {
      const el = document.createElement(bl.pre ? 'pre' : 'p');
      el.textContent = bl.text;
      els.push(el);
    }
    if (long) {
      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'rtm-more rtm-about-more';
      more.dataset.onClick = 'rtm:aboutMore';
      more.setAttribute('aria-expanded', String(aboutOpen));
      more.textContent = aboutOpen ? 'Less' : 'More';
      els.push(more);
    }
    redraw(box, els);
    box.hidden = !els.length;
  }

  /*
    WHAT THE PAGE SOLVES, said from the compiled model a sentence at a
    time: a batch, or a column, what it is a cut through, its layers and the
    rock behind it, and for how long; the
    species and the reactions with a rate law; what moves, and through which
    ends; the relations held at equilibrium and how, between activities or
    concentrations, with exchangers, surfaces, the electron, a gas, solid
    solutions; the temperature; parameters, tables, what is read at the
    clock; and how many equations that makes.
  */
  const factsOf = (m, own) => timesOf(m, () => factsIn(m, own));
  function factsIn(m, own) {
    const s = m.settings;
    const count = (n, one, many) => `${RtmLook.count(n)} ${n === 1 ? one : many || `${one}s`}`;
    const say = [];
    // The panel's time goes before the text's.
    const tend = own > 0 && own !== s.TEND ? `${fmtTime(own)}, as Simulated time says (the text: ${fmtTime(s.TEND)})` : fmtTime(s.TEND);
    if (m.transport) {
      // The layout in words: its kind, the number that shapes it, and a pinned surface layer when there is one.
      const g = m.grid || { kind: s.GRID };
      const shape = g.kind === 'log' ? `on a log grid, the last cell ${g.ratio}× the first`
        : g.kind === 'powerlaw' ? `on a power-law grid, exponent ${g.power}`
          : g.kind === 'faces' ? 'its faces as given' : g.kind === 'linear' ? 'evenly spaced' : `on a ${g.kind} grid`;
      const words = { number: fmtNumber, cells: (n) => count(n, 'cell') };
      const column = RtmColumn.what(m, words);
      say.push(`${column[0].toUpperCase()}${column.slice(1)}, ${shape}`
        + `${g.surface > 0 ? `, the first a surface layer ${RtmColumn.written(g.surface)} thick` : ''}, run for ${tend}.`);
      const made = RtmColumn.made(m, words);
      if (made) say.push(`${made}.`);
      if (!m.shape.plain) say.push(`What is in it, and what crosses its ends, is counted ${m.shape.counted.per}.`);
    } else {
      say.push(`A batch, one well-mixed water, run for ${tend}.`);
    }
    say.push(`${count(m.nspecies, 'species', 'species')} and ${m.nreactions ? count(m.nreactions, 'reaction') : 'no reactions'} `
      + 'with a rate law.');
    if (m.transport) {
      if (m.matrix) {
        // How the layers came out: the first, how they grow, and why the first is what it is -- the thing a reader most
        // needs to see of a layout worked out for them.
        const x = m.matrix;
        const why = { matched: 'worked out from the path', e: 'FARFCOMP’s rule', given: 'MATRIX_FIRST' }[x.rule] || '';
        say.push(`Behind each cell, rock in ${count(x.n, 'matrix layer')} to ${RtmColumn.written(x.total)}, ${x.grid}: the first `
          + `${RtmColumn.written(x.thickness[0], x.thickness[0], 3)}${why ? ` (${why})` : ''}${x.n > 1 ? `, growing by ${x.ratio.toFixed(3)}` : ''}; `
          + `porosity ${x.porosity}, ${fmtNumber(x.aw)} m² of wall per m³ of water.`);
        say.push(x.enters.length ? `${listOf(x.enters)} enter${x.enters.length === 1 ? 's' : ''} the rock.`
          : 'Nothing enters the rock.');
      }
      const moves = [];
      if (s.DIFFUSION) {
        moves.push(`${s.DIFFUSION === 2 ? 'Nernst-Planck diffusion' : 'diffusion'}`
          + `${s.DIFFUSION_GRADIENT === 'activity' ? ' down the activities' : ''}`);
      }
      if (s.ADVECTION && s.VELOCITY) {
        moves.push(`${s.ADVECTION_SCHEME === 'limited' ? 'limited ' : ''}advection at ${fmtNumber(s.VELOCITY)} m/${timeUnit(m).symbol}`
          + (RtmColumn.round(m) ? ` through the inner face, slower as the ${m.shape.geometry} widens` : '')
          + (m.travelTime ? `, a travel time of ${fmtTime(m.travelTime)}` : ''));
      }
      say.push(moves.length ? `Transport by ${moves.join(' and ')}${s.PECLET > 0 && s.ADVECTION ? `; Peclet number ${s.PECLET}` : ''}.`
        : 'Nothing moves between the cells.');
      // Each end by its name and what it does, in a few words.
      const does = {
        dirichlet: 'held at what it is given', neumann: 'nothing crosses it', robin: 'the flow carries in what it is given',
        free: 'the flow takes what it takes', 'semi-infinite': 'the column goes on past it',
        reservoir: 'a well-mixed water of its own, which reacts',
      };
      say.push(RtmColumn.solid(m) ? `It goes in to its ${m.shape.geometry === 'cylinder' ? 'axis' : 'middle'}, where nothing crosses.`
        : `The ${RtmColumn.round(m) ? 'inner face' : 'left end'} is ${s.LEFT}${does[s.LEFT] ? `: ${does[s.LEFT]}` : ''}.`);
      say.push(`The ${RtmColumn.round(m) ? 'outer face' : 'right end'} is ${s.RIGHT}${does[s.RIGHT] ? `: ${does[s.RIGHT]}` : ''}`
        + `${m.extra ? `, in ${count(m.extra.n, 'more cell')}` : ''}.`);
    }
    if (m.nequilibria) {
      const n = m.nequilibria;
      const h = m.heldEquilibria;
      const a = m.activity;
      // Without EQUILIBRATE a relation is in force only by a kf of its own.
      const idle = s.EQUILIBRATE ? 0 : n - m.nfast;
      say.push(!idle ? `${count(n, 'relation')} at equilibrium, which conserve${n === 1 ? 's' : ''} ${count(m.nconserved, 'total')}.`
        : `${idle < n ? `${count(m.nfast, 'relation')} at equilibrium, by the kf on ${m.nfast === 1 ? 'its line' : 'their lines'}, and ${idle}`
          : count(n, 'relation')} written, not in force: EQUILIBRATE is 0.`);
      if (m.speciated) {
        say.push(`The water is brought to equilibrium before the run starts, in ${count(m.speciated.iterations, 'iteration')}.`);
      }
      if (h) {
        say.push(`${h.relations === n ? (n === 1 ? 'It is' : 'All are') : `${h.relations} are`} held exactly at every step of `
          + `the run: ${count(h.species, 'species', 'species')} worked out from the totals in every cell`
          + `${h.minerals ? `, ${count(h.minerals, 'mineral')} at saturation while there is any` : ''}`
          // MINERALS = complementarity: all of them, or some, held by one equation with no events.
          + `${h.complementarity ? (h.complementarity === h.minerals ? `, held by complementarity with no events`
            : `, ${h.complementarity} of them held by complementarity with no events`) : ''}.`);
      }
      if (a && idle < n) {
        const name = { davies: 'Davies', sit: 'SIT', pitzer: 'Pitzer', llnl: 'LLNL’s B-dot' }[a.kind] || 'Debye–Hückel';
        const own = [
          ...(a.kind === 'sit' ? [`${count(a.sit, 'pair')} in <SIT>`] : []),
          ...(a.kind === 'pitzer' && a.pitzer ? [`${count(a.pitzer.params, 'parameter')} in <PITZER>`
            + `${a.pitzer.macinnes ? ', MacInnes scaled' : ''}`] : []),
        ];
        // Volumes that correct no log K say so, unless <CONDUCTANCE> makes the density of them.
        const vol = !a.volumes || (a.volumes.idle && a.conductance) ? ''
          : a.volumes.idle ? '; log K at 1 atm: the molar volumes in <VOLUMES> correct nothing'
            : `; log K at the pressure from ${count(a.volumes.given, 'molar volume')} in <VOLUMES>`;
        say.push(`The relations hold between activities, by ${name} at `
          + `${typeof a.temperature === 'number' ? `${a.temperature}\u00a0°C` : 'each cell’s temperature'}, for ${count(a.ions, 'ion')}`
          + `${own.length ? `, with ${own.join(', ')}` : ''}${vol}.`);
        if (a.conductance) say.push('The conductance, the density and the viscosity come from <CONDUCTANCE>.');
      } else if (idle < n) {
        say.push('The relations hold between concentrations: no activity coefficients.');
      }
      if (m.exchange) {
        say.push(`${count(m.exchange.species, 'species', 'species')} on the exchanger${m.exchange.exchangers.length === 1 ? ''
          : 's'} ${m.exchange.exchangers.join(', ')}, by Gaines–Thomas.`);
      }
      if (m.surface) {
        const pots = (m.surface.potentials || []).map((pp) => `${pp.plane !== null && pp.plane !== undefined
          ? `CD-MUSIC's plane ${pp.plane} ` : 'the double layer\'s '}potential ${pp.name}${pp.psi ? ` at ${fmtMv(pp.psi)} to start with` : ''}`);
        say.push(`${count(m.surface.species, 'species', 'species')} on ${m.surface.sites.length === 1 ? 'a surface'
          : `${m.surface.sites.length} kinds of surface site`} (${m.surface.sites.join(', ')}), each with its fraction of the `
          + `sites for its activity${pots.length ? `; ${pots.join(', ')}` : ''}.`);
      }
      if (m.redox) {
        say.push(`${count(m.redox.relations, 'relation')} tied to the electron ${m.redox.name}`
          + `${m.redox.pe ? `, pe ${fmtPe(m.redox.pe)} ${m.redox.fixed ? 'held' : 'at the start'}` : ''}.`);
      }
      if (m.gas) {
        say.push(`${m.gas.species.join(', ')} in a gas phase ${m.gas.fixed === 'volume'
          ? `of ${fmtNumber(m.gas.volume)} L to each kg of water, each gas at n R T/V${m.gas.follows
            ? ', the water at the pressure of them all as it goes' : ''}`
          : `at ${fmtNumber(m.gas.pressure)} atm, a bubble while the water holds its gases at that between them`}.`);
      }
      for (const ss of m.solidSolutions || []) {
        say.push(`The solid solution ${ss.name} (${ss.members.join(', ')}), ${ss.binary
          ? `a0 ${fmtNumber(ss.binary.a0)} and a1 ${fmtNumber(ss.binary.a1)} at 25 °C${ss.binary.gap ? ', a miscibility gap' : ''}`
          : 'ideal'}, there while the water is saturated in it.`);
      }
    }
    // The water taken away, or added (EVAPORATION): what is left of it at the end, and what that does to the rest -- of a
    // water with no relation at equilibrium as of one with them; the minerals named where the model has any.
    if (m.evaporation) {
      const E = m.evaporation;
      const tu = timeUnit(m);
      const left = 1 - E * ((m.settings && m.settings.TEND) || 0);
      say.push(`The water ${E > 0 ? 'taken away' : 'added'} at ${fmtNumber(Math.abs(E))} kg to each kg there was at the start `
        + `in each ${tu.name}, ${fmtNumber(left)} kg of it left at the end: everything in it ${E > 0 ? 'concentrates' : 'is diluted'} `
        + `as it goes${m.minerals ? ', the minerals with it' : ''}.`);
    }
    // The temperature, where it goes with the cell or the time, and the log K that follow it.
    const T = m.temperature;
    if (T && (T.varies || T.relations || T.phases)) {
      // A number and its unit kept on one line.
      const range = T.start ? (T.start[0] === T.start[1] ? `${fmtNumber(T.start[0])}\u00a0°C`
        : `${fmtNumber(T.start[0])} to ${fmtNumber(T.start[1])}\u00a0°C`) : '';
      const how = !T.varies ? `${fmtNumber(T.given)}\u00a0°C`
        : `${T.given}: ${range}${T.cells ? ' from cell to cell' : ''}`
          + `${T.clock ? `${T.cells ? ', ' : ' '}at the start, and it goes with time` : ''}`;
      const k = T.relations + T.phases;
      say.push(`The temperature is ${how}${k ? `; ${k} log K ${k === 1 ? 'follows' : 'follow'} it, by dH or an analytic `
        + 'expression' : ''}.`);
    }
    if (m.nparameters) say.push(`${count(m.nparameters, 'parameter')}: ${m.parameters.join(', ')}.`);
    if (m.tables && m.tables.length) say.push(`${count(m.tables.length, 'table')}: ${m.tables.join(', ')}.`);
    // A release history, or anything else a rate law reads at the clock, and
    // the corners the run is started again at so that none is stepped over.
    if (m.clockTables && m.clockTables.length) {
      const corners = m.breaks - (m.inflowBreaks || 0);
      say.push(`Read at the clock: ${listOf(m.clockTables.map((c) => c.name))}`
        + (corners > 0 ? `, the run started again at ${count(corners, 'corner')} up to TEND` : '') + '.');
    }
    // The water at the left end as <INFLOW> changes it: where, and that the run is started again there.
    if (m.inflowWaters && m.inflowWaters.length > 1) {
      const at = m.inflowWaters.slice(1).map((w) => fmtTime(w.from));
      say.push(`The water at the left end changes at ${listOf(at)} (<INFLOW>), the run started again there.`);
    }
    // A species held in some cells only; one held everywhere is in its line.
    for (const h of m.held || []) {
      const c = h.cells;
      const contiguous = c.every((v, k) => k === 0 || v === c[k - 1] + 1);
      const where = c.length === 1 ? `cell ${c[0]}`
        : contiguous ? `cells ${c[0]}–${c[c.length - 1]}` : count(c.length, 'cell');
      say.push(`${h.species} is held in ${where}.`);
    }
    if (m.anyMass) say.push('A mass matrix is in force.');
    say.push(`${count(m.states, 'equation')} to solve, with ${count(m.nnz, 'non-zero')} in their Jacobian.`);
    return say;
  }

  function renderFacts() {
    renderAbout();
    const el = $('rtmFacts');
    const m = state.compiled;
    $('rtmEquationsGo').hidden = !m;
    if (!m) {
      const wrong = state.problems.filter((p) => p.tone === 'error');
      const at = wrong.find((p) => p.line);
      el.textContent = !state.compileError ? 'Not compiled yet.'
        : `The model does not compile${wrong.length > 1 ? `: ${wrong.length} mistakes, the first on` : at ? ':' : '.'}${at ? ` line ${at.line}.` : ''}`;
      linkLines(el);
      return;
    }
    // The unit labels follow the model: a run in years should not be asked
    // for a "from" time in seconds.
    const u = textUnit();
    $('rtmTendUnit').textContent = u.clock ? `${u.plural}, on the model's clock; blank uses TEND from the text`
      : `${u.plural}, or with a unit; blank uses TEND from the text`;
    $('rtmHmaxUnit').textContent = `${u.plural}; 0: a tenth of the run for the NDF, no limit for the ports`;
    $('rtmH0Unit').textContent = `${u.plural}; 0: chosen from the derivative at the start`;
    // The charts' time: in the model's unit, or in pore volumes where the water flows; each "from" in it.
    renderTimeIn();
    el.replaceChildren(...factsOf(m, tendGiven()).map((t) => {
      const p = document.createElement('p');
      p.textContent = t;
      return p;
    }));
  }

  /* ---------------------------------------------------------------------
     Running
     --------------------------------------------------------------------- */
  /*
    WHAT THE RUN THAT IS GOING ON HAS COME TO, as its worker hands it over
    every two seconds (rtmHandOver in rtm-worker.js). Stop ends the worker,
    and a worker may break down with its memory full after an hour: this is
    then what there is of the run, and it is drawn as far as it goes. No more
    is held than PARTS_MOST: past that, every other point is let go.
  */
  const PARTS_MOST = 64e6;    // bytes
  let going = null;           // { given, m, started, tend, parts: [{ t, y, between }], width, held, nsteps, before }, or null; m, the model run
  function takePart(run, { t, y, between, nsteps, tend }) {
    run.parts.push({ t, y, between });
    run.width = y.length / t.length;
    run.held += y.byteLength;
    run.nsteps = nsteps;
    run.tend = tend;
    if (run.held <= PARTS_MOST) return;
    const { width } = run;
    run.held = 0;
    run.parts = run.parts.map((p, i) => {
      // The newest point stays: it is where the run had come to.
      const keep = Array.from(p.t.keys()).filter((k) => k % 2 === 0 || (i === run.parts.length - 1 && k === p.t.length - 1));
      const y2 = new Float64Array(keep.length * width);
      keep.forEach((k, j) => y2.set(p.y.subarray(k * width, (k + 1) * width), j * width));
      run.held += y2.byteLength;
      return { t: Float64Array.from(keep, (k) => p.t[k]), y: y2, between: Uint8Array.from(keep, (k) => p.between[k]) };
    });
  }
  /** Its parts as one: { t, y, between }. */
  function partsOf(run) {
    const n = run.parts.reduce((s, p) => s + p.t.length, 0);
    const all = { t: new Float64Array(n), y: new Float64Array(n * run.width), between: new Uint8Array(n) };
    let at = 0;
    for (const p of run.parts) {
      all.t.set(p.t, at);
      all.y.set(p.y, at * run.width);
      all.between.set(p.between, at);
      at += p.t.length;
    }
    return all;
  }

  /**
   * A run cut short, drawn as far as it had come: by Stop (`why`: { kind: 'stopped' }), or because the worker broke down (`error` says how). What
   * is drawn of a point the next worker works out. False where nothing had come, or where there is something newer by now.
   */
  async function cutShort(run, why, error = '') {
    if (!run || !run.parts.length) return false;
    const { given, m, tend, nsteps, started, before } = run;
    const { modelNumber, runNumber } = state;
    const ms = Date.now() - started;
    const all = partsOf(run);
    run.parts = [];
    const ended = { reached: all.t[all.t.length - 1], asked: tend, why, error };
    timesOf(m, () => setStatus(`${why ? 'Stopped' : 'The run broke off'} at ${fmtTime(ended.reached)} of ${fmtTime(tend)}: drawing what it had come to…`));
    let part;
    try {
      part = await request({ type: 'cut', text: given.text, solver: given.solver, nsteps, ended, ...all });
    } catch (e) {
      ignoreFailure('what a run had come to', e);
      return false;
    }
    if (state.modelNumber !== modelNumber || state.runNumber !== runNumber || (going && going !== run)) return false;
    state.result = part;
    state.ran = { ...given, at: Date.now(), ms };
    state.runMs = null;
    state.failed = { ...given, model: m, ...ended, partial: true };
    state.runBefore = before;
    afterRun(part, ms, true);
    ui.sumOf(state.ran);
    ui.ranNow();
    // The text went on being written: what the page knows of it is of the text as it is.
    if (state.text !== given.text) scheduleCompile(0);
    setStatus(`${why ? 'Stopped' : 'The run broke off'} at ${fmtTime(ended.reached)} of ${fmtTime(tend)}, after ${nsteps.toLocaleString('en')} steps. What it had come to is drawn.${
      why ? '' : ` ${error[0].toUpperCase()}${error.slice(1)}`}`, why ? 'warn' : 'error');
    return true;
  }

  /** What was on show before a run that ended before its time, drawn again. */
  function showBefore() {
    const { runBefore: was } = state;
    if (!was || state.running) return;
    state.failed = null;
    showRun(was);
    setStatus(`This is the run of ${asideWhen(was.at)}, which was drawn before the one that ended too soon.`, 'ok');
  }

  /**
   * What a run that goes on is headed for, in the status line: how long there is left to wait, once that is known, or that the steps it is allowed
   * will not take it to its end. Worked out anew every two seconds.
   */
  function headedFor(run) {
    const seen = [];
    let said = '';
    let due = 0;
    return (t, tend, nsteps, w) => {
      seen.push({ w, t, n: nsteps });
      if (seen.length > 600) seen.splice(0, seen.length, ...seen.filter((s, i) => i % 2 === 0));
      if (w < due) return said;
      due = w + 2000;
      const { maxSteps } = run.given.solver;
      const { left, ends } = RtmAccount.pace(seen, { tend, maxSteps });
      said = ends !== null ? `; at this pace the ${maxSteps.toLocaleString('en')} steps it is allowed end at about ${fmtTime(Number(ends.toPrecision(2)))}`
        : left !== null ? `, ${RtmAccount.waitWords(left)} left` : '';
      return said;
    };
  }

  /**
   * The model run, and what it gives drawn. `trial` is a text to run in place
   * of the one in the page -- that one with a number of it moved
   * (rtm-ui-tune.js): the run compiles it itself, and nothing is said until
   * it is done or has taken a while, as the next may follow in a tenth of a
   * second. state.runMs is how long the last whole run took, drawing and all.
   */
  async function run({ trial = null } = {}) {
    if (state.running) return;
    let solver;
    try { solver = solverPayload(); } catch (e) { setStatus(e.message, 'error'); return; }
    if (trial === null) {
      const model = state.modelNumber;
      if (state.compiling === state.text) setStatus('Compiling the model, which is run as soon as that is done…');
      if (!(await compile())) { ui.toFirstProblem(); return; }
      // Another model since, which has not been asked to run; or Run pressed twice before the first press's compile was back: one run.
      if (state.modelNumber !== model || state.running) return;
    }
    // Asked of the model as it is now compiled: one of the methods may not take it.
    const refusal = methodRefusal(solver.method);
    if (refusal) { setStatus(refusal, 'error'); return; }
    const text = trial === null ? state.text : trial;
    // The model run, for the unit its times are said in: the text may be given another while it goes on.
    const m = state.compiled;

    // What this run is given, kept with its result: the panel can be changed
    // while a run is going, and what is saved must say what was solved. A run
    // that fails with nothing to show leaves the one on show, and its text.
    const given = { solver, text, of: state.text };

    state.running = true;
    state.failed = null;
    const begun = () => {
      $('rtmRun').disabled = true;
      $('rtmVerify').disabled = true;
      $('rtmStop').disabled = false;
      setProgress(0);
      setStatus(`Running ${methodLabel()}…${inlineWarning()}`);
    };
    const later = trial === null ? 0 : setTimeout(begun, 300);
    if (trial === null) begun();
    // Inline, the run blocks everything that follows, so the bar and the line
    // above it have to reach the screen first or they never appear at all.
    if (worksInline()) await repaint();
    const started = Date.now();
    // The last whole run of this text: to come back to, should this one end before its time and be drawn in its place.
    const { result: r0, ran: ran0 } = state;
    const whole = r0 && ran0 && !r0.ended ? { ...ran0, result: r0 } : state.runBefore;
    const before = trial === null && whole && whole.text === text ? whole : null;
    const mine = { given, m, started, tend: 0, parts: [], width: 0, held: 0, nsteps: 0, before };
    going = mine;
    const headed = headedFor(mine);
    const far = (t, { tend, nsteps, ms }) => {
      setProgress(Math.min(1, t / tend));
      timesOf(m, () => setStatus(`Running ${methodLabel()}: ${fmtTime(t)} of ${fmtTime(tend)}, ${nsteps.toLocaleString('en')} steps${headed(t, tend, nsteps, ms)}`));
    };
    try {
      // Handed over as it goes, where there is a worker to stop; not a number being tried, which the next one follows.
      const reply = await request({ type: 'run', text, solver, hands: trial === null && !worksInline() }, (p) => {
        if (p.type === 'kept') takePart(mine, p);
        far(p.type === 'kept' ? p.t[p.t.length - 1] : p.t, p);
      });
      state.result = reply;
      state.ran = { ...given, at: Date.now(), ms: Date.now() - started };
      state.runBefore = null;
      clearTimeout(later);
      afterRun(reply, state.ran.ms);
      state.runMs = Date.now() - started;
      ui.sumOf(state.ran);
      ui.ranNow();
      ui.copyRest();
    } catch (e) {
      clearTimeout(later);
      if (e.broke && await cutShort(mine, null, e.message)) return;
      const ended = e.partial ? e.partial.ended : { reached: 0, asked: e.asked, why: e.why, error: e.message };
      if (e.partial) {
        state.result = e.partial;
        state.ran = { ...given, at: Date.now(), ms: Date.now() - started };
        state.runBefore = before;
        afterRun(e.partial, state.ran.ms, true);
        ui.sumOf(state.ran);
      }
      state.failed = { ...given, model: m, ...ended, partial: !!e.partial };
      setProgress(null);
      setStatus(ui.failedWords(state.failed, e.partial || null), 'error');
      linkLines($('rtmStatus'), trial === null ? null : () => 0);
    } finally {
      if (going === mine) going = null;
      state.running = false;
      $('rtmRun').disabled = false;
      $('rtmVerify').disabled = false;
      $('rtmStop').disabled = true;
      ui.renderTune();
      ui.tellRun();
    }
  }

  /** A run made before, drawn as it was: `at`, when; `ms`, how long it took. */
  function showRun({ result, text, solver, at, ms }) {
    state.result = result;
    state.runBefore = null;
    state.ran = { solver, text, of: state.text, at, ms };
    state.runMs = result.ended ? null : ms || null;
    afterRun(result, ms || 0, true);
    ui.sumOf(state.ran);
    ui.tellRun();
  }

  function afterRun(reply, ms, partial) {
    setProgress(null);
    profilePlayer.stop();
    compPlayer.stop();
    // A check is of the run it checked.
    state.checkNow = null;
    state.compiled = reply.model;
    // A look at the run before this one, through PHREEQC, stays on its tab and says which run it is.
    state.runNumber++;
    drawAll([
      renderFacts, renderBeside, infoRefresh,
      // Nothing ticked is in this model: what has been measured or moves most in it, ticked; and the charts along the column on
      // something that is not the same all along it. A clock that is no time: a linear axis.
      () => { tickMoving(reply); openAlong(reply); clockBegins(reply); },
      renderSeriesList, renderCells, renderProfileSpecies, renderGradSpecies, renderUnits, renderComp, renderDg, renderSw, renderFit, renderUn,
      // The run against what was measured, where it is open; else when its tab is shown.
      () => { if (state.tab === 'fit') drawFit(); else renderFitShow(); },
      pqRenderView,
      // Drawn on the tab in sight: the one an example asks for, opened first, or the one the reader is on.
      () => { if (partial || !openExampleView()) drawRun(); },
    ]);
    if (partial) return;
    // A model of the reader's own gets a picture of what it draws, for its card.
    mineDrawn();
    const st = reply.stats || {};
    /*
      A fixed species is held at the value it was given, because its row in
      both the right-hand side and the Jacobian is exactly zero and so its
      answer is that value. The solver still leaves round-off in it -- about
      1e-13 on the built-in model -- which the worker writes back out. That is
      arithmetic, not chemistry, and worth a word only if it is ever big
      enough to be something else.
    */
    const drift = reply.heldDrift > 1e-8
      ? ` A fixed species moved by ${reply.heldDrift.toExponential(1)} before being held, `
        + 'which is more than round-off: check the tolerances.'
      : '';
    // The switching solvers say which of their methods took the steps.
    const methods = methodSteps(st);
    // Started again at the corners of a table read at the clock: said, since
    // it is what a run with a release history spends its first steps on.
    // Where <INFLOW> changes the water at the left end, there too.
    const inflowChanges = reply.model && reply.model.inflowWaters ? reply.model.inflowWaters.length - 1 : 0;
    const anyTables = !!(reply.model && reply.model.clockTables && reply.model.clockTables.length);
    const restarts = !st.breaks ? ''
      : !inflowChanges ? `, started again at ${st.breaks.toLocaleString('en')} table corner${st.breaks === 1 ? '' : 's'}`
        : `, started again at ${st.breaks.toLocaleString('en')} time${st.breaks === 1 ? '' : 's'} where ${anyTables
          ? 'a table turns or ' : ''}the water at the left end changes`;
    // Minerals held at saturation: when one dissolved away or precipitated,
    // the run stopped there and went on; the first and the last are named.
    const ev = reply.events || [];
    const said = (e) => `${e.what} at ${fmtTime(e.t)}`;
    const minerals = !ev.length ? ''
      : ev.length === 1 ? ` ${said(ev[0])}.`
        : ` ${ev.length.toLocaleString('en')} mineral changes, from “${said(ev[0])}” to “${said(ev[ev.length - 1])}”.`;
    // A mineral shown as the run did not hold it: said, and the line marked.
    const unheld = asHeldWords(reply);
    // What nothing in the model could have made, or a sum that does not close: said over the charts, line and all.
    const look = ui.accountSaid(reply) ? ' Not all of it can be so: see what is said over the charts.' : '';
    setStatus(`Done in ${(ms / 1000).toFixed(2)} s — ${(st.nsteps || 0).toLocaleString('en')} steps `
      + `(${(st.nfailed || 0).toLocaleString('en')} rejected)${methods ? `: ${methods}` : ''}${restarts}, ${reply.n.toLocaleString('en')} points kept.`
      + `${look}${minerals}${drift}${unheld ? ` ${unheld}` : ''}`, drift || unheld || look ? 'warn' : 'ok');
  }

  /**
   * The switching solvers' account of a run, in words: which of their
   * methods took how many of the steps, and how often they changed between
   * them -- "Vern7 11 steps, NDF 1874; 1 switch". facsimile.html and
   * Kompartment say it the same way. Null for every other method.
   */
  function methodSteps(st) {
    if (!st || !st.stepsBy) return null;
    const parts = Object.entries(st.stepsBy).map(([name, k], i) => `${name} ${k.toLocaleString('en')}${i === 0 ? ` step${k === 1 ? '' : 's'}` : ''}`);
    const sw = st.switches || 0;
    return `${parts.join(', ')}; ${sw} switch${sw === 1 ? '' : 'es'}`;
  }

  function stop() {
    if (state.compiling && !state.running) { stopCompile(); return; }
    // Nothing of the solver's to stop: what PHREEQC is at.
    if (!state.running && !state.dgBusy && !state.dgBoundsAsked && !state.dgLadderAsked) { pqStop(); return; }
    const cut = going;
    going = null;
    stopMany();
    endWorker();
    ui.tuneStopped();
    state.running = false;
    // A sweep or a diagram stopped with the worker: what waited on it never hears, so its buttons come back here.
    state.swBusy = false;
    state.dgBusy = false;
    // Boundaries stopped are not asked for again: the map stays as its points.
    if (state.dgBoundsAsked) state.dgBoundsAsked.res.bounds.set(state.dgBoundsAsked.sig, null);
    state.dgBoundsAsked = null;
    if (state.dgLadderAsked) state.dgLadderAsked.kept.set(state.dgLadderAsked.sig, null);
    state.dgLadderAsked = null;
    state.fitBusy = false;
    state.unBusy = false;
    // A check stopped is not made: Check the run comes back under the table.
    const checked = state.checkBusy;
    state.checkBusy = null;
    if (checked) drawEvery(state.result);
    $('rtmSwGo').disabled = false;
    $('rtmDgGo').disabled = false;
    $('rtmFitGo').disabled = false;
    $('rtmUnGo').disabled = false;
    $('rtmRun').disabled = false;
    $('rtmVerify').disabled = false;
    $('rtmStop').disabled = true;
    setProgress(null);
    setStatus('Stopped.');
    cutShort(cut, { kind: 'stopped' }).then((drawn) => { if (drawn) { ui.renderTune(); ui.tellRun(); } });
  }

  /** A slow compile stopped: the text stays as it is, uncompiled, until it is changed or run. */
  function stopCompile() {
    endWorker(true);
    // What waits for its answer, Run too, waits no more: there will be none.
    underWay = null;
    state.compiling = null;
    markCompiling(null);
    state.mostEquations = 0;
    state.compiled = null;
    state.compileError = null;
    ui.showProblems([], 'warn');
    $('rtmStop').disabled = true;
    renderFacts();
    setStatus('Stopped: the model is not compiled. It is when the text is changed, or by Run.', 'warn');
  }

  /* ---------------------------------------------------------------------
     Checking the Jacobian
     --------------------------------------------------------------------- */
  async function verify() {
    if (state.running) return;
    const { text, tab, modelNumber } = state;
    setStatus('Checking the Jacobian…');
    try {
      const reply = await request({ type: 'verify', text });
      // Another model since: this says nothing of that one.
      if (state.modelNumber !== modelNumber) return;
      state.verify = reply;
      renderVerify();
      // Its tab, unless whoever asked has gone on meanwhile, to another tab or to write in this one.
      const at = document.activeElement;
      const stays = state.tab !== tab || (!!at && at.matches('input, select, textarea') && !!at.closest('.rtm-pane'));
      if (!stays) showTab('jacobian');
      const bad = reply.checks.reduce((a, c) => a + c.ndiscrepancies, 0);
      const of = state.text === text ? '' : ' of the text as it was when you asked';
      setStatus(bad
        ? `${bad} entr${bad === 1 ? 'y' : 'ies'} of the Jacobian${of} disagree with a difference; see the Jacobian tab.`
        : `The Jacobian${of} agrees with a central difference everywhere it can be measured.${stays ? ' The Jacobian tab has the numbers.' : ''}`,
      bad ? 'error' : 'ok');
    } catch (e) {
      if (state.modelNumber === modelNumber) setStatus(`The check failed: ${e.message}`, 'error');
    }
  }

  function renderVerify() {
    const el = $('rtmVerifyOut');
    const v = state.verify;
    if (!v) { el.innerHTML = ''; return; }
    const rows = v.checks.map((c) => {
      const head = `<p><strong>${esc(c.label)}</strong>: ${c.checked.toLocaleString('en')} entries `
        + `compared, ${c.ndiscrepancies} disagreed`
        + (c.unresolvable ? `, ${c.unresolvable.toLocaleString('en')} too small beside the largest in `
          + 'their column for a difference to measure' : '') + '.</p>';
      if (!c.ndiscrepancies) return head;
      const body = c.discrepancies.map((d) => `<tr><td>${esc(d.row)}</td><td>${esc(d.col)}</td>`
        + `<td>${d.analytic.toExponential(4)}</td><td>${d.numeric.toExponential(4)}</td></tr>`).join('');
      return `${head}<table><thead><tr><th>d f[..]</th><th>/ d[..]</th><th>analytic</th>`
        + `<th>differenced</th></tr></thead><tbody>${body}</tbody></table>`;
    }).join('');
    el.innerHTML = rows;
  }

  /* ---------------------------------------------------------------------
     The Jacobian pattern
     --------------------------------------------------------------------- */
  /** The (row, column) pairs a block mask holds, worked out once per draw. */
  function blockCoords(mask, ns) {
    const out = [];
    for (let r = 0; r < ns; r++) {
      for (let c = 0; c < ns; c++) if (mask[r * ns + c]) out.push(r, c);
    }
    return out;
  }

  TABS.jacobian = { show: () => drawJacobianPattern(), plots: false };

  function drawJacobianPattern() {
    const canvas = $('rtmJacCanvas');
    const m = state.compiled;
    if (!canvas || !m) return;
    // The species' part: the totals of equilibria held throughout the run
    // come after them in the state and are not drawn.
    const n = m.speciesStates || m.states;
    const size = Math.min(620, Math.max(200, n));
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const css = getComputedStyle(document.documentElement);
    ctx.fillStyle = css.getPropertyValue('--bg-surface').trim() || '#fff';
    ctx.fillRect(0, 0, size, size);
    const accent = css.getPropertyValue('--color-kvot-accent').trim() || '#b5651d';
    const ink = css.getPropertyValue('--text-primary').trim() || '#222';
    const ns = m.nspecies;
    const scale = size / n;
    const dot = Math.max(1, Math.floor(scale));
    const note = $('rtmJacNote');

    /*
      The whole pattern is too big to post for a long column, but it has only
      three distinct blocks -- a cell against itself, and against each of its
      two neighbours -- and the worker sends those. Drawing from them is the
      real pattern: an earlier version filled each cell's block solid, which
      made a batch model one square and told a reader nothing.
    */
    if (!m.blocks) {
      ctx.fillStyle = accent;
      for (let i = 0; i < m.cells; i++) {
        const b = i * ns * scale;
        ctx.fillRect(b, b, Math.max(1, ns * scale), Math.max(1, ns * scale));
      }
      if (note) note.textContent = '';
      return;
    }
    const b = m.blocks;
    // One block per cell offset the pattern has: 0 is the chemistry of a cell
    // against itself; the others are transport, to whichever cells this
    // model couples -- neighbours along a column, the rock layers behind a
    // fracture cell and the next fracture cell in a dual-porosity one.
    const blocks = b.offsets.map((o) => ({ off: o.off, coords: blockCoords(o.mask, ns) }));
    let couplings = 0;
    for (let i = 0; i < m.cells; i++) {
      const o = i * ns;
      for (const blk of blocks) {
        const target = i + blk.off;
        if (target < 0 || target >= m.cells) continue;
        ctx.fillStyle = blk.off === 0 ? accent : ink;
        const c0 = target * ns;
        for (let k = 0; k < blk.coords.length; k += 2) {
          ctx.fillRect((c0 + blk.coords[k + 1]) * scale, (o + blk.coords[k]) * scale, dot, dot);
        }
        if (blk.off !== 0) couplings += blk.coords.length / 2;
      }
    }
    if (!note) return;
    const diag = blocks.find((blk) => blk.off === 0);
    const chem = diag ? diag.coords.length / 2 : 0;
    const { count } = RtmLook;
    const square = (k) => `${count(k)} × ${count(k)}`;
    const whole = `${count(m.nnz)} non-zeros (${(100 * m.density).toFixed(2)} % of the matrix)`;
    const bits = [n === m.states ? `${square(n)}, ${whole}`
      : `the species' ${square(n)} of the ${square(m.states)} the solver works with, which has ${whole}; `
        + `the ${count(m.states - n)} totals the held equilibria conserve are not drawn`,
    `the chemistry of one cell is ${count(chem)} of the ${count(ns * ns)} it could be`];
    if (m.cells > 1) bits.push(`${count(couplings)} transport couplings across ${blocks.length - 1} kinds of neighbour`);
    note.textContent = `${bits.join('; ')}.`;
  }

  /* ---------------------------------------------------------------------
     Actions
     --------------------------------------------------------------------- */
  registerActions({
    'rtm:run': () => { run(); },
    'rtm:stop': () => stop(),
    'rtm:runBefore': () => showBefore(),
    'rtm:verify': () => { verify(); },
    'rtm:aboutMore': () => {
      aboutOpen = !aboutOpen;
      renderAbout();
      // The button is drawn anew: the reader's focus goes back to it.
      const btn = $('rtmAbout').querySelector('.rtm-about-more');
      if (btn) btn.focus();
    },
    'rtm:applyModel': () => { state.text = $('rtmText').value; scheduleCompile(0); },
    'rtm:goLine': (ev, el) => goLine(Number(el.dataset.line)),
    'rtm:goUse': (ev, el) => goUse(Number(el.dataset.line)),
    'rtm:putWord': (ev, el) => putWord(el.dataset),
    'rtm:wordHelp': (ev, el) => { ui.helpAt(el.dataset.help); },
    // Every line of the name's listed, until the caret goes to another name.
    'rtm:usesMore': () => {
      if (usesNow) usesOpen = `${usesNow.kind}|${usesNow.name}`;
      usesDrawn = null;
      showUses();
    },
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    scheduleCompile, compile, leftCompiling, scheduleUses, textRange, modelAbout, factsOf, renderFacts, run, showRun, stop, goLine, linkLines, methodSteps,
  });
}(RtmUI));
