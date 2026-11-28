/* ==========================================================================
   TANGENT - THE GAME ITSELF

   The rules of tangent.html apart from the page, so that they can be run in
   Node (resources/tests/tangent):

     createMatch    the players, the arena, the game and the points to play to;
     tap            a player's one button;
     step           1/120 s of play: ships, spheres, balls, walls, hits,
                    goals, rounds;
     botTap         whether a computer player taps at this step.

   Every player flies a ship that circles. While it circles it throws a
   sphere of its colour straight out from the circle's centre at a steady
   beat, so it sprays a spiral. A tap sends the ship off the circle along
   the tangent, straight on and faster; the next tap puts it on a new circle,
   turning the same way as before. A sphere of another colour destroys a
   ship, and two spheres of different colours destroy each other, so a
   ship's own spray is also its shield. Ships and spheres bounce off the
   walls, and a ship that meets a wall or another ship is knocked off its
   circle. The last ship left wins the round. As a round goes on the beat
   quickens, and after a while the walls close in, so every round ends.

   Football (mode 'ball') has two teams, no spheres, and no one is hurt.
   One to three balls roll on the pitch and slow down by themselves; a ship
   that meets a ball sends it off, circling or flying, as a moving wall
   would. The two short walls have a goal each, team 0's at the low end and
   team 1's at the high end. A ball over a goal line is the other team's
   point and comes back to the middle a moment later; the first team to the
   points chosen wins the match.

   Units: the arena's short side is 100; time is in seconds. One step is
   1/120 s, and a match plays out the same for the same seed and the same
   taps at the same steps. The screen's y axis points down, so a positive
   angle turns clockwise as drawn.
   ========================================================================== */

