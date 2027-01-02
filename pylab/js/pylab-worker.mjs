/* ==========================================================================
   PYLAB.HTML: THE PYTHON ENGINE (a module worker)

   Pyodide with numpy and scipy, and the interpreter package
   (pylab/py/plab), which compiles the programs to Python and runs them.
   The user's files live in /home/user, kept in the browser's IndexedDB
   between visits, in step with the other tabs that are open; a folder of the
   computer that the person has opened is in step under /disk with what is on
   the computer's disk (both pylab-store.mjs). The workspace's variables are
   kept too, for each tab (see `keep`): a page loaded again has them back, a
   later visit is offered those of the last one, and those from before Python
   was restarted are offered then.

   Messages in (queued: one runs at a time):
     { type: 'init', base, version, again, held, served }
                                                  load everything, then 'ready' (again: after a
                                                  restart; held: files that the worker before
                                                  this one had not kept; served: the copy for
                                                  use without a network answers this page)
     { type: 'run', id, code, opts }              a command line (opts.silent)
   Messages in (answered at once, also while a program runs, between steps):
     { type: 'interrupt' }                        Ctrl+C
     { type: 'reply', id, value }                 an answer to 'input' or 'request'
     { type: 'call', id, fn, args }               a worker_api function that
                                                  returns JSON (complete, var_view,
                                                  lint, python_of, file_info, ...)
     { type: 'fs', id, op, ... }                  files: read, write, mkdir,
                                                  rename, remove, exists, all (paths)
     { type: 'session', id, op, ... }             the kept workspace: on (keep it, or
                                                  no longer), load (tab), drop (tab)
     { type: 'versions', id, op, ... }            what files were: of (path), deleted,
                                                  read (n), restore (n, path), clear, size
     { type: 'disk', id, op, root, ... }          a folder of the computer, here as root (/disk/name):
                                                  open (handle), close (force), look (soft: only where
                                                  the browser does not tell of changes by itself),
                                                  answer (yes: what a program deleted here is to go
                                                  there too), list
     { type: 'flush', id }                        the files into the browser, or onto the disk, now
                                                  (answered when they are there, with an id)
     { type: 'going' }                            the page may be about to go,
     { type: 'leave', kept }                      goes (kept: the browser may keep it as it is, to come back
     { type: 'back' }                             to), and is shown again
     { type: 'may', id }                          the page's answer to 'may'
     { type: 'without' }                          the files are not waited for any longer (see 'waits')
     { type: 'fetched', id }                      the addresses of all it has fetched
   Messages out:
     { type: 'status', text, at }                 while loading; at: how far it has come (0 to 1)
     { type: 'may', id, held }                    (Safari) something is to be begun in the browser's storage (held:
     { type: 'held', id, held }                   the files not kept yet, told again when they change);
     { type: 'begun', id }                        it has answered, or it was not begun
     { type: 'waits' }                            the browser's storage does not answer, and the files
                                                  are in it: the start waits
     { type: 'home', persistent, without }        the files are there (whether they are kept; without: the
                                                  person did not wait for them): 'fs' and
                                                  'versions' answer from here on, while the rest loads
     { type: 'ready', info, versions }
     { type: 'py', msg }                          from Python: out, figures, input,
                                                  request, dbg, dbgwait, cwd, files,
                                                  edit, clc, raise, web; and from here:
                                                  stored (whether the files are kept; writing: that
                                                  what was changed takes its time to be),
                                                  files (what came from another tab or program),
                                                  disk (root, state: writing, kept, closed, failed; why),
                                                  diskask (root, files: many deleted by a program)
     { type: 'done', id, result }                 a run ended
     { type: 'answer', id, result | error }       a call or fs answered
     { type: 'fatal', message, why }              why: 'network' (Python was not to be had),
                                                  'stopped' (it ran, and broke down)

   The same file runs the workers of the parallel pool (parfor), which this
   engine starts as workers of its own (init with role 'pool'): see `pool`.
   A pool worker takes { type: 'job' } (a loop's module, values and files),
   { type: 'chunk' } (a block of its passes) and { type: 'jobend' } (send
   the files the passes wrote), and answers jobready, chunkdone or chunkerr,
   and jobfiles; what its passes print goes up as { type: 'py' }.
   ========================================================================== */
const PYODIDE = 'https://cdn.jsdelivr.net/pyodide/v314.0.7/full/';
const HOME = '/home/user';
let py = null;
let api = null;
let queue = Promise.resolve();
let home = null;              // the files kept (HomeStore), or null where the browser keeps none
let filesHere = false;        // whether the files are there: before the interpreter is
let versions = null;
let stores = null;            // the module pylab-store.mjs
const disks = new Map();      // the folders of the computer that are open: where they are here -> DiskStore
let broken = false;           // Python has broken down: nothing more can be asked of it
let inPool = false;           // this is a worker of the parallel pool
let BASE = '';
let VERSION = '';

const post = (m, transfer) => self.postMessage(m, transfer || []);

// (the browser remembers 250 of the files fetched, and the interpreter alone has two hundred)
performance.setResourceTimingBufferSize(4000);

function lastLine(e) {
  const s = String((e && e.message) || e);
  const lines = s.trim().split('\n').filter((l) => l.trim());
  return lines[lines.length - 1] || s;
}

/* ---- how far the loading has come -------------------------------------------------------------
   What is fetched is counted as it comes, whatever it is for (Python, its packages and the interpreter, side by side),
   and is nine tenths of the way: the page shows it as a bar. */
const ALL = 37.3e6;           // bytes: Python 13.6, NumPy and SciPy 17, the interpreter 6.7 million
const WASM = 9.6e6;           // ... Python's WebAssembly alone
const way = {
  at: 0,
  text: '',
  bytes: 0,
  told: 0,
  done: false,

  /* What is waited for now, and how far on the way that is at least. */
  step(text, at) {
    this.text = text;
    this.at = Math.max(this.at, at);
    this.tell(true);
  },

  add(n) {
    this.bytes += n;
    this.at = Math.max(this.at, 0.9 * Math.min(1, this.bytes / ALL));
    this.tell(false);
  },

  tell(now) {
    const t = performance.now();
    if (!now && t - this.told < 120) return;
    this.told = t;
    if (!this.done) post({ type: 'status', text: this.text, at: this.at, silent: line.silent });
  },
};

const plainFetch = self.fetch.bind(self);

/* ---- a connection gone silent -------------------------------------------------------------------
   What was asked for does not come, and the browser says so after many minutes, or never. So the waits for the network are
   watched: when nothing has come for QUIET seconds, of any file, all that is waited for is asked for again, which is also
   what makes the browser see that its connection is gone and make another (Chrome in ten seconds more, Firefox after a
   minute). The seconds are counted by a worker that was free to hear something: not while Python is busy, not asleep. */
