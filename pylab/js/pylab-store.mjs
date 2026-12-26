/* ==========================================================================
   PYLAB.HTML: THE FILES, KEPT (a module of the engine's worker)

   The programs work on files in memory (Emscripten's file system, which
   Python sees). HomeStore keeps those of the home folder in the browser's
   IndexedDB, DiskStore a folder in step with one on the computer's disk,
   and Versions what files were before they were changed or deleted.

   Several tabs can be open at once, each with the files in a memory of its
   own. So a tab never makes what is kept like its own memory: it remembers
   what the two had in common the last time (base), and a sync sends on only
   what was changed here since, and takes in what was changed elsewhere. A
   BroadcastChannel tells the other tabs that something is new. Where a file
   was changed on both sides, the later one stands and the other goes to the
   file's versions; what one side deleted and the other changed stays.

       const home = new HomeStore({ FS, root, versions, onChange, onState });
       await home.load()        everything kept, into memory
       home.soon(ms)            a sync in a moment
       await home.sync()        now: { got, gone, sent, clashes }
       home.unkept()            what was changed here and is not kept yet, and
       other.adopt(it)          that taken over by the store of another worker
       home.fresh(path)         what a file has that is not kept yet, before
       home.passed(it)          another text takes its place: to the versions

   What is kept has the form that Emscripten's own IDBFS gives it: a
   database by the name of the folder, version 21, the store FILE_DATA with
   an index on timestamp, and for each path { timestamp, mode, contents }.

   Versions: a file's text before each change, thinned out as it ages, and
   the files deleted, for 30 days.

       const b = new Base(name, 1, (db) => …)      a database of the browser's; all of the worker's go through one
       await b.ask(stores, mode, (t) => …)         one transaction, and its answer
       leave(), back()                             the page goes, and is shown again

       const disk = new DiskStore({ FS, root, handle, versions, onChange, onState, onAsk });
       await disk.load()        its folders and files, their bytes when they are asked for: { files, folders }
       await disk.look()        a sync with a look at all of the disk
       await disk.settle(path)  what was changed here until now is there
       await disk.looked()      what is known until now to have changed there is here
       disk.allow(path)         the person has deleted it themselves
       disk.answer(yes)         ... or agreed that a program has (onAsk)
   ========================================================================== */

const STORE = 'FILE_DATA';
const VERSION = 21;
const DIR = -1;                  // what stands for a folder where a file has its time

/* ---- what is to be done ------------------------------------------------------------------------
   base, local and remote: Map of path -> { t, dir, size, ino }: a file's time (in ms) or a folder; the size, and which
   file it is (a file moved onto another may have that one's time and size), are known here only. base is what both had
   the last time (hot: written so shortly before that, that it may have been written again within the same millisecond;
   unless it is unread, that is, no program here has touched it). The answer has the paths to put (from here to what is
   kept), to take out there (drop), to get from there (get) and to delete here (gone), those files that were changed on
   both sides (clash), and those that were and have the same time (alike): most likely one text, which only a look at them
   tells. */
export function plan(base, local, remote) {
  const out = { put: [], drop: [], get: [], gone: [], clash: [], alike: [] };
  const mark = (m, p) => { const e = m.get(p); return e ? (e.dir ? DIR : e.t) : undefined; };
  const paths = new Set([...base.keys(), ...local.keys(), ...remote.keys()]);
  for (const p of paths) {
    const b = mark(base, p), l = mark(local, p), r = mark(remote, p), was = base.get(p), is = local.get(p);
    const here = l !== b || !!(was && is && !was.dir && ((was.hot && !is.unread) || was.size !== is.size || was.ino !== is.ino));
    const there = r !== b;
    if (!here && !there) continue;
    if (l === r && !(here && l === b)) { if (l !== undefined && l !== DIR) out.alike.push(p); continue; }
    if (here && !there) { if (l === undefined) out.drop.push(p); else out.put.push(p); continue; }
    if (there && !here) { if (r === undefined) out.gone.push(p); else out.get.push(p); continue; }
    // changed on both sides
    if (l === undefined) out.get.push(p);          // deleted here, changed there: it stays
    else if (r === undefined) out.put.push(p);     // and the other way round
    else out.clash.push(p);
  }
  // a folder goes only when nothing is left in it, on either side
  const lives = (p, m, but) => { const q = `${p}/`; for (const k of m.keys()) if (k.startsWith(q) && !but.has(k)) return true; return false; };
  const drop = new Set(out.drop), gone = new Set(out.gone);
  out.drop = out.drop.filter((p) => { if (!base.get(p)?.dir || !lives(p, remote, drop)) return true; out.get.push(p); return false; });
  out.gone = out.gone.filter((p) => { if (!base.get(p)?.dir || !lives(p, local, gone)) return true; out.put.push(p); return false; });
  // what is made goes from the top down, what is deleted from the bottom up
  out.put.sort(); out.get.sort();
  out.drop.sort().reverse(); out.gone.sort().reverse();
  return out;
}

/* ---- IndexedDB -----------------------------------------------------------------------------------
   As the page goes. Safari keeps a page that is left for another, to come back to, and a transaction that it was in the
   middle of stands as it was: whatever another page asks of the same stores waits for it, and PyLAB there would not
   start for as long as the page that was left is kept. So what is under way is taken back as the page goes (leave),
   which lets the others in at once; nothing is asked while it is away; and all of it is asked anew once the page is shown
   again (back). Whoever asked notices that it took its time, and nothing else. But what has only just been begun, and has
   had no answer yet, cannot be taken back. So the page is asked first (askFirst) and told when the answer has come: when
   it goes in between, it stops the worker, and with it all that is under way, and starts another when it is shown
   (pylab-engine.js). What was changed here and is not kept yet is told with the question (unkept), and the other worker
   takes it over (adopt). Nothing is begun because the page may be about to go, either: going back to a page that is kept,
   Safari leaves this one in the same moment as it asks whether it may.

   Without an answer. A page of another kind that was left so, or a browser at fault, can keep one waiting for ever all
   the same. So the seconds are counted: after some of them it is told, or given up (NoAnswer). */
const UA = (globalThis.navigator && globalThis.navigator.userAgent) || '';
export const WEBKIT = /AppleWebKit\//.test(UA) && !/Chrome\//.test(UA);       // Safari, and every browser of an iPhone

export class NoAnswer extends Error {
  constructor() { super('the browser’s storage does not answer'); this.name = 'NoAnswer'; }
}

const under = new Set();      // what is under way: each takes itself back when it is called
let gone = 0;                 // how many times the page has gone
let away = null;              // while it is away: the promise that it is shown again,
let shown = null;             // and what keeps that
let leaveTo = null;           // in Safari: a promise of the page's leave to begin something, and of what tells it that it has

export function askFirst(fn) { leaveTo = fn; }

export function leave() {
  gone += 1;
  if (!away) away = new Promise((resolve) => { shown = resolve; });
  for (const takeBack of [...under]) takeBack();
}

export function back() {
  if (shown) shown();
  away = shown = null;
}

/* fn, which asks for one transaction and waits for its end: once more when the page went in the middle of it. */
async function whole(fn) {
  for (;;) {
    while (away) await away;
    const n = gone;
    try { return await fn(); } catch (e) { if (n === gone) throw e; }
  }
}

/* What p gives; tell() is called, once, when that takes more than so many seconds. They are counted one at a time: those
   that the computer sleeps through, the page is away or a program takes are not among them. */
async function late(p, seconds, tell) {
  let n = 0;
  const clock = setInterval(() => { if (!away && (n += 1) === seconds) tell(); }, 1000);
  try { return await p; } finally { clearInterval(clock); }
}

const brokenOff = (t) => t.error || new Error('the browser broke the writing off');
const ended = (t) => new Promise((resolve, reject) => { t.oncomplete = () => resolve(); t.onabort = t.onerror = () => reject(brokenOff(t)); });
/* A request's answer; answered(take) is called at each, for one that has several (a cursor). (The end of its transaction is
   listened to as well: Safari does not always tell a request that it was broken off.) */
const asked = (q, answered = (take) => take(q.result)) => new Promise((resolve, reject) => {
  const t = q.transaction, off = () => reject(brokenOff(t));
  const over = (fn) => (what) => { t.removeEventListener('abort', off); fn(what); };
  t.addEventListener('abort', off);
  q.onsuccess = () => { try { answered(over(resolve)); } catch (e) { over(reject)(e); } };
  q.onerror = () => over(reject)(q.error);
});
const stop = (t) => { try { t.abort(); } catch (e) { /* it has ended */ } };
/* All is asked: told so, Chrome finishes it also when the page is closed. (Safari does not, and what has been told so
   cannot be taken back.) */
