/*
  The words and the riddles: they can all be written here, every letter has
  words of its own, and the choice follows what is being learned.
  Run: node bokstaver/tests/test-words.js
*/
'use strict';
const assert = require('node:assert');
const W = require('../js/bokstaver-words.js');
const S = require('../js/bokstaver-store.js');
const H = require('./hand.js');
const GL = H.GL;
let checks = 0;
const ok = (what, cond, more) => { checks++; if (!cond) assert.fail(what + (more ? ': ' + more : '')); };

const all = W.THEMES.flatMap(t => t.words);
for (const w of [...all, ...W.RIDDLES.map(r => r.answer)]) ok(`"${w}" can be written`, [...w].every(c => c === ' ' || (GL.has(c) && GL.setOf(c) === 'small')), w);
for (const t of W.THEMES) { ok(`${t.id}: enough words, each once`, t.words.length >= 12 && new Set(t.words).size === t.words.length, t.words.length); ok(`${t.id} has a name`, t.name); }
const count = {};
for (const w of all) for (const c of W.lettersOf(w)) count[c] = (count[c] || 0) + 1;
for (const c of GL.SETS.small) ok(`${c} is in enough words`, count[c] >= 5, count[c]);
for (const t of W.THEMES.filter(q => q.id !== 'mening')) ok(`${t.id}: single words, none too long to write`, t.words.every(w => w.length <= 14), t.words.filter(w => w.length > 14).join());
for (const r of W.RIDDLES) { ok('a riddle ends as a question', /[?]$/.test(r.ask)); ok('a hint does not give the answer', !new RegExp(r.answer, 'i').test(r.hint + ' ' + r.ask), r.answer); }
ok('no riddle twice', new Set(W.RIDDLES.map(r => r.ask)).size === W.RIDDLES.length && W.RIDDLES.length >= 24);

const rnd = H.random(4);
for (const c of GL.SETS.small) for (let i = 0; i < 5; i++) { const w = W.pick('alla', [c], [], rnd); ok(`a word for ${c}`, w.includes(c), w); }
{ let was = []; for (let i = 0; i < 20; i++) { const w = W.pick('djur', ['a'], was.slice(-8), rnd); ok('not one that was just written', !was.slice(-8).includes(w)); was.push(w); } }
ok('short ones for a narrow screen', Array.from({ length: 40 }, () => W.pick('alla', ['m'], [], rnd, 6)).every(w => w.length <= 6));
{
  const w = S.writer('x');
  let s = W.shower(w, 200, rnd);
  ok('a beginner gets common letters', s.length === 200 && s.every(c => 'oancledi'.includes(c)));
  for (const c of 'abcdefghijklm') S.get(w, c).level = 'abc'.includes(c) ? 1 : 5;
  s = W.shower(w, 2000, rnd);
  ok('none again before six others have been written', s.every((c, i) => !s.slice(Math.max(0, i - 6), i).includes(c)));
  const n = c => s.filter(q => q === c).length;
  ok('the shaky ones oftener', n('b') > n('j') * 1.15, n('b') + ' ' + n('j'));
}
console.log(`${checks} checks: there is enough to write`);
