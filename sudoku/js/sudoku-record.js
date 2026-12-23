/* ==========================================================================
   SUDOKU - WHAT THE PAGE KEEPS

   The rules of sudoku.html's records that need no page, so that Node can
   run them (sudoku/tests/test-record.js):

     days       a day as 'YYYY-MM-DD' in the visitor's own time, counted
                and stepped;
     daily      which library puzzles a day's three daily puzzles are (the
                same rule for every visitor and every day), which days were
                solved on the day and which later, and the streak, which
                counts only days solved on the day;
     games      which games left half done are worth offering again, and
                the number of the next puzzle of a level to play;
     history    one entry for each game solved, the newest last, and what
                a time means beside the level's earlier ones;
     links      the address that opens a game's puzzle again, from its
                start or as it stands, and what an address says;
     the file   all of it as a file to keep, and read back from one, every
                field checked, so that a file from elsewhere cannot break
                the page.
   ========================================================================== */

const SU_RECORD = (() => {
  'use strict';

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
  // runs on while its last day is today or yesterday.
  function streak(daily, today) {
    let current = 0, best = 0, run = 0, prev = null;
    const days = Object.keys(daily || {}).filter((k) => isDay(k) && daily[k] && Object.keys(daily[k]).length).sort();
    for (const k of days) {
      const n = dayNumber(k);
      run = prev !== null && n === prev + 1 ? run + 1 : 1;
      if (run > best) best = run;
      prev = n;
    }
    const t = dayNumber(today || dayKey());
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

  // A kept game that has something of the player's in it: a digit, a note
  // or a colour. One opened and left at once is not worth offering again;
  // nor is one whose notes are only those it was given at the start (a
  // setting), which a game with no move in it tells.
  function touched(o) {
    if (!o || typeof o.givens !== 'string') return false;
    if (typeof o.values === 'string' && o.values !== o.givens) return true;
    if (typeof o.colours === 'string' && /[1-9]/.test(o.colours)) return true;
    if (Array.isArray(o.undo) && !o.undo.length) return false;
    return typeof o.notes === 'string' && /[1-9a-z]/.test(o.notes);
  }
  // The games in progress, the one played last first; `except` (the game
  // on the board or offered to carry on) is left out.
  function inProgress(games, except) {
    return Object.values(games || {})
      .filter((o) => o && !o.done && o.id !== except && touched(o))
      .sort((a, b) => (b.at || 0) - (a.at || 0));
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
  function entryOf(g, secs, at) {
    const e = { at, kind: g.kind, level: g.level || 0, secs, mistakes: g.mistakes || 0, hints: g.hints || 0 };
    if (FROM_LIBRARY.has(g.kind)) e.n = g.n;
    else e.givens = g.givensText;
    if (g.kind === 'daily') { e.date = g.date; e.tier = g.tier; if (!onItsDay(g.date, at)) e.late = 1; }
    if (g.kind === 'practice' || g.tech) e.tech = g.tech || '';
    return e;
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
    return null;
  }

  // ── The file ──────────────────────────────────────────────────────────────

  const FILE_KIND = 'kvot-sudoku-progress';
  const FILE_VERSION = 1;
  function packFile(store, now) {
    return JSON.stringify({ kind: FILE_KIND, version: FILE_VERSION, saved: new Date(now === undefined ? Date.now() : now).toISOString(), store }, null, 1);
  }

  const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  const num = (x) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : 0);
  const B64 = /^[A-Za-z0-9+/]*={0,2}$/;
  const CELLS = /^[0-9.]{81}$/;
  const LEVEL = /^[0-7]$/;
  // A key a file may give an object: never one that reaches its prototype.
  const okKey = (k) => k !== '__proto__' && k !== 'constructor' && k !== 'prototype';

  // A store as the page keeps it, made out of anything: what has the right
  // form is kept, the rest left out. `defaults` are the page's settings:
  // a setting is kept when it is of the same type as its default.
  function sanitise(o, defaults) {
    const src = isObj(o) ? o : {};
    const out = { settings: {}, current: null, games: {}, solved: {}, times: {}, stats: {}, daily: {}, dailyLate: {}, training: {}, asked: {}, draft: '', history: [], savedAt: num(src.savedAt) };
    const set = isObj(src.settings) ? src.settings : {};
    for (const [k, v] of Object.entries(defaults || {})) {
      if (k in set && typeof set[k] === typeof v) out.settings[k] = set[k];
    }
    if (isObj(src.games)) {
      for (const [id, g] of Object.entries(src.games)) {
        if (!okKey(id) || id.length > 200 || !isObj(g) || typeof g.givens !== 'string' || !CELLS.test(g.givens)) continue;
        const keep = Object.assign({}, g, { id });
        if (typeof keep.values !== 'string' || !CELLS.test(keep.values)) keep.values = g.givens;
        if (typeof keep.notes !== 'string' || !/^[0-9a-z,]*$/.test(keep.notes)) keep.notes = '';
        if (typeof keep.colours !== 'string' || !/^[0-6]*$/.test(keep.colours)) keep.colours = '';
        keep.marks = okMarks(g.marks);
        for (const k of ['elapsed', 'mistakes', 'hints', 'checks', 'started', 'at', 'level', 'n', 'score', 'beat']) keep[k] = num(g[k]);
        for (const k of ['kind', 'date', 'tier', 'tech', 'title']) keep[k] = typeof g[k] === 'string' ? g[k] : '';
        keep.done = !!g.done;
        keep.revealed = !!g.revealed;
        keep.undo = Array.isArray(g.undo) ? g.undo.filter(validMove).slice(-300) : [];
        keep.save = isObj(g.save) && typeof g.save.values === 'string' && CELLS.test(g.save.values) && typeof g.save.notes === 'string' && typeof g.save.colours === 'string' ? { values: g.save.values, notes: g.save.notes, colours: g.save.colours, marks: okMarks(g.save.marks) } : null;
        out.games[id] = keep;
      }
    }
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
    if (typeof src.draft === 'string' && CELLS.test(src.draft)) out.draft = src.draft;
    if (Array.isArray(src.history)) {
      for (const e of src.history.slice(-HISTORY_MAX)) {
        if (!isObj(e) || !num(e.at) || !num(e.secs) || typeof e.kind !== 'string') continue;
        const k = { at: num(e.at), kind: e.kind, level: LEVEL.test(String(e.level)) ? +e.level : 0, secs: num(e.secs), mistakes: num(e.mistakes), hints: num(e.hints) };
        if (num(e.n)) k.n = num(e.n);
        if (typeof e.givens === 'string' && CELLS.test(e.givens)) k.givens = e.givens;
        if (isDay(e.date)) k.date = e.date;
        if (TIER_LEVEL[e.tier]) k.tier = e.tier;
        if (e.late) k.late = 1;
        if (typeof e.tech === 'string' && /^\w{0,40}$/.test(e.tech)) k.tech = e.tech;
        out.history.push(k);
      }
    }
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
    return { store: sanitise(o.store, defaults), saved: typeof o.saved === 'string' ? o.saved : '' };
  }

  return {
    dayKey, isDay, dayNumber, addDays, monthOf, addMonths,
    DAILY_FIRST, TIERS, TIER_LEVEL, dailyRef, onItsDay, streak, dayState,
    touched, inProgress, nextNumber,
    HISTORY_MAX, entryOf, addEntry, levelEntries, levelTimes, judgeTime,
    linkOf, readLink, packPosition, unpackPosition,
    FILE_KIND, FILE_VERSION, packFile, readFile, sanitise, validMove,
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = SU_RECORD;