const finish = (t) => { if (t.commit && !WEBKIT) t.commit(); };

/* A database by its name, opened when it is first needed, and anew when the browser has closed it (Safari does, of a page
   long in the background). make(db, transaction) makes the stores that are not there yet. */
export class Base {
  constructor(name, version, make) {
    this.name = name;
    this.version = version;
    this.make = make;
    this.db = null;                  // the promise of it
  }

  open() {
    if (this.db) return this.db;
    const db = new Promise((resolve, reject) => {
      const q = indexedDB.open(this.name, this.version);
      let over = false, off = false;
      const takeBack = () => { if (q.transaction) { off = true; stop(q.transaction); } };       // (being made, it is a transaction like any other)
      const end = (tell, what) => { over = true; under.delete(takeBack); tell(what); };
      under.add(takeBack);
      q.onupgradeneeded = () => { if (!off) this.make(q.result, q.transaction); };       // (taken back before this was told: nothing can be made in it)
      q.onsuccess = () => {
        const d = q.result, shut = () => { if (this.db === db) this.db = null; };
        if (over) { d.close(); return; }
        d.onclose = shut;
        d.onversionchange = () => { d.close(); shut(); };
        end(resolve, d);
      };
      q.onerror = (ev) => { ev.preventDefault(); end(reject, q.error); };
      q.onblocked = () => end(reject, new Error('another tab holds the storage'));
    });
    this.db = db;
    db.catch(() => { if (this.db === db) this.db = null; });
    return db;
  }

  /* A transaction, for one that waits for its end itself (within whole). */
  async begin(stores, mode) {
    const begun = leaveTo ? await leaveTo() : () => {};
    let t;
    try {
      if (away) throw new Error('the page has gone');
      try { t = (await this.open()).transaction(stores, mode); } catch (e) {
        this.db = null;
        t = (await this.open()).transaction(stores, mode);
      }
    } catch (e) { begun(); throw e; }
    const takeBack = () => stop(t), over = () => { begun(); under.delete(takeBack); };
    under.add(takeBack);
    t.addEventListener('complete', over);
    t.addEventListener('abort', over);
    if (away) stop(t);               // (gone while the database was opened)
    else if (leaveTo) t.objectStore([stores].flat()[0]).count(0).onsuccess = begun;
    return t;
  }

  /* One transaction: fn(t) asks, and its answer (a request's, or a promise's) is given when all of it has ended. After so
     many seconds it is given up (what has been told to finish by then is done later all the same), or tell() is called and
     it is waited for. */
  ask(stores, mode, fn, { seconds = 15, tell = null } = {}) {
    let t = null, given = false;
    const did = whole(async () => {
      if (given) throw new NoAnswer();
      t = await this.begin(stores, mode);
      if (given) { stop(t); throw new NoAnswer(); }
      const end = ended(t);
      end.catch(() => {});           // (it is waited for below; what fails before that says why itself)
      let got;
      try { got = await fn(t); } catch (e) { stop(t); throw e; }
      if (mode === 'readwrite') finish(t);
      await end;
      return got instanceof IDBRequest ? got.result : got;
    });
    if (tell) return late(did, seconds, tell);
    return new Promise((resolve, reject) => {
      late(did, seconds, () => { given = true; if (t) stop(t); reject(new NoAnswer()); }).then(resolve, reject);
    });
  }

  close() {
    if (this.db) this.db.then((d) => d.close(), () => {});
    this.db = null;
  }
}

/* ---- the home folder ------------------------------------------------------------------------------- */
export class HomeStore {
  constructor({ FS, root, versions = null, onChange = () => {}, onState = () => {}, channel = `pylab-files:${root}` }) {
    this.FS = FS;
    this.root = root;
    this.versions = versions;
    this.onChange = onChange;        // ({ got, gone, clashes }): what came from another tab
    this.onState = onState;          // ('writing' (it takes its time) | 'kept' | 'failed', error)
    this.base = new Map();
    this.kept = new Base(root, VERSION, (d, t) => {
      const s = d.objectStoreNames.contains(STORE) ? t.objectStore(STORE) : d.createObjectStore(STORE);
      if (!s.indexNames.contains('timestamp')) s.createIndex('timestamp', 'timestamp', { unique: false });
    });
    this.timer = 0;
    this.due = Infinity;
    this.busy = null;
    this.slow = 0;
    this.state = 'kept';             // what has been told last
    this.again = false;
    this.idle = 0;                   // so many syncs in a row did nothing and wanted another
    this.told = new Set();           // the paths that another tab has said it changed
    this.handed = new Map();         // path -> the texts that passed() has given to the versions: { contents, at }
    this.over = true;                // (not loaded yet, or closed)
    this.shut = false;               // (closed)
    this.channel = null;
    this.name = channel;
    this.PATIENCE = 20;              // so many seconds without an answer from the browser's storage, and it is told
  }

  /* Everything kept, into memory. tell() is called when it does not come, seconds after it was asked for; it is waited for
     all the same, until the store is closed. */
  async load(tell = () => {}, seconds = 8) {
    // by the hundred: a big folder is not held twice in memory
    let last = null, told = false;
    const once = () => { if (!told && !this.shut) tell(); told = true; };
    for (;;) {
      const range = last === null ? null : IDBKeyRange.lowerBound(last, true);
      const [keys, values] = await this.kept.ask(STORE, 'readonly', (t) => {
        const s = t.objectStore(STORE);
        return Promise.all([asked(s.getAllKeys(range, 100)), asked(s.getAll(range, 100))]);
      }, { seconds, tell: once });
      if (this.shut) return;
      keys.forEach((p, i) => { this._write(p, values[i]); });
      if (keys.length < 100) break;
      last = keys[keys.length - 1];
    }
    this.base = this._local();
    this.over = false;
    if (typeof BroadcastChannel === 'function') {
      this.channel = new BroadcastChannel(this.name);
      this.channel.onmessage = (ev) => { const list = ev.data && ev.data.changed; if (Array.isArray(list)) for (const p of list) this.told.add(p); this.soon(60); };
    }
  }

  close() {
    this.over = this.shut = true;
    clearTimeout(this.timer);
    clearTimeout(this.slow);
    if (this.channel) this.channel.close();
    if (this.kept) this.kept.close();
    this.channel = null;
  }

  /* An entry as it is kept, into memory. What the page can do nothing with (a link, a path outside the folder) is left. */
  _write(path, e) {
    const FS = this.FS;
    if (typeof path !== 'string' || !path.startsWith(`${this.root}/`) || !e) return false;
    try {
      if (FS.isDir(e.mode)) { FS.mkdirTree(path); return true; }
      if (!FS.isFile(e.mode)) return false;
      const dir = path.slice(0, path.lastIndexOf('/'));
      FS.mkdirTree(dir);
      FS.writeFile(path, e.contents, { canOwn: true });
      FS.chmod(path, e.mode);
      const t = e.timestamp instanceof Date ? e.timestamp.getTime() : Number(e.timestamp);
      FS.utime(path, t, t);
      return true;
    } catch (err) { return false; }
  }

  /* What is in memory (in that folder): path -> { t, dir, size, ino }. */
  _local(from = this.root) {
    const FS = this.FS, out = new Map();
    const walk = (dir) => {
      for (const n of FS.readdir(dir)) {
        if (n === '.' || n === '..') continue;
        const p = `${dir}/${n}`;
        let st;
        try { st = FS.lstat(p); } catch (e) { continue; }
        if (FS.isDir(st.mode)) { out.set(p, { dir: true, t: 0, size: 0, mode: st.mode }); walk(p); }
        else if (FS.isFile(st.mode)) out.set(p, { dir: false, t: new Date(st.mtime).getTime(), size: st.size, ino: st.ino, mode: st.mode });
      }
    };
    walk(from);
    return out;
  }

  /* What is kept, without the files' contents. A folder is told from a file by what is known of it; one that is new here
     is looked at as it is got. */
  _remote(store) {
    const out = new Map(), q = store.index('timestamp').openKeyCursor();
    return asked(q, (take) => {
      const c = q.result;
      if (!c) { take(out); return; }
      const p = c.primaryKey, was = this.base.get(p);
      const t = c.key instanceof Date ? c.key.getTime() : Number(c.key);
      out.set(p, { dir: !!(was && was.dir), t });
      c.continue();
    });
  }

  soon(ms = 300) {
    if (this.over) return;
    // (an earlier time asked for stands: a file saved in the Editor goes at once, also while a program writes others)
    const at = Date.now() + ms;
    if (this.timer && this.due <= at) return;
    clearTimeout(this.timer);
    this.due = at;
    this.timer = setTimeout(() => { this.timer = 0; this.due = Infinity; this.sync().catch(() => {}); }, ms);
  }

