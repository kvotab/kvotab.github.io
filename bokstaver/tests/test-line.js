/*
  Words on a line: a trembling hand writes them, and every stroke has to be
  given to the letter it belongs to.
  Run: node bokstaver/tests/test-line.js [hands]
*/
'use strict';
const assert = require('node:assert');
const H = require('./hand.js');
const L = require('../js/bokstaver-line.js');
const GL = H.GL, hands = +process.argv[2] || 2;
let checks = 0;
const ok = (what, cond, more) => { checks++; if (!cond) assert.fail(what + (more ? ': ' + more : '')); };

/*
  A word as a hand writes it: each letter a little different, side by side.
  `how` may change each letter's strokes before they are written, say that the
  dots come last of all, and `tuck` lets the tail of a j reach in under the
  letter before it, as it does in a book.
*/
function word(text, seed, how = {}) {
  const rnd = H.random(seed), unit = 0.62, base = 300, ink = [], owner = [], late = [];
  let x = 40;
  [...text].forEach((c, at) => {
    if (c === ' ') { x += 62 * unit; return; }
    if (how.without && how.without.includes(c)) return;
    const g = GL.glyph(c) || GL.sign(c), runs = how.strokes ? how.strokes(c, g, at) : g.strokes.map(s => ({ pts: s.points, dot: s.dot }));
    const list = runs.map(r => (r.pts ? r : { pts: r, dot: false }));
    if (how.tuck) x -= GL.standing(GL.storeys(g.strokes.filter(s => !s.dot).map(s => s.points))).x0 * unit;
    const w = H.write(list.map(r => r.pts), rnd, { unit, base, left: x, calm: how.calm === undefined ? 0.45 : how.calm });
    w.forEach((r, i) => { (how.dotsLast && list[i].dot ? late : ink).push({ r, at }); });
    x += (g.body.x1 + (how.gap === undefined ? 20 : how.gap) + (how.jitter || 0) * rnd.of(-1, 1)) * unit;
  });
  const all = [...ink, ...late];
  // One pen writes them one after the other.
  let clock = 0;
  const out = all.map(({ r, at }) => { owner.push(at); const t0 = r[0].t, row = r.map(q => ({ ...q, t: clock + q.t - t0 })); clock = row[row.length - 1].t + 150; return row; });
  return { ink: out, owner, frame: { base, unit, left: 0 } };
}
const read = (text, seed, how, more) => { const w = word(text, seed, how), r = L.read(w.ink, text, { frame: w.frame, ...more }); return { ...w, r }; };
const told = r => (r.ok ? r.letters.map(l => l.char + ':' + l.v.way + '[' + l.strokes.join() + ']').join(' ') : 'not read: ' + r.why + ' ' + r.letters.map(l => l.char + ' ' + l.cost.toFixed(2)).join(' '));

const WORDS = ['hund', 'katt', 'glass', 'pizza', 'skola', 'fotboll', 'jul', 'gitarr', 'smörgås', 'äventyr', 'kvällsmat', 'bil', 'minimum', 'xylofon', 'fjäder', 'öken', 'Anna', 'Uppsala', 'en hund', 'jag åt en banan'];
for (const text of WORDS) for (let i = 0; i < hands; i++) for (const dotsLast of [false, true]) {
  const { r, owner } = read(text, 100 + i * 13 + text.length, { dotsLast });
  ok(`"${text}" is read (hand ${i})`, r.ok, told(r));
  for (const l of r.letters) {
    const own = owner.flatMap((at, k) => (at === l.at ? [k] : []));
    assert.deepStrictEqual(l.strokes, own, `"${text}", hand ${i}: the strokes of ${l.char} (${told(r)})`); checks++;
    ok(`"${text}", hand ${i}: ${l.char} is written the right way`, l.v.way === 'right' || l.v.way === 'almost', told(r));
  }
}