const QUIET = 20, TRIES = 6;
let served = false;           // whether the copy for use without a network answers this page (pylab-sw.js)
class Silent extends Error {}
const line = {
  out: new Set(),       // what ends each of the waits
  quiet: 0,
  clock: 0,
  silent: false,

  /* What `get` gives, or Silent when it was not waited for any longer. */
  async wait(stop, get) {
    let end;
    const ended = new Promise((_, no) => { end = () => { no(new Silent('the connection went silent')); stop.abort(); }; });
    this.out.add(end);
    if (!this.clock) this.clock = setInterval(() => this.tick(), 1000);
    try {
      const got = await Promise.race([get(), ended]);
      this.quiet = 0;
      return got;
    } finally {
      this.out.delete(end);
      if (!this.out.size) { clearInterval(this.clock); this.clock = this.quiet = 0; }
    }
  },

  /* Something new has come (not what the browser had kept of a file that was on its way). */
  heard() {
    if (!this.silent) return;
    this.silent = false;
    way.tell(true);
  },

  tick() {
    this.quiet += 1;
    if (this.quiet < QUIET) return;
    this.quiet = 0;
    this.silent = true;
    way.tell(true);
    for (const end of [...this.out]) end();
  },
};

/* fetch for the files that PyLAB is made of (each address is always the same file): the bytes are counted as they are read,
   and a file whose connection breaks or goes silent is asked for again and goes on where it was. It could not be fetched
   when TRIES in a row have brought nothing new of it, or two where the answer is no at once (a blocker, no network, a server
   in trouble). */
async function watchedFetch(input, init = {}) {
  // (Python's WebAssembly, once it is kept here: the network has no part in it, and of an answer of its own the browser also
  // keeps what it has compiled. In Chrome a start takes a quarter less of the processor's time then.)
  if (served && String(input).endsWith('.wasm')) {
    const own = await caches.match(String(input)).then((copy) => (copy ? plainFetch(input, init) : null)).catch(() => null);
    if (own && own.ok) { way.add(WASM); return own; }
  }
  // (a package's sum is looked at here: of a file that the browser is to check it hands on nothing before it has the whole,
  // so that silence cannot be told from a slow connection. Only a page that came by plain http has to leave it to that.)
  const sum = /^sha256-/.test(init.integrity || '') && self.crypto && crypto.subtle ? init.integrity : '';
  if (init.integrity && !sum) {
    const res = await plainFetch(input, init);
    way.add(Number(res.headers.get('content-length')) || 0);
    return res;
  }
  const how = { ...init, integrity: '' };
  let had = 0, fails = 0, most = 2;

  // (a silent connection breaks when the browser finds out: that error is no answer to what was asked)
  const again = async (e) => {
    if (e instanceof Silent || had) most = TRIES;
    fails += 1;
    if (fails >= most || navigator.onLine === false) throw e;
    if (!(e instanceof Silent)) await new Promise((resolve) => { setTimeout(resolve, 1000 * Math.min(fails, 4)); });
  };
  const ask = async () => {
    for (;;) {
      const stop = new AbortController();
      try {
        const res = await line.wait(stop, () => plainFetch(input, { ...how, signal: stop.signal }));
        if (res.status >= 500 || res.status === 429) throw new TypeError(`HTTP ${res.status}`);
        if (!had) line.heard();
        return { res, stop, from: res.ok && res.body ? res.body.getReader() : null, skip: had };
      } catch (e) { await again(e); }
    }
  };
  let now = await ask();
  const { res } = now;
  if (!now.from) return res;

  // the next part of the file, null at its end; what had come before it was asked for again is passed over
  const part = async () => {
    for (;;) {
      try {
        const { done, value } = await line.wait(now.stop, () => now.from.read());
        if (done && now.skip) throw new TypeError('the file ended too early');
        if (done) return null;
        const n = Math.min(now.skip, value.byteLength);
        now.skip -= n;
        if (n === value.byteLength) continue;
        had += value.byteLength - n;
        fails = 0;
        line.heard();
        way.add(value.byteLength - n);
        return n ? value.subarray(n) : value;
      } catch (e) {
        await again(e);
        now = await ask();
        if (!now.from) throw new TypeError(`HTTP ${now.res.status}`);
      }
    }
  };
  const as = { status: res.status, statusText: res.statusText, headers: res.headers };
  if (!sum) {
    return new Response(new ReadableStream({
      async pull(to) { const p = await part(); if (p) to.enqueue(p); else to.close(); },
      cancel() { now.stop.abort(); },
    }), as);
  }
  const parts = [];
  for (let p = await part(); p; p = await part()) parts.push(p);
  const whole = new Uint8Array(had);
  let at = 0;
  for (const p of parts) { whole.set(p, at); at += p.byteLength; }
  const is = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', whole))));
  if (is === sum.slice('sha256-'.length)) return new Response(whole, as);
  if (init.cache === 'reload' || !self.caches) throw new TypeError('what came is not the file asked for');
  // (a copy kept in this browser may be at fault, and would be at every start: it goes, and the server's is asked for)
  for (const k of await caches.keys()) await (await caches.open(k)).delete(input);
  return watchedFetch(input, { ...init, cache: 'reload' });
}
/* Once it has loaded: what Python fetches later of its own packages is watched too, and nothing that a program asks for. */
const laterFetch = (input, init) => (String((input && (input.href || input.url)) || input).startsWith(PYODIDE) ? watchedFetch : plainFetch)(input, init);

/* The home folder goes back to IndexedDB a moment after it changes, a folder of the computer's to its disk. */
function scheduleSync(ms = 300) {
  if (asking.size) holdAgain();
  if (home) home.soon(ms);
  for (const s of disks.values()) s.soon(ms);
}

/* What waits for its moment to be kept is kept now: the page may be about to go. */
function keepAll() {
  scheduleSync(0);
  keep.now();
}

const storeModule = () => (stores || (stores = import(`./pylab-store.mjs${new URL(import.meta.url).search}`).then((s) => { if (s.WEBKIT && !inPool) s.askFirst(mayBegin); return s; })));

/* In Safari the page is asked before anything is begun in the browser's storage, and told once that has answered: why, is
   in pylab-store.mjs. Until then it holds what is not kept yet of the files, and is told when that changes: should it stop
   this worker, the next one gets it. (Not for a worker of the pool, which only reads, once.) */
const asking = new Map();
let asked = 0, telling = 0, took = 0;
function mayBegin() {
  asked += 1;
  return new Promise((resolve) => { asking.set(asked, resolve); tellHeld('may', asked); });
}
function tellHeld(type, id) {
  const t0 = performance.now();
  let held = null;
  try { held = home && home.unkept(); } catch (e) { /* Python has broken down */ }
  post({ type, id, held }, held ? held.put.filter((e) => e.contents).map((e) => e.contents.buffer) : []);
  took = performance.now() - t0;
}
/* (many large files may come while the storage has not answered: a tenth of the time goes to telling of them) */
function holdAgain() {
  if (!telling) telling = setTimeout(() => { telling = 0; if (asking.size) tellHeld('held', [...asking.keys()].pop()); }, 10 * took);
}

/* What the worker keeps for itself: databases of the browser's, each with these stores. */
const bases = new Map();
async function baseOf(name, places) {
  const { Base } = await storeModule();
  if (!bases.has(name)) bases.set(name, new Base(name, 1, (db) => { for (const s of places) db.createObjectStore(s); }));
  return bases.get(name);
}

/* The files kept in the browser (pylab-store.mjs), in step with the tabs beside this one. When the browser's storage does
   not answer, the page says so and the start waits: until it does, or until the person would rather begin without them
   (withoutFiles), with a folder that lasts as long as the page. held: what the worker before this one was stopped with. */
