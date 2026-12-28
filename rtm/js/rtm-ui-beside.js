/* ==========================================================================
   RTM.HTML, THE PAGE: THE RUNS KEPT TO COMPARE WITH

   Keep this run, and the window Kept runs…: what each is called, what was
   done differently in it and what came of it, set against the run on show;
   its text put back, or the run forgotten. They are kept in the browser too
   (rtm-history.js) and are there at the next visit.

   The charts draw the one that is chosen beside the run on show
   (rtm-ui-charts.js); what differs between two runs, and what a run is
   called, is rtm-beside.js's to say.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // rtm-ui-core.js
    $, afterPress, redraw, state, life, request, setStatus, notice, timesOf, fmtTime, fit4,
    // rtm-ui-charts.js
    bareLabel, placeOf, unitOf, shownUnit, shownAs, isFace, modelCell, series, runHas, keyIn, runQuantity, quantityPending, fetchQuantities, besidePlace, timeCells,
    holdKept, besideRun, besideIt, drawBeside, renderBeside,
    // rtm-ui-panel.js
    openWindow,
    // rtm-ui-text.js
    takeText, asideWhen, asideTitle, toClipboard,
    // rtm-ui-account.js
    askedOf, sameModel,
    // rtm-ui-kept.js
    build, keepVersion, sureOf,
  } = ui;

  const store = RtmHistory.openStore();
  let writing = Promise.resolve();
  /** One thing done to the store after the other. */
  function inTurn(work) {
    writing = writing.then(work).catch((e) => ignoreFailure('the kept runs', e));
    return writing;
  }
  const looking = () => $('rtmKeptRuns').open;
  /** Those the reader has kept: not the run as it was, which goes with the slider. */
  const ownRuns = () => state.keptRuns.filter((k) => !k.before);

  /* ---------------------------------------------------------------------
     Kept, and let go
     --------------------------------------------------------------------- */
  // Why one is not there at the next visit.
  const UNKEPT = {
    large: 'It is too large for the browser to keep: it goes when the page is closed.',
    full: 'The browser has no room for it: it goes when the page is closed.',
    refused: 'The browser would not keep it: it goes when the page is closed.',
  };

  /** Written in the browser as it is now; the window tells of one that is not kept there. */
  function write(k) {
    inTurn(async () => {
      if (!state.keptRuns.includes(k)) return;
      const { key: id, at, name, file, text, solver, ms, r: result } = k;
      try { k.unkept = await store.putBeside({ id, at, name, file, text, solver, ms, build: build(), result }) ? '' : 'large'; } catch (e) {
        k.unkept = e.name === 'QuotaExceededError' ? 'full' : 'refused';
      }
      if (!k.unkept) ui.askToKeep();
      drawKeptRuns();
    });
  }

  /** A run as the page holds one that is kept: what it was asked with, when, and what it is called. */
  function keptFrom({ key, at, r, text, solver, ms, file, name = '' }) {
    const when = RtmBeside.keptAt(at, ownRuns().map((k) => k.when));
    return holdKept({ key, at, r, solver, ms, file, name, when, label: name || when, of: RtmLibrary.bareName(file), unkept: '', ...askedOf({ text, solver }, r.model) });
  }

  /** The oldest of them gone, where there are more than are kept; which, or null. */
  function oldestGoes() {
    const all = ownRuns();
    if (all.length <= RtmHistory.BESIDE) return null;
    letGo(all[0]);
    return all[0];
  }

  function keepRun() {
    const { result: r, ran } = state;
    if (!r || !ran) { setStatus('Run the model first: there is no run to keep.', 'error'); return; }
    const already = state.keptRuns.find((k) => k.r === r && !k.before);
    if (already) { setStatus(`This run is kept already: it is ${RtmBeside.called(already)}.`, 'warn'); return; }
    const at = Date.now();
    const k = keptFrom({ key: `${RtmHistory.OF_BESIDE}${at.toString(36)}-${life}`, at, r, text: ran.text, solver: ran.solver, ms: ran.ms, file: state.modelName });
    const gone = oldestGoes();
    besideIt(k.key);
    renderBeside();
    setStatus('This run is kept: change the model or its settings and run again, and it is drawn beside the next'
      + `${gone ? `; ${RtmBeside.called(gone)} is let go, ${RtmHistory.BESIDE} runs being kept at most` : ''}.`, 'ok');
    write(k);
  }

  /** One gone from the page and from the browser. */
  function letGo(k) {
    state.keptRuns.splice(state.keptRuns.indexOf(k), 1);
    if (state.beside === k.key) besideIt('');
    inTurn(() => store.forgetBeside([k.key]));
  }

  /**
   * A run of an earlier visit as this version of the page has runs. Its numbers are what they were; what is said of its model
   * is worked out anew where another version kept it. Null where this one reads the text as another model, or not at all.
   */
  async function asNow({ result, text, build: by }) {
    if (by === build()) return result;
    let model;
    try { ({ model } = await request({ type: 'compile', text })); } catch (e) {
      if (e.type === 'error') return null;
      throw e;
    }
    const was = result.model;
    const same = ['fracture', 'stride', 'nspecies'].every((what) => model[what] === was[what]) && model.species.join('\n') === was.species.join('\n');
    return same ? { ...result, model } : null;
  }

  /** Those that the browser has and this page has not: of the visit before, or of another tab. The one that was beside is beside again. */
  async function bringKept() {
    const all = await inTurn(() => store.beside(ownRuns().map((k) => k.key))) || [];
    if (!all.length) return;
    const lost = [];
    for (const one of all.reverse()) {
      let r;
      // (A worker that broke down, or was stopped, says nothing of the run: it is there the next time.)
      try { r = await asNow(one); } catch (e) { ignoreFailure('a kept run', e); continue; }
      if (!r) lost.push(one);
      else if (!state.keptRuns.some((k) => k.key === one.id)) keptFrom({ ...one, key: one.id, r });
    }
    for (const { id, text } of lost) {
      keepVersion('run', text);
      inTurn(() => store.forgetBeside([id]));
    }
    if (lost.length) {
      notice('keptRuns', lost.length === 1 ? 'A run that you kept cannot be read by this version of the page. Its text is among the earlier versions.'
        : `${lost.length} runs that you kept cannot be read by this version of the page. Their texts are among the earlier versions.`,
      { shut: true, buttons: [{ word: 'Earlier versions', action: 'rtm:versions' }] });
    }
    afterPress(() => {
      while (oldestGoes());
      renderBeside();
      if (besideRun()) drawBeside();
    });
  }

  /* ---------------------------------------------------------------------
     The window
     --------------------------------------------------------------------- */
  const el = (tag, cls, ...what) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    e.append(...what);
    return e;
  };
  const button = (cls, word, action, key) => {
    const b = el('button', cls, word);
    b.type = 'button';
    b.dataset.onClick = action;
    b.dataset.key = key;
    return b;
  };

  /** A kept run in the window: what to call it, when it was kept and of what, and what can be done with it. */
  function rowOf(k) {
    const row = el('div', 'rtm-kept-run');
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', RtmBeside.called(k));
    const call = document.createElement('input');
    Object.assign(call, { type: 'text', value: k.name, placeholder: k.when, maxLength: RtmBeside.NAME_MOST, autocomplete: 'off', spellcheck: false });
    call.setAttribute('value', k.name);
    call.dataset.key = k.key;
    call.dataset.onChange = 'rtm:keptRunCall';
    const beside = document.createElement('input');
    beside.type = 'checkbox';
    beside.checked = state.beside === k.key;
    beside.dataset.key = k.key;
    beside.dataset.onChange = 'rtm:keptRunBeside';
    const forget = button('rtm-more', 'Forget it', 'rtm:keptRunForget', k.key);
    forget.id = `rtmForget-${k.key}`;
    const back = button('rtm-more', 'Put its text back', 'rtm:keptRunBack', k.key);
    back.disabled = sameModel(k.text, state.text);
    row.append(el('label', 'rtm-kept-run-call', 'Call it ', call),
      el('span', 'rtm-kept-run-of', `${asideWhen(k.at)} · ${asideTitle(k.text)}${k.r === state.result ? ' · the run on show' : ''}`),
      el('span', 'rtm-kept-run-does', el('label', 'rtm-check inline', beside, ' drawn beside'), back, forget),
      ...(k.unkept ? [el('p', 'rtm-kept-run-unkept', UNKEPT[k.unkept])] : []));
    return row;
  }

  // Of so many of the curves that are ticked the table has what came of them.
  const CURVES = 8;
  /** What came of the runs, the one on show first: of each curve ticked on Against time its value at the end, where it is looked at there: { where, rows, coming }, a row [what, in the one, in the next…]; coming: of which runs something has yet to be worked out. */
  function endsOf(runs) {
    const { layer, picked } = state;
    const [{ r: on }] = runs;
    const { at, several } = timeCells(on);
    const curves = at.some(isFace) ? [] : picked.filter((nm) => runHas(on, nm)).flatMap((nm) => at.map((cell) => [nm, cell])).slice(0, CURVES);
    const coming = runs.map(({ r }) => ({ r, keys: new Set(), cells: new Set() }));
    const value = (nm, cell, k, i) => {
      const { r } = k;
      const key = keyIn(r, nm);
      if (!key || besidePlace(k, cell, layer)) return 'none';
      const mc = modelCell(cell, layer, r);
      if (runQuantity(r, key) && quantityPending(key, mc, r)) {
        coming[i].keys.add(key);
        coming[i].cells.add(mc);
        return '…';
      }
      const y = series(key, cell, layer, r);
      const u = shownUnit(r);
      const shown = shownAs(r, key, u);
      const v = y ? y[r.n - 1] * (shown && shown.f ? shown.f : 1) : NaN;
      return !Number.isFinite(v) ? 'none' : `${v === 0 ? '0' : fit4(v)} ${unitOf(r, key, u)}`.trim();
    };
    const rows = curves.map(([nm, cell]) => [several ? `${bareLabel(nm)} at ${placeOf(on.model, cell, layer)}` : bareLabel(nm), ...runs.map((k, i) => value(nm, cell, k, i))]);
    return { where: several ? '' : placeOf(on.model, at[0], layer), coming: coming.filter(({ keys }) => keys.size),
      rows: !rows.length ? [] : [['After', ...runs.map(({ r }) => timesOf(r.model, () => fmtTime(r.t[r.n - 1])))], ...rows] };
  }

  /**
   * The kept runs beside the run on show: { head, parts: [{ title, rows }], differs, others, coming }, or null where there is
   * no other than that; before there is a run, beside the text in the page. others: which of them are another model; coming:
   * what has yet to be worked out, … in the table.
   */
  function besideEachOther() {
    const { result, ran } = state;
    const on = result && ran ? { ...askedOf(ran, result.model), r: result } : { text: state.text };
    const kept = ownRuns().filter((k) => k.r !== result);
    if (!kept.length) return null;
    const { rows, others } = RtmBeside.compare(on, on.r ? kept : kept.map(({ text }) => ({ text })));
    const ends = on.r ? endsOf([on, ...kept]) : { where: '', rows: [], coming: [] };
    return {
      head: [on.r ? 'the run on show' : 'the text in the page', ...kept.map((k) => k.label)],
      parts: [{ title: 'What differs', rows }, { title: `At the end${ends.where ? `, at ${ends.where}` : ''}`, rows: ends.rows }].filter((p) => p.rows.length),
      differs: rows.length > 0,
      others,
      coming: ends.coming,
    };
  }
  /** What has yet to be worked out for them is: over once all of it has come, or could not. */
  const workedOut = ({ coming }) => Promise.all(coming.map(({ r, keys, cells }) => fetchQuantities([...keys], [...cells], r)));
  /** The kept runs beside the run on show with nothing in it left to come. */
  async function besideEachOtherWhole() {
    for (;;) {
      const it = besideEachOther();
      if (!it || !it.coming.length) return it;
      await workedOut(it);
    }
  }

  /** The same as a table of the page; what is as in the run on show is in grey. */
  function tableOf({ head, parts, others }) {
    const table = el('table', 'rtm-table');
    table.setAttribute('aria-label', 'The kept runs beside each other');
    const cell = (tag, scope, text, cls) => { const c = el(tag, cls, text); if (scope) c.scope = scope; return c; };
    table.append(el('thead', '', el('tr', '', el('td', ''), ...head.map((h) => cell('th', 'col', h)))));
    for (const { title, rows } of parts) {
      const body = el('tbody', '', el('tr', '', Object.assign(cell('th', 'colgroup', title), { colSpan: head.length + 1 })));
      rows.forEach(([what, at, ...rest], n) => {
        const tr = el('tr', '', cell('th', 'row', what), el('td', '', at));
        rest.forEach((v, i) => {
          if (v !== null) tr.append(el('td', v === at ? 'same' : '', v));
          else if (!n) tr.append(Object.assign(el('td', 'other', 'another model'), { rowSpan: rows.length }));
        });
        body.append(tr);
      });
      table.append(body);
    }
    return table;
  }

  /** What there is to say where the table has nothing that differs. */
  function saidOf(it, all) {
    if (!all.length) return 'None. Keep this run, under Run, keeps the run on show to compare with the next.';
    if (!it) return 'Change the model and run it again: what differs between the two, and what came of it, is then set side by side here.';
    if (it.differs) return '';
    return it.others.length === it.head.length - 1 ? 'What is kept is of another model than the one in the page.' : 'Nothing in the texts or the settings differs.';
  }
  /** The window as things are, where it is open. */
  function drawKeptRuns() {
    if (!looking()) return;
    afterPress(() => {
      const all = ownRuns();
      const it = besideEachOther();
      redraw($('rtmKeptRunsList'), all.map(rowOf));
      redraw($('rtmKeptRunsTable'), it && it.parts.length ? [tableOf(it)] : []);
      $('rtmKeptRunsNote').textContent = saidOf(it, all);
      $('rtmKeptRunsNote').hidden = !saidOf(it, all);
      $('rtmKeptRunsCopy').disabled = !it || !it.parts.length || it.coming.length > 0;
      if (it && it.coming.length) workedOut(it).then(drawKeptRuns);
    });
  }
  const say = (text) => { $('rtmKeptRunsSaid').textContent = text; };

  function openKeptRuns() {
    say(store.keeps() ? 'They stay in this browser on this computer until you forget them.' : 'This browser keeps nothing for the page once it is closed: these go with it.');
    openWindow('rtmKeptRuns');
    drawKeptRuns();
    // Another tab may have kept one since.
    bringKept();
  }

  const byKey = (at) => state.keptRuns.find((k) => k.key === at.dataset.key);

  /** Called what has been typed, on the charts, in the files and in the browser; nothing typed, by when it was kept. */
  function call(k, typed) {
    k.name = RtmBeside.named(typed, state.keptRuns.filter((x) => x !== k).map((x) => x.label));
    k.label = k.name || k.when;
    renderBeside();
    if (besideRun() === k) drawBeside();
    write(k);
  }

  function putBack(k) {
    $('rtmKeptRuns').close();
    takeText(k.text, { opened: { kind: 'back', name: `${asideTitle(k.text)}, ${k.label}` }, fileName: k.file });
    setStatus(`The text of ${RtmBeside.called(k)} is back; the one it replaced is under Earlier versions.`, 'ok');
  }

  function forget(k, b) {
    if (!sureOf(b.id, 'Forget it', 'Forget it for good')) return;
    letGo(k);
    renderBeside();
    say(`${RtmBeside.called(k).replace(/^t/, 'T')} is forgotten.`);
    // Its row goes, the button pressed with it, once the press is over.
    afterPress(() => {
      if (!$('rtmKeptRuns').contains(document.activeElement)) $('rtmKeptRuns').querySelector('.rtm-gallery-close').focus({ preventScroll: true });
    });
  }

  /** The table as text: a tab between two columns, as a spreadsheet takes it. */
  async function copyTable() {
    const { head, parts } = besideEachOther();
    const lines = [['', ...head], ...parts.flatMap(({ title, rows }) => [[title], ...rows.map((row) => row.map((v) => (v === null ? 'another model' : v)))])];
    say((await toClipboard(lines.map((row) => row.join('\t')).join('\n'))) ? 'The table is on the clipboard, for a spreadsheet or a report.' : 'The browser would not let it onto the clipboard.');
  }

  registerActions({
    'rtm:keepRun': () => keepRun(),
    // From under Run, or from the window of what is kept, which it takes the place of.
    'rtm:keptRuns': () => { $('rtmKeeps').close(); openKeptRuns(); },
    'rtm:keptRunCall': (ev, at) => call(byKey(at), at.value),
    'rtm:keptRunBeside': (ev, at) => { besideIt(at.checked ? at.dataset.key : ''); renderBeside(); },
    'rtm:keptRunBack': (ev, at) => putBack(byKey(at)),
    'rtm:keptRunForget': (ev, at) => forget(byKey(at), at),
    'rtm:keptRunsCopy': () => { copyTable(); },
  });

  // What the files after this one use of it, and those before it by ui.name.
  Object.assign(ui, {
    ownRuns, drawKeptRuns, bringKept, besideEachOther, besideEachOtherWhole,
  });
}(RtmUI));
