/* ==========================================================================
   PREMIÄR - THE RULES (premiar-game.js)

   A party game of film trailers. Every player has a line of films in the
   order of their years. A trailer is shown; whoever is to place the film
   puts it where they think it belongs in their line (before, between or
   after their films) and it is theirs if its year fits there. There are
   three ways to play (the setting `way`):

   turns  One player at a time. The first line of `goal` films wins, once
          the round is played to its end.
   all    Everyone places the same film, each in their own line, and the
          answer comes when all have. The first line of `goal` films wins.
   team   One line for all. The players take turns to place, the others
          may point at a place as advice, and the game is over after
          `misses` films in the wrong place: how long a line can it be?

   Tickets (a setting): each player, or the team, starts with a few. In
   turns and in a team one of them swaps the trailer for another; in every
   way of playing one strikes out half of the places, wrong ones all; and
   one is won by naming the film's year exactly. In turns, when the film
   is placed, each of the others may spend one to doubt it and point at
   another place in that line; if the player on turn was wrong and a
   doubter right, the film goes to the first such doubter's own line.

   Pure: no clock, no page, no network. The page keeps the time (how long
   there is to place a film, and to doubt) and says when it is up. Node
   runs this file for the tests.

     PM_GAME.createMatch({seed, settings})
     PM_GAME.join / rename / leave / remove / setOnline / setKind
     PM_GAME.start(m, cards, first)   cards: [{id, y, ...}] to draw from
     PM_GAME.pick / guess / swap / halve / lock     who is to place
     PM_GAME.tip(m, pid, slot)                      the others of a team
     PM_GAME.doubt / pass / reveal                  the others, in turns
     PM_GAME.timeUp(m)            the time to place is up
     PM_GAME.next(m)              the next film, or the end
     PM_GAME.skip(m, seen)        another film, at no cost (a trailer that does not play, or gave its year away)
     PM_GAME.strike(m)            the film just answered does not count
     PM_GAME.view(m, pid)         what a phone is told
     PM_GAME.pack / unpack        the match as plain data, and back
   ========================================================================== */

