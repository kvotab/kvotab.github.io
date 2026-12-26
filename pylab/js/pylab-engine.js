/* ==========================================================================
   PYLAB.HTML: THE ENGINE, FROM THE PAGE'S SIDE

   Starts the worker (pylab-worker.mjs) and turns its messages into
   promises and events:

       await PL.engine.run('x = 1:5', { silent })   -> { ok, ws, cwd, format }
       await PL.engine.call('complete', text, pos)  -> what worker_api returns
       await PL.engine.fs('read', { path })         -> text (or an ArrayBuffer)
       await PL.engine.session('load', { tab })     -> the workspace kept, put back
       await PL.engine.versions('of', { path })     -> what a file was before it was changed
       await PL.engine.disk('open', { root, handle })  -> a folder of the computer, here as root

   Events: 'status' (text while loading, how far it has come, 0 to 1, and
   whether the network is silent), 'slow' (loading has taken more than
   SLOW_AFTER seconds), 'waits' (the
   browser's storage does not answer, and the files are in it), 'home' (the
   files are there: fs and versions answer from then on), 'ready', 'fatal'
   (a text, and why: 'network', Python could not be fetched, and PL.engine
   .reached() tells whether it could be now; 'stopped', it ran and broke
   down; 'browser', this one cannot run it), 'cut' (it was
   stopped as the page was left, and is started again), 'restart', 'busy'
   (true or false), and the messages Python sends: 'out', 'figures',
   'input', 'request', 'dbg', 'dbgwait', 'cwd', 'files', 'edit', 'clc',
   'raise', 'web', and 'pool' (a parfor loop's progress on the parallel
   pool); 'stored' says whether the browser keeps the files, 'disk' how it
   is with a folder of the computer, and 'diskask' that a program has
   deleted many files of one.
   Runs are queued in the worker and done one at a time; calls and file
   operations are answered at once, also while a program runs (between its
   steps).
   ========================================================================== */
