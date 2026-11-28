/* The rules of tangent.html, in Node:

     node resources/tests/tangent/test-game.js

   Each rule is played out on a small match set up for it: a tap off the
   circle and onto a new one, the spheres' beat, walls, spheres meeting,
   hits, the time a ship cannot be hit, rounds, draws, the match's end, the
   walls closing in, and the computer players over whole matches (that
   every round ends, that nothing turns into NaN, and that a hard computer
   beats an easy one far more often than not). Everything is seeded, so a
   failure comes back the same every time.
*/
'use strict';

const G = require('../../js/tangent-game.js');

let checks = 0;
const failures = [];
function check(label, got, want) {
  checks++;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${JSON.stringify(got)} (expected ${JSON.stringify(want)})`}`);
  if (!ok) failures.push(label);
}
const near = (a, b, tol) => Math.abs(a - b) <= (tol == null ? 1e-9 : tol);
const steps = (m, n) => { for (let k = 0; k < n; k++) G.step(m); };
const toPlay = (m) => { while (m.phase === 'countdown') G.step(m); };
const two = (o) => G.createMatch(Object.assign({ aspect: 1.6, seed: 1, players: [{ id: 'a' }, { id: 'b' }] }, o || {}));

/* ── The arena ─────────────────────────────────────────────────────────── */

check('a wide screen: the short side is 100', G.worldSize(1.6), { w: 160, h: 100 });
check('a tall screen: the short side is 100', G.worldSize(0.5), { w: 100, h: 200 });
check('a very wide screen is held to 2.4 : 1', G.worldSize(5), { w: 240, h: 100 });
check('no shape given: 1.6 : 1', G.worldSize(NaN), { w: 160, h: 100 });
check('fold: inside stays', G.fold(3, 0, 10), 3);
check('fold: past the far wall comes back', G.fold(13, 0, 10), 7);
check('fold: past the near wall comes back', G.fold(-4, 0, 10), 4);
check('fold: twice across', G.fold(23, 0, 10), 3);

/* ── The one button ────────────────────────────────────────────────────── */

{
  const m = two();
  const s = m.ships[0];
  check('a ship starts on its circle', near(Math.hypot(s.x - s.cx, s.y - s.cy), G.ORBIT_R, 1e-9), true);
  check('... at the circle\'s speed', near(Math.hypot(s.vx, s.vy), G.ORBIT_SPEED, 1e-9), true);
  check('no tap counts while the round counts down', G.tap(m, 0), false);
  const counts = [];
  while (m.phase === 'countdown') { G.step(m); for (const e of m.events) if (e.type === 'count' || e.type === 'go') counts.push(e.n || e.type); m.events.length = 0; }
  check('the count: 3, 2, 1, go', counts, [3, 2, 1, 'go']);
  const d0 = Math.atan2(s.vy, s.vx), x0 = s.x, y0 = s.y;
  check('a tap now counts', G.tap(m, 0), true);
  check('... the ship flies', s.mode, 'fly');
  check('... straight on along the tangent', near(Math.atan2(s.vy, s.vx), d0, 1e-12), true);
  check('... faster than it circled', near(Math.hypot(s.vx, s.vy), G.FLY_SPEED, 1e-9), true);
  check('... from where it was', [s.x, s.y], [x0, y0]);
  steps(m, 30);
  check('flying is straight', near(Math.atan2(s.vy, s.vx), d0, 1e-12), true);
  const x1 = s.x, y1 = s.y, d1 = Math.atan2(s.vy, s.vx);
  G.tap(m, 0);
  check('the next tap: a circle again', s.mode, 'orbit');
  check('... through the point where the ship is', [near(s.x, x1, 1e-9), near(s.y, y1, 1e-9)], [true, true]);
  check('... going on the way it went', near(Math.atan2(s.vy, s.vx), d1, 1e-9), true);
  check('... with the centre to its right: clockwise as drawn', near((s.cx - s.x) * Math.cos(d1) + (s.cy - s.y) * Math.sin(d1), 0, 1e-9)
    && (s.cx - s.x) * -Math.sin(d1) + (s.cy - s.y) * Math.cos(d1) > 0, true);
  const th = s.th;
  G.step(m);
  check('the angle grows on a circle (clockwise on a screen whose y points down)', s.th > th, true);
  check('the taps are counted', s.taps, 2);
}