let withoutFiles = () => {};
class Without extends Error {}
async function openHome(held) {
  const { HomeStore, Versions } = await storeModule();
  versions = new Versions();
  let ok = true, writing = false, why = '';
  const store = new HomeStore({
    FS: py.FS, root: HOME, versions,
    onChange: ({ got, gone, clashes }) => {
      if (api) api.files_changed();
      post({ type: 'py', msg: { type: 'files', got, gone, clashes } });
    },
    // (told when it changes: a browser without room would say so at every command)
    onState: (state, err) => {
      const was = [ok, writing].join();
      writing = state === 'writing';
      if (!writing) { ok = state === 'kept'; why = ok ? '' : { QuotaExceededError: 'room', NoAnswer: 'answer' }[err && err.name] || lastLine(err); }
      if ([ok, writing].join() !== was) post({ type: 'py', msg: { type: 'stored', ok, why, writing } });
    },
  });
  const no = new Promise((resolve, reject) => { withoutFiles = () => { store.close(); reject(new Without()); }; });
  no.catch(() => {});
  try { await Promise.race([store.load(() => post({ type: 'waits' })), no]); } finally { withoutFiles = () => {}; }
  home = store;
  if (held) home.adopt(held);
}

/* ---- folders of the computer ----------------------------------------------------------------
   The page has asked the person for them, and hands each over as the browser's handle; here it is a DiskStore
   (pylab-store.mjs) under /disk. What is changed here is written there a moment after, or before the page is told that it
   is done (settle, in fsOp: a file saved in the Editor is on the disk). */
const DISK = '/disk';
const diskOf = (p) => { for (const [root, s] of disks) if (p === root || p.startsWith(`${root}/`)) return s; return null; };
const isAway = (p) => p.startsWith(`${DISK}/`) && !diskOf(p);         // of a folder that is not open

function removeTree(p) {
  const FS = py.FS;
  const st = FS.lstat(p);
  if (FS.isDir(st.mode)) {
    for (const n of FS.readdir(p)) if (n !== '.' && n !== '..') removeTree(`${p}/${n}`);
    FS.rmdir(p);
  } else FS.unlink(p);
}

async function openDisk(root, handle) {
  const { DiskStore, because } = await storeModule();
  if (py.FS.analyzePath(root).exists) removeTree(root);
  let was = 'kept', wait = 0;
  const store = new DiskStore({
    FS: py.FS, root, handle, versions,
    onChange: ({ got, gone, clashes, refused }) => {
      if (api && !broken && (got.length || gone.length)) api.files_changed();
      post({ type: 'py', msg: { type: 'files', disk: root, got, gone, clashes, refused } });
    },
    // (told when it changes, and when more waits to be written)
    onState: (state, err) => {
      const unsent = err ? store.unsent().length : 0;
      if (state !== was || unsent !== wait) post({ type: 'py', msg: { type: 'disk', root, state, why: err ? because(err) : '', unsent } });
      was = state;
      wait = unsent;
    },
    onAsk: (files) => post({ type: 'py', msg: { type: 'diskask', root, files } }),
  });
  try {
    const n = await store.load();
    disks.set(root, store);
    if (api && !broken) api.files_changed();
    return n;
  } catch (e) {
    store.close();
    try { removeTree(root); } catch (x) { /* it was not made */ }
    throw new Error(because(e));
  }
}

/* Closed: what is not on the disk yet goes there first; when some of it cannot, it stays open, and those files are the
   answer (force: closed all the same). */
async function closeDisk(root, force) {
  const s = disks.get(root);
  if (!s) return { left: [] };
  await s.settle().catch(() => {});
  const left = s.unsent();
  if (left.length && !force) return { left };
  s.close();
  disks.delete(root);
  try { removeTree(root); } catch (e) { /* a program did */ }
  if (api && !broken) api.files_changed();
  return { left: [] };
}

async function diskOp(msg) {
  const s = disks.get(msg.root);
  try {
    let result = true;
    if (msg.op === 'open') result = s ? { ...s.usage(0), already: true } : await openDisk(msg.root, msg.handle);
    else if (msg.op === 'close') result = await closeDisk(msg.root, msg.force);
    else if (msg.op === 'look') await Promise.all([...disks.values()].filter((x) => (!msg.root || x === s) && !(msg.soft && x.watch)).map((x) => x.look().catch(() => {})));
    else if (msg.op === 'due') { for (const x of disks.values()) if (!x.watch) x.stale = true; }
    else if (msg.op === 'answer') { if (s) await s.answer(msg.yes); }
    else if (msg.op === 'list') result = [...disks].map(([root, x]) => ({ root, ...x.usage(0), unsent: x.unsent().length }));
    else throw new Error(`unknown operation ${msg.op}`);
    post({ type: 'answer', id: msg.id, result });
  } catch (e) {
    const { because } = await storeModule();
    post({ type: 'answer', id: msg.id, error: because(e) });
  }
}

/* What another program has just saved is here before a program that reads it runs: a look at a disk that is due or under
   way is waited for, but not for long. When it takes longer, that is said: the program may have the files as they were. */
async function lookedAt() {
  const left = new Map([...disks].filter(([, s]) => s.unseen));
  if (!left.size) return;
  const all = Promise.all([...left].map(([root, s]) => s.looked().then(() => left.delete(root))));
  await Promise.race([all, new Promise((resolve) => { setTimeout(resolve, 1500); })]);
  // (that a disk cannot be reached is told already)
  for (const [root, s] of left) if (s.state !== 'closed' && s.state !== 'failed') post({ type: 'py', msg: { type: 'out', kind: 'warn', text: `Warning: the folder ${root.slice(root.lastIndexOf('/') + 1)} is still being looked through. If another program has just changed a file in it, run this again in a moment.\n` } });
}

/* ---- the workspace kept --------------------------------------------------------------------
   A moment after a command or a change ends, the variables of the base workspace are packed
   (desk.py) and put into an IndexedDB of their own under the tab's name: what they are, { t,
   names, count }, in one store and the packed bytes in another. Not in the home folder, where a
   program or an unpacked ZIP file could put another in its place: what is packed is unpacked as
   Python's own objects. Kept for the last three tabs, for 30 days. When Python is restarted, what
   the tab had is put aside under another name (aside): the first command after that is kept too,
   and the page offers what was there before, until it is loaded again with something made since. */
