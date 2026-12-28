/* ==========================================================================
   RTM.HTML, THE PAGE: CHECK THIS PAGE

   Problems whose answer is known without the page (rtm-cases.js), solved in
   the reader's own browser and set against that answer: what this copy of
   the page gives on this computer, and not what another gave when it was
   made. The window says how far off each run is, in what and where, and how
   far off it may be. A problem that is pressed opens as a model like any
   other, with its answer beside it.

   They are solved in a worker of their own, so that what the page is at goes
   on beside them, and Stop ends them at once. Where there is no worker the
   page solves them itself, and is drawn between one and the next. The cases
   are fetched when the window is first opened.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // rtm-ui-core.js
    $, listOf, howMany, redraw, repaint, saveState, SOLVER_DEFAULTS, WORKER_URL,
    // rtm-ui-libs.js
    loadPart, asSentence,
    // rtm-ui-pq.js
    pqRequest,
    // rtm-ui-export.js
    csvOf, saveBlob,
    // rtm-ui-panel.js
    openWindow,
    // rtm-ui-text.js
    takeText, toClipboard,
  } = ui;

  const CASES_SRC = 'rtm/js/rtm-cases.js?v=20261228';

  let cases = null;           // rtm-cases.js, once it is there
  let done = new Map();       // what has come of each, by its id: { off, of, where } or { failed }
  let going = null;           // the way through them that is on: { at, worker, stopped }
  let took = 0;               // how long the last whole one was, in milliseconds
  const say = (text, kind = '') => { const at = $('rtmCasesSaid'); at.textContent = text; at.className = `rtm-win-said ${kind}`.trim(); };
  const BEFORE = 'Nothing is sent anywhere, and your own model stays as it is.';

  /* ---------------------------------------------------------------------
     The table
     --------------------------------------------------------------------- */
  /** A number to two figures, and with no power of ten in it: 0.000012. */
  const plain = (v) => (v < 1e-9 ? v && 'under 0.000000001' : v.toFixed(Math.max(0, 1 - Math.floor(Math.log10(v)))).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, ''));
  /** How far off: a percentage, but where a case counts in units of its own; more than any number where what came was none. */
  const far = (c, v) => (!Number.isFinite(v) ? 'no number came' : c.phreeqc ? plain(v) : `${plain(100 * v)} %`);
  const within = (c) => { const r = done.get(c.id); return !!r && !r.failed && r.off <= c.limit; };

  const el = (tag, text = '', name = '') => { const e = document.createElement(tag); if (text) e.textContent = text; if (name) e.className = name; return e; };

  function rowOf(c) {
    const r = done.get(c.id);
    const row = el('tr');
    const what = el('td');
    const open = el('button', c.name, 'rtm-more');
    open.type = 'button';
    open.id = `rtmCases-${c.id}`;
    open.dataset.onClick = 'rtm:casesOpen';
    open.dataset.value = c.id;
    what.append(open, el('span', ` ${c.what} Against ${c.against}.`, 'rtm-muted'));
    const off = el('td');
    if (going && cases.CASES[going.at] === c) off.append(el('span', 'working…', 'rtm-muted'));
    else if (r && r.failed) off.append(el('strong', 'could not be worked out', 'rtm-cases-bad'), el('span', ` ${r.failed}`, 'rtm-muted'));
    else if (r) {
      off.append(el('strong', `${within(c) ? '✓' : '✗'} ${far(c, r.off)}`, within(c) ? 'rtm-cases-good' : 'rtm-cases-bad'),
        el('span', ` ${within(c) ? '' : 'more than it may be: '}${[r.of, !c.phreeqc && r.where].filter(Boolean).join(', ')}`, 'rtm-muted'));
    }
    row.append(what, off, el('td', far(c, c.limit)));
    return row;
  }

  function draw() {
    const body = [];
    let group = '';
    for (const c of cases.CASES) {
      if (c.group !== group) {
        group = c.group;
        const head = el('tr');
        const th = el('th', group);
        th.colSpan = 3;
        th.scope = 'colgroup';
        head.append(th);
        body.push(head);
      }
      body.push(rowOf(c));
    }
    redraw($('rtmCasesList'), body);
    $('rtmCasesRun').textContent = going ? 'Stop' : done.size ? 'Run them all again' : 'Run them all';
    for (const id of ['rtmCasesCopy', 'rtmCasesSave']) $(id).disabled = !!going || !done.size;
  }

  /** What has come of them all, in a line. */
  function sum() {
    const { CASES } = cases;
    const good = CASES.filter(within);
    const bad = CASES.filter((c) => done.has(c.id) && !done.get(c.id).failed && !within(c));
    const failed = CASES.filter((c) => done.has(c.id) && done.get(c.id).failed);
    const time = `${plain(took / 1000)} s`;
    if (good.length === CASES.length) return [`All ${CASES.length} are within what they may be off by. It took ${time}.`];
    const said = [`${good.length} of ${CASES.length} are within what they may be off by.`];
    if (failed.length) said.push(`${listOf(failed.map((c) => c.name))} could not be worked out.`);
    if (bad.length) {
      said.push(`${listOf(bad.map((c) => c.name))} ${bad.length > 1 ? 'are' : 'is'} further off. That should not be: load the page again, and run them once more. If it is still so, do not go by the `
        + 'numbers this page gives in this browser.');
    }
    return [said.join(' '), bad.length ? 'error' : 'warn'];
  }

  /* ---------------------------------------------------------------------
     Solved, one after another
     --------------------------------------------------------------------- */
  // The settings the page comes with, as the worker is given a run's (solverPayload), whatever is set in the page now.
  const SOLVER = Object.fromEntries(Object.entries(SOLVER_DEFAULTS).filter(([key]) => key !== 'tend')
    .map(([key, v]) => [key, typeof v === 'string' && v !== '' && Number.isFinite(Number(v)) ? Number(v) : v]));

  /** Questions to a worker started for this alone: { ask(message), end() }; `end` lets it go, and leaves what it was at unanswered. */
  function startWorker() {
    const worker = new Worker(WORKER_URL);
    let id = 0;
    let waits = null;
    const settle = (how, v) => { const w = waits; waits = null; if (w) w[how](v); };
    worker.onmessage = ({ data }) => {
      if (data.type === 'progress') return;
      if (data.type === 'error') settle('reject', new Error(data.error)); else settle('resolve', data);
    };
    worker.onerror = (ev) => { ev.preventDefault(); settle('reject', Object.assign(new Error('the background worker broke down'), { broke: true })); };
    return {
      ask: (message) => new Promise((resolve, reject) => { waits = { resolve, reject }; worker.postMessage({ ...message, id: ++id }); }),
      end() { waits = null; worker.onmessage = null; worker.onerror = (ev) => ev.preventDefault(); worker.terminate(); },
    };
  }

  /** The same of the page itself, which stands still while it answers. */
  const onThePage = {
    async ask(message) {
      await repaint();
      let last = null;
      self.handleRtmMessage({ ...message, id: 1 }, (m) => { if (m.type !== 'progress') last = m; });
      if (last.type === 'error') throw new Error(last.error);
      return last;
    },
    end() {},
  };

  /** What a case asks through (RtmCases.check): a run, what else can be read off it, and PHREEQC, the page's own. */
  const asking = (solver) => ({
    run: (text) => solver.ask({ type: 'run', text, solver: SOLVER }),
    async quantities(r, keys) {
      const q = await solver.ask({ type: 'quantities', runKey: r.runKey, keys, cells: [0] });
      return keys.map((_, k) => q.values[k * r.n]);
    },
    async phreeqc(input) {
      const reply = await pqRequest({ type: 'batch', database: null, template: input, columns: [], rows: [[]], user: 1 });
      return reply.rows[0];
    },
  });

  function start() {
    if (typeof Worker === 'undefined' || location.protocol === 'file:') return onThePage;
    try { return startWorker(); } catch (e) { return onThePage; }
  }

  async function runAll() {
    const run = { at: 0, solver: start(), stopped: false };
    going = run;
    done = new Map();
    const began = performance.now();
    for (; run.at < cases.CASES.length && !run.stopped; run.at++) {
      const c = cases.CASES[run.at];
      say(`${run.at + 1} of ${cases.CASES.length}: ${c.name}…`);
      draw();
      let came = null;
      try {
        try { came = await cases.check(c.id, asking(run.solver)); } catch (e) {
          if (!e.broke) throw e;
          // The worker did not come up, or went down: the page has the same scripts, and does it itself.
          run.solver.end();
          run.solver = onThePage;
          came = await cases.check(c.id, asking(run.solver));
        }
      } catch (e) { came = { failed: `${e.message.replace(/\.$/, '')}.` }; }
      if (!run.stopped) done.set(c.id, came);
    }
    if (run.stopped) return;
    run.solver.end();
    took = performance.now() - began;
    going = null;
    say(...sum());
    draw();
  }

  function stopAll() {
    going.stopped = true;
    going.solver.end();
    going = null;
    say(done.size ? `Stopped after ${done.size} of ${cases.CASES.length}.` : 'Stopped.');
    draw();
  }

  /* ---------------------------------------------------------------------
     The window
     --------------------------------------------------------------------- */
  async function open() {
    openWindow('rtmCases');
    if (cases) { if (!going) say(...(done.size === cases.CASES.length ? sum() : [BEFORE])); draw(); return; }
    say('Fetching the problems…');
    $('rtmCasesRun').disabled = true;
    try {
      cases = await loadPart(CASES_SRC, 'the problems the page is checked with', () => self.RtmCases);
    } catch (e) {
      say(asSentence(e.message), 'error');
      return;
    } finally { $('rtmCasesRun').disabled = false; }
    say(BEFORE);
    draw();
  }

  /** One of them as the model in the page, run, with its answer beside it. */
  function openCase(id) {
    const c = cases.of(id);
    $('rtmCases').close();
    takeText(cases.opened(id), { opened: { kind: 'case', name: c.name }, fileName: `${id}.rtm`, view: c.view, go: true,
      said: `${c.what} ${c.points ? `Beside the run, as points: ${c.against}.` : `Set against ${c.against}.`}` });
    saveState();
  }

  /** The table as it is taken away: what each is, how far off, where, how far off it may be, and where its answer is from. */
  function table() {
    return { head: ['problem', 'set against', 'off by', 'unit', 'in', 'where', 'may be off by', 'within it', 'source of the answer'],
      rows: cases.CASES.filter((c) => done.has(c.id)).map((c) => {
        const r = done.get(c.id);
        const start = [c.name, c.against];
        const unit = c.phreeqc ? '1' : 'share of the highest value';
        return r.failed ? [...start, '', unit, '', r.failed, c.limit, 'not worked out', c.source]
          : [...start, Number(r.off.toPrecision(2)), unit, r.of, c.phreeqc ? '' : r.where, c.limit, within(c) ? 'yes' : 'no', c.source];
      }) };
  }
  /** When and in what they were solved, for a file that outlives the window. */
  const signed = () => `${document.title}, ${location.href.replace(/[?#].*$/, '')}, checked ${new Date().toLocaleString('sv-SE').slice(0, 16)} in ${navigator.userAgent}`;

  async function copyTable() {
    const { head, rows } = table();
    const text = [signed(), '', ...[head, ...rows].map((row) => row.join('\t'))].join('\n');
    say((await toClipboard(text)) ? `${howMany(rows.length, 'row')} are on the clipboard.` : 'The browser would not let it onto the clipboard.');
  }
  async function saveTable() {
    const { head, rows } = table();
    const name = `rtm check ${new Date().toLocaleDateString('sv-SE')}.csv`;
    const saved = await saveBlob(new Blob([`${csvOf({ head: ['checked', ...head], rows: rows.map((row, i) => [i ? '' : signed(), ...row]) })}\n`], { type: 'text/csv' }), name);
    if (saved) say(`Saved as ${saved.name}.`);
  }

  registerActions({
    'rtm:cases': () => { open(); },
    'rtm:casesRun': () => { if (going) stopAll(); else if (cases) runAll(); else open(); },
    'rtm:casesOpen': (ev, b) => openCase(b.dataset.value),
    'rtm:casesCopy': () => { copyTable(); },
    'rtm:casesSave': () => { saveTable(); },
  });
}(RtmUI));