/* ── The spheres ───────────────────────────────────────────────────────── */

{
  const m = two({ seed: 3 });
  toPlay(m);
  const s = m.ships[0];
  let first = null;
  for (let k = 0; k < 240 && !first; k++) { G.step(m); first = m.bullets.find(b => b.owner === 0); }
  check('a circling ship throws a sphere within its first beat', !!first, true);
  if (first) {
    const out = Math.atan2(first.y - s.cy, first.x - s.cx), dir = Math.atan2(first.vy, first.vx);
    check('... straight out from the centre of its circle', near(Math.atan2(Math.sin(out - dir), Math.cos(out - dir)), 0, 0.05), true);
    check('... at the spheres\' speed', near(Math.hypot(first.vx, first.vy), G.BULLET_SPEED, 1e-9), true);
  }
  const n0 = m.bullets.filter(b => b.owner === 0).length;
  steps(m, Math.round(G.BEAT_START / G.STEP) * 4);
  const n1 = m.bullets.filter(b => b.owner === 0).length;
  check('four beats more: about four spheres more', n1 - n0 >= 3 && n1 - n0 <= 5, true);
  G.tap(m, 0);
  const n2 = m.bullets.filter(b => b.owner === 0).length;
  steps(m, Math.round(G.BEAT_START / G.STEP) * 3);
  check('a flying ship throws nothing', m.bullets.filter(b => b.owner === 0).length - n2 <= 0, true);
  G.tap(m, 0);
  G.step(m);
  check('... and throws at once when it circles again', m.bullets.filter(b => b.owner === 0).length - n2 >= 1, true);
  check('the beat quickens', [near(G.beatNow({ roundTime: 0 }), G.BEAT_START), near(G.beatNow({ roundTime: 999 }), G.BEAT_END)], [true, true]);
}

{
  // spheres stay in the arena, bouncing off its walls
  const m = two({ seed: 5 });
  toPlay(m);
  m.ships.forEach(s => { s.safe = 1e9; });
  let outside = 0, seen = 0;
  for (let k = 0; k < 120 * 15; k++) {
    G.step(m);
    for (const b of m.bullets) {
      seen++;
      if (b.x < m.walls.x0 + G.BULLET_R - 1e-9 || b.x > m.walls.x1 - G.BULLET_R + 1e-9 || b.y < m.walls.y0 + G.BULLET_R - 1e-9 || b.y > m.walls.y1 - G.BULLET_R + 1e-9) outside++;
    }
  }
  check('spheres bounce off the walls and never leave the arena', [seen > 1000, outside], [true, 0]);
  check('a sphere is gone after its life', m.bullets.every(b => b.age < G.BULLET_LIFE), true);
}

/* Two spheres set on a course to meet: of different colours they destroy
   each other, of one colour they pass. */
function meet(ownerA, ownerB, clash) {
  const m = two({ seed: 9, clash });
  toPlay(m);
  m.ships.forEach(s => { s.safe = 1e9; s.beat = 1e9; s.mode = 'fly'; s.vx = 0; s.vy = 0; s.x = 10 + s.i * 20; s.y = 90; });
  m.bullets = [
    { id: 901, owner: ownerA, x: 60, y: 50, vx: 16, vy: 0, age: 0, life: 10, dead: false },
    { id: 902, owner: ownerB, x: 100, y: 50, vx: -16, vy: 0, age: 0, life: 10, dead: false },
  ];
  m.events.length = 0;
  steps(m, 200);
  return { left: m.bullets.filter(b => b.id > 900).length, pops: m.events.filter(e => e.type === 'pop').length };
}
check('spheres of two colours destroy each other', meet(0, 1, true), { left: 0, pops: 1 });
check('spheres of one colour pass each other', meet(0, 0, true), { left: 2, pops: 0 });
check('with clash off, two colours pass too', meet(0, 1, false), { left: 2, pops: 0 });