const keep = {
  LIMIT: 64 * 1024 * 1024,
  on: false,
  tab: '',
  timer: 0,
  took: 0,
  had: false,           // whether something is kept under this tab's name
  came: new Map(),      // of each kept workspace asked for: the variables that have come back

  /* One transaction, and the answer to the last that it asks. */
  async store(mode, fn) {
    const b = await baseOf('pylab-workspace', ['tabs', 'data']);
    return b.ask(['tabs', 'data'], mode, (t) => fn(t.objectStore('tabs'), t.objectStore('data')));
  },

  aside: (tab) => `${tab}.before`,

  /* What the tab had put aside, in place of what was put there at the restart before; when it had nothing, that stays. */
  async putAside(tab) {
    const what = await this.store('readonly', (s) => s.get(tab));
    const data = await this.store('readonly', (s, d) => d.get(tab));
    if (what && data) await this.store('readwrite', (s, d) => { d.put(data, this.aside(tab)); d.delete(tab); s.put(what, this.aside(tab)); return s.delete(tab); });
  },

  /* What is kept: this tab's own (own), what it had before Python was restarted (before), and the latest of another tab
     (last), told without their variables. */
  async peek(tab, again) {
    const out = { own: null, before: null, last: null };
    const mine = [tab, this.aside(tab)];
    try {
      if (again) await this.putAside(tab);
      const keys = await this.store('readonly', (s) => s.getAllKeys());
      const all = [];
      for (const k of keys) { const r = await this.store('readonly', (s) => s.get(k)); if (r) all.push({ tab: k, t: r.t, names: r.names, count: r.count }); }
      all.sort((a, b) => b.t - a.t);
      const old = all.filter((r, i) => !mine.includes(r.tab) && (i >= 3 || Date.now() - r.t > 30 * 864e5));
      for (const r of old) await this.drop(r.tab);
      [out.own, out.before] = mine.map((name) => all.find((r) => r.tab === name) || null);
      if (out.own && out.before) { await this.drop(out.before.tab); out.before = null; }       // (the page loaded again has what was made since)
      out.last = all.find((r) => !mine.includes(r.tab) && !old.includes(r)) || null;
      this.had = !!out.own;
    } catch (e) { /* no IndexedDB: nothing is kept */ }
    return out;
  },

  soon() {
    if (!this.on || !this.tab) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.save(), Math.max(900, this.took * 15));
  },

  /* When it waits for its moment, now. */
  now() { if (this.timer) this.save(); },

  /* True when it is kept. */
  async save() {
    clearTimeout(this.timer);
    this.timer = 0;
    if (!this.on || !this.tab) return false;
    if (running) { this.soon(); return false; }       // (it is asked again when the program has ended)
    const t0 = performance.now();
    let data = null;
    let what = null;
    try {
      const p = api.session_dump(this.LIMIT);
      if (p) { data = p.toJs().slice().buffer; p.destroy(); what = JSON.parse(api.session_names()); }
      if (data) { await this.store('readwrite', (s, d) => { d.put(data, this.tab); return s.put({ t: Date.now(), names: what.names, count: what.count }, this.tab); }); this.had = true; }
      else if (this.had) { await this.drop(this.tab); this.had = false; }
    } catch (e) { data = null; /* the browser's room is used up, or it keeps nothing: the workspace is as it always was, of this page */ }
    this.took = performance.now() - t0;
    return !!data;
  },

  drop(tab) { return this.store('readwrite', (s, d) => { d.delete(tab); return s.delete(tab); }).catch(() => {}); },

  /* A kept workspace put back: what came (got), what could not (lost) or was not kept (left), the names that have
     another value by now, which they keep (used), and whether some came at an earlier time (again). Put aside and back
     whole, it is the tab's own again: asked for once more, it says so as long as they are there. */
  async load(tab) {
    const what = await this.store('readonly', (s) => s.get(tab));
    const data = await this.store('readonly', (s, d) => d.get(tab));
    const came = this.came.get(tab) || [];
    if (!what || !data) {
      const now = JSON.parse(api.session_names()).names;
      return came.length && came.every((n) => now.includes(n)) ? { got: [], lost: [], left: [], used: [], again: true } : null;
    }
    const r = JSON.parse(await api.session_load(new Uint8Array(data)));
    r.again = came.length > 0;
    r.used = what.names.filter((n) => ![r.got, r.lost, r.left, came].some((list) => list.includes(n)));
    this.came.set(tab, [...came, ...r.got]);
    if (tab === this.aside(this.tab) && !r.used.length && await this.save()) await this.drop(tab); else this.soon();
    return r;
  },

  /* The tab's name, and whether the workspace is kept: it comes in a message of its own, a moment after the start. */
  name(session) {
    this.on = !!session.keep;
    this.tab = session.tab || '';
    this.told();
  },
};
keep.named = new Promise((resolve) => { keep.told = resolve; });
let running = 0;

/* ---- the interpreter, compiled ----------------------------------------------------------------
   Python compiles a module when it first loads it, and for the interpreter and the parts of NumPy and SciPy it uses that
   is some seconds at every start. What it made of them is kept in the browser instead, in an IndexedDB of its own, and laid
   where Python looks for it. Each file holds the hash of the text it was made of, and Python takes it for that very text
   only (PEP 552): a module that has changed is compiled anew, and kept then. When a start fails with them in place, they go,
   and the page starts Python once more. */
const compiled = {
  PLACE: '/home/pyodide/compiled',       // (not beside the modules: a person's own are in the home folder)
  hashes: {},          // of each file kept: the hash of its text
  modules: 0,
  timer: 0,
  laid: false,         // whether Python has any of them at this start

  async store(mode, fn, how) {
    const b = await baseOf('pylab-compiled', ['files']);
    return b.ask('files', mode, (t) => fn(t.objectStore('files')), how);
  },

  /* All that is kept for this Python: { path: bytes }; what was made by another one goes. (The start does not wait long for
     it: Python can do without.) */
  async load() {
    const soon = { seconds: 8 };
    try {
      const [paths, files] = await Promise.all([this.store('readonly', (s) => s.getAllKeys(), soon), this.store('readonly', (s) => s.getAll(), soon)]);
      if (paths.length && files[paths.indexOf('made by')] !== PYODIDE) { await this.clear(); return new Map(); }
      return new Map(paths.map((p, i) => [p, files[i]]).filter(([p]) => p !== 'made by'));
    } catch (e) { return new Map(); }
  },

  lay(files) {
    const hex = (b) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
    for (const [path, bytes] of files) {
      try {
        py.FS.mkdirTree(path.slice(0, path.lastIndexOf('/')));
        py.FS.writeFile(path, bytes);
        this.hashes[path] = hex(bytes.subarray(8, 16));
        this.laid = true;
      } catch (e) { /* compiled anew then */ }
    }
    py.runPython(`import sys\nsys.dont_write_bytecode = False\nsys.pycache_prefix = '${this.PLACE}'`);
  },

  /* After a start, and after a program that loaded more: what is new goes in, once nothing has run for a while. */
  soon(ms = 4000) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.keep(), ms);
  },

  async keep() {
    if (broken || !api) return;
    if (running) { this.soon(); return; }
    const n = py.runPython('len(sys.modules)');
    if (n === this.modules) return;
    this.modules = n;
    try {
      const p = api.compiled_modules(JSON.stringify(this.hashes));
      const made = p.toJs();       // [path, hash, bytes] of each
      p.destroy();
      if (!made.length) return;
      await this.store('readwrite', (s) => { s.put(PYODIDE, 'made by'); for (const [path, , bytes] of made) s.put(bytes.slice(), path); return null; });
      for (const [path, hash] of made) this.hashes[path] = hash;
    } catch (e) { /* no room for it, or no IndexedDB: Python compiles at every start */ }
  },

  async clear() {
    this.hashes = {};
    try { await this.store('readwrite', (s) => s.clear()); } catch (e) { /* nothing is kept */ }
  },
};

/* What could not be fetched, told apart from what went wrong: the page then says what to do about it. */
class NoNetwork extends Error {}
const reach = async (what, get) => {
  try { return await get(); } catch (e) { throw new NoNetwork(`${what} could not be fetched (${lastLine(e)})`); }
};

