#!/usr/bin/env node
/* Putting together (family/js/family-merge.js), in Node:

       node family/tests/test-merge.mjs [seed]        # a second or two

   First each kind of change by itself, then changes made at random to the
   same thing on two sides: whatever only one side has changed must come out
   as that side has it, and the two sides must get the same answer whoever
   puts together. Exit status is 0 when every check passes. */

import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const M = require('../js/family-merge.js');
const S = require('../js/family-sync.js');

let good = 0, bad = 0;
const show = x => JSON.stringify(x);
function check(what, got, want) {
  if (M.same(got, want)) { good++; return; }
  bad++;
  console.log(`FAILED  ${what}\n        got  ${show(got)}\n        want ${show(want)}`);
}

/* ── One change at a time ──────────────────────────────────────────────── */

const base = { a: 1, b: { x: 1, y: 2 }, c: [1, 2] };
check('nothing changed', M.three(base, base, base), base);
check('changed here', M.three(base, { ...base, a: 2 }, base), { ...base, a: 2 });
check('changed there', M.three(base, base, { ...base, a: 3 }), { ...base, a: 3 });
check('both, different things', M.three(base, { ...base, a: 2 }, { ...base, b: { x: 1, y: 9 } }), { a: 2, b: { x: 1, y: 9 }, c: [1, 2] });
check('both the same', M.three(base, { ...base, a: 7 }, { ...base, a: 7 }), { ...base, a: 7 });
check('both, one thing: here', M.three({ a: 1 }, { a: 2 }, { a: 3 }), { a: 2 });
check('both, one thing: there', M.three({ a: 1 }, { a: 2 }, { a: 3 }, null, { prefer: 'theirs' }), { a: 3 });
check('added on both sides', M.three({}, { a: 1 }, { b: 2 }), { a: 1, b: 2 });
check('removed here', M.three(base, { a: 1, c: [1, 2] }, base), { a: 1, c: [1, 2] });
check('removed there', M.three(base, base, { a: 1, c: [1, 2] }), { a: 1, c: [1, 2] });
check('removed here, another changed there', M.three({ p: { a: 1 }, q: { a: 1 } }, { q: { a: 1 } }, { p: { a: 1 }, q: { a: 2 } }), { q: { a: 2 } });
check('removed here, the same changed there: it stays', M.three({ p: { a: 1, b: 1 } }, {}, { p: { a: 2, b: 1 } }), { p: { a: 2, b: 1 } });
check('removed there, the same changed here: it stays', M.three({ p: { a: 1, b: 1 } }, { p: { a: 1, b: 5 } }, {}), { p: { a: 1, b: 5 } });
check('the first meeting', M.three(undefined, { a: 1, b: 1 }, { b: 2, c: 3 }, null, { prefer: 'theirs' }), { a: 1, b: 2, c: 3 });
check('null is a value', M.three({ a: null }, { a: null }, { a: 1 }), { a: 1 });
check('an object where there was a number', M.three({ a: 1 }, { a: { x: 1 } }, { a: 1 }), { a: { x: 1 } });

/* ── The rules ─────────────────────────────────────────────────────────── */

