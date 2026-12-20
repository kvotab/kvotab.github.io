/* ==========================================================================
   PREMIÄR - THE RULES (premiar-game.js)

   A party game of film trailers. Every player has a line of films in the
   order of their years. A trailer is shown; the player on turn puts the
   film where they think it belongs in their line (before, between or
   after their films) and it is theirs if its year fits there. The first
   line of `goal` films wins, once the round is played to its end.

   Tickets (a setting): each player starts with a few. The player on turn
   may spend one to swap the trailer for another, and wins one by naming
   the film's year exactly. When the film is placed, each of the others
   may spend one to doubt it and point at another place in that line; if
   the player on turn was wrong and a doubter right, the film goes to the
   first such doubter's own line.

   Pure: no clock, no page, no network. The page keeps the time (how long
   the others get to doubt) and says when it is up. Node runs this file
   for the tests.

     PM_GAME.createMatch({seed, settings})
     PM_GAME.join / rename / leave / remove / setOnline
     PM_GAME.start(m, cards)      cards: [{id, y, ...}] to draw from
     PM_GAME.pick / guess / swap / lock        the player on turn
     PM_GAME.doubt / pass / reveal             the others
     PM_GAME.next(m)              the next turn, or the end
     PM_GAME.skip(m)              another film, at no cost (a trailer that does not play)
     PM_GAME.view(m, pid)         what a phone is told
   ========================================================================== */