/* The interpreter's files, from this site: { manifest, files: [name, text] of each }. */
async function interpreter(url) {
  const manifest = await (await fetch(url('manifest.json'), { cache: 'no-cache' })).json();
  const missing = [];
  const files = await Promise.all(manifest.files.map(async (f) => {
    const r = await fetch(url(f), { cache: 'no-cache' });
    if (!r.ok) missing.push(`${f} (HTTP ${r.status})`);
    return [f, r.ok ? await r.text() : ''];
  }));
  return { manifest, files, missing };
}

async function boot(base, version, role, index, again, held) {
  BASE = base;
  VERSION = version;
  inPool = role === 'pool';
  const url = (f) => `${base}pylab/py/plab/${f}?v=${encodeURIComponent(version)}`;
  self.fetch = watchedFetch;
  way.step('Loading Python…', 0.02);
  // (what does not wait for another part comes beside it)
  const source = reach('The interpreter', () => interpreter(url));
  source.catch(() => {});
  const known = compiled.load();
  // (a script that is imported cannot be asked for again: it is fetched first, and the import has it from the browser's cache)
  const script = async (f) => { await (await watchedFetch(PYODIDE + f)).arrayBuffer(); return import(PYODIDE + f); };
  const main = script('pyodide.asm.mjs').then((m) => m.default);
  main.catch(() => {});
  const { loadPyodide } = await reach('Python', () => script('pyodide.mjs'));
  py = await reach('Python', () => loadPyodide({ indexURL: PYODIDE, createPyodideModule: main }));
  // (in the middle of a program nobody waits where it happens: its promise would never be answered)
  if (py._api) py._api.on_fatal = (e) => broke(e);

  // the user's folder, kept in IndexedDB: there as soon as Python has a file system, while its packages still load
  let fresh = false;
  let marker = '';
  let without = false;
  if (role !== 'pool') {
    py.FS.mkdirTree(HOME);
    await reach('PyLAB', storeModule);
    try { await openHome(held); } catch (e) {
      home = null;
      without = e instanceof Without;
      if (!without) post({ type: 'py', msg: { type: 'out', kind: 'warn', text: 'Warning: this browser does not keep files between visits here (no IndexedDB); they last until the tab closes.\n' } });
    }
    try { marker = py.FS.readFile(`${HOME}/.pylab`, { encoding: 'utf8' }); } catch (e) { fresh = true; }
    filesHere = true;
    post({ type: 'home', persistent: !!home, without });
  }

  way.step('Loading NumPy and SciPy…', 0.35);
  const lacks = [];
  await reach('NumPy and SciPy', () => py.loadPackage(['numpy', 'scipy'], { messageCallback: () => {}, errorCallback: (text) => lacks.push(text) }));
  if (!['numpy', 'scipy'].every((n) => n in py.loadedPackages)) throw new NoNetwork(`NumPy and SciPy could not be fetched (${lacks.join(' ').trim().slice(0, 300) || 'no answer'})`);
  way.step('Loading the interpreter…', 0.8);
  const { manifest, files, missing } = await source;
  if (missing.length) throw new Error(`the interpreter did not load: pylab/py/plab/${missing.join(', ')}`);
  py.FS.mkdirTree('/home/pyodide/plab/builtins');
  for (const [f, text] of files) py.FS.writeFile(`/home/pyodide/plab/${f}`, text);
  compiled.lay(await known);
  py.runPython("import sys\nif '/home/pyodide' not in sys.path: sys.path.insert(0, '/home/pyodide')");
  // (Safari's engine goes wrong in SciPy's distributions at first)
  if ((await storeModule()).WEBKIT) py.runPython('import plab.webkit');

  if (role === 'pool') {
    // a worker of the parallel pool: no folder of its own to keep; the files come with each loop
    py.FS.mkdirTree(HOME);
    api = py.pyimport('plab.worker_api');
    api.pool_setup((t) => post({ type: 'py', msg: JSON.parse(t) }), HOME, index);
    self.fetch = laterFetch;
    way.done = true;
    post({ type: 'ready' });
    return;
  }
  py.registerJsModule('plabpool', {
    unavailable: () => pool.unavailable(),
    cores: () => pool.cores(),
    size: () => pool.size(),
    start: (n) => pool.start(n),
    stop: () => pool.stop(),
    run: (meta, ins, files, remove, use) => pool.run(meta, ins, files, remove, use),
  });

  // the examples: all of them in a new home folder; in one made before, those
  // added since, once each (never over a file there, never again once deleted)
  const had = new Set(marker.split('\n').filter((l) => l.startsWith('example ')).map((l) => l.slice(8)));
  const toWrite = (manifest.examples || []).filter((f) => !had.has(f));
  if (toWrite.length) {
    way.step('Writing the examples…', 0.91);
    py.FS.mkdirTree(`${HOME}/examples`);
    await Promise.all(toWrite.map(async (f) => {
      const path = `${HOME}/examples/${f}`;
      let there = true;
      try { py.FS.stat(path); } catch (e) { there = false; }
      if (there) return;
      const r = await fetch(url(`examples/${f}`), { cache: 'no-cache' });
      if (r.ok) py.FS.writeFile(path, await r.text());
    }));
    py.FS.writeFile(`${HOME}/.pylab`, `${marker || `examples written ${new Date().toISOString()}\n`}${toWrite.map((f) => `example ${f}\n`).join('')}`);
    scheduleSync();
  }
  way.step('Starting…', 0.92);
  api = py.pyimport('plab.worker_api');
  const info = JSON.parse(api.setup((s) => post({ type: 'py', msg: JSON.parse(s) }), HOME));
  const versions = JSON.parse(py.runPython(
    "import json, sys, numpy, scipy\njson.dumps({'python': sys.version.split()[0], 'numpy': numpy.__version__, 'scipy': scipy.__version__})"));
  versions.pyodide = '314.0.7';
  info.persistent = !!home;
  info.without = without;
  info.fresh = fresh;
  // (Python has taken seconds to load: the name is here, or the browser does not give one)
  await Promise.race([keep.named, new Promise((resolve) => { setTimeout(resolve, 1500); })]);
  info.kept = keep.on ? await keep.peek(keep.tab, again) : null;
  self.fetch = laterFetch;
  way.done = true;
  post({ type: 'ready', info, versions });
  compiled.soon();
  warm(['scipy.linalg', 'scipy.special', 'scipy.sparse']);
}

/* What most programs ask for first is loaded in a moment when nothing runs. */
function warm(parts) {
  setTimeout(() => {
    if (broken || !parts.length) return;
    if (!running) {
      try { py.runPython(`import importlib\nimportlib.import_module('${parts.shift()}')`); } catch (e) { return; }
    }
    warm(parts);
  }, 900);
}

/* Python broken down (its memory gone past, a library that ran wild): it answers nothing after that, and the page offers
   to start it again. */
const FATAL = /fatal|memory access out of bounds|table index is out of bounds|unreachable|null function|function signature mismatch|indirect call|Maximum call stack/i;
function brokeDown(e) {
  if (broken) return true;
  if (!py || !(FATAL.test(String((e && e.message) || e)) || (e && e.pyodide_fatal_error))) return false;
  let alive = false;
  try { alive = py.runPython('1 + 1') === 2; } catch (x) { /* it is so */ }
  if (!alive) broke(e);
  return !alive;
}
function broke(e) {
  if (broken) return;
  broken = true;
  post({ type: 'fatal', why: 'stopped', message: lastLine(e) });
}
self.addEventListener('error', (ev) => { if (brokeDown(ev.error || ev.message)) ev.preventDefault(); });
self.addEventListener('unhandledrejection', (ev) => { if (brokeDown(ev.reason)) ev.preventDefault(); });

