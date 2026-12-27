/* ==========================================================================
   ENSDF DATABASES: THE RELEASES ON THE SITE, THE ONES OPENED, NNDC'S ARCHIVE

   Where a page that reads ENSDF gets its database from. The Chart of
   Nuclides (ensdf.html) and Radionuclide Decay Chains (rdc.html) both use
   it, so a release opened on one is offered on the other.

     releases()       the releases built into the site, newest first, from
                      ensdf/data/releases.js (ensdf/scripts/gen-ensdf.mjs)
     builtinSource()  one of them: its summary, and its per-mass details as
                      they are asked for
     archive()        every release in NNDC's archive, from
                      ensdf/data/nndc.js (ensdf/scripts/gen-ensdf-archive.mjs)
     read()           files a visitor opened -- a release zip as NNDC
                      publishes it, or ENSDF text -- read in a worker, never
                      uploaded, and kept in this browser (IndexedDB) so that
                      the menu can offer them again
     IDB              the databases kept in this browser

   NNDC's server sends no CORS header, so a page cannot fetch a release from
   the archive by itself: the visitor downloads it and opens it.

   Built-in data arrive as scripts calling KVOT_ENSDF_DATA(id, part, data),
   not as JSON: a page opened from the file system may load a script but not
   fetch a file. A file that does not come is asked for once more, and one
   that has not come within a minute and a half is given up, so that whoever
   waits for it is told.

   The details of an opened database stay in the worker, for the two last
   used. Of one that is there no longer -- the worker was lost, or others
   were opened since -- the files are read again when they are asked for. A
   reading can be stopped by an AbortSignal, and a worker that has not said
   anything for a minute and a half is taken as lost.

   One global, KVOT_ENSDF_SOURCES, besides that callback. Opening files needs
   ensdf-parse.js on the page as well, for where a worker cannot start.
   ========================================================================== */
