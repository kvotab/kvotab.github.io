/* ==========================================================================
   RTM.HTML, THE PAGE: PHREEQC AS THE PAGE HAS IT

   What the PHREEQC tab and the Batch tab share, and what the rest of the page
   asks PHREEQC through: its state and what is kept of it, its settings read
   from their controls, the database chosen and whether this browser keeps it,
   and PHREEQC itself, in workers of its own or on the page.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // rtm-ui-core.js
    $, esc, howMany, afterPress, redraw, state, repaint, loadScript, infoRefresh, setStatus, setProgress,
    // rtm-ui-libs.js
    partMissing,
    // rtm-ui-lanes.js
    coresFree,
  } = ui;

  /* ---------------------------------------------------------------------
     PHREEQC: a water into the model, and a run back out

     PHREEQC is the USGS's IPhreeqc compiled to WebAssembly (vendors/phreeqc),
     run in a worker of its own that is started the first time PHREEQC is
     asked anything: its 2.4 MB are fetched only by someone who uses
     it, and a long look at a run leaves the page and the solver's worker
     free, and Stop can end it in the middle of whatever it is at. A page
     opened from the disk cannot start a worker, so there PHREEQC is loaded as
     scripts and runs on the page itself, as the solver does.
     The chemistry of the hand-off is rtm-phreeqc.js; this keeps its state
     and shows what it did.
     --------------------------------------------------------------------- */
  const PQ_KEY = 'kvot-rtm-phreeqc-v1';
  const PQ_WORKER_URL = 'rtm/js/rtm-phreeqc-worker.js?v=20261228';
  /** phreeqc.dat as a script (self.PHREEQC_DAT): PHREEQC's own database, and where the Check tab reads the gases from. */
  const PHREEQC_DAT_SRC = 'vendors/phreeqc/phreeqc-dat.js?v=20261107';
  const PQ_SCRIPTS = [
    'vendors/phreeqc/phreeqc.js?v=20261117n',
    PHREEQC_DAT_SRC,
    'rtm/js/rtm-phreeqc.js?v=20261228',
    'rtm/js/rtm-phreeqc-engine.js?v=20261228',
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
    // The databases of the reader's own that have been read at this visit, by name: { text, bytes, size, date, sum }; and
    // those that this browser keeps, as RtmDatabases lists them, read when they are chosen.
    opened: new Map(),
    kept: [],
    missingDb: null,         // a database chosen on an earlier visit and not there on this one
    dbPicks: 0,              // how many times one has been chosen, in the list or as a file: a file read late is used only where it was the last
    view: null,              // the last look at a run through PHREEQC
    // Inverse models: between which waters, with which phases, to what uncertainty; and what PHREEQC found.
    inv: { from: '', fromAt: 'start', to: '', toAt: 'end', phases: '', u: '0.05', range: true, minimal: true },
    invResult: null,
    // A batch over a table of waters: the input, the rows asked for, the solids tried in turn, the column whose lowest
    // is kept, and the values drawn, how many draws and from what seed (kept); the table and what it found (kept too, and offered back: rtm-ui-kept.js).
    batch: { text: '', rows: '', solids: '', lowest: '', uncertain: '', draws: '', seed: '', against: '', mapX: '', mapY: '',
      waters: 'each', realisations: '', limit: '', view: 'cdf', fit: '', sensTop: '15',
      // What the waters are named by: '' as the table tells (RtmPqWaters), else a column, or its NONE for the row's number.
      named: '',
      // The Simple Functions' ways ticked in their menu ('conc', 'kept'), and the version the menu last set up.
      sfPh: '', sfWater: '', sfVersion: '', sfDrawn: '' },
    batchTable: null,
    batchResult: null,
    batchMade: '',            // the batch's input as the page last wrote it itself, which is nobody's work to be kept
    batchRunning: false,
    batchStarter: null,      // the input the page started for a table, while it is untouched
    batchLook: null,         // one water of the batch run again, what PHREEQC printed of it
    batchOrder: null,        // what the batch's rows are put in order by, { key, down }: a heading of their table (the visit's)
    batchKept: null,         // a batch kept, to draw the next ones beside (the visit's)
    batchRef: null,          // or a reference opened, beside in its place: { name, format, data: {name: values} } (the visit's)
    // The waters rebuilt from reference waters (rtm-mix.js): the reference waters as written, what the shares are fitted
    // on, the phases and the temperature (kept); the panel open; the table as opened and the rebuilt one (the visit's).
    mix: { refs: '', fit: '', phases: 'Calcite', temp: '25' },
    mixOpen: false,
    mixRunning: false,
    batchRebuilt: null,
    busy: false,             // PHREEQC at something the reader has asked for: one thing at a time
    at: '',                  // the button that asked for it, by its id: its Stop meanwhile
    rows: null,              // the rows of a table going through PHREEQC, a batch's or a rebuild's: what a Stop does to them (pqThrough)
    own: null,               // PHREEQC's own worker, { worker, up, own }: up, whether its scripts have come
    kind: 'none',            // 'worker' | 'inline' once started
    neverUp: 0,              // how many workers in a row have not come up
    fetched: false,          // whether it has been fetched on this visit
    inline: null,
    pending: new Map(),      // what has been asked and not yet answered, by number, in the order it was asked
    nextId: 1,
  };
  /** Finished runs, counted, so that a look at an earlier one can say it is that. */
  state.runNumber = 0;

  /** What is kept of it between visits, as it is now. */
  const pqNow = () => ({
    water: pq.water, db: pq.db, floor: pq.floor, act: pq.act, eq: pq.eq, minerals: pq.minerals, redox: pq.redox, besideT: pq.besideT,
    besideP: pq.besideP,
    relax: pq.relax, diff: pq.diff,
    D: pq.D, times: pq.times, cells: pq.cells, phases: pq.phases, fill: pq.fill, logT: pq.logT,
    open: pq.open, inv: pq.inv, batch: pq.batch, mix: pq.mix, mixOpen: pq.mixOpen,
  });
  function pqSave() {
    try { localStorage.setItem(PQ_KEY, JSON.stringify(pqNow())); } catch (e) { /* storage unavailable: for this visit only */ }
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
          'view', 'fit', 'sensTop', 'named', 'sfPh', 'sfWater', 'sfVersion', 'sfDrawn']) {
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
      // One of the reader's own is there again where this browser keeps it (pqBringKept); where it does not, it is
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

  /*
    THE DATABASE: phreeqc.dat, or one of the reader's own. That is opened from
    a file and is there for the visit; and it is kept in this browser where
    the reader ticks so, under any of the three pickers (rtm-databases.js has
    the store). One that is kept stands in the pickers at every visit, and is
    read when it is chosen, or as the page starts where it was the last one
    used. Which file it is, two of one name being told apart by the sum of
    their bytes, is said under the picker and goes with what is made with it:
    the text of a model, a batch's record.
  */
  const databases = RtmDatabases.openStore();
  /** The one in use, where it is the reader's own: { own, kept, same }: as it was read, as this browser keeps one of its name, and whether the two are one file. */
  function pqOwn() {
    const own = pq.db !== 'builtin' && pq.opened.get(pq.db);
    const kept = pq.kept.find((d) => d.name === pq.db) || null;
    return { own: own || null, kept, same: !!own && !!kept && own.sum === kept.sum };
  }
  const dayOf = (at) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  /** Which file it is: 1.2 MB, of 3 May 2026, SHA-256 3f9a12c0d4e5. */
  const pqFileSaid = ({ size, date, sum }) => [RtmFiles.sizeSaid(size), date ? `of ${dayOf(date)}` : '', `SHA-256 ${RtmDatabases.short(sum)}`].filter(Boolean).join(', ');

  function pqRenderDatabases() {
    const names = [...new Set([...pq.opened.keys(), ...pq.kept.map((d) => d.name)])];
    const html = ['<option value="builtin">phreeqc.dat, which comes with the page</option>']
      .concat(names.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`))
      .concat('<option value="__open">Open a database…</option>')
      .join('');
    for (const id of ['rtmPqDb', 'rtmPqViewDb', 'rtmPqBatchDb']) {
      const sel = $(id);
      sel.innerHTML = html;
      sel.value = pq.opened.has(pq.db) ? pq.db : 'builtin';
    }
    pqRenderOwn();
    // Which elements and phases there are to be named is another database's.
    ui.pqLookSoon('water', 0);
    ui.pqLookSoon('batch', 0);
  }

  /** Under each picker, of a database of the reader's own: the tick that keeps it in this browser, which file it is, and the way to be rid of it. */
  function pqRenderOwn() {
    const { own, kept, same } = pqOwn();
    for (const box of document.querySelectorAll('.rtm-pq-own')) {
      // (one that the page makes itself, for the Simple Functions, is made again at every visit)
      box.hidden = !own || !own.sum;
      if (box.hidden) { redraw(box, []); continue; }
      const tick = document.createElement('input');
      tick.type = 'checkbox';
      tick.checked = same;
      tick.dataset.onChange = 'rtm:pqKeepDb';
      const label = document.createElement('label');
      label.className = 'rtm-check';
      label.append(tick, ' Keep it in this browser');
      const said = document.createElement('span');
      said.className = 'rtm-muted';
      said.textContent = `${pqFileSaid(own)}.${same ? '' : kept ? ` Another file of this name is kept, ${pqFileSaid(kept)}: ticked, this one takes its place.` : ' It is there until the page is closed.'}`;
      const rid = document.createElement('button');
      rid.type = 'button';
      rid.className = 'rtm-btn secondary small';
      rid.dataset.onClick = 'rtm:pqForgetDb';
      rid.textContent = 'Forget it';
      redraw(box, same ? [label, said, rid] : [label, said]);
    }
  }

  /** The database to send, { name, text, sum, said }, `said` its name as a record has it: null for the built-in phreeqc.dat. */
  function pqDatabase() {
    const { own } = pqOwn();
    return own ? { name: pq.db, text: own.text, sum: own.sum || '', said: RtmDatabases.named(pq.db, own.sum) } : null;
  }

  /** A database that this browser keeps, read, and among those opened; it fails where the browser does not give it back. */
  async function pqReadKept(name) {
    const about = pq.kept.find((d) => d.name === name);
    const bytes = about && await databases.bytes(name);
    if (!bytes) throw new Error('this browser does not give it back');
    const { text } = RtmFiles.decode(bytes, name);
    pq.opened.set(name, { text, bytes, size: about.size, date: about.date, sum: about.sum });
  }

  /** The database chosen in a picker. One that is kept and has not been read at this visit is the one in use once it has. */
  async function pqChooseDatabase(name) {
    const mine = ++pq.dbPicks;
    if (name !== 'builtin' && !pq.opened.has(name)) {
      // What the pickers show meanwhile is what is in use.
      pqRenderDatabases();
      try { await pqReadKept(name); } catch (e) {
        pq.kept = await databases.list().catch(() => pq.kept);
        pqRenderDatabases();
        setStatus(`${name} could not be read: ${e.message}. ${pq.db === 'builtin' ? 'phreeqc.dat' : pq.db} stays the one in use; open ${name} from its file.`, 'error');
        return;
      }
      if (mine !== pq.dbPicks) return;
    }
    pq.db = name;
    pq.missingDb = null;
    pqRenderDatabases();
    pqSave();
    infoRefresh();
  }

  /** As the page starts: what this browser keeps, for the pickers; and the database of the last visit in use again, where it is among that. */
  async function pqBringKept() {
    const mine = pq.dbPicks;
    const name = pq.missingDb;
    pq.kept = await databases.list().catch(() => []);
    if (name && pq.kept.some((d) => d.name === name)) {
      try {
        await pqReadKept(name);
        // (not where the page has begun without it: what is in use is not changed under the reader's hands)
        if (mine === pq.dbPicks) {
          pq.db = name;
          pq.missingDb = null;
        }
      } catch (e) { ignoreFailure(`the database ${name}`, e); }
    }
    afterPress(pqRenderDatabases);
  }

  /** The database in use kept in this browser from now on, in the place of another of its name, or no longer. */
  async function pqKeepDatabase(on) {
    const name = pq.db;
    const { own } = pqOwn();
    if (!own || !own.sum) return;
    const here = 'It is there until the page is closed.';
    try {
      if (on) {
        const one = await databases.keep({ name, bytes: own.bytes, date: own.date });
        ui.askToKeep();
        setStatus(`${name} is kept in this browser, and is there at the next visit: ${pqFileSaid(one)}.`, 'ok');
      } else {
        await databases.forget(name);
        setStatus(`${name} is no longer kept in this browser. ${here}`, 'ok');
      }
    } catch (e) {
      const why = e.refused ? 'this browser lets the page keep nothing, as in a private window'
        : e.name === 'QuotaExceededError' ? 'this browser has no more room for what the page keeps' : e.message;
      setStatus(`${name} could not be ${on ? 'kept' : 'taken away'}: ${why}. ${here}`, 'error');
    }
    pq.kept = await databases.list().catch(() => pq.kept);
    afterPress(() => { pqRenderDatabases(); infoRefresh(); });
  }

  /** One that this browser keeps, forgotten, whichever is in use: where it has been read at this visit it is there until the page is closed. */
  async function pqForgetKept(name) {
    await databases.forget(name);
    pq.kept = await databases.list().catch(() => pq.kept);
    afterPress(pqRenderDatabases);
  }

  /** The most a database is: the largest there are have a few megabytes. */
  const PQ_DB_MAX = 50e6;
  async function pqDatabaseChosen(ev) {
    const file = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    const mine = ++pq.dbPicks;
    let read;
    try {
      read = await RtmFiles.read(file, { max: PQ_DB_MAX, what: 'a database' });
    } catch (e) {
      pqRenderDatabases();
      setStatus(e.message, 'error');
      return;
    }
    await pqTakeDatabase({ name: file.name, ...read, mine });
  }

  /**
    A database, { name, text, older, bytes, date } as RtmFiles.read gives it, given to PHREEQC, and chosen where it can read
    it and no other has been chosen since: `mine` is its number among those chosen. Whether PHREEQC could.
  */
  async function pqTakeDatabase({ name, text, older = false, bytes = new TextEncoder().encode(text), date = null, mine = ++pq.dbPicks }) {
    if (pq.busy) {
      pqRenderDatabases();
      setStatus(`PHREEQC is at work: open ${name} when it is done, or stop it first.`, 'warn');
      return false;
    }
    pqBusy(true, `Reading ${name} into PHREEQC…`);
    try {
      const reply = await pqRequest({ type: 'load', database: { name, text } });
      pq.opened.set(name, { text, bytes, size: bytes.length, date, sum: RtmDatabases.sumOf(bytes) });
      const last = mine === pq.dbPicks;
      if (last) {
        pq.db = name;
        pq.missingDb = null;
      }
      pqRenderDatabases();
      pqSave();
      const { same } = pqOwn();
      setStatus(`${name} is loaded: ${reply.species.toLocaleString('en')} aqueous species and `
        + `${howMany(reply.phases, 'phase')}${last && same ? '; this browser keeps it' : ', for this visit'}. PHREEQC ${reply.version}.`
        + `${older && !RtmFiles.inComments(text) ? ` ${RtmFiles.olderSaid([name])}` : ''}`
        + `${last ? '' : ` ${pq.db === 'builtin' ? 'phreeqc.dat' : pq.db} stays the one used, as you chose it meanwhile.`}`, 'ok');
      return true;
    } catch (e) {
      pqRenderDatabases();
      if (e.stopped) setStatus(`Stopped: ${name} is not read, and the database is the one it was.`);
      else setStatus(`PHREEQC cannot read ${name} as a database: ${e.message}`, 'error');
      return false;
    } finally {
      pqBusy(false);
    }
  }

  /* ---- PHREEQC itself: its worker, or the page ---- */

  /*
    A QUESTION TO PHREEQC, and what may become of it. It is put to PHREEQC's
    own worker, started with the first and kept, and waits there for its turn;
    the database goes with every one of them, so that a worker started anew
    has the reader's own again without being told. pqAsk gives a promise of
    the answer, and what tells a batch to end after the run it is at. It fails
    with an error that is

      stopped   Stop was pressed: the worker is ended in the middle of its
                work (pqEnd), and the next question starts another
      lost      the worker broke down in the middle of it, or never came up
                (`up` is false). What is quickly done is asked again, once, of
                a new one
      neither   PHREEQC's own answer: what it has against the input

    A worker that does not come up -- its scripts could not be fetched -- is
    started once more; where that does not come up either, the page loads the
    same scripts and does the work itself, as it does where it is opened from
    the disk, until there is a network again.
  */
  /** What is quickly done, and asked again where the worker broke down in it. */
  const PQ_QUICK = new Set(['load', 'listing', 'batchOne']);

  /**
    A worker with a PHREEQC in it, whose answers go to what was asked; `own`, whether it is the page's own or a batch's copy.
    The first it sends is that it is up (rtm-phreeqc-worker.js), before it is at any question.
  */
  function pqWorker(own) {
    const one = { worker: new Worker(PQ_WORKER_URL), up: false, own };
    one.worker.onmessage = (ev) => { one.up = true; pq.fetched = true; if (own) pq.neverUp = 0; pqReceive(ev.data); };
    one.worker.onerror = (ev) => { ev.preventDefault(); pqBroke(one, ev.message); };
    one.worker.onmessageerror = () => pqBroke(one, 'what it sent could not be read');
    return one;
  }
  /** The page's own, started where there is none; null where the page does the work itself. */
  function pqStart() {
    if (pq.own || pq.kind === 'inline') return pq.own;
    if (typeof Worker === 'undefined' || location.protocol === 'file:') { pq.kind = 'inline'; return null; }
    try {
      pq.own = pqWorker(true);
      pq.kind = 'worker';
    } catch (e) {
      pq.kind = 'inline';
    }
    return pq.own;
  }
  /** What one of them has not answered yet, in the order it was asked. */
  const pqOf = (one) => [...pq.pending.values()].filter((entry) => entry.one === one);
  /** A worker let go, whatever it is doing. One stopped may still say that it failed: nobody listens. */
  function pqClose(one) {
    one.worker.onmessage = null;
    one.worker.onmessageerror = null;
    one.worker.onerror = (ev) => ev.preventDefault();
    one.worker.terminate();
    if (one !== pq.own) return;
    pq.own = null;
    pq.kind = 'none';
  }

  /** A worker that broke down, and what becomes of each question it had. */
  function pqBroke(one, why) {
    const left = pqOf(one);
    pqClose(one);
    if (one.own && !one.up) {
      pq.neverUp += 1;
      if (pq.neverUp > 1) pq.kind = 'inline';
    }
    const reason = why ? ` (${String(why).replace(/^Uncaught (Error: )?/, '')})` : '';
    for (const entry of left) {
      pq.pending.delete(entry.id);
      if (one.own && (!one.up || (!entry.again && PQ_QUICK.has(entry.message.type)))) {
        entry.again = one.up;
        pqSend(entry);
      } else {
        // Of a batch it is what its rows are marked with, where another has broken down on them as well (rtm-pqlanes.js).
        entry.reject(Object.assign(new Error(!one.up ? `PHREEQC's worker did not start${reason}`
          : entry.message.type === 'batch' ? `PHREEQC broke down on it twice${reason}`
            : `PHREEQC broke down in the middle of it${reason}, and is started again for the next question`), { lost: true, up: one.up }));
      }
    }
    pqStopOn();
  }
  window.addEventListener('online', () => { if (pq.neverUp > 1) { pq.neverUp = 0; if (pq.kind === 'inline' && !pq.inline) pq.kind = 'none'; } });

  /**
    A worker ended in the middle of its work, by Stop. All it had been asked is stopped with it, but for a water that
    only waited to be listed beside the model's: the next worker is asked that.
  */
  function pqEnd(one) {
    const left = pqOf(one);
    pqClose(one);
    left.forEach((entry, i) => {
      pq.pending.delete(entry.id);
      if (i && one.own && entry.message.type === 'listing') pqSend(entry);
      else entry.reject(Object.assign(new Error('it was stopped'), { stopped: true }));
    });
    pqStopOn();
  }

  /** A question put to `one`, to the page's own worker where none is given, or to the page where there is none. */
  async function pqSend(entry, one = pqStart()) {
    entry.id = pq.nextId++;
    entry.one = one;
    pq.pending.set(entry.id, entry);
    pqStopOn();
    const full = { ...entry.message, id: entry.id };
    try {
      if (one) {
        entry.tell = (m) => one.worker.postMessage(m);
        entry.tell(full);
        if (entry.ending) entry.stop();
        return;
      }
      const handle = await pqInline();
      // On the page, PHREEQC holds it until it is done: the words above first.
      await repaint();
      entry.tell = (m) => handle(m, pqReceive);
      if (entry.ending) entry.stop();
      entry.tell(full);
    } catch (e) {
      if (pq.pending.delete(entry.id)) entry.reject(e);
      pqStopOn();
    }
  }

  /** A question to PHREEQC: { reply, stop }, a promise of the answer, and what tells a batch to end after the run it is at. */
  function pqAsk(message, onProgress, one) {
    const entry = { message, onProgress, again: false, ending: false, tell: null };
    entry.stop = () => { entry.ending = true; if (entry.tell) entry.tell({ type: 'stop', of: entry.id }); };
    const reply = new Promise((resolve, reject) => { Object.assign(entry, { resolve, reject }); });
    pqSend(entry, one);
    return { reply, stop: () => entry.stop() };
  }
  const pqRequest = (message, onProgress) => pqAsk(message, onProgress).reply;

  function pqReceive(msg) {
    const entry = pq.pending.get(msg.id);
    if (!entry) return;
    if (msg.type === 'progress') { if (entry.onProgress) entry.onProgress(msg); return; }
    afterPress(() => {
      // Stopped while it waited: nobody asks for it any more.
      if (!pq.pending.delete(msg.id)) return;
      pqStopOn();
      if (msg.type !== 'error') entry.resolve(msg);
      else entry.reject(Object.assign(new Error(msg.error), msg.broken ? { lost: true, up: true } : {}));
    });
  }

  async function pqInline() {
    if (pq.inline) return pq.inline;
    try {
      for (const src of PQ_SCRIPTS) await loadScript(src);
    } catch (e) {
      // Neither a worker nor the page has it: the next question tries both again.
      pq.kind = 'none';
      pq.neverUp = 0;
      throw Object.assign(new Error(partMissing('PHREEQC')), { missing: true });
    }
    pq.fetched = true;
    pq.inline = self.RtmPhreeqcEngine.handler(self.createPhreeqc, { builtin: self.PHREEQC_DAT });
    return pq.inline;
  }

  /*
    MORE PHREEQCS AT ONCE, for a batch: PHREEQC's own worker and copies of it,
    as many as may work at once (coresFree, rtm-ui-lanes.js) and no more than
    the batch has parts. The copies are started for the batch and ended with it.
    rtm-pqlanes.js shares the runs out between them, and says what becomes of
    them where one breaks down. The database is the one that was chosen when
    the batch began: another chosen meanwhile is for the next.
  */
  /** The runs of one part: the most that waits for one PHREEQC while others have nothing to do. */
  const PQ_PART = 200;
  const pqLanes = () => (pqStart() ? coresFree() : 1);

  /** How long the runs under way have after Stop, in milliseconds, before the button offers to end them. */
  const PQ_PATIENCE = 3000;
  /**
    An input over rows, through as many PHREEQCs as there are to be had: `rows(from, to)` gives those of a part, `each` how
    many of them belong together, `doing(finished)` what the status line says as they go, and `button()` draws the button
    that is its Stop, by what pq.rows.stop says is on it. What comes back is RtmPqLanes', with how many worked at a time and
    the checksum of the database, '' where it is not the reader's own.

    Stop, once: no more runs are begun, and those under way are finished, which is nearly always at once. Where one of
    them goes on for more than three seconds the button says "Stop now": pressed again, the workers are ended where they
    are, and what was finished is kept.
  */
  async function pqThrough({ template, columns, user, total, each = 1, rows, doing, button }) {
    const database = pqDatabase();
    const open = async (i) => {
      let one = null;
      if (i) { try { one = pqWorker(false); } catch (e) { return null; } }
      return {
        ask(from, to, came) {
          if (!i) one = pqStart();
          return pqAsk({ type: 'batch', database, template, columns, user, rows: rows(from, to) }, (m) => came(m.part), one);
        },
        end: () => { if (one) pqEnd(one); },
        // The page's own stays, for whatever is asked next.
        close: () => { if (one && !one.own) pqClose(one); },
      };
    };
    let patience = 0;
    let finished = 0;
    let due = 0;
    const tell = () => {
      due = 0;
      if (!pq.rows) return;
      setProgress(finished / total);
      if (pq.rows.stop === 'Stop') setStatus(`${doing(finished)}${together}…`);
    };
    // Each run is told of as it is finished, some thousands a second; how far it has come is written ten times a second.
    const batch = RtmPqLanes.run({ total, each, size: PQ_PART, lanes: pqLanes(), open,
      progress: (at) => { finished = at.finished; due = due || setTimeout(tell, 100); } });
    const together = batch.lanes > 1 ? `, ${batch.lanes} at a time` : '';
    pq.rows = {
      stop: 'Stop',
      press() {
        if (this.stop === 'Stop now') { batch.end(); return; }
        if (this.stop !== 'Stop') return;
        this.stop = 'Stopping…';
        setStatus('Stopping: what is under way is finished first…');
        batch.stop();
        patience = setTimeout(() => afterPress(() => {
          if (!pq.rows) return;
          pq.rows.stop = 'Stop now';
          button();
          setStatus('PHREEQC is still at the runs under way. “Stop now” ends them where they are: every finished one is kept.', 'warn');
        }), PQ_PATIENCE);
        button();
      },
    };
    button();
    try {
      return { ...await batch.done, together, sum: database ? database.sum : '' };
    } finally {
      clearTimeout(patience);
      clearTimeout(due);
      pq.rows = null;
    }
  }

  /*
    STOP, WHEREVER PHREEQC WORKS. What starts it is its own Stop meanwhile, as
    a batch's button is; and the run's Stop, at the foot of the panel, stops
    it too, once no run of the page's own solver is there to be stopped. That
    button is switched off by each thing that uses it as it ends -- a run, a
    sweep, a fit -- whatever PHREEQC is at: it is switched on again then.
    Where PHREEQC runs on the page, only a batch lets a press through.
  */
  const PQ_BUTTONS = ['rtmPqWrite', 'rtmPqLook', 'rtmPqInvGo'];
  const pqWords = new Map();
  /** The solver at something that Stop is for (rtm-ui-run.js stop). */
  const solverAtWork = () => !!(state.running || state.compiling || state.dgBusy || state.dgBoundsAsked || state.dgLadderAsked);
  const pqStoppable = () => pq.pending.size > 0 && (pq.kind !== 'inline' || !!pq.rows);
  let stopDue = 0;
  function pqStopOn() {
    const stop = $('rtmStop');
    if (!pqStoppable()) {
      clearTimeout(stopDue);
      stopDue = 0;
      if (!solverAtWork()) stop.disabled = true;
      return;
    }
    if (!stop.disabled || stopDue) return;
    // Worked out for a chart, and there in a moment: the button does not blink for that.
    stopDue = setTimeout(() => { stopDue = 0; if (pqStoppable()) stop.disabled = false; }, pq.busy ? 0 : 300);
  }
  new MutationObserver(() => { if ($('rtmStop').disabled && pqStoppable()) pqStopOn(); })
    .observe($('rtmStop'), { attributes: true, attributeFilter: ['disabled'] });

  /** PHREEQC stopped in what it is at: a batch as its button does it, anything else at once. */
  function pqStop() {
    if (pq.rows) { pq.rows.press(); return; }
    if (!pqStoppable() || !pq.own) return;
    const listing = !pq.busy;
    pqEnd(pq.own);
    if (listing) setStatus('Stopped.');
  }
  /**
    Whether PHREEQC is at work already, as a button that starts it is pressed: on the button of its own work, that is its
    Stop. The second click of a double one is no Stop: it was meant for what the first began.
  */
  function pqAtWork(button, ev) {
    if (!pq.busy) return false;
    if (pq.at === button && !(ev && ev.detail > 1)) pqStop();
    return true;
  }

  /** PHREEQC at something the reader has asked for by the button named, or done with it. */
  function pqBusy(on, text, button = '') {
    pq.busy = on;
    pq.at = on ? button : '';
    // Whether there is a worker is known by asking for one.
    if (on) pqStart();
    for (const id of PQ_BUTTONS) {
      const el = $(id);
      if (!pqWords.has(id)) pqWords.set(id, el.textContent);
      const own = on && id === button;
      // As wide as it was, so that what is beside it stays where it is.
      el.style.minWidth = own ? `${el.offsetWidth}px` : '';
      redraw(el, [own ? 'Stop' : pqWords.get(id)]);
      el.disabled = on && !own;
    }
    // The batch's own button is its Stop while it runs; the rebuild's likewise.
    $('rtmPqBatchGo').disabled = on && !pq.batchRunning;
    if ($('rtmMixGo')) $('rtmMixGo').disabled = on && !pq.mixRunning;
    if (on && text) {
      const first = pq.fetched ? '' : ' PHREEQC is fetched the first time it is used: 2.4 MB, 0.8 MB as it travels.';
      const held = pq.kind === 'inline' && !pq.batchRunning && !pq.mixRunning
        ? ' There is no background worker here, so PHREEQC holds the page until it is done, and Stop cannot be heard.' : '';
      setStatus(`${text}${first}${held}`);
    }
    if (!on) ui.copyRest();
  }

  // What the files after this one use of it.
  Object.assign(ui, {
    PHREEQC_DAT_SRC, PQ_EXAMPLE, pq, pqNow, pqSave, pqLoad, pqWriteControls, pqDependents, pqHasTransport, pqHasPath,
    pqReadControls, pqNumber, pqCellList, pqNum, pqShowPanel, pqRenderDatabases, pqFileSaid, pqDatabase, pqChooseDatabase, pqBringKept,
    pqKeepDatabase, pqForgetKept, pqDatabaseChosen, pqTakeDatabase, pqRequest, pqThrough, pqStop, pqAtWork, pqBusy,
  });
}(RtmUI));
