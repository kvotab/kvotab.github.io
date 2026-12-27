/* The first steps of tangent.html (tangent-steps.js), in Node:

     node tangent/tests/test-steps.js

   The lesson is flown here by a player who does what each step asks for, in
   each of the ways the buttons can be set; then by one who does nothing, one
   who does it wrong, and by the computers. And that the page draws and tells
   the presses to the match the lesson says, whichever step it is at.
*/
'use strict';

const G = require('../js/tangent-game.js');
const T = require('../js/tangent-steps.js');
const { check, near, part, run } = require('./harness.js');

const WAYS = [{ buttons: 1, hold: false }, { buttons: 1, hold: true }, { buttons: 2, hold: false }, { buttons: 2, hold: true }];
const sec = (s) => Math.round(s / G.STEP);

/* The lesson step by step for so long, `each` before every step; what it had
   to say, about what, and what was left of the step then. */
function fly(L, s, each) {
  const said = [];
  for (let k = 0; k < sec(s) && !L.done; k++) {
    if (each) each(L, k);
    if (L.m.players[1]) G.botPlay(L.m, 1);
    const e = T.step(L);
    L.m.events.length = 0;
    if (e) said.push([e.type, e.what || e.tries || '', T.left(L)]);
  }
  return said;
}
const now = T.now;
const upTo = (L, what) => { while (T.now(L) !== what) T.skip(L); return L; };

/* ── What is asked for ─────────────────────────────────────────────────── */

part('list', () => {
  check('the steps, by how the buttons are set', WAYS.map(w => T.list(w)), [
    ['fly', 'circle', 'stars', 'spheres', 'duel'], ['hold', 'let', 'stars', 'spheres', 'duel'],
    ['left', 'right', 'straight', 'stars', 'spheres', 'duel'], ['left', 'right', 'straight', 'stars', 'spheres', 'duel']]);
  check('nothing said of the buttons: one, tapped', T.list(), T.list(WAYS[0]));
  const L = T.start({ aspect: 1.5, seed: 4, spin: -1 });
  check('it begins on a circle in the middle of an empty floor, at once, the way ships turn', [L.m.phase, L.m.ships.length, L.m.stars.filter(s => s.live).length, L.m.bullets.length, L.m.ships[0].mode, L.m.ships[0].spin, T.now(L)],
    ['play', 1, 0, 0, 'orbit', -1, 'fly']);
  check('... as wide as the screen', near(L.m.w / L.m.h, 1.5), true);
  const o = T.start().m;
  check('nothing said at all: one button, tapped, clockwise', [o.buttons, o.hold, o.spin], [1, false, 1]);
});

/* ── One who does what is asked ────────────────────────────────────────── */

