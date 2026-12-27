/*
  What a parent or a teacher is told of a writer: how often, which letters go
  another way and how, what sits, and the one thing to do now.
  Run: node bokstaver/tests/test-over.js
*/
'use strict';
const assert = require('node:assert');
const H = require('./hand.js');
const S = require('../js/bokstaver-store.js');
const OVER = require('../js/bokstaver-over.js');
const GL = H.GL;
let checks = 0;
const same = (what, a, b) => { checks++; assert.deepStrictEqual(a, b, what); };
const ok = (what, cond, more) => { checks++; if (!cond) assert.fail(what + (more !== undefined ? ': ' + more : '')); };

const DAY = 20804;                            // a Thursday
const weekday = d => (new Date(d * 86400000).getUTCDay() + 6) % 7;      // 0 is Monday
same('the day of the tests is a Thursday', weekday(DAY), 3);

const plain = ch => H.plain(GL.glyph(ch)), back = ch => plain(ch).map(r => r.slice().reverse());
/** Somebody who wrote on these days, so many days ago. */
const wrote = (...ago) => { const w = S.writer('Kim'); w.days = ago.map(n => DAY - n).sort((a, b) => a - b); return w; };
/** A letter that went this way in Kollen. */
const looked = (w, ch, ink, way, kind = '') => S.checked(w, { [ch]: { ink, way, kind } }, DAY - 2);

// ── Nobody has written anything ─────────────────────────────────────────────
{
  const a = OVER.about(S.writer('Kim'), DAY);
  same('nothing yet', [a.lately, a.total, a.since, a.other, a.sits, a.on, a.looked], [0, 0, null, [], [], [], false]);
  same('the small letters are what is practised', a.sets, [{ set: 'small', name: 'små bokstäver', all: 29, learned: 0, begun: 0 }]);
  ok('and Kollen is what to begin with', OVER.advice(a).includes('Kollen'), OVER.advice(a));
}

// ── Four weeks, whatever day it is ──────────────────────────────────────────
for (let d = DAY; d < DAY + 7; d++) {
  const w = S.writer('Kim');
  w.days = [d - 27, d - 1, d];
  const { weeks } = OVER.about(w, d), all = weeks.flat();
  same(`${weekday(d)}: four weeks of seven days, the first of each a Monday`, [weeks.length, ...weeks.map(q => [q.length, weekday(q[0].day)])], [4, [7, 0], [7, 0], [7, 0], [7, 0]]);
  same('one day after the other', all.every((q, k) => q.day === all[0].day + k), true);
  same('today is in the last of them', weeks[3].some(q => q.day === d), true);
  same('what is still to come is told from what was not used', all.filter(q => q.come).length, 6 - weekday(d));
  same('and the days with the pen are marked', all.filter(q => q.on).map(q => q.day), w.days.filter(q => q >= all[0].day));
}

// ── How often ───────────────────────────────────────────────────────────────
{
  const often = (...ago) => { const a = OVER.about(wrote(...ago), DAY); return [a.lately, a.total, a.since]; };
  same('today counts, and so does the day four weeks back less one', often(0, 27, 28), [2, 3, 0]);
  same('yesterday was the last', often(1, 40), [1, 2, 1]);
  same('long ago', often(100, 200), [0, 2, 100]);
  same('a day that has not been, from a clock that was wrong, is not told of', often(-3, 2), [1, 1, 2]);
  same('nor is it the last time when it is the only one', often(-3), [0, 0, null]);
}