async function run(msg) {
  let result = null;
  running += 1;
  // (a long program's files are kept while it runs, not only when it has ended)
  const beat = setInterval(() => scheduleSync(0), 15000);
  try {
    if (disks.size) await lookedAt();
    const r = await api.run(msg.code, JSON.stringify(msg.opts || {}));
    result = JSON.parse(r);
  } catch (e) {
    if (!brokeDown(e)) post({ type: 'py', msg: { type: 'out', kind: 'err', text: `Internal error: ${lastLine(e)}\n` } });
  }
  clearInterval(beat);
  running -= 1;
  scheduleSync();
  if (home) home.soon(0);      // (at once: the page may be closed as soon as the program has ended)
  keep.soon();
  compiled.soon();
  post({ type: 'done', id: msg.id, result });
}

/* Calls to worker_api functions that return JSON text. */
const CALLS = new Set(['complete', 'ui_event', 'var_view', 'var_text', 'var_cell', 'var_stats', 'var_edit', 'var_new', 'lint', 'statement_lines', 'name_uses', 'python_of', 'file_info', 'list_dir', 'workspace_json', 'help_text', 'help_summaries', 'all_properties',
  'all_figures', 'figure_event', 'inspect_object', 'inspect_change', 'set_format', 'set_cwd', 'set_breakpoints', 'debug_command', 'files_changed',
  'find_text', 'call_forms', 'import_preview', 'import_end', 'profile_json', 'file_head', 'ws_columns', 'backup_look', 'backup_restore', 'explain_error']);

/* What is done to the files at path at the person's command. What of the home folder was not kept yet when another text took its
   place, or it was deleted, goes to its versions at once: the next sync would not find it. */
function replacing(path, act, why) {
  const was = home ? home.fresh(path, why) : [];
  try { return act(); } finally { if (was.length) home.passed(was); }
}

/* A call may answer { need: package } first (h5py, for MAT-files of version
   7.3): the package is loaded and the call made again. */
const NEEDS = new Set(['h5py']);

async function call(msg) {
  if (!api && filesHere && msg.fn === 'list_dir') return post({ type: 'answer', id: msg.id, result: listDir(msg.args[0]) });
  if (!api || broken) return post({ type: 'answer', id: msg.id, error: 'the engine is not ready' });
  if (!CALLS.has(msg.fn)) return post({ type: 'answer', id: msg.id, error: `unknown call ${msg.fn}` });
  const once = () => {
    const r = api[msg.fn](...(msg.args || []));
    if (typeof r !== 'string') return r;
    try { return JSON.parse(r); } catch (e) { return r; }
  };
  try {
    let result = msg.fn === 'backup_restore' ? replacing(HOME, once) : once();
    if (result && NEEDS.has(result.need)) {
      await py.loadPackage(result.need, { messageCallback: () => {} });
      result = once();
    }
    if (msg.fn === 'set_cwd' || msg.fn === 'files_changed' || msg.fn === 'backup_restore') scheduleSync();
    if (msg.fn === 'var_edit' || msg.fn === 'var_new') keep.soon();
    post({ type: 'answer', id: msg.id, result });
  } catch (e) {
    brokeDown(e);
    post({ type: 'answer', id: msg.id, error: lastLine(e) });
  }
}

/* The files of a folder as worker_api's list_dir tells them: the interpreter is not here yet, the files are. */
const KINDS = { m: 'mfile', mat: 'mat', fig: 'fig', png: 'image', jpg: 'image', jpeg: 'image', svg: 'image', gif: 'image',
  txt: 'text', csv: 'text', dat: 'text', json: 'text', md: 'text', tsv: 'text' };
function listDir(path) {
  const FS = py.FS, items = [];
  let names;
  try { names = FS.readdir(path); } catch (e) { return { error: 'there is no such folder', path }; }
  for (const name of names) {
    if (name.startsWith('.')) continue;
    try {
      const st = FS.stat(`${path}/${name}`), dir = FS.isDir(st.mode);
      items.push({ name, dir, size: dir ? 0 : st.size, mtime: st.mtime / 1000, kind: dir ? 'folder' : KINDS[(/[^.]\.(\w+)$/.exec(name) || [])[1]?.toLowerCase()] || 'other' });
    } catch (e) { /* gone meanwhile */ }
  }
  return { path, items };
}

/* What files were (pylab-store.mjs). */
async function versionsOp(msg) {
  // (deleted files of a folder that is not open: it is not known whether they are there again)
  const there = (p) => { if (isAway(p)) return true; try { py.FS.stat(p); return true; } catch (e) { return false; } };
  try {
    if (!versions) throw new Error('this browser keeps no files here');
    let result = null;
    if (msg.op === 'of') result = await versions.of(msg.path);
    else if (msg.op === 'deleted') result = await versions.deleted(there);
    else if (msg.op === 'read') { const d = await versions.read(msg.n); result = d ? textOf(d) : null; }
    else if (msg.op === 'restore') {
      const d = await versions.read(msg.n);
      if (!d) throw new Error('it is no longer kept');
      if (isAway(msg.path)) throw new Error('its folder is not open');
      const dir = msg.path.slice(0, msg.path.lastIndexOf('/')) || '/';
      py.FS.mkdirTree(dir);
      replacing(msg.path, () => py.FS.writeFile(msg.path, d));
      if (api) api.files_changed();
      scheduleSync(10);
      if (diskOf(msg.path)) await diskOf(msg.path).settle(msg.path);
      result = true;
    } else if (msg.op === 'clear') { await versions.clear(msg.path || null, msg.why || null); result = true; }
    else if (msg.op === 'size') result = await versions.size();
    else if (msg.op === 'usage') result = home ? home.usage() : null;
    else throw new Error(`unknown operation ${msg.op}`);
    post({ type: 'answer', id: msg.id, result });
  } catch (e) {
    post({ type: 'answer', id: msg.id, error: lastLine(e) });
  }
}

async function sessionOp(msg) {
  try {
    let result = true;
    if (msg.op === 'on') {
      keep.on = !!msg.keep;
      if (keep.on) keep.soon(); else { clearTimeout(keep.timer); await keep.store('readwrite', (s, d) => { d.clear(); return s.clear(); }); keep.had = false; }
    } else if (msg.op === 'load') result = await keep.load(msg.tab);
    else if (msg.op === 'drop') await keep.drop(msg.tab);
    post({ type: 'answer', id: msg.id, result });
  } catch (e) {
    post({ type: 'answer', id: msg.id, error: lastLine(e) });
  }
}

/* A file's text: UTF-8, or for a file of an older release that is not UTF-8,
   Windows-1252 (as the engine reads program files). */
function textOf(bytes) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch (e) { return new TextDecoder('windows-1252').decode(bytes); }
}