part('good', () => {
  // each first step by its own press; the stars and the rest by a computer at the buttons
  const doing = {
    fly: (L) => G.press(L.m, 0, 0), circle: (L) => G.press(L.m, 0, 0), hold: (L) => { if (!L.m.players[0].held) G.press(L.m, 0, 0); }, let: (L) => G.release(L.m, 0, 0),
    left: (L) => G.press(L.m, 0, 0), right: (L) => G.press(L.m, 0, 1), straight: (L) => G.press(L.m, 0, 1),
  };
  for (const way of WAYS) {
    const L = T.start(Object.assign({ aspect: 1.6, seed: 11 }, way)), said = [];
    // half a second to read, the press, and what the lesson says to it
    for (const what of L.steps.slice(0, L.steps.indexOf('stars'))) {
      said.push(...fly(L, 0.5));
      if (way.hold && what === 'right') { G.release(L.m, 0, 0); }
      if (way.hold && what === 'straight') G.release(L.m, 0, 1); else if (what === 'hold') { doing.hold(L); said.push(...fly(L, 0.7)); } else doing[what](L);
      said.push(...fly(L, 0.05));
      if (L.praise > 0) said.push(...fly(L, T.GOOD + 0.1));
    }
    const first = L.steps.slice(0, L.steps.indexOf('stars')), last = first[first.length - 1];
    const want = first.flatMap((s, k) => (s === last ? [['good', s, 0], ['next', 'stars', T.STARS]] : [['next', first[k + 1], 0]]));
    check(`${way.buttons} button${way.buttons > 1 ? 's' : ''}, ${way.hold ? 'held' : 'tapped'}: each press asked for goes on to the next, the last with praise`, [said, T.now(L), T.left(L)], [want, 'stars', T.STARS]);
    fly(L, 1);
    check('... and the stars are there, in the same match', [L.m.stars.filter(s => s.live).length >= T.STARS, L.made], [true, 1]);
  }

  // a star flown through is one less; the third one is the end of it
  const L = T.start({ aspect: 1.6, seed: 5 }), said = [], early = [];
  for (; T.now(L) !== 'stars'; T.skip(L)) { fly(L, 1); early.push(L.m.stars.filter(s => s.live).length); }
  check('no stars before their step', early, [0, 0]);
  const left = [T.left(L)];
  fly(L, 1);
  for (let k = 0; k < 4; k++) { G.press(L.m, 0, 0); G.release(L.m, 0, 0); said.push(...fly(L, 0.05)); }
  check('... and a press is none', [said, T.left(L)], [[], T.STARS]);
  for (let k = 0; k < 3; k++) {
    const s = L.m.stars.find(q => q.live), ship = L.m.ships[0];
    Object.assign(ship, { mode: 'fly', x: s.x, y: s.y });
    said.push(...fly(L, 0.05));
    left.push(T.left(L));
  }
  check('three stars, counted down', [left, said, L.m.stars.some(s => s.live)], [[3, 2, 1, 0], [['good', 'stars', 0]], false]);
  const more = [fly(L, T.GOOD - 0.1), L.m.stars.some(s => s.live)];
  check('... then a moment of praise, with no star in it, and the next', [more, fly(L, 0.2)], [[[], false], [['next', 'spheres', T.LAST]]]);

  // ten seconds with no hit
  check('against the cannon: a count long enough to read, one ship, no end to the tries', [L.m.mode, L.m.phase, L.m.countdown, L.m.ships.length], ['coop', 'countdown', T.READ, 1]);
  const safe = (q) => { q.m.ships.forEach(s => { s.safe = 9; }); };
  fly(L, 1);
  const slow = L.m.roundTime;
  fly(L, T.READ - 0.9);
  check('... which is not at its slowest', [slow, L.m.roundTime > 44, L.m.roundTime < 46], [0, true, true]);
  const at = [T.left(L)];
  for (let k = 0; k < 3; k++) { fly(L, 3, safe); at.push(T.left(L)); }
  check('... the seconds counted down', at, [10, 7, 4, 1]);
  check('... ten of them, and the next', fly(L, 1 + T.GOOD + 0.2, safe).map(e => e.slice(0, 2).join(' ')), ['good spheres', 'next duel']);
  const apart = (m) => { const [a, b] = m.ships.map(s => [s.cx / m.w, s.cy / m.h]); return [b[0] - a[0], a[1] - b[1]].map(v => v > 0.4); };
  check('the last one: an easy computer on the other side', [L.m.mode, L.m.players.map(p => p.bot), L.m.countdown, apart(L.m)], ['ships', [null, 'easy'], T.READ, [true, false]]);
  check('... on a tall screen at the far end', apart(upTo(T.start({ aspect: 0.6, seed: 5 }), 'duel').m), [false, true]);
  fly(L, T.READ + 0.1);
  check('... from the beginning of a round', L.m.roundTime < 1, true);
  L.m.ships[1].alive = false;
  const end = fly(L, 3, safe);
  check('... beaten: done', [end.map(e => e.slice(0, 2).join(' ').trim()), L.done, T.now(L)], [['good duel', 'done'], true, 'duel']);
  const x = L.m.ships[0].x;
  T.step(L);
  check('... and the ship flies on behind the card', [T.step(L), L.m.ships[0].x !== x, T.skip(L)], [null, true, null]);
});

/* ── One who does not ──────────────────────────────────────────────────── */

