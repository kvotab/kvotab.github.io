/* ==========================================================================
   TANGENT - THE PAGE

   tangent-game.js plays the game, tangent-steps.js teaches it,
   tangent-book.js keeps what is kept about the players and their match,
   tangent-words.js has the words, tangent-sound.js the sounds and
   tangent-offline.js the copy for playing without a connection. This file
   seats the players, takes their taps, draws the arena and runs the rounds
   and the menus.

   One button each:
     a touch screen   each player taps the edge of the screen where they
                      sit, and that spot is their button (a "seat"); a
                      touch during play counts for the nearest seat;
     a keyboard       each player presses a key of their own;
     a mouse          each button is a player (left, middle, right, and
                      the side buttons);
     a gamepad        each button is a player; Start starts and pauses.

   The settings can give each player two buttons, left and right: a seat
   is then a pill of two halves, and a player at a keyboard, a mouse or a
   gamepad presses one button to join and a second for the right. Every
   button goes to the game down and up, for the settings' hold to turn.

   An iPad lying on a table turns its picture when it is bumped or picked
   up. So the arena and the seats are laid out on the screen as the device
   is built (its natural orientation), and drawn turned by the browser's
   own turn: whatever the browser does, the seats stay under the fingers.
   Only text turns to read upright.

   Nothing lies over the ships while they are played: the score, the seats
   and every word that comes up during a round are drawn under them, and
   where no one has a seat the score has a strip of its own over the arena.

   What is shown is one of four (mode): the waiting room, where those who
   have joined try their buttons, or computers play while no one has; the
   first steps; a match; and its end. Who flies in it is the cast: the
   players, those computers, or the learner.

   Nothing is lost by a wrong press or a closed page: a match is kept as
   each round of it begins, and can be gone on with. The browser's Back
   pauses it. An error in a round starts that round over.

   For the tests, TG.inspect() tells what is on the screen and TG.test
   holds a few levers.
   ========================================================================== */