const PM_GAME = (() => {
  'use strict';

  const MAX_PLAYERS = 10;
  const MAX_TICKETS = 5;
  const NAME_MAX = 16;
  const COLOURS = ['#d1495b', '#2e86ab', '#e09f3e', '#3a9d5d', '#8e5bb5', '#e76f51', '#2a9d8f', '#c2577a', '#5c7cba', '#8a8f3a'];

  const DEFAULTS = {
    what: 'films',     // what is shown: 'films' (their trailers) or 'music' (music videos)
    goal: 10,          // films in a line that end the game
    tickets: 2,        // tickets each at the start; 0: no tickets, no doubts, no swaps
    pool: 'known',     // 'known' (the best known films) or 'all'
    from: 0,           // films from this year on (0: all)
    horror: true,      // horror films among them
    clip: 60,          // seconds of a trailer shown before the film is placed (0: all of it)
    doubtSec: 12,      // seconds the others get to doubt
  };
  const WHATS = ['films', 'music'];
  const GOALS = [5, 7, 10, 15];
  const TICKETS = [0, 1, 2, 3];
  const FROMS = [0, 1960, 1980, 2000];
  const CLIPS = [30, 60, 90, 0];
  const DOUBT_SECS = [8, 12, 20];

  /* ── Chance ──────────────────────────────────────────────────────────── */

  // mulberry32, its seed stirred first: small seeds next to each other
  // must not give matches that start alike.
  function rng(seed) {
    let a = (seed >>> 0) ^ 0x9e3779b9;
    a = Math.imul(a ^ (a >>> 16), 0x85ebca6b);
    a = Math.imul(a ^ (a >>> 13), 0xc2b2ae35);
    a = (a ^ (a >>> 16)) >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffle(list, rand) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  /* ── Settings ────────────────────────────────────────────────────────── */

  function cleanSettings(s) {
    const o = Object.assign({}, DEFAULTS);
    const x = s || {};
    if (WHATS.includes(x.what)) o.what = x.what;
    if (GOALS.includes(x.goal)) o.goal = x.goal;
    if (TICKETS.includes(x.tickets)) o.tickets = x.tickets;
    if (x.pool === 'known' || x.pool === 'all') o.pool = x.pool;
    if (FROMS.includes(x.from)) o.from = x.from;
    if (typeof x.horror === 'boolean') o.horror = x.horror;
    if (CLIPS.includes(x.clip)) o.clip = x.clip;
    if (DOUBT_SECS.includes(x.doubtSec)) o.doubtSec = x.doubtSec;
    return o;
  }

  /* ── The waiting room ────────────────────────────────────────────────── */

  function createMatch(opts) {
    const o = opts || {};
    const seed = (o.seed == null ? Math.floor(Math.random() * 2 ** 32) : o.seed) >>> 0;
    return {
      seed,
      rand: rng(seed),
      settings: cleanSettings(o.settings),
      phase: 'lobby',      // lobby | watch | doubt | reveal | over
      players: [],
      deck: [],            // cards left to draw, the next one last
      order: [],           // ids in the order of their turns
      turn: 0,             // whose turn, as a place in the order
      round: 0,
      shown: 0,            // films shown so far in the game
      film: 0,             // counts every film put on show, in every game: never the same twice
      cur: null,
      winners: [],
      seq: 0,              // counts every change: a view with a lower one is older
    };
  }

  function player(m, id) {
    return m.players.find((p) => p.id === id) || null;
  }

  function cleanName(name) {
    return String(name == null ? '' : name).replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
  }

  function freeColour(m) {
    const taken = new Set(m.players.map((p) => p.color));
    return COLOURS.find((c) => !taken.has(c)) || COLOURS[m.players.length % COLOURS.length];
  }

  function touch(m) {
    m.seq++;
    return true;
  }

  // A player comes in: a phone (kind 'phone') or one who plays at the big
  // screen ('local'). One who was in comes back to their place, at any
  // time; a new one only while the game has not started.
  function join(m, info) {
    const id = String(info.id || '');
    if (!id) return { ok: false, why: 'no id' };
    const was = player(m, id);
    if (was) {
      was.online = true;
      const n = cleanName(info.name);
      if (n) was.name = n;
      touch(m);
      return { ok: true, player: was, back: true };
    }
    if (m.phase !== 'lobby') return { ok: false, why: 'started' };
    if (m.players.length >= MAX_PLAYERS) return { ok: false, why: 'full' };
    const p = {
      id,
      name: cleanName(info.name),
      kind: info.kind === 'local' ? 'local' : 'phone',
      color: freeColour(m),
      online: true,
      line: [],
      tickets: 0,
      stats: { placed: 0, missed: 0, taken: 0, exact: 0 },
    };
    m.players.push(p);
    touch(m);
    return { ok: true, player: p, back: false };
  }

  function rename(m, id, name) {
    const p = player(m, id);
    const n = cleanName(name);
    if (!p || !n) return false;
    p.name = n;
    return touch(m);
  }

  // A phone lost: in the waiting room its player is gone, in a game the
  // place is kept (anyone can place for them at the big screen).
  function leave(m, id) {
    const p = player(m, id);
    if (!p) return false;
    if (m.phase === 'lobby') m.players = m.players.filter((x) => x !== p);
    else p.online = false;
    if (m.phase === 'doubt' && !awaited(m).length) settle(m);
    return touch(m);
  }

  // A player taken out by the host: at any time.
  function remove(m, id) {
    const p = player(m, id);
    if (!p) return false;
    m.players = m.players.filter((x) => x !== p);
    if (m.phase === 'lobby') return touch(m);
    const at = m.order.indexOf(id);
    if (at < 0) return touch(m);
    const onTurn = m.cur && m.cur.who === id;
    m.order.splice(at, 1);
    if (m.cur) {
      m.cur.doubts = m.cur.doubts.filter((d) => d.pid !== id);
      m.cur.passed = m.cur.passed.filter((x) => x !== id);
    }
    if (!m.order.length) {
      m.phase = 'lobby';
      m.cur = null;
      return touch(m);
    }
    if (at < m.turn) m.turn--;
    if (onTurn && m.phase !== 'over') {
      // their film is put away, and the turn passes on
      m.turn--;
      m.cur = null;
      m.phase = 'reveal';
      next(m);
    } else if (m.phase === 'doubt' && !awaited(m).length) settle(m);
    return touch(m);
  }

  function setOnline(m, id, on) {
    const p = player(m, id);
    if (!p) return false;
    p.online = !!on;
    if (m.phase === 'doubt' && !awaited(m).length) settle(m);
    return touch(m);
  }

  function setSettings(m, s) {
    if (m.phase !== 'lobby') return false;
    m.settings = cleanSettings(Object.assign({}, m.settings, s));
    return touch(m);
  }

  /* ── Lines ───────────────────────────────────────────────────────────── */

  // Whether a film of year y belongs at place `slot` of a line: place 0 is
  // before the first film, place n after the last. A film of the same year
  // as a neighbour fits on either side of it.
  function fits(line, slot, y) {
    if (!(Number.isInteger(slot) && slot >= 0 && slot <= line.length)) return false;
    if (slot > 0 && line[slot - 1].y > y) return false;
    if (slot < line.length && line[slot].y < y) return false;
    return true;
  }

  // Where a film goes in a line by its year: after those of the same year.
  function place(line, y) {
    let i = 0;
    while (i < line.length && line[i].y <= y) i++;
    return i;
  }

  function sorted(line) {
    for (let i = 1; i < line.length; i++) if (line[i - 1].y > line[i].y) return false;
    return true;
  }

  /* ── The game ────────────────────────────────────────────────────────── */

  // cards: the films to draw from, each {id, y, ...}. Every player needs a
  // first film, and the game some to show.
  function start(m, cards) {
    if (m.phase !== 'lobby' && m.phase !== 'over') return { ok: false, why: 'going' };
    const named = m.players.filter((p) => p.name);
    if (!named.length) return { ok: false, why: 'no players' };
    if (named.length !== m.players.length) return { ok: false, why: 'unnamed' };
    const seen = new Set();
    const pool = (cards || []).filter((c) => c && c.id != null && Number.isFinite(c.y) && !seen.has(c.id) && seen.add(c.id));
    if (pool.length < m.players.length * 4) return { ok: false, why: 'few films' };
    m.deck = shuffle(pool, m.rand);
    m.order = shuffle(m.players.map((p) => p.id), m.rand);
    for (const p of m.players) {
      p.line = [m.deck.pop()];
      p.tickets = m.settings.tickets;
      p.stats = { placed: 0, missed: 0, taken: 0, exact: 0 };
    }
    m.round = 1;
    m.turn = 0;
    m.shown = 0;
    m.winners = [];
    m.phase = 'watch';
    deal(m);
    touch(m);
    return { ok: true };
  }

  // The next film for the player on turn.
  function deal(m) {
    const card = m.deck.pop() || null;
    m.cur = {
      who: m.order[m.turn],
      card,
      slot: null,        // where the player on turn points
      year: null,        // their guess at the year, if any
      locked: false,
      swaps: 0,
      doubts: [],        // {pid, slot} in the order they came
      passed: [],        // those who said no to doubting
      result: null,
    };
    if (card) m.shown++;
    m.film++;
    return card;
  }

  function onTurn(m, pid) {
    return !!m.cur && m.cur.who === pid && m.phase === 'watch' && !m.cur.locked;
  }

  // The player on turn points at a place in their line.
  function pick(m, pid, slot) {
    if (!onTurn(m, pid)) return false;
    const p = player(m, pid);
    if (!Number.isInteger(slot) || slot < 0 || slot > p.line.length) return false;
    m.cur.slot = slot;
    return touch(m);
  }

  // Their guess at the year (null: none), worth a ticket if exact.
  function guess(m, pid, year) {
    if (!onTurn(m, pid) || !m.settings.tickets) return false;
    if (year == null || year === '') m.cur.year = null;
    else {
      const y = Number(year);
      if (!Number.isInteger(y) || y < 1880 || y > 2100) return false;
      m.cur.year = y;
    }
    return touch(m);
  }

  // Another trailer for a ticket.
  function swap(m, pid) {
    if (!onTurn(m, pid)) return { ok: false, why: 'not now' };
    const p = player(m, pid);
    if (p.tickets < 1) return { ok: false, why: 'no ticket' };
    if (!m.deck.length) return { ok: false, why: 'no films' };
    p.tickets--;
    const swaps = m.cur.swaps + 1;
    deal(m);
    m.cur.swaps = swaps;
    touch(m);
    return { ok: true };
  }

  // A film that is not to be drawn (its trailer was tried ahead and does
  // not play).
  function discard(m, id) {
    const at = m.deck.findIndex((c) => c.id === id);
    if (at < 0) return false;
    m.deck.splice(at, 1);
    return true;
  }

  // The film that will be drawn next, if any.
  function upNext(m) {
    return m.deck.length ? m.deck[m.deck.length - 1] : null;
  }

  // Another trailer at no cost: the one drawn does not play.
  function skip(m) {
    if (m.phase !== 'watch' || !m.cur || m.cur.locked) return false;
    if (!m.deck.length) return false;
    const { swaps } = m.cur;
    if (m.cur.card) m.shown--;
    deal(m);
    m.cur.swaps = swaps;
    return touch(m);
  }

  // Those who may doubt now: the others who have a ticket and have neither
  // doubted nor said no.
  function doubters(m) {
    if (m.phase !== 'doubt' || !m.cur) return [];
    return m.players.filter((p) => p.id !== m.cur.who && p.tickets > 0
      && !m.cur.doubts.some((d) => d.pid === p.id) && !m.cur.passed.includes(p.id));
  }

  // Those of them the answer waits for: a phone out of contact is not.
  function awaited(m) {
    return doubters(m).filter((p) => p.online);
  }

  // The places a doubter can still point at.
  function freeSlots(m) {
    if (!m.cur) return [];
    const p = player(m, m.cur.who);
    const out = [];
    for (let i = 0; i <= p.line.length; i++) {
      if (i !== m.cur.slot && !m.cur.doubts.some((d) => d.slot === i)) out.push(i);
    }
    return out;
  }

  // The film is placed. With tickets in the game and someone who could
  // doubt, the others get their say first; else the answer comes at once.
  function lock(m, pid) {
    if (!onTurn(m, pid) || m.cur.slot == null || !m.cur.card) return false;
    m.cur.locked = true;
    m.phase = 'doubt';
    if (!m.settings.tickets || !awaited(m).length) settle(m);
    return touch(m);
  }

  function doubt(m, pid, slot) {
    if (m.phase !== 'doubt') return { ok: false, why: 'not now' };
    const p = player(m, pid);
    if (!p || !doubters(m).includes(p)) return { ok: false, why: 'not you' };
    if (!freeSlots(m).includes(slot)) return { ok: false, why: 'taken' };
    p.tickets--;
    m.cur.doubts.push({ pid, slot });
    if (!awaited(m).length || !freeSlots(m).length) settle(m);
    touch(m);
    return { ok: true };
  }

  function pass(m, pid) {
    if (m.phase !== 'doubt') return false;
    const p = player(m, pid);
    if (!p || !doubters(m).includes(p)) return false;
    m.cur.passed.push(pid);
    if (!awaited(m).length) settle(m);
    return touch(m);
  }

  // The time to doubt is up (the page's clock, or the host).
  function reveal(m) {
    if (m.phase !== 'doubt') return false;
    settle(m);
    return touch(m);
  }

  // The answer: whose film it is.
  function settle(m) {
    const c = m.cur;
    const p = player(m, c.who);
    const y = c.card.y;
    const right = fits(p.line, c.slot, y);
    const exact = c.year != null && c.year === y;
    let taker = null;
    if (right) {
      p.line.splice(c.slot, 0, c.card);
      p.stats.placed++;
    } else {
      p.stats.missed++;
      const d = c.doubts.find((x) => fits(p.line, x.slot, y) && player(m, x.pid));
      if (d) {
        const q = player(m, d.pid);
        q.line.splice(place(q.line, y), 0, c.card);
        q.stats.taken++;
        taker = d.pid;
      }
    }
    let ticket = false;
    if (exact && m.settings.tickets) {
      p.stats.exact++;
      if (p.tickets < MAX_TICKETS) { p.tickets++; ticket = true; }
    }
    // where it belonged in the line of the player on turn, for the screen
    c.result = { right, exact, ticket, taker, at: right ? c.slot : place(p.line, y) };
    m.phase = 'reveal';
  }

  function leaders(m) {
    const best = Math.max(...m.players.map((p) => p.line.length));
    return m.players.filter((p) => p.line.length === best).map((p) => p.id);
  }

  // After the answer: the next player's turn. A round played to its end
  // with a full line in it ends the game; so does a deck run out.
  function next(m) {
    if (m.phase !== 'reveal') return false;
    m.turn++;
    if (m.turn >= m.order.length) {
      m.turn = 0;
      const full = m.players.some((p) => p.line.length >= m.settings.goal);
      if (full) return finish(m);
      m.round++;
    }
    if (!m.deck.length) return finish(m);
    m.phase = 'watch';
    deal(m);
    return touch(m);
  }

  function finish(m) {
    m.phase = 'over';
    m.winners = leaders(m);
    m.cur = null;
    return touch(m);
  }

  // The host ends the game where it is.
  function end(m) {
    if (m.phase === 'lobby' || m.phase === 'over') return false;
    return finish(m);
  }

  // Back to the waiting room, with the same players.
  function toLobby(m) {
    m.phase = 'lobby';
    m.cur = null;
    m.winners = [];
    m.players = m.players.filter((p) => p.online || p.kind === 'local');
    for (const p of m.players) { p.line = []; p.tickets = 0; }
    return touch(m);
  }

  /* ── What a phone is told ────────────────────────────────────────────── */

  // by: who performs a song (a film has none)
  const face = (c) => ({ y: c.y, t: c.t || '', sv: c.sv || '', by: c.by || '' });

  // Everything a phone needs to draw its screen, and nothing that gives
  // the film away before the answer.
  function view(m, pid) {
    const me = player(m, pid);
    const c = m.cur;
    const v = {
      n: m.seq,
      phase: m.phase,
      round: m.round,
      film: m.film,        // which film is on show: what a phone does is for this one
      shown: m.shown,
      what: m.settings.what,
      goal: m.settings.goal,
      tickets: m.settings.tickets > 0,
      doubtSec: m.settings.doubtSec,
      players: m.players.map((p) => ({
        id: p.id, name: p.name, color: p.color, kind: p.kind, online: p.online, count: p.line.length, tickets: p.tickets,
      })),
      order: m.order.slice(),
      me: me ? { id: me.id, name: me.name, color: me.color, tickets: me.tickets, line: me.line.map(face) } : null,
      winners: m.winners.slice(),
      cur: null,
    };
    if (c) {
      const p = player(m, c.who);
      v.cur = {
        who: c.who,
        line: p ? p.line.map(face) : [],
        slot: c.slot,
        locked: c.locked,
        swaps: c.swaps,
        year: c.who === pid ? c.year : null,
        doubts: c.doubts.map((d) => ({ pid: d.pid, slot: d.slot })),
        free: m.phase === 'doubt' ? freeSlots(m) : [],
        mayDoubt: !!me && doubters(m).includes(me),
        waiting: awaited(m).map((x) => x.id),
        canSwap: !!me && onTurn(m, pid) && me.tickets > 0 && m.deck.length > 0,
        result: null,
      };
      if (m.phase === 'reveal' && c.result) {
        v.cur.result = Object.assign({ card: face(c.card) }, c.result);
        v.cur.year = c.year;
        v.cur.next = m.order[(m.turn + 1) % m.order.length];
      }
    }
    return v;
  }

  return {
    MAX_PLAYERS, MAX_TICKETS, NAME_MAX, COLOURS, DEFAULTS, WHATS, GOALS, TICKETS, FROMS, CLIPS, DOUBT_SECS,
    rng, shuffle, cleanSettings, cleanName,
    createMatch, player, join, rename, leave, remove, setOnline, setSettings,
    fits, place, sorted,
    start, pick, guess, swap, skip, discard, upNext, lock, doubters, awaited, freeSlots, doubt, pass, reveal, next, end, toLobby, leaders,
    view,
  };
})();

if (typeof module !== 'undefined') module.exports = PM_GAME;
