/* ==========================================================================
   SUDOKU - WHAT THE PAGE KEEPS

   The rules of sudoku.html's records that need no page, so that Node can
   run them (sudoku/tests/test-record.js):

     the store  what there is in it from the start;
     days       a day as 'YYYY-MM-DD' in the visitor's own time, counted
                and stepped;
     daily      which library puzzles a day's three daily puzzles are (the
                same rule for every visitor and every day), which days were
                solved on the day and which later, and the streak, which
                counts only days solved on the day;
     games      which games left half done are worth offering again, when
                two of them stand the same, and the number of the next
                puzzle of a level to play;
     history    one entry for each game solved, the newest last, what a
                time means beside the level's earlier ones, and whether a
                game has been solved already, in another tab or on another
                device;
     solved     the library's solved puzzles, a bit for each;
     mine       the puzzles somebody has brought in: read off a picture,
                typed, pasted or opened from a link;
     links      the address that opens a game's puzzle again, from its
                start or as it stands, and what an address says;
     the file   all of it as a file to keep, and read back from one, every
                field checked, so that a file from elsewhere cannot break
                the page.
   ========================================================================== */

const SU_RECORD = ((C) => {
  'use strict';

  // ── The store ─────────────────────────────────────────────────────────────

  const DEFAULTS = {
    lang: '', mistakes: 'clash', peers: true, same: true, autoNotes: true, counts: true, timer: true,
    coords: false, celebrate: true, notesStart: 'empty', hintStyle: 'steps',
    shade: false, awake: true, side: 'right', newFrom: 'order', idle: true, look: 'plain', digits: 'normal',
  };
  // The settings that are words, and the words they may be.
  const CHOICES = {
    lang: ['', 'en', 'sv'], mistakes: ['show', 'clash', 'never'], notesStart: ['empty', 'all'], hintStyle: ['steps', 'all'],
    side: ['right', 'left'], newFrom: ['order', 'any'], look: ['plain', 'paper', 'contrast'], digits: ['normal', 'large'],
  };
  // Those that go with the screen the page is on, and not with who plays.
  const SCREEN = ['lang', 'side', 'awake', 'coords', 'timer', 'counts', 'look', 'digits'];

  // A moment that has not come yet (a clock has been wrong) says nothing of
  // when a thing was done: a day's difference is let be, as two devices'
  // clocks differ.
  const when = (at, now) => (at > (now === undefined ? Date.now() : now) + 86400000 ? 0 : at || 0);

  // ── Days ──────────────────────────────────────────────────────────────────

  const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
  const pad = (n) => String(n).padStart(2, '0');
  // The day of a moment, in the visitor's own time.
  function dayKey(date) {
    const d = date instanceof Date ? date : new Date(date === undefined ? Date.now() : date);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  const isDay = (key) => typeof key === 'string' && DAY.test(key) && dayKey(new Date(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10))) === key;
  // Days since 1970-01-01, so that two days can be told apart by a number.
  const dayNumber = (key) => Math.round(Date.UTC(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10)) / 86400000);
  function addDays(key, n) {
    const d = new Date((dayNumber(key) + n) * 86400000);
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  }
  // A month as 'YYYY-MM', stepped by whole months.
  const monthOf = (key) => key.slice(0, 7);
  function addMonths(month, n) {
    const m = +month.slice(0, 4) * 12 + (+month.slice(5, 7) - 1) + n;
    return `${Math.floor(m / 12)}-${pad((m % 12) + 1)}`;
  }

  // ── The daily puzzles ─────────────────────────────────────────────────────

  // The first day the page was on the site: the archive goes back to it.
  const DAILY_FIRST = '2026-11-29';
  const TIERS = [['easy', 2], ['hard', 4], ['expert', 5]];
  const TIER_LEVEL = { easy: 2, hard: 4, expert: 5 };
  const OFFSET = { easy: 1234, hard: 4321, expert: 2468 };
  // A day's puzzle of a tier: a number in the level's part of the library,
  // stepped on by a large prime from day to day.
  function dailyRef(key, tier, count) {
    const level = TIER_LEVEL[tier];
    const c = count || 10000;
    return { level, n: ((dayNumber(key) * 7919 + OFFSET[tier]) % c + c) % c + 1 };
  }
  // Solved on its own day: finished on the day the puzzle is of.
  const onItsDay = (date, finishedAt) => dayKey(new Date(finishedAt)) === date;
  // The streak: days in a row with a daily puzzle solved on the day. It
  // runs on while its last day is today or yesterday; a day that is not
  // here yet (a clock has been wrong) does not count until it is.
  function streak(daily, today) {
    let current = 0, best = 0, run = 0, prev = null;
    const t = dayNumber(today || dayKey());
    const days = Object.keys(daily || {}).filter((k) => isDay(k) && dayNumber(k) <= t && daily[k] && Object.keys(daily[k]).length).sort();
    for (const k of days) {
      const n = dayNumber(k);
      run = prev !== null && n === prev + 1 ? run + 1 : 1;
      if (run > best) best = run;
      prev = n;
    }
    if (prev !== null && (prev === t || prev === t - 1)) current = run;
    return { current, best };
  }
  // What a day's tiers are: solved on the day ('day'), solved later
  // ('late'), or not ('').
  function dayState(daily, late, key) {
    const out = {};
    for (const [tier] of TIERS) {
      out[tier] = daily && daily[key] && daily[key][tier] ? 'day' : late && late[key] && late[key][tier] ? 'late' : '';
    }
    return out;
  }

  // ── Games left half done ──────────────────────────────────────────────────

  const GAMES_MAX = 30, TIMES_MAX = 400;
  // 81 numbers of a game as text (notes, colours), or nothing when all are 0.
  const list81 = (s) => (typeof s === 'string' && /[1-9a-z]/.test(s) ? s : '');
  // The notes that a puzzle can be given at its start (a setting).
  const startNotes = (givens) => Array.from(C.candidates(C.parse(givens) || []), (m) => m.toString(36)).join(',');
  // Whether a kept game's board has something of the player's in it: a
  // digit, a note or a colour. Told by the board alone, so that it is told
  // the same where the list of moves is not known.
  function begun(o) {
    if (!o || typeof o.givens !== 'string') return false;
    if (typeof o.values === 'string' && o.values !== o.givens) return true;
    if (typeof o.colours === 'string' && /[1-9]/.test(o.colours)) return true;
    return !!list81(o.marks) || (!!list81(o.notes) && o.notes !== startNotes(o.givens));
  }
  // Whether it is worth offering again. One opened and left at once is not;
  // nor is one whose notes are only those it was given at the start, unless
  // there is a move in it.
  const touched = (o) => begun(o) || (!!o && typeof o.givens === 'string' && !!list81(o.notes) && (!Array.isArray(o.undo) || o.undo.length > 0));
  // The games in progress, the one played last first; `except` (the game
  // on the board or offered to carry on) is left out.
  function inProgress(games, except, now) {
    return Object.values(games || {})
      .filter((o) => o && !o.done && o.id !== except && touched(o))
      .sort((a, b) => when(b.at, now) - when(a.at, now));
  }
  // How a kept game stands: all that a move changes, and which attempt it
  // is. The time and what is counted (mistakes, hints) are not in it.
  const boardOf = (o) => {
    const s = o.save || null;
    return JSON.stringify([o.values, list81(o.notes), list81(o.colours), list81(o.marks), s && [s.values, list81(s.notes), list81(s.colours), list81(s.marks)], o.started || 0]);
  };
  // Two devices may have gone on with one game at the same time: then one of
  // the boards has the game's name, and the other that with when it was last
  // played, and with a few letters made of the board: two may have been
  // played in the same moment.
  const nameOf = (id) => id.split('~')[0];
  const besideId = (o) => `${nameOf(o.id)}~${(o.at || 0).toString(36)}${[...boardOf(o)].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 46656, 1).toString(36)}`;
  const sameName = (a, b) => nameOf(a) === nameOf(b);
  // A game as it stands put among the kept ones. `at` says when something was
  // last done in it: later than it said (another device's clock may be ahead
  // of this one's), and only when the board has changed since. There are as
  // many as GAMES_MAX that something has been done in; then those that were
  // played longest ago go, but never this one.
  function keepGame(store, o, now) {
    const was = store.games[o.id];
    store.games[o.id] = Object.assign({}, o, { at: was && boardOf(was) === boardOf(o) ? was.at || 0 : Math.max(now, when(was && was.at, now) + 1) });
    const mine = Object.values(store.games).filter((g) => begun(g) && g.id !== o.id).sort((a, b) => (b.at || 0) - (a.at || 0) || (a.id < b.id ? -1 : 1));
    for (const g of mine.slice(GAMES_MAX - (begun(o) ? 1 : 0))) delete store.games[g.id];
  }

  // The number of the next puzzle of a level to play, of `count`: the first
  // from `from` on that is not taken (solved, or in progress), round the
  // end; with `random` (a function giving 0 to 1) the search starts
  // anywhere. 0 when every one is taken.
  function nextNumber(count, taken, from, random) {
    if (!(count >= 1)) return 0;
    const start = random ? Math.min(count - 1, Math.floor(random() * count)) : Math.max(0, Math.min(count, from || 1) - 1);
    for (let k = 0; k < count; k++) {
      const n = (start + k) % count + 1;
      if (!taken(n)) return n;
    }
    return 0;
  }

  // ── History ───────────────────────────────────────────────────────────────

  const HISTORY_MAX = 1000;
  // Kinds whose puzzle the library holds: a number brings it back.
  const FROM_LIBRARY = new Set(['lib', 'daily']);
  // The entry of a game solved at `at` (ms since 1970) in `secs` seconds.
  // `started` says which attempt at the puzzle it was.
  function entryOf(g, secs, at) {
    const e = { at, kind: g.kind, level: g.level || 0, secs, mistakes: g.mistakes || 0, hints: g.hints || 0 };
    if (FROM_LIBRARY.has(g.kind)) e.n = g.n;
    else e.givens = g.givensText;
    if (g.kind === 'daily') { e.date = g.date; e.tier = g.tier; if (!onItsDay(g.date, at)) e.late = 1; }
    if (g.kind === 'practice' || g.tech) e.tech = g.tech || '';
    if (g.started) e.started = g.started;
    return e;
  }
  // The puzzle of an entry or a kept game, as text; and one attempt at it, a
  // text that is the same in every tab and on every device that it is gone
  // on with, '' where it is not known when it was begun.
  const puzzleOf = (o) => (FROM_LIBRARY.has(o.kind) ? `${o.level}:${o.n}` : String(o.givens || ''));
  const attemptOf = (o) => (o.started ? `${puzzleOf(o)}@${o.started}` : '');
  // Whether a kept game has been solved: its attempt is in the history.
  function isSolved(history, o) {
    const a = attemptOf(o);
    return !!a && (history || []).some((e) => attemptOf(e) === a);
  }
  function addEntry(history, e) {
    const h = Array.isArray(history) ? history : [];
    h.push(e);
    if (h.length > HISTORY_MAX) h.splice(0, h.length - HISTORY_MAX);
    return h;
  }
  // A level's last `n` entries, the newest last.
  function levelEntries(history, level, n) {
    const out = [];
    for (let k = (history || []).length - 1; k >= 0 && out.length < (n || 20); k--) {
      const e = history[k];
      if (e && e.level === level && e.secs > 0) out.push(e);
    }
    return out.reverse();
  }
  // Their times, in seconds.
  const levelTimes = (history, level, n) => levelEntries(history, level, n).map((e) => e.secs);
  // What a time is beside the level's earlier best (both in ms): the first
  // solved at the level, a new best, or neither.
  function judgeTime(prevBest, ms) {
    if (!prevBest) return 'first';
    return ms < prevBest ? 'best' : '';
  }

  // ── Solved library puzzles ────────────────────────────────────────────────

  // A level's: a bit for each puzzle, as base64, without the empty bytes at
  // the end.
  const SOLVED_BYTES = 1250;
  function unpackSolved(text) {
    const bytes = new Uint8Array(SOLVED_BYTES);
    try { const bin = atob(typeof text === 'string' ? text : ''); for (let i = 0; i < Math.min(SOLVED_BYTES, bin.length); i++) bytes[i] = bin.charCodeAt(i); } catch (e) { /* none */ }
    return bytes;
  }
  const markSolved = (bytes, n) => { bytes[(n - 1) >> 3] |= 1 << ((n - 1) & 7); };
  function packSolved(bytes) {
    let bin = '', last = bytes.length;
    while (last > 0 && !bytes[last - 1]) last--;
    for (let i = 0; i < last; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  // ── The puzzles somebody has brought in ───────────────────────────────────

  // The library's puzzles have their numbers; one that was read off a picture,
  // typed in, pasted or opened from a link has only its clues, and they are
  // its name here. It stays until it is taken away: what has become of it, the
  // games in progress and the history tell. When there are too many, the one
  // brought in longest ago goes.
  const MINE_MAX = 300, NAME_MAX = 60;
  const BROUGHT = ['imp', 'own', 'shared'];
  const okName = (s) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, NAME_MAX) : '');
  function keepMine(store, o, now) {
    const key = cells(o.givens), was = store.mine[key];
    store.mine[key] = was || { kind: o.kind, level: o.level || 0, score: o.score || 0, at: now, name: okName(o.name) };
    const all = Object.entries(store.mine).filter(([k]) => k !== key).sort(([a, x], [b, y]) => y.at - x.at || (a < b ? -1 : 1));
    for (const [k] of all.slice(MINE_MAX - 1)) delete store.mine[k];
    return !was;
  }
  // What has become of one: { going: the game in progress, or null, secs: the
  // time it was last solved in, or 0 }.
  function mineState(store, givens, now) {
    const going = inProgress(store.games, null, now).find((g) => g.givens === givens) || null;
    const solved = (store.history || []).filter((e) => e.givens === givens);
    return { going, secs: solved.length ? solved[solved.length - 1].secs : 0 };
  }

  // ── The level that suits the player ───────────────────────────────────────

  // { level, why }. Nothing solved yet ('first'): Easy, or Beginner for who has
  // just been through the first steps. Else the level the last seven games were
  // of, the middle one of them ('same'); one up when the last three at it went
  // without a hint and with a mistake each at the most ('up'), one down when
  // each of them took four hints or more ('down').
  function suits(store) {
    const all = (store.history || []).filter((e) => e.level >= 1 && e.level <= 7).slice(-7).map((e) => e.level).sort((a, b) => a - b);
    if (!all.length) return { level: store.seen && store.seen.first ? 1 : 2, why: 'first' };
    const level = all[(all.length - 1) >> 1], last = levelEntries(store.history, level, 3);
    if (last.length === 3 && level < 7 && last.every((e) => !e.hints && (e.mistakes || 0) <= 1)) return { level: level + 1, why: 'up' };
    if (last.length === 3 && level > 1 && last.every((e) => e.hints >= 4)) return { level: level - 1, why: 'down' };
    return { level, why: 'same' };
  }

  // ── A game solved ─────────────────────────────────────────────────────────

  // A game, as it is kept, that has just been solved leaves the kept ones,
  // also where the same attempt is kept twice (another attempt at the puzzle,
  // begun elsewhere meanwhile, stays), and is counted: in its level's
  // statistics, among the solved puzzles, for its day, and in the history.
  // Gives what its time is beside the level's earlier ones, for the card that
  // says so.
  function addSolved(store, o, now) {
    const attempt = attemptOf(o);
    for (const [id, g] of Object.entries(store.games)) if (attempt ? attemptOf(g) === attempt : id === o.id) delete store.games[id];
    const ms = o.elapsed, st = store.stats[o.level] || (store.stats[o.level] = { played: 0, solved: 0, time: 0, best: 0, clean: 0 }), before = st.best;
    st.solved++;
    st.time += ms;
    if (!st.best || ms < st.best) st.best = ms;
    if (!o.hints) st.clean++;
    // whole seconds, at least one: a time of 0 would read as not solved
    const secs = Math.max(1, Math.floor(ms / 1000));       // (whole seconds, as the game's clock shows them)
    if (FROM_LIBRARY.has(o.kind) && o.n) {
      const bits = unpackSolved(store.solved[o.level]);
      markSolved(bits, o.n);
      store.solved[o.level] = packSolved(bits);
      // the latest last, also when it is solved again: the first ones go
      const key = puzzleOf(o);
      delete store.times[key];
      store.times[key] = secs;
      for (const k of Object.keys(store.times).slice(0, -TIMES_MAX)) delete store.times[k];
    }
    // a day's puzzle counts for the streak when it is solved on its day
    if (o.kind === 'daily' && isDay(o.date)) {
      const field = onItsDay(o.date, now) ? 'daily' : 'dailyLate';
      store[field][o.date] = Object.assign({}, store[field][o.date], { [o.tier]: secs });
    }
    store.history = addEntry(store.history, entryOf(Object.assign({}, o, { givensText: o.givens }), secs, now));
    return { how: judgeTime(before, ms), before, best: st.best, avg: st.time / st.solved };
  }

  // ── Links ─────────────────────────────────────────────────────────────────

  // The part of the address after the page's that opens a game's puzzle:
  // the library's number, or the 81 cells; with `beat`, a time in seconds
  // to beat goes along.
  function linkOf(g, beat) {
    const t = beat > 0 ? `&t=${Math.round(beat)}` : '';
    if (FROM_LIBRARY.has(g.kind) && g.level >= 1 && g.level <= 7 && g.n >= 1) return `#lib=${g.level}-${g.n}${t}`;
    return `#p=${String(g.givensText || '').replace(/\./g, '0')}${t}`;
  }

  // A game as it stands, in the characters an address may hold: the
  // library's number of the puzzle (level 0 to 7, number 0 when it has
  // none), the seconds played, and for each cell a clue, a digit of the
  // player's or the notes. Written bit by bit: 0 for an empty cell, 10 and
  // four bits for a clue, 110 and four for a digit, 111 and nine for notes;
  // six bits to a character, the last eight a check on the rest.
  const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const PACKED = 1;     // the version of this way of writing it
  function checkOf(bits) {
    let c = 91;
    for (const b of bits) c = ((c * 33) ^ b) % 251;
    return c;
  }
  function packPosition(p) {
    const bits = [];
    const put = (v, n) => { for (let k = n - 1; k >= 0; k--) bits.push((v >>> k) & 1); };
    put(PACKED, 4);
    put(p.level >= 1 && p.level <= 7 ? p.level : 0, 3);
    put(p.n >= 1 && p.n <= 16383 ? p.n : 0, 14);
    put(Math.max(0, Math.min(1048575, Math.round(p.secs || 0))), 20);
    for (let i = 0; i < 81; i++) {
      if (p.givens[i]) { put(2, 2); put(p.givens[i], 4); }
      else if (p.values[i]) { put(6, 3); put(p.values[i], 4); }
      else if (p.notes && p.notes[i]) { put(7, 3); put(p.notes[i], 9); }
      else put(0, 1);
    }
    put(checkOf(bits), 8);
    while (bits.length % 6) bits.push(0);
    let out = '';
    for (let k = 0; k < bits.length; k += 6) out += LETTERS[bits.slice(k, k + 6).reduce((v, b) => v * 2 + b, 0)];
    return out;
  }
  // The same read back, or null when it is not one: cut short, a letter
  // changed, or written by a later page.
  function unpackPosition(text) {
    if (typeof text !== 'string' || text.length < 20 || text.length > 200) return null;
    const bits = [];
    for (const ch of text) {
      const v = LETTERS.indexOf(ch);
      if (v < 0) return null;
      for (let k = 5; k >= 0; k--) bits.push((v >> k) & 1);
    }
    let at = 0;
    const get = (n) => { let v = 0; for (let k = 0; k < n; k++) v = v * 2 + (at < bits.length ? bits[at++] : (at++, 0)); return v; };
    if (get(4) !== PACKED) return null;
    const p = { level: get(3), n: get(14), secs: get(20), givens: new Array(81).fill(0), values: new Array(81).fill(0), notes: new Array(81).fill(0) };
    for (let i = 0; i < 81; i++) {
      if (!get(1)) continue;
      if (!get(1)) p.givens[i] = p.values[i] = get(4);
      else if (!get(1)) p.values[i] = get(4);
      else p.notes[i] = get(9);
      if (p.values[i] > 9 || (!p.values[i] && !p.notes[i])) return null;
    }
    const end = at;
    if (end + 8 > bits.length || bits.length - end - 8 > 5) return null;
    return get(8) === checkOf(bits.slice(0, end)) ? p : null;
  }

  // What the part of an address after its # names: { kind: 'lib', level, n },
  // { kind: 'p', cells } or { kind: 'g', position }, each with `beat`, a time
  // to beat in seconds, when there is one; null for anything else.
  function readLink(hash) {
    const h = String(hash || '');
    const t = /[#&]t=(\d{1,6})(?:&|$)/.exec(h);
    const beat = t ? +t[1] : 0;
    let m = /[#&]p=([0-9.]{81})(?:&|$)/.exec(h);
    if (m) return { kind: 'p', cells: m[1], beat };
    m = /[#&]lib=([1-7])-(\d{1,5})(?:&|$)/.exec(h);
    if (m && +m[2] >= 1) return { kind: 'lib', level: +m[1], n: +m[2], beat };
    m = /[#&]g=([\w-]+)(?:&|$)/.exec(h);
    if (m) return { kind: 'g', position: unpackPosition(m[1]), beat: 0 };
    // one of the page's places by its name (an app's icon has them in its menu); go: on with the last game
    m = /^#(go|daily|library|train|first|mine|import|create|stats)$/.exec(h);
    if (m) return { kind: 'place', place: m[1], beat: 0 };
    return null;
  }

  // ── The file ──────────────────────────────────────────────────────────────

  const FILE_KIND = 'kvot-sudoku-progress';
  const FILE_VERSION = 1;
  // The store's mark (see sanitise) is never in a file: it says that a store
  // has grown out of the one that was kept here last, and one that is read
  // from a file has not.
  const unmarked = (store) => { const o = Object.assign({}, store); delete o.mark; return o; };
  function packFile(store, now) {
    return JSON.stringify({ kind: FILE_KIND, version: FILE_VERSION, saved: new Date(now === undefined ? Date.now() : now).toISOString(), store: unmarked(store) }, null, 1);
  }

  const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  const num = (x) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : 0);
  const B64 = /^[A-Za-z0-9+/]*={0,2}$/;
  const CELLS = /^[0-9.]{81}$/;
  const LEVEL = /^[0-7]$/;
  // A key a file may give an object: never one that reaches its prototype, or
  // that every object has from it: looked up in a table it would be there.
  const okKey = (k) => !(k in {}) && k !== 'prototype';
  // Cells as the page writes them, a point for an empty one.
  const cells = (s) => s.replace(/0/g, '.');
  // Notes as text: 81 masks of nine bits at the most, to the base given.
  const okNotes = (s, base) => (typeof s === 'string' && s.length < 400 && /^[0-9a-z,]*$/.test(s) && s.split(',').every((m) => !(parseInt(m, base) > 511)) ? s : '');
  const okColours = (s) => (typeof s === 'string' && /^[0-6]{0,81}$/.test(s) ? s : '');

  // A game left half done, made out of anything; null when it has no puzzle.
  function okGame(id, g) {
    if (!okKey(id) || id.length > 200 || !isObj(g) || typeof g.givens !== 'string' || !CELLS.test(g.givens)) return null;
    const keep = Object.assign({}, g, { id, givens: cells(g.givens) });
    keep.values = typeof g.values === 'string' && CELLS.test(g.values) ? cells(g.values) : keep.givens;
    keep.notes = okNotes(g.notes, 36);
    keep.colours = okColours(g.colours);
    keep.marks = okMarks(g.marks);
    for (const k of ['elapsed', 'mistakes', 'hints', 'checks', 'started', 'at', 'level', 'n', 'score', 'beat']) keep[k] = num(g[k]);
    for (const k of ['kind', 'date', 'tier', 'tech', 'title']) keep[k] = typeof g[k] === 'string' ? g[k] : '';
    keep.done = !!g.done;
    keep.revealed = !!g.revealed;
    keep.undo = Array.isArray(g.undo) ? g.undo.filter(validMove).slice(-300) : [];
    keep.pace = okPace(g.pace);
    const p = g.save;
    keep.save = isObj(p) && typeof p.values === 'string' && CELLS.test(p.values)
      ? { values: cells(p.values), notes: okNotes(p.notes, 10), colours: okColours(p.colours), marks: okMarks(p.marks) } : null;
    return keep;
  }
  // When each digit was put on the board: pairs of the second and of the cell
  // times ten and the digit (0: taken away again). All of it or nothing: with
  // a pair left out it would tell of another game.
  const PACE_MAX = 1600;
  const okPace = (a) => (Array.isArray(a) && a.length % 2 === 0 && a.length <= PACE_MAX && a.every((x, k) => Number.isInteger(x) && x >= 0 && (k % 2 ? x < 810 : x < 1e7 && x >= (a[k - 2] || 0))) ? a : []);
  // A puzzle brought in, made out of anything; null when it is none.
  function okMine(key, m) {
    if (!CELLS.test(key) || key !== cells(key) || !isObj(m) || !BROUGHT.includes(m.kind)) return null;
    return { kind: m.kind, level: LEVEL.test(num(m.level)) ? num(m.level) : 0, score: num(m.score), at: num(m.at), name: okName(m.name) };
  }
  // An entry of the history, made out of anything; null when it is none.
  function okEntry(e) {
    if (!isObj(e) || !num(e.at) || !num(e.secs) || typeof e.kind !== 'string' || !e.kind) return null;
    const k = { at: num(e.at), kind: e.kind, level: LEVEL.test(typeof e.level === 'number' || typeof e.level === 'string' ? e.level : '') ? +e.level : 0, secs: num(e.secs), mistakes: num(e.mistakes), hints: num(e.hints) };
    if (num(e.n)) k.n = num(e.n);
    if (typeof e.givens === 'string' && CELLS.test(e.givens)) k.givens = cells(e.givens);
    if (isDay(e.date)) k.date = e.date;
    if (TIERS.some(([tier]) => tier === e.tier)) k.tier = e.tier;
    if (e.late) k.late = 1;
    if (typeof e.tech === 'string' && /^\w{0,40}$/.test(e.tech)) k.tech = e.tech;
    if (num(e.started)) k.started = num(e.started);
    return k;
  }

  // A store as the page keeps it, made out of anything: what has the right
  // form is kept, the rest left out. `defaults` are the page's settings:
  // a setting is kept when it is of the same type as its default, and a
  // word that it may be. `mark`, a short text at random, says for the
  // family link which store this one has grown out of (sudoku-family.js).
  function sanitise(o, defaults) {
    const src = isObj(o) ? o : {};
    const out = { settings: {}, current: null, games: {}, solved: {}, times: {}, stats: {}, daily: {}, dailyLate: {}, training: {}, asked: {}, mine: {}, seen: {}, draft: '', history: [], savedAt: num(src.savedAt) };
    const set = isObj(src.settings) ? src.settings : {};
    for (const [k, v] of Object.entries(defaults || {})) {
      if (k in set && typeof set[k] === typeof v && (!CHOICES[k] || CHOICES[k].includes(set[k]))) out.settings[k] = set[k];
    }
    if (isObj(src.games)) for (const [id, g] of Object.entries(src.games)) { const keep = okGame(id, g); if (keep) out.games[id] = keep; }
    if (typeof src.current === 'string' && out.games[src.current]) out.current = src.current;
    if (isObj(src.solved)) for (const [lv, s] of Object.entries(src.solved)) if (LEVEL.test(lv) && typeof s === 'string' && s.length <= 1668 && B64.test(s)) out.solved[lv] = s;
    if (isObj(src.times)) for (const [k, s] of Object.entries(src.times)) if (/^[0-7]:\d{1,5}$/.test(k) && num(s)) out.times[k] = num(s);
    if (isObj(src.stats)) {
      for (const [lv, s] of Object.entries(src.stats)) {
        if (!LEVEL.test(lv) || !isObj(s)) continue;
        out.stats[lv] = { played: num(s.played), solved: num(s.solved), time: num(s.time), best: num(s.best), clean: num(s.clean) };
      }
    }
    for (const field of ['daily', 'dailyLate']) {
      if (!isObj(src[field])) continue;
      for (const [day, tiers] of Object.entries(src[field])) {
        if (!isDay(day) || !isObj(tiers)) continue;
        const t = {};
        for (const [tier] of TIERS) if (num(tiers[tier])) t[tier] = num(tiers[tier]);
        if (Object.keys(t).length) out[field][day] = t;
      }
    }
    if (isObj(src.training)) {
      for (const [id, tr] of Object.entries(src.training)) {
        if (!okKey(id) || !/^\w{1,40}$/.test(id) || !isObj(tr)) continue;
        out.training[id] = { done: num(tr.done), clean: num(tr.clean), next: num(tr.next), play: num(tr.play) };
      }
    }
    if (isObj(src.asked)) for (const [id, n] of Object.entries(src.asked)) if (okKey(id) && /^\w{1,40}$/.test(id) && num(n)) out.asked[id] = num(n);
    if (isObj(src.mine)) for (const [key, m] of Object.entries(src.mine)) { const keep = okMine(key, m); if (keep) out.mine[key] = keep; }
    // what this device has shown already (a welcome), and is not to show again
    if (isObj(src.seen)) for (const [k, v] of Object.entries(src.seen)) if (okKey(k) && /^\w{1,20}$/.test(k) && num(v)) out.seen[k] = num(v);
    if (typeof src.draft === 'string' && CELLS.test(src.draft)) out.draft = src.draft;
    if (Array.isArray(src.history)) out.history = src.history.map(okEntry).filter(Boolean).slice(-HISTORY_MAX);
    if (typeof src.mark === 'string' && src.mark && src.mark.length <= 80) out.mark = src.mark;
    // (a store without a list of the puzzles brought in has them among its games)
    if (!isObj(src.mine)) {
      const brought = [...Object.values(out.games), ...out.history].filter((g) => BROUGHT.includes(g.kind) && g.givens);
      for (const g of brought.sort((a, b) => (a.started || a.at) - (b.started || b.at))) keepMine(out, g, g.started || g.at);
    }
    return out;
  }
  // A whole store, made out of anything, with the settings that it lacks as
  // they are from the start: of nothing, one that nobody has done anything in.
  function sound(o) {
    const out = sanitise(o, DEFAULTS);
    out.settings = Object.assign({}, DEFAULTS, out.settings);
    return out;
  }
  // The notes' colours as the page writes them: 81 numbers to base 36, or
  // nothing.
  const okMarks = (s) => (typeof s === 'string' && s.length < 700 && /^[0-9a-z,]*$/.test(s) ? s : '');
  // A move kept for undo: a list of [cell, field, before, after], each
  // value one its field can have.
  const LIMIT = { v: 10, n: 512, k: 7, m: 134217728 };
  function validMove(ch) {
    return Array.isArray(ch) && ch.length > 0 && ch.every((c) => Array.isArray(c) && c.length === 4 && Number.isInteger(c[0]) && c[0] >= 0 && c[0] < 81
      && typeof c[1] === 'string' && Object.prototype.hasOwnProperty.call(LIMIT, c[1])
      && Number.isInteger(c[2]) && Number.isInteger(c[3]) && c[2] >= 0 && c[3] >= 0 && c[2] < LIMIT[c[1]] && c[3] < LIMIT[c[1]]);
  }

  // A file read back: { store } when it is a progress file of this page,
  // { error: 'notJson' | 'notOurs' | 'newer' } when it is not.
  function readFile(text, defaults) {
    let o;
    try { o = JSON.parse(String(text)); } catch (e) { return { error: 'notJson' }; }
    if (!isObj(o) || o.kind !== FILE_KIND || !isObj(o.store)) return { error: 'notOurs' };
    if (typeof o.version === 'number' && o.version > FILE_VERSION) return { error: 'newer' };
    return { store: unmarked(sanitise(o.store, defaults)), saved: typeof o.saved === 'string' ? o.saved : '' };
  }

  // The store of a copy the browser has of it (sudoku-safe.js): like one read
  // from a file it has not grown out of the one that is kept here.
  const readCopy = (text) => unmarked(sound(JSON.parse(text)));

  return {
    DEFAULTS, CHOICES, SCREEN, when,
    dayKey, isDay, dayNumber, addDays, monthOf, addMonths,
    DAILY_FIRST, TIERS, TIER_LEVEL, dailyRef, onItsDay, streak, dayState,
    GAMES_MAX, TIMES_MAX, begun, touched, inProgress, boardOf, besideId, sameName, keepGame, nextNumber,
    HISTORY_MAX, entryOf, addEntry, puzzleOf, attemptOf, isSolved, levelEntries, levelTimes, judgeTime, suits,
    unpackSolved, markSolved, packSolved, addSolved,
    MINE_MAX, NAME_MAX, BROUGHT, okName, keepMine, mineState, PACE_MAX, okPace,
    linkOf, readLink, packPosition, unpackPosition,
    FILE_KIND, FILE_VERSION, packFile, readFile, readCopy, okGame, okEntry, sanitise, sound, validMove,
  };
})(typeof SU_CORE !== 'undefined' ? SU_CORE : require('./sudoku-core.js'));

if (typeof module !== 'undefined' && module.exports) module.exports = SU_RECORD;
