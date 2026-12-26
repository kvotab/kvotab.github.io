#!/usr/bin/env node
/* Keeping in step (family/js/family-sync.js), in Node:

       node family/tests/test-sync.mjs [rounds] [seed] [kind]   # 200 rounds of each kind, some ten seconds

   kind is a number, 0 to 8, for one of them by itself.

   A family of devices that play a small game of their own: people with
   numbers (p1, p2), lists, a counter and a setting. At random they do things,
   go in and out of step, and are cut off anywhere on the way: the answer is
   lost though the box arrived, the page is closed between two steps, somebody
   goes on playing while the server is asked, a second tab writes an old copy
   back, a file is read in, the browser forgets everything, or the last it was
   told to keep, or the family is out of reach until much has been done. Whatever
   happens,

     - nothing that has reached the family is lost, unless somebody took it away,
       and nothing that was done here either, as long as this is still the store
       it was done in;
     - in the end all devices have the same;
     - what was taken away is gone and the counter is right to the last one,
       as long as no store was put in the place of another; and nothing is
       ever counted twice;
     - the server is told each time that something goes with the box that is
       replaced, and how much, so that it is kept as it was before;
     - and to ask once more changes nothing.

   Exit status is 0 when every check passes. */

import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const M = require('../js/family-merge.js'), S = require('../js/family-sync.js'), TOY = require('./toy-game.js');

let good = 0, bad = 0;
function check(what, ok, more = '') {
  if (ok) { good++; return; }
  if (++bad <= 12) console.log(`FAILED  ${what}${more ? `\n        ${typeof more === 'string' ? more : JSON.stringify(more)}` : ''}`);
}

/* ── Chance, the same each time for a seed ─────────────────────────────── */

