/* ==========================================================================
   SMUI.HTML: THE ENGINE, FROM THE PAGE'S SIDE

   Starts the worker (smui-worker.mjs) as soon as the page loads, reports
   its progress, and turns calls into promises:

       const r = await SM.engine.call('distribution.continuous', { column }, table);

   A call that names a table sends the table first if the worker has not
   got this version of it. The rows that a call speaks of (payload.rows, and
   those in its answer) are numbered as the table's rows stand; with
   { rowIds } as they stood when the table had those (Table.rowIds): a report
   goes on asking about the rows it was made of when the table has been
   sorted since. Events: 'status', 'busy', 'log' (Python's
   output), 'begin' (a call starts running in the worker: running holds
   { id, fn, owner, since }) and 'progress' ({ what, done, total, text,
   owner }, from lines a backend prints as 'smui:progress <what> <done>
   <total> [words]', the words saying what it is doing; owner is the one
   the running call was made for: call(fn, payload, table, { owner })).
   The worker runs one call at a time. A call that
   runs away can be stopped with restart(): the worker is terminated and
   loaded again, from the browser's cache.

   A function that needs a package beyond the four (scikit-learn for the
   predictive platforms) makes the worker load it on its first call; while
   it loads, `loading` holds a line for the status button, and afterwards
   `versions` has the package too.
   ========================================================================== */
