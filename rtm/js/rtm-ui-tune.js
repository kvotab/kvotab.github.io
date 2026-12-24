/* ==========================================================================
   RTM.HTML, THE PAGE: TRY A NUMBER

   A section of the settings column: a number of the model text on a slider,
   and the charts following it, the run as it was dashed beside. Where the
   numbers stand in the text, and where a slider goes from and to, are
   rtm-tune.js's.

   WHAT FOLLOWS THE HAND. While the slider is held, and a run takes less than
   TUNE_QUICK, the text with the number at each place it comes to is run on trial
   (run's `trial`) and drawn; the text in the page is as it was. Let go, the
   number is written into the text, as one step of its undo, and that is run.
   A model whose run takes longer runs when the slider is let go, and a run
   that is on for a number since left is stopped.

   THE RUN AS IT WAS is the text in the page with every number moved here put
   back where it was: made first, where the last run was not of that, kept
   and drawn beside (rtm-ui-charts.js keepBefore), and let go when the run on
   show is of the same text: all the numbers are back, or what was moved is
   how the model is now.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // rtm-ui-core.js
    $, state, setStatus, CHARTS, typedNumber,
    // rtm-ui-charts.js
    hasBefore, keepBefore, dropBefore, drawRun,
    // rtm-ui-sweeps.js
    tuneOptions, swVary, swVaryLabel,
    // rtm-ui-panel.js
    showTab,
    // rtm-ui-run.js
    run, stop,
    // rtm-ui-edit.js
    typeOver,
  } = ui;

  /** Milliseconds a run may take, drawing and all, to be made again at every step of the slider. */
  const TUNE_QUICK = 400;
  const quick = () => typeof state.runMs === 'number' && state.runMs < TUNE_QUICK;

  /*
    THE ROWS, a number each: { what, as a sweep names it ('rate:A => B | k');
    vary, that in two; was, how the text wrote it when the row was made, at
    each of its places; range, its slider; now, its value; and its controls,
    made once and written to after, so that nothing is taken from under a
    hand or a keyboard: { box, pick, slide, field, before, back, drop }.
  */
  let rows = [];
  let held = null;      // the row whose slider is being moved
  let keyed = false;    // by a key that is still down
  let numbers = [];     // RtmTune.numbersIn of the text the lists were filled from
  let filled = '';      // and what they were filled with

  /* ---------------------------------------------------------------------
     Which numbers
     --------------------------------------------------------------------- */
  const KINDS = [['parameter', 'Parameters'], ['rate', 'A reaction’s constant'], ['logK', 'A relation’s log K'],
    ['initial', 'A species at the start'], ['left', 'A species flowing in'], ['setting', 'Settings']];

  /** The settings the panel gives in place of the text: moved in the text, they would do nothing. */
  const panelGives = () => new Set([String(state.solver.tend).trim() ? 'TEND' : '', typedNumber(state.solver.hmax) ? 'MAX_STEP' : '']);
  /** The numbers the text gives, by what they are, but for those. */
  function readNumbers() {
    const said = panelGives();
    numbers = RtmTune.numbersIn(state.text, RtmModel).filter((x) => x.kind !== 'setting' || !said.has(x.name));
  }
  const groups = () => KINDS.map(([kind, label]) => ({ label, items: numbers.filter((x) => x.kind === kind)
    .map((x) => ({ value: `${kind}:${x.name}`, label: swVaryLabel(x) })) })).filter((g) => g.items.length);
  /** The first number no row has, the likeliest first: something that is there, before something that is not. */
  function nextWhat() {
    const taken = new Set(rows.map((r) => r.what));
    const free = KINDS.flatMap(([kind]) => numbers.filter((x) => x.kind === kind && !taken.has(`${kind}:${x.name}`)));
    const x = free.find((n) => n.value !== 0 && n.kind !== 'setting') || free[0];
    return x ? `${x.kind}:${x.name}` : '';
  }

  const placesNow = (row, text = state.text) => RtmTune.placesOf(text, row.vary, RtmModel.withValue);
  /** The largest of a kind, which a slider that starts at nothing goes up to; the water aside, of which there is far more than of anything in it. */
  const largest = (kind) => Math.max(0, ...numbers.filter((x) => x.kind === kind && x.name !== 'H2O').map((x) => x.value));

  /** A row set to a number of the text, as the text gives it now. */
  function setWhat(row, what) {
    row.what = what;
    row.vary = swVary(what);
    const places = placesNow(row);
    row.was = places ? places.was : ['0'];
    row.now = places ? places.value : 0;
    row.range = RtmTune.rangeOf(row.now, row.vary, largest(row.vary.kind));
  }

  /* ---------------------------------------------------------------------
     A row's controls
     --------------------------------------------------------------------- */
  const el = (tag, cls, props = {}) => Object.assign(document.createElement(tag), { className: cls }, props);

  function makeRow(what) {
    const row = { box: el('div', 'rtm-tune-row'), pick: el('select', ''), slide: el('input', '', { type: 'range', min: '0', max: String(RtmTune.TICKS), step: '1' }),
      field: el('input', '', { type: 'text', autocomplete: 'off', spellcheck: false }), before: el('span', ''),
      back: el('button', 'rtm-more', { type: 'button', textContent: 'Put it back' }),
      drop: el('button', 'rtm-tune-drop', { type: 'button', textContent: '×' }) };
    row.field.setAttribute('inputmode', 'decimal');
    row.pick.setAttribute('aria-label', 'Which number');
    row.drop.setAttribute('aria-label', 'Take this number away');
    row.pick.dataset.onChange = 'rtm:tuneWhat';
    row.slide.dataset.onInput = 'rtm:tuneSlide';
    row.slide.dataset.onChange = 'rtm:tuneSlid';
    row.field.dataset.onChange = 'rtm:tuneTyped';
    row.back.dataset.onClick = 'rtm:tuneBack';
    row.drop.dataset.onClick = 'rtm:tuneDrop';
    // A key held down on the slider is one move, done when the key is up.
    row.slide.addEventListener('keydown', () => { keyed = true; });
    for (const k of ['keyup', 'pointerup', 'blur']) row.slide.addEventListener(k, () => { keyed = false; letGo(row); });
    const line = (cls, ...els) => { const d = el('div', cls); d.append(...els); return d; };
    row.box.append(line('rtm-tune-what', row.pick, row.drop), line('rtm-tune-move', row.slide, row.field), line('rtm-tune-was', row.before, row.back));
    setWhat(row, what);
    return row;
  }
  const rowOf = (e) => rows.find((r) => r.box.contains(e));

  /** What a row shows, written to its controls: not to a slider that is held, nor, unless `all`, to a box the keyboard is in. */
  function show(row, all = false) {
    const label = swVaryLabel(row.vary);
    const moved = row.now !== Number(row.was[0]);
    row.slide.setAttribute('aria-label', label);
    row.slide.setAttribute('aria-valuetext', String(row.now));
    row.field.setAttribute('aria-label', `${label}, typed`);
    if (row !== held) row.slide.value = String(RtmTune.tickOf(row.range, row.now));
    if (all || row === held || document.activeElement !== row.field) row.field.value = moved ? String(row.now) : row.was[0];
    row.before.textContent = moved ? `it was ${row.was[0]}` : 'as the model has it';
    row.back.hidden = !moved;
    row.box.classList.toggle('moved', moved);
  }

  /** The section written: after each compile and each run, and when it is opened. */
  function renderTune() {
    settle();
    if (!$('sec-tune').open || !state.compiled) return;
    readNumbers();
    const list = groups();
    // A number gone from the text -- its line deleted, its reaction another -- goes from here.
    const names = new Set(list.flatMap((g) => g.items.map((it) => it.value)));
    const stay = rows.filter((r) => names.has(r.what));
    if (stay.length !== rows.length) { rows = stay; filled = ''; }
    if (!rows.length && names.size) { rows.push(makeRow(nextWhat())); filled = ''; }
    const now = JSON.stringify([list, rows.map((r) => r.what)]);
    if (now !== filled) {
      filled = now;
      for (const r of rows) r.pick.innerHTML = tuneOptions(list, r.what);
      const box = $('rtmTuneRows');
      if (box.children.length !== rows.length || rows.some((r, i) => box.children[i] !== r.box)) box.replaceChildren(...rows.map((r) => r.box));
    }
    for (const r of rows) {
      if (r !== held) { const p = placesNow(r); if (p) r.now = p.value; }
      r.drop.hidden = rows.length < 2;
      show(r);
    }
    $('rtmTuneMore').disabled = !nextWhat();
    $('rtmTuneNote').textContent = !names.size ? 'The text gives no number that can be moved.'
      : quick() ? 'Move it, and the curves follow. Dashed beside them: the run as it was.'
        : `Move it and let go: the model is run again${typeof state.runMs === 'number' ? `, which takes ${howLong(state.runMs)}` : ''}. Dashed beside it: the run as it was.`;
  }
  const howLong = (ms) => (ms < 950 ? 'under a second' : ms < 90000 ? `about ${Math.round(ms / 1000)} s` : `about ${Math.round(ms / 60000)} min`);

  /* ---------------------------------------------------------------------
     The runs that follow
     --------------------------------------------------------------------- */
  let goal = null;     // what to run next: a text on trial, or true, the text in the page; null for nothing
  let turn = 0;        // the turn that is running them; 0 where none is
  let turns = 0;
  let refused = null;  // a text as it was that does not run: not tried again

  /** The text in the page with every number here back where it was. */
  const asItWas = () => rows.reduce((text, r) => { const p = placesNow(r, text); return p ? RtmTune.putIn(p, r.was) : text; }, state.text);

  /** Runs what is asked for, the latest only, one after another; first of all the model as it was, where that is not at hand. */
  async function follow() {
    if (turn) return;
    turns += 1;
    const mine = turns;
    turn = mine;
    while (goal !== null) {
      const was = asItWas();
      if (!hasBefore(was) && was !== refused) {
        // eslint-disable-next-line no-await-in-loop
        if (!(state.result && state.ran && state.ran.text === was)) await run({ trial: was });
        if (turn !== mine) return;
        if (state.result && state.ran && state.ran.text === was && state.result.model) keepBefore(state.result, was); else refused = was;
      }
      const next = goal;
      goal = null;
      // eslint-disable-next-line no-await-in-loop
      await run(next === true ? {} : { trial: next });
      if (turn !== mine) return;
    }
    turn = 0;
    settle();
  }

  /** Nothing held and nothing coming: a run on show that is the run as it was has no other beside it. */
  function settle() {
    if (!turn && !held && state.ran && hasBefore(state.ran.text) && dropBefore()) drawRun();
  }

  /** Asked for: where a run that nobody waits for any more is on, it is stopped for this one. */
  function ask(what) {
    if (what === true && state.running && !quick()) stop();
    // What a run draws is on these tabs.
    if (!['time', 'profile', 'gradient', 'composition', 'fit'].includes(state.tab)) showTab('time');
    seeChart();
    goal = what;
    follow();
  }

  /** The chart in sight, where its tab stands at the top and the chart lies below its edge: on a phone what is over it fills the tab. */
  function seeChart() {
    const plot = $(CHARTS[state.tab].plot);
    const pane = plot.closest('.rtm-pane');
    if (plot.hidden || pane.scrollTop > 0) return;
    const under = plot.getBoundingClientRect().top - pane.getBoundingClientRect().top;
    if (under > pane.clientHeight - 120) pane.scrollTop = under;
  }

  /** The worker is stopped (rtm-ui-run.js stop): what was waited for does not come. */
  function tuneStopped() {
    goal = null;
    turn = 0;
  }

  /** Another model: its numbers are others. */
  function tuneClear() {
    tuneStopped();
    rows = [];
    held = null;
    refused = null;
    state.runMs = null;
    dropBefore();
  }

  /* ---------------------------------------------------------------------
     Moved
     --------------------------------------------------------------------- */
  /** The number as the text is given it: as it was written, where it is what it was. */
  const words = (row, value) => (value === Number(row.was[0]) ? row.was : String(value));

  function slide(row) {
    held = row;
    row.now = RtmTune.valueAt(row.range, row.slide.value);
    show(row);
    const p = quick() ? placesNow(row) : null;
    if (p) ask(RtmTune.putIn(p, words(row, row.now)));
  }

  /** The slider let go: the number it stands at goes into the text. */
  function letGo(row) {
    if (held !== row) return;
    held = null;
    write(row, words(row, row.now));
  }

  /** A number written into the text, one step of its undo, and the model run. */
  function write(row, number) {
    const p = placesNow(row);
    if (!p) return;
    const text = RtmTune.putIn(p, number);
    row.now = Number(Array.isArray(number) ? number[0] : number);
    show(row, true);
    if (text !== state.text) {
      const e = RtmTune.editOf(state.text, text);
      typeOver(e.from, e.to, e.insert, { tag: { label: `The change of ${swVaryLabel(row.vary)}` } });
    }
    ask(true);
  }

  function typed(row) {
    const number = RtmTune.readNumber(row.field.value);
    if (number === '') { setStatus(`${swVaryLabel(row.vary)}: “${row.field.value.trim()}” is no number.`, 'error'); return; }
    const v = Number(number);
    // Beyond the slider: a slider about the number typed.
    const { lo, hi } = row.range;
    if (v < Math.min(lo, hi) || v > Math.max(lo, hi)) row.range = RtmTune.rangeOf(v, row.vary, largest(row.vary.kind));
    row.now = v;
    write(row, v === Number(row.was[0]) ? row.was : number);
    // As it was typed, 1e-3 not 0.001.
    row.field.value = v === Number(row.was[0]) ? row.was[0] : number;
  }

  /*
    FROM THE TEXT: the number at a place of it, for the line under the text
    (rtm-ui-run.js) to offer, and that number taken here.
  */
  /** The number at a place of the text, where it can be moved: { what, label, written }, or null. */
  function tuneOffer(text, pos) {
    if (!state.compiled) return null;
    const x = RtmTune.numberAt(text, pos, RtmModel);
    if (!x || (x.kind === 'setting' && panelGives().has(x.name))) return null;
    return { what: `${x.kind}:${x.name}`, label: swVaryLabel(x), written: text.slice(x.start, x.end) };
  }

  /** That number on a slider: in the row it has, or in one that has not been moved, or in another; its slider in sight and under the keyboard. */
  function tuneThis(what) {
    const sec = $('sec-tune');
    sec.open = true;
    renderTune();
    let row = rows.find((r) => r.what === what);
    if (!row) {
      if (!numbers.some((x) => `${x.kind}:${x.name}` === what)) return;
      row = rows.find((r) => r.now === Number(r.was[0]));
      if (row) pick(row, what);
      else {
        row = makeRow(what);
        rows.push(row);
        filled = '';
        renderTune();
      }
    }
    row.box.scrollIntoView({ block: 'nearest' });
    row.slide.focus({ preventScroll: true });
  }

  /** Another number in a row: the one that was there stays as it was left in the text. */
  function pick(row, what) {
    setWhat(row, what);
    leave();
    show(row, true);
  }

  /** A row taken away. Its number, too, stays as it was left. */
  function drop(row) {
    rows = rows.filter((r) => r !== row);
    leave();
  }

  /** A number left where it was moved to: with no other moved, that is how the model is now, and there is no run as it was. */
  function leave() {
    if (rows.every((r) => r.now === Number(r.was[0])) && dropBefore()) drawRun();
    filled = '';
    renderTune();
  }

  function initTune() {
    $('sec-tune').addEventListener('toggle', renderTune);
    $('rtmTuneMore').addEventListener('click', () => {
      const what = nextWhat();
      if (!what) return;
      rows.push(makeRow(what));
      filled = '';
      renderTune();
    });
  }

  registerActions({
    'rtm:tuneThis': (ev, e) => tuneThis(e.dataset.what),
    'rtm:tuneWhat': (ev, e) => pick(rowOf(e), e.value),
    'rtm:tuneSlide': (ev, e) => slide(rowOf(e)),
    'rtm:tuneSlid': (ev, e) => { if (!keyed) letGo(rowOf(e)); },
    'rtm:tuneTyped': (ev, e) => typed(rowOf(e)),
    'rtm:tuneBack': (ev, e) => { const r = rowOf(e); r.range = RtmTune.rangeOf(Number(r.was[0]), r.vary, largest(r.vary.kind)); write(r, r.was); },
    'rtm:tuneDrop': (ev, e) => drop(rowOf(e)),
  });

  // What the files after this one use of it, and those before it by ui.name.
  Object.assign(ui, {
    TUNE_QUICK, renderTune, tuneStopped, tuneClear, tuneOffer, initTune,
  });
}(RtmUI));