  /* One at a time; asked for while one is under way, another follows it (later and later, when they find nothing to do). */
  sync() {
    // (what was changed here and takes its time to be kept is told of: the page is not left meanwhile without a word. It is
    // looked for when the time is up, as a sync under way may have had nothing to keep when it began)
    if (!this.slow) this.slow = setTimeout(() => { this.slow = 0; if (this._mine()) this._tell('writing'); }, 250);
    if (this.busy) { this.again = true; this.idle = 0; return this.busy; }
    this.busy = whole(() => this._sync()).then((d) => {
      // (what came from elsewhere may have looked like a change made here while it was put in its place)
      if (d && this.state === 'writing') this._kept();
      this.idle = d && this.again && !(d.got.length + d.gone.length + d.sent.length + d.dropped.length) ? this.idle + 1 : 0;
      return d;
    }).finally(() => {
      this.busy = null;
      clearTimeout(this.slow);
      this.slow = 0;
      if (this.again) { this.again = false; this.soon(30 * 2 ** Math.min(this.idle, 7)); }
    });
    return this.busy;
  }

  _tell(state, err) { this.state = state; this.onState(state, err); }

  /* What a sync found here is kept. When something was changed meanwhile it is still on its way, and the next sync tells. */
  _kept() { if (!(this.state === 'writing' && (this.again || this.timer) && this._mine())) this._tell('kept'); }

  /* Whether something here is not as it is kept. */
  _mine() {
    let local = null;
    try { local = this._local(); } catch (e) { return false; }       // (the folder itself was deleted: nothing here is to be kept)
    for (const [p, l] of local) { const b = this.base.get(p); if (!b || b.dir !== l.dir || (!l.dir && (b.t !== l.t || b.size !== l.size || b.ino !== l.ino))) return true; }
    return [...this.base.keys()].some((p) => !local.has(p));
  }

  async _sync() {
    if (this.over) return null;
    const FS = this.FS;
    const done = { got: [], gone: [], sent: [], dropped: [], clashes: [] };
    const old = [];                  // { path, entry, why }: for the versions
    const moved = [];                // [from, to]: files that have another name now
    const came = new Map();
    const told = this.told, handed = this.handed;
    this.told = new Set();
    this.handed = new Map();
    const began = Date.now(), times = gone, until = this.versions ? this.versions.now() : began;
    // (what was given to the versions as another text took its place, before it was kept or while it was, is there already;
    // and what was kept before it was there until it came)
    const aside = (path, entry, why) => {
      const later = handed.get(path) || [];
      if (!later.some((x) => same(x.contents, entry.contents))) old.push({ path, entry, why, until: later.length ? Math.min(until, later[0].at) : until });
    };
    const local = this._local();
    try {
      // (another page can have the files to itself: told after a while, and waited for all the same)
      const [end, s, remote, t] = await late(this.kept.begin(STORE, 'readwrite').then(async (t) => {
        const e = ended(t);
        e.catch(() => {});           // (it is waited for below; what fails before that says why itself)
        const all = t.objectStore(STORE);
        return [e, all, await this._remote(all), t];
      }), this.PATIENCE, () => this._tell('failed', new NoAnswer()));
      // (said to be changed, and of the time it had: deleted there and written anew within that millisecond, or put back
      // under its old time. Only the text tells whether it is another.)
      for (const p of told) {
        const b = this.base.get(p), l = local.get(p), r = remote.get(p);
        if (!b || b.dir || !l || l.dir || l.t !== b.t || !r || r.t !== b.t) continue;
        const e = await asked(s.get(p)), mine = this._entry(p, l);
        if (e && e.contents && mine && !same(e.contents, mine.contents)) remote.set(p, { ...r, t: r.t + 0.5 });
      }
      // (a folder that is new there has the time of a file until it is looked at)
      const todo = plan(this.base, local, remote);
      // what a file was there, when it is worth a version: read before it is written over
      const was = async (p, why) => {
        const b = this.base.get(p);
        if (!this.versions || !b || b.dir || !this.versions.wants(p, b.size, why)) return null;
        const e = await asked(s.get(p));
        return e && e.contents ? e : null;
      };
      // (a program may delete a file while the storage answers: the next sync sees that)
      const later = new Set();
      const gone = (p) => { later.add(p); this.again = true; };
      const clashed = new Set(), alike = new Set(todo.alike);
      for (const p of [...todo.clash, ...todo.alike]) {
        const e = await asked(s.get(p));
        const l = local.get(p);
        if (!e || FS.isDir(e.mode) || l.dir) {
          // (a folder there, a file here, or the other way round: the folder stays and the file is among the versions)
          if (e && !FS.isDir(e.mode)) old.push({ path: p, entry: e, why: 'clash' });
          if (e && FS.isDir(e.mode) && !l.dir) { const mine = this._entry(p, l); if (mine) old.push({ path: p, entry: mine, why: 'clash' }); came.set(p, e); done.clashes.push(p); }
          else todo.put.push(p);
          continue;
        }
        const there = new Date(e.timestamp).getTime();
        const mine = this._entry(p, l);
        if (!mine) { gone(p); continue; }
        if (same(mine.contents, e.contents)) { if (alike.has(p)) continue; if (l.t >= there) todo.put.push(p); else came.set(p, e); continue; }
        done.clashes.push(p);
        clashed.add(p);
        if (l.t >= there) { old.push({ path: p, entry: { ...e }, why: 'clash' }); todo.put.push(p); } else { old.push({ path: p, entry: { ...mine, contents: mine.contents.slice() }, why: 'clash' }); came.set(p, e); }
      }
      for (const p of todo.put) {
        const l = local.get(p);
        if (!l) continue;
        const r = remote.get(p), e = !l.dir && r && !clashed.has(p) ? await was(p, 'changed') : null;
        const twice = !l.dir && r && r.t === l.t ? e || await asked(s.get(p)) : null;
        const mine = this._entry(p, l);
        if (!mine) { gone(p); continue; }
        if (twice) {
          // (written again within a millisecond of what is kept: a time of its own, or no other tab would see the change)
          if (same(twice.contents, mine.contents)) continue;
          l.t += 1;
          FS.utime(p, l.t, l.t);
          mine.timestamp = new Date(l.t);
        }
        if (e && !same(e.contents, mine.contents)) aside(p, e, 'changed');
        s.put(mine, p);
        done.sent.push(p);
      }
      // (a file that is there again under another name, with the same time, size and contents, was moved and not deleted)
      const made = new Map();
      for (const p of done.sent) {
        const l = local.get(p), k = l && !l.dir ? `${l.t} ${l.size}` : '';
        if (k) made.set(k, [...(made.get(k) || []), p]);
      }
      for (const p of todo.drop) {
        const e = await was(p, 'deleted');
        if (e) {
          const b = this.base.get(p), k = `${b.t} ${b.size}`, there = made.get(k) || [];
          const to = there.find((q) => same(e.contents, this._entry(q, local.get(q))?.contents));
          if (to) { moved.push([p, to]); made.set(k, there.filter((q) => q !== to)); } else aside(p, e, 'deleted');
        }
        s.delete(p);
        done.dropped.push(p);
      }
      for (const p of todo.get) { const e = await asked(s.get(p)); if (e) came.set(p, e); }
      finish(t);
      await end;
      for (const p of done.sent) this.base.set(p, local.get(p));
      for (const p of done.dropped) this.base.delete(p);
      this._kept();
      // what came, into memory: unless a program has changed it here meanwhile, or may have, within the millisecond of its
      // last change (then the next sync has both)
      const hot = (l) => !l.dir && l.t > began - 2 && l.t < began + 1000;
      const still = (p) => {
        const l = local.get(p);
        let st = null;
        try { st = this._stat(p); } catch (e) { /* not there */ }
        return l ? !!st && st.dir === l.dir && (l.dir || (st.t === l.t && st.size === l.size && st.ino === l.ino && !hot(l))) : !st;
      };
      for (const [p, e] of [...came].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
        if (!still(p)) { this.again = true; continue; }
        if (local.get(p) && !local.get(p).dir && FS.isDir(e.mode)) { try { FS.unlink(p); } catch (x) { /* gone */ } }
        const known = FS.isDir(e.mode) && local.get(p)?.dir;
        if (this._write(p, e)) { if (!known) done.got.push(p); local.set(p, this._stat(p)); }
      }
      const at = new Map();
      for (const [p, e] of came) if (e.contents) { const k = `${new Date(e.timestamp).getTime()} ${e.contents.length}`; at.set(k, [...(at.get(k) || []), e.contents]); }
      for (const p of todo.gone) {
        if (!still(p)) { this.again = true; continue; }
        // (the tab that deleted it has put it among the versions; if it has not, it is put there now -- but not one that
        // came at the same time under another name)
        const l = local.get(p);
        if (this.versions && !l.dir && this.versions.wants(p, l.size, 'deleted')) {
          const mine = this._entry(p, l);
          if (mine && !(at.get(`${l.t} ${l.size}`) || []).some((c) => same(c, mine.contents)) && !await this.versions.has(p, l.t)) old.push({ path: p, entry: mine, why: 'deleted' });
          // (a program may have written it again while that was looked up)
          if (!still(p)) { this.again = true; continue; }
        }
        try { if (local.get(p).dir) FS.rmdir(p); else FS.unlink(p); local.delete(p); done.gone.push(p); } catch (e) { this.again = true; }
      }
      // both have in common now what was sent, what came and what was alike
      const got = new Set(done.got);
      for (const [p, l] of local) {
        if (later.has(p) || (came.has(p) && !got.has(p) && !l.dir)) continue;
        const again = !came.has(p) && hot(l);
        if (again) this.again = true;
        this.base.set(p, again ? { ...l, hot: true } : l);
      }
      for (const p of [...this.base.keys()]) if (!local.has(p) && !later.has(p)) this.base.delete(p);
      if (this.versions) { await this.versions.moved(moved); await this.versions.add(old); }
    } catch (e) {
      for (const p of told) this.told.add(p);
      for (const [p, list] of handed) this.handed.set(p, [...list, ...(this.handed.get(p) || [])]);
      if (times !== gone) throw e;   // (taken back as the page went: all of it once more when it is shown)
      // no room: the versions of files make some, the oldest first, and it is tried again
      if (e && e.name === 'QuotaExceededError' && this.versions && await this.versions.shrink()) { this.again = true; return null; }
      this._tell('failed', e);
      throw e;
    }
    if (this.channel && (done.sent.length || done.dropped.length)) this.channel.postMessage({ changed: [...done.sent, ...done.dropped] });
    if (done.got.length || done.gone.length || done.clashes.length) this.onChange(done);
    return done;
  }

