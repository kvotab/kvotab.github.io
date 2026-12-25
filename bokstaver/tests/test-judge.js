/*
  How a letter was written: a trembling hand (hand.js) writes every letter the
  right way and in a number of wrong ones, and each has to be seen for what it
  is. What the hand does comes from seeds, so a failure can be run again.
  Run: node bokstaver/tests/test-judge.js [hands per letter]
*/
'use strict';
const assert = require('node:assert');
const H = require('./hand.js');
const J = require('../js/bokstaver-judge.js');
const GL = H.GL, hands = +process.argv[2] || 3;
let checks = 0;
const ok = (what, cond, more) => { checks++; if (!cond) assert.fail(what + (more ? ': ' + more : '')); };
const told = v => v.way + ' ' + v.faults.map(q => q.kind + (q.part ? ' (' + q.part.name + ')' : q.mark ? ' (mark)' : q.first ? ` (${q.first.name}, ${q.then.name})` : '')).join(', ');
const kinds = v => v.faults.map(q => q.kind);
const all = Object.values(GL.SETS).flat(), PLAIN = { slant: 0, hook: false }, SLOPE = { slant: 0.09, hook: true };
const body = g => g.strokes.filter(s => !s.dot).map(s => s.points), dots = g => g.strokes.filter(s => s.dot).map(s => s.points);
const back = runs => runs.map(r => r.slice().reverse());
const opt = style => ({ frame: H.frame(), style });

// ── The right way, in every accepted form and in both styles ────────────────
for (const ch of all) {
  for (const style of [PLAIN, SLOPE]) {
    const g = GL.glyph(ch, style);
    for (let i = 0; i < hands; i++) {
      const rnd = H.random(ch.charCodeAt(0) * 977 + i * 31 + (style.hook ? 5 : 1));
      const v = J.judge(H.write(H.plain(g), rnd), ch, opt(style));
      ok(`${ch}, hand ${i}, is right`, v.way === 'right', told(v));
      g.also.forEach((f, k) => { const w = J.judge(H.write(H.plain(f), rnd), ch, opt(style)); ok(`${ch}, the other way ${k}, hand ${i}, is accepted`, w.way === 'right' || w.way === 'almost', told(w)); });
    }
  }
  // Without the lines, and very small or very large.
  for (const unit of [0.2, 6]) { const v = J.judge(H.write(H.plain(GL.glyph(ch)), H.random(3), { unit }), ch); ok(`${ch} at the size ${unit} without lines`, v.way === 'right', told(v)); }
}

// ── The wrong ways ──────────────────────────────────────────────────────────
const EITHER = new Set(['8']);               // these may be written both ways round
for (const ch of all) {
  const g = GL.glyph(ch), b = body(g), d = dots(g);
  for (let i = 0; i < hands; i++) {
    const rnd = H.random(ch.charCodeAt(0) * 531 + i * 17 + 2);
    if (!EITHER.has(ch)) {
      const v = J.judge(H.write([...back(b), ...d], rnd), ch, opt(PLAIN));
      ok(`${ch} drawn backwards is another way`, v.way === 'other', told(v));
      ok(`${ch} drawn backwards: the start or a direction or the order`, kinds(v).some(k => J.WAY.has(k)));
    }
    if (b.length > 1 && !'xXT'.includes(ch)) {
      const v = J.judge(H.write([...b.slice().reverse(), ...d], rnd), ch, opt(PLAIN));
      ok(`${ch} in the wrong order is seen`, v.way === 'other' || (v.way === 'almost' && kinds(v).includes('bars')), told(v));
    }
    if (d.length) {
      let v = J.judge(H.write(b, rnd), ch, opt(PLAIN));
      ok(`${ch} without its dots`, v.way === 'none' && v.onlyMarks && v.faults.some(q => q.kind === 'lost' && q.mark && q.missing === d.length), told(v));
      v = J.judge(H.write([...d, ...b], rnd), ch, opt(PLAIN));
      ok(`${ch} with the dots first`, v.way === 'almost' && kinds(v)[0] === 'marks', told(v));
      if (d.length === 2) { v = J.judge(H.write([...b, d[0]], rnd), ch, opt(PLAIN)); ok(`${ch} with one dot`, v.onlyMarks && v.faults.some(q => q.mark && q.missing === 1), told(v)); }
    } else {
      const top = g.body.y0 - 45, v = J.judge(H.write([...b, [{ x: 40, y: top }]], rnd), ch, opt(PLAIN));
      ok(`${ch} with a dot it should not have`, v.faults.some(q => q.kind === 'extra' && q.mark), told(v));
    }
    // Lifted between two parts of a stroke: still the right way.
    const s = g.strokes.find(q => !q.dot && q.parts.length > 1);
    if (s) {
      const at = s.parts[0].to, runs = b.flatMap(r => (r === s.points ? [r.slice(0, at + 1), r.slice(at)] : [r]));
      const v = J.judge(H.write([...runs, ...d], rnd), ch, opt(PLAIN));
      ok(`${ch} with the pen lifted once`, v.way === 'almost' || v.way === 'right', told(v));
    }
  }
}

