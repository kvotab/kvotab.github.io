/* ==========================================================================
   SUDOKU - WHAT A FAMILY SHARES

   What somebody has done in sudoku.html (SU_RECORD says what the page
   keeps) is the same on all devices where that person is the one who plays.
   This file says what of it goes to the other devices, and what becomes of
   it there; how that is done - when, by which way, locked how - is the
   family link's (family/README.md). One box for each person:

     { settings, training, asked, mine,
       done: { games: { id: game }, solved, times, stats, daily, dailyLate,
               history: { when and which: entry } } }

   A setting that is as it was from the start is left out, and so are a game
   that was only looked at and whatever is 0 or empty. What stays on the
   device: the settings that go with its screen (SU_RECORD.SCREEN), which
   game is on the board, a puzzle that is being typed in, what the page has
   shown once and is not to show again, and each game's list of moves for Undo
   and of when its digits came, for as long as its board is the one they led to.

   A game solved changes nearly all there is in `done` at once: it leaves the
   games, and is in the history, the statistics and the days. So `done` is
   put together as one, with the history as the measure: an attempt that is
   in it is solved, is counted once, and is not among the games. What both
   devices had when they last met is known; when they never have, what they
   have in common is what the history of both says, and of the rest, that it
   does not tell of, the smaller of the two.
   ========================================================================== */