  /* What the file at path has, or those in that folder have, that is not kept yet and is worth a version when it is changed or
     deleted (why). Taken before that is done at the person's command, and given to passed() afterwards: the next sync finds
     only what has come in its place. */
  fresh(path, why = 'changed') {
    const out = [];
    if (this.over || !this.versions || !`${path}/`.startsWith(`${this.root}/`)) return out;
    let at = null, sum = 0;
    try { at = this._stat(path); } catch (e) { return out; }
    for (const [p, l] of at.dir ? this._local(path) : [[path, at]]) {
      const b = this.base.get(p);
      if (l.dir || !this.versions.wants(p, l.size, why) || (b && !b.dir && !b.hot && b.t === l.t && b.size === l.size && b.ino === l.ino)) continue;
      sum += l.size;
      if (sum > this.versions.MOST_ALL) break;
      const e = this._entry(p, l);
      if (e) out.push({ path: p, entry: e });
    }
    return out;
  }

  /* ... and what of it is no longer there goes to the versions. */
  passed(list) {
    const old = [];
    for (const { path, entry } of list) {
      let now = null;
      try { now = this._entry(path, this._stat(path)); } catch (e) { /* deleted */ }
      if (now && same(now.contents, entry.contents)) continue;
      old.push({ path, entry, why: now ? 'changed' : 'deleted' });
      this.handed.set(path, [...(this.handed.get(path) || []), { contents: entry.contents, at: this.versions.now() }]);
    }
    if (old.length) this.versions.add(old);
  }

  /* What was changed here and is not kept yet, whole: { put: [{ path, was, timestamp, mode, contents }], drop: [{ path,
     was }], left: [path] }; null when there is nothing. was: the time of what is kept, as far as is known here; left: what
     there was no room for, beyond so many bytes. */
  unkept(most = 32 * 1024 * 1024) {
    if (this.over) return null;
    const local = this._local(), todo = plan(this.base, local, this.base), was = (p) => this.base.get(p)?.t;
    if (!todo.put.length && !todo.drop.length) return null;
    const out = { put: [], drop: todo.drop.map((path) => ({ path, was: was(path) })), left: [] };
    let sum = 0;
    for (const path of todo.put) {
      const l = local.get(path);
      if (sum + l.size > most && !l.dir) { out.left.push(path); continue; }
      const e = this._entry(path, l);
      if (e) { out.put.push({ path, was: was(path), ...e }); sum += l.size; }
    }
    return out;
  }

  /* What the store of another worker had not kept, as if it were changed here. Where the file has been changed elsewhere
     since, the later one stands, and the other goes to its versions. */
  adopt({ put, drop }) {
    const FS = this.FS, old = [];
    for (const { path, was, ...e } of put) {
      const b = this.base.get(path), t = new Date(e.timestamp).getTime();
      if (!e.contents) { if (!b) this._write(path, e); continue; }
      if (b && (b.dir || (b.t !== was && b.t > t))) { old.push({ path, entry: e, why: 'clash' }); continue; }
      const there = b && this._entry(path, b);
      if (there && same(there.contents, e.contents)) continue;
      this._write(path, e);
      if (b && b.t === t) FS.utime(path, t + 1, t + 1);     // (written twice within a millisecond: a time of its own)
    }
    for (const { path, was } of drop) {
      const b = this.base.get(path);
      if (b && b.t === was) try { if (b.dir) FS.rmdir(path); else FS.unlink(path); } catch (e) { /* something new is in that folder */ }
    }
    if (old.length && this.versions) this.versions.add(old);
    this.soon(0);
  }

  /* How many files and folders there are, their bytes, and the largest files: [path, bytes]. Dot files are the page's own. */
  usage(most = 8) {
    const list = [...this._local()].filter(([p]) => !p.slice(this.root.length + 1).split('/').some((n) => n.startsWith('.')));
    const files = list.filter(([, e]) => !e.dir);
    return {
      files: files.length, folders: list.length - files.length, bytes: files.reduce((s, [, e]) => s + e.size, 0),
      largest: files.filter(([, e]) => e.size > 50000).sort((a, b) => b[1].size - a[1].size).slice(0, most).map(([p, e]) => [p, e.size]),
    };
  }

  _stat(p) { const st = this.FS.lstat(p), dir = this.FS.isDir(st.mode); return dir ? { dir, t: 0, size: 0, mode: st.mode } : { dir, t: new Date(st.mtime).getTime(), size: st.size, ino: st.ino, mode: st.mode }; }

  /* A file or folder in memory as it is kept; null when it is no longer there. */
  _entry(p, l) {
    const FS = this.FS;
    try {
      if (l.dir) return { timestamp: new Date(FS.lstat(p).mtime), mode: l.mode };
      return { timestamp: new Date(l.t), mode: l.mode, contents: FS.readFile(p, { encoding: 'binary' }) };
    } catch (e) { return null; }
  }
}

/* ---- a folder of the computer ------------------------------------------------------------------------
   A folder in memory in step with one on the disk that the person has given the page (File System Access). The disk is
   not the page's alone: of each file is known which time and size the disk gave it when the two were alike the last time,
   and one that has others by now was changed by another program. What is changed here is written in a moment; what is
   changed there is seen where the browser tells of it (FileSystemObserver), and when the page asks for a look.

   They are the person's own files: one is written whole beside the old one and then put in its place; what a text was is
   put among the versions first, and so is a file that is to go; and when a program here has deleted many, the person is
   asked before they go from the disk. A file's bytes are read when somebody first asks for them, so that a large folder
   opens at once, and what a cloud service has not fetched yet stays there. */
const JUNK = /^(?:\..*|~\$.*|node_modules|__pycache__|Thumbs\.db|desktop\.ini|.*\.crswap)$/i;      // left alone, on both sides
const SYSTEM = /^(?:\.DS_Store|\.localized|\._.*|Thumbs\.db|desktop\.ini)$/i;                       // ... of these, what goes with its folder
const up = (p) => p.slice(0, p.lastIndexOf('/'));
const last = (p) => p.slice(p.lastIndexOf('/') + 1);
const missing = (e) => !!e && e.name === 'NotFoundError';
const closed = (e) => !!e && /^(NotAllowedError|SecurityError)$/.test(e.name);

/* What an error of the disk's means, in words for the person. */
const BECAUSE = {
  NotAllowedError: 'the browser does not let the page into it',
  SecurityError: 'the browser does not let the page into it',
  NotFoundError: 'it is no longer there',
  NoModificationAllowedError: 'another program has it open, or it may not be changed',
  NotReadableError: 'it cannot be read',
  QuotaExceededError: 'there is no room left on the disk',
  AbortError: 'the browser refused it',
  TypeError: 'nothing can have that name there',
};
export const because = (e) => (e && BECAUSE[e.name]) || (e && e.message) || String(e);

