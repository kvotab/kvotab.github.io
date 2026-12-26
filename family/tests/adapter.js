/* Whether a game's part in the family link does what ../js/family-sync.js asks
   of it. For the games' own tests:

     const tryPart = require('../../family/tests/adapter.js');
     await tryPart({ page, adds, acts, things, check });

     page()            a new page of the game, with a store that nobody has
                       done anything in: {part, ...}, where part is what the
                       game gives to KVOT_FAMILY.game, but with this page's
                       store, and the rest is for the acts
     adds              things somebody may do that take nothing away:
                       functions (page, rnd) that change the page's store as
                       the game would; rnd() is a number from 0 up to 1
     acts              the same, for those that do
     things(shared)    the names of all that is in what `out` gives and must
                       never be lost by itself
     check(what, got, want)   the test's own

   It is tried that `out` and `into` change nothing they are given and say the
   same each time; that a store that is taken in where it came from, or by
   another device, has all that was shared; that a box with rubbish in it, here
   and there at random and then in every place in turn, is met and taken in
   without an error, and as the same thing each time, and that the game's rules
   can put it together with what is here; and that three devices that do things in
   any order, with answers lost on the way, end with the same, where nothing has
   got lost, and where the server is told that something was taken away only if it
   was: what comes and goes by itself is what the game's `passing` or `gone` is for.

   node family/tests/adapter.js tries it on the two small games (toy-game.js). */
'use strict';

const M = require('../js/family-merge.js'), S = require('../js/family-sync.js');

const text = x => JSON.stringify(x);
/** Where two pieces of JSON are not the same, and what they are there; '' when they are. */
function apart(a, b, at = '') {
  if (M.same(a, b)) return '';
  if (M.isObject(a) && M.isObject(b)) for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (!M.same(a[k], b[k])) return apart(a[k], b[k], `${at}.${k}`);
  return `${at || 'all of it'}: ${String(text(a)).slice(0, 160)} / ${String(text(b)).slice(0, 160)}`;
}

/** The first thing that has a name in the one and is not in the other. */
function missing(a, b, at = '') {
  if (!M.isObject(a)) return '';
  for (const k of Object.keys(a)) { const it = M.isObject(b) && k in b ? missing(a[k], b[k], `${at}.${k}`) : `${at}.${k}`; if (it) return it; }
  return '';
}

