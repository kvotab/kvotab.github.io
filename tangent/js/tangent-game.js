/* ==========================================================================
   TANGENT - THE GAME ITSELF

   The rules of tangent.html apart from the page, so that they can be run in
   Node (tangent/tests):

     createMatch    the players, the arena, the game, the points to play to
                    and the buttons;
     press, release a player's button going down and coming up;
     tap, turn      a ship's course changed: tap as one button tapped, turn
                    onto a circle either way or off it;
     step           1/120 s of play: ships, spheres, balls, walls, hits,
                    goals, rounds;
     botPlay        what a computer player does at this step;
     standIn        a computer playing for someone who has to go, and the
                    player back again.

   Every player flies a ship that circles. While it circles it throws a
   sphere of its colour straight out from the circle's centre at a steady
   beat, so it sprays a spiral. A tap sends the ship off the circle along
   the tangent, straight on and faster; the next tap puts it on a new circle,
   turning the same way as before (clockwise, or anticlockwise if the match
   is set up so). With two buttons each, one turns the ship left
   (anticlockwise) and the other right (clockwise): a press puts it on a
   circle that way, the same button again sends it straight on, and the
   other one puts it on a circle the other way, through the same point.
   Held, the buttons turn the ship while they are down and send it
   straight on when they come up. A sphere of another colour destroys a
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

   The other games share the ships and the one button, and each round's
   winner gets a point, the first to the points chosen winning the match:
   paint (the most of the floor in your colour when the time is up), tag
   (whoever holds "it" when its fuse burns out is out, the last one left
   wins), collect (the first to so many stars), king of the circle (the
   first to so long alone in a circle that moves), light trails (a trail
   behind every ship that destroys any ship that touches it, its own too
   once it has moved on, so no one can circle for ever; the last one left
   wins) and
   race (three laps of checkpoints round an island). Together, everyone is
   on one side against spheres from a cannon and the walls, for as long as
   they last. The last ship, paint, collect and king can be played in two
   teams, and mixed (mode 'mix') plays another of the games each round: the
   seven that have rounds and no teams of their own, or those chosen among
   them, each once before any comes again. m.game is the game chosen, m.mode
   the one this round is.

   A player can be given a shield, which takes the first hit of each round
   where ships are destroyed one by one (the last ship, light trails). With
   extras on, things to fly through come up on the last ship's floor: a
   shield, three spheres at a time for a while, and a sweep that clears the
   others' spheres round about.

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
  const MIX_COUNTDOWN = 5;     // mixed: time to see which game comes, the last 3 of it counted
  const SAFE = 1.2;            // seconds after the start a ship cannot be hit
  const SETTLE = 0.5;          // seconds the last ship must last to win
  const ROUND_END = 2.5;       // seconds between a round's end and the next
  const RELATCH = 0.3;         // held buttons: seconds after a knock before the ship turns again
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

  // the other games
  const MODES = ['ships', 'ball', 'paint', 'tag', 'collect', 'king', 'coop', 'trails', 'race', 'mix'];
  const MIXED = ['ships', 'paint', 'tag', 'collect', 'king', 'trails', 'race'];   // the games mixed plays
  // who plays for whom: each for themselves, two teams always, two teams if
  // chosen, or everyone together against the arena
  const TEAMS = {
    ships: 'optional', ball: 'always', paint: 'optional', tag: 'never', collect: 'optional',
    king: 'optional', coop: 'all', trails: 'never', race: 'never', mix: 'never',
  };
  const PAINT_CELL = 4;        // the floor's squares
  const PAINT_TIME = 40;       // seconds a round of paint lasts
  const PAINT_SHIP_R = 3.4;    // a ship paints the squares this near it
  const PAINT_SPLAT_R = 5;     // a blob paints this far round where it lands
  const PAINT_BEAT = 0.5, PAINT_LIFE = 0.9, PAINT_SPEED = 22;
  const TAG_FUSE = 12;         // seconds before "it" goes off
  const TAG_IMMUNE = 1.5;      // seconds the one who passed it on cannot get it back
  const TAG_BOOST = 1.2;       // "it" flies this much faster
  const STAR_R = 2.6;
  const STAR_WAIT = 0.6;       // seconds before a taken star is back somewhere else
  const COLLECT_GOAL = 10;     // stars that win a round (15 for a team)
  const ZONE_R = 13;
  const ZONE_MOVE = 12;        // seconds between the circle's moves
  const KING_GOAL = 15;        // seconds in the circle that win a round
  const KING_BEAT = 0.45, KING_LIFE = 3, KNOCK = 18;
  const CANNON_R = 4.5;
  const COOP_RESPAWN = 6;      // seconds before a lost ship is back, while anyone flies
  const COOP_LIFE = 9;         // seconds an enemy sphere lasts
  const COOP_SPARES = 2;       // spare ships the team has when the last one is hit
  const TRAILS_SHRINK_AT = 25; // light trails: seconds before the walls close in
  const TRAIL_GAP = 1;         // a trail's points this far apart
  const TRAIL_R = 0.7;         // half a trail's width
  const TRAIL_LIFE = 5;        // seconds a trail lasts
  const TRAIL_FRESH = 1;       // seconds before a ship's own trail can destroy it
  const MAX_TRAIL = 6000;
  const CHECKPOINTS = 6, CHECK_R = 6.5, LAPS = 3;
  const PAINT_TICKS = 5, TAG_TICKS = 3;   // the last seconds that are counted aloud

  // a player's shield, and the last ship's extras
  const SHIELDED = new Set(['ships', 'trails']);   // the games a player's shield counts in
  const SHIELD_SAFE = 1.2;     // seconds a ship cannot be hit once its shield has taken a hit
  const EXTRAS = ['shield', 'triple', 'sweep'];
  const EXTRA_R = 3.2;
  const EXTRA_FIRST = 4;       // seconds into a round when the first comes up
  const EXTRA_EVERY = 6;       // seconds between them
  const EXTRA_LIFE = 9;        // seconds one lies there: two on the floor at the most
  const TRIPLE_TIME = 6;       // seconds a ship throws three spheres at a time
  const TRIPLE_ANGLE = 0.3;    // radians between them
  const SWEEP_R = 42;          // how far round a sweep clears

  /* How the computer players play. They look ahead `horizon` seconds every
     `think` seconds or so, tap `react` seconds after deciding, sometimes do
     not look at all (`miss`), and leave a safe circle `roam` times a second
     on average to find a better place. In light trails they search
     `trail` seconds ahead. */
  const BOTS = {
    easy:   { think: 0.28, react: 0.34, horizon: 0.6,  miss: 0.35, roam: 0.35, flyMin: 0.6,  trail: 1.4 },
    normal: { think: 0.16, react: 0.2,  horizon: 0.9,  miss: 0.12, roam: 0.6,  flyMin: 0.45, trail: 2.3 },
    hard:   { think: 0.09, react: 0.1,  horizon: 1.15, miss: 0.03, roam: 0.8,  flyMin: 0.35, trail: 3.35 },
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

  /* The circle a ship at (x, y) going (vx, vy) is put on to turn `spin`
     (1 clockwise, the default, or -1 anticlockwise, as drawn): the centre
     lies ORBIT_R to the ship's right, or to its left. */
  function centreFor(x, y, vx, vy, spin) {
    const k = spin === -1 ? -1 : 1;
    const sp = Math.hypot(vx, vy) || 1;
    const ux = k * (vy / sp), uy = k * (-vx / sp);   // from the centre out to the ship
    return { x: x - ORBIT_R * ux, y: y - ORBIT_R * uy, th: Math.atan2(uy, ux) };
  }

  /* Where a circling ship is, and how fast it goes, from its angle and the
     way it turns. */
  function place(s) {
    const c = Math.cos(s.th), n = Math.sin(s.th);
    s.x = s.cx + ORBIT_R * c;
    s.y = s.cy + ORBIT_R * n;
    s.vx = -s.spin * ORBIT_SPEED * n;
    s.vy = s.spin * ORBIT_SPEED * c;
  }

  function setSpeed(s, v) {
    const sp = Math.hypot(s.vx, s.vy);
    if (sp > 1e-9) { s.vx *= v / sp; s.vy *= v / sp; } else { s.vx = v; s.vy = 0; }
  }

  function beatNow(m) {
    const f = Math.min(1, m.roundTime / BEAT_RAMP);
    return BEAT_START + (BEAT_END - BEAT_START) * f;
  }

  /* Who a point goes to: the player, or the team when there are teams
     (together, everyone is one). */
  function unitOf(m, i) {
    if (m.teamsOn) return m.players[i] ? m.players[i].team : 0;
    return m.mode === 'coop' ? 0 : i;
  }
  function unitCount(m) {
    return m.teamsOn ? 2 : m.mode === 'coop' ? 1 : m.players.length;
  }

  /* How fast a ship flies: "it" in tag a little faster. */
  function flySpeed(m, s) {
    return m.mode === 'tag' && s.i === m.it ? FLY_SPEED * TAG_BOOST : FLY_SPEED;
  }

  /* Whether sphere b can hurt (or in king, knock) ship s: another player's
     or team's; together, only the arena's. */
  function harms(m, b, s) {
    const u = b.unit === undefined ? b.owner : b.unit;
    return m.mode === 'coop' ? u === -1 : u !== unitOf(m, s.i);
  }

  /* ── Setting up ──────────────────────────────────────────────────────── */

  /*
    opts: {
      aspect,                  the arena's width over its height
      mode,                    'ships' (the last ship left), 'ball' (football),
                               'paint', 'tag', 'collect', 'king', 'coop'
                               (together), 'trails', 'race' or 'mix' (another
                               game each round)
      teams,                   the last ship, paint, collect and king: in two
                               teams
      balls,                   football: how many balls, 1 to 3
      extras,                  true: extras come up in the last ship, on its own
                               and as one of the mixed games
      mixed,                   which games mixed plays, two at least of MIXED
                               (all of them unless given)
      players: [{ id, bot, start, team, shield }],
                               bot: null or 'easy' | 'normal' | 'hard';
                               start: where the player sits, { x, y } as
                               shares of the arena (a touch screen's seat), or
                               none to be spread round the arena;
                               team: football's 0 or 1 (by turns if not given);
                               shield: true for a shield each round
      target,                  rounds (football: goals) to win the match
      seed,
      practice,                no spheres, no hits, no rounds: the waiting room
      clash,                   false: spheres of different colours pass
                               through each other rather than destroy each
                               other (true unless given)
      spin,                    the way one button turns the ships: 1
                               clockwise (unless given) or -1 anticlockwise;
                               the way every ship starts, and the race goes
      buttons,                 1 (unless given) or 2 a player: left and right
      hold,                    true: a button held turns the ship, and let go
                               sends it straight on; otherwise taps
      from,                    a match that was put aside goes on: { round,
                               scores (each player's), teams (each team's),
                               mode, bag }, as they were when that round began;
                               the round starts over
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
      spin: o.spin === -1 ? -1 : 1,
      buttons: o.buttons === 2 ? 2 : 1,
      hold: !!o.hold,
      game: MODES.includes(o.mode) ? o.mode : 'ships', mode: 'ships', bag: [],
      extrasOn: !!o.extras, mixed: mixedOf(o.mixed),
      ballCount: clamp(Math.round(finite(o.balls) ? o.balls : 1), 1, MAX_BALLS),
      axis: size.w >= size.h ? 'x' : 'y',   // football: the goals are at the ends of this axis
      teams: [{ score: 0 }, { score: 0 }], balls: [], winTeam: -1, champTeam: -1,
      seed, rng: rng32(seed),
      round: 0, phase: 'countdown', t: 0, roundTime: 0, clock: 0, count: 0, settle: -1,
      countdown: COUNTDOWN, ticked: 0,
      walls: { x0: 0, y0: 0, x1: size.w, y1: size.h }, closing: false,
      ships: [], bullets: [], nextId: 1,
      winner: -1, champion: -1,
      events: [],
      grid: { cols, rows, head: new Int32Array(cols * rows), next: new Int32Array(MAX_BULLETS) },
      // the other games' things, filled in each round by setupMode
      teamsOn: false,
      paintCols: Math.ceil(size.w / PAINT_CELL), paintRows: Math.ceil(size.h / PAINT_CELL), paint: null,
      tally: new Float64Array(0), it: -1, fuse: 0, immune: new Float64Array(0),
      stars: [], zone: null, cannon: null, obstacles: [], course: null, prog: new Int32Array(0),
      extras: [], extraWait: 0,
      trail: [], tgrid: { head: new Int32Array(cols * rows).fill(-1), next: new Int32Array(MAX_TRAIL).fill(-1) }, survived: 0, spares: 0,
    };
    if (m.game !== 'mix') m.mode = m.game;
    m.teamsOn = TEAMS[m.game] === 'always' || (TEAMS[m.game] === 'optional' && !!o.teams);
    if (o.from) goOn(m, o.from);
    startRound(m);
    return m;
  }

  /* The games mixed plays: those named, in the order they have here; all of
     them when fewer than two are. */
  function mixedOf(names) {
    const out = Array.isArray(names) ? MIXED.filter(k => names.includes(k)) : [];
    return out.length < 2 ? MIXED.slice() : out;
  }

  /* A match that was put aside: the points there were (never so many that it
     would be over), and the round about to begin again, in mixed as the same
     game and with the same ones left in the bag. */
  function goOn(m, from) {
    const points = (v) => (Number.isInteger(v) && v > 0 ? Math.min(v, m.target - 1) : 0);
    if (Array.isArray(from.scores)) m.players.forEach((p, i) => { p.score = points(from.scores[i]); });
    if (Array.isArray(from.teams)) m.teams.forEach((q, k) => { q.score = points(from.teams[k]); });
    if (Number.isInteger(from.round) && from.round > 0) m.round = from.round - 1;
    if (m.game === 'mix' && m.mixed.includes(from.mode)) {
      m.bag = (Array.isArray(from.bag) ? from.bag : []).filter(k => m.mixed.includes(k) && k !== from.mode).slice(0, m.mixed.length).concat(from.mode);
    }
  }

  function cleanPlayer(p, i) {
    const q = p || {};
    const start = q.start && finite(q.start.x) && finite(q.start.y)
      ? { x: clamp(q.start.x, 0, 1), y: clamp(q.start.y, 0, 1) } : null;
    return {
      id: q.id != null ? q.id : i, bot: q.bot ? (BOTS[q.bot] ? q.bot : 'normal') : null, start, score: 0,
      team: q.team === 0 || q.team === 1 ? q.team : i % 2, shield: !!q.shield,
      held: 0, last: 0,   // the buttons down (bit 0 the one or the left, bit 1 the right), the last pressed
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
      i, alive: true, mode: 'orbit', cx: c.x, cy: c.y, th: m.rng() * Math.PI * 2, spin: m.spin,
      x: 0, y: 0, vx: 0, vy: 0,
      beat: BEAT_START * (0.5 + 0.5 * m.rng()), safe: SAFE, since: m.clock, knock: -1e9,
      taps: 0, kills: 0, mind: null,
      shield: !!(m.players[i] && m.players[i].shield && SHIELDED.has(m.mode)), triple: 0,
    };
    place(s);
    return s;
  }

  /* Mixed: this round's game, from a bag that holds each of them once and is
     filled again when it is empty, so that none comes back before the others
     have been, and never twice running. The waiting room flies the last
     ship's way. */
  function mixedGame(m) {
    if (m.practice) return 'ships';
    if (!m.bag.length) {
      m.bag = m.mixed.slice();
      for (let k = m.bag.length - 1; k > 0; k--) {
        const j = Math.floor(m.rng() * (k + 1));
        const a = m.bag[k]; m.bag[k] = m.bag[j]; m.bag[j] = a;
      }
      // the next is taken from the end: never the one just played
      const end = m.bag.length - 1;
      if (m.round > 1 && m.bag[end] === m.mode) { m.bag[end] = m.bag[0]; m.bag[0] = m.mode; }
    }
    return m.bag.pop();
  }

  /* What stands on the game's floor: the race's island (and its course),
     together's cannon. */
  function setupGround(m) {
    m.course = null;
    m.obstacles = m.mode === 'coop' ? [{ x: m.w / 2, y: m.h / 2, r: CANNON_R }] : [];
    if (m.mode === 'race') makeCourse(m);
  }

  function startRound(m) {
    m.round += 1;
    m.phase = m.practice ? 'play' : 'countdown';
    m.t = 0; m.roundTime = 0; m.count = 0; m.settle = -1; m.winner = -1; m.ticked = 0;
    if (m.game === 'mix') { m.mode = mixedGame(m); m.countdown = MIX_COUNTDOWN; }
    setupGround(m);
    m.walls = { x0: 0, y0: 0, x1: m.w, y1: m.h };
    m.closing = false;
    m.bullets = [];
    m.winTeam = -1;
    const centres = m.mode === 'ball' ? kickoffCentres(m) : m.mode === 'race' ? gridCentres(m) : startCentres(m);
    m.ships = m.players.map((p, i) => newShip(m, i, centres[i]));
    m.balls = [];
    if (m.mode === 'ball') for (let k = 0; k < m.ballCount; k++) m.balls.push(newBall(m, k));
    setupMode(m);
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

  /* The players after the one who left are numbered one lower, and so is
     everything that is kept by a player's number: what is painted in their
     colour, their counts, their trails, "it". */
  function removePlayer(m, i) {
    if (i < 0 || i >= m.players.length) return false;
    const own = !m.teamsOn && m.mode !== 'coop';   // each player their own unit (see unitOf)
    m.players.splice(i, 1);
    m.ships.splice(i, 1);
    m.ships.forEach((s, k) => { s.i = k; });
    const less = (k) => (k > i ? k - 1 : k);
    m.bullets = m.bullets.filter(b => b.owner !== i);
    m.bullets.forEach(b => { b.owner = less(b.owner); if (own) b.unit = less(b.unit); });
    m.trail = m.trail.filter(q => q.o !== i);
    m.trail.forEach(q => { q.o = less(q.o); });
    m.balls.forEach(b => { b.last = b.last === i ? -1 : less(b.last); });
    m.it = m.it === i ? -1 : less(m.it);
    m.immune = m.immune.filter((v, k) => k !== i);
    m.prog = m.prog.filter((v, k) => k !== i);
    if (own) {
      m.tally = m.tally.filter((v, k) => k !== i);
      if (m.paint) m.paint.forEach((u, k) => { m.paint[k] = u === i ? -1 : less(u); });
    }
    return true;
  }

  /* A computer plays for player i for a while (a level), or the player does
     again (null): with buttons held, the ship then flies straight on until
     one is. */
  function standIn(m, i, level) {
    const p = m.players[i], s = m.ships[i];
    if (!p) return false;
    p.bot = level ? (BOTS[level] ? level : 'normal') : null;
    p.held = 0;
    if (s) { s.mind = null; if (!p.bot && s.alive) followHeld(m, s); }
    return true;
  }

  function push(m, e) {
    m.events.push(e);
    if (m.events.length > 2000) m.events.splice(0, m.events.length - 1000);
  }

  /* ── The buttons ─────────────────────────────────────────────────────── */

  /* Ship i onto a circle turning d (1 clockwise, -1 anticlockwise), from a
     flight or from a circle the other way, through the point where it is
     and on the way it goes; or with d 0 off its circle along the tangent,
     and faster. True when the ship's course changed. */
  function turn(m, i, d) {
    const s = m.ships[i];
    if (!s || !s.alive || m.phase === 'countdown') return false;
    if (d === 0) {
      if (s.mode !== 'orbit') return false;
      setSpeed(s, flySpeed(m, s));
      s.mode = 'fly';
      push(m, { type: 'launch', i, x: s.x, y: s.y });
    } else {
      const k = d < 0 ? -1 : 1;
      if (s.mode === 'orbit' && s.spin === k) return false;
      const c = centreFor(s.x, s.y, s.vx, s.vy, k);
      s.cx = c.x; s.cy = c.y; s.th = c.th; s.spin = k;
      s.mode = 'orbit';
      place(s);
      push(m, { type: 'latch', i, x: s.x, y: s.y });
    }
    s.since = m.clock;
    return true;
  }

  /* The one button, tapped: off the circle, or onto a new one turning the
     match's way. */
  function tap(m, i) {
    const s = m.ships[i];
    if (!s || !s.alive || m.phase === 'countdown') return false;
    turn(m, i, s.mode === 'orbit' ? 0 : m.spin);
    s.taps += 1;
    return true;
  }

  /* The way player p's buttons held turn a ship: 1, -1, or 0 for none held
     (two held: the last pressed). */
  function heldTurn(m, p) {
    if (!p || !p.held) return 0;
    if (m.buttons === 1) return m.spin;
    if (p.held === 3) return p.last ? 1 : -1;
    return p.held & 2 ? 1 : -1;
  }

  /* Player i's button b going down (b 0: the one button, or the left; 1:
     the right), as the match is set up: one button tapped is a tap; two
     tapped, a press turns that way, or sends the ship straight on if it
     already turns that way; held, the ship turns as the buttons held say.
     The buttons held are kept even while the round counts down, and when
     it starts every player's ship follows them. `quiet`: only kept (the
     press that seated a player). True when the press reached a ship. */
  function press(m, i, b, quiet) {
    const p = m.players[i], s = m.ships[i];
    if (!p) return false;
    const k = m.buttons === 2 && b === 1 ? 1 : 0;
    p.held |= 1 << k;
    p.last = k;
    if (quiet || !s || !s.alive || m.phase === 'countdown') return false;
    let d;
    if (m.hold) d = heldTurn(m, p);
    else if (m.buttons === 1) d = s.mode === 'orbit' ? 0 : m.spin;
    else {
      d = k ? 1 : -1;
      if (s.mode === 'orbit' && s.spin === d) d = 0;
    }
    turn(m, i, d);
    s.taps += 1;
    return true;
  }

  /* Player i's button b coming up: held, the ship follows the buttons
     still down, or goes straight on. True when the ship's course changed. */
  function release(m, i, b) {
    const p = m.players[i];
    if (!p) return false;
    const k = m.buttons === 2 && b === 1 ? 1 : 0;
    p.held &= ~(1 << k);
    if (!m.hold) return false;
    return turn(m, i, heldTurn(m, p));
  }

  /* Held buttons: every player's ship as their buttons say (as a round
     starts, and a lost ship comes back); and a ship knocked off its circle
     while its button is held turns again a moment later. */
  function followHeld(m, s) {
    const p = m.players[s.i];
    if (m.hold && p && !p.bot) turn(m, s.i, heldTurn(m, p));
  }
  function relatch(m) {
    for (const s of m.ships) {
      const p = m.players[s.i];
      if (!s.alive || s.mode !== 'fly' || !p || p.bot || !p.held || m.clock - s.knock < RELATCH) continue;
      turn(m, s.i, heldTurn(m, p));
    }
  }

  /* ── One step ────────────────────────────────────────────────────────── */

  function step(m) {
    const dt = STEP;
    m.clock += dt;
    m.t += dt;

    if (m.phase === 'countdown') {
      // the ships circle where they start; nothing is thrown and nothing hits
      for (const s of m.ships) { s.th += s.spin * OMEGA * dt; place(s); }
      const left = m.countdown - m.t;
      const n = Math.ceil(left - 1e-9);
      if (n > 0 && n <= COUNTDOWN && n !== m.count) { m.count = n; push(m, { type: 'count', n }); }
      if (left <= 1e-9) {
        m.phase = 'play'; m.t = 0; m.count = 0;
        push(m, { type: 'go' });
        if (m.hold) for (const s of m.ships) followHeld(m, s);
      }
      return;
    }

    // after the round is decided, the ships and spheres play on, without hits
    const live = m.phase === 'play' && !m.practice;
    const mode = m.mode;
    if (live) { m.roundTime += dt; if (mode === 'ships' || mode === 'trails') closeWalls(m); }

    const throws = live && THROWS.has(mode);
    for (const s of m.ships) {
      if (!s.alive) continue;
      if (live && s.safe > 0) s.safe -= dt;
      if (live && s.triple > 0) s.triple -= dt;
      if (s.mode === 'orbit') { s.th += s.spin * OMEGA * dt; place(s); }
      else { s.x += s.vx * dt; s.y += s.vy * dt; }
      if (bounceShip(m, s)) push(m, { type: 'wall', i: s.i, x: s.x, y: s.y });
      if (m.obstacles.length && bounceObstacles(m, s)) push(m, { type: 'wall', i: s.i, x: s.x, y: s.y });
      if (throws) {
        s.beat -= dt;
        if (s.beat <= 0) {
          if (s.mode === 'orbit') { fire(m, s); s.beat += beatFor(m); }
          else s.beat = 0;   // ready to throw the moment it circles again
        }
      }
    }
    bumpShips(m);
    if (m.hold) relatch(m);
    switch (mode) {
      case 'ball': moveBalls(m, dt); break;
      case 'paint': paintStep(m, dt, live); break;
      case 'tag': tagStep(m, dt, live); break;
      case 'collect': collectStep(m, dt, live); break;
      case 'king': kingStep(m, dt, live); break;
      case 'coop': coopStep(m, dt, live); break;
      case 'trails': trailsStep(m, dt, live); if (live && m.phase === 'play') checkRound(m); break;
      case 'race': raceStep(m, dt, live); break;
      default:
        if (live && m.extrasOn) extrasStep(m, dt);
        moveBullets(m, dt);
        if (!m.practice) {
          fillGrid(m);
          if (live) hits(m);
          if (m.bullets.some(b => b.dead)) m.bullets = m.bullets.filter(b => !b.dead);
        }
        if (live) checkRound(m);
    }
    if (m.phase === 'roundEnd' && m.t >= ROUND_END) {
      if (mode === 'coop' || m.champion >= 0 || m.champTeam >= 0) {
        m.phase = 'matchEnd'; m.t = 0;
        push(m, { type: 'match', i: m.champion, team: m.champTeam });
      } else startRound(m);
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
      push(m, { type: 'roundEnd', team, final: true });
    }
  }

  function closeWalls(m) {
    const t = m.roundTime - (m.mode === 'trails' ? TRAILS_SHRINK_AT : SHRINK_AT);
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
    s.knock = m.clock;
    setSpeed(s, flySpeed(m, s));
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
          s.knock = m.clock;
          setSpeed(s, flySpeed(m, s));
        }
        push(m, { type: 'bump', i: A.i, j: B.i, x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 });
        if (m.mode === 'tag' && m.phase === 'play') tagPass(m, A.i, B.i);
      }
    }
  }

  function fire(m, s) {
    throwSphere(m, s, s.th);
    if (s.triple > 0) { throwSphere(m, s, s.th - TRIPLE_ANGLE); throwSphere(m, s, s.th + TRIPLE_ANGLE); }
  }

  function throwSphere(m, s, a) {
    if (m.bullets.length >= MAX_BULLETS) return;
    const ux = Math.cos(a), uy = Math.sin(a);
    const off = SHIP_R + BULLET_R + 0.4;
    const paint = m.mode === 'paint', speed = paint ? PAINT_SPEED : BULLET_SPEED;
    m.bullets.push({
      id: m.nextId++, owner: s.i, unit: unitOf(m, s.i),
      x: s.x + ux * off, y: s.y + uy * off,
      vx: ux * speed, vy: uy * speed,
      age: 0, life: paint ? PAINT_LIFE : m.mode === 'king' ? KING_LIFE : BULLET_LIFE, dead: false,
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
            if (o.dead || !m.clash || (o.unit === undefined ? o.owner : o.unit) === (b.unit === undefined ? b.owner : b.unit)) continue;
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
            if (o.dead || !harms(m, o, s)) continue;
            const dx = o.x - s.x, dy = o.y - s.y;
            if (dx * dx + dy * dy < R2) { hit = o; break; }
          }
        }
      }
      if (hit) {
        hit.dead = true;
        if (m.mode === 'king') { knock(m, s, hit); continue; }
        if (shielded(m, s, hit.owner)) continue;
        s.alive = false;
        if (m.mode === 'coop') s.respawn = COOP_RESPAWN;
        else if (m.ships[hit.owner]) m.ships[hit.owner].kills += 1;
        push(m, { type: 'die', i: s.i, by: hit.owner, x: s.x, y: s.y });
      }
    }
  }

  /* A ship with a shield has it take the hit, and cannot be hit for a
     moment after. True when it had one. */
  function shielded(m, s, by) {
    if (!s.shield) return false;
    s.shield = false;
    s.safe = SHIELD_SAFE;
    push(m, { type: 'shield', i: s.i, by, x: s.x, y: s.y });
    return true;
  }

  /* The last one flying takes the round, or with teams the last team that
     has a ship. */
  function checkRound(m) {
    if (m.players.length < 2) return;
    let last = -1, more = false;
    for (const s of m.ships) {
      if (!s.alive) continue;
      const u = unitOf(m, s.i);
      if (last < 0) last = u; else if (u !== last) more = true;
    }
    if (!more && m.settle < 0) m.settle = SETTLE;
    if (m.settle >= 0) {
      m.settle -= STEP;
      if (last < 0 || m.settle <= 0) { endRound(m, more ? -1 : last); return; }
    }
    if (m.roundTime >= MAX_ROUND) endRound(m, -1);
  }

  /* The round to w: a player, or with teams a team (-1: no one). */
  function endRound(m, w) {
    m.phase = 'roundEnd'; m.t = 0; m.settle = -1;
    if (m.teamsOn) {
      m.winTeam = w; m.winner = -1;
      if (w >= 0) {
        m.teams[w].score += 1;
        if (m.teams[w].score >= m.target) m.champTeam = w;
      }
      push(m, { type: 'roundEnd', i: -1, team: w, final: m.champTeam >= 0 });
      return;
    }
    m.winner = w;
    if (w >= 0) {
      m.players[w].score += 1;
      if (m.players[w].score >= m.target) m.champion = w;
    }
    push(m, { type: 'roundEnd', i: w });
  }

  /* ── The other games ─────────────────────────────────────────────────── */

  const THROWS = new Set(['ships', 'paint', 'king', 'coop']);

  function beatFor(m) {
    switch (m.mode) {
      case 'paint': return PAINT_BEAT;
      case 'king': return KING_BEAT;
      case 'coop': return 0.5;
      default: return beatNow(m);
    }
  }

  /* Each round's things for the game being played. */
  function setupMode(m) {
    const n = m.players.length;
    m.tally = new Float64Array(unitCount(m));
    m.trail = [];
    m.tgrid.head.fill(-1);   // empty: a 0 would point at a trail point that is not there
    m.stars = [];
    m.extras = []; m.extraWait = EXTRA_FIRST;
    switch (m.mode) {
      case 'paint':
        m.paint = new Int8Array(m.paintCols * m.paintRows).fill(-1);
        break;
      case 'tag':
        m.immune = new Float64Array(n);
        m.it = n ? Math.floor(m.rng() * n) : -1;
        m.fuse = TAG_FUSE;
        break;
      case 'collect': {
        const count = clamp(2 + Math.ceil(n / 2), 3, 6);
        for (let k = 0; k < count; k++) {
          const st = { x: 0, y: 0, live: false, wait: 0 };
          m.stars.push(st);
          spawnStar(m, st);
        }
        break;
      }
      case 'king':
        m.zone = { x: m.w / 2, y: m.h / 2, r: ZONE_R, next: ZONE_MOVE, holder: -1, contested: false };
        break;
      case 'coop':
        m.cannon = { angle: m.rng() * Math.PI * 2, beat: 1.5, burst: 12, dir: 1 };
        m.survived = 0;
        m.spares = COOP_SPARES;
        for (const s of m.ships) s.respawn = 0;
        break;
      case 'race':
        m.prog = new Int32Array(n);
        break;
      default: break;
    }
  }

  function grown(a, n, Type) {
    if (a.length >= n) return a;
    const b = new Type(n);
    b.set(a);
    return b;
  }

  /* The waiting room's players come and go: its counts follow. */
  function fitArrays(m) {
    const n = m.ships.length;
    m.tally = grown(m.tally, unitCount(m), Float64Array);
    m.immune = grown(m.immune, n, Float64Array);
    m.prog = grown(m.prog, n, Int32Array);
    if (m.it >= n) m.it = n ? 0 : -1;
    if (m.it < 0 && n && m.mode === 'tag') m.it = 0;
  }

  /* The first unit at or past a goal, or -1. */
  function reached(tally, goal) {
    for (let u = 0; u < tally.length; u++) if (tally[u] >= goal) return u;
    return -1;
  }

  /* The unit with the most, or -1 when two share it or no one has any. */
  function leader(tally) {
    let best = -1, bv = -Infinity, tie = false;
    for (let u = 0; u < tally.length; u++) {
      if (tally[u] > bv) { bv = tally[u]; best = u; tie = false; } else if (tally[u] === bv) tie = true;
    }
    return tie || bv <= 0 ? -1 : best;
  }

  /* A ship that meets an island or the cannon bounces off it, off its
     circle if it was on one. */
  function bounceObstacles(m, s) {
    let hit = false;
    for (const ob of m.obstacles) {
      let dx = s.x - ob.x, dy = s.y - ob.y;
      const d = Math.hypot(dx, dy), R = ob.r + SHIP_R;
      if (d >= R) continue;
      if (d < 1e-9) { dx = 1; dy = 0; } else { dx /= d; dy /= d; }
      s.x = ob.x + dx * R; s.y = ob.y + dy * R;
      if (s.mode === 'orbit') { s.mode = 'fly'; s.since = m.clock; }
      s.knock = m.clock;
      const vn = s.vx * dx + s.vy * dy;
      if (vn < 0) { s.vx -= 2 * vn * dx; s.vy -= 2 * vn * dy; }
      setSpeed(s, flySpeed(m, s));
      hit = true;
    }
    return hit;
  }

  /* Paint: ships paint the floor under them, and the blobs they throw
     paint a patch where they land, at a wall or when they have flown their
     way. The most of the floor when the time is up takes the round. */
  function paintStep(m, dt, live) {
    if (m.practice) fitArrays(m);
    for (const s of m.ships) if (s.alive) paintDisc(m, s.x, s.y, PAINT_SHIP_R, unitOf(m, s.i));
    const W = m.walls, r = BULLET_R;
    for (const b of m.bullets) {
      if (b.dead) continue;
      b.age += dt; b.x += b.vx * dt; b.y += b.vy * dt;
      const wall = b.x < W.x0 + r || b.x > W.x1 - r || b.y < W.y0 + r || b.y > W.y1 - r;
      if (wall || b.age >= b.life) {
        b.x = clamp(b.x, W.x0 + r, W.x1 - r); b.y = clamp(b.y, W.y0 + r, W.y1 - r);
        b.dead = true;
        paintDisc(m, b.x, b.y, PAINT_SPLAT_R, b.unit);
        push(m, { type: 'splat', i: b.owner, x: b.x, y: b.y });
      }
    }
    if (m.bullets.some(b => b.dead)) m.bullets = m.bullets.filter(b => !b.dead);
    if (live) ticks(m, PAINT_TIME - m.roundTime, PAINT_TICKS);
    if (live && m.roundTime >= PAINT_TIME) endRound(m, leader(m.tally));
  }

  /* The last seconds of a time that runs out, each said once. */
  function ticks(m, left, from) {
    const n = Math.ceil(left - 1e-9);
    if (n < 1 || n > from || n === m.ticked) return;
    m.ticked = n;
    push(m, { type: 'tick', n });
  }

  function paintDisc(m, x, y, r, unit) {
    const C = PAINT_CELL, cols = m.paintCols, rows = m.paintRows;
    const c0 = Math.max(0, Math.floor((x - r) / C)), c1 = Math.min(cols - 1, Math.floor((x + r) / C));
    const r0 = Math.max(0, Math.floor((y - r) / C)), r1 = Math.min(rows - 1, Math.floor((y + r) / C));
    for (let cy = r0; cy <= r1; cy++) {
      for (let cx = c0; cx <= c1; cx++) {
        const px = (cx + 0.5) * C - x, py = (cy + 0.5) * C - y;
        if (px * px + py * py > r * r) continue;
        const k = cy * cols + cx, was = m.paint[k];
        if (was === unit) continue;
        if (was >= 0) m.tally[was] -= 1;
        m.paint[k] = unit;
        m.tally[unit] += 1;
      }
    }
  }

  /* Tag: "it" passes on at a touch, never straight back; whoever holds it
     when the fuse burns out is out, and the fuse starts again for someone
     else. The last one left takes the round. */
  function tagPass(m, a, b) {
    let from = -1, to = -1;
    if (a === m.it && (m.immune[b] || 0) <= 0) { from = a; to = b; } else if (b === m.it && (m.immune[a] || 0) <= 0) { from = b; to = a; }
    if (from < 0) return;
    m.it = to;
    m.immune[from] = TAG_IMMUNE;
    const f = m.ships[from], t = m.ships[to];
    if (f.mode === 'fly') setSpeed(f, FLY_SPEED);
    if (t.mode === 'fly') setSpeed(t, FLY_SPEED * TAG_BOOST);
    push(m, { type: 'tag', from, to, x: t.x, y: t.y });
  }

  function newIt(m) {
    const alive = m.ships.filter(s => s.alive);
    if (!alive.length) { m.it = -1; return; }
    const s = alive[Math.floor(m.rng() * alive.length)];
    m.it = s.i;
    m.fuse = TAG_FUSE;
    m.immune.fill(0);
    if (s.mode === 'fly') setSpeed(s, FLY_SPEED * TAG_BOOST);
    push(m, { type: 'tag', from: -1, to: s.i, x: s.x, y: s.y });
  }

  function tagStep(m, dt, live) {
    if (m.practice) fitArrays(m);
    for (let k = 0; k < m.immune.length; k++) if (m.immune[k] > 0) m.immune[k] -= dt;
    if (!live) return;
    let alive = 0, last = -1;
    for (const s of m.ships) if (s.alive) { alive++; last = s.i; }
    if (alive <= 1) { endRound(m, alive === 1 ? last : -1); return; }
    if (m.it < 0 || !m.ships[m.it] || !m.ships[m.it].alive) newIt(m);
    m.fuse -= dt;
    ticks(m, m.fuse, TAG_TICKS);
    if (m.fuse > 0) return;
    const s = m.ships[m.it];
    s.alive = false;
    push(m, { type: 'die', i: s.i, by: -1, x: s.x, y: s.y, fuse: true });
    if (alive - 1 <= 1) {
      let w = -1;
      for (const o of m.ships) if (o.alive) w = o.i;
      endRound(m, w);
      return;
    }
    newIt(m);
  }

  /* Collect: stars to fly through, each back somewhere else a moment
     later; the first to so many takes the round. */
  function collectGoal(m) {
    return m.teamsOn ? 15 : COLLECT_GOAL;
  }

  function spawnStar(m, st) {
    const W = m.walls, e = 10;
    let best = null, bd = -1;
    for (let k = 0; k < 30; k++) {
      const x = W.x0 + e + m.rng() * (W.x1 - W.x0 - 2 * e), y = W.y0 + e + m.rng() * (W.y1 - W.y0 - 2 * e);
      let d = Infinity;
      for (const s of m.ships) if (s.alive) d = Math.min(d, Math.hypot(s.x - x, s.y - y));
      for (const o of m.stars) if (o !== st && o.live) d = Math.min(d, 1.5 * Math.hypot(o.x - x, o.y - y));
      if (d > bd) { bd = d; best = { x, y }; }
      if (d > 22) break;
    }
    st.x = best.x; st.y = best.y; st.live = true; st.wait = 0;
  }

  function collectStep(m, dt, live) {
    if (m.practice) fitArrays(m);
    const goal = collectGoal(m);
    if (live) {
      const w = reached(m.tally, goal);
      if (w >= 0) { endRound(m, w); return; }
    }
    for (const st of m.stars) {
      if (!st.live) {
        st.wait -= dt;
        if (st.wait <= 0) spawnStar(m, st);
        continue;
      }
      for (const s of m.ships) {
        if (!s.alive || Math.hypot(s.x - st.x, s.y - st.y) >= SHIP_R + STAR_R) continue;
        st.live = false; st.wait = STAR_WAIT;
        const u = unitOf(m, s.i);
        if (live) m.tally[u] += 1;
        push(m, { type: 'collect', i: s.i, x: st.x, y: st.y });
        if (live && m.tally[u] >= goal) { endRound(m, u); return; }
        break;
      }
    }
  }

  /* King of the circle: so many seconds in the circle, which moves now and
     then, takes the round; alone the time runs at full speed, with others
     there at half speed. Spheres knock others off their circles, and out of
     it, but hurt no one. */
  function moveZone(m) {
    const z = m.zone, W = m.walls, e = z.r + 4;
    let best = null, bd = -1;
    for (let k = 0; k < 20; k++) {
      const x = W.x0 + e + m.rng() * (W.x1 - W.x0 - 2 * e), y = W.y0 + e + m.rng() * (W.y1 - W.y0 - 2 * e);
      const d = Math.hypot(x - z.x, y - z.y);
      if (d > bd) { bd = d; best = { x, y }; }
      if (d > 30) break;
    }
    z.x = best.x; z.y = best.y; z.next = ZONE_MOVE;
    push(m, { type: 'zone', x: z.x, y: z.y });
  }

  function knock(m, s, b) {
    const sp = Math.hypot(b.vx, b.vy) || 1;
    if (s.mode === 'orbit') { s.mode = 'fly'; s.since = m.clock; }
    s.knock = m.clock;
    s.vx += (b.vx / sp) * KNOCK; s.vy += (b.vy / sp) * KNOCK;
    setSpeed(s, flySpeed(m, s));
    s.safe = 0.35;
    push(m, { type: 'knock', i: s.i, by: b.owner, x: s.x, y: s.y });
  }

  function kingStep(m, dt, live) {
    if (m.practice) fitArrays(m);
    moveBullets(m, dt);
    if (!m.practice) {
      fillGrid(m);
      if (live) hits(m);
      if (m.bullets.some(b => b.dead)) m.bullets = m.bullets.filter(b => !b.dead);
    }
    const z = m.zone;
    if (live) {
      const w = reached(m.tally, KING_GOAL);
      if (w >= 0) { endRound(m, w); return; }
      z.next -= dt;
      if (z.next <= 0) moveZone(m);
    }
    // alone in the circle a unit's time runs at full speed, with others there
    // at half speed for each, so a crowded circle is no stalemate
    const inside = new Set();
    for (const s of m.ships) if (s.alive && Math.hypot(s.x - z.x, s.y - z.y) < z.r) inside.add(unitOf(m, s.i));
    z.contested = inside.size > 1;
    z.holder = inside.size === 1 ? inside.values().next().value : -1;
    if (!live || !inside.size) return;
    for (const u of inside) m.tally[u] += inside.size > 1 ? dt / 2 : dt;
    const w = reached(m.tally, KING_GOAL);
    if (w >= 0) endRound(m, w);
  }

  /* Together: a cannon in the middle sprays the arena's spheres round and
     round, and now and then a burst comes from a wall at one of the ships.
     The players' own spheres destroy the arena's; a ship that is hit is
     back a while later, as long as anyone still flies. When the last one
     is hit, a spare ship brings them all back, while there is one; then it
     is over, and how long they lasted is the score. */
  function hazard(m, x, y, vx, vy) {
    if (m.bullets.length >= MAX_BULLETS) return;
    m.bullets.push({ id: m.nextId++, owner: -1, unit: -1, x, y, vx, vy, age: 0, life: COOP_LIFE, dead: false });
  }

  function wallBurst(m, speed) {
    const W = m.walls, side = Math.floor(m.rng() * 4), f = m.rng();
    let x, y;
    if (side === 0) { x = W.x0 + 2; y = W.y0 + f * (W.y1 - W.y0); } else if (side === 1) { x = W.x1 - 2; y = W.y0 + f * (W.y1 - W.y0); } else if (side === 2) { x = W.x0 + f * (W.x1 - W.x0); y = W.y0 + 2; } else { x = W.x0 + f * (W.x1 - W.x0); y = W.y1 - 2; }
    const alive = m.ships.filter(s => s.alive);
    const aim = alive.length ? alive[Math.floor(m.rng() * alive.length)] : { x: m.w / 2, y: m.h / 2 };
    const a = Math.atan2(aim.y - y, aim.x - x);
    for (const d of [-0.18, 0, 0.18]) hazard(m, x, y, Math.cos(a + d) * speed, Math.sin(a + d) * speed);
    push(m, { type: 'burst', x, y });
  }

  function revive(m, s) {
    const W = m.walls, e = ORBIT_R + SHIP_R + 4;
    let best = null, bd = -Infinity;
    for (let k = 0; k < 16; k++) {
      const x = W.x0 + e + m.rng() * (W.x1 - W.x0 - 2 * e), y = W.y0 + e + m.rng() * (W.y1 - W.y0 - 2 * e);
      let d = Math.hypot(x - m.w / 2, y - m.h / 2) - CANNON_R - 14;
      for (const b of m.bullets) if (b.unit === -1) d = Math.min(d, Math.hypot(b.x - x, b.y - y));
      if (d > bd) { bd = d; best = { x, y }; }
    }
    s.alive = true; s.mode = 'orbit'; s.cx = best.x; s.cy = best.y; s.th = m.rng() * Math.PI * 2; s.spin = m.spin;
    place(s);
    s.safe = 2; s.beat = 0.3; s.since = m.clock; s.respawn = 0;
    push(m, { type: 'revive', i: s.i, x: s.x, y: s.y });
    followHeld(m, s);
  }

  function coopStep(m, dt, live) {
    const c = m.cannon, cx = m.w / 2, cy = m.h / 2;
    if (live) {
      const f = Math.min(1, m.roundTime / 180);
      c.beat -= dt;
      if (c.beat <= 0) {
        c.beat += 1.1 + (0.2 - 1.1) * f;
        c.angle += 0.55 * c.dir;
        if (m.rng() < 0.03) c.dir = -c.dir;
        const sp = 10 + 7 * f, off = CANNON_R + BULLET_R + 0.5;
        hazard(m, cx + Math.cos(c.angle) * off, cy + Math.sin(c.angle) * off, Math.cos(c.angle) * sp, Math.sin(c.angle) * sp);
      }
      c.burst -= dt;
      if (c.burst <= 0) { c.burst += 10 + (3.5 - 10) * f; wallBurst(m, 14 + 5 * f); }
    }
    moveBullets(m, dt);
    // the players' spheres stop at the cannon
    for (const b of m.bullets) if (!b.dead && b.unit !== -1 && Math.hypot(b.x - cx, b.y - cy) < CANNON_R + BULLET_R) b.dead = true;
    if (!m.practice) {
      fillGrid(m);
      if (live) hits(m);
    }
    if (m.bullets.some(b => b.dead)) m.bullets = m.bullets.filter(b => !b.dead);
    if (!live) return;
    let alive = 0;
    for (const s of m.ships) if (s.alive) alive++;
    if (alive === 0 && m.ships.length && m.spares > 0) {
      // the last ship is hit: a spare brings everyone back at once
      m.spares -= 1;
      push(m, { type: 'spare', left: m.spares });
      for (const s of m.ships) revive(m, s);
      return;
    }
    if (alive === 0 && m.ships.length) {
      m.survived = m.roundTime;
      m.phase = 'roundEnd'; m.t = 0;
      push(m, { type: 'roundEnd', i: -1, coop: true, time: m.survived });
      return;
    }
    for (const s of m.ships) {
      if (s.alive) continue;
      s.respawn -= dt;
      if (s.respawn <= 0) revive(m, s);
    }
  }

  /* Light trails: every ship leaves a trail that destroys any ship that
     touches it, its own too once the trail is TRAIL_FRESH old (the newest
     bit is always under the ship). So a ship that goes round its circle
     meets its own trail before the turn is done: no one can circle for
     ever. Trails fade after a while; the last ship left takes the round. */
  function trailsStep(m, dt, live) {
    for (const s of m.ships) {
      if (!s.alive) continue;
      const l = s.trailAt;
      if (!l || Math.hypot(s.x - l.x, s.y - l.y) >= TRAIL_GAP) {
        m.trail.push({ x: s.x, y: s.y, t: m.clock, o: s.i });
        s.trailAt = { x: s.x, y: s.y };
      }
    }
    let drop = 0;
    while (drop < m.trail.length && (m.clock - m.trail[drop].t > TRAIL_LIFE || m.trail.length - drop > MAX_TRAIL)) drop++;
    if (drop) m.trail.splice(0, drop);
    const g = m.grid, tg = m.tgrid;
    tg.head.fill(-1);
    for (let k = 0; k < m.trail.length; k++) {
      const q = m.trail[k];
      const c = clamp(Math.floor(q.y / CELL), 0, g.rows - 1) * g.cols + clamp(Math.floor(q.x / CELL), 0, g.cols - 1);
      tg.next[k] = tg.head[c];
      tg.head[c] = k;
    }
    if (!live) return;
    for (const s of m.ships) {
      if (!s.alive || s.safe > 0) continue;
      const by = trailHit(m, s.x, s.y, s.i, SHIP_R + TRAIL_R);
      if (by < 0 || shielded(m, s, by)) continue;
      s.alive = false;
      if (by !== s.i && m.ships[by]) m.ships[by].kills += 1;
      push(m, { type: 'die', i: s.i, by, x: s.x, y: s.y });
    }
  }

  /* The nearest point of a trail that can destroy ship `self` within R of
     (x, y), `ahead` seconds from now (its own trail once it is old enough
     by then, none that has faded by then): its distance, or Infinity.
     trailHit gives the owner of one that touches it now, or -1. */
  function trailNearest(m, x, y, self, R, ahead) {
    const g = m.grid, tg = m.tgrid, now = m.clock + (ahead || 0);
    const cx = clamp(Math.floor(x / CELL), 0, g.cols - 1), cy = clamp(Math.floor(y / CELL), 0, g.rows - 1);
    let best = Infinity;
    for (let gy = Math.max(0, cy - 1); gy <= Math.min(g.rows - 1, cy + 1); gy++) {
      for (let gx = Math.max(0, cx - 1); gx <= Math.min(g.cols - 1, cx + 1); gx++) {
        for (let j = tg.head[gy * g.cols + gx]; j >= 0; j = tg.next[j]) {
          const q = m.trail[j];
          if (!q || now - q.t > TRAIL_LIFE || (q.o === self && now - q.t < TRAIL_FRESH)) continue;
          const d = Math.hypot(q.x - x, q.y - y);
          if (d < best) best = d;
        }
      }
    }
    return best <= R ? best : Infinity;
  }

  function trailHit(m, x, y, self, R) {
    const g = m.grid, tg = m.tgrid;
    const cx = clamp(Math.floor(x / CELL), 0, g.cols - 1), cy = clamp(Math.floor(y / CELL), 0, g.rows - 1);
    for (let gy = Math.max(0, cy - 1); gy <= Math.min(g.rows - 1, cy + 1); gy++) {
      for (let gx = Math.max(0, cx - 1); gx <= Math.min(g.cols - 1, cx + 1); gx++) {
        for (let j = tg.head[gy * g.cols + gx]; j >= 0; j = tg.next[j]) {
          const q = m.trail[j];
          if (!q || (q.o === self && m.clock - q.t < TRAIL_FRESH)) continue;
          if (Math.hypot(q.x - x, q.y - y) < R) return q.o;
        }
      }
    }
    return -1;
  }

  /* Race: checkpoints round an island in the middle, taken in turn, the
     way the ships turn (clockwise, or anticlockwise if the match is set up
     so); the first to three laps takes the round. */
  function makeCourse(m) {
    const cx = m.w / 2, cy = m.h / 2, rx = m.w / 2 - 15, ry = m.h / 2 - 15, a0 = Math.PI, dir = m.spin;
    const points = [];
    for (let k = 0; k < CHECKPOINTS; k++) {
      const a = a0 + dir * ((2 * Math.PI * k) / CHECKPOINTS);
      points.push({ x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry });
    }
    m.course = { cx, cy, rx, ry, a0, dir, points };
    m.obstacles = [{ x: cx, y: cy, r: Math.min(rx, ry) * 0.45 }];
  }

  /* The start: along the course just before the first checkpoint. */
  function gridCentres(m) {
    const c = m.course;
    return apart(m, m.players.map((p, k) => {
      const a = c.a0 - c.dir * (0.3 * (k + 1));
      return { x: c.cx + Math.cos(a) * c.rx, y: c.cy + Math.sin(a) * c.ry };
    }));
  }

  function nextCheck(m, i) {
    const pts = m.course.points, N = pts.length;
    return pts[(((m.prog[i] || 0) % N) + N) % N];
  }

  function raceStep(m, dt, live) {
    if (m.practice) fitArrays(m);
    const N = m.course.points.length, goal = N * LAPS;
    if (live) {
      for (let i = 0; i < m.prog.length; i++) if (m.prog[i] >= goal) { endRound(m, i); return; }
    }
    for (const s of m.ships) {
      if (!s.alive) continue;
      const q = nextCheck(m, s.i);
      if (Math.hypot(s.x - q.x, s.y - q.y) >= SHIP_R + CHECK_R) continue;
      m.prog[s.i] += 1;
      const done = live && m.prog[s.i] >= goal;
      push(m, { type: 'gate', i: s.i, k: (m.prog[s.i] - 1) % N, lap: Math.floor(m.prog[s.i] / N), x: q.x, y: q.y, done, at: m.roundTime });
      if (done) { endRound(m, s.i); return; }
    }
  }

  /* The last ship's extras: now and then one comes up well away from the
     ships, and the first ship to fly through it has it. They keep inside
     the walls as these close in. */
  function extrasStep(m, dt) {
    const W = m.walls, e = EXTRA_R + 1;
    for (const q of m.extras) {
      q.age += dt;
      q.x = clamp(q.x, W.x0 + e, W.x1 - e); q.y = clamp(q.y, W.y0 + e, W.y1 - e);
      if (q.age >= EXTRA_LIFE) { q.gone = true; continue; }
      for (const s of m.ships) {
        if (!s.alive || Math.hypot(s.x - q.x, s.y - q.y) >= SHIP_R + EXTRA_R) continue;
        q.gone = true;
        takeExtra(m, s, q);
        break;
      }
    }
    if (m.extras.some(q => q.gone)) m.extras = m.extras.filter(q => !q.gone);
    m.extraWait -= dt;
    if (m.extraWait > 0) return;
    m.extraWait = EXTRA_EVERY;
    m.extras.push(newExtra(m));
  }

  function newExtra(m) {
    const W = m.walls, e = EXTRA_R + 5;
    let best = null, bd = -1;
    for (let k = 0; k < 20; k++) {
      const x = W.x0 + e + m.rng() * (W.x1 - W.x0 - 2 * e), y = W.y0 + e + m.rng() * (W.y1 - W.y0 - 2 * e);
      let d = Infinity;
      for (const s of m.ships) if (s.alive) d = Math.min(d, Math.hypot(s.x - x, s.y - y));
      for (const o of m.extras) d = Math.min(d, Math.hypot(o.x - x, o.y - y));
      if (d > bd) { bd = d; best = { x, y }; }
    }
    return { kind: EXTRAS[Math.floor(m.rng() * EXTRAS.length)], x: best.x, y: best.y, age: 0, gone: false };
  }

  function takeExtra(m, s, q) {
    push(m, { type: 'extra', i: s.i, kind: q.kind, x: q.x, y: q.y });
    if (q.kind === 'shield') s.shield = true;
    else if (q.kind === 'triple') s.triple = TRIPLE_TIME;
    else {
      const u = unitOf(m, s.i);
      m.bullets = m.bullets.filter(b => b.unit === u || Math.hypot(b.x - s.x, b.y - s.y) > SWEEP_R);
    }
  }

  /* ── The computer players ────────────────────────────────────────────── */

  const SEEN = new Float64Array(128);

  /* The turns a ship can make now (as turn() takes them): with one button,
     what a tap does (off its circle, or onto one the match's way); with
     two, off its circle or onto one the other way, or from a flight onto
     one either way. */
  const T_OFF = [0], T_CW = [1], T_CCW = [-1], T_OFF_CW = [0, -1], T_OFF_CCW = [0, 1], T_EITHER = [1, -1];
  function turnsFrom(m, orbit, spin) {
    if (m.buttons === 1) return orbit ? T_OFF : m.spin === 1 ? T_CW : T_CCW;
    return orbit ? (spin === 1 ? T_OFF_CW : T_OFF_CCW) : T_EITHER;
  }

  /* The turn a tap makes now. */
  function tapTurn(m, s) {
    return s.mode === 'orbit' ? 0 : m.spin;
  }

  /* Where ship s will be every dt seconds up to H: as it goes (d null), or
     after the turn d now. A straight flight is folded back in at the walls;
     a circle cut by a wall is followed as if it were not (enough to dodge
     by). */
  function foresee(m, s, d, H, dt) {
    let mode = s.mode, x = s.x, y = s.y, vx = s.vx, vy = s.vy, cx = s.cx, cy = s.cy, th = s.th, spin = s.spin;
    if (d === 0) {
      if (mode === 'orbit') { const k = FLY_SPEED / ORBIT_SPEED; vx *= k; vy *= k; mode = 'fly'; }
    } else if (d != null && !(mode === 'orbit' && spin === d)) {
      const c = centreFor(x, y, vx, vy, d); cx = c.x; cy = c.y; th = c.th; spin = d; mode = 'orbit';
    }
    const W = m.walls;
    let n = 0;
    for (let k = 1; k * dt <= H + 1e-9 && n < SEEN.length; k++) {
      const t = k * dt;
      if (mode === 'orbit') {
        const a = th + spin * OMEGA * t;
        SEEN[n++] = clamp(cx + ORBIT_R * Math.cos(a), W.x0 + SHIP_R, W.x1 - SHIP_R);
        SEEN[n++] = clamp(cy + ORBIT_R * Math.sin(a), W.y0 + SHIP_R, W.y1 - SHIP_R);
      } else {
        SEEN[n++] = fold(x + vx * t, W.x0 + SHIP_R, W.x1 - SHIP_R);
        SEEN[n++] = fold(y + vy * t, W.y0 + SHIP_R, W.y1 - SHIP_R);
      }
    }
    return n / 2;
  }

  /* How close the spheres that can hit s come to it in the next H seconds,
     as it goes (d null) or after the turn d now. */
  function danger(m, s, d, H) {
    const dt = 0.08;
    const pts = foresee(m, s, d, H, dt);
    const W = m.walls;
    const reach = SHIP_R + BULLET_R, near = 3.2;
    const far = (BULLET_SPEED + FLY_SPEED) * H + reach + near;
    let sum = 0;
    for (const b of m.bullets) {
      if (b.dead || !harms(m, b, s)) continue;
      if (Math.abs(b.x - s.x) > far || Math.abs(b.y - s.y) > far) continue;
      for (let k = 0; k < pts; k++) {
        const t = (k + 1) * dt;
        if (b.age + t >= b.life) break;
        const bx = fold(b.x + b.vx * t, W.x0 + BULLET_R, W.x1 - BULLET_R);
        const by = fold(b.y + b.vy * t, W.y0 + BULLET_R, W.y1 - BULLET_R);
        const gap = Math.hypot(bx - SEEN[2 * k], by - SEEN[2 * k + 1]) - reach;
        if (gap < near) sum += (gap <= 0 ? 1.5 : 1 - gap / near) * (t < 0.45 ? 1 : 0.6);
      }
    }
    return sum;
  }

  /* Room for a whole circle turning d if the ship took one now. */
  function roomToCircle(m, s, d) {
    const c = centreFor(s.x, s.y, s.vx, s.vy, d), W = m.walls, e = ORBIT_R + SHIP_R + 1;
    return c.x > W.x0 + e && c.x < W.x1 - e && c.y > W.y0 + e && c.y < W.y1 - e;
  }

  /* A flying ship's turn onto a circle with room for it, or null: with one
     button the match's way; with two the side with the more room. */
  function roomTurn(m, s) {
    if (m.buttons === 1) return roomToCircle(m, s, m.spin) ? m.spin : null;
    const W = m.walls, e = ORBIT_R + SHIP_R + 1;
    let best = null, room = 0;
    for (const d of T_EITHER) {
      const c = centreFor(s.x, s.y, s.vx, s.vy, d);
      const r = Math.min(c.x - W.x0, W.x1 - c.x, c.y - W.y0, W.y1 - c.y) - e;
      if (r > room) { room = r; best = d; }
    }
    return best;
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
      if (!o.alive || o === s || (m.teamsOn && unitOf(m, o.i) === unitOf(m, s.i))) continue;
      const d = Math.hypot(o.x - s.x, o.y - s.y);
      if (d < bestD) { bestD = d; best = o; }
    }
    const toward = (tx, ty) => { const d = Math.hypot(tx - s.x, ty - s.y) || 1; return ((tx - s.x) * ux + (ty - s.y) * uy) / d; };
    if (best && bestD > 30 && toward(best.x, best.y) > 0.8) return true;
    return toward((W.x0 + W.x1) / 2, (W.y0 + W.y1) / 2) > 0.85;
  }

  /* What computer player i does at this step: a turn (1, -1 or 0, as
     turn() takes them; with one button, the turn a tap makes) or null for
     nothing. It decides every `think` seconds or so and acts `react`
     seconds after deciding. Call it, or botPlay, once a step before
     step(). */
  function botMove(m, i) {
    const p = m.players[i], s = m.ships[i];
    if (!p || !p.bot || !s || !s.alive || m.phase === 'countdown') return null;
    const B = BOTS[p.bot] || BOTS.normal;
    const mind = s.mind || (s.mind = { next: 0, at: -1, d: 0 });
    const now = m.clock;
    if (mind.at >= 0) {
      if (now < mind.at) return null;
      mind.at = -1;
      return mind.d;
    }
    if (now < mind.next) return null;
    mind.next = now + B.think * (0.7 + 0.6 * m.rng());
    if (m.rng() < B.miss) return null;
    let d;
    switch (m.mode) {
      case 'ball': d = footballMove(m, s, B, now); break;
      case 'trails': d = trailMove(m, s, B, now); break;
      case 'paint': d = valueMove(m, s, B, now, paintValue, paintTarget(m, s)); break;
      case 'tag': d = valueMove(m, s, B, now, tagValue, tagTarget(m, s)); break;
      case 'collect': d = valueMove(m, s, B, now, collectValue, nearestStar(m, s)); break;
      case 'king': d = valueMove(m, s, B, now, kingValue, m.zone); break;
      case 'race': d = valueMove(m, s, B, now, raceValue, nextCheck(m, s.i)); break;
      default: d = dangerMove(m, s, B, now);   // the last ship, and together against the arena
    }
    if (d != null) { mind.at = now + B.react * (0.6 + 0.8 * m.rng()); mind.d = d; }
    return null;
  }

  /* Computer player i plays this step: true when it changed its ship's
     course. With one button, what it decided lands as a tap, whatever a
     tap does by then; with two, as the turn it chose. */
  function botPlay(m, i) {
    const d = botMove(m, i);
    if (d == null) return false;
    if (m.buttons === 1) return tap(m, i);
    if (!turn(m, i, d)) return false;
    m.ships[i].taps += 1;
    return true;
  }

  /* Nothing pressing: a flying ship circles again where there is room (or
     after a while anyway), and a circling one sets off now and then when
     the way leads somewhere. A turn, or null. */
  function calm(m, s, B, now) {
    const flown = now - s.since;
    if (s.mode === 'fly') {
      if (!(flown > B.flyMin)) return null;
      if (m.buttons === 1) return roomToCircle(m, s, m.spin) || flown > 2.5 ? m.spin : null;
      const d = roomTurn(m, s);
      return d != null ? d : flown > 2.5 ? m.spin : null;
    }
    return flown > 1 && m.rng() < B.roam * B.think && headingWell(m, s) ? 0 : null;
  }

  /* Where ball b will be in t seconds, slowing down, folded back in at the
     walls (goals and posts left out: enough to aim by). */
  function ballAt(m, b, t) {
    const f = (1 - Math.exp(-BALL_DRAG * t)) / BALL_DRAG;
    return { x: fold(b.x + b.vx * f, BALL_R, m.w - BALL_R), y: fold(b.y + b.vy * f, BALL_R, m.h - BALL_R) };
  }

  /* Ship s's path every dt seconds up to H, with presses at the given
     times (seconds from now), bouncing off the walls as step() would: the
     turns in `turns` (as turn() takes them), or with none given taps. */
  const NONE = [];
  function plan(m, s, times, H, dt, turns) {
    let mode = s.mode, x = s.x, y = s.y, vx = s.vx, vy = s.vy, cx = s.cx, cy = s.cy, th = s.th, spin = s.spin;
    const W = m.walls, r = SHIP_R;
    let next = 0, n = 0;
    for (let k = 1; k * dt <= H + 1e-9 && n < SEEN.length; k++) {
      while (next < times.length && times[next] <= (k - 1) * dt + 1e-9) {
        const d = turns ? turns[next] : mode === 'orbit' ? 0 : m.spin;
        if (d === 0) {
          if (mode === 'orbit') { const sp = Math.hypot(vx, vy) || 1; vx *= FLY_SPEED / sp; vy *= FLY_SPEED / sp; mode = 'fly'; }
        } else if (!(mode === 'orbit' && spin === d)) {
          const c = centreFor(x, y, vx, vy, d); cx = c.x; cy = c.y; th = c.th; spin = d; mode = 'orbit';
        }
        next++;
      }
      if (mode === 'orbit') {
        th += spin * OMEGA * dt;
        x = cx + ORBIT_R * Math.cos(th); y = cy + ORBIT_R * Math.sin(th);
        vx = -spin * ORBIT_SPEED * Math.sin(th); vy = spin * ORBIT_SPEED * Math.cos(th);
      } else { x += vx * dt; y += vy * dt; }
      let hit = false;
      if (x < W.x0 + r) { x = W.x0 + r; if (vx < 0) vx = -vx; hit = true; } else if (x > W.x1 - r) { x = W.x1 - r; if (vx > 0) vx = -vx; hit = true; }
      if (y < W.y0 + r) { y = W.y0 + r; if (vy < 0) vy = -vy; hit = true; } else if (y > W.y1 - r) { y = W.y1 - r; if (vy > 0) vy = -vy; hit = true; }
      for (const ob of m.obstacles) {
        let ox = x - ob.x, oy = y - ob.y;
        const d = Math.hypot(ox, oy), R = ob.r + r;
        if (d >= R || d < 1e-9) continue;
        ox /= d; oy /= d;
        x = ob.x + ox * R; y = ob.y + oy * R;
        const vn = vx * ox + vy * oy;
        if (vn < 0) { vx -= 2 * vn * ox; vy -= 2 * vn * oy; }
        hit = true;
      }
      if (hit && mode === 'orbit') { const sp = Math.hypot(vx, vy) || 1; vx *= FLY_SPEED / sp; vy *= FLY_SPEED / sp; mode = 'fly'; }
      SEEN[n++] = x; SEEN[n++] = y;
    }
    return n / 2;
  }

  /* The ways a computer player may press next, after its reaction time r:
     once, or twice a moment apart; [times, turns], the turns null for taps
     (one button), or each a turn the ship can make by then (two). */
  const SECONDS = [null, 0.25, 0.5, 0.75];
  function plansFrom(m, s, r) {
    const out = [];
    if (m.buttons === 1) {
      for (const second of SECONDS) out.push([second === null ? [r] : [r, r + second], null]);
      return out;
    }
    for (const a of turnsFrom(m, s.mode === 'orbit', s.spin)) {
      out.push([[r], [a]]);
      const then = turnsFrom(m, a !== 0, a === 0 ? s.spin : a);
      for (const second of SECONDS) {
        if (second !== null) for (const b of then) out.push([[r, r + second], [a, b]]);
      }
    }
    return out;
  }

  /* How good the next H seconds look for ship s in football with presses
     at these times: the first touch of a ball, the better the more it
     sends the ball towards the goal to score in and the sooner, and worse
     the more it sends a ball towards its own goal, the nearer that goal the
     worse. With no touch, the nearer the ship comes to the spot behind a
     ball (seen from the goal to score in), the better. */
  function planValue(m, s, times, H, turns) {
    const dt = 0.06;
    const n = plan(m, s, times, H, dt, turns);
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
    return planValue(m, s, tapNow ? [0] : NONE, H, null);
  }

  /* A computer at football weighs going on against pressing (after its
     reaction time), once or twice a moment apart: off a circle and onto
     another through the ball. */
  function footballMove(m, s, B, now) {
    const flown = now - s.since;
    if (!m.balls.some(b => b.live)) return s.mode === 'fly' && flown > B.flyMin ? roomTurn(m, s) : null;
    const H = B.horizon + 0.3, r = B.react;
    const keep = planValue(m, s, NONE, H, null);
    let best = -Infinity, first = null;
    for (const [times, turns] of plansFrom(m, s, r)) {
      const v = planValue(m, s, times, H, turns);
      if (v > best) { best = v; first = turns ? turns[0] : tapTurn(m, s); }
    }
    if (best > keep + 0.15) return first;
    // circling with no good touch coming: set off when the way points at the ball
    if (s.mode === 'orbit' && flown > 0.6 && keep < 0.3 && aimWell(m, s, r)) return 0;
    // flying on with no ball ahead: circle again where there is room
    return s.mode === 'fly' && keep < -1.2 && flown > 2 * B.flyMin ? roomTurn(m, s) : null;
  }

  /* Whether a circling ship, after `lead` seconds more on its circle, goes
     straight at the nearest ball (when a touch from there sends it towards
     the goal to score in) or at the spot behind it. */
  function aimWell(m, s, lead) {
    const team = m.players[s.i] ? m.players[s.i].team : 0;
    const aim = goalCentre(m, 1 - team);
    const th = s.th + s.spin * OMEGA * lead;
    const x = s.cx + ORBIT_R * Math.cos(th), y = s.cy + ORBIT_R * Math.sin(th);
    const ux = -s.spin * Math.sin(th), uy = s.spin * Math.cos(th);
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

  /* ── The computer players in the other games ─────────────────────────── */

  /* The first time the path in SEEN (n places, dt apart) comes within R of
     a point moving at (vx, vy) from (x, y): { t }, or t -1 and the nearest
     it comes, { d }. */
  function touchFirst(n, dt, x, y, R, vx, vy) {
    let best = Infinity;
    for (let k = 0; k < n; k++) {
      const t = (k + 1) * dt;
      const d = Math.hypot(SEEN[2 * k] - (x + (vx || 0) * t), SEEN[2 * k + 1] - (y + (vy || 0) * t));
      if (d < R) return { t, d: 0 };
      if (d < best) best = d;
    }
    return { t: -1, d: best };
  }

  function collectValue(m, s, n, dt) {
    let v = -Infinity;
    for (const st of m.stars) {
      if (!st.live) continue;
      const q = touchFirst(n, dt, st.x, st.y, SHIP_R + STAR_R);
      v = Math.max(v, q.t >= 0 ? 3 - 0.6 * q.t : -q.d / 30);
    }
    return v === -Infinity ? 0 : v;
  }

  function raceValue(m, s, n, dt) {
    const q0 = nextCheck(m, s.i);
    const q = touchFirst(n, dt, q0.x, q0.y, SHIP_R + CHECK_R);
    return q.t >= 0 ? 3 - 0.6 * q.t : -q.d / 30;
  }

  function kingValue(m, s, n) {
    const z = m.zone;
    let inside = 0, near = Infinity;
    for (let k = 0; k < n; k++) {
      const d = Math.hypot(SEEN[2 * k] - z.x, SEEN[2 * k + 1] - z.y);
      if (d < z.r - 1) inside++;
      if (d < near) near = d;
    }
    return inside ? 1 + (2 * inside) / n : -(near - z.r) / 30;
  }

  function paintValue(m, s, n, dt, target) {
    const u = unitOf(m, s.i), C = PAINT_CELL, seen = new Set();
    let gain = 0;
    for (let k = 0; k < n; k++) {
      const cx = Math.floor(SEEN[2 * k] / C), cy = Math.floor(SEEN[2 * k + 1] / C);
      if (cx < 0 || cy < 0 || cx >= m.paintCols || cy >= m.paintRows) continue;
      const key = cy * m.paintCols + cx;
      if (seen.has(key)) continue;
      seen.add(key);
      const o = m.paint[key];
      if (o !== u) gain += o < 0 ? 1 : 1.3;
    }
    if (gain > 0) return gain / 8;
    return target ? -touchFirst(n, dt, target.x, target.y, 0).d / 30 : 0;
  }

  /* The nearest square not in this player's colour (every other one looked at). */
  function paintTarget(m, s) {
    const u = unitOf(m, s.i), C = PAINT_CELL;
    let best = null, bd = Infinity;
    for (let cy = 0; cy < m.paintRows; cy += 2) {
      for (let cx = 0; cx < m.paintCols; cx += 2) {
        if (m.paint[cy * m.paintCols + cx] === u) continue;
        const x = (cx + 0.5) * C, y = (cy + 0.5) * C, d = Math.hypot(x - s.x, y - s.y);
        if (d < bd) { bd = d; best = { x, y }; }
      }
    }
    return best;
  }

  /* "It" chases the nearest it may tag; the others keep away from "it". */
  function tagValue(m, s, n, dt) {
    if (m.it === s.i) {
      let v = -Infinity;
      for (const o of m.ships) {
        if (!o.alive || o === s || (m.immune[o.i] || 0) > 0) continue;
        const q = touchFirst(n, dt, o.x, o.y, 2 * SHIP_R + 0.5, o.vx, o.vy);
        v = Math.max(v, q.t >= 0 ? 3 - 0.6 * q.t : -q.d / 30);
      }
      return v === -Infinity ? 0 : v;
    }
    const it = m.ships[m.it];
    if (!it || !it.alive) return 0;
    const q = touchFirst(n, dt, it.x, it.y, 2 * SHIP_R + 1.5, it.vx, it.vy);
    return q.t >= 0 ? -3 + 0.5 * q.t : Math.min(q.d, 40) / 20 - 1;
  }

  function tagTarget(m, s) {
    if (m.it !== s.i) return null;
    let best = null, bd = Infinity;
    for (const o of m.ships) {
      if (!o.alive || o === s || (m.immune[o.i] || 0) > 0) continue;
      const d = Math.hypot(o.x - s.x, o.y - s.y);
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  }

  function nearestStar(m, s) {
    let best = null, bd = Infinity;
    for (const st of m.stars) {
      if (!st.live) continue;
      const d = Math.hypot(st.x - s.x, st.y - s.y);
      if (d < bd) { bd = d; best = st; }
    }
    return best;
  }

  /* Presses judged by a game's worth of paths, as football's are: going
     on, or a press after the reaction time, alone or with a second one;
     then setting off at a target when the way points at it. */
  function valueMove(m, s, B, now, valueFn, target) {
    const H = B.horizon + 0.3, r = B.react, dt = 0.06;
    const keep = valueFn(m, s, plan(m, s, NONE, H, dt, null), dt, target);
    let best = -Infinity, first = null;
    for (const [times, turns] of plansFrom(m, s, r)) {
      const v = valueFn(m, s, plan(m, s, times, H, dt, turns), dt, target);
      if (v > best) { best = v; first = turns ? turns[0] : tapTurn(m, s); }
    }
    if (best > keep + 0.15) return first;
    const flown = now - s.since;
    if (target && s.mode === 'orbit' && flown > 0.6 && keep < 0.3 && aimAt(m, s, r, target.x, target.y)) return 0;
    return s.mode === 'fly' && keep < -1.2 && flown > 2 * B.flyMin ? roomTurn(m, s) : null;
  }

  /* Whether a circling ship, `lead` seconds on, goes straight at (tx, ty). */
  function aimAt(m, s, lead, tx, ty) {
    const th = s.th + s.spin * OMEGA * lead;
    const x = s.cx + ORBIT_R * Math.cos(th), y = s.cy + ORBIT_R * Math.sin(th);
    const ux = -s.spin * Math.sin(th), uy = s.spin * Math.cos(th);
    const dx = tx - x, dy = ty - y, d = Math.hypot(dx, dy) || 1;
    return (dx * ux + dy * uy) / d > 0.94;
  }

  /* The last ship's way, and together's: dodge the spheres that can hurt,
     by the turn that takes the ship furthest from them. */
  function dangerMove(m, s, B, now) {
    if (m.practice || m.phase !== 'play') return calm(m, s, B, now);
    const stay = danger(m, s, null, B.horizon);
    let go = Infinity, gd = null;
    for (const d of turnsFrom(m, s.mode === 'orbit', s.spin)) {
      const v = danger(m, s, d, B.horizon);
      if (v < go) { go = v; gd = d; }
    }
    if (stay > 0.25 && go < stay * 0.5) return gd;
    if (m.buttons === 1) return stay < 0.05 && go < 0.3 ? unhurried(m, s, B, now) : null;
    if (stay >= 0.05) return null;
    const c = unhurried(m, s, B, now);
    return c != null && danger(m, s, c, B.horizon) < 0.3 ? c : null;
  }

  /* Nothing near that hurts: off the circle when the way there leads
     through an extra, straight on while one lies ahead, and otherwise as
     calm() has it. */
  function unhurried(m, s, B, now) {
    if (m.extras.length) {
      const orbit = s.mode === 'orbit', th = s.th + s.spin * OMEGA * B.react;
      const c = Math.cos(th), n = Math.sin(th), sp = Math.hypot(s.vx, s.vy) || 1;
      const x = orbit ? s.cx + ORBIT_R * c : s.x, y = orbit ? s.cy + ORBIT_R * n : s.y;
      const ux = orbit ? -s.spin * n : s.vx / sp, uy = orbit ? s.spin * c : s.vy / sp;
      for (const q of m.extras) {
        const dx = q.x - x, dy = q.y - y;
        if (dx * ux + dy * uy > 0 && Math.abs(dx * uy - dy * ux) < EXTRA_R) return orbit ? 0 : null;
      }
    }
    return calm(m, s, B, now);
  }

  /* Light trails: a search for a way through the next couple of seconds
     (BOTS' `trail`). Presses come at moments TRAIL_SEG apart, the first
     after the reaction time, and at least TRAIL_TAPS apart (a computer
     cannot press quicker), each one of the turns the ship can make; a way
     lasts while the ship stays out of every trail's reach: the others'
     (and where they will have laid theirs by then, if they go on as they
     go), its own as old as it will be by then, and the trail it lays on
     the way itself. The path so far is kept in TX, TY (one place every
     TRAIL_DT), shared by the ways that start alike. */
  const TRAIL_SEG = 0.25, TRAIL_DT = 0.0625, TRAIL_TAPS = 0.5, TRAIL_GUESS = 1;
  const TX = new Float64Array(256), TY = new Float64Array(256);
  // where the other ships will lay their trails next, if they go on as they go: x, y, when
  const OX = new Float64Array(512), OY = new Float64Array(512), OT = new Float64Array(512);
  let ON = 0;

  /* The other ships' next TRAIL_GUESS seconds, as if no one pressed. */
  function guessOthers(m, s) {
    ON = 0;
    const W = m.walls, r = SHIP_R;
    for (const o of m.ships) {
      if (o === s || !o.alive) continue;
      const st = trailState(o);
      for (let t = TRAIL_DT; t <= TRAIL_GUESS + 1e-9 && ON < OX.length; t += TRAIL_DT) {
        if (st.orbit) {
          st.th += st.spin * OMEGA * TRAIL_DT;
          st.x = st.cx + ORBIT_R * Math.cos(st.th); st.y = st.cy + ORBIT_R * Math.sin(st.th);
        } else {
          st.x += st.vx * TRAIL_DT; st.y += st.vy * TRAIL_DT;
          if (st.x < W.x0 + r || st.x > W.x1 - r) { st.vx = -st.vx; st.x = clamp(st.x, W.x0 + r, W.x1 - r); }
          if (st.y < W.y0 + r || st.y > W.y1 - r) { st.vy = -st.vy; st.y = clamp(st.y, W.y0 + r, W.y1 - r); }
        }
        OX[ON] = st.x; OY[ON] = st.y; OT[ON] = t; ON++;
      }
    }
  }

  function trailState(s) {
    return { orbit: s.mode === 'orbit', x: s.x, y: s.y, vx: s.vx, vy: s.vy, cx: s.cx, cy: s.cy, th: s.th, spin: s.spin };
  }

  /* State st after the turn d, as turn() makes it. */
  function trailTurn(st, d) {
    if (d === 0) {
      if (!st.orbit) return;
      const sp = Math.hypot(st.vx, st.vy) || 1;
      st.vx *= FLY_SPEED / sp; st.vy *= FLY_SPEED / sp; st.orbit = false;
    } else if (!(st.orbit && st.spin === d)) {
      const c = centreFor(st.x, st.y, st.vx, st.vy, d);
      st.cx = c.x; st.cy = c.y; st.th = c.th; st.spin = d; st.orbit = true;
    }
  }

  /* State st moved on T seconds from t, its places from TX[k] on, bouncing
     off the walls as step() would. Out: where it got to (k, t) and the
     narrowest gap to a trail on the way; true if a trail destroys it. */
  function trailAdvance(m, s, st, k, t, T, out) {
    const W = m.walls, r = SHIP_R, reach = SHIP_R + TRAIL_R, look = reach + 3;
    const lag = Math.ceil(TRAIL_FRESH / TRAIL_DT - 1e-9);
    const n = Math.max(1, Math.round(T / TRAIL_DT));
    let narrow = Infinity;
    for (let j = 0; j < n && k < TX.length; j++) {
      t += TRAIL_DT;
      if (st.orbit) {
        st.th += st.spin * OMEGA * TRAIL_DT;
        st.x = st.cx + ORBIT_R * Math.cos(st.th); st.y = st.cy + ORBIT_R * Math.sin(st.th);
        st.vx = -st.spin * ORBIT_SPEED * Math.sin(st.th); st.vy = st.spin * ORBIT_SPEED * Math.cos(st.th);
      } else { st.x += st.vx * TRAIL_DT; st.y += st.vy * TRAIL_DT; }
      let hit = false;
      if (st.x < W.x0 + r) { st.x = W.x0 + r; if (st.vx < 0) st.vx = -st.vx; hit = true; } else if (st.x > W.x1 - r) { st.x = W.x1 - r; if (st.vx > 0) st.vx = -st.vx; hit = true; }
      if (st.y < W.y0 + r) { st.y = W.y0 + r; if (st.vy < 0) st.vy = -st.vy; hit = true; } else if (st.y > W.y1 - r) { st.y = W.y1 - r; if (st.vy > 0) st.vy = -st.vy; hit = true; }
      if (hit && st.orbit) { const sp = Math.hypot(st.vx, st.vy) || 1; st.vx *= FLY_SPEED / sp; st.vy *= FLY_SPEED / sp; st.orbit = false; }
      const q = trailNearest(m, st.x, st.y, s.i, look, t);
      let gap = q === Infinity ? look - reach : q - reach;
      for (let i = 0; i + lag <= k; i++) {   // what it lays on the way, once old enough to hurt
        const d = Math.hypot(TX[i] - st.x, TY[i] - st.y) - reach;
        if (d < gap) gap = d;
      }
      for (let i = 0; i < ON; i++) {   // what the others will have laid by then
        if (OT[i] > t) continue;
        const dx = OX[i] - st.x, dy = OY[i] - st.y;
        if (dx > look || dx < -look || dy > look || dy < -look) continue;
        const d = Math.hypot(dx, dy) - reach;
        if (d < gap) gap = d;
      }
      TX[k] = st.x; TY[k] = st.y; k++;
      if (gap < narrow) narrow = gap;
      if (gap <= 0.3) { out.k = k; out.t = t; out.gap = narrow; return true; }
    }
    out.k = k; out.t = t; out.gap = narrow;
    return false;
  }

  /* The worth of the best way on from state st at time t. One that ends in
     a trail is worth less the sooner; one that lasts to H is worth the room
     it keeps to the trails on the way, the way clear ahead at its end, and
     going round the arena the way the ships turn near the walls: a ship
     that only ever turns one way lasts by going round in big loops, longer
     than a trail lasts, rather than curling into its own (with two buttons
     either way round will do). Each press costs a little, or the ship
     dithers on and off its circle and curls up all the same. With two
     buttons a way has two presses at most, and after its first second
     only the turns one button would make (off a circle, or onto one the
     way the ship turned last): the search is then about as big as with
     one button, rather than seven times as big. */
  function trailWay(m, s, st, k, t, lastTap, taps, gap, H) {
    if (t >= H - 1e-9) {
      return 0.5 * Math.min(gap, 3) + 0.03 * clearAhead(m, s, st, k, t) + roundAbout(m, st) + lane(m, st) - 0.2 * taps;
    }
    // presses a quarter of a second apart for the next 1.5 s, half a second apart after that
    const two = m.buttons === 2;
    const canTap = taps < (two ? 2 : 3) && t - lastTap >= TRAIL_TAPS - 1e-9 && (t < 1.5 || Math.round(t / TRAIL_SEG) % 2 === 0);
    const T = Math.min(TRAIL_SEG, H - t);
    let best = -Infinity;
    // going on first, then each turn the ship can make
    let turns = canTap ? turnsFrom(m, st.orbit, st.spin) : NONE;
    if (two && canTap && t > 1) turns = st.orbit ? T_OFF : st.spin === 1 ? T_CW : T_CCW;
    for (let j = -1; j < turns.length; j++) {
      const st2 = Object.assign({}, st), out = {};
      if (j >= 0) trailTurn(st2, turns[j]);
      const dead = trailAdvance(m, s, st2, k, t, T, out);
      const v = dead ? -100 + 10 * out.t
        : trailWay(m, s, st2, out.k, out.t, j >= 0 ? t : lastTap, taps + (j >= 0 ? 1 : 0), Math.min(gap, out.gap), H);
      if (v > best) best = v;
    }
    return best;
  }

  /* Up to 0: how far state st is from the lane round the arena that keeps
     a circle's room (and a little) to the nearest wall. */
  function lane(m, st) {
    const W = m.walls, d = Math.min(st.x - W.x0, W.x1 - st.x, st.y - W.y0, W.y1 - st.y);
    return -Math.abs(d - (ORBIT_R + SHIP_R + 2)) / 20;
  }

  /* Between -1 and 1: how well state st heads round the middle of the
     arena the way the ships turn (as drawn, the screen's y pointing down);
     with two buttons, between 0 and 1, either way round. */
  function roundAbout(m, st) {
    const W = m.walls, dx = st.x - (W.x0 + W.x1) / 2, dy = st.y - (W.y0 + W.y1) / 2;
    const r = Math.hypot(dx, dy), sp = Math.hypot(st.vx, st.vy);
    if (r < 1e-9 || sp < 1e-9) return 0;
    const v = (-dy * st.vx + dx * st.vy) / (r * sp);
    return m.buttons === 2 ? Math.abs(v) : m.spin * v;
  }

  /* How far state st (its path so far in TX, TY up to k, at time t) could
     fly straight on, up to 60, before a wall or a trail that could
     destroy it by the time it got there. */
  function clearAhead(m, s, st, k, t) {
    const sp = Math.hypot(st.vx, st.vy) || 1, ux = st.vx / sp, uy = st.vy / sp;
    const W = m.walls, look = SHIP_R + TRAIL_R + 0.5;
    let d = 0;
    for (; d < 60; d += 3) {
      const x = st.x + ux * (d + 3), y = st.y + uy * (d + 3), at = t + (d + 3) / FLY_SPEED;
      if (x < W.x0 + SHIP_R || x > W.x1 - SHIP_R || y < W.y0 + SHIP_R || y > W.y1 - SHIP_R) break;
      if (trailNearest(m, x, y, s.i, look, at) !== Infinity) break;
      const old = Math.min(k, Math.floor((at - TRAIL_FRESH) / TRAIL_DT));   // its own path, old enough by then
      let hit = false;
      for (let i = 0; i < old && !hit; i++) hit = Math.abs(TX[i] - x) < look && Math.abs(TY[i] - y) < look && Math.hypot(TX[i] - x, TY[i] - y) < look;
      if (hit) break;
    }
    return d;
  }

  /* A press now (it lands after the reaction time) when the best way that
     starts with one is worth more than the best that does not: the turn it
     starts with. Not pressing now puts the next press off until the
     computer next thinks and reacts, at the slowest. */
  function trailMove(m, s, B, now) {
    if (m.practice || m.phase !== 'play') return calm(m, s, B, now);
    const H = B.trail, r = B.react;
    guessOthers(m, s);
    const st = trailState(s), out = {};
    if (trailAdvance(m, s, st, 0, 0, r, out)) return null;   // too late for a press to help
    const k = out.k, t = out.t, gap = out.gap;
    let a = -Infinity, ad = null;
    for (const d of turnsFrom(m, st.orbit, st.spin)) {
      const turned = Object.assign({}, st), oa = {};
      trailTurn(turned, d);
      const v = trailAdvance(m, s, turned, k, t, TRAIL_SEG, oa) ? -100 + 10 * oa.t
        : trailWay(m, s, turned, oa.k, oa.t, t, 1, Math.min(gap, oa.gap), H);
      if (v > a) { a = v; ad = d; }
    }
    const plain = Object.assign({}, st), on = {};
    const later = t + B.think * 1.3 + B.react * 0.4;   // the earliest the next press can land
    const n = trailAdvance(m, s, plain, k, t, TRAIL_SEG, on) ? -100 + 10 * on.t
      : trailWay(m, s, plain, on.k, on.t, later - TRAIL_TAPS, 0, Math.min(gap, on.gap), H);
    return a > n + 0.25 ? ad : null;
  }

  return {
    STEP, SHORT, SHIP_R, BULLET_R, ORBIT_R, OMEGA, ORBIT_SPEED, FLY_SPEED, BULLET_SPEED, BULLET_LIFE,
    BEAT_START, BEAT_END, SHRINK_AT, SHRINK_TIME, SHRINK_TO, COUNTDOWN, SAFE, SETTLE, ROUND_END, RELATCH, MAX_ROUND,
    MAX_PLAYERS, MAX_BULLETS, MIN_ASPECT, MAX_ASPECT, LEVELS,
    BALL_R, BALL_MAX, BALL_MIN_KICK, GOAL_HALF, POST_R, RESPAWN, MAX_BALLS,
    MODES, TEAMS, PAINT_CELL, PAINT_TIME, TAG_FUSE, TAG_IMMUNE, TAG_BOOST, STAR_R, COLLECT_GOAL, ZONE_R, ZONE_MOVE,
    KING_GOAL, CANNON_R, COOP_RESPAWN, COOP_SPARES, TRAIL_R, TRAIL_LIFE, TRAIL_FRESH, TRAILS_SHRINK_AT, CHECKPOINTS, CHECK_R, LAPS,
    MIXED, MIX_COUNTDOWN, PAINT_TICKS, TAG_TICKS, SHIELDED, SHIELD_SAFE,
    EXTRAS, EXTRA_R, EXTRA_FIRST, EXTRA_EVERY, EXTRA_LIFE, TRIPLE_TIME, TRIPLE_ANGLE, SWEEP_R,
    worldSize, fold, centreFor, beatNow, createMatch, addPlayer, removePlayer, standIn, tap, turn, press, release, step,
    botMove, botPlay, danger,
    ballHome, goalCentre, kickValue, unitOf, unitCount, collectGoal, nextCheck,
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = TG_GAME;
