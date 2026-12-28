/* ==========================================================================
   RTM.HTML, THE PAGE: WHAT IS WRONG WITH THE MODEL TEXT, AND WHAT MAY BE

   Under the text, after each compile: every mistake of a text that does not
   compile (rtm-problems.js), or what there is to say of one that does
   (rtm-checks.js), each with its line, a link, and a button for each way to
   put it right. The same places are underlined in the text, and their lines'
   numbers marked. F8 goes to the next of them, Shift+F8 to the one before.
   An input of PHREEQC's pasted as the text goes to the box that reads it.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // rtm-ui-core.js
    $, state, redraw, setStatus, notice, noNotice,
    // rtm-ui-pq.js
    pq, pqSave, pqDependents, pqShowPanel,
    // rtm-ui-panel.js
    showTab,
    // rtm-ui-run.js
    goLine, linkLines, scheduleCompile, textRange, compile,
    // rtm-ui-edit.js
    typeOver, renamed, showChanged,
  } = ui;

  const MARKS = { error: 'rtm-bad', warn: 'rtm-odd' };
  let whole = true;   // whether the list has every mistake there is
  let known = [];     // the problems of the text, those among them that a Simulated time beside it answers

  /** The problems of the text now compiled, all of one tone: 'error' or 'warn'. */
  function showProblems(list, tone, all = true) {
    const lines = state.text.split('\n');
    // Each with its line as it was: marked only for as long as that is what stands there.
    known = list.map((p) => ({ ...p, tone, was: p.line ? lines[p.line - 1] : '' }));
    whole = all;
    sortProblems();
  }

  /** Those shown: a run whose time is typed beside the text needs none in it. */
  function sortProblems() {
    state.problems = known.filter((p) => !(p.unless === 'tend' && state.solver.tend));
    keepInSight(draw);
    markProblems();
  }

  const many = (n, one, several) => `${n} ${n === 1 ? one : several}`;

  function draw() {
    const { problems } = state;
    const n = problems.length;
    $('rtmProblems').hidden = !n;
    if (!n) { $('rtmModelNote').replaceChildren(); return; }
    const errors = problems[0].tone === 'error';
    $('rtmProblems').classList.toggle('errors', errors);
    // One, all there is: its own line says it.
    $('rtmProblemsHead').hidden = n === 1 && whole;
    $('rtmProblemsSaid').textContent = (errors ? many(n, 'mistake', 'mistakes') : many(n, 'thing to look at', 'things to look at'))
      + (whole ? '' : `, and there may be more after ${n === 1 ? 'it' : 'them'}`);
    $('rtmProblemNext').hidden = n === 1;
    redraw($('rtmModelNote'), problems.map((p, i) => {
      const li = document.createElement('li');
      li.className = p.tone;
      const said = document.createElement('span');
      said.textContent = p.line ? `Line ${p.line}: ${p.said}` : p.said;
      li.append(said);
      linkLines(said);
      p.fixes.forEach((fix, k) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'rtm-fix';
        b.dataset.onClick = 'rtm:fix';
        b.dataset.problem = String(i);
        b.dataset.fix = String(k);
        b.textContent = fix.word;
        li.append(' ', b);
      });
      return li;
    }));
  }

  /** The list takes room from the text above it: the line that is being written stays in sight if it was. */
  function keepInSight(change) {
    const ta = $('rtmText');
    const lh = parseFloat(getComputedStyle(ta).lineHeight) || 18;
    const line = ta.value.slice(0, ta.selectionStart).split('\n').length;
    const below = () => line * lh + 10 - (ta.scrollTop + ta.clientHeight);
    const seen = below() <= 0;
    change();
    if (seen && below() > 0) ta.scrollTop += below();
  }

  /** The places underlined in the coloured copy of the text; one whose line has changed since is left. */
  function markProblems() {
    if (typeof Highlight !== 'function' || typeof CSS === 'undefined' || !CSS.highlights) return;
    const code = $('rtmHighlight').firstElementChild;
    const found = { error: [], warn: [] };
    if (state.problems.length && (state.syntax || state.findOpen)) {
      const lines = $('rtmText').value.split('\n');
      for (const p of state.problems) {
        if (!p.line || lines[p.line - 1] !== p.was || !code.children[p.line - 1]) continue;
        const bare = p.was.replace(/(^|\s)#.*$/, '');
        const from = p.from === undefined ? bare.length - bare.trimStart().length : p.from;
        const to = p.to === undefined ? bare.trimEnd().length : p.to;
        const r = to > from ? textRange(code.children[p.line - 1], from, to) : null;
        if (r) found[p.tone].push(r);
      }
    }
    for (const [tone, name] of Object.entries(MARKS)) {
      if (found[tone].length) CSS.highlights.set(name, new Highlight(...found[tone])); else CSS.highlights.delete(name);
    }
  }

  let waterBefore = '';   // the input that stood in From PHREEQC…'s box before the text's was put there

  /** An input in the box of From PHREEQC…, which is shown and has the keyboard. */
  function openWater(input) {
    pq.water = input;
    $('rtmPqWater').value = input;
    pqDependents();
    pqShowPanel(true);
    pqSave();
    $('rtmPqWater').focus({ preventScroll: true });
    $('rtmPqWater').setSelectionRange(0, 0);
    $('rtmPqWater').scrollTop = 0;
    // The panel as far as there is room for it, and the box in any case.
    $('rtmPq').scrollIntoView({ block: 'nearest' });
    $('rtmPqWater').scrollIntoView({ block: 'nearest' });
  }

  /** The text, an input of PHREEQC's, taken to where such a one is read; another input there is kept. */
  function toPhreeqc(input) {
    const was = $('rtmPqWater').value;
    const kept = was.trim() && was.trim() !== input.trim();
    if (kept) waterBefore = was;
    openWater(input);
    setStatus('The input is in the box of From PHREEQC…, where Write the model turns it into a model text.', 'ok');
    if (kept) {
      notice('water', 'Another input stood in the box of From PHREEQC…, and is kept.', { buttons: [{ word: 'Put it back', action: 'rtm:waterBack' }], shut: true });
    } else noNotice('water');
  }

  /** A fix put into the text, in one step of its undo, and what it changed shown. */
  function makeFix(fix) {
    const ta = $('rtmText');
    if (fix.open === 'phreeqc') { toPhreeqc(ta.value); return; }
    // No change of the text: a model of so many equations is built all the same, and any up to that while the page is open.
    if (fix.equations) {
      state.mostEquations = fix.equations;
      ta.focus({ preventScroll: true });
      compile();
      return;
    }
    const edit = RtmChecks.applyFix(ta.value, fix);
    if (!edit) {
      setStatus('That line has changed since, so nothing was put in. What there is to say of the text as it is now comes in a moment.', 'warn');
      scheduleCompile(0);
      return;
    }
    if (state.tab !== 'model') showTab('model');
    if (fix.renames) renamed(fix.renames, 'species', edit);
    else typeOver(edit.from, edit.to, edit.insert, { tag: { label: `“${fix.word}”` } });
    // A number that is only an example of one is marked by itself, to be typed over.
    const at = fix.mark ? edit.insert.lastIndexOf(fix.mark) : 0;
    showChanged(...(fix.mark ? [edit.from + at, edit.from + at + fix.mark.length] : wholeWord(ta.value, edit.from, edit.from + edit.insert.length)));
    scheduleCompile(0);
  }

  /** What was changed inside a word or a number, with the rest of it: 0.5, not the point alone. */
  function wholeWord(text, from, to) {
    const part = /[^\s,;=()[\]{}]/;
    let [a, b] = [from, to];
    if (b > a && part.test(text[a])) while (a > 0 && part.test(text[a - 1])) a -= 1;
    if (b > a && part.test(text[b - 1])) while (b < text.length && part.test(text[b])) b += 1;
    return [a, b];
  }

  /** The next problem from the line the cursor is on, or the one before; round from the last to the first. */
  function stepProblem(by) {
    const at = [...new Set(state.problems.map((p) => p.line).filter(Boolean))].sort((a, b) => a - b);
    if (!at.length) return false;
    const ta = $('rtmText');
    const here = ta.value.slice(0, ta.selectionStart).split('\n').length;
    // The keyboard is not in the text: from its top.
    const from = document.activeElement === ta ? here : 0;
    const to = by > 0 ? at.find((l) => l > from) : at.reverse().find((l) => l < (from || Infinity));
    // Turned round where it is stepped backwards: the first of them is then the last of the text.
    goLine(to || at[0]);
    return true;
  }

  /** The first mistake of a text that was asked to run and cannot. */
  function toFirstProblem() {
    const p = state.problems.find((q) => q.line);
    if (p) goLine(p.line);
  }

  registerActions({
    'rtm:fix': (ev, el) => {
      const p = state.problems[Number(el.dataset.problem)];
      if (p) makeFix(p.fixes[Number(el.dataset.fix)]);
    },
    'rtm:nextProblem': () => stepProblem(1),
    'rtm:waterBack': () => { noNotice('water'); if (state.tab !== 'model') showTab('model'); openWater(waterBefore); },
  });

  // What the files before this one, and the one after, use of it.
  Object.assign(ui, {
    showProblems, sortProblems, markProblems, stepProblem, toFirstProblem,
  });
}(RtmUI));
