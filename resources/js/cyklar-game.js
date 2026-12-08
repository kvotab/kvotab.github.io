/* ==========================================================================
   UTE OCH CYKLAR - THE RULES (cyklar-game.js)

   A drawing game for 3-10 players, each on a phone, with a big screen for
   everyone. Each round the game picks a word from a category; everyone is
   told the category, and everyone but one is told the word. That one is
   "out cycling" (ute och cyklar: Swedish for having no idea what is going
   on), and nobody knows who it is.

   In turn, each player adds to one shared picture with a little ink. Then
   everyone votes for whom they think the cyclist is; a tie at the top is
   voted again between the tied. Caught or not, the cyclist then guesses
   the word, and when the guess is not the word itself the others judge
   whether it counts.

   Points: each player who knew the word and voted for the cyclist gets 1;
   if the cyclist was caught and guessed wrong, everyone who knew the word
   gets 1 more. The cyclist gets 2 for getting away and 1 for the word.

   Pure: no page, no clock, no network. The page holds a match, passes in
   the time where it matters, and sends each phone its view. Node runs it
   for the tests.
   ========================================================================== */

const CY_GAME = (() => {
  'use strict';

  const SIDE = 1000;            // the board is SIDE x SIDE units
  const INK = { little: 0.55, some: 0.9, lots: 1.5 }; // ink a turn, in board widths
  const DOT = 12;               // the least a stroke costs, so dots are not free
  const MIN_PLAYERS = 3;
  const MAX_PLAYERS = 10;
  const COLOURS = ['#e5484d', '#0b7fd4', '#2f9e44', '#f08c00', '#8e4ec6', '#d6409f', '#0c9a8a', '#8d5b2a', '#5c6bc0', '#3b4048'];

  const DEFAULTS = { rounds: 5, turns: 2, ink: 'some', timer: 45, cats: null, custom: '' };

  /* ── Random numbers (seeded, so a match can be replayed in a test) ─────── */

  function rng(seed) {
    // the seed stirred first: xorshift from a small seed starts near 0
    let s = (seed >>> 0) ^ 0x9e3779b9;
    s = Math.imul(s ^ (s >>> 16), 0x85ebca6b) >>> 0;
    s = Math.imul(s ^ (s >>> 13), 0xc2b2ae35) >>> 0;
    s = (s ^ (s >>> 16)) >>> 0 || 0x9e3779b9;
    return () => {
      s ^= s << 13; s >>>= 0;
      s ^= s >>> 17;
      s ^= s << 5; s >>>= 0;
      return s / 4294967296;
    };
  }

  function shuffle(list, rnd) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  /* ── Words: folding a guess so that case, accents and articles do not count ── */

  function fold(s) {
    return String(s || '')
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
      .replace(/^(a|an|the|en|ett|den|det|de)\s+/, '')
      .replace(/\s+/g, '');
  }

  function guessMatches(guess, word, alts) {
    const g = fold(guess);
    if (!g) return false;
    return [word].concat(alts || []).some((w) => fold(w) === g);
  }

  /* ── A match ─────────────────────────────────────────────────────────── */

  function createMatch(opts) {
    const o = opts || {};
    return {
      seed: o.seed >>> 0 || 1,
      rnd: rng(o.seed || 1),
      settings: Object.assign({}, DEFAULTS, o.settings || {}),
      players: [],
      phase: 'lobby',
      round: 0,
      cur: null,
      history: [],
      used: [],          // words this match has had (folded), not to come again
      events: [],        // what happened, for the page to show and say
    };
  }

  function player(m, id) {
    return m.players.find((p) => p.id === id) || null;
  }

  function note(m, type, data) {
    m.events.push(Object.assign({ type }, data || {}));
  }

  function freeColour(m) {
    return COLOURS.find((c) => !m.players.some((p) => p.color === c)) || COLOURS[m.players.length % COLOURS.length];
  }

  function cleanName(name) {
    return String(name || '').replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16);
  }

  // A player joins (in the waiting room) or comes back (any time).
  function join(m, info) {
    const old = player(m, info.id);
    if (old) {
      old.online = true;
      note(m, 'back', { id: old.id });
      return { ok: true, player: old, back: true };
    }
    if (m.phase !== 'lobby') return { ok: false, why: 'started' };
    if (m.players.length >= MAX_PLAYERS) return { ok: false, why: 'full' };
    const p = {
      id: info.id,
      name: '',
      color: freeColour(m),
      avatar: null,
      score: 0,
      online: true,
      ready: false,
    };
    m.players.push(p);
    profile(m, p.id, info);
    note(m, 'join', { id: p.id });
    return { ok: true, player: p, back: false };
  }

  // Name, colour and drawn face; the colour only if no one else has it.
  function profile(m, id, info) {
    const p = player(m, id);
    if (!p) return false;
    if (info.name != null) {
      let name = cleanName(info.name);
      if (name) {
        const base = name;
        for (let k = 2; m.players.some((q) => q !== p && q.name.toLowerCase() === name.toLowerCase()); k++) name = `${base.slice(0, 13).trim()} ${k}`;
        p.name = name;
      }
    }
    if (info.color && COLOURS.includes(info.color) && !m.players.some((q) => q !== p && q.color === info.color)) p.color = info.color;
    if (info.avatar !== undefined) p.avatar = cleanStrokes(info.avatar, 40, 1600);
    if (info.ready !== undefined) p.ready = !!info.ready;
    return true;
  }

  // A player leaves the waiting room, or is away during a game: their place
  // and points are kept for them to come back to. The others do not wait
  // for them: a turn being drawn goes by, as does a card, a vote or a guess.
  function leave(m, id, now) {
    const p = player(m, id);
    if (!p) return;
    if (m.phase === 'lobby') {
      m.players = m.players.filter((q) => q !== p);
      note(m, 'leave', { id });
    } else {
      p.online = false;
      note(m, 'away', { id });
      if (myTurn(m, id)) endTurn(m, id, 'away', now);
      else settle(m, false, now);
    }
  }

  // Strokes from a phone, cleaned: at most `maxStrokes` and `maxPoints`
  // points in all, every coordinate an integer on the board.
  function cleanStrokes(list, maxStrokes, maxPoints) {
    if (!Array.isArray(list)) return null;
    const out = [];
    let total = 0;
    for (const s of list.slice(0, maxStrokes)) {
      if (!Array.isArray(s)) continue;
      const pts = [];
      for (let i = 0; i + 1 < s.length && total < maxPoints; i += 2) {
        pts.push(clampInt(s[i]), clampInt(s[i + 1]));
        total++;
      }
      if (pts.length) out.push(pts);
    }
    return out;
  }

  function clampInt(v) {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.max(0, Math.min(SIDE, n)) : 0;
  }

  /* ── Rounds ──────────────────────────────────────────────────────────── */

  // Who is in a round: those online when it starts.
  function canStart(m) {
    const n = m.players.filter((p) => p.online).length;
    if (n < MIN_PLAYERS) return { ok: false, why: 'few', need: MIN_PLAYERS };
    return { ok: true };
  }

  // pick(rnd, used) -> {cat, word, alts} chooses the word (cyklar-words.js).
  function start(m, pick, settings) {
    const c = canStart(m);
    if (!c.ok) return c;
    if (settings) Object.assign(m.settings, settings);
    m.players.forEach((p) => { p.score = 0; });
    m.history = [];
    m.round = 0;
    note(m, 'start', {});
    return nextRound(m, pick);
  }

  function nextRound(m, pick) {
    const ids = m.players.filter((p) => p.online).map((p) => p.id);
    if (ids.length < MIN_PLAYERS) return { ok: false, why: 'few', need: MIN_PLAYERS };
    const w = pick(m.rnd, m.used);
    if (!w) return { ok: false, why: 'words' };
    m.used.push(fold(w.word));
    m.round++;
    const cyclist = ids[Math.floor(m.rnd() * ids.length)];
    // a random order; the cyclist never starts, having nothing to go on yet
    let order = shuffle(ids, m.rnd);
    if (order[0] === cyclist) {
      const k = 1 + Math.floor(m.rnd() * (order.length - 1));
      [order[0], order[k]] = [order[k], order[0]];
    }
    m.cur = {
      n: m.round,
      cat: w.cat,
      word: w.word,
      alts: w.alts || [],
      cyclist,
      ids,
      order,
      turns: order.length * m.settings.turns,
      turn: -1,
      who: null,
      ink: 0,
      inkFull: Math.round((INK[m.settings.ink] || INK.some) * SIDE),
      drawing: false,
      strokes: [],      // {id, pts, turn}
      seen: {},
      votes: {},
      ballot: 1,
      among: null,      // the tied, in a second ballot
      tally: null,
      accused: null,
      caught: null,
      guess: null,
      judges: {},
      right: null,
      points: null,
      deadline: null,
    };
    m.phase = 'reveal';
    note(m, 'round', { n: m.round });
    return { ok: true };
  }

  function inRound(m, id) {
    return !!(m.cur && m.cur.ids.includes(id));
  }

  function online(m, id) {
    const p = player(m, id);
    return !!(p && p.online);
  }

  // A player has seen their card; when everyone in the round who is online
  // has, the drawing starts (its first turn's clock from now).
  function seen(m, id, now) {
    if (m.phase !== 'reveal' || !inRound(m, id)) return false;
    m.cur.seen[id] = true;
    settle(m, false, now);
    return true;
  }

  // Moves on when everyone needed has acted; the page calls it after any
  // change, and with force to move on without the missing (the host's button).
  function settle(m, force, now) {
    const c = m.cur;
    if (!c) return false;
    const waiting = (rec) => c.ids.filter((id) => online(m, id) && !(id in rec));
    if (m.phase === 'reveal' && (force || waiting(c.seen).length === 0)) {
      m.phase = 'draw';
      note(m, 'draw', {});
      nextTurn(m, now);
      return true;
    }
    if ((m.phase === 'vote') && (force || voters(m).every((id) => id in c.votes || !online(m, id)))) {
      count(m);
      return true;
    }
    if (m.phase === 'judge' && (force || judgesNeeded(m).every((id) => id in c.judges || !online(m, id)))) {
      judged(m);
      return true;
    }
    if (m.phase === 'guess' && (force || !online(m, c.cyclist))) {
      makeGuess(m, c.cyclist, '');
      return true;
    }
    if (m.phase === 'draw' && force) {
      endTurn(m, c.who, 'skip', now);
      return true;
    }
    return false;
  }

  /* ── Drawing ─────────────────────────────────────────────────────────── */

  function nextTurn(m, now) {
    const c = m.cur;
    c.turn++;
    c.drawing = false;
    // the turn of a player who is away goes by
    while (c.turn < c.turns && !online(m, c.order[c.turn % c.order.length])) {
      note(m, 'turnEnd', { id: c.order[c.turn % c.order.length], why: 'away', drew: false });
      c.turn++;
    }
    if (c.turn >= c.turns) {
      c.who = null;
      c.deadline = null;
      m.phase = 'vote';
      c.ballot = 1;
      c.votes = {};
      note(m, 'vote', {});
      return;
    }
    c.who = c.order[c.turn % c.order.length];
    c.ink = c.inkFull;
    c.deadline = m.settings.timer > 0 ? (now != null ? now : Date.now()) + m.settings.timer * 1000 : null;
    note(m, 'turn', { id: c.who, turn: c.turn });
  }

  function myTurn(m, id) {
    return m.phase === 'draw' && m.cur && m.cur.who === id;
  }

  // A stroke begins at (x, y). Gives back the point kept, or null.
  function strokeBegin(m, id, x, y) {
    const c = m.cur;
    if (!myTurn(m, id) || c.ink <= 0) return null;
    const pts = [clampInt(x), clampInt(y)];
    c.strokes.push({ id, pts, turn: c.turn });
    c.ink = Math.max(0, c.ink - DOT);
    c.drawing = true;
    return pts;
  }

  // More points for the stroke being drawn; those beyond the ink are cut
  // off where the ink runs out. Gives back the points kept.
  function strokeMore(m, id, flat) {
    const c = m.cur;
    if (!myTurn(m, id) || !c.drawing || !Array.isArray(flat)) return [];
    const s = c.strokes[c.strokes.length - 1];
    const kept = [];
    let px = s.pts[s.pts.length - 2];
    let py = s.pts[s.pts.length - 1];
    for (let i = 0; i + 1 < flat.length && c.ink > 0; i += 2) {
      let x = clampInt(flat[i]);
      let y = clampInt(flat[i + 1]);
      const d = Math.hypot(x - px, y - py);
      if (d === 0) continue;
      if (d > c.ink) {
        const f = c.ink / d;
        x = Math.round(px + (x - px) * f);
        y = Math.round(py + (y - py) * f);
        c.ink = 0;
      } else c.ink -= d;
      s.pts.push(x, y);
      kept.push(x, y);
      px = x;
      py = y;
    }
    c.ink = Math.max(0, Math.round(c.ink * 100) / 100);
    return kept;
  }

  function strokeEnd(m, id) {
    if (!myTurn(m, id)) return false;
    m.cur.drawing = false;
    return true;
  }

  // Takes back the player's last stroke of this turn, and its ink.
  function undo(m, id) {
    const c = m.cur;
    if (!myTurn(m, id)) return false;
    const s = c.strokes[c.strokes.length - 1];
    if (!s || s.id !== id || s.turn !== c.turn) return false;
    c.strokes.pop();
    c.ink = Math.min(c.inkFull, c.ink + strokeInk(s.pts));
    c.drawing = false;
    return true;
  }

  function strokeInk(pts) {
    let d = DOT;
    for (let i = 2; i + 1 < pts.length; i += 2) d += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
    return d;
  }

  // The turn ends: the player says so ('done'), the time is up ('time') or
  // the host moves on ('skip').
  function endTurn(m, id, why, now) {
    const c = m.cur;
    if (!myTurn(m, id)) return false;
    const drew = c.strokes.some((s) => s.turn === c.turn);
    note(m, 'turnEnd', { id, why: why || 'done', drew });
    nextTurn(m, now);
    return true;
  }

  // The page's clock: ends a turn whose time is up.
  function tick(m, now) {
    const c = m.cur;
    if (m.phase === 'draw' && c && c.deadline != null && now >= c.deadline) {
      endTurn(m, c.who, 'time', now);
      return true;
    }
    return false;
  }

  /* ── Voting ──────────────────────────────────────────────────────────── */

  function voters(m) {
    return m.cur ? m.cur.ids.slice() : [];
  }

  function candidates(m, id) {
    const c = m.cur;
    if (!c) return [];
    const pool = c.among || c.ids;
    return pool.filter((x) => x !== id);
  }

  function vote(m, id, target) {
    const c = m.cur;
    if (m.phase !== 'vote' || !inRound(m, id)) return false;
    if (!candidates(m, id).includes(target)) return false;
    c.votes[id] = target;
    settle(m);
    return true;
  }

  function count(m) {
    const c = m.cur;
    const tally = {};
    (c.among || c.ids).forEach((id) => { tally[id] = 0; });
    for (const t of Object.values(c.votes)) if (t in tally) tally[t]++;
    const top = Math.max(0, ...Object.values(tally));
    const leaders = Object.keys(tally).filter((id) => tally[id] === top && top > 0);
    c.tally = tally;
    if (leaders.length > 1 && c.ballot === 1) {
      // a second ballot between the tied, whoever they are, so that a
      // second ballot never tells whether the cyclist is among them
      note(m, 'tie', { among: leaders.slice(), tally });
      c.ballot = 2;
      c.among = c.ids.filter((id) => leaders.includes(id));
      c.firstTally = tally;
      c.votes = {};
      return;
    }
    c.accused = leaders.length === 1 ? leaders[0] : null;
    c.caught = c.accused === c.cyclist;
    m.phase = 'guess';
    note(m, 'counted', { accused: c.accused, caught: c.caught, tally });
    if (!online(m, c.cyclist)) makeGuess(m, c.cyclist, '');
  }

  /* ── The cyclist's guess, and the judging of it ─────────────────────── */

  function makeGuess(m, id, text) {
    const c = m.cur;
    if (m.phase !== 'guess' || id !== c.cyclist) return false;
    c.guess = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!c.guess) { c.right = false; finish(m); return true; }
    if (guessMatches(c.guess, c.word, c.alts)) { c.right = true; c.exact = true; finish(m); return true; }
    m.phase = 'judge';
    c.judges = {};
    note(m, 'judge', { guess: c.guess });
    if (judgesNeeded(m).every((x) => !online(m, x))) judged(m);
    return true;
  }

  function judgesNeeded(m) {
    return m.cur ? m.cur.ids.filter((id) => id !== m.cur.cyclist) : [];
  }

  function judge(m, id, yes) {
    const c = m.cur;
    if (m.phase !== 'judge' || !judgesNeeded(m).includes(id)) return false;
    c.judges[id] = !!yes;
    settle(m);
    return true;
  }

  function judged(m) {
    const c = m.cur;
    const v = Object.values(c.judges);
    c.right = v.filter(Boolean).length > v.filter((x) => !x).length;
    finish(m);
  }

  /* ── Points ──────────────────────────────────────────────────────────── */

  function finish(m) {
    const c = m.cur;
    const pts = {};
    c.ids.forEach((id) => { pts[id] = 0; });
    for (const id of c.ids) {
      if (id === c.cyclist) continue;
      if (c.votes[id] === c.cyclist) pts[id] += 1;
      if (c.caught && !c.right) pts[id] += 1;
    }
    if (!c.caught) pts[c.cyclist] += 2;
    if (c.right) pts[c.cyclist] += 1;
    c.points = pts;
    for (const id of c.ids) {
      const p = player(m, id);
      if (p) p.score += pts[id];
    }
    m.history.push({
      n: c.n, cat: c.cat, word: c.word, cyclist: c.cyclist, caught: c.caught, accused: c.accused,
      guess: c.guess, right: c.right, points: pts, strokes: c.strokes.map((s) => ({ id: s.id, pts: s.pts.slice() })),
    });
    m.phase = 'result';
    note(m, 'result', { caught: c.caught, right: c.right });
  }

  // From a round's result: the next round, or the end of the match.
  function next(m, pick) {
    if (m.phase !== 'result') return { ok: false, why: 'phase' };
    if (m.round >= m.settings.rounds) {
      m.phase = 'final';
      note(m, 'final', {});
      return { ok: true, final: true };
    }
    const r = nextRound(m, pick);
    if (!r.ok) {
      m.phase = 'final';
      note(m, 'final', { why: r.why });
      return { ok: true, final: true, why: r.why };
    }
    return r;
  }

  // Back to the waiting room with the same players.
  function toLobby(m) {
    m.phase = 'lobby';
    m.cur = null;
    m.round = 0;
    m.players = m.players.filter((p) => p.online);
    m.players.forEach((p) => { p.score = 0; p.ready = false; });
    note(m, 'lobby', {});
  }

  function standings(m) {
    const list = m.players.map((p) => ({ id: p.id, name: p.name, color: p.color, score: p.score }));
    list.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
    let place = 0;
    list.forEach((e, k) => {
      if (k === 0 || e.score !== list[k - 1].score) place = k + 1;
      e.place = place;
    });
    return list;
  }

  /* ── Views ───────────────────────────────────────────────────────────── */

  // What everyone may see: never the word or the cyclist before the result.
  function publicView(m, now) {
    const c = m.cur;
    const v = {
      phase: m.phase,
      round: m.round,
      rounds: m.settings.rounds,
      settings: Object.assign({}, m.settings),
      players: m.players.map((p) => ({ id: p.id, name: p.name, color: p.color, score: p.score, online: p.online, ready: p.ready })),
    };
    if (!c || m.phase === 'lobby') return v;
    v.cat = c.cat;
    v.ids = c.ids.slice();
    v.order = c.order.slice();
    v.turn = c.turn;
    v.turns = c.turns;
    v.who = c.who;
    v.ink = c.ink;
    v.inkFull = c.inkFull;
    v.left = c.deadline != null && now != null ? Math.max(0, c.deadline - now) : null;
    v.seen = Object.keys(c.seen);
    v.ballot = c.ballot;
    v.among = c.among ? c.among.slice() : null;
    v.voted = Object.keys(c.votes);
    v.judged = Object.keys(c.judges);
    if (c.ballot === 2 && c.firstTally) v.firstTally = Object.assign({}, c.firstTally);
    if (m.phase === 'guess' || m.phase === 'judge' || m.phase === 'result' || m.phase === 'final') {
      v.tally = Object.assign({}, c.tally);
      v.votes = Object.assign({}, c.votes);
      v.accused = c.accused;
      // who the cyclist was, and so whether they were caught, is told only
      // once they have guessed: the guess is the round's last suspense
      v.guessing = m.phase === 'guess';
    }
    if (m.phase === 'judge' || m.phase === 'result' || m.phase === 'final') {
      v.guess = c.guess;
    }
    if (m.phase === 'judge') {
      v.word = c.word; // shown to the judges with the guess
      v.cyclist = c.cyclist;
      v.caught = c.caught;
    }
    if (m.phase === 'result' || m.phase === 'final') {
      v.word = c.word;
      v.cyclist = c.cyclist;
      v.caught = c.caught;
      v.right = c.right;
      v.exact = !!c.exact;
      v.points = Object.assign({}, c.points);
    }
    if (m.phase === 'final') v.standings = standings(m);
    return v;
  }

  // What one phone sees: the public view, plus its own card.
  function phoneView(m, id, now) {
    const v = publicView(m, now);
    v.you = id;
    const c = m.cur;
    if (c && m.phase !== 'lobby' && inRound(m, id)) {
      v.role = id === c.cyclist ? 'cyclist' : 'artist';
      if (id !== c.cyclist) v.secret = c.word;
      v.myVote = c.votes[id] || null;
      v.myJudge = id in c.judges ? c.judges[id] : null;
      v.canVote = candidates(m, id);
    }
    // in the judging the cyclist's own phone already knows the word
    if (m.phase === 'judge' && c && id === c.cyclist) v.secret = null;
    return v;
  }

  function strokesOf(m) {
    return m.cur ? m.cur.strokes.map((s) => ({ id: s.id, pts: s.pts.slice(), turn: s.turn })) : [];
  }

  return {
    SIDE, INK, DOT, MIN_PLAYERS, MAX_PLAYERS, COLOURS, DEFAULTS,
    rng, shuffle, fold, guessMatches,
    createMatch, player, join, profile, leave, canStart, start, nextRound, seen, settle,
    strokeBegin, strokeMore, strokeEnd, undo, endTurn, tick, strokeInk,
    vote, candidates, makeGuess, judge, next, toLobby, standings,
    publicView, phoneView, strokesOf, cleanStrokes,
  };
})();

if (typeof module !== 'undefined') module.exports = CY_GAME;