/* ── Hits ──────────────────────────────────────────────────────────────── */

function shoot(owner, target, safe) {
  const m = two({ seed: 11 });
  toPlay(m);
  m.ships.forEach(s => { s.beat = 1e9; s.safe = 0; s.mode = 'fly'; s.vx = 0; s.vy = 0; });
  m.ships[0].x = 40; m.ships[0].y = 50;
  m.ships[1].x = 120; m.ships[1].y = 50;
  m.ships[target].safe = safe || 0;
  const tx = m.ships[target].x;
  m.bullets = [{ id: 1, owner, x: tx - 10, y: 50, vx: 16, vy: 0, age: 0, life: 10, dead: false }];
  m.events.length = 0;
  steps(m, 120);
  return { alive: m.ships[target].alive, dies: m.events.filter(e => e.type === 'die').map(e => [e.i, e.by]) };
}
check('a sphere of another colour destroys a ship', shoot(0, 1), { alive: false, dies: [[1, 0]] });
check('a ship\'s own sphere does not', shoot(1, 1), { alive: true, dies: [] });
check('nor anyone\'s in the first moments of a round', shoot(0, 1, 5), { alive: true, dies: [] });

{
  const m = two({ seed: 13 });
  toPlay(m);
  const [a, b] = m.ships;
  [a, b].forEach(s => { s.beat = 1e9; s.safe = 1e9; s.mode = 'fly'; });
  a.x = 60; a.y = 50; a.vx = G.FLY_SPEED; a.vy = 0;
  b.x = 75; b.y = 50; b.vx = -G.FLY_SPEED; b.vy = 0;
  m.events.length = 0;
  steps(m, 60);
  check('ships that meet bounce apart', [a.vx < 0, b.vx > 0, b.x - a.x > 2 * G.SHIP_R], [true, true, true]);
  check('... at flying speed', [near(Math.hypot(a.vx, a.vy), G.FLY_SPEED, 1e-9), near(Math.hypot(b.vx, b.vy), G.FLY_SPEED, 1e-9)], [true, true]);
  check('... once', m.events.filter(e => e.type === 'bump').length, 1);
}

{
  const m = two({ seed: 17 });
  toPlay(m);
  const s = m.ships[0];
  s.cx = m.w - G.ORBIT_R - 0.5; s.cy = 50; s.th = 0;
  G.step(m);
  check('a circle cut by a wall: the ship is knocked off it', s.mode, 'fly');
  check('... and bounces back in', s.vx <= 0 && s.x <= m.w - G.SHIP_R + 1e-9, true);
}

/* ── Rounds ────────────────────────────────────────────────────────────── */

{
  const m = G.createMatch({ aspect: 1.6, seed: 21, target: 2, players: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] });
  toPlay(m);
  m.ships[1].alive = false;
  m.ships[2].alive = false;
  m.events.length = 0;
  steps(m, Math.round(G.SETTLE / G.STEP) - 5);
  check('the last ship must last a moment to win', m.phase, 'play');
  steps(m, 10);
  check('... then it takes the round', [m.phase, m.winner, m.players[0].score], ['roundEnd', 0, 1]);
  steps(m, Math.round(G.ROUND_END / G.STEP) + 2);
  check('the next round counts down, with every ship back', [m.phase, m.round, m.ships.every(s => s.alive), m.bullets.length], ['countdown', 2, true, 0]);
  toPlay(m);
  m.ships[0].alive = false;
  m.ships[1].alive = false;
  steps(m, Math.round(G.SETTLE / G.STEP) + 2);
  check('the points carry over', [m.winner, m.players.map(p => p.score)], [2, [1, 0, 1]]);
  steps(m, Math.round(G.ROUND_END / G.STEP) + 2);
  toPlay(m);
  m.ships[1].alive = false;
  m.ships[2].alive = false;
  steps(m, Math.round(G.SETTLE / G.STEP) + 2);
  check('the target reached: the match is won', [m.champion, m.players[0].score], [0, 2]);
  steps(m, Math.round(G.ROUND_END / G.STEP) + 2);
  check('... and ends after the round\'s end', m.phase, 'matchEnd');
  check('... with the match event', m.events.some(e => e.type === 'match' && e.i === 0), true);
  steps(m, 120);
  check('after the end nothing starts again by itself', [m.phase, m.round], ['matchEnd', 3]);
}

