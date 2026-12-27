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

const L = require('../js/bokstaver-line.js'), plain = W.THEMES.filter(t => !t.needs), all = plain.flatMap(t => t.words), only = (w, ...sets) => [...w].every(c => c === ' ' || (GL.has(c) && sets.includes(GL.setOf(c))));
for (const w of [...all, ...W.RIDDLES.map(r => r.answer), W.SAME]) ok(`"${w}" can be written`, only(w, 'small'), w);
// Those with capitals and figures: at least one of what they are for, and no sign that cannot be read.
for (const t of W.THEMES.filter(q => q.needs)) for (const w of t.words) { const own = [...w].filter(c => !L.STOPS.includes(c)).join(''); ok(`"${w}" can be written`, only(own, 'small', t.needs) && [...own].some(c => GL.setOf(c) === t.needs), w); }
ok('names begin with a capital and have no other', W.THEMES.find(t => t.id === 'namn').words.every(w => GL.setOf(w[0]) === 'big' && only(w.slice(1), 'small')));
ok('sentences begin with a capital and end with a full stop', W.THEMES.find(t => t.id === 'stormening').words.every(w => GL.setOf(w[0]) === 'big' && /^[^.]+[.]$/.test(w)));
for (const set of ['big', 'figure']) for (const c of GL.SETS[set]) ok(`${c} is in some of them`, W.THEMES.some(t => t.needs === set && t.words.some(w => w.includes(c))));
ok('the sentence of every time is the one it has always been', W.SAME === 'jag såg en räv cykla förbi oss med hatt på huvudet' && W.lettersOf(W.SAME).length === 25);
for (const t of W.THEMES) { ok(`${t.id}: enough words, each once`, t.words.length >= 12 && new Set(t.words).size === t.words.length, t.words.length); ok(`${t.id} has a name`, t.name); }
const count = {};
for (const w of all) for (const c of W.lettersOf(w)) count[c] = (count[c] || 0) + 1;
for (const c of GL.SETS.small) ok(`${c} is in enough words`, count[c] >= 5, count[c]);
for (const t of plain.filter(q => q.id !== 'mening')) ok(`${t.id}: single words, none too long to write`, t.words.every(w => w.length <= 14), t.words.filter(w => w.length > 14).join());
// Three have their answer in the question itself, or in the word that is asked about: that is the riddle.
const wordplay = ['och', 'v', 'kort'];
for (const r of W.RIDDLES) { ok('a riddle ends as a question', /[?]$/.test(r.ask), r.ask); if (!wordplay.includes(r.answer)) ok('a hint does not give the answer', !new RegExp(r.answer, 'i').test(r.hint + ' ' + r.ask), r.answer); }
ok('no riddle twice', new Set(W.RIDDLES.map(r => r.ask)).size === W.RIDDLES.length && W.RIDDLES.length >= 40);

const rnd = H.random(4);
for (const c of GL.SETS.small) for (let i = 0; i < 5; i++) { const w = W.pick('alla', [c], [], rnd); ok(`a word for ${c}`, w.includes(c), w); }
{ let was = []; for (let i = 0; i < 20; i++) { const w = W.pick('djur', ['a'], was.slice(-8), rnd); ok('not one that was just written', !was.slice(-8).includes(w)); was.push(w); } }
for (const [set, list] of [['big', 'namn'], ['figure', 'tal']]) for (const c of GL.SETS[set]) ok(`${c}: a word of its own at the end of a pass`, W.listFor([c]) === list && W.pick(W.listFor([c]), [c], [], rnd).includes(c));
ok('and one of small letters when there are any', W.listFor(['A', 'b', '7']) === 'alla' && W.listFor([]) === 'alla');
{
  const w = S.writer('x'), ids = () => W.themesFor(w).filter(t => t.needs).map(t => t.id).join();
  ok('capitals and figures for whoever practises them', ids() === '' && (w.sets = ['small', 'big'], ids()) === 'namn,stormening' && (w.sets = ['figure'], ids()) === 'tal', ids());
}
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