part('wrong', () => {
  const idle = T.start({ aspect: 1.6, seed: 2 });
  check('nothing pressed: nothing happens, for as long as it takes', [fly(idle, 60), T.now(idle), idle.m.ships[0].mode], [[], 'fly', 'orbit']);
  const two = T.start({ aspect: 1.6, seed: 2, buttons: 2 });
  fly(two, 0.5);
  G.press(two.m, 0, 1);
  check('the right button when the left was asked for: still waiting for the left', [fly(two, 1), T.now(two)], [[], 'left']);
  G.press(two.m, 0, 1);
  check('... a circle to the right, too', [fly(two, 1), T.now(two), two.m.ships[0].spin], [[], 'left', 1]);
  G.press(two.m, 0, 0);
  const on = fly(two, 0.5).map(e => e[1]);
  G.press(two.m, 0, 0); fly(two, 0.5); G.press(two.m, 0, 0);
  check('... and the left one again when it is the right one\'s turn', [on, fly(two, 1), T.now(two), two.m.ships[0].spin], [['right'], [], 'right', -1]);
  const h = T.start({ aspect: 1.6, seed: 2, hold: true });
  fly(h, 0.5); G.press(h.m, 0, 0); fly(h, 0.2); G.release(h.m, 0, 0);
  check('a tap where the button is to be held: still waiting', [fly(h, 1), T.now(h)], [[], 'hold']);

  // hit: the seconds from the beginning, as many times as it takes
  const L = upTo(T.start({ aspect: 1.6, seed: 8 }), 'spheres');
  // (a sphere of the arena's on the ship two seconds into each try, six times over)
  const said = fly(L, 90, (q, k) => {
    const s = q.m.ships[0];
    if (now(q) !== 'spheres') return;
    if (q.tries >= 6) s.safe = 9;
    else if (q.m.phase === 'play' && s.alive && q.lasted > 2) { s.safe = 0; q.m.bullets.push({ id: 5000 + k, owner: -1, unit: -1, x: s.x, y: s.y, vx: 0, vy: 0, age: 0, life: 5, dead: false }); }
  });
  check('hit by the cannon: said, and the seconds start again, as many times as it takes', said.filter(e => e[0] === 'hit').map(e => e.slice(1)), [1, 2, 3, 4, 5, 6].map(k => [k, T.LAST]));
  check('... and then ten seconds without', said.some(e => e[0] === 'good' && e[1] === 'spheres'), true);

  // the computer wins: another round, and another
  const D = upTo(T.start({ aspect: 1.6, seed: 8 }), 'duel');
  const lost = [];
  for (let k = 0; k < 3; k++) { fly(D, D.m.countdown + 0.2); D.m.ships[0].alive = false; lost.push(...fly(D, 6).filter(e => e[0] === 'lost').map(e => e[1])); }
  check('beaten by the computer: another round, for as long as it takes', [lost, T.now(D), D.done], [[1, 2, 3], 'duel', false]);
  const S = T.start({ aspect: 0.5, seed: 1 }), through = [];
  for (;;) { const e = T.skip(S); if (!e) break; through.push(e.type + (e.what ? ' ' + e.what : '')); }
  check('every step can be skipped, the last one too', [through, S.done], [['next circle', 'next stars', 'next spheres', 'next duel', 'done'], true]);
});

/* ── Flown by computers ────────────────────────────────────────────────── */

part('computers', () => {
  // a normal computer in the pupil's place, through the parts that have to be flown
  const runs = [];
  for (const seed of [1, 2, 4, 5]) for (const aspect of [1.6, 0.6]) {
    const L = upTo(T.start({ aspect, seed }), 'stars');
    let t = 0, bad = 0;
    for (; t < sec(240) && !L.done; t++) {
      if (!L.m.players[0].bot) L.m.players[0].bot = 'normal';
      L.m.players.forEach((p, i) => { G.botPlay(L.m, i); });
      T.step(L);
      L.m.events.length = 0;
      if (L.m.ships.some(s => !Number.isFinite(s.x + s.y))) bad++;
    }
    runs.push({ done: L.done, bad, s: Math.round(t * G.STEP) });
  }
  check(`stars, cannon and duel can be done, on a wide screen and a tall one (${runs.map(r => r.s).join(', ')} s)`, [runs.every(r => r.done), runs.some(r => r.bad)], [true, false]);
});

run(__filename);
