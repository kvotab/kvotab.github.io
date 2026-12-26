/* A browser that is none, for test-page.mjs: enough of one for family.js to
   run in Node as it is, with a clock of its own.

   A world has a server (the real rules, by server-local.mjs), a clock and
   devices. The tabs of a device share localStorage, IndexedDB and locks, as in
   a browser, and each has a memory of its own (a vm context). Everything that
   waits (storage, locks, the network, timers, events) comes back as a task on
   the clock. So a run is the same each time for a seed, takes no time, and a
   tab can be closed, put to sleep or cut from the network between any two
   tasks.

     const w = new World(seed), d = w.device('kim'), t = await d.open(scripts);
     t.ev('…')                 something in the page
     await w.run(5000)         five seconds pass
     await w.over(promise)     as long as it takes
     t.hide(), t.close(), t.sleep(), t.wake(), d.online = false
     w.trouble = (device, head) => 'lost' | {up, down, answer: false, goesOn, says: [status, text]}
     w.idbTrouble = (device, mode) => true | 'never' | undefined
     d.idb.lost++              what was opened of the database is of no use any more, as when Safari lets go of it

   What is locked here is not: the page's packing and locking are test-lock.mjs's
   (Web Crypto is stood in for by a digest, so that nothing waits for it). */

import { createHash } from 'node:crypto';
import vm from 'node:vm';
import { Here } from './server-local.mjs';

const settle = () => new Promise(go => { setImmediate(go); });

/** Chance, the same each time for a seed. */
export function chance(seed) {
  let s = seed | 0;
  const rnd = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  rnd.upTo = n => Math.floor(rnd() * n);
  rnd.pick = l => l[rnd.upTo(l.length)];
  return rnd;
}

const START = Date.UTC(2026, 11, 25, 9);

class Clock {
  constructor() { this.t = START; this.q = []; this.n = 0; this.after = null; this.real = null; }
  /** f in so many milliseconds; `owner` is the tab that it comes to. */
  at(ms, f, owner = null) { const it = { due: this.t + Math.max(0, ms), n: ++this.n, f, owner, dead: false }; this.q.push(it); return it; }
  next() {
    let best = null;
    for (const it of this.q) if (!best || it.due < best.due || (it.due === best.due && it.n < best.n)) best = it;
    return best;
  }
  async step(it) {
    this.q.splice(this.q.indexOf(it), 1);
    if (it.dead || (it.owner && it.owner.closed)) return;
    if (it.owner && it.owner.asleep) { it.owner.held.push(it); return; }
    this.t = Math.max(this.t, it.due);
    it.f();
    // What takes time in earnest (the server's sums are done in another thread) is waited for: the clock stands still.
    if (this.real) { await this.real; this.real = null; }
    await settle();
    if (this.after) this.after(it);
  }
  async run(ms) {
    await settle(); // what was just begun gets as far as it can by itself
    const end = this.t + ms;
    for (let it = this.next(); it && it.due <= end; it = this.next()) await this.step(it);
    this.t = Math.max(this.t, end);
  }
  async until(so, ms) {
    await settle();
    const end = this.t + ms;
    while (!so()) { const it = this.next(); if (!it || it.due > end) return false; await this.step(it); }
    return true;
  }
}

export class World {
  constructor(seed = 1) {
    this.rnd = chance(seed);
    this.clock = new Clock();
    this.server = new Here({ skew: 0, now: () => this.clock.t });
    this.lag = { ls: 2, idb: 1, lock: 1, net: 40 }; // milliseconds, each one way
    this.trouble = null; this.idbTrouble = null;
    this.asked = [];                                // each question: {t, device, tab, do, box}
    this.refused = 0;                               // questions with more on their way than a browser lets live on when a page is shut
    this.counting = 0;                              // for how many milliseconds a browser goes on counting what has arrived (Firefox does)
    this.failures = []; this.log = []; this.stolen = 0;
  }
  device(name, more = {}) { return new Device(this, name, more); }
  say(...a) { this.log.push(`${((this.clock.t - START) / 1000).toFixed(3)} ${a.join(' ')}`); }
  run(ms) { return this.clock.run(ms); }
  until(so, ms = 600e3) { return this.clock.until(so, ms); }
  /** What a promise of a page's comes to, however long it takes on the clock. */
  async over(p, ms = 600e3) {
    let done = false, got, wrong = null;
    p.then(v => { done = true; got = v; }, e => { done = true; wrong = e; });
    if (!await this.until(() => done, ms)) throw new Error('never over');
    if (wrong) throw wrong;
    return got;
  }
}