{
  const m = two({ seed: 23 });
  toPlay(m);
  m.ships[0].alive = false;
  steps(m, 3);
  m.ships[1].alive = false;
  steps(m, 2);
  check('the last ship gone within the moment: a draw, and no point', [m.phase, m.winner, m.players.map(p => p.score)], ['roundEnd', -1, [0, 0]]);
}

{
  const m = two({ seed: 29 });
  toPlay(m);
  m.ships.forEach(s => { s.safe = 1e9; });
  let closingAt = -1;
  for (let k = 0; k < (G.SHRINK_AT + G.SHRINK_TIME + 2) / G.STEP; k++) {
    G.step(m);
    if (closingAt < 0 && m.events.some(e => e.type === 'closing')) closingAt = m.roundTime;
    m.events.length = 0;
  }
  check('the walls start to close in on time', near(closingAt, G.SHRINK_AT, 0.02), true);
  const W = m.walls;
  check('... to their share of the arena', [near(W.x1 - W.x0, m.w * G.SHRINK_TO, 1e-6), near(W.y1 - W.y0, m.h * G.SHRINK_TO, 1e-6)], [true, true]);
  check('... round the middle', [near((W.x0 + W.x1) / 2, m.w / 2, 1e-9), near((W.y0 + W.y1) / 2, m.h / 2, 1e-9)], [true, true]);
  check('... with the ships inside', m.ships.every(s => s.x >= W.x0 + G.SHIP_R - 1e-9 && s.x <= W.x1 - G.SHIP_R + 1e-9 && s.y >= W.y0 + G.SHIP_R - 1e-9 && s.y <= W.y1 - G.SHIP_R + 1e-9), true);
  check('... and the spheres', m.bullets.every(b => b.x >= W.x0 && b.x <= W.x1 && b.y >= W.y0 && b.y <= W.y1), true);
  steps(m, Math.round((G.MAX_ROUND - m.roundTime) / G.STEP) + 2);
  check('a round no one can lose ends as a draw', [m.phase, m.winner], ['roundEnd', -1]);
}

/* ── Where the ships start ─────────────────────────────────────────────── */

for (const [n, aspect] of [[2, 1.6], [4, 1.33], [8, 1.33], [8, 2.16], [8, 0.46], [6, 1]]) {
  const m = G.createMatch({ aspect, seed: 31, players: Array.from({ length: n }, (_, i) => ({ id: i })) });
  let overlap = 0, out = 0;
  m.ships.forEach((a, i) => {
    if (a.cx - G.ORBIT_R - G.SHIP_R < 0 || a.cx + G.ORBIT_R + G.SHIP_R > m.w || a.cy - G.ORBIT_R - G.SHIP_R < 0 || a.cy + G.ORBIT_R + G.SHIP_R > m.h) out++;
    m.ships.forEach((b, j) => { if (j > i && Math.hypot(a.cx - b.cx, a.cy - b.cy) < 2 * (G.ORBIT_R + G.SHIP_R)) overlap++; });
  });
  check(`${n} players, ${aspect} : 1: every first circle inside, none touching`, [out, overlap], [0, 0]);
}
{
  const m = G.createMatch({ aspect: 1.6, seed: 37, players: [{ id: 'a', start: { x: 0.1, y: 0.9 } }, { id: 'b', start: { x: 0.9, y: 0.1 } }] });
  check('a seated player starts by the seat', [m.ships[0].cx < 40 && m.ships[0].cy > 70, m.ships[1].cx > 120 && m.ships[1].cy < 30], [true, true]);
  const bad = G.createMatch({ aspect: 1.6, seed: 37, players: [{ id: 'a', start: { x: NaN, y: 2 } }, { id: 'b', bot: 'sneaky' }] });
  check('a seat that is no number is no seat; an unknown level plays normal', [bad.players[0].start, bad.players[1].bot], [null, 'normal']);
  check('at most eight players', G.createMatch({ players: Array.from({ length: 11 }, (_, i) => ({ id: i })) }).players.length, 8);
}