const SU_FAMILY = (() => {
  'use strict';

  const node = typeof SU_RECORD === 'undefined';
  const C = node ? require('./sudoku-core.js') : SU_CORE;
  const R = node ? require('./sudoku-record.js') : SU_RECORD;
  const M = node ? require('../../family/js/family-merge.js') : FAM_MERGE;
  const SYNC = node ? require('../../family/js/family-sync.js') : FAM_SYNC;

  const { isObject, same } = M;
  const { least, sum } = SYNC.RULES;
  const at = (o, k) => (isObject(o) && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);
  const obj = (x) => (isObject(x) ? x : {});
  const num = (x) => (Number.isFinite(x) && x > 0 ? Math.round(x) : 0);
  // An object without what is 0 or empty in it, and nothing for one with
  // nothing left; a table with what `f` makes of each of its things.
  const slim = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v));
  const some = (o) => (Object.keys(slim(o)).length ? slim(o) : null);
  const each = (o, f) => slim(Object.fromEntries(Object.entries(o).map(([k, v]) => [k, f(v, k)])));

  // ── What goes out, and what comes in ──────────────────────────────────────

  const FIELDS = ['kind', 'level', 'n', 'date', 'tier', 'tech', 'score', 'title', 'givens', 'values', 'mistakes', 'hints', 'checks', 'revealed', 'started', 'beat', 'at'];
  const written = (s) => (/[1-9a-z]/.test(s) ? s : '');       // 81 noughts say nothing
  const marked = (b) => ({ notes: written(b.notes), colours: written(b.colours), marks: written(b.marks) });
  const gameOut = (g) => slim(Object.assign(Object.fromEntries(FIELDS.map((k) => [k, g[k]])), marked(g), {
    elapsed: num(g.elapsed), save: g.save && slim(Object.assign({ values: g.save.values }, marked(g.save))),
  }));
  const statsOut = (s) => some({ solved: num(s.solved), time: num(s.time), best: num(s.best), clean: num(s.clean) });
  // An entry's name, by which two devices know that they have the same one.
  const nameOf = (e) => `${e.at} ${R.puzzleOf(e)}`;

  function out(store) {
    const s = R.sound(store);
    return {
      settings: Object.fromEntries(Object.entries(s.settings).filter(([k, v]) => !R.SCREEN.includes(k) && v !== R.DEFAULTS[k])),
      training: each(s.training, some),
      asked: s.asked,
      mine: each(s.mine, slim),
      done: {
        games: each(s.games, (g) => !g.done && R.begun(g) && gameOut(g)),
        solved: each(s.solved, (bits) => R.packSolved(R.unpackSolved(bits))),
        times: s.times, stats: each(s.stats, statsOut), daily: s.daily, dailyLate: s.dailyLate,
        history: Object.fromEntries(s.history.map((e) => [nameOf(e), slim(e)])),
      },
    };
  }

  // A store with a box's things in it. A game that nobody has done anything
  // in is only here, and stays. Of the others there are as many as there is
  // room for, those played last: the same ones on every device. The rest
  // are in the box still, and come when there is room.
  function into(box, store) {
    const here = R.sound(store), done = obj(at(box, 'done'));
    const history = inOrder(Object.values(obj(done.history)).map(R.okEntry).filter(Boolean));
    const next = R.sound(Object.assign({}, done, {
      settings: Object.assign({}, obj(at(box, 'settings')), Object.fromEntries(R.SCREEN.map((k) => [k, here.settings[k]]))),
      training: at(box, 'training'), asked: at(box, 'asked'), mine: at(box, 'mine'), seen: here.seen, times: lastTimes(done.times, history),
      // an entry from a day that is not here yet (a clock has been wrong) is not to be the last one for ever
      history: history.filter((e) => !R.when(e.at)).concat(history.filter((e) => R.when(e.at))),
      draft: here.draft, savedAt: here.savedAt, mark: '',
    }));
    const games = Object.values(next.games).filter((g) => !g.done && R.begun(g)).sort((a, b) => b.at - a.at || (a.id < b.id ? -1 : 1)).slice(0, R.GAMES_MAX);
    next.games = {};
    for (const g of Object.values(here.games)) if (!g.done && !R.begun(g)) next.games[g.id] = g;
    for (const g of games) {
      const board = R.boardOf(g), own = Object.values(here.games).find((o) => R.sameName(o.id, g.id) && R.boardOf(o) === board);
      g.undo = own ? own.undo : [];
      g.pace = own ? own.pace : [];
      next.games[g.id] = g;
    }
    next.current = next.games[here.current] ? here.current : null;
    return next;
  }

  // Each entry once, the newest last, and no more than the page keeps: the
  // same ones on every device.
  function inOrder(entries) {
    const all = new Map(entries.map((e) => [nameOf(e), e]));
    return [...all].sort(([a, x], [b, y]) => x.at - y.at || (a < b ? -1 : 1)).slice(-R.HISTORY_MAX).map(([, e]) => e);
  }
  // The times that the library's puzzles were last solved in; which time was
  // the last, the history says for as far back as it goes. The oldest come
  // first: of those the page lets go when there are too many.
  function lastTimes(times, history) {
    const last = new Map(history.filter((e) => e.n).map((e) => [R.puzzleOf(e), e])), when = (k) => (last.has(k) ? last.get(k).at : 0);
    return Object.fromEntries(Object.entries(obj(times)).sort(([a], [b]) => when(a) - when(b) || (a < b ? -1 : 1)).slice(-R.TIMES_MAX)
      .map(([k, secs]) => [k, last.has(k) ? last.get(k).secs : secs]));
  }

  // ── Two who have both done something ──────────────────────────────────────

  // Things with names: from the one who has changed it, and what both()
  // makes of it where both have. undefined: it is not there.
  function table([mine, theirs, base], both) {
    return Object.fromEntries([...new Set([...Object.keys(theirs), ...Object.keys(mine)])].map((k) => {
      const [m, t, b] = [mine, theirs, base].map((x) => at(x, k));
      return [k, same(m, b) ? t : same(t, b) ? m : both(m, t, b, k)];
    }).filter(([, v]) => v !== undefined));
  }
  // A rule that is asked also when both have come to the same: two who have
  // solved three more each have solved six more.
  const counting = (rule) => Object.assign((mine, theirs, base, how) => (!isObject(theirs) ? mine : !isObject(mine) ? theirs : rule(mine, theirs, base, how)), { counts: true });

  // An earlier day that is brought back brings what has gone since then: what
  // is here now, `mine`, stays as it is.
  const back = (how) => !how.met && how.prefer === 'mine';

  // Setting by setting. One that is not there is as it was from the start, and
  // may have been put back to that since the earlier day.
  const settings = (mine, theirs, base, how) => (back(how) ? mine : M.three(base, mine, theirs, null, how));

  // How many hints have been asked for of each technique: more with a hint,
  // and fewer again with practice.
  const asked = counting((mine, theirs, base, how) => (back(how) ? mine : each(Object.assign({}, theirs, mine), (_, k) => {
    const [m, t, b] = [mine, theirs, base].map((x) => num(at(x, k)));
    return how.met ? Math.max(0, m + t - b) : Math.max(m, t);
  })));

  // Whether nothing goes with a board, `x`, when another one, `y`, stays: all
  // that is on it is on that one, too, and nothing is there still that has
  // been taken away on it since it stood as `b`. A note is no loss in a cell
  // that is filled in, or where it is a digit there that has ruled it out.
  const masks = (g) => (g.notes ? g.notes.split(',').map((m) => parseInt(m, 36)) : Array(81).fill(0));
  function within(x, y, b) {
    const [nx, ny, nb] = [x, y, b].map(masks), [here, there] = [x, y].map((g) => C.candidates(C.parse(g.values)));
    const held = (empty) => (d, was, now) => d === now || (d === empty && was !== now), digit = held('.'), colour = held('0');
    return (!x.save || same(x.save, y.save)) && (x.marks || '') === (y.marks || '') && [...x.values].every((d, i) =>
      digit(d, b.values[i], y.values[i]) && colour(x.colours[i] || '0', b.colours[i] || '0', y.colours[i] || '0')
      && (y.values[i] !== '.' || !((nx[i] & ~ny[i] & ~(here[i] & ~there[i])) | (nb[i] & ~nx[i] & ny[i]))));
  }

  // A board of here that the others have put beside one of theirs has another
  // name there: what has been done on it here since is done to that one. Or
  // two who play at the same time would leave a board behind them each time
  // that they hear of each other.
  function renamed([mine, theirs, base]) {
    const board = (games, id) => { const g = R.okGame(id, at(games, id)); return g ? R.boardOf(g) : ''; };
    for (const id of Object.keys(theirs)) {
      if (at(base, id) || at(mine, id)) continue;
      const was = Object.keys(base).find((k) => R.sameName(k, id) && board(base, k) === board(theirs, id) && board(theirs, k) !== board(base, k));
      if (was) [mine, base] = [mine, base].map((games) => Object.fromEntries(Object.entries(games).map(([k, g]) => [k === was ? id : k, g])));
    }
    return [mine, theirs, base];
  }

  // A game is one thing, and never put together of two boards. It is that of
  // whoever has done something in it; that its clock has run on is nothing
  // done. Where both have, it is the one with all on it that has been done on
  // the other, or else as it stands where it was gone on with last; and what
  // was counted in one attempt at the puzzle is the higher of the two. The
  // other board is kept beside it if something on it would go, as a game of its
  // own, so that two who play the same puzzle at the same time each go on with
  // theirs. When the two have not met, the one may be an old copy of the other,
  // unless it is another attempt: then only if there is a digit on it that the
  // first one has not, and never one from an earlier day that has been gone on
  // with.
  function games(both, how) {
    const beside = {};
    const list = table(renamed(both), (mine, theirs, base, id) => {
      const [m, t, b] = [mine, theirs, base].map((g) => R.okGame(id, g)), moved = (g) => !!g && !(b && R.boardOf(g) === R.boardOf(b));
      if ((mine && !m) || (theirs && !t)) return m ? mine : theirs;       // one of them is no game
      if (!m || !t) return moved(m) ? mine : moved(t) ? theirs : undefined;
      const another = m.started !== t.started, spare = (x, y) => !!b && !another && within(x, y, b);
      const first = back(how) || [Number(moved(m)) - Number(moved(t)), Number(spare(t, m)) - Number(spare(m, t)), m.at - t.at, JSON.stringify(mine) > JSON.stringify(theirs) ? 1 : -1].find(Boolean) > 0;
      const [game, g, other, o] = first ? [mine, m, theirs, t] : [theirs, t, mine, m];
      if (b ? moved(o) && !spare(o, g) : another || (!back(how) && [...o.values].some((d, i) => d !== '.' && d !== g.values[i]))) beside[R.besideId(o)] = other;
      if (another) return game;
      return Object.assign({}, game, each({ elapsed: 0, mistakes: 0, hints: 0, checks: 0 }, (_, k) => Math.max(m[k], t[k])), m.revealed || t.revealed ? { revealed: true } : null);
    });
    return Object.assign(beside, list);
  }

  // The entries of a history: the name of each, what it says, and which
  // solving of a puzzle it is.
  const entries = (history) => Object.entries(history).map(([k, e]) => ({ k, e: R.okEntry(e) })).filter(({ e }) => e).map(({ k, e }) => ({ k, e, solving: R.attemptOf(e) || k }));

  const done = counting((mine, theirs, base, how) => {
    const part = (k) => [mine, theirs, base].map((x) => obj(at(x, k)));
    // Of a game that was solved on both, the entry of the first time.
    const lines = table(part('history'), (m, t) => m || t), first = new Map();
    for (const { k, e, solving } of entries(lines).sort((a, b) => a.e.at - b.e.at || (a.k < b.k ? -1 : 1))) if (!first.has(solving)) first.set(solving, { k, e });
    const history = inOrder([...first.values()].map(({ e }) => e)), kept = new Set(history.map(nameOf));
    // A puzzle in the list is solved, whatever has been emptied: it may have been solved once more since.
    const library = history.filter((e) => e.n && R.puzzleOf(e).startsWith(`${e.level}:`)), daily = history.filter((e) => e.kind === 'daily' && e.date && e.tier);
    const days = (field, late) => daily.filter((e) => !e.late === !late).reduce((all, { date, tier, secs }) => Object.assign(all, { [date]: Object.assign({ [tier]: secs }, at(all, date)) }), table(part(field), oneDay));
    return Object.assign({}, theirs, {
      history: Object.fromEntries([...first.values()].filter(({ e }) => kept.has(nameOf(e))).map(({ k }) => [k, lines[k]])),
      games: Object.fromEntries(Object.entries(games(part('games'), how)).filter(([id, g]) => !first.has(R.attemptOf(R.okGame(id, g) || {})))),
      stats: stats(part('stats'), part('history').map(entries), history, how.met),
      solved: solved(part('solved'), library),
      times: lastTimes(Object.assign(Object.fromEntries(library.map((e) => [R.puzzleOf(e), e.secs])), table(part('times'), (m, t) => m || t)), history),
      daily: days('daily'), dailyLate: days('dailyLate', true),
    });
  });
  const oneDay = (m, t, b) => some(table([m, t, b].map(obj), least)) || undefined;

  // A puzzle that only one of them has as solved is new there; or the other
  // one has begun anew, if both had it.
  function solved([mine, theirs, base], library) {
    return each(Object.assign({}, ...library.map((e) => ({ [e.level]: '' })), theirs, mine), (_, level) => {
      const [m, t, b] = [mine, theirs, base].map((x) => R.unpackSolved(at(x, level))), bits = m.map((x, i) => (x & t[i]) | ((x | t[i]) & ~b[i]));
      for (const e of library) if (e.level === Number(level)) R.markSolved(bits, e.n);
      return R.packSolved(bits);
    });
  }

  // What the entries of a level come to.
  const tally = (list, level) => list.filter((e) => e.level === Number(level)).reduce((n, e) => ({
    solved: n.solved + 1, time: n.time + e.secs * 1000, clean: n.clean + (e.hints ? 0 : 1), best: least(n.best, e.secs * 1000),
  }), { solved: 0, time: 0, clean: 0, best: 0 });
  // How many were solved, in what time and how many without a hint: what the
  // two have together, less what both had already and less what both have
  // solved since. When they have not met, what both had is not known: of
  // that which the lists do not tell of, they have the smaller in common.
  // Where one of them has begun anew (there are fewer than there were, or
  // entries are gone though there is room for them), the list that comes of
  // the two (`list`) tells of all there has been since.
  function stats([mine, theirs, base], lists, list, met) {
    // A list that is full has let its oldest entries go: the other one may still have them.
    const whole = (its, others) => {
      const first = Math.min(...its.map(({ e }) => e.at)), have = new Set(its.map(({ solving }) => solving));
      return its.length < R.HISTORY_MAX ? its : its.concat(others.filter(({ e, solving }) => e.at < first && !have.has(solving)));
    };
    const b = lists[2], [m, t] = met ? lists : [whole(lists[0], lists[1]), whole(lists[1], lists[0])];
    const total = (x) => Object.values(x).reduce((n, s) => n + num(at(s, 'solved')), 0);
    // (of a game solved on two devices the one entry may have taken the other's place)
    const anew = (x, its) => { const left = new Set(its.map(({ solving }) => solving)); return total(x) < total(base) || (its.length < R.HISTORY_MAX && b.some(({ solving }) => !left.has(solving))); };
    const old = new Set(b.map(({ k }) => k)), here = new Map(m.filter((x) => !old.has(x.k)).map((x) => [x.solving, x.e]));
    const twice = t.filter((x) => !old.has(x.k) && here.has(x.solving)).map(({ e, solving }) => (e.at > here.get(solving).at ? e : here.get(solving)));
    const emptied = met && (anew(mine, m) || anew(theirs, t));
    return each(Object.assign({}, theirs, mine), (_, level) => {
      if (emptied) return some(tally(list, level));
      const [x, y, z] = [mine, theirs, base].map((s) => (k) => num(at(at(s, level), k)));
      const [told, toldThere, both] = [m.map(({ e }) => e), t.map(({ e }) => e), twice].map((l) => tally(l, level));
      const sums = ['solved', 'time', 'clean'].map((k) => [k, Math.max(0, x(k) + y(k) - (met ? z(k) : Math.min(x(k) - told[k], y(k) - toldThere[k])) - both[k])]);
      return some(Object.assign({}, at(theirs, level), Object.fromEntries(sums), { best: least(x('best'), y('best')) }));
    });
  }

  // ── What has been taken away ──────────────────────────────────────────────

  // How much of a box is not in the one that takes its place. What leaves by
  // itself is no loss: a board that is solved is in the history, what comes
  // off a board is a move, and a list that is full lets its oldest go. A board
  // is there still under the name it had, or under a new one that it has got
  // because somebody else plays the same puzzle.
  const PASSING = ['settings', 'asked'];
  function gone(was, now) {
    const part = (k) => [was, now].map((box) => obj(at(obj(at(box, 'done')), k))), [games, history, times] = ['games', 'history', 'times'].map(part);
    const [had, has] = games.map((all) => Object.entries(all).map(([k, g]) => ({ k, e: R.okGame(k, g) })).filter(({ e }) => e)), [lines, list] = history.map(entries);
    const own = ({ k, e }) => `${k} ${e.started}`, attempt = (x) => R.attemptOf(x.e) || own(x), solved = new Set(list.map(({ solving }) => solving));
    const boards = new Set(has.flatMap((x) => (at(games[0], x.k) ? [own(x)] : [own(x), attempt(x)])));
    // (in a list that is full: older than all that is left)
    const pushedOut = (all, most) => { const first = all.length < most ? 0 : all.reduce((n, { e }) => Math.min(n, e.at), Infinity); return ({ e }) => e.at < first; };
    const oldBoard = pushedOut(has, R.GAMES_MAX), oldLine = pushedOut(list, R.HISTORY_MAX);
    const lost = [
      ...had.filter((x) => !boards.has(own(x)) && !boards.has(attempt(x)) && !solved.has(attempt(x)) && !oldBoard(x)).map(({ k }) => games[0][k]),
      ...lines.filter((x) => !solved.has(x.solving) && !oldLine(x)).map(({ k }) => history[0][k]),
    ];
    const rest = Object.assign({}, obj(at(was, 'done')), { games: undefined, history: undefined }, Object.keys(times[1]).length < R.TIMES_MAX ? null : { times: undefined });
    return lost.reduce((n, x) => n + M.gone(x), 0) + M.gone(rest, obj(at(now, 'done'))) + M.gone(Object.assign({}, was, { done: undefined }), now, PASSING);
  }

  const RULES = { settings, 'training.*.done': sum, 'training.*.clean': sum, 'training.*.next': 'max', 'training.*.play': 'max', asked, done };

  // ── The game ──────────────────────────────────────────────────────────────

  // What family/js/family-sync.js asks for. page: { store(), stamp(mark), take(store), busy() }
  const part = (page) => ({
    rules: RULES, passing: PASSING, gone, out, into, busy: page.busy, store: page.store, stamp: page.stamp,
    mark: () => page.store().mark || '',
    take(store, mark) { store.mark = mark; page.take(store); },
    fresh: () => into(null, Object.assign({}, page.store(), { games: {} })),
  });
  // Has nobody done anything here yet?
  const untouched = (store) => same(out(store), out(null));

  // The page has started: from here on it is shared, if this browser is in a family.
  function init() {
    KVOT_FAMILY.game({ id: 'sudoku', title: 'Sudoku', lang: SU.lang, single: true, untouched: () => untouched(SU.store()), parts: [part(SU)] });
  }

  return { part, out, into, gone, untouched, RULES, init };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = SU_FAMILY;