class Device {
  constructor(world, name, more) {
    Object.assign(this, { world, name, ls: new Map(), idb: { boxes: new Map(), left: new Map(), n: 0, lost: 0 }, locks: new Map(), tabs: [], online: true, full: false, noLocks: false, wrote: 0, ...more });
  }
  async open(scripts, { search = '', hash = '', path = '/toy.html', server = true } = {}) {
    const tab = new Tab(this, { search, hash, path, server });
    this.tabs.push(tab);
    for (const s of scripts) {
      s.made ||= new vm.Script(s.text, { filename: s.name });
      // One that stops does not stop the next, as in a browser.
      try { s.made.runInContext(tab.g); } catch (e) { this.world.failures.push(`${this.name}: ${s.name} stopped: ${e.stack}`); }
    }
    await settle();
    return tab;
  }
}

/* ── Locks: one holder, whoever waits, and whoever takes it from a tab that sleeps ── */

class Locks {
  constructor(tab) { this.tab = tab; }
  request(name, how, f) {
    const { tab } = this, { device } = tab, { world, locks } = device, { clock } = world;
    if (!locks.has(name)) locks.set(name, { holder: null, waits: [] });
    const at = locks.get(name);
    return new Promise((go, fail) => {
      const it = { tab, fail, over: false };
      const free = () => { if (at.holder === it) { at.holder = null; const next = at.waits.shift(); if (next) next(); } };
      const take = () => {
        at.holder = it;
        const done = (settled, x) => { if (it.over) return; it.over = true; free(); clock.at(world.lag.lock, () => settled(x), tab); };
        it.free = () => { it.over = true; free(); };
        let r;
        try { r = Promise.resolve(f({ name })); } catch (e) { r = Promise.reject(e); }
        r.then(x => done(go, x), e => done(fail, e));
      };
      const broken = words => { const e = new Error(words); e.name = 'AbortError'; return e; };
      if (how.signal) how.signal.addEventListener('abort', () => { if (at.holder !== it) { at.waits = at.waits.filter(w => w !== take); fail(broken('given up')); } });
      clock.at(world.lag.lock, () => {
        const { holder } = at;
        if (!holder) take();
        else if (how.ifAvailable) Promise.resolve(f(null)).then(go, fail);
        else if (how.steal) { holder.over = true; world.stolen++; clock.at(0, () => holder.fail(broken('stolen')), holder.tab); take(); }
        else at.waits.push(take);
      }, tab);
    });
  }
}

/* ── IndexedDB: two stores, one transaction after another ────────────────── */

class Idb {
  constructor(tab) { this.tab = tab; }
  open() {
    const { tab } = this, { device } = tab, { world } = device, r = {};
    world.clock.at(world.lag.idb, () => {
      if (device.noIdb) { r.error = new Error('no database'); r.onerror(); return; }
      const { lost } = device.idb;
      r.result = { createObjectStore() {}, close() {}, transaction: (stores, mode) => { if (device.idb.lost !== lost) throw new Error('the connection is lost'); return this.transaction(mode); } };
      if (r.onupgradeneeded) r.onupgradeneeded();
      r.onsuccess();
    }, tab);
    return r;
  }
  transaction(mode) {
    const { tab } = this, { device } = tab, { world } = device, { clock } = world, t = { error: null }, waits = [];
    let told = false, running = false;
    const op = f => { const r = {}, go = () => { r.result = f(r); if (r.onsuccess && r.result !== undefined) r.onsuccess(); }; if (running) go(); else waits.push(go); return r; };
    t.commit = () => { told = true; };
    t.objectStore = name => {
      const all = device.idb[name], sorted = () => [...all.keys()].sort((a, b) => (a < b ? -1 : 1));
      return {
        get: k => op(() => structuredClone(all.get(k))),
        getAll: () => op(() => sorted().map(k => structuredClone(all.get(k)))),
        getAllKeys: () => op(sorted),
        put: (v, k) => { const c = structuredClone(v); return op(() => { all.set(k, c); return k; }); },
        add: v => { const c = structuredClone(v); return op(() => { all.set(++device.idb.n, c); return device.idb.n; }); },
        delete: k => op(() => { all.delete(k); }),
        openCursor: () => op(r => {
          const keys = sorted();
          for (let i = 0, on = true; on && i < keys.length; i++) {
            on = false;
            r.result = { key: keys[i], value: structuredClone(all.get(keys[i])), delete: () => { all.delete(keys[i]); }, continue: () => { on = true; } };
            r.onsuccess();
          }
          return null;
        }),
      };
    };
    // One after another, in the order they were made. What was told to be kept is kept though the page goes; the answer is the page's.
    device.wrote = Math.max(clock.t + world.lag.idb, device.wrote);
    clock.at(device.wrote - clock.t, () => {
      if (tab.closed && !told) return;
      const wrong = world.idbTrouble && world.idbTrouble(device, mode);
      if (wrong === 'never') return;
      if (wrong) { t.error = new Error('storage'); clock.at(0, () => t.onabort(), tab); return; }
      running = true;
      for (const go of waits) go();
      clock.at(0, () => t.oncomplete(), tab);
    });
    return t;
  }
}