/* ── The waiting room ──────────────────────────────────────────────────── */

{
  const m = G.createMatch({ practice: true, aspect: 1.6, seed: 41, players: [{ id: 'a' }] });
  check('the waiting room plays at once', m.phase, 'play');
  check('... a tap counts there', G.tap(m, 0), true);
  check('players join', [G.addPlayer(m, { id: 'b' }), m.ships.length], [1, 2]);
  steps(m, 120 * 20);
  check('... and nothing is thrown, no one is hurt, no round ends', [m.bullets.length, m.ships.every(s => s.alive), m.phase], [0, true, 'play']);
  G.removePlayer(m, 0);
  check('players leave, and the others are numbered again', [m.players.map(p => p.id), m.ships.map(s => s.i)], [['b'], [0]]);
  check('a ninth player cannot join', (() => { for (let k = 0; k < 9; k++) G.addPlayer(m, { id: k }); return [m.players.length, G.addPlayer(m, { id: 'x' })]; })(), [8, -1]);
}

/* ── Whole matches with computer players ───────────────────────────────── */

function playOut(levels, seed, aspect, taps) {
  const m = G.createMatch({ aspect, seed, target: 3, players: levels.map((b, i) => ({ id: i, bot: b })) });
  let n = 0, longest = 0, worst = 0, bad = false;
  const trace = [];
  while (m.phase !== 'matchEnd' && n < 120 * 60 * 15) {
    for (let i = 0; i < m.players.length; i++) if (G.botTap(m, i)) { G.tap(m, i); if (taps) trace.push(n * 10 + i); }
    G.step(m);
    n++;
    longest = Math.max(longest, m.roundTime);
    worst = Math.max(worst, m.bullets.length);
    for (const s of m.ships) if (!Number.isFinite(s.x + s.y + s.vx + s.vy + s.cx + s.cy + s.th)) bad = true;
    for (const b of m.bullets) if (!Number.isFinite(b.x + b.y + b.vx + b.vy)) bad = true;
    m.events.length = 0;
  }
  return { m, longest, worst, bad, trace, n };
}

{
  let unfinished = 0, tooLong = 0, nan = 0, tooMany = 0, rounds = 0;
  for (const levels of [['normal', 'normal'], ['easy', 'hard', 'normal'], Array(8).fill('normal'), ['hard', 'hard', 'hard', 'hard']]) {
    for (const [seed, aspect] of [[1, 1.6], [2, 0.46], [3, 2.4], [4, 1.33]]) {
      const r = playOut(levels, seed, aspect);
      if (r.m.phase !== 'matchEnd') unfinished++;
      if (r.longest > G.MAX_ROUND + 1e-6) tooLong++;
      if (r.bad) nan++;
      if (r.worst > G.MAX_BULLETS) tooMany++;
      rounds += r.m.round;
    }
  }
  check('computer players: 16 matches end, every round ends, no NaN, never too many spheres', [unfinished, tooLong, nan, tooMany], [0, 0, 0, 0]);
  check('... over many rounds', rounds >= 16 * 3, true);
}