export class DiskStore extends HomeStore {
  constructor({ handle, onAsk = () => {}, ...o }) {
    super({ channel: `pylab-disk:${o.root}`, ...o });
    this.handle = handle;
    this.onAsk = onAsk;              // (paths): a program has deleted these; answer() says whether they go
    this.handles = new Map();        // path -> what the disk's folder or file is reached by
    this.nodes = new Map();          // path -> the file here whose bytes are still to be read from there
    this.refused = new Map();        // path -> { t, size, why }: what the disk would not have, as it was then
    this.allowed = [];               // what the person has deleted here themselves
    this.asking = null;              // the files it is asked about
    this.sees = false;               // whether a look at the disk is under way
    this.full = true;                // all of the disk is looked at in the next sync,
    this.hints = new Set();          // or only what is told of
    this.stale = false;              // a look is due, when there is time for it or a program is to run
    this.watch = null;
    this.MOST = 10000;               // so many files and folders at most
    this.MANY = 10;                  // more than these deleted at once: it is asked
  }

  async load() {
    const seen = await this._look();
    this.FS.mkdirTree(this.root);
    for (const [p, r] of seen) this._take(p, r);
    this.over = false;
    this.full = false;
    if (typeof BroadcastChannel === 'function') {
      this.channel = new BroadcastChannel(this.name);
      this.channel.onmessage = () => { this.full = true; this.soon(60); };
    }
    if (typeof FileSystemObserver === 'function') {
      try {
        this.watch = new FileSystemObserver((records) => this._told(records));
        await this.watch.observe(this.handle, { recursive: true });
      } catch (e) { this.watch = null; }
    }
    const all = [...this.base.values()];
    return { files: all.filter((b) => !b.dir).length, folders: all.filter((b) => b.dir).length };
  }

  close() {
    super.close();
    this._unwatch();
  }

  _mine() { try { return this.unsent().some((p) => !this.refused.has(p)); } catch (e) { return false; } }

  /* The files that are here as the disk does not have them. */
  unsent() {
    const out = [];
    for (const [p, l] of this._local()) {
      const b = this.base.get(p);
      if (!l.dir && !l.unread && (!b || b.dir || b.t !== l.t || b.size !== l.size || b.ino !== l.ino)) out.push(p);
    }
    return out;
  }

  /* Whether something there is still to be looked at. */
  get unseen() { return !!(this.sees || this.full || this.stale || this.hints.size); }

  /* For a program that is to run: what is known until now to have changed there, or was to be looked at, has been seen. (A
     look under way may have passed a file before it was changed: what is asked for meanwhile comes in the one after it. A
     disk in trouble, which is told of, is not asked again and again.) */
  async looked() {
    if (this.stale) this.full = true;
    for (let k = 0, ok = true; ok && k < 4 && this.unseen; k += 1) ok = await (this.busy || this.sync()).then(() => true, () => false);
  }

  look() {
    this.full = true;
    return this.busy ? this.busy.catch(() => {}).then(() => this.sync()) : this.sync();
  }

  /* What was changed here until now is on the disk; an error says why one path is not. */
  async settle(path = '') {
    if (this.busy) await this.busy.catch(() => {});
    await this.sync();
    for (const [p, r] of this.refused) if (path && (p === path || p.startsWith(`${path}/`))) throw new Error(r.why);
  }

  allow(path) { this.allowed.push(path); }

  answer(yes) {
    const all = this.asking;
    this.asking = null;
    if (!all) return null;
    // (what is to stay is unknown here now: so the look finds it new on the disk, and it comes back)
    if (yes) this.allowed.push(...all); else for (const p of all) this.base.delete(p);
    return this.look();
  }

  /* What the browser tells of changes there (this page's own among them): of a file, which; of a folder that came, went or
     moved, that all is to be looked at. */
  _told(records) {
    const at = (parts) => [this.root, ...parts].join('/').normalize('NFC');
    for (const r of records) {
      const parts = r.relativePathComponents || [], from = r.relativePathMovedFrom;
      const paths = [parts, from || []].filter((x) => x.length).map(at).filter((p) => !this._junk(p));
      if (r.type === 'errored') { this._unwatch(); this.full = true; } else if (r.type === 'unknown') this.full = true;
      else if (!paths.length) continue;
      else if (r.changedHandle && r.changedHandle.kind === 'file') for (const p of paths) this.hints.add(p);
      else if (r.type !== 'modified') this.full = true;
    }
    if (this.full || this.hints.size) this.soon(250);
  }

  _unwatch() {
    if (this.watch) try { this.watch.disconnect(); } catch (e) { /* it is over */ }
    this.watch = null;
  }

  _junk(p) { return p.slice(this.root.length + 1).split('/').some((n) => JUNK.test(n)); }

  _local() {
    const out = super._local();
    for (const [p, l] of [...out]) { if (this._junk(p)) out.delete(p); else if (!l.dir && this._unread(p, l.ino)) l.unread = true; }
    return out;
  }

  /* Whether no program here has read or changed the file at p since it came from the disk. */
  _unread(p, ino) { const node = this.nodes.get(p); return !!node && !!node.later && node.id === ino; }

  /* ---- the disk ---- */
  /* All that is there: path -> { dir, rt, rsize, handle, file }; closed: a file that cannot be read now. */
  async _look() {
    const out = new Map();
    const walk = async (dir, handle) => {
      const files = [], folders = [];
      try {
        for await (const h of handle.values()) {
          const name = h.name.normalize('NFC');
          if (JUNK.test(name)) continue;
          (h.kind === 'directory' ? folders : files).push([`${dir}/${name}`, h]);
          if (out.size + files.length + folders.length > this.MOST) throw Object.assign(new Error(`it holds more than ${this.MOST.toLocaleString('en')} files`), { name: 'TooManyError' });
        }
      } catch (e) {
        if (dir === this.root || e.name === 'TooManyError' || await this._lost(e)) throw e;
        if (missing(e)) { out.delete(dir); return; }
        // (a folder in it that cannot be read now: what is known of it stands)
        for (const [p, b] of this.base) if (p.startsWith(`${dir}/`)) out.set(p, { dir: b.dir, rt: b.rt, rsize: b.rsize, handle: this.handles.get(p) });
        return;
      }
      for (let i = 0; i < files.length; i += 32) await Promise.all(files.slice(i, i + 32).map(async ([p, h]) => { out.set(p, await this._file(h) || { closed: true }); }));
      for (const [p, h] of folders) { out.set(p, { dir: true, handle: h }); await walk(p, h); }
    };
    await walk(this.root, this.handle);
    // (a disk that was taken out in the meantime has not had its files deleted)
    if ([...this.base.keys()].some((p) => !out.has(p))) await this.handle.values().next();
    return out;
  }

  /* After an error with one file: whether the page is shut out of the whole folder. */
  async _lost(e) {
    if (!closed(e)) return false;
    return !this.handle.queryPermission || this.handle.queryPermission({ mode: 'readwrite' }).then((p) => p !== 'granted', () => true);
  }

  async _file(handle) {
    try { const file = await handle.getFile(); return { dir: false, rt: file.lastModified, rsize: file.size, handle, file }; } catch (e) {
      if (closed(e)) throw e;
      return null;
    }
  }

  /* What is at one path there, or null. */
  async _see(p) {
    const had = this.handles.get(p);
    if (had && had.kind === 'file') { const r = await this._file(had); if (r) return r; this.handles.delete(p); }
    const dir = await this._folder(up(p), false);
    if (!dir) return null;
    for (const n of new Set([last(p), last(p).normalize('NFD')])) {
      try { const r = await this._file(await dir.getFileHandle(n)); if (r) return r; } catch (e) {
        if (closed(e)) throw e;
        if (e.name === 'TypeMismatchError') return { dir: true, handle: await dir.getDirectoryHandle(n) };
      }
    }
    return null;
  }

  /* The changed paths, here or as told, as they are there now; all others as they were. */
  async _glance(local) {
    const out = new Map(), changed = new Set(this.hints);
    this.hints.clear();
    for (const [p, b] of this.base) {
      out.set(p, b.dir ? { dir: true, handle: this.handles.get(p) } : { dir: false, rt: b.rt, rsize: b.rsize, handle: this.handles.get(p) });
      if (!local.has(p)) changed.add(p);
    }
    for (const [p, l] of local) { const b = this.base.get(p); if (!b || (!l.dir && (b.dir || b.hot || b.t !== l.t || b.size !== l.size || b.ino !== l.ino))) changed.add(p); }
    const twins = new Map([...this.base.keys()].map((p) => [p.toLowerCase(), p]));
    for (const p of changed) {
      if (this._junk(p)) continue;
      // (a disk that does not tell a from A finds one under the other's name)
      const twin = twins.get(p.toLowerCase());
      const r = twin && twin !== p ? null : await this._see(p);
      if (r) out.set(p, r); else out.delete(p);
    }
    return out;
  }