/* ── The page: just enough for the dialog to be drawn and read ───────────── */

function element(tag = '') {
  const e = {
    tag, dataset: {}, style: {}, kids: [], open: false, isConnected: true, disabled: false, scrollTop: 0, attributes: {}, value: '',
    classList: { toggle() {}, add() {}, remove() {} }, addEventListener(what, f) { e[`on${what}`] = f; },
    set textContent(x) { e.kids = [String(x)]; }, get textContent() { return e.kids.map(k => (typeof k === 'string' ? k : k.textContent)).join(' '); },
    get firstChild() { return e.kids[0]; },
    append(...k) { e.kids.push(...k); }, replaceChildren(...k) { e.kids = k; },
    setAttribute(k, v) { e.attributes[k] = v; if (k === 'value') e.value = v; }, removeAttribute(k) { delete e.attributes[k]; },
    /** Everything under it, for the tests. */
    all() { return e.kids.flatMap(k => (typeof k === 'string' ? [] : [k, ...k.all()])); },
    querySelector: () => null, querySelectorAll: () => [], contains: () => false,
    showModal() { e.open = true; }, close() { e.open = false; }, focus() {}, select() {},
  };
  return e;
}

const digest = (...parts) => { const h = createHash('sha256'); for (const p of parts) h.update(new Uint8Array(p.buffer ? p.buffer.slice(p.byteOffset, p.byteOffset + p.byteLength) : p)); return new Uint8Array(h.digest()); };
const soon = f => (...a) => { try { return Promise.resolve(f(...a)); } catch (e) { return Promise.reject(e); } };
const none = new Uint8Array(0);
const SUBTLE = {
  importKey: soon((form, data) => ({ data: new Uint8Array(data.slice(0)) })),
  deriveBits: soon((how, key, bits) => { const a = digest(key.data, how.info || how.salt), all = new Uint8Array(64); all.set(a); all.set(digest(a, key.data), 32); return all.slice(0, bits / 8).buffer; }),
  sign: soon((how, key, data) => digest(key.data, data).buffer),
  encrypt: soon((how, key, data) => { const d = new Uint8Array(data), out = new Uint8Array(d.length + 16); out.set(d); out.set(digest(key.data, how.iv, how.additionalData || none, d).subarray(0, 16), d.length); return out.buffer; }),
  decrypt: soon((how, key, data) => {
    const d = new Uint8Array(data), body = d.slice(0, d.length - 16), tag = digest(key.data, how.iv, how.additionalData || none, body);
    for (let i = 0; i < 16; i++) if (tag[i] !== d[body.length + i]) throw new Error('not this key');
    return body.buffer;
  }),
};