const TG = (() => {
  'use strict';

  const G = TG_GAME;
  const S = TG_SOUND;
  const B = TG_BOOK;
  const T = TG_STEPS;
  const O = TG_OFFLINE;
  const root = document.documentElement;
  const byId = (id) => document.getElementById(id);
  const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);

  /* ── Words ───────────────────────────────────────────────────────────── */

  const { WORDS, HELP, HELP_PARTS } = TG_WORDS;

  let lang = 'en';
  function t(key, vars) {
    let s = WORDS[lang][key];
    if (s == null) s = WORDS.en[key];
    if (s == null) s = key;
    return vars ? s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] != null ? vars[k] : '')) : s;
  }

  /* ── Colours and shapes ──────────────────────────────────────────────── */

  // Each colour has a shape of its own, so no one needs to tell colours apart.
  const COLOURS = [
    { en: 'Red', sv: 'Röd', light: '#d4412c', dark: '#ff6b57', shape: 'circle' },
    { en: 'Blue', sv: 'Blå', light: '#2c6bd3', dark: '#5f9fff', shape: 'square' },
    { en: 'Yellow', sv: 'Gul', light: '#a98000', dark: '#f4c62f', shape: 'triangle' },
    { en: 'Green', sv: 'Grön', light: '#1f8f45', dark: '#4fcf7a', shape: 'diamond' },
    { en: 'Purple', sv: 'Lila', light: '#8549d4', dark: '#b88cff', shape: 'star' },
    { en: 'Teal', sv: 'Turkos', light: '#0b8d88', dark: '#36cfc7', shape: 'hexagon' },
    { en: 'Pink', sv: 'Rosa', light: '#c93a86', dark: '#ff7cbc', shape: 'plus' },
    { en: 'Grey', sv: 'Grå', light: '#4b5563', dark: '#dce2e9', shape: 'cross' },
  ];

  function poly(n, r, a0) {
    const out = [];
    for (let k = 0; k < n; k++) { const a = a0 + (2 * Math.PI * k) / n; out.push([r * Math.cos(a), r * Math.sin(a)]); }
    return out;
  }
  function star(n, R, r) {
    const out = [];
    for (let k = 0; k < 2 * n; k++) { const a = (Math.PI * k) / n; const q = k % 2 ? r : R; out.push([q * Math.cos(a), q * Math.sin(a)]); }
    return out;
  }
  function plus(w, L) {
    return [[L, -w], [L, w], [w, w], [w, L], [-w, L], [-w, w], [-L, w], [-L, -w], [-w, -w], [-w, -L], [w, -L], [w, -w]];
  }
  const turn = (pts, a) => pts.map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]);

  // outlines for a radius of 1, pointing along +x (the way the ship goes)
  const SHAPES = {
    circle: null,
    square: [[0.88, 0.88], [-0.88, 0.88], [-0.88, -0.88], [0.88, -0.88]],
    triangle: [[1.25, 0], [-0.8, 0.95], [-0.8, -0.95]],
    diamond: [[1.3, 0], [0, 0.85], [-1.1, 0], [0, -0.85]],
    star: star(5, 1.25, 0.55),
    hexagon: poly(6, 1.08, 0),
    plus: plus(0.38, 1.12),
    cross: turn(plus(0.36, 1.18), Math.PI / 4),
  };

  function shapePath(c, shape, r) {
    c.beginPath();
    const pts = SHAPES[shape];
    if (!pts) { c.arc(0, 0, r, 0, Math.PI * 2); return; }
    c.moveTo(pts[0][0] * r, pts[0][1] * r);
    for (let k = 1; k < pts.length; k++) c.lineTo(pts[k][0] * r, pts[k][1] * r);
    c.closePath();
  }

  function shapeSvg(shape, colour) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '-1.4 -1.4 2.8 2.8');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'tg-shape');
    const pts = SHAPES[shape];
    let el;
    if (!pts) { el = document.createElementNS(NS, 'circle'); el.setAttribute('r', '1'); }
    else {
      el = document.createElementNS(NS, 'path');
      // pointing up, as a sign rather than a ship
      el.setAttribute('d', 'M' + turn(pts, -Math.PI / 2).map(([x, y]) => x.toFixed(3) + ' ' + y.toFixed(3)).join('L') + 'Z');
    }
    el.setAttribute('fill', colour);
    svg.appendChild(el);
    return svg;
  }

  /* One of the pictures drawn in tangent.html: a game's, the cup, the shield. */
  function picSvg(name) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg'), use = document.createElementNS(NS, 'use');
    svg.setAttribute('class', 'tg-pic');
    svg.setAttribute('aria-hidden', 'true');
    use.setAttribute('href', '#tg-pic-' + name);
    svg.appendChild(use);
    return svg;
  }

  /* A small line drawing for a button. */
  function lineSvg(d, size) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg'), path = document.createElementNS(NS, 'path');
    for (const [k, v] of Object.entries({
      viewBox: '0 0 16 16', width: size, height: size, 'aria-hidden': 'true', fill: 'none',
      stroke: 'currentColor', 'stroke-width': 1.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
    })) svg.setAttribute(k, v);
    path.setAttribute('d', d);
    svg.appendChild(path);
    return svg;
  }

  /* An element with a class and a text, for the lists built here. */
  function make(tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  }

  /* ── What is kept ────────────────────────────────────────────────────── */

  const STORE = 'tangent.v1';
  const TARGETS = [3, 5, 7, 10];
  // spin: the way one button turns the ships (1 clockwise, -1 anticlockwise);
  // buttons: 1 or 2 a player; hold: a button held turns, let go flies straight;
  // mixed: the games mixed plays, none named for all of them; calm: no shaking,
  // blinking or confetti; learnt: the first steps have been gone through;
  // names: those people have played under; last: the players of the last match
  const DEFAULTS = {
    lang: '', sound: true, volume: 80, calm: false, target: 5, mode: 'ships', balls: 1, teams: false, extras: false, mixed: [], speed: 'normal',
    spin: 1, buttons: 1, hold: false, learnt: false, best: {}, names: [], last: [],
  };
  const settings = JSON.parse(JSON.stringify(DEFAULTS));
  const SPEEDS = { slow: 0.75, normal: 1, fast: 1.25 };   // how fast the game goes

  function loadSettings() {
    try {
      const o = JSON.parse(localStorage.getItem(STORE) || 'null');
      if (o && typeof o === 'object') {
        if (o.lang === 'en' || o.lang === 'sv') settings.lang = o.lang;
        for (const k of ['sound', 'calm', 'learnt']) if (typeof o[k] === 'boolean') settings[k] = o[k];
        if (Number.isInteger(o.volume) && o.volume >= 0 && o.volume <= 100) settings.volume = o.volume;
        settings.mixed = cleanMixed(o.mixed);
        if (TARGETS.includes(o.target)) settings.target = o.target;
        if (G.MODES.includes(o.mode)) settings.mode = o.mode;
        if ([1, 2, 3].includes(o.balls)) settings.balls = o.balls;
        if (typeof o.teams === 'boolean') settings.teams = o.teams;
        if (typeof o.extras === 'boolean') settings.extras = o.extras;
        if (Object.keys(SPEEDS).includes(o.speed)) settings.speed = o.speed;
        if (o.spin === 1 || o.spin === -1) settings.spin = o.spin;
        if (o.buttons === 1 || o.buttons === 2) settings.buttons = o.buttons;
        if (typeof o.hold === 'boolean') settings.hold = o.hold;
        settings.names = B.cleanNames(o.names, COLOURS.length);
        settings.last = B.packRoster(readRoster(o.last));
        // together's best times, by how many played (and s for slow, f for fast)
        if (o.best && typeof o.best === 'object') {
          for (const k of Object.keys(o.best)) {
            const v = o.best[k];
            if (/^[1-8][sf]?$/.test(k) && typeof v === 'number' && v > 0 && v < 36000) settings.best[k] = v;
          }
        }
      }
    } catch (e) { /* storage unavailable or rubbish: the defaults */ }
  }
  const HOW = () => ({ levels: G.LEVELS, colours: COLOURS.length, max: G.MAX_PLAYERS, touch: touchy, modes: G.MODES, targets: TARGETS, speeds: Object.keys(SPEEDS) });
  const readRoster = (raw) => B.cleanRoster(raw, HOW());
  /* The games chosen for mixed: two at least, or none named, which is all. */
  function cleanMixed(raw) {
    const out = Array.isArray(raw) ? G.MIXED.filter(k => raw.includes(k)) : [];
    return out.length < 2 || out.length === G.MIXED.length ? [] : out;
  }
  function saveSettings() {
    try { localStorage.setItem(STORE, JSON.stringify(settings)); } catch (e) { /* for this visit only */ }
  }

  /* ── The screen, as the device is built ──────────────────────────────── */

  // lw, lh: the stage as laid out (CSS px); angle: how far the browser has
  // turned its picture from the device's natural orientation; pw, ph: the
  // stage in the device's natural orientation; rb: a seat's radius; strip:
  // how high the strip over the arena is, the score's (0 where there are
  // seats) or, in the first steps, what is to be done
  const F = { lw: 1, lh: 1, angle: 0, pw: 1, ph: 1, dpr: 1, rb: 36, strip: 0 };
  const STRIP = 48;

  /* The degrees the device is turned anticlockwise from upright. That is what
     window.orientation says on every phone and tablet; screen.orientation says
     the same, but not on an iPad, where it counts from the long side and the
     other way round. */
  function angleNow() {
    let a = 0;
    try {
      if (typeof window.orientation === 'number') a = window.orientation;
      else if (screen.orientation && typeof screen.orientation.angle === 'number') a = screen.orientation.angle;
    } catch (e) { a = 0; }
    a = Math.round(a / 90) * 90;
    return ((a % 360) + 360) % 360;
  }

  // natural -> as laid out
  function toLayout(x, y) {
    switch (F.angle) {
      case 90: return { x: y, y: F.lh - x };
      case 180: return { x: F.lw - x, y: F.lh - y };
      case 270: return { x: F.lw - y, y: x };
      default: return { x, y };
    }
  }
  // as laid out -> natural
  function toNatural(x, y) {
    switch (F.angle) {
      case 90: return { x: F.lh - y, y: x };
      case 180: return { x: F.lw - x, y: F.lh - y };
      case 270: return { x: y, y: F.lw - x };
      default: return { x, y };
    }
  }

  let stage, canvas, ctx;

  function measure() {
    const r = stage.getBoundingClientRect();
    F.lw = Math.max(1, r.width);
    F.lh = Math.max(1, r.height);
    F.angle = touchy ? angleNow() : 0;
    const swap = F.angle === 90 || F.angle === 270;
    F.pw = swap ? F.lh : F.lw;
    F.ph = swap ? F.lw : F.lh;
    F.dpr = Math.min(window.devicePixelRatio || 1, 2);
    F.rb = clamp(Math.min(F.pw, F.ph) * 0.075, 27, 46);
    const w = Math.round(F.lw * F.dpr), h = Math.round(F.lh * F.dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    F.strip = mode === 'learn' ? (L && L.done ? 0 : Math.ceil(byId('tg-learn').offsetHeight) || STRIP) : mode !== 'lobby' && !seated() ? STRIP : 0;
    // the cards keep clear of the edge where there are seats, or may come to be
    stage.style.setProperty('--tg-edge', (touchy || seated() ? Math.round(F.rb + 14) : 22) + 'px');
    placePause();
  }
  const seated = () => cast.some(p => p.seat);

  /* The arena's box on the natural screen; seats overlap its rim, and the
     score's strip lies along what is the top as the screen is held. */
  function arenaBox() {
    const pad = seated() ? Math.max(10, F.rb * 0.55) : 14;
    const T = F.strip || pad;
    // the room left at the top, right, bottom and left of the natural screen
    const [n, e, s, w] = F.angle === 90 ? [pad, T, pad, pad] : F.angle === 180 ? [pad, pad, T, pad] : F.angle === 270 ? [pad, pad, pad, T] : [T, pad, pad, pad];
    return { x: w, y: n, w: Math.max(40, F.pw - w - e), h: Math.max(40, F.ph - n - s) };
  }

  // world -> natural: x * V.k + V.ox
  const V = { k: 1, ox: 0, oy: 0 };
  function fitWorld() {
    const box = arenaBox();
    V.k = Math.min(box.w / sim.w, box.h / sim.h);
    V.ox = box.x + (box.w - sim.w * V.k) / 2;
    V.oy = box.y + (box.h - sim.h * V.k) / 2;
  }
  const worldToLayout = (x, y) => toLayout(V.ox + x * V.k, V.oy + y * V.k);

  function setNatural() {
    const d = F.dpr;
    switch (F.angle) {
      case 90: ctx.setTransform(0, -d, d, 0, 0, d * F.lh); break;
      case 180: ctx.setTransform(-d, 0, 0, -d, d * F.lw, d * F.lh); break;
      case 270: ctx.setTransform(0, d, -d, 0, d * F.lw, 0); break;
      default: ctx.setTransform(d, 0, 0, d, 0, 0);
    }
  }
  function setLayout() { ctx.setTransform(F.dpr, 0, 0, F.dpr, 0, 0); }

  /* ── Players and seats ───────────────────────────────────────────────── */

  // { id, name, colour, kind: touch | key | mouse | pad | bot, control, seat,
  //   info, level, team, shield, aim, away, wins, flash }
  // aim: a line ahead of their ship; away: a computer plays for them for now
  const players = [];
  let cast = players;      // who flies in what is shown (see the head of this file)
  let nextId = 1;

  const touchy = (navigator.maxTouchPoints || 0) > 0;
  const fine = !!(window.matchMedia && matchMedia('(any-pointer: fine)').matches);

  /* Teams (football always; the last ship, paint, collect and king when
     chosen) are Red and Blue, in the first two colours; each player keeps
     their own shape. */
  const teamsNow = () => mode !== 'learn' && (G.TEAMS[settings.mode] === 'always' || (G.TEAMS[settings.mode] === 'optional' && settings.teams));
  const teamColour = (team) => COLOURS[team ? 1 : 0][themeDark ? 'dark' : 'light'];
  const colourOf = (p) => (teamsNow() ? teamColour(p.team) : COLOURS[p.colour][themeDark ? 'dark' : 'light']);
  /* A player's own name, or without one the colour's; in teams, where two
     colours are shared, the shape's. */
  const nameOf = (p) => p.name || (teamsNow() ? t('shape_' + COLOURS[p.colour].shape) : COLOURS[p.colour][lang]);
  /* A unit's colour in a match: a team's, or a player's. */
  const unitColour = (u) => (sim && sim.teamsOn ? teamColour(u) : cast[u] ? colourOf(cast[u]) : COL.wall);
  const clock = (sec) => { const v = Math.max(0, Math.floor(sec)); return Math.floor(v / 60) + ':' + String(v % 60).padStart(2, '0'); };

  /* A new player's team: on a touch screen the one whose goal is on the
     seat's side, unless that team would be two players ahead; otherwise
     the smaller team. */
  function defaultTeam(p) {
    const count = [0, 1].map(team => players.filter(q => q !== p && q.team === team).length);
    if (p.seat) {
      const q = seatXY(p.seat), box = arenaBox();
      const side = box.w >= box.h ? (q.x < F.pw / 2 ? 0 : 1) : (q.y < F.ph / 2 ? 0 : 1);
      return count[side] - count[1 - side] < 2 ? side : 1 - side;
    }
    return count[0] <= count[1] ? 0 : 1;
  }

  function setTeam(p, team) {
    p.team = team;
    toPractice(p);
    renderPlayers();
    say(t('say_team', { name: nameOf(p), team: t('teamName' + team) }));
  }

  /* What is chosen for a player, told to the waiting room's practice too. */
  function toPractice(p) {
    const i = players.indexOf(p);
    if (!sim || !sim.practice || !sim.players[i]) return;
    Object.assign(sim.players[i], { team: p.team, bot: p.kind === 'bot' ? p.level : null, shield: p.shield });
    sim.ships[i].shield = p.shield && G.SHIELDED.has(sim.mode);
  }

  /* Player p in colour k; whoever had it gets p's in exchange. */
  function setColour(p, k) {
    const other = players.find(q => q !== p && q.colour === k);
    if (other) other.colour = p.colour;
    p.colour = k;
  }

  function freeColour() {
    for (let k = 0; k < COLOURS.length; k++) if (!players.some(p => p.colour === k)) return k;
    return 0;
  }

  const PAD_NAMES = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Back', 'Start', 'L3', 'R3', '↑', '↓', '←', '→', 'Home'];

  function keyName(code, key) {
    if (code === 'Space' || key === ' ') return t('space');
    const arrows = { ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓' };
    if (arrows[code]) return arrows[code];
    if (key && key.length === 1) return key.toUpperCase();
    const m = /^(.*?)(Left|Right)$/.exec(code || '');
    if (m && m[1]) return m[1] + ' (' + t(m[2].toLowerCase()) + ')';
    return (code || key || '?').replace(/^(Key|Digit)/, '');
  }

  /* A key, mouse button or gamepad button, in words. */
  function howOne(kind, info) {
    switch (kind) {
      case 'key': return t('key', { k: keyName(info.code, info.key) });
      case 'mouse': return info.button >= 0 && info.button <= 4 ? t('mouse' + info.button) : t('mouseN', { n: info.button + 1 });
      case 'pad': return t('pad', { n: info.pad, b: PAD_NAMES[info.button] || String(info.button + 1) });
      default: return '';
    }
  }
  /* How a player plays, in words: with two buttons each, both (the second
     one waited for until it is pressed). */
  function howOf(p) {
    if (p.kind === 'bot') return t('bot');
    if (p.kind === 'touch') return t('touch');
    const a = howOne(p.kind, p.info);
    if (settings.buttons !== 2) return a;
    return p.control2 ? t('pair', { a, b: howOne(p.kind2, p.info2) }) : t('pairWait', { a });
  }
  /* The short label drawn by the ship while the round counts down. */
  function tagOne(kind, info) {
    switch (kind) {
      case 'key': return keyName(info.code, info.key);
      case 'mouse': return info.button >= 0 && info.button <= 4 ? t('click' + info.button) : String(info.button + 1);
      case 'pad': return (PAD_NAMES[info.button] || String(info.button + 1)) + ' · ' + info.pad;
      default: return '';
    }
  }
  function tagOf(p) {
    if (p.kind === 'bot') return 'CPU';
    if (p.kind === 'touch') return '';
    const a = tagOne(p.kind, p.info);
    if (settings.buttons !== 2) return a;
    return a + '  ↺ ↻  ' + (p.control2 ? tagOne(p.kind2, p.info2) : '?');
  }

  /* With two buttons each, the player who has pressed one and not yet the
     second (the first such, in the order they came). */
  function waitingForSecond() {
    if (settings.buttons !== 2) return null;
    return players.find(p => p.kind !== 'bot' && p.kind !== 'touch' && !p.control2) || null;
  }

  /* The player and button (0: the one, or the left; 1: the right) that a
     key, mouse button or gamepad button is: { p, b }, or null. */
  function controlOf(control) {
    if (mode === 'learn') return learnt.has(control) ? { p: cast[0], b: learnt.get(control) } : null;
    for (const p of players) {
      if (p.control === control) return { p, b: 0 };
      if (settings.buttons === 2 && p.control2 === control) return { p, b: 1 };
    }
    return null;
  }

  /* Half a seat's length along its edge: a round button, or with two
     buttons each a pill of two, the left half turning left and the right
     half right (as the player sitting there sees them). */
  const seatHalf = () => (settings.buttons === 2 ? 2 * F.rb : F.rb);

  // edge: 0 top, 1 right, 2 bottom, 3 left of the natural screen; f: how far along
  function seatXY(seat) {
    const m = F.rb + 6, e = seatHalf() + 6;
    const len = seat.edge % 2 === 0 ? F.pw : F.ph;
    const along = clamp(seat.f * len, e, len - e);
    switch (seat.edge) {
      case 0: return { x: along, y: m };
      case 1: return { x: F.pw - m, y: along };
      case 2: return { x: along, y: F.ph - m };
      default: return { x: m, y: along };
    }
  }
  function seatFrom(x, y) {
    const d = [y, F.pw - x, F.ph - y, x];
    let e = 0;
    for (let k = 1; k < 4; k++) if (d[k] < d[e]) e = k;
    return { edge: e, f: clamp(e % 2 === 0 ? x / F.pw : y / F.ph, 0, 1) };
  }
  function seatFits(seat, except) {
    const q = seatXY(seat), gap = 2 * seatHalf() + 4;
    return players.every(p => p === except || !p.seat || Math.hypot(seatXY(p.seat).x - q.x, seatXY(p.seat).y - q.y) >= gap);
  }
  /* (x, y) on the natural screen in a seat's own frame, as its player sees
     it: x along the edge to their right, y away from them. */
  function seatLocal(seat, x, y) {
    const q = seatXY(seat), a = FACE[seat.edge], dx = x - q.x, dy = y - q.y;
    return { x: dx * Math.cos(a) + dy * Math.sin(a), y: -dx * Math.sin(a) + dy * Math.cos(a) };
  }
  /* How far (x, y) is from a seat: from its centre, or from the middle
     line of a two-button pill (so that inside either shape is within rb). */
  function seatDistance(seat, x, y) {
    if (settings.buttons !== 2) { const q = seatXY(seat); return Math.hypot(q.x - x, q.y - y); }
    const l = seatLocal(seat, x, y);
    return Math.hypot(Math.max(0, Math.abs(l.x) - (seatHalf() - F.rb)), l.y);
  }
  /* The button of a seat a touch at (x, y) is: with two, the half it is in. */
  function seatButton(seat, x, y) {
    return settings.buttons === 2 && seatLocal(seat, x, y).x >= 0 ? 1 : 0;
  }
  /* Seats moved along their edges until none overlaps the next, as the
     seats grow into pills (two buttons) or shrink back. */
  function respace() {
    const need = 2 * seatHalf() + 4;
    for (let e = 0; e < 4; e++) {
      const len = e % 2 === 0 ? F.pw : F.ph, lo = seatHalf() + 6, hi = Math.max(lo, len - lo);
      const row = players.filter(p => p.seat && p.seat.edge === e).sort((a, b) => a.seat.f - b.seat.f);
      if (row.length < 2) continue;
      const at = row.map(p => clamp(p.seat.f * len, lo, hi));
      for (let k = 1; k < at.length; k++) at[k] = Math.max(at[k], at[k - 1] + need);
      at[at.length - 1] = Math.min(at[at.length - 1], hi);
      for (let k = at.length - 2; k >= 0; k--) at[k] = Math.min(at[k], at[k + 1] - need);
      row.forEach((p, k) => { p.seat.f = clamp(at[k], lo, hi) / len; });
    }
  }
  /* A free seat where a finger came down, or a little along the edge. */
  function freeSeat(x, y) {
    const s = seatFrom(x, y);
    if (seatFits(s)) return s;
    const len = s.edge % 2 === 0 ? F.pw : F.ph;
    const step = (F.rb * 0.5) / len;
    for (let k = 1; k <= 8; k++) {
      for (const sign of [1, -1]) {
        const c = { edge: s.edge, f: clamp(s.f + sign * k * step, 0, 1) };
        if (seatFits(c)) return c;
      }
    }
    return null;
  }
  function nearestSeat(x, y) {
    let best = null, bestD = Infinity;
    for (const p of players) {
      if (!p.seat) continue;
      const d = seatDistance(p.seat, x, y);
      if (d < bestD) { bestD = d; best = p; }
    }
    return { p: best, d: bestD };
  }
  /* Where a seated player's ship starts, as shares of the arena: in front
     of the seat, its first circle clear of the button. On a screen longer
     than an arena may be, the arena is the middle of its box. */
  function seatStart(seat) {
    const box = arenaBox(), q = seatXY(seat);
    const size = G.worldSize(box.w / box.h), k = Math.min(box.w / size.w, box.h / size.h);
    const w = size.w * k, h = size.h * k;
    const inward = 2 * F.rb + 6 + (G.ORBIT_R + G.SHIP_R + 2) * k;
    let x = q.x, y = q.y;
    switch (seat.edge) {
      case 0: y = inward; break;
      case 1: x = F.pw - inward; break;
      case 2: y = F.ph - inward; break;
      default: x = inward;
    }
    return { x: clamp((x - box.x - (box.w - w) / 2) / w, 0, 1), y: clamp((y - box.y - (box.h - h) / 2) / h, 0, 1) };
  }

  /* A player as the page has one; `more`: what is known of them already. */
  function newPlayer(kind, control, info, seat, more) {
    return Object.assign({
      id: 0, name: '', colour: -1, kind, control, seat: seat || null, info: info || {}, level: 'normal', team: -1,
      shield: false, aim: false, away: false, wins: 0, flash: 0, flashB: 0,
      control2: null, kind2: null, info2: null,   // with two buttons each, the right one
    }, more);
  }

  /* A new player; `more`: what is known already of one who comes back. The
     one who was taken out and presses the same button again is the same. */
  const gone = new Map();    // the button of a player who left -> what they were
  function join(kind, control, info, seat, more) {
    if (players.length >= G.MAX_PLAYERS) { note(t('full')); return null; }
    const p = newPlayer(kind, control, info, seat, Object.assign({ id: nextId++ }, more || (control && gone.get(control))));
    if (p.colour < 0 || players.some(q => q.colour === p.colour)) p.colour = freeColour();
    if (p.team < 0) p.team = defaultTeam(p);
    players.push(p);
    if (demoOn()) buildPractice();                // the room was the computers'
    else if (sim && sim.practice) G.addPlayer(sim, matchPlayer(p));
    p.flash = performance.now();
    S.play('latch', players.length - 1);
    renderPlayers();
    say(t('say_join', { name: nameOf(p), how: howOf(p) }));
    const w = waitingForSecond();
    note(w ? t('needPair', { name: nameOf(w) }) : '');
    return p;
  }

  /* A player read back from what was kept, on the buttons they had. */
  function cameBack(q) {
    const { kind, control, info, seat, name, colour, level, team, shield, aim, control2, kind2, info2 } = q;
    return newPlayer(kind, control, info, seat, Object.assign({ id: nextId++, name, colour, level, team, shield, aim }, settings.buttons === 2 ? { control2, kind2, info2 } : {}));
  }

  /* The players of the last match again. */
  function samePlayers() {
    if (mode !== 'lobby' || players.length) return;
    for (const q of readRoster(settings.last)) { const p = cameBack(q); join(p.kind, p.control, p.info, p.seat, p); }
    if (seated()) { respace(); buildPractice(); }
  }

  /* A match at once for one who is alone: a button that needs no choosing,
     and three computers. */
  function soloButtons() {
    if (touchy && !fine) return null;
    const key = (code, k) => ({ control: 'k:' + code, info: { code, key: k } });
    return settings.buttons === 2 ? [key('ArrowLeft', 'ArrowLeft'), key('ArrowRight', 'ArrowRight')] : [key('Space', ' ')];
  }
  function playNow() {
    if (mode !== 'lobby' || players.length) return;
    const b = soloButtons();
    if (b) join('key', b[0].control, b[0].info, null, b[1] ? { control2: b[1].control, kind2: 'key', info2: b[1].info } : null);
    else {
      const q = toNatural(F.lw / 2, F.lh - 2);
      join('touch', null, {}, seatFrom(q.x, q.y));
    }
    for (let k = 0; k < 3; k++) join('bot', null, {}, null);
    startMatch();
  }

  /* With two buttons each, a player's second button: the right one. */
  function pairUp(p, control, kind, info) {
    p.control2 = control; p.kind2 = kind; p.info2 = info || {};
    p.flash = performance.now(); p.flashB = 1;
    S.play('latch', players.indexOf(p));
    renderPlayers();
    say(t('sayPair', { name: nameOf(p), how: howOne(kind, p.info2) }));
    const next = waitingForSecond();
    note(next ? t('needPair', { name: nameOf(next) }) : '');
  }

  function leave(p) {
    const i = players.indexOf(p);
    if (i < 0) return;
    players.splice(i, 1);
    if (p.control) gone.set(p.control, { name: p.name, colour: p.colour, shield: p.shield, aim: p.aim });
    if (sim && sim.practice) G.removePlayer(sim, i);
    trails.splice(i, 1);
    for (const c of [p.control, p.control2]) if (c) held.delete(c);
    for (const [id, f] of [...fingers]) if (f.id === p.id) fingers.delete(id);
    renderPlayers();
    if (!players.length) { stir(); buildPractice(); }
    say(t('say_leave', { name: nameOf(p) }));
  }

  /* ── The game being shown ────────────────────────────────────────────── */

  let sim = null;            // TG_GAME's match: the waiting room's practice, or the computers' there, the first steps', or a match
  let mode = 'lobby';        // lobby | learn | play | over
  let paused = false;
  let why = null;            // why it is paused, where the players did not ask for it: [a text's key, its words]
  let early = false;         // the end card is of a match ended before its time
  let countIn = 0;           // seconds left of the short count before a paused match goes on
  let stats = null;          // what each player has done in the match (TG_BOOK)
  let nextSeed = null;       // the tests may fix the next match's seed
  let warp = 1;              // the tests may hurry time
  let ff = false;            // fast forward, while only computer players are left in a round
  const FF = 5;              // ... this many times as fast
  const inputs = [];         // buttons down and up, for the next step: { id, b, down, quiet }
  const held = new Set();    // keys, mouse and gamepad buttons down, as the game was told
  const learnt = new Map();  // in the first steps: such a button down -> which of the learner's it is
  const fingers = new Map(); // pointerId -> { id, b }: a finger down on a seat, as the game was told

  const plays = (p) => p.kind !== 'bot' && !p.away;   // someone at a button of their own

  /* A player as TG_GAME takes one. */
  function matchPlayer(p) {
    return { id: p.id, bot: p.kind === 'bot' ? p.level : p.away ? 'normal' : null, start: p.seat ? seatStart(p.seat) : null, team: p.team, shield: p.shield };
  }

  /* The buttons as TG_GAME takes them: with two each, the ships start
     clockwise and the race goes that way. */
  function controls() {
    return { spin: settings.buttons === 2 ? 1 : settings.spin, buttons: settings.buttons, hold: settings.hold };
  }
  /* The game as it is chosen, as TG_GAME takes it. */
  function chosen() {
    return Object.assign({ mode: settings.mode, balls: settings.balls, teams: settings.teams, extras: settings.extras, mixed: settings.mixed }, controls());
  }

  /* The waiting room: those who have joined try their buttons, with no
     spheres and no points; or while no one has, computers play. */
  function buildPractice() {
    cast = players;
    if (wantsDemo()) { buildDemo(); return; }
    const box = arenaBox();
    sim = G.createMatch(Object.assign({ practice: true, aspect: box.w / box.h, seed: 7, players: players.map(matchPlayer) }, chosen()));
    settleIn();
  }

  /* A game new on the screen: nothing left of the one before it. */
  function settleIn() {
    sim.events.length = 0;
    inputs.length = 0;
    heldAgain();
    resetEffects();
  }

  /* A new match is told which buttons are down already (held through the
     start, say), so that held buttons are followed from its first step. */
  function heldAgain() {
    for (const c of held) {
      const hit = controlOf(c), i = hit ? cast.indexOf(hit.p) : -1;
      if (i >= 0 && i < sim.ships.length) G.press(sim, i, hit.b, true);
    }
    for (const f of fingers.values()) {
      const i = cast.findIndex(p => p.id === f.id);
      if (i >= 0 && i < sim.ships.length) G.press(sim, i, f.b, true);
    }
  }

  /* ── While no one is there ───────────────────────────────────────────── */

  /* Computers play the chosen game behind the card, with no sound and no
     words, where there is room beside the card to see them; not for someone
     who wants calm. They rest when nothing has been touched for a while: a
     page that is forgotten keeps no computer busy. */
  const CREW = ['normal', 'hard', 'easy', 'normal'];
  const REST = 75;           // seconds
  const ROOM = 360;          // pixels beside the card, or above and below it
  let demoMay = true;        // off once they have failed, or for the tests
  let stirred = 0;           // when anything was last touched, or changed its look
  const demoOn = () => mode === 'lobby' && cast !== players;
  const resting = (now) => demoOn() && now - stirred > REST * 1000;
  function stir() { stirred = performance.now(); }

  function wantsDemo() {
    if (mode !== 'lobby' || players.length || !demoMay || calmNow()) return false;
    const card = byId('tg-lobby');
    return Math.max(F.lw - card.offsetWidth, F.lh - card.offsetHeight) >= ROOM;
  }
  function buildDemo() {
    const crew = CREW.slice(0, settings.mode === 'coop' ? 3 : 4).map((level, k) => newPlayer('bot', null, {}, null, { id: -1 - k, colour: k, team: k % 2, level }));
    cast = crew;
    const box = arenaBox();
    sim = G.createMatch(Object.assign({ aspect: box.w / box.h, target: 99, seed: (Math.random() * 4294967296) >>> 0, players: crew.map(matchPlayer) }, chosen()));
    settleIn();
  }
  /* Their rounds follow close on each other, and their match begins again. */
  function tendDemo() {
    if (sim.phase === 'countdown') sim.countdown = Math.min(sim.countdown, 1);
    else if (sim.phase === 'matchEnd' && sim.t > 2) buildPractice();
  }

  /* ── The first steps ─────────────────────────────────────────────────── */

  let L = null;              // TG_STEPS' state, while someone learns
  let learnSays = null;      // a word in place of the task, for a moment: { key, until }
  let learnLeft = -1;        // what the strip says is left of the step

  /* For one who is new: a few small tasks with the button, in the game
     itself (tangent-steps.js). Any key, click or finger is the button; with
     two, those to the left and those to the right. */
  function startLearn() {
    if (mode === 'play') return;
    S.unlock();
    closeDialogs();
    liftAll();
    mode = 'learn';
    paused = false; early = false; stats = null; learnSays = null; learnLeft = -1;
    cast = [newPlayer('key', null, {}, null, { id: -10, colour: 0, team: 0, aim: true }), newPlayer('bot', null, {}, null, { id: -11, colour: 1, team: 1, level: 'easy' })];
    root.classList.add('tg-playing');
    letGo();
    L = T.start(Object.assign({ aspect: F.lw / Math.max(1, F.lh - 90), seed: nextSeed != null ? nextSeed : (Math.random() * 4294967296) >>> 0 }, controls()));
    nextSeed = null;
    sim = L.m;
    showCards();
    learnRoom();
    renderLearn();
    measure();
    const box = arenaBox();
    L = T.start(Object.assign({}, L.opts, { aspect: box.w / box.h }));
    sim = L.m;
    settleIn();
    wantBack(true);
    wake(true);
  }

  /* The way a button is said, by what there is to press. */
  const learnHow = () => (touchy && !fine ? 'Touch' : touchy ? 'Both' : 'Keys');
  function learnTask(what) {
    const by = learnHow(), key = what === 'straight' && settings.hold ? 'let' : what;
    return t('st_' + key, { do: t('do' + by), hold: t('hold' + by), left: t('left' + by), right: t('right' + by), n: T.LAST });
  }

  /* The strip is as high as the longest of all it will have to say, laid out
     unseen in the same place: the arena under it stays where it is. */
  function learnRoom() {
    const box = byId('tg-learn-words');
    box.querySelectorAll('.tg-learn-room').forEach(el => el.remove());
    for (const s of L.steps.map(learnTask).concat(t('hitAgain'), t('lostAgain'))) box.appendChild(make('span', 'tg-learn-text tg-learn-room', s));
  }

  function renderLearn() {
    if (!L) return;
    const what = T.now(L), text = byId('tg-learn-text'), dots = byId('tg-learn-dots');
    byId('tg-learn-of').textContent = t('learnOf', { n: L.k + 1, all: L.steps.length });
    dots.textContent = '';
    L.steps.forEach((s, k) => dots.appendChild(make('span', k < L.k || L.done ? 'tg-dot-done' : k === L.k ? 'tg-dot-now' : '')));
    text.textContent = learnSays ? t(learnSays.key) : learnTask(what);
    byId('tg-learn').classList.toggle('tg-learn-good', !!learnSays && learnSays.good === true);
    renderLeft();
  }
  function renderLeft() {
    const n = L.praise > 0 || (T.now(L) === 'spheres' && sim.phase !== 'play') ? 0 : T.left(L);
    if (n === learnLeft) return;
    learnLeft = n;
    byId('tg-learn-left').textContent = !n ? '' : t(T.now(L) === 'stars' ? 'leftStars' : 'leftSec', { n });
  }

  function tickLearn(now) {
    applyInputs();
    if (sim.players[1]) G.botPlay(sim, 1);
    const e = T.step(L);
    if (sim.events.length) drain();
    if (sim !== L.m) { sim = L.m; settleIn(); }
    if (learnSays && !learnSays.good && now > learnSays.until) { learnSays = null; renderLearn(); }
    if (e) onStep(e);
    renderLeft();
  }
  function onStep(e) {
    if (!e) return;
    learnSays = null;
    if (e.type === 'good') { learnSays = { key: 'good_' + e.what, good: true }; S.play('extra'); }
    else if (e.type === 'hit' || e.type === 'lost') learnSays = { key: e.type === 'hit' ? 'hitAgain' : 'lostAgain', until: performance.now() + 2600 };
    if (sim !== L.m) { sim = L.m; settleIn(); }
    renderLearn();
    if (e.type !== 'done') return;
    settings.learnt = true;
    saveSettings();
    S.play('round', true);
    byId('tg-learnt-play').hidden = players.length > 0;
    showCards();
    measure();                           // (the strip is gone)
    fresh(byId('tg-learnt'));
    byId(players.length ? 'tg-learnt-back' : 'tg-learnt-play').focus({ preventScroll: true });
  }
  function endLearn(play) {
    if (mode !== 'learn') return;
    toLobby();
    if (play) playNow();
  }

  /* A card that has just come up takes no press for a moment: one that was
     meant for the game must not start the next thing. */
  let freshUntil = 0;
  function fresh(card) {
    freshUntil = performance.now() + 700;
    card.classList.add('tg-fresh');
    setTimeout(() => card.classList.remove('tg-fresh'), 700);
  }

  /* ── A match ─────────────────────────────────────────────────────────── */

  function teamsReady() {
    return [0, 1].every(team => players.some(p => p.team === team));
  }

  function enoughPlayers() {
    return players.length >= (settings.mode === 'coop' ? 1 : 2);
  }

  const letGo = () => { const f = document.activeElement; if (f && f !== document.body && f.blur) f.blur(); };

  /* A match with the players there are, or one that was put aside (`from`,
     as TG_BOOK reads it back): true when it starts, or a word why it
     cannot. */
  function startMatch(from) {
    if (!enoughPlayers()) { note(t(settings.mode === 'coop' ? 'needOne' : 'needTwo')); return false; }
    if (teamsNow() && !teamsReady()) { note(t('needTeams')); return false; }
    const w = waitingForSecond();
    if (w) { note(t('needPair', { name: nameOf(w) })); return false; }
    S.unlock();
    closeDialogs();
    settings.last = B.packRoster(players);
    saveSettings();
    mode = 'play';
    paused = false; why = null; early = false; mended = 0;
    countIn = 0;
    cast = players;
    root.classList.add('tg-playing');
    letGo();
    measure();
    const box = arenaBox();
    const seed = nextSeed != null ? nextSeed : (Math.random() * 4294967296) >>> 0;
    nextSeed = null;
    stats = from ? from.stats : B.newStats(players.length);
    kept = null;                         // (its own rounds are kept from here on, not an earlier match's)
    sim = G.createMatch(Object.assign({
      aspect: box.w / box.h, target: settings.target, seed, players: players.map(matchPlayer),
      from: from ? { round: from.round, scores: from.scores, teams: from.teamScores, mode: from.mode, bag: from.bag } : null,
    }, chosen()));
    resetEffects();
    confetti = [];
    setFf(false);
    inputs.length = 0;
    heldAgain();
    pressedAt = roundFrom = performance.now();
    showCards();
    wantBack(true);
    wake(true);
    return true;
  }

  function toLobby() {
    mode = 'lobby';
    paused = false; why = null; early = false;
    countIn = 0;
    stats = null; L = null; learnSays = null;
    confetti = [];
    liftAll();
    learnt.clear();
    for (const p of players) p.away = false;
    setFf(false);
    root.classList.remove('tg-playing');
    showCards();
    renderKept();
    renderPlayers();
    measure();
    stir();
    buildPractice();
    wantBack(false);
    wake(false);
  }

  /* From the end card: another game with the same players, at once where it
     can be, or else by way of the waiting room, with a word why not. */
  function anotherGame(m) {
    settings.mode = m;
    saveSettings();
    renderTargets();
    if (!startMatch()) toLobby();
  }

  /* ── A match that is not finished ────────────────────────────────────── */

  /* As each round begins, and after each goal of football, the match is put
     away as it stands: for whoever closes the page, goes back to the players
     or drops the phone, and for a round that has to start over because
     something went wrong. One that has come nowhere yet does not take the
     place of an earlier one (and together, which is one round, never has). */
  const MATCH = 'tangent.match';
  let kept = null;           // the match as its round began
  function keepMatch() {
    kept = B.packMatch(sim, stats, players, { speed: settings.speed }, Date.now());
    if (kept.round < 2 && !kept.scores.concat(kept.teamScores).some(Boolean)) return;
    try { localStorage.setItem(MATCH, JSON.stringify(kept)); } catch (e) { /* for this visit only */ }
  }
  function forgetMatch() {
    kept = null;
    try { localStorage.removeItem(MATCH); } catch (e) { /* none was kept */ }
  }
  function keptMatch() {
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(MATCH) || 'null'); } catch (e) { /* none, or rubbish */ }
    return B.cleanMatch(raw || kept, HOW(), Date.now());
  }

  /* The match put aside, with its players, its game and its settings. */
  function goOnMatch() {
    const m = keptMatch();
    if (!m || mode === 'play') { renderKept(); return false; }
    liftAll();
    Object.assign(settings, { mode: m.game, target: m.target, balls: m.balls, extras: m.extras, mixed: cleanMixed(m.mixed), speed: m.speed, buttons: m.buttons, hold: m.hold });
    if (G.TEAMS[m.game] === 'optional') settings.teams = m.teams;
    if (m.buttons === 1) settings.spin = m.spin;
    players.length = 0;
    for (const q of m.players) players.push(Object.assign(cameBack(q), { wins: q.wins, away: q.away }));
    renderControls();
    renderTargets();
    renderPlayers();
    return startMatch(m);
  }

  /* The line of the waiting room that offers it: the game, and how it
     stands. */
  function renderKept() {
    const m = mode === 'lobby' ? keptMatch() : null, b = byId('tg-goon');
    b.hidden = !m;
    if (!m) return;
    const name = t('mode_' + m.game), who = byId('tg-goon-who');
    byId('tg-goon-what').textContent = t('goOn') + ': ' + (m.game === 'ball' ? name : t('goOnRound', { game: name, n: m.round }));
    who.textContent = '';
    const one = (sign, name, n) => { const el = make('span', 'tg-quick-one'); el.append(sign, make('span', '', name + ' ' + n)); who.appendChild(el); };
    if (m.teams || m.game === 'ball') for (const team of [0, 1]) one(teamSign(team), t('teamName' + team), m.teamScores[team]);
    else m.players.map((p, i) => ({ p, n: m.scores[i] })).sort((a, b) => b.n - a.n)
      .forEach(({ p, n }) => one(shapeSvg(COLOURS[p.colour].shape, COLOURS[p.colour][themeDark ? 'dark' : 'light']), p.name || COLOURS[p.colour][lang], n));
  }

  /* ── The browser's Back ──────────────────────────────────────────────── */

  /* A swipe from the screen's edge, a mouse's side button or the browser's
     own Back must not throw a match away. While one goes on (or the first
     steps, or the end card) the page has an entry of its own in the
     browser's history: Back takes that, and the match is paused; once more
     leaves the page, and the match is kept. Going back is not done at once:
     what is wanted meanwhile waits for it. */
  const trail = { has: false, want: false, going: false };
  function wantBack(on) { trail.want = on; settleBack(); }
  function settleBack() {
    if (trail.going || trail.has === trail.want) return;
    try {
      if (trail.want) { history.pushState({ tangent: 1 }, ''); trail.has = true; } else {
        trail.going = true;
        history.back();
        setTimeout(() => { if (trail.going) { trail.going = false; trail.has = false; settleBack(); } }, 3000);
      }
    } catch (e) { trail.going = false; /* no history here: Back leaves the page */ }
  }
  function onPop(e) {
    const had = trail.has;
    trail.has = !!(e.state && e.state.tangent);
    if (trail.going) { trail.going = false; settleBack(); return; }
    if (!had || trail.has) { if (mode === 'lobby') settleBack(); return; }
    if (mode === 'play') pause(true, ['why_back']);
    else if (mode !== 'lobby') toLobby();
  }

  /* ── Fast forward ────────────────────────────────────────────────────── */

  /* It is offered while a round goes on with only computer players in it:
     every other player is out of the round (the last ship, tag, light
     trails, where a ship that is gone stays gone), or no one else plays at
     all. */
  const OUT_FOR_THE_ROUND = new Set(['ships', 'tag', 'trails']);
  function onlyBotsLeft() {
    if (!sim || sim.practice || mode !== 'play' || sim.phase !== 'play') return false;
    let bots = 0;
    for (let i = 0; i < players.length && i < sim.ships.length; i++) {
      if (OUT_FOR_THE_ROUND.has(sim.mode) && !sim.ships[i].alive) continue;
      if (plays(players[i])) return false;
      bots++;
    }
    return bots > 0;
  }

  function setFf(on) {
    ff = !!on;
    const b = byId('tg-ffbtn');
    if (!b) return;
    b.setAttribute('aria-pressed', ff ? 'true' : 'false');
    byId('tg-ff-label').textContent = t(ff ? 'ffStop' : 'ffGo');
  }

  /* The button shown or not, each frame; it is hidden under the pause card,
     and leaving it off for good ends the fast forward. */
  let ffShown = false;
  function renderFf() {
    const show = !paused && onlyBotsLeft();
    if (!show && !paused && ff) setFf(false);
    if (show === ffShown) return;
    ffShown = show;
    byId('tg-ffbtn').hidden = !show;
    if (show) say(t('ffWhy'));
  }

  /* ── The pause ───────────────────────────────────────────────────────── */

  /* A match put aside, or going on again: after a short count while someone
     is flying, so that no one is taken by surprise. `reason`: why, where no
     one asked for it. */
  const COUNT_IN = 1.5;
  let pausedAt = 0;
  function pause(on, reason) {
    if (mode !== 'play') return;
    const was = paused;
    paused = !!on;
    if (paused) pausedAt = performance.now();
    why = paused ? reason || null : null;
    countIn = was && !paused && sim.phase === 'play' && !onlyBotsLeft() ? COUNT_IN : 0;
    if (countIn) S.play('count');
    if (paused) renderPause();
    showCards();
    if (paused) {
      byId('tg-resume').focus({ preventScroll: true });
      if (why) say(byId('tg-pause-why').textContent);
    } else {
      letGo();
      pressedAt = performance.now();
      wantBack(true);
    }
  }
  /* The game stands still: paused, or counting in again. */
  const still = () => mode === 'play' && (paused || countIn > 0);

  /* Nobody at the buttons (the window left for another, or the full screen
     by Esc or a swipe): a match with people in it waits for them. */
  function pauseForPeople(reason) {
    if (mode === 'play' && !paused && players.some(plays)) pause(true, reason);
  }

  /* A whole round without a press from anyone who has a button (three
     quarters of a minute of it at least): they have gone, and the next round
     waits for them. In football, which is one long round, after a goal. */
  const IDLE = { round: 45, ball: 90 };
  let pressedAt = 0, roundFrom = 0;   // the last press of anyone's, and when the round began
  function pauseIfGone() {
    const quiet = (performance.now() - pressedAt) / 1000;
    if (quiet > (sim.mode === 'ball' ? IDLE.ball : IDLE.round)) pauseForPeople(['why_idle']);
  }

  /* What is paused, why, how it stands, and for each player with a button of
     their own a switch: a computer plays for them while they are away. */
  function renderPause() {
    const line = byId('tg-pause-why'), list = byId('tg-pause-list');
    byId('tg-pause-pic').setAttribute('href', '#tg-pic-' + sim.mode);
    byId('tg-pause-line').textContent = matchLine();
    byId('tg-pause-rule').textContent = t('desc_' + sim.mode);
    line.textContent = why ? t(why[0], why[1]) : '';
    rebuilt(list, () => {
      list.textContent = '';
      standingsInto(list, true);
    });
    byId('tg-pause-stand').hidden = players.every(p => p.kind === 'bot');
    calmDown();
  }
  function setAway(p, on) {
    p.away = on;
    G.standIn(sim, players.indexOf(p), on ? 'normal' : null);
    renderPause();
  }

  /* A button that asks once more before it does what cannot be undone: its
     words change, and for a few seconds the next press does it. */
  const asks = new Map();    // the button -> the timer that takes the question back
  function asking(b, key, act) {
    const back = () => { clearTimeout(asks.get(b)); asks.delete(b); b.classList.remove('tg-sure'); b.textContent = t(key); };
    b.addEventListener('click', () => {
      if (asks.has(b)) { back(); act(); return; }
      b.classList.add('tg-sure');
      b.textContent = t('sure');
      asks.set(b, setTimeout(back, 3500));
    });
    b.calm = back;
  }
  function calmDown() { for (const b of [...asks.keys()]) b.calm(); }

  /* ── The match's end ─────────────────────────────────────────────────── */

  /* The sign of a player, or of a team, as an element. */
  function signOf(p) { return shapeSvg(COLOURS[p.colour].shape, colourOf(p)); }
  function teamSign(team) {
    const badge = make('span', 'tg-st-badge');
    badge.style.background = teamColour(team);
    return badge;
  }
  /* How many matches a player has won since the page was opened, or null. */
  function cupsOf(p) {
    if (!p.wins) return null;
    const el = make('span', 'tg-st-cups');
    el.append(picSvg('cup'), make('span', '', String(p.wins)));
    el.setAttribute('role', 'img');
    el.setAttribute('aria-label', t('cups', { n: p.wins }));
    return el;
  }
  /* What a player, or a team, did in the match, in words. */
  function didText(i, team) {
    return B.done(stats, sim, i, team).map(([what, n]) => t('did_' + what + (n === 1 ? '1' : ''), { n: lang === 'sv' ? String(n).replace('.', ',') : n })).join(', ');
  }
  const pointsText = (n) => (sim.mode === 'ball' ? (n === 1 ? t('goalsOne') : t('goalsMany', { n })) : (n === 1 ? t('pointsOne') : t('pointsMany', { n })));

  /* A line of the standings: a sign, a name over what was done, the matches
     won before, and the points. */
  function standing(cls, sign, name, did, cups, score) {
    const li = make('li', cls);
    const who = make('span', 'tg-st-who');
    who.appendChild(make('span', 'tg-st-name', name));
    if (did) who.appendChild(make('span', 'tg-st-did', did));
    li.append(sign, who);
    if (cups) li.appendChild(cups);
    if (score != null) li.appendChild(make('span', 'tg-st-score', score));
    return li;
  }

  /* How the match stands, or stood when it was over: the players, or the two
     teams with their players under them, the first first. On the pause card
     (`now`) without what each did, and with the switch of each person. */
  function standingsInto(list, now) {
    const did = (i, team) => (now ? '' : didText(i, team)), cups = (p) => (now ? null : cupsOf(p));
    const line = (p, i, cls, score) => {
      const li = standing(cls, signOf(p), nameOf(p), now && p.away ? t('away') : did(i), cups(p), score);
      if (now && p.kind !== 'bot') {
        const b = listButton('tg-away', 'away-' + p.id, t(p.away ? 'standBack' : 'standIn', { name: nameOf(p) }), () => setAway(p, !p.away));
        b.setAttribute('aria-pressed', String(!!p.away));
        b.append(picSvg('bot'), make('span', '', t('standInShort')));
        li.appendChild(b);
      }
      list.appendChild(li);
    };
    if (sim.mode === 'coop') players.forEach((p, i) => line(p, i, '', null));
    else if (sim.teamsOn) {
      const first = sim.champTeam >= 0 ? sim.champTeam : B.leader(sim) === 1 ? 1 : 0;
      for (const team of [first, 1 - first]) {
        list.appendChild(standing('tg-st-team' + (team === first && B.leader(sim) >= 0 ? ' tg-st-first' : ''), teamSign(team), t('teamName' + team), did(team, true), null, pointsText(sim.teams[team].score)));
        players.forEach((p, i) => { if (p.team === team) line(p, i, 'tg-st-of', null); });
      }
    } else {
      const lead = B.leader(sim);
      players.map((p, i) => ({ p, i, score: sim.players[i].score })).sort((a, b) => b.score - a.score || a.i - b.i)
        .forEach(({ p, i, score }) => line(p, i, i === lead ? 'tg-st-first' : '', pointsText(score)));
    }
  }

  const bestKey = () => players.length + { slow: 's', normal: '', fast: 'f' }[settings.speed];

  /* The end card: who won, how it went, and what a few of the players did
     more of than the others; or, of a match ended before its time (`soFar`),
     how it stood, and it can still be played on. */
  function showOver(soFar) {
    if (mode !== 'play') return;
    mode = 'over';
    early = !!soFar;
    paused = false; why = null; countIn = 0;
    const coop = sim.mode === 'coop', n = players.length, title = byId('tg-over-title'), sign = byId('tg-over-sign'), list = byId('tg-standings');
    for (const id of ['tg-over-title', 'tg-over-sign', 'tg-standings']) byId(id).textContent = '';
    const champ = !early && sim.champion >= 0 ? players[sim.champion] : null, champTeam = early ? -1 : sim.champTeam;
    const won = coop || early ? [] : sim.teamsOn ? players.filter(p => p.team === champTeam) : champ ? [champ] : [];
    for (const p of won) p.wins += 1;

    if (early) {
      const lead = B.leader(sim);
      title.textContent = t('soFar') + ': ' + (lead < 0 ? t('even') : t('leads', { name: sim.teamsOn ? t('teamName' + lead) : nameOf(players[lead]) }));
    } else if (coop) {
      // rounded down, as the clock is: 3.96 s kept as 4 would be read as 0:04 from then on
      const key = bestKey(), old = settings.best[key] || 0, time = Math.floor(sim.survived * 100) / 100;
      if (time > old) { settings.best[key] = time; saveSettings(); }
      title.textContent = t(n === 1 ? 'coopOver1' : 'coopOver', { time: clock(time) });
      list.appendChild(make('li', 'tg-st-coop', old > 0 && time > old ? t('coopNewBest') : t('coopBest', { time: clock(Math.max(old, time)) })));
      if (old > 0 && time > old) party(players.map(colourOf));
    } else if (champTeam >= 0) { title.textContent = t('teamWins', { team: t('teamName' + champTeam) }); sign.appendChild(teamSign(champTeam)); }
    else if (champ) { title.textContent = t('matchWin', { name: nameOf(champ) }); sign.appendChild(signOf(champ)); }
    standingsInto(list, false);
    if (won.length) party(won.map(colourOf));
    if (!early) forgetMatch();

    renderTitles();
    renderRounds();
    byId('tg-again').textContent = t(early ? 'resume' : 'again');
    showCards();
    wantBack(true);         // (paused by Back and then ended, the match has no entry left)
    say(title.textContent);
    // the next match is not started by a press meant for this one
    if (!early) fresh(byId('tg-over'));
    byId('tg-again').focus({ preventScroll: true });
  }
  /* Its first button: the same again, or on with the one that was ended. */
  function again() {
    if (!early) { startMatch(); return; }
    mode = 'play'; early = false; paused = true;
    pause(false);
  }
  /* A match ended from the pause: how it stood, where there is anything to
     say, and the players. */
  function endEarly() {
    if (mode !== 'play') return;
    if (sim.mode !== 'coop' && stats.rounds.length) showOver(true); else toLobby();
  }

  /* What a few of them did more of than anyone else. */
  function renderTitles() {
    const box = byId('tg-titles');
    box.textContent = '';
    if (early) return;
    for (const { i, what, n } of B.titles(stats, sim)) {
      const p = players[i], li = make('li'), text = make('span', 'tg-ti-text'), title = t('ti_' + what), reason = t('tw_' + what, { n });
      li.style.setProperty('--tg-c', colourOf(p));
      text.append(make('b', '', title), make('span', '', nameOf(p) + ': ' + reason));
      li.append(signOf(p), text);
      box.appendChild(li);
    }
  }

  /* Round by round: who took it (and in mixed, which game it was). */
  function renderRounds() {
    const rounds = byId('tg-rounds'), mixed = sim.game === 'mix';
    rounds.textContent = '';
    rounds.classList.toggle('tg-rounds-mixed', mixed);
    stats.rounds.forEach((r, k) => {
      const li = document.createElement('li');
      const p = !sim.teamsOn && r.unit >= 0 ? players[r.unit] : null;
      const who = r.unit < 0 ? null : sim.teamsOn ? t('teamName' + r.unit) : nameOf(p);
      const label = who ? t('roundBy', { n: k + 1, name: who }) : t('roundNone', { n: k + 1 });
      li.setAttribute('aria-label', mixed ? label + ', ' + t('mode_' + r.mode) : label);
      li.style.setProperty('--tg-c', r.unit < 0 ? COL.muted : unitColour(r.unit));
      li.appendChild(mixed ? picSvg(r.mode) : r.unit < 0 ? make('span', 'tg-rd-none') : sim.teamsOn ? teamSign(r.unit) : signOf(p));
      rounds.appendChild(li);
    });
  }

  function showCards() {
    const done = mode === 'learn' && !!L && L.done;
    byId('tg-lobby').hidden = mode !== 'lobby';
    byId('tg-learn').hidden = mode !== 'learn';
    byId('tg-learn').classList.toggle('tg-learn-done', done);
    byId('tg-learnt').hidden = !done;
    byId('tg-pause').hidden = !(mode === 'play' && paused);
    byId('tg-over').hidden = mode !== 'over';
    byId('tg-pausebtn').hidden = !(mode === 'play' && !paused);
    placePause();
    // a button that is gone keeps no keyboard: Enter is the game's again (not
    // every browser sees to it)
    const f = document.activeElement;
    if (f && f !== document.body && f.closest('[hidden]')) f.blur();
  }

  /* ── When something goes wrong ───────────────────────────────────────── */

  /* An error is told to the console, and the game goes on as well as it can:
     a round starts over from where the match was kept, and if that does not
     help the players are back in the waiting room, where the match can be
     gone on with. In the waiting room the computers' game is left off. What
     the page can do nothing about is said over it (tg-oops). */
  let mended = 0;            // the round that has been started over for an error
  let faults = 0, drawFaults = 0;
  const seen = [];           // the errors, for a letter about them

  let toldAt = -Infinity;
  function tellError(e) {
    const text = String((e && e.message) || e).slice(0, 200), again = seen[seen.length - 1] === text && performance.now() - toldAt < 10000;
    toldAt = performance.now();
    if (again) return;                 // (once is enough of what happens at every step)
    seen.push(text);
    if (seen.length > 5) seen.shift();
    if (typeof reportFailure === 'function') reportFailure('tangent', e); else console.error(e);
  }
  function oops(key) {
    if (window.tangentOops) window.tangentOops(t(key), true);
  }
  function upset(e) {
    tellError(e);
    faults += 1;
    try {
      if (mode === 'play' && kept && mended !== kept.round) {
        const from = B.cleanMatch(Object.assign({}, kept, { at: Date.now() }), HOW(), Date.now()), round = kept.round;
        if (!startMatch(from)) throw new Error('the round did not start over');
        mended = round;
        notice = { text: t('oopsRound'), until: performance.now() + 5000 };
        say(notice.text);
      } else if (mode !== 'lobby') {
        toLobby();
        note(t(keptMatch() ? 'oopsMatch' : 'oopsStop'), 12000);
      } else if (faults < 5) {
        demoMay = false;
        buildPractice();
      } else { sim = null; oops('oopsPage'); }
    } catch (e2) { sim = null; tellError(e2); oops('oopsPage'); }
  }
  /* A picture that could not be drawn is one picture: the next one may be. */
  function drawUpset(e) {
    if (!drawFaults) tellError(e);
    drawFaults += 1;
    canvas.width = canvas.width;       // (what an error left set goes with it)
    if (drawFaults === 90) oops('oopsPage');
  }

  /* The pause button sits in the widest gap between the seats, so that no
     player's tap lands on it. */
  function placePause() {
    const btn = byId('tg-pausebtn');
    if (!btn) return;
    const seats = players.filter(p => p.seat).map(p => seatXY(p.seat));
    let at;
    const inset = 26;
    if (!seats.length) at = toNatural(F.lw - inset - 8, STRIP / 2);
    else {
      const P = 2 * (F.pw + F.ph);
      const tOf = (q) => {
        const d = [q.y, F.pw - q.x, F.ph - q.y, q.x];
        let e = 0;
        for (let k = 1; k < 4; k++) if (d[k] < d[e]) e = k;
        return [q.x, F.pw + q.y, F.pw + F.ph + (F.pw - q.x), 2 * F.pw + F.ph + (F.ph - q.y)][e];
      };
      const ts = seats.map(tOf).sort((a, b) => a - b);
      let gap = -1, mid = 0;
      for (let k = 0; k < ts.length; k++) {
        const a = ts[k], b = k + 1 < ts.length ? ts[k + 1] : ts[0] + P;
        if (b - a > gap) { gap = b - a; mid = ((a + b) / 2) % P; }
      }
      // the point of the rim at mid, moved in from the edge
      const x = mid < F.pw ? mid : mid < F.pw + F.ph ? F.pw : mid < 2 * F.pw + F.ph ? F.pw - (mid - F.pw - F.ph) : 0;
      const y = mid < F.pw ? 0 : mid < F.pw + F.ph ? mid - F.pw : mid < 2 * F.pw + F.ph ? F.ph : F.ph - (mid - 2 * F.pw - F.ph);
      at = { x: clamp(x, inset, F.pw - inset), y: clamp(y, inset, F.ph - inset) };
    }
    const q = toLayout(at.x, at.y);
    btn.style.left = Math.round(q.x - 20) + 'px';
    btn.style.top = Math.round(q.y - 20) + 'px';
  }

  /* ── Input ───────────────────────────────────────────────────────────── */

  /* Every button goes to the game down and up (a tap is both, and with
     taps only the down counts), at the next step. A key, a mouse button or
     a gamepad button is a control; in the waiting room one that is no
     one's seats a new player, or with two buttons each is the right button
     of the player waiting for one. The press that seats a player is only
     kept as held, not played. */
  function buttonDown(p, b, quiet) {
    if (!quiet) { p.flash = performance.now(); p.flashB = b; if (mode === 'lobby') lightUp(p); }
    pressedAt = performance.now();
    inputs.push({ id: p.id, b, down: true, quiet: !!quiet });
  }
  function buttonUp(p, b) {
    inputs.push({ id: p.id, b, down: false, quiet: false });
  }

  function applyInputs() {
    while (inputs.length) {
      const e = inputs.shift();
      const i = cast.findIndex(p => p.id === e.id);
      if (!sim || i < 0 || i >= sim.ships.length || cast[i].away) continue;
      if (e.down) G.press(sim, i, e.b, e.quiet); else G.release(sim, i, e.b);
    }
  }

  function press(control, kind, info) {
    if (held.has(control)) return;
    if (mode === 'learn') {
      if (L.done) return;
      held.add(control);
      learnt.set(control, learnSide(kind, info));
      buttonDown(cast[0], learnt.get(control), false);
      return;
    }
    const hit = controlOf(control);
    if (mode === 'lobby') {
      held.add(control);
      if (hit) { buttonDown(hit.p, hit.b, false); return; }
      const w = waitingForSecond();
      if (w) { pairUp(w, control, kind, info); buttonDown(w, 1, true); return; }
      const p = join(kind, control, info, null);
      if (p) buttonDown(p, 0, true); else held.delete(control);
      return;
    }
    // while the match stands still a press is only kept, for a button that
    // turns the ship while it is held
    if (mode === 'play' && hit) { held.add(control); buttonDown(hit.p, hit.b, still()); }
  }

  function lift(control) {
    if (!held.delete(control)) return;
    const hit = controlOf(control);
    if (hit) buttonUp(hit.p, hit.b);
    learnt.delete(control);
  }

  /* In the first steps, with two buttons: whether a key, a mouse button or a
     gamepad's button is the left one (0) or the right one (1). */
  const LEFT = new Set(['ArrowLeft', 'KeyA', 'KeyQ', 'KeyZ', 'ShiftLeft', 'Digit1', 'Numpad4']);
  function learnSide(kind, info) {
    if (settings.buttons !== 2) return 0;
    const left = kind === 'key' ? LEFT.has(info.code) : kind === 'mouse' ? info.button === 0 : [2, 4, 6, 14].includes(info.button);
    return left ? 0 : 1;
  }

  /* Fingers: each one down on a seat is a press of its button (the half
     it is in, with two each); the button comes up when the last finger on
     it does. */
  function fingerOn(id, b) {
    for (const f of fingers.values()) if (f.id === id && f.b === b) return true;
    return false;
  }
  function fingerDown(pointerId, p, b, quiet) {
    fingers.set(pointerId, { id: p.id, b });
    buttonDown(p, b, quiet);
  }
  function fingerUp(pointerId) {
    const f = fingers.get(pointerId);
    if (!f) return;
    fingers.delete(pointerId);
    if (fingerOn(f.id, f.b)) return;
    const p = cast.find(q => q.id === f.id);
    if (p) buttonUp(p, f.b);
  }

  /* Every button let go: the window lost the focus, and no key or button
     can be known to be down any more. */
  function liftAll() {
    for (const c of [...held]) lift(c);
    for (const id of [...fingers.keys()]) fingerUp(id);
  }

  function touchAt(pointerId, clientX, clientY) {
    const r = stage.getBoundingClientRect();
    const n = toNatural(clientX - r.left, clientY - r.top);
    if (mode === 'learn') {
      if (!L.done) fingerDown(pointerId, cast[0], settings.buttons === 2 && clientX - r.left >= F.lw / 2 ? 1 : 0, false);
      return;
    }
    if (mode === 'lobby') {
      const near = nearestSeat(n.x, n.y);
      if (near.p && near.d < F.rb * 1.5) { fingerDown(pointerId, near.p, seatButton(near.p.seat, n.x, n.y), false); return; }
      if (players.length >= G.MAX_PLAYERS) { note(t('full')); return; }
      const seat = freeSeat(n.x, n.y);
      if (!seat) { note(t('noRoom')); return; }
      const p = join('touch', null, {}, seat);
      if (p) fingerDown(pointerId, p, seatButton(seat, n.x, n.y), true);
      return;
    }
    if (mode !== 'play') return;
    const near = nearestSeat(n.x, n.y);
    if (near.p && near.d <= Math.max(2.4 * F.rb, 0.22 * Math.min(F.pw, F.ph))) fingerDown(pointerId, near.p, seatButton(near.p.seat, n.x, n.y), still());
  }

  /* A finger that stays down on its player's seat in the waiting room slides
     the seat along, round the corners too, to wherever there is room. */
  const SLIDE = 14;          // pixels a finger moves before it is a slide and no press
  function touchMoved(pointerId, clientX, clientY) {
    const f = fingers.get(pointerId);
    if (mode !== 'lobby' || !f) return;
    const p = players.find(q => q.id === f.id), r = stage.getBoundingClientRect(), n = toNatural(clientX - r.left, clientY - r.top);
    if (!p || !p.seat) return;
    if (!f.from) f.from = n;
    if (!f.slides && Math.hypot(n.x - f.from.x, n.y - f.from.y) < SLIDE) return;
    f.slides = true;
    const seat = seatFrom(n.x, n.y);
    if (seatFits(seat, p)) p.seat = seat;
  }

  const UI = 'button, a, input, select, textarea, label, summary, dialog, .tg-card, .tg-learn';

  /* Fingers and pens by pointer events; the mouse by its own events, which
     come for every button (a pointer event comes only for the first button
     down and the last one up). */
  function onPointerDown(e) {
    S.unlock();
    if (e.pointerType === 'mouse') return;
    if (e.target.closest && e.target.closest(UI)) return;
    e.preventDefault();
    touchAt(e.pointerId, e.clientX, e.clientY);
  }
  function onPointerUp(e) {
    if (e.pointerType !== 'mouse') fingerUp(e.pointerId);
  }
  function onPointerMove(e) {
    if (e.pointerType !== 'mouse' && fingers.has(e.pointerId)) touchMoved(e.pointerId, e.clientX, e.clientY);
  }
  function onMouseDown(e) {
    S.unlock();
    if (e.target.closest && e.target.closest(UI)) return;
    e.preventDefault();
    press('m:' + e.button, 'mouse', { button: e.button });
  }
  function onMouseUp(e) {
    lift('m:' + e.button);
  }

  const NOT_KEYS = new Set(['Tab', 'Escape', 'Enter', 'NumpadEnter', 'MetaLeft', 'MetaRight', 'OSLeft', 'OSRight',
    'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'CapsLock', 'ContextMenu', 'NumLock', 'ScrollLock',
    'PrintScreen', 'Fn', 'FnLock', 'Power', 'Sleep', 'WakeUp', 'Help', 'Eject']);
  function bindable(e) {
    if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return false;
    const c = e.code || e.key || '';
    if (!c || NOT_KEYS.has(c) || e.key === 'Escape' || e.key === 'Enter' || e.key === 'Tab') return false;
    return !/^F\d+$/.test(c) && !/^(Browser|Audio|Media|Launch|Lang|Volume)/.test(c);
  }

  function dialogOpen() {
    return !!document.querySelector('dialog[open]');
  }

  function onKeyDown(e) {
    S.unlock();
    if (dialogOpen()) {
      // Enter is Done for a player's dialog, wherever in it a click left off
      const on = e.target && e.target.closest && e.target.closest('button, a, input');
      if (e.key === 'Enter' && !e.repeat && !on && byId('tg-who').open) { e.preventDefault(); byId('tg-who').close(); }
      return;
    }
    const tgt = e.target;
    const typing = tgt && tgt.closest && tgt.closest('input, select, textarea, [contenteditable="true"]');
    if (typing) return;
    const onControl = tgt && tgt.closest && tgt.closest('button, a, summary');
    if (e.key === 'Escape') {
      if (mode === 'play') { e.preventDefault(); pause(!paused); }
      else if (mode !== 'lobby') { e.preventDefault(); toLobby(); }
      return;
    }
    // (a card that has just come up takes no key either)
    if (onControl && (e.key === 'Enter' || e.key === ' ') && performance.now() < freshUntil) { e.preventDefault(); return; }
    if (e.key === 'Enter' && !onControl && !e.repeat) {
      if (mode === 'lobby') { e.preventDefault(); startMatch(); }
      else if (mode === 'over') { e.preventDefault(); again(); }
      else if (mode === 'play' && paused) { e.preventDefault(); pause(false); }
      return;
    }
    if (!bindable(e)) return;
    const control = 'k:' + (e.code || e.key);
    const known = !!controlOf(control);
    // Space is the focused button's own key; but in a match, paused or at its
    // end, a player's key is the player's: it never plays on or starts again
    if (onControl && e.key === ' ' && (mode === 'lobby' || mode === 'learn' || !known)) return;
    if (mode === 'lobby' || mode === 'learn' || known) e.preventDefault();
    if (e.repeat) return;
    press(control, 'key', { code: e.code || '', key: e.key || '' });
  }

  function onKeyUp(e) {
    const control = 'k:' + (e.code || e.key);
    if (mode !== 'lobby' && !dialogOpen() && (controlOf(control) || performance.now() < freshUntil)) e.preventDefault();   // (some browsers press a button as Space comes up)
    lift(control);
  }

  const padDown = {};
  function pollPads() {
    if (!navigator.getGamepads) return;
    let pads;
    try { pads = navigator.getGamepads(); } catch (e) { return; }
    if (!pads) return;
    for (const gp of pads) {
      if (!gp || !gp.connected) continue;
      gp.buttons.forEach((b, k) => {
        const id = gp.index + ':' + k;
        const down = !!(b.pressed || b.value > 0.6);
        if (down && !padDown[id]) padPress(gp, k);
        else if (!down && padDown[id]) lift('p:' + id);
        padDown[id] = down;
      });
    }
  }
  function padPress(gp, k) {
    if (dialogOpen()) return;
    if (gp.mapping === 'standard' && k === 9) {
      if (mode === 'lobby') startMatch();
      else if (mode === 'play') pause(!paused);
      else if (performance.now() < freshUntil) return;
      else if (mode === 'learn') { if (L.done) endLearn(!players.length); }
      else again();
      return;
    }
    press('p:' + gp.index + ':' + k, 'pad', { pad: gp.index + 1, button: k });
  }

  /* A gamepad gone (its battery, its cable), and someone plays on it: the
     match waits, and says so; when it is there again that is said too. */
  function padGone(e) {
    for (const id of Object.keys(padDown)) if (id.startsWith(e.gamepad.index + ':')) { delete padDown[id]; lift('p:' + id); }
    const n = e.gamepad.index, on = (c) => typeof c === 'string' && c.startsWith('p:' + n + ':');
    const whose = players.filter(p => plays(p) && (on(p.control) || on(p.control2)));
    if (whose.length) pauseForPeople(['why_pad', { n: n + 1, names: whose.map(nameOf).join(', ') }]);
  }
  function padBack(e) {
    if (mode === 'play' && paused && why && why[0] === 'why_pad' && why[1].n === e.gamepad.index + 1) { why = ['why_padBack', { n: why[1].n }]; renderPause(); }
  }

  /* ── Effects ─────────────────────────────────────────────────────────── */

  let trails = [];           // per ship: recent places
  let bits = [];             // sparks and pieces
  let rings = [];            // shock waves
  let words = [];            // a word by a ship, for a moment: { i, text, until }
  let confetti = [];         // falling round the card that shows who won
  let shake = 0;
  let banner = null;         // { text, colour, shape, until }
  let notice = null;         // { text, until }: said over the arena, whatever else is there
  let closingAt = -1;
  // no shaking, no blinking, no confetti: chosen here, or on the device
  const reduced = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  const calmNow = () => settings.calm || reduced.matches;

  function resetEffects() {
    trails = (sim ? sim.ships : []).map(() => []);
    bits = []; rings = []; words = []; shake = 0; banner = null; closingAt = -1;
  }

  function jolt(sec) { if (!calmNow()) shake = sec; }

  function burst(x, y, colour, n, speed, life, size) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2, v = speed * (0.35 + Math.random() * 0.65);
      bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: life * (0.6 + Math.random() * 0.4), max: life, colour, r: size * (0.6 + Math.random() * 0.6) });
    }
    if (bits.length > 900) bits.splice(0, bits.length - 900);
  }

  /* A word by ship i for a moment, in place of the one it had. */
  function wordBy(i, key) {
    words = words.filter(w => w.i !== i);
    words.push({ i, text: t(key), until: performance.now() + 1300 });
  }

  /* Confetti in the winners' colours and gold, over the whole stage. */
  function party(colours) {
    if (calmNow()) return;
    for (let k = 0; k < 120; k++) {
      confetti.push({
        x: Math.random() * F.lw, y: -20 - Math.random() * F.lh * 0.6, vx: (Math.random() - 0.5) * 60, vy: 130 + Math.random() * 130,
        a: Math.random() * Math.PI * 2, va: (Math.random() - 0.5) * 9, w: 6 + Math.random() * 5, h: 4 + Math.random() * 4,
        colour: k % 3 ? colours[k % colours.length] : COL.star,
      });
    }
  }

  /* While fast forwarding only a ship's end and a round's or the match's
     end are heard, not a din of everything else five times over. */
  const LOUD = new Set(['die', 'round', 'match']);
  function sound(name, arg) { if (!demoOn() && (!ff || LOUD.has(name))) S.play(name, arg); }
  /* Words that come up are a match's: in the first steps the strip has them,
     and the computers of the waiting room play without. */
  function tell(b) {
    if (mode === 'lobby' || mode === 'learn') return;
    banner = b;
    say(b.text);
  }

  function drain() {
    const now = performance.now(), match = mode === 'play' && !sim.practice;
    for (const e of sim.events) {
      const p = e.i != null && e.i >= 0 ? cast[e.i] : null;
      if (stats && match) B.note(stats, e, sim);
      switch (e.type) {
        case 'round':
          resetEffects();
          if (!match) break;
          keepMatch();
          if (pressedAt < roundFrom) pauseIfGone();
          roundFrom = now;
          if (sim.game === 'mix') say(t('round', { n: sim.round }) + ': ' + t('mode_' + sim.mode) + '. ' + t('desc_' + sim.mode));
          break;
        case 'count': sound('count'); break;
        case 'tick': sound('tick', e.n); break;
        case 'go': sound('go'); break;
        case 'launch': sound('launch', e.i); if (p) burst(e.x, e.y, colourOf(p), 5, 14, 0.3, 0.5); break;
        case 'latch': sound('latch', e.i); break;
        case 'wall': sound('wall'); break;
        case 'bump': sound('bump'); burst(e.x, e.y, COL.ink, 6, 12, 0.3, 0.45); break;
        case 'pop':
          sound('pop');
          for (const k of [e.a, e.b]) if (cast[k]) burst(e.x, e.y, colourOf(cast[k]), 3, 10, 0.35, 0.45);
          break;
        case 'die':
          sound('die');
          if (p) {
            burst(e.x, e.y, colourOf(p), 26, 34, 0.9, 0.8);
            rings.push({ x: e.x, y: e.y, r: G.SHIP_R, life: 0.5, max: 0.5, colour: colourOf(p) });
          }
          jolt(0.35);
          break;
        case 'shield':
          sound('shield');
          rings.push({ x: e.x, y: e.y, r: G.SHIP_R * 1.7, life: 0.4, max: 0.4, colour: p ? colourOf(p) : COL.ink });
          wordBy(e.i, 'up_saved');
          break;
        case 'extra':
          sound(e.kind === 'sweep' ? 'sweep' : 'extra');
          burst(e.x, e.y, COL.star, 10, 18, 0.5, 0.5);
          if (e.kind === 'sweep') rings.push({ x: e.x, y: e.y, r: G.SHIP_R, life: 0.35, max: 0.35, grow: G.SWEEP_R / 0.35, colour: p ? colourOf(p) : COL.ink });
          wordBy(e.i, 'up_' + e.kind);
          break;
        case 'closing': sound('closing'); closingAt = now; break;
        case 'kick': sound('kick', e.speed); if (p) burst(e.x, e.y, colourOf(p), 4, 10, 0.25, 0.4); break;
        case 'post': sound('post'); break;
        case 'clack': sound('clack'); break;
        case 'respawn':
          sound('respawn');
          rings.push({ x: e.x, y: e.y, r: 1, life: 0.45, max: 0.45, colour: COL.ink });
          break;
        case 'goal': {
          const col = teamColour(e.team);
          sound('goal');
          burst(e.x, e.y, col, 40, 40, 1.0, 0.8);
          rings.push({ x: e.x, y: e.y, r: G.BALL_R, life: 0.6, max: 0.6, colour: col });
          jolt(0.3);
          if (match) keepMatch();
          if (!sim.practice && sim.phase === 'play') tell({ text: t('goalFor', { team: t('teamName' + e.team) }), colour: col, shape: null, until: now + 1700 });
          if (match) pauseIfGone();
          break;
        }
        case 'roundEnd': {
          const tie = ['ships', 'tag', 'trails'].includes(sim.mode) ? t('roundDraw') : t('drawTie');
          if (e.coop) {
            sound('round', false);
            tell({ text: t(cast.length === 1 ? 'coopOver1' : 'coopOver', { time: clock(e.time) }), colour: COL.warn, shape: null });
          } else if (e.team != null) {
            sound('round', e.team >= 0);
            tell(e.team < 0 ? { text: tie, colour: COL.wall, shape: null }
              : { text: t(sim.mode === 'ball' ? 'teamWins' : 'teamRound', { team: t('teamName' + e.team) }), colour: teamColour(e.team), shape: null });
          } else {
            const w = e.i >= 0 ? cast[e.i] : null;
            if (mode !== 'learn') sound('round', !!w);
            tell(w ? { text: t('roundWin', { name: nameOf(w) }), colour: colourOf(w), shape: COLOURS[w.colour].shape } : { text: tie, colour: COL.wall, shape: null });
          }
          break;
        }
        case 'splat': sound('splat'); if (p) burst(e.x, e.y, colourOf(p), 4, 8, 0.25, 0.5); break;
        case 'tag': sound('tag'); rings.push({ x: e.x, y: e.y, r: G.SHIP_R, life: 0.5, max: 0.5, colour: COL.warn }); break;
        case 'collect': sound('chime'); burst(e.x, e.y, COL.star, 10, 18, 0.5, 0.5); break;
        case 'zone': sound('zone'); rings.push({ x: e.x, y: e.y, r: 2, life: 0.6, max: 0.6, colour: COL.ink }); break;
        case 'knock': sound('bump'); break;
        case 'revive':
          sound('latch', e.i);
          rings.push({ x: e.x, y: e.y, r: 1, life: 0.5, max: 0.5, colour: p ? colourOf(p) : COL.ink });
          break;
        case 'spare':
          sound('spare');
          tell({ text: e.left > 0 ? t('spare', { n: e.left }) : t('spareLast'), colour: COL.warn, shape: null, until: now + 1800 });
          break;
        case 'gate':
          sound(e.done || (e.k === G.CHECKPOINTS - 1) ? 'lap' : 'gate');
          if (p) rings.push({ x: e.x, y: e.y, r: G.CHECK_R, life: 0.4, max: 0.4, colour: colourOf(p) });
          break;
        case 'burst': sound('burst'); break;
        case 'match': sound('match'); break;
        default: break;
      }
    }
    sim.events.length = 0;
  }

  function tickEffects(dt) {
    const f = Math.pow(0.04, dt);   // drag
    for (const b of bits) { b.x += b.vx * dt; b.y += b.vy * dt; b.vx *= f; b.vy *= f; b.life -= dt; }
    if (bits.length) bits = bits.filter(b => b.life > 0);
    for (const r of rings) { r.r += (r.grow || 46) * dt; r.life -= dt; }
    if (rings.length) rings = rings.filter(r => r.life > 0);
    for (const c of confetti) { c.a += c.va * dt; c.x += (c.vx + 40 * Math.sin(c.a)) * dt; c.y += c.vy * dt; }
    if (confetti.length) confetti = confetti.filter(c => c.y < F.lh + 20);
    shake = Math.max(0, shake - dt);
  }

  /* ── Drawing ─────────────────────────────────────────────────────────── */

  const COL = { bg: '#eef1f4', arena: '#fbfcfd', dot: '#d5dbe2', wall: '#9aa4b0', warn: '#c64f22', ink: '#161b22', muted: '#5d6773', card: 'rgba(255,255,255,0.9)', ball: '#ffffff', ballink: '#161b22', star: '#d9a300' };
  let themeDark = false;
  let ground = null, groundKey = '';

  function readColours() {
    themeDark = root.getAttribute('data-theme') === 'dark';
    const cs = getComputedStyle(stage);
    for (const k of Object.keys(COL)) {
      const v = cs.getPropertyValue('--tg-' + k).trim();
      if (v) COL[k] = v;
    }
    groundKey = '';
    renderPlayers();
    renderKept();
  }

  const FONT = '"IBM Plex Sans", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

  /* The arena's floor, drawn once for its size: a dot every 5 units. */
  function drawGround() {
    const wpx = sim.w * V.k, hpx = sim.h * V.k;
    const key = [Math.round(wpx), Math.round(hpx), F.dpr, COL.arena, COL.dot].join('|');
    if (key !== groundKey) {
      groundKey = key;
      ground = document.createElement('canvas');
      ground.width = Math.max(1, Math.round(wpx * F.dpr));
      ground.height = Math.max(1, Math.round(hpx * F.dpr));
      const g = ground.getContext('2d');
      g.scale(F.dpr, F.dpr);
      g.fillStyle = COL.arena;
      g.fillRect(0, 0, wpx, hpx);
      g.fillStyle = COL.dot;
      const s = 5 * V.k, r = Math.max(0.7, 0.28 * V.k);
      for (let x = s; x < wpx - 1; x += s) for (let y = s; y < hpx - 1; y += s) g.fillRect(x - r / 2, y - r / 2, r, r);
    }
    ctx.drawImage(ground, V.ox, V.oy, wpx, hpx);
  }

  /* A frame, from the floor up. What is read during a round (the score, the
     seats, the words that come up) lies on the floor, and whatever flies is
     drawn over it, so that no ship is ever hidden; only between rounds do
     words lie over everything. */
  function draw(now) {
    if (breaks.draw) { breaks.draw -= 1; throw new Error(breaks.word); }
    setLayout();
    ctx.fillStyle = COL.bg;
    ctx.fillRect(0, 0, F.lw, F.lh);
    if (!sim) return;
    fitWorld();
    setNatural();
    drawGround();
    drawWalls();
    const off = () => (shake > 0 ? (Math.random() - 0.5) * shake * 2.4 : 0), sx = off(), sy = off();
    inWorld(sx, sy, drawFloor);
    drawSeats(now);
    setLayout();
    drawUnder(now);
    setNatural();
    inWorld(sx, sy, () => drawFlight(now));
    setLayout();
    drawOver(now);
  }

  /* Something drawn in the arena's own units, kept within it. */
  function inWorld(sx, sy, paint) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(V.ox, V.oy, sim.w * V.k, sim.h * V.k);
    ctx.clip();
    ctx.translate(V.ox + sx * V.k, V.oy + sy * V.k);
    ctx.scale(V.k, V.k);
    paint();
    ctx.restore();
  }

  /* The walls, and what is outside them once they close in. */
  function drawWalls() {
    const W = sim.walls;
    const wx = V.ox + W.x0 * V.k, wy = V.oy + W.y0 * V.k, ww = (W.x1 - W.x0) * V.k, wh = (W.y1 - W.y0) * V.k;
    if (sim.closing) {
      ctx.fillStyle = COL.bg;
      ctx.globalAlpha = 0.75;
      ctx.beginPath();
      ctx.rect(V.ox, V.oy, sim.w * V.k, sim.h * V.k);
      ctx.rect(wx, wy, ww, wh);
      ctx.fill('evenodd');
      ctx.globalAlpha = 1;
    }
    ctx.lineWidth = sim.closing ? 2.5 : 1.5;
    ctx.strokeStyle = sim.closing ? COL.warn : COL.wall;
    ctx.strokeRect(wx, wy, ww, wh);
  }

  /* Football's pitch: the halfway line and circle, and each goal in the
     colour of the team that defends it, with its posts. */
  function drawPitch() {
    const ax = sim.axis === 'x', L = ax ? sim.w : sim.h, C = ax ? sim.h : sim.w, mid = C / 2;
    const P = (u, v) => (ax ? [u, v] : [v, u]);
    ctx.save();
    ctx.lineWidth = 0.4;
    ctx.strokeStyle = COL.wall;
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.moveTo(...P(L / 2, 0));
    ctx.lineTo(...P(L / 2, C));
    const [mx, my] = P(L / 2, mid);
    ctx.moveTo(mx + 12, my);
    ctx.arc(mx, my, 12, 0, Math.PI * 2);
    ctx.stroke();
    for (const team of [0, 1]) {
      const u = team ? L : 0, col = teamColour(team);
      const [gx, gy] = P(u, mid);
      ctx.fillStyle = col;
      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.09;
      ctx.beginPath();
      ctx.arc(gx, gy, G.GOAL_HALF + 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = 0.4;
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(...P(u, mid - G.GOAL_HALF));
      ctx.lineTo(...P(u, mid + G.GOAL_HALF));
      ctx.stroke();
      ctx.fillStyle = COL.ink;
      for (const v of [mid - G.GOAL_HALF, mid + G.GOAL_HALF]) {
        const [px, py] = P(u, v);
        ctx.beginPath();
        ctx.arc(px, py, G.POST_R + 0.35, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawBalls() {
    for (const b of sim.balls) {
      if (!b.live) continue;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.globalAlpha = themeDark ? 0.4 : 0.16;
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.arc(0.5, 0.8, G.BALL_R, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = COL.ball;
      ctx.beginPath();
      ctx.arc(0, 0, G.BALL_R, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 0.35;
      ctx.strokeStyle = COL.ballink;
      ctx.stroke();
      // a patch and its seams, turning as the ball rolls (dark on the ball in either theme)
      ctx.rotate(b.roll);
      ctx.fillStyle = COL.ballink;
      ctx.strokeStyle = COL.ballink;
      ctx.beginPath();
      for (let k = 0; k < 5; k++) {
        const a = -Math.PI / 2 + (k * 2 * Math.PI) / 5;
        if (k) ctx.lineTo(Math.cos(a) * 1.2, Math.sin(a) * 1.2); else ctx.moveTo(Math.cos(a) * 1.2, Math.sin(a) * 1.2);
      }
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = 0.3;
      ctx.beginPath();
      for (let k = 0; k < 5; k++) {
        const a = -Math.PI / 2 + (k * 2 * Math.PI) / 5;
        ctx.moveTo(Math.cos(a) * 1.2, Math.sin(a) * 1.2);
        ctx.lineTo(Math.cos(a) * G.BALL_R * 0.96, Math.sin(a) * G.BALL_R * 0.96);
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  /* Paint: the floor's squares in their colours, one path per colour. */
  function drawPaint() {
    const C = G.PAINT_CELL, cols = sim.paintCols, n = sim.tally.length, paths = [];
    for (let u = 0; u < n; u++) paths.push(new Path2D());
    const used = new Array(n).fill(false);
    for (let k = 0; k < sim.paint.length; k++) {
      const u = sim.paint[k];
      if (u < 0 || u >= n) continue;
      const cx = k % cols, cy = (k - cx) / cols;
      paths[u].rect(cx * C, cy * C, C + 0.03, C + 0.03);
      used[u] = true;
    }
    ctx.save();
    ctx.globalAlpha = themeDark ? 0.42 : 0.5;
    for (let u = 0; u < n; u++) {
      if (!used[u]) continue;
      ctx.fillStyle = unitColour(u);
      ctx.fill(paths[u]);
    }
    ctx.restore();
  }

  /* Race: the island, the checkpoints, and a faint line from each ship to
     its next one (their numbers are drawn upright with the words). */
  function drawCourse() {
    const ob = sim.obstacles[0];
    ctx.save();
    ctx.fillStyle = COL.wall;
    ctx.globalAlpha = 0.3;
    ctx.beginPath();
    ctx.arc(ob.x, ob.y, ob.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.8;
    ctx.lineWidth = 0.5;
    ctx.strokeStyle = COL.wall;
    ctx.stroke();
    ctx.lineWidth = 0.6;
    for (const q of sim.course.points) {
      ctx.globalAlpha = 0.07;
      ctx.fillStyle = COL.ink;
      ctx.beginPath();
      ctx.arc(q.x, q.y, G.CHECK_R, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.6;
      ctx.strokeStyle = COL.ink;
      ctx.stroke();
    }
    ctx.lineWidth = 0.35;
    ctx.setLineDash([1.2, 1.2]);
    sim.ships.forEach((s, i) => {
      if (!s.alive || !cast[i]) return;
      const q = G.nextCheck(sim, i);
      ctx.globalAlpha = 0.3;
      ctx.strokeStyle = colourOf(cast[i]);
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(q.x, q.y);
      ctx.stroke();
    });
    ctx.restore();
  }

  /* King: the circle, tinted with whoever has it alone, dashed when shared,
     and an arc that runs down to its next move. */
  function drawZone() {
    const z = sim.zone, col = z.holder >= 0 ? unitColour(z.holder) : COL.ink;
    ctx.save();
    ctx.globalAlpha = z.holder >= 0 ? 0.2 : 0.06;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 0.7;
    ctx.strokeStyle = z.contested ? COL.warn : col;
    if (z.contested) ctx.setLineDash([2, 1.5]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 0.5;
    ctx.strokeStyle = COL.muted;
    ctx.beginPath();
    ctx.arc(z.x, z.y, z.r + 1.6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(z.next / G.ZONE_MOVE, 0, 1));
    ctx.stroke();
    ctx.restore();
  }

  /* Light trails: each ship's trail, fading in three steps with age. */
  function drawTrails() {
    const pts = sim.trail;
    if (!pts.length) return;
    const n = cast.length, now = sim.clock, AGES = [0.4 * G.TRAIL_LIFE, 0.7 * G.TRAIL_LIFE, Infinity], ALPHA = [0.9, 0.55, 0.25];
    const paths = [], last = new Array(n).fill(null);
    for (let o = 0; o < n; o++) paths.push(AGES.map(() => new Path2D()));
    for (const q of pts) {
      if (q.o < 0 || q.o >= n) continue;
      const age = now - q.t;
      const b = age < AGES[0] ? 0 : age < AGES[1] ? 1 : 2;
      const prev = last[q.o];
      if (prev && Math.hypot(q.x - prev.x, q.y - prev.y) < 3) {
        if (prev.b !== b) paths[q.o][b].moveTo(prev.x, prev.y);
        paths[q.o][b].lineTo(q.x, q.y);
      } else paths[q.o][b].moveTo(q.x, q.y);
      last[q.o] = { x: q.x, y: q.y, b };
    }
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = G.TRAIL_R * 2;
    for (let o = 0; o < n; o++) {
      ctx.strokeStyle = colourOf(cast[o]);
      for (let b = 2; b >= 0; b--) { ctx.globalAlpha = ALPHA[b]; ctx.stroke(paths[o][b]); }
    }
    ctx.restore();
  }

  function drawStars(now) {
    for (const st of sim.stars) {
      if (!st.live) continue;
      ctx.save();
      ctx.translate(st.x, st.y);
      ctx.rotate(now / 900);
      shapePath(ctx, 'star', G.STAR_R * 1.15);
      ctx.fillStyle = COL.star;
      ctx.fill();
      ctx.lineWidth = 0.3;
      ctx.strokeStyle = COL.ballink;
      ctx.stroke();
      ctx.restore();
    }
  }

  /* Together: the cannon, turning as it fires. */
  function drawCannon() {
    const c = sim.cannon, x = sim.w / 2, y = sim.h / 2;
    ctx.save();
    ctx.strokeStyle = COL.warn;
    ctx.lineWidth = 1.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(c.angle) * (G.CANNON_R + 2.2), y + Math.sin(c.angle) * (G.CANNON_R + 2.2));
    ctx.stroke();
    ctx.fillStyle = COL.ink;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.arc(x, y, G.CANNON_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /* Extras: gold discs, each with a picture of what it gives, upright as the
     screen is held; one about to go blinks. */
  function drawExtras(now) {
    for (const q of sim.extras) {
      const R = G.EXTRA_R * Math.min(1, 0.3 + q.age * 3);
      ctx.save();
      ctx.translate(q.x, q.y);
      ctx.rotate((F.angle * Math.PI) / 180);
      if (G.EXTRA_LIFE - q.age < 2) ctx.globalAlpha = calmNow() ? 0.55 : Math.floor(now / 150) % 2 ? 0.35 : 1;
      ctx.fillStyle = COL.star;
      ctx.strokeStyle = COL.ballink;
      ctx.lineWidth = R * 0.12;
      ctx.beginPath();
      ctx.arc(0, 0, R, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = COL.ballink;
      ctx.beginPath();
      if (q.kind === 'shield') {
        ctx.moveTo(0, -R * 0.62);
        ctx.lineTo(R * 0.5, -R * 0.42);
        ctx.quadraticCurveTo(R * 0.52, R * 0.3, 0, R * 0.64);
        ctx.quadraticCurveTo(-R * 0.52, R * 0.3, -R * 0.5, -R * 0.42);
        ctx.closePath();
        ctx.fill();
      } else if (q.kind === 'triple') {
        for (const [x, y] of [[-0.42, 0.22], [0, -0.36], [0.42, 0.22]]) { ctx.moveTo((x + 0.22) * R, y * R); ctx.arc(x * R, y * R, R * 0.22, 0, Math.PI * 2); }
        ctx.fill();
      } else {
        ctx.arc(0, 0, R * 0.17, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = R * 0.14;
        for (const r of [0.4, 0.66]) { ctx.beginPath(); ctx.arc(0, 0, R * r, 0, Math.PI * 2); ctx.stroke(); }
      }
      ctx.restore();
    }
  }

  /* What lies on the arena's floor. */
  function drawFloor() {
    if (sim.mode === 'ball') drawPitch();
    if (sim.mode === 'paint' && sim.paint) drawPaint();
    if (sim.mode === 'race' && sim.course) drawCourse();
    if (sim.mode === 'king' && sim.zone) drawZone();
    if (sim.mode === 'trails') drawTrails();
  }

  /* What flies over it. */
  function drawFlight(now) {
    const ships = sim.ships;
    if (sim.mode === 'collect') drawStars(now);
    if (sim.extras.length) drawExtras(now);
    // each circle's track, faintly, and where a flying ship's next circle would be
    ctx.lineWidth = 0.35;
    for (let i = 0; i < ships.length; i++) {
      const s = ships[i], p = cast[i];
      if (!s.alive || !p) continue;
      ctx.strokeStyle = colourOf(p);
      if (s.mode === 'orbit') {
        ctx.globalAlpha = 0.22;
        ctx.beginPath();
        ctx.arc(s.cx, s.cy, G.ORBIT_R, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 0.35;
        ctx.fillStyle = colourOf(p);
        ctx.beginPath();
        ctx.arc(s.cx, s.cy, 0.45, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // with two buttons each, the circles either way, fainter
        const two = sim.buttons === 2;
        ctx.globalAlpha = two ? 0.09 : 0.13;
        ctx.setLineDash([1.2, 1.4]);
        ctx.beginPath();
        for (const d of two ? [1, -1] : [sim.spin]) {
          const c = G.centreFor(s.x, s.y, s.vx, s.vy, d);
          ctx.moveTo(c.x + G.ORBIT_R, c.y);
          ctx.arc(c.x, c.y, G.ORBIT_R, 0, Math.PI * 2);
        }
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    ctx.globalAlpha = 1;
    for (let i = 0; i < ships.length; i++) if (ships[i].alive && cast[i] && aims(cast[i])) drawAim(ships[i], colourOf(cast[i]));

    // trails
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < ships.length; i++) {
      const s = ships[i], p = cast[i];
      if (!p) continue;
      // the last quarter second of the ship's path, by the game's clock
      const tr = trails[i] || (trails[i] = []);
      if (s.alive) {
        const lastPt = tr[tr.length - 1];
        if (!lastPt || Math.hypot(lastPt.x - s.x, lastPt.y - s.y) > 0.25) tr.push({ x: s.x, y: s.y, c: sim.clock });
      }
      while (tr.length && (sim.clock - tr[0].c > 0.24 || tr.length > 48)) tr.shift();
      if (tr.length < 2) continue;
      ctx.strokeStyle = colourOf(p);
      ctx.globalAlpha = 0.28;
      ctx.lineWidth = G.SHIP_R * 0.75;
      ctx.beginPath();
      ctx.moveTo(tr[0].x, tr[0].y);
      for (let k = 1; k < tr.length; k++) ctx.lineTo(tr[k].x, tr[k].y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // spheres, one path per colour, fading ones apart
    const n = cast.length;
    for (let pass = 0; pass < (themeDark ? 3 : 2); pass++) {
      for (let o = 0; o < n; o++) {
        ctx.beginPath();
        let any = false;
        for (const b of sim.bullets) {
          if (b.owner !== o || b.dead) continue;
          const fading = b.life - b.age < 0.9;
          if (pass === 0 && fading) continue;
          if (pass === 1 && !fading) continue;
          const r = pass === 2 ? G.BULLET_R * 2.1 : G.BULLET_R;
          ctx.moveTo(b.x + r, b.y);
          ctx.arc(b.x, b.y, r, 0, Math.PI * 2);
          any = true;
        }
        if (!any) continue;
        ctx.fillStyle = colourOf(cast[o]);
        ctx.globalAlpha = pass === 0 ? 1 : pass === 1 ? 0.45 : 0.16;
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    // together: the arena's own spheres, dark with a glowing core, so that
    // no player's colour is mistaken for them
    if (sim.mode === 'coop') {
      const body = new Path2D(), core = new Path2D();
      let any = false;
      for (const b of sim.bullets) {
        if (b.dead || b.unit !== -1) continue;
        body.moveTo(b.x + G.BULLET_R * 1.1, b.y);
        body.arc(b.x, b.y, G.BULLET_R * 1.1, 0, Math.PI * 2);
        core.moveTo(b.x + G.BULLET_R * 0.5, b.y);
        core.arc(b.x, b.y, G.BULLET_R * 0.5, 0, Math.PI * 2);
        any = true;
      }
      if (any) {
        ctx.fillStyle = COL.ink;
        ctx.fill(body);
        ctx.fillStyle = COL.warn;
        ctx.fill(core);
      }
      if (sim.cannon) drawCannon();
    }
    if (sim.mode === 'ball') drawBalls();

    // ships
    for (let i = 0; i < ships.length; i++) {
      const s = ships[i], p = cast[i];
      if (!s.alive || !p) continue;
      let a = 1;
      if (s.safe > 0 && sim.phase === 'play' && !sim.practice && ['ships', 'coop', 'trails'].includes(sim.mode)) a = calmNow() ? 0.55 : Math.floor(now / 90) % 2 ? 0.35 : 1;
      const fl = flashOf(p, now);
      ctx.globalAlpha = a;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(Math.atan2(s.vy, s.vx));
      if (fl > 0) {
        ctx.globalAlpha = a * 0.35 * fl;
        ctx.fillStyle = colourOf(p);
        ctx.beginPath();
        ctx.arc(0, 0, G.SHIP_R * (1.6 + 1.2 * (1 - fl)), 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = a;
      }
      shapePath(ctx, COLOURS[p.colour].shape, G.SHIP_R * 1.15);
      ctx.fillStyle = colourOf(p);
      ctx.fill();
      ctx.lineWidth = 0.45;
      ctx.strokeStyle = COL.arena;
      ctx.stroke();
      drawNose();
      ctx.restore();
      if (s.shield || s.triple > 0) {
        ctx.save();
        ctx.translate(s.x, s.y);
        if (s.shield) {
          ctx.strokeStyle = colourOf(p);
          ctx.fillStyle = colourOf(p);
          ctx.beginPath();
          ctx.arc(0, 0, G.SHIP_R * 1.95, 0, Math.PI * 2);
          ctx.globalAlpha = a * 0.16;
          ctx.fill();
          ctx.globalAlpha = a * 0.95;
          ctx.lineWidth = 0.6;
          ctx.stroke();
        }
        if (s.triple > 0) {
          // three at a time: a gold ring that runs out
          ctx.strokeStyle = COL.star;
          ctx.globalAlpha = 1;
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.arc(0, 0, G.SHIP_R * 2.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(s.triple / G.TRIPLE_TIME, 0, 1));
          ctx.stroke();
        }
        ctx.restore();
      }
      if (sim.mode === 'tag' && i === sim.it) {
        // "it": a ring, and the fuse burning down round it
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.strokeStyle = COL.warn;
        ctx.lineWidth = 0.7;
        ctx.globalAlpha = calmNow() ? 0.9 : 0.6 + 0.4 * Math.sin(now / 120);
        ctx.beginPath();
        ctx.arc(0, 0, G.SHIP_R * 2.1, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(0, 0, G.SHIP_R * 2.9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(sim.fuse / G.TAG_FUSE, 0, 1));
        ctx.stroke();
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;

    // sparks and shock waves
    for (const b of bits) {
      ctx.globalAlpha = Math.max(0, b.life / b.max);
      ctx.fillStyle = b.colour;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const r of rings) {
      ctx.globalAlpha = Math.max(0, r.life / r.max) * 0.8;
      ctx.strokeStyle = r.colour;
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  /* The way a ship is heading, on the ship itself: most of the shapes look
     the same whichever way they go. */
  function drawNose() {
    const r = G.SHIP_R;
    ctx.beginPath();
    ctx.moveTo(r * 0.92, 0);
    ctx.lineTo(r * 0.12, r * 0.44);
    ctx.lineTo(r * 0.34, 0);
    ctx.lineTo(r * 0.12, -r * 0.44);
    ctx.closePath();
    ctx.fillStyle = COL.arena;
    ctx.fill();
  }

  /* The tangent: from a ship that circles, the line it flies along if it
     leaves its circle now, as far as the wall, fading. For the learner, and
     for whoever has been given it. */
  const AIM = 44;
  const aims = (p) => p.aim && p.kind !== 'bot' && !p.away;
  function drawAim(s, colour) {
    if (s.mode !== 'orbit') return;
    const v = Math.hypot(s.vx, s.vy) || 1, ux = s.vx / v, uy = s.vy / v, w = sim.walls;
    const toWall = Math.min(ux > 0 ? (w.x1 - s.x) / ux : ux < 0 ? (w.x0 - s.x) / ux : Infinity, uy > 0 ? (w.y1 - s.y) / uy : uy < 0 ? (w.y0 - s.y) / uy : Infinity);
    const from = G.SHIP_R * 1.7, to = Math.min(AIM, toWall - 0.5);
    if (to <= from + 1) return;
    const line = ctx.createLinearGradient(s.x + ux * from, s.y + uy * from, s.x + ux * AIM, s.y + uy * AIM);
    line.addColorStop(0, colour);
    line.addColorStop(1, 'transparent');
    ctx.save();
    ctx.strokeStyle = line;
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 0.7;
    ctx.lineCap = 'round';
    ctx.setLineDash([1.5, 1.7]);
    ctx.beginPath();
    ctx.moveTo(s.x + ux * from, s.y + uy * from);
    ctx.lineTo(s.x + ux * to, s.y + uy * to);
    ctx.stroke();
    ctx.restore();
  }

  function flashOf(p, now) {
    const d = (now - (p.flash || 0)) / 260;
    return d >= 0 && d < 1 ? 1 - d : 0;
  }

  // how a seat's text turns to face the player sitting at that edge
  const FACE = [Math.PI, -Math.PI / 2, 0, Math.PI / 2];

  /* An arrow round a circle of radius r at (x, 0): clockwise, or mirrored
     anticlockwise. */
  function turnArrow(x, r, anti, colour) {
    ctx.save();
    ctx.translate(x, 0);
    if (anti) ctx.scale(-1, 1);
    const a0 = -Math.PI * 0.8, a1 = Math.PI * 0.45;
    ctx.strokeStyle = colour;
    ctx.fillStyle = colour;
    ctx.lineWidth = Math.max(2, r * 0.26);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, r, a0, a1);
    ctx.stroke();
    // the head, along the way the arc goes at its end
    const ex = Math.cos(a1) * r, ey = Math.sin(a1) * r, tx = -Math.sin(a1), ty = Math.cos(a1), h = r * 0.62;
    ctx.beginPath();
    ctx.moveTo(ex + tx * h * 0.9, ey + ty * h * 0.9);
    ctx.lineTo(ex - tx * h * 0.35 + Math.cos(a1) * h * 0.6, ey - ty * h * 0.35 + Math.sin(a1) * h * 0.6);
    ctx.lineTo(ex - tx * h * 0.35 - Math.cos(a1) * h * 0.6, ey - ty * h * 0.35 - Math.sin(a1) * h * 0.6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  /* Whether a seated player's button b is held down (a finger on it). */
  const seatHeld = (p, b) => fingerOn(p.id, b);

  /* A player's sign on their seat, pointing up as they see it. */
  function seatSign(p, x, y, r) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-Math.PI / 2);
    shapePath(ctx, COLOURS[p.colour].shape, r);
    ctx.fillStyle = colourOf(p);
    ctx.fill();
    ctx.restore();
  }

  /* What stands on a seat in a match: the sign over the points; and while a
     round is played that has something to count, how its player is doing in
     it below them, larger, so that everyone reads their own from where they
     sit. */
  function seatFigures(p, i, size) {
    const rb = F.rb * size, q = sim.players[i];
    if (!q) return;
    const points = sim.mode === 'coop' ? '' : String(sim.teamsOn ? sim.teams[q.team].score : q.score), live = liveFigure(sim.teamsOn ? q.team : i);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const say = (text, x, y, px, colour) => {
      ctx.font = '600 ' + Math.round(rb * px) + 'px ' + FONT;
      ctx.fillStyle = colour;
      ctx.fillText(text, x * rb, y * rb);
    };
    if (live) {
      seatSign(p, -0.3 * rb, -0.36 * rb, 0.19 * rb);
      say(points, 0.26, -0.33, 0.38, COL.muted);
      say(live, 0, 0.3, 0.56, COL.ink);
    } else {
      seatSign(p, 0, points ? -0.26 * rb : 0, (points ? 0.27 : 0.36) * rb);
      if (points) say(points, 0, 0.36, 0.5, COL.ink);
    }
  }

  /* Before a match: the sign, and under it the player's name, as large as
     fits; on a pill, whose middle line runs through it, with a little of
     the floor round it. */
  function seatName(p, two) {
    const rb = F.rb;
    if (!p.name) { seatSign(p, 0, 0, (two ? 0.3 : 0.36) * rb); return; }
    seatSign(p, 0, (two ? -0.12 : -0.22) * rb, (two ? 0.3 : 0.36) * rb);
    const y = (two ? 0.68 : 0.45) * rb;
    fitFont(p.name, 600, Math.round(rb * 0.36), (two ? 1.9 : 1.62) * rb, 8);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (two) {
      ctx.lineWidth = 5;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = COL.arena;
      ctx.strokeText(p.name, 0, y);
    }
    ctx.fillStyle = COL.ink;
    ctx.fillText(p.name, 0, y);
  }

  /* A seat with one button: a disc, lit as it is pressed or held. */
  function drawDisc(p, now, dim) {
    const rb = F.rb, fl = flashOf(p, now);
    ctx.globalAlpha = dim * 0.55;
    ctx.beginPath();
    ctx.arc(0, 0, rb * (1 + 0.08 * fl), 0, Math.PI * 2);
    ctx.fillStyle = COL.arena;
    ctx.fill();
    ctx.fillStyle = colourOf(p);
    ctx.globalAlpha = dim * (0.14 + Math.max(0.45 * fl, settings.hold && seatHeld(p, 0) ? 0.3 : 0));
    ctx.fill();
    ctx.globalAlpha = dim;
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = colourOf(p);
    ctx.stroke();
  }

  /* A seat with two: a pill, its left half turning left and its right half
     right, and a disc in the middle for the player's sign and figures. */
  function drawPill(p, now, dim) {
    const rb = F.rb, L = seatHalf(), col = colourOf(p), fl = flashOf(p, now);
    const pill = () => {
      ctx.beginPath();
      ctx.moveTo(-L + rb, -rb);
      ctx.lineTo(L - rb, -rb);
      ctx.arc(L - rb, 0, rb, -Math.PI / 2, Math.PI / 2);
      ctx.lineTo(-L + rb, rb);
      ctx.arc(-L + rb, 0, rb, Math.PI / 2, Math.PI * 1.5);
      ctx.closePath();
    };
    pill();
    ctx.fillStyle = COL.arena;
    ctx.globalAlpha = dim * 0.55;
    ctx.fill();
    ctx.fillStyle = col;
    ctx.globalAlpha = dim * 0.14;
    ctx.fill();
    // a half pressed a moment ago, or held while buttons are held
    for (const b of [0, 1]) {
      const lit = Math.max(p.flashB === b ? 0.45 * fl : 0, settings.hold && seatHeld(p, b) ? 0.3 : 0);
      if (!lit) continue;
      ctx.save();
      pill();
      ctx.clip();
      ctx.fillStyle = col;
      ctx.globalAlpha = dim * lit;
      ctx.fillRect(b ? 0 : -L, -rb, L, 2 * rb);
      ctx.restore();
    }
    ctx.globalAlpha = dim;
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = col;
    pill();
    ctx.stroke();
    ctx.globalAlpha = dim * 0.45;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -rb);
    ctx.lineTo(0, rb);
    ctx.stroke();
    ctx.globalAlpha = dim;
    turnArrow(-L / 2 - rb * 0.24, rb * 0.36, true, col);
    turnArrow(L / 2 + rb * 0.24, rb * 0.36, false, col);
    ctx.fillStyle = COL.arena;
    ctx.beginPath();
    ctx.arc(0, 0, rb * (mode !== 'lobby' ? 0.7 : 0.5), 0, Math.PI * 2);
    ctx.fill();
  }

  /* The seats, each turned to its player; faint while its ship is out of
     the round. */
  function drawSeats(now) {
    const two = settings.buttons === 2;
    cast.forEach((p, i) => {
      if (!p.seat) return;
      const q = seatXY(p.seat), ship = sim.ships[i];
      const dim = mode !== 'lobby' && sim.phase === 'play' && ship && !ship.alive ? 0.4 : 1;
      ctx.save();
      ctx.translate(q.x, q.y);
      ctx.rotate(FACE[p.seat.edge]);
      if (two) drawPill(p, now, dim); else drawDisc(p, now, dim);
      ctx.globalAlpha = dim;
      if (mode === 'lobby') seatName(p, two); else seatFigures(p, i, two ? 0.8 : 1);
      ctx.restore();
    });
    ctx.globalAlpha = 1;
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  let lastChips = null, lastLine = '';   // where the score's chips were last drawn, and the line beside them, for the tests

  /* Letters no larger than px, made smaller until the text is within room. */
  function fitFont(text, weight, px, room, least) {
    ctx.font = weight + ' ' + px + 'px ' + FONT;
    const w = ctx.measureText(text).width;
    if (w <= room) return px;
    const less = Math.max(least, Math.floor((px * room) / w));
    ctx.font = weight + ' ' + less + 'px ' + FONT;
    return less;
  }
  /* A text in lines no wider than room, in the letters set: as few as it
     takes, and as even as they can be, no word left alone on the last. */
  let linesKept = { key: '', lines: [] };
  function linesOf(text, room) {
    const key = ctx.font + '|' + room + '|' + text;
    if (linesKept.key === key) return linesKept.lines;
    const within = (w) => {
      const out = [];
      let line = '';
      for (const word of text.split(' ')) {
        const more = line ? line + ' ' + word : word;
        if (line && ctx.measureText(more).width > w) { out.push(line); line = word; } else line = more;
      }
      out.push(line);
      return out;
    };
    const most = within(room).length;
    let lo = 0, hi = room;
    for (let k = 0; k < 9; k++) { const mid = (lo + hi) / 2; if (within(mid).length <= most) hi = mid; else lo = mid; }
    linesKept = { key, lines: within(hi) };
    return linesKept.lines;
  }

  /* How unit u (a player, or with teams a team) is doing in the round being
     played, in figures, in the games that have something to count: the floor
     in per cent, stars, seconds in the circle, the lap. */
  function liveFigure(u) {
    if (sim.practice || sim.phase !== 'play') return '';
    switch (sim.mode) {
      case 'paint': return Math.round((100 * sim.tally[u]) / (sim.paintCols * sim.paintRows)) + '%';
      case 'collect': return String(sim.tally[u]);
      case 'king': return String(Math.floor(sim.tally[u]));
      case 'race': return Math.min(G.LAPS, Math.floor((sim.prog[u] || 0) / G.CHECKPOINTS) + 1) + '/' + G.LAPS;
      default: return '';
    }
  }

  /* What the board shows: between rounds the points; during one, how each is
     doing in it, or in the other games the points still. Teams, and the
     players without a seat: a seat shows its own player's. Before them the
     time that is left, or in tag who is "it" and for how long. */
  function boardEntries() {
    const out = [], live = sim.phase === 'play' && !sim.practice;
    if (sim.mode === 'coop') {
      out.push({ shape: null, colour: COL.warn, text: clock(sim.phase === 'play' ? sim.roundTime : sim.survived) + (sim.spares ? '  +' + sim.spares : '') });
      return out;
    }
    if (live && sim.mode === 'paint') {
      const left = Math.max(0, G.PAINT_TIME - sim.roundTime);
      out.push({ shape: null, colour: left <= G.PAINT_TICKS ? COL.warn : COL.muted, part: left / G.PAINT_TIME, text: clock(Math.ceil(left)) });
    }
    if (live && sim.mode === 'tag' && sim.it >= 0 && players[sim.it]) {
      const p = players[sim.it];
      out.push({ shape: COLOURS[p.colour].shape, colour: COL.warn, name: p.name, text: String(Math.max(0, Math.ceil(sim.fuse))) });
    }
    if (sim.teamsOn) for (const team of [0, 1]) out.push({ shape: null, colour: teamColour(team), name: t('teamName' + team), text: liveFigure(team) || String(sim.teams[team].score) });
    else players.forEach((p, i) => {
      if (p.seat || !sim.players[i]) return;
      out.push({
        shape: COLOURS[p.colour].shape, colour: colourOf(p), name: p.name, text: liveFigure(i) || String(sim.players[i].score),
        dim: live && sim.ships[i] && !sim.ships[i].alive,
      });
    });
    return out;
  }

  /* The board: chips in a row. Where no one has a seat they are in the strip
     over the arena, the players' names by their points where all fit, and
     what is played beside them; otherwise where no seat and no button is.
     Many of them on a narrow screen are made smaller, and then two rows. */
  function drawBoard(entries) {
    const strip = F.strip > 0, room = F.lw - (strip ? 74 : 20);
    let left = F.lw;
    if (entries.length) {
      const fs0 = clamp(F.lw * 0.022, 13, 18), named = entries.some(e => e.name);
      // the letters, a chip's height, with names or without, the rows
      const tries = strip ? [[16, 30, true, 1], [16, 30, false, 1], [13, 22, false, 1], [13, 21, false, 2], [11, 19, false, 2]]
        : [[fs0, fs0 * 1.9, false, 1], [13, 24, false, 1], [13, 24, false, 2], [12, 21, false, 3]];
      let how = null;
      for (const [fs, h, names, most] of tries) {
        if (names && !named) continue;
        ctx.font = '600 ' + fs + 'px ' + FONT;
        const say = entries.map(e => (names && e.name ? e.name + '\u2002' : '') + e.text);
        const w = say.map(s => ctx.measureText(s).width + h * 0.9 + fs * 1.1);
        const rows = [[]];
        let x = 0;
        w.forEach((wk, k) => {
          if (x + wk > room && x > 0) { rows.push([]); x = 0; }
          rows[rows.length - 1].push(k);
          x += wk + 4;
        });
        how = { fs, h, say, w, rows, names, wide: Math.max(...rows.map(r => r.reduce((a, k) => a + w[k] + 4, -4))) };
        if (rows.length <= most && how.wide <= room) break;
      }
      const high = how.rows.length * (how.h + 3) - 3;
      const at = strip ? { x: Math.max(8, Math.min((F.lw - how.wide) / 2, F.lw - 62 - how.wide)), y: (STRIP - high) / 2 } : chipSpot(how.wide, high);
      left = at.x;
      lastChips = { x: at.x, y: at.y, w: how.wide, h: high, rows: how.rows.length, names: how.names, texts: how.say };
      ctx.font = '600 ' + how.fs + 'px ' + FONT;
      how.rows.forEach((row, r) => {
        const y = at.y + r * (how.h + 3);
        let x = at.x + (how.wide - row.reduce((a, k) => a + how.w[k] + 4, -4)) / 2;
        for (const k of row) { drawChip(entries[k], how.say[k], x, y, how.w[k], how.h, how.fs); x += how.w[k] + 4; }
      });
    }
    lastLine = '';
    if (!strip) return;
    // what is played, to the left of the points, if there is room for it
    ctx.font = '500 14px ' + FONT;
    ctx.textAlign = 'left';
    ctx.fillStyle = COL.muted;
    lastLine = [matchLine(), matchLine().split(' \u00b7 ')[0]].find(s => 16 + ctx.measureText(s).width + 14 <= left) || '';
    if (lastLine) ctx.fillText(lastLine, 16, STRIP / 2 + 1);
    ctx.textAlign = 'center';
  }

  function drawChip(e, text, x, y, w, h, fs) {
    ctx.globalAlpha = e.dim ? 0.45 : 1;
    ctx.fillStyle = COL.card;
    roundRect(x, y, w, h, h / 2);
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = COL.dot;
    ctx.stroke();
    ctx.save();
    ctx.translate(x + h / 2, y + h / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = e.colour;
    if (e.shape) shapePath(ctx, e.shape, fs * 0.42);
    else { ctx.beginPath(); ctx.arc(0, 0, fs * (e.part == null ? 0.36 : 0.46), 0, Math.PI * 2); }
    if (e.part == null) ctx.fill();
    else {
      // time: a clock face that empties
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = e.colour;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, fs * 0.36, 0, Math.PI * 2 * e.part);
      ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = COL.ink;
    ctx.textAlign = 'left';
    ctx.fillText(text, x + h * 0.95, y + h / 2 + 1);
    ctx.textAlign = 'center';
    ctx.globalAlpha = 1;
  }

  /* What is played, in a line: the game, the round, the points to win. */
  function matchLine() {
    const name = t('mode_' + sim.mode), out = [sim.game === 'mix' ? t('mode_mix') + ': ' + name : name];
    if (sim.mode === 'coop') {
      const best = settings.best[bestKey()];
      if (best) out.push(t('bestIs', { time: clock(best) }));
    } else {
      if (sim.mode !== 'ball') out.push(t('round', { n: sim.round }));
      out.push(t('firstToN', { n: sim.target }));
    }
    return out.join(' \u00b7 ');
  }

  /* A place for the score's chips, w by h, that covers no seat and not the
     pause button: the top or bottom middle, or a corner; or else inside the
     seats, on the floor (the ships fly over it). */
  function chipSpot(w, h) {
    const m = 10;
    const seats = players.filter(p => p.seat).map(p => { const q = seatXY(p.seat); return toLayout(q.x, q.y); });
    const pb = byId('tg-pausebtn');
    const pr = pb && !pb.hidden ? { x: pb.offsetLeft, y: pb.offsetTop, w: pb.offsetWidth, h: pb.offsetHeight } : null;
    const top = m, bottom = F.lh - m - h, mid = (F.lw - w) / 2;
    const inside = 2 * F.rb + 14;
    const spots = [
      { x: mid, y: top }, { x: mid, y: bottom }, { x: m, y: top }, { x: F.lw - m - w, y: top }, { x: m, y: bottom }, { x: F.lw - m - w, y: bottom },
      { x: mid, y: inside }, { x: mid, y: F.lh - inside - h }, { x: mid, y: (F.lh - h) / 2 },
    ];
    const r = seatHalf() + 8;
    const free = (c) => seats.every(q => {
      const dx = Math.max(c.x - q.x, 0, q.x - (c.x + w)), dy = Math.max(c.y - q.y, 0, q.y - (c.y + h));
      return dx * dx + dy * dy > r * r;
    }) && (!pr || pr.x > c.x + w + 6 || pr.x + pr.w < c.x - 6 || pr.y > c.y + h + 6 || pr.y + pr.h < c.y - 6);
    return spots.find(free) || spots[spots.length - 1];
  }

  /* The large letters' size: the count, "Go!". */
  const bigSize = () => clamp(Math.min(F.lw, F.lh) * 0.2, 54, 150);

  /* The words under the ships, upright as the screen is held. */
  function drawUnder(now) {
    const cx = F.lw / 2, cy = F.lh / 2, big = bigSize();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    lastChips = null;
    if (mode === 'play' || mode === 'over') {
      if (sim.mode === 'ball') {
        // football: each team's goals, large and faint, in the half it defends
        const ax = sim.axis === 'x', L = ax ? sim.w : sim.h, C = ax ? sim.h : sim.w;
        ctx.font = '600 ' + Math.round(clamp(C * V.k * 0.42, 40, 260)) + 'px ' + FONT;
        for (const team of [0, 1]) {
          const u = team ? L * 0.75 : L * 0.25;
          const q = ax ? worldToLayout(u, C / 2) : worldToLayout(C / 2, u);
          ctx.globalAlpha = 0.13;
          ctx.fillStyle = teamColour(team);
          ctx.fillText(String(sim.teams[team].score), q.x, q.y);
        }
        ctx.globalAlpha = 1;
      }
      if (sim.mode !== 'ball' || F.strip) drawBoard(boardEntries());
    }

    // race: the checkpoints' numbers, upright
    if (sim.mode === 'race' && sim.course) {
      ctx.font = '600 ' + Math.round(clamp(V.k * G.CHECK_R * 0.9, 11, 28)) + 'px ' + FONT;
      ctx.fillStyle = COL.ink;
      ctx.globalAlpha = 0.7;
      sim.course.points.forEach((q, k) => { const l = worldToLayout(q.x, q.y); ctx.fillText(String(k + 1), l.x, l.y + 1); });
      ctx.globalAlpha = 1;
    }
    drawWords(now);
    if (sim.practice || sim.phase !== 'play' || mode === 'lobby') return;

    if (sim.t < 0.7) {
      ctx.globalAlpha = 1 - sim.t / 0.7;
      ctx.font = '600 ' + Math.round(big * (1 + sim.t * 0.5)) + 'px ' + FONT;
      ctx.fillStyle = COL.ink;
      ctx.fillText(t('go'), cx, cy);
    }
    // paint: the last seconds, large on the floor
    const left = sim.mode === 'paint' ? G.PAINT_TIME - sim.roundTime : 0;
    if (left > 0 && left <= G.PAINT_TICKS) {
      ctx.globalAlpha = calmNow() ? 0.3 : 0.16 + 0.3 * (left - Math.floor(left));
      ctx.font = '600 ' + Math.round(big * 1.5) + 'px ' + FONT;
      ctx.fillStyle = COL.ink;
      ctx.fillText(String(Math.ceil(left)), cx, cy);
    }
    if (closingAt > 0 && now - closingAt < 2600) {
      ctx.globalAlpha = Math.min(1, (2600 - (now - closingAt)) / 500);
      fitFont(t('closing'), 600, clamp(F.lw * 0.03, 15, 24), F.lw - 32, 11);
      ctx.fillStyle = COL.warn;
      ctx.fillText(t('closing'), cx, cy - big * 0.2);
    }
    ctx.globalAlpha = 1;
    // for a moment a goal, or a spare ship gone
    if (banner && banner.until && mode === 'play' && now < banner.until) drawBanner(banner, cx, cy);
  }

  /* By a ship, for a moment, what has just come to it. */
  function drawWords(now) {
    words = words.filter(w => now < w.until);
    if (!words.length) return;
    ctx.font = '600 ' + clamp(V.k * 2.6, 13, 18) + 'px ' + FONT;
    for (const w of words) {
      const s = sim.ships[w.i];
      if (!s || !s.alive) continue;
      const q = worldToLayout(s.x, s.y), half = ctx.measureText(w.text).width / 2 + 6, up = G.SHIP_R * 3.6 * V.k + 8;
      const x = clamp(q.x, half, F.lw - half), y = q.y - up < 14 ? q.y + up : q.y - up;
      ctx.globalAlpha = Math.min(1, (w.until - now) / 350);
      ctx.lineWidth = 4;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = COL.arena;
      ctx.strokeText(w.text, x, y);
      ctx.fillStyle = COL.ink;
      ctx.fillText(w.text, x, y);
    }
    ctx.globalAlpha = 1;
  }

  /* A line on a card in the middle: who scored, who took the round. */
  function drawBanner(b, cx, cy) {
    const side = b.shape ? 3.2 : 2, room = F.lw - 24;
    let fs = Math.round(clamp(Math.min(F.lw, F.lh) * 0.055, 18, 36));
    ctx.font = '600 ' + fs + 'px ' + FONT;
    let tw = ctx.measureText(b.text).width;
    if (tw + fs * side > room) {
      fs = Math.max(11, Math.floor((fs * room) / (tw + fs * side)));
      ctx.font = '600 ' + fs + 'px ' + FONT;
      tw = ctx.measureText(b.text).width;
    }
    const w = tw + fs * side, h = fs * 2.4;
    ctx.fillStyle = COL.card;
    roundRect(cx - w / 2, cy - h / 2, w, h, 14);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = b.colour;
    ctx.stroke();
    let tx = cx;
    if (b.shape) {
      ctx.save();
      ctx.translate(cx - w / 2 + fs * 1.15, cy);
      ctx.rotate(-Math.PI / 2);
      shapePath(ctx, b.shape, fs * 0.45);
      ctx.fillStyle = b.colour;
      ctx.fill();
      ctx.restore();
      tx = cx + fs * 0.6;
    }
    ctx.fillStyle = COL.ink;
    ctx.fillText(b.text, tx, cy + 1);
  }

  /* What lies over everything, while no one is flying: the words before a
     round and after it, the count before playing on, the confetti. */
  function drawOver(now) {
    const cx = F.lw / 2, cy = F.lh / 2, big = bigSize();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (sim.phase === 'countdown' && mode !== 'lobby') drawCountdown(cx, cy, big);
    if (notice && now >= notice.until) notice = null;
    if (notice) drawBanner({ text: notice.text, colour: COL.warn, shape: null }, cx, F.lh * 0.86);
    if (banner && !banner.until && mode === 'play' && (sim.phase === 'roundEnd' || sim.phase === 'matchEnd')) drawBanner(banner, cx, cy);

    // playing on after a pause: a short count
    if (mode === 'play' && !paused && countIn > 0) {
      const at = (3 * countIn) / COUNT_IN;
      ctx.globalAlpha = 0.85;
      ctx.font = '600 ' + Math.round(big * (1 + 0.15 * (at - Math.floor(at)))) + 'px ' + FONT;
      ctx.fillStyle = COL.ink;
      ctx.fillText(String(Math.ceil(at)), cx, cy);
      ctx.globalAlpha = 1;
    }

    for (const c of confetti) {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.a);
      ctx.scale(1, Math.cos(c.a * 1.7));   // it turns over as it falls
      ctx.fillStyle = c.colour;
      ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
      ctx.restore();
    }
  }

  /* A game's picture for the canvas: the page's own, in the theme's colours. */
  const pictures = {};
  function pictureOf(name) {
    const key = name + (themeDark ? ' dark' : '');
    if (!pictures[key]) {
      const from = byId('tg-pic-' + name), copy = from.cloneNode(true), were = from.querySelectorAll('*');
      copy.querySelectorAll('*').forEach((el, k) => {
        const cs = getComputedStyle(were[k]);
        for (const q of ['fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'opacity']) el.setAttribute(q, cs.getPropertyValue(q));
      });
      const img = new Image();
      img.src = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="288" height="288">' + copy.innerHTML + '</svg>');
      pictures[key] = img;
    }
    return pictures[key];
  }

  /* Those who are so many points from winning the match, by name; none in a
     match of a single point, or while no one has any. */
  function pointsFrom(k) {
    if (mode !== 'play' || sim.mode === 'coop' || sim.target < 2) return [];
    if (sim.teamsOn) return [0, 1].filter(q => sim.teams[q].score === sim.target - k).map(q => t('teamName' + q));
    return players.filter((p, i) => sim.players[i] && sim.players[i].score === sim.target - k).map(nameOf);
  }

  /* While a round counts down: which game and round, how it is played (at
     the match's start, and in mixed each time), who is who, and the count. */
  function drawCountdown(cx, cy, big) {
    const left = sim.countdown - sim.t, n = Math.max(1, Math.ceil(left)), mixed = sim.game === 'mix';
    if (mode === 'learn' && n > G.COUNTDOWN) return;       // (the strip says what comes)
    const name = t('mode_' + sim.mode);
    const title = sim.mode === 'ball' || sim.mode === 'coop' ? name : name + ' \u00b7 ' + t('round', { n: sim.round });
    ctx.fillStyle = COL.ink;
    if (n <= G.COUNTDOWN) {
      const frac = left % 1;
      ctx.globalAlpha = 0.85;
      ctx.font = '600 ' + Math.round(big * (1 + (0.25 * Math.max(0, frac - 0.7)) / 0.3)) + 'px ' + FONT;
      ctx.fillText(String(n), cx, cy);
      ctx.globalAlpha = 1;
    } else {
      const img = pictureOf(sim.mode), a = big * 0.98;
      if (img.complete && img.naturalWidth) ctx.drawImage(img, cx - a / 2, cy - a / 2, a, a);
    }
    if (mode === 'learn') return;
    const room = Math.min(F.lw - 24, 640), size = Math.round(big * (mixed ? 0.32 : 0.25));
    fitFont(title, 600, size, room, 12);
    ctx.fillStyle = mixed ? COL.ink : COL.muted;
    ctx.fillText(title, cx, cy - big * 0.74);
    // whoever is a single point from winning, for the others to know
    const near = pointsFrom(1);
    if (near.length) {
      const text = t('matchPoint', { names: near.join(', ') });
      fitFont(text, 600, clamp(big * 0.17, 13, 20), room, 11);
      ctx.fillStyle = COL.warn;
      ctx.fillText(text, cx, cy - big * 0.74 - size * 0.95);
    }
    if (sim.round === 1 || mixed) {
      const fs = Math.round(clamp(big * 0.16, 14, 21)), lh = Math.round(fs * 1.35);
      ctx.font = '500 ' + fs + 'px ' + FONT;
      const lines = linesOf(t('desc_' + sim.mode), Math.min(F.lw * 0.66, 520));
      const w = Math.max(...lines.map(s => ctx.measureText(s).width)) + 28, h = lines.length * lh + 16, y = cy + big * 0.56;
      ctx.fillStyle = COL.card;
      roundRect(cx - w / 2, y, w, h, 12);
      ctx.fill();
      ctx.fillStyle = COL.ink;
      lines.forEach((s, k) => ctx.fillText(s, cx, y + 8 + (k + 0.5) * lh + 1));
    }
    ctx.font = '600 ' + clamp(V.k * 3.4, 12, 18) + 'px ' + FONT;
    sim.ships.forEach((s, i) => {
      const p = cast[i], key = p ? tagOf(p) : '';
      const tag = !p ? '' : p.name && key ? p.name + ' \u00b7 ' + key : p.name || key;
      if (!tag) return;
      const q = worldToLayout(s.cx, s.cy), w = ctx.measureText(tag).width + 14, h = 24;
      const x = clamp(q.x, w / 2 + 2, Math.max(w / 2 + 2, F.lw - w / 2 - 2));
      ctx.fillStyle = COL.card;
      roundRect(x - w / 2, q.y - h / 2, w, h, 8);
      ctx.fill();
      ctx.fillStyle = colourOf(p);
      ctx.fillText(tag, x, q.y + 1);
    });
  }

  /* ── The loop ────────────────────────────────────────────────────────── */

  let last = 0, acc = 0;

  const breaks = { step: 0, draw: 0, word: 'a fault for the tests' };   // the tests may have so many steps or pictures fail
  let asleep = false;        // the waiting room's computers rest: their picture stands

  /* A picture: the game goes on by the time since the last one, and is
     drawn. An error in either is met (see upset), and never stops the
     loop. */
  function loop(now) {
    requestAnimationFrame(loop);
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0, rests = resting(now);
    last = now;
    try { pollPads(); if (!rests) goOn(dt); } catch (e) { upset(e); }
    if (rests && asleep) return;
    asleep = rests;
    try { draw(now); drawFaults = 0; } catch (e) { drawUpset(e); }
  }

  function goOn(dt) {
    if (breaks.step) { breaks.step -= 1; throw new Error(breaks.word); }
    if (countIn > 0 && !paused) countOn(dt * warp);
    else if (sim && !still()) {
      const slow = sim.phase === 'roundEnd' && sim.t < 0.45 ? 0.3 : 1;
      const fast = warp * SPEEDS[settings.speed] * (ff ? FF : 1), wasFf = ff, t0 = performance.now();
      acc += dt * slow * fast;
      let n = 0;
      while (acc >= G.STEP && n < 60 * fast) {
        tick();
        acc -= G.STEP;
        n++;
        // the round over, the rest of the frame at the normal speed; and a
        // slow device fast forwards as fast as it can, never in long frames
        if (wasFf && (!ff || performance.now() - t0 > 12)) { acc = 0; break; }
        if (still()) { acc = 0; break; }      // (no one is there, and it was paused for them)
      }
      if (acc >= G.STEP) acc = 0;
      if (mode === 'play' && sim.phase === 'matchEnd' && sim.t > 0.9) showOver();
    }
    renderFf();
    tickEffects(dt);
  }

  /* The short count before a paused match goes on. */
  function countOn(dt) {
    const said = Math.ceil((3 * countIn) / COUNT_IN);
    countIn = Math.max(0, countIn - dt);
    const n = Math.ceil((3 * countIn) / COUNT_IN);
    if (n !== said) S.play(n ? 'count' : 'go');
  }

  function tick() {
    if (mode === 'learn') { tickLearn(performance.now()); return; }
    applyInputs();
    for (let i = 0; i < cast.length && i < sim.ships.length; i++) {
      if (cast[i].kind === 'bot' || cast[i].away) G.botPlay(sim, i);
    }
    G.step(sim);
    if (ff && sim.phase !== 'play') setFf(false);   // the round's end at the normal speed, and heard
    if (sim.events.length) drain();
    if (demoOn()) tendDemo();
  }

  /* ── The waiting room ────────────────────────────────────────────────── */

  let byPointer = false;   // whether a tap or a click came last, or a key

  /* A list built again gives the keyboard's focus back to the button it was
     on (its data-id); not after a tap or a click, where Enter is to start
     the match rather than press that button again. */
  function rebuilt(box, build) {
    const a = document.activeElement, id = a && a !== box && box.contains(a) ? a.getAttribute('data-id') : null;
    build();
    if (id && !byPointer) focusOn(id);
  }
  function focusOn(id) {
    const b = document.querySelector('[data-id="' + id + '"]');
    if (b) b.focus({ preventScroll: true });
    return !!b;
  }

  /* A button of a list: what it does, to whom, and its words. */
  function listButton(cls, id, label, onClick) {
    const b = make('button', cls);
    b.type = 'button';
    b.setAttribute('data-id', id);
    b.setAttribute('aria-label', label);
    b.addEventListener('click', onClick);
    return b;
  }

  /* One player of the list: the sign; the name, a button that opens the
     player, over how they play (a computer's level, a button) and the
     matches won; and at the end a button that takes them out, with teams
     after one that moves them to the other team. */
  function playerItem(p) {
    const li = make('li', 'tg-player' + (teamsNow() ? ' tg-t' + p.team : '')), name = nameOf(p);
    li.setAttribute('data-player', p.id);
    li.style.setProperty('--tg-c', colourOf(p));

    const who = make('span', 'tg-pl-who');
    const open = listButton('tg-pl-name', 'name-' + p.id, t(p.shield ? 'nameLabelShield' : 'nameLabel', { name }), (e) => openWho(p, e.detail === 0));
    open.append(make('span', '', name));
    if (p.shield) open.append(picSvg('shield'));
    open.append(lineSvg('M10.6 3.2l2.2 2.2-7 7-2.9.7.7-2.9zM9.2 4.6l2.2 2.2', 14));
    who.appendChild(open);
    const row = make('span', 'tg-pl-row');
    if (p.kind === 'bot') {
      const level = listButton('tg-pl-level', 'level-' + p.id, t('levelLabel', { name, level: t(p.level) }), () => {
        setLevel(p, G.LEVELS[(G.LEVELS.indexOf(p.level) + 1) % G.LEVELS.length]);
      });
      level.textContent = t(p.level);
      row.appendChild(level);
    } else if (p.kind !== 'touch') row.appendChild(make('span', 'tg-pl-how', howOf(p)));
    const cups = cupsOf(p);
    if (cups) row.appendChild(cups);
    if (row.firstChild) who.appendChild(row);

    const end = make('span', 'tg-pl-end');
    if (teamsNow()) {
      const swap = listButton('tg-pl-team', 'team-' + p.id, t('teamLabel', { name, team: t('teamName' + (1 - p.team)) }), () => setTeam(p, 1 - p.team));
      swap.appendChild(lineSvg('M2.8 5.4h9.6M9.8 2.8l2.8 2.6-2.8 2.6M13.2 10.6H3.6M6.2 8l-2.8 2.6 2.8 2.6', 17));
      end.appendChild(swap);
    }
    const x = listButton('tg-pl-x', 'x-' + p.id, t('remove', { name }), () => {
      const k = players.indexOf(p);
      leave(p);
      // by the keyboard: on to the next one's
      const next = players[Math.min(k, players.length - 1)];
      if (!byPointer && !(next && focusOn('x-' + next.id))) byId('tg-addbot').focus({ preventScroll: true });
    });
    x.textContent = '×';
    end.appendChild(x);
    li.append(signOf(p), who, end);
    return li;
  }

  function renderPlayers() {
    const list = byId('tg-players');
    if (!list) return;
    const teams = teamsNow() && players.length > 0;
    rebuilt(list, () => {
      list.textContent = '';
      list.classList.toggle('tg-teamed', teams);
      if (!players.length) list.appendChild(make('li', 'tg-none tg-sr', t('noPlayers')));
      else if (!teams) for (const p of players) list.appendChild(playerItem(p));
      else for (const team of [0, 1]) {
        const head = make('li', 'tg-teamhead tg-t' + team, t('teamName' + team));
        head.style.setProperty('--tg-c', teamColour(team));
        list.appendChild(head);
        for (const p of players) if (p.team === team) list.appendChild(playerItem(p));
      }
    });
    byId('tg-start').setAttribute('aria-disabled', !enoughPlayers() || (teams && !teamsReady()) || waitingForSecond() ? 'true' : 'false');
    byId('tg-addbot').disabled = players.length >= G.MAX_PLAYERS;
    renderLeads();
    renderQuick();
  }

  /* The player's line in the list answers their button, as their ship does:
     behind the card the ship may not be seen. */
  function lightUp(p) {
    const el = document.querySelector('[data-player="' + p.id + '"]');
    if (el && el.animate) el.animate([{ backgroundColor: 'color-mix(in srgb, ' + colourOf(p) + ' 48%, transparent)' }, {}], { duration: 450, easing: 'ease-out' });
  }

  /* What there is to do: to join, and once someone has, to try one's button
     while the others come. */
  function renderLeads() {
    const two = settings.buttons === 2, some = players.some(p => p.kind !== 'bot');
    for (const [id, how] of [['tg-lead-touch', 'Touch'], ['tg-lead-keys', 'Keys']]) {
      const el = byId(id);
      el.setAttribute('data-t', (some ? 'leadTry' : 'lead') + how + (two ? '2' : ''));
      el.textContent = t(el.getAttribute('data-t'));
    }
  }

  /* While no one is there: the players of the last match, by name, a match
     at once against computers, and the first steps, which come first for
     someone who has not been here before. */
  function renderQuick() {
    const box = byId('tg-quick');
    box.hidden = players.length > 0;
    if (players.length) return;
    const last = readRoster(settings.last), who = byId('tg-same-who'), solo = soloButtons(), two = settings.buttons === 2;
    const isNew = !last.length && !settings.learnt;
    const learn = byId('tg-learnbtn');
    learn.classList.toggle('tg-quick-first', isNew);
    if (isNew !== (box.firstElementChild === learn)) { if (isNew) box.prepend(learn); else box.append(learn); }
    byId('tg-same').hidden = !last.length;
    who.textContent = '';
    for (const p of last) {
      const one = make('span', 'tg-quick-one');
      one.append(shapeSvg(COLOURS[p.colour].shape, COLOURS[p.colour][themeDark ? 'dark' : 'light']), make('span', '', p.name || COLOURS[p.colour][lang]));
      who.appendChild(one);
    }
    byId('tg-solo-how').textContent = !solo ? t(two ? 'soloTouch2' : 'soloTouch1')
      : t(two ? 'soloKeys2' : 'soloKeys1', { a: keyName(solo[0].info.code, solo[0].info.key), b: two ? keyName(solo[1].info.code, solo[1].info.key) : '' });
  }

  function setLevel(p, level) {
    p.level = level;
    toPractice(p);
    renderPlayers();
  }

  /* ── One player ──────────────────────────────────────────────────────── */

  let whoId = 0, whoByKey = false;   // the player whose dialog is open, and whether a key opened it
  const whoNow = () => players.find(p => p.id === whoId) || null;

  function openWho(p, byKey) {
    whoId = p.id;
    whoByKey = byKey;
    const field = byId('tg-who-name');
    field.value = p.name;
    renderWho();
    openDialog('tg-who');
    // straight to the name, but not on a touch screen, whose own keyboard
    // would come up over the rest
    if (p.kind !== 'bot' && fine) { field.focus(); field.select(); }
  }

  /* The dialog as the player is; all but the name's field, which is never
     written to while someone types in it. */
  function renderWho() {
    const p = whoNow();
    if (!p) return;
    const bot = p.kind === 'bot';
    byId('tg-who-title').textContent = nameOf(p);
    byId('tg-who-sign').textContent = '';
    byId('tg-who-sign').appendChild(signOf(p));
    byId('tg-who-namerow').hidden = bot;
    byId('tg-who-levels').hidden = !bot;
    document.querySelectorAll('[data-level]').forEach(b => b.setAttribute('aria-pressed', String(b.getAttribute('data-level') === p.level)));
    byId('tg-who-shield').checked = p.shield;
    byId('tg-who-aim').checked = p.aim;
    byId('tg-who-aimrow').hidden = bot;

    // the names used before, but for those in use
    const known = byId('tg-who-known'), used = new Set(players.map(q => q.name.toLowerCase()));
    rebuilt(known, () => {
      known.textContent = '';
      if (!bot) for (const q of settings.names) {
        if (used.has(q.n.toLowerCase())) continue;
        const b = make('button', '', q.n);
        b.type = 'button';
        b.setAttribute('data-id', 'known-' + q.n);
        b.addEventListener('click', () => {
          p.name = q.n;
          byId('tg-who-name').value = q.n;
          if (!players.some(o => o.colour === q.c)) p.colour = q.c;   // and the colour that went with it, if no one has it
          renderPlayers();
          renderWho();
        });
        known.appendChild(b);
      }
    });

    const box = byId('tg-who-colours');
    rebuilt(box, () => {
      box.textContent = '';
      COLOURS.forEach((c, k) => {
        const other = players.find(q => q !== p && q.colour === k), colour = c[lang], shape = t('shape_' + c.shape);
        const b = listButton('tg-swatch' + (other ? ' tg-taken' : ''), 'colour-' + k, other ? t('colourSwap', { colour, shape, name: nameOf(other) }) : t('colourLabel', { colour, shape }), () => {
          setColour(p, k);
          renderPlayers();
          renderWho();
        });
        b.setAttribute('aria-pressed', String(p.colour === k));
        b.append(shapeSvg(c.shape, c[themeDark ? 'dark' : 'light']), make('span', '', other && other.name ? other.name : colour));
        box.appendChild(b);
      });
    });
  }

  /* The dialog closed: the name kept among those used before, and the
     keyboard's focus back on the name in the list. */
  function whoClosed() {
    if (byId('tg-who').open) return;   // only shown again, on top of the full screen
    const p = whoNow();
    whoId = 0;
    if (!p) return;
    if (p.name) {
      settings.names = B.remember(settings.names, p.name, p.colour);
      saveSettings();
      renderNames();
    }
    if (whoByKey) focusOn('name-' + p.id);
  }

  /* What is kept in this browser, and that it can be forgotten: the names
     alone, while there are any, or all of it, as if the page were new. */
  function renderNames() {
    byId('tg-forget').hidden = !settings.names.length && !settings.last.some(p => p.name);
  }
  function forgetNames() {
    settings.names = [];
    settings.last = settings.last.map(p => Object.assign({}, p, { name: '' }));
    saveSettings();
    forgetMatch();                       // (it has them too)
    renderNames();
    renderQuick();
    renderKept();
  }
  function forgetAll() {
    const lang0 = settings.lang;
    Object.assign(settings, JSON.parse(JSON.stringify(DEFAULTS)), { lang: lang0 });
    try { localStorage.removeItem(STORE); } catch (e) { /* nothing was kept */ }
    if (lang0) saveSettings();
    forgetMatch();
    gone.clear();
    for (const p of players) Object.assign(p, { name: '', wins: 0, control2: null, kind2: null, info2: null });
    respace();
    applyLang();
    measure();
    buildPractice();
    say(t('forgotten'));
    byId('tg-forgotten').textContent = t('forgotten');
  }

  /* ── The game ────────────────────────────────────────────────────────── */

  const HAS_EXTRAS = new Set(['ships', 'mix']);

  function renderTargets() {
    const m = settings.mode;
    document.querySelectorAll('[data-target]').forEach(b => {
      b.setAttribute('aria-pressed', String(Number(b.getAttribute('data-target')) === settings.target));
    });
    document.querySelectorAll('[data-balls]').forEach(b => {
      b.setAttribute('aria-pressed', String(Number(b.getAttribute('data-balls')) === settings.balls));
    });
    byId('tg-target').hidden = m === 'coop';
    byId('tg-balls').hidden = m !== 'ball';
    byId('tg-teams').hidden = G.TEAMS[m] !== 'optional';
    byId('tg-teams').setAttribute('aria-pressed', String(settings.teams));
    const all = G.MIXED.length, k = settings.mixed.length || all;
    byId('tg-mixbtn').hidden = m !== 'mix';
    byId('tg-mixbtn-text').textContent = k === all ? t('mixAll', { n: all }) : t('mixSome', { k, n: all });
    renderMixed();
    byId('tg-extras').hidden = !HAS_EXTRAS.has(m) || (m === 'mix' && k < all && !settings.mixed.includes('ships'));
    byId('tg-extras').setAttribute('aria-pressed', String(settings.extras));
    byId('tg-modepic').setAttribute('href', '#tg-pic-' + m);
    byId('tg-modename').textContent = t('mode_' + m);
    byId('tg-modedesc').textContent = t('desc_' + m);
    renderModes();
  }

  /* The list of games, in the dialog that the Game button opens, and the
     end card's Another game. */
  function renderModes() {
    const list = byId('tg-modelist');
    list.textContent = '';
    for (const m of G.MODES) {
      const b = make('button', 'tg-modeitem'), text = make('span');
      b.type = 'button';
      b.setAttribute('data-mode', m);
      b.setAttribute('aria-pressed', String(m === settings.mode));
      text.append(make('span', 'tg-modeitem-name', t('mode_' + m)), make('span', 'tg-modeitem-desc', t('desc_' + m)));
      b.append(picSvg(m), text);
      list.appendChild(b);
    }
  }

  /* The games mixed plays, each with a box to tick; the last two that are
     left cannot be left out. */
  function renderMixed() {
    const box = byId('tg-mixlist'), on = new Set(settings.mixed.length ? settings.mixed : G.MIXED);
    rebuilt(box, () => {
      box.textContent = '';
      for (const m of G.MIXED) {
        const row = make('label', 'tg-check tg-mixitem'), tick = make('input');
        tick.type = 'checkbox';
        tick.value = m;
        tick.checked = on.has(m);
        tick.disabled = on.size <= 2 && on.has(m);
        tick.setAttribute('data-id', 'mix-' + m);
        tick.addEventListener('change', () => {
          if (tick.checked) on.add(m); else on.delete(m);
          setMixed([...on]);
        });
        row.append(tick, picSvg(m), make('span', '', t('mode_' + m)));
        box.appendChild(row);
      }
    });
    byId('tg-mix-all').disabled = on.size === G.MIXED.length;
  }
  function setMixed(names) {
    settings.mixed = cleanMixed(names);
    saveSettings();
    renderTargets();
    if (mode === 'lobby') buildPractice();
  }

  function setMode(m) {
    if (!G.MODES.includes(m)) return;
    settings.mode = m;
    saveSettings();
    renderTargets();
    renderPlayers();
    buildPractice();
  }

  let noteTimer = 0;
  function note(text, ms) {
    const el = byId('tg-note');
    if (!el) return;
    el.textContent = text;
    clearTimeout(noteTimer);
    if (text) noteTimer = setTimeout(() => { el.textContent = ''; }, ms || 4000);
  }

  function say(text) {
    const el = byId('tg-say');
    if (el) el.textContent = text;
  }

  /* ── Words on the page ───────────────────────────────────────────────── */

  function applyLang() {
    calmDown();
    root.lang = lang;
    document.querySelectorAll('[data-t]').forEach(el => { el.textContent = t(el.getAttribute('data-t')); });
    document.querySelectorAll('[data-t-label]').forEach(el => {
      const s = t(el.getAttribute('data-t-label'));
      el.setAttribute('aria-label', s);
      el.title = s;
    });
    document.querySelectorAll('[data-t-name]').forEach(el => el.setAttribute('aria-label', t(el.getAttribute('data-t-name'))));
    if (canvas) canvas.setAttribute('aria-label', t('arena'));
    byId('tg-lead-touch').hidden = !touchy;
    byId('tg-lead-keys').hidden = touchy && !fine;
    byId('tg-enter').hidden = touchy && !fine;
    renderHelp();
    renderSound();
    renderControls();
    renderFs();
    renderTargets();
    renderPlayers();
    renderNames();
    renderKept();
    renderLearn();
    renderApp();
    setFf(ff);
    byId('tg-forgotten').textContent = '';
    document.querySelectorAll('[name="tg-lang"]').forEach(r => { r.checked = r.value === lang; });
  }

  /* ── How to play ─────────────────────────────────────────────────────── */

  /* A text whose **words** are bold, into an element. */
  function rich(el, text) {
    text.split(/\*\*(.+?)\*\*/).forEach((part, k) => { if (part) el.appendChild(k % 2 ? make('b', '', part) : document.createTextNode(part)); });
    return el;
  }
  const button = (cls, text, act) => { const b = make('button', cls, text); b.type = 'button'; b.addEventListener('click', act); return b; };

  /* Its parts under each other, and their names over them to go to one by. */
  function renderHelp() {
    const body = byId('tg-help-body'), nav = byId('tg-help-nav'), H = HELP[lang];
    body.textContent = '';
    nav.textContent = '';
    for (const id of HELP_PARTS) {
      const q = H[id], part = make('section', 'tg-hp'), head = make('h3', '', q.head);
      part.id = 'tg-hp-' + id;
      head.id = 'tg-hh-' + id;
      head.tabIndex = -1;
      part.setAttribute('aria-labelledby', head.id);
      part.appendChild(head);
      if (q.pics) part.append(helpPictures(q.pics), button('tg-btn tg-btn-go', t('learn'), startLearn));
      if (q.games) for (const m of G.MODES) part.appendChild(helpGame(m, q.games[m]));
      if (q.items) { const ul = make('ul'); for (const s of q.items) ul.appendChild(rich(make('li'), s)); part.appendChild(ul); }
      if (q.asks) { const dl = make('dl'); for (const [what, then] of q.asks) dl.append(make('dt', '', what), rich(make('dd'), then)); part.appendChild(dl); }
      if (id === 'about') part.appendChild(helpAbout());
      body.appendChild(part);
      const name = button('', q.head, () => {
        body.scrollTop = part.offsetTop - 14;
        head.focus({ preventScroll: true });
        markPart();
      });
      name.setAttribute('data-part', id);
      nav.appendChild(name);
    }
    markPart();
  }
  /* The one thing to know, in three pictures, by how the buttons are set. */
  function helpPictures(pics) {
    const row = make('div', 'tg-hsteps');
    pics[(settings.hold ? 'hold' : 'tap') + settings.buttons].forEach((text, k) => {
      const one = make('figure');
      one.append(picSvg('step' + (k + 1)), make('figcaption', '', text));
      one.firstChild.setAttribute('viewBox', '0 0 96 64');
      row.appendChild(one);
    });
    return row;
  }
  function helpGame(m, [how, tip]) {
    const box = make('div', 'tg-hgame'), text = make('div'), hint = make('p', 'tg-htip');
    box.id = 'tg-hg-' + m;
    box.tabIndex = -1;
    hint.append(make('b', '', t('tip') + ' '), document.createTextNode(tip));
    text.append(make('h4', '', t('mode_' + m)), make('p', 'tg-hgoal', t('desc_' + m)), rich(make('p'), how), hint);
    box.append(picSvg(m), text);
    return box;
  }
  function openHelp(m) {
    openDialog('tg-help');
    const body = byId('tg-help-body'), at = m ? byId('tg-hg-' + m) : null;
    body.scrollTop = at ? at.offsetTop - 8 : 0;
    if (at) at.focus({ preventScroll: true });
    markPart();
  }
  /* The name of the part that is read now is marked: at the end of the text
     the last one, which is too short to come to the top. */
  function markPart() {
    const body = byId('tg-help-body'), nav = byId('tg-help-nav'), top = body.scrollTop;
    let now = HELP_PARTS[0];
    if (top > 0 && top >= body.scrollHeight - body.clientHeight - 2) now = HELP_PARTS[HELP_PARTS.length - 1];
    else for (const id of HELP_PARTS) if (byId('tg-hp-' + id).offsetTop <= top + 60) now = id;
    for (const b of nav.children) {
      const on = b.getAttribute('data-part') === now;
      if (on === (b.getAttribute('aria-current') === 'true')) continue;
      if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
      if (on) nav.scrollLeft = b.offsetLeft - (nav.clientWidth - b.offsetWidth) / 2;
    }
  }

  /* Which version it is (its files' addresses tell), who to write to, and
     the facts such a letter needs. */
  const version = () => [...document.querySelectorAll('script[src], link[href]')].map(e => /\/tangent\/.*[?&]v=(\d{8}[a-z]?)/.exec(e.src || e.href)).filter(Boolean).map(m => m[1]).sort().pop() || '';
  function helpAbout() {
    const box = make('div', 'tg-habout'), links = make('p'), said = make('span', 'tg-hsaid');
    // As HTML: where the page stands alone, in a repository of its own, such
    // a link goes to the page on kvotab.se (scripts/tool-repos/build.py).
    links.innerHTML = '<a href="./privacy.html" target="_blank" rel="noopener"></a><a></a>';
    links.firstChild.textContent = t('privacy');
    links.lastChild.textContent = t('writeUs');
    links.lastChild.href = 'mailto:pa@kvotab.se?subject=' + encodeURIComponent('Tangent ' + version());
    said.setAttribute('role', 'status');
    const row = make('p', 'tg-hcopy');
    row.append(button('tg-btn', t('copyFacts'), () => {
      const done = (ok) => { said.textContent = t(ok ? 'copied' : 'copyFailed'); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(facts()).then(() => done(true), () => done(false)); else done(false);
    }), said);
    box.append(make('p', '', t('version', { v: version() })), links, make('p', 'tg-hwhy', t('copyWhy')), row);
    return box;
  }
  function facts() {
    const own = Object.keys(DEFAULTS).filter(k => !['names', 'last', 'best', 'lang'].includes(k) && String(settings[k]) !== String(DEFAULTS[k])).map(k => k + ' ' + settings[k]);
    return ['Tangent ' + version(), navigator.userAgent,
      'window ' + window.innerWidth + ' x ' + window.innerHeight + ' at ' + window.devicePixelRatio + ', turned ' + F.angle + ', ' + (touchy ? 'touch' : 'no touch') + ', ' + (themeDark ? 'dark' : 'light') + ', ' + lang + ', ' + (O.installed() ? 'an app' : 'in the browser'),
      mode + (sim ? ', ' + sim.mode : '') + ', players: ' + (players.map(p => p.kind).join(' ') || 'none'),
      'settings: ' + (own.join(', ') || 'as they come'), 'faults: ' + (seen.join(' | ') || 'none')].join('\n');
  }

  /* ── Sound and picture ───────────────────────────────────────────────── */

  function renderSound() {
    const b = byId('tg-pause-sound');
    b.textContent = settings.sound ? t('soundOn') : t('soundOff');
    b.setAttribute('aria-pressed', String(settings.sound));
    byId('tg-sound').checked = settings.sound;
    byId('tg-calm').checked = settings.calm;
    document.querySelectorAll('.tg-volume').forEach(r => {
      if (Number(r.value) !== settings.volume) r.value = settings.volume;
      r.disabled = !settings.sound;
      r.style.setProperty('--v', String(settings.volume / 100));
      r.setAttribute('aria-valuetext', t('volumeOf', { n: settings.volume }));
    });
    root.classList.toggle('tg-calm', calmNow());
    S.setOn(settings.sound);
    S.setVolume(settings.volume);
  }
  function setSound(on) { settings.sound = on; saveSettings(); renderSound(); }
  let heardAt = 0;
  function setVolume(v) {
    settings.volume = clamp(Math.round(v), 0, 100);
    saveSettings();
    renderSound();
    // how loud it now is, not oftener than it can be told apart
    if (performance.now() - heardAt > 140) { heardAt = performance.now(); S.play('latch', 2); }
  }
  function setCalm(on) {
    settings.calm = on;
    saveSettings();
    renderSound();
    if (calmNow()) { confetti = []; shake = 0; }
    if (mode === 'lobby') buildPractice();
  }

  /* The buttons: the settings' choices, the waiting room's words, and a
     line there that says how the buttons are set (and opens the settings). */
  function renderControls() {
    const two = settings.buttons === 2;
    document.querySelectorAll('[name="tg-buttons"]').forEach(r => { r.checked = Number(r.value) === settings.buttons; });
    document.querySelectorAll('[name="tg-spin"]').forEach(r => { r.checked = Number(r.value) === settings.spin; });
    document.querySelectorAll('[name="tg-hold"]').forEach(r => { r.checked = (r.value === '1') === settings.hold; });
    document.querySelectorAll('[name="tg-speed"]').forEach(r => { r.checked = r.value === settings.speed; });
    byId('tg-set-spin').disabled = two;
    renderLeads();
    const text = t('ctl' + settings.buttons + (settings.hold ? 'hold' : 'tap'), { way: t(settings.spin === -1 ? 'wayCcw' : 'wayCw') })
      + (settings.speed === 'normal' ? '' : ' ' + t('ctl_' + settings.speed));
    const ctl = byId('tg-ctl');
    byId('tg-ctl-text').textContent = text;
    ctl.setAttribute('aria-label', t('ctlLabel', { text }));
    ctl.title = t('ctlLabel', { text });
  }

  /* A choice of the buttons, in the waiting room: kept, the seats made to
     fit (pills with two buttons each), the second buttons forgotten with
     one, and the waiting room set up again with it. */
  function setControls(change) {
    const was = settings.buttons;
    Object.assign(settings, change);
    saveSettings();
    if (settings.buttons !== was) {
      liftAll();
      if (settings.buttons === 1) for (const p of players) { p.control2 = null; p.kind2 = null; p.info2 = null; }
      respace();
      const w = waitingForSecond();
      note(w ? t('needPair', { name: nameOf(w) }) : '');
    }
    renderControls();
    renderPlayers();
    renderHelp();                         // (its pictures say how the buttons are set)
    measure();
    if (mode === 'lobby') buildPractice();
  }

  /* ── As an app, and without a connection ─────────────────────────────── */

  let offlineIs = 'offlineSoon';
  function renderApp() {
    const way = O.way(), app = O.installed();
    byId('tg-app-how').textContent = app ? t('appIs') : way === 'ios' ? t('appIos') : way === 'mac' ? t('appMac') : '';
    byId('tg-app-help').hidden = app || !way;
    byId('tg-app-go').hidden = way !== 'ask';
    byId('tg-offline').textContent = t(O.ready() ? offlineIs : 'offlineNo');
  }
  function startOffline() {
    O.onWay(renderApp);
    O.register().then(whole => { if (whole) { offlineIs = 'offlineYes'; renderApp(); } }).catch(() => { offlineIs = 'offlineNo'; renderApp(); });
  }
  /* A page left open for days (an app is) says when the site has a newer
     version: looked for as it is come back to, half an hour after the last
     time at the soonest, and never in the middle of a match. */
  const LOOK = { ms: 30 * 60e3 };
  let lookedAt = Date.now();
  function lookForNewer() {
    if (Date.now() - lookedAt < LOOK.ms || location.protocol === 'file:') return;
    lookedAt = Date.now();
    O.newer().then(yes => { byId('tg-newer').hidden = !yes; }).catch(() => { lookedAt = -Infinity; /* no network: at the next return */ });
  }

  /* ── Full screen, and the screen kept awake ──────────────────────────── */

  const fsEnabled = () => !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
  const fsElement = () => document.fullscreenElement || document.webkitFullscreenElement || null;
  function toggleFullscreen() {
    try {
      let r;
      if (fsElement()) r = (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      else r = (root.requestFullscreen || root.webkitRequestFullscreen).call(root);
      if (r && r.catch) r.catch(() => {});
    } catch (e) { /* not here, then */ }
  }
  function renderFs() {
    const on = !!fsElement();
    for (const id of ['tg-fsbtn', 'tg-pause-fs', 'tg-set-fs']) {
      const b = byId(id);
      if (!b) continue;
      b.hidden = !fsEnabled();
      b.setAttribute('aria-pressed', String(on));
      if (id !== 'tg-fsbtn') b.textContent = on ? t('leaveFullscreen') : t('fullscreen');
      else { b.setAttribute('aria-label', on ? t('leaveFullscreen') : t('fullscreen')); b.title = b.getAttribute('aria-label'); }
    }
  }

  /* An iPad in full screen says that it is upright again, but not that it has
     been turned from there: the page only becomes as wide as the screen is
     high. Seats and arena would then be laid out for a screen that lies the
     other way. Out of full screen it says so at once: the page goes there, and
     a match waits.
     Only there: other tablets tell of every turn, though a slow one may have
     its size a good while after its angle.
     `asTurned`: whether being as wide as the screen's longer side goes with an
     angle of 90 or 270 here, as on what is built upright, or without one; null
     where the page has only a part of the screen, until it has the whole. */
  let asTurned = null, unsaid = 0;
  function turnGoesWithAngle() {
    const a = Math.min(screen.width, screen.height), b = Math.max(screen.width, screen.height), w = window.innerWidth;
    return { whole: Math.min(Math.abs(w - a), Math.abs(w - b)) <= 2, fits: (Math.abs(w - b) < Math.abs(w - a)) === (angleNow() % 180 === 90) };
  }
  function watchTurn() {
    clearTimeout(unsaid);
    if (!touchy || !/^Apple/.test(navigator.vendor)) return;
    const now = turnGoesWithAngle();
    if (!fsElement()) asTurned = now.whole ? now.fits : null;
    else if (!now.whole) return;                 // (a part of the screen, or on its way to the whole of it)
    else if (asTurned === null) asTurned = now.fits;
    // (angle and size do not come in the same moment where both do)
    else if (now.fits !== asTurned) unsaid = setTimeout(() => { if (fsElement() && turnGoesWithAngle().fits !== asTurned) leaveTurned(); }, 400);
  }
  function leaveTurned() {
    if (mode === 'play' && players.some(plays)) pause(true, ['why_turned']);
    else if (mode === 'lobby') note(t('why_turned'), 9000);
    toggleFullscreen();
  }

  let lock = null, awake = false;        // the lock, and whether one is wanted
  async function wake(on) {
    awake = on;
    try {
      if (on && !lock && navigator.wakeLock && document.visibilityState === 'visible') {
        const l = await navigator.wakeLock.request('screen');
        if (!awake || lock) { await l.release(); return; }     // (no longer wanted by now, or asked for twice)
        lock = l;
        l.addEventListener('release', () => { if (lock === l) lock = null; });
      } else if (!on && lock) {
        const l = lock;
        lock = null;
        await l.release();
      }
    } catch (e) { lock = null; }
  }

  /* ── Dialogs ─────────────────────────────────────────────────────────── */

  /* A dialog shown again goes to the top of the page's top layer. One left
     open when the page went into full screen lies under the full-screen page
     there (Safari, and Chrome with a window), so showing it again is how it
     comes back. */
  function openDialog(id) {
    const d = byId(id);
    if (!d) return;
    if (d.open) d.close();
    d.showModal();
  }
  function restack() {
    document.querySelectorAll('dialog[open]').forEach(d => { d.close(); d.showModal(); });
  }
  function closeDialogs() {
    document.querySelectorAll('dialog[open]').forEach(d => d.close());
  }

  /* ── Start ───────────────────────────────────────────────────────────── */

  function init() {
    stage = byId('tg-stage');
    canvas = byId('tg-canvas');
    ctx = canvas.getContext('2d');
    loadSettings();
    lang = settings.lang || (/^sv\b/i.test(navigator.language || '') ? 'sv' : 'en');
    S.setOn(settings.sound);

    stage.addEventListener('pointerdown', onPointerDown);
    stage.addEventListener('mousedown', onMouseDown);
    window.addEventListener('pointermove', onPointerMove, { capture: true, passive: true });
    // where the players sit, a finger that slides in from the screen's edge
    // must not take Safari a page back
    stage.addEventListener('touchstart', (e) => { if (e.cancelable && !(e.target.closest && e.target.closest(UI))) e.preventDefault(); }, { passive: false });
    window.addEventListener('gamepaddisconnected', padGone);
    window.addEventListener('gamepadconnected', padBack);
    window.addEventListener('popstate', onPop);
    // anything that is touched wakes the computers of the waiting room
    for (const type of ['pointerdown', 'pointermove', 'keydown', 'wheel']) window.addEventListener(type, stir, { capture: true, passive: true });
    canvas.addEventListener('contextrestored', () => { groundKey = ''; stir(); });
    watchFaults();
    // a finger, a key or a mouse button let go anywhere, or the window left
    for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, onPointerUp, true);
    window.addEventListener('mouseup', onMouseUp, true);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('blur', () => { liftAll(); pauseForPeople(['why_window']); });
    stage.addEventListener('contextmenu', (e) => { if (!(e.target.closest && e.target.closest('.tg-card'))) e.preventDefault(); });
    // the mouse's side buttons go back and forward a page: not here
    for (const type of ['mouseup', 'pointerup', 'auxclick']) {
      stage.addEventListener(type, (e) => { if (e.button === 3 || e.button === 4 || e.button === 1) e.preventDefault(); });
    }
    window.addEventListener('keydown', onKeyDown, true);
    // A button clicked or tapped lets go of the focus, so that Enter and
    // Space go to the game rather than to it again (a click by key has
    // detail 0 and keeps it).
    document.addEventListener('click', (e) => {
      const b = e.target.closest && e.target.closest('.tg button, .tg-dialog button');
      if (b && e.detail > 0) setTimeout(() => { if (document.activeElement === b) b.blur(); }, 0);
    }, true);
    // A dialog closing gives the focus back to the button that opened it;
    // after a tap or a click, let go of that too, or Enter would open the
    // dialog again rather than start the match. By the keyboard it stays.
    window.addEventListener('pointerdown', () => { byPointer = true; }, true);
    window.addEventListener('keydown', () => { byPointer = false; }, true);
    document.querySelectorAll('dialog').forEach(d => d.addEventListener('close', () => {
      if (!byPointer) return;
      setTimeout(() => { const f = document.activeElement; if (f && f !== document.body && f.blur) f.blur(); }, 0);
    }));
    for (const type of ['touchend', 'pointerup', 'click']) window.addEventListener(type, () => S.unlock(), true);

    byId('tg-start').addEventListener('click', () => startMatch());
    byId('tg-addbot').addEventListener('click', () => {
      const p = join('bot', null, {}, null);
      if (p) p.level = 'normal';
    });
    document.querySelectorAll('[data-target]').forEach(b => b.addEventListener('click', () => {
      settings.target = Number(b.getAttribute('data-target'));
      saveSettings();
      renderTargets();
    }));
    // the game: picked from the list; the waiting room plays it
    byId('tg-modebtn').addEventListener('click', () => openDialog('tg-modes'));
    byId('tg-modelist').addEventListener('click', (e) => {
      const b = e.target.closest && e.target.closest('[data-mode]');
      if (!b) return;
      byId('tg-modes').close();
      if (mode === 'over') anotherGame(b.getAttribute('data-mode')); else setMode(b.getAttribute('data-mode'));
    });
    byId('tg-teams').addEventListener('click', () => {
      settings.teams = !settings.teams;
      saveSettings();
      renderTargets();
      renderPlayers();
      buildPractice();
    });
    byId('tg-extras').addEventListener('click', () => {
      settings.extras = !settings.extras;
      saveSettings();
      renderTargets();
    });
    byId('tg-mixbtn').addEventListener('click', () => openDialog('tg-mixes'));
    byId('tg-mix-all').addEventListener('click', () => setMixed([]));
    // while no one is there yet
    byId('tg-same').addEventListener('click', samePlayers);
    byId('tg-solo').addEventListener('click', playNow);
    byId('tg-goon').addEventListener('click', goOnMatch);
    // the first steps
    byId('tg-learnbtn').addEventListener('click', startLearn);
    byId('tg-learn-skip').addEventListener('click', () => { if (mode === 'learn') onStep(T.skip(L)); });
    byId('tg-learn-stop').addEventListener('click', () => endLearn(false));
    byId('tg-learnt-play').addEventListener('click', () => endLearn(true));
    byId('tg-learnt-back').addEventListener('click', () => endLearn(false));
    // one player: name, level, colour, shield
    byId('tg-who-name').setAttribute('maxlength', B.NAME_LENGTH);
    byId('tg-who-name').addEventListener('input', (e) => {
      const p = whoNow();
      if (!p) return;
      p.name = B.cleanName(e.target.value);
      renderPlayers();
      renderWho();
    });
    document.querySelectorAll('[data-level]').forEach(b => b.addEventListener('click', () => {
      const p = whoNow();
      if (p) { setLevel(p, b.getAttribute('data-level')); renderWho(); }
    }));
    byId('tg-who-shield').addEventListener('change', (e) => {
      const p = whoNow();
      if (!p) return;
      p.shield = e.target.checked;
      toPractice(p);
      renderPlayers();
    });
    byId('tg-who-aim').addEventListener('change', (e) => { const p = whoNow(); if (p) p.aim = e.target.checked; });
    byId('tg-who-remove').addEventListener('click', () => {
      const p = whoNow();
      whoId = 0;
      byId('tg-who').close();
      if (p) leave(p);
    });
    byId('tg-who').addEventListener('close', whoClosed);
    document.querySelectorAll('[data-balls]').forEach(b => b.addEventListener('click', () => {
      settings.balls = Number(b.getAttribute('data-balls'));
      saveSettings();
      renderTargets();
      buildPractice();
    }));
    byId('tg-helpbtn').addEventListener('click', () => openHelp());
    byId('tg-help-body').addEventListener('scroll', markPart, { passive: true });
    byId('tg-setbtn').addEventListener('click', () => openDialog('tg-settings'));
    byId('tg-fsbtn').addEventListener('click', toggleFullscreen);
    byId('tg-pause-fs').addEventListener('click', toggleFullscreen);
    byId('tg-set-fs').addEventListener('click', toggleFullscreen);
    byId('tg-pausebtn').addEventListener('click', () => pause(true));
    byId('tg-ffbtn').addEventListener('click', () => setFf(!ff));
    byId('tg-resume').addEventListener('click', () => pause(false));
    byId('tg-endmatch').addEventListener('click', endEarly);
    byId('tg-pause-help').addEventListener('click', () => openHelp(sim.mode));
    asking(byId('tg-startover'), 'startOver', () => startMatch());
    byId('tg-again').addEventListener('click', again);
    byId('tg-another').addEventListener('click', () => openDialog('tg-modes'));
    byId('tg-toplayers').addEventListener('click', toLobby);
    byId('tg-pause-sound').addEventListener('click', () => setSound(!settings.sound));
    byId('tg-sound').addEventListener('change', (e) => setSound(e.target.checked));
    document.querySelectorAll('.tg-volume').forEach(r => r.addEventListener('input', () => setVolume(Number(r.value))));
    byId('tg-calm').addEventListener('change', (e) => setCalm(e.target.checked));
    if (reduced.addEventListener) reduced.addEventListener('change', () => setCalm(settings.calm));
    document.querySelectorAll('[name="tg-lang"]').forEach(r => r.addEventListener('change', () => {
      if (!r.checked) return;
      lang = r.value;
      settings.lang = lang;
      saveSettings();
      applyLang();
    }));
    // the buttons: how many, which way one turns, tapped or held
    document.querySelectorAll('[name="tg-buttons"]').forEach(r => r.addEventListener('change', () => { if (r.checked) setControls({ buttons: Number(r.value) }); }));
    document.querySelectorAll('[name="tg-spin"]').forEach(r => r.addEventListener('change', () => { if (r.checked) setControls({ spin: Number(r.value) }); }));
    document.querySelectorAll('[name="tg-hold"]').forEach(r => r.addEventListener('change', () => { if (r.checked) setControls({ hold: r.value === '1' }); }));
    document.querySelectorAll('[name="tg-speed"]').forEach(r => r.addEventListener('change', () => { if (r.checked) { settings.speed = r.value; saveSettings(); renderControls(); } }));
    byId('tg-forget').addEventListener('click', forgetNames);
    asking(byId('tg-forgetall'), 'forgetAll', forgetAll);
    byId('tg-ctl').addEventListener('click', () => openDialog('tg-settings'));
    // the page as an app, and a newer version of it
    byId('tg-app-go').addEventListener('click', () => { O.install(); });
    byId('tg-newer-go').addEventListener('click', () => location.reload());
    byId('tg-newer-no').addEventListener('click', () => { byId('tg-newer').hidden = true; });
    document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => { const d = b.closest('dialog'); if (d) d.close(); }));
    // a click outside a dialog closes it; not a drag that only ends there, as
    // when the letters of a name are selected
    document.querySelectorAll('dialog').forEach(d => {
      let outside = false;
      d.addEventListener('pointerdown', (e) => { outside = e.target === d; });
      d.addEventListener('click', (e) => { if (e.target === d && outside) d.close(); });
    });
    // into or out of full screen: the words, and an open dialog on top again;
    // a match left by way of Esc or a swipe waits
    for (const type of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(type, () => {
      renderFs();
      restack();
      if (fsElement()) return;
      // (on its way out of full screen an iPad leaves the window too, a moment earlier)
      if (paused && why && why[0] === 'why_window' && performance.now() - pausedAt < 2000) pause(true, ['why_fullscreen']);
      else pauseForPeople(['why_fullscreen']);
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') { liftAll(); if (mode === 'play' && !paused) pause(true, ['why_window']); return; }
      stir();
      if (mode !== 'lobby') wake(true); else { renderKept(); lookForNewer(); }
    });

    // the theme: the page's colours are CSS variables, read again on a switch
    new MutationObserver(readColours).observe(root, { attributes: true, attributeFilter: ['data-theme'] });

    let lastAspect = 0;
    const onResize = () => {
      measure();
      stir();
      if (mode === 'lobby') {
        const box = arenaBox(), a = box.w / box.h;
        if (!sim || Math.abs(a - lastAspect) / a > 0.02 || demoOn() !== wantsDemo()) { lastAspect = a; buildPractice(); }
      }
      watchTurn();
    };
    new ResizeObserver(() => onResize()).observe(stage);
    window.addEventListener('orientationchange', () => setTimeout(onResize, 60));
    if (screen.orientation && screen.orientation.addEventListener) screen.orientation.addEventListener('change', onResize);

    applyLang();
    readColours();
    measure();
    showCards();
    stir();
    buildPractice();
    lastAspect = (() => { const b = arenaBox(); return b.w / b.h; })();
    // (loaded again in the middle of a match, the page is on the entry it
    // had made in the browser's history: that one goes)
    try { trail.has = !!(history.state && history.state.tangent); } catch (e) { trail.has = false; }
    wantBack(false);
    requestAnimationFrame(loop);
    startOffline();
  }

  /* What goes wrong outside the game's own loop: a press that does nothing,
     say. The console has been told (kvot-errors.js); the page says it once. */
  let oopsed = false;
  function watchFaults() {
    const ours = (where) => /\/tangent\/js\//.test(where || '');
    const meet = (e, where) => { if (!ours(where)) return; seen.push(String((e && e.message) || e).slice(0, 200)); if (!oopsed) { oopsed = true; oops('oopsPage'); } };
    window.addEventListener('error', (e) => meet(e.error || e.message, e.filename));
    window.addEventListener('unhandledrejection', (e) => meet(e.reason, e.reason && e.reason.stack));
  }

  /* ── For the tests ───────────────────────────────────────────────────── */

  function inspect() {
    const r = stage.getBoundingClientRect();
    return {
      mode, paused, countIn, lang, touchy, game: settings.mode, balls: settings.balls, teams: settings.teams, extras: settings.extras,
      why: why ? why[0] : null, early, fresh: performance.now() < freshUntil, notice: notice ? notice.text : null, calm: settings.calm, volume: settings.volume, mixed: settings.mixed.slice(), learnt: settings.learnt,
      demo: demoOn(), resting: resting(performance.now()), back: Object.assign({}, trail), seen: seen.slice(), offline: offlineIs,
      learn: L ? { step: T.now(L), k: L.k, steps: L.steps.slice(), done: L.done, praise: L.praise > 0, left: T.left(L), says: learnSays ? learnSays.key : null, tries: L.tries } : null,
      kept: (() => { const m = keptMatch(); return m ? { game: m.game, mode: m.mode, round: m.round, scores: m.scores, teamScores: m.teamScores } : null; })(),
      speed: settings.speed, best: Object.assign({}, settings.best), names: settings.names.map(q => Object.assign({}, q)), last: settings.last.length,
      ff, ffShown, ffSpeed: ff ? FF : 1, waiting: inputs.length,
      controls: { spin: settings.spin, buttons: settings.buttons, hold: settings.hold },
      frame: { lw: F.lw, lh: F.lh, angle: F.angle, pw: F.pw, ph: F.ph, rb: F.rb, half: seatHalf(), strip: F.strip },
      players: players.map((p, i) => {
        const seat = p.seat ? seatXY(p.seat) : null;
        const at = seat ? toLayout(seat.x, seat.y) : null;
        // with two buttons each, the middle of each half of the seat, left and right
        const halves = seat && settings.buttons === 2 ? [-1, 1].map(k => {
          const a = FACE[p.seat.edge], d = k * F.rb * 1.2;
          const l = toLayout(seat.x + d * Math.cos(a), seat.y + d * Math.sin(a));
          return { x: l.x + r.left, y: l.y + r.top };
        }) : null;
        return {
          id: p.id, name: p.name, label: nameOf(p), shield: p.shield, wins: p.wins,
          colour: COLOURS[p.colour].en, shape: COLOURS[p.colour].shape, kind: p.kind, control: p.control, control2: p.control2,
          waiting: waitingForSecond() === p,
          level: p.level, how: howOf(p), team: p.team, seat: p.seat ? { edge: p.seat.edge, f: p.seat.f } : null,
          seatAt: at ? { x: at.x + r.left, y: at.y + r.top } : null, halves,
          aim: p.aim, away: p.away,
          score: sim && !sim.practice && cast === players && sim.players[i] ? sim.players[i].score : 0,
          held: sim && cast === players && sim.players[i] ? sim.players[i].held : 0,
        };
      }),
      sim: sim ? {
        practice: sim.practice, phase: sim.phase, round: sim.round, roundTime: sim.roundTime, t: sim.t, countdown: sim.countdown,
        game: sim.mode, chosen: sim.game, extrasOn: sim.extrasOn, extras: sim.extras.map(q => ({ kind: q.kind, x: q.x, y: q.y, age: q.age })), axis: sim.axis, teams: sim.teams.map(q => q.score), winTeam: sim.winTeam, champTeam: sim.champTeam,
        teamsOn: sim.teamsOn, tally: Array.from(sim.tally), it: sim.it, fuse: sim.fuse, spares: sim.spares, survived: sim.survived,
        stars: sim.stars.map(q => ({ live: q.live, x: q.x, y: q.y })), zone: sim.zone ? { x: sim.zone.x, y: sim.zone.y, holder: sim.zone.holder } : null,
        prog: Array.from(sim.prog), trail: sim.trail.length, hazards: sim.bullets.filter(b => b.unit === -1).length,
        painted: sim.paint ? sim.paint.reduce((a, v) => a + (v >= 0 ? 1 : 0), 0) : 0,
        balls: sim.balls.map(b => { const q = worldToLayout(b.x, b.y); return { live: b.live, x: b.x, y: b.y, vx: b.vx, vy: b.vy, screen: { x: q.x + r.left, y: q.y + r.top } }; }),
        w: sim.w, h: sim.h, target: sim.target, winner: sim.winner, champion: sim.champion, closing: sim.closing,
        bullets: sim.bullets.length, spin: sim.spin, buttons: sim.buttons, hold: sim.hold,
        course: sim.course ? sim.course.points.map(q => ({ x: q.x, y: q.y })) : null,
        ships: sim.ships.map(s => {
          const q = worldToLayout(s.x, s.y);
          return {
            alive: s.alive, mode: s.mode, spin: s.spin, x: s.x, y: s.y, th: s.th, safe: s.safe, taps: s.taps, shield: s.shield, triple: s.triple,
            screen: { x: q.x + r.left, y: q.y + r.top },
          };
        }),
      } : null,
      view: { k: V.k, ox: V.ox, oy: V.oy },
      chips: mode === 'lobby' ? null : lastChips, line: mode === 'lobby' ? '' : lastLine,
      banner: banner ? banner.text : null, words: words.map(w => ({ i: w.i, text: w.text })), confetti: confetti.length,
      stats: stats ? { who: stats.who.map(w => Object.assign({}, w)), rounds: stats.rounds.map(q => Object.assign({}, q)) } : null,
    };
  }

  const test = {
    seed(n) { nextSeed = n >>> 0; },
    warp(k) { warp = clamp(Number(k) || 1, 0.1, 50); },
    /* the waiting room's computers off, or on again */
    demo(on) { demoMay = !!on; if (mode === 'lobby') buildPractice(); },
    /* nothing touched for so many seconds: the page has been left alone */
    alone(sec) { stirred -= sec * 1000; pressedAt -= sec * 1000; roundFrom -= sec * 1000 - 1; },
    /* the next n steps of the game, or pictures of it, fail */
    fail(what, n, word) { breaks[what] = n; if (word) breaks.word = word; },
    /* how long after the last look for a newer version the page looks again */
    look(ms) { LOOK.ms = ms; },
    /* the round ends now: every ship but the i'th is gone (and it is not) */
    finishRound(i) {
      if (!sim || sim.practice || !sim.ships[i]) return false;
      sim.ships[i].alive = true;
      sim.ships[i].safe = Math.max(sim.ships[i].safe, G.SETTLE + 0.5);   // it lasts the moment it must
      sim.ships.forEach((s, k) => { if (k !== i && s.alive) { s.alive = false; sim.events.push({ type: 'die', i: k, by: i, x: s.x, y: s.y }); } });
      return true;
    },
    /* no one is hurt, for checks that need a round to last */
    shield(on) { if (sim) sim.ships.forEach(s => { s.safe = on ? 1e9 : 0; }); },
    /* player i's ship gone from the round now, as if hit */
    out(i) {
      const s = sim && !sim.practice ? sim.ships[i] : null;
      if (!s || !s.alive) return false;
      s.alive = false;
      sim.events.push({ type: 'die', i, by: -1, x: s.x, y: s.y });
      return true;
    },
    /* player i's ship at (x, y), flying at (vx, vy) */
    place(i, x, y, vx, vy) {
      const s = sim ? sim.ships[i] : null;
      if (s) Object.assign(s, { mode: 'fly', x, y, vx, vy });
    },
    /* a sphere of player `by`'s on ship i, which is no longer safe; the
       spheres already there, which might destroy it first, are gone */
    strike(i, by) {
      const s = sim && !sim.practice ? sim.ships[i] : null;
      if (!s || !s.alive) return false;
      s.safe = 0;
      for (const b of sim.bullets) if (Math.hypot(b.x - s.x, b.y - s.y) < 4 * G.SHIP_R) b.dead = true;
      sim.bullets.push({ id: sim.nextId++, owner: by, unit: G.unitOf(sim, by), x: s.x, y: s.y, vx: 0, vy: 0, age: 0, life: 5, dead: false });
      return true;
    },
    /* an extra on the floor */
    lay(kind, x, y) { if (sim) sim.extras.push({ kind, x, y, age: 0, gone: false }); },
    /* the round's clock at so many seconds */
    clock(sec) { if (sim && !sim.practice) sim.roundTime = sec; },
    /* player i's button b down, then up at once: a tap */
    tap(i, b) { const p = players[i]; if (p) { buttonDown(p, b || 0, false); buttonUp(p, b || 0); } },
    /* the round to u (a player, or with teams a team) at the next steps,
       by the rules of the game being played */
    win(u) {
      if (!sim || sim.practice) return false;
      switch (sim.mode) {
        case 'ball': return test.goal(u);
        case 'paint': sim.tally[u] = 1e9; sim.roundTime = Math.max(sim.roundTime, G.PAINT_TIME); return true;
        case 'collect': sim.tally[u] = G.collectGoal(sim); return true;
        case 'king': sim.tally[u] = G.KING_GOAL; return true;
        case 'race': sim.prog[u] = G.CHECKPOINTS * G.LAPS; return true;
        case 'coop': sim.spares = 0; sim.ships.forEach(s => { s.alive = false; s.respawn = 99; }); return true;
        default: return test.finishRound(u);   // the last ship, tag, light trails: everyone else is gone
      }
    },
    /* football: a ball into the goal that team attacks, scored at the next step */
    goal(team) {
      if (!sim || sim.mode !== 'ball' || !sim.balls.length) return false;
      const b = sim.balls.find(q => q.live) || sim.balls[0];
      const end = team ? 0 : 1, c = G.goalCentre(sim, end);
      b.live = true; b.vx = 0; b.vy = 0;
      if (sim.axis === 'x') { b.x = end ? sim.w + 0.5 : -0.5; b.y = c.y; } else { b.x = c.x; b.y = end ? sim.h + 0.5 : -0.5; }
      return true;
    },
  };

  return { init, inspect, test };
})();