// ── Single faults, each in the letter it is best known from ─────────────────
const path = (...xy) => { const out = []; for (let i = 0; i + 1 < xy.length; i += 2) out.push({ x: xy[i], y: xy[i + 1] }); return out; };
const ring = (cx, cy, rx, ry, from, to) => Array.from({ length: 41 }, (q, i) => { const a = (from + (to - from) * i / 40) * Math.PI / 180; return { x: cx + rx * Math.cos(a), y: cy - ry * Math.sin(a) }; });
const say = (ch, runs, more) => J.judge(H.write(runs, H.random(77), { calm: 0.7 }), ch, { ...opt(PLAIN), ...more });
const has = (v, kind, name) => v.faults.some(q => q.kind === kind && (!name || (q.part && q.part.name === name) || (q.first && q.first.name === name)));

let v = say('o', [ring(48, -50, 42, 50, 60, -300)]);
ok('an o drawn clockwise', v.way === 'other' && has(v, 'turn', 'rundeln'), told(v));
v = say('o', [ring(48, -50, 42, 50, -90, 270)]);
ok('an o begun at the bottom', v.way === 'other' && has(v, 'start'), told(v));
v = say('a', [ring(44, -50, 38, 50, 40, 400), path(82, -98, 82, 0)]);
ok('an a of a ring and a stick: the way is right, the pen was lifted', v.way === 'almost' && has(v, 'lift'), told(v));
v = say('a', [ring(44, -50, 38, 50, 40, -320), path(82, -98, 82, 0)]);
ok('an a with its bowl clockwise', v.way === 'other' && has(v, 'turn', 'rundeln'), told(v));
v = say('a', [path(82, -98, 82, 0), ring(44, -50, 38, 50, 40, 400)]);
ok('an a with the stick first', v.way === 'other' && has(v, 'order', 'rundeln'), told(v));
v = say('n', [[...path(8, 0, 8, -64), ...ring(41, -64, 33, 36, 180, 0), ...path(74, -60, 74, 0)]]);
ok('an n begun at the bottom', v.way === 'other' && has(v, 'start'), told(v));
v = say('l', [path(20, 0, 20, -160)]);
ok('an l from below', v.way === 'other' && (has(v, 'turn') || has(v, 'start')), told(v));
v = say('b', [[...path(8, -160, 8, -40), ...ring(46, -50, 38, 50, 170, 400)]]);
ok('a b written like a 6', v.way === 'other' && has(v, 'turn', 'magen'), told(v));
v = say('t', [path(30, -150, 30, -16, 44, 0, 60, -4), path(62, -100, 4, -100)]);
ok('a t with its bar from the right, right hand', v.way === 'almost' && has(v, 'bar', 'tvärstrecket'), told(v));
v = say('t', [path(30, -150, 30, -16, 44, 0, 60, -4), path(62, -100, 4, -100)], { left: true });
ok('the same with the left hand is as it should be', v.way === 'right', told(v));
v = say('t', [path(30, -150, 30, -16, 44, 0, 60, -4)]);
ok('a t without its bar', v.way === 'none' && has(v, 'lost', 'tvärstrecket'), told(v));
for (const order of ['sbmt', 'stbm', 'smbt', 'sbtm']) {
  const bar = { t: path(10, -160, 84, -160), m: path(10, -84, 70, -84), b: path(10, 0, 86, 0), s: path(8, -160, 8, 0) };
  v = say('E', [...order].map(k => bar[k]));
  ok(`an E with its bars in the order ${order}`, v.way === 'right', told(v));
}

