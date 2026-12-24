/* ==========================================================================
   EROSION_CORROSION.HTML: THE CASE CHANGES, AND IS RUN

   Every change of the case ends in commit(), and of the hydro data in
   dataChanged(): it is noted for undo, kept in the browser's store, shown in
   the fields, and run. A run of ten realisations of 7,000 holes takes some
   ten milliseconds, so it is made on the page itself.
   ========================================================================== */
(function (F) {
  'use strict';

  const { $, el, T, C, M, state, fmt, count } = F;

  const WAIT = 120;            // ms from a change to its run: changes on each other's heels are one run
  const LONG = 150;            // ms: a run like the one before that took this long says so first

  const steps = new C.History();
  let timer = 0;
  let due = false;             // a run is about to begin
  let news = '';               // what the last change says for itself, before how its run went
  let odd = false;             // and whether that is something to look at

  /** A long list in short: its length and a number that another list hardly has. */
  const prints = new WeakMap();
  function print(list) {
    if (!prints.has(list)) {
      let a = 0x811c9dc5;
      let b = 5381;
      for (const x of list) for (const c of `${x},`) { a = Math.imul(a ^ c.charCodeAt(0), 0x01000193); b = (Math.imul(b, 33) + c.charCodeAt(0)) | 0; }
      prints.set(list, [list.length, a, b]);
    }
    return prints.get(list);
  }

  /** What the numbers of a run depend on, as text: a case with another name has the same. */
  function keyNow() {
    const k = state.kase;
    const h = k.hs;
    return JSON.stringify([k.params, h.table, { generic: h.generic, custom: [h.customText, h.customUnit], file: h.file && [h.file.name, h.file.from, print(h.file.values)] }[h.table] || 0,
      k.totalHoles, k.particles, k.inflow ? [k.inflow.name, print(k.inflow.ids)] : 0, state.hydro.map((x) => x.id)]);
  }

  /** Why the case cannot be run as it is, or ''. */
  function cannot() {
    if (!state.hydro.length) return 'Load hydro data: open a file, or drop one on the page.';
    const why = C.impossible(state.kase);
    if (why) return why;
    if (state.kase.hs.table === 'custom' && !state.kase.hs.customText.trim()) return 'Give the sulphide values under Own list.';
    try { C.sulphide(state.kase); } catch (e) { return e.message; }
    return '';
  }

  /**
   * What stands in the place of results there are none of: null when there
   * are. `what` ends "... to see".
   */
  function nothing(what) {
    if (state.run) return null;
    if (!state.hydro.length) return [`Load hydro data to see ${what}.`, el('button', { type: 'button', class: 'ec-btn secondary small', 'data-on-click': 'ec:open', 'data-input': 'ecFile', text: 'Open…' })];
    const why = cannot();
    return [due ? 'Running…' : why ? `The case cannot be run as it is. ${why}` : `Press Run to see ${what}.`];
  }

  /* ----------------------------------------------------------------------
     A change
     ---------------------------------------------------------------------- */

  /**
   * The case has been changed. `what` names the change, as "Undo" will say
   * it: "the buffer loss model".
   * @param {object} [o]
   *   force   true for another case altogether: every field is written
   *   fields  the keys of parameters that were set by something else than
   *           their own field
   *   told    what the line under Run says of it, before how the run went
   *   odd     that is something to look at
   *   now     run at once, also where the case is not run as it is changed
   */
  function commit(what, o = {}) {
    F.fillSeries();
    const other = steps.record(state.kase, what);
    if (other || o.now) settle(o.told || '', o.force || o.fields, { what, now: o.now, odd: o.odd });
    else F.drawCase();      // the same number in other words, say: written as the page writes it
  }

  /** The hydro data have been changed, or something was read into the case. `failed`: nothing was, and `told` says why. */
  function dataChanged(told, bad, failed) {
    if (failed) {
      if (due) { news = told; odd = true; }      // the run that is about to begin says it too: its line takes the place of this one
      F.status(told, 'error');
      return;
    }
    commit('what was read from a file', { told, now: true, odd: bad });
  }

  function settle(told, force, { what, now, odd: bad }) {
    clearTimeout(timer);
    due = false;
    news = told;
    odd = !!bad;
    F.arrange();
    const why = cannot();
    if (!state.hydro.length) state.run = null;
    state.stale = !!state.run && state.run.key !== keyNow();
    if (state.run && !state.stale) { state.run.kase = F.withFiles(); state.run.label = state.kase.name || C.describe(state.kase); }
    F.drawCase(force);
    F.save();
    if (why) F.status(`${said()}${why}`, state.hydro.length ? 'error' : odd ? 'warn' : '');
    else if (state.run && !state.stale) tell();
    else if (state.auto || now) {
      due = true;
      if (news) F.status(`${news} Running…`);
      timer = setTimeout(run, now ? 0 : WAIT);
    } else F.status(`${told || `Changed: ${what}.`} ${state.run ? 'The results shown are from the run before; press Run.' : 'Press Run.'}`, 'warn');
    drawButtons();
    F.draw();
  }

  const said = () => (news ? `${news} ` : '');

  /** Another case in the place of the one there is: { kase, notes } as ECCase gives it. */
  function takeCase({ kase, notes = [] }, what, told) {
    state.notes = { about: told, what, list: notes, hydro: kase.hydroFiles };
    kase.hydroFiles = [];
    state.kase = kase;
    F.fillSeries();
    commit(what, { told, force: true, now: true, odd: caseNotes().length > 0 });
  }

  /** What is to be known of the case that was opened, for as long as it is so: when nothing is left, the notes are over. */
  function caseNotes() {
    const n = state.notes;
    if (!n || n.undone) return [];
    const have = F.hydroNames().map(T.bare);
    const lack = n.hydro.filter((name) => !have.includes(T.bare(name)));
    const list = [...n.list, lack.length ? `It was made with hydro data that ${lack.length > 1 ? 'are' : 'is'} not loaded here: ${T.listed(lack, 4)}.` : ''].filter(Boolean);
    if (!list.length) state.notes = null;
    return list;
  }

  function step(way) {
    const s = steps[way]();
    if (!s) return;
    state.kase = s.kase;
    F.fillSeries();
    if (state.notes && state.notes.what === s.what) state.notes.undone = way === 'undo';
    settle(`${way === 'undo' ? 'Undone' : 'Done again'}: ${s.what}.`, true, { what: s.what });
  }

  /* ----------------------------------------------------------------------
     The run
     ---------------------------------------------------------------------- */

  function run() {
    clearTimeout(timer);
    const why = cannot();
    if (why) { F.status(`${said()}${why}`, state.hydro.length ? 'error' : ''); F.draw(); return; }
    if (state.run && state.run.ms > LONG) {
      due = true;
      F.status(`${said()}Running…`);
      timer = setTimeout(work, 30);      // after that is on the screen
    } else work();
  }

  function work() {
    due = false;
    const sulphide = C.sulphide(state.kase);
    const tables = state.hydro.map((h) => ({ ...h.table, name: h.name }));
    const began = performance.now();
    let out;
    try { out = M.evaluateMany(tables, sulphide.values, state.kase.params); } catch (e) {
      F.status(`The calculation failed: ${e.message}`, 'error');
      window.reportFailure('ec:run', e);
      F.draw();
      return;
    }
    const kase = F.withFiles();
    state.run = { out, tables, names: F.hydroNames(), twins: state.hydro.map((h) => h.twin), kase, sulphide, label: kase.name || C.describe(kase), key: keyNow(), ms: performance.now() - began };
    state.stale = false;
    tell();
    drawButtons();
    F.draw();
  }

  /** A run that is about to begin is made now: for what is done with the results by a press that comes straight after a change. */
  function finish() { if (due) { clearTimeout(timer); work(); } }

  /** The line under Run: how the run went. */
  function tell() {
    const { out, ms } = state.run;
    const { summary: s, results } = out;
    const took = `Done in ${ms < 1 ? 'under 1' : Math.round(ms).toLocaleString('en')} ms`;
    const none = results.every((r) => r.key.nReject === r.n);
    F.status(`${said()}${took}: ${none ? 'every hole is rejected' : `${fmt(s.meanFailedCorrected.mean)} failed canisters, corrected mean; ${count(s.nFailRowsTotal, 'failure time')}`}.`, odd ? 'warn' : 'ok');
  }

  function drawButtons() {
    $('ecAutoRun').checked = state.auto;
    $('ecRun').disabled = !state.hydro.length;
    for (const [id, what, verb] of [['ecUndo', steps.undoing, 'Undo'], ['ecRedo', steps.redoing, 'Redo']]) {
      $(id).disabled = !what;
      $(id).setAttribute('aria-label', what ? `${verb}: ${what}` : verb);
    }
  }

  /** The bar over the results when they are not of the case as it is. */
  function drawStale(tab) {
    const old = state.stale && !due && !['vary', 'help', 'settings'].includes(tab);
    const why = old ? cannot() : '';
    $('ecStale').hidden = !old;
    if (!old) return;
    $('ecStaleText').textContent = why ? `These are the results of the run before; the case as it is now cannot be run. ${why}` : 'The case has been changed: these are the results of the run before.';
    $('ecStaleRun').hidden = !!why;
  }

  Object.assign(F, { commit, dataChanged, takeCase, caseNotes, run, finish, cannot, nothing, undo: () => step('undo'), redo: () => step('redo'), drawButtons, drawStale, steps, busy: () => due });
}(window.EC));
