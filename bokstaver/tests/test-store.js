/*
  What is remembered: when a letter comes back, what is done today, and that
  nothing that comes from a file or an old version can upset the page.
  Run: node bokstaver/tests/test-store.js
*/
'use strict';
const assert = require('node:assert');
const S = require('../js/bokstaver-store.js');
const H = require('./hand.js');
const J = require('../js/bokstaver-judge.js');
const GL = H.GL;
let checks = 0;
const ok = (what, cond, more) => { checks++; if (!cond) assert.fail(what + (more ? ': ' + more : '')); };
const same = (what, a, b) => { checks++; assert.deepStrictEqual(a, b, what); };

// ── When a letter comes back ────────────────────────────────────────────────
{
  const w = S.writer('Ett barn');
  let day = 1000;
  const waits = [];
  for (let i = 0; i < 7; i++) { const s = S.mark(w, 'a', 6, 6, day); waits.push(s.due - day); day = s.due; }
  same('longer and longer apart', waits, [1, 2, 4, 8, 16, 32, 32]);
  S.mark(w, 'a', 2, 6, day);
  same('gone wrong: back to the beginning', [S.peek(w, 'a').level, S.peek(w, 'a').due], [1, day + 1]);
  S.mark(w, 'b', 6, 6, 10); S.mark(w, 'b', 6, 6, 10);
  same('twice the same day is once', S.peek(w, 'b').level, 1);
  S.mark(w, 'c', 5, 6, 10); same('one of six may go wrong', S.peek(w, 'c').level, 1);
  S.mark(w, 'd', 2, 3, 10); same('two of three: tomorrow again', [S.peek(w, 'd').level, S.peek(w, 'd').due], [1, 11]);
  S.mark(w, 'e', 3, 3, 10); S.mark(w, 'e', 3, 3, 11); S.mark(w, 'e', 3, 3, 13); same('learned after three times', S.peek(w, 'e').level >= S.SITS, true);
  S.slip(w, 'e', 14); same('a slip in a word brings it back', [S.peek(w, 'e').level, S.peek(w, 'e').due], [2, 15]);
  S.slip(w, 'z', 14); same('a slip with a letter that is not learned changes no plan', S.peek(w, 'z').level, 0);
}

// ── The first look ──────────────────────────────────────────────────────────
{
  const w = S.writer('X'), ink = H.write(H.plain(GL.glyph('a')), H.random(3)), found = {};
  for (const ch of GL.SETS.small) found[ch] = { ink, way: 'oagn'.includes(ch) ? 'other' : 'right', kind: 'turn' };
  S.checked(w, found, 500);
  ok('what went right is half learned', S.peek(w, 'l').level === 2 && S.peek(w, 'l').due > 500);
  ok('what went another way is to be learned', 'oagn'.split('').every(ch => S.peek(w, ch).level === 0 && S.peek(w, ch).before.way === 'other'));
  const p = S.plan(w, 500);
  same('the first day: two new, of those that went another way, in one family', p.fresh, ['o', 'a']);
  same('and nothing to come back to yet', p.review, []);
  ok('later there is something to come back to', S.plan(w, 506).review.length === 5 && S.plan(w, 506).waiting > 10);
  ok('and then only one or two new ones', S.plan(w, 506).fresh.length === 1);
  const before = JSON.stringify(S.peek(w, 'a').before);
  S.mark(w, 'a', 6, 6, 501); S.checked(w, { a: { ink, way: 'right' } }, 600);
  ok('the first look is kept, a later one is put beside it', JSON.stringify(S.peek(w, 'a').before) === before && S.peek(w, 'a').after.way === 'right');
}
{
  const w = S.writer('Y'), seen = [];
  same('without a first look the first letters are those of the first family', S.plan(w, 1).fresh, ['c', 'o']);
  // A year of a little every day: everything is learned, and no day is long.
  let day = 100, longest = 0;
  for (; day < 465; day++) {
    const p = S.plan(w, day);
    longest = Math.max(longest, p.review.length + p.fresh.length);
    for (const ch of p.review) S.mark(w, ch, 3, 3, day);
    for (const ch of p.fresh) { S.mark(w, ch, 6, 6, day); seen.push(ch); }
    if (S.progress(w, 'small').learned === 29) break;
  }
  ok('all the small letters sit in less than six weeks', day - 100 < 42, day - 100);
  ok('a day is never more than seven letters', longest <= 7, longest);
  same('every letter is new once', new Set(seen).size, seen.length);
  same('the letters come family by family', seen.slice(0, 12).sort().join(''), GL.FAMILIES[0].chars.slice().sort().join(''));
  w.sets = ['small', 'big', 'figure'];
  ok('then the capitals', S.plan(w, day + 1).fresh.every(ch => GL.setOf(ch) === 'big'));
}