check('max', M.three({ a: 1 }, { a: 5 }, { a: 3 }, { a: 'max' }), { a: 5 });
check('max, dates', M.three({}, { a: '2026-12-01' }, { a: '2026-12-24' }, { a: 'max' }), { a: '2026-12-24' });
check('max, yes and no', M.three({}, { a: true }, { a: false }, { a: 'max' }), { a: true });
check('min', M.three({ a: 9 }, { a: 5 }, { a: 3 }, { a: 'min' }), { a: 3 });
check('put back to nothing here, untouched there', M.three({ a: 9 }, { a: 0 }, { a: 9 }, { a: 'max' }), { a: 0 });
check('* stands for any name', M.three({}, { p: { q: { n: 1 } } }, { p: { q: { n: 4 } } }, { 'p.*.n': 'max' }), { p: { q: { n: 4 } } });
check('a name of its own before *', M.three({}, { p: { n: 1, m: 1 } }, { p: { n: 4, m: 4 } }, { 'p.*': 'max', 'p.m': 'min' }), { p: { n: 4, m: 1 } });
check('a function', M.three({ a: 1 }, { a: 2 }, { a: 3 }, { a: (m, t, b) => [m, t, b] }), { a: [2, 3, 1] });
const told = (base1, how) => { let got; M.three(base1, { a: { n: 2 } }, { a: { n: 3 } }, { 'a.n': (m, t, b, x) => { got = [b, x.prefer, x.met]; return m; } }, how); return got; };
check('... is told whether the two have met, and who is preferred', [told({ a: { n: 1 } }), told({}), told(undefined, { prefer: 'theirs' })], [[1, 'mine', true], [undefined, 'mine', true], [undefined, 'theirs', false]]);
check('whole', M.three({}, { a: { x: 1 } }, { a: { y: 2 } }, { a: 'whole' }), { a: { x: 1 } });
const list = (b, m, t, how) => M.three({ l: b }, { l: m }, { l: t }, { l: 'list' }, how).l;
check('list: added on both sides', list([1, 2], [1, 9, 2], [1, 2, 3]), [1, 9, 2, 3]);
check('list: taken out here, added there', list([1, 2, 3], [1, 3], [1, 2, 3, 4]), [1, 3, 4]);
check('list: the same thing added on both sides is one', list([1], [1, 2], [1, 3, 2]), [1, 3, 2]);
check('list: first', list([1], [0, 1], [1, 2]), [0, 1, 2]);
check('list: several after one another', list([1], [1, 5, 6, 7], [1, 2]), [1, 5, 6, 7, 2]);
check('list: the first meeting, theirs and then what is new', list(undefined, [3, 1, 9], [1, 2], { prefer: 'theirs' }), [1, 2, 3, 9]);
check('list: nothing in common, and what is here comes first', list(undefined, [3, 1, 9], [1, 2]), [3, 1, 9, 2]);
const lines = (b, m, t, how) => M.three({ l: b }, { l: m }, { l: t }, { l: 'lines' }, how).l;
check('lines: nothing in common', [lines(undefined, 'a\nb', 'b\nc'), lines(undefined, 'a\nb', 'b\nc', { prefer: 'theirs' })], ['a\nb\nc', 'b\nc\na']);
check('lines: added on both sides', lines('hund=dog', 'hund=dog\nkatt=cat', 'mus=mouse\nhund=dog'), 'mus=mouse\nhund=dog\nkatt=cat');
check('lines: one mended here, one taken out there', lines('a=1\nb=2\nc=3', 'a=1\nb=9\nc=3', 'b=2\nc=3'), 'b=9\nc=3');
check('lines: all taken out here, one added there', lines('a=1', '', 'a=1\nb=2'), '\nb=2');
check('list: moved about here only', list([1, 2, 3], [3, 2, 1], [1, 2, 3]), [3, 2, 1]);
check('list: words', list([['a', 'b']], [['a', 'b'], ['c', 'd']], [['a', 'x']]), [['c', 'd'], ['a', 'x']]);
check('set', M.three({ l: [1, 2] }, { l: [1, 2, 3] }, { l: [2, 4] }, { l: 'set' }).l, [2, 4, 3]);
const { sum, latest, least, chosen } = S.RULES;
check('sum', M.three({ n: 10 }, { n: 15 }, { n: 12 }, { n: sum }), { n: 17 });
check('sum: as many on both sides', M.three({ a: { n: 10, x: 1 } }, { a: { n: 13, x: 1 } }, { a: { n: 13, x: 1 } }, { 'a.n': sum }), { a: { n: 16, x: 1 } });
check('sum: a branch where nothing is counted', M.three({ a: { n: 1 }, b: 1 }, { a: { n: 1 }, b: 2 }, { a: { n: 1 }, b: 2 }, { 'a.n': sum }), { a: { n: 1 }, b: 2 });
check('sum: put back here, gone on there', M.three({ n: 500 }, { n: 0 }, { n: 510 }, { n: sum }), { n: 10 });
check('sum: at the first meeting the larger', M.three(undefined, { n: 5 }, { n: 7 }, { n: sum }), { n: 7 });
check('sum: new on both sides since they met', M.three({}, { n: 5 }, { n: 7 }, { n: sum }), { n: 12 });
check('sum: begun anew on both sides', M.three({ n: 500 }, { n: 5 }, { n: 7 }, { n: sum }), { n: 12 });
check('latest', M.three({}, { f: { d: '2026-12-02', n: 1 } }, { f: { d: '2026-12-01', n: 9 } }, { f: latest('d', 'n') }), { f: { d: '2026-12-02', n: 1 } });
check('latest: the next field when the first is the same', M.three({}, { f: { d: 'x', n: 1 } }, { f: { d: 'x', n: 9 } }, { f: latest('d', 'n') }), { f: { d: 'x', n: 9 } });
check('chosen: at the first meeting the family\'s, unless nobody has touched it there', [[1, 2], [1, 0], [0, 2], [0, 0]].map(([n, m]) => M.three(undefined, { n }, { n: m }, { n: chosen(0) }, { prefer: 'theirs' }).n), [2, 1, 2, 0]);
check('chosen: what is no number or text', [['a'], ['b']].map(list => M.three(undefined, { list: ['c'] }, { list }, { list: chosen(['a']) }, { prefer: 'theirs' }).list), [['c'], ['b']]);
check('chosen: else the one made here, also one that is taken back', [[1, 2], [0, 2], [1, 0]].map(([n, m]) => M.three({ n: 7 }, { n }, { n: m }, { n: chosen(0) }).n), [1, 0, 1]);
check('least, 0 is none', [least(0, 5), least(5, 0), least(3, 5)], [5, 5, 3]);
// What a box holds may be anything: an object that can be neither compared nor made a text of is as good as nothing.
const odd = JSON.parse('{"toString": 1, "valueOf": 1}');
check('nothing to compare: the other one stands', ['max', 'min', least, sum].flatMap(rule => [M.three({}, { n: 4 }, { n: odd }, { n: rule }).n, M.three({}, { n: odd }, { n: 4 }, { n: rule }).n]), Array(8).fill(4));
check('latest: a field that cannot be compared', [[{ d: odd, n: 9 }, { d: 'x', n: 1 }], [{ d: 'x', n: 1 }, { d: odd, n: 9 }], [{ d: odd, n: 1 }, { d: [odd], n: 1 + 1 }], [{ d: null, n: 3 }, { n: 1 }]].map(([a, b]) => latest('d', 'n')(a, b).n), [1, 1, 2, 3]);

