/* The rules of tangent.html, in Node:

     node tangent/tests/test-game.js              # everything, in four processes at once
     node tangent/tests/test-game.js rounds mixed # these parts

   Each rule is played out on a small match set up for it: a tap off the
   circle and onto a new one, the spheres' beat, walls, spheres meeting,
   hits, the time a ship cannot be hit, rounds, draws, the match's end, the
   walls closing in, a match put aside and taken up again, and the computer
   players over whole matches (that every round ends, that nothing turns
   into NaN, and that a hard computer beats an easy one far more often than
   not). Everything is seeded, so a failure comes back the same every time.
*/
'use strict';

const G = require('../js/tangent-game.js');
const { check, near, part, run } = require('./harness.js');

const steps = (m, n) => { for (let k = 0; k < n; k++) G.step(m); };
const toPlay = (m) => { while (m.phase === 'countdown') G.step(m); };
const two = (o) => G.createMatch(Object.assign({ aspect: 1.6, seed: 1, players: [{ id: 'a' }, { id: 'b' }] }, o || {}));

/* ── The arena ─────────────────────────────────────────────────────────── */

part('arena', () => {
  check('a wide screen: the short side is 100', G.worldSize(1.6), { w: 160, h: 100 });
  check('a tall screen: the short side is 100', G.worldSize(0.5), { w: 100, h: 200 });
  check('a very wide screen is held to 2.4 : 1', G.worldSize(5), { w: 240, h: 100 });
  check('no shape given: 1.6 : 1', G.worldSize(NaN), { w: 160, h: 100 });
  check('fold: inside stays', G.fold(3, 0, 10), 3);
  check('fold: past the far wall comes back', G.fold(13, 0, 10), 7);
  check('fold: past the near wall comes back', G.fold(-4, 0, 10), 4);
  check('fold: twice across', G.fold(23, 0, 10), 3);
});

/* ── The one button ────────────────────────────────────────────────────── */

part('button', () => {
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
});

/* ── The spheres ───────────────────────────────────────────────────────── */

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

part('spheres', () => {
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
  check('spheres of two colours destroy each other', meet(0, 1, true), { left: 0, pops: 1 });
  check('spheres of one colour pass each other', meet(0, 0, true), { left: 2, pops: 0 });
  check('with clash off, two colours pass too', meet(0, 1, false), { left: 2, pops: 0 });
});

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

part('hits', () => {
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
});

/* ── Rounds ────────────────────────────────────────────────────────────── */

part('rounds', () => {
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
});

/* ── Where the ships start ─────────────────────────────────────────────── */

part('starts', () => {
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
});

/* ── The waiting room ──────────────────────────────────────────────────── */

part('practice', () => {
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
});

/* ── Whole matches with computer players ───────────────────────────────── */