/* What went wrong with a file: the file system says it by a number. */
const FILE_ERRORS = {
  2: 'it is closed to the page', 20: 'there is one of that name already', 22: 'it is too large for that',
  28: 'its name cannot be used', 29: 'another program has changed it: try once more', 31: 'it is a folder',
  37: 'its name is too long', 44: 'there is no such file or folder', 51: 'there is no room left for it',
  54: 'a part of its path is a file, not a folder', 55: 'the folder is not empty', 63: 'it cannot be changed', 69: 'it cannot be changed',
};

/* Files, through Emscripten's file system (the same one Python sees). */
async function fsOp(msg) {
  const FS = py && py.FS;
  if (!FS) return post({ type: 'answer', id: msg.id, error: 'the engine is not ready' });
  try {
    let result = null;
    if (['rename', 'remove'].includes(msg.op) && [msg.path, msg.from, msg.to].some((p) => p === DISK || disks.has(p))) throw new Error('it is a folder of your computer that is open here: close it instead');
    if (['write', 'mkdir', 'rename'].includes(msg.op) && isAway(msg.path || msg.to)) throw new Error('its folder is not open');
    switch (msg.op) {
      case 'read': {
        const data = FS.readFile(msg.path, { encoding: 'binary' });
        if (msg.binary) { result = data.slice().buffer; post({ type: 'answer', id: msg.id, result }, [result]); return; }
        result = textOf(data);
        break;
      }
      case 'write': {
        const dir = msg.path.slice(0, msg.path.lastIndexOf('/')) || '/';
        FS.mkdirTree(dir);
        replacing(msg.path, () => FS.writeFile(msg.path, msg.binary ? new Uint8Array(msg.data) : msg.data));
        result = true;
        break;
      }
      case 'mkdir': FS.mkdirTree(msg.path); result = true; break;
      case 'rename': replacing(msg.to, () => FS.rename(msg.from, msg.to)); result = true; break;
      case 'remove': replacing(msg.path, () => removeTree(msg.path), 'deleted'); result = true; break;
      case 'exists': {
        try { const st = FS.stat(msg.path); result = FS.isDir(st.mode) ? 'dir' : 'file'; } catch (e) { result = false; }
        break;
      }
      case 'all': {
        // every file in the folder and in those in it, by its path (what begins with a dot left out); without a path in the
        // home folder and in the computer's that are open
        result = [];
        const walk = (dir) => {
          for (const n of FS.readdir(dir)) {
            if (n.startsWith('.') || result.length > 20000) continue;
            const p = `${dir}/${n}`;
            if (FS.isDir(FS.stat(p).mode)) walk(p); else result.push(p);
          }
        };
        for (const dir of msg.path ? [msg.path] : [HOME, ...disks.keys()]) walk(dir);
        break;
      }
      default: throw new Error(`unknown file operation ${msg.op}`);
    }
    if (!['read', 'exists', 'all'].includes(msg.op)) {
      if (api && !broken) api.files_changed();
      scheduleSync(10);      // (saved with one key, and the page closed with the next)
      // (of a folder of the computer it is told that it is done when it is done there)
      for (const p of [msg.path, msg.from, msg.to]) {
        const s = p && diskOf(p);
        if (!s) continue;
        if (p === msg.from || msg.op === 'remove') s.allow(p);
        await s.settle(p === msg.from ? '' : p).catch(async (e) => { throw new Error((await storeModule()).because(e)); });
      }
    }
    post({ type: 'answer', id: msg.id, result });
  } catch (e) {
    post({ type: 'answer', id: msg.id, error: e && e.errno ? FILE_ERRORS[e.errno] || `file error ${e.errno}` : lastLine(e) });
  }
}

/* ---- the parallel pool ------------------------------------------------------------------
   parfor's workers: engines of their own, started by this one as workers of
   its own. Every worker gets each loop (its files keep them up to date);
   the workers that run it (as many as the loop may use) get its blocks of
   passes as they come free; the results come back in the blocks' order. */
const pool = {
  workers: [],          // { w, index, ready, busy, settle }
  starting: null,
  job: null,

  unavailable() {
    return typeof Worker === 'undefined' ? 'this browser cannot start workers from a worker' : '';
  },

  cores() { return (self.navigator && self.navigator.hardwareConcurrency) || 2; },

  size() { return this.workers.filter((r) => r.ready).length; },

  start(n) {
    if (this.starting) return this.starting;
    this.starting = new Promise((resolve) => {
      let settled = 0;
      const settle = () => {
        settled += 1;
        if (settled < n) return;
        this.starting = null;
        this.workers = this.workers.filter((r) => r.ready);
        resolve(this.workers.length);
      };
      for (let i = 1; i <= n; i += 1) {
        let w;
        try { w = new Worker(import.meta.url, { type: 'module' }); } catch (e) { settle(); continue; }
        const rec = { w, index: i, ready: false, busy: false, settle };
        w.onmessage = (ev) => this.message(rec, ev.data);
        w.onerror = (ev) => this.failed(rec, ev.message || 'it stopped');
        w.postMessage({ type: 'init', base: BASE, version: VERSION, role: 'pool', index: i, served });
        this.workers.push(rec);
      }
    });
    return this.starting;
  },

  stop() {
    const job = this.job;
    for (const r of this.workers) r.w.terminate();
    this.workers = [];
    if (job) this.finish({ error: { identifier: 'parallel:pool:Stopped', message: 'The parallel pool was stopped.' } });
  },

  ready(rec) {
    if (rec.settle) { const s = rec.settle; rec.settle = null; s(); }
  },

  message(rec, m) {
    const job = this.job;
    switch (m.type) {
      case 'ready': rec.ready = true; this.ready(rec); break;
      case 'fatal': this.failed(rec, m.message || 'it stopped'); break;
      case 'py': post(m); break;                 // what a pass printed, for the Command Window
      case 'jobready': if (job && m.job === job.id) this.next(rec); break;
      case 'chunkdone':
        if (!job || m.job !== job.id) break;
        job.results[m.i] = m.data;
        job.doneBlocks += 1;
        job.donePasses += job.blocks[m.i][1];
        rec.busy = false;
        this.progress(job);
        this.next(rec);
        break;
      case 'chunkerr': {
        if (!job || m.job !== job.id) break;
        rec.busy = false;
        const e = JSON.parse(m.error);
        if (e.interrupted) job.interrupted = true;
        else if (!job.error) {
          job.error = e;
          for (const r of job.runners) if (r.busy) r.w.postMessage({ type: 'interrupt' });
        }
        this.maybeEnd(job);
        break;
      }
      case 'jobfiles':
        if (!job || m.job !== job.id) break;
        job.files.push(...m.files);
        job.waiting -= 1;
        if (job.waiting === 0) this.finish({ chunks: job.results, files: job.files });
        break;
      default: break;
    }
  },

  run(meta, ins, files, remove, use) {
    const m = JSON.parse(meta);
    return new Promise((resolve) => {
      const all = this.workers.filter((r) => r.ready);
      const job = {
        id: m.job, blocks: m.blocks, total: m.total, results: new Array(m.blocks.length).fill(null),
        next: 0, doneBlocks: 0, donePasses: 0, error: null, interrupted: false, files: [], waiting: 0,
        runners: all.slice(0, Math.max(1, use)), resolve, shown: 0,
      };
      this.job = job;
      if (!all.length) { this.finish({ error: { identifier: 'parallel:pool:NoWorkers', message: 'The parallel pool has no workers.' } }); return; }
      const filesJs = Array.from(files, (f) => [String(f[0]), f[1]]);
      for (const r of all) {
        const insCopy = ins.slice();
        const fileCopies = filesJs.map((f) => [f[0], f[1].slice()]);
        r.busy = false;
        r.w.postMessage({ type: 'job', job: job.id, meta, ins: insCopy, files: fileCopies, remove: Array.from(remove, String) },
          [insCopy.buffer, ...fileCopies.map((f) => f[1].buffer)]);
      }
      this.progress(job);
    });
  },

  /* A worker that runs the job came free: its next block, or the end of the job. */
  next(rec) {
    const job = this.job;
    if (!job || !job.runners.includes(rec) || rec.busy) return;
    if (job.error || job.interrupted || job.next >= job.blocks.length) { this.maybeEnd(job); return; }
    const i = job.next;
    job.next += 1;
    rec.busy = true;
    rec.w.postMessage({ type: 'chunk', job: job.id, i, first: job.blocks[i][0], count: job.blocks[i][1] });
  },

  maybeEnd(job) {
    if (job !== this.job || job.runners.some((r) => r.busy) || job.waiting) return;
    if (job.error || job.interrupted) { this.finish({ error: job.error, interrupted: !job.error }); return; }
    if (job.doneBlocks < job.blocks.length) return;
    // every block is in: the files the passes wrote
    job.waiting = job.runners.length;
    for (const r of job.runners) r.w.postMessage({ type: 'jobend', job: job.id });
  },

  finish(res) {
    const job = this.job;
    if (!job) return;
    this.job = null;
    post({ type: 'py', msg: { type: 'pool', end: true } });
    job.resolve(Object.assign({ interrupted: false, error: undefined, chunks: [], files: [] }, res, { error: res.error || undefined }));
  },

  progress(job) {
    const now = Date.now();
    if (now - job.shown < 250 && job.doneBlocks < job.blocks.length) return;
    job.shown = now;
    post({ type: 'py', msg: { type: 'pool', done: job.donePasses, total: job.total, workers: job.runners.length } });
  },

  /* Ctrl+C: the passes that run stop, and the loop with them. */
  interrupt() {
    const job = this.job;
    if (!job) return;
    job.interrupted = true;
    for (const r of job.runners) if (r.busy) r.w.postMessage({ type: 'interrupt' });
    this.maybeEnd(job);
  },

  /* A worker stopped (it ran out of memory, or failed to start). */
  failed(rec, why) {
    rec.w.terminate();
    rec.ready = false;
    rec.busy = false;
    this.workers = this.workers.filter((r) => r !== rec);
    this.ready(rec);
    const job = this.job;
    if (!job || !job.runners.includes(rec)) return;
    job.runners = job.runners.filter((r) => r !== rec);
    if (!job.error) {
      job.error = { identifier: 'parallel:pool:WorkerFailed', message: `A worker of the parallel pool stopped (${why}).` };
      for (const r of job.runners) if (r.busy) r.w.postMessage({ type: 'interrupt' });
    }
    this.maybeEnd(job);
  },
};