// ── What comes first ────────────────────────────────────────────────────────
{
  const w = S.writer('V'), ink = H.write(H.plain(GL.glyph('a')), H.random(3));
  S.checked(w, { n: { ink, way: 'other', kind: 'start' } }, 50);
  same('a letter that went another way comes before those that were never tried', S.plan(w, 50).fresh, ['n']);
  // Seven to come back to and room for five: the two that can wait are those that were due last.
  [['c', 60], ['o', 54], ['a', 57], ['d', 52], ['l', 59], ['i', 51], ['t', 53]].forEach(([ch, due]) => Object.assign(S.get(w, ch), { level: 2, due }));
  const p = S.plan(w, 60);
  same('the longest overdue first', p.review, ['i', 'd', 't', 'o', 'a']);
  same('and it is known how many had to wait', p.waiting, 2);
}

// ── The day ─────────────────────────────────────────────────────────────────
same('a day begins at midnight here', S.dayOf(new Date(2026, 11, 25, 0, 0, 1)) - S.dayOf(new Date(2026, 11, 24, 23, 59, 59)), 1);
same('and lasts until the next', S.dayOf(new Date(2026, 11, 25, 0, 0, 1)), S.dayOf(new Date(2026, 11, 25, 23, 59, 59)));
same('its date', S.dateOf(S.dayOf(new Date(2026, 11, 25, 12))), '2026-12-25');

// ── Ink ─────────────────────────────────────────────────────────────────────
for (const ch of Object.values(GL.SETS).flat()) {
  const f = H.frame(), ink = H.write(H.plain(GL.glyph(ch)), H.random(8)).map(r => r.map(q => ({ x: (q.x - f.left) / f.unit, y: (q.y - f.base) / f.unit, t: q.t, p: 0.4 }))), rows = S.pack(ink), back = S.unpack(rows);
  same(`${ch}: as many strokes`, back.length, ink.length);
  ok(`${ch}: small enough to keep`, JSON.stringify(rows).length < 1400, JSON.stringify(rows).length);
  const v = J.judge(back, ch);
  ok(`${ch}: judged as before it was kept`, v.way === 'right', v.way + ' ' + v.faults.map(q => q.kind));
  const long = r => r[r.length - 1].t - r[0].t;
  ok(`${ch}: at the same pace`, Math.abs(long(back[0]) - long(ink[0])) < 60 + 6 * back[0].length, long(back[0]) + ' ' + long(ink[0]));
}