(function (root) {
  'use strict';
  const PL = root.PL || (root.PL = {});
  const { Emitter } = PL.util;

  const WORKER = './pylab/js/pylab-worker.mjs';
  const SLOW_AFTER = 90;

  function moduleWorkers() {
    let reads = false;
    try { new Worker('data:text/javascript,', { get type() { reads = true; return 'module'; } }).terminate(); } catch (e) { /* reads says it all */ }
    return reads;
  }

  class Engine extends Emitter {
    constructor() {
      super();
      this.state = 'off';
      this.worker = null;
      this.seq = 0;
      this.pending = new Map();
      this.runs = 0;
      this.order = [];           // the numbers of the runs asked for and not ended, the one under way first
      this.version = '';
      this.keeps = null;         // { tab, keep }: whether the workspace is kept, and under which name
      this.files = false;        // whether the files are there (before Python is, while it loads)
      this.twice = false;        // whether a start was tried once more by itself
      this.startedAt = 0;
      this.source = '';          // where Python is fetched from, known when it could not be
      this.beginning = new Map();  // in Safari: what the worker begins in the browser's storage, until that has answered, each
                                 // with the files that were not kept then
      this.cut = false;          // whether the worker was stopped as the page went,
      this.held = null;          // and those files, for the next one
    }

    start(version, again = false) {
      this.version = version || '';
      this.again = again;
      if (typeof WebAssembly !== 'object' || !moduleWorkers()) {
        this.state = 'error';
        this.emit('fatal', 'This browser cannot run the Python engine (it needs WebAssembly and module workers).', 'browser');
        return;
      }
      this.state = 'loading';
      this.files = false;
      this.startedAt = performance.now();
      const w = new Worker(`${WORKER}?v=${encodeURIComponent(this.version)}`, { type: 'module' });
      this.worker = w;
      this.beginning.clear();
      w.onmessage = (ev) => this._message(ev.data);
      w.onerror = (ev) => {
        ev.preventDefault();
        if (w === this.worker) this._failed(ev.message || 'the browser does not say why', this.state === 'ready' ? 'stopped' : 'network');
      };
      const base = new URL('./', location.href).href;
      const served = !!(navigator.serviceWorker && navigator.serviceWorker.controller);
      w.postMessage({ type: 'init', base, version: this.version, session: this.keeps, again, held: this.held, served });
      this._slowTimer = setInterval(() => {
        if (this.state !== 'loading') { clearInterval(this._slowTimer); return; }
        const s = (performance.now() - this.startedAt) / 1000;
        if (s > SLOW_AFTER) this.emit('slow', s);
      }, 5000);
    }

    /* This tab's name, which the workspace is kept under, and whether it is: known a moment after the start (the browser
       is asked who else has it), and told to the worker while Python loads. */
    named(keeps) {
      this.keeps = keeps;
      if (this.worker) this.worker.postMessage({ type: 'name', session: keeps });
    }

    /* It did not start, or it broke down while it ran: nobody waits any longer for an answer of its. */
    _failed(message, why) {
      if (this.state === 'error') return;
      const ran = this.state === 'ready';
      this.state = 'error';
      this._giveUp('Python has stopped');
      this.emit('fatal', message, why || (ran ? 'stopped' : ''));
    }

    _giveUp(text) {
      const waiting = [...this.pending.values()];
      this.pending.clear();
      this.runs = 0;
      this.order = [];
      this.emit('busy', false);
      for (const p of waiting) p.reject(new Error(text));
    }

    /* Whether what could not be fetched can be reached now: the site, and where Python is kept. */
    async reached() {
      const stop = new AbortController(), late = setTimeout(() => stop.abort(), 10000);
      const there = (at) => fetch(at, { method: 'HEAD', cache: 'no-store', signal: stop.signal }).then((r) => r.ok, () => false);
      try { return (await Promise.all([WORKER, this.source].filter(Boolean).map(there))).every(Boolean); } finally { clearTimeout(late); }
    }

    restart() {
      if (this.worker) this.worker.terminate();
      const ran = this.state === 'ready' || this.ran;
      this._giveUp('the engine was restarted');
      this.emit('restart', ran);
      this.start(this.version, true);
    }

    _message(m) {
      switch (m.type) {
        case 'status':
          this.emit('status', m.text, m.at, m.silent);
          break;
        case 'may':
          this.beginning.set(m.id, m.held);
          this.worker.postMessage({ type: 'may', id: m.id });
          break;
        case 'held':
          if (this.beginning.has(m.id)) this.beginning.set(m.id, m.held);
          break;
        case 'begun':
          this.beginning.delete(m.id);
          break;
        case 'waits':
          this.emit('waits');
          break;
        case 'home':
          this.files = true;
          if (m.persistent) this.held = null;
          this.emit('home', m);
          break;
        case 'ready':
          this.state = 'ready';
          this.ran = true;
          this.twice = false;
          this.emit('ready', m.info, m.versions);
          break;
        case 'fatal':
          // (what was kept of an earlier start may be at fault: it is gone now, and Python starts once more, without it)
          if (m.again && this.state === 'loading' && !this.twice) {
            this.twice = true;
            this.worker.terminate();
            this._giveUp('the engine was restarted');
            this.start(this.version, this.again);
          } else {
            this.source = m.from;
            this._failed(m.message, m.why);
          }
          break;
        case 'py':
          this.emit(m.msg.type, m.msg);
          break;
        case 'done':
          // a run ended
          this.runs = Math.max(0, this.runs - 1);
          this.order = this.order.filter((id) => id !== m.id);
          if (!this.runs) this.emit('busy', false);
          this._settle(m);
          break;
        case 'answer':
          // a call or a file operation
          this._settle(m);
          break;
        default:
          break;
      }
    }

    _settle(m) {
      const p = this.pending.get(m.id);
      this.pending.delete(m.id);
      if (p) { if (m.error) p.reject(new Error(m.error)); else p.resolve(m.result); }
    }

    _send(msg, transfer) {
      if (!this.worker) return Promise.reject(new Error('the engine is not running'));
      const id = ++this.seq;
      msg.id = id;
      return new Promise((resolve, reject) => {
        this.pending.set(id, { resolve, reject });
        this.worker.postMessage(msg, transfer || []);
      });
    }

    get busy() { return this.runs > 0; }

    /* The run under way, by its number (0: none): the same one, or another by now? */
    get underWay() { return this.order[0] || 0; }

    run(code, opts = {}) {
      this.runs += 1;
      if (this.runs === 1) this.emit('busy', true);
      const answer = this._send({ type: 'run', code, opts });
      if (this.worker) this.order.push(this.seq);
      return answer;
    }

    call(fn, ...args) {
      return this._send({ type: 'call', fn, args });
    }

    /* What the page does with the files; 'wrote' tells that it changed some. */
    fs(op, args = {}, transfer) {
      const done = this._send(Object.assign({ type: 'fs', op }, args), transfer);
      if (/^(write|remove|rename|mkdir)$/.test(op)) done.then(() => this.emit('wrote'), () => {});
      return done;
    }

    session(op, args = {}) {
      return this._send(Object.assign({ type: 'session', op }, args));
    }

    versions(op, args = {}) {
      return this._send(Object.assign({ type: 'versions', op }, args));
    }

    disk(op, args = {}) {
      return this._send(Object.assign({ type: 'disk', op }, args));
    }

    /* The addresses of all that the worker has fetched. */
    fetched() { return this._send({ type: 'fetched' }); }

    /* The files into the browser's storage now: the page may be about to go. */
    flush() {
      if (this.worker && this.files && this.state !== 'error') this.worker.postMessage({ type: 'flush' });
    }

    /* The same, and told when they are there. */
    kept() { return this._send({ type: 'flush' }).catch(() => {}); }

    /* The page may be about to go; goes (kept: the browser may keep it as it is, to come back to); and is shown again.
       Safari keeps the worker too, with what it is in the middle of: that is taken back there. What it has only just begun
       cannot be, and would keep every other page waiting for the files: the worker is stopped then, and Python started
       again when the page is shown (pylab-store.mjs says why), with the files as they were. */
    going() { if (this.worker) this.worker.postMessage({ type: 'going' }); }
    leave(kept) {
      this.cut = !!kept && this.beginning.size > 0;
      if (this.cut) { this.held = [...this.beginning.values()].pop() || this.held; this.worker.terminate(); }
      else if (this.worker) this.worker.postMessage({ type: 'leave', kept });
    }
    back() {
      if (this.cut) {
        this.cut = false;
        this.emit('cut', this.state === 'ready', this.held ? this.held.left : []);
        this.restart();
      } else if (this.worker) this.worker.postMessage({ type: 'back' });
    }

    /* The files that the start waits for are not waited for any longer. */
    withoutFiles() { if (this.worker && !this.files) this.worker.postMessage({ type: 'without' }); }

    interrupt() {
      if (this.worker) this.worker.postMessage({ type: 'interrupt' });
    }

    reply(id, value) {
      if (this.worker) this.worker.postMessage({ type: 'reply', id, value });
    }
  }

  PL.engine = new Engine();
})(window);