/* A pool worker's side: a loop, its blocks of passes, the files they wrote. */
function poolJob(msg) {
  try {
    api.pool_job(msg.meta, msg.ins, msg.files, msg.remove);
    post({ type: 'jobready', job: msg.job });
  } catch (e) {
    post({ type: 'chunkerr', job: msg.job, i: -1, error: JSON.stringify({ identifier: 'parallel:pool:JobFailed', message: lastLine(e) }) });
  }
}

async function poolChunk(msg) {
  let r;
  try {
    r = await api.pool_chunk(msg.job, msg.first, msg.count);
  } catch (e) {
    post({ type: 'chunkerr', job: msg.job, i: msg.i, error: JSON.stringify({ identifier: 'parallel:pool:Failed', message: lastLine(e) }) });
    return;
  }
  if (typeof r === 'string') { post({ type: 'chunkerr', job: msg.job, i: msg.i, error: r }); return; }
  const data = r.toJs();
  r.destroy();
  post({ type: 'chunkdone', job: msg.job, i: msg.i, data }, [data.buffer]);
}

function poolEnd(msg) {
  const r = api.pool_written(msg.job);
  const files = r.toJs();
  r.destroy();
  post({ type: 'jobfiles', job: msg.job, files }, files.map((f) => f[1].buffer));
}

self.onmessage = (ev) => {
  const msg = ev.data;
  switch (msg.type) {
    case 'init':
      if (msg.session) keep.name(msg.session);
      served = !!msg.served;
      queue = queue.then(() => boot(msg.base, msg.version, msg.role || 'main', msg.index || 0, !!msg.again, msg.held))
        .catch(async (e) => {
          way.done = true;
          const again = compiled.laid && !(e instanceof NoNetwork);
          if (again) await compiled.clear();
          post({ type: 'fatal', message: lastLine(e), why: e instanceof NoNetwork ? 'network' : '', again, from: `${PYODIDE}pyodide.mjs` });
        });
      break;
    case 'job':
      queue = queue.then(() => poolJob(msg));
      break;
    case 'chunk':
      queue = queue.then(() => poolChunk(msg));
      break;
    case 'jobend':
      queue = queue.then(() => poolEnd(msg));
      break;
    case 'run':
      queue = queue.then(() => run(msg)).catch((e) => post({ type: 'done', id: msg.id, result: null, error: lastLine(e) }));
      break;
    case 'interrupt':
      if (api) api.interrupt();
      pool.interrupt();
      break;
    case 'reply':
      if (api) api.reply(msg.id, JSON.stringify(msg.value === undefined ? null : msg.value));
      break;
    case 'call':
      call(msg);
      break;
    case 'fs':
      fsOp(msg);
      break;
    case 'name':
      keep.name(msg.session);
      break;
    case 'fetched':
      post({ type: 'answer', id: msg.id, result: performance.getEntriesByType('resource').map((e) => e.name) });
      break;
    case 'session':
      sessionOp(msg);
      break;
    case 'versions':
      versionsOp(msg);
      break;
    case 'disk':
      diskOp(msg);
      break;
    case 'going':
      storeModule().then((s) => { if (!s.WEBKIT) keepAll(); }, () => {});
      break;
    case 'leave':
      // (what is asked for while it is away is done when it is back; elsewhere than in Safari nobody waits for a page that
      // is kept, and what was changed last still goes through)
      for (const r of pool.workers) r.w.postMessage(msg);
      storeModule().then((s) => { if (msg.kept && s.WEBKIT) s.leave(); else keepAll(); }, () => {});
      break;
    case 'back':
      for (const r of pool.workers) r.w.postMessage(msg);
      storeModule().then((s) => { s.back(); scheduleSync(0); }, () => {});
      break;
    case 'may':
      asking.get(msg.id)(() => { if (asking.delete(msg.id)) post({ type: 'begun', id: msg.id }); });
      break;
    case 'without':
      withoutFiles();
      break;
    case 'flush':
      if (msg.id) Promise.all([home, ...disks.values()].filter(Boolean).map((s) => Promise.resolve(s.busy).catch(() => {}).then(() => s.sync()).catch(() => {}))).then(() => post({ type: 'answer', id: msg.id, result: true }));
      else keepAll();
      break;
    default:
      break;
  }
};