  async _folder(p, make) {
    if (p === this.root) return this.handle;
    const had = this.handles.get(p);
    if (had) return had;
    const above = await this._folder(up(p), make);
    if (!above) return null;
    for (const n of new Set([last(p), last(p).normalize('NFD')])) {
      try { const h = await above.getDirectoryHandle(n); this.handles.set(p, h); return h; } catch (e) { if (closed(e)) throw e; }
    }
    if (!make) return null;
    const h = await above.getDirectoryHandle(last(p), { create: true });
    this.handles.set(p, h);
    return h;
  }

  /* A path of the disk into memory. */
  _take(p, r) {
    const FS = this.FS;
    if (r.closed) return false;
    try {
      let st = null;
      try { st = this._stat(p); } catch (e) { /* new here */ }
      if (r.dir) {
        if (st && !st.dir) return false;
        FS.mkdirTree(p);
        this.base.set(p, { dir: true, t: 0, size: 0 });
      } else {
        if (st && st.dir) return false;
        FS.mkdirTree(up(p));
        // (a file of its own: a program that has the former one open reads on in that)
        if (st) FS.unlink(p);
        this._later(p, r.file);
        FS.utime(p, r.rt, r.rt);
        // (written there in this very moment: it may be written here within the same millisecond)
        const now = Date.now();
        this.base.set(p, { ...this._stat(p), rt: r.rt, rsize: r.rsize, hot: r.rt > now - 2 && r.rt < now + 1000 });
      }
      this.handles.set(p, r.handle);
      return true;
    } catch (e) { return false; }
  }

  /* A file here whose bytes are read from the disk's when they are first asked for. */
  _later(p, file) {
    const FS = this.FS;
    FS.writeFile(p, new Uint8Array(0));
    this.nodes.delete(p);
    if (!file.size) return;
    const node = FS.lookupPath(p).node, { stream_ops: stream, node_ops: ops } = node;
    const fill = (data) => { node.later = null; if (this.nodes.get(p) === node) this.nodes.delete(p); node.stream_ops = stream; node.node_ops = ops; node.contents = data; node.usedBytes = data.length; };
    const load = () => {
      if (!node.later) return;
      let data;
      try { data = new Uint8Array(new FileReaderSync().readAsArrayBuffer(node.later)); } catch (e) {
        // (another program has changed it since: what is there now comes with the next look)
        this.full = true;
        this.soon(0);
        throw new FS.ErrnoError(29);
      }
      fill(data);
    };
    const first = (fn) => (...a) => { load(); return fn(...a); };
    node.later = file;
    node.load = load;
    node.usedBytes = file.size;
    node.stream_ops = { ...stream, read: first(stream.read), write: first(stream.write), mmap: first(stream.mmap), msync: first(stream.msync) };
    node.node_ops = { ...ops, setattr: (n, attr) => { if (attr.size === 0 && node.later) fill(new Uint8Array(0)); else if (attr.size !== undefined) load(); return ops.setattr(n, attr); } };
    this.nodes.set(p, node);
    this._careful(node.parent);
  }

  /* What goes by another name, or to another folder, has its bytes read before: the disk has it under the old name only, and
     not for long. (So a file still to be read is always where the disk has it.) */
  _careful(dir) {
    const FS = this.FS, top = FS.lookupPath(up(this.root)).node, MUCH = 1e9;
    const unread = (n, out = []) => { if (n.later) out.push(n); else if (FS.isDir(n.mode)) for (const k of Object.keys(n.contents)) unread(n.contents[k], out); return out; };
    for (let d = dir; d && !d.careful; d = d === top ? null : d.parent) {
      const ops = d.node_ops;
      d.careful = true;
      d.node_ops = {
        ...ops,
        rename: (node, to, name) => {
          const list = unread(node);
          if (list.reduce((s, n) => s + n.usedBytes, 0) > MUCH) throw new FS.ErrnoError(22);       // (File too large)
          for (const n of list) n.load();
          return ops.rename(node, to, name);
        },
      };
    }
  }

  /* Whether the disk's file is still as it was when it was looked at. If not, another program has just changed it: then
     nothing is done to it now, and all is looked at again. */
  async _as(r) {
    const now = await this._file(r.handle);
    if (now && now.rt === r.rt && now.rsize === r.rsize) return true;
    this.full = this.again = true;
    return false;
  }

  /* A file here written to the disk, whole; was: what is there now, null when nothing is. The answer is how it is there then,
     or null when another program was quicker. (The browser writes beside the file, and puts that in its place at the end:
     so the last look is just before that.) */
  async _put(p, contents, was) {
    let dir = null, h = was && was.handle;
    if (!h) {
      for (let again = false; !h; again = true) {
        try {
          dir = await this._folder(up(p), true);
          if (await dir.getFileHandle(last(p)).catch((e) => { if (e.name === 'NotFoundError') return null; throw e; })) { this.full = this.again = true; return null; }
          h = await dir.getFileHandle(last(p), { create: true });
        } catch (e) {
          // (its folder was deleted there meanwhile: made anew)
          if (again || !missing(e)) throw e;
          for (const q of [...this.handles.keys()]) if (p.startsWith(`${q}/`)) this.handles.delete(q);
        }
      }
      was = await this._file(h);
      if (!was || was.rsize) { this.full = this.again = true; return null; }           // (another program has written it since)
    }
    let done = false, w = null;
    try {
      w = await h.createWritable();
      await w.write(contents);
      if (!await this._as(was)) return null;
      await w.close();
      done = true;
    } catch (e) {
      if (!missing(e)) throw e;
      this.full = this.again = true;
      return null;
    } finally {
      if (!done) {
        if (w) await w.abort().catch(() => {});
        // (the empty file made for it would be taken for a later one)
        if (dir) { const now = await this._file(h).catch(() => null); if (now && now.rsize === 0 && now.rt === was.rt) await dir.removeEntry(h.name).catch(() => {}); }
      }
    }
    this.handles.set(p, h);
    // (and it is read again, unless it is large: another program may have been there at once)
    const r = await this._file(h);
    const back = r && r.rsize === contents.length ? (r.rsize > 2e6 ? contents : await r.file.arrayBuffer().then((b) => new Uint8Array(b), () => null)) : null;
    if (!back || !same(back, contents)) { this.full = this.again = true; return null; }
    return r;
  }