/* ── Names that could do harm, and what is given back ──────────────────── */

const evil = JSON.parse('{"__proto__": {"x": 1}, "constructor": 2, "a": 1}');
const out = M.three({}, evil, { b: 1 });
check('odd names are names', [Object.keys(out).sort(), {}.x], [['__proto__', 'a', 'b', 'constructor'], undefined]);
// The games go on with what comes out: ordinary objects, whichever way they came.
const plain = x => typeof x !== 'object' || x === null || (Array.isArray(x) || Object.getPrototypeOf(x) === Object.prototype) && Object.values(x).every(plain);
check('what comes out is ordinary objects', [M.three({ a: { x: 1 } }, { a: { x: 1, y: { z: 1 } } }, { a: { x: 2 }, b: {} }), M.three(undefined, undefined, { a: {} }), M.copy({ a: [{ b: {} }] })].map(plain), [true, true, true]);
const mine = { p: { q: [1] } }, gave = M.three({}, mine, {});
gave.p.q.push(2);
check('what is given back is a copy', mine, { p: { q: [1] } });
check('same, whatever the order', M.same({ a: 1, b: [{ c: 1, d: 2 }] }, { b: [{ d: 2, c: 1 }], a: 1 }), true);
check('not the same', [M.same({ a: 1 }, { a: 1, b: undefined }), M.same([1], { 0: 1 }), M.same(null, {}), M.same('', 0)], [false, false, false, false]);

/* ── What has gone ─────────────────────────────────────────────────────── */

