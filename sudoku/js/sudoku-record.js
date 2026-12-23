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
     games      which games left half done are worth offering again;
     history    one entry for each game solved, the newest last, and what
                a time means beside the level's earlier ones;
     links      the address that opens a game's puzzle again;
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
  // or a colour. One opened and left at once is not worth offering again.
  function touched(o) {
    if (!o || typeof o.givens !== 'string') return false;
    if (typeof o.values === 'string' && o.values !== o.givens) return true;
    if (typeof o.notes === 'string' && /[1-9a-z]/.test(o.notes)) return true;
    return typeof o.colours === 'string' && /[1-9]/.test(o.colours);
  }
  // The games in progress, the one played last first; `except` (the game
  // on the board or offered to carry on) is left out.
  function inProgress(games, except) {
    return Object.values(games || {})
      .filter((o) => o && !o.done && o.id !== except && touched(o))
      .sort((a, b) => (b.at || 0) - (a.at || 0));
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
  // the library's number, or the 81 cells.
  function linkOf(g) {
    if (FROM_LIBRARY.has(g.kind) && g.level >= 1 && g.level <= 7 && g.n >= 1) return `#lib=${g.level}-${g.n}`;
    return `#p=${String(g.givensText || '').replace(/\./g, '0')}`;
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
    const out = { settings: {}, current: null, games: {}, solved: {}, times: {}, stats: {}, daily: {}, dailyLate: {}, training: {}, history: [], savedAt: num(src.savedAt) };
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
        for (const k of ['elapsed', 'mistakes', 'hints', 'checks', 'started', 'at', 'level', 'n', 'score']) keep[k] = num(g[k]);
        for (const k of ['kind', 'date', 'tier', 'tech', 'title']) keep[k] = typeof g[k] === 'string' ? g[k] : '';
        keep.done = !!g.done;
        keep.revealed = !!g.revealed;
        keep.undo = Array.isArray(g.undo) ? g.undo.filter(validMove).slice(-300) : [];
        keep.save = isObj(g.save) && typeof g.save.values === 'string' && CELLS.test(g.save.values) && typeof g.save.notes === 'string' && typeof g.save.colours === 'string' ? { values: g.save.values, notes: g.save.notes, colours: g.save.colours } : null;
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
  // A move kept for undo: a list of [cell, field, before, after].
  function validMove(ch) {
    return Array.isArray(ch) && ch.length > 0 && ch.every((c) => Array.isArray(c) && c.length === 4 && Number.isInteger(c[0]) && c[0] >= 0 && c[0] < 81
      && (c[1] === 'v' || c[1] === 'n' || c[1] === 'k') && Number.isInteger(c[2]) && Number.isInteger(c[3]) && c[2] >= 0 && c[3] >= 0 && c[2] < 512 && c[3] < 512);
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
    touched, inProgress,
    HISTORY_MAX, entryOf, addEntry, levelEntries, levelTimes, judgeTime,
    linkOf,
    FILE_KIND, FILE_VERSION, packFile, readFile, sanitise, validMove,
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = SU_RECORD;