// ── Kept and read again ─────────────────────────────────────────────────────
{
  const box = {}, storage = { getItem: k => (k in box ? box[k] : null), setItem: (k, v) => { box[k] = v; } };
  same('nothing kept yet', S.load(storage), S.fresh());
  const all = S.fresh(), w = S.writer('Åsa-Li', { left: true, slant: true });
  all.writers.push(w); all.now = w.id;
  S.mark(w, 'å', 6, 6, 77); S.keepBest(w, 'å', H.write(H.plain(GL.glyph('å')), H.random(1), { unit: 1, base: 0, left: 0 }), 3, 77); w.own = ['hejsan']; S.ran(w, 21, 77);
  ok('kept', S.save(storage, all));
  same('and as it was', S.load(storage), all);
  ok('a browser that will not keep anything is no disaster', S.save({ setItem() { throw new Error('full'); } }, all) === false);
  same('nor one that will not be asked', S.load({ getItem() { throw new Error('no'); } }), S.fresh());
  const read = S.fromFile(S.toFile(all));
  same('through a file', read.all, all);
  ok('another file is refused', S.fromFile('{"a":1}').error && S.fromFile('nonsense').error && S.fromFile('{"kind":"bokstaver-framsteg","writers":[]}').error);
  // Two devices.
  const other = S.sound(JSON.parse(JSON.stringify(all)));
  S.mark(other.writers[0], 'o', 6, 6, 78);
  other.writers.push(S.writer('Två'));
  const both = S.merge(all, other);
  ok('put together: the one with more days, and both children', both.writers.length === 2 && both.writers[0].letters.o && both.now === w.id);
  ok('and the other way round nothing is lost', S.merge(other, all).writers[0].letters.o);
}
// What a file could hold that it should not.
for (const bad of [null, 7, [], { writers: 'x' }, { writers: [null, 3, { who: { toString: null } }, { who: '<img>', letters: { a: null, ß: {}, b: { level: 1e99, due: 'x', best: { ink: [[1, 2]] } }, __proto__: { level: 3 } }, days: [1, 'x', -4, 1.5, 9, 9], ink: 'nope', size: 'giant', sets: ['big', 'evil'], runs: [[1, 2, 3], 'x', [4, -1], [5, 6]] }] }]) {
  const got = S.sound(bad);
  ok('something to go on with', Array.isArray(got.writers));
  const w = got.writers.find(q => q.who === '<img>');
  if (w) {
    same('a level within bounds', [w.letters.b.level, w.letters.b.due, w.letters.b.best], [6, 0, undefined]);
    same('no letters but letters', Object.keys(w.letters), ['b']);
    same('days in order, once each', w.days, [1, 9]);
    same('the rest as it should be', [w.ink, w.size, w.sets, w.runs], ['bla', 'mellan', ['big'], [[5, 6]]]);
    S.plan(w, 5);
  }
}

// Ink that no pen has written is not kept, and what is to stand in the page as an id is one.
for (const row of [[1, 2, 3, 4, 5], ['a', 'b', 'c', 'd'], [1, 2, null, 4], [1, 2, 3], Array(8000).fill(1)]) {
  const w = S.sound({ writers: [{ who: 'A', letters: { a: { level: 1, best: { ink: [row], stars: 2 }, before: { ink: [row, [1, 2, 3, 4]], way: 'other' } } } }] }).writers[0];
  same('ink that is none is left out', [w.letters.a.best, w.letters.a.before.ink], [undefined, [[1, 2, 3, 4]]]);
}
for (const id of ['"><b>', 'a b', '', 'x'.repeat(21), 7, null]) ok('an id is made of letters and figures', /^[\w-]{1,20}$/.test(S.sound({ writers: [{ id, who: 'A' }] }).writers[0].id));

// ── Inks ────────────────────────────────────────────────────────────────────
{
  const w = S.writer('Z');
  same('two inks to begin with', S.inks(w).filter(i => i.open).map(i => i.id), ['bla', 'grafit']);
  for (let d = 1; d <= 21; d++) S.practised(w, d);
  ok('more by practising', S.inks(w).filter(i => i.open).length === 8, S.inks(w).filter(i => i.open).length);
  for (const ch of GL.SETS.small) { S.get(w, ch).level = 4; }
  ok('and all of them in the end', S.inks(w).every(i => i.open));
  ok('an ink that is not won yet says what it takes', S.inks(S.writer('n')).filter(i => !i.open).every(i => i.need));
}
console.log(`${checks} checks: nothing is forgotten`);