// ── A tail that reaches in under the letter before it ──────────────────────
for (const text of ['ljus', 'fjäril', 'björn', 'mjölk', 'tjugosju', 'nej', 'ny', 'höjd']) for (let i = 0; i < hands; i++) {
  const { r, owner } = read(text, 300 + i * 17, { tuck: true, dotsLast: i % 2 === 1 });
  ok(`"${text}" with its tails tucked in is read (hand ${i})`, r.ok, told(r));
  for (const l of r.letters) { assert.deepStrictEqual(l.strokes, owner.flatMap((at, k) => (at === l.at ? [k] : [])), `"${text}", hand ${i}: the strokes of ${l.char} (${told(r)})`); checks++; }
  const { r: calm } = read(text, 5, { tuck: true, calm: 1 });
  ok(`"${text}": a tail does not make the letters crowded`, calm.ok && (calm.measures.space.value === null || calm.measures.space.value > 0.85) && L.advice(calm.measures) === '', JSON.stringify(calm.measures));
}
{ // The dot of an i that touches the letter after it is still a dot, and no crossbar.
  const w = word('bil', 5, { calm: 1 }), l = w.ink[3], dot = w.ink[2], to = l[2];
  const by = { x: to.x - dot[0].x - 1, y: to.y - dot[0].y };
  const r = L.read([w.ink[0], w.ink[1], dot.map(q => ({ ...q, x: q.x + by.x, y: q.y + by.y })), l], 'bil', { frame: w.frame });
  ok('a dot that touches its neighbour', r.ok && r.letters[1].strokes.join() === '1,2', told(r));
}

// ── A full stop and a comma ─────────────────────────────────────────────────
for (const text of ['Titta, en räv.', 'Elsa har en röd cykel.', 'Quinn kom, Bo gick.', 'bil.', 'i.', 'Q.']) for (let i = 0; i < hands; i++) {
  const { r, owner } = read(text, 500 + i * 19, { calm: 0.6, dotsLast: i % 2 === 1 }), n = [...text].filter(c => L.STOPS.includes(c)).length;
  ok(`"${text}" is read (hand ${i})`, r.ok && r.stops.want === n && r.stops.got === n, told(r) + JSON.stringify(r.stops));
  for (const l of r.letters) { assert.deepStrictEqual(l.strokes, owner.flatMap((at, k) => (at === l.at ? [k] : [])), `"${text}", hand ${i}: the strokes of ${l.char} (${told(r)})`); checks++; }
  const { r: less } = read(text, 500 + i * 19, { calm: 0.6, without: '.' });
  ok(`"${text}" without its full stop is read, and it is missed (hand ${i})`, less.ok && less.stops.got === n - 1 && L.unfinished(less) && !L.unfinished(r), told(less) + JSON.stringify(less.stops));
}
{ // The tail of a Q is no comma, and a speck is no letter.
  const { r } = read('Quinn, Bo', 5, { calm: 1 });
  ok('the tail of a Q is its own', r.ok && r.stops.got === 1 && r.letters[0].strokes.length === 2, told(r));
  const w = word('bil', 5), f = w.frame, speck = [{ x: 300, y: f.base - 3, t: 9e4 }, { x: 301, y: f.base - 2, t: 9e4 + 9 }];
  ok('nobody has asked for a full stop here', L.read([...w.ink, speck], 'bil', { frame: f }).ok);
}

// ── Not finished yet ────────────────────────────────────────────────────────
for (const [text, late] of [['katt', 't'], ['bil', 'i'], ['smörgås', 'å'], ['hö', 'ö'], ['Eva', 'E'], ['Falun', 'F']]) {
  // Somebody writes all of the word first and crosses and dots it afterwards.
  const w = word(text, 5, { calm: 0.7 }), k = w.owner.lastIndexOf([...text].lastIndexOf(late)), some = w.ink.filter((_, i) => i !== k), all = L.read(w.ink, text, { frame: w.frame }), less = L.read(some, text, { frame: w.frame });
  ok(`"${text}" is finished when all of it is there`, all.ok && !L.unfinished(all), told(all));
  ok(`"${text}" is not while the last stroke of its ${late} is still to come`, !less.ok || L.unfinished(less), told(less));
}

// ── Wrong ways inside a word are found where they are ───────────────────────
const flip = which => (c, g) => g.strokes.map(s => ({ pts: which.includes(c) && !s.dot ? s.points.slice().reverse() : s.points, dot: s.dot }));
for (const [text, bad] of [['banan', 'a'], ['hund', 'n'], ['olle', 'o'], ['simma', 'm'], ['skola', 'l']]) {
  const { r } = read(text, 7, { strokes: flip(bad) });
  ok(`"${text}" with its ${bad} backwards is read`, r.ok, told(r));
  for (const l of r.letters) ok(`"${text}": ${l.char} is ${bad.includes(l.char) ? 'another way' : 'right'}`, bad.includes(l.char) ? l.v.way === 'other' : l.v.way !== 'other' && l.v.way !== 'none', told(r));
}

