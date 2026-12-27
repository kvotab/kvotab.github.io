/*
  Whatever is kept, or read from a file, or comes from another of a family's
  devices, may have been cut short, mended by hand or made by somebody who
  wishes no good. A store with everything in it is broken in one to six places,
  by the numbers of a seed, some thousands of times; each time the page has to
  make something of it that it can trust, and go on from there.
  Run: node bokstaver/tests/test-hostile.js [stores] [seed]
       node bokstaver/tests/test-hostile.js --one 7       (writes one of them out, for test-random.py;
                                                           --whole 7 one that is not broken)
*/
'use strict';
const assert = require('node:assert');
const H = require('./hand.js');
const S = require('../js/bokstaver-store.js');
const SAFE = require('../js/bokstaver-safe.js');
const OVER = require('../js/bokstaver-over.js');
const ONE = /^--(one|whole)$/.test(process.argv[2]) ? process.argv[2] : '';
const GL = H.GL, STORES = Number(process.argv[2]) || 1500, SEED = Number(process.argv[3]) || 20261227;
const DAY = ONE ? S.dayOf() : 20804, ALL = Object.values(GL.SETS).flat();
let checks = 0, at = '';
const same = (what, a, b) => { checks++; assert.deepStrictEqual(a, b, `${what} (${at})`); };
const ok = (what, cond, more) => { checks++; if (!cond) assert.fail(`${what} (${at})${more !== undefined ? ': ' + more : ''}`); };
const json = v => JSON.parse(JSON.stringify(v));

// ── A store with everything in it ───────────────────────────────────────────
function full(rnd) {
  const all = S.fresh(), ink = ch => H.write(H.plain(GL.glyph(ch)), rnd, { unit: 1, base: 0, left: 0 });
  for (const who of ['Kim', 'Åsa-Li']) {
    const w = S.writer(who, { left: rnd() < 0.5, slant: rnd() < 0.5, hook: rnd() < 0.5 });
    w.sets = ['small', 'big', 'figure'].slice(0, 1 + Math.floor(rnd() * 3));
    w.own = ['katt', 'Vi ses i morgon!'];
    S.checked(w, { a: { ink: ink('a'), way: 'right' }, o: { ink: ink('o'), way: 'other', kind: 'back' }, l: { ink: ink('l'), way: 'none' } }, DAY - 30);
    S.checked(w, { o: { ink: ink('o'), way: 'right' } }, DAY - 3);
    for (const ch of 'coadg7') S.mark(w, ch, Math.floor(rnd() * 7), 6, DAY - Math.floor(rnd() * 20));
    S.keepBest(w, 'a', ink('a'), 3, DAY - 2);
    S.ran(w, 21, DAY - 4); S.ran(w, 25, DAY - 1);
    const page = [ink('v'), ink('i')];
    S.wroteSame(w, { pace: 40, right: 30, all: 33, even: [80, 70, -1, 90], page }, DAY - 20); S.wroteSame(w, { pace: 44, right: 32, all: 33, even: [81, 72, 60, 90], page }, DAY - 2);
    S.begin(w, DAY);
    w.sat = { small: DAY - 5 };
    all.writers.push(w);
  }
  all.now = all.writers[0].id;
  return json(all);
}

// ── Breaking it ─────────────────────────────────────────────────────────────
const JUNK = [null, true, false, 0, -1, 1, 0.5, 3.7, 1e6, 1e21, 1e308, -1e308, '', ' ', 'x', 'a', '7', 'x'.repeat(5000), '<img src=x onerror=alert(1)>', '\u0000', '\ud800', '🚲', [], [[]], [null], {}, { a: 1 }, { length: 3 }, [1, 2, 3], [[1, 2, 3, 4]], [[1e300, -1e300, -5, 1e9]], { toString: null }, { __proto__: null, level: 9 }, 'constructor', 20804, 20805, 99999];
function places(node, out = []) {
  if (node && typeof node === 'object') for (const k of Object.keys(node)) { out.push([node, k]); places(node[k], out); }
  return out;
}
function broken(all, rnd) {
  const pick = list => list[Math.floor(rnd() * list.length)];
  for (let n = 1 + Math.floor(rnd() * 6); n; n--) {
    const [node, k] = pick(places(all)) || [], how = rnd();
    if (!node) break;
    if (how < 0.55) node[k] = json(pick(JUNK));
    else if (how < 0.7) { if (Array.isArray(node)) node.splice(Number(k), 1); else delete node[k]; }
    else if (how < 0.8 && Array.isArray(node)) node.push(json(pick(JUNK)));
    else if (how < 0.88 && typeof node[k] === 'number') node[k] = pick([-node[k], node[k] + 0.5, node[k] * 1e6, String(node[k]), node[k] + 40000]);
    else if (Array.isArray(node[k])) node[k] = [...node[k], ...node[k], ...node[k]].reverse();
    else node[pick(['a', 'ß', 'å', '7', 'level', 'day', 'who', 'id', '__proto__x'])] = json(node[k]);
  }
  return all;
}
function torn(text, rnd) {
  const n = Math.floor(rnd() * text.length), how = rnd();
  return how < 0.4 ? text.slice(0, n) : how < 0.7 ? text.slice(0, n) + String.fromCharCode(Math.floor(rnd() * 300)) + text.slice(n + 1) : text.slice(0, n) + text.slice(n + Math.floor(rnd() * 200));
}