  /* ---- both ---- */
  async _sync() {
    if (this.over) return null;
    const FS = this.FS;
    const done = { got: [], gone: [], sent: [], dropped: [], clashes: [], refused: [] };
    const began = Date.now(), full = this.full;
    const hot = (l) => !l.dir && l.t > began - 2 && l.t < began + 1000;
    this.full = false;
    if (full) this.stale = false;
    this.sees = full || this.hints.size > 0;
    const allowed = [...this.allowed];
    try {
      try { FS.lstat(this.root); } catch (e) { FS.mkdirTree(this.root); }        // (a program deleted it with all that was in it)
      const local = this._local();
      for (const [p, l] of local) if (l.unread && !hot(l) && (this.base.get(p) || {}).hot) this.base.get(p).hot = false;
      if (full) this.hints.clear();
      const seen = full ? await this._look() : await this._glance(local);
      const remote = new Map();
      for (const [p, r] of seen) {
        const b = this.base.get(p);
        if (r.closed) { if (b) { remote.set(p, b); seen.set(p, { ...b, handle: this.handles.get(p) }); } continue; }
        // (a time that no file here has, for one that is new there or has changed)
        remote.set(p, r.dir ? { dir: true, t: 0 } : { dir: false, t: b && !b.dir && b.rt === r.rt && b.rsize === r.rsize ? b.t : r.rt + 0.25 });
      }
      const todo = plan(this.base, local, remote);
      const work = todo.put.length + todo.drop.length + todo.clash.length;
      if (work) this._tell('writing');

      const have = (p, l, r) => { if (hot(l)) this.again = true; this.base.set(p, { ...l, rt: r.rt, rsize: r.rsize, hot: hot(l) }); this.refused.delete(p); };
      const still = (p) => {
        const l = local.get(p);
        let st = null;
        try { st = this._stat(p); } catch (e) { /* not there */ }
        return l ? !!st && st.dir === l.dir && (l.dir || (st.t === l.t && st.size === l.size && st.ino === l.ino && (!hot(l) || this._unread(p, l.ino)))) : !st;
      };
      const version = async (path, contents, t, why) => { if (this.versions && this.versions.wants(path, contents.length, why)) await this.versions.add([{ path, entry: { timestamp: new Date(t), contents }, why }]); };
      // (by: what is in the way there; once that is gone, it is tried again)
      const refuse = (p, l, why, by = '') => { this.refused.set(p, { t: l.t, size: l.size, why, by }); done.refused.push([p, why]); };
      // (nothing more is to be done while the disk is not to be had: what is here stays, and is tried again)
      const hard = async (e) => (e && e.name === 'QuotaExceededError') || this._lost(e);
      // (as they were when it was looked at; null when another program has changed it since: then it is looked at again)
      const bytes = async (r) => {
        try { return new Uint8Array(await r.file.arrayBuffer()); } catch (e) {
          if (closed(e)) throw e;
          const now = await this._file(r.handle);
          if (now && now.rt === r.rt && now.rsize === r.rsize) throw e;
          this.full = this.again = true;
          return null;
        }
      };

      for (const [p, l] of local) if (l.dir && !this.base.has(p) && seen.get(p)?.dir) { this.base.set(p, { dir: true, t: 0, size: 0 }); this.handles.set(p, seen.get(p).handle); }

      // what is deleted here: of files that have another name now, which; of many deleted by a program, whether they are to go
      const named = new Map();
      for (const [q, l] of local) if (!l.dir && !this.base.has(q)) named.set(l.ino, q);
      const under = (p, list) => list.some((a) => p === a || p.startsWith(`${a}/`));
      if (this.asking) for (const p of [...this.asking]) if (!todo.drop.includes(p)) this.asking.delete(p);
      if (this.asking && !this.asking.size) this.asking = null;
      if (!this.asking) {
        const lost = todo.drop.filter((p) => { const b = this.base.get(p); return b && !b.dir && !named.has(b.ino) && !under(p, allowed); });
        if (lost.length > this.MANY) { this.asking = new Set(lost); this.onAsk(lost); }
      }
      const drops = !this.asking ? todo.drop : todo.drop.filter((p) => !this.asking.has(p) && ![...this.asking].some((a) => a.startsWith(`${p}/`)));
      for (const [p, no] of this.refused) if (!local.has(p) || (no.by && (!seen.has(no.by) || drops.includes(no.by)))) this.refused.delete(p);

      const drop = async (p) => {
        const b = this.base.get(p);
        if (!b) return;
        const dir = await this._folder(up(p), false), h = this.handles.get(p) || (seen.get(p) || {}).handle;
        if (dir && h) {
          if (b.dir) {
            const rest = [];
            try { for await (const n of h.keys()) rest.push(n); } catch (e) { if (!missing(e)) throw e; }
            // (with files of its own that are left alone here, or some that another program has just put there, it stays)
            if (!rest.every((n) => SYSTEM.test(n))) { this.base.delete(p); return; }
            try {
              for (const n of rest) await h.removeEntry(n);
              await dir.removeEntry(h.name);
            } catch (e) { if (e && e.name === 'InvalidModificationError') { this.base.delete(p); this.full = this.again = true; return; } if (!missing(e)) throw e; }
          } else {
            const r = await this._file(h);
            if (r && (r.rt !== b.rt || r.rsize !== b.rsize)) { this.full = this.again = true; return; }       // (changed there just now: it stays)
            const to = named.get(b.ino);
            if (to && !this.base.has(to)) return;                                                             // (not there under its new name yet)
            if (r) {
              if (!to && this.versions && this.versions.wants(p, r.rsize, 'deleted')) {
                const old = await bytes(r);
                if (!old) return;
                await version(p, old, r.rt, 'deleted');
                if (!await this._as(r)) return;
              }
              try { await dir.removeEntry(h.name); } catch (e) { if (!missing(e)) throw e; }
            }
            if (to && this.versions) await this.versions.moved([[p, to]]);
          }
        }
        this.base.delete(p);
        this.handles.delete(p);
        done.dropped.push(p);
      };

      const put = async (p) => {
        const l = local.get(p), no = this.refused.get(p);
        if (!l || (no && no.t === l.t && no.size === l.size)) return;
        const under = [...this.refused.keys()].find((q) => p.startsWith(`${q}/`));
        if (under) { const { why, by } = this.refused.get(under); refuse(p, l, why, by); return; }
        const twin = twins.get(p.toLowerCase());
        try {
          if (twin && twin !== p && !seen.has(p) && await this._see(p)) { refuse(p, l, `on this disk it cannot be beside ${last(twin)}`, twin); return; }
          if (l.dir) {
            const r = seen.get(p);
            if (r && !r.dir) { refuse(p, l, `${last(p)} is a file on the disk`, p); return; }
            await this._folder(p, true);
            this.base.set(p, { dir: true, t: 0, size: 0 });
            done.sent.push(p);
            return;
          }
          const was = seen.get(p);
          if (was && was.dir) { refuse(p, l, `${last(p)} is a folder on the disk`, p); return; }
          const mine = this._entry(p, l);
          if (!mine) { this.again = true; return; }                      // (a program has just deleted it)
          let r = null;
          if (was) {
            r = await this._file(was.handle);
            if (!r || r.rt !== was.rt || r.rsize !== was.rsize) { this.full = this.again = true; return; }      // (changed there just now)
            if (r.rsize <= Math.max(this.versions ? this.versions.MOST_TEXT : 0, r.rsize === l.size ? Infinity : 0)) {
              const old = await bytes(r);
              if (!old) return;
              if (same(old, mine.contents)) { have(p, l, r); return; }
              await version(p, old, r.rt, 'changed');
            }
          }
          r = await this._put(p, mine.contents, r);
          if (!r) return;
          have(p, l, r);
          done.sent.push(p);
        } catch (e) {
          if (await hard(e)) throw e;
          refuse(p, l, because(e));
        }
      };
      // (Name.m to name.m, and folders so: the one goes before the other comes, as they may be one on the disk. The bytes are
      // here, and among the versions.)
      const twins = new Map([...seen.keys()].map((p) => [p.toLowerCase(), p]));
      const early = new Set(), folders = [];
      for (const p of todo.put) {
        const q = twins.get(p.toLowerCase()), l = local.get(p);
        if (!q || q === p || !l || !drops.includes(q)) continue;
        if (l.dir) { folders.push(q); continue; }
        if (!this._entry(p, l)) continue;
        const b = this.base.get(q), r = b && !b.dir ? await this._see(q) : null;
        if (!r || r.dir || r.rt !== b.rt || r.rsize !== b.rsize) continue;
        const old = await bytes(r).catch(() => null);
        if (!old) continue;
        await version(q, old, r.rt, 'deleted');
        const dir = await this._folder(up(q), false);
        if (!dir || !await this._as(r)) continue;
        try { await dir.removeEntry(r.handle.name); } catch (e) { if (!missing(e)) throw e; }
        early.add(q);
        this.base.delete(q);
        this.handles.delete(q);
        twins.delete(p.toLowerCase());
        done.dropped.push(q);
      }
      for (const q of folders.reverse()) { await drop(q); early.add(q); if (!await this._see(q)) twins.delete(q.toLowerCase()); }
      for (const p of todo.put) await put(p);
      for (const p of drops) if (!early.has(p)) { try { await drop(p); } catch (e) { if (await hard(e)) throw e; done.refused.push([p, `it could not be deleted: ${because(e)}`]); this.base.delete(p); } }

      for (const p of [...todo.clash, ...todo.alike]) {
        const l = local.get(p), r = seen.get(p);
        if (!r || !r.file) continue;
        if (l.dir || r.dir) { if (!this.refused.has(p)) refuse(p, l, `${last(p)} is a ${l.dir ? 'file' : 'folder'} on the disk`, p); continue; }
        const mine = this._entry(p, l);
        if (!mine) { this.again = true; continue; }
        try {
          const theirs = await bytes(r);
          if (!theirs) continue;
          this.handles.set(p, r.handle);
          if (same(mine.contents, theirs)) { have(p, l, r); continue; }
          if (l.t >= r.rt) { await version(p, theirs, r.rt, 'clash'); const now = await this._put(p, mine.contents, r); if (!now) continue; have(p, l, now); done.sent.push(p); }
          else { if (!still(p)) { this.again = true; continue; } await version(p, mine.contents, l.t, 'clash'); if (still(p) && this._take(p, r)) done.got.push(p); else this.again = true; }
          done.clashes.push(p);
        } catch (e) {
          if (await hard(e)) throw e;
          refuse(p, l, because(e));
        }
      }
      for (const p of todo.get) {
        const r = seen.get(p), l = local.get(p);
        if (!r) continue;
        if (!still(p)) { this.again = true; continue; }
        if (!r.dir && !r.file) Object.assign(r, await this._file(r.handle) || { closed: true });
        // (what a text was that has been read or written here is kept: another program may have written over it unseen)
        if (l && !l.dir && r.file && !this._unread(p, l.ino) && this.versions && this.versions.wants(p, l.size, 'changed')) {
          const theirs = r.rsize === l.size ? await bytes(r).catch(() => null) : null, mine = this._entry(p, l);
          if (mine && !same(mine.contents, theirs)) await version(p, mine.contents, l.t, 'changed');
          if (!still(p)) { this.again = true; continue; }
        }
        if (this._take(p, r) && !(r.dir && l && l.dir)) done.got.push(p);
      }
      for (const p of todo.gone) {
        if (!still(p)) { this.again = true; continue; }
        const l = local.get(p);
        // (of a text that was read here there is what it was)
        if (!l.dir && !this._unread(p, l.ino)) {
          const mine = this._entry(p, l);
          if (mine) await version(p, mine.contents, l.t, 'deleted');
          if (!still(p)) { this.again = true; continue; }                  // (a program has written it again meanwhile)
        }
        try { if (l.dir) FS.rmdir(p); else FS.unlink(p); this.base.delete(p); this.handles.delete(p); this.nodes.delete(p); done.gone.push(p); } catch (e) { this.again = true; }
      }
      if (!this.asking) this.allowed = this.allowed.filter((a) => !allowed.includes(a));
      this._kept();
    } catch (e) {
      this.full = true;                  // (what was not seen to its end is looked at anew)
      const there = await this.handle.values().next().then(() => true, () => false);
      this._tell(there && !await this._lost(e) ? 'failed' : 'closed', e);
      throw e;
    } finally { this.sees = false; }
    if (this.channel && (done.sent.length || done.dropped.length)) this.channel.postMessage({ changed: true });
    if (done.got.length || done.gone.length || done.clashes.length || done.refused.length) this.onChange(done);
    return done;
  }
}