function playOut(levels, seed, aspect, taps) {
  const m = G.createMatch({ aspect, seed, target: 3, players: levels.map((b, i) => ({ id: i, bot: b })) });
  let n = 0, longest = 0, worst = 0, bad = false;
  const trace = [];
  while (m.phase !== 'matchEnd' && n < 120 * 60 * 15) {
    for (let i = 0; i < m.players.length; i++) if (G.botPlay(m, i) && taps) trace.push(n * 10 + i);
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

part('computers', () => {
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
});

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

function playBall(levels, teams, seed, aspect, balls) {
  const m = G.createMatch({ mode: 'ball', aspect, seed, balls, target: 3, players: levels.map((b, i) => ({ id: i, bot: b, team: teams[i] })) });
  let n = 0, bad = false, out = false;
  const trace = [];
  while (m.phase !== 'matchEnd' && n < 120 * 60 * 15) {
    for (let i = 0; i < m.players.length; i++) if (G.botPlay(m, i)) trace.push(n * 10 + i);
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

part('football', () => {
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
});

/* ── The other games ───────────────────────────────────────────────────── */

const game = (mode, o) => G.createMatch(Object.assign({ mode, aspect: 1.6, seed: 71, target: 3, players: [{ id: 'a' }, { id: 'b' }] }, o || {}));
/* Ship i put at (x, y), flying (vx, vy). */
function put(m, i, x, y, vx, vy) {
  const sh = m.ships[i];
  sh.mode = 'fly'; sh.x = x; sh.y = y; sh.vx = vx || 0; sh.vy = vy || 0; sh.cx = x; sh.cy = y;
  return sh;
}

part('games', () => {
  {
    check('ten games', G.MODES, ['ships', 'ball', 'paint', 'tag', 'collect', 'king', 'coop', 'trails', 'race', 'mix']);
    check('teams: football always, the last ship, paint, collect and king when asked, together all as one',
      [game('paint').teamsOn, game('paint', { teams: true }).teamsOn, game('tag', { teams: true }).teamsOn, game('ball').teamsOn, G.unitCount(game('coop'))],
      [false, true, false, true, 1]);
    check('an unknown game is the last ship', game('golf').mode, 'ships');
  }

  /* Paint */
  {
    const m = game('paint');
    check('paint: a floor of squares, all bare', [m.paintCols, m.paintRows, m.paint.every(v => v === -1)], [40, 25, true]);
    toPlay(m);
    m.ships.forEach(sh => { sh.beat = 1e9; });
    put(m, 0, 20, 20, G.FLY_SPEED, 0);
    put(m, 1, 120, 80, 0, 0);
    steps(m, 120);   // 31 units: a band some 8 squares long and 2 wide
    const mine = m.paint.reduce((a, v) => a + (v === 0 ? 1 : 0), 0);
    check('paint: a ship paints the squares it passes', mine >= 14, true);
    check('... and the count follows the floor', [m.tally[0], m.tally[1]], [mine, m.paint.reduce((a, v) => a + (v === 1 ? 1 : 0), 0)]);
    const before = m.paint.slice();
    put(m, 1, 30, 20, 0, 0);
    steps(m, 2);
    check('paint: another ship paints over', m.paint.some((v, k) => before[k] === 0 && v === 1), true);
    const blob = { id: 999, owner: 1, unit: 1, x: 80, y: 70, vx: 0, vy: 0, age: 0, life: 0.1, dead: false };
    m.bullets.push(blob);
    steps(m, 20);
    check('paint: a blob paints a patch where it lands', m.paint[Math.floor(70 / 4) * m.paintCols + Math.floor(80 / 4)], 1);
    m.tally[0] = 400; m.tally[1] = 300; m.roundTime = G.PAINT_TIME;
    G.step(m);
    check('paint: when the time is up, the most of the floor takes the round', [m.phase, m.winner], ['roundEnd', 0]);
    const t = game('paint');
    toPlay(t);
    t.tally[0] = 50; t.tally[1] = 50; t.roundTime = G.PAINT_TIME;
    G.step(t);
    check('... the same: no one', [t.phase, t.winner], ['roundEnd', -1]);
    const tm = game('paint', { teams: true, players: [{ id: 0, team: 1 }, { id: 1, team: 0 }, { id: 2, team: 1 }] });
    toPlay(tm);
    tm.ships.forEach(sh => { sh.beat = 1e9; });
    const sh0 = put(tm, 0, 20, 20, G.FLY_SPEED, 0);
    steps(tm, 30);
    check('paint in teams: a ship paints in its team\'s colour', [tm.tally.length, tm.paint[Math.floor(sh0.y / 4) * tm.paintCols + Math.floor(sh0.x / 4)]], [2, 1]);
  }

  /* Tag */
  {
    const m = game('tag', { players: [{ id: 0 }, { id: 1 }, { id: 2 }] });
    toPlay(m);
    const it = m.it;
    check('tag: someone is "it" from the start, with a fuse', [it >= 0, m.fuse <= G.TAG_FUSE], [true, true]);
    const other = (it + 1) % 3, third = (it + 2) % 3;
    put(m, it, 50, 50, G.FLY_SPEED, 0);
    put(m, other, 54, 50, 0, 0);
    put(m, third, 140, 90, 0, 0);
    m.events.length = 0;
    G.step(m);
    check('tag: a touch passes it on', [m.it, m.events.some(e => e.type === 'tag' && e.from === it && e.to === other)], [other, true]);
    check('... and the one who passed it cannot get it straight back', m.immune[it] > 0, true);
    put(m, it, 60, 60, 0, 0);
    put(m, other, 63, 60, -G.FLY_SPEED, 0);
    steps(m, 2);
    check('... no tag-backs', m.it, other);
    const s = m.ships[other];
    s.mode = 'orbit'; s.cx = 100; s.cy = 50; s.th = 0;
    G.tap(m, other);
    check('tag: "it" flies a little faster', near(Math.hypot(s.vx, s.vy), G.FLY_SPEED * G.TAG_BOOST, 1e-9), true);
    m.fuse = 0.001;
    m.events.length = 0;
    G.step(m);
    check('tag: when the fuse burns out, "it" is out and someone else is "it"',
      [m.ships[other].alive, m.it !== other && m.it >= 0, m.ships[m.it].alive, near(m.fuse, G.TAG_FUSE, 0.02)], [false, true, true, true]);
    m.fuse = 0.001;
    const last = m.ships.find(x => x.alive && x.i !== m.it).i;
    G.step(m);
    check('... and when one is left, it takes the round', [m.phase, m.winner], ['roundEnd', last]);
  }

  /* Collect */
  {
    check('collect: three stars for two players, six for eight', [game('collect').stars.length,
      game('collect', { players: Array.from({ length: 8 }, (_, i) => ({ id: i })) }).stars.length], [3, 6]);
    const m = game('collect');
    toPlay(m);
    const st = m.stars[0];
    put(m, 0, st.x - 6, st.y, G.FLY_SPEED, 0);
    put(m, 1, 5, 5, 0, 0);
    m.events.length = 0;
    steps(m, 30);
    check('collect: a ship through a star takes it', [m.tally[0], m.events.some(e => e.type === 'collect' && e.i === 0)], [1, true]);
    steps(m, Math.round(G.COLLECT_GOAL ? 0.7 / G.STEP : 0));
    check('... and the star is back somewhere else', st.live, true);
    m.tally[1] = G.COLLECT_GOAL;
    G.step(m);
    check('collect: ten stars take the round', [m.phase, m.winner], ['roundEnd', 1]);
    check('collect in teams: fifteen', G.collectGoal(game('collect', { teams: true })), 15);
  }

  /* King of the circle */
  {
    const m = game('king');
    toPlay(m);
    m.ships.forEach(sh => { sh.beat = 1e9; });
    const z = m.zone;
    check('king: the circle starts in the middle', [z.x, z.y], [80, 50]);
    put(m, 0, z.x, z.y, 0, 0);
    put(m, 1, 5, 5, 0, 0);
    steps(m, 120);
    check('king: alone in the circle, the time runs at full speed', near(m.tally[0], 1, 0.02), true);
    put(m, 1, z.x + 6, z.y, 0, 0);
    put(m, 0, z.x - 6, z.y, 0, 0);
    const t0 = m.tally[0];
    steps(m, 120);
    check('... with someone else there, at half speed for each', [near(m.tally[0] - t0, 0.5, 0.02), near(m.tally[1], 0.5, 0.02), z.contested], [true, true, true]);
    m.zone.next = 0.001;
    m.events.length = 0;
    G.step(m);
    check('king: the circle moves now and then', [m.events.some(e => e.type === 'zone'), Math.hypot(z.x - 80, z.y - 50) > 1], [true, true]);
    const k = game('king');
    toPlay(k);
    k.ships.forEach(sh => { sh.beat = 1e9; sh.safe = 0; });
    const target = put(k, 1, 100, 50, 0, 0);
    target.mode = 'orbit'; target.cx = 100; target.cy = 58; target.th = -Math.PI / 2;
    k.bullets.push({ id: 5, owner: 0, unit: 0, x: 106, y: 50, vx: -16, vy: 0, age: 0, life: 3, dead: false });   // head on: the ship goes +x
    k.events.length = 0;
    steps(k, 30);
    check('king: a sphere knocks a ship off its circle, and hurts no one', [target.mode, target.alive, k.events.some(e => e.type === 'knock')], ['fly', true, true]);
    m.tally[1] = G.KING_GOAL;
    G.step(m);
    check('king: fifteen seconds take the round', [m.phase, m.winner], ['roundEnd', 1]);
  }

  /* Together */
  {
    const m = game('coop', { players: [{ id: 0 }, { id: 1 }] });
    check('together: the cannon stands in the middle', m.obstacles, [{ x: 80, y: 50, r: G.CANNON_R }]);
    toPlay(m);
    m.ships.forEach(sh => { sh.safe = 1e9; });
    steps(m, 120 * 3);
    check('together: the cannon fires the arena\'s spheres', m.bullets.filter(b => b.unit === -1).length > 0, true);
    m.bullets = [{ id: 1, owner: 0, unit: 0, x: 40, y: 20, vx: 16, vy: 0, age: 0, life: 10, dead: false },
                 { id: 2, owner: -1, unit: -1, x: 50, y: 20, vx: -16, vy: 0, age: 0, life: 9, dead: false }];
    m.cannon.beat = 1e9; m.cannon.burst = 1e9;
    steps(m, 60);
    check('together: a player\'s sphere destroys the arena\'s', m.bullets.filter(b => b.id <= 2).length, 0);
    m.ships.forEach(sh => { sh.safe = 0; });
    const a = put(m, 0, 40, 80, 0, 0);
    put(m, 1, 140, 20, 0, 0);
    m.bullets.push({ id: 3, owner: -1, unit: -1, x: 34, y: 80, vx: 16, vy: 0, age: 0, life: 9, dead: false });
    steps(m, 60);
    check('together: a ship hit by the arena is down', a.alive, false);
    m.ships[1].safe = 1e9;
    steps(m, Math.round(G.COOP_RESPAWN / G.STEP) + 5);
    check('... and back a while later, while someone flies', a.alive, true);
    m.ships.forEach(sh => { sh.safe = 0; });
    m.ships.forEach(sh => { sh.alive = false; sh.respawn = 99; });
    m.events.length = 0;
    G.step(m);
    check('together: the last ship hit, a spare brings everyone back', [m.ships.every(sh => sh.alive), m.spares, m.events.some(e => e.type === 'spare')], [true, G.COOP_SPARES - 1, true]);
    m.spares = 0;
    m.ships.forEach(sh => { sh.alive = false; sh.respawn = 99; });
    const lasted = m.roundTime;
    G.step(m);
    check('together: with no spare left it is over, and how long they lasted is kept', [m.phase, near(m.survived, lasted, 0.02)], ['roundEnd', true]);
    steps(m, Math.round(G.ROUND_END / G.STEP) + 2);
    check('... and the match ends', m.phase, 'matchEnd');
    const solo = game('coop', { players: [{ id: 0 }] });
    toPlay(solo);
    check('together: one player can play', [solo.phase, solo.ships.length], ['play', 1]);
  }

  /* Light trails */
  {
    const m = game('trails');
    toPlay(m);
    m.ships.forEach(sh => { sh.safe = 0; });
    put(m, 0, 30, 30, G.FLY_SPEED, 0);
    put(m, 1, 140, 80, 0, 0);
    steps(m, 120);
    const mine = m.trail.filter(q => q.o === 0);
    check('trails: a ship leaves a trail, a point every unit or so', mine.length > 25 && mine.length < 40, true);
    const victim = put(m, 1, 45, 25, 0, G.FLY_SPEED);
    m.events.length = 0;
    steps(m, 40);
    check('trails: another ship\'s trail destroys at once, and the kill is the trail\'s owner\'s',
      [victim.alive, m.events.some(e => e.type === 'die' && e.i === 1 && e.by === 0), m.ships[0].kills], [false, true, 1]);
    steps(m, 120 * (G.TRAIL_LIFE + 1));
    check('trails: trails fade', m.trail.every(q => m.clock - q.t <= G.TRAIL_LIFE + 1e-9), true);

    // its own trail: harmless while fresh, deadly once TRAIL_FRESH old
    const own = game('trails');
    toPlay(own);
    own.ships.forEach(sh => { sh.safe = 0; });
    put(own, 1, 150, 90, 0, 0).safe = 1e9;   // out of the way, and kept in the round
    put(own, 0, 30, 30, G.FLY_SPEED, 0);
    steps(own, Math.round(0.5 / G.STEP));   // 0.5 s: a trail from x 30 to about 45
    const fresh = put(own, 0, 38, 36, 0, -G.FLY_SPEED);   // straight across it, half a second old
    steps(own, 30);
    check('trails: a ship crosses its own trail while it is fresh', fresh.alive, true);
    const own2 = game('trails');
    toPlay(own2);
    own2.ships.forEach(sh => { sh.safe = 0; });
    put(own2, 1, 150, 90, 0, 0).safe = 1e9;
    put(own2, 0, 30, 30, G.FLY_SPEED, 0);
    steps(own2, Math.round((G.TRAIL_FRESH + 0.3) / G.STEP));
    const old = put(own2, 0, 38, 36, 0, -G.FLY_SPEED);   // across its trail, now over TRAIL_FRESH old
    own2.events.length = 0;
    steps(own2, 30);
    check('trails: ... and is destroyed by it once it is TRAIL_FRESH old, a kill for no one',
      [old.alive, own2.events.some(e => e.type === 'die' && e.i === 0 && e.by === 0), own2.ships[0].kills], [false, true, 0]);

    // no circling for ever: round and round, a ship meets its own trail before the turn is done
    const circ = game('trails');
    toPlay(circ);
    circ.ships.forEach(sh => { sh.safe = 0; });
    put(circ, 1, 150, 90, 0, 0).safe = 1e9;
    const c0 = circ.ships[0];
    c0.mode = 'orbit'; c0.cx = 60; c0.cy = 50; c0.th = 0; c0.x = 68; c0.y = 50; c0.trailAt = null;
    let lasted = 0;
    while (c0.alive && lasted < 10) { G.step(circ); lasted += G.STEP; }
    const lap = 2 * Math.PI / G.OMEGA;
    check('trails: a ship that only circles is destroyed by its own trail within its first turn', [c0.alive, lasted > G.TRAIL_FRESH && lasted < lap], [false, true]);
  }

  /* Race */
  {
    const m = game('race');
    check('race: six checkpoints round an island in the middle', [m.course.points.length, m.obstacles.length, m.obstacles[0].x, m.obstacles[0].y], [6, 1, 80, 50]);
    toPlay(m);
    const p0 = m.course.points[0], p2 = m.course.points[2];
    put(m, 0, p2.x, p2.y, 0, 0);
    put(m, 1, 5, 95, 0, 0);
    G.step(m);
    check('race: a checkpoint out of turn counts for nothing', m.prog[0], 0);
    put(m, 0, p0.x, p0.y, 0, 0);
    m.events.length = 0;
    G.step(m);
    check('race: the next checkpoint counts', m.prog[0], 1);
    check('... and is told of, with the round\'s time', m.events.filter(e => e.type === 'gate').map(e => [e.i, e.k, e.at === m.roundTime && e.at > 0]), [[0, 0, true]]);
    const sh = put(m, 1, m.obstacles[0].x - m.obstacles[0].r - 3, 50, G.FLY_SPEED, 0);
    steps(m, 20);
    check('race: ships bounce off the island', [sh.vx < 0, Math.hypot(sh.x - 80, sh.y - 50) >= m.obstacles[0].r + G.SHIP_R - 1e-6], [true, true]);
    m.prog[0] = 6 * G.LAPS - 1;
    const last = m.course.points[5];
    put(m, 0, last.x, last.y, 0, 0);
    G.step(m);
    check('race: three laps take the round', [m.phase, m.winner], ['roundEnd', 0]);
  }

  /* The waiting room in every game: players come and go */
  {
    let bad = 0;
    for (const mode of G.MODES) {
      try {
        const m = G.createMatch({ mode, practice: true, aspect: 1.4, seed: 81, players: [{ id: 0, bot: 'normal' }] });
        for (let k = 0; k < 4; k++) G.addPlayer(m, { id: 10 + k, bot: 'normal', team: k % 2 });
        for (let n = 0; n < 120 * 5; n++) { for (let i = 0; i < m.players.length; i++) G.botPlay(m, i); G.step(m); }
        G.removePlayer(m, 1);
        for (let n = 0; n < 120 * 3; n++) { for (let i = 0; i < m.players.length; i++) G.botPlay(m, i); G.step(m); }
        if (m.ships.some(sh => !Number.isFinite(sh.x + sh.y)) || m.phase !== 'play') bad++;
      } catch (e) { console.log(mode, e); bad++; }
    }
    check('the waiting room plays every game while players join and leave', bad, 0);
  }

  /* Whole matches of every new game with computer players */
  {
    let unfinished = 0, nan = 0;
    const tally = {};
    for (const [mode, levels, opts] of [['paint', ['normal', 'hard']], ['paint', ['normal', 'normal', 'easy', 'hard'], { teams: true }],
      ['tag', ['normal', 'normal', 'hard']], ['collect', ['normal', 'easy']], ['collect', ['normal', 'normal', 'normal', 'normal'], { teams: true }],
      ['king', ['normal', 'hard']], ['king', ['normal', 'normal', 'normal', 'normal'], { teams: true }], ['coop', ['normal', 'normal']],
      ['trails', ['normal', 'normal', 'hard']], ['race', ['normal', 'hard', 'easy']]]) {
      for (const [seed, aspect] of [[1, 1.6], [2, 0.6]]) {
        const m = G.createMatch(Object.assign({ mode, aspect, seed, target: 2, players: levels.map((b, i) => ({ id: i, bot: b, team: i % 2 })) }, opts || {}));
        let n = 0;
        while (m.phase !== 'matchEnd' && n < 120 * 60 * 15) {
          for (let i = 0; i < m.players.length; i++) G.botPlay(m, i);
          G.step(m);
          n++;
          if (n % 120 === 0 && m.ships.some(sh => !Number.isFinite(sh.x + sh.y + sh.vx + sh.vy))) nan++;
          m.events.length = 0;
        }
        if (m.phase !== 'matchEnd') unfinished++;
        tally[mode] = (tally[mode] || 0) + 1;
      }
    }
    check('every new game, with computer players, comes to an end (20 matches), with no NaN', [unfinished, nan], [0, 0]);
    const a = G.createMatch({ mode: 'race', aspect: 1.5, seed: 91, target: 1, players: [{ id: 0, bot: 'normal' }, { id: 1, bot: 'hard' }] });
    const b = G.createMatch({ mode: 'race', aspect: 1.5, seed: 91, target: 1, players: [{ id: 0, bot: 'normal' }, { id: 1, bot: 'hard' }] });
    const trace = (m) => { const out = []; for (let n = 0; n < 120 * 30; n++) { for (let i = 0; i < 2; i++) if (G.botPlay(m, i)) out.push(n * 10 + i); G.step(m); } return out.join(); };
    check('the new games are seeded too: the same seed races the same race', trace(a) === trace(b), true);
  }
});

/* ── The buttons: which way, one or two, tapped or held ────────────────── */

/* The ship's centre: to its right (1, clockwise as drawn) or its left (-1). */
const sideOf = (s) => { const d = Math.atan2(s.vy, s.vx); return Math.sign((s.cx - s.x) * -Math.sin(d) + (s.cy - s.y) * Math.cos(d)); };

/* Presses as the four ways of playing take them: what ship 0 does. */
function presses(o, script) {
  const m = two(o);
  toPlay(m);
  const s = m.ships[0], out = [];
  for (const [what, b] of script) {
    if (what === 'press') G.press(m, 0, b); else G.release(m, 0, b);
    out.push(s.mode === 'orbit' ? (s.spin === 1 ? 'cw' : 'ccw') : 'fly');
  }
  return out;
}

part('buttons', () => {
  {
    const m = two({ spin: -1 });
    const s = m.ships[0];
    check('anticlockwise: every ship starts turning anticlockwise, its centre to its left', [m.spin, m.ships.map(x => x.spin), sideOf(s)], [-1, [-1, -1], -1]);
    const th = s.th;
    G.step(m);
    check('... the angle shrinks on its circle (anticlockwise as drawn)', s.th < th, true);
    toPlay(m);
    G.tap(m, 0);
    steps(m, 20);
    const d1 = Math.atan2(s.vy, s.vx), x1 = s.x, y1 = s.y;
    G.tap(m, 0);
    check('... a tap from a flight: a circle through the point, on the way it went, turning anticlockwise',
      [s.mode, near(s.x, x1, 1e-9) && near(s.y, y1, 1e-9), near(Math.atan2(s.vy, s.vx), d1, 1e-9), s.spin, sideOf(s)], ['orbit', true, true, -1, -1]);
    check('... at the circle\'s speed', near(Math.hypot(s.vx, s.vy), G.ORBIT_SPEED, 1e-9), true);
    check('a match is clockwise, one button and tapped unless set up otherwise', [two().spin, two().buttons, two().hold, two({ spin: 7, buttons: 3 }).spin, two({ buttons: 3 }).buttons], [1, 1, false, 1, 1]);
  }

  {
    const m = two();
    toPlay(m);
    const s = m.ships[0];
    const x0 = s.x, y0 = s.y, d0 = Math.atan2(s.vy, s.vx), c0 = [s.cx, s.cy];
    check('turn: onto a circle the other way, the ship circling', G.turn(m, 0, -1), true);
    check('... through the same point, on the same way, its centre across the ship', [near(s.x, x0, 1e-9) && near(s.y, y0, 1e-9), near(Math.atan2(s.vy, s.vx), d0, 1e-9),
      s.spin, sideOf(s), near(Math.hypot(s.cx - c0[0], s.cy - c0[1]), 2 * G.ORBIT_R, 1e-9)], [true, true, -1, -1, true]);
    check('... the same way again changes nothing', G.turn(m, 0, -1), false);
    check('turn 0: off the circle along the tangent, and faster', [G.turn(m, 0, 0), s.mode, near(Math.hypot(s.vx, s.vy), G.FLY_SPEED, 1e-9)], [true, 'fly', true]);
    check('... again changes nothing', G.turn(m, 0, 0), false);
    check('... and from a flight a circle either way', [G.turn(m, 0, 1), s.spin, sideOf(s)], [true, 1, 1]);
    const c = two();
    check('no turn while the round counts down', G.turn(c, 0, -1), false);
  }
  check('one button, tapped: a press is a tap, letting go does nothing',
    presses({}, [['press', 0], ['release', 0], ['press', 0], ['release', 0]]), ['fly', 'fly', 'cw', 'cw']);
  check('one button, tapped, anticlockwise', presses({ spin: -1 }, [['press', 0], ['press', 0]]), ['fly', 'ccw']);
  check('two buttons, tapped: the right one when circling right flies straight on, again a right circle, the left one a left circle, again straight on',
    presses({ buttons: 2 }, [['press', 1], ['release', 1], ['press', 1], ['press', 0], ['release', 0], ['press', 0], ['press', 0]]),
    ['fly', 'fly', 'cw', 'ccw', 'ccw', 'fly', 'ccw']);
  check('one button, held: a circle while it is down, straight on when it comes up',
    presses({ hold: true }, [['press', 0], ['release', 0], ['press', 0]]), ['cw', 'fly', 'cw']);
  check('... anticlockwise', presses({ hold: true, spin: -1 }, [['release', 0], ['press', 0]]), ['fly', 'ccw']);
  check('two buttons, held: the left one a left circle, the right one too a right circle (the last pressed), the right let go the left again, both let go straight on',
    presses({ buttons: 2, hold: true }, [['press', 0], ['press', 1], ['release', 1], ['release', 0], ['press', 1], ['press', 0], ['release', 1], ['release', 0]]),
    ['ccw', 'cw', 'ccw', 'fly', 'cw', 'ccw', 'ccw', 'fly']);

  {
    const m = two({ hold: true, players: [{ id: 'a' }, { id: 'b' }, { id: 'c', bot: 'normal' }] });
    check('held: a press while the round counts down reaches no ship', G.press(m, 0, 0), false);
    steps(m, 30);
    check('... and the ship circles on', [m.ships[0].mode, m.players[0].held], ['orbit', 1]);
    m.events.length = 0;
    toPlay(m);
    check('when the round starts, the ship with its button held circles, the other flies straight on, the computer\'s as it was',
      m.ships.map(s => s.mode), ['orbit', 'fly', 'orbit']);
    const k = two({ buttons: 2, hold: true });
    G.press(k, 1, 0);
    toPlay(k);
    check('... with two buttons, the way the one held turns', [k.ships[1].mode, k.ships[1].spin], ['orbit', -1]);
    const q = two({ hold: true, practice: true });
    check('a quiet press is only kept as held (the press that seats a player)', [G.press(q, 0, 0, true), q.players[0].held, q.ships[0].taps], [false, 1, 0]);
    G.release(q, 0, 0);
    check('... letting it go then flies straight on', q.ships[0].mode, 'fly');
  }

  {
    // held: knocked off its circle by a wall, the ship circles again RELATCH later
    const m = two({ hold: true });
    toPlay(m);
    m.ships.forEach(s => { s.safe = 1e9; });
    m.ships[1].x = 20; m.ships[1].y = 90;
    G.press(m, 0, 0);
    const s = m.ships[0];
    s.cx = m.w - G.ORBIT_R - 0.5; s.cy = 50; s.th = 0;
    G.step(m);
    const at = m.clock;
    check('held: a circle cut by a wall knocks the ship off it, still held', [s.mode, m.players[0].held], ['fly', 1]);
    while (s.mode === 'fly' && m.clock - at < 1) G.step(m);
    check('... and it circles again a moment later', [s.mode, near(m.clock - at, G.RELATCH, 2 * G.STEP)], ['orbit', true]);
    const t = two();
    toPlay(t);
    const u = t.ships[0];
    u.cx = t.w - G.ORBIT_R - 0.5; u.cy = 50; u.th = 0;
    steps(t, Math.round(1 / G.STEP));
    check('tapped, a knocked ship flies on', u.mode, 'fly');
  }

  {
    const r = game('race', { spin: -1 });
    const c = r.course;
    const ang = (q) => Math.atan2((q.y - c.cy) / c.ry, (q.x - c.cx) / c.rx);
    const turnOf = (a, b) => Math.sign(Math.sin(ang(b) - ang(a)));
    check('race, anticlockwise: the checkpoints go round the other way', [turnOf(c.points[0], c.points[1]), turnOf(game('race').course.points[0], game('race').course.points[1])], [-1, 1]);
    check('... and the ships start before the first', r.ships.every(s => turnOf({ x: s.cx, y: s.cy }, c.points[0]) === -1), true);
  }

  {
    // computer players: with two buttons, and with one turning anticlockwise
    let unfinished = 0, nan = 0, turnsBoth = 0;
    for (const [mode, buttons, spin] of [['ships', 2, 1], ['ball', 2, 1], ['paint', 2, 1], ['tag', 2, 1], ['collect', 2, 1], ['king', 2, 1], ['coop', 2, 1], ['trails', 2, 1], ['race', 2, 1],
      ['ships', 1, -1], ['ball', 1, -1], ['trails', 1, -1], ['race', 1, -1]]) {
      const m = G.createMatch({ mode, aspect: 1.5, seed: 5, target: 2, buttons, spin, players: ['normal', 'hard', 'easy'].map((b, i) => ({ id: i, bot: b, team: i % 2 })) });
      const ways = new Set();
      let n = 0;
      while (m.phase !== 'matchEnd' && n < 120 * 60 * 15) {
        for (let i = 0; i < m.players.length; i++) G.botPlay(m, i);
        G.step(m);
        n++;
        for (const s of m.ships) if (s.mode === 'orbit') ways.add(s.spin);
        if (n % 120 === 0 && m.ships.some(sh => !Number.isFinite(sh.x + sh.y + sh.vx + sh.vy))) nan++;
        m.events.length = 0;
      }
      if (m.phase !== 'matchEnd') unfinished++;
      if (buttons === 2 && ways.size === 2) turnsBoth++;
      if (buttons === 1 && (ways.size !== 1 || !ways.has(spin))) nan += 100;   // one button turns one way only
    }
    check('computer players with two buttons in every game, and with one anticlockwise: every match ends, no NaN, one button one way', [unfinished, nan], [0, 0]);
    check('... with two buttons they turn both ways', turnsBoth, 9);
    let hard = 0;
    for (let seed = 400; seed < 416; seed++) {
      const lv = seed % 2 ? ['easy', 'hard'] : ['hard', 'easy'];
      const m = G.createMatch({ aspect: 1.6, seed, target: 3, buttons: 2, players: lv.map((b, i) => ({ id: i, bot: b })) });
      let n = 0;
      while (m.phase !== 'matchEnd' && n < 120 * 60 * 15) { for (let i = 0; i < 2; i++) G.botPlay(m, i); G.step(m); n++; m.events.length = 0; }
      if (m.players[m.champion] && m.players[m.champion].bot === 'hard') hard++;
    }
    check(`two buttons: a hard computer beats an easy one far more often than not (${hard} of 16)`, hard >= 12, true);
    const trace = (o) => {
      const m = G.createMatch(Object.assign({ mode: 'trails', aspect: 1.5, seed: 93, target: 1, players: [{ id: 0, bot: 'normal' }, { id: 1, bot: 'hard' }] }, o));
      const out = [];
      for (let n = 0; n < 120 * 20; n++) { for (let i = 0; i < 2; i++) if (G.botPlay(m, i)) out.push(n * 10 + i + ':' + m.ships[i].mode + m.ships[i].spin); G.step(m); }
      return out;
    };
    const a = trace({ buttons: 2 }), b = trace({ buttons: 2 });
    check('two buttons are seeded too: the same seed plays the same light trails, turn for turn', [a.length > 10, a.join() === b.join()], [true, true]);
  }

  {
    // the waiting room with two buttons held: players come and go, people press and let go
    let bad = 0;
    for (const mode of G.MODES) {
      try {
        const m = G.createMatch({ mode, practice: true, aspect: 1.4, seed: 82, buttons: 2, hold: true, players: [{ id: 0 }, { id: 1, bot: 'normal' }] });
        G.addPlayer(m, { id: 2, bot: 'hard', team: 1 });
        for (let n = 0; n < 120 * 6; n++) {
          if (n % 50 === 0) G.press(m, 0, (n / 50) % 2);
          if (n % 50 === 30) G.release(m, 0, ((n - 30) / 50) % 2);
          for (let i = 0; i < m.players.length; i++) G.botPlay(m, i);
          G.step(m);
        }
        G.removePlayer(m, 1);
        for (let n = 0; n < 120 * 2; n++) { G.botPlay(m, 1); G.step(m); }
        if (m.ships.some(sh => !Number.isFinite(sh.x + sh.y)) || m.phase !== 'play') bad++;
      } catch (e) { console.log(mode, e); bad++; }
    }
    check('the waiting room with two buttons held plays every game while people press and players leave', bad, 0);
  }
});

/* ── A player who leaves the waiting room ──────────────────────────────── */

part('leaving', () => {
  /* What is kept by a player's number follows the players: whoever comes
     after the one who left has what was theirs, not their neighbour's. */
  {
    const four = (mode, o) => G.createMatch(Object.assign({ mode, practice: true, aspect: 1.6, seed: 95,
      players: [0, 1, 2, 3].map(k => ({ id: 'p' + k, team: k % 2 })) }, o || {}));
    const m = four('paint');
    [0, 1, 2, 3].forEach(u => { m.paint[100 + u] = u; m.tally[u] = 10 + u; });
    G.removePlayer(m, 1);
    check('leaving: the floor painted by the one who left is bare, the others\' stays theirs',
      [[...m.paint.slice(100, 104)], [...m.tally]], [[0, -1, 1, 2], [10, 12, 13]]);
    G.addPlayer(m, { id: 'new' });
    G.step(m);
    check('... and a new player starts with nothing', [m.tally.length, m.tally[3] < 9], [4, true]);
    const tm = four('paint', { teams: true });
    tm.paint[100] = 0; tm.paint[101] = 1; tm.tally[0] = 7; tm.tally[1] = 9;
    G.removePlayer(tm, 0);
    check('leaving a team: the team\'s floor stays', [tm.paint[100], tm.paint[101], [...tm.tally]], [0, 1, [7, 9]]);

    // a sphere of each on its way: whose they are, and whom they hit
    const spheres = (i, o) => {
      const w = four('ships', o);
      w.bullets = [0, 1, 2, 3].map(k => ({ id: k, owner: k, unit: G.unitOf(w, k), x: 80, y: 20 + 20 * k, vx: 0, vy: 0, age: 0, life: 5, dead: false }));
      G.removePlayer(w, i);
      return w.bullets.map(q => [q.id, w.players[q.owner] && w.players[q.owner].id, q.unit]);
    };
    check('leaving: their spheres go, the others\' stay the others\'', spheres(1), [[0, 'p0', 0], [2, 'p2', 1], [3, 'p3', 2]]);
    check('... and in teams stay the team\'s', spheres(0, { teams: true }), [[1, 'p1', 1], [2, 'p2', 0], [3, 'p3', 1]]);

    const t = four('trails');
    for (let k = 0; k < 4; k++) put(t, k, 20 + 30 * k, 20 + 15 * k, G.FLY_SPEED, 0);
    steps(t, 60 + 12);
    const laid = () => { const out = {}; for (const q of t.trail) { const p = t.players[q.o]; const id = p ? p.id : '?'; out[id] = (out[id] || 0) + 1; } return out; };
    const before = laid();
    const had = Object.keys(before).length;
    delete before.p1;
    G.removePlayer(t, 1);
    check('leaving: the light trails stay with those who laid them', [had, laid()], [4, before]);

    const r = four('race');
    r.prog.set([1, 4, 2, 5]);
    G.removePlayer(r, 1);
    check('leaving: in the race everyone keeps how far they have come', [...r.prog], [1, 2, 5]);

    const g = four('tag');
    g.it = 2; g.immune.set([0, 0, 0.5, 0.9]);
    G.removePlayer(g, 1);
    check('leaving: whoever is "it" still is', [g.players[g.it].id, [...g.immune]], ['p2', [0, 0.5, 0.9]]);
    G.removePlayer(g, g.it);
    const noOne = g.it;
    G.step(g);
    check('... and when "it" leaves, no one is, and then someone new', [noOne, g.it >= 0, g.it < g.players.length], [-1, true, true]);

    const b = four('ball', { balls: 1 });
    b.balls[0].last = 3;
    G.removePlayer(b, 0);
    check('leaving: a ball knows who touched it last', b.players[b.balls[0].last].id, 'p3');
    G.removePlayer(b, b.balls[0].last);
    check('... and no one, once they have left', b.balls[0].last, -1);
  }
});

/* ── Mixed: another game each round ────────────────────────────────────── */

part('mixed', () => {
  {
    const people = [{ id: 0 }, { id: 1 }, { id: 2 }];
    const next = (m) => { m.phase = 'roundEnd'; m.t = G.ROUND_END; G.step(m); };
    let uneven = 0, twice = 0, ground = 0;
    for (const seed of [1, 2, 3, 4, 5]) {
      const m = game('mix', { target: 99, players: people, seed });
      const seen = [];
      for (let k = 0; k < 7 * 8; k++) {
        seen.push(m.mode);
        const race = m.mode === 'race';
        if (!!m.course !== race || m.obstacles.length !== (race ? 1 : 0)) ground++;
        next(m);
      }
      for (let k = 0; k < seen.length; k += 7) if (JSON.stringify(seen.slice(k, k + 7).sort()) !== JSON.stringify(G.MIXED.slice().sort())) uneven++;
      seen.forEach((g, k) => { if (k && g === seen[k - 1]) twice++; });
    }
    check('mixed: every seven rounds play each of the seven games once', [G.MIXED.length, uneven], [7, 0]);
    check('... never the same one twice running', twice, 0);
    check('... the race with its island, the others on a bare floor', ground, 0);

    const orders = new Set([1, 2, 3, 4, 5, 6].map(seed => { const m = game('mix', { players: people, seed, target: 99 }); const o = []; for (let k = 0; k < 7; k++) { o.push(m.mode); next(m); } return o.join(); }));
    check('... in another order each match', orders.size > 3, true);

    const c = game('mix', { players: people });
    const counts = [];
    let quiet = 0;
    while (c.phase === 'countdown') { G.step(c); for (const e of c.events) if (e.type === 'count' || e.type === 'go') counts.push(e.n || e.type); c.events.length = 0; if (!counts.length) quiet++; }
    check('mixed: two seconds to see which game comes, and then the count: 3, 2, 1, go', [near(quiet * G.STEP, 2, 0.02), counts], [true, [3, 2, 1, 'go']]);

    const w = game('mix', { players: people, target: 2, seed: 7 });
    const won = [];
    for (let k = 0; k < 2; k++) { toPlay(w); won.push(w.mode); w.ships.forEach(s => { s.alive = s.i === 1; }); if (w.mode === 'collect') w.tally[1] = 99; else if (w.mode === 'king') w.tally[1] = 99; else if (w.mode === 'race') w.prog[1] = 99; else if (w.mode === 'paint') { w.tally[1] = 500; w.roundTime = G.PAINT_TIME; } while (w.phase === 'play') G.step(w); steps(w, Math.round(G.ROUND_END / G.STEP) + 1); }
    check('mixed: a point a round, whatever the game, and the first to the points wins', [won[0] !== won[1], w.players.map(p => p.score), w.phase, w.champion], [true, [0, 2, 0], 'matchEnd', 1]);

    const pr = G.createMatch({ mode: 'mix', practice: true, players: people });
    check('mixed: the waiting room flies as in the last ship', [pr.game, pr.mode, pr.phase], ['mix', 'ships', 'play']);
    check('mixed is for each on their own', game('mix', { teams: true }).teamsOn, false);

    // whole matches with computers, played again the same from the same seed
    const play = (seed, o) => {
      const m = game('mix', Object.assign({ seed, players: [{ id: 0, bot: 'normal' }, { id: 1, bot: 'hard' }, { id: 2, bot: 'easy' }] }, o || {}));
      let n = 0, nan = 0;
      const trace = [];
      let round = 0;
      while (m.phase !== 'matchEnd' && n < 120 * 60 * 15) {
        if (m.round !== round) { round = m.round; trace.push(m.mode); }
        for (let i = 0; i < 3; i++) if (G.botPlay(m, i)) trace.push(n * 10 + i);
        G.step(m);
        if (m.ships.some(s => !Number.isFinite(s.x + s.y + s.vx + s.vy))) nan++;
        m.events.length = 0; n++;
      }
      return { ended: m.phase === 'matchEnd', nan, trace: trace.join() };
    };
    const runs = [11, 12, 13].map(seed => play(seed, { target: 2 }));
    check('mixed: whole matches of computers come to an end, with no NaN', [runs.every(r => r.ended), runs.reduce((a, r) => a + r.nan, 0)], [true, 0]);
    check('... and the same seed plays the same games and the same taps', play(11, { target: 2 }).trace === runs[0].trace, true);
  }
  // some of its games only
  {
    const next = (m) => { m.phase = 'roundEnd'; m.t = G.ROUND_END; G.step(m); };
    const played = (mixed, seed, n) => { const m = game('mix', { target: 99, mixed, seed }); const out = []; for (let k = 0; k < n; k++) { out.push(m.mode); next(m); } return out; };
    const some = [1, 2, 3, 4].map(seed => played(['race', 'paint', 'tag'], seed, 12));
    check('mixed of three games: only those, each once in three rounds', some.map(o => [0, 3, 6, 9].map(k => o.slice(k, k + 3).sort().join())), Array(4).fill(Array(4).fill('paint,race,tag')));
    check('... never one twice running', some.some(o => o.some((g, k) => k && g === o[k - 1])), false);
    check('mixed of two: turn about', new Set(played(['king', 'trails'], 5, 8).map((g, k) => g + k % 2)).size, 2);
    check('... of one, of none, or of what is no game of it: all seven', [['king'], [], ['ball', 'coop', 'king'], 'king', null].map(q => new Set(played(q, 3, 7)).size), [7, 7, 7, 7, 7]);
  }
});

/* ── A match put aside, and taken up again ─────────────────────────────── */

part('goon', () => {
  const people = [{ id: 0 }, { id: 1 }, { id: 2 }];
  const m = game('ships', { target: 5, players: people, from: { round: 6, scores: [3, 1, 2], teams: [0, 0], mode: 'ships', bag: [] } });
  check('taken up again: the round it was in, about to begin, and the points there were', [m.round, m.phase, m.players.map(p => p.score)], [6, 'countdown', [3, 1, 2]]);
  toPlay(m);
  m.ships.forEach((s, k) => { s.alive = k === 0; });
  steps(m, 200);
  check('... and played on: a point more to who takes the round', m.players.map(p => p.score), [4, 1, 2]);
  const over = game('ships', { target: 3, players: people, from: { round: 4, scores: [3, 9, -1], teams: [], mode: 'ships', bag: [] } });
  check('... points that would have ended it, or that are none: one short of the end, or nothing', over.players.map(p => p.score), [2, 2, 0]);
  const odd = game('ships', { target: 5, players: people, from: { round: 'six', scores: { 0: 4 }, teams: 'no', mode: 'chess', bag: 7 } });
  check('... what makes no sense: a match from its beginning', [odd.round, odd.mode, odd.players.map(p => p.score)], [1, 'ships', [0, 0, 0]]);
  const f = game('ball', { target: 5, players: people, from: { round: 1, scores: [0, 0, 0], teams: [2, 4], mode: 'ball', bag: [] } });
  check('football: the goals there were', f.teams.map(q => q.score), [2, 4]);
  // mixed: the game of the round it was in, and the ones not played yet
  const seed = 9, first = game('mix', { target: 9, players: people, seed });
  const next = (q) => { q.phase = 'roundEnd'; q.t = G.ROUND_END; G.step(q); };
  next(first); next(first);
  const kept = { round: first.round, scores: [1, 1, 0], teams: [0, 0], mode: first.mode, bag: first.bag.slice() };
  const again = game('mix', { target: 9, players: people, seed: 77, from: kept });
  const left = []; for (let k = 0; k < 5; k++) { left.push(again.mode); next(again); }
  check('mixed: the same game again, and after it the ones that were left, each once', [left[0], left.slice().sort()], [kept.mode, kept.bag.concat(kept.mode).sort()]);
  const bad = game('mix', { target: 9, players: people, seed: 3, from: { round: 2, scores: [1], teams: [], mode: 'coop', bag: ['coop', 'paint'] } });
  check('... a game that is not of the mix: another one is drawn', [G.MIXED.includes(bad.mode), bad.round], [true, 2]);
});

/* ── A computer in a player's place ────────────────────────────────────── */

part('standin', () => {
  const m = game('ships', { players: [{ id: 0 }, { id: 1, bot: 'hard' }], hold: true });
  toPlay(m);
  G.press(m, 0, 0);
  steps(m, 20);
  const held = [m.players[0].held, m.ships[0].mode];
  check('a computer in a player\'s place: at the level asked for, normal when there is no such', [G.standIn(m, 0, 'easy'), m.players[0].bot, G.standIn(m, 0, 'godlike'), m.players[0].bot], [true, 'easy', true, 'normal']);
  check('... the button that player held is let go of', [held, m.players[0].held], [[1, 'orbit'], 0]);
  let taps = 0;
  for (let k = 0; k < 120 * 6 && m.phase === 'play'; k++) { if (G.botPlay(m, 0)) taps++; m.ships.forEach(s => { s.safe = 9; }); G.step(m); }
  check('... it plays', taps > 0, true);
  check('... the player again: no computer, no button down, the ship straight on while nothing is held', [G.standIn(m, 0, null), m.players[0].bot, m.players[0].held, m.ships[0].mode], [true, null, 0, 'fly']);
  check('... for no player at all: nothing', G.standIn(m, 7, 'easy'), false);
});

/* ── The last ship in two teams ────────────────────────────────────────── */

/* A sphere of player `owner` that will be at ship s in half a second. */
const aimed = (m, owner, s, id) => ({ id: id || 900, owner, unit: G.unitOf(m, owner), x: s.x - G.BULLET_SPEED / 2, y: s.y, vx: G.BULLET_SPEED, vy: 0, age: 0, life: 5, dead: false });

part('teams', () => {
  {
    const m = game('ships', { teams: true, players: [0, 1, 2, 3].map(k => ({ id: k, team: k % 2 })) });
    toPlay(m);
    const still = () => m.ships.forEach((s, k) => { s.safe = 0; s.beat = 1e9; if (s.alive) put(m, k, 20 + 40 * k, 30 + 12 * k, 0, 0); });
    still();
    m.bullets = [aimed(m, 2, m.ships[0])];
    steps(m, 90);
    check('teams: a sphere of one\'s own team passes', [m.teamsOn, m.ships[0].alive, m.bullets.length], [true, true, 1]);
    m.bullets = [{ id: 1, owner: 0, unit: 0, x: 70, y: 80, vx: 8, vy: 0, age: 0, life: 5, dead: false }, { id: 2, owner: 2, unit: 0, x: 76, y: 80, vx: -8, vy: 0, age: 0, life: 5, dead: false }];
    steps(m, 30);
    check('teams: spheres of one team do not destroy each other', m.bullets.length, 2);
    still();
    m.bullets = [aimed(m, 1, m.ships[0])];
    steps(m, 90);
    check('teams: the other team\'s destroys, and counts', [m.ships[0].alive, m.ships[1].kills, m.phase], [false, 1, 'play']);
    still();
    m.bullets = [aimed(m, 1, m.ships[2])];
    steps(m, 90 + Math.round(G.SETTLE / G.STEP));
    check('teams: the round goes to the team that still flies, with both its ships', [m.phase, m.winTeam, m.winner, m.teams.map(t => t.score), m.ships.filter(s => s.alive).length], ['roundEnd', 1, -1, [0, 1], 2]);

    const d = game('ships', { teams: true, players: [0, 1, 2, 3].map(k => ({ id: k, team: k % 2 })) });
    toPlay(d);
    d.ships.forEach(s => { s.alive = false; });
    G.step(d);
    check('teams: no one left on either side: no one\'s round', [d.phase, d.winTeam, d.teams.map(t => t.score)], ['roundEnd', -1, [0, 0]]);
    check('the last ship is each for themselves unless teams are asked for', game('ships').teamsOn, false);

    let ended = 0, hard = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const t = game('ships', { teams: true, seed, target: 2, players: ['hard', 'easy', 'hard', 'easy'].map((b, k) => ({ id: k, bot: b, team: (k + seed) % 2 })) });
      let n = 0;
      while (t.phase !== 'matchEnd' && n < 120 * 60 * 10) { for (let i = 0; i < 4; i++) G.botPlay(t, i); G.step(t); t.events.length = 0; n++; }
      if (t.phase === 'matchEnd') ended++;
      if (t.champTeam === seed % 2) hard++;
    }
    check(`teams of computers: every match ends, and the two hard ones win most (${hard} of 10)`, [ended, hard >= 8], [10, true]);

    // a computer circling with a mate near it on the right and a rival on the
    // left: where it sets off to, 24 times at each level
    const setOff = (teams) => {
      const to = { mate: 0, rival: 0 };
      for (const bot of G.LEVELS) for (let seed = 1; seed <= 24; seed++) {
        const t = game('ships', { teams, seed, players: [{ id: 0, bot, team: 0 }, { id: 1, team: 0 }, { id: 2, team: 1 }] });
        toPlay(t);
        put(t, 1, 125, 20); put(t, 2, 20, 20);
        t.ships.forEach(s => { s.safe = 1e9; s.beat = 1e9; });
        const s = Object.assign(t.ships[0], { mode: 'orbit', cx: 80, cy: 20, th: seed });
        for (let n = 0; n < 120 * 20 && s.mode === 'orbit'; n++) { G.botPlay(t, 0); G.step(t); }
        const way = Math.abs(Math.atan2(s.vy, s.vx));
        if (s.mode === 'fly' && way < Math.PI / 4) to.mate++;
        if (s.mode === 'fly' && way > 0.75 * Math.PI) to.rival++;
      }
      return to;
    };
    const paired = setOff(true), alone = setOff(false);
    check(`teams of computers: they make for a rival, not for their mate (${paired.rival} and ${paired.mate} of 72; each for themselves ${alone.rival} and ${alone.mate})`, [paired.rival >= 25, paired.mate <= 3, alone.mate >= 15], [true, true, true]);
  }
});

/* ── A shield, for whoever needs one ───────────────────────────────────── */

part('shield', () => {
  {
    const m = game('ships', { players: [{ id: 0, shield: true }, { id: 1 }] });
    toPlay(m);
    check('shield: only the one who has been given it has one', m.ships.map(s => s.shield), [true, false]);
    const ready = () => { put(m, 0, 60, 30, 0, 0); put(m, 1, 130, 80, 0, 0); m.ships.forEach(s => { s.safe = 0; s.beat = 1e9; }); m.bullets = [aimed(m, 1, m.ships[0])]; m.events.length = 0; };
    ready();
    let safe = 0;
    for (let k = 0; k < 90; k++) { G.step(m); if (m.events.some(e => e.type === 'shield') && !safe) safe = m.ships[0].safe; }
    check('shield: it takes the first hit', [m.ships[0].alive, m.ships[0].shield, m.events.filter(e => e.type === 'shield').map(e => [e.i, e.by]), m.ships[1].kills, m.bullets.length], [true, false, [[0, 1]], 0, 0]);
    check('... and the ship cannot be hit for a moment after', near(safe, G.SHIELD_SAFE, 0.02), true);
    ready();
    steps(m, 90);
    check('shield: the next hit destroys the ship', [m.ships[0].alive, m.ships[1].kills], [false, 1]);
    while (m.phase !== 'countdown') G.step(m);
    check('shield: there is a new one each round', [m.round, m.ships.map(s => s.shield)], [2, [true, false]]);
    check('shield: none in the games no one is shot down in', ['ball', 'paint', 'tag', 'collect', 'king', 'coop', 'race'].map(g => game(g, { players: [{ id: 0, shield: true }, { id: 1 }] }).ships[0].shield),
      [false, false, false, false, false, false, false]);

    const t = game('trails', { players: [{ id: 0 }, { id: 1, shield: true }] });
    toPlay(t);
    t.ships.forEach(s => { s.safe = 0; });
    put(t, 0, 30, 30, G.FLY_SPEED, 0);
    put(t, 1, 140, 80, 0, 0);
    steps(t, 120);
    put(t, 1, 45, 25, 0, G.FLY_SPEED);
    t.events.length = 0;
    steps(t, 40);
    check('shield: in light trails it carries the ship through a trail', [t.ships[1].alive, t.ships[1].shield, t.ships[1].y > 32, t.events.filter(e => e.type === 'shield').length], [true, false, true, 1]);
  }
});

/* ── Extras on the last ship's floor ───────────────────────────────────── */

part('extras', () => {
  {
    const plain = game('ships');
    toPlay(plain);
    plain.ships.forEach(s => { s.safe = 1e9; });
    steps(plain, 120 * 20);
    check('extras: none unless asked for', [plain.extrasOn, plain.extras.length], [false, 0]);
    const waiting = game('ships', { extras: true, practice: true });
    let there = 0;
    for (let k = 0; k < 120 * 12; k++) { G.step(waiting); there = Math.max(there, waiting.extras.length); }
    check('... and none in the waiting room', there, 0);

    // both ships parked in a corner, out of the way of what comes up
    const parked = (o) => { const m = game('ships', Object.assign({ extras: true }, o || {})); toPlay(m); m.ships.forEach((s, k) => { put(m, k, 5 + 6 * k, 5, 0, 0); s.safe = 1e9; s.beat = 1e9; }); return m; };
    const m = parked();
    let first = -1, most = 0, longest = 0, near2 = Infinity;
    const seen = new Set(), came = [];
    for (let k = 1; k <= 120 * 39; k++) {
      G.step(m);
      for (const q of m.extras) {
        if (!seen.has(q)) { seen.add(q); came.push(k * G.STEP); if (first < 0) first = k * G.STEP; m.ships.forEach(s => { near2 = Math.min(near2, Math.hypot(s.x - q.x, s.y - q.y)); }); }
        longest = Math.max(longest, q.age);
      }
      most = Math.max(most, m.extras.length);
    }
    check('extras: the first after four seconds', near(first, 4, 0.02), true);
    check('... then one every six', came.slice(1).every((t, k) => near(t - came[k], 6, 0.02)), true);
    check('... two on the floor at the most, each for nine seconds', [most, near(longest, 9, 0.02)], [2, true]);
    check('... and well away from the ships', near2 > 30, true);
    const kinds = new Set();
    for (let seed = 1; seed < 9; seed++) { const k = parked({ seed }); for (let n = 0; n < 120 * 38; n++) { G.step(k); k.extras.forEach(q => kinds.add(q.kind)); } }
    check('extras: a shield, three at a time, and a sweep', [...kinds].sort(), ['shield', 'sweep', 'triple']);

    // a ship flown through one of each
    const lay = (k, kind, x, y) => { k.extras = [{ kind, x, y, age: 0, gone: false }]; k.extraWait = 1e9; k.events.length = 0; };
    const s1 = parked();
    lay(s1, 'shield', 60, 50);
    put(s1, 0, 50, 50, G.FLY_SPEED, 0);
    steps(s1, 60);
    check('extras: a ship that flies through a shield has it', [s1.ships[0].shield, s1.ships[1].shield, s1.extras.length, s1.events.filter(e => e.type === 'extra').map(e => [e.i, e.kind])], [true, false, 0, [[0, 'shield']]]);

    // one of two ships that come at the same time, and never one that is gone
    const s2 = parked();
    lay(s2, 'shield', 60, 50);
    put(s2, 0, 60, 50, 0, 0); put(s2, 1, 60, 50, 0, 0);
    s2.ships[0].alive = false;
    G.step(s2);
    const gone = s2.ships.map(s => s.shield);
    s2.ships[0].alive = true; s2.ships[1].shield = false;
    lay(s2, 'shield', 60, 50);
    G.step(s2);
    check('... not one that is destroyed, and one ship only', [gone, s2.ships.map(s => s.shield).sort()], [[false, true], [false, true]]);

    const s3 = parked();
    lay(s3, 'triple', 60, 50);
    put(s3, 0, 50, 50, G.FLY_SPEED, 0);
    steps(s3, 60);
    G.tap(s3, 0);
    const thrown = () => { const n = s3.nextId; s3.ships[0].beat = 0; G.step(s3); const out = s3.bullets.filter(b => b.id >= n); s3.ships[0].beat = 1e9; return out; };
    const three = thrown().map(b => Math.atan2(b.vy, b.vx));
    const turned = (a, b) => Math.round(1e6 * Math.atan2(Math.sin(a - b), Math.cos(a - b))) / 1e6;
    check('extras: then three spheres at a time, side by side', three.map(a => turned(a, three[0])).sort((a, b) => a - b), [-0.3, 0, 0.3]);
    steps(s3, Math.round(G.TRIPLE_TIME / G.STEP));
    if (s3.ships[0].mode === 'fly') G.tap(s3, 0);
    check('... for six seconds', thrown().length, 1);

    const s4 = parked({ teams: true, players: [{ id: 0, team: 0 }, { id: 1, team: 1 }, { id: 2, team: 0 }] });
    put(s4, 2, 150, 95, 0, 0);
    lay(s4, 'sweep', 60, 50);
    put(s4, 0, 50, 50, G.FLY_SPEED, 0);
    const at = (id, owner, x, y) => ({ id, owner, unit: G.unitOf(s4, owner), x, y, vx: 0, vy: 0, age: 0, life: 99, dead: false });
    s4.bullets = [at(1, 1, 80, 50), at(2, 1, 60, 85), at(3, 1, 120, 50), at(4, 0, 75, 65), at(5, 2, 75, 35)];
    steps(s4, 60);
    check('extras: a sweep clears the others\' spheres round about, not the far ones, one\'s own or one\'s team\'s', s4.bullets.map(b => b.id), [3, 4, 5]);

    // the walls closing in push it along
    const w = parked();
    lay(w, 'shield', 6, 94);
    w.roundTime = G.SHRINK_AT + G.SHRINK_TIME * 0.6;
    w.extras[0].age = -5;
    G.step(w);
    const W = w.walls, q = w.extras[0];
    check('extras: they keep inside the walls as these close in', [W.x0 > 10, q.x > W.x0 + G.EXTRA_R && q.x < W.x1 - G.EXTRA_R, q.y > W.y0 + G.EXTRA_R && q.y < W.y1 - G.EXTRA_R], [true, true, true]);

    // the next round starts with a bare floor
    w.phase = 'roundEnd'; w.t = G.ROUND_END;
    G.step(w);
    check('extras: gone when the next round starts', [w.round, w.extras.length, w.ships.map(s => s.triple)], [2, 0, [0, 0]]);

    const mixed = game('mix', { extras: true, target: 99, seed: 3 });
    const where = {};
    for (let k = 0; k < 7; k++) {
      toPlay(mixed);
      mixed.ships.forEach(s => { s.safe = 1e9; });
      let some = 0;
      for (let n = 0; n < 120 * 6 && mixed.phase === 'play'; n++) { G.step(mixed); some = Math.max(some, mixed.extras.length); }
      where[mixed.mode] = some;
      mixed.phase = 'roundEnd'; mixed.t = G.ROUND_END;
      G.step(mixed);
    }
    check('extras in mixed: in its last ship rounds only', G.MIXED.map(k => [k, where[k]]), [['ships', 1], ['paint', 0], ['tag', 0], ['collect', 0], ['king', 0], ['trails', 0], ['race', 0]]);

    // computers go for them (by chance alone hard ones would take one in ten);
    // the same seed plays the same match
    const play = (seed, buttons) => {
      const k = game('ships', { extras: true, seed, buttons, target: 2, players: ['hard', 'hard', 'hard'].map((b, i) => ({ id: i, bot: b })) });
      let n = 0, up = 0, had = 0;
      const known = new Set(), trace = [];
      while (k.phase !== 'matchEnd' && n < 120 * 60 * 10) {
        for (let i = 0; i < 3; i++) if (G.botPlay(k, i)) trace.push(n * 10 + i);
        G.step(k); n++;
        for (const x of k.extras) if (!known.has(x)) { known.add(x); up++; }
        for (const e of k.events) if (e.type === 'extra') had++;
        k.events.length = 0;
      }
      return { ended: k.phase === 'matchEnd', up, had, trace: trace.join() };
    };
    const runs = [21, 22, 23, 24].map(seed => play(seed, seed % 2 + 1));
    const up = runs.reduce((a, r) => a + r.up, 0), had = runs.reduce((a, r) => a + r.had, 0);
    check(`extras: computers fly for them (${had} of ${up} taken)`, [runs.every(r => r.ended), up > 40, had > 0.25 * up], [true, true, true]);
    check('... and the same seed plays the same match', play(21, 2).trace === runs[0].trace, true);
  }
});

/* ── The last seconds ──────────────────────────────────────────────────── */

part('seconds', () => {
  {
    const m = game('paint');
    toPlay(m);
    m.roundTime = G.PAINT_TIME - 7;
    m.events.length = 0;
    const heard = [];
    for (let k = 0; k < 120 * 8; k++) { G.step(m); for (const e of m.events) if (e.type === 'tick') heard.push([e.n, Math.round(G.PAINT_TIME - m.roundTime)]); m.events.length = 0; }
    check('paint: the last five seconds are counted, each once', heard, [[5, 5], [4, 4], [3, 3], [2, 2], [1, 1]]);
    const t = game('tag', { players: [{ id: 0 }, { id: 1 }, { id: 2 }] });
    toPlay(t);
    t.ships.forEach((s, k) => put(t, k, 20 + 50 * k, 20 + 30 * k, 0, 0));
    const ticks = [];
    for (let k = 0; k < 120 * 25; k++) { G.step(t); for (const e of t.events) if (e.type === 'tick') ticks.push(e.n); t.events.length = 0; }
    check('tag: the last three seconds of each fuse are counted: two fuses, with three players', [ticks, t.phase], [[3, 2, 1, 3, 2, 1], 'roundEnd']);
  }
});

run(__filename, [['computers'], ['buttons'], ['games']]);