(function () {
  'use strict';

  const DATA_DIR = './ensdf/data/';
  /* A Worker does not inherit the page's cache-busting: bump this stamp
     whenever ensdf-worker.js or the scripts it imports change. */
  const WORKER_URL = './ensdf/js/ensdf-worker.js?v=20261226a';
  const OPEN_URL = './ensdf/js/ensdf-open.js?v=20261226a';

  /* ---------------------------------------------------------------------
     Built-in data, delivered by <script>
     --------------------------------------------------------------------- */
  /* How long a file is waited for, how many times it is asked for, how long after a failure the next time is, and how
     long after one that has had no answer: a request that is lost on its way says nothing. */
  const LIMIT_MS = 90 * 1000;
  const TIMES = 2;
  const PAUSE_MS = 700;
  const SLOW_MS = 15 * 1000;

  /* The files on their way: 'id|part' -> {promise, resolve, reject, sent, out}. Whoever asks for one that is
     coming already waits for the same. */
  const waiting = new Map();
  window.KVOT_ENSDF_DATA = (id, part, payload) => {
    const k = `${id}|${part}`;
    const w = waiting.get(k);
    if (w) { waiting.delete(k); w.resolve(payload); }
  };

  /* The same file by an address the browser has not seen: it neither has a broken answer kept for it nor waits for the
     request that is out already. */
  const anew = (url) => (/^http/.test(location.protocol) ? `${url}${url.includes('?') ? '&' : '?'}again=${Date.now()}` : url);

  function send(k, w, url) {
    w.sent += 1;
    w.out += 1;
    const s = document.createElement('script');
    let timer = 0, slow = 0;
    const over = (message, stale) => {
      clearTimeout(timer);
      clearTimeout(slow);
      s.onload = s.onerror = null;
      s.remove();
      w.out -= 1;
      /* The data came, by this script or by another; or another is still on its way. */
      if (waiting.get(k) !== w || w.out > 0) return;
      if (w.sent < TIMES && navigator.onLine !== false) {
        setTimeout(() => { if (waiting.get(k) === w && !w.out) send(k, w, stale ? anew(url) : url); }, PAUSE_MS);
        return;
      }
      waiting.delete(k);
      w.reject(new Error(navigator.onLine === false ? `${message}: this device is not connected to the internet` : message));
    };
    s.src = url;
    s.async = true;
    /* A script that loaded but never called back is not the data file. */
    s.onload = () => over(`${url} did not contain the expected data`, true);
    s.onerror = () => over(`could not load ${url}`);
    timer = setTimeout(() => over(`${url} did not arrive in time`), LIMIT_MS);
    slow = setTimeout(() => { if (waiting.get(k) === w && w.sent < TIMES) send(k, w, anew(url)); }, SLOW_MS);
    document.head.appendChild(s);
  }

  /**
   * A file of the site's data.
   * @param {string} id - the release's id, or '*'
   * @param {string} part - which of its files
   * @param {string} url
   * @param {boolean} [again] - ask for it now even if it is on its way: the reader pressed Try again
   */
  function loadScriptData(id, part, url, again) {
    const k = `${id}|${part}`;
    let w = waiting.get(k);
    if (w && !again) return w.promise;
    if (!w) {
      w = { sent: 0, out: 0 };
      w.promise = new Promise((resolve, reject) => { w.resolve = resolve; w.reject = reject; });
      waiting.set(k, w);
    }
    send(k, w, w.out ? anew(url) : url);
    return w.promise;
  }

  /** The releases built into the site, newest first: [{id, label, source, nuclides, datasets, newest}]. */
  const releases = (again) => loadScriptData('*', 'releases', `${DATA_DIR}releases.js`, again);

  /** NNDC's archive: {page, base, releases: [{id, label, files, parts?, missing?}]}, newest first. */
  const archive = () => loadScriptData('*', 'nndc', `${DATA_DIR}nndc.js`);

  /** A release built into the site, as a database: {key, label, kind, summary, detail(a)}. */
  function builtinSource(rel, again) {
    return loadScriptData(rel.id, 'summary', `${DATA_DIR}${rel.id}/summary.js`, again).then((summary) => ({
      key: `b:${rel.id}`, label: rel.label, kind: 'builtin', summary,
      detail: (a) => loadScriptData(rel.id, `a${a}`, `${DATA_DIR}${rel.id}/a/${String(a).padStart(3, '0')}.js`).catch(() => null),
    }));
  }

  /* ---------------------------------------------------------------------
     Opened databases: worker, or the page itself where there is none
     --------------------------------------------------------------------- */
  let worker = null;      // {it: the Worker, spoke: it has answered something, silent: looks since it last did}
  let msgId = 0;
  let dbId = 0;
  const replies = new Map();
  /* The databases the worker holds the details of, the last used first: those of a whole release take a good deal of memory. */
  const MOST_HELD = 2;
  let held = [];

  /* What a question to a worker that is gone is answered with; `spoke`: whether that one had answered anything. */
  const gone = (spoke) => Object.assign(new Error('the worker is not there'), { gone: true, spoke: !!spoke });
  const stop = () => Object.assign(new Error('the reading was stopped'), { name: 'AbortError' });

  /* A worker that says nothing is looked at every few seconds while something waits for it: the looks are counted
     and not the time, which goes on while a computer sleeps. */
  const LOOK_MS = 5000;
  const SILENT_LOOKS = 18;
  let looking = 0;
  function look() {
    if (!replies.size || !worker) { clearInterval(looking); looking = 0; return; }
    worker.silent += 1;
    if (worker.silent >= SILENT_LOOKS) lost(worker.it);
  }

  /* One that could not start, was lost to want of memory, or answers no more: what waits for it is read another
     way, and the next question begins a new one. */
  function lost(it) {
    if (!worker || worker.it !== it) return;
    const { spoke } = worker;
    worker = null;
    held = [];
    it.terminate();
    const all = [...replies.values()];
    replies.clear();
    for (const r of all) r.reject(gone(spoke));
  }

  function getWorker() {
    if (worker) return worker.it;
    let it;
    /* Refused to a page opened from the file system. */
    try { it = new Worker(WORKER_URL); } catch (e) { return null; }
    const w = { it, spoke: false, silent: 0 };
    it.onmessage = (ev) => {
      const m = ev.data || {};
      w.spoke = true;
      w.silent = 0;
      const r = replies.get(m.id);
      if (!r) return;
      if (m.type === 'progress') { if (r.progress) r.progress(m); return; }
      replies.delete(m.id);
      if (m.type === 'error') r.reject(new Error(m.message));
      else if (m.type === 'unknown') r.reject(gone(true));
      else r.resolve(m);
    };
    /* A browser may tell of an error after the worker was let go. */
    it.onerror = (ev) => { ev.preventDefault(); lost(it); };
    worker = w;
    return it;
  }

  function ask(msg, progress, signal) {
    if (signal && signal.aborted) return Promise.reject(stop());
    const w = getWorker();
    if (!w) return Promise.reject(gone(false));
    const id = ++msgId;
    if (!replies.size) worker.silent = 0;
    if (!looking) looking = setInterval(look, LOOK_MS);
    return new Promise((resolve, reject) => {
      replies.set(id, { resolve, reject, progress });
      w.postMessage({ ...msg, id });
      if (!signal) return;
      signal.addEventListener('abort', () => {
        if (!replies.delete(id)) return;
        /* Read to its end already, it may be: then it is let go. */
        if (worker && worker.it === w) { w.postMessage({ type: 'stop', of: id }); w.postMessage({ type: 'close', db: msg.db }); }
        reject(stop());
      }, { once: true });
    });
  }

  /* A database used: the first of those held, and the last of more than are held let go. */
  function use(db) {
    held = [db, ...held.filter((x) => x !== db)];
    while (held.length > MOST_HELD) { const old = held.pop(); if (worker) worker.it.postMessage({ type: 'close', db: old }); }
  }

  /**
   * Files read into a database, in the worker when there is one.
   * @param {File[]} files
   * @param {function({done: number, total: number, name: string})} [progress]
   * @param {{signal?: AbortSignal, folder?: string}} [how] - what stops the
   *   reading (it is then rejected with an AbortError), and the name of the
   *   folder the files were in
   */
  async function openFiles(files, progress, how = {}) {
    const db = ++dbId;
    const { folder } = how;
    let here = null;      // the details, where the page itself had to read the files
    async function load(report, signal) {
      try {
        const m = await ask({ type: 'open', db, files, folder }, report, signal);
        use(db);
        return m.summary;
      } catch (e) {
        if (!e.gone) throw e;
        /* One that was at work and is no more had, as a rule, no memory left: the page itself would have none either. */
        if (e.spoke) throw new Error('the browser stopped the reading, which it does when memory runs out: close other pages and try again');
        await ensureInlineReader();
        const res = await window.KVOT_ENSDF_OPEN.readFiles(files, report, { folder, stopped: () => !!signal && signal.aborted });
        here = res.details;
        return res.summary;
      }
    }
    const summary = await load(progress, how.signal);
    let again = null;     // the files being read once more, for whoever asks meanwhile
    async function detail(a) {
      if (here) return here.get(a) || null;
      try {
        const m = await ask({ type: 'detail', db, a });
        use(db);
        return m.detail;
      } catch (e) {
        if (!e.gone) throw e;
      }
      if (!again) again = load().finally(() => { again = null; });
      await again;
      return here ? here.get(a) || null : (await ask({ type: 'detail', db, a })).detail;
    }
    return { summary, detail };
  }

  function ensureInlineReader() {
    if (window.KVOT_ENSDF_OPEN) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = OPEN_URL;
      s.onload = resolve;
      s.onerror = () => reject(new Error('could not load ensdf-open.js'));
      document.head.appendChild(s);
    });
  }

  /* ---------------------------------------------------------------------
     Remembered databases (IndexedDB)
     --------------------------------------------------------------------- */
  /* How long the browser's storage is waited for. One that does not answer (Safari's has been seen not to, just
     after it was started) is as one that is not there; if it comes later it is used from then on. */
  const IDB_LIMIT_MS = 10 * 1000;

  const IDB = {
    db: null,
    open() {
      if (this.db) return Promise.resolve(this.db);
      return new Promise((resolve, reject) => {
        let req;
        try { req = indexedDB.open('kvot-ensdf', 1); } catch (e) { reject(e); return; }
        const timer = setTimeout(() => reject(new Error('the browser’s storage does not answer')), IDB_LIMIT_MS);
        req.onupgradeneeded = () => req.result.createObjectStore('files', { keyPath: 'key' });
        req.onsuccess = () => {
          clearTimeout(timer);
          const db = req.result;
          /* Another tab may ask for it, or the browser take it away as the site's data are cleared: it is opened again when next needed. */
          db.onversionchange = () => { db.close(); this.db = null; };
          db.onclose = () => { this.db = null; };
          this.db = db;
          resolve(db);
        };
        req.onerror = () => { clearTimeout(timer); reject(req.error || new Error('IndexedDB unavailable')); };
      });
    },
    async tx(mode, fn) {
      let db = await this.open();
      let t;
      /* A connection the browser has closed says so only when it is used. */
      try { t = db.transaction('files', mode); } catch (e) { this.db = null; db = await this.open(); t = db.transaction('files', mode); }
      return new Promise((resolve, reject) => {
        const store = t.objectStore('files');
        const out = fn(store);
        t.oncomplete = () => resolve(out && out.result !== undefined ? out.result : out);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error || new Error('aborted'));
      });
    },
    /** Every database kept: [{key, label, names, size, opened, files, nuclides?, folder?}]. */
    async list() {
      const all = await this.tx('readonly', (s) => s.getAll());
      return all.map((r) => ({ ...r, files: (r.files || []).map((f) => (f instanceof Blob ? f : new File([f.bytes], f.name))) }));
    },
    async put(rec) {
      try {
        return await this.tx('readwrite', (s) => s.put(rec));
      } catch (e) {
        if (e && e.name === 'QuotaExceededError') throw e;
        /* Safari's private window keeps no files, but it keeps their bytes. */
        const files = await Promise.all(rec.files.map(async (f) => ({ name: f.name, bytes: await f.arrayBuffer() })));
        return this.tx('readwrite', (s) => s.put({ ...rec, files }));
      }
    },
    remove(key) { return this.tx('readwrite', (s) => s.delete(key)); },
  };

  /* Why a browser did not keep a database, in words. */
  const whyNotKept = (e) => (e && e.name === 'QuotaExceededError' ? 'it has no room left for it' : 'its settings, or a private window, do not let the page keep files');

  /**
   * Files a visitor opened, read into a database and kept in this browser
   * if it lets us.
   *
   * @param {File[]} files
   * @param {Object|null} rec - the record they were kept under, when they
   *   come back from IDB.list(); null for files just opened
   * @param {function} [progress] - called with {done, total}
   * @param {{signal?: AbortSignal, folder?: string}} [how] - as openFiles() takes it
   * @returns {Promise<{src: Object, key: string, rec: Object|null, stored: Array|null, why: string}>}
   *   src a database as builtinSource() gives one, its key 's:' + the
   *   record's key; for files just opened, rec the record made of them, and
   *   stored every database now kept -- or null where the browser would not
   *   keep this one, whose key is then 'o:' + key, and why says why not
   */
  async function read(files, rec, progress, how = {}) {
    const res = await openFiles(files, progress, { signal: how.signal, folder: rec ? rec.folder : how.folder });
    const r = res.summary.release;
    /* The dose page makes the same key of the same files (ensdf-make-worker.js there). */
    const key = rec ? rec.key : `${r.name}|${files.map((f) => `${f.name}:${f.size}`).join('|')}`;
    const src = { key: `s:${key}`, label: rec ? rec.label : r.label, kind: 'opened', summary: res.summary, detail: res.detail };
    let stored = null, why = '', made = null;
    if (!rec) {
      const size = files.reduce((t, f) => t + (f.size || 0), 0);
      made = { key, label: r.label, names: files.map((f) => f.name), size, opened: Date.now(), files, nuclides: r.nuclides, ...(how.folder ? { folder: how.folder } : {}) };
      try {
        await IDB.put(made);
        stored = await IDB.list();
      } catch (e) {
        stored = null;
        src.key = `o:${key}`;
        why = whyNotKept(e);
      }
    }
    return { src, key, rec: made, stored, why };
  }

  window.KVOT_ENSDF_SOURCES = { DATA_DIR, loadScriptData, releases, archive, builtinSource, openFiles, read, IDB };
})();