const TG_GAME = (() => {
  'use strict';

  const STEP = 1 / 120;
  const SHORT = 100;           // the arena's short side
  const SHIP_R = 2.4;
  const BULLET_R = 1.3;
  const ORBIT_R = 8;
  const OMEGA = 2.7;           // radians a second on a circle
  const SPIN = 1;              // every ship turns clockwise
  const ORBIT_SPEED = ORBIT_R * OMEGA;
  const FLY_SPEED = ORBIT_SPEED * 1.45;
  const BULLET_SPEED = 16;
  const BULLET_LIFE = 10;
  const BEAT_START = 0.4;      // seconds between spheres as a round starts
  const BEAT_END = 0.15;       // ... and at its quickest
  const BEAT_RAMP = 60;        // seconds from the one to the other
  const SHRINK_AT = 40;        // seconds into a round when the walls start to close
  const SHRINK_TIME = 40;      // seconds they take
  const SHRINK_TO = 0.32;      // the share of each side that is left
  const COUNTDOWN = 3;
  const SAFE = 1.2;            // seconds after the start a ship cannot be hit
  const SETTLE = 0.5;          // seconds the last ship must last to win
  const ROUND_END = 2.5;       // seconds between a round's end and the next
  const MAX_ROUND = 150;       // a round still open by then is a draw
  const MAX_PLAYERS = 8;
  const MAX_BULLETS = 900;
  const CELL = 6;              // the grid that finds spheres near each other
  const MIN_ASPECT = 1 / 2.4;
  const MAX_ASPECT = 2.4;

  // football
  const BALL_R = 3.4;
  const BALL_DRAG = 0.35;      // a ball's speed falls as e^(-0.35 t)
  const BALL_BOUNCE = 0.85;    // what a wall or a post gives back
  const BALL_KICK = 0.85;      // what a ship gives back
  const BALL_MIN_KICK = 9;     // a touch always sends a ball off at least this fast
  const BALL_MAX = 58;
  const GOAL_HALF = 22;        // half a goal's width
  const POST_R = 0.9;
  const RESPAWN = 1.4;         // seconds before a scored ball is back in the middle
  const MAX_BALLS = 3;

  /* How the computer players play. They look ahead `horizon` seconds every
     `think` seconds or so, tap `react` seconds after deciding, sometimes do
     not look at all (`miss`), and leave a safe circle `roam` times a second
     on average to find a better place. */
  const BOTS = {
    easy:   { think: 0.28, react: 0.34, horizon: 0.6,  miss: 0.35, roam: 0.35, flyMin: 0.6 },
    normal: { think: 0.16, react: 0.2,  horizon: 0.9,  miss: 0.12, roam: 0.6,  flyMin: 0.45 },
    hard:   { think: 0.09, react: 0.1,  horizon: 1.15, miss: 0.03, roam: 0.8,  flyMin: 0.35 },
  };
  const LEVELS = Object.keys(BOTS);

  const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
  const finite = (x) => typeof x === 'number' && Number.isFinite(x);

  /* mulberry32: small, quick and the same everywhere. */
  function rng32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* x folded back into [lo, hi] the way a bouncing thing goes. */
  function fold(x, lo, hi) {
    const L = hi - lo;
    if (!(L > 0)) return lo;
    let y = (x - lo) % (2 * L);
    if (y < 0) y += 2 * L;
    return lo + (y > L ? 2 * L - y : y);
  }

  /* The arena for a screen of this shape: the short side is always 100. */
  function worldSize(aspect) {
    const a = clamp(finite(aspect) && aspect > 0 ? aspect : 1.6, MIN_ASPECT, MAX_ASPECT);
    return a >= 1 ? { w: SHORT * a, h: SHORT } : { w: SHORT, h: SHORT / a };
  }

  /* The circle a ship at (x, y) going (vx, vy) is put on by a tap: the
     centre lies ORBIT_R to the ship's right, so the ship turns clockwise. */
  function centreFor(x, y, vx, vy) {
    const sp = Math.hypot(vx, vy) || 1;
    const ux = SPIN * (vy / sp), uy = SPIN * (-vx / sp);   // from the centre out to the ship
    return { x: x - ORBIT_R * ux, y: y - ORBIT_R * uy, th: Math.atan2(uy, ux) };
  }

  /* Where a circling ship is, and how fast it goes, from its angle. */
  function place(s) {
    const c = Math.cos(s.th), n = Math.sin(s.th);
    s.x = s.cx + ORBIT_R * c;
    s.y = s.cy + ORBIT_R * n;
    s.vx = -SPIN * ORBIT_SPEED * n;
    s.vy = SPIN * ORBIT_SPEED * c;
  }

  function setSpeed(s, v) {
    const sp = Math.hypot(s.vx, s.vy);
    if (sp > 1e-9) { s.vx *= v / sp; s.vy *= v / sp; } else { s.vx = v; s.vy = 0; }
  }

  function beatNow(m) {
    const f = Math.min(1, m.roundTime / BEAT_RAMP);
    return BEAT_START + (BEAT_END - BEAT_START) * f;
  }

  /* ── Setting up ──────────────────────────────────────────────────────── */

  /*
    opts: {
      aspect,                  the arena's width over its height
      mode,                    'ships' (the last ship left) or 'ball' (football)
      balls,                   football: how many balls, 1 to 3
      players: [{ id, bot, start, team }],
                               bot: null or 'easy' | 'normal' | 'hard';
                               start: where the player sits, { x, y } as
                               shares of the arena (a touch screen's seat), or
                               none to be spread round the arena;
                               team: football's 0 or 1 (by turns if not given)
      target,                  rounds (football: goals) to win the match
      seed,
      practice,                no spheres, no hits, no rounds: the waiting room
      clash,                   false: spheres of different colours pass
                               through each other rather than destroy each
                               other (true unless given)
    }
  */
  function createMatch(opts) {
    const o = opts || {};
    const size = worldSize(o.aspect);
    const seed = finite(o.seed) ? o.seed >>> 0 : (Date.now() >>> 0);
    const players = (Array.isArray(o.players) ? o.players : []).slice(0, MAX_PLAYERS).map((p, i) => cleanPlayer(p, i));
    const cols = Math.max(1, Math.ceil(size.w / CELL)), rows = Math.max(1, Math.ceil(size.h / CELL));
    const m = {
      w: size.w, h: size.h,
      players,
      target: clamp(Math.round(finite(o.target) ? o.target : 5), 1, 99),
      practice: !!o.practice,
      clash: o.clash !== false,
      mode: o.mode === 'ball' ? 'ball' : 'ships',
      ballCount: clamp(Math.round(finite(o.balls) ? o.balls : 1), 1, MAX_BALLS),
      axis: size.w >= size.h ? 'x' : 'y',   // football: the goals are at the ends of this axis
      teams: [{ score: 0 }, { score: 0 }], balls: [], winTeam: -1, champTeam: -1,
      seed, rng: rng32(seed),
      round: 0, phase: 'countdown', t: 0, roundTime: 0, clock: 0, count: 0, settle: -1,
      walls: { x0: 0, y0: 0, x1: size.w, y1: size.h }, closing: false,
      ships: [], bullets: [], nextId: 1,
      winner: -1, champion: -1,
      events: [],
      grid: { cols, rows, head: new Int32Array(cols * rows), next: new Int32Array(MAX_BULLETS) },
    };
    startRound(m);
    return m;
  }

  function cleanPlayer(p, i) {
    const q = p || {};
    const start = q.start && finite(q.start.x) && finite(q.start.y)
      ? { x: clamp(q.start.x, 0, 1), y: clamp(q.start.y, 0, 1) } : null;
    return {
      id: q.id != null ? q.id : i, bot: q.bot ? (BOTS[q.bot] ? q.bot : 'normal') : null, start, score: 0,
      team: q.team === 0 || q.team === 1 ? q.team : i % 2,
    };
  }

  /* Where each ship's first circle is: near its player's seat, or evenly
     round the arena, then pushed apart until no two circles touch. */
  function startCentres(m) {
    const margin = ORBIT_R + SHIP_R + 5;
    const out = m.players.map(p => (p.start ? { x: p.start.x * m.w, y: p.start.y * m.h } : null));
    const free = [];
    out.forEach((c, i) => { if (!c) free.push(i); });
    const rx = m.w / 2 - margin - 4, ry = m.h / 2 - margin - 4;
    free.forEach((i, k) => {
      const a = Math.PI + (2 * Math.PI * k) / free.length;
      out[i] = { x: m.w / 2 + Math.cos(a) * rx, y: m.h / 2 + Math.sin(a) * ry };
    });
    return apart(m, out);
  }

  /* Football's kick-off: each team in its own half, spread across the
     pitch, players with a seat in the order the seats come along its side. */
  function kickoffCentres(m) {
    const out = new Array(m.players.length);
    const ax = m.axis === 'x', long = ax ? m.w : m.h, cross = ax ? m.h : m.w;
    for (const team of [0, 1]) {
      const ids = [];
      m.players.forEach((p, i) => { if (p.team === team) ids.push(i); });
      const across = (i) => { const st = m.players[i].start; return st ? (ax ? st.y : st.x) : (i + 0.5) / m.players.length; };
      ids.sort((a, b) => across(a) - across(b) || a - b);
      ids.forEach((i, k) => {
        const depth = ids.length > 2 && k % 2 ? 0.34 : 0.2;   // staggered when there are three or four
        const along = team === 0 ? long * depth : long * (1 - depth);
        const at = (cross * (k + 1)) / (ids.length + 1);
        out[i] = ax ? { x: along, y: at } : { x: at, y: along };
      });
    }
    return apart(m, out);
  }

  /* Circles pushed apart until no two touch, all inside the arena. */
  function apart(m, out) {
    const margin = ORBIT_R + SHIP_R + 5;
    const n = out.length;
    const gap = 2 * (ORBIT_R + SHIP_R) + 4;
    const pin = () => out.forEach(c => { c.x = clamp(c.x, margin, m.w - margin); c.y = clamp(c.y, margin, m.h - margin); });
    pin();
    for (let it = 0; it < 80; it++) {
      let moved = false;
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          let dx = out[j].x - out[i].x, dy = out[j].y - out[i].y;
          let d = Math.hypot(dx, dy);
          if (d >= gap) continue;
          if (d < 1e-6) { const a = 2.399963 * (i + 1) + j; dx = Math.cos(a); dy = Math.sin(a); d = 0; } else { dx /= d; dy /= d; }
          const push = (gap - d) / 2 + 0.01;
          out[i].x -= dx * push; out[i].y -= dy * push;
          out[j].x += dx * push; out[j].y += dy * push;
          moved = true;
        }
      }
      pin();
      if (!moved) break;
    }
    return out;
  }

  function newShip(m, i, c) {
    const s = {
      i, alive: true, mode: 'orbit', cx: c.x, cy: c.y, th: m.rng() * Math.PI * 2,
      x: 0, y: 0, vx: 0, vy: 0,
      beat: BEAT_START * (0.5 + 0.5 * m.rng()), safe: SAFE, since: m.clock,
      taps: 0, kills: 0, mind: null,
    };
    place(s);
    return s;
  }

  function startRound(m) {
    m.round += 1;
    m.phase = m.practice ? 'play' : 'countdown';
    m.t = 0; m.roundTime = 0; m.count = 0; m.settle = -1; m.winner = -1;
    m.walls = { x0: 0, y0: 0, x1: m.w, y1: m.h };
    m.closing = false;
    m.bullets = [];
    const centres = m.mode === 'ball' ? kickoffCentres(m) : startCentres(m);
    m.ships = m.players.map((p, i) => newShip(m, i, centres[i]));
    m.balls = [];
    if (m.mode === 'ball') for (let k = 0; k < m.ballCount; k++) m.balls.push(newBall(m, k));
    push(m, { type: 'round', round: m.round });
  }

  /* Where ball k waits: the middle, several balls side by side across it. */
  function ballHome(m, k) {
    const off = (k - (m.ballCount - 1) / 2) * 16;
    return m.axis === 'x' ? { x: m.w / 2, y: m.h / 2 + off } : { x: m.w / 2 + off, y: m.h / 2 };
  }

  function newBall(m, k) {
    const h = ballHome(m, k);
    return { k, x: h.x, y: h.y, vx: 0, vy: 0, live: true, gone: 0, last: -1, roll: 0 };
  }

  /* The middle of the goal a team defends. */
  function goalCentre(m, team) {
    return m.axis === 'x' ? { x: team ? m.w : 0, y: m.h / 2 } : { x: m.w / 2, y: team ? m.h : 0 };
  }

  /* The waiting room has players come and go while the others fly on. */
  function addPlayer(m, p) {
    if (m.players.length >= MAX_PLAYERS) return -1;
    const i = m.players.length;
    m.players.push(cleanPlayer(p, i));
    const c = startCentres(m)[i];
    m.ships.push(newShip(m, i, c));
    return i;
  }

  function removePlayer(m, i) {
    if (i < 0 || i >= m.players.length) return false;
    m.players.splice(i, 1);
    m.ships.splice(i, 1);
    m.ships.forEach((s, k) => { s.i = k; });
    m.bullets = m.bullets.filter(b => b.owner !== i);
    m.bullets.forEach(b => { if (b.owner > i) b.owner -= 1; });
    return true;
  }

  function push(m, e) {
    m.events.push(e);
    if (m.events.length > 2000) m.events.splice(0, m.events.length - 1000);
  }

  /* ── The one button ──────────────────────────────────────────────────── */

  function tap(m, i) {
    const s = m.ships[i];
    if (!s || !s.alive || m.phase === 'countdown') return false;
    if (s.mode === 'orbit') {
      // off the circle along the tangent, and faster
      setSpeed(s, FLY_SPEED);
      s.mode = 'fly';
      push(m, { type: 'launch', i, x: s.x, y: s.y });
    } else {
      const c = centreFor(s.x, s.y, s.vx, s.vy);
      s.cx = c.x; s.cy = c.y; s.th = c.th;
      s.mode = 'orbit';
      place(s);
      push(m, { type: 'latch', i, x: s.x, y: s.y });
    }
    s.since = m.clock;
    s.taps += 1;
    return true;
  }

  /* ── One step ────────────────────────────────────────────────────────── */

  function step(m) {
    const dt = STEP;
    m.clock += dt;
    m.t += dt;

    if (m.phase === 'countdown') {
      // the ships circle where they start; nothing is thrown and nothing hits
      for (const s of m.ships) { s.th += SPIN * OMEGA * dt; place(s); }
      const left = COUNTDOWN - m.t;
      const n = Math.ceil(left - 1e-9);
      if (n > 0 && n !== m.count) { m.count = n; push(m, { type: 'count', n }); }
      if (left <= 1e-9) { m.phase = 'play'; m.t = 0; m.count = 0; push(m, { type: 'go' }); }
      return;
    }

    // after the round is decided, the ships and spheres play on, without hits
    const live = m.phase === 'play' && !m.practice;
    const ball = m.mode === 'ball';
    if (live) { m.roundTime += dt; if (!ball) closeWalls(m); }

    for (const s of m.ships) {
      if (!s.alive) continue;
      if (live && s.safe > 0) s.safe -= dt;
      if (s.mode === 'orbit') { s.th += SPIN * OMEGA * dt; place(s); }
      else { s.x += s.vx * dt; s.y += s.vy * dt; }
      if (bounceShip(m, s)) push(m, { type: 'wall', i: s.i, x: s.x, y: s.y });
      if (live && !ball) {
        s.beat -= dt;
        if (s.beat <= 0) {
          if (s.mode === 'orbit') { fire(m, s); s.beat += beatNow(m); }
          else s.beat = 0;   // ready to throw the moment it circles again
        }
      }
    }
    bumpShips(m);
    if (ball) moveBalls(m, dt);
    else {
      moveBullets(m, dt);
      if (!m.practice) {
        fillGrid(m);
        if (live) hits(m);
        if (m.bullets.some(b => b.dead)) m.bullets = m.bullets.filter(b => !b.dead);
      }
      if (live) checkRound(m);
    }
    if (m.phase === 'roundEnd' && m.t >= ROUND_END) {
      if (m.champion >= 0 || m.champTeam >= 0) { m.phase = 'matchEnd'; m.t = 0; push(m, { type: 'match', i: m.champion, team: m.champTeam }); }
      else startRound(m);
    }
  }

  /* ── Football ────────────────────────────────────────────────────────── */

  function moveBalls(m, dt) {
    const drag = Math.exp(-BALL_DRAG * dt);
    for (const b of m.balls) {
      if (!b.live) {
        // back in the middle after a while, while the match is being played
        if (m.phase === 'play') {
          b.gone -= dt;
          if (b.gone <= 0) {
            const h = ballHome(m, b.k);
            b.x = h.x; b.y = h.y; b.vx = 0; b.vy = 0; b.live = true; b.last = -1;
            push(m, { type: 'respawn', x: h.x, y: h.y });
          }
        }
        continue;
      }
      b.vx *= drag; b.vy *= drag;
      const sp = Math.hypot(b.vx, b.vy);
      if (sp < 0.25) { b.vx = 0; b.vy = 0; }
      b.x += b.vx * dt; b.y += b.vy * dt;
      b.roll += (sp * dt) / BALL_R;
    }
    kickBalls(m);
    knockBalls(m);
    for (const b of m.balls) if (b.live) ballWalls(m, b);
  }

  /* A ship meets a ball as a moving wall would: the ball is pushed out and
     sent off, and a touch always sends it at least BALL_MIN_KICK fast. The
     ship goes on as it went. */
  function kickBalls(m) {
    const R = SHIP_R + BALL_R;
    for (const s of m.ships) {
      if (!s.alive) continue;
      for (const b of m.balls) {
        if (!b.live) continue;
        let dx = b.x - s.x, dy = b.y - s.y;
        const d = Math.hypot(dx, dy);
        if (d >= R) continue;
        if (d < 1e-9) { const v = Math.hypot(s.vx, s.vy) || 1; dx = s.vx / v; dy = s.vy / v; } else { dx /= d; dy /= d; }
        b.x = s.x + dx * R; b.y = s.y + dy * R;
        const vn = (b.vx - s.vx) * dx + (b.vy - s.vy) * dy;
        const hit = vn < 0;
        if (hit) { b.vx -= (1 + BALL_KICK) * vn * dx; b.vy -= (1 + BALL_KICK) * vn * dy; }
        const out = b.vx * dx + b.vy * dy;
        if (out < BALL_MIN_KICK) { b.vx += (BALL_MIN_KICK - out) * dx; b.vy += (BALL_MIN_KICK - out) * dy; }
        const sp = Math.hypot(b.vx, b.vy);
        if (sp > BALL_MAX) { b.vx *= BALL_MAX / sp; b.vy *= BALL_MAX / sp; }
        b.last = s.i;
        if (hit) push(m, { type: 'kick', i: s.i, x: b.x, y: b.y, speed: Math.min(sp, BALL_MAX) });
      }
    }
  }

  /* Balls knock each other as billiard balls do. */
  function knockBalls(m) {
    const bs = m.balls, R = 2 * BALL_R;
    for (let a = 0; a < bs.length; a++) {
      const A = bs[a];
      if (!A.live) continue;
      for (let c = a + 1; c < bs.length; c++) {
        const B = bs[c];
        if (!B.live) continue;
        let dx = B.x - A.x, dy = B.y - A.y;
        const d = Math.hypot(dx, dy);
        if (d >= R) continue;
        if (d < 1e-9) { dx = 1; dy = 0; } else { dx /= d; dy /= d; }
        const over = (R - d) / 2;
        A.x -= dx * over; A.y -= dy * over;
        B.x += dx * over; B.y += dy * over;
        const va = A.vx * dx + A.vy * dy, vb = B.vx * dx + B.vy * dy;
        if (va - vb > 0) {
          const j = ((1 + 0.9) / 2) * (va - vb);
          A.vx -= j * dx; A.vy -= j * dy;
          B.vx += j * dx; B.vy += j * dy;
          push(m, { type: 'clack', x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 });
        }
      }
    }
  }

  /* A ball off the walls and the posts. Through a goal's mouth it scores,
     while the match is being played; once it is decided, the mouths are
     walls too. Worked along the pitch (u) and across it (v). */
  function ballWalls(m, b) {
    const r = BALL_R, ax = m.axis === 'x';
    let u = ax ? b.x : b.y, v = ax ? b.y : b.x, vu = ax ? b.vx : b.vy, vv = ax ? b.vy : b.vx;
    const L = ax ? m.w : m.h, C = ax ? m.h : m.w, mid = C / 2;
    let post = false;
    if (v < r) { v = r; if (vv < 0) vv = -vv * BALL_BOUNCE; } else if (v > C - r) { v = C - r; if (vv > 0) vv = -vv * BALL_BOUNCE; }
    for (const pu of [0, L]) {
      for (const pv of [mid - GOAL_HALF, mid + GOAL_HALF]) {
        let du = u - pu, dv = v - pv;
        const d = Math.hypot(du, dv), R = r + POST_R;
        if (d >= R || d < 1e-9) continue;
        du /= d; dv /= d;
        u = pu + du * R; v = pv + dv * R;
        const vn = vu * du + vv * dv;
        if (vn < 0) { vu -= (1 + BALL_BOUNCE) * vn * du; vv -= (1 + BALL_BOUNCE) * vn * dv; post = true; }
      }
    }
    const mouth = Math.abs(v - mid) < GOAL_HALF && m.phase === 'play';
    let scored = -1;
    if (u < r) {
      if (mouth) { if (u < 0) scored = 0; } else { u = r; if (vu < 0) vu = -vu * BALL_BOUNCE; }
    } else if (u > L - r) {
      if (mouth) { if (u > L) scored = 1; } else { u = L - r; if (vu > 0) vu = -vu * BALL_BOUNCE; }
    }
    if (ax) { b.x = u; b.y = v; b.vx = vu; b.vy = vv; } else { b.x = v; b.y = u; b.vx = vv; b.vy = vu; }
    if (post) push(m, { type: 'post', x: b.x, y: b.y });
    if (scored >= 0) goal(m, b, scored);
  }

  /* A ball in the goal at end e (0 low, 1 high): the point is the team's
     that attacks that goal. */
  function goal(m, b, e) {
    const team = 1 - e;
    b.live = false; b.gone = RESPAWN; b.vx = 0; b.vy = 0;
    push(m, { type: 'goal', team, x: b.x, y: b.y, by: b.last });
    if (m.practice) return;
    m.teams[team].score += 1;
    if (m.teams[team].score >= m.target) {
      m.phase = 'roundEnd'; m.t = 0; m.winTeam = team; m.champTeam = team;
      push(m, { type: 'roundEnd', team });
    }
  }

  function closeWalls(m) {
    const t = m.roundTime - SHRINK_AT;
    if (t <= 0) return;
    if (!m.closing) { m.closing = true; push(m, { type: 'closing' }); }
    const f = Math.min(1, t / SHRINK_TIME);
    const k = 1 - (1 - SHRINK_TO) * f * f * (3 - 2 * f);
    const hw = (m.w * k) / 2, hh = (m.h * k) / 2;
    m.walls = { x0: m.w / 2 - hw, y0: m.h / 2 - hh, x1: m.w / 2 + hw, y1: m.h / 2 + hh };
  }

  /* A ship that meets a wall bounces off it, off its circle if it was on one. */
  function bounceShip(m, s) {
    const W = m.walls, r = SHIP_R;
    let nx = 0, ny = 0;
    if (s.x < W.x0 + r) { s.x = W.x0 + r; nx = 1; } else if (s.x > W.x1 - r) { s.x = W.x1 - r; nx = -1; }
    if (s.y < W.y0 + r) { s.y = W.y0 + r; ny = 1; } else if (s.y > W.y1 - r) { s.y = W.y1 - r; ny = -1; }
    if (!nx && !ny) return false;
    if (s.mode === 'orbit') { s.mode = 'fly'; s.since = m.clock; }
    setSpeed(s, FLY_SPEED);
    if (nx && s.vx * nx < 0) s.vx = -s.vx;
    if (ny && s.vy * ny < 0) s.vy = -s.vy;
    return true;
  }

  /* Ships knock each other off their circles: an even, elastic knock. */
  function bumpShips(m) {
    const ships = m.ships, R = 2 * SHIP_R;
    for (let a = 0; a < ships.length; a++) {
      const A = ships[a];
      if (!A.alive) continue;
      for (let b = a + 1; b < ships.length; b++) {
        const B = ships[b];
        if (!B.alive) continue;
        let dx = B.x - A.x, dy = B.y - A.y;
        const d = Math.hypot(dx, dy);
        if (d >= R) continue;
        if (d < 1e-9) { dx = 1; dy = 0; } else { dx /= d; dy /= d; }
        const over = (R - d) / 2 + 1e-3;
        A.x -= dx * over; A.y -= dy * over;
        B.x += dx * over; B.y += dy * over;
        const va = A.vx * dx + A.vy * dy, vb = B.vx * dx + B.vy * dy;
        if (va - vb > 0) {
          A.vx += (vb - va) * dx; A.vy += (vb - va) * dy;
          B.vx += (va - vb) * dx; B.vy += (va - vb) * dy;
        }
        for (const s of [A, B]) {
          if (s.mode === 'orbit') { s.mode = 'fly'; s.since = m.clock; }
          setSpeed(s, FLY_SPEED);
        }
        push(m, { type: 'bump', i: A.i, j: B.i, x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 });
      }
    }
  }

  function fire(m, s) {
    if (m.bullets.length >= MAX_BULLETS) return;
    const ux = Math.cos(s.th), uy = Math.sin(s.th);
    const off = SHIP_R + BULLET_R + 0.4;
    m.bullets.push({
      id: m.nextId++, owner: s.i,
      x: s.x + ux * off, y: s.y + uy * off,
      vx: ux * BULLET_SPEED, vy: uy * BULLET_SPEED,
      age: 0, life: BULLET_LIFE, dead: false,
    });
  }

  function moveBullets(m, dt) {
    const W = m.walls, r = BULLET_R;
    for (const b of m.bullets) {
      if (b.dead) continue;
      b.age += dt;
      if (b.age >= b.life) { b.dead = true; continue; }
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.x < W.x0 + r) { b.x = W.x0 + r; if (b.vx < 0) b.vx = -b.vx; } else if (b.x > W.x1 - r) { b.x = W.x1 - r; if (b.vx > 0) b.vx = -b.vx; }
      if (b.y < W.y0 + r) { b.y = W.y0 + r; if (b.vy < 0) b.vy = -b.vy; } else if (b.y > W.y1 - r) { b.y = W.y1 - r; if (b.vy > 0) b.vy = -b.vy; }
    }
  }

  /* The spheres go into a grid of CELL-sized squares as they are met; each
     looks first among those already in its own and the eight next squares
     for one of another colour, and if it finds one both are gone. */
  function fillGrid(m) {
    const g = m.grid, bs = m.bullets;
    g.head.fill(-1);
    const R2 = (2 * BULLET_R) * (2 * BULLET_R);
    for (let k = 0; k < bs.length; k++) {
      const b = bs[k];
      if (b.dead) continue;
      const cx = clamp(Math.floor(b.x / CELL), 0, g.cols - 1), cy = clamp(Math.floor(b.y / CELL), 0, g.rows - 1);
      let hit = null;
      for (let gy = Math.max(0, cy - 1); gy <= Math.min(g.rows - 1, cy + 1) && !hit; gy++) {
        for (let gx = Math.max(0, cx - 1); gx <= Math.min(g.cols - 1, cx + 1) && !hit; gx++) {
          for (let j = g.head[gy * g.cols + gx]; j >= 0; j = g.next[j]) {
            const o = bs[j];
            if (o.dead || o.owner === b.owner || !m.clash) continue;
            const dx = o.x - b.x, dy = o.y - b.y;
            if (dx * dx + dy * dy < R2) { hit = o; break; }
          }
        }
      }
      if (hit) {
        hit.dead = true; b.dead = true;
        push(m, { type: 'pop', x: (b.x + hit.x) / 2, y: (b.y + hit.y) / 2, a: b.owner, b: hit.owner });
        continue;
      }
      const c = cy * g.cols + cx;
      g.next[k] = g.head[c];
      g.head[c] = k;
    }
  }

  function hits(m) {
    const g = m.grid, bs = m.bullets;
    const R = SHIP_R + BULLET_R, R2 = R * R;
    for (const s of m.ships) {
      if (!s.alive || s.safe > 0) continue;
      const cx = clamp(Math.floor(s.x / CELL), 0, g.cols - 1), cy = clamp(Math.floor(s.y / CELL), 0, g.rows - 1);
      let hit = null;
      for (let gy = Math.max(0, cy - 1); gy <= Math.min(g.rows - 1, cy + 1) && !hit; gy++) {
        for (let gx = Math.max(0, cx - 1); gx <= Math.min(g.cols - 1, cx + 1) && !hit; gx++) {
          for (let j = g.head[gy * g.cols + gx]; j >= 0; j = g.next[j]) {
            const o = bs[j];
            if (o.dead || o.owner === s.i) continue;
            const dx = o.x - s.x, dy = o.y - s.y;
            if (dx * dx + dy * dy < R2) { hit = o; break; }
          }
        }
      }
      if (hit) {
        hit.dead = true;
        s.alive = false;
        if (m.ships[hit.owner]) m.ships[hit.owner].kills += 1;
        push(m, { type: 'die', i: s.i, by: hit.owner, x: s.x, y: s.y });
      }
    }
  }

  function checkRound(m) {
    if (m.players.length < 2) return;
    let alive = 0, last = -1;
    for (const s of m.ships) if (s.alive) { alive++; last = s.i; }
    if (alive <= 1 && m.settle < 0) m.settle = SETTLE;
    if (m.settle >= 0) {
      m.settle -= STEP;
      if (alive === 0 || m.settle <= 0) { endRound(m, alive === 1 ? last : -1); return; }
    }
    if (m.roundTime >= MAX_ROUND) endRound(m, -1);
  }

  function endRound(m, w) {
    m.phase = 'roundEnd'; m.t = 0; m.settle = -1; m.winner = w;
    if (w >= 0) {
      m.players[w].score += 1;
      if (m.players[w].score >= m.target) m.champion = w;
    }
    push(m, { type: 'roundEnd', i: w });
  }

  /* ── The computer players ────────────────────────────────────────────── */

  const SEEN = new Float64Array(64);

  /* Where ship s will be every dt seconds up to H: as it goes, or after a
     tap now. A straight flight is folded back in at the walls; a circle
     cut by a wall is followed as if it were not (enough to dodge by). */
  function foresee(m, s, tapNow, H, dt) {
    let mode = s.mode, x = s.x, y = s.y, vx = s.vx, vy = s.vy, cx = s.cx, cy = s.cy, th = s.th;
    if (tapNow) {
      if (mode === 'orbit') { const k = FLY_SPEED / ORBIT_SPEED; vx *= k; vy *= k; mode = 'fly'; }
      else { const c = centreFor(x, y, vx, vy); cx = c.x; cy = c.y; th = c.th; mode = 'orbit'; }
    }
    const W = m.walls;
    let n = 0;
    for (let k = 1; k * dt <= H + 1e-9 && n < SEEN.length; k++) {
      const t = k * dt;
      if (mode === 'orbit') {
        const a = th + SPIN * OMEGA * t;
        SEEN[n++] = clamp(cx + ORBIT_R * Math.cos(a), W.x0 + SHIP_R, W.x1 - SHIP_R);
        SEEN[n++] = clamp(cy + ORBIT_R * Math.sin(a), W.y0 + SHIP_R, W.y1 - SHIP_R);
      } else {
        SEEN[n++] = fold(x + vx * t, W.x0 + SHIP_R, W.x1 - SHIP_R);
        SEEN[n++] = fold(y + vy * t, W.y0 + SHIP_R, W.y1 - SHIP_R);
      }
    }
    return n / 2;
  }

  /* How close the spheres that can hit s come to it in the next H seconds. */
  function danger(m, s, tapNow, H) {
    const dt = 0.08;
    const pts = foresee(m, s, tapNow, H, dt);
    const W = m.walls;
    const reach = SHIP_R + BULLET_R, near = 3.2;
    const far = (BULLET_SPEED + FLY_SPEED) * H + reach + near;
    let d = 0;
    for (const b of m.bullets) {
      if (b.dead || b.owner === s.i) continue;
      if (Math.abs(b.x - s.x) > far || Math.abs(b.y - s.y) > far) continue;
      for (let k = 0; k < pts; k++) {
        const t = (k + 1) * dt;
        if (b.age + t >= b.life) break;
        const bx = fold(b.x + b.vx * t, W.x0 + BULLET_R, W.x1 - BULLET_R);
        const by = fold(b.y + b.vy * t, W.y0 + BULLET_R, W.y1 - BULLET_R);
        const gap = Math.hypot(bx - SEEN[2 * k], by - SEEN[2 * k + 1]) - reach;
        if (gap < near) d += (gap <= 0 ? 1.5 : 1 - gap / near) * (t < 0.45 ? 1 : 0.6);
      }
    }
    return d;
  }

  /* Room for a whole circle if the ship took one now. */
  function roomToCircle(m, s) {
    const c = centreFor(s.x, s.y, s.vx, s.vy), W = m.walls, e = ORBIT_R + SHIP_R + 1;
    return c.x > W.x0 + e && c.x < W.x1 - e && c.y > W.y0 + e && c.y < W.y1 - e;
  }

  /* Whether setting off now leads somewhere: room ahead, and towards a
     rival or the middle. */
  function headingWell(m, s) {
    const sp = Math.hypot(s.vx, s.vy) || 1, ux = s.vx / sp, uy = s.vy / sp;
    const W = m.walls;
    const ahead = Math.min(
      ux > 0 ? (W.x1 - s.x) / ux : ux < 0 ? (W.x0 - s.x) / ux : Infinity,
      uy > 0 ? (W.y1 - s.y) / uy : uy < 0 ? (W.y0 - s.y) / uy : Infinity);
    if (ahead < 22) return false;
    let best = null, bestD = Infinity;
    for (const o of m.ships) {
      if (!o.alive || o === s) continue;
      const d = Math.hypot(o.x - s.x, o.y - s.y);
      if (d < bestD) { bestD = d; best = o; }
    }
    const toward = (tx, ty) => { const d = Math.hypot(tx - s.x, ty - s.y) || 1; return ((tx - s.x) * ux + (ty - s.y) * uy) / d; };
    if (best && bestD > 30 && toward(best.x, best.y) > 0.8) return true;
    return toward((W.x0 + W.x1) / 2, (W.y0 + W.y1) / 2) > 0.85;
  }

  /* Whether computer player i taps at this step. Call it once a step,
     before step(). */
  function botTap(m, i) {
    const p = m.players[i], s = m.ships[i];
    if (!p || !p.bot || !s || !s.alive || m.phase === 'countdown') return false;
    const B = BOTS[p.bot] || BOTS.normal;
    const mind = s.mind || (s.mind = { next: 0, at: -1 });
    const now = m.clock;
    if (mind.at >= 0) {
      if (now < mind.at) return false;
      mind.at = -1;
      return true;
    }
    if (now < mind.next) return false;
    mind.next = now + B.think * (0.7 + 0.6 * m.rng());
    if (m.rng() < B.miss) return false;
    let want = false;
    if (m.mode === 'ball') want = footballWant(m, s, B, now);
    else if (!m.practice && m.phase === 'play') {
      const stay = danger(m, s, false, B.horizon);
      const go = danger(m, s, true, B.horizon);
      if (stay > 0.25 && go < stay * 0.5) want = true;
      else if (stay < 0.05 && go < 0.3) want = calm(m, s, B, now);
    } else {
      want = calm(m, s, B, now);
    }
    if (want) mind.at = now + B.react * (0.6 + 0.8 * m.rng());
    return false;
  }

  function calm(m, s, B, now) {
    const flown = now - s.since;
    if (s.mode === 'fly') return flown > B.flyMin && (roomToCircle(m, s) || flown > 2.5);
    return flown > 1 && m.rng() < B.roam * B.think && headingWell(m, s);
  }

  /* Where ball b will be in t seconds, slowing down, folded back in at the
     walls (goals and posts left out: enough to aim by). */
  function ballAt(m, b, t) {
    const f = (1 - Math.exp(-BALL_DRAG * t)) / BALL_DRAG;
    return { x: fold(b.x + b.vx * f, BALL_R, m.w - BALL_R), y: fold(b.y + b.vy * f, BALL_R, m.h - BALL_R) };
  }

  /* Ship s's path every dt seconds up to H, with taps at the given times
     (seconds from now), bouncing off the walls as step() would. */
  function plan(m, s, taps, H, dt) {
    let mode = s.mode, x = s.x, y = s.y, vx = s.vx, vy = s.vy, cx = s.cx, cy = s.cy, th = s.th;
    const W = m.walls, r = SHIP_R;
    let next = 0, n = 0;
    for (let k = 1; k * dt <= H + 1e-9 && n < SEEN.length; k++) {
      while (next < taps.length && taps[next] <= (k - 1) * dt + 1e-9) {
        if (mode === 'orbit') { const sp = Math.hypot(vx, vy) || 1; vx *= FLY_SPEED / sp; vy *= FLY_SPEED / sp; mode = 'fly'; }
        else { const c = centreFor(x, y, vx, vy); cx = c.x; cy = c.y; th = c.th; mode = 'orbit'; }
        next++;
      }
      if (mode === 'orbit') {
        th += SPIN * OMEGA * dt;
        x = cx + ORBIT_R * Math.cos(th); y = cy + ORBIT_R * Math.sin(th);
        vx = -SPIN * ORBIT_SPEED * Math.sin(th); vy = SPIN * ORBIT_SPEED * Math.cos(th);
      } else { x += vx * dt; y += vy * dt; }
      let hit = false;
      if (x < W.x0 + r) { x = W.x0 + r; if (vx < 0) vx = -vx; hit = true; } else if (x > W.x1 - r) { x = W.x1 - r; if (vx > 0) vx = -vx; hit = true; }
      if (y < W.y0 + r) { y = W.y0 + r; if (vy < 0) vy = -vy; hit = true; } else if (y > W.y1 - r) { y = W.y1 - r; if (vy > 0) vy = -vy; hit = true; }
      if (hit && mode === 'orbit') { const sp = Math.hypot(vx, vy) || 1; vx *= FLY_SPEED / sp; vy *= FLY_SPEED / sp; mode = 'fly'; }
      SEEN[n++] = x; SEEN[n++] = y;
    }
    return n / 2;
  }

  /* How good the next H seconds look for ship s in football with taps at
     these times: the first touch of a ball, the better the more it sends
     the ball towards the goal to score in and the sooner, and worse the
     more it sends a ball towards its own goal, the nearer that goal the
     worse. With no touch, the nearer the ship comes to the spot behind a
     ball (seen from the goal to score in), the better. */
  function planValue(m, s, taps, H) {
    const dt = 0.06;
    const n = plan(m, s, taps, H, dt);
    const team = m.players[s.i] ? m.players[s.i].team : 0;
    const aim = goalCentre(m, 1 - team), home = goalCentre(m, team);
    const reach = SHIP_R + BALL_R + 0.4, behind = SHIP_R + BALL_R + 2;
    let best = -Infinity;
    for (const b of m.balls) {
      if (!b.live) continue;
      let spot = Infinity, val = null;
      for (let k = 0; k < n; k++) {
        const t = (k + 1) * dt;
        const q = ballAt(m, b, t);
        const px = SEEN[2 * k], py = SEEN[2 * k + 1];
        const dx = q.x - px, dy = q.y - py;
        const d = Math.hypot(dx, dy);
        const gx = aim.x - q.x, gy = aim.y - q.y, gl = Math.hypot(gx, gy) || 1;
        if (d < reach) {
          const nx = dx / (d || 1), ny = dy / (d || 1);
          const hx = home.x - q.x, hy = home.y - q.y, hl = Math.hypot(hx, hy) || 1;
          const toward = (nx * gx + ny * gy) / gl, back = (nx * hx + ny * hy) / hl;
          val = 1 + 2 * toward - 2.5 * Math.max(0, back) * clamp(1 - hl / 90, 0, 1) - 0.4 * t;
          break;
        }
        const sd = Math.hypot(q.x - (gx / gl) * behind - px, q.y - (gy / gl) * behind - py);
        if (sd < spot) spot = sd;
      }
      const v = val !== null ? val : -spot / 30;
      if (v > best) best = v;
    }
    return best;
  }

  function kickValue(m, s, tapNow, H) {
    return planValue(m, s, tapNow ? [0] : [], H);
  }

  /* A computer at football weighs going on against tapping (after its
     reaction time), alone or followed by a second tap a moment later: off
     a circle and onto another through the ball. */
  function footballWant(m, s, B, now) {
    const flown = now - s.since;
    if (!m.balls.some(b => b.live)) return s.mode === 'fly' && flown > B.flyMin && roomToCircle(m, s);
    const H = B.horizon + 0.3, r = B.react;
    const keep = planValue(m, s, [], H);
    let best = -Infinity;
    for (const second of [null, 0.25, 0.5, 0.75]) {
      best = Math.max(best, planValue(m, s, second === null ? [r] : [r, r + second], H));
    }
    if (best > keep + 0.15) return true;
    // circling with no good touch coming: set off when the way points at the ball
    if (s.mode === 'orbit' && flown > 0.6 && keep < 0.3 && aimWell(m, s, r)) return true;
    // flying on with no ball ahead: circle again where there is room
    return s.mode === 'fly' && keep < -1.2 && flown > 2 * B.flyMin && roomToCircle(m, s);
  }

  /* Whether a circling ship, after `lead` seconds more on its circle, goes
     straight at the nearest ball (when a touch from there sends it towards
     the goal to score in) or at the spot behind it. */
  function aimWell(m, s, lead) {
    const team = m.players[s.i] ? m.players[s.i].team : 0;
    const aim = goalCentre(m, 1 - team);
    const th = s.th + SPIN * OMEGA * lead;
    const x = s.cx + ORBIT_R * Math.cos(th), y = s.cy + ORBIT_R * Math.sin(th);
    const ux = -SPIN * Math.sin(th), uy = SPIN * Math.cos(th);
    let ball = null, bd = Infinity;
    for (const b of m.balls) {
      if (!b.live) continue;
      const d = Math.hypot(b.x - x, b.y - y);
      if (d < bd) { bd = d; ball = b; }
    }
    if (!ball || bd < 1e-6) return false;
    const gx = aim.x - ball.x, gy = aim.y - ball.y, gl = Math.hypot(gx, gy) || 1;
    const at = (tx, ty) => { const dx = tx - x, dy = ty - y, d = Math.hypot(dx, dy) || 1; return (dx * ux + dy * uy) / d; };
    if (((ball.x - x) * gx + (ball.y - y) * gy) / (bd * gl) > 0.2) return at(ball.x, ball.y) > 0.94;
    const behind = SHIP_R + BALL_R + 4;
    return at(ball.x - (gx / gl) * behind, ball.y - (gy / gl) * behind) > 0.94;
  }

  return {
    STEP, SHORT, SHIP_R, BULLET_R, ORBIT_R, OMEGA, SPIN, ORBIT_SPEED, FLY_SPEED, BULLET_SPEED, BULLET_LIFE,
    BEAT_START, BEAT_END, SHRINK_AT, SHRINK_TIME, SHRINK_TO, COUNTDOWN, SAFE, SETTLE, ROUND_END, MAX_ROUND,
    MAX_PLAYERS, MAX_BULLETS, MIN_ASPECT, MAX_ASPECT, LEVELS,
    BALL_R, BALL_MAX, BALL_MIN_KICK, GOAL_HALF, POST_R, RESPAWN, MAX_BALLS,
    worldSize, fold, centreFor, beatNow, createMatch, addPlayer, removePlayer, tap, step, botTap, danger,
    ballHome, goalCentre, kickValue,
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = TG_GAME;
