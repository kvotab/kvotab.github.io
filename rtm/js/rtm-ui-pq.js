/* ==========================================================================
   RTM.HTML, THE PAGE: PHREEQC AS THE PAGE HAS IT

   What the PHREEQC tab and the Batch tab share, and what the rest of the page
   asks PHREEQC through: its state and what is kept of it, its settings read
   from their controls, the database chosen, and PHREEQC itself, in workers of
   its own or on the page.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // rtm-ui-core.js
    $, esc, afterPress, state, repaint, loadScript, infoRefresh, setStatus,
  } = ui;

  /* ---------------------------------------------------------------------
     PHREEQC: a water into the model, and a run back out

     PHREEQC is the USGS's IPhreeqc compiled to WebAssembly (vendors/phreeqc),
     run in a worker of its own that is started the first time PHREEQC is
     asked anything: its 2.4 MB are fetched only by someone who uses
     it, and a long look at a run leaves the page and the solver's worker
     free. A page opened from the disk cannot start a worker, so there PHREEQC
     is loaded as scripts and runs on the page itself, as the solver does.
     The chemistry of the hand-off is rtm-phreeqc.js; this keeps its state
     and shows what it did.
     --------------------------------------------------------------------- */
  const PQ_KEY = 'kvot-rtm-phreeqc-v1';
  const PQ_WORKER_URL = 'rtm/js/rtm-phreeqc-worker.js?v=20261223';
  /** phreeqc.dat as a script (self.PHREEQC_DAT): PHREEQC's own database, and where the Check tab reads the gases from. */
  const PHREEQC_DAT_SRC = 'vendors/phreeqc/phreeqc-dat.js?v=20261107';
  const PQ_SCRIPTS = [
    'vendors/phreeqc/phreeqc.js?v=20261117n',
    PHREEQC_DAT_SRC,
    'rtm/js/rtm-phreeqc.js?v=20261208',
    'rtm/js/rtm-phreeqc-engine.js?v=20261117n',
  ];
  /** "An example water": round numbers, nobody's sample. */
  const PQ_EXAMPLE = `# An illustrative granitic groundwater: round numbers, not a sample.
# Chloride takes the charge balance. Anything PHREEQC can do to a water may
# follow the SOLUTION -- EQUILIBRIUM_PHASES, REACTION, MIX -- and the water as
# PHREEQC leaves it is what becomes the model.
SOLUTION 1
  temp   15
  pH     7.4
  pe     -3
  units  mmol/kgw
  Na     50
  K      0.5
  Ca     15
  Mg     5
  Cl     85 charge
  S(6)   2
  C(4)   2.5
  Fe(2)  0.02
  Si     0.2
END
`;
  /** How the relations written are kept during the run: see pq:hold. */
  const PQ_HOLDS = ['exact', 'pairs', 'start'];
  /** Whether their activity coefficients follow the ionic strength: see pq:activity. */
  const PQ_ACTS = ['follow', 'fixed'];
  const pq = {
    water: '', db: 'builtin', floor: '1e-20', act: 'follow', eq: 'exact', minerals: false, redox: true, besideT: false, besideP: false, relax: '1e3', diff: 'none', D: '2e-9',
    times: '100', cells: '', phases: '', fill: false, logT: true, open: false, cell: 0, mode: 'time', at: -1,
    opened: new Map(),       // databases opened this visit, name -> text; never stored
    missingDb: null,         // a database chosen on an earlier visit and not opened on this one
    dbPicks: 0,              // how many times one has been chosen, in the list or as a file: a file read late is used only where it was the last
    view: null,              // the last look at a run through PHREEQC
    // Inverse models: between which waters, with which phases, to what uncertainty; and what PHREEQC found.
    inv: { from: '', fromAt: 'start', to: '', toAt: 'end', phases: '', u: '0.05', range: true, minimal: true },
    invResult: null,
    // A batch over a table of waters: the input, the rows asked for, the solids tried in turn, the column whose lowest
    // is kept, and the values drawn, how many draws and from what seed (kept); the table and what it found (the visit's).
    batch: { text: '', rows: '', solids: '', lowest: '', uncertain: '', draws: '', seed: '', against: '', mapX: '', mapY: '',
      waters: 'each', realisations: '', limit: '', view: 'cdf', fit: '', sensTop: '15',
      // The Simple Functions' ways ticked in their menu ('conc', 'kept'), and the version the menu last set up.
      sfPh: '', sfWater: '', sfVersion: '', sfDrawn: '' },
    batchTable: null,
    batchResult: null,
    batchRunning: false,
    batchStop: false,
    batchStarter: null,      // the input the page started for a table, while it is untouched
    batchLook: null,         // one water of the batch run again, what PHREEQC printed of it
    batchKept: null,         // a batch kept, to draw the next ones beside (the visit's)
    batchRef: null,          // or a reference opened, beside in its place: { name, format, data: {name: values} } (the visit's)
    // The waters rebuilt from reference waters (rtm-mix.js): the reference waters as written, what the shares are fitted
    // on, the phases and the temperature (kept); the panel open; the table as opened and the rebuilt one (the visit's).
    mix: { refs: '', fit: '', phases: 'Calcite', temp: '25' },
    mixOpen: false,
    mixRunning: false,
    mixStop: false,
    batchRebuilt: null,
    busy: false,
    worker: null,
    kind: 'none',            // 'worker' | 'inline' once started
    inline: null,
    pending: new Map(),
    nextId: 1,
  };
  /** Finished runs, counted, so that a look at an earlier one can say it is that. */
  state.runNumber = 0;

  function pqSave() {
    try {
      localStorage.setItem(PQ_KEY, JSON.stringify({
        water: pq.water, db: pq.db, floor: pq.floor, act: pq.act, eq: pq.eq, minerals: pq.minerals, redox: pq.redox, besideT: pq.besideT,
        besideP: pq.besideP,
        relax: pq.relax, diff: pq.diff,
        D: pq.D, times: pq.times, cells: pq.cells, phases: pq.phases, fill: pq.fill, logT: pq.logT,
        open: pq.open, inv: pq.inv, batch: pq.batch, mix: pq.mix, mixOpen: pq.mixOpen,
      }));
    } catch (e) { /* storage unavailable: for this visit only */ }
  }

  function pqLoad() {
    try {
      const s = JSON.parse(localStorage.getItem(PQ_KEY) || 'null');
      if (!s) return;
      for (const k of ['water', 'floor', 'relax', 'diff', 'D', 'times', 'cells', 'phases']) {
        if (typeof s[k] === 'string') pq[k] = s[k];
      }
      for (const k of ['fill', 'logT', 'open', 'minerals', 'redox', 'besideT', 'besideP']) if (typeof s[k] === 'boolean') pq[k] = s[k];
      if (s.batch && typeof s.batch === 'object') {
        for (const k of ['text', 'rows', 'solids', 'lowest', 'uncertain', 'draws', 'seed', 'against', 'mapX', 'mapY', 'realisations', 'limit',
          'view', 'fit', 'sensTop', 'sfPh', 'sfWater', 'sfVersion', 'sfDrawn']) {
          if (typeof s.batch[k] === 'string') pq.batch[k] = s.batch[k];
        }
        if (s.batch.waters === 'random' || s.batch.waters === 'each') pq.batch.waters = s.batch.waters;
      }
      if (s.mix && typeof s.mix === 'object') {
        for (const k of ['refs', 'fit', 'phases', 'temp']) if (typeof s.mix[k] === 'string') pq.mix[k] = s.mix[k];
      }
      if (typeof s.mixOpen === 'boolean') pq.mixOpen = s.mixOpen;
      if (s.inv && typeof s.inv === 'object') {
        for (const k of ['from', 'fromAt', 'to', 'toAt', 'phases', 'u']) if (typeof s.inv[k] === 'string') pq.inv[k] = s.inv[k];
        for (const k of ['range', 'minimal']) if (typeof s.inv[k] === 'boolean') pq.inv[k] = s.inv[k];
      }
      if (PQ_HOLDS.includes(s.eq)) pq.eq = s.eq;
      if (PQ_ACTS.includes(s.act)) pq.act = s.act;
      else if (typeof s.hold === 'boolean') pq.eq = s.hold ? 'exact' : 'start';
      // A database's text is not kept between visits: one opened last time is
      // named, and phreeqc.dat used until it is opened again.
      if (typeof s.db === 'string' && s.db !== 'builtin') pq.missingDb = s.db;
    } catch (e) { /* a corrupt entry: start fresh */ }
  }

  function pqWriteControls() {
    $('rtmPqWater').value = pq.water;
    $('rtmPqFloor').value = pq.floor;
    $('rtmPqAct').value = pq.act;
    $('rtmPqHold').value = pq.eq;
    $('rtmPqMinerals').checked = pq.minerals;
    $('rtmPqRedox').checked = pq.redox;
    $('rtmPqBesideT').checked = pq.besideT;
    $('rtmPqBesideP').checked = pq.besideP;
    $('rtmPqRelax').value = pq.relax;
    $('rtmPqDiff').value = pq.diff;
    $('rtmPqD').value = pq.D;
    $('rtmPqTimes').value = pq.times;
    $('rtmPqCells').value = pq.cells;
    $('rtmPqPhases').value = pq.phases;
    $('rtmPqFill').checked = pq.fill;
    $('rtmPqLogT').checked = pq.logT;
    pqDependents();
    pqRenderDatabases();
    pqShowPanel(pq.open);
    ui.pqBatchRender();
  }

  /** What one setting decides about another being asked at all. */
  function pqDependents() {
    $('rtmPqDWrap').hidden = pq.diff !== 'one';
    $('rtmPqRelaxWrap').hidden = pq.eq !== 'pairs';
    // A mineral is held at saturation only where the relations are held, and
    // so is the electron.
    $('rtmPqMinerals').disabled = pq.eq !== 'exact';
    $('rtmPqRedox').disabled = pq.eq !== 'exact';
    // PHREEQC's own column means something only for an input with a column to run; its own path, with a path.
    $('rtmPqBesideWrap').hidden = !pqHasTransport();
    $('rtmPqBesidePWrap').hidden = !pqHasPath();
  }

  /** Whether the water in the panel has a TRANSPORT block: PHREEQC's own column can then be set beside the run. */
  function pqHasTransport() {
    return /^[ \t]*TRANSPORT\b/im.test(pq.water || '');
  }

  /**
   * Whether the water in the panel may end on a path, a REACTION added in
   * steps or a REACTION_TEMPERATURE (or one it USEs): PHREEQC's own steps can
   * then be set beside the run. The hand-off says whether the calculation the
   * water is from has one.
   */
  function pqHasPath() {
    return /^[ \t]*(?:USE[ \t]+)?REACTION(?:_TEMPERATURE)?(?![\w])/im.test(pq.water || '');
  }

  function pqReadControls() {
    pq.water = $('rtmPqWater').value;
    pq.floor = $('rtmPqFloor').value.trim();
    pq.act = PQ_ACTS.includes($('rtmPqAct').value) ? $('rtmPqAct').value : 'follow';
    pq.eq = PQ_HOLDS.includes($('rtmPqHold').value) ? $('rtmPqHold').value : 'exact';
    pq.minerals = $('rtmPqMinerals').checked;
    pq.redox = $('rtmPqRedox').checked;
    pq.besideT = $('rtmPqBesideT').checked;
    pq.besideP = $('rtmPqBesideP').checked;
    pq.relax = $('rtmPqRelax').value.trim();
    pq.diff = $('rtmPqDiff').value;
    pq.D = $('rtmPqD').value.trim();
    pq.times = $('rtmPqTimes').value.trim();
    pq.cells = $('rtmPqCells').value.trim();
    pq.phases = $('rtmPqPhases').value.trim();
    pq.fill = $('rtmPqFill').checked;
    pq.logT = $('rtmPqLogT').checked;
    pqDependents();
    pqSave();
  }

  /**
   * A number as it is typed: one comma is a decimal mark, spaces are dropped,
   * e or E starts an exponent. Null, and the field marked, when it is none.
   */
  function pqNumber(el, opts = {}) {
    const raw = String(el.value).trim().replace(/\s+/g, '');
    const text = (raw.match(/,/g) || []).length === 1 && !raw.includes('.') ? raw.replace(',', '.') : raw;
    const v = /^(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(text) ? Number(text) : NaN;
    const ok = Number.isFinite(v) && (!opts.positive || v > 0) && (!opts.integer || Number.isInteger(v));
    el.setAttribute('aria-invalid', ok ? 'false' : 'true');
    return ok ? v : null;
  }

  /** "0, 5, 10-19" as cell numbers; null when it is not that. */
  function pqCellList(text) {
    const out = [];
    for (const part of String(text).split(/[,;\s]+/).filter(Boolean)) {
      const m = /^(\d+)(?:-(\d+))?$/.exec(part);
      if (!m) return null;
      const a = Number(m[1]);
      const b = m[2] === undefined ? a : Number(m[2]);
      if (b < a || b - a > 100000) return null;
      for (let c = a; c <= b; c++) out.push(c);
    }
    return out.length ? out : null;
  }

  const pqNum = (x) => (x === 0 ? '0' : !Number.isFinite(x) ? String(x)
    : Math.abs(x) >= 1e-3 && Math.abs(x) < 1e4 ? String(Number(x.toPrecision(3))) : x.toExponential(2));

  function pqShowPanel(open) {
    pq.open = !!open;
    $('rtmPq').hidden = !pq.open;
    $('rtmPqToggle').setAttribute('aria-expanded', String(pq.open));
    infoRefresh();
  }

  /* ---- the database: phreeqc.dat, or one opened this visit ---- */
  function pqRenderDatabases() {
    const html = ['<option value="builtin">phreeqc.dat, which comes with the page</option>']
      .concat([...pq.opened.keys()].map((n) => `<option value="${esc(n)}">${esc(n)}</option>`))
      .concat('<option value="__open">Open a database…</option>')
      .join('');
    for (const id of ['rtmPqDb', 'rtmPqViewDb', 'rtmPqBatchDb']) {
      const sel = $(id);
      sel.innerHTML = html;
      sel.value = pq.opened.has(pq.db) ? pq.db : 'builtin';
    }
  }

  /** The database to send: null for the built-in phreeqc.dat. */
  function pqDatabase() {
    return pq.db !== 'builtin' && pq.opened.has(pq.db) ? { name: pq.db, text: pq.opened.get(pq.db) } : null;
  }

  /** A file's text: UTF-8 when it is that, else Latin-1, which PHREEQC's own files are. */
  async function pqFileText(file) {
    const bytes = await file.arrayBuffer();
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch (e) {
      return new TextDecoder('windows-1252').decode(bytes);
    }
  }

  async function pqDatabaseChosen(ev) {
    const file = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    const mine = ++pq.dbPicks;
    const text = await pqFileText(file);
    pqBusy(true, `Reading ${file.name} into PHREEQC…`);
    try {
      const reply = await pqRequest({ type: 'load', database: { name: file.name, text } });
      pq.opened.set(file.name, text);
      const last = mine === pq.dbPicks;
      if (last) {
        pq.db = file.name;
        pq.missingDb = null;
      }
      pqRenderDatabases();
      pqSave();
      setStatus(`${file.name} is loaded: ${reply.species.toLocaleString()} aqueous species and `
        + `${reply.phases.toLocaleString()} phases, for this visit. PHREEQC ${reply.version}.`
        + `${last ? '' : ` ${pq.db === 'builtin' ? 'phreeqc.dat' : pq.db} stays the one used, as you chose it meanwhile.`}`, 'ok');
    } catch (e) {
      pqRenderDatabases();
      setStatus(`PHREEQC cannot read ${file.name} as a database: ${e.message}`, 'error');
    } finally {
      pqBusy(false);
    }
  }

  /* ---- PHREEQC itself: its worker, or the page ---- */
  function pqStart() {
    if (pq.worker || pq.kind === 'inline') return;
    if (typeof Worker === 'undefined' || location.protocol === 'file:') { pq.kind = 'inline'; return; }
    try {
      pq.worker = new Worker(PQ_WORKER_URL);
      pq.kind = 'worker';
      pq.worker.onmessage = (ev) => pqReceive(ev.data);
      pq.worker.onerror = (ev) => {
        // A worker that could not load its scripts. Whatever was waiting on it
        // is told so; from here on PHREEQC runs on the page.
        const w = pq.worker;
        pq.worker = null;
        pq.kind = 'inline';
        pqWorkerFailed(w, (ev && ev.message) || 'its scripts did not load');
      };
    } catch (e) {
      pq.worker = null;
      pq.kind = 'inline';
    }
  }

  /** Each request a worker that stopped had in hand is told so. */
  function pqWorkerFailed(w, why) {
    for (const [id, entry] of pq.pending) {
      if (entry.worker === w) { pq.pending.delete(id); entry.reject(new Error(`PHREEQC's worker stopped: ${why}`)); }
    }
  }

  /*
    MORE PHREEQCS AT ONCE, for a batch: PHREEQC's own worker and copies of it,
    as many as the cores the browser reports less one for the page, at most
    eight -- two where it says it has under 4 GB -- and no more than the batch
    has parts. The copies are started for the batch and ended with it. Each
    takes the next part when it is done with one, the database sent with every
    part, so that a part runs as it would alone.
  */
  const PQ_LANES_MAX = 8;
  function pqLanes() {
    const nav = typeof navigator !== 'undefined' ? navigator : {};
    const cores = nav.hardwareConcurrency || 2;
    return Math.max(1, Math.min(nav.deviceMemory && nav.deviceMemory < 4 ? 2 : PQ_LANES_MAX, cores - 1));
  }
  /** A copy of PHREEQC's worker, its replies read as the worker's are; null where one cannot be started. */
  function pqExtraWorker() {
    try {
      const w = new Worker(PQ_WORKER_URL);
      w.onmessage = (ev) => pqReceive(ev.data);
      w.onerror = (ev) => pqWorkerFailed(w, (ev && ev.message) || 'its scripts did not load');
      return w;
    } catch (e) {
      return null;
    }
  }
  /** A request to the worker given. */
  function pqRequestOn(worker, message, onProgress) {
    const id = pq.nextId++;
    return new Promise((resolve, reject) => {
      pq.pending.set(id, { resolve, reject, onProgress, worker });
      worker.postMessage({ ...message, id });
    });
  }

  function pqReceive(msg) {
    const entry = pq.pending.get(msg.id);
    if (!entry) return;
    if (msg.type === 'progress') { if (entry.onProgress) entry.onProgress(msg); return; }
    afterPress(() => {
      if (!pq.pending.delete(msg.id)) return;
      if (msg.type === 'error') entry.reject(new Error(msg.error));
      else entry.resolve(msg);
    });
  }

  async function pqInline() {
    if (pq.inline) return pq.inline;
    for (const src of PQ_SCRIPTS) await loadScript(src);
    pq.inline = self.RtmPhreeqcEngine.handler(self.createPhreeqc, { builtin: self.PHREEQC_DAT });
    return pq.inline;
  }

  async function pqRequest(message, onProgress) {
    pqStart();
    const id = pq.nextId++;
    const full = { ...message, id };
    if (pq.worker) {
      const worker = pq.worker;
      return new Promise((resolve, reject) => {
        pq.pending.set(id, { resolve, reject, onProgress, worker });
        worker.postMessage(full);
      });
    }
    const handle = await pqInline();
    // On the page, PHREEQC holds it until it is done: the words above first.
    await repaint();
    return new Promise((resolve, reject) => {
      pq.pending.set(id, { resolve, reject, onProgress });
      handle(full, (reply) => pqReceive(reply));
    });
  }

  function pqBusy(on, text) {
    pq.busy = on;
    $('rtmPqWrite').disabled = on;
    $('rtmPqLook').disabled = on;
    $('rtmPqInvGo').disabled = on;
    // The batch's own button is its Stop while it runs; the rebuild's likewise.
    $('rtmPqBatchGo').disabled = on && !pq.batchRunning;
    if ($('rtmMixGo')) $('rtmMixGo').disabled = on && !pq.mixRunning;
    if (on && text) {
      const first = pq.kind === 'none' || (pq.kind === 'inline' && !pq.inline)
        ? ' PHREEQC is fetched the first time it is used: 2.4 MB, 0.8 MB as it travels.' : '';
      setStatus(`${text}${first}`);
    }
  }

  // What the files after this one use of it.
  Object.assign(ui, {
    PHREEQC_DAT_SRC, PQ_EXAMPLE, pq, pqSave, pqLoad, pqWriteControls, pqDependents, pqHasTransport, pqHasPath,
    pqReadControls, pqNumber, pqCellList, pqNum, pqShowPanel, pqRenderDatabases, pqDatabase, pqFileText, pqDatabaseChosen,
    pqStart, pqWorkerFailed, pqLanes, pqExtraWorker, pqRequestOn, pqRequest, pqBusy,
  });
}(RtmUI));
