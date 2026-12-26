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
  // The family link's mark says which store it is: one that is made anew from a file is another.
  const marked = S.sound({ ...all, mark: 'abc.1' });
  same('the mark goes with the store, and not with a file', [marked.mark, 'mark' in JSON.parse(S.toFile(marked)), S.fromFile(JSON.stringify({ kind: 'bokstaver-framsteg', ...marked })).all.mark, S.merge(marked, read.all).mark], ['abc.1', false, undefined, undefined]);
  same('no mark but a short text', [7, '', 'x'.repeat(81), null].map(mark => 'mark' in S.sound({ ...all, mark })), [false, false, false, false]);
}

// ── A file from another device ──────────────────────────────────────────────
{
  const ink = n => [[{ x: n, y: 0, t: 0 }, { x: n, y: 50, t: 200 }]], x = q => q && q.ink[0][0];
  const here = S.fresh(), kim = S.writer('Kim', { left: true }), there = S.fresh(), file = S.writer(' kim ');
  here.writers.push(kim); here.now = kim.id; there.writers.push(file, S.writer('Lo')); there.now = there.writers[1].id;
  Object.assign(kim, { size: 'stor', words: 40, own: ['hund', 'katt'], ink: 'gron', runs: [[5, 12], [6, 14], [6, 14]] });
  Object.assign(file, { size: 'liten', words: 30, own: ['katt', 'bil'], slant: true, runs: [[5, 12], [6, 14], [7, 9]] });
  for (const d of [1, 2, 4]) S.mark(kim, 'a', 3, 3, d);
  S.checked(kim, { a: { ink: ink(3), way: 'right' }, i: { ink: ink(7), way: 'other' } }, 6); S.keepBest(kim, 'a', ink(1), 3, 4); S.mark(kim, 'o', 2, 3, 6);
  for (const d of [3, 4, 5, 7]) S.mark(file, 'a', 1, 3, d);
  S.checked(file, { a: { ink: ink(4), way: 'other' } }, 5); S.keepBest(file, 'a', ink(2), 1, 5); S.mark(file, 'c', 3, 3, 7);
  const got = S.merge(here, there), [one, two] = got.writers;
  same('whoever is called the same is the same child', [got.writers.map(w => w.who), one.id, got.now, two.id], [['kim', 'Lo'], kim.id, kim.id, there.writers[1].id]);
  same('with the letters, the days and the words of both', [Object.keys(one.letters).sort(), one.days, one.own], [['a', 'c', 'i', 'o'], [1, 2, 3, 4, 5, 6, 7], ['hund', 'katt', 'bil']]);
  same('a letter as well as it sits in either', [one.letters.a.level, one.letters.o.level, one.letters.c.level], [3, 1, 1]);
  same('nothing that may be the same is counted twice', [one.words, one.letters.a.good, one.letters.a.bad, one.runs], [40, 9, 8, [[5, 12], [6, 14], [6, 14], [7, 9]]]);
  same('the first look is the earliest, the finest is the last that was picked', [x(one.letters.a.before), x(one.letters.a.after), x(one.letters.a.best), one.checked], [4, 3, 2, 5]);
  same('what was chosen is taken from where most has been done, but the rows are as large as they are here', [one.slant, one.size], [true, 'stor']);
  same('the same file once more changes nothing', S.merge(got, there), got);
  same('neither is changed', [kim.words, kim.days, file.days, here.writers.length], [40, [1, 2, 4, 6], [3, 4, 5, 7], 1]);
  same('where nobody writes yet it is the first in the file', S.merge(S.fresh(), there).now, file.id);
  same('the id says who it is before the name does', S.merge(here, S.sound({ writers: [{ id: 'x', who: 'Kim', words: 50 }, { id: kim.id, who: 'Kim', words: 60 }] })).writers.map(w => [w.id, w.words]), [[kim.id, 60], ['x', 50]]);
  while (here.writers.length < 11) here.writers.push(S.writer(`Barn ${here.writers.length}`));
  there.writers.push(S.writer('Mo'));
  same('no more than there is room for, and nobody who is here goes', [S.merge(here, there).writers.length, S.merge(here, there).writers.slice(-1)[0].who, S.merge(here, there).writers[0].days.length], [12, 'Lo', 7]);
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
{
  const all = S.sound({ writers: [{ id: 'a', who: 'A', letters: { constructor: { level: 3 }, toString: { level: 3 }, a: { level: 2, before: { ink: [[1, 2, 3, 4]], way: 'other', kind: { toString: null } } } }, own: [...Array.from({ length: 300 }, (_, i) => `ord ${i >> 1}`), 7] }, { id: 'a', who: 'B' }] });
  same('what every object has is no letter, and what a fault is called is a text', [Object.keys(all.writers[0].letters), all.writers[0].letters.a.before.kind], [['a'], '']);
  same('a word once, and no more than there is room for', [all.writers[0].own.length, S.sound({ writers: [{ who: 'A', own: Array.from({ length: 300 }, (_, i) => `ord ${i}`) }] }).writers[0].own.length], [150, 200]);
  ok('two with one id are two', all.writers[0].id !== all.writers[1].id);
}
{
  // Who writes here: somebody, nobody as yet, somebody who has been taken away; an older copy of the page left nothing out.
  const now = is => S.sound({ writers: [{ id: 'a', who: 'A' }, { id: 'b', who: 'B' }], now: is }).now;
  same('nobody is put in the place of somebody who is gone', ['b', null, '', 'c', undefined].map(now), ['b', null, '', '', 'a']);
  const all = S.fresh();
  for (let i = 0; i < 13; i++) all.writers.push(S.writer(`Barn ${i}`));
  all.now = all.writers[12].id;
  same('whoever writes is not cut away at the next load, though there is no room for more', S.sound(JSON.parse(JSON.stringify(all))), all);
  same('a name is as long as there is room for', [S.writer('  Anna Maria Kristina Louise Bernadotte').who, S.writer('Barnet som heter så här  och mer').who, S.writer('   ').who], ['Anna Maria Kristina Loui', 'Barnet som heter så här', 'Skrivare']);
  ok('and the same as far as that', S.sameName(S.writer('Anna Maria Kristina Louise').who, ' anna maria kristina louise ') && !S.sameName('Åsa', 'Asa'));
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
  const v = S.writer('V');
  for (const ch of 'aocdg') for (const d of [1, 2, 4]) S.mark(v, ch, 3, 3, d);
  for (const ch of 'aocdg') S.slip(v, ch, 5);
  same('nothing that was won is lost when a letter falls', [S.learnedAll(v), S.inks(v).find(i => i.id === 'hav').open, S.inks(S.sound({ writers: [v] }).writers[0]).find(i => i.id === 'hav').open], [0, true, true]);
}

// ── A clock that was wrong, and much that was done ──────────────────────────
{
  const w = S.writer('T');
  for (const [ch, day] of [['a', 10], ['a', 400], ['c', 11], ['o', 10]]) S.mark(w, ch, 6, 6, day);
  same('the days are in order, once each', w.days, [10, 11, 400]);
  same('a letter that was written later than today comes back today', S.plan(w, 11).review, ['o', 'a']);
  S.ran(w, 30, 12);
  let record = false;
  for (let i = 0; i < 100; i++) record = S.ran(w, 20 + i % 5, 13 + i) || record;
  same('the best minute is never forgotten', [record, w.runs.length, w.runs[0], w.runs[1], w.runs[59]], [false, 60, [12, 30], [54, 21], [112, 24]]);
}
console.log(`${checks} checks: nothing is forgotten`);
