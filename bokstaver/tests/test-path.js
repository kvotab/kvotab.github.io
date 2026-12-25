/*
  Along the path of a letter: the pen that shows it, and the pen that follows it.
  Run: node bokstaver/tests/test-path.js
*/
'use strict';
const assert = require('node:assert');
const H = require('./hand.js');
const P = require('../js/bokstaver-path.js');
const GL = H.GL;
let checks = 0;
const ok = (what, cond, more) => { checks++; if (!cond) assert.fail(what + (more ? ': ' + more : '')); };
const all = Object.values(GL.SETS).flat();

// ── The film ────────────────────────────────────────────────────────────────
for (const ch of all) {
  const g = GL.glyph(ch), f = P.film(g);
  ok(`${ch}: the film takes between half a second and seven`, f.length > 0.4 && f.length < 7, f.length);
  const words = g.strokes.flatMap(s => s.parts.map(p => p.say));
  ok(`${ch}: every movement is announced once, in order`, f.parts.map(p => p.say).join('|') === words.join('|') && f.parts.every((p, i) => !i || p.t > f.parts[i - 1].t));
  let was = f.at(0), far = 0, seen = new Set();
  ok(`${ch}: it begins where the letter begins`, Math.hypot(was.x - g.strokes[0].points[0].x, was.y - g.strokes[0].points[0].y) < 0.01 && was.down);
  for (let t = 0; t <= f.length + 0.05; t += 1 / 60) {
    const a = f.at(t);
    ok(`${ch}: a place at every moment`, Number.isFinite(a.x) && Number.isFinite(a.y));
    ok(`${ch}: never backwards`, a.stroke > was.stroke || (a.stroke === was.stroke && a.i >= was.i - 1e-9));
    if (a.down && was.down && a.stroke === was.stroke) far = Math.max(far, Math.hypot(a.x - was.x, a.y - was.y));
    if (a.down) seen.add(a.stroke);
    was = a;
  }
  ok(`${ch}: it does not leap`, far < 9, far);
  ok(`${ch}: it draws every stroke`, seen.size === g.strokes.length);
  ok(`${ch}: it ends at the end`, was.done);
}

// ── Following ───────────────────────────────────────────────────────────────
const units = ink => ink.map(r => r.map(q => ({ x: (q.x - 80) / 1.3, y: (q.y - 400) / 1.3 })));
/** The strokes given to a follower: what it answered, one entry for every stroke. */
function trace(ch, runs, opt) {
  const f = P.follow(GL.glyph(ch), opt), told = [];
  for (const r of runs) {
    let a = f.down(r[0]), why = a.ok ? null : a.why;
    for (const q of r.slice(1)) { a = f.move(q); if (a.why && !why) why = a.why; }
    told.push(why || (Object.keys(f.up())[0] || 'nothing'));
  }
  return { f, told };
}
for (const ch of all) {
  const g = GL.glyph(ch);
  // As the model has it, at the speed of a slow pen and of a very quick one.
  for (const skip of [1, 6]) {
    const runs = g.strokes.map(s => s.points.filter((q, i) => i % skip === 0 || i === s.points.length - 1)), { f, told } = trace(ch, runs);
    ok(`${ch} traced in the middle of the track (every ${skip})`, f.state.done && f.faults() === 0, told.join());
  }
  // A hand that trembles but means well: nothing of the kind that is about the way.
  for (let i = 0; i < 4; i++) {
    const { f, told } = trace(ch, units(H.write(H.plain(g), H.random(ch.charCodeAt(0) + i * 100), { calm: 0.55 })));
    ok(`${ch} traced by a trembling hand ${i}`, f.state.done && f.state.turns === 0, told.join());
  }
  // Backwards the ink never takes to the end.
  if (!'8'.includes(ch)) {
    const { f, told } = trace(ch, g.strokes.map(s => s.points.slice().reverse()));
    ok(`${ch} cannot be traced backwards`, !f.state.done && told.some(w => w === 'start' || w === 'turn' || w === 'off'), told.join());
  }
  // Another order: the first pen comes down at the wrong place, or, where two strokes begin at the same one, goes the wrong way.
  if (g.strokes.length > 1) { const { f, told } = trace(ch, g.strokes.map(s => s.points).reverse()); ok(`${ch} cannot be traced in the wrong order`, !f.state.done && told[0] !== 'stroke' && f.faults() > 0, told.join()); }
}
// A ring the wrong way round, begun at the right place.
for (const ch of 'oOaö') { const s = GL.glyph('o').strokes[0].points, { f, told } = trace('o', [[s[0], ...s.slice().reverse()]]); ok('an o the wrong way round', !f.state.done && told[0] === 'turn', told.join()); }
// Broken off and taken up again where it was, or from the beginning.
for (const ch of 'aoblmnSM8') {
  const s = GL.glyph(ch).strokes, r = s[0].points, h = Math.floor(r.length * 0.5), rest = s.slice(1).map(q => q.points);
  let t = trace(ch, [r.slice(0, h), r.slice(h), ...rest]);
  ok(`${ch} taken up where it was broken off`, t.f.state.done && t.f.state.lifts === 1, t.told.join());
  t = trace(ch, [r.slice(0, h), r, ...rest]);
  ok(`${ch} begun again from the beginning`, t.f.state.done && t.f.state.lifts === 1, t.told.join());
}
// Straight across is no way of following.
{ const { f, told } = trace('s', [[{ x: 82, y: -86 }, { x: 40, y: -50 }, { x: 0, y: -10 }]]); ok('cutting across an s', !f.state.done, told.join()); }
// A touch and nothing more.
{ const f = P.follow(GL.glyph('i')); f.down(f.next()); ok('a touch does not finish a stroke', !f.up().stroke && f.state.lifts === 0); }
// Far past the end is a flourish, not a fault.
{ const s = GL.glyph('l').strokes[0].points, e = s[s.length - 1], { f } = trace('l', [[...s, { x: e.x + 60, y: e.y - 20 }, { x: e.x + 90, y: e.y - 60 }]]); ok('an l with a flourish', f.state.done && f.faults() === 0); }
console.log(`${checks} checks: the pen finds its way`);