class Tab {
  constructor(device, { search, hash, path, server }) {
    const { world } = device, { clock } = world, tab = this;
    Object.assign(this, { device, world, closed: false, asleep: false, held: [], heard: new Map(), hidden: false, aloft: 0 });
    const on = (what, f) => { if (!tab.heard.has(what)) tab.heard.set(what, []); tab.heard.get(what).push(f); };
    const timer = (f, ms = 0, every = false) => { const id = {}, set = () => { id.it = clock.at(ms, () => { if (every) set(); f(); }, tab); }; set(); return id; };
    const stop = id => { if (id && id.it) id.it.dead = true; };
    const told = e => { for (const t of device.tabs) if (t !== tab) clock.at(world.lag.ls, () => t.fire('storage', e), t); };
    const g = {
      console, TextEncoder, TextDecoder, URL, AbortController, structuredClone, atob, btoa,
      Date: class extends Date { constructor(...a) { if (a.length) super(...a); else super(clock.t); } static now() { return clock.t; } },
      setTimeout: (f, ms) => timer(f, ms), clearTimeout: stop, setInterval: (f, ms) => timer(f, ms, true), clearInterval: stop,
      crypto: { subtle: SUBTLE, getRandomValues(a) { for (let i = 0; i < a.length; i++) a[i] = world.rnd.upTo(256); return a; } },
      localStorage: {
        getItem: k => (device.ls.has(k) ? device.ls.get(k) : null),
        setItem(k, v) {
          if (device.full) throw new Error('no more room');
          const was = this.getItem(k);
          device.ls.set(k, String(v));
          if (was !== String(v)) told({ key: k, oldValue: was, newValue: String(v) });
        },
        removeItem(k) { if (device.ls.delete(k)) told({ key: k, newValue: null }); },
      },
      indexedDB: new Idb(tab),
      navigator: { userAgent: 'iPad', maxTouchPoints: 5, locks: device.noLocks ? undefined : new Locks(tab) },
      location: { origin: 'https://kvotab.se', pathname: path, search, hash },
      history: { state: null, replaceState() { g.location.hash = ''; } },
      matchMedia: () => ({ matches: false }),
      document: { get hidden() { return tab.hidden; }, addEventListener: on, querySelectorAll: () => [], querySelector: () => null, getElementById: () => null, createElement: element, body: element(), activeElement: null },
      addEventListener: on, removeEventListener() {},
      ignoreFailure: (what, e) => { world.say(device.name, 'ignored', what, e && e.message); },
      reportFailure: (what, e) => { world.failures.push(`${device.name}: ${what}: ${e && e.stack}`); },
      fetch: (url, how) => tab.fetch(url, how),
    };
    g.window = g; g.globalThis = g;
    if (server) g.__kvotFamily = 'https://server';
    this.g = vm.createContext(g);
  }
  ev(text) { return vm.runInContext(text, this.g); }
  fire(what, e = {}) { for (const f of this.heard.get(what) || []) f(e); }

  hide(on = true) { if (this.hidden === on) return; this.hidden = on; this.fire('visibilitychange'); }
  close() {
    this.closed = true;
    this.device.tabs = this.device.tabs.filter(t => t !== this);
    for (const { holder } of this.device.locks.values()) if (holder && holder.tab === this) holder.free();
  }
  /** The page stands still: nothing that waits comes to it. A lock that it holds it goes on holding. */
  sleep() { this.asleep = true; }
  wake() { this.asleep = false; this.world.clock.q.push(...this.held.splice(0)); }

  fetch(url, { body, signal, keepalive }) {
    const tab = this, { device, world } = this, { clock } = world, path = new URL(url).pathname, bytes = new Uint8Array(body);
    const head = JSON.parse(new TextDecoder().decode(bytes.subarray(0, bytes.indexOf(10)))), it = { t: clock.t, device: device.name, tab, do: head.do, box: head.box };
    world.asked.push(it);
    // What is to arrive though the page is shut: no more than 64 KiB of it at a time, or it is refused.
    const weight = keepalive ? bytes.length : 0;
    if (weight && tab.aloft + weight > 65536) { world.refused++; return Promise.reject(new TypeError('Failed to fetch')); }
    tab.aloft += weight;
    return new Promise((yes, no) => {
      let done = false;
      const over = () => { if (!done && weight) { if (world.counting) clock.at(world.counting, () => { tab.aloft -= weight; }); else tab.aloft -= weight; } done = true; };
      const go = r => { over(); yes(r); }, fail = e => { over(); no(e); };
      const broken = () => fail(new TypeError('Failed to fetch'));
      signal.addEventListener('abort', broken);
      const how = !device.online ? 'lost' : (world.trouble && world.trouble(device, head)) || {};
      if (how === 'lost') { clock.at(world.lag.net, broken, tab); return; }
      const { up = world.lag.net, down = world.lag.net, answer = true, goesOn = false, says = null } = how;
      const heard = (status, all) => clock.at(down, () => go({ status, ok: status < 300, arrayBuffer: async () => all.buffer }), tab);
      if (says) { heard(says[0], new TextEncoder().encode(says[1])); return; } // what somebody else than the server says, or the server in another mood
      const answered = async () => {
        const { status, head: said, rest } = await world.server.ask(path, bytes, device.name);
        world.say('      server:', device.name, head.do, (head.box || '').slice(0, 4), head.ver ?? head.not ?? '', '->', status, said.ver ?? '', clock.t - it.t > 5000 ? `asked ${(clock.t - it.t) / 1000} s ago` : '');
        if (!answer) { clock.at(down, broken, tab); return; }
        const line = new TextEncoder().encode(`${JSON.stringify(said)}\n`), all = new Uint8Array(line.length + (rest ? rest.length : 0));
        all.set(line); if (rest) all.set(rest, line.length);
        heard(status, all);
      };
      clock.at(up, () => { if (!tab.closed || keepalive || goesOn) clock.real = answered(); });
    });
  }
}