// ── What has to hold ────────────────────────────────────────────────────────
const whole = v => Number.isInteger(v);
/** A store that the page can trust, and that stays as it is when it is put down and read again. */
function trusted(all, what) {
  same(`${what}: put down and read again it is the same`, json(S.sound(json(all))), json(all));
  for (const w of all.writers) {
    ok(`${what}: somebody has a name and an id`, typeof w.who === 'string' && w.who.length > 0 && w.who.length < 25 && /^[\w-]{1,20}$/.test(w.id), JSON.stringify([w.who, w.id]));
    ok(`${what}: days are days`, w.days.every(d => whole(d) && d > 0 && d < 1e6), w.days);
    for (const [ch, s] of Object.entries(w.letters)) {
      ok(`${what}: a letter is one`, ALL.includes(ch), ch);
      ok(`${what}: what is known of it are whole numbers`, [s.level, s.due, s.last, s.good, s.bad].every(v => whole(v) && v >= 0) && s.level < S.WAIT.length, JSON.stringify(s).slice(0, 90));
      for (const q of [s.before, s.after, s.best]) if (q) ok(`${what}: ink is ink, of a day`, whole(q.day) && q.day >= 0 && q.ink.length > 0 && q.ink.every(r => r.length % 4 === 0 && r.every(v => Math.abs(v) < 1e5)), JSON.stringify(q).slice(0, 120));
    }
  }
}
/** Everything that asks the store of something, and every way of going on. */
function used(all) {
  for (const w of all.writers) {
    const p = S.plan(w, DAY), t = S.todays(w, DAY), c = S.toCheck(w, DAY), a = OVER.about(w, DAY);
    ok('the day has letters', [...p.review, ...p.fresh, ...t.review, ...t.fresh, ...t.done, ...c.left].every(ch => ALL.includes(ch)) && whole(p.waiting));
    ok('what there is to do besides is known', ['', 'same', 'check'].includes(S.timeFor(w, DAY)));
    ok('the inks are told of', S.inks(w).every(i => typeof i.open === 'boolean'));
    ok('a parent is told something', OVER.advice(a).length > 10 && whole(a.lately) && whole(a.total) && (a.since === null || (whole(a.since) && a.since >= 0)) && !/undefined|NaN|null/.test(JSON.stringify([a.other.map(q => q.text), OVER.advice(a)])), JSON.stringify(a).slice(0, 200));
    ok('and how far it has come', w.sets.every(set => { const q = S.progress(w, set); return whole(q.learned) && whole(q.begun) && q.learned + q.begun <= q.all; }));
    // On from here. (A count that stands at its ceiling, a thousand million, begins anew: nobody writes that much.)
    for (const q of Object.values(w.letters)) { q.good %= 1e9; q.bad %= 1e9; }
    S.begin(w, DAY); S.mark(w, 'a', 6, 6, DAY); S.mark(w, 'k', 1, 6, DAY); S.slip(w, 'o', DAY); S.wordDone(w, DAY); S.ran(w, 12, DAY);
    S.checked(w, { e: { ink: H.plain(GL.glyph('e')), way: 'other', kind: 'back' } }, DAY);
    S.wroteSame(w, { pace: 40, right: 30, all: 33, even: [80, 70, -1, 90], page: [H.plain(GL.glyph('v'))] }, DAY);
    ok('today is a day with the pen', w.days.includes(DAY));
  }
  SAFE.copyOf(all, 'text', 'day', DAY, 1); SAFE.worth(all);
}

// ── Some thousands of them ──────────────────────────────────────────────────
const rnd = H.random(SEED), t0 = Date.now();
if (ONE) { const all = full(rnd); process.stdout.write(ONE === '--whole' ? JSON.stringify(all) : (t => (rnd() < 0.2 ? torn(t, rnd) : t))(JSON.stringify(broken(all, rnd)))); return; }
let read = 0, writers = 0, files = 0;
const base = Array.from({ length: 5 }, () => full(rnd));
for (const [i, all] of base.entries()) { at = `whole ${i}`; same('a whole one is trusted as it is', S.sound(json(all)), all); }
let was = S.sound(json(base[0]));
for (let i = 0; i < STORES; i++) {
  const text = JSON.stringify(broken(json(base[i % base.length]), rnd)), cut = rnd() < 0.25 ? torn(text, rnd) : text;
  at = `seed ${SEED}, store ${i}`;
  try {
    const all = S.read(cut);
    if (!all) { assert.throws(() => { const raw = JSON.parse(cut); if (!raw || !Array.isArray(raw.writers)) throw new Error('no store'); }); checks++; continue; }
    read++; writers += all.writers.length;
    trusted(all, 'read');
    const both = S.merge(json(was), S.read(cut));
    trusted(both, 'put together with what is here');
    ok('nobody who was here is gone', was.writers.every(w => both.writers.some(q => q.id === w.id)));
    ok('and no day with the pen', was.writers.every(w => { const q = both.writers.find(o => o.id === w.id); return w.days.slice(-300).every(d => q.days.includes(d) || q.days.length >= S.ROOM.days); }));
    used(all);
    trusted(all, 'gone on with');
    const f = S.fromFile(S.toFile(all));
    if (all.writers.length) { files++; same('saved to a file and read again', json(f.all.writers), json(all.writers)); } else ok('an empty file says so', !!f.error);
    if (i % 7 === 0 && all.writers.length) was = all.writers.length > 6 ? S.sound(json(base[i % base.length])) : all;
  } catch (e) {
    if (e.code !== 'ERR_ASSERTION') e.message += ` (${at})`;
    console.error(cut.length < 3000 ? cut : cut.slice(0, 400) + ' …');
    throw e;
  }
}
ok('most of them were still something', read > STORES / 2 && writers > STORES / 2 && files > STORES / 2, `${read} ${writers} ${files}`);
console.log(`${checks} checks in ${((Date.now() - t0) / 1000).toFixed(1)} s: of ${STORES} broken stores ${read} could be read, and the page can go on from each.`);