let state = 1;
const rnd = () => { state = (state + 0x6D2B79F5) | 0; let t = Math.imul(state ^ (state >>> 15), 1 | state); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const upTo = n => Math.floor(rnd() * n), pick = l => l[upTo(l.length)];
let serial = 0;
const newId = () => `i${(++serial).toString(36)}`;

/* ── The game (toy-game.js) ────────────────────────────────────────────── */

const { fresh, rules, out, into, meet } = TOY.many, number = () => 10 + upTo(1e6);

/* ── The server, which keeps the last box, and each that something was taken out of ── */

/* The way to everything in it that has a name. */
const ways = (x, at = '') => (M.isObject(x) ? Object.entries(x).flatMap(([k, v]) => [`${at}/${k}`, ...ways(v, `${at}/${k}`)]) : []);

class Server {
  constructor() { this.days = {}; this.less = []; this.mistold = []; this.before = new Set(); this.ver = 0; this.text = null; this.ever = new Map(); this.asked = 0; this.puts = 0; this.first = 100; }
  box() { return this.text === null ? undefined : JSON.parse(this.text); }
  get(not) { this.asked++; return this.ver && this.ver !== not ? { ver: this.ver, box: this.box() } : { ver: this.ver }; }
  put(ver, box, less) {
    this.asked++; this.puts++;
    if (ver !== this.ver) return { ok: false, ver: this.ver, box: this.box() };
    const was = this.text === null ? {} : this.box().data, now = new Set(ways(box.data)), went = ways(was).filter(way => !now.has(way));
    this.less.push(less);
    if (less !== went.length) this.mistold.push([less, went]);
    if (less) for (const t of things(was)) this.before.add(t);
    this.ver = this.ver ? this.ver + 1 : (this.first += 1000);
    this.text = JSON.stringify(box);
    for (const t of things(box.data)) this.ever.set(t, true);
    return { ok: true, ver: this.ver };
  }
  end() { this.ver = 0; this.text = null; }
}
/* Everything in a box that has a name of its own, never given twice. */
const things = data => (data ? [...Object.values(data.people || {}).flatMap(p => Object.keys(p.facts || {})), ...Object.values(data.lists || {}).map(l => l.text)] : []);

/* ── A device, with one tab or two ─────────────────────────────────────── */

class Lost extends Error {}
class Closed extends Error {}

class Device {
  constructor(name, world, most = 99) {
    Object.assign(this, { name, world, disk: null, was: [], kept: new Map(), running: false, most });
    this.tabs = [];
    this.open();
  }
  read() { return this.disk === null ? fresh() : JSON.parse(this.disk); }
  open() { const t = { store: this.read(), busy: false }; this.tabs.push(t); return t; }
  save(tab) { this.was = [...this.was.slice(-5), this.disk]; this.disk = JSON.stringify(tab.store); }
  /** The browser is killed, and has not kept the last few things it was told to: it writes them down a good while later. */
  killed() { this.disk = pick(this.was.length ? this.was : [this.disk]); this.was = []; for (const t of this.tabs) t.closed = true; this.tabs = []; this.open(); }
  /** Whoever listens to the other tab's saving takes it in at once; whoever does not goes on with an old copy. */
  heard(tab) { if (this.world.listens) for (const t of this.tabs) if (t !== tab) t.store = this.read(); }

  game(tab) {
    const device = this;
    return {
      rules, out, into: into(this.most, number), meet,
      fresh, store: () => tab.store, mark: () => tab.store.mark || '', busy: () => tab.busy,
      stamp(mark) { tab.store.mark = mark; device.save(tab); device.heard(tab); },
      take(store, mark) { tab.store = store; tab.store.mark = mark; device.save(tab); device.heard(tab); },
    };
  }

  async run(tab = this.tabs[0]) {
    if (this.running) return 'locked'; // one at a time in a browser (navigator.locks)
    this.running = true;
    const w = this.world, gate = async (what) => { await null; w.between(this, tab, what); if (tab.closed) throw new Closed(what); };
    try {
      return await S.run('box', this.game(tab), {
        device: this.name, newId, whose: '',
        net: {
          get: async (box, not) => { await gate('before get'); if (w.cut(this)) throw new Lost('get'); const a = w.server.get(not); await gate('after get'); return a; },
          put: async (box, ver, it, less) => { await gate('before put'); if (w.cut(this)) throw new Lost('put'); const a = w.server.put(ver, it, less); if (w.cut(this)) throw new Lost('answer'); await gate('after put'); return a; },
        },
        keep: {
          get: async () => { await gate('before kept'); return this.kept.has('box') ? JSON.parse(this.kept.get('box')) : null; },
          put: async (box, it) => { await gate('before keeping'); this.keepings = (this.keepings || 0) + 1; this.kept.set('box', JSON.stringify(it)); await gate('after keeping'); },
        },
      });
    } catch (e) {
      if (e instanceof Lost || e instanceof Closed) return e instanceof Lost ? 'lost' : 'closed';
      throw e;
    } finally { this.running = false; }
  }
  /** Somebody else plays here: what puts their things in the place of what is here, as the page calls it. */
  async turn(tab = this.tabs[0]) { (await this.other('turnTo', tab))(); }
  /* The other two things a page can ask for. */
  async other(what, tab, ...more) {
    this.running = true;
    const w = this.world;
    try {
      return await S[what]('box', this.game(tab), {
        device: this.name, newId, whose: '',
        net: { get: async (box, not) => w.server.get(not), day: async (box, day) => [w.server.days[day] || []].flat() },
        keep: { get: async () => (this.kept.has('box') ? JSON.parse(this.kept.get('box')) : null), put: async (box, it) => { this.kept.set('box', JSON.stringify(it)); } },
      }, ...more);
    } catch (e) {
      if (e instanceof Lost || e instanceof Closed) return e instanceof Lost ? 'lost' : 'closed';
      throw e;
    } finally { this.running = false; }
  }
}

/* ── What people do ────────────────────────────────────────────────────── */

class World {
  constructor(kind) {
    Object.assign(this, { kind, server: new Server(), removed: new Set(), done: new Set(), counted: 0, did: new Map(), gone: new Set(), twins: new Set(), log: [], quiet: false, listens: rnd() < 0.5, deep: 0 });
    this.devices = [0, 1, 2].slice(0, 2 + upTo(2)).map(i => new Device(`d${i}`, this, kind.small && i === 1 ? 3 : 99));
  }
  cut(device) { return device.away || (!this.quiet && this.kind.cuts && rnd() < 0.12); }
  say(...a) { this.log.push(a.join(' ')); }

  /* Something happens in one of the tabs of a device. */
  act(device, tab = pick(device.tabs)) {
    const s = tab.store, people = Object.keys(s.people), lists = Object.keys(s.lists), r = rnd();
    if (r < 0.35) {
      const id = pick(people), t = `f${newId()}`;
      s.people[id].facts[t] = { d: upTo(5), n: 1 };
      this.done.add(t);
      this.say(device.name, 'fact', t);
    } else if (r < 0.45) {
      const all = people.flatMap(id => Object.keys(s.people[id].facts).map(t => [id, t]));
      if (all.length) { const [id, t] = pick(all); s.people[id].facts[t] = { d: s.people[id].facts[t].d + 1, n: s.people[id].facts[t].n + 1 }; }
    } else if (r < 0.55) {
      const id = `p${10 + upTo(1e6)}`;
      const name = pick(['Kim', 'Eva', 'Bo', 'Åsa']) + (rnd() < 0.5 ? '' : upTo(9));
      if (!s.people[id]) { if (Object.values(s.people).some(p => p.name === name)) this.twins.add(name); s.people[id] = { name, facts: {} }; s.current = id; this.say(device.name, 'person', id, s.people[id].name); }
    } else if (r < 0.70) {
      const id = `e${10 + upTo(1e6)}`, t = `l${newId()}`;
      if (lists.length < device.most && !s.lists[id]) { s.lists[id] = { name: 'Lista', text: t }; this.done.add(t); this.say(device.name, 'list', t); }
    } else if (r < 0.77 && lists.length) {
      const id = pick(lists);
      this.removed.add(s.lists[id].text); this.say(device.name, 'removes', s.lists[id].text);
      delete s.lists[id];
    } else if (r < 0.80 && people.length > 1) {
      const id = pick(people);
      for (const t of Object.keys(s.people[id].facts)) this.removed.add(t);
      this.say(device.name, 'removes person', id, Object.keys(s.people[id].facts).join());
      this.gone.add(s.people[id].name);
      // ... and now and then somebody of the same name begins anew there, who may have the same number or another one.
      const { name } = s.people[id]; delete s.people[id];
      if (rnd() < 0.4) { s.people[rnd() < 0.5 ? id : `p${10 + upTo(1e6)}`] = { name, facts: {} }; this.say(device.name, 'makes', name, 'again'); }
      if (!s.people[s.current]) s.current = Object.keys(s.people)[0];
    } else if (r < 0.86) {
      const p = s.people[pick(people)], n = 1 + upTo(5);
      p.did = (p.did || 0) + n; this.did.set(p.name, (this.did.get(p.name) || 0) + n); this.say(device.name, 'counts', n, 'for', p.name);
    } else if (r < 0.92) {
      const n = 1 + upTo(5);
      s.count += n; this.counted += n;
    } else if (r < 0.95) s.level = upTo(9);
    else if (r < 0.97) s.current = pick(people);
    else s.look = device.look = newId(); // the device's own: the family never hears of it
    device.save(tab); device.heard(tab);
  }

  /* Between two steps of a run. */
  between(device, tab, what) {
    if (this.quiet) return;
    if (rnd() < 0.12) this.act(device, this.kind.tabs ? undefined : tab);
    if (this.kind.busy && rnd() < 0.15) tab.busy = !tab.busy;
    if (this.kind.cuts && rnd() < 0.04) { // the page is closed here and now, and opened again
      this.say(device.name, 'closed', what);
      tab.closed = true;
      device.tabs = device.tabs.filter(t => t !== tab);
      device.open();
    }
    if (this.kind.files) this.accident(device, tab, 0.03);
    if (this.kind.kills && rnd() < 0.04) { this.say(device.name, 'killed', what); device.killed(); }
  }

  /* The store here becomes another one. */
  accident(device, tab, chance) {
    if (rnd() >= chance) return;
    const r = rnd();
    if (r < 0.3 && device.file) { const f = JSON.parse(device.file); f.mark = ''; tab.store = f; device.save(tab); device.heard(tab); this.say(device.name, 'reads its file in'); }
    else if (r < 0.6) { device.disk = null; tab.store = fresh(); device.heard(tab); this.say(device.name, 'storage wiped'); }
    else if (r < 0.7) { device.kept.clear(); this.say(device.name, 'forgets what it knew'); }
    else { device.file = JSON.stringify(tab.store); }
  }

  async play(steps) {
    for (let i = 0; i < steps; i++) {
      const device = pick(this.devices), r = rnd();
      if (this.kind.late && rnd() < 0.1) { device.away = !device.away; this.say(device.name, device.away ? 'is out of reach' : 'is in reach'); }
      if (r < 0.55) this.act(device, this.kind.tabs ? undefined : device.tabs[0]);
      else if (r < 0.9) {
        // One device, or several at the same time.
        const those = rnd() < 0.7 ? [device] : this.devices.filter(() => rnd() < 0.7);
        const said = await Promise.all(those.map(d => d.run(pick(d.tabs))));
        this.say(those.map((d, j) => `${d.name}: ${said[j]}`).join(', '));
        if (said.some(s => s === undefined)) check('a run says how it went', false, said);
      } else if (this.kind.tabs && r < 0.95) { if (device.tabs.length < 2) device.open(); else device.tabs.splice(upTo(2), 1); }
      else if (this.kind.files) this.accident(device, device.tabs[0], 0.6);
      else if (this.kind.kills) { this.say(device.name, 'killed'); device.killed(); }
      else if (this.kind.ends && r > 0.98) { this.server.end(); this.say('the box is taken away'); }
    }
  }

  /* Nobody does anything more, nothing goes wrong: everybody goes in step.
     Where there were two tabs, storage may hold an old copy that the other
     one wrote; so the page is closed and opened again. */
  async settle() {
    this.quiet = true;
    for (const d of this.devices) {
      if (this.kind.tabs) { d.tabs = []; d.open(); }
      d.tabs = [d.tabs[d.tabs.length - 1]]; d.tabs[0].busy = false; d.tabs[0].closed = false; d.away = false;
    }
    for (let i = 0; i < 4; i++) for (const d of this.devices) this.say(d.name, 'settles:', await d.run());
  }
}

/* ── One thing at a time ───────────────────────────────────────────────── */

const still = kind => { const w = new World(kind || {}); w.quiet = true; w.devices = [0, 1, 2].map(i => new Device(`d${i}`, w)); return w; };
const facts = d => Object.fromEntries(Object.values(d.tabs[0].store.people).map(p => [p.name, Object.keys(p.facts).sort().join()]));
const store = d => d.tabs[0].store;
async function one() {
  state = 5;
  // The first meeting: what both have is one, and the family's stands where the two say different things.
  let w = still(), [a, b, c] = w.devices;
  store(a).people = { p1: { name: 'Kim', facts: { x: { d: 1, n: 1 } } }, p2: { name: 'Eva', facts: {} } }; store(a).level = 3; store(a).lists = { e1: { name: 'Lista', text: 'hund' } };
  store(b).people = { p1: { name: 'Eva', facts: { z: { d: 2, n: 1 } } }, p2: { name: 'kim ', facts: { x: { d: 1, n: 2 }, y: { d: 1, n: 1 } } } }; store(b).level = 5; store(b).lists = { e1: { name: 'Lista', text: 'katt' }, e2: { name: 'Lista', text: 'hund' } };
  check('first meeting: the first one there', await a.run() === 'even');
  check('first meeting: the second one takes in and gives', await b.run() === 'taken');
  await a.run();
  check('first meeting: the same people by their names', M.same(facts(a), { Kim: 'x,y', Eva: 'z' }) && M.same(facts(b), { Kim: 'x,y', Eva: 'z' }), [facts(a), facts(b)]);
  check('first meeting: the family\'s setting stands', store(a).level === 3 && store(b).level === 3, [store(a).level, store(b).level]);
  check('first meeting: p1 is still Eva on the one and Kim on the other', store(b).people.p1.name === 'Eva' && store(a).people.p1.name === 'Kim');
  check('first meeting: a list that both had is one', Object.keys(store(a).lists).length === 2 && Object.keys(store(b).lists).length === 2, [store(a).lists, store(b).lists]);
  await c.run();
  check('a device where nothing was done has only the others', M.same(facts(c), { Kim: 'x,y', Eva: 'z' }), facts(c));
  // A change of a setting, and one on both sides at once.
  store(b).level = 7; a.save(a.tabs[0]); await b.run(); await a.run();
  check('a changed setting goes to the others', store(a).level === 7);
  store(a).level = 1; store(b).level = 2; await a.run(); await b.run(); await a.run();
  check('changed on both sides: whoever comes last', store(a).level === 2 && store(b).level === 2);
  const [asked, puts, keepings] = [w.server.asked, w.server.puts, b.keepings];
  check('nothing new: one question, and nothing is written anywhere', await b.run() === 'even' && w.server.asked === asked + 1 && w.server.puts === puts && b.keepings === keepings, [w.server.asked - asked, b.keepings - keepings]);
  // A list taken away.
  delete store(a).lists[Object.keys(store(a).lists).find(id => store(a).lists[id].text === 'katt')]; await a.run(); await b.run(); await c.run();
  check('a list taken away is gone everywhere', ![a, b, c].some(d => Object.values(store(d).lists).some(l => l.text === 'katt')));
  // Busy: what is new here goes out, what is new there waits.
  store(a).people.p1.facts.q = { d: 9, n: 9 }; await a.run();
  b.tabs[0].busy = true; store(b).people.p1.facts.r = { d: 9, n: 9 };
  check('busy: waits', await b.run() === 'waiting' && !facts(b).Kim.includes('q'), facts(b));
  check('busy: what was done there is sent all the same', await a.run() === 'taken' && facts(a).Eva === 'r,z', facts(a));
  b.tabs[0].busy = false;
  check('busy no more: taken in', await b.run() === 'taken' && facts(b).Kim === 'q,x,y', facts(b));
  // A file from before is read in: it adds, and takes nothing away.
  const file = JSON.stringify(store(c)); await c.run();
  store(c).people[Object.keys(store(c).people)[0]].facts.late = { d: 9, n: 9 }; await c.run();
  c.tabs[0].store = { ...JSON.parse(file), mark: '' }; c.save(c.tabs[0]); await c.run(); await a.run();
  check('a file read in takes nothing away', JSON.stringify(facts(a)).includes('late') && JSON.stringify(facts(c)).includes('late'), [facts(a), facts(c)]);
  // The store wiped by the browser.
  c.tabs[0].store = fresh(); c.disk = null; await c.run();
  check('a store that was wiped is filled again', M.same(facts(c), facts(a)), facts(c));
  // Everything taken away here on purpose: the mark stays, so it is gone everywhere.
  await b.run();
  const all = facts(a);
  w.server.days[1] = w.server.box();
  store(b).people = fresh().people; store(b).lists = {}; await b.run(); await a.run(); await c.run();
  check('taken away on purpose: gone everywhere', [a, b, c].every(d => M.same(facts(d), { Jag: '' }) && !Object.keys(store(d).lists).length), facts(a));
  // ... and brought back from an earlier day.
  store(a).people[Object.keys(store(a).people)[0]] = { name: 'Bo', facts: { new: { d: 1, n: 1 } } };
  check('an earlier day comes back', await a.other('bringBack', a.tabs[0], 1) === true);
  await a.run(); await b.run();
  check('... beside what has been done since', M.same(facts(b), { ...all, Bo: 'new' }), facts(b));
  check('... and only once', await b.other('bringBack', b.tabs[0], 1) === false);
  check('a day that is not there', await b.other('bringBack', b.tabs[0], 5) === false);
  // ... to a device that cannot hold both: nothing that is there now goes for it.
  w = still(); [a, b] = w.devices; a.most = b.most = 3;
  const texts = d => Object.values(store(d).lists).map(l => l.text).sort().join(), hold = (d, words) => { store(d).lists = Object.fromEntries(words.split(',').map((t, i) => [`e${10 + i}`, { name: 'Lista', text: t }])); };
  hold(a, 'x,y'); await a.run(); await b.run(); w.server.days[1] = w.server.box();
  store(a).lists = {}; await a.run(); await b.run(); hold(a, 'p,q,r'); await a.run(); await b.run();
  const said = await a.other('bringBack', a.tabs[0], 1); await a.run(); await b.run();
  check('brought back where there is no room: what is there stays', said === 'full' && texts(a) === 'p,q,r' && texts(b) === 'p,q,r', [said, texts(a), texts(b)]);
  store(a).lists = Object.fromEntries(Object.entries(store(a).lists).filter(([, l]) => l.text === 'r')); a.most = b.most = 2; await a.run(); await b.run();
  // The toy keeps those that came first to the family, x and y: so r would have to go.
  check('... nor for a part of it, when something would have to go', await a.other('bringBack', a.tabs[0], 1) === 'full' && texts(a) === 'r', texts(a));
  store(a).lists = {}; a.most = 1; await a.run();
  check('... and it says so when only some of it fits', await a.other('bringBack', a.tabs[0], 1) === 'some' && texts(a).length === 1, texts(a));
  // ... while somebody goes on.
  w = still(); [a, b] = w.devices; hold(a, 'x,y'); await a.run(); w.server.days[1] = w.server.box(); store(a).lists = {}; await a.run();
  const keeps = a.kept.set; let went = false;
  a.kept.set = (...it) => { if (!went) { went = true; store(a).lists.e50 = { name: 'Lista', text: 'z' }; } return keeps.apply(a.kept, it); };
  const meanwhile = await a.other('bringBack', a.tabs[0], 1);
  check('... and what is done meanwhile stays', went && meanwhile === true && texts(a) === 'x,y,z', [went, meanwhile, texts(a)]);

  // Of one day there may be several, the last one first: as it was in the end, and before something was taken out of it.
  w = still(); [a, b] = w.devices; hold(a, 'x,y'); await a.run(); const early = w.server.box(); store(a).lists = {}; await a.run();
  hold(a, 'p'); store(a).count = 5; await a.run(); w.server.days[1] = [w.server.box(), early]; store(a).lists = {}; store(a).count = 2; await a.run(); hold(a, 'q'); await a.run(); await b.run();
  check('several of one day: whatever was there at any time of it', await a.other('bringBack', a.tabs[0], 1) === true && texts(a) === 'p,q,x,y' && store(a).count === 5, [texts(a), store(a).count]);
  check('... and only once', await a.other('bringBack', a.tabs[0], 1) === false);
  // (With room for three the toy keeps x and y, which came first to the family: so q would have to go.)
  a.most = 3; store(a).lists = {}; await a.run(); hold(a, 'q'); await a.run();
  const those = [await a.other('bringBack', a.tabs[0], 1), texts(a)]; w.server.days[1].reverse(); store(a).lists = {}; await a.run(); a.most = 2;
  check('... it says so when only some of them fit', [...those, await a.other('bringBack', a.tabs[0], 1), texts(a)].join() === 'some,p,q,some,x,y', [those, texts(a)]);

  // What comes and goes by itself, something under way: that it has gone is no loss, and an earlier day does not bring it back.
  const tray = { store: { songs: { a: 'x', b: 'y' }, open: { at: 3 } }, mark: '', then: [] };
  const tune = {
    rules: {}, passing: ['open'], store: () => tray.store, mark: () => tray.mark, stamp(mark) { tray.mark = mark; }, busy: () => false, fresh: () => ({ songs: {} }),
    out: s => ({ songs: s.songs, ...(s.open ? { open: s.open } : {}) }), into: (x, s) => ({ ...s, songs: { ...x.songs }, open: x.open }), take(s, mark) { Object.assign(tray, { store: s, mark }); },
  };
  const shelf = new Map(), server = new Server(), at = { device: 'd', newId, net: { get: async (box, not) => server.get(not), put: async (box, ver, it, less) => server.put(ver, it, less), day: async () => tray.then }, keep: { get: async box => shelf.get(box) || null, put: async (box, it) => { shelf.set(box, M.copy(it)); } } };
  await S.run('box', tune, at); tray.then = [server.box()];
  tray.store = { songs: { ...tray.store.songs } }; await S.run('box', tune, at);
  tray.store = { songs: { a: 'x' } }; await S.run('box', tune, at);
  check('what comes and goes by itself is no loss, and a song is', server.less.join() === '0,0,1', server.less);
  check('... and an earlier day brings back the song alone', await S.bringBack('box', tune, at, 1) === true && M.same(tune.out(tray.store), { songs: { a: 'x', b: 'y' } }), tray.store);
  // A game may count it itself. It is asked for what is there and what takes its place, but not for the first box, which takes nobody's place.
  {
    const asked = [], fresh = new Server(), base = new Map();
    const counts = { ...tune, gone(was, now) { asked.push([was, now].map(x => Object.keys(x.songs).join('')).join(' ')); return 7; } };
    const own = {
      ...at, net: { get: async (box, not) => fresh.get(not), put: async (box, ver, it, less) => fresh.put(ver, it, less) },
      keep: { get: async box => base.get(box) || null, put: async (box, it) => { base.set(box, M.copy(it)); } },
    };
    await S.run('box', counts, own);
    tray.store = { songs: { c: 'z' } }; await S.run('box', counts, own);
    check('a game may say itself how much has been taken away', fresh.less.join() === '0,7' && asked.join() === 'ab c', [fresh.less, asked]);
  }

  // Another person's box in the place of this one.
  w = still(); [a, b] = w.devices;
  store(a).people.p1 = { name: 'Kim', facts: { k: { d: 1, n: 1 } } }; await a.run();
  store(b).people.p1 = { name: 'Eva', facts: { e: { d: 1, n: 1 } } }; store(b).look = 'dark';
  const take = await b.other('turnTo', b.tabs[0]);
  check('another person: made ready, and nothing has changed', facts(b).Eva === 'e' && store(b).look === 'dark', facts(b));
  take();
  check('another person: theirs in the place of what was here', M.same(facts(b), { Kim: 'k' }), facts(b));
  check('another person: once more is even', await b.run() === 'even');
  store(b).people[Object.keys(store(b).people)[0]].facts.l = { d: 1, n: 1 }; await b.run(); await a.run();
  check('another person: what they do now is theirs', M.same(facts(a), { Kim: 'k,l' }), facts(a));
  store(b).lists = { e9: { name: 'Lista', text: 'mus' } }; await b.run(); await a.run();
  store(b).people.p1 = { name: 'Eva', facts: {} }; await b.turn();
  store(a).lists = {}; await a.run(); await b.run(); await a.run();
  check('another person: what is taken away there is gone here too', !Object.keys(store(b).lists).length && !Object.keys(store(a).lists).length, store(b).lists);

  // Two who have the same name: the second one is made when both devices know the first.
  w = still(); [a, b] = w.devices;
  store(a).people.p5 = { name: 'Kim', facts: { one: { d: 1, n: 1 } } }; await a.run(); await b.run();
  store(a).people.p6 = { name: 'Kim', facts: { two: { d: 1, n: 1 } } }; await a.run();
  store(b).people[Object.keys(store(b).people).find(id => store(b).people[id].facts.one)].facts.three = { d: 1, n: 1 }; await b.run(); await a.run();
  const kims = d => Object.values(store(d).people).map(p => Object.keys(p.facts).sort().join()).sort();
  check('two with the same name stay two', [a, b].every(d => M.same(kims(d), ['one,three', 'two'])), [kims(a), kims(b)]);

  // Somebody who is taken away, and is made again by the same name, has begun anew: also on those that have both at once.
  w = still(); [a, b, c] = w.devices; const kim = d => Object.values(store(d).people).filter(p => p.name === 'Kim').map(p => [p.did || 0, Object.keys(p.facts).sort().join()]);
  store(a).people.p5 = { name: 'Kim', facts: { one: { d: 1, n: 1 } }, did: 15 }; for (const d of [a, b, c, a]) await d.run();
  delete store(a).people.p5; await a.run(); store(a).people.p6 = { name: 'Kim', facts: { new: { d: 1, n: 1 } }, did: 3 }; await a.run();
  const phone = Object.values(store(c).people).find(p => p.name === 'Kim'); phone.did += 2; phone.facts.two = { d: 1, n: 1 }; // what was done there since stays
  for (const d of [b, c, a, b]) await d.run();
  check('taken away, and made again by the same name: begun anew, and nothing is counted twice', [a, b, c].every(d => M.same(kim(d), [[5, 'new,two']])), [a, b, c].map(kim));
  // ... before the others have heard of the one or the other.
  delete store(b).people[Object.keys(store(b).people).find(id => store(b).people[id].name === 'Kim')]; store(b).people.p7 = { name: 'Kim', facts: {}, did: 1 }; for (const d of [b, a, c, b]) await d.run();
  check('... and so it is when it goes to the others in one', [a, b, c].every(d => M.same(kim(d), [[1, '']])), [a, b, c].map(kim));
  // A list, too, though its id has a letter of the game's before it where it says how far somebody has come in it.
  w = still(); [a, b, c] = w.devices; const come = d => Object.values(store(d).people).filter(p => p.name === 'Kim').flatMap(p => Object.values(p.got || {}));
  store(a).lists.e5 = { name: 'Lista', text: 'mus' }; store(a).people.p5 = { name: 'Kim', facts: { one: { d: 1, n: 1 } }, got: { e5: 9 } }; for (const d of [a, b, c, a]) await d.run();
  const had = [a, b, c].map(come);
  delete store(a).lists.e5; delete store(a).people.p5.got; await a.run(); store(a).lists.e6 = { name: 'Lista', text: 'mus' }; await a.run();
  Object.values(store(c).people).find(p => p.name === 'Kim').got[Object.keys(store(c).lists)[0]] = 12; // further than ever, and nobody there has heard of it
  await b.run();
  check('a list that is taken away and made again has begun anew', M.same(had, [[9], [9], [9]]) && [a, b].every(d => M.same(come(d), []) && texts(d) === 'mus'), [had, come(a), come(b), texts(b)]);
  for (const d of [c, a, b]) await d.run();
  check('... but for what has been done in it since', [a, b, c].every(d => M.same(come(d), [12]) && texts(d) === 'mus'), [a, b, c].map(come));

  // Rules that several games use, where two have done the same.
  w = still(); [a, b] = w.devices; await a.run(); await b.run();
  store(a).count += 3; store(b).count += 3; await a.run(); await b.run(); await a.run();
  check('two that counted three each', store(a).count === 6 && store(b).count === 6, [store(a).count, store(b).count]);
  store(a).count = 1; store(b).count = 2; await a.run(); await b.run(); await a.run();
  check('two that have both begun anew', store(a).count === 3 && store(b).count === 3, [store(a).count, store(b).count]);

  // A box that arrives when nobody waits for it any more, and even when the next question has been asked.
  w = still(); [a, b] = w.devices; await a.run(); await b.run();
  const late = [], put = w.server.put.bind(w.server);
  w.server.put = (ver, box) => { late.push([ver, JSON.parse(JSON.stringify(box))]); throw new Lost('nobody answers'); };
  store(a).count += 5; store(a).lists.e7 = { name: 'Lista', text: 'sen' }; const lost = await a.run();
  store(a).count += 2; const again = await a.run(); w.server.put = put;
  // The first of them arrives now, when the second one has been given up too.
  check('neither of two boxes was answered', lost === 'lost' && again === 'lost' && late.length === 2, [lost, again, late.length]);
  put(...late[0]);
  await a.run(); await b.run(); await a.run();
  check('a box that arrives late is counted once', store(a).count === 7 && store(b).count === 7 && texts(b) === 'sen', [store(a).count, store(b).count, texts(b)]);
  delete store(b).lists[Object.keys(store(b).lists)[0]]; await b.run(); await a.run();
  check('... and what was in it can be taken away', texts(a) === '' && texts(b) === '', [texts(a), texts(b)]);
  // One that arrived without an answer, and then many that never did: more than are remembered. It is asked first each time, so it is known.
  w = still(); [a, b] = w.devices; await a.run(); await b.run();
  const puts1 = w.server.put.bind(w.server); let times = 0;
  w.server.put = (ver, box) => { if (!times++) puts1(ver, box); throw new Lost('nobody answers'); };
  for (let i = 0; i < 8; i++) { store(a).count += 1; await a.run(); }
  w.server.put = puts1; await a.run(); await b.run();
  check('one that arrived without an answer, before many that did not', times === 8 && store(a).count === 8 && store(b).count === 8, [times, store(a).count, store(b).count]);

  // The family is out of reach at first. What was here then it may have already; what has been done since is new to it.
  const unanswered = async (...runs) => { const { get } = w.server; w.server.get = () => { throw new Lost('nobody answers'); }; for (const f of runs) await f(); w.server.get = get; };
  w = still(); [a, b, c] = w.devices;
  hold(a, 'hund'); store(a).count = 20; store(a).level = 3; await a.run();
  hold(b, 'katt,mus'); store(b).count = 12; store(b).level = 5; store(c).level = 5;
  const outside = [];
  await unanswered(async () => { outside.push(await b.run(), await c.run()); store(b).count += 3; delete store(b).lists.e10; }, async () => { outside.push(await b.run()); store(b).count += 2; store(b).level = 7; });
  check('out of reach at first: nobody has answered', outside.every(s => s === 'lost') && w.server.asked === 2, [outside, w.server.asked]);
  await c.run(); check('out of reach at first: the family\'s setting stands where nobody has touched it since', store(c).level === 3 && store(c).count === 20, [store(c).level, store(c).count]);
  for (const d of [b, a, c]) await d.run();
  check('out of reach at first: what has been done since is added, taken away and set', [a, b, c].every(d => store(d).count === 25 && store(d).level === 7 && texts(d) === 'hund,mus'), [a, b, c].map(d => [store(d).count, store(d).level, texts(d)]));
  check('out of reach at first: and once more is even', await b.run() === 'even' && await a.run() === 'even');

  // What was looked at then is told apart from an older copy of itself, which the browser comes back with when it has been killed.
  w = still(); [a, b] = w.devices; store(b).count = 4; await b.run();
  Object.assign(store(a), { mark: 'of another family', count: 4 }); a.save(a.tabs[0]); const older = a.disk;
  store(a).count = 0; a.save(a.tabs[0]); await unanswered(() => a.run());
  a.tabs = []; a.disk = older; a.open(); store(a).count += 3; await a.run(); await b.run();
  check('out of reach at first, and an older copy comes back: nothing is counted twice', store(a).count === 7 && store(b).count === 7, [store(a).count, store(b).count]);

  // ... and from another store that comes in its place while it is written down: a file of the family's, say.
  w = still(); [a, b] = w.devices; store(b).count = 9; await b.run(); store(a).count = 2;
  const writes = a.kept.set; let read = false;
  a.kept.set = (...it) => { if (!read) { read = true; a.tabs[0].store = { ...fresh(), count: 9 }; a.save(a.tabs[0]); } return writes.apply(a.kept, it); };
  await a.run(); await b.run();
  check('a file is read in while the first store is looked at: nothing is counted twice', read && store(a).count === 9 && store(b).count === 9, [store(a).count, store(b).count]);

  // Two begin as somebody who has no box yet, and each does something before they meet, whatever becomes of the first boxes.
  for (const [how, does] of Object.entries({
    'one after the other': async () => { await a.run(); await b.run(); },
    'at the same time': async () => { const did = await Promise.all([a.run(), b.run()]); if (w.server.puts < 3) outside.push('nobody was refused'); return did; },
    'the first lost on the way': async (sends) => { w.server.put = () => { throw new Lost('on the way'); }; await a.run(); store(a).count += 1; w.server.put = sends; await b.run(); await a.run(); },
    'the first there without an answer': async (sends) => { w.server.put = (...it) => { sends(...it); throw new Lost('the answer'); }; await a.run(); store(a).count += 1; w.server.put = sends; await b.run(); await a.run(); },
    'the first refused when nobody waits for it any more': async (sends) => { let it; w.server.put = (...x) => { it = JSON.parse(JSON.stringify(x)); throw new Lost('late'); }; await a.run(); store(a).count += 1; w.server.put = sends; await b.run(); sends(...it); await a.run(); },
    'the first there when the next is on its way': async (sends) => {
      let it; w.server.put = (...x) => { it = JSON.parse(JSON.stringify(x)); throw new Lost('late'); }; await a.run(); store(a).count += 1;
      w.server.put = (...x) => { w.server.put = sends; sends(...it); return sends(...x); }; await a.run(); await b.run();
    },
  })) {
    w = still(); [a, b, c] = w.devices; outside.length = 0;
    for (const d of [a, b]) { store(d).count = 90; await d.turn(); }
    const nothing = [a, b].every(d => store(d).count === 0) && w.server.puts === 0;
    store(a).count += 8; store(b).count += 15; hold(a, 'hund'); hold(b, 'katt');
    await does(w.server.put.bind(w.server)); await b.run(); await c.run(); await a.run();
    const all = 23 + (how.startsWith('the first') ? 1 : 0);
    check(`two begin as somebody who is new, ${how}: what both have done is there, once`, nothing && !outside.length && [a, b, c].every(d => store(d).count === all && texts(d) === 'hund,katt'), [nothing, outside, all, [a, b, c].map(d => [store(d).count, texts(d)])]);
  }

  // The browser is killed before it has kept the last it was told to, the new mark too, and that more than once. What was here may have arrived.
  for (const arrives of [[true], [false], [true, false], [true, true], [false, true]]) {
    w = still(); [a, b] = w.devices; await a.run(); await b.run();
    store(a).count += 5; store(a).lists.e7 = { name: 'Lista', text: 'först' }; a.save(a.tabs[0]);
    const kept = a.disk, puts2 = w.server.put.bind(w.server), said = [];
    for (const [i, it] of arrives.entries()) {
      store(a).lists[`e8${i}`] = { name: 'Lista', text: `sen${i}` }; a.save(a.tabs[0]);
      w.server.put = (ver, box) => { if (it) puts2(ver, box); throw new Lost('nobody answers'); };
      said.push(await a.run()); w.server.put = puts2;
      a.tabs = []; a.disk = kept; a.open();
    }
    await a.run(); await b.run(); await a.run();
    const should = ['först', ...arrives.map((it, i) => it && `sen${i}`).filter(Boolean)].join();
    check(`marks that were not kept, boxes that ${arrives.map(it => (it ? 'arrived' : 'did not')).join(' and ')}: counted once`, said.every(s => s === 'lost') && [a, b].every(d => store(d).count === 5 && texts(d) === should), [said, store(a).count, store(b).count, texts(a), texts(b)]);
  }

  // What a game gives that is not there (undefined) is not there: it comes to rest.
  w = still(); [a, b] = w.devices;
  store(a).lists.e1 = { name: 'Lista', text: 'ett', note: undefined }; await a.run(); const before = w.server.puts;
  check('a value that is not there', await a.run() === 'even' && w.server.puts === before, w.server.puts - before);
  store(b).lists.e2 = { name: 'Lista', text: 'två' }; await b.run();
  check('... is in nobody\'s way', await a.run() === 'taken' && texts(a) === 'ett,två', texts(a));

  // A page that counts its people with numbers: they are told apart as texts.
  let given = 0;
  const ids = S.Ids({}, () => `x${++given}`), one1 = ids.there(1);
  check('ids are text', ids.there(1) === one1 && ids.there('1') === one1 && ids.known(1) === one1 && ids.here(one1) === '1' && M.same(ids.map(), { 1: one1 }), ids.map());
}

/* ── The rounds ────────────────────────────────────────────────────────── */

const KINDS = {
  'nothing goes wrong': {},
  'busy now and then': { busy: true },
  'answers lost, pages closed': { cuts: true, busy: true },
  'two tabs': { tabs: true, cuts: true },
  'files read in, storage wiped': { files: true, cuts: true },
  'the browser killed before it has kept the last': { kills: true, cuts: true },
  'a device that holds only three lists': { small: true, busy: true },
  'the family taken away and made again': { ends: true, cuts: true },
  'the family out of reach at first, and now and then': { late: true, cuts: true, busy: true },
};

const rounds = Number(process.argv[2]) || 200, first = Number(process.argv[3]) || (Date.now() % 1e6), only = process.argv[4];
let taken = 0, put = 0;
if (only === undefined || only === '0') await one();
for (const [name, kind] of Object.entries(KINDS).filter((k, i) => only === undefined || i === Number(only))) {
  const fails = { lost: 0, undone: 0, unlike: 0, back: 0, count: 0, own: 0, restless: 0, unasked: 0, mistold: 0 };
  let example = null;
  for (let r = 0; r < rounds; r++) {
    state = first + r * 7919 + name.length * 104729; serial = 0;
    const w = new World(kind);
    // Before they know of each other they may have done things on their own: of
    // two counters that meet the larger one stands, so it is right from there.
    // Where the family is out of reach it has been asked, by everybody, before anything is done: then all of it is new.
    w.quiet = true;
    if (kind.late) for (const d of w.devices) { d.away = true; await d.run(); d.away = rnd() < 0.8; }
    else { if (rnd() < 0.5) { for (let i = 0; i < 6; i++) w.act(pick(w.devices)); } await w.settle(); }
    w.quiet = false;
    const didBy = box => { const all = new Map(); for (const p of Object.values(box ? box.data.people : {})) all.set(p.name, (all.get(p.name) || 0) + (p.did || 0)); return all; };
    w.counted = w.server.box() ? w.server.box().data.count : 0; w.did = didBy(w.server.box());
    await w.play(25 + upTo(40));
    await w.settle();
    const data = w.server.box() ? w.server.box().data : { people: {}, lists: {}, count: 0, level: 1 }, there = new Set(things(data));
    const fail = (what, more) => { fails[what]++; if (!example) example = { what, seed: first + r, round: r, more, log: w.log.slice(-60) }; };

    // What the family once had and nobody took away is there. (With the box
    // taken away the devices bring back what they have.)
    const lost = [...w.server.ever.keys()].filter(t => !there.has(t) && !w.removed.has(t));
    if (lost.length) fail('lost', lost);
    if (!kind.tabs && !kind.files && !kind.kills) {
      const undone = [...w.done].filter(t => !there.has(t) && !w.removed.has(t));
      if (undone.length) fail('undone', undone);
    }
    // Each time something went with the box that was replaced the server has been told so, and has how it was before. (When all of
    // it is taken away nothing is asked of anybody.)
    if (w.server.mistold.length) fail('mistold', w.server.mistold);
    const missed = kind.ends ? [] : [...w.server.ever.keys()].filter(t => !there.has(t) && !w.server.before.has(t));
    if (missed.length) fail('mistold', missed);
    // Every device has the same, as far as it can hold it.
    for (const d of w.devices) {
      const ids = S.Ids({}, newId), game = d.game(d.tabs[0]);
      const plain = x => JSON.stringify([Object.values(x.people).map(p => [p.name, Object.entries(p.facts).sort()]).sort(), Object.values(x.lists).map(l => l.text).sort(), x.count, x.level]);
      const should = game.out(game.into(data, d.tabs[0].store, S.Ids({}, newId)), S.Ids({}, newId));
      if (plain(game.out(d.tabs[0].store, ids)) !== plain(should)) fail('unlike', [d.name, plain(game.out(d.tabs[0].store, ids)), plain(should)]);
      if (d.disk !== null && !M.same(JSON.parse(d.disk), d.tabs[0].store)) fail('unlike', 'storage and page');
      if (!kind.tabs && !kind.files && !kind.kills && d.look && d.tabs[0].store.look !== d.look) fail('own', [d.name, d.tabs[0].store.look, d.look]);
    }
    // Where no store was ever another one, what was taken away is gone (a list is never changed, only made and taken away),
    // and all that was counted is counted once: also when answers were lost and pages closed.
    if (!kind.tabs && !kind.files && !kind.ends && !kind.kills) {
      const back = Object.values(data.lists).map(l => l.text).filter(t => w.removed.has(t));
      if (back.length) fail('back', back);
      if (data.count !== w.counted) fail('count', [data.count, w.counted]);
    }
    // Whatever store has been put in the place of another, nothing is counted twice; nor when somebody was taken away and
    // has begun anew under the same name. (Two of one name cannot be told apart in a store that comes from elsewhere, nor
    // when the one is taken away here and the other there: then one of them stays, and who that is is not certain.) All that
    // was counted for whoever was never taken away is there.
    if (data.count > w.counted) fail('count', [data.count, w.counted]);
    const did = didBy({ data }), elsewhere = kind.tabs || kind.files || kind.ends || kind.kills;
    for (const [name, n] of did) if (n > (w.did.get(name) || 0) && !((elsewhere || w.gone.has(name)) && w.twins.has(name))) fail('count', [name, n, w.did.get(name) || 0]);
    if (!elsewhere) for (const [name, n] of w.did) if (!w.gone.has(name) && (did.get(name) || 0) !== n) fail('count', [name, did.get(name) || 0, n]);
    // Once more changes nothing, and is one question each.
    const puts = w.server.puts, asked = w.server.asked;
    for (const d of w.devices) { const said = await d.run(); if (said !== 'even') fail('restless', [d.name, said]); }
    if (w.server.puts !== puts) fail('restless', 'puts');
    if (w.server.asked - asked > w.devices.length) fail('unasked', w.server.asked - asked);
    taken += w.log.filter(l => l.includes('taken')).length; put += w.server.puts;
  }
  check(`${name}: nothing the family had is lost`, !fails.lost, fails.lost && `${fails.lost} rounds`);
  check(`${name}: nothing that was done is lost`, !fails.undone, fails.undone && `${fails.undone} rounds`);
  check(`${name}: in the end all have the same`, !fails.unlike, fails.unlike && `${fails.unlike} rounds`);
  check(`${name}: what was taken away is gone`, !fails.back, fails.back && `${fails.back} rounds`);
  check(`${name}: the counter is right`, !fails.count, fails.count && `${fails.count} rounds`);
  check(`${name}: what is the device's own stays`, !fails.own, fails.own && `${fails.own} rounds`);
  check(`${name}: whatever goes with a box is told`, !fails.mistold, fails.mistold && `${fails.mistold} rounds`);
  check(`${name}: once more changes nothing`, !fails.restless && !fails.unasked, (fails.restless || fails.unasked) && JSON.stringify(fails));
  if (example) console.log(`        for example round ${example.round}: ${example.what} ${JSON.stringify(example.more).slice(0, 400)}\n          ${example.log.join('\n          ')}`);
}
check('the rounds did take things in and put them', taken > rounds && put > rounds, [taken, put]);

console.log(`${good} of ${good + bad} checks passed (${rounds} rounds of ${only === undefined ? Object.keys(KINDS).length : 1} kinds from seed ${first}; ${put} boxes put, ${taken} times taken in)`);
process.exitCode = bad ? 1 : 0;