{
  const a = playOut(['normal', 'hard', 'easy'], 77, 1.5, true);
  const b = playOut(['normal', 'hard', 'easy'], 77, 1.5, true);
  check('the same seed plays the same match, tap for tap', [a.trace.length > 20, a.trace.join() === b.trace.join(), a.n === b.n, a.m.champion === b.m.champion], [true, true, true, true]);
}

{
  let hard = 0, games = 0;
  for (let seed = 100; seed < 130; seed++) {
    const r = playOut(seed % 2 ? ['easy', 'hard'] : ['hard', 'easy'], seed, 1.6);
    games++;
    if (r.m.players[r.m.champion].bot === 'hard') hard++;
  }
  check(`a hard computer beats an easy one far more often than not (${hard} of ${games})`, hard >= 0.75 * games, true);
  let normal = 0;
  for (let seed = 200; seed < 230; seed++) {
    const r = playOut(seed % 2 ? ['easy', 'normal'] : ['normal', 'easy'], seed, 1.6);
    if (r.m.players[r.m.champion].bot === 'normal') normal++;
  }
  check(`a normal computer beats an easy one more often than not (${normal} of 30)`, normal >= 18, true);
}

/* ── Football ──────────────────────────────────────────────────────────── */

const ball = (o) => G.createMatch(Object.assign({ mode: 'ball', aspect: 1.6, seed: 51, players: [{ id: 'a' }, { id: 'b' }] }, o || {}));
/* A pitch with the ships parked out of the way, for one ball's rules. */
function parked(o) {
  const m = ball(o);
  toPlay(m);
  m.ships.forEach((sh, k) => { sh.mode = 'fly'; sh.vx = 0; sh.vy = 0; sh.x = 20 + 120 * k; sh.y = 8; sh.cx = sh.x; sh.cy = sh.y; });
  m.events.length = 0;
  return m;
}

{
  const m = ball();
  check('football: two teams by turns, one ball in the middle', [m.mode, m.players.map(p => p.team), m.balls.length, [m.balls[0].x, m.balls[0].y]], ['ball', [0, 1], 1, [80, 50]]);
  check('football: on a wide pitch the goals are at its left and right ends', [m.axis, G.goalCentre(m, 0), G.goalCentre(m, 1)], ['x', { x: 0, y: 50 }, { x: 160, y: 50 }]);
  check('football: each team starts in its own half', [m.ships[0].cx < 80 - G.ORBIT_R, m.ships[1].cx > 80 + G.ORBIT_R], [true, true]);
  const tall = ball({ aspect: 0.5, balls: 3 });
  check('football: on a tall pitch the goals are at the top and the bottom; three balls side by side',
    [tall.axis, tall.balls.map(b => [b.x, b.y])], ['y', [[34, 100], [50, 100], [66, 100]]]);
  check('football: one to three balls', [ball({ balls: 0 }).balls.length, ball({ balls: 9 }).balls.length], [1, 3]);
  const four = G.createMatch({ mode: 'ball', aspect: 1.6, seed: 52, players: [{ id: 0, team: 1 }, { id: 1, team: 1 }, { id: 2, team: 0 }, { id: 3, team: 1 }] });
  check('football: the teams given are kept, and each starts in its half', [four.players.map(p => p.team), four.ships.map(sh => sh.cx < 80)], [[1, 1, 0, 1], [false, false, true, false]]);
  toPlay(m);
  steps(m, 120 * 20);
  check('football: no spheres, no one is hurt', [m.bullets.length, m.ships.every(sh => sh.alive)], [0, true]);
}

{
  const m = parked();
  const b = m.balls[0], sh = m.ships[0];
  b.x = 60; b.y = 50;
  sh.x = 50; sh.y = 50; sh.vx = G.FLY_SPEED; sh.vy = 0;
  steps(m, 30);
  check('a ship flying into a ball sends it on, faster than the ship', [b.vx > G.FLY_SPEED, Math.abs(b.vy) < 1e-6], [true, true]);
  check('... and goes on as it went', [sh.vx, sh.vy], [G.FLY_SPEED, 0]);
  check('... a kick, said once', m.events.filter(e => e.type === 'kick').length, 1);
  const v0 = Math.hypot(b.vx, b.vy);
  steps(m, 120);
  check('a ball slows down by itself', Math.hypot(b.vx, b.vy) < v0 * 0.8, true);
}

