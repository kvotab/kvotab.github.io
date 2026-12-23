/* ==========================================================================
   FACSIMILE.HTML: THE COMPARE TAB

   Several runs beside one another: the model with several scenarios'
   settings, with one setting at several values, or at several tolerances;
   the run that is on Charts; and results that were made somewhere else.

   Each run made here is a message to a worker of this tab's own, up to four
   at a time, so the page's own worker stays free for Run and for the text
   being checked. A run is kept thinned to some fifteen hundred points, with
   its figures read off all of them first. The rules -- names, figures, the
   values of a sweep, the reading of a file -- are in facsimile-runs.js.
   ========================================================================== */
/* global Plotly, JSZip, XlsxWriter, XLSX, registerActions, reportFailure, notifyUser, kvotCsvCell, kvotFormatBytes,
          FACSIMILE_PRESETS, FacsimileOdeJulia, FacsimileResults, FacsimileRuns, handleFacsimileMessage */
(function (ui) {
  'use strict';

  const { $, esc, state, on, YEAR_S, WORKER_URL, fmtFig, fmtTime, fmtTol, figures } = ui;
  const R = FacsimileRuns;
  const READER_URL = 'facsimile/js/facsimile-read-worker.js?v=20261222';
  const SHEETJS_URL = 'vendors/js/xlsx-0.20.3.full.min.js?v=20261009';

  /** Points kept of a run: enough for its charts, and for its value at any time to four figures. */
  const KEPT = 1500;
  /** More workers than this gain little on the machines the page is used on, and hold memory each. */
  const WORKERS = 4;
  /** Up to so many lines, pointing at a chart gives all of their values at that time; past it, the nearest line's. */
  const FEW = 8;

  /** How the tab is set up, kept between visits. The runs themselves are not. */
  const set = {
    mode: 'scenarios', scenarios: ['2a', '13a', '13g', '16a'],
    setting: 'DOSERI', values: {}, tolerances: '1e-5, 1e-6, 1e-7, 1e-8, 1e-9', keep: false,
    figure: 'end', at: '100', atUnit: 'years', share: '1',
    draw: 'time', x: 'TIMH', xMin: '1e-2', log: true,
    quantities: [], chosen: false,       // the quantities, once the reader has added or taken away one
  };

  /**
   * The runs, in the order they are listed. Each is
   *   { id, name, renamed, key, asked, group, order, value, rtol, method, text, clamp, solver,
   *     status: 'waiting' | 'running' | 'done' | 'partial' | 'failed', frac, message,
   *     data: the thinned points, figures: Map(name -> figuresOf), to: seconds, look, shown }
   * `asked` is true for one the set-up made, which the next Run replaces;
   * one added by hand stays until it is taken off the list.
   */
  let runs = [];
  let nextId = 1;
  let reference = 0;         // the id of the run the others are compared with, 0 for none
  let sorted = null;         // { name, down }: the column the list is in order of
  let going = null;          // the runs at work, while there are any

  const byId = (id) => runs.find((r) => r.id === Number(id));
  /** The run the others are held against: none where it has gone from the list, or is not in yet. */
  const refRun = () => runs.find((r) => r.id === reference && r.data);
  const withData = () => runs.filter((r) => r.data);
  /** What a run is of: two with the same key are the same run. */
  const keyOf = ({ clamp, solver, text }) => [clamp, JSON.stringify(solver), ui.runKey(text)].join('\n');
  /** A name none of the others has: 16a, and 16a (2) where there is one. */
  function ownName(name, others) {
    const taken = new Set(others.map((r) => r.name));
    let mine = name;
    for (let k = 2; taken.has(mine); k++) mine = `${name} (${k})`;
    return mine;
  }
  const listOf = (words) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`);

  /* ---------------------------------------------------------------------
     What to run
     --------------------------------------------------------------------- */
  /** Whether the model in the editor has the settings the scenarios are made of. */
  function scenariosFit() {
    if (!state.compiled) return true;
    const have = new Set(state.compiled.settings.map((s) => s.name));
    return Object.keys(FACSIMILE_PRESETS[0].settings).every((n) => have.has(n));
  }
  const mode = () => (set.mode === 'scenarios' && !scenariosFit() ? 'setting' : set.mode);

  /** The setting that is given several values: the one chosen, or the model's first. */
  function setting() {
    const list = (state.compiled && state.compiled.settings) || [];
    return list.find((s) => s.name === set.setting) || list[0] || null;
  }

  /** The values for a setting where none have been typed: those the scenarios give it, or half and twice what it is. */
  function suggested(s) {
    const theirs = [...new Set(FACSIMILE_PRESETS.map((p) => p.settings[s.name]).filter((v) => v !== undefined))];
    if (s.isTable) return theirs.length > 1 ? theirs.join(', ') : state.compiled.tableNames.join(', ');
    const numbers = theirs.map(Number).filter(Number.isFinite).sort((a, b) => a - b);
    if (numbers.length > 1 && numbers.length <= 8) return numbers.join(', ');
    const now = Number(s.value);
    return now > 0 ? [now / 2, now, now * 2].map((v) => String(Number(v.toPrecision(4)))).join(', ') : '';
  }
  const valuesOf = (s) => (typeof set.values[s.name] === 'string' ? set.values[s.name] : suggested(s));

  /**
   * What the set-up asks for: { n, solver, ... }, or { error } in words where
   * it cannot be run as it stands.
   */
  function asked() {
    if (state.compileError) return { error: 'The model text does not compile; the Model tab says where.' };
    if (!state.compiled) return { error: 'The model is being compiled.' };
    let solver;
    try { solver = ui.solverPayload(); } catch (e) { return { error: `${e.message}.` }; }
    const refusal = ui.methodRefusal(solver.method);
    if (refusal) return { error: refusal };
    const how = mode();
    if (how === 'scenarios') {
      const list = FACSIMILE_PRESETS.filter((p) => set.scenarios.includes(p.id));
      return list.length ? { how, n: list.length, list, solver } : { error: 'Choose one or more scenarios.' };
    }
    if (how === 'setting') {
      const s = setting();
      if (!s) return { error: 'This model has no settings.' };
      const { values, error } = R.parseValues(valuesOf(s), s.isTable ? state.compiled.tableNames : null);
      return error ? { error: `${error}.` } : { how, n: values.length, values, setting: s, solver };
    }
    const { values, error } = R.parseValues(set.tolerances);
    if (error) return { error: `${error}.` };
    const odd = values.find((v) => !(Number(v) > 0 && Number(v) < 1));
    if (odd !== undefined) return { error: `A relative tolerance lies between 0 and 1, and ${odd} does not.` };
    return { how, n: values.length, values: values.sort((a, b) => b - a), solver };
  }

  /** What the case in the editor is called, one of its settings left out of account. */
  function caseWithout(name) {
    const { near } = ui.caseOf(ui.settingsNow(), state.text);
    return R.caseName(near && { preset: near.preset, changes: near.changes.filter(([n]) => n !== name) },
      { edited: ui.bodyEdited(state.text), source: state.source });
  }

  /** The runs the set-up asks for, each with the model text it is of. */
  function jobsOf(want) {
    // Without the length of the page's own run: each text's TEND is the length of its run.
    const { tendYears, ...solver } = want.solver;
    const { clamp } = state.solver;
    const base = { clamp, solver, method: ui.methodLabel(), model: state.compiled };
    const jobs = [];
    if (want.how === 'scenarios') {
      const edited = ui.bodyEdited(state.text) ? ', model edited' : '';
      for (const p of want.list) {
        const { text } = ui.textWithPreset(state.text, p);
        // One that comes with a tighter tolerance than the panel has needs it: 13g's water is not settled at 13a's.
        const rtol = Math.min(solver.rtol, p.solver.rtol);
        jobs.push({ ...base, solver: { ...solver, rtol }, text, name: `${p.id}${edited}` });
      }
    } else if (want.how === 'setting') {
      const { name } = want.setting;
      const called = caseWithout(name);
      for (const value of want.values) {
        jobs.push({ ...base, text: ui.textWithSetting(state.text, name, value), name: `${called}, ${name} ${value}`, by: name, value: Number(value) });
      }
    } else {
      for (const value of want.values) {
        const rtol = Number(value);
        jobs.push({ ...base, solver: { ...solver, rtol }, text: state.text, name: `${ui.nameNow()}, rtol ${fmtTol(rtol)}`, by: 'rtol', value: rtol });
      }
    }
    // Three or more numbers in order are drawn as such: one hue, a step of it to each.
    const group = { kind: want.how, n: jobs.length, by: jobs[0].by, ordered: jobs.length > 2 && jobs.every((j) => Number.isFinite(j.value)) };
    return jobs.map((job, order) => ({ ...job, group, order, rtol: job.solver.rtol, key: keyOf(job) }));
  }

  /* ---------------------------------------------------------------------
     Running them
     --------------------------------------------------------------------- */
  const fresh = (run) => ({ id: nextId++, shown: true, frac: 0, message: '', renamed: false, status: 'waiting', ...run });

  /**
   * Run, or Stop while runs are at work. What the set-up asked for last time
   * makes way for what it asks for now, and a run that is wanted again as it
   * was is not made again.
   */
  function go() {
    if (going) { halt(); return; }
    const want = asked();
    if (want.error) { renderSetup(); return; }
    const had = new Map(runs.filter((r) => r.key && r.status === 'done').map((r) => [r.key, r]));
    const made = jobsOf(want).map((job) => {
      const old = had.get(job.key);
      if (!old) return fresh({ ...job, asked: true });
      const { name, ...rest } = job;
      if (!old.renamed) old.name = name;
      // A colour of its own is kept; a step of a hue is the step of the series it was in.
      const own = old.look && old.look.slot !== undefined && !job.group.ordered;
      return Object.assign(old, rest, { look: own ? old.look : null, shown: true });
    });
    const rest = runs.filter((r) => !made.includes(r) && (set.keep || !r.asked));
    made.forEach((r, k) => { if (!r.renamed) r.name = ownName(r.name, [...rest, ...made.slice(0, k)]); });
    runs = set.keep ? [...rest, ...made] : [...made, ...rest];
    // At several tolerances the tightest is what the others are held against.
    if (want.how === 'tolerance' && made.length > 1) reference = made[made.length - 1].id;
    dress();
    const todo = made.filter((r) => r.status === 'waiting');
    if (todo.length) work(todo);
    render();
    ui.saveState();
  }

  /** The runs that wait, through as many workers as the machine has room for. */
  function work(todo) {
    const queue = todo.slice();
    const pool = [];
    const mine = {
      n: todo.length, done: 0,
      stop() { queue.length = 0; pool.forEach((w) => w.terminate()); },
      /** One of them taken off the list: out of the queue, or out of the worker that is at it. */
      drop(run) {
        mine.n -= 1;
        todo.splice(todo.indexOf(run), 1);
        const at = queue.indexOf(run);
        if (at >= 0) { queue.splice(at, 1); return; }
        const w = pool.find((x) => x.run === run);
        if (!w) return;
        w.terminate();
        pool.splice(pool.indexOf(w), 1);
        if (queue.length) next(hire()); else if (!pool.length) over();
      },
    };
    going = mine;
    /** How far all of them have come, for the title of the browser's tab. */
    const told = () => ui.titleProgress('compare', todo.reduce((sum, r) => sum + (r.status === 'waiting' ? 0 : r.status === 'running' ? r.frac : 1), 0) / todo.length);
    const over = () => {
      if (going !== mine) return;
      going = null;
      const failed = todo.filter((r) => r.status !== 'done').length;
      ui.titleProgress('compare', null, failed ? `${failed} failed` : 'Done');
      render();
    };
    const begin = (run) => { run.status = 'running'; run.frac = 0; renderStatus(run); told(); };
    const message = (run) => ({ type: 'run', id: run.id, text: run.text, clampNegative: run.clamp, solver: run.solver });
    const answer = (run, reply) => {
      if (going !== mine) return;
      if (reply.type === 'progress') { run.frac = reply.frac; renderStatus(run); told(); return; }
      mine.done += 1;
      take(run, reply);
      told();
      render();
    };

    /** On the page's own thread, one after another, where there is no worker to be had. */
    const inline = () => {
      const run = queue.shift();
      if (!run || going !== mine) { over(); return; }
      begin(run);
      setTimeout(() => {
        const { method } = run.solver;
        // One that can take minutes would hold the page for them.
        if (method !== 'ndf' && !FacsimileOdeJulia.quick(method)) answer(run, { type: 'error', error: { message: 'There is no background worker to run this method in.' } });
        else try { handleFacsimileMessage(message(run), (reply) => answer(run, reply)); } catch (e) { answer(run, { type: 'error', error: { message: e.message } }); }
        inline();
      }, 20);
    };

    const next = (w) => {
      const run = queue.shift();
      w.run = run || null;
      if (run) { begin(run); w.postMessage(message(run)); return; }
      w.terminate();
      pool.splice(pool.indexOf(w), 1);
      if (!pool.length) over();
    };
    const hire = () => {
      const w = new Worker(WORKER_URL);
      w.onmessage = (ev) => { const { run } = w; if (!run) return; answer(run, ev.data); if (ev.data.type !== 'progress' && going === mine) next(w); };
      w.onerror = (ev) => {
        // It is dealt with here, and is not the page's as well.
        ev.preventDefault();
        // One that was let go says nothing of those at work: the browser
        // sends an error of a worker stopped while it was loading its scripts,
        // and the first to fail has spoken for the others.
        if (going !== mine || !pool.includes(w)) return;
        // The worker itself, not the model: what each was at goes back in the
        // queue and is made on the page, if it is a method that can be.
        reportFailure('facsimile compare worker', ev.message || ev);
        const held = pool.map((x) => { x.terminate(); return x.run; }).filter(Boolean);
        pool.length = 0;
        held.forEach((run) => { run.status = 'waiting'; renderStatus(run); });
        queue.unshift(...held);
        inline();
      };
      pool.push(w);
      return w;
    };
    const size = Math.max(1, Math.min(WORKERS, (navigator.hardwareConcurrency || 2) - 1, queue.length));
    try {
      for (let k = 0; k < size; k++) hire();
      pool.slice().forEach(next);
    } catch (e) {
      pool.forEach((w) => w.terminate());
      pool.length = 0;
      inline();
    }
  }

  /** Ends the work: the runs not finished leave the list, those that are stay. */
  function halt() {
    if (!going) return;
    const mine = going;
    going = null;
    mine.stop();
    ui.titleProgress('compare', null, 'Stopped');
    runs = runs.filter((r) => r.status !== 'waiting' && r.status !== 'running');
    render();
  }

  /** What came of a run: its figures off every point, and as many of the points as are kept. */
  function take(run, reply) {
    const r = reply.type === 'result' ? reply : reply.partial;
    if (r && r.n > 1) fill(run, r);
    if (reply.type === 'result') { run.status = 'done'; return; }
    run.status = run.data ? 'partial' : 'failed';
    run.message = reply.error.message;
    if (run.data) run.message = `Ended at ${fmtTime(run.to)}: ${run.message}`;
  }

  /** The points and the figures of a run off the page's own kind of result. */
  function fill(run, r) {
    const names = [...r.observeNames, ...r.species.map(ui.stateSeries)];
    run.figures = new Map(names.map((name) => [name, R.figuresOf(r.t, ui.columnOf(r, name))]).filter(([, f]) => f));
    run.to = r.t[r.n - 1];
    const rows = FacsimileResults.thin(r.t, KEPT, (r.events || []).map((ev) => ev.t));
    const pick = (flat, width) => {
      const out = new Float64Array(rows.length * width);
      rows.forEach((k, i) => out.set(flat.subarray(k * width, (k + 1) * width), i * width));
      return out;
    };
    run.data = {
      t: Float64Array.from(rows, (k) => r.t[k]), n: rows.length,
      observeNames: r.observeNames, species: r.species, nspecies: r.nspecies,
      observed: pick(r.observed, r.observeNames.length), states: pick(r.states, r.nspecies),
    };
  }

  /** ... and off a table that was read from a file. */
  function fillTable(run, { t, columns }) {
    run.figures = new Map([...columns].map(([name, y]) => [name, R.figuresOf(t, y)]).filter(([, f]) => f));
    run.to = t[t.length - 1];
    const rows = FacsimileResults.thin(t, KEPT);
    const pick = (y) => Float64Array.from(rows, (k) => y[k]);
    run.data = { t: pick(t), n: rows.length, columns: new Map([...columns].map(([name, y]) => [name, pick(y)])) };
  }

  /** One series of a run's kept points, or null where the run has none of that name. */
  function seriesOf(run, name) {
    const d = run.data;
    if (!d.columns) return ui.columnOf(d, name);
    if (name === 'TIMH') return Float64Array.from(d.t, (v) => v / 3600);
    if (name === 'TIMY') return Float64Array.from(d.t, (v) => v / YEAR_S);
    return d.columns.get(name) || null;
  }

  /* ---------------------------------------------------------------------
     How each is drawn
     --------------------------------------------------------------------- */
  /*
    Runs in the order of a number -- a dose rate, a tolerance -- are steps of
    one hue, the first the faintest on the page's ground. Three hues, for
    three such series kept side by side; the lines beside them take none of
    the three. Every other run has a colour and a dash of its own, which stays
    its own when others are hidden or taken off.
  */
  const RAMPS = {
    light: [['#7bb4fd', '#418eec', '#0b6aca', '#004998', '#002c5e'], ['#eb9b73', '#ce7140', '#aa4c0f', '#7f3000', '#501b00'], ['#66c7a0', '#47a17e', '#287d5e', '#005a40', '#003a23']],
    dark: [['#1b589e', '#4579ba', '#6d9bd5', '#96bef1', '#bfe1ff'], ['#884119', '#af5f34', '#d48054', '#f5a57d', '#ffccab'], ['#13684b', '#2a8a68', '#4bae87', '#75d0aa', '#a4f2cf']],
  };
  function step(ramp, at) {
    const stops = RAMPS[ui.isDark() ? 'dark' : 'light'][ramp];
    const x = at * (stops.length - 1);
    const k = Math.min(Math.floor(x), stops.length - 2);
    const mix = [1, 3, 5].map((i) => {
      const a = parseInt(stops[k].slice(i, i + 2), 16), b = parseInt(stops[k + 1].slice(i, i + 2), 16);
      return Math.round(a + (b - a) * (x - k));
    });
    return `rgb(${mix.join(', ')})`;
  }
  /** Gives every run that has none its looks. */
  function dress() {
    const taken = () => new Set(runs.map((r) => r.look && r.look.ramp).filter((k) => k !== undefined && k !== null));
    for (const run of runs) {
      if (run.look || !(run.group && run.group.ordered)) continue;
      const kin = runs.find((r) => r.group === run.group && r.look && r.look.ramp !== undefined);
      const free = [0, 1, 2].find((k) => !taken().has(k));
      run.look = { ramp: kin ? kin.look.ramp : free === undefined ? 0 : free, at: run.order / (run.group.n - 1) };
    }
    const ramps = taken();
    const slots = new Set(runs.map((r) => r.look && r.look.slot).filter((k) => k !== undefined && k !== null));
    let k = 0;
    for (const run of runs) {
      if (run.look) continue;
      while (slots.has(k) || ramps.has(k % 8)) k += 1;
      slots.add(k);
      run.look = { slot: k };
    }
  }
  const lookOf = (run) => (run.look.slot === undefined ? { color: step(run.look.ramp, run.look.at), dash: 'solid' } : ui.lineLook(run.look.slot));

  const DASH = { solid: '', dash: '6 3', dot: '2 2.5', dashdot: '6 2.5 2 2.5', longdash: '10 3' };
  function swatch(run) {
    const { color, dash } = lookOf(run);
    return `<svg class="fac-swatch" width="26" height="10" aria-hidden="true"><line x1="1" y1="5" x2="25" y2="5" stroke="${color}" stroke-width="${
      run.id === reference ? 4 : 2.5}"${DASH[dash] ? ` stroke-dasharray="${DASH[dash]}"` : ''}/></svg>`;
  }

  /* ---------------------------------------------------------------------
     What is shown of them
     --------------------------------------------------------------------- */
  /** The model a series' word and unit are read off: that of the first run that has one and the series. */
  function quantityOf(name) {
    const run = runs.find((r) => r.model && r.figures && r.figures.has(name));
    return ui.quantity(name, run ? run.model : state.compiled);
  }
  /** Every series some run on the list has. */
  const available = () => new Set(withData().flatMap((r) => [...r.figures.keys()]));

  /** The canister's six that the study's cases are told apart by; any other model's first few. */
  function usual() {
    const model = (runs.find((r) => r.model) || {}).model || state.compiled;
    return ui.isCanister(model) ? ['H2OTOTAL', 'O2MOL', 'H2MOL', 'PRESSP', 'HNO3MOL', 'NH3MOL'] : ui.mainSeries(model).slice(0, 6);
  }
  /**
   * The quantities on show. Those the reader has chosen, which can have been
   * for another model's runs: where these have none of them, the usual ones,
   * and of a file with none of those either, the first it has.
   */
  function quantities() {
    const have = available();
    const mine = set.quantities.filter((n) => have.has(n));
    if (set.chosen && (mine.length || !set.quantities.length)) return mine;
    const list = usual().filter((n) => have.has(n));
    return list.length ? list : [...have].filter((n) => n !== 'TIMH' && n !== 'TIMY').slice(0, 6);
  }

  const seconds = () => Number(set.at) * (set.atUnit === 'years' ? YEAR_S : 3600);
  const share = () => Number(set.share) / 100;
  /** What the table reads off each run, in words that follow the name of a quantity. */
  function where() {
    return {
      end: 'at the end', max: 'at its highest', min: 'at its lowest',
      at: `at ${set.at} ${set.atUnit === 'years' ? 'years' : 'h'}`, gone: `down to ${set.share} % of its highest`,
    }[set.figure];
  }
  /** That figure of one series of one run: { v } and, where it is one, { t } the time it was so; null where there is none. */
  function figureOf(run, name) {
    const f = run.figures && run.figures.get(name);
    if (!f) return null;
    if (set.figure === 'end') return { v: f.end };
    if (set.figure === 'max') return { v: f.max, t: f.tmax };
    if (set.figure === 'min') return { v: f.min, t: f.tmin };
    const y = seriesOf(run, name);
    const v = set.figure === 'at' ? R.valueAt(run.data.t, y, seconds()) : R.fallsTo(run.data.t, y, share());
    return Number.isFinite(v) ? { v } : null;
  }
  /** Whether the figure is itself a time. */
  const isTime = () => set.figure === 'gone';
  const showFigure = (v, q) => (isTime() ? fmtTime(v) : fmtFig(v * q.factor));

  /** A figure against the reference's, in a word: +3.2 %, or how many times it where that says more. */
  function against(v, ref) {
    if (v === ref) return '0 %';
    if (!(ref !== 0) || !Number.isFinite(v / ref)) return '';
    const ratio = v / ref;
    if (ratio > 0 && (ratio >= 10 || ratio <= 0.1)) return `×${figures(ratio, 2)}`;
    const pc = 100 * (ratio - 1);
    return Math.abs(pc) < 0.01 ? '<0.01 %' : `${pc < 0 ? '−' : '+'}${figures(Math.abs(pc), 2)} %`;
  }
  /** What is as good as none of a quantity: a millionth of the most that any of the runs had of it. Of a time there is no such thing. */
  const nought = (name) => (isTime() ? -1 : 1e-6 * withData().reduce((a, r) => Math.max(a, (r.figures.get(name) || { max: 0 }).max), 0));
  const percent = (x) => (x < 1e-4 ? 'less than 0.01 %' : `${figures(100 * x, 2)} %`);

  // A sentence's first word with a capital where it is a word and not a symbol such as pH.
  const opening = (s) => s.replace(/^[a-z]{2,}(?![A-Za-z])/, (word) => word[0].toUpperCase() + word.slice(1));

  /**
   * What a series of tolerances says of the figures on show: from which one
   * on each stays within 1 % of the tightest's, and which of them have not
   * come to rest. Under a millionth of a quantity's highest is none of it
   * left, and two such figures agree however many times the one is the other.
   */
  function verdict() {
    const last = runs.filter((r) => r.group && r.group.kind === 'tolerance').pop();
    const list = last ? runs.filter((r) => r.group === last.group && r.status === 'done').sort((a, b) => b.rtol - a.rtol) : [];
    if (going) return '';
    const at = (k) => fmtTol(list[k].rtol);
    const n = list.length;
    const of = quantities().map((name) => {
      const says = R.settles(list.map((r) => (figureOf(r, name) || { v: NaN }).v), { nought: Math.max(0, nought(name)) });
      return says && { label: quantityOf(name).label, ...says };
    }).filter(Boolean);
    const named = (those) => listOf(those.map((q) => q.label));
    const gone = of.filter((q) => q.gone);
    const moves = of.filter((q) => !q.gone && q.from < 0).sort((p, q) => q.off - p.off);
    const still = of.filter((q) => !q.gone && q.from >= 0);
    const says = [];
    if (still.length) {
      const from = [...new Set(still.map((q) => q.from))].sort((p, q) => p - q);
      const parts = from.map((k) => `${named(still.filter((q) => q.from === k))} ${k ? `from ${at(k)} on` : n === 2 ? `at ${at(0)}` : 'at every tolerance here'}`);
      says.push(`Within 1 % of the run at ${at(n - 1)}, ${where()}: ${parts.join('; ')}.`);
    }
    if (moves.length) {
      says.push(`Not settled${still.length ? '' : ` ${where()}`}: ${listOf(moves.map((q) => `${q.label} (${percent(q.off)} off at ${at(n - 2)})`))}. A run at a tighter tolerance than ${at(n - 1)} would tell what ${
        moves.length === 1 ? 'it is' : 'they are'}.`);
    }
    if (gone.length) says.push(`${opening(named(gone))} ${gone.length === 1 ? 'is' : 'are'} all but gone in each.`);
    return says.join(' ');
  }

  /* ---------------------------------------------------------------------
     Drawing the tab
     --------------------------------------------------------------------- */
  function render() {
    if ($('pane-compare').hidden) return;
    renderSetup();
    renderList();
    // While runs come in, a few a second, the charts are drawn now and then and not for each.
    if (going) { if (!soon) soon = setTimeout(() => { soon = null; renderCharts(); }, 600); return; }
    clearTimeout(soon);
    soon = null;
    renderCharts();
  }
  let soon = null;

  /** The set-up box: the choice's own controls, what will be run in words, and the button with how many. */
  function renderSetup() {
    if ($('pane-compare').hidden || ui.underPress(document.querySelector('.fac-setup'), renderSetup)) return;
    const how = mode();
    const fit = scenariosFit();
    const pick = $('facCmpMode');
    pick.value = how;
    pick.querySelector('[value="scenarios"]').disabled = !fit;
    $('facCmpScenarios').hidden = how !== 'scenarios';
    $('facCmpSetting').hidden = how !== 'setting';
    $('facCmpTolerance').hidden = how !== 'tolerance';
    document.querySelectorAll('.fac-scn').forEach((b) => b.setAttribute('aria-pressed', String(set.scenarios.includes(b.dataset.id))));
    document.querySelectorAll('.fac-scn-row').forEach((row) => {
      row.querySelector('.fac-scn-all').textContent = row.querySelector('.fac-scn[aria-pressed="false"]') ? 'all' : 'none';
    });
    renderSettingChoice();

    const want = asked();
    const by = want.solver && `${ui.methodLabel()} at a relative tolerance of ${fmtTol(want.solver.rtol)}`;
    const note = $('facCmpNote');
    note.classList.toggle('bad', !!want.error && !!state.compiled);
    note.textContent = want.error || {
      scenarios: () => `The model in the editor with each scenario’s settings, by ${by}${
        want.list.some((p) => p.solver.rtol < want.solver.rtol) ? ', or at the scenario’s own where that is tighter' : ''}.`,
      setting: () => `${state.caseName} with ${want.setting.name} at each value, by ${by}. It is ${want.setting.isTable ? want.setting.value : want.setting.expr} now.`,
      tolerance: () => `${state.caseName}, by ${ui.methodLabel()} at each relative tolerance; the absolute one stays ${fmtTol(want.solver.atol)}.`,
    }[want.how]();
    const button = $('facCmpRun');
    button.textContent = going ? 'Stop' : want.n ? `Run ${want.n}` : 'Run';
    button.disabled = !going && !!want.error;
    button.classList.toggle('secondary', !!going);
    $('facCmpKeep').checked = set.keep;
    $('facCmpKeepWrap').hidden = !runs.some((r) => r.asked);
    $('facCmpProgress').textContent = going ? `${going.done} of ${going.n} done` : '';
  }

  /** The settings to choose from, rewritten only when the model's have changed; the values, never while they are typed in. */
  function renderSettingChoice() {
    const list = (state.compiled && state.compiled.settings) || [];
    const pick = $('facCmpName');
    const html = list.map((s) => `<option value="${esc(s.name)}">${esc(s.name)}${ui.settingTitle(s) === s.name ? '' : `: ${esc(ui.settingTitle(s))}`}</option>`).join('');
    if (pick.dataset.html !== html) { pick.innerHTML = html; pick.dataset.html = html; }
    const s = setting();
    if (s) pick.value = s.name;
    const field = $('facCmpValues');
    if (s && document.activeElement !== field) field.value = valuesOf(s);
    const tols = $('facCmpTols');
    if (document.activeElement !== tols) tols.value = set.tolerances;
  }

  /** The bar over the list, the list, and what a series of tolerances says. */
  function renderList() {
    // With what is over the table: a line come or gone there would move it.
    if (ui.underPress($('facCmpTable'), renderList)) return;
    const some = runs.length > 0;
    $('facCmpEmpty').hidden = some;
    $('facCmpShown').hidden = !some;
    $('facCmpClear').hidden = !some;
    $('facCmpExportBtn').hidden = !withData().length;
    $('facCmpFigure').value = set.figure;
    $('facCmpAtWrap').hidden = set.figure !== 'at';
    $('facCmpShareWrap').hidden = set.figure !== 'gone';
    for (const [id, key] of [['facCmpAt', 'at'], ['facCmpAtUnit', 'atUnit'], ['facCmpShare', 'share']]) {
      if (document.activeElement !== $(id)) $(id).value = set[key];
    }
    // The run that is on Charts, once there is one that is not on the list already.
    const add = $('facCmpAdd');
    add.hidden = !state.result || !state.ran;
    add.disabled = listed();
    const ref = $('facCmpRef');
    const options = `<option value="0">nothing</option>${runs.filter((r) => r.data).map((r) => `<option value="${r.id}">${esc(r.name)}</option>`).join('')}`;
    if (ref.dataset.html !== options) { ref.innerHTML = options; ref.dataset.html = options; }
    ref.value = (refRun() || { id: 0 }).id;
    const says = verdict();
    $('facCmpVerdict').textContent = says;
    $('facCmpVerdict').hidden = !says;
    // Not under a name that is being typed: it is drawn again when that is done.
    if (document.activeElement && document.activeElement.classList.contains('fac-run-name')) { late = true; return; }
    late = false;
    renderTable();
  }
  let late = false;

  function statusText(run) {
    if (run.status === 'waiting') return 'waiting';
    if (run.status === 'running') return `running, ${Math.round(100 * run.frac)} %`;
    return run.message;
  }
  /** A run's own cell alone, as it goes. */
  function renderStatus(run) {
    const cell = document.querySelector(`#facCmpTable tr[data-id="${run.id}"] .fac-run-says`);
    if (cell) cell.textContent = statusText(run);
  }

  function inOrder() {
    if (!sorted) return runs;
    const of = new Map(runs.map((r) => [r.id, sorted.name === '' ? r.name : (figureOf(r, sorted.name) || {}).v]));
    const by = (a, b) => (typeof a === 'string' ? a.localeCompare(b, 'en', { numeric: true }) : a - b);
    return runs.slice().sort((p, q) => {
      const a = of.get(p.id), b = of.get(q.id);
      // One with no figure is last whichever way the rest go.
      if (a === undefined || b === undefined) return (a === undefined) - (b === undefined);
      return (sorted.down ? -1 : 1) * by(a, b);
    });
  }

  /** What finds a control of the list again in the list drawn anew: its row, and what it does. */
  function placeOf(el) {
    const row = el.closest('tr[data-id]');
    const does = ['data-on-click', 'data-on-change'].filter((a) => el.hasAttribute(a)).map((a) => `[${a}="${el.getAttribute(a)}"]`).join('');
    return `${row ? `tr[data-id="${row.dataset.id}"] ` : ''}${does}${el.dataset.name === undefined ? '' : `[data-name="${CSS.escape(el.dataset.name)}"]`}`;
  }

  /** The list itself. The keyboard stays on what it is on, or goes to the control just pressed (`by`): Safari gives a pressed one no focus. */
  function renderTable(by = document.activeElement) {
    const table = $('facCmpTable');
    if (!runs.length) { table.innerHTML = ''; return; }
    const place = table.contains(by) && placeOf(by);
    const names = quantities();
    const qs = names.map(quantityOf);
    const ref = refRun();
    const rtols = new Set(runs.map((r) => r.rtol));
    const ends = withData().map((r) => r.to);
    // Only where the runs differ in them.
    const tol = rtols.size > 1;
    const to = ends.length > 1 && Math.max(...ends) > 1.001 * Math.min(...ends);
    const head = (name, html) => {
      const mine = sorted && sorted.name === name;
      return `<th scope="col" data-name="${esc(name)}"${mine ? ` aria-sort="${sorted.down ? 'descending' : 'ascending'}"` : ''}><button type="button" class="fac-sort" data-on-click="fac:cmpSort" data-name="${esc(name)}">${html}</button></th>`;
    };
    const all = runs.every((r) => r.shown);
    // Two figures that are both as good as nothing are not told apart: 1e-18 mol is no more of it than 1e-16.
    const none = names.map(nought);
    let html = `<thead><tr><th class="fac-run-tick"><input type="checkbox" aria-label="Draw all of them"${all ? ' checked' : ''} data-on-change="fac:cmpShowAll"></th>${
      head('', 'run')}${tol ? '<th scope="col">at rtol</th>' : ''}${to ? '<th scope="col">runs to</th>' : ''}${
      qs.map((q) => head(q.name, `${esc(q.label)}<span class="fac-unit">${isTime() ? 'when' : esc(q.unit) || '&nbsp;'}</span>`)).join('')}<th></th></tr></thead><tbody>`;
    for (const run of inOrder()) {
      const cells = !run.data
        ? `<td class="fac-run-says${run.status === 'failed' ? ' bad' : ''}" colspan="${Math.max(1, qs.length)}">${esc(statusText(run))}</td>`
        : qs.map((q, k) => {
          const f = figureOf(run, q.name);
          if (!f) return '<td>–</td>';
          const held = ref && ref !== run ? figureOf(ref, q.name) : null;
          const apart = held && Math.max(Math.abs(f.v), Math.abs(held.v)) > none[k] ? against(f.v, held.v) : '';
          return `<td data-name="${esc(q.name)}">${showFigure(f.v, q)}${
            f.t === undefined ? '' : `<span class="fac-when">${f.t === run.data.t[0] ? 'at the start' : f.t === run.to ? 'at the end' : fmtTime(f.t)}</span>`}${
            apart ? `<span class="fac-apart">${apart}</span>` : ''}</td>`;
        }).join('');
      html += `<tr data-id="${run.id}"${run === ref ? ' class="ref"' : ''}><td class="fac-run-tick"><input type="checkbox" aria-label="Draw ${esc(run.name)}"${
        run.shown ? ' checked' : ''} data-id="${run.id}" data-on-change="fac:cmpShow"></td><th scope="row">${swatch(run)}<input type="text" class="fac-run-name" value="${
        esc(run.name)}" size="${Math.max(6, Math.min(46, run.name.length))}" aria-label="The run’s name" data-id="${run.id}" data-on-change="fac:cmpRename">${
        run.status === 'partial' ? `<span class="fac-run-note">${esc(run.message)}</span>` : ''}</th>${
        tol ? `<td>${run.rtol ? fmtTol(run.rtol) : '–'}</td>` : ''}${to ? `<td>${run.data ? fmtTime(run.to) : ''}</td>` : ''}${cells}<td class="fac-run-off"><button type="button" class="fac-x" aria-label="Take ${
        esc(run.name)} off the list" data-id="${run.id}" data-on-click="fac:cmpRemove">×</button></td></tr>`;
    }
    table.innerHTML = `${html}</tbody>`;
    table.querySelector('thead input').indeterminate = !all && runs.some((r) => r.shown);
    const again = place && table.querySelector(place);
    if (again) again.focus({ preventScroll: true });
  }

  /* ---------------------------------------------------------------------
     The charts: one to a quantity, each with an axis of its own
     --------------------------------------------------------------------- */
  /** The series the runs could be drawn against instead of time: the numbers of the last ordered set-up on the list. */
  function sweep() {
    const last = withData().filter((r) => r.group && r.group.n > 1 && Number.isFinite(r.value)).pop();
    if (!last) return null;
    const list = runs.filter((r) => r.group === last.group && r.data).sort((a, b) => a.value - b.value);
    return { by: last.by, list, title: last.by === 'rtol' ? 'relative tolerance' : last.by };
  }

  /** What is drawn on a straight axis whatever is ticked: a temperature, a pressure, a humidity, a mass, a dose rate. */
  const STRAIGHT = new Set(['°C', 'atm', '%', 'g', 'Gy/h', 'h', 'years']);

  function renderCharts() {
    const names = quantities();
    const some = withData().length > 0;
    $('facCmpHow').hidden = !some;
    const box = $('facCmpCharts');
    box.hidden = !some;
    if (!some || typeof Plotly === 'undefined') { if (!some) forget(box); return; }
    const line = sweep();
    const ref = refRun();
    // A way of drawing whose runs are gone falls back to the first, and is there again with them.
    const how = (set.draw === 'by' && !line) || (set.draw === 'apart' && !ref) ? 'time' : set.draw;
    const draw = $('facCmpDraw');
    draw.querySelector('[value="by"]').hidden = !line;
    draw.querySelector('[value="by"]').textContent = line ? `${where()}, against ${line.title}` : 'against the setting';
    draw.querySelector('[value="apart"]').hidden = !ref;
    draw.querySelector('[value="apart"]').textContent = ref ? `over time, as % off ${ref.name}` : 'over time, as % off one of them';
    draw.value = how;
    $('facCmpX').value = set.x;
    if (document.activeElement !== $('facCmpXMin')) $('facCmpXMin').value = set.xMin;
    $('facCmpXWrap').hidden = how === 'by';
    $('facCmpXMinWrap').hidden = how === 'by' || set.x.endsWith('-lin');
    $('facCmpXMinUnit').textContent = set.x.startsWith('TIMY') ? 'years' : 'h';
    $('facCmpLog').checked = set.log;
    $('facCmpLogWrap').hidden = how === 'apart';
    renderAddable(names);

    // The boxes are made again only for other quantities: Plotly keeps its own record of each.
    const key = JSON.stringify(names);
    if (box.dataset.names !== key) {
      forget(box);
      box.innerHTML = names.map((name, i) => {
        const q = quantityOf(name);
        return `<div class="fac-chart" data-name="${esc(name)}"><h3>${esc(q.label)} <span class="fac-unit"></span><button type="button" class="fac-x" aria-label="Take away ${
          esc(q.label)}" data-name="${esc(name)}" data-on-click="fac:cmpDropQ">×</button></h3><div class="plot" id="facCmpPlot${i}"></div></div>`;
      }).join('');
      box.dataset.names = key;
    }
    const shown = withData().filter((r) => r.shown);
    names.forEach((name, i) => {
      const q = quantityOf(name);
      const { traces, layout, unit } = how === 'by' ? drawBy(q, line) : drawOver(q, shown, how === 'apart' ? ref : null);
      box.children[i].querySelector('h3 .fac-unit').textContent = unit;
      layout.margin = { l: 56, r: 14, t: 8, b: 36 };
      layout.showlegend = false;
      Plotly.react($(`facCmpPlot${i}`), traces, layout, { ...ui.plotConfig('x'), toImageButtonOptions: { format: 'png', scale: 2, filename: `comparison_${R.fileStem(ui.seriesShortName(name))}` } });
    });
  }
  function forget(box) {
    box.querySelectorAll('.plot').forEach((p) => Plotly.purge(p));
    box.innerHTML = '';
    delete box.dataset.names;
  }

  /** The runs against time, or how many per cent each is off one of them. */
  function drawOver(q, shown, ref) {
    const x = ui.xChoice('facCmpX', 'facCmpXMin');
    // Fewer points to a line the more lines there are: past some ten thousand to a chart the page drags.
    const each = Math.max(200, Math.min(KEPT, Math.round(12000 / Math.max(1, shown.length))));
    const held = ref && seriesOf(ref, q.name);
    const none = held ? 1e-6 * R.figuresOf(ref.data.t, held).max : 0;
    let far = 0;
    const traces = shown.filter((r) => r !== ref).map((run) => {
      const y = seriesOf(run, q.name);
      if (!y || (ref && !held)) return null;
      const X = seriesOf(run, x.name);
      far = Math.max(far, X[X.length - 1]);
      const rows = FacsimileResults.thin(run.data.t, each);
      const ys = rows.map((k) => {
        if (!ref) return y[k] * q.factor;
        const there = R.valueAt(ref.data.t, held, run.data.t[k]);
        return Math.abs(there) > none ? 100 * (y[k] - there) / Math.abs(there) : NaN;
      });
      return {
        name: run.name, meta: run.id, ...ui.xy(rows.map((k) => X[k]), ys, x.log, x.min), mode: 'lines',
        line: { ...lookOf(run), width: run.id === reference ? 4 : 1.75 },
      };
    }).filter((t) => t && t.y.length);
    // The reference under the rest, a broad line that the others are seen to leave.
    traces.sort((a, b) => (b.meta === reference) - (a.meta === reference));
    const layout = ui.baseLayout();
    ui.applyX(layout, x, [far]);
    layout.hovermode = traces.length <= FEW ? 'x unified' : 'closest';
    if (ref) {
      layout.yaxis.zeroline = true;
      layout.yaxis.zerolinecolor = ui.themeColors().muted;
      // A run ahead of another where something falls to nothing is any per cent off it: the axis does not follow it there.
      const all = traces.flatMap((t) => t.y.filter(Number.isFinite));
      const lo = all.reduce((a, v) => Math.min(a, v), 0), hi = all.reduce((a, v) => Math.max(a, v), 0);
      if (hi > 200 || lo < -200) layout.yaxis.range = [Math.max(lo, -100) * 1.05, Math.min(hi, 200) * 1.05];
      return { traces, layout, unit: '% off' };
    }
    scaleY(layout, traces, q);
    return { traces, layout, unit: q.unit };
  }

  /** The figure the table shows, against the number that was varied. */
  function drawBy(q, line) {
    const list = line.list.filter((r) => r.shown).map((run) => ({ run, f: figureOf(run, q.name) })).filter((p) => p.f);
    const traces = [{
      x: list.map((p) => p.run.value), y: list.map((p) => (isTime() ? p.f.v / 3600 : p.f.v * q.factor)),
      text: list.map((p) => `${esc(p.run.name)}<br>${showFigure(p.f.v, q)}${isTime() ? '' : ` ${esc(q.unit)}`}`),
      hovertemplate: '%{text}<extra></extra>', mode: 'lines+markers',
      line: { color: ui.themeColors().muted, width: 1.25 },
      marker: { size: 9, color: list.map((p) => lookOf(p.run).color), line: { width: 1.5, color: ui.themeColors().surface } },
    }].filter((t) => t.x.length);
    const layout = ui.baseLayout();
    layout.hovermode = 'closest';
    layout.xaxis.title = { text: line.title };
    const xs = line.list.map((r) => r.value);
    if (line.by === 'rtol' || (Math.min(...xs) > 0 && Math.max(...xs) >= 20 * Math.min(...xs))) {
      layout.xaxis.type = 'log';
      layout.xaxis.exponentformat = 'power';
      layout.xaxis.tickfont = { size: 9 };
      layout.xaxis.dtick = Math.max(...xs) >= 100 * Math.min(...xs) ? 1 : undefined;
    }
    if (isTime()) { if (set.log) ui.logFloor(layout.yaxis, traces, 0); return { traces, layout, unit: 'h' }; }
    scaleY(layout, traces, q);
    return { traces, layout, unit: q.unit };
  }

  function scaleY(layout, traces, q) {
    if (set.log && !STRAIGHT.has(q.unit)) ui.logFloor(layout.yaxis, traces, 0);
    else layout.yaxis.exponentformat = 'power';
  }

  /** The names that can still be added, in the groups the Charts tab's list has them in. */
  function renderAddable(names) {
    const have = available();
    const drawn = new Set([...names, 'TIMH', 'TIMY']);
    const groups = ui.seriesGroups().map(([title, list]) => [title, list.filter((n) => have.has(n) && !drawn.has(n))]);
    const known = new Set(ui.seriesGroups().flatMap(([, list]) => list));
    groups.push(['In the files', [...have].filter((n) => !known.has(n) && !drawn.has(n))]);
    const word = (n) => { const q = quantityOf(n); const s = ui.seriesShortName(n); return `${s}${q.label === s ? '' : `: ${q.label}`}${q.unit ? ` (${q.unit})` : ''}`; };
    const html = `<option value="">add a quantity…</option>${groups.filter(([, list]) => list.length).map(([title, list]) => `<optgroup label="${esc(title)}">${
      list.map((n) => `<option value="${esc(n)}">${esc(word(n))}</option>`).join('')}</optgroup>`).join('')}`;
    const pick = $('facCmpAddQ');
    if (pick.dataset.html !== html) { pick.innerHTML = html; pick.dataset.html = html; }
    pick.value = '';
  }

  /** One run's lines as they are and the others' faint, while its row is pointed at; all as they are for none, and for one that is not drawn. */
  function single(which) {
    const run = byId(which);
    const id = run && run.shown && run.data ? run.id : 0;
    for (const plot of document.querySelectorAll('#facCmpCharts .plot')) {
      const lines = plot.querySelectorAll('.scatterlayer .trace');
      (plot.data || []).forEach((t, k) => { if (lines[k] && t.meta !== undefined) lines[k].style.opacity = !id || t.meta === id ? '' : '0.12'; });
    }
  }

  /* ---------------------------------------------------------------------
     Runs from elsewhere
     --------------------------------------------------------------------- */
  /** The run on the Charts tab as one of this list's, without its numbers. */
  function current() {
    const { result, ran } = state;
    const { tendYears, ...solver } = ran.solver;
    const run = {
      name: ran.name, status: result.partialFailure ? 'partial' : 'done', message: result.partialFailure || '',
      rtol: solver.rtol, solver, method: solver.method, model: ran.model, text: ran.text, clamp: ran.clamp,
    };
    return { ...run, key: keyOf(run) };
  }
  /** Whether it is on the list: put there, or made there by the set-up. */
  function listed() {
    if (!state.result || !state.ran) return false;
    const { key } = current();
    return runs.some((r) => r.key === key && r.data);
  }
  /** Puts it there as it is now: a later run does not change it here. */
  function addCurrent() {
    const run = fresh(current());
    run.name = ownName(run.name, runs);
    fill(run, state.result);
    runs.push(run);
    dress();
    render();
  }

  const BOOK = /\.xls[xmb]?$/i;
  const TEXT = /\.(prn|csv|tsv|txt|out|dat)$/i;
  /** What is read here for certain, whatever is in it; a .txt may be a model. */
  const SURE = /\.(prn|csv|tsv|out|dat|xls[xmb]?)$/i;
  const LIMIT = 300 * 1024 * 1024;

  /** What the reading worker says of a workbook; null where there is no worker, or none that starts. */
  function askReader(message) {
    return new Promise((resolve) => {
      let w;
      try { w = new Worker(READER_URL); } catch (e) { resolve(null); return; }
      const done = (reply) => { w.terminate(); resolve(reply); };
      w.onmessage = (ev) => done(ev.data);
      w.onerror = (ev) => { ev.preventDefault(); done(null); };
      w.postMessage(message);
    });
  }

  /** The tables of a workbook, read apart from the page if that can be. */
  async function readBook(file) {
    const bytes = await file.arrayBuffer();
    const reply = await askReader({ bytes, name: file.name });
    if (reply && reply.error) throw new Error(reply.error);
    if (reply) return reply.tables;
    if (typeof XLSX === 'undefined') {
      await new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = SHEETJS_URL;
        s.onload = resolve;
        s.onerror = () => reject(new Error('the spreadsheet reader did not load'));
        document.head.appendChild(s);
      });
    }
    return R.fromBook(XLSX, new Uint8Array(bytes), file.name);
  }

  /** Reads results into the list. Files with the same times are one run: FACSIMILE prints one as four. */
  async function openResults(files) {
    ui.showTab('compare');
    const tables = [], bad = [];
    for (const file of files) {
      $('facCmpReading').textContent = `Reading ${file.name}…`;
      try {
        if (file.size > LIMIT) throw new Error(`it is ${kvotFormatBytes(file.size)}, and ${kvotFormatBytes(LIMIT)} is the most the page reads`);
        let found = [];
        if (BOOK.test(file.name)) found = await readBook(file);
        else { const table = R.readTable(await file.text()); if (table) found = [{ name: file.name, table }]; }
        if (!found.length) throw new Error('it has no table with a column of times (TIMS, TIMH or TIMY)');
        tables.push(...found);
        for (const { name, table } of found) {
          if (table.left) bad.push(`${name}: its time goes back after ${table.t.length.toLocaleString()} rows, and the ${table.left.toLocaleString()} after those were left out.`);
        }
      } catch (e) { bad.push(`${file.name} was not read: ${e.message}.`); }
    }
    $('facCmpReading').textContent = '';
    for (const { t, columns, name } of R.runsFrom(tables)) {
      const run = fresh({ name: ownName(name, runs), status: 'done' });
      fillTable(run, { t, columns });
      runs.push(run);
    }
    dress();
    render();
    if (bad.length) notifyUser(bad.join(' '));
  }

  /**
   * What is dropped on the page and is results comes here; the rest is a
   * model, or nothing the page reads. A .txt can be either, and what is in it
   * says which.
   */
  function dropped(files) {
    const list = [...files];
    if (!list.every((f) => TEXT.test(f.name) || BOOK.test(f.name))) return false;
    if (list.length > 1 || SURE.test(list[0].name)) { openResults(list); return true; }
    const [file] = list;
    file.slice(0, 40000).text().then((text) => (R.looksLikeTable(text) ? openResults(list) : ui.openModelFile(file)))
      .catch((e) => reportFailure('facsimile drop', e, { userMessage: 'The file could not be read' }));
    return true;
  }

  /* ---------------------------------------------------------------------
     Taking it away
     --------------------------------------------------------------------- */
  /** The list as rows of cells, the first its heading: every figure as it is, with when it was so and how far off the reference. */
  function rowsOut() {
    const names = quantities();
    const qs = names.map(quantityOf);
    const ref = refRun();
    const timed = set.figure === 'max' || set.figure === 'min';
    const head = ['run', 'relative tolerance', 'to (years)'];
    for (const q of qs) {
      const name = q.label + (isTime() ? ' (h)' : q.unit ? ` (${q.unit})` : '');
      head.push(`${name}, ${where()}`);
      if (timed) head.push(`${q.label}, when (h)`);
      if (ref) head.push(`${q.label}, off ${ref.name} (%)`);
    }
    const rows = inOrder().filter((r) => r.data).map((run) => {
      const row = [run.name, run.rtol || '', run.to / YEAR_S];
      for (const q of qs) {
        const f = figureOf(run, q.name);
        const held = ref ? figureOf(ref, q.name) : null;
        row.push(!f ? '' : isTime() ? f.v / 3600 : f.v * q.factor);
        if (timed) row.push(f ? f.t / 3600 : '');
        if (ref) row.push(f && held && held.v !== 0 ? 100 * (f.v - held.v) / Math.abs(held.v) : '');
      }
      return row;
    });
    return [head, ...rows];
  }

  function downloadCsv() {
    const text = rowsOut().map((row) => row.map((v) => kvotCsvCell(String(v))).join(',')).join('\n');
    ui.downloadBlob(new Blob([text], { type: 'text/csv' }), 'canister_comparison.csv');
  }

  async function copy() {
    const rows = rowsOut();
    try {
      await navigator.clipboard.writeText(rows.map((row) => row.join('\t')).join('\n'));
      ui.setStatus(`Copied ${rows.length - 1} runs.`, 'ok');
    } catch (e) {
      ui.setStatus('The browser did not let the page copy. Export, CSV writes the same to a file.', 'error');
    }
  }

  /** A sheet's name: as Excel takes one, 31 characters without its own signs or a quote at either end, and once only. */
  function sheetName(want, taken) {
    const bare = want.replace(/[[\]:*?/\\]/g, ' ').slice(0, 31).replace(/^[\s']+|[\s']+$/g, '') || 'sheet';
    let name = bare;
    for (let k = 2; taken.has(name.toLowerCase()); k++) name = `${bare.slice(0, 28)} ${k}`;
    taken.add(name.toLowerCase());
    return name;
  }

  /** The figures, the settings each run had, and a sheet to each quantity with the runs at the same times. */
  async function downloadXlsx() {
    if (typeof XlsxWriter === 'undefined' || typeof JSZip === 'undefined') { notifyUser('The Excel writer did not load; use CSV instead.'); return; }
    try {
      const xlsx = new XlsxWriter('canister_comparison.xlsx');
      const taken = new Set();
      const [head, ...rows] = rowsOut();
      xlsx.writeData(rows, sheetName('RUNS', taken), { header: head });
      const list = inOrder().filter((r) => r.data);
      const made = list.filter((r) => r.text);
      if (made.length) {
        const lines = made.map((r) => ui.settingLines(r.text));
        const names = [...new Set(lines.flatMap((m) => [...m.keys()]))];
        const cell = (v) => (v === undefined ? '' : v !== '' && Number.isFinite(Number(v)) ? Number(v) : v);
        const table = names.map((n) => [n, ...lines.map((m) => cell((m.get(n) || {}).value))]);
        table.push(['METHOD', ...made.map((r) => r.solver.method)], ['RTOL', ...made.map((r) => r.solver.rtol)], ['ATOL', ...made.map((r) => r.solver.atol)]);
        xlsx.writeData(table, sheetName('SETTINGS', taken), { header: ['SETTING', ...made.map((r) => r.name)] });
      }
      const times = R.commonTimes(list.map((r) => r.data));
      for (const name of quantities()) {
        const q = quantityOf(name);
        const has = list.filter((r) => seriesOf(r, name));
        const cols = has.map((r) => { const y = seriesOf(r, name); return times.map((t) => { const v = R.valueAt(r.data.t, y, t); return Number.isFinite(v) ? v * q.factor : ''; }); });
        xlsx.writeData(times.map((t, i) => [t / 3600, ...cols.map((c) => c[i])]),
          sheetName(ui.seriesShortName(name) + (name === ui.seriesShortName(name) ? '' : ' species'), taken),
          { header: [`TIMH`, ...has.map((r) => `${r.name}${q.unit ? ` (${q.unit})` : ''}`)] });
      }
      ui.downloadBlob(await xlsx.save(), 'canister_comparison.xlsx');
    } catch (e) {
      reportFailure('facsimile compare xlsx', e, { userMessage: 'The Excel file could not be written' });
    }
  }

  /* ---------------------------------------------------------------------
     Actions
     --------------------------------------------------------------------- */
  const changed = (draw) => { draw(); ui.saveState(); };
  registerActions({
    'fac:cmpMode': (ev, el) => { set.mode = el.value; changed(renderSetup); },
    'fac:cmpScenario': (ev, el) => {
      const { id } = el.dataset;
      set.scenarios = set.scenarios.includes(id) ? set.scenarios.filter((x) => x !== id) : [...set.scenarios, id];
      changed(renderSetup);
    },
    // All of one kind, or none of it where all are chosen already.
    'fac:cmpKind': (ev, el) => {
      const ids = [...el.closest('.fac-scn-row').querySelectorAll('.fac-scn')].map((b) => b.dataset.id);
      const all = ids.every((id) => set.scenarios.includes(id));
      set.scenarios = [...set.scenarios.filter((id) => !ids.includes(id)), ...(all ? [] : ids)];
      changed(renderSetup);
    },
    'fac:cmpName': (ev, el) => { set.setting = el.value; changed(renderSetup); },
    'fac:cmpValues': (ev, el) => { const s = setting(); if (s) set.values[s.name] = el.value; changed(renderSetup); },
    'fac:cmpTols': (ev, el) => { set.tolerances = el.value; changed(renderSetup); },
    'fac:cmpSetupKey': (ev) => { if (ev.key === 'Enter' && !ev.isComposing) { ev.preventDefault(); if (!going) go(); } },
    'fac:cmpKeep': (ev, el) => { set.keep = el.checked; ui.saveState(); },
    // By what the button says: the last run may have ended while it was being pressed.
    'fac:cmpRun': (ev, el) => { if (going || el.textContent !== 'Stop') go(); },
    'fac:cmpFigure': () => {
      set.figure = $('facCmpFigure').value;
      set.atUnit = $('facCmpAtUnit').value;
      changed(() => { renderList(); renderCharts(); });
    },
    'fac:cmpAt': () => {
      set.at = $('facCmpAt').value.trim();
      set.share = $('facCmpShare').value.trim();
      renderList();
      if ($('facCmpDraw').value === 'by') renderCharts();
      ui.saveState();
    },
    'fac:cmpRef': (ev, el) => { reference = Number(el.value); renderList(); renderCharts(); },
    'fac:cmpSort': (ev, el) => {
      const { name } = el.dataset;
      // Up, down, and back to the order they were made in.
      sorted = !sorted || sorted.name !== name ? { name, down: false } : sorted.down ? null : { name, down: true };
      renderTable(el);
    },
    'fac:cmpShow': (ev, el) => { byId(el.dataset.id).shown = el.checked; renderTable(el); renderCharts(); },
    'fac:cmpShowAll': (ev, el) => { runs.forEach((r) => { r.shown = el.checked; }); renderTable(el); renderCharts(); },
    'fac:cmpRename': (ev, el) => {
      const run = byId(el.dataset.id);
      const name = el.value.trim();
      if (!run) return;
      if (name && name !== run.name) { run.name = name; run.renamed = true; }
      el.value = run.name;
      renderList();
      renderCharts();
    },
    'fac:cmpRemove': (ev, el) => {
      const run = byId(el.dataset.id);
      if (!run) return;
      const place = inOrder().indexOf(run), byKeys = document.activeElement === el;
      runs = runs.filter((r) => r !== run);
      if (going && (run.status === 'waiting' || run.status === 'running')) going.drop(run);
      render();
      // The keyboard goes on to the run that took its place.
      const next = inOrder()[Math.min(place, runs.length - 1)];
      if (byKeys && next) document.querySelector(`#facCmpTable tr[data-id="${next.id}"] .fac-x`).focus({ preventScroll: true });
    },
    // The runs first: a chart is not to be drawn of those that go, and thrown away before Plotly is through with it.
    'fac:cmpClear': () => { runs = []; sorted = null; if (going) halt(); else render(); },
    'fac:cmpAdd': () => addCurrent(),
    'fac:cmpOpen': () => $('facCmpFile').click(),
    'fac:cmpFiles': (ev, el) => { const files = [...el.files]; el.value = ''; if (files.length) openResults(files); },
    'fac:cmpDraw': () => {
      set.draw = $('facCmpDraw').value;
      set.x = $('facCmpX').value;
      set.xMin = $('facCmpXMin').value;
      set.log = $('facCmpLog').checked;
      changed(renderCharts);
    },
    'fac:cmpAddQ': (ev, el) => { if (el.value) { set.quantities = [...quantities(), el.value]; set.chosen = true; changed(() => { renderList(); renderCharts(); }); } },
    'fac:cmpDropQ': (ev, el) => { set.quantities = quantities().filter((n) => n !== el.dataset.name); set.chosen = true; changed(() => { renderList(); renderCharts(); }); },
    'fac:cmpCsv': () => downloadCsv(),
    'fac:cmpXlsx': () => { downloadXlsx(); },
    'fac:cmpCopy': () => { copy(); },
  });
  function restore() {
    const kept = state.kept.compare;
    if (!kept || typeof kept !== 'object') return;
    for (const [k, v] of Object.entries(kept)) {
      if (k in set && typeof v === typeof set[k] && Array.isArray(v) === Array.isArray(set[k])) set[k] = v;
    }
  }

  /** The scenarios as buttons, the BWR's in a row and the PWR's, and what each is on the line under them. */
  function initScenarios() {
    const kinds = [['BWR', (p) => / BWR,/.test(p.label)], ['PWR', (p) => !/ BWR,/.test(p.label)]];
    const box = $('facCmpScenarios');
    box.querySelector('.fac-scn-rows').innerHTML = kinds.map(([kind, is]) => `<div class="fac-scn-row" role="group" aria-label="${kind} scenarios"><span class="fac-scn-kind">${
      kind}</span>${FACSIMILE_PRESETS.filter(is).map((p) => `<button type="button" class="fac-scn" data-id="${esc(p.id)}" aria-pressed="false" data-on-click="fac:cmpScenario">${esc(p.id)}</button>`).join('')
    }<button type="button" class="fac-more fac-scn-all" data-on-click="fac:cmpKind">all</button></div>`).join('');
    const line = $('facCmpSay');
    const idle = line.textContent;
    const say = (ev) => {
      const b = ev.target.closest('.fac-scn');
      const p = b && FACSIMILE_PRESETS.find((x) => x.id === b.dataset.id);
      line.textContent = p ? p.label : idle;
    };
    box.addEventListener('pointerover', say);
    box.addEventListener('focusin', say);
    box.addEventListener('pointerleave', () => { line.textContent = idle; });
  }

  /** The set-up for how settled the case's figures are, from the Charts tab, ready to be run. */
  registerActions({ 'fac:cmpSettle': () => { set.mode = 'tolerance'; ui.showTab('compare'); ui.saveState(); $('facCmpRun').focus(); } });

  ui.TABS.compare = () => { render(); ui.resizeCharts(); };
  ui.onDropped(dropped);
  on.save.push(() => { state.kept.compare = { ...set }; });
  on.forget.push((inText) => {
    set.values = Object.fromEntries(Object.entries(set.values).filter(([name]) => inText(name)));
    if (!inText(set.setting)) set.setting = '';
    const had = set.quantities.length;
    set.quantities = set.quantities.filter(inText);
    // None of those chosen left is not the same as none chosen: the usual ones are shown again.
    if (had && !set.quantities.length) set.chosen = false;
    render();
  });
  on.stale.push(renderSetup);
  on.result.push(() => { if (!$('pane-compare').hidden) renderList(); });
  on.theme.push(() => { if (!$('pane-compare').hidden) { renderList(); renderCharts(); } });

  ui.addTopics({
    'cmp:setup': () => ({
      kicker: 'Compare', title: 'What to run',
      lead: 'The model text in the editor, run several times over with one thing different each time.',
      sections: [
        { choices: [
          ['several scenarios', 'the settings of each scenario chosen, put into the text one after another. A model you have edited keeps its edits under every one of them. **all** at the end of a row chooses every one of that kind.', mode() === 'scenarios'],
          ['this case at several values of a setting', 'the case in the panel with one of its settings changed. The values are a list, `57, 100, 238`, or a range: `10 .. 1000 log 5` is five values evenly spaced in the logarithm, `0 .. 1 lin 6` six even steps. A temperature profile is given by the names of the tables.', mode() === 'setting'],
          ['this case at several tolerances', 'the same case solved more and more closely, to see which of its figures have settled. A line under the bar says from which tolerance on each stays within 1 % of the tightest run’s.', mode() === 'tolerance'],
        ] },
        { heading: 'How they are run', text: 'By the method, the tolerances and the other choices under Solver in the panel, the same for all of them, except that a scenario which comes with a tighter relative tolerance than the panel’s is run at its own. So a difference between two scenarios is theirs and not the tolerance’s. Up to four are run at a time, apart from the page’s own Run.' },
        { heading: 'Keep in mind', text: 'Run replaces the runs the set-up made before, and does not make again one that is there already. Tick **keep the runs below** to add to them instead. Runs from Charts and from files stay either way. At most 60 at a time.' },
      ],
      more: ui.more('Several runs side by side', 'help-compare'),
    }),
    'cmp:list': () => ({
      kicker: 'Compare', title: 'The runs side by side',
      lead: 'A row for each run, which is the charts’ legend too, and a chart for each quantity.',
      sections: [
        { heading: 'What is read off each run', choices: [
          ['at the end', 'the last value', set.figure === 'end'],
          ['highest, lowest', 'the extreme over the whole run, and when it was first there', set.figure === 'max' || set.figure === 'min'],
          ['at a time', 'the value then, by the curve through the points of the run', set.figure === 'at'],
          ['when it is down to a share of its highest', 'the time a quantity that is used up is all but gone: oxygen down to 1 % of what there was', set.figure === 'gone'],
        ] },
        { heading: 'Compared with', text: 'One run to hold the others against. Under each figure is how far off that run’s it is, in per cent, or as a factor where it is ten times larger or smaller. Its line is drawn thicker, and the charts can show the per cent over time.' },
        { heading: 'The list', list: [
          'A heading puts the runs in order of its column: upwards, downwards, and back',
          'Pointing at a row makes the other runs’ lines faint; its tick takes its own line off the charts',
          'A name can be typed over',
        ] },
        { heading: 'Runs from elsewhere', text: '**Add the run on Charts** takes the last Run as it is now. **Open results…** reads results made elsewhere: FACSIMILE’s print streams (.prn), a CSV, or an Excel file, this page’s own among them. They need a heading and a column of times called TIMS, TIMH or TIMY, and columns are matched to the model’s outputs by name. Files with the same times are taken as one run. They can be dropped on the page as well.' },
        { heading: 'Keep in mind', text: 'The runs are gone when the page is closed; how the tab is set up is kept.' },
      ],
      more: ui.more('Several runs side by side', 'help-compare'),
    }),
  });

  ui.atStart(() => {
    restore();
    initScenarios();
    const table = $('facCmpTable');
    const rowOf = (ev) => { const tr = ev.target.closest('tbody tr[data-id]'); return tr ? Number(tr.dataset.id) : 0; };
    table.addEventListener('pointerover', (ev) => single(rowOf(ev)));
    table.addEventListener('pointerleave', () => single(0));
    // By the keyboard, that is: a press on a tick is not a wish to see that run alone.
    table.addEventListener('focusin', (ev) => single(ev.target.matches(':focus-visible') ? rowOf(ev) : 0));
    table.addEventListener('focusout', () => { single(0); if (late) setTimeout(() => { if (late) renderList(); }, 0); });
  });
}(window.FacsimileUI));
