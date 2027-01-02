/* ==========================================================================
   UTE OCH CYKLAR - THE RULES (cyklar-game.js)

   A drawing game for 3-10 players, each on a phone, with a big screen for
   everyone. Each round the game picks a word from a category; everyone is
   told the category, and everyone but one is told the word. That one is
   "out cycling" (ute och cyklar: Swedish for having no idea what is going
   on), and nobody knows who it is.

   In turn, each player adds to one shared picture with a little ink, in an
   order drawn for each round that anyone may start, the cyclist too. (Or,
   when the host says so, with one line and no end of ink: the turn ends
   when the finger lifts.) Then
   everyone votes for whom they think the cyclist is; a tie at the top is
   voted again between the tied. Caught or not, the cyclist then guesses
   the word, and when the guess is not the word itself the others judge
   whether it counts.

   Points: each player who knew the word and voted for the cyclist gets 1;
   if the cyclist was caught and guessed wrong, everyone who knew the word
   gets 1 more. The cyclist gets 2 for getting away and 1 for the word.

   The words are the game's own (cyklar-words.js) or, when the host says
   so, the players': each hands in a category and a word in it in the
   waiting room. A round then draws the cyclist among everyone in it, and
   takes a word of one of the others, picked at random among those who have
   words waiting: whoever wrote the word knows it, so is never the cyclist.
   (Drawn the other way round, the writer first and the cyclist among the
   rest, a player with no words left would be the cyclist more often than
   one with some, and everyone can tell who has.) Such a round is drawn only
   while three players have words waiting. With two, the one of them who
   did not write the word would know who did, and so one who cannot be
   the cyclist: among three players that is knowing who is.

   A player may join while a game is going: they watch the round that is
   on, and are dealt in from the next. A round can be dealt again until its
   votes are counted (a word that nobody knows, a card that someone saw).
   At the end a match gives a few awards for what stood out in it. And a
   match can be written down as plain data (pack) and read back (unpack),
   for the page to keep a game that is going.

   Pure: no page, no clock, no network. The page holds a match, passes in
   the time where it matters, and sends each phone its view. Node runs it
   for the tests.
   ========================================================================== */

