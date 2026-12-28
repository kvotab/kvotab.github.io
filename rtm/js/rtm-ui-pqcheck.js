/* ==========================================================================
   RTM.HTML, THE PAGE: SLIPS IN AN INPUT FOR PHREEQC, AND WHAT PHREEQC WARNS OF

   Under each of the two boxes that hold an input -- the water of the panel on
   the Model tab, and what the Batch tab runs over a table -- what there is to
   look at in it (rtm-pqcheck.js), a moment after it was typed: each with its
   line, a link, and a button for each way to put it right. PHREEQC runs the
   input all the same. What it then warns of itself is said first in its
   report, in the words of the same file.

   Which elements and phases there are is read from the database chosen:
   phreeqc.dat is fetched for it the first time an input is looked at, 57 kB.

   Here too: an input put into its box from elsewhere -- a file, the model
   text, the example -- with the one that was there a press away.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // rtm-ui-core.js
    $, esc, afterPress, redraw, setStatus,
    // rtm-ui-libs.js
    loadPart,
    // rtm-ui-pq.js
    PHREEQC_DAT_SRC, pq, pqSave, pqDependents, pqDatabase,
  } = ui;

  /**
    The boxes: the input, the list under it, what is found in it now; for the batch the table it is filled from. And for the
    input before to be brought back: its button, what was kept, null while there is nothing, and how what is there is
    taken and given back -- the text, and with a batch's all its settings.
  */
  const INPUTS = {
    water: { text: 'rtmPqWater', box: 'rtmPqSlips', list: [], due: 0, back: 'rtmPqWaterBack', before: null,
      take: () => ({ text: pq.water }), give: ({ text }) => { pq.water = text; pqDependents(); } },
    batch: { text: 'rtmPqBatchText', box: 'rtmPqBatchSlips', list: [], due: 0, table: true, back: 'rtmPqBatchBack', before: null,
      take: () => ({ ...pq.batch }), give: (kept) => { pq.batch = { ...pq.batch, ...kept }; } },
  };
  /** The most that are listed; what is put right makes room for the rest. */
  const MOST = 30;

  /* ---- the names the database has ---- */
  let read = { text: null, names: null };
  let coming = null;
  /** The database chosen, { names, database }: names null while phreeqc.dat is on its way, or where it cannot be had. */
  function pqKnown() {
    const own = pqDatabase();
    const text = own ? own.text : self.PHREEQC_DAT;
    const database = own ? own.name : 'phreeqc.dat';
    if (!text) { fetchNames(); return { names: null, database }; }
    if (read.text !== text) read = { text, names: RtmPqCheck.namesOf(text) };
    return { names: read.names, database };
  }
  /**
    phreeqc.dat asked for. Without a network the commas and the keywords are looked at all the same; it is asked for again
    a while after, or as the connection is back.
  */
  function fetchNames() {
    if (coming) return;
    coming = loadPart(PHREEQC_DAT_SRC, 'PHREEQC\'s database phreeqc.dat', () => self.PHREEQC_DAT).then(() => {
      coming = null;
      for (const which of Object.keys(INPUTS)) pqLookSoon(which, 0);
    }, () => { setTimeout(() => { coming = null; }, 20000); });
  }
  window.addEventListener('online', () => {
    coming = null;
    for (const which of Object.keys(INPUTS)) pqLookSoon(which, 0);
  });

  /* ---- an input put in ---- */
  /** What is in a box kept for its button, before another is put in: not an empty one, nor the page's own work, `made`. */
  function pqHold(which, made = '') {
    const at = INPUTS[which];
    const now = at.take();
    if (now.text.trim() && now.text !== made) at.before = now;
    $(at.back).hidden = !at.before;
  }
  /** An input that is not in its box, `kept` as the box's `take` has it, there for its button to put in. */
  function pqHoldOther(which, kept) {
    INPUTS[which].before = kept;
    $(INPUTS[which].back).hidden = false;
  }
  /** An input in the place of the one that is there. */
  function pqPut(which, text, made = '') {
    const at = INPUTS[which];
    const put = text.replace(/\r\n?/g, '\n');
    if (at.take().text !== put) pqHold(which, made);
    at.give({ text: put });
    $(at.text).value = put;
    $(at.text).scrollTop = 0;
    pqSave();
    pqLookSoon(which, 0);
  }
  /** The input before in its place again, and the one that was there the one before. */
  function putBack(which) {
    const at = INPUTS[which];
    const back = at.before;
    if (!back) return;
    at.before = null;
    pqHold(which);
    at.give(back);
    $(at.text).value = back.text;
    pqSave();
    pqLookSoon(which, 0);
    if (at.table) ui.pqBatchRender();
    setStatus(`The input before is back${at.table ? ', and its settings' : ''}. ${at.before ? 'The same button brings back the other.' : ''}`.trim(), 'ok');
  }

  /* ---- looking ---- */
  /** An input looked through as it stands: what there is to say of it, which is also drawn. */
  function pqLook(which) {
    const at = INPUTS[which];
    clearTimeout(at.due);
    const text = $(at.text).value;
    const known = pqKnown();
    const list = text.trim() ? RtmPqCheck.slips(text, known) : [];
    if (at.table && pq.batchTable && text.trim()) list.unshift(...RtmPqCheck.columns(pq.batchTable, ui.batchNames(text)));
    at.list = list;
    draw(which);
    return list;
  }
  /** The same in a moment, `ms` after the last call; at once in the page's own time. Not while the box is out of sight: it is looked at as it comes into it. */
  function pqLookSoon(which, ms = 400) {
    const at = INPUTS[which];
    clearTimeout(at.due);
    if (!$(at.text).offsetParent) return;
    at.due = setTimeout(() => afterPress(() => pqLook(which)), ms);
  }
  const inSight = new IntersectionObserver((seen) => {
    for (const s of seen) if (s.isIntersecting) pqLookSoon(s.target === $(INPUTS.water.text) ? 'water' : 'batch', 0);
  });

  /* ---- the list ---- */
  const things = (n) => `${n} ${n === 1 ? 'thing' : 'things'} to look at`;
  const button = (className, word, action, data) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = className;
    b.dataset.onClick = action;
    Object.assign(b.dataset, data);
    b.textContent = word;
    return b;
  };
  function draw(which) {
    const { box, list } = INPUTS[which];
    const el = $(box);
    el.hidden = !list.length;
    if (!list.length) { el.replaceChildren(); return; }
    const all = RtmPqCheck.allPoints(list);
    const head = document.createElement('p');
    head.className = 'rtm-problems-head';
    const said = document.createElement('strong');
    said.textContent = things(list.length);
    head.append(said, ...(all ? [' ', button('rtm-fix', all.word, 'rtm:pqFixAll', { input: which })] : []));
    // One, all there is: its own line says it.
    head.hidden = list.length === 1;
    const ul = document.createElement('ul');
    ul.className = 'rtm-model-note';
    ul.append(...list.slice(0, MOST).map((s, i) => {
      const li = document.createElement('li');
      li.className = 'warn';
      const what = document.createElement('span');
      if (s.line) what.append(button('rtm-line-link', `Line ${s.line}`, 'rtm:pqGoLine', { input: which, slip: String(i) }), ': ');
      what.append(s.said);
      li.append(what);
      s.fixes.forEach((fix, k) => li.append(' ', button('rtm-fix', fix.word, 'rtm:pqFix', { input: which, slip: String(i), fix: String(k) })));
      return li;
    }));
    if (list.length > MOST) {
      const li = document.createElement('li');
      li.textContent = `And ${list.length - MOST} more.`;
      ul.append(li);
    }
    redraw(el, [head, ul]);
  }

  /** A slip's place in its box: selected, in sight, the keyboard there. */
  function goTo(which, slip) {
    const ta = $(INPUTS[which].text);
    const s = INPUTS[which].list[slip];
    if (!s) return;
    const lines = ta.value.split('\n');
    const start = lines.slice(0, s.line - 1).reduce((n, l) => n + l.length + 1, 0);
    if (s.line > lines.length) return;
    ta.focus();
    ta.setSelectionRange(start + s.from, start + Math.max(s.from, s.to));
    const lh = parseFloat(getComputedStyle(ta).lineHeight) || 17;
    ta.scrollTop = Math.max(0, (s.line - 1) * lh - ta.clientHeight / 3);
  }

  /**
    A fix made: typed into the box, so that the browser's undo takes it back, and the keyboard then on the button that has
    come in the pressed one's place, or on the box where there is none. The table's numbers are another table's then.
  */
  function makeFix(which, fix) {
    const { text, box } = INPUTS[which];
    const ta = $(text);
    if (fix.table) {
      const t = pq.batchTable;
      if (!t) return;
      const now = RtmPqCheck.pointed(t, fix);
      if (pq.batchRebuilt && pq.batchRebuilt.original === t) pq.batchRebuilt.original = now;
      if (pq.batchRebuilt && pq.batchRebuilt.rebuilt === t) pq.batchRebuilt.rebuilt = now;
      pq.batchTable = now;
      ui.pqBatchRender();
      setStatus(`The column ${fix.table.column} is read ${fix.table.as === 'point' ? 'with a point where it had a comma' : 'without its commas'}. The file is as it was.`, 'ok');
    } else {
      const edit = RtmChecks.applyFix(ta.value, fix);
      if (!edit) {
        setStatus('That line has changed since, so nothing was put in. What there is to say of the input as it is now comes in a moment.', 'warn');
        pqLookSoon(which, 0);
        return;
      }
      ta.focus({ preventScroll: true });
      ta.setSelectionRange(edit.from, edit.to);
      const typed = edit.insert === '' ? document.execCommand('delete') : document.execCommand('insertText', false, edit.insert);
      if (!typed) {
        ta.setRangeText(edit.insert, edit.from, edit.to, 'end');
        ta.dispatchEvent(new Event('input', { bubbles: true }));
      }
      ta.blur();
    }
    pqLook(which);
    const next = $(box).querySelector('.rtm-fix');
    if (next) next.focus({ preventScroll: true });
    // On a touch screen the box would bring its keyboard up.
    else if (!window.matchMedia('(pointer: coarse)').matches) ta.focus({ preventScroll: true });
  }

  /* ---- what PHREEQC says itself ---- */
  /**
    What PHREEQC warned of, as RtmPqCheck.told has it, as paragraphs in the warning's tone. Of several runs, `many` is
    { of, word, name }: how many there were, what one of them is, and what the first with a warning is called.
  */
  function pqTold({ list, retried }, many = null) {
    const inRuns = (w) => (!many ? '' : w.times >= many.of ? ` In every ${many.word}.`
      : ` In ${w.times.toLocaleString('en')} of ${many.of.toLocaleString('en')} ${many.word}s, ${w.times > 1 ? 'the first of them ' : ''}${many.name(w.first)}.`);
    const shown = list.slice(0, 6);
    return [...shown.map((w) => `<p class="warn">PHREEQC warns: ${esc(w.said)}${esc(inRuns(w))}</p>`),
      ...(list.length > shown.length ? [`<p class="warn">And of ${list.length - shown.length} things more.</p>`] : []),
      ...(retried ? [`<p>${esc(retried.said)}${esc(inRuns(retried))}</p>`] : [])].join('');
  }
  /**
    That the input itself has things to look at, for the report of what came of it, `what`: a paragraph, or nothing. Where
    PHREEQC has warned of them all, `told`, only where the way to put them right is.
  */
  function pqSlipsNote(which, what = '', told = null) {
    const { list } = INPUTS[which];
    const n = list.length;
    if (n && told && told.list.length && list.every((s) => s.kind === 'element')) {
      return list.some((s) => s.fixes.length) ? `<p class="warn">What puts ${n === 1 ? 'it' : 'them'} right is under the input.</p>` : '';
    }
    return n ? `<p class="warn">The input has ${things(n)}, listed under it${what ? `: ${esc(what)} is of the input as PHREEQC reads it` : ''}.</p>` : '';
  }

  inSight.observe($(INPUTS.water.text));
  inSight.observe($(INPUTS.batch.text));

  registerActions({
    'rtm:pqBack': (ev, el) => putBack(el.dataset.input),
    'rtm:pqGoLine': (ev, el) => goTo(el.dataset.input, Number(el.dataset.slip)),
    'rtm:pqFix': (ev, el) => {
      const s = INPUTS[el.dataset.input].list[Number(el.dataset.slip)];
      if (s) makeFix(el.dataset.input, s.fixes[Number(el.dataset.fix)]);
    },
    'rtm:pqFixAll': (ev, el) => {
      const all = RtmPqCheck.allPoints(INPUTS[el.dataset.input].list);
      if (all) makeFix(el.dataset.input, all);
    },
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    pqHold, pqHoldOther, pqPut, pqKnown, pqLook, pqLookSoon, pqTold, pqSlipsNote,
  });
}(RtmUI));