const PM_GAME = (() => {
  'use strict';

  const MAX_PLAYERS = 10;
  const MAX_TICKETS = 5;
  const NAME_MAX = 16;
  const COLOURS = ['#d1495b', '#2e86ab', '#e09f3e', '#3a9d5d', '#8e5bb5', '#e76f51', '#2a9d8f', '#c2577a', '#5c7cba', '#8a8f3a'];

  const DEFAULTS = {
    what: 'films',     // what is shown: 'films' (their trailers) or 'music' (music videos)
    way: 'turns',      // how it is played: 'turns', 'all' (at once) or 'team' (one line for all)
    goal: 10,          // films in a line that end the game (not in a team)
    tickets: 2,        // tickets each at the start; 0: no tickets, no doubts, no swaps, no halving
    misses: 3,         // films in the wrong place that end a team's game
    pool: 'known',     // 'known' (the best known films) or 'all'
    own: 'no',         // the players' own list: 'no', 'mix' (among the others) or 'only'
    from: 0,           // films from this year on (0: all)
    to: 0,             // films up to this year (0: all)
    horror: true,      // horror films among them
    clip: 60,          // seconds of a trailer shown before the film is placed (0: all of it)
    placeSec: 0,       // seconds there are to place the film once the picture has stopped (0: no limit)
    doubtSec: 12,      // seconds the others get to doubt
  };
  const WHATS = ['films', 'music'];
  const WAYS = ['turns', 'all', 'team'];
  const GOALS = [5, 7, 10, 15];
  const TICKETS = [0, 1, 2, 3];
  const MISSES = [1, 3, 5];
  const POOLS = ['known', 'all'];
  const OWNS = ['no', 'mix', 'only'];
  const FROMS = [0, 1930, 1940, 1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020];
  const TOS = [0, 1929, 1939, 1949, 1959, 1969, 1979, 1989, 1999, 2009, 2019];
  const CLIPS = [30, 60, 90, 0];
  const PLACE_SECS = [0, 15, 30, 60];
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

  const OFFERED = {
    what: WHATS, way: WAYS, goal: GOALS, tickets: TICKETS, misses: MISSES, pool: POOLS, own: OWNS,
    from: FROMS, to: TOS, horror: [true, false], clip: CLIPS, placeSec: PLACE_SECS, doubtSec: DOUBT_SECS,
  };

  // Every setting as one of those offered; what is not is as at first.
  // Years the wrong way round leave the later end open.
  function cleanSettings(s) {
    const x = s || {};
    const o = {};
    for (const key of Object.keys(DEFAULTS)) o[key] = OFFERED[key].includes(x[key]) ? x[key] : DEFAULTS[key];
    if (o.from && o.to && o.from > o.to) o.to = 0;
    return o;
  }

  // The fewest films a game of n players can start with: a first film for
  // everyone (for a team, one), and three to place for each who places.
  function least(way, n) {
    if (way === 'team') return 4;
    return way === 'all' ? n + 3 : n * 4;
  }

  // The films it takes, roughly, to play to the end when every other film
  // is put in the right place: with fewer than that they may run out.
  function plenty(settings, n) {
    const s = settings;
    if (s.way === 'team') return 1 + s.misses * 8;
    return s.way === 'all' ? n + 2 * (s.goal - 1) : n * (2 * s.goal - 1);
  }

  // About how many minutes a game takes, to choose the settings by. The
  // rounds it is played in were counted in thousands of games between
  // players who miss a year by seven, mostly, with the films and the songs
  // the page has; each film is then watched, answered and talked about.
  const ROUNDS = { films: { 5: 3.9, 7: 6, 10: 9.7, 15: 17.1 }, music: { 5: 4, 7: 6.4, 10: 10.8, 15: 20.4 } };
  const TEAM_FILMS = { films: { 1: 4.5, 3: 10.4, 5: 14.4 }, music: { 1: 3.7, 3: 8.7, 5: 12.9 } };

  function likelyFilms(settings, n) {
    const s = settings;
    if (s.way === 'team') return TEAM_FILMS[s.what][s.misses];
    const rounds = ROUNDS[s.what][s.goal] * (1 + 0.33 / n);
    return s.way === 'all' ? rounds : rounds * n;
  }

  function about(settings, n) {
    const s = settings;
    const watched = (s.clip || 100) * (s.way === 'all' ? 0.85 : 0.7);
    const doubted = s.way === 'turns' && s.tickets && n > 1 ? s.doubtSec * 0.6 : 0;
    const min = likelyFilms(s, n) * (watched + doubted + 20) / 60;
    const step = min < 57 ? 5 : 15;
    return Math.round(min / step) * step;
  }

  /* ── The waiting room ────────────────────────────────────────────────── */

  const noFigures = () => ({ placed: 0, missed: 0, taken: 0, exact: 0 });

  function createMatch(opts) {
    const o = opts || {};
    const seed = (o.seed == null ? Math.floor(Math.random() * 2 ** 32) : o.seed) >>> 0;
    return {
      seed,
      rand: rng(seed),
      settings: cleanSettings(o.settings),
      phase: 'lobby',      // lobby | watch | doubt | reveal | over
      players: [],
      team: null,          // in a team: {line, tickets, misses}
      deck: [],            // cards left to draw, the next one last
      order: [],           // ids in the order of their turns: those in the game
      turn: 0,             // whose turn, as a place in the order
      round: 0,
      shown: 0,            // films shown so far in the game
      film: 0,             // counts every film put on show, in every game: never the same twice
      cur: null,
      log: [],             // the films shown: {card, who, got, exact, away}
      winners: [],
      seq: 0,              // counts every change: a view with a lower one is older
    };
  }

  function player(m, id) {
    return m.players.find((p) => p.id === id) || null;
  }

  // The players in the game: not one who has come in without a name yet,
  // nor one who came when it was over.
  function playing(m) {
    return m.players.filter((p) => m.order.includes(p.id));
  }

  // The line a player's films go to, and who holds their tickets: their
  // own, or the team's.
  function lineOf(m, pid) {
    if (m.team) return m.team.line;
    const p = player(m, pid);
    return p ? p.line : [];
  }

  function purseOf(m, pid) {
    return m.team || player(m, pid);
  }

  // (no longer than there is room for, and never cut in the middle of a sign)
  function shorten(s, max) {
    if (s.length <= max) return s;
    let out = '';
    for (const c of s) {
      if (out.length + c.length > max) break;
      out += c;
    }
    return out.trim();
  }

  function cleanName(name) {
    return shorten(String(name == null ? '' : name).replace(/\s+/g, ' ').trim(), NAME_MAX);
  }

  // Two players of one name are told apart: the second Anna is "Anna 2".
  function nameFor(m, name, id) {
    const same = (s) => s.toLocaleLowerCase();
    const taken = new Set(m.players.filter((p) => p.id !== id).map((p) => same(p.name)));
    if (!name || !taken.has(same(name))) return name;
    for (let i = 2; ; i++) {
      const n = `${shorten(name, NAME_MAX - 1 - String(i).length)} ${i}`;
      if (!taken.has(same(n))) return n;
    }
  }

  function freeColour(m) {
    const taken = new Set(m.players.map((p) => p.color));
    return COLOURS.find((c) => !taken.has(c)) || COLOURS[m.players.length % COLOURS.length];
  }

  function touch(m) {
    m.seq++;
    return true;
  }

  const underWay = (m) => m.phase !== 'lobby' && m.phase !== 'over';

  // A player comes in: a phone (kind 'phone') or one who plays at the big
  // screen ('local'). One who was in comes back to their place. A new one
  // may come at any time: in a game under way they are in it as soon as
  // they have a name, and one who comes when it is over waits for the next.
  function join(m, info) {
    const id = String(info.id || '');
    if (!id) return { ok: false, why: 'no id' };
    const was = player(m, id);
    if (was) {
      was.online = true;
      if (was.phone && info.kind === 'phone') was.kind = 'phone';     // (see setKind)
      const n = cleanName(info.name);
      if (n) was.name = nameFor(m, n, id);
      enter(m, was);
      settleIfDone(m);
      touch(m);
      return { ok: true, player: was, back: true };
    }
    if (m.players.length >= MAX_PLAYERS) return { ok: false, why: 'full' };
    const p = {
      id,
      name: nameFor(m, cleanName(info.name), id),
      kind: info.kind === 'local' ? 'local' : 'phone',
      color: freeColour(m),
      online: true,
      line: [],
      tickets: 0,
      since: 0,            // the film on show when they came into the game: theirs begin with the next
      stats: noFigures(),
    };
    m.players.push(p);
    enter(m, p);
    touch(m);
    return { ok: true, player: p, back: false };
  }

  // One who comes into a game under way: last in the order, with as many
  // films as the shortest line has (from the far end of the deck: the next
  // one stays the next) and the tickets everyone started with. A team has
  // its line and its tickets already.
  function enter(m, p) {
    if (!underWay(m) || !p.name || m.order.includes(p.id)) return;
    if (!m.team) {
      const n = Math.min(...playing(m).map((x) => x.line.length));
      p.line = m.deck.splice(0, n).sort((a, b) => a.y - b.y);
      p.tickets = m.settings.tickets;
    }
    p.since = m.film;
    m.order.push(p.id);
  }

  function rename(m, id, name) {
    const p = player(m, id);
    const n = cleanName(name);
    if (!p || !n) return false;
    p.name = nameFor(m, n, id);
    enter(m, p);
    return touch(m);
  }

  // A phone lost: in the waiting room its player is gone, and so is one
  // who was not in the game yet; in a game the place is kept (anyone can
  // place for them at the big screen).
  function leave(m, id) {
    const p = player(m, id);
    if (!p) return false;
    if (m.phase === 'lobby' || !m.order.includes(id)) m.players = m.players.filter((x) => x !== p);
    else p.online = false;
    settleIfDone(m);
    return touch(m);
  }

  // A player taken out by the host: at any time.
  function remove(m, id) {
    const p = player(m, id);
    if (!p) return false;
    m.players = m.players.filter((x) => x !== p);
    const at = m.order.indexOf(id);
    if (at < 0) return touch(m);       // the waiting room, or not in the game yet
    const c = m.cur;
    const theirs = !!c && c.who === id;
    m.order.splice(at, 1);
    if (c) {
      c.doubts = c.doubts.filter((d) => d.pid !== id);
      c.passed = c.passed.filter((x) => x !== id);
      c.tips = c.tips.filter((x) => x.pid !== id);
      if (c.picks) c.picks = c.picks.filter((h) => h.pid !== id);
    }
    if (!m.order.length) {
      m.phase = 'lobby';
      m.cur = null;
      m.team = null;
      return touch(m);
    }
    if (at < m.turn) m.turn--;
    if (theirs && m.phase !== 'over') {
      // their film is put away with all that was spent on it, and the turn passes on
      if (m.phase !== 'reveal') {
        restore(m, c.before);
        putAway(m);
      }
      m.turn--;
      m.phase = 'reveal';
      next(m);
    } else {
      if (m.turn >= m.order.length) m.turn = 0;
      settleIfDone(m);
    }
    return touch(m);
  }

  function setOnline(m, id, on) {
    const p = player(m, id);
    if (!p) return false;
    p.online = !!on;
    settleIfDone(m);
    return touch(m);
  }

  // A phone's player goes on at the big screen (their phone gave up, say):
  // their place and their films are the same, and the phone can take them
  // back by coming in again.
  function setKind(m, id, kind) {
    const p = player(m, id);
    if (!p || p.kind === kind || (kind !== 'local' && !p.phone)) return false;
    if (kind === 'local') p.phone = true;
    p.kind = kind === 'local' ? 'local' : 'phone';
    p.online = true;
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

  // The films in the order they are drawn, the next one last. Those of the
  // players' own list are spread among the others, one in three while both
  // last, and the lines begin with the others.
  function stack(cards, firsts, rand) {
    const own = shuffle(cards.filter((c) => c.own), rand);
    const rest = shuffle(cards.filter((c) => !c.own), rand);
    const out = rest.splice(0, firsts);
    while (own.length && rest.length) {
      out.push(...shuffle([own.pop(), rest.pop(), rest.pop()].filter(Boolean), rand));
    }
    return out.concat(own, rest).reverse();
  }

  // cards: the films to draw from, each {id, y, ...}. Everyone needs a
  // first film, and the game some to show. first: the id of the one to show
  // first (the page has its trailer at hand), if any.
  function start(m, cards, first) {
    if (underWay(m)) return { ok: false, why: 'going' };
    const named = m.players.filter((p) => p.name);
    if (!named.length) return { ok: false, why: 'no players' };
    if (m.phase === 'lobby' && named.length !== m.players.length) return { ok: false, why: 'unnamed' };
    const { way, tickets } = m.settings;
    const seen = new Set();
    const pool = (cards || []).filter((c) => c && c.id != null && Number.isFinite(c.y) && !seen.has(c.id) && seen.add(c.id));
    if (pool.length < least(way, named.length)) return { ok: false, why: 'few films' };
    m.deck = stack(pool, way === 'team' ? 1 : named.length, m.rand);
    const at = first == null ? -1 : m.deck.findIndex((c) => c.id === first);
    const opener = at < 0 ? null : m.deck.splice(at, 1)[0];
    m.order = shuffle(named.map((p) => p.id), m.rand);
    m.team = way === 'team' ? { line: [m.deck.pop()], tickets, misses: 0 } : null;
    for (const p of m.players) {
      const inIt = !!p.name && !m.team;
      p.line = inIt ? [m.deck.pop()] : [];
      p.tickets = inIt ? tickets : 0;
      p.since = 0;
      p.stats = noFigures();
    }
    if (opener) m.deck.push(opener);
    m.round = 1;
    m.turn = 0;
    m.shown = 0;
    m.log = [];
    m.winners = [];
    m.phase = 'watch';
    deal(m);
    touch(m);
    return { ok: true };
  }

  // What a player does with the film on show.
  const newHand = () => ({
    slot: null,          // where they point
    year: null,          // their guess at the year, if any
    locked: false,       // placed
    halved: false,       // half of the places struck out for a ticket
    out: [],             // which places those are
    result: null,        // {right, exact, ticket, late, taker, at}
  });

  // The next film, for the player on turn or for everyone.
  function deal(m) {
    const card = m.deck.pop() || null;
    const all = m.settings.way === 'all';
    m.cur = Object.assign({
      who: all ? null : m.order[m.turn],
      card,
      swaps: 0,
      doubts: [],        // {pid, slot} in the order they came
      passed: [],        // those who said no to doubting
      tips: [],          // in a team: {pid, slot}, where the others point
      picks: all ? m.order.map((pid) => Object.assign({ pid }, newHand())) : null,
      before: standings(m),
    }, newHand());
    if (card) m.shown++;
    m.film++;
    return card;
  }

  // Everyone's films, tickets and figures as they are, and back to them.
  function standings(m) {
    return {
      players: m.players.map((p) => ({ id: p.id, line: p.line.slice(), tickets: p.tickets, stats: Object.assign({}, p.stats) })),
      team: m.team ? { line: m.team.line.slice(), tickets: m.team.tickets, misses: m.team.misses } : null,
    };
  }

  function restore(m, was) {
    if (!was) return;
    for (const x of was.players) {
      const p = player(m, x.id);
      if (!p || p.since === m.film) continue;       // gone, or in the game only since then
      p.line = x.line.slice();
      p.tickets = x.tickets;
      p.stats = Object.assign({}, x.stats);
    }
    if (was.team && m.team) m.team = Object.assign({}, was.team, { line: was.team.line.slice() });
  }

  // What a player has in hand of the film on show: the film itself for the
  // player on turn, and when all place at once each has one of their own.
  function hand(m, pid) {
    const c = m.cur;
    if (!c) return null;
    if (c.picks) return c.picks.find((h) => h.pid === pid) || null;
    return c.who === pid ? c : null;
  }

  // The same while it is still to be placed, else null.
  function toPlace(m, pid) {
    const h = m.phase === 'watch' ? hand(m, pid) : null;
    return h && !h.locked ? h : null;
  }

  // The places a player can point at: all of the line but those struck out.
  function places(m, pid) {
    const h = hand(m, pid);
    if (!h) return [];
    const out = [];
    for (let i = 0; i <= lineOf(m, pid).length; i++) if (!h.out.includes(i)) out.push(i);
    return out;
  }

  // The player points at a place in the line.
  function pick(m, pid, slot) {
    const h = toPlace(m, pid);
    if (!h || !places(m, pid).includes(slot)) return false;
    h.slot = slot;
    return touch(m);
  }

  // Their guess at the year (null: none), worth a ticket if exact.
  function guess(m, pid, year) {
    const h = toPlace(m, pid);
    if (!h || !m.settings.tickets) return false;
    if (year == null || year === '') h.year = null;
    else {
      const y = Number(year);
      if (!Number.isInteger(y) || y < 1880 || y > 2100) return false;
      h.year = y;
    }
    return touch(m);
  }

  // A film that is on show and will have no answer.
  function putAway(m) {
    if (m.cur.card) m.log.push({ card: m.cur.card, who: m.cur.who, got: [], exact: [], away: true });
  }

  // Another trailer for a ticket: not when everyone is to place this one.
  function swap(m, pid) {
    if (!toPlace(m, pid) || m.cur.picks) return { ok: false, why: 'not now' };
    const purse = purseOf(m, pid);
    if (purse.tickets < 1) return { ok: false, why: 'no ticket' };
    if (!m.deck.length) return { ok: false, why: 'no films' };
    purse.tickets--;
    putAway(m);
    const swaps = m.cur.swaps + 1;
    deal(m);
    m.cur.swaps = swaps;
    touch(m);
    return { ok: true };
  }

  // Half of the places struck out for a ticket: only wrong ones, by chance.
  // Once a film, and in a line with three places or more.
  function mayHalve(m, pid) {
    const h = toPlace(m, pid);
    return !!h && !h.halved && !!m.cur.card && m.settings.tickets > 0 && lineOf(m, pid).length >= 2;
  }

  function halve(m, pid) {
    if (!mayHalve(m, pid)) return { ok: false, why: 'not now' };
    const purse = purseOf(m, pid);
    if (purse.tickets < 1) return { ok: false, why: 'no ticket' };
    purse.tickets--;
    const h = hand(m, pid);
    const line = lineOf(m, pid);
    const wrong = [];
    for (let i = 0; i <= line.length; i++) if (!fits(line, i, m.cur.card.y)) wrong.push(i);
    h.out = shuffle(wrong, m.rand).slice(0, Math.floor((line.length + 1) / 2)).sort((a, b) => a - b);
    h.halved = true;
    if (h.out.includes(h.slot)) h.slot = null;
    m.cur.tips = m.cur.tips.filter((x) => !h.out.includes(x.slot));
    touch(m);
    return { ok: true };
  }

  // In a team the others may point at a place too (null: at none any more).
  function tip(m, pid, slot) {
    const c = m.cur;
    if (!m.team || m.phase !== 'watch' || c.who === pid || !m.order.includes(pid)) return false;
    if (slot != null && !places(m, c.who).includes(slot)) return false;
    c.tips = c.tips.filter((x) => x.pid !== pid);
    if (slot != null) c.tips.push({ pid, slot });
    return touch(m);
  }

  // A film that is not to be drawn (its trailer was tried ahead and does
  // not play).
  function discard(m, id) {
    const at = m.deck.findIndex((c) => c.id === id);
    if (at < 0) return false;
    m.deck.splice(at, 1);
    return true;
  }

  // A film that is not to be drawn for a good while (its trailer takes too
  // long to come): to the bottom of the deck.
  function later(m, id) {
    const at = m.deck.findIndex((c) => c.id === id);
    if (at < 0) return false;
    m.deck.unshift(m.deck.splice(at, 1)[0]);
    return true;
  }

  // The film that will be drawn next, if any.
  function upNext(m) {
    return m.deck.length ? m.deck[m.deck.length - 1] : null;
  }

  // Another film in the place of this one, everything as it was when this
  // one was dealt. seen: this one was shown all the same.
  function redeal(m, seen) {
    const { swaps, before, card } = m.cur;
    restore(m, before);
    if (card && !seen) m.shown--;
    m.phase = 'watch';
    deal(m);
    m.cur.swaps = swaps;
    return touch(m);
  }

  // Another trailer at no cost: the one drawn does not play. Or it did, and
  // will not do (it gave its year away, say): `seen`, it stands among the
  // films that were shown, with no answer.
  function skip(m, seen) {
    if (m.phase !== 'watch' || !m.cur || m.cur.locked || !m.deck.length) return false;
    if (seen) putAway(m);
    return redeal(m, seen);
  }

  // The film just answered does not count (its year was wrong, say): films,
  // tickets and figures are as they were, and another is shown in its place.
  function strike(m) {
    if (m.phase !== 'reveal' || !m.deck.length) return false;
    m.log.pop();
    return redeal(m);
  }

  // Those who may doubt now: the others who have a ticket, saw the film
  // from the start, and have neither doubted nor said no.
  function doubters(m) {
    if (m.phase !== 'doubt' || !m.cur) return [];
    return m.players.filter((p) => p.id !== m.cur.who && p.tickets > 0 && p.since < m.film
      && !m.cur.doubts.some((d) => d.pid === p.id) && !m.cur.passed.includes(p.id));
  }

  // Those the answer waits for: the doubters, or when all place at once
  // those who have not placed. A phone out of contact is not waited for.
  function awaited(m) {
    const who = m.phase === 'watch' && m.cur && m.cur.picks
      ? m.cur.picks.filter((h) => !h.locked).map((h) => player(m, h.pid)) : doubters(m);
    return who.filter((p) => p && p.online);
  }

  // Those who have placed the film, when all place at once.
  function placed(m) {
    return m.cur && m.cur.picks ? m.cur.picks.filter((h) => h.locked).map((h) => h.pid) : [];
  }

  // When all place at once, the players at the big screen place one after
  // another: whose turn there it is. A new one begins with every film.
  function atScreen(m) {
    if (m.phase !== 'watch' || !m.cur.picks) return null;
    for (let i = 0; i < m.order.length; i++) {
      const p = player(m, m.order[(m.turn + i) % m.order.length]);
      if (p && p.kind === 'local' && toPlace(m, p.id)) return p.id;
    }
    return null;
  }

  // The answer comes by itself when no one is waited for. When all place
  // at once, someone in contact must have placed: with every phone out of
  // contact the film waits for them.
  function settleIfDone(m) {
    if (awaited(m).length) return;
    if (m.phase === 'doubt') settle(m);
    else if (m.phase === 'watch' && placed(m).some((id) => player(m, id).online)) settle(m);
  }

  // The places a doubter can still point at.
  function freeSlots(m) {
    if (!m.cur) return [];
    return places(m, m.cur.who).filter((i) => i !== m.cur.slot && !m.cur.doubts.some((d) => d.slot === i));
  }

  // The film is placed. In turns the others get their say first, where
  // there is someone who could doubt; else the answer comes at once, or
  // when everyone has placed.
  function lock(m, pid) {
    const h = toPlace(m, pid);
    if (!h || h.slot == null || !m.cur.card) return false;
    h.locked = true;
    if (!m.cur.picks) m.phase = 'doubt';
    settleIfDone(m);
    return touch(m);
  }

  // The time to place is up: a place pointed at counts as placed, and who
  // points at none gets no film.
  function timeUp(m) {
    if (m.phase !== 'watch' || !m.cur || !m.cur.card) return false;
    if (!m.cur.picks && m.cur.slot != null) return lock(m, m.cur.who);
    if (!m.cur.picks) m.cur.locked = true;
    settle(m);
    return touch(m);
  }

  function doubt(m, pid, slot) {
    if (m.phase !== 'doubt') return { ok: false, why: 'not now' };
    const p = player(m, pid);
    if (!p || !doubters(m).includes(p)) return { ok: false, why: 'not you' };
    if (!freeSlots(m).includes(slot)) return { ok: false, why: 'taken' };
    p.tickets--;
    m.cur.doubts.push({ pid, slot });
    if (!freeSlots(m).length) settle(m);
    else settleIfDone(m);
    touch(m);
    return { ok: true };
  }

  function pass(m, pid) {
    const p = player(m, pid);
    if (!p || !doubters(m).includes(p)) return false;
    m.cur.passed.push(pid);
    settleIfDone(m);
    return touch(m);
  }

  // The answer without waiting any longer: the time to doubt is up (the
  // page's clock, or the host), or the host does not wait for those who
  // have not placed, once someone has.
  function reveal(m) {
    if (m.phase !== 'doubt' && !(m.phase === 'watch' && placed(m).length)) return false;
    settle(m);
    return touch(m);
  }

  // One player's film: theirs, or the team's, if it is in the right place.
  function judge(m, p, h) {
    const { card } = m.cur;
    const line = lineOf(m, p.id);
    const purse = purseOf(m, p.id);
    const late = h.slot == null;
    const right = !late && fits(line, h.slot, card.y);
    const exact = h.year != null && h.year === card.y;
    // where it belonged in that line, for the screen
    const at = right ? h.slot : place(line, card.y);
    if (right) {
      line.splice(h.slot, 0, card);
      p.stats.placed++;
    } else {
      p.stats.missed++;
      if (m.team) m.team.misses++;
    }
    let ticket = false;
    if (exact && m.settings.tickets) {
      p.stats.exact++;
      if (purse.tickets < MAX_TICKETS) { purse.tickets++; ticket = true; }
    }
    return { right, exact, ticket, late, taker: null, at };
  }

  // The answer: whose film it is.
  function settle(m) {
    const c = m.cur;
    const entry = { card: c.card, who: c.who, got: [], exact: [], away: false };
    const count = (pid, r) => {
      if (r.right) entry.got.push(pid);
      if (r.exact) entry.exact.push(pid);
    };
    if (c.picks) {
      for (const h of c.picks) {
        const p = player(m, h.pid);
        if (!p || (h.slot == null && !p.online)) continue;     // out of contact: neither right nor wrong
        h.locked = h.slot != null;
        h.result = judge(m, p, h);
        count(h.pid, h.result);
      }
      c.result = { got: entry.got.slice(), exact: entry.exact.slice() };
    } else {
      const p = player(m, c.who);
      const line = lineOf(m, c.who);
      const r = judge(m, p, c);
      const d = r.right ? null : c.doubts.find((x) => fits(line, x.slot, c.card.y) && player(m, x.pid));
      if (d) {
        const q = player(m, d.pid);
        q.line.splice(place(q.line, c.card.y), 0, c.card);
        q.stats.taken++;
        r.taker = d.pid;
        entry.got.push(d.pid);
      }
      count(c.who, r);
      c.result = r;
    }
    m.log.push(entry);
    m.phase = 'reveal';
  }

  function leaders(m) {
    const all = playing(m);
    const best = Math.max(...all.map((p) => p.line.length));
    return all.filter((p) => p.line.length === best).map((p) => p.id);
  }

  // Whether the game ends here, at the end of a round.
  function done(m) {
    return playing(m).some((p) => p.line.length >= m.settings.goal);
  }

  // After the answer: the next film. In turns a round played to its end
  // with a full line in it ends the game; when all place at once every
  // film is a round; a team goes on until it has missed too often. A deck
  // run out ends any game.
  function next(m) {
    if (m.phase !== 'reveal') return false;
    m.turn++;
    const around = m.turn >= m.order.length;
    if (around) m.turn = 0;
    if (m.team) {
      if (m.team.misses >= m.settings.misses) return finish(m);
      if (around) m.round++;
    } else if (around || m.settings.way === 'all') {
      if (done(m)) return finish(m);
      m.round++;
    }
    if (!m.deck.length) return finish(m);
    m.phase = 'watch';
    deal(m);
    return touch(m);
  }

  // A team wins or loses to no one: it has no winners.
  function finish(m) {
    m.phase = 'over';
    m.winners = m.team ? [] : leaders(m);
    m.cur = null;
    return touch(m);
  }

  // The host ends the game where it is.
  function end(m) {
    if (!underWay(m)) return false;
    return finish(m);
  }

  // Back to the waiting room, with the same players.
  function toLobby(m) {
    m.phase = 'lobby';
    m.cur = null;
    m.team = null;
    m.order = [];
    m.log = [];
    m.winners = [];
    m.players = m.players.filter((p) => p.online || p.kind === 'local');
    for (const p of m.players) { p.line = []; p.tickets = 0; }
    return touch(m);
  }

  /* ── What a phone is told ────────────────────────────────────────────── */

  // by: who performs a song (a film has none)
  const face = (c) => ({ y: c.y, t: c.t || '', sv: c.sv || '', by: c.by || '' });

  // Everything a phone needs to draw its screen, and nothing that gives
  // the film away before the answer. When all place at once, the film on
  // show is to every phone what it is to the player on turn: theirs.
  function view(m, pid) {
    const me = player(m, pid);
    const c = m.cur;
    const s = m.settings;
    const v = {
      n: m.seq,
      phase: m.phase,
      round: m.round,
      film: m.film,        // which film is on show: what a phone does is for this one
      shown: m.shown,
      what: s.what,
      way: s.way,
      goal: s.goal,
      misses: s.misses,
      tickets: s.tickets > 0,
      placeSec: s.placeSec,
      doubtSec: s.doubtSec,
      players: m.players.map((p) => ({
        id: p.id, name: p.name, color: p.color, kind: p.kind, online: p.online, in: m.order.includes(p.id),
        count: lineOf(m, p.id).length, tickets: m.team ? 0 : p.tickets,
      })),
      team: m.team ? { count: m.team.line.length, tickets: m.team.tickets, misses: m.team.misses } : null,
      order: m.order.slice(),
      me: me ? {
        id: me.id, name: me.name, color: me.color, tickets: purseOf(m, pid).tickets, line: lineOf(m, pid).map(face), stats: Object.assign({}, me.stats),
      } : null,
      winners: m.winners.slice(),
      cur: null,
    };
    if (!c) return v;
    const h = c.picks ? hand(m, pid) : c;
    const who = c.picks ? (h ? pid : null) : c.who;
    v.cur = {
      who,
      line: who ? lineOf(m, who).map(face) : [],
      slot: h ? h.slot : null,
      locked: !!h && h.locked,
      out: h ? h.out.slice() : [],
      halved: !!h && h.halved,
      swaps: c.swaps,
      year: h && who === pid ? h.year : null,
      doubts: c.doubts.map((d) => ({ pid: d.pid, slot: d.slot })),
      tips: c.tips.map((x) => ({ pid: x.pid, slot: x.slot })),
      free: m.phase === 'doubt' ? freeSlots(m) : [],
      mayDoubt: !!me && doubters(m).includes(me),
      waiting: awaited(m).map((x) => x.id),
      placed: placed(m),
      canSwap: !!me && !c.picks && !!toPlace(m, pid) && purseOf(m, pid).tickets > 0 && m.deck.length > 0,
      canHalve: !!me && mayHalve(m, pid) && purseOf(m, pid).tickets > 0,
      result: null,
    };
    if (m.phase === 'reveal' && c.result) {
      v.cur.result = Object.assign({ card: face(c.card) }, c.picks ? { none: !h || !h.result, got: c.result.got.slice() } : null, h ? h.result : null);
      if (h) v.cur.year = h.year;
      v.cur.next = c.picks ? null : m.order[(m.turn + 1) % m.order.length];
    }
    return v;
  }

  /* ── A match kept, and taken up again ────────────────────────────────── */

  const PACKED = 1;        // the form of what pack() gives: another one is not read

  // The match as plain data, to be written as JSON. brief(card) gives what
  // stands for a card: its id where the page can find the card by that,
  // else the card.
  function pack(m, brief) {
    const b = brief || ((c) => c);
    const cards = (a) => a.map((c) => b(c));
    const lines = (x) => (x ? Object.assign({}, x, { line: cards(x.line) }) : null);
    const c = m.cur;
    return {
      v: PACKED,
      settings: m.settings,
      phase: m.phase,
      players: m.players.map(lines),
      team: lines(m.team),
      deck: cards(m.deck),
      order: m.order,
      turn: m.turn,
      round: m.round,
      shown: m.shown,
      film: m.film,
      cur: c && Object.assign({}, c, {
        card: c.card && b(c.card),
        before: c.before && { players: c.before.players.map(lines), team: lines(c.before.team) },
      }),
      log: m.log.map((e) => Object.assign({}, e, { card: b(e.card) })),
      winners: m.winners,
      seq: m.seq,
    };
  }

  // And back: a match under way, or null where the data is not one (another
  // form of it, a film of a line that is no longer known). find(id) gives
  // the card of an id. Chance starts afresh: the films to come are kept.
  function unpack(data, find) {
    try {
      const o = JSON.parse(JSON.stringify(data));
      if (!o || o.v !== PACKED) return null;
      const known = (x) => {
        const c = typeof x === 'string' ? find(x) : x;
        return c && c.id != null && Number.isFinite(c.y) ? c : null;
      };
      const card = (x) => {
        const c = known(x);
        if (!c) throw new Error('a film not known');
        return c;
      };
      const lines = (x) => (x ? Object.assign({}, x, { line: x.line.map(card) }) : null);
      const m = createMatch({ settings: o.settings });
      Object.assign(m, {
        phase: o.phase,
        players: o.players.map(lines),
        team: lines(o.team),
        deck: o.deck.map(known).filter(Boolean),
        order: o.order,
        turn: o.turn,
        round: o.round,
        shown: o.shown,
        film: o.film,
        log: o.log.map((e) => Object.assign({}, e, { card: known(e.card) })).filter((e) => e.card),
        winners: o.winners,
        seq: o.seq,
        cur: Object.assign({}, o.cur, {
          card: card(o.cur.card),
          before: o.cur.before && { players: o.cur.before.players.map(lines), team: lines(o.cur.before.team) },
        }),
      });
      return whole(m) ? m : null;
    } catch (e) {
      return null;
    }
  }

  // Whether a match read back is one that can go on.
  function whole(m) {
    const { players, order, cur, team } = m;
    const all = m.settings.way === 'all';
    return underWay(m) && ['watch', 'doubt', 'reveal'].includes(m.phase)
      && players.length <= MAX_PLAYERS && new Set(players.map((p) => p.id)).size === players.length
      && order.every((id) => player(m, id))
      && Number.isInteger(m.turn) && m.turn >= 0 && m.turn < order.length
      && [m.round, m.shown, m.film, m.seq].every(Number.isInteger)
      && (m.settings.way === 'team') === !!team
      && players.every((p) => sorted(p.line)) && (!team || sorted(team.line))
      && (all ? Array.isArray(cur.picks) && cur.picks.every((h) => player(m, h.pid)) : !cur.picks && order.includes(cur.who))
      && (m.phase === 'reveal') === !!cur.result;
  }

  return {
    MAX_PLAYERS, MAX_TICKETS, NAME_MAX, COLOURS, DEFAULTS,
    WHATS, WAYS, GOALS, TICKETS, MISSES, POOLS, OWNS, FROMS, TOS, CLIPS, PLACE_SECS, DOUBT_SECS,
    rng, shuffle, cleanSettings, cleanName, least, plenty, likelyFilms, about,
    createMatch, player, playing, lineOf, purseOf, join, rename, leave, remove, setOnline, setKind, setSettings,
    fits, place, sorted,
    start, hand, places, pick, guess, swap, mayHalve, halve, tip, skip, strike, discard, later, upNext,
    lock, timeUp, doubters, awaited, placed, atScreen, freeSlots, doubt, pass, reveal, next, end, toLobby, leaders,
    view, pack, unpack,
  };
})();

if (typeof module !== 'undefined') module.exports = PM_GAME;
