/* ==========================================================================
   TANGENT - WHAT IS KEPT ABOUT THE PLAYERS

   Names, the players of the last match, a match that is not finished, and
   what each player did in one, apart from the page, so that it can be run
   in Node (tangent/tests):

     cleanName      a name as it is kept: one line, at most twelve letters
     remember       the names used before with one more, the newest first
     cleanNames     that list as read back from the browser's storage
     packRoster     the players of a match, to be kept for the next visit
     cleanRoster    those players as read back
     packMatch      a match as a round of it begins, to be gone on with if
                    the page is left in the middle of it
     cleanMatch     that match as read back, or null
     newStats, note what each player did, gathered from the match's events
     done           what to say about a player, or a team, when it is over
     titles         what a few of them did more of than anyone else

   What is read back is never trusted: it may be cut short, changed by hand
   or kept by another version of the page, and a player who makes no sense
   is left out rather than let in.
   ========================================================================== */

const TG_BOOK = (() => {
  'use strict';

  const NAME_LENGTH = 12;      // letters in a name
  const NAMES_KEPT = 12;       // names remembered

  /* ── Names ───────────────────────────────────────────────────────────── */

  /* A text's letters as a reader counts them (an accent put on afterwards or
     an emoji of several parts is one), where the browser can tell. */
  function letters(s) {
    try {
      if (typeof Intl === 'object' && Intl.Segmenter) return Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s), q => q.segment);
    } catch (e) { /* by code points, then */ }
    return Array.from(s);
  }

  // line breaks and other control characters, marks that turn the reading
  // direction, and blanks that cannot be seen (not U+200D, which joins emoji)
  const UNSEEN = /[\u0000-\u001f\u007f-\u009f\u200b\u200c\u200e\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g;

  function cleanName(s) {
    if (typeof s !== 'string') return '';
    const q = s.slice(0, 400).replace(UNSEEN, ' ').replace(/\s+/g, ' ').trim();
    return letters(q).slice(0, NAME_LENGTH).join('').trim();
  }

  const same = (a, b) => a.toLowerCase() === b.toLowerCase();

  /* The names used before, { n: name, c: colour }, with this one first and
     only once, however it is written. */
  function remember(names, name, colour) {
    const n = cleanName(name);
    if (!n) return names;
    return [{ n, c: colour }].concat(names.filter(q => !same(q.n, n))).slice(0, NAMES_KEPT);
  }

  const whole = (x, lo, hi) => (Number.isInteger(x) && x >= lo && x <= hi);

  function cleanNames(raw, colours) {
    let out = [];
    if (!Array.isArray(raw)) return out;
    for (const q of raw.slice(0, 4 * NAMES_KEPT).reverse()) {
      if (q && typeof q === 'object') out = remember(out, q.n, whole(q.c, 0, colours - 1) ? q.c : 0);
    }
    return out;
  }

  /* ── The players of the last match ───────────────────────────────────── */

  const text = (s) => (typeof s === 'string' ? s.slice(0, 40) : '');

  /* A key, a mouse button or a gamepad button as the page keeps it, from
     what it is: { control, info }, or null when it is none, of whatever
     kind it says it is. The control's name is made again rather than read,
     so it always fits the info. */
  function cleanControl(kind, info) {
    const o = info && typeof info === 'object' ? info : {};
    if (kind === 'key') {
      const code = text(o.code), key = text(o.key);
      return code || key ? { control: 'k:' + (code || key), info: { code, key } } : null;
    }
    if (kind === 'mouse') return whole(o.button, 0, 30) ? { control: 'm:' + o.button, info: { button: o.button } } : null;
    if (kind === 'pad') return whole(o.pad, 1, 16) && whole(o.button, 0, 60) ? { control: 'p:' + (o.pad - 1) + ':' + o.button, info: { pad: o.pad, button: o.button } } : null;
    return null;
  }

  function packRoster(players) {
    return players.map(p => {
      const o = { kind: p.kind, name: p.name || '', colour: p.colour, team: p.team };
      if (p.kind === 'bot') o.level = p.level;
      if (p.kind === 'touch') o.seat = { edge: p.seat.edge, f: Math.round(p.seat.f * 10000) / 10000 };
      if (p.kind !== 'bot' && p.kind !== 'touch') o.info = p.info;
      if (p.control2) { o.kind2 = p.kind2; o.info2 = p.info2; }
      if (p.shield) o.shield = true;
      if (p.aim) o.aim = true;
      return o;
    });
  }

  /* The players read back: at most `max` of them, on a touch screen only
     where `touch` says there is one, each colour and each button once. */
  function cleanRoster(raw, how) {
    const out = [], colours = new Set(), controls = new Set();
    if (!Array.isArray(raw)) return out;
    for (const q of raw.slice(0, 40)) {
      if (out.length >= how.max) break;
      if (!q || typeof q !== 'object') continue;
      const p = {
        kind: q.kind, control: null, info: {}, seat: null, control2: null, kind2: null, info2: null,
        name: q.kind === 'bot' ? '' : cleanName(q.name), level: how.levels.includes(q.level) ? q.level : 'normal',
        team: q.team === 1 ? 1 : 0, shield: q.shield === true, aim: q.aim === true && q.kind !== 'bot', colour: -1,
      };
      if (q.kind === 'touch') {
        const s = q.seat;
        if (!how.touch || !s || !whole(s.edge, 0, 3) || typeof s.f !== 'number' || !(s.f >= 0 && s.f <= 1)) continue;
        p.seat = { edge: s.edge, f: s.f };
      } else if (q.kind !== 'bot') {
        const a = cleanControl(q.kind, q.info);
        if (!a || controls.has(a.control)) continue;
        controls.add(a.control);
        p.control = a.control; p.info = a.info;
        const b = ['key', 'mouse', 'pad'].includes(q.kind2) ? cleanControl(q.kind2, q.info2) : null;
        if (b && !controls.has(b.control)) {
          controls.add(b.control);
          p.control2 = b.control; p.kind2 = q.kind2; p.info2 = b.info;
        }
      }
      p.colour = whole(q.colour, 0, how.colours - 1) && !colours.has(q.colour) ? q.colour : -1;
      if (p.colour >= 0) colours.add(p.colour);
      out.push(p);
    }
    // whoever had no colour, or one that was taken: the first free one
    for (const p of out) {
      for (let k = 0; p.colour < 0 && k < how.colours; k++) if (!colours.has(k)) { p.colour = k; colours.add(k); }
      if (p.colour < 0) p.colour = 0;
    }
    return out;
  }

  /* ── A match that is not finished ────────────────────────────────────── */

  const MATCH_HOURS = 12;      // a match put aside is offered for so long
  const EVENTS_KEPT = 400;     // rounds (or goals) read back at the most

  /* Match m (see tangent-game.js) as the round now beginning finds it:
     who plays, how it is set up, the points, and what each has done so far.
     `set`: what the engine does not know of, the game's speed. */
  function packMatch(m, st, players, set, now) {
    const list = packRoster(players);
    players.forEach((p, i) => { if (p.wins) list[i].wins = p.wins; if (p.away) list[i].away = true; });
    return {
      v: 1, at: now, game: m.game, mode: m.mode, bag: m.bag.slice(), mixed: m.mixed.slice(), round: m.round,
      target: m.target, balls: m.ballCount, teams: m.teamsOn, extras: m.extrasOn,
      speed: set.speed, spin: m.spin, buttons: m.buttons, hold: m.hold,
      players: list, scores: m.players.map(p => p.score), teamScores: m.teams.map(q => q.score),
      stats: { who: st.who.map(w => Object.assign({}, w)), floor: Array.from(st.floor), circle: Array.from(st.circle), rounds: st.rounds.map(r => Object.assign({}, r)) },
    };
  }

  const number = (x, hi) => (typeof x === 'number' && x > 0 && x < hi ? x : 0);

  function cleanStats(raw, n, modes) {
    const o = raw && typeof raw === 'object' ? raw : {}, st = newStats(n);
    if (Array.isArray(o.who)) st.who.forEach((w, i) => {
      const q = o.who[i];
      if (q && typeof q === 'object') for (const k of Object.keys(w)) w[k] = number(q[k], 1e6);
    });
    for (const k of ['floor', 'circle']) if (Array.isArray(o[k])) st[k] = o[k].slice(0, n).map(v => number(v, 1e6));
    if (Array.isArray(o.rounds)) {
      for (const r of o.rounds.slice(-EVENTS_KEPT)) if (r && modes.includes(r.mode) && whole(r.unit, -1, n - 1)) st.rounds.push({ mode: r.mode, unit: r.unit });
    }
    return st;
  }

  /* The match read back, all of it or null: one that is too old, that has
     come no further than its first round, that is won already, or whose
     players are not all of them there any more (a finger's player on a
     screen that is not touched) is no match to go on with. `how` as in
     cleanRoster, and the games there are, the points and the speeds. */
  function cleanMatch(raw, how, now) {
    const o = raw && typeof raw === 'object' ? raw : null;
    if (!o || o.v !== 1 || typeof o.at !== 'number' || !(now - o.at < MATCH_HOURS * 3600e3) || o.at - now > 3600e3) return null;
    if (!how.modes.includes(o.game) || !how.modes.includes(o.mode) || !how.targets.includes(o.target) || !how.speeds.includes(o.speed)) return null;
    if (!Array.isArray(o.players) || !Array.isArray(o.scores) || !Array.isArray(o.teamScores)) return null;
    const players = cleanRoster(o.players, how), n = players.length;
    if (n < 2 || n !== o.players.length || o.scores.length !== n || o.teamScores.length !== 2 || !whole(o.round, 1, 9999)) return null;
    const points = o.scores.concat(o.teamScores);
    if (!points.every(v => whole(v, 0, o.target - 1)) || (o.round < 2 && !points.some(Boolean))) return null;
    players.forEach((p, i) => { const q = o.players[i]; p.wins = whole(q.wins, 1, 999) ? q.wins : 0; p.away = q.away === true && p.kind !== 'bot'; });
    const games = (list) => (Array.isArray(list) ? list.filter((k, i) => how.modes.includes(k) && list.indexOf(k) === i) : []);
    return {
      at: o.at, game: o.game, mode: o.mode, bag: games(o.bag), mixed: games(o.mixed), round: o.round, target: o.target,
      balls: whole(o.balls, 1, 3) ? o.balls : 1, teams: o.teams === true, extras: o.extras === true,
      speed: o.speed, spin: o.spin === -1 ? -1 : 1, buttons: o.buttons === 2 ? 2 : 1, hold: o.hold === true,
      players, scores: o.scores.slice(), teamScores: o.teamScores.slice(), stats: cleanStats(o.stats, n, how.modes),
    };
  }

  /* ── What each player did ────────────────────────────────────────────── */

  /* players: one entry a player; units: what is counted together, a player
     each or the two teams (the floor, the time in the circle); rounds: who
     took each round (or football's goals), and in which game. */
  function newStats(n) {
    const who = [];
    for (let i = 0; i < n; i++) who.push({ hits: 0, passes: 0, stars: 0, lap: 0, goals: 0, own: 0, shot: 0, lapFrom: 0, walls: 0, bumps: 0, turns: 0 });
    return { who, floor: [], circle: [], rounds: [], over: false };
  }

  /* One event of match m (see tangent-game.js), as it is read. Once a round
     is decided the ships fly on for a moment, through stars and checkpoints
     too: nothing of that counts. */
  function note(st, e, m) {
    const of = (i) => (i >= 0 ? st.who[i] : undefined);
    if (e.type === 'round') st.over = false;
    if (st.over) return;
    switch (e.type) {
      case 'round':
        for (const w of st.who) w.lapFrom = 0;
        break;
      case 'die': {
        // not the fuse's or the arena's work, and not one's own light trail
        const w = of(e.by);
        if (w && e.by !== e.i) w.hits += 1;
        break;
      }
      case 'tag': { const w = of(e.from); if (w) w.passes += 1; break; }
      case 'collect': { const w = of(e.i); if (w) w.stars += 1; break; }
      case 'wall': { const w = of(e.i); if (w) w.walls += 1; break; }
      case 'bump': for (const w of [of(e.i), of(e.j)]) if (w) w.bumps += 1; break;
      case 'launch': case 'latch': { const w = of(e.i); if (w) w.turns += 1; break; }
      case 'pop': {
        // together: a player's sphere and one of the arena's
        const w = e.a === -1 ? of(e.b) : e.b === -1 ? of(e.a) : undefined;
        if (w) w.shot += 1;
        break;
      }
      case 'gate': {
        const w = of(e.i);
        if (!w || !m.course || e.k !== m.course.points.length - 1) break;
        const lap = e.at - w.lapFrom;
        w.lapFrom = e.at;
        if (lap > 0 && (!w.lap || lap < w.lap)) w.lap = lap;
        break;
      }
      case 'goal': {
        const w = of(e.by), p = m.players[e.by];
        if (w && p) { if (p.team === e.team) w.goals += 1; else w.own += 1; }
        st.rounds.push({ mode: 'ball', unit: e.team });
        break;
      }
      case 'roundEnd': {
        st.over = true;
        if (m.mode === 'ball' || m.mode === 'coop') break;
        st.rounds.push({ mode: m.mode, unit: m.teamsOn ? m.winTeam : m.winner });
        const add = (list, f) => { for (let u = 0; u < m.tally.length; u++) list[u] = f(list[u] || 0, m.tally[u]); };
        if (m.mode === 'paint') add(st.floor, (a, v) => Math.max(a, Math.min(1, v / (m.paintCols * m.paintRows))));
        if (m.mode === 'king') add(st.circle, (a, v) => a + v);
        break;
      }
      default: break;
    }
  }

  /* What to say when match m is over, as [what, how many] pairs in order:
     of player i, or of team i when `team` is true. Nothing of a player in
     mixed, where the rounds tell more. */
  function done(st, m, i, team) {
    const out = [], w = st.who[i];
    const shared = m.teamsOn && !team;   // what a team did together is not said of each player
    switch (m.game) {
      case 'paint': if (!shared) out.push(['floor', Math.round(100 * (st.floor[i] || 0))]); break;
      case 'king': if (!shared) out.push(['circle', Math.round(st.circle[i] || 0)]); break;
      case 'ships': case 'trails': if (!team && w) out.push(['hits', w.hits]); break;
      case 'tag': if (!team && w) out.push(['passes', w.passes]); break;
      case 'collect': if (!team && w) out.push(['stars', w.stars]); break;
      case 'coop': if (!team && w) out.push(['shot', w.shot]); break;
      case 'race': if (!team && w && w.lap) out.push(['lap', Math.round(10 * w.lap) / 10]); break;
      case 'ball':
        if (team || !w) break;
        out.push(['goals', w.goals]);
        if (w.own) out.push(['own', w.own]);
        break;
      default: break;
    }
    return out;
  }

  /* ── Titles ──────────────────────────────────────────────────────────── */

  /* How the points stood after the first k rounds, for each player. */
  function standAfter(st, n, k) {
    const out = new Array(n).fill(0);
    st.rounds.slice(0, k).forEach(r => { if (r.unit >= 0 && r.unit < n) out[r.unit] += 1; });
    return out;
  }

  /* The longest run of rounds in a row that player i took. */
  function longestRun(st, i) {
    let best = 0, run = 0;
    for (const r of st.rounds) { run = r.unit === i ? run + 1 : 0; best = Math.max(best, run); }
    return best;
  }

  /* When match m is over: a title for a few of its players, for what they did
     more of than anyone else, { i, what, n }. First how the match went (only
     where each plays for themselves): the winner who was last halfway, a run
     of rounds, the one who was a single point behind. Then what is only for
     fun: walls, bumps, turns. One each at the most, three in all, and those
     for fun to the people before the computers and to the others before the
     winner. A match on one's own has none. */
  function titles(st, m) {
    const n = m.players.length, out = [], has = new Set();
    if (n < 2) return out;
    const give = (i, what, k) => { if (has.has(i) || out.length >= 3) return; has.add(i); out.push({ i, what, n: k }); };
    const champ = m.champion;
    if (!m.teamsOn && m.mode !== 'coop' && champ >= 0) {
      const half = Math.floor(st.rounds.length / 2), then = standAfter(st, n, half);
      if (half >= 2 && then.every((v, i) => i === champ || v > then[champ])) give(champ, 'comeback', 0);
      const runs = st.who.map((w, i) => longestRun(st, i)), most = Math.max(...runs);
      if (most >= 3 && runs.filter(v => v === most).length === 1) give(runs.indexOf(most), 'streak', most);
      const near = m.players.map((p, i) => i).filter(i => i !== champ && m.players[i].score === m.target - 1);
      if (near.length === 1) give(near[0], 'near', 1);
    }
    // the most of something: by a clear margin, and enough of it to be worth a word
    const first = (list, least, ahead) => {
      const order = list.map((v, i) => ({ v, i })).sort((a, b) => b.v - a.v);
      return order[0].v >= least && order[0].v >= order[1].v * ahead + 1 ? order[0].i : -1;
    };
    const walls = st.who.map(w => w.walls), bumps = st.who.map(w => w.bumps), turns = st.who.map(w => w.turns);
    // (someone who hardly pressed was not calm, but away; and no one else turned least, then)
    const calm = turns.every(v => v > 3) ? first(turns.map(v => 1e6 / v), 1, 1.35) : -1;
    const fun = [
      [first(walls, 6, 1.2), 'bouncy', walls], [first(bumps, 5, 1.2), 'bumper', bumps],
      [first(turns, 25, 1.25), 'quick', turns], [Math.max(...turns) >= 25 ? calm : -1, 'calm', turns],
    ].filter(([i]) => i >= 0);
    const rank = (i) => (m.players[i].bot ? 2 : 0) + (i === champ ? 1 : 0);
    fun.sort((a, b) => rank(a[0]) - rank(b[0]));
    for (const [i, what, list] of fun) give(i, what, list[i]);
    return out;
  }

  /* Who leads match m as it stands: a unit (a player or a team), -1 when
     two or more are level. */
  function leader(m) {
    const points = m.teamsOn ? m.teams.map(q => q.score) : m.players.map(p => p.score), most = Math.max(...points);
    return points.filter(v => v === most).length === 1 ? points.indexOf(most) : -1;
  }

  return { NAME_LENGTH, NAMES_KEPT, MATCH_HOURS, cleanName, remember, cleanNames, packRoster, cleanRoster, packMatch, cleanMatch, newStats, note, done, titles, leader };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = TG_BOOK;