// ── What cannot be read is said to be so ────────────────────────────────────
{
  let w = word('hund', 3);
  let r = L.read(w.ink.slice(0, 2), 'hund', { frame: w.frame });
  ok('a word that is not finished', !r.ok && r.why === 'few', told(r));
  const joined = [w.ink.flat()];
  r = L.read(joined, 'hund', { frame: w.frame });
  ok('a word in one stroke', !r.ok && r.why === 'joined', told(r));
  w = word('bil', 3); r = L.read(w.ink, 'sax', { frame: w.frame });
  ok('another word than the one that was asked for', !r.ok || r.letters.some(l => l.v.way === 'none'), told(r));
  for (const [wrote, asked] of [['bil', 'sax'], ['sol', 'lax'], ['katt', 'hund'], ['häst', 'björn']]) { const q = word(wrote, 5), s = L.read(q.ink, asked, { frame: q.frame }); ok(`${wrote} is not read as ${asked}`, !s.ok && s.why === 'other', told(s)); }
  r = L.read([], 'bil', { frame: w.frame });
  ok('nothing written', !r.ok && r.why === 'few');
}

// ── The word as a whole ─────────────────────────────────────────────────────
const m = (how, text = 'banan', seed = 5) => { const { r } = read(text, seed, how); ok(`"${text}" is read for its evenness`, r.ok, told(r)); return r.measures; };
const change = f => (c, g, at) => g.strokes.map(s => ({ pts: s.points.map(q => f(q, at)), dot: s.dot }));
const fine = m({ calm: 1 });
for (const k of ['line', 'size', 'lean', 'space']) ok(`a printed word is even: ${k}`, fine[k].value > 0.9, JSON.stringify(fine));
ok('and nothing is said about it', L.advice(fine) === '');
let q = m({ calm: 1, strokes: change((p, at) => ({ x: p.x, y: p.y + (at % 2 ? 26 : -22) })) });
ok('up and down over the line', q.line.value < 0.4 && /linjen/.test(L.advice(q)), JSON.stringify(q));
q = m({ calm: 1, strokes: change((p, at) => ({ x: p.x, y: p.y * (at % 2 ? 1.35 : 0.72) })) });
ok('some large and some small', q.size.value < 0.45 && /höga|mittlinjen/.test(L.advice(q)), JSON.stringify(q));
q = m({ calm: 1, gap: 34, strokes: change((p, at) => ({ x: p.x - p.y * (at % 2 ? 0.34 : -0.2), y: p.y })) });
ok('leaning this way and that', q.lean.value < 0.45, JSON.stringify(q));
q = m({ calm: 1, gap: 34, jitter: 30 }, 'kvällsmat');
ok('uneven gaps', q.space.value < 0.75 && q.space.value < fine.space.value, JSON.stringify(q));
q = m({ calm: 1 }, 'en banan');
ok('two words well apart', q.words.value > 0.8, JSON.stringify(q));

{ // How closely it is looked at: the same row.
  const w = word('kvällsmat', 5, { calm: 0.3, jitter: 8 }), at = hard => { const { measures: g, letters } = L.read(w.ink, 'kvällsmat', { frame: w.frame, hard }); return [g.line.value + g.size.value + g.space.value, letters.reduce((n, l) => n + l.n.stars, 0), letters.map(l => l.v.way).join()]; }, [mild, usual, strict] = [0.7, 1, 1.35].map(at);
  ok('gently, as usual, closely', mild[0] > usual[0] && usual[0] > strict[0] && mild[1] >= usual[1] && usual[1] >= strict[1] && mild[1] > strict[1], JSON.stringify([mild, usual, strict]));
  ok('but the way a letter goes is the same to all of them', mild[2] === usual[2] && usual[2] === strict[2]);
}

// ── The pace ────────────────────────────────────────────────────────────────
ok('ten letters in twenty seconds are thirty a minute', Math.round(L.pace([[{ x: 0, y: 0, t: 0 }], [{ x: 0, y: 0, t: 20000 }]], 10)) === 30);
ok('nor from a clock that says that somebody wrote ten letters in a tenth of a second', L.pace([[{ x: 0, y: 0, t: 0 }], [{ x: 0, y: 0, t: 100 }]], 10) === 0);
ok('no time, no pace', L.pace([[{ x: 0, y: 0, t: 5 }]], 3) === 0);

// ── Soon enough for somebody who is waiting ─────────────────────────────────
{ const w = word('kvällsmat', 9), t0 = process.cpuUsage().user; L.read(w.ink, 'kvällsmat', { frame: w.frame }); const s = (process.cpuUsage().user - t0) / 1e6; ok('a long word takes less than a second of work', s < 1, s + ' s'); console.log('kvällsmat: ' + s.toFixed(2) + ' s of work'); }
console.log(`${checks} checks: every stroke finds its letter`);