// ── What is no letter at all ────────────────────────────────────────────────
const small = GL.SETS.small, lines = { base: 0, unit: 1, left: 0 };
const nothing = {
  'a flat line': [path(0, -50, 90, -50)], 'a dot': [path(40, -50)], 'nearly nothing': [path(40, -50, 40.4, -50.2)],
  'a line without height': [path(0, -50, 300, -50.0001)],
};
for (const [what, ink] of Object.entries(nothing)) for (const ch of small) { v = J.judge(ink, ch, { frame: lines }); ok(`${what} is no ${ch}`, v.way === 'none' || (ch === 'l' && v.way !== 'right'), told(v)); }
ok('no ink is no letter', J.judge([], 'a').way === 'none' && J.judge([[]], 'a').way === 'none');
ok('a letter that is not taught', J.judge([path(0, 0, 9, 9)], 'ß') === null);
const spiral = s => [Array.from({ length: 90 }, (q, i) => ({ x: 45 + (4 + i * 0.5) * Math.cos(s * i / 6), y: -50 + (4 + i * 0.5) * Math.sin(s * i / 6) }))];
let through = 0;
for (const s of [1, -1]) for (const ch of small) { v = J.judge(spiral(s), ch, { frame: lines }); if (v.way === 'right' || v.way === 'almost') through++; }
ok('a spiral passes for no letter', through === 0, through + ' let it through');
{ // A long scribble takes no time to speak of, and passes for nothing.
  const rnd = H.random(5), ink = [Array.from({ length: 4000 }, () => ({ x: rnd.of(0, 95), y: rnd.of(-160, 60) }))], t0 = process.cpuUsage().user;
  v = J.judge(ink, 'g', { frame: lines, rivals: small });
  ok('a wild scribble is no g', v.way === 'none', told(v));
  ok('and is soon done with', process.cpuUsage().user - t0 < 1.5e6, (process.cpuUsage().user - t0) / 1e6 + ' s of work');
}
// One letter for another, with all of them to compare.
for (const [wrote, asked] of ['ua', 'db', 'bd', 'mn', 'nm', 'co', '71', 'pq', 'vx', 'sz', 'nh', 'vu', 'uv', 'rn', 'ij', 'oa', 'qg', 'ft', 'OC', 'VU', 'PB'].map(q => [...q])) {
  const set = GL.SETS[GL.setOf(asked)];
  v = J.judge(H.write(H.plain(GL.glyph(wrote)), H.random(41)), asked, { ...opt(PLAIN), rivals: set });
  ok(`${wrote} is not taken for ${asked}`, v.way === 'none', told(v));
}
// And with all of them to compare, what is right is still right.
for (const ch of all) for (let i = 0; i < hands; i++) {
  v = J.judge(H.write(H.plain(GL.glyph(ch)), H.random(ch.charCodeAt(0) * 7 + i)), ch, { ...opt(PLAIN), rivals: GL.SETS[GL.setOf(ch)] });
  ok(`${ch} among the others, hand ${i}`, v.way === 'right', told(v) + (v.faults[0] && v.faults[0].looks ? ' looks ' + v.faults[0].looks : ''));
}

// ── How it stands on the line ───────────────────────────────────────────────
const neat = (ch, move) => { const g = GL.glyph(ch), ink = H.write(H.plain(g).map(r => r.map(move)), H.random(1), { calm: 1 }); return J.neat(J.judge(ink, ch, opt(PLAIN))); };
for (const ch of all) { const n = neat(ch, q => q); ok(`${ch} as the model has it has three stars`, n.stars === 3, JSON.stringify(n.list)); }
const first = (ch, move) => neat(ch, move).list[0];
for (const ch of 'aonuhAB4') {
  ok(`${ch} below the line`, first(ch, q => ({ x: q.x, y: q.y + 26 })).kind === 'low' || first(ch, q => ({ x: q.x, y: q.y + 26 })).kind === 'small', JSON.stringify(neat(ch, q => ({ x: q.x, y: q.y + 26 })).list));
  ok(`${ch} above the line`, ['high', 'tall'].includes(first(ch, q => ({ x: q.x, y: q.y - 26 })).kind));
  ok(`${ch} below the line is said to be so`, neat(ch, q => ({ x: q.x, y: q.y + 26 })).list.some(q => q.kind === 'low'));
  ok(`${ch} above the line is said to be so`, neat(ch, q => ({ x: q.x, y: q.y - 26 })).list.some(q => q.kind === 'high'));
  ok(`${ch} half as high`, first(ch, q => ({ x: q.x * 0.6, y: q.y * 0.6 })).kind === 'small');
  ok(`${ch} too high`, first(ch, q => ({ x: q.x * 1.5, y: q.y * 1.5 })).kind === 'tall');
  if (GL.glyph(ch).body.w > 60) ok(`${ch} too wide`, first(ch, q => ({ x: q.x * 1.75, y: q.y })).kind === 'wide', JSON.stringify(neat(ch, q => ({ x: q.x * 1.75, y: q.y })).list));
  ok(`${ch} leaning far to the right`, neat(ch, q => ({ x: q.x - 0.42 * q.y, y: q.y })).list.some(q => q.kind === 'leanright'));
}
{
  const open = J.neat(J.judge(H.write([[...ring(44, -50, 38, 50, 100, 355), ...path(82, -98, 82, 0)]], H.random(1), { calm: 1 }), 'a', opt(PLAIN)));
  ok('an a with its bowl open', open.list.some(q => q.kind === 'open'), JSON.stringify(open.list));
}
console.log(`${checks} checks: the way of every letter is seen`);