function same(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return false;
  return true;
}

/* ---- what files were ---------------------------------------------------------------------------------
   A database of its own: 'about' holds { id, path, t, until, why, size } for each version (t: when that text was saved,
   until: when it was replaced or deleted), 'data' the bytes under the same id. */
const MINUTE = 60e3, HOUR = 60 * MINUTE, DAY = 24 * HOUR;

/* Which versions of one file stay, given the times they were replaced at (newest first): all of the last hour, then one an
   hour for a day, then one a day for 60 days; at most `most`. Those that go. */
export function thin(list, now, most = 60) {
  const out = [], kept = new Set();
  let n = 0;
  for (const v of [...list].sort((a, b) => b.until - a.until)) {
    const age = now - v.until;
    const slot = age < HOUR ? `v${v.id}` : age < DAY ? `h${Math.floor(v.until / HOUR)}` : `d${Math.floor(v.until / DAY)}`;
    if (age > 60 * DAY || kept.has(slot) || n >= most) { out.push(v); continue; }
    kept.add(slot);
    n += 1;
  }
  return out;
}

export class Versions {
  constructor({ name = 'pylab-versions', now = () => Date.now() } = {}) {
    this.now = now;
    this.kept = new Base(name, 1, (db) => {
      db.createObjectStore('about', { keyPath: 'id', autoIncrement: true }).createIndex('path', 'path');
      db.createObjectStore('data');
    });
    this.TEXT = /\.(m|txt|md|json|csv|tsv|dat|xml|html?|fis|inp|ini|cfg|tex)$/i;
    this.MOST_TEXT = 1024 * 1024;           // a version of a file that was changed,
    this.MOST_GONE = 20 * 1024 * 1024;      // and of one that was deleted, may be so large
    this.MOST_ONE = 8 * 1024 * 1024;        // those of one file together (results that a program writes over and over)
    this.MOST_ALL = 80 * 1024 * 1024;       // and all of them
    this.GONE_FOR = 30 * DAY;
  }

  /* One transaction over what is told of the versions, and over their texts: fn(about, data). */
  _read(fn) { return this.kept.ask(['about', 'data'], 'readonly', (t) => fn(t.objectStore('about'), t.objectStore('data'))); }
  _change(fn) { return this.kept.ask(['about', 'data'], 'readwrite', (t) => fn(t.objectStore('about'), t.objectStore('data'))); }

  /* Whether a file is worth a version: programs and text when they are changed (not the results that a program writes anew
     at each run), anything but the largest when it is deleted. The page's own notes (dot files) are not. */
  wants(path, size, why) {
    if (path.split('/').some((n) => n.startsWith('.'))) return false;
    if (why === 'deleted') return size <= this.MOST_GONE;
    return this.TEXT.test(path) && size <= this.MOST_TEXT;
  }

  async add(items) {
    if (!items.length) return;
    try {
      const now = this.now();
      await this._change(async (about, data) => {
        for (const { path, entry, why, until = now } of items) {
          const was = new Date(entry.timestamp).getTime();
          const id = await asked(about.add({ path, t: was, until, why, size: entry.contents.length }));
          data.put(entry.contents, id);
        }
      });
      await this.tidy(new Set(items.map((x) => x.path)));
    } catch (e) { /* no room, or no IndexedDB: the files themselves are kept or not, which is told elsewhere */ }
  }

  /* Old ones out: of the paths given thinned by age, and of all those that are too old, or the oldest when they take too much room. */
  tidy(paths) {
    return this._change(async (about, data) => {
      const all = await asked(about.getAll());
      const now = this.now();
      const go = new Set();
      for (const p of paths) {
        const its = all.filter((x) => x.path === p && x.why !== 'deleted');
        for (const v of thin(its, now)) go.add(v.id);
        let sum = 0;
        for (const v of its.filter((x) => !go.has(x.id)).sort((a, b) => b.until - a.until)) { sum += v.size; if (sum > this.MOST_ONE) go.add(v.id); }
      }
      for (const v of all) if (now - v.until > (v.why === 'deleted' ? this.GONE_FOR : 60 * DAY)) go.add(v.id);
      let room = 0;
      for (const v of all.filter((x) => !go.has(x.id)).sort((a, b) => b.until - a.until)) { room += v.size; if (room > this.MOST_ALL) go.add(v.id); }
      for (const id of go) { about.delete(id); data.delete(id); }
    });
  }

  /* Room for the files themselves: the older half of the versions out. False when there is none left to take. */
  async shrink() {
    try {
      return await this._change(async (about, data) => {
        const all = (await asked(about.getAll())).sort((a, b) => a.until - b.until);
        for (const v of all.slice(0, Math.ceil(all.length / 2))) { about.delete(v.id); data.delete(v.id); }
        return all.length > 0;
      });
    } catch (e) { return false; }
  }

  /* Whether a deleted file with the time t is kept. */
  async has(path, t) {
    try { return (await this.of(path)).some((v) => v.why === 'deleted' && v.t === t); } catch (e) { return true; }
  }

  /* Files under another name take their versions along: pairs of [from, to]. */
  async moved(pairs) {
    if (!pairs.length) return;
    try {
      await this._change(async (about) => { for (const [from, to] of pairs) for (const v of await asked(about.index('path').getAll(from))) about.put({ ...v, path: to }); });
    } catch (e) { /* as add */ }
  }

  /* The versions of a file, newest first. */
  async of(path) {
    const list = await this._read((about) => about.index('path').getAll(path));
    return list.sort((a, b) => b.until - a.until);
  }

  /* The files deleted, the latest first, each once; there(path) tells those that are there again. */
  async deleted(there = () => false) {
    const list = (await this._read((about) => about.getAll())).filter((v) => v.why === 'deleted' && this.now() - v.until <= this.GONE_FOR);
    const seen = new Set();
    return list.sort((a, b) => b.until - a.until).filter((v) => { if (seen.has(v.path) || there(v.path)) return false; seen.add(v.path); return true; });
  }

  read(id) { return this._read((about, data) => data.get(id)); }

  /* All forgotten, or those of one path, or those of one kind ('deleted'). */
  clear(path = null, why = null) {
    return this._change(async (about, data) => {
      if (path === null && why === null) { about.clear(); data.clear(); return; }
      const all = await asked(path === null ? about.getAll() : about.index('path').getAll(path));
      for (const v of all) if (why === null || v.why === why) { about.delete(v.id); data.delete(v.id); }
    });
  }

  async size() {
    const all = await this._read((about) => about.getAll());
    return { count: all.length, deleted: all.filter((v) => v.why === 'deleted').length, bytes: all.reduce((s, v) => s + v.size, 0) };
  }
}