{
  const m = parked();
  const b = m.balls[0], sh = m.ships[0];
  b.x = 60; b.y = 50;
  sh.x = 60 - (G.SHIP_R + G.BALL_R) + 0.2; sh.y = 50; sh.vx = 0; sh.vy = G.FLY_SPEED;   // brushing past, not towards it
  G.step(m);
  check('a touch sends a ball off at least so fast', Math.hypot(b.vx, b.vy) >= G.BALL_MIN_KICK - 1e-9, true);
  b.vx = 0; b.vy = 0;
  m.ships[0].x = 20; m.ships[0].y = 8;
  b.x = 80; b.y = 10; b.vy = -40;
  steps(m, 40);
  check('a ball bounces off the long walls', [b.vy > 0, b.y >= G.BALL_R - 1e-9], [true, true]);
}

{
  const m = parked();
  const b = m.balls[0];
  b.x = 30; b.y = 50 + G.GOAL_HALF + 10; b.vx = -40; b.vy = 0;   // at the end wall, beside the goal
  steps(m, 150);
  check('beside the goal the end wall is a wall', [b.live, b.vx > 0, m.teams.map(t => t.score)], [true, true, [0, 0]]);
  b.x = 30; b.y = 50; b.vx = -40; b.vy = 0;
  m.events.length = 0;
  steps(m, 150);
  check('a ball into the goal at the left end: the right team\'s point', [b.live, m.teams.map(t => t.score)], [false, [0, 1]]);
  check('... said as a goal', m.events.filter(e => e.type === 'goal').map(e => e.team), [1]);
  steps(m, Math.round(G.RESPAWN / G.STEP) + 2);
  check('... and back in the middle a moment later, still', [b.live, b.x, b.y, b.vx, b.vy], [true, 80, 50, 0, 0]);
  b.x = 140; b.y = 50; b.vx = 40; b.vy = 0;
  steps(m, 150);
  check('a ball into the goal at the right end: the left team\'s point', m.teams.map(t => t.score), [1, 1]);
}

{
  const m = parked();
  const b = m.balls[0];
  b.x = 20; b.y = 50 + G.GOAL_HALF + 1.2; b.vx = -30; b.vy = 0;   // straight at the post
  m.events.length = 0;
  steps(m, 150);
  check('a ball off the post comes back out', [b.live, b.vx > 0, m.events.some(e => e.type === 'post')], [true, true, true]);
}

{
  const m = parked({ aspect: 0.5 });
  const b = m.balls[0];
  b.x = 50; b.y = 30; b.vx = 0; b.vy = -40;
  steps(m, 150);
  check('on a tall pitch, a ball in the top goal is the bottom team\'s point', m.teams.map(t => t.score), [0, 1]);
}

{
  const m = parked({ balls: 2 });
  const [a, c] = m.balls;
  a.x = 70; a.y = 30; a.vx = 30; a.vy = 0;
  c.x = 90; c.y = 30; c.vx = 0; c.vy = 0;
  steps(m, 150);
  check('balls knock each other on', [a.vx < 10, c.vx > 15], [true, true]);
}