const CY_GAME = (() => {
  'use strict';

  const SIDE = 1000;            // the board is SIDE x SIDE units
  const INK = { little: 0.55, some: 0.9, lots: 1.5 }; // ink a turn, in board widths
  const DOT = 12;               // the least a stroke costs, so dots are not free
  const LEAST = 1;              // less ink than this is none: no line is as short (a board's points are whole units)
  // The setting ink: 'line' is the other way to draw: one line a turn, as
  // long as the player likes, and the turn ends when the finger lifts. No
  // line can be without end in a page's memory, so it stops at LINE board
  // widths, which paints the whole paper over. A touch that goes no further
  // than TAP is no line: it leaves nothing, and the turn goes on (a phone
  // picked up by its screen should not cost a turn).
  const LINE = 60;
  const TAP = 15;
  const MIN_PLAYERS = 3;
  const MAX_PLAYERS = 10;
  const COLOURS = ['#e5484d', '#0b7fd4', '#2f9e44', '#f08c00', '#8e4ec6', '#d6409f', '#0c9a8a', '#8d5b2a', '#5c6bc0', '#3b4048'];

  const MAX_OWN = 5;            // words of their own a player may have waiting
  const OWN_LEN = 24;           // characters in a category or a word of one's own
  const OWN_WRITERS = 3;        // players with words waiting, for a round to be drawn
  const FACE_LINES = 800;       // lines in a drawn face,
  const FACE_POINTS = 1600;     // and points in all of them (a phone thins out what has more: CY_BOARD.thin)
  const PACK = 1;               // the form of a match written down (pack): one of another form is not read
  const PHASES = ['lobby', 'reveal', 'draw', 'vote', 'guess', 'judge', 'result', 'final'];

  // source: 'game' for the game's words, 'players' for the players' own;
  // timer: the seconds of a turn, and think: those of a vote, of the
  // cyclist's guess and of the judging, each (0: as long as it takes);
  // cats, custom, easy: which of the game's words (cyklar-words.js)
  const DEFAULTS = { rounds: 5, turns: 2, ink: 'some', timer: 45, think: 0, cats: null, custom: '', easy: false, source: 'game' };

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

  // The letters and digits of any alphabet are kept, and the signs that are
  // letters' parts in some. What goes are the accents over Latin, Greek and
  // Cyrillic letters, and the points that Hebrew and Arabic are as a rule
  // written without. (A Greek s has a form of its own at the end of a word.)
  const ACCENTS = /[\u0300-\u036f\u0591-\u05bd\u05bf-\u05c7\u064b-\u065f\u0670]/g;

  function fold(s) {
    return String(s || '')
      .toLowerCase()
      .normalize('NFKD')
      .replace(ACCENTS, '')
      .replace(/\u03c2/g, '\u03c3')
      .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
      .trim()
      .replace(/^(a|an|the|en|ett|den|det|de)\s+/, '')
      .replace(/\s+/g, '');
  }

  // What tells two words apart: the folded word, or for one with neither
  // letters nor digits (a small picture, say), its own text.
  function wordKey(w) {
    return fold(w) || cleanText(w, 60).toLowerCase();
  }

  function guessMatches(guess, word, alts) {
    const g = wordKey(guess);
    if (!g) return false;
    return [word].concat(alts || []).some((w) => wordKey(w) === g);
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
      deals: 0,          // rounds dealt, those dealt again too: each has a number of its own
      cur: null,
      history: [],
      early: null,       // why it ended before its rounds were played: 'few' or 'words' (see endsBy)
      used: [],          // words this match has had (their keys: wordKey), not to come again
      own: [],           // the players' own words, waiting: {k, by, cat, word}
      ownSeq: 0,
      wins: {},          // the matches each player has won here, one after another: {id: n}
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

  // Text from a phone: no control characters, one space between words,
  // `max` characters at most.
  function cleanText(text, max) {
    return upTo(String(text || '').replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim(), max);
  }

  // (a character outside the first 65,536, as the small pictures are, is two
  // to JavaScript: none is cut in half)
  function upTo(text, max) {
    return text.slice(0, max).replace(/[\ud800-\udbff]$/, '');
  }

  function cleanName(name) {
    return cleanText(name, 16);
  }

  // A player joins, or comes back. One who joins while a game is going is
  // `late` until they are dealt in: they watch, and play from the next round.
  function join(m, info) {
    const old = player(m, info.id);
    if (old) {
      old.online = true;
      old.out = false;
      // (what they said of themselves while they had no contact was not
      // heard: a phone whose player is done with it says it again)
      if (info.ready) profile(m, old.id, info);
      note(m, 'back', { id: old.id });
      return { ok: true, player: old, back: true };
    }
    if (m.players.length >= MAX_PLAYERS) return { ok: false, why: 'full' };
    const p = {
      id: info.id,
      name: '',
      color: freeColour(m),
      avatar: null,
      score: 0,
      online: true,
      out: false,
      ready: false,
      late: m.phase !== 'lobby',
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
        for (let k = 2; m.players.some((q) => q !== p && q.name.toLowerCase() === name.toLowerCase()); k++) name = `${upTo(base, 13).trim()} ${k}`;
        p.name = name;
      }
    }
    if (info.color && COLOURS.includes(info.color) && !m.players.some((q) => q !== p && q.color === info.color)) p.color = info.color;
    if (info.avatar !== undefined) p.avatar = cleanStrokes(info.avatar, FACE_LINES, FACE_POINTS);
    if (info.ready !== undefined) p.ready = !!info.ready;
    return true;
  }

  // A player leaves the waiting room, or is away during a game: their place
  // and points are kept for them to come back to. The others do not wait
  // for them: a turn being drawn goes by, as does a card, a vote or a guess.
  // With `out` they have gone for good, by their own choice or the host's,
  // and are not looked for; they may still come back.
  // (One who came during the game and has not played yet has nothing to
  // come back to: they are gone, and their seat is free.)
  function leave(m, id, now, out) {
    const p = player(m, id);
    if (!p) return;
    p.out = !!out;
    if (m.phase === 'lobby' || p.late) {
      m.players = m.players.filter((q) => q !== p);
      m.own = m.own.filter((e) => e.by !== id);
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

  /* ── The players' own words ──────────────────────────────────────────── */

  // A player hands in a category and a word in it, in the waiting room:
  // MAX_OWN waiting at most, no word twice of the same player's, and none
  // that a round has had. Two players may hand in the same word, and are
  // not told: it would tell each what the other wrote.
  function addWord(m, id, cat, word) {
    if (!player(m, id)) return { ok: false, why: 'player' };
    if (m.phase !== 'lobby') return { ok: false, why: 'started' };
    const c = cleanText(cat, OWN_LEN);
    const w = cleanText(word, OWN_LEN);
    if (!c || !w) return { ok: false, why: 'empty' };
    const mine = m.own.filter((e) => e.by === id);
    if (mine.length >= MAX_OWN) return { ok: false, why: 'full' };
    const key = wordKey(w);
    if (mine.some((e) => wordKey(e.word) === key)) return { ok: false, why: 'same' };
    if (m.used.includes(key)) return { ok: false, why: 'used' };
    const e = { k: ++m.ownSeq, by: id, cat: c, word: w };
    m.own.push(e);
    note(m, 'word', { id });
    return { ok: true, k: e.k };
  }

  // A player takes back a word of theirs that is still waiting.
  function takeWord(m, id, k) {
    if (m.phase !== 'lobby') return false;
    const n = m.own.length;
    m.own = m.own.filter((e) => !(e.by === id && e.k === k));
    return m.own.length < n;
  }

  function wordsOf(m, id) {
    return m.own.filter((e) => e.by === id).map((e) => ({ k: e.k, cat: e.cat, word: e.word }));
  }

  // The words waiting that can still come: where two players wrote the same
  // word, it is played once. (The other's stays in their list until the
  // round is over: that it went as the round was dealt would tell them, and
  // they may be the one out cycling, which word the round has.)
  function unplayed(m) {
    return m.own.filter((e) => !m.used.includes(wordKey(e.word)));
  }

  // Those of `ids` who have such words.
  function writers(m, ids) {
    const has = new Set(unplayed(m).map((e) => e.by));
    return ids.filter((id) => has.has(id));
  }

  // A word for a round among `ids`, never the cyclist's: a player picked
  // at random among the others with words waiting, then one of that
  // player's words. None while fewer than OWN_WRITERS of `ids` have words
  // waiting (so at least two others have).
  function drawOwn(m, ids, cyclist) {
    if (writers(m, ids).length < OWN_WRITERS) return null;
    const w = writers(m, ids.filter((id) => id !== cyclist));
    const by = w[Math.floor(m.rnd() * w.length)];
    const mine = unplayed(m).filter((e) => e.by === by);
    const e = mine[Math.floor(m.rnd() * mine.length)];
    m.own = m.own.filter((x) => x !== e);
    return { cat: e.cat, word: e.word, alts: [], by };
  }

  // The rounds the words waiting are enough for, at the least and at the
  // most (who is picked is random), for the players online and within the
  // rounds set. That two wrote the same word is not foreseen.
  function ownRounds(m) {
    const ids = m.players.filter((p) => p.online).map((p) => p.id);
    const n = writers(m, ids).map((id) => unplayed(m).filter((e) => e.by === id).length).sort((a, b) => a - b);
    if (n.length < OWN_WRITERS) return { least: 0, most: 0 };
    const sum = (list) => list.reduce((a, b) => a + b, 0);
    // it ends when all but OWN_WRITERS - 1 have none left: soonest with
    // those who have the fewest picked first; at the latest with one word
    // left to each of those who remain
    const cap = m.settings.rounds;
    return {
      least: Math.min(cap, sum(n.slice(0, n.length - (OWN_WRITERS - 1)))),
      most: Math.min(cap, sum(n) - (OWN_WRITERS - 1)),
    };
  }

  // About how many minutes a match takes with n players: reckoned, not
  // measured, from the seconds that its parts are likely to take. A card
  // looked at; a turn, drawn until the ink is out or its time is up, and the
  // next one begun; and the votes, the guess and the talk about it all.
  const TAKES = { card: 15, turn: { little: 12, some: 18, lots: 28, line: 12 }, next: 3, votes: 80 };
  function minutes(settings, n) {
    const s = settings;
    const turn = Math.min(s.timer || Infinity, TAKES.turn[s.ink] || TAKES.turn.some) + TAKES.next;
    const all = (s.rounds * (TAKES.card + n * s.turns * turn + TAKES.votes)) / 60;
    const to = all < 60 ? 5 : 10;
    return Math.max(5, Math.round(all / to) * to);
  }

  /* ── Rounds ──────────────────────────────────────────────────────────── */

  // Who is in a round: those online when it starts. With the players' own
  // words, each of them has handed in at least one.
  function canStart(m) {
    const on = m.players.filter((p) => p.online).map((p) => p.id);
    if (on.length < MIN_PLAYERS) return { ok: false, why: 'few', need: MIN_PLAYERS };
    if (m.settings.source === 'players') {
      const has = writers(m, on);
      if (has.length < on.length) return { ok: false, why: 'words', missing: on.filter((id) => !has.includes(id)) };
    }
    return { ok: true };
  }

  // pick(rnd, used) -> {cat, word, alts} chooses the word (cyklar-words.js)
  // when the words are the game's.
  function start(m, pick, settings) {
    if (settings) Object.assign(m.settings, settings);
    const c = canStart(m);
    if (!c.ok) return c;
    m.players.forEach((p) => { p.score = 0; });
    m.history = [];
    m.round = 0;
    m.early = null;
    note(m, 'start', {});
    return nextRound(m, pick);
  }

  // Whom a round is dealt to: the players online, and of those who joined
  // during the game the ones who have a name (the others are choosing it).
  function dealtTo(m) {
    return m.players.filter((p) => p.online && (p.name || !p.late)).map((p) => p.id);
  }

  function nextRound(m, pick) {
    const ids = dealtTo(m);
    if (ids.length < MIN_PLAYERS) return { ok: false, why: 'few', need: MIN_PLAYERS };
    // the cyclist first, any of them as likely as another; a word of the
    // players' own is then one of the others' (see the top of this file)
    const cyclist = ids[Math.floor(m.rnd() * ids.length)];
    const w = m.settings.source === 'players' ? drawOwn(m, ids, cyclist) : pick(m.rnd, m.used);
    if (!w) return { ok: false, why: 'words' };
    m.used.push(wordKey(w.word));
    m.round++;
    m.players.forEach((p) => { if (ids.includes(p.id)) p.late = false; });
    // a random order that anyone may start, the cyclist too: a cyclist who
    // never started would tell everyone that whoever does knows the word
    const order = shuffle(ids, m.rnd);
    m.cur = {
      n: m.round,
      deal: ++m.deals,
      cat: w.cat,
      word: w.word,
      alts: w.alts || [],
      by: w.by || null,   // who wrote the word, when it is a player's own
      cyclist,
      ids,
      order,
      turns: order.length * m.settings.turns,
      turn: -1,
      who: null,
      ink: 0,
      line: m.settings.ink === 'line',
      inkFull: Math.round((m.settings.ink === 'line' ? LINE : INK[m.settings.ink] || INK.some) * SIDE),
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

  // The round that is on is dealt again, until its votes are counted: a new
  // word, and a cyclist drawn anew, among those who are in now. The word it
  // had does not come back. Where no new one can be dealt (too few players,
  // no more words) the round stays as it is.
  function redeal(m, pick) {
    if (!['reveal', 'draw', 'vote'].includes(m.phase)) return { ok: false, why: 'phase' };
    const n = m.round;
    m.round = n - 1;
    const r = nextRound(m, pick);
    if (!r.ok) m.round = n;
    return r;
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
      count(m, now);
      return true;
    }
    if (m.phase === 'judge' && (force || judgesNeeded(m).every((id) => id in c.judges || !online(m, id)))) {
      judged(m);
      return true;
    }
    if (m.phase === 'guess' && (force || !online(m, c.cyclist))) {
      makeGuess(m, c.cyclist, '', now);
      return true;
    }
    if (m.phase === 'draw' && force) {
      endTurn(m, c.who, 'skip', now);
      return true;
    }
    return false;
  }

  /* ── The clock ───────────────────────────────────────────────────────── */

  // The time that the step now begun may take, where the host has set one:
  // a turn, or a vote, a guess, a judging.
  function setClock(m, now) {
    const s = m.phase === 'draw' ? m.settings.timer : ['vote', 'guess', 'judge'].includes(m.phase) ? m.settings.think : 0;
    m.cur.deadline = s > 0 ? (now != null ? now : Date.now()) + s * 1000 : null;
  }

  // The page's clock: a step whose time is up is over. A turn ends; the
  // votes that are in are counted, a guess that has not come is none, and
  // the judges who have answered decide.
  function tick(m, now) {
    const c = m.cur;
    if (!c || c.deadline == null || now < c.deadline) return false;
    if (m.phase === 'draw') endTurn(m, c.who, 'time', now);
    else settle(m, true, now);
    return true;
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
      m.phase = 'vote';
      c.ballot = 1;
      c.votes = {};
      setClock(m, now);
      note(m, 'vote', {});
      return;
    }
    c.who = c.order[c.turn % c.order.length];
    c.ink = c.inkFull;
    setClock(m, now);
    note(m, 'turn', { id: c.who, turn: c.turn });
  }

  function myTurn(m, id) {
    return m.phase === 'draw' && m.cur && m.cur.who === id;
  }

  // Who draws when this turn is over: the next in the order who is not
  // away. Null when it is the last turn.
  function upNext(m) {
    const c = m.cur;
    if (m.phase !== 'draw' || !c) return null;
    for (let k = c.turn + 1; k < c.turns; k++) {
      const id = c.order[k % c.order.length];
      if (online(m, id)) return id;
    }
    return null;
  }

  // What is left of a turn's ink, `full` of it, when `lines` (flat lists of
  // points) are drawn. The phone that draws reckons the same (CY_BOARD.Pad):
  // where it says that the ink is out, it is out here too.
  const orNone = (ink) => (ink < LEAST ? 0 : ink);

  function inkLeft(full, lines) {
    return orNone(lines.reduce((a, pts) => a - strokeInk(pts), full));
  }

  // A stroke begins at (x, y). Gives back the point kept, or null.
  function strokeBegin(m, id, x, y) {
    const c = m.cur;
    if (!myTurn(m, id) || c.ink <= 0) return null;
    if (c.line && c.strokes.some((s) => s.turn === c.turn)) return null; // one line a turn
    const pts = [clampInt(x), clampInt(y)];
    c.strokes.push({ id, pts, turn: c.turn });
    c.ink = orNone(c.ink - DOT);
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
      } else c.ink = orNone(c.ink - d);
      s.pts.push(x, y);
      kept.push(x, y);
      px = x;
      py = y;
    }
    return kept;
  }

  // The finger lifts. With ink, the stroke is done and the turn goes on
  // (true). With one line a turn, the turn ends with the line ('turn'),
  // unless the line was a tap: that is taken back, and the turn goes on
  // ('tap').
  function strokeEnd(m, id, now) {
    if (!myTurn(m, id)) return false;
    const c = m.cur;
    const was = c.drawing;
    c.drawing = false;
    if (!c.line || !was) return true;
    const s = c.strokes[c.strokes.length - 1];
    if (strokeInk(s.pts) - DOT < TAP) {
      c.strokes.pop();
      c.ink = c.inkFull;
      return 'tap';
    }
    endTurn(m, id, 'line', now);
    return 'turn';
  }

  // One line a turn: the line being drawn is taken back, and the turn stays
  // the player's (the page calls it when the phone that draws it loses its
  // contact with the game: what a lost connection cut short is no line).
  function cutLine(m, id) {
    const c = m.cur;
    if (!myTurn(m, id) || !c.line || !c.drawing) return false;
    c.strokes.pop();
    c.ink = c.inkFull;
    c.drawing = false;
    return true;
  }

  // Takes back the player's last stroke of this turn, and its ink. (Not
  // with one line a turn: what is drawn there is drawn.)
  function undo(m, id) {
    const c = m.cur;
    if (!myTurn(m, id) || c.line) return false;
    const s = c.strokes[c.strokes.length - 1];
    if (!s || s.id !== id || s.turn !== c.turn) return false;
    c.strokes.pop();
    c.ink = inkLeft(c.inkFull, c.strokes.filter((x) => x.turn === c.turn).map((x) => x.pts));
    c.drawing = false;
    return true;
  }

  function strokeInk(pts) {
    let d = DOT;
    for (let i = 2; i + 1 < pts.length; i += 2) d += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
    return d;
  }

  // The turn ends: the player says so ('done'), the time is up ('time'),
  // the host moves on ('skip'), or the one line of the turn is drawn ('line').
  function endTurn(m, id, why, now) {
    const c = m.cur;
    if (!myTurn(m, id)) return false;
    const drew = c.strokes.some((s) => s.turn === c.turn);
    note(m, 'turnEnd', { id, why: why || 'done', drew });
    nextTurn(m, now);
    return true;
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

  function vote(m, id, target, now) {
    const c = m.cur;
    if (m.phase !== 'vote' || !inRound(m, id)) return false;
    if (!candidates(m, id).includes(target)) return false;
    c.votes[id] = target;
    settle(m, false, now);
    return true;
  }

  function count(m, now) {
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
      setClock(m, now);
      return;
    }
    c.accused = leaders.length === 1 ? leaders[0] : null;
    c.caught = c.accused === c.cyclist;
    m.phase = 'guess';
    setClock(m, now);
    note(m, 'counted', { accused: c.accused, caught: c.caught, tally });
    if (!online(m, c.cyclist)) makeGuess(m, c.cyclist, '', now);
  }

  /* ── The cyclist's guess, and the judging of it ─────────────────────── */

  function makeGuess(m, id, text, now) {
    const c = m.cur;
    if (m.phase !== 'guess' || id !== c.cyclist) return false;
    c.guess = upTo(String(text || '').replace(/\s+/g, ' ').trim(), 40);
    if (!c.guess) { c.right = false; finish(m); return true; }
    if (guessMatches(c.guess, c.word, c.alts)) { c.right = true; c.exact = true; finish(m); return true; }
    m.phase = 'judge';
    c.judges = {};
    setClock(m, now);
    note(m, 'judge', { guess: c.guess });
    if (judgesNeeded(m).every((x) => !online(m, x))) judged(m);
    return true;
  }

  function judgesNeeded(m) {
    return m.cur ? m.cur.ids.filter((id) => id !== m.cur.cyclist) : [];
  }

  function judge(m, id, yes, now) {
    const c = m.cur;
    if (m.phase !== 'judge' || !judgesNeeded(m).includes(id)) return false;
    c.judges[id] = !!yes;
    settle(m, false, now);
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
      n: c.n, cat: c.cat, word: c.word, by: c.by, ids: c.ids.slice(), cyclist: c.cyclist, caught: c.caught, accused: c.accused,
      votes: Object.assign({}, c.votes), guess: c.guess, right: c.right, points: pts,
      strokes: c.strokes.map((s) => ({ id: s.id, pts: s.pts.slice() })),
    });
    m.own = unplayed(m);   // (the word is told now)
    m.phase = 'result';
    c.deadline = null;
    note(m, 'result', { caught: c.caught, right: c.right });
  }

  // Why no round can be dealt now: 'few' when too few players are here to
  // deal it to, 'words' when there is no word for it. Null where one can.
  // (`pick` is asked for a word and not held to it: without one, as for a
  // picker that counts its words, the game's words are taken to last.)
  function noRound(m, pick) {
    const ids = dealtTo(m);
    if (ids.length < MIN_PLAYERS) return 'few';
    if (m.settings.source === 'players') return writers(m, ids).length < OWN_WRITERS ? 'words' : null;
    return pick && !pick(() => 0, m.used) ? 'words' : null;
  }

  // What makes this round the match's last: 'rounds' when all of them are
  // played, or why no other can be dealt. Null where another can follow. It
  // is what next() will find, and so what the button that leads there is to
  // say.
  function endsBy(m, pick) {
    return m.round >= m.settings.rounds ? 'rounds' : noRound(m, pick);
  }

  // From a round's result: the next round, or the end of the match.
  function next(m, pick) {
    if (m.phase !== 'result') return { ok: false, why: 'phase' };
    if (m.round >= m.settings.rounds) return over(m);
    const r = nextRound(m, pick);
    return r.ok ? r : over(m, r.why);
  }

  // The match is over: one more win to whoever has the most points, each of
  // those who share them. `why` is for one that ends before its last round.
  function over(m, why) {
    m.phase = 'final';
    m.early = why || null;
    for (const e of standings(m)) if (e.place === 1) m.wins[e.id] = (m.wins[e.id] || 0) + 1;
    note(m, 'final', why ? { why } : {});
    return why ? { ok: true, final: true, why } : { ok: true, final: true };
  }

  // Back to the waiting room with the same players, and the wins they have.
  function toLobby(m) {
    m.phase = 'lobby';
    m.cur = null;
    m.round = 0;
    m.early = null;
    m.players = m.players.filter((p) => p.online);
    m.own = unplayed(m).filter((e) => player(m, e.by));
    m.players.forEach((p) => { p.score = 0; p.ready = false; p.late = false; });
    note(m, 'lobby', {});
  }

  // (without those who joined during the game and were never dealt in)
  function standings(m) {
    const list = m.players.filter((p) => !p.late).map((p) => ({ id: p.id, name: p.name, color: p.color, score: p.score, wins: m.wins[p.id] || 0 }));
    list.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
    let place = 0;
    list.forEach((e, k) => {
      if (k === 0 || e.score !== list[k - 1].score) place = k + 1;
      e.place = place;
    });
    return list;
  }

  /* ── Awards ──────────────────────────────────────────────────────────── */

  // What stood out in the rounds played, for the match's end, as
  // {key, ids, n}: `ids` has whoever leads (those who share the lead, three
  // at the most and never more than half of the players: what everyone does
  // stands out in no one), and n how much. The first MOST of them:
  //   eye      voted for the cyclist, n times
  //   sly      was out cycling and got away, n times
  //   word     was out cycling and got the word, n times
  //   suspect  had n votes while knowing the word (two at least)
  //   pencil   drew n per cent of all that was drawn
  const MOST = 4;
  function awards(m) {
    const ids = m.players.filter((p) => !p.late).map((p) => p.id);
    const none = () => Object.fromEntries(ids.map((id) => [id, 0]));
    const n = { eye: none(), sly: none(), word: none(), suspect: none(), pencil: none() };
    const add = (key, id, by) => { if (id in n[key]) n[key][id] += by; };
    let drawn = 0;
    for (const h of m.history) {
      for (const [id, target] of Object.entries(h.votes)) {
        if (target !== h.cyclist) add('suspect', target, 1);
        else if (id !== h.cyclist) add('eye', id, 1);
      }
      if (!h.caught) add('sly', h.cyclist, 1);
      if (h.right) add('word', h.cyclist, 1);
      for (const s of h.strokes) {
        const d = strokeInk(s.pts);
        add('pencil', s.id, d);
        drawn += d;
      }
    }
    const least = { eye: 1, sly: 1, word: 1, suspect: 2, pencil: 1 };
    const out = [];
    for (const key of Object.keys(n)) {
      const top = Math.max(0, ...Object.values(n[key]));
      const lead = ids.filter((id) => n[key][id] === top);
      if (top < least[key] || lead.length > 3 || lead.length * 2 > ids.length) continue;
      out.push({ key, ids: lead, n: key === 'pencil' ? Math.round((top / drawn) * 100) : top });
    }
    return out.slice(0, MOST);
  }

  /* ── A match written down, and read back ─────────────────────────────── */

  // The match as plain data, for JSON: all of it but the random numbers,
  // which start afresh when it is read back, and with the time left of a
  // turn for the time it ends.
  function pack(m, now) {
    const c = m.cur;
    return {
      v: PACK,
      settings: m.settings,
      players: m.players,
      phase: m.phase,
      round: m.round,
      deals: m.deals,
      cur: c && Object.assign({}, c, { deadline: undefined, left: c.deadline == null ? null : Math.max(0, c.deadline - now) }),
      history: m.history,
      early: m.early,
      used: m.used,
      own: m.own,
      ownSeq: m.ownSeq,
      wins: m.wins,
    };
  }

  // The match that `o` was packed from, or null when `o` is not one that
  // can be played on from: what a browser kept may be from another version
  // of the page, cut short, or not a match at all. `seed` starts its random
  // numbers. A stroke that was being drawn is done (and with one line a
  // turn taken back, as when a phone loses contact in the middle of it).
  // What an earlier version did not write down (think, wins, out, early) may
  // be missing.
  function unpack(o, seed, now) {
    try {
      const need = (ok) => { if (!ok) throw new Error('not a match'); };
      const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
      const isInt = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
      const isNum = (v, a, b) => typeof v === 'number' && v >= a && v <= b;
      const isText = (v, max) => typeof v === 'string' && v.length <= max;
      const isFlag = (v) => typeof v === 'boolean';
      const orNull = (v, f) => v === null || f(v);
      need(isObj(o) && o.v === PACK && PHASES.includes(o.phase));

      const s = o.settings;
      need(isObj(s) && isInt(s.rounds, 1, 99) && isInt(s.turns, 1, 9) && (s.ink === 'line' || Object.keys(INK).includes(s.ink)));
      need(isInt(s.timer, 0, 3600) && ['game', 'players'].includes(s.source) && isText(s.custom, 6000));
      need(s.think === undefined || isInt(s.think, 0, 3600));
      need(orNull(s.cats, (v) => Array.isArray(v) && v.every((x) => isText(x, 40))));

      need(Array.isArray(o.players) && o.players.length > 0 && o.players.length <= MAX_PLAYERS);
      const players = o.players.map((p) => {
        need(isObj(p) && isText(p.id, 24) && p.id && isText(p.name, 20) && COLOURS.includes(p.color));
        need(isInt(p.score, 0, 9999) && isFlag(p.online) && isFlag(p.ready) && isFlag(p.late) && (p.out === undefined || isFlag(p.out)));
        return { id: p.id, name: cleanName(p.name), color: p.color, avatar: cleanStrokes(p.avatar, FACE_LINES, FACE_POINTS), score: p.score, online: p.online, out: !!p.out && !p.online, ready: p.ready, late: p.late };
      });
      const all = players.map((p) => p.id);
      need(new Set(all).size === all.length && new Set(players.map((p) => p.color)).size === all.length);

      const someOf = (list) => (v) => Array.isArray(v) && new Set(v).size === v.length && v.every((id) => list.includes(id));
      const oneOf = (list) => (v) => list.includes(v);
      // a record of ids: {id: value}
      const byIds = (v, list, f) => isObj(v) && Object.entries(v).every(([id, x]) => list.includes(id) && f(x));
      const strokes = (v, list) => {
        need(Array.isArray(v));
        return v.map((x) => {
          need(isObj(x) && list.includes(x.id) && Array.isArray(x.pts) && x.pts.length >= 2 && x.pts.length % 2 === 0);
          need(x.pts.every((n) => isInt(n, 0, SIDE)));
          return x;
        });
      };
      const count = (v) => isInt(v, 0, 99);

      need(Array.isArray(o.history) && o.history.length <= 99);
      for (const h of o.history) {
        need(isObj(h) && isInt(h.n, 1, 99) && isText(h.cat, 60) && isText(h.word, 60) && someOf(all)(h.ids));
        need(oneOf(h.ids)(h.cyclist) && isFlag(h.caught) && isFlag(h.right) && isText(h.guess, 40));
        need(orNull(h.by, (v) => isText(v, 24)) && orNull(h.accused, oneOf(h.ids)));
        need(byIds(h.votes, h.ids, oneOf(h.ids)) && byIds(h.points, h.ids, count));
        strokes(h.strokes, h.ids);
      }

      let cur = null;
      if (o.phase !== 'lobby') {
        const c = o.cur;
        need(isObj(c) && isInt(c.n, 1, 99) && isInt(c.deal, 1, 1e6) && isText(c.cat, 60) && isText(c.word, 60) && c.word);
        need(Array.isArray(c.alts) && c.alts.every((x) => isText(x, 60)) && orNull(c.by, (v) => isText(v, 24)));
        need(someOf(all)(c.ids) && c.ids.length >= MIN_PLAYERS && someOf(c.ids)(c.order) && c.order.length === c.ids.length);
        need(oneOf(c.ids)(c.cyclist) && orNull(c.who, oneOf(c.ids)) && isInt(c.turns, 1, 99) && isInt(c.turn, -1, c.turns));
        need(o.phase !== 'draw' || c.who === c.order[c.turn % c.order.length]);
        need(isNum(c.inkFull, 1, 1e6) && isNum(c.ink, 0, c.inkFull) && isFlag(c.line) && isFlag(c.drawing));
        need(strokes(c.strokes, c.ids).every((x) => isInt(x.turn, 0, c.turns)));
        need(byIds(c.seen, c.ids, isFlag) && byIds(c.votes, c.ids, oneOf(c.ids)) && byIds(c.judges, c.ids, isFlag));
        need([1, 2].includes(c.ballot) && orNull(c.among, someOf(c.ids)) && (c.ballot === 1 || c.among));
        need(orNull(c.tally, (v) => byIds(v, c.ids, count)) && orNull(c.accused, oneOf(c.ids)) && orNull(c.caught, isFlag));
        need(c.firstTally === undefined || byIds(c.firstTally, c.ids, count));
        need(orNull(c.guess, (v) => isText(v, 40)) && orNull(c.right, isFlag) && orNull(c.points, (v) => byIds(v, c.ids, count)));
        need(!['result', 'final'].includes(o.phase) || (c.points && c.tally));
        need(!['guess', 'judge'].includes(o.phase) || c.tally);
        need(orNull(c.left, (v) => isNum(v, 0, 3600000)));
        cur = Object.assign({}, c, { deadline: c.left == null ? null : now + c.left });
        delete cur.left;
        if (cur.drawing) {
          cur.drawing = false;
          if (cur.line) {
            cur.strokes = cur.strokes.filter((x) => x.turn !== cur.turn);
            cur.ink = cur.inkFull;
          }
        }
      }

      need(Array.isArray(o.used) && o.used.every((x) => isText(x, 60)) && isInt(o.ownSeq, 0, 1e6));
      need(Array.isArray(o.own) && o.own.every((e) => isObj(e) && isInt(e.k, 1, 1e6) && oneOf(all)(e.by) && isText(e.cat, OWN_LEN) && isText(e.word, OWN_LEN)));
      need(isInt(o.round, 0, 99) && isInt(o.deals, 0, 1e6));
      need(o.early === undefined || orNull(o.early, (v) => ['few', 'words'].includes(v)));
      // (of those who have left the waiting room too: they may be back)
      const wins = o.wins === undefined ? {} : o.wins;
      need(isObj(wins) && Object.entries(wins).every(([id, n]) => isText(id, 24) && isInt(n, 0, 9999)));

      return Object.assign(createMatch({ seed, settings: s }), {
        players, phase: o.phase, round: o.round, deals: o.deals, cur, history: o.history, early: o.early || null,
        used: o.used, own: o.own, ownSeq: o.ownSeq, wins,
      });
    } catch (e) {
      return null;
    }
  }

  /* ── Views ───────────────────────────────────────────────────────────── */

  // What everyone may see: never the word or the cyclist before the result,
  // nor who wrote the word. Of the settings, what a phone shows: not the
  // host's own list of words. `pick`: the picker of words, as for endsBy.
  function publicView(m, now, pick) {
    const c = m.cur;
    const s = m.settings;
    // (how many words each has waiting is said in the waiting room only: in a
    // round, one less would tell who wrote its word, and so is not cycling)
    const waiting = {};
    if (m.phase === 'lobby') for (const e of m.own) waiting[e.by] = (waiting[e.by] || 0) + 1;
    const v = {
      phase: m.phase,
      round: m.round,
      rounds: s.rounds,
      settings: { rounds: s.rounds, turns: s.turns, ink: s.ink, timer: s.timer, think: s.think, source: s.source },
      players: m.players.map((p) => ({ id: p.id, name: p.name, color: p.color, score: p.score, online: p.online, out: p.out, ready: p.ready, late: p.late, words: waiting[p.id] || 0, wins: m.wins[p.id] || 0 })),
    };
    if (!c || m.phase === 'lobby') return v;
    v.cat = c.cat;
    v.deal = c.deal;
    v.ids = c.ids.slice();
    v.order = c.order.slice();
    v.turn = c.turn;
    v.turns = c.turns;
    v.who = c.who;
    v.next = upNext(m);
    v.ink = c.ink;      // (not rounded: a phone back in the middle of its turn goes on from it)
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
      v.by = c.by;
    }
    if (m.phase === 'result') {
      v.ends = endsBy(m, pick);   // what makes this round the last, if it is
      v.more = !v.ends;
    }
    if (m.phase === 'final') {
      v.early = m.early;
      v.standings = standings(m);
      v.awards = awards(m);
    }
    return v;
  }

  // What one phone sees: the public view, plus its own card.
  function phoneView(m, id, now, pick) {
    const v = publicView(m, now, pick);
    v.you = id;
    v.mine = wordsOf(m, id);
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
    SIDE, INK, DOT, LINE, TAP, MIN_PLAYERS, MAX_PLAYERS, COLOURS, DEFAULTS, MAX_OWN, OWN_LEN, OWN_WRITERS, FACE_LINES, FACE_POINTS,
    rng, shuffle, fold, wordKey, guessMatches,
    createMatch, player, join, profile, leave, canStart, start, nextRound, redeal, seen, settle, upNext,
    addWord, takeWord, wordsOf, writers, ownRounds, minutes, noRound, endsBy,
    strokeBegin, strokeMore, strokeEnd, cutLine, undo, endTurn, tick, strokeInk, inkLeft,
    vote, candidates, makeGuess, judge, next, toLobby, standings, awards, pack, unpack,
    publicView, phoneView, strokesOf, cleanStrokes,
  };
})();

if (typeof module !== 'undefined') module.exports = CY_GAME;