function chance(seed) {
  let state = seed;
  return () => { state = (state + 0x6D2B79F5) | 0; let t = Math.imul(state ^ (state >>> 15), 1 | state); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/* What may stand where it should not. The last two can be neither compared nor made a text of: that throws. */
const ODD = [null, 0, -1, 1e99, NaN, '', 'x', '<b>', [], [null], {}, { x: 1 }, true, undefined, '__proto__', 'x'.repeat(9000), { toString: 1, valueOf: 1 }, [{ toString: 1, valueOf: 1 }]];

/* Something in it is gone, or is something else than it should be. */
function spoil(x, rnd, deep = 0) {
  const odd = () => ODD[Math.floor(rnd() * ODD.length)];
  if (!x || typeof x !== 'object' || !Object.keys(x).length || rnd() < 0.15) return odd();
  const keys = Object.keys(x), k = keys[Math.floor(rnd() * keys.length)], out = Array.isArray(x) ? x.slice() : Object.assign({}, x), what = rnd();
  if (what < 0.12) { if (Array.isArray(out)) out.splice(k, 1); else delete out[k]; return out; }
  if (what < 0.2 && !Array.isArray(x)) { out[['constructor', 'x', '7', 'e1', 'p1', '__proto__x'][Math.floor(rnd() * 6)]] = rnd() < 0.5 ? odd() : x[k]; return out; }
  out[k] = spoil(x[k], rnd, deep + 1);
  return out;
}

/* The ways to every place in it. Of things that are alike, two are enough: cards, people, the days of a year. */
function places(x, at = [], out = []) {
  const alike = new Map();
  for (const [k, v] of Object.entries(x)) {
    const deep = v && typeof v === 'object', kind = deep && !Array.isArray(v) ? Object.keys(v).sort().join() : deep ? 'list' : /^[a-z]+$/i.test(k) ? k : typeof v, n = alike.get(kind) || 0;
    alike.set(kind, n + 1);
    if (n > 1) continue;
    out.push([...at, k]);
    if (deep) places(v, [...at, k], out);
  }
  return out;
}
function placed(x, [k, ...on], what) {
  const out = Array.isArray(x) ? x.slice() : Object.assign({}, x);
  out[k] = on.length ? placed(x[k], on, what) : what;
  return out;
}

class Lost extends Error {}

async function tryPart({ page, adds, acts = [], things = () => [], check, rounds = 60, seed = 1 }) {
  const rnd = chance(seed), pick = list => list[Math.floor(rnd() * list.length)];
  let n = 0;
  const newId = () => `i${(++n).toString(36)}_${Math.floor(rnd() * 1e9).toString(36)}`;
  const bad = {}, wrong = (what, more) => { if (!bad[what]) bad[what] = more; };
  const some = (at, what, times) => { for (let i = 0; i < times; i++) pick(what)(at, rnd); };

  /* A box with rubbish in it comes, where a is what is shared here: it is met, taken in, taken in once more, and before that put
     together with what is here. What this device had last may be strange, too. */
  function strange(broken, a, here, other, mix, where) {
    const its = S.Ids({}, newId);
    try {
      if (here.part.meet) here.part.meet(here.part.store(), broken, S.Ids({}, newId));
      const taken = other.part.into(broken, other.part.store(), its), once = M.copy(other.part.out(taken, its));
      if (!M.same(once, JSON.parse(text(once)))) wrong('a box with rubbish in it gives JSON', where + apart(once, JSON.parse(text(once))));
      const twice = other.part.out(other.part.into(once, taken, S.Ids(its.map(), newId)), S.Ids(its.map(), newId));
      if (!M.same(once, twice)) wrong('a box with rubbish in it is the same when it is taken in once more', where + apart(once, twice));
      const mixed = [[undefined, a, broken], [{}, a, broken], [broken, a, once], [once, a, broken]].flatMap(three => [[...three, 'mine'], [...three, 'theirs']]);
      for (const [base, mine, theirs, prefer] of mix(mixed)) other.part.into(M.three(base, mine, theirs, other.part.rules, { prefer }), other.part.store(), S.Ids({}, newId));
      if (here.part.gone) for (const [was, now] of mix([[a, broken], [broken, a], [broken, broken]])) {
        const less = here.part.gone(was, now);
        if (!(was === now ? less === 0 : Number.isInteger(less) && less >= 0)) throw new Error(`gone() gives ${less}`);
      }
    } catch (e) { wrong('a box with rubbish in it is taken in', `${where}${e.stack.split('\n').slice(0, 3).join(' ')} ${text(broken).slice(0, 300)}`); }
  }

  /* ── One store ───────────────────────────────────────────────────────── */

  for (let i = 0; i < rounds; i++) {
    const here = page(), { part } = here, all = [...adds, ...acts];
    some(here, all, Math.floor(rnd() * 25));
    const was = text(part.store()), ids = S.Ids({}, newId), a = M.copy(part.out(part.store(), ids)), b = part.out(part.store(), S.Ids(ids.map(), newId));
    if (!M.same(a, b)) wrong('out says the same each time', apart(a, b));
    if (!M.same(a, JSON.parse(text(a)))) wrong('what out gives is JSON', apart(a, JSON.parse(text(a))));
    if (part.meet) part.meet(part.store(), a, S.Ids(ids.map(), newId));
    if (part.meet) part.meet(part.store(), undefined, S.Ids({}, newId));

    const given = text(a), own = part.into(a, part.store(), S.Ids(ids.map(), newId)), c = part.out(own, S.Ids(ids.map(), newId));
    if (!M.same(a, c)) wrong('a store that takes in what it has shared has the same', apart(a, c));
    if (text(part.store()) !== was) wrong('the store is not changed by out, meet and into', 'it is another');
    if (text(a) !== given) wrong('what is taken in is not changed', 'it is another');

    const other = page(), its = S.Ids({}, newId), got = M.copy(other.part.out(other.part.into(a, other.part.store(), its), its));
    if (!M.same(a, got)) wrong('another device that takes it in has all of it', apart(a, got));
    if (part.fresh && !M.same(a, part.out(part.into(a, part.fresh(), S.Ids({}, newId)), S.Ids({}, () => 'other'))) && !Object.keys(ids.map()).length) wrong('and so has a store that is new', 'it is another');

    for (let k = 0; k < 6; k++) {
      let broken = a;
      for (let times = 1 + Math.floor(rnd() * 3); times--;) broken = spoil(broken, rnd);
      if (!M.isObject(broken)) broken = {}; // family.js lets nothing else through
      strange(broken, a, here, other, all => all, '');
    }
  }
  {
    // In every place in turn, when much has been done here.
    const here = page(), other = page();
    some(here, adds, 200);
    const a = M.copy(here.part.out(here.part.store(), S.Ids({}, newId)));
    let turn = 0;
    for (const at of places(a)) for (const odd of ODD) strange(placed(a, at, odd), a, here, other, all => [all[turn++ % all.length]], `${at.join('.')}: `);
  }

  /* ── A family ────────────────────────────────────────────────────────── */

  async function family(what, last) {
    const server = { ver: 0, box: null };
    const devices = [0, 1, 2].map(i => ({ name: `d${i}`, here: page(), kept: new Map() }));
    const run = async (d, cuts) => {
      const lost = () => { if (rnd() < cuts) throw new Lost(); };
      const net = {
        get: async (box, not) => { lost(); return server.ver && server.ver !== not ? { ver: server.ver, box: JSON.parse(server.box) } : { ver: server.ver }; },
        put: async (box, ver, it, less) => {
          lost();
          if (ver !== server.ver) return { ok: false, ver: server.ver, box: server.box ? JSON.parse(server.box) : undefined };
          if (less) wrong(`${last}: nobody says that something was`, `${less}, such as ${missing(JSON.parse(server.box).data, it.data)}`);
          server.ver = ver ? ver + 1 : 100; server.box = text(it);
          lost();
          return { ok: true, ver: server.ver };
        },
      };
      const keep = { get: async box => (d.kept.has(box) ? JSON.parse(d.kept.get(box)) : null), put: async (box, it) => { d.kept.set(box, text(it)); } };
      try { return await S.run('box', d.here.part, { device: d.name, newId, whose: 'me', net, keep }); } catch (e) { if (e instanceof Lost) return 'lost'; throw e; }
    };
    for (let i = 0; i < 40; i++) {
      const d = pick(devices);
      if (rnd() < 0.55) some(d.here, what, 1); else await run(d, 0.15);
    }
    for (let i = 0; i < 3; i++) for (const d of devices) await run(d, 0);
    for (const d of devices) { const said = await run(d, 0); if (said !== 'even') wrong(`${last}: in the end there is nothing more to share`, said); }
    const sides = devices.map(d => { const { sides: s } = JSON.parse(d.kept.get('box')), it = s[d.here.part.mark()]; return M.copy(d.here.part.out(d.here.part.store(), S.Ids(it.ids, newId))); });
    for (const side of sides.slice(1)) if (!M.same(side, sides[0])) wrong(`${last}: all devices end with the same`, apart(sides[0], side));
    return { sides, devices };
  }
  for (let i = 0; i < Math.ceil(rounds / 2); i++) {
    /* What each has done is noted at once, so that it is known if it goes. */
    const done = new Set(), noted = adds.map(f => (here, r) => { f(here, r); const m = part(here); for (const x of things(m)) done.add(x); });
    const part = here => M.copy(here.part.out(here.part.store(), S.Ids({}, () => 'new')));
    const { sides } = await family(noted, 'when nothing is taken away');
    const have = new Set(things(sides[0])), gone = [...done].filter(x => !have.has(x));
    if (gone.length) wrong('when nothing is taken away: nothing is lost', gone.slice(0, 5).join(', '));
    if (acts.length) await family([...adds, ...acts], 'whatever is done');
  }

  const all = ['out says the same each time', 'what out gives is JSON', 'a store that takes in what it has shared has the same', 'the store is not changed by out, meet and into', 'what is taken in is not changed',
    'another device that takes it in has all of it', 'and so has a store that is new', 'a box with rubbish in it is taken in', 'a box with rubbish in it gives JSON', 'a box with rubbish in it is the same when it is taken in once more',
    'when nothing is taken away: in the end there is nothing more to share', 'when nothing is taken away: all devices end with the same', 'when nothing is taken away: nothing is lost',
    'when nothing is taken away: nobody says that something was',
    ...(acts.length ? ['whatever is done: in the end there is nothing more to share', 'whatever is done: all devices end with the same'] : [])];
  for (const what of all) check(what, bad[what] || 'so', 'so');
}

module.exports = tryPart;

if (require.main === module) {
  const TOY = require('./toy-game.js');
  let good = 0, failed = 0;
  const check = (what, got, want) => { if (got === want) good++; else { failed++; console.log(`FAILED  ${what}\n        ${got}`); } };
  const on = (kind, single) => () => {
    const here = { store: kind.fresh() };
    here.part = {
      rules: kind.rules, out: kind.out, into: single ? kind.into : kind.into(99), meet: kind.meet, busy: () => false, fresh: () => (single ? kind.clean(here.store) : kind.fresh()),
      store: () => here.store, mark: () => here.store.mark || '', stamp: m => { here.store.mark = m; }, take: (s, m) => { here.store = s; s.mark = m; },
    };
    return here;
  };
  let n = 0;
  const people = s => Object.values(s.people), any = (l, r) => l[Math.floor(r() * l.length)];
  (async () => {
    await tryPart({
      page: on(TOY.many, false), check: (what, ...a) => check(`many: ${what}`, ...a),
      adds: [
        ({ store: s }, r) => { any(people(s), r).facts[`f${++n}`] = { d: Math.floor(r() * 9), n }; },
        ({ store: s }, r) => { const name = any(['Kim', 'Eva', 'Bo'], r); if (!people(s).some(p => p.name === name)) s.people[`p${10 + Math.floor(r() * 1e6)}`] = { name, facts: {} }; },
        ({ store: s }, r) => { s.lists[`e${10 + Math.floor(r() * 1e6)}`] = { name: 'Lista', text: `text ${++n}` }; },
        ({ store: s }) => { s.count++; },
      ],
      acts: [({ store: s }, r) => { const id = any(Object.keys(s.lists), r); if (id) delete s.lists[id]; }, ({ store: s }, r) => { const l = any(Object.values(s.lists), r); if (l) l.text = `text ${++n}`; }],
      things: x => [...Object.values(x.people).flatMap(p => Object.keys(p.facts)), ...Object.values(x.lists).map(l => l.text)],
    });
    await tryPart({
      page: on(TOY.one, true), check: (what, ...a) => check(`one: ${what}`, ...a),
      adds: [({ store: s }, r) => { const l = `l${Math.floor(r() * 30)}`; s.stars[l] = Math.max(s.stars[l] || 0, 1 + Math.floor(r() * 3)); }, ({ store: s }) => { s.points += 5; }, ({ store: s }, r) => { s.loud = Math.floor(r() * 9); }],
      acts: [({ store: s }) => { s.stars = {}; s.points = 0; }],
      things: x => Object.keys(x.stars),
    });
    console.log(`${good} of ${good + failed} checks passed`);
    process.exitCode = failed ? 1 : 0;
  })();
}