{
  const m = parked({ target: 2, balls: 2 });
  const b = m.balls[0], spare = m.balls[1];
  spare.x = 80; spare.y = 90;
  for (let k = 0; k < 2; k++) {
    for (let n = 0; !b.live && n < G.RESPAWN / G.STEP + 10; n++) G.step(m);   // back in the middle (bounded: a test fails, never hangs)
    b.x = 140; b.y = 50; b.vx = 40; b.vy = 0;
    steps(m, 150);
  }
  check('the points reached: the team wins', [m.phase, m.champTeam, m.winTeam, m.teams.map(t => t.score)], ['roundEnd', 0, 0, [2, 0]]);
  steps(m, Math.round(G.RESPAWN / G.STEP) + 4);
  check('once it is won, no ball comes back', b.live, false);
  spare.x = 30; spare.y = 50; spare.vx = -40; spare.vy = 0;
  steps(m, Math.round(G.ROUND_END / G.STEP));
  check('... a ball into a goal after that is no point: the goal is a wall now', [spare.live, m.teams.map(t => t.score)], [true, [2, 0]]);
  check('... and the match ends', [m.phase, m.events.some(e => e.type === 'match' && e.team === 0)], ['matchEnd', true]);
}

{
  const m = G.createMatch({ mode: 'ball', practice: true, aspect: 1.6, seed: 53, players: [{ id: 'a' }] });
  const b = m.balls[0];
  b.x = 30; b.y = 50; b.vx = -40;
  steps(m, 150 + Math.round(G.RESPAWN / G.STEP));
  check('in the waiting room a goal brings the ball back and counts for no one', [b.live, m.teams.map(t => t.score), m.phase], [true, [0, 0], 'play']);
}

function playBall(levels, teams, seed, aspect, balls) {
  const m = G.createMatch({ mode: 'ball', aspect, seed, balls, target: 3, players: levels.map((b, i) => ({ id: i, bot: b, team: teams[i] })) });
  let n = 0, bad = false, out = false;
  const trace = [];
  while (m.phase !== 'matchEnd' && n < 120 * 60 * 15) {
    for (let i = 0; i < m.players.length; i++) if (G.botTap(m, i)) { G.tap(m, i); trace.push(n * 10 + i); }
    G.step(m);
    n++;
    for (const b of m.balls) {
      if (!Number.isFinite(b.x + b.y + b.vx + b.vy)) bad = true;
      if (b.live && (b.x < -G.BALL_R || b.x > m.w + G.BALL_R || b.y < -G.BALL_R || b.y > m.h + G.BALL_R)) out = true;
    }
    m.events.length = 0;
  }
  return { m, bad, out, n, trace };
}

{
  let unfinished = 0, nan = 0, escaped = 0;
  for (const [levels, teams, balls] of [[['normal', 'normal'], [0, 1], 1], [['easy', 'hard', 'normal', 'normal'], [0, 1, 0, 1], 2],
    [Array(8).fill('normal'), [0, 1, 0, 1, 0, 1, 0, 1], 3], [['hard', 'normal', 'easy'], [0, 1, 1], 1]]) {
    for (const [seed, aspect] of [[1, 1.6], [2, 0.46], [3, 2.4]]) {
      const r = playBall(levels, teams, seed, aspect, balls);
      if (r.m.phase !== 'matchEnd') unfinished++;
      if (r.bad) nan++;
      if (r.out) escaped++;
    }
  }
  check('football with computer players: 12 matches end, no NaN, no ball leaves the pitch', [unfinished, nan, escaped], [0, 0, 0]);
  const a = playBall(['normal', 'hard'], [0, 1], 61, 1.5, 2), b = playBall(['normal', 'hard'], [0, 1], 61, 1.5, 2);
  check('football: the same seed plays the same match, tap for tap', [a.trace.length > 20, a.trace.join() === b.trace.join(), a.n === b.n], [true, true, true]);
  let hard = 0;
  for (let seed = 300; seed < 316; seed++) {
    const r = playBall(seed % 2 ? ['easy', 'hard'] : ['hard', 'easy'], [0, 1], seed, 1.6, 1);
    if (r.m.players.find(p => p.team === r.m.champTeam).bot === 'hard') hard++;
  }
  check(`football: a hard computer beats an easy one far more often than not (${hard} of 16)`, hard >= 12, true);
}

console.log(`\n${checks - failures.length}/${checks} checks passed`);
if (failures.length) {
  console.log('failed:\n  ' + failures.join('\n  '));
  process.exit(1);
}