const garden = { people: { p1: { name: 'Kim', facts: { x: 1, y: 2 }, open: { i: 3, cards: [1, 2] } }, p2: { name: 'Eva', facts: {} } }, lists: { l1: { words: [['ko', 'cow'], ['gris', 'pig']] } }, order: ['p1', 'p2'], text: 'a\nb\nc' };
const but = f => { const x = M.copy(garden); f(x); return x; }, went = (f, ...passing) => M.gone(garden, but(f), passing);
check('nothing has gone', [went(() => {}), M.gone(undefined, garden), M.gone({}, garden)], [0, 0, 0]);
check('what is new, or is something else now, has not gone', went(x => { x.people.p3 = { name: 'Bo' }; x.people.p1.name = 'Kimmen'; x.people.p1.facts.x = 0; x.lists.l1.words.push(['häst', 'horse']); x.text += '\nd'; }), 0);
check('a name, with all that it had', [went(x => { delete x.people.p1.facts.x; }), went(x => { delete x.people.p2; }), went(x => { delete x.lists; }), went(x => { x.lists = 7; })], [1, 3, 5, 4]);
check('what stood in a list, and the lines of a text', [went(x => { x.lists.l1.words.shift(); }), went(x => { x.order = 'none'; }), went(x => { x.text = 'c\nd'; }), went(x => { delete x.text; })], [1, 2, 2, 1]);
check('all of it', M.gone(garden, {}), 23);
check('what comes and goes by itself is not counted', [went(x => { delete x.people.p1.open; }), went(x => { delete x.people.p1.open; }, 'people.*.open'), went(x => { x.people = {}; }, 'people.*.open', 'order')], [5, 0, 8]);
check('and is left out', M.without(garden, ['people.*.open', 'lists', 'none.of.it']), but(x => { delete x.people.p1.open; delete x.lists; }));
check('nothing is left out where nothing is said', [M.without(garden), M.without(undefined, ['a']), M.without('x', ['a']), M.without({ a: [1] }, ['a.b'])], [garden, undefined, 'x', { a: [1] }]);
check('and what it was is as it was', [Object.keys(garden).length, garden.people.p1.open.i], [4, 3]);

/* ── At random ─────────────────────────────────────────────────────────── */

let seed = Number(process.argv[2]) || Date.now() % 1e9;
const start = seed;
const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = l => l[Math.floor(rnd() * l.length)];
const names = ['a', 'b', 'c', 'd', '1', 'å/ä'];
const value = depth => (depth && rnd() < 0.6 ? Object.fromEntries(names.filter(() => rnd() < 0.5).map(k => [k, value(depth - 1)])) : Math.floor(rnd() * 5));
function change(x, touched, path = '') {
  const y = M.copy(x);
  for (let i = 0; i < 1 + rnd() * 3; i++) {
    let o = y, p = path;
    for (;;) {
      const k = pick(names), q = `${p}.${k}`;
      if (M.isObject(o[k]) && rnd() < 0.7) { o = o[k]; p = q; continue; }
      if (rnd() < 0.3) delete o[k]; else o[k] = value(1);
      touched.push(q);
      break;
    }
  }
  return y;
}
const leaf = (x, p) => p.split('.').slice(1).reduce((o, k) => (M.isObject(o) ? o[k] : undefined), x);
let alone = 0, order = 0, wrong = 0;
for (let i = 0; i < 20000; i++) {
  const b = value(3), was = M.isObject(b) ? b : { a: b }, tm = [], tt = [];
  const m = change(was, tm), t = change(was, tt);
  // Changed on both sides: the place itself, something in it, or what it lies in (which one side may have changed after it).
  const near = (p, q) => q === p || q.startsWith(`${p}.`) || p.startsWith(`${q}.`);
  const clash = (p, own, other) => own.some(o => near(p, o) && other.some(q => near(o, q)));
  const all = M.three(was, m, t);
  for (const p of tm) if (!clash(p, tm, tt)) { alone++; if (!M.same(leaf(all, p), leaf(m, p))) wrong++; }
  for (const p of tt) if (!clash(p, tt, tm)) { alone++; if (!M.same(leaf(all, p), leaf(t, p))) wrong++; }
  // Whoever puts together: with "mine" and "theirs" changing places, the same comes out.
  if (!M.same(M.three(was, m, t, null, { prefer: 'mine' }), M.three(was, t, m, null, { prefer: 'theirs' }))) order++;
}
check(`at random (seed ${start}): what one side alone has changed is as that side has it, ${alone} times`, wrong, 0);
check('at random: the same whoever puts together', order, 0);

console.log(`${good} of ${good + bad} checks passed`);
process.exitCode = bad ? 1 : 0;
