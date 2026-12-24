/* ==========================================================================
   FARF31.HTML: THE CASE CHANGES, AND IS RUN

   Every change of the case ends in commit(): it is noted for undo, kept in
   the browser's store, shown in the fields, and run. The run goes to
   farf31-worker.js, or is made here where a worker cannot be started (a page
   opened from the disk). A change while it runs waits for it, or stops it
   when it has gone on for long.

   many() makes a row of runs on a few workers at once, for the Variations
   tab and for the runs kept in the Compare tab.
   ========================================================================== */
(function (F) {
  'use strict';

  const { $, M, C, state, fmt } = F;
  const WORKER_URL = './farf31/js/farf31-worker.js?v=20261223';

  const WAIT = 120;      // ms from a change to its run: changes on each other's heels are one run
  const LONG = 1500;     // a run older than this is stopped when the case has changed
  const LIMIT = 30000;   // for one run among many
  const HANDS = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 2));

  const steps = new C.History();
  let worker = null, broken = false, seq = 0, timer = 0, barTimer = 0;
  let due = false;       // a run is about to begin
  let waiting = false;   // the case has changed since the run in hand began
  let fresh = false;     // the next result is of another case: no run before it to compare with
  let news = '';         // what the last change says for itself, before how its run went
  let cases = 0;         // how many cases there have been: a chart's zoom is kept within one

  /* What the numbers of a run depend on, as text (null in it is what is infinite, and nothing
     else): a case with another name or another dose factor has the same. */
  const inputText = (input) => JSON.stringify(input);
  /** A result held against the case there is, whose input is `m`: it is an old one,
      or that case's, with its name and its dose factors. */
  function hold(R, m) {
    R.stale = !!m.error || R.text !== inputText(m.input);
    if (!R.stale) R.kase = C.copy(state.kase);
  }

  function newWorker() {
    if (broken) return null;
    try { return new Worker(WORKER_URL); } catch (e) { broken = true; return null; }
  }

  /* ----------------------------------------------------------------------
     A change of the case
     ---------------------------------------------------------------------- */

  /**
   * The case has been changed. `what` names the change, as "Undo" will say
   * it: "the travel time", "Kd of U238".
   * @param {{fresh: boolean, told: ?string}} [o]  `fresh`: it is another case
   *   altogether; `told`: what the line under Run says of it, before how
   *   the run went
   */
  function commit(what, o = {}) {
    if (o.fresh) { fresh = true; cases++; }
    steps.record(state.kase, what);
    settle(what, o.told, o.fresh);
  }

  function settle(what, told, force) {
    const m = C.modelInput(state.kase), R = state.result;
    clearTimeout(timer);
    due = false;
    news = told || '';
    if (R) hold(R, m);
    if (fresh && m.error) { state.result = null; state.previous = null; }
    F.drawCase(force);
    F.save();
    if (m.error) {
      if (state.running) letGo();
      F.status(`${said()}${m.error}`, news ? 'warn' : 'error');
    } else if (R && !R.stale) {
      if (state.running) letGo();
      if (fresh) { fresh = false; state.previous = null; }   // as it was already
      tell();
    } else if (state.auto) {
      if (news) F.status(`${news} Running…`);
      due = true;
      timer = setTimeout(run, WAIT);
    } else F.status(`${told || `Changed: ${what}.`} ${R ? 'The results shown are from the run before; press Run.' : 'Press Run.'}`, 'warn');
    F.draw();
  }

  const said = () => (news ? `${news} ` : '');

  /** Another case in the place of the one there is. */
  function newCase(kase, what, told) {
    state.kase = kase;
    F.forgetColors();
    commit(what, { fresh: true, told });
  }

  function step(way) {
    const s = steps[way]();
    if (!s) return;
    state.kase = s.kase;
    settle(s.what, `${way === 'undo' ? 'Undone' : 'Done again'}: ${s.what}.`, true);
  }

  /* ----------------------------------------------------------------------
     Running it
     ---------------------------------------------------------------------- */

  function run() {
    clearTimeout(timer);
    due = false;
    const m = C.modelInput(state.kase);
    if (m.error) { F.status(m.error, 'error'); return; }
    const text = inputText(m.input);
    if (state.running) {
      if (state.running.text === text) { waiting = false; return; }
      if (performance.now() - state.running.began < LONG) { waiting = true; return; }
      letGo();
    }
    const job = { id: ++seq, began: performance.now(), input: m.input, text, kase: C.copy(state.kase), fresh };
    fresh = false; waiting = false;
    state.running = job;
    F.status(`${said()}Running…`);
    barTimer = setTimeout(() => { $('f31Progress').hidden = false; }, 250);   // a run that is over at once has no bar
    $('f31ProgressBar').style.width = '0';
    drawButtons();
    if (!worker) { worker = newWorker(); if (worker) listen(worker); }
    if (worker) worker.postMessage({ id: job.id, input: job.input }); else here(job);
  }

  function listen(w) {
    w.onmessage = (ev) => {
      const msg = ev.data, job = state.running;
      if (!job || msg.id !== job.id) return;   // of a run that was let go of
      if (msg.type === 'progress') { $('f31ProgressBar').style.width = `${(100 * msg.done / msg.n).toFixed(1)}%`; if (!$('f31Progress').hidden) F.status(`${said()}Running: ${msg.what}…`); }
      else if (msg.type === 'done') finish(job, msg.result);
      else fail(msg.message);
    };
    w.onerror = (ev) => {   // its script did not load: the run is made on the page
      ev.preventDefault();
      if (w !== worker) return;   // a worker that was stopped may say this too
      worker = null; broken = true;
      if (state.running) here(state.running);
    };
  }

  function here(job) {
    setTimeout(() => {
      if (state.running !== job) return;
      let result;
      try { result = M.run(job.input); } catch (e) { fail(e.message); return; }
      finish(job, result);
    }, 0);
  }

  /** What the page adds to a result: what it was made from. */
  function dress(result, input, kase) {
    result.input = input;
    result.kase = kase;
    result.text = inputText(input);
    result.series = {};
    for (const [name, pts] of Object.entries(input.series)) result.series[name] = M.normaliseSeries(pts, name);
    result.stale = false;
    return result;
  }

  /** The run in hand is over; `lost` when nothing came of it. */
  function over(lost) {
    if (lost && state.running.fresh) fresh = true;   // the next is still the first of its case
    state.running = null;
    clearTimeout(barTimer);
    $('f31Progress').hidden = true;
    drawButtons();
  }

  function finish(job, result) {
    over(false);
    dress(result, job.input, job.kase);
    result.wall = performance.now() - job.began;
    if (job.fresh) state.previous = null;
    else if (state.result && state.result.text !== result.text) state.previous = state.result;
    state.result = result;
    hold(result, C.modelInput(state.kase));
    F.compareFiles();
    if (waiting) run();
    else if (result.stale && !due) F.status('The case has been changed since this run began; press Run.', 'warn');
    else tell();
    F.draw();
  }

  /** The line under Run: how the run went. */
  function tell() {
    const R = state.result, bits = [];
    if (R.empty) bits.push('The travel time is negative: the output is empty, as in FARF31');
    else bits.push(`Done in ${(R.wall / 1000).toFixed(2)} s: ${R.times.length} output times, ${R.responses.length} unit response${R.responses.length === 1 ? '' : 's'}`);
    if (R.check) bits.push(`against ${R.check.method === 'dehoog' ? 'de Hoog' : 'the saddle-point method'}, the largest relative difference is ${fmt(R.check.worst, 2)}`);
    const failed = R.balance ? R.balance.failed.length : 0;
    if (failed) bits.push(`${failed === 1 ? 'one response does' : `${failed} responses do`} not carry what leaves the tube, and the release is not reliable (see Summary)`);
    if (R.notes.length && !failed) bits.push(R.notes.length === 1 ? 'one note on the Summary' : `${R.notes.length} notes on the Summary`);
    F.status(`${said()}${bits.join('; ')}.`, failed || (R.check && R.check.worst > 1e-4) ? 'warn' : 'ok');
  }

  function fail(message) {
    over(true);
    F.status(`The run failed: ${message}`, 'error');
    if (waiting) run();
    F.draw();
  }

  /** Stop the run in hand. */
  function letGo() {
    if (worker) { worker.terminate(); worker = null; }
    over(true);
  }

  function stop() {
    if (!state.running) return;
    clearTimeout(timer);   // a value typed just before is not run either
    due = false;
    letGo();
    F.status('Stopped.', 'warn');
    F.draw();
  }

  function drawButtons() {
    $('f31Stop').hidden = !state.running;
    $('f31Auto').checked = state.auto;
    for (const [id, what, verb] of [['f31Undo', steps.undoing, 'Undo'], ['f31Redo', steps.redoing, 'Redo']]) {
      $(id).disabled = !what;
      $(id).title = what ? `${verb}: ${what}` : `Nothing to ${verb.toLowerCase()}`;
      $(id).setAttribute('aria-label', what ? `${verb}: ${what}` : verb);
    }
  }

  /* ----------------------------------------------------------------------
     Many runs
     ---------------------------------------------------------------------- */

  /**
   * Run inputs one after another on a few workers.
   * @param {object[]} inputs  as Farf31Model.run takes them
   * @param {?object} want  what Farf31Model.runLean is to give of each; null
   *   for whole runs
   * @param {{each: ?function(number, object, number), done: function(object[])}} on
   *   `each` after every run, with its number, its result and how many are
   *   done; a run that failed has { error }
   * @returns {{stop: function}}
   */
  function many(inputs, want, { each, done }) {
    const n = inputs.length, out = new Array(n), hands = [];
    let next = 0, made = 0, stopped = false;
    const got = (q, result) => {
      out[q] = result;
      made++;
      if (each) each(q, result, made);
      if (made === n) { stop(); done(out); }
    };
    const dismiss = () => { for (const h of hands) { clearTimeout(h.timer); if (h.w) h.w.terminate(); } hands.length = 0; };
    const stop = () => { stopped = true; dismiss(); };

    const give = (h) => {
      clearTimeout(h.timer);
      if (next >= n) return;
      const q = next++;
      h.at = q;
      h.timer = setTimeout(() => { h.w.terminate(); got(q, { error: `it took more than ${LIMIT / 1000} s` }); if (stopped) return; if (hire(h)) give(h); else onPage(); }, LIMIT);
      h.w.postMessage({ id: q, input: inputs[q], lean: !!want });
    };
    const hire = (h) => {
      h.w = newWorker();
      if (!h.w) return false;
      h.w.onmessage = (ev) => {
        const msg = ev.data;
        if (stopped || msg.id !== h.at || msg.type === 'progress') return;
        got(msg.id, msg.type === 'done' ? msg.result : { error: msg.message });
        if (!stopped) give(h);
      };
      h.w.onerror = (ev) => {
        ev.preventDefault();
        broken = true;
        if (!stopped && hands.length) onPage();
      };
      if (want) h.w.postMessage({ want });
      return true;
    };
    // where there are no workers: here, a few runs at a time
    const onPage = () => {
      dismiss();
      let q = 0;
      const some = () => {
        const until = performance.now() + 40;
        while (q < n && performance.now() < until && !stopped) {
          if (!out[q]) { let r; try { r = want ? M.runLean(inputs[q], want) : M.run(inputs[q]); } catch (e) { r = { error: e.message }; } got(q, r); }
          q++;
        }
        if (q < n && !stopped) setTimeout(some, 0);
      };
      setTimeout(some, 0);
    };

    for (let q = 0; q < Math.min(HANDS, n); q++) { const h = { w: null, at: 0, timer: 0 }; if (!hire(h)) break; hands.push(h); }
    if (hands.length) hands.forEach(give); else onPage();
    return { stop };
  }

  Object.assign(F, { commit, newCase, run, stop, undo: () => step('undo'), redo: () => step('redo'), drawButtons, dress, many, inputText, steps, busy: () => due || !!state.running, caseNo: () => cases });
}(window.F31));