(function (root) {
  'use strict';
  const SM = root.SM || (root.SM = {});
  const { Emitter } = SM.util;

  const WORKER = './smui/js/smui-worker.mjs';

  // Loading longer than this (seconds), the page says what may be wrong.
  // The first visit downloads about 40 MB from jsDelivr: a firewall, a proxy
  // or a blocker can hold that without an error, and a worker that runs out
  // of memory stops without a word, so the status alone would say
  // "Loading…" for ever.
  const SLOW_AFTER = 90;

  // Does this browser start module workers? (One that ignores the type
  // option would load the worker as a classic script, which cannot import.)
  function moduleWorkers() {
    let reads = false;
    try { new Worker('data:text/javascript,', { get type() { reads = true; return 'module'; } }).terminate(); } catch (e) { /* reads says it all */ }
    return reads;
  }

  // The file a table's CSV is in, for the notebook: the name the reports'
  // code reads (util.code_head), with no folder in it.
  const csvName = (name) => `${String(name).replace(/[/\\]/g, '_')}.csv`;

  class Engine extends Emitter {
    constructor() {
      super();
      this.state = 'off';          // off, loading, ready, error
      this.text = '';
      this.loading = '';          // a package being loaded for a call, after the start
      this.versions = null;
      this.names = [];
      this.failed = [];
      this.worker = null;
      this.pending = new Map();
      this.running = null;         // the call Python is running: { id, fn, owner, since }
      this.sent = new Map();
      this.csvSent = new Map();     // table id -> the version whose CSV the notebook's files hold
      this.earlier = new WeakMap();   // table -> its copy with the rows as they were (_numbered)
      this.copies = 0;
      this.restarts = 0;
      this.seq = 0;
      this.busy = 0;
      this.version = '';
      this.startedAt = 0;
      this.elapsed = 0;          // seconds since the start, while loading
      this.slow = false;         // loading longer than SLOW_AFTER
      this.lastNews = 0;         // when the worker last said anything
      this.quiet = 0;            // seconds since then, while loading
      this.timer = null;
    }

    /* While loading: the time it has taken, for the status line, and past
       SLOW_AFTER the flag that makes the page explain. */
    _tick() {
      if (this.state !== 'loading') { clearInterval(this.timer); this.timer = null; return; }
      const now = performance.now();
      this.elapsed = Math.round((now - this.startedAt) / 1000);
      this.quiet = Math.round((now - this.lastNews) / 1000);
      if (this.elapsed >= SLOW_AFTER) this.slow = true;
      this.emit('status', this);
    }

    start(version = '') {
      if (this.worker) return;
      this.version = version;
      this.state = 'loading';
      this.text = 'Starting the Python engine…';
      this.startedAt = this.lastNews = performance.now();
      this.elapsed = 0;
      this.slow = false;
      this.emit('status', this);
      if (typeof WebAssembly !== 'object') { this._fail('This browser runs no WebAssembly (or it is turned off), so the Python engine cannot run here. A current Chrome, Edge, Firefox or Safari runs it.'); return; }
      if (!moduleWorkers()) { this._fail('This browser cannot start the Python engine: it has no module workers. A current Chrome, Edge, Firefox (114 or later) or Safari (15 or later) runs it.'); return; }
      clearInterval(this.timer);
      this.timer = setInterval(() => this._tick(), 1000);
      let w;
      try {
        w = new Worker(`${WORKER}?v=${encodeURIComponent(version)}`, { type: 'module' });
      } catch (e) {
        this._fail(`This browser cannot run module workers (${e.message}).`);
        return;
      }
      this.worker = w;
      w.onmessage = (ev) => this._onMessage(ev.data);
      w.onerror = (ev) => { ev.preventDefault?.(); this._fail(ev.message || 'the engine could not start'); };
      w.postMessage({ type: 'init', base: new URL('./', document.baseURI).href, version });
    }

    restart() {
      if (this.worker) this.worker.terminate();
      this.worker = null;
      this.running = null;
      this.sent.clear();
      this.csvSent.clear();
      this.restarts++;
      for (const [, p] of this.pending) p.reject(new Error('stopped'));
      this.pending.clear();
      this.busy = 0;
      this.loading = '';
      this.state = 'off';
      this.start(this.version);
    }

    ready() {
      if (this.state === 'ready') return Promise.resolve(this);
      if (this.state === 'error') return Promise.reject(new Error(this.text));
      return new Promise((resolve, reject) => {
        const off = this.on('status', (e) => {
          if (e.state === 'ready') { off(); resolve(this); }
          else if (e.state === 'error') { off(); reject(new Error(e.text)); }
        });
      });
    }

    has(name) { return this.names.includes(name); }

    /* Send the table if the worker lacks this version of it. This is where
       a table goes to Python: the values the analyses see, so a missing
       value code (Column Info) arrives missing (the table keeps codes out of
       c.values already; any that got in are masked here too), and the
       levels leave the codes out. The meta carries the column properties
       for a backend that wants them (data.value_labels(), data.meta()). */
    _sync(table) {
      if (!table || this.sent.get(table.id) === table.version) return;
      const meta = table.columns.map((c) => ({
        name: c.name, dataType: c.dataType, modelingType: c.modelingType,
        levels: c.isCategorical ? table.levels(c) : null, format: c.format || null,
        missingCodes: c.missingCodes ? c.missingCodes.slice() : null,
        valueLabels: c.valueLabels && SM.table.labelPairs ? SM.table.labelPairs(c) : null,
      }));
      const arrays = table.columns.map((c) => {
        const a = c.isNumeric ? Float64Array.from(c.values) : c.values.slice();
        if (c.missingCodes && c.missingCodes.length) {
          const codes = new Set(c.missingCodes);
          for (let i = 0; i < a.length; i++) if (a[i] != null && codes.has(a[i])) a[i] = c.isNumeric ? NaN : null;
        }
        return a;
      });
      // The number arrays are fresh copies: move them instead of copying again.
      // Python keys its fitted models by the version it is given: the data
      // version, so that a column added to the table keeps them.
      this.worker.postMessage({ type: 'table', id: table.id, version: table.dataVersion ?? table.version, meta, arrays }, arrays.filter((a) => a instanceof Float64Array).map((a) => a.buffer));
      this.sent.set(table.id, table.version);
    }

    /* The table for a question about its rows as they were numbered when it
       had rowIds: itself while every one of them is where it was, else a copy
       with those rows in that order, under an id of its own (a table has one:
       the last asked for). Every copy has another version; the data version
       stays while the rows and the data are the same, so that Python knows
       its fitted models again. */
    _numbered(table, rowIds) {
      if (!table || !rowIds || !table.placesSince(rowIds)) return table;
      const was = this.earlier.get(table);
      if (was && was.rowIds === rowIds && was.version === table.version) return was.copy;
      const copy = table.asNumbered(rowIds);
      copy.id = `${table.id}~`;
      copy.version = ++this.copies;
      copy.dataVersion = was && was.rowIds === rowIds && was.dataVersion === table.dataVersion ? was.copy.dataVersion : copy.version;
      this.earlier.set(table, { rowIds, version: table.version, dataVersion: table.dataVersion, copy });
      return copy;
    }

    /* A table that a question names beside its own (a payload's source): sent
       if the worker lacks it. Resolves to the id it has there. */
    async have(table, rowIds = null) {
      await this.ready();
      const t = this._numbered(table, rowIds);
      this._sync(t);
      return t.id;
    }

    async call(fn, payload = {}, table = null, { owner = null, rowIds = null } = {}) {
      await this.ready();
      if (!this.names.includes(fn)) throw new Error(`the engine has no ${fn}`);
      const of = this._numbered(table, rowIds);
      const body = table ? { table: of.id, table_name: table.name, ...payload } : payload;
      if (table && rowIds && !payload.source) {       // (with a source, rows are that table's)
        if (body.rows === null && of.nrows > rowIds.length) body.rows = Array.from(rowIds, (_, r) => r);       // every row there was: more have been added
        const to = table.placesSince(rowIds);
        if (to && 'rows' in body && (body.rows ? body.rows.some((r) => to[r] < 0) : to.includes(-1))) throw new Error(`rows of ${table.name} that this was made of have been deleted since: Redo makes it of the rows there are`);
      }
      this._sync(of);
      const out = JSON.parse(await this._send({ type: 'call', fn, payload: body }, fn, { owner }));
      // The code in a result reads the CSV, where a missing value code is
      // the code: it gets the line that makes it missing (SM.table.codedCode).
      return table && SM.table.codedResult ? SM.table.codedResult(out, table) : out;
    }

    /* A notebook cell (smui.notebook.run_cell). The page's tables go first, as
       for a call, and each one's CSV file, as the reports' code reads it
       ("<name>.csv", written as File > Export CSV writes it), when the
       worker lacks this version of it. info: { label, fresh } (see
       notebook.py). Resolves to { outputs, tables, count }. */
    async runCell(nb, code, { tables = [], current = null, label = 'cell', fresh = false } = {}) {
      await this.ready();
      const files = [];
      for (const t of tables) {
        this._sync(t);
        if (this.csvSent.get(t.id) === t.version) continue;
        files.push({ name: csvName(t.name), text: SM.io.toCsv(t, ',') });
        this.csvSent.set(t.id, t.version);
      }
      const info = { tables: tables.map((t) => ({ id: t.id, name: t.name })), current: current ? current.id : null, label, fresh };
      return JSON.parse(await this._send({ type: 'nbrun', nb, code, files, info }, 'notebook'));
    }

    /* A call that passes the bytes of a file (an ArrayBuffer, moved to the
       worker) as the Python function's `data` argument. */
    async callBytes(fn, payload, buffer) {
      await this.ready();
      if (!this.names.includes(fn)) throw new Error(`the engine has no ${fn}`);
      return JSON.parse(await this._send({ type: 'callb', fn, payload, bytes: buffer }, fn, { transfer: [buffer] }));
    }

    /* A message to the worker under the next id: resolves to the JSON text
       of its answer. The engine counts as busy while it is out. */
    async _send(msg, fn, { owner = null, transfer = [] } = {}) {
      const id = ++this.seq;
      this.busy++;
      this.emit('busy', this.busy);
      try {
        return await new Promise((resolve, reject) => {
          this.pending.set(id, { resolve, reject, fn, owner });
          this.worker.postMessage({ ...msg, id }, transfer);
        });
      } finally {
        this.busy = Math.max(0, this.busy - 1);
        this.emit('busy', this.busy);
      }
    }

    _onMessage(m) {
      this.lastNews = performance.now();
      if (m.type === 'status') {
        this.text = m.text;
        this.emit('status', this);
      } else if (m.type === 'ready') {
        this.state = 'ready';
        this.versions = m.versions;
        this.names = m.names;
        this.failed = m.failed || [];
        this.loadSeconds = (performance.now() - this.startedAt) / 1000;
        this.text = `statsmodels ${m.versions.statsmodels} ready`;
        this.emit('status', this);
      } else if (m.type === 'loading') {
        this.loading = m.text;
        this.emit('status', this);
      } else if (m.type === 'loaded') {
        this.loading = '';
        if (this.versions) Object.assign(this.versions, m.versions || {});
        this.emit('status', this);
      } else if (m.type === 'fatal') {
        this._fail(m.message, m.traceback);
      } else if (m.type === 'begin') {
        const p = this.pending.get(m.id);
        this.running = { id: m.id, fn: p ? p.fn : null, owner: p ? p.owner || null : null, since: performance.now() };
        this.emit('begin', this.running);
      } else if (m.type === 'result' || m.type === 'error') {
        if (this.running && this.running.id === m.id) this.running = null;
        const p = this.pending.get(m.id);
        if (!p) return;
        this.pending.delete(m.id);
        if (m.type === 'result') p.resolve(m.json);
        else {
          const e = new Error(m.message);
          e.traceback = m.traceback;
          e.fn = p.fn;
          p.reject(e);
        }
      } else if (m.type === 'log') {
        this.emit('log', m);
        // 'smui:progress <what> <done> <total> [words]' lines from a long
        // calculation (Mediation's simulations, Fit All's distributions)
        // become a progress event, not console text. Words that are a number
        // (Fit Model's −2 log likelihood) are the line's own business.
        const pm = /^smui:progress\s+(\S+)\s+(\d+)\s+(\d+)(?:\s+(.*))?$/.exec(m.text || '');
        if (pm) {
          const words = (pm[4] || '').trim();
          this.emit('progress', { what: pm[1], done: +pm[2], total: +pm[3], text: words && !Number.isFinite(Number(words)) ? words : '', owner: this.running ? this.running.owner : null });
          return;
        }
        if (m.stream === 'stderr') console.warn('[python]', m.text); else console.log('[python]', m.text);
      }
    }

    _fail(text, traceback) {
      clearInterval(this.timer);
      this.timer = null;
      this.running = null;
      this.state = 'error';
      this.text = text;
      this.traceback = traceback;
      this.emit('status', this);
      for (const [, p] of this.pending) p.reject(new Error(text));
      this.pending.clear();
    }
  }

  SM.engine = new Engine();
  SM.engine.csvName = csvName;
}(typeof self !== 'undefined' ? self : this));
