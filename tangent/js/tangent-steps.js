/* ==========================================================================
   TANGENT - THE FIRST STEPS

   How to fly, learnt by flying: a few small tasks for one player, one after
   the other, each played by the game's own rules (tangent-game.js). Apart
   from the page, so that it can be run in Node (tangent/tests):

     list(controls)   the steps, for the way the buttons are set
     start(opts)      the first steps for a player: L
     step(L)          1/120 s of them, in place of the game's own step();
                      gives back what the page has something to say about,
                      or null: { type: 'good' } a step is done, 'next' the
                      next one begins, 'hit', 'lost', 'done'
     skip(L)          on to the next step at once
     left(L)          what is left of the step: stars, or seconds

   One button, tapped:     fly      off the circle, straight on
                           circle   onto a new one
   One button, held:       hold     the button down for a moment
                           let      let go: straight on
   Two buttons:            left, right, straight
   And then for everyone:  stars    three of them, flown through
                           spheres  so many seconds against the cannon
                           duel     one round against an easy computer

   L.m is the match to be drawn and to be told of the presses; it is
   another one when a step needs another game. Nothing here draws or says
   anything.
   ========================================================================== */

const TG_STEPS = ((G) => {
  'use strict';

  const STARS = 3;            // to fly through
  const LAST = 10;            // seconds to last against the cannon
  const HOLD = 0.5;           // seconds a button is held before it counts as held
  const GOOD = 1.3;           // seconds of praise before the next step
  const READ = 5;             // seconds of count before the ones with spheres: time to read
  const CANNON_FROM = 45;     // the cannon as it is so many seconds into a round: not at its slowest
  // the steps that go straight on into the next one: the ship is on its way
  const ON = new Set(['fly', 'hold', 'left', 'right']);

  function list(controls) {
    const c = controls || {};
    const first = c.buttons === 2 ? ['left', 'right', 'straight'] : c.hold ? ['hold', 'let'] : ['fly', 'circle'];
    return first.concat(['stars', 'spheres', 'duel']);
  }

  /* Which match a step is played in: the first ones and the stars share
     one, so that the ship flies on from the one to the next. */
  const GROUND = { spheres: 'coop', duel: 'ships' };
  const groundOf = (what) => GROUND[what] || 'collect';

  function matchFor(L, what) {
    const o = L.opts, size = G.worldSize(o.aspect), wide = size.w >= size.h, ground = groundOf(what);
    const near = wide ? { x: 0.2, y: 0.5 } : { x: 0.5, y: 0.8 }, far = wide ? { x: 0.8, y: 0.5 } : { x: 0.5, y: 0.2 };
    const players = [{ id: 'me', start: ground === 'collect' ? { x: 0.5, y: 0.5 } : near }];
    if (ground === 'ships') players.push({ id: 'other', bot: 'easy', start: far });
    const m = G.createMatch({
      aspect: o.aspect, seed: o.seed + L.made, mode: ground, target: 99, practice: ground === 'collect', players,
      spin: o.spin, buttons: o.buttons, hold: o.hold,
    });
    L.made += 1;
    if (ground === 'collect') hideStars(m);
    else m.countdown = READ;
    if (ground === 'coop') m.cannon.burst = 5;
    return m;
  }

  function hideStars(m) { for (const s of m.stars) { s.live = false; s.wait = Infinity; } }
  function showStars(m) { m.stars.forEach((s, k) => { if (!s.live) s.wait = 0.05 + 0.15 * k; }); }

  /* opts: { aspect, seed, spin, buttons, hold }, as the game takes them. */
  function start(opts) {
    const o = Object.assign({ aspect: 1.6, seed: 1, spin: 1, buttons: 1, hold: false }, opts);
    const L = { opts: o, steps: list(o), k: 0, made: 0, m: null, got: 0, lasted: 0, held: 0, tries: 0, praise: 0, done: false };
    L.m = matchFor(L, L.steps[0]);
    return L;
  }
  const now = (L) => L.steps[L.k];

  /* The next step: the same match where it is of the same kind. What is held
     down stays held. */
  function next(L) {
    const was = groundOf(now(L)), p = L.m.players[0], held = p.held, lastOne = p.last;
    L.praise = 0;
    if (L.k === L.steps.length - 1) { L.done = true; return { type: 'done' }; }
    L.k += 1;
    L.got = 0; L.lasted = 0; L.held = 0; L.tries = 0;
    if (groundOf(now(L)) !== was) {
      L.m = matchFor(L, now(L));
      Object.assign(L.m.players[0], { held, last: lastOne });
    }
    if (now(L) === 'stars') showStars(L.m);
    return { type: 'next', what: now(L) };
  }

  function good(L) {
    if (ON.has(now(L))) return next(L);
    if (now(L) === 'stars') hideStars(L.m);
    L.praise = GOOD;
    return { type: 'good', what: now(L) };
  }

  /* Whether an event of the match is what this step asks for. */
  function asked(L, e, ship) {
    switch (now(L)) {
      case 'fly': case 'let': case 'straight': return e.type === 'launch';
      case 'circle': return e.type === 'latch';
      case 'left': return e.type === 'latch' && ship.spin === -1;
      case 'right': return e.type === 'latch' && ship.spin === 1;
      default: return false;
    }
  }

  function step(L) {
    const m = L.m, ship = m.ships[0];
    if (L.done) { G.step(m); return null; }
    if (now(L) === 'spheres') m.spares = 9;                       // no end to the tries
    if (now(L) === 'spheres' && m.phase === 'play' && m.roundTime < CANNON_FROM) m.roundTime = CANNON_FROM;
    const from = m.events.length;                                  // (the presses' own events are there already)
    const played = m.events.slice();
    G.step(m);
    played.push(...m.events.slice(from));
    if (L.praise > 0) {
      L.praise -= G.STEP;
      return L.praise > 0 ? null : next(L);
    }
    const what = now(L);
    if (what === 'hold') {
      L.held = m.players[0].held && ship.mode === 'orbit' ? L.held + G.STEP : 0;
      return L.held >= HOLD ? good(L) : null;
    }
    for (const e of played) {
      if (what === 'duel' && e.type === 'roundEnd') {
        if (e.i === 0) return good(L);
        L.tries += 1;
        return { type: 'lost', tries: L.tries };
      }
      if (e.i !== 0) continue;
      if (what === 'spheres' && e.type === 'die') { L.lasted = 0; L.tries += 1; return { type: 'hit', tries: L.tries }; }
      if (what === 'stars' && e.type === 'collect') { L.got += 1; if (L.got >= STARS) return good(L); continue; }
      if (asked(L, e, ship)) return good(L);
    }
    if (what === 'spheres' && m.phase === 'play' && ship.alive) {
      L.lasted += G.STEP;
      if (L.lasted >= LAST) return good(L);
    }
    return null;
  }

  function skip(L) { return L.done ? null : next(L); }

  function left(L) {
    if (now(L) === 'stars') return STARS - L.got;
    if (now(L) === 'spheres') return Math.ceil(LAST - L.lasted);
    return 0;
  }

  return { STARS, LAST, READ, GOOD, list, start, step, skip, left, now };
})(typeof TG_GAME !== 'undefined' ? TG_GAME : require('./tangent-game.js'));

if (typeof module !== 'undefined' && module.exports) module.exports = TG_STEPS;
