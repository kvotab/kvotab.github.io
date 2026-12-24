/* ==========================================================================
   PYLAB.HTML: THE ENGINE, FROM THE PAGE'S SIDE

   Starts the worker (pylab-worker.mjs) and turns its messages into
   promises and events:

       await PL.engine.run('x = 1:5', { silent })   -> { ok, ws, cwd, format }
       await PL.engine.call('complete', text, pos)  -> what worker_api returns
       await PL.engine.fs('read', { path })         -> text (or an ArrayBuffer)
       await PL.engine.session('load', { tab })     -> the workspace kept, put back

   Events: 'status' (text while loading), 'slow' (loading has taken more
   than SLOW_AFTER seconds), 'ready', 'fatal', 'restart', 'busy' (true or
   false), and the messages Python sends: 'out', 'figures', 'input',
   'request', 'dbg', 'dbgwait', 'cwd', 'files', 'edit', 'clc', 'raise', 'web',
   and 'pool' (a parfor loop's progress on the parallel pool).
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
      this.version = '';
      this.keeps = null;         // { tab, keep }: whether the workspace is kept, and under which name
      this.startedAt = 0;
    }

    start(version, again = false) {
      this.version = version || '';
      if (typeof WebAssembly !== 'object' || !moduleWorkers()) {
        this.state = 'error';
        this.emit('fatal', 'This browser cannot run the Python engine (it needs WebAssembly and module workers).');
        return;
      }
      this.state = 'loading';
      this.startedAt = performance.now();
      const w = new Worker(`${WORKER}?v=${encodeURIComponent(this.version)}`, { type: 'module' });
      this.worker = w;
      w.onmessage = (ev) => this._message(ev.data);
      w.onerror = (ev) => {
        this.state = 'error';
        this.emit('fatal', `The Python engine failed to start: ${ev.message || 'unknown error'}`);
      };
      const base = new URL('./', location.href).href;
      w.postMessage({ type: 'init', base, version: this.version, session: this.keeps, again });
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

    restart() {
      if (this.worker) this.worker.terminate();
      for (const p of this.pending.values()) p.reject(new Error('the engine was restarted'));
      this.pending.clear();
      this.runs = 0;
      this.emit('busy', false);
      this.emit('restart');
      this.start(this.version, true);
    }

    _message(m) {
      switch (m.type) {
        case 'status':
          this.emit('status', m.text);
          break;
        case 'ready':
          this.state = 'ready';
          this.emit('ready', m.info, m.versions);
          break;
        case 'fatal':
          this.state = 'error';
          this.emit('fatal', m.message);
          break;
        case 'py':
          this.emit(m.msg.type, m.msg);
          break;
        case 'done':
          // a run ended
          this.runs = Math.max(0, this.runs - 1);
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

    run(code, opts = {}) {
      this.runs += 1;
      if (this.runs === 1) this.emit('busy', true);
      return this._send({ type: 'run', code, opts });
    }

    call(fn, ...args) {
      return this._send({ type: 'call', fn, args });
    }

    fs(op, args = {}, transfer) {
      return this._send(Object.assign({ type: 'fs', op }, args), transfer);
    }

    session(op, args = {}) {
      return this._send(Object.assign({ type: 'session', op }, args));
    }

    interrupt() {
      if (this.worker) this.worker.postMessage({ type: 'interrupt' });
    }

    reply(id, value) {
      if (this.worker) this.worker.postMessage({ type: 'reply', id, value });
    }
  }

  PL.engine = new Engine();
})(window);