// ── Letters that go another way ─────────────────────────────────────────────
{
  const w = wrote(2);
  for (const ch of ['ö', 'o', 'b', 'l']) looked(w, ch, back(ch), 'other', 'back');
  looked(w, 'a', plain('a'), 'right');
  let a = OVER.about(w, DAY);
  same('they are named in the order of the alphabet, whatever order they came in', a.other.map(q => q.ch), ['b', 'l', 'o', 'ö']);
  ok('each with what it did and what to do', a.other.every(q => /\.$/.test(q.text) && q.text.length > 20), JSON.stringify(a.other.map(q => q.text)));
  same('an o the other way about is said as everywhere else', a.other.find(q => q.ch === 'o').text, 'Rundeln ska börja uppe till höger och gå upp åt vänster.');
  ok('with the ink to look at', a.other.every(q => q.ink === w.letters[q.ch].before.ink));
  same('somebody has looked', a.looked, true);
  same('a letter that went right there is on its way, not one that sits', [a.on, a.sits], [['a'], []]);

  // Begun with, it is on its way; when it sits it is not told of any more, though the look is the same.
  S.mark(w, 'b', 6, 6, DAY - 1);
  a = OVER.about(w, DAY);
  same('one of them is begun with', a.other.map(q => [q.ch, q.begun]), [['b', true], ['l', false], ['o', false], ['ö', false]]);
  w.letters.b.level = S.SITS;
  a = OVER.about(w, DAY);
  same('and sits', [a.other.map(q => q.ch), a.sits], [['l', 'o', 'ö'], ['b']]);

  // The latest look is what counts.
  S.checked(w, { l: { ink: plain('l'), way: 'right', kind: '' } }, DAY);
  same('looked at again, and right by now', OVER.about(w, DAY).other.map(q => q.ch), ['o', 'ö']);
  S.checked(w, { a: { ink: back('a'), way: 'other', kind: 'back' } }, DAY);
  same('and the other way about', OVER.about(w, DAY).other.map(q => q.ch), ['a', 'o', 'ö']);

  // The capitals and the figures are asked for only when they are practised.
  looked(w, 'O', back('O'), 'other', 'back'); looked(w, '6', back('6'), 'other', 'back');
  same('what is not practised is not told of', OVER.about(w, DAY).other.map(q => q.ch), ['a', 'o', 'ö']);
  w.sets = ['small', 'big', 'figure'];
  a = OVER.about(w, DAY);
  same('what is, comes after the small ones', a.other.map(q => q.ch), ['a', 'o', 'ö', 'O', '6']);
  same('and each set has its own count', a.sets.map(q => [q.name, q.all]), [['små bokstäver', 29], ['stora bokstäver', 29], ['siffror', 10]]);
}
{
  const w = wrote(2);
  looked(w, 'm', plain('m'), 'other', 'lift');
  same('one that would be right today is only named', OVER.about(w, DAY).other.map(q => [q.ch, q.text]), [['m', '']]);
  const v = wrote(2);
  looked(v, 'g', [[{ x: 0, y: 0 }, { x: 160, y: -30 }, { x: 20, y: -90 }, { x: 170, y: -100 }]], 'other', 'none');
  const [q] = OVER.about(v, DAY).other;
  ok('and one that nobody can read still has something said of it, or nothing', q.ch === 'g' && typeof q.text === 'string' && !/undefined|null|NaN/.test(q.text), q.text);
}
// Every letter the wrong way about, in every set and form: all of them are told of, and nothing breaks.
for (const opt of [{}, { left: true }, { slant: true }, { hook: true }, { left: true, slant: true, hook: true }]) {
  const w = S.writer('Kim', opt), all = Object.values(GL.SETS).flat();
  w.sets = ['small', 'big', 'figure'];
  for (const ch of all) looked(w, ch, back(ch), 'other', 'back');
  const a = OVER.about(w, DAY);
  same('every letter, in the order of the sets', a.other.map(q => q.ch), all);
  same('in words without a hole in them', a.other.filter(q => /undefined|null|NaN|\bfel\b/i.test(q.text)).map(q => q.ch), []);
}

// ── The one thing to do now ─────────────────────────────────────────────────
{
  const now = (w, day = DAY) => OVER.advice(OVER.about(w, day));
  const some = Array.from({ length: 12 }, (_, k) => 2 * k);
  ok('a week without a pen: begin again, softly', /^Det är 7 dagar sedan sist\. /.test(now(wrote(7, 8, 9, 10))), now(wrote(7, 8, 9, 10)));
  ok('six days is not long', !now(wrote(6, 8, 10, 12)).includes('sedan sist'), now(wrote(6, 8, 10, 12)));
  ok('seldom: shorter and oftener', now(wrote(1, 9, 16, 23)).startsWith('Kortare och oftare'), now(wrote(1, 9, 16, 23)));
  ok('three times is too few to say that of', !now(wrote(1, 9, 16)).startsWith('Kortare'), now(wrote(1, 9, 16)));
  const w = wrote(...some);
  same('often enough, and nothing that goes another way', now(w), 'Fortsätt så. De första bokstäverna sitter efter ungefär en vecka.');
  looked(w, 'o', back('o'), 'other', 'back');
  ok('a letter goes another way: leave it alone in the homework', now(w).startsWith('Låt läxan vara i fred'), now(w));
  w.letters.o.level = S.SITS;
  for (const ch of 'acdg') S.get(w, ch).level = S.SITS;
  ok('five letters that sit are few', now(w).startsWith('Fortsätt så'), now(w));
  S.get(w, 'q').level = S.SITS;
  ok('with six it is time for the paper', now(w).startsWith('Nu är det dags för papperet'), now(w));
}

console.log(`${checks} checks: a parent is told what is so, and one thing to do.`);
